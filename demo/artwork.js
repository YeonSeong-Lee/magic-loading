// Render at the output resolution, independent of the live canvas's size,
// motion preference and WebGPU presentation timing.
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { createState, computeAnimationState } from '../src/core/animation-state';
import { hashToParams } from '../src/core/hash';
import { WebGLBackend } from '../src/renderer/webgl';
import { resolvePalette } from '../src/renderer/color';
import { createSnapshot, packUniforms } from '../src/renderer/uniforms';
import { createView } from '../src/renderer/view';

async function withFrames(canvas, spell, use) {
  const backend = new WebGLBackend(canvas);
  if (!await backend.init()) throw new Error('WebGL 2 unavailable');
  try {
    const size = canvas.width;
    const params = hashToParams(spell.text || ' ', spell.variant);
    backend.resize(size, 1);
    backend.rebuildAtlas(params);
    const state = createState(params);
    state.value = spell.progress / 100;
    state.indeterminate = !!spell.loop;
    state.shown = state.indeterminate ? 1 : state.value;
    state.reveal = 1;
    const [colorPrimary, colorSecondary, colorGlow] = resolvePalette(params, spell.colors ?? []);
    const view = createView(spell.tilt);
    const snapshot = createSnapshot();
    let previous = 0;
    function draw(seconds) {
      computeAnimationState(params, state, seconds * 1000, seconds - previous);
      previous = seconds;
      packUniforms(snapshot, {
        params, state, view, timeSeconds: seconds + (params.seed % 997),
        resolution: [size, size], dpr: 1, reducedMotion: false,
        colorPrimary, colorSecondary, colorGlow,
      });
      backend.render(snapshot);
    }
    return await use(draw);
  } finally {
    backend.destroy();
  }
}

export function drawStill(canvas, spell) {
  return withFrames(canvas, spell, draw => draw(0));
}

export async function renderFile(spell, format, signal, progress) {
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  const size = format === 'png' ? 512 : 320;
  canvas.width = canvas.height = size;
  if (format === 'png') {
    await drawStill(canvas, spell);
    return new Promise((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png')
    );
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const gif = GIFEncoder();
  const frames = 36;
  await withFrames(canvas, spell, async draw => {
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      // Ease the rings back to their starting pose so the loop has no jump.
      draw(0.55 * (1 - Math.cos(i * 2 * Math.PI / frames)));
      const { data } = ctx.getImageData(0, 0, size, size);
      // GIF has one transparent index. Preserve the glow on a dark matte.
      for (let j = 0; j < data.length; j += 4) {
        const alpha = data[j + 3] / 255;
        for (let c = j; c < j + 3; c++) data[c] *= alpha;
      }
      const palette = quantize(data, 255);
      const indexed = applyPalette(data, palette);
      const transparentIndex = palette.push([0, 0, 0]) - 1;
      for (let j = 0; j < indexed.length; j++) {
        if (data[j * 4 + 3] < 12) indexed[j] = transparentIndex;
      }
      gif.writeFrame(indexed, size, size, {
        palette, transparentIndex, transparent: true, dispose: 2, delay: 70, repeat: 0,
      });
      progress(Math.round(100 * (i + 1) / frames));
      await new Promise(requestAnimationFrame);
    }
  });
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}
