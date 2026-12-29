import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

async function openDemo(page: Page) {
  await page.route('http://localhost/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ path: fileURLToPath(new URL('..' + path, import.meta.url)) });
  });
  await page.goto('http://localhost/demo/index.html');
  await expect(page.locator('#backend-badge')).toHaveText(/WebGPU|WebGL/);
}

test('editing a circle, exporting it and restoring defaults', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDemo(page);
  const circle = page.locator('#circle');
  const text = '달빛 "magic" <stars> & runes';
  await page.getByLabel('Spell text').fill(text);
  await expect(circle).toHaveAttribute('text', text);
  await page.getByLabel('Alchemy').check();
  await page.getByRole('button', { name: 'Jade' }).click();
  await page.getByLabel('Progress', { exact: true }).press('Home');
  await page.getByLabel('Progress', { exact: true }).press('ArrowRight');
  await expect(circle).toHaveAttribute('value', '0.01');
  await page.getByRole('button', { name: 'Loop animation' }).click();
  await expect(circle).toHaveAttribute('indeterminate', '');
  await page.getByLabel('Tilt', { exact: true }).press('End');
  await page.getByRole('button', { name: 'Get code' }).click();
  await page.getByRole('button', { name: 'Copy code' }).click();
  await expect(page.getByRole('button', { name: 'Copied!' })).toBeVisible();
  const exported = await page.evaluate(async () => {
    const html = await navigator.clipboard.readText();
    const el = new DOMParser().parseFromString(html, 'text/html').querySelector('magic-loading')!;
    return Object.fromEntries(Array.from(el.attributes, a => [a.name, a.value]));
  });
  expect(exported).toMatchObject({ text, variant: 'alchemy', tilt: '70', indeterminate: '' });
  expect(exported).not.toHaveProperty('value');
  expect(exported.style).toContain('--ml-color-primary: #43e5ae');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(circle).toHaveAttribute('text', 'Stardust');
  await expect(circle).toHaveAttribute('tilt', '0');
  await expect(circle).not.toHaveAttribute('indeterminate');
  await expect(circle).toHaveAttribute('value', '1');
  await expect(circle).toHaveAttribute('variant', 'summon');
});

test('dragging changes tilt without firing a spell, click and Enter cast again', async ({ page }) => {
  await openDemo(page);
  const target = page.locator('#surface');
  const cast = page.locator('#complete-btn');
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 90);
  await page.mouse.up();
  await expect(page.locator('#circle')).not.toHaveAttribute('tilt', '0');
  await expect(cast).not.toHaveAttribute('aria-busy');
  await target.click();
  await expect(cast).toHaveAttribute('aria-busy', 'true');
  await expect(cast).not.toHaveAttribute('aria-busy');
  await page.getByLabel('Spell text').press('Enter');
  await expect(cast).toHaveAttribute('aria-busy', 'true');
  await expect(cast).not.toHaveAttribute('aria-busy');
  await page.getByText('Focus mode').click();
  await expect(page.locator('#editor')).toBeHidden();
  await expect(page.locator('#quick-start')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#editor')).toBeVisible();
});

test('quick start copies runnable examples using the package entry point', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDemo(page);
  await page.getByRole('link', { name: 'Quick start' }).click();
  const guide = page.locator('#quick-start');
  await expect(guide.getByRole('link', { name: /GitHub/ })).toHaveAttribute(
    'href', 'https://github.com/YeonSeong-Lee/magic-loading',
  );
  async function copy(id: string) {
    const code = await guide.locator('#' + id).innerText();
    await guide.locator(`[data-copy="${id}"]`).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(code);
    return code;
  }
  expect(await copy('install')).toBe('npm install @yeonseong/magic-loading');
  const register = await copy('register');
  const html = await copy('component');
  const js = await copy('programmatic');
  // Resolve the npm import to the local build, without contacting a CDN in CI.
  await page.route('http://localhost/example.html', route => route.fulfill({
    contentType: 'text/html',
    body: `<script type="importmap">{"imports":{"@yeonseong/magic-loading":"/dist/index.js"}}</script>
           <body>${html}<script type="module">${register}</script><script type="module">${js}</script>`,
  }));
  await page.goto('http://localhost/example.html');
  const loaders = page.locator('magic-loading');
  await expect(loaders).toHaveCount(2);
  await expect(loaders.first()).toHaveJSProperty('indeterminate', true);
  await expect(loaders.last()).toHaveJSProperty('value', 0.65);
});

test.describe('small touch screens', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  test('video loads only on request and stops in focus mode', async ({ page }) => {
    const requests: string[] = [];
    await page.route('https://www.youtube-nocookie.com/**', route => {
      requests.push(route.request().url());
      return route.fulfill({ contentType: 'text/html', body: 'Player' });
    });
    await openDemo(page);
    await page.getByRole('link', { name: 'Video', exact: true }).tap();
    const poster = page.locator('#play-video');
    await expect(poster).toBeInViewport();
    await expect(page.getByRole('link', { name: /Watch on YouTube/ })).toHaveAttribute(
      'href', 'https://youtu.be/gZOFd_hRHfE',
    );
    expect(requests).toEqual([]);
    await poster.tap();
    await expect(page.frameLocator('#video iframe').locator('body')).toHaveText('Player');
    expect(requests).toEqual(['https://www.youtube-nocookie.com/embed/gZOFd_hRHfE?autoplay=1&playsinline=1']);
    await page.getByText('Focus mode').tap();
    await expect(page.locator('#video iframe')).toHaveCount(0);
    await expect(page.locator('#video')).toBeHidden();
    await page.getByText('Exit focus').tap();
    await expect(poster).toBeVisible();
  });

  test('tap, customize and cast without motion or horizontal overflow', async ({ page }) => {
    await openDemo(page);
    await page.locator('#surface').tap();
    await expect(page.locator('#notice')).toContainText('Reduced motion');
    await expect(page.locator('.spark')).toHaveCount(0);
    await page.getByRole('button', { name: 'Random spell' }).tap();
    await expect(page.locator('#circle')).not.toHaveAttribute('text', 'Stardust');
    await page.getByRole('button', { name: 'Custom colors' }).tap();
    await page.getByLabel('Runes').fill('#25a9ac');
    await page.getByRole('button', { name: 'Close' }).tap();
    await expect(page.locator('#circle')).toHaveCSS('--ml-color-primary', '#25a9ac');
    await page.locator('#complete-btn').tap();
    await expect(page.locator('#circle')).toBeInViewport({ ratio: 0.95 });
    await page.getByRole('link', { name: 'Quick start' }).tap();
    await expect(page.locator('#install')).toBeInViewport();
    await expect(page.locator('#circle')).not.toBeInViewport();
    await page.getByRole('link', { name: 'Back to demo' }).tap();
    await expect(page.locator('#circle')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  });
});
