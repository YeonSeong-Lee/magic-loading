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

// A software-rendered burst can finish between two Playwright calls. Capture
// the button state at each real completion, then check that cast() cleared it.
async function trackCasts(page: Page) {
  const snapshot = await page.evaluateHandle(() => {
    const button = document.getElementById('complete-btn')!;
    const busyAtCompletion: (string | null)[] = [];
    document.getElementById('circle')!.addEventListener('complete', () => {
      busyAtCompletion.push(button.getAttribute('aria-busy'));
    });
    return () => ({ busyAtCompletion, busy: button.hasAttribute('aria-busy') });
  });
  return (count: number) => expect.poll(() => snapshot.evaluate(read => read()), { timeout: 10_000 })
    .toEqual({ busyAtCompletion: Array(count).fill('true'), busy: false });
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
  const expectCasts = await trackCasts(page);
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 90);
  await page.mouse.up();
  await expect(page.locator('#circle')).not.toHaveAttribute('tilt', '0');
  await expectCasts(0);
  await target.click();
  await expectCasts(1);
  await page.getByLabel('Spell text').press('Enter');
  await expectCasts(2);
  await page.getByText('Focus mode').click();
  await expect(page.locator('#editor')).toBeHidden();
  await expect(page.locator('#terrace')).toBeHidden();
  await expect(page.locator('#quick-start')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#editor')).toBeVisible();
});

async function scrollScene(page: Page, fraction: number) {
  await page.evaluate(fraction => {
    const demo = document.getElementById('demo')!;
    const terrace = document.getElementById('terrace')!;
    window.scrollTo(0, demo.offsetHeight - terrace.offsetHeight * (1 - fraction));
  }, fraction);
}

test('scroll tilts the live circle, casts once per descent and restores the edited angle', async ({ page }) => {
  await openDemo(page);
  const circle = page.locator('#circle');
  const tilt = page.getByLabel('Tilt', { exact: true });
  const expectCasts = await trackCasts(page);
  await tilt.fill('16');
  await scrollScene(page, .4);
  await expect(circle).toHaveAttribute('tilt', '43');
  await expect(page.locator('#tilt-slider')).toHaveValue('16');
  await expectCasts(0);
  await page.locator('[data-open="export"]').evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator('#snippet')).toContainText('tilt="16"');
  await page.keyboard.press('Escape');

  await scrollScene(page, .83);
  await expect(circle).toHaveAttribute('tilt', '70');
  await expectCasts(1);
  await scrollScene(page, .6);
  await expect(circle).not.toHaveAttribute('tilt', '70');
  await scrollScene(page, .9);
  await expect(circle).toHaveAttribute('tilt', '70');
  await expectCasts(1);

  await scrollScene(page, 0);
  await expect(circle).toHaveAttribute('tilt', '16');
  await expect(tilt).toBeVisible();
  await scrollScene(page, 1);
  await expectCasts(2);
});

test('jumping to the video bypasses the scroll cast', async ({ page }) => {
  await openDemo(page);
  const expectCasts = await trackCasts(page);
  await page.getByRole('link', { name: 'Video', exact: true }).click();
  await expect(page.locator('#play-video')).toBeInViewport();
  await expect(page.locator('#journey')).toHaveClass(/landed/);
  await expectCasts(0);
  await expect(page.locator('.spark')).toHaveCount(0);
});

test.describe('scrolling on touch screens', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('focusing an offscreen control keeps it in the editor', async ({ page }) => {
    await openDemo(page);
    const tilt = page.locator('#tilt-slider');
    await tilt.focus();
    await expect(tilt).toBeInViewport();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#circle')).toHaveAttribute('tilt', '1');
    await page.getByRole('button', { name: 'Rendering settings' }).tap();
    await expect(page.locator('#settings-dialog')).toBeVisible();
    await expect(page.locator('#journey')).not.toHaveClass(/descending/);
  });

  test('the controls stay usable before the descent and the landed ring supports tap and scroll', async ({ page }) => {
    await openDemo(page);
    const expectCasts = await trackCasts(page);
    await scrollScene(page, 0);
    await expect(page.locator('#complete-btn')).toBeInViewport();
    await expect(page.locator('#circle')).toHaveAttribute('tilt', '0');
    await scrollScene(page, .5);
    await expect(page.locator('#editor')).toBeHidden();
    await expect(page.locator('#surface')).toHaveCSS('pointer-events', 'none');
    await scrollScene(page, 1);
    const ring = page.locator('#surface');
    await expect(ring).toHaveCSS('touch-action', /pan-y/);
    await expect(ring).toBeInViewport({ ratio: 1 });
    await expectCasts(1);
    await ring.tap();
    await expectCasts(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(ring).toHaveCSS('touch-action', 'none');
    await expect(page.locator('#circle')).toHaveAttribute('tilt', '0');
  });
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
    await expect(page.locator('#terrace')).toBeHidden();
    await expect(page.locator('#hint .scroll-hint')).toBeHidden();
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

test('a shared spell restores text, palette, loop, progress, tilt and explicit size on mobile', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDemo(page);
  const name = '별빛 & 달 #2 + "blue" <✨>';
  await page.getByLabel('Spell text').fill(name);
  await page.getByLabel('Seal', { exact: true }).check();
  await page.getByRole('button', { name: 'Custom colors' }).click();
  await page.getByLabel('Runes').fill('#34effe');
  await page.keyboard.press('Escape');
  await page.locator('#progress-slider').fill('38');
  await page.locator('#loop-btn').click();
  await page.locator('#tilt-slider').fill('47');
  await page.getByRole('button', { name: 'Rendering settings' }).click();
  await page.locator('#size-slider').fill('176');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Share spell' }).click();
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.locator('#share-status')).toHaveText('Link copied!');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).hash).toContain('spell=');
  expect(new URL(link).search).toBe('');
  await expect(page).toHaveURL(link);
  await page.goto('about:blank');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(link);
  const circle = page.locator('#circle');
  await expect(circle).toHaveAttribute('text', name);
  await expect(circle).toHaveAttribute('variant', 'seal');
  await expect(circle).toHaveAttribute('size', '176');
  await expect(circle).toHaveAttribute('tilt', '47');
  await expect(circle).toHaveCSS('--ml-color-primary', '#34effe');
  await expect(circle).toHaveJSProperty('indeterminate', true);
  await page.locator('#loop-btn').click();
  await expect(circle).toHaveJSProperty('value', 0.38);
  await page.goto(link.split('#')[0] + '#spell=Test&palette=custom&colors=invalid&tilt=999&variant=bad&size=0');
  await expect(circle).toHaveAttribute('text', 'Test');
  await expect(circle).toHaveAttribute('tilt', '0');
  await expect(circle).toHaveAttribute('variant', 'summon');
  await expect(circle).toHaveCSS('--ml-color-primary', '#a67aff');
});

test('gallery uses still canvases and applies a preset to all code formats', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Gallery' }).click();
  const gallery = page.locator('#presets');
  await expect(gallery.locator('button')).toHaveCount(6);
  await expect.poll(() => gallery.locator('canvas').evaluateAll((canvases: HTMLCanvasElement[]) =>
    canvases.filter(canvas => canvas.getContext('2d')!.getImageData(0, 0, 256, 256).data.some(v => v > 0)).length
  )).toBe(6);
  await gallery.getByRole('button', { name: /Moonrise/ }).click();
  await expect(page.locator('#circle')).toHaveAttribute('variant', 'seal');
  await expect(page.locator('#circle')).toHaveCSS('--ml-color-primary', '#4bdcff');
  await page.locator('#text-input').fill('빛 </script> "moon"');
  await page.locator('#tilt-slider').fill('40');
  await page.getByRole('button', { name: 'Get code' }).click();
  const snippet = page.locator('#snippet');
  await expect(snippet).toContainText('size="160"');
  await expect(snippet).toContainText('tilt="40"');
  for (const name of ['React', 'Vue']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(snippet).toContainText('import { create }');
    await expect(snippet).toContainText('\\u003c/script>');
    await expect(snippet).toContainText('"variant": "seal"');
    await expect(snippet).toContainText('--ml-color-primary: #4bdcff');
    await expect(snippet).toContainText(name === 'React' ? 'useEffect' : 'onMounted');
  }
});

test('simulated upload and API request finish independently of the original spell', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDemo(page);
  await page.locator('#progress-slider').fill('42');
  await page.getByRole('button', { name: 'Try loading' }).click();
  const preview = page.locator('#task-preview magic-loading');
  await expect(preview).toHaveJSProperty('indeterminate', false);
  await expect.poll(() => preview.evaluate((el: any) => el.value)).toBeGreaterThan(0);
  await expect(page.locator('#task-status')).toHaveText('Upload complete', { timeout: 6500 });
  await page.getByRole('button', { name: 'API request' }).click();
  await expect(preview).toHaveJSProperty('indeterminate', true);
  await expect(page.locator('#task-status')).toHaveText('Response received');
  await page.getByRole('button', { name: 'Run again' }).click();
  await page.getByRole('button', { name: 'Stop simulation' }).click();
  await expect(preview).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#circle')).toHaveJSProperty('value', 0.42);
});

test('image downloads contain a transparent PNG and multiple GIF frames', async ({ page }) => {
  test.setTimeout(45000);
  await openDemo(page);
  await page.getByRole('button', { name: 'Share spell' }).click();
  for (const format of ['png', 'gif']) {
    const pending = page.waitForEvent('download');
    await page.locator('[data-save="' + format + '"]').click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe('magic-loading.' + format);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    if (format === 'png') {
      const result = await page.evaluate(async data => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = image.width;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
        return [image.width, image.height, pixels[3], pixels.some((v, i) => i % 4 === 3 && v > 150)];
      }, bytes.toString('base64'));
      expect(result).toEqual([512, 512, 0, true]);
    } else {
      expect(bytes.subarray(0, 6).toString()).toBe('GIF89a');
      expect([bytes.readUInt16LE(6), bytes.readUInt16LE(8)]).toEqual([320, 320]);
      expect(bytes.toString('latin1').split('\x21\xf9\x04').length).toBeGreaterThan(3);
      expect(bytes.at(-1)).toBe(0x3b);
    }
  }
});
