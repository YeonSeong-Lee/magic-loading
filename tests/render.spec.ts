import { test, expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const BUNDLE = fileURLToPath(new URL('../dist/index.global.js', import.meta.url));

type Pixels = { gauge: number; light: number; data: number[] };

async function open(page: Page): Promise<void> {
  // localhost is a secure context, which WebGPU requires. Nothing is listening.
  await page.route('http://localhost/**', (route) =>
    route.request().url().endsWith('.js')
      ? route.fulfill({ path: BUNDLE })
      : route.fulfill({
          contentType: 'text/html',
          body: '<body style="background:#070712"><div id="box"></div><script src="/lib.js"></script>',
        }),
  );
  await page.goto('http://localhost/');
  await page.evaluate(() => {
    const w = window as any;
    w.mount = async (opts: object, style = '') => {
      const el = w.MagicLoading.create(document.getElementById('box'), { text: 'Abracadabra', size: 200, ...opts });
      el.style.cssText = style;
      await new Promise((r) => el.addEventListener('ready', r, { once: true }));
      return el;
    };
    // Headless software WebGPU renders fine but cannot present to a canvas, so
    // hand the backend an offscreen texture in place of the canvas's own.
    const getContext = HTMLCanvasElement.prototype.getContext as any;
    (HTMLCanvasElement.prototype as any).getContext = function (type: string, ...rest: any[]) {
      if (type !== 'webgpu') return getContext.call(this, type, ...rest);
      const canvas = this as any;
      let config: any;
      return {
        configure: (c: any) => {
          config = c;
          canvas.device = w.device = c.device;
        },
        unconfigure: () => canvas.texture?.destroy(),
        getCurrentTexture: () => {
          if (canvas.texture?.width !== canvas.width) {
            canvas.texture = config.device.createTexture({
              size: [canvas.width, canvas.height],
              format: config.format,
              usage: 0x10 | 0x01, // RENDER_ATTACHMENT | COPY_SRC
            });
          }
          return canvas.texture;
        },
      };
    };
    const readTexture = async ({ device, texture, width: n }: any): Promise<Uint8ClampedArray> => {
      const stride = Math.ceil((n * 4) / 256) * 256;
      const buffer = device.createBuffer({ size: stride * n, usage: 0x01 | 0x08 }); // MAP_READ | COPY_DST
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: stride }, [n, n]);
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(1);
      const raw = new Uint8Array(buffer.getMappedRange());
      const [red, blue] = texture.format.startsWith('bgra') ? [2, 0] : [0, 2];
      const out = new Uint8ClampedArray(n * n * 4);
      for (let i = 0; i < n * n; i++) {
        const at = Math.floor(i / n) * stride + (i % n) * 4;
        out.set([raw[at + red], raw[at + 1], raw[at + blue], raw[at + 3]], i * 4);
      }
      return out;
    };
    // Composite over black, so both backends compare as they look on a page.
    const readCanvas = (src: HTMLCanvasElement): Uint8ClampedArray => {
      const n = src.width;
      const d = src.getContext('2d')!.getImageData(0, 0, n, n).data;
      for (let i = 0; i < d.length; i++) if (i % 4 !== 3) d[i] = (d[i] * d[i - (i % 4) + 3]) / 255;
      return d;
    };
    // Read back right after the element's own frame callback has drawn.
    w.read = (el: HTMLElement) =>
      new Promise((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(async () => {
            const src = el.shadowRoot!.querySelector('canvas')!;
            const n = src.width;
            const d = (src as any).texture ? await readTexture(src) : readCanvas(src);
            const alpha = (x: number, y: number) => d[(Math.round(y) * n + Math.round(x)) * 4 + 3];
            let lit = 0;
            for (let deg = 0; deg < 360; deg++) {
              let peak = 0;
              for (let r = 0.785; r < 0.835; r += 0.004) {
                const a = (deg * Math.PI) / 180;
                peak = Math.max(peak, alpha((n / 2) * (1 + r * Math.sin(a)), (n / 2) * (1 - r * Math.cos(a))));
              }
              if (peak > 110) lit++;
            }
            let light = 0;
            for (let i = 3; i < d.length; i += 4) light += d[i];
            resolve({ gauge: lit / 360, light: light / (n * n * 255), data: Array.from(d) });
          }),
        );
      });
  });
}

const measure = (page: Page, opts: object): Promise<Pixels> =>
  page.evaluate(async (o) => {
    const w = window as any;
    const el = await w.mount(o);
    const px = await w.read(el);
    el.remove();
    return px;
  }, opts);

for (const renderer of ['webgl', 'webgpu'] as const) {
  test.describe(renderer, () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } }); // still frames

    test('the variant attribute restyles the same text', async ({ page }) => {
      await open(page);
      const styles = [];
      for (const variant of ['summon', 'alchemy', 'seal']) {
        styles.push((await measure(page, { variant, value: 1, renderer })).light);
      }
      expect(new Set(styles).size).toBe(3);
    });

    test('the drawn part of the circle matches the value', async ({ page }) => {
      await open(page);
      let previous = -1;
      for (const value of [0, 0.25, 0.5, 0.75, 1]) {
        const px = await measure(page, { value, renderer });
        expect(Math.abs(px.gauge - value), `gauge at ${value}: ${px.gauge}`).toBeLessThan(0.04);
        expect(px.light, `light at ${value}`).toBeGreaterThan(previous);
        previous = px.light;
      }
    });
  });
}

test.describe('still frames', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  for (const variant of ['summon', 'alchemy', 'seal']) {
    test(`WebGPU and WebGL draw the same picture: ${variant}`, async ({ page }) => {
      await open(page);
      // Partly drawn, to compare sketch, pen tips and finished lines at once.
      const opts = { text: 'Abracadabra', variant, value: 0.8 };
      const a = await measure(page, { ...opts, renderer: 'webgl' });
      const b = await measure(page, { ...opts, renderer: 'webgpu' });
      const diff = a.data.reduce((sum, v, i) => sum + Math.abs(v - b.data[i]), 0) / a.data.length;
      expect(a.light).toBeGreaterThan(0.05);
      expect(diff).toBeLessThan(1); // out of 255
    });
  }

  test('WebGPU and WebGL draw the same picture lying down', async ({ page }) => {
    await open(page);
    const opts = { text: 'Abracadabra', value: 0.8, tilt: 60 };
    const a = await measure(page, { ...opts, renderer: 'webgl' });
    const b = await measure(page, { ...opts, renderer: 'webgpu' });
    const diff = a.data.reduce((sum, v, i) => sum + Math.abs(v - b.data[i]), 0) / a.data.length;
    expect(a.light).toBeGreaterThan(0.03);
    expect(diff).toBeLessThan(1); // out of 255
  });

  test('tilt can change live and flattens the circle', async ({ page }) => {
    await open(page);
    const [flat, tilted, back] = await page.evaluate(async () => {
      const w = window as any;
      const el = await w.mount({ value: 1, renderer: 'webgl' });
      const shape = async () => {
        const { data } = await w.read(el);
        const xs: number[] = [];
        const ys: number[] = [];
        for (let i = 0; i < 200 * 200; i++) {
          if (data[i * 4 + 3] > 180) {
            xs.push(i % 200);
            ys.push(Math.floor(i / 200));
          }
        }
        return (Math.max(...ys) - Math.min(...ys)) / (Math.max(...xs) - Math.min(...xs));
      };
      const canvas = el.shadowRoot.querySelector('canvas');
      const a = await shape();
      el.tilt = 60;
      const b = await shape();
      el.removeAttribute('tilt');
      const c = await shape();
      if (canvas !== el.shadowRoot.querySelector('canvas')) throw new Error('remounted');
      return [a, b, c];
    });
    expect(flat).toBeCloseTo(1, 1);
    expect(tilted).toBeLessThan(0.65);
    expect(back).toBeCloseTo(1, 1);
  });

  test('nothing moves with reduced motion', async ({ page }) => {
    await open(page);
    const changed = await page.evaluate(async () => {
      const w = window as any;
      const el = await w.mount({ value: 0.6, renderer: 'webgl' });
      const a = await w.read(el);
      await new Promise((r) => setTimeout(r, 400));
      const b = await w.read(el);
      return a.data.filter((v: number, i: number) => v !== b.data[i]).length;
    });
    expect(changed).toBe(0);
  });

  test('drawn lines have a white core and a colored halo', async ({ page }) => {
    await open(page);
    const [core, halo] = await page.evaluate(async () => {
      const w = window as any;
      const el = await w.mount({ value: 1, size: 400, renderer: 'webgl' });
      el.style.setProperty('--ml-color-primary', '#ff2020');
      await new Promise((r) => setTimeout(r, 100));
      const { data } = await w.read(el);
      // Walk outward along 3 o'clock across the rim; compare green to red.
      const row = Array.from({ length: 90 }, (_, i) => data.slice((200 * 400 + 310 + i) * 4, (200 * 400 + 310 + i) * 4 + 3));
      const rim = row.slice(45, 65).reduce((a, b) => (b[1] > a[1] ? b : a));
      const outside = row[70];
      return [rim, outside];
    });
    expect(core[1]).toBeGreaterThan(100); // near white
    expect(halo[0]).toBeGreaterThan(15); // lit beyond the line...
    expect(halo[1]).toBeLessThan(halo[0] / 3); // ...in the color itself
  });

  test('complete() resolves with reduced motion', async ({ page }) => {
    await open(page);
    const light = await page.evaluate(async () => {
      const w = window as any;
      const el = await w.mount({ value: 1, renderer: 'webgl' });
      await el.complete();
      return (await w.read(el)).light;
    });
    expect(light).toBe(0);
  });

  test('twenty elements all render, and survive a lost context', async ({ page }) => {
    await open(page);
    const [before, after] = await page.evaluate(async () => {
      const w = window as any;
      const contexts: any[] = [];
      const original = HTMLCanvasElement.prototype.getContext as any;
      (HTMLCanvasElement.prototype as any).getContext = function (type: string, ...rest: any[]) {
        const ctx = original.call(this, type, ...rest);
        if (type === 'webgl2') contexts.push(ctx);
        return ctx;
      };
      const els = await Promise.all(
        Array.from({ length: 20 }, (_, i) => w.mount({ text: `t${i}`, size: 60, value: 1, renderer: 'webgl' })),
      );
      const count = async () => {
        const px = await Promise.all(els.map((el) => w.read(el)));
        return px.filter((p: any) => p.light > 0.05).length;
      };
      const before = await count();
      const ext = contexts[0].getExtension('WEBGL_lose_context');
      ext.loseContext();
      await new Promise((r) => setTimeout(r, 100));
      els.forEach((el) => el.setAttribute('size', '70')); // resizing clears the old frame
      ext.restoreContext();
      await new Promise((r) => setTimeout(r, 500));
      return [before, await count()];
    });
    expect(before).toBe(20);
    expect(after).toBe(20);
  });
});

for (const renderer of ['webgl', 'webgpu']) test(`colors set right after create() are used (${renderer})`, async ({ page }) => {
  await open(page);
  const [red, blue] = await page.evaluate(async (renderer) => {
    const w = window as any;
    // This text is red on its own.
    const colors = ['primary', 'secondary', 'glow'].map((name) => `--ml-color-${name}: #2060ff`).join(';');
    const el = await w.mount({ value: 1, renderer }, colors);
    const { data } = await w.read(el);
    let red = 0;
    let blue = 0;
    for (let i = 0; i < data.length; i += 4) {
      red += data[i];
      blue += data[i + 2];
    }
    return [red, blue];
  }, renderer);
  expect(blue).toBeGreaterThan(red * 1.5);
});

test('a lost WebGPU device is replaced', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const w = window as any;
    const el = await w.mount({ value: 0.5, renderer: 'webgpu' });
    const first = w.device;
    const ready = new Promise((r) => el.addEventListener('ready', r, { once: true }));
    first.destroy();
    await ready;
    await new Promise((r) => setTimeout(r, 1200));
    return { replaced: w.device !== first, gauge: (await w.read(el)).gauge };
  });
  expect(result.replaced).toBe(true);
  expect(result.gauge).toBeGreaterThan(0.4);
});

test('complete() resolves offscreen', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const w = window as any;
    const el = await w.mount({ value: 1, renderer: 'webgl' }, 'position:absolute;top:5000px');
    await new Promise((r) => setTimeout(r, 200));
    await el.complete();
  });
});

test('the circle stays gone after complete() until there is new work', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const w = window as any;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const el = await w.mount({ value: 1, renderer: 'webgl', size: 100 });
    const light = async () => (await w.read(el)).light;
    await wait(300);
    const shown = await light();
    await el.complete();
    await wait(300);
    const gone = await light();
    el.value = 0.5;
    await wait(1200);
    const again = await light();
    await el.complete();
    el.reset();
    await wait(1200);
    return { shown, gone, again, reset: await light() };
  });
  expect(seen.shown).toBeGreaterThan(0);
  expect(seen.gone).toBe(0);
  expect(seen.again).toBeGreaterThan(0.02);
  expect(seen.reset).toBeGreaterThan(0.02);
});

for (const tilt of [0, 60]) test(`a burst right after mounting plays, without revealing the square canvas (tilt ${tilt})`, async ({ page }) => {
  await open(page);
  const { corner, frames } = await page.evaluate(async (tilt) => {
    const w = window as any;
    const el = await w.mount({ value: 1, renderer: 'webgl', tilt });
    const ctx = el.shadowRoot.querySelector('canvas').getContext('2d');
    let done = false;
    let corner = 0;
    let frames = 0;
    void el.complete().then(() => (done = true));
    while (!done) {
      await new Promise(requestAnimationFrame);
      corner = Math.max(corner, ctx.getImageData(1, 1, 1, 1).data[3], ctx.getImageData(100, 0, 1, 1).data[3]);
      frames++;
    }
    return { corner, frames };
  }, tilt);
  expect(frames).toBeGreaterThan(3);
  expect(corner).toBeLessThan(8); // alpha out of 255
});

test('importing the package without a DOM does not throw', async () => {
  const lib = await import('../dist/index.js' as string);
  expect(typeof lib.create).toBe('function');
});

test('completed and still loaders sleep, redraw on changes and resume on reset', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const w = window as any;
    let draws = 0;
    const gl = WebGL2RenderingContext.prototype;
    const draw = gl.drawArrays;
    gl.drawArrays = function (...args) {
      draws++;
      return draw.apply(this, args);
    };
    w.drawCount = () => draws;
    await w.mount({ indeterminate: true, size: 100, renderer: 'webgl' });
  });
  const count = () => page.evaluate(() => (window as any).drawCount());
  const expectIdle = async () => {
    const before = await count();
    await page.waitForTimeout(150);
    expect(await count()).toBe(before);
  };
  const loader = page.locator('magic-loading');
  const pixels = () => loader.evaluate(async el => {
    const { light, gauge } = await (window as any).read(el);
    return { light, gauge };
  });
  await loader.evaluate((el: any) => el.complete());
  expect((await pixels()).light).toBe(0);
  await expectIdle();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loader.evaluate((el: any) => { el.reset(); el.value = 0.5; });
  expect((await pixels()).gauge).toBeCloseTo(0.5, 1);
  await expectIdle();
  await loader.evaluate((el: any) => { el.value = 0.75; });
  expect((await pixels()).gauge).toBeCloseTo(0.75, 1);
  await expectIdle();
  const before = await count();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(count).toBeGreaterThan(before + 2);
});

for (const fallback of [false, true]) test(`completion ends busy state and reset restores it (fallback: ${fallback})`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const result = await page.evaluate(async (fallback) => {
    const w = window as any;
    const attach = HTMLElement.prototype.attachInternals;
    let internals!: ElementInternals;
    HTMLElement.prototype.attachInternals = function () { return internals = attach.call(this); };
    if (fallback) {
      const get = HTMLCanvasElement.prototype.getContext as any;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: any[]) {
        return type === 'webgl2' ? null : get.call(this, type, ...args);
      } as any;
    }
    const el = w.MagicLoading.create(document.body, { text: 'Loading', renderer: 'webgl', indeterminate: true });
    const state = () => [internals.ariaBusy, internals.ariaValueNow, el.shadowRoot.querySelector('.ml-placeholder')?.hidden ?? null];
    const states = [state()];
    el.addEventListener('complete', () => states.push(state()));
    await el.complete();
    el.reset();
    states.push(state());
    el.value = 0.3;
    await el.complete();
    el.value = 0.4;
    states.push(state());
    return states;
  }, fallback);
  const done = ['false', '1', fallback ? true : null];
  expect(result).toEqual([['true', null, false], done, ['true', null, fallback ? false : null], done, ['true', '0.4', fallback ? false : null]]);
});

test('large explicit sizes fit a narrow container without distorting the circle', async ({ page }) => {
  await open(page);
  const dimensions = await page.evaluate(async () => {
    const el = await (window as any).mount({ renderer: 'webgl', size: 648, value: 1 });
    const canvas = el.shadowRoot.querySelector('canvas');
    const box = document.querySelector<HTMLElement>('#box')!;
    const read = () => [canvas.offsetWidth, canvas.offsetHeight, box.scrollWidth];
    box.style.width = '320px';
    const small = read();
    box.style.width = '800px';
    return [small, read()];
  });
  expect(dimensions).toEqual([[320, 320, 320], [648, 648, 800]]);
});
