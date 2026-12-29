# magic-loading

Turn boring loading spinners into flashy, game-style magic circles.

Each text string deterministically generates a distinct magic circle — a central **star polygon**, an **ornament ring**, two dense **rune bands** and orbiting **medallions**, in one of three styles — rendered on the GPU with a summoning **draw-on**, neon **glow**, and a **shockwave burst** on completion.

[Live Demo](https://magic-loading.yeonseong.dev/) · [Watch the video](https://youtu.be/gZOFd_hRHfE)

In the demo, pick a spell from **Gallery** and use **Try loading** to test it with a simulated upload or API request. **Share** lets you copy an editable link or download a PNG or GIF. **Get code** generates HTML, React and Vue examples with your settings.

[![Watch the 32-second video: an ordinary loading window turns into a magic circle](https://raw.githubusercontent.com/YeonSeong-Lee/magic-loading/main/docs/screenshots/video.jpg)](https://youtu.be/gZOFd_hRHfE)

<sub>32 seconds, sound on. Contains flashing lights.</sub>

![three magic circles filling with progress, then completing](https://raw.githubusercontent.com/YeonSeong-Lee/magic-loading/main/demo/preview.gif)

![progress from 0 to 100%](https://raw.githubusercontent.com/YeonSeong-Lee/magic-loading/main/docs/screenshots/progress.png)

![summon, alchemy and seal variants](https://raw.githubusercontent.com/YeonSeong-Lee/magic-loading/main/docs/screenshots/variants.png)

![a tilted circle completing: flash, pillar of light, embers](https://raw.githubusercontent.com/YeonSeong-Lee/magic-loading/main/docs/screenshots/burst.png)

## Features

- **Lies on the ground** — `tilt` turns it into a summoning circle in perspective, with light rising from it
- **Three styles** — `summon`, `alchemy` and `seal`, each with its own figures, ornaments and runes
- **Progress you can read** — the circle is inscribed as the value rises, rune by rune, and the outer rim is a clockwise gauge from 12 o'clock
- **GPU-rendered** — WebGPU first, automatic WebGL2 fallback. No SVG.
- **Game effects** — draw-on inscription, neon strokes (white core, saturated body, soft halo), rising light motes, completion shockwave
- **Deterministic** — same text always produces the same magic circle
- **Framework-agnostic** — standards-based Web Component + programmatic API
- **Accessible** — native `<progress>` semantics, ARIA `progressbar` via `ElementInternals`, honors `prefers-reduced-motion`
- **Zero dependencies** — raw WebGPU (WGSL) / WebGL2 (GLSL), no three.js
- **Customizable** — CSS custom properties for color override (drive the shader live)

## Install

```bash
npm install @yeonseong/magic-loading
```

## Quick Start

```js
import '@yeonseong/magic-loading'; // auto-registers the <magic-loading> element
```

```html
<!-- Determinate: value 0..max (max defaults to 1) -->
<magic-loading text="Loading..." value="0.5" size="160"></magic-loading>

<!-- Indeterminate spinner -->
<magic-loading text="Connecting..." indeterminate size="160"></magic-loading>
```

## Usage

### Attributes & properties

Every attribute reflects to a JS property (e.g. `el.value = 0.6`).

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `text` | `string` | — | Text hashed into a unique magic circle (required) |
| `variant` | `auto` \| `summon` \| `alchemy` \| `seal` | `auto` | Style of circle; `auto` lets the text decide |
| `tilt` | `number` | `0` | Lay the circle on the ground, `0`–`70` degrees |
| `value` | `number` | `0` | Progress, `0..max` (aligns with native `<progress>`) |
| `max` | `number` | `1` | Progress upper bound |
| `indeterminate` | `boolean` | `false` | Spinner mode (also implied when `value` is omitted) |
| `size` | `number` | `120` | Square size in pixels. The circle scales down to fit narrower containers. |
| `label` | `string` | `text` | Accessible name (exposed via ARIA `progressbar`) |
| `renderer` | `auto` \| `webgpu` \| `webgl` | `auto` | Force a backend |

### Methods, properties & events

```js
const el = document.querySelector('magic-loading');

el.value = 0.8;            // update progress (reflects to attribute)
el.indeterminate = true;   // switch to spinner mode
el.text = 'Almost done';   // regenerate the circle

// Fires when a GPU backend mounts; detail.renderer is 'webgpu' | 'webgl'
el.addEventListener('ready', (e) => console.log(e.detail.renderer));

// Play the completion burst, then dispatch a `complete` event
el.addEventListener('complete', () => console.log('done!'));
await el.complete();

// The circle stays gone after a burst. New progress (value below max) or
// new text summons it again; so does reset().
el.reset();

console.log(el.activeRenderer); // 'webgpu' | 'webgl' | null
```

### Programmatic API

`create()` mounts a `<magic-loading>` and returns the element itself — the element *is* the instance, so use standard DOM properties and events.

```js
import { create } from '@yeonseong/magic-loading';

const el = create(document.getElementById('container'), {
  text: 'Loading...',
  size: 160,
  value: 0,        // or: indeterminate: true
});

el.value = 0.5;
el.text = 'Almost done';
await el.complete();
el.remove();
```

`create(container, options)` options: `{ text, variant?, tilt?, size?, value?, max?, indeterminate?, label?, renderer? }`.

### CDN (no build step)

```html
<script src="https://unpkg.com/@yeonseong/magic-loading/dist/index.global.js"></script>
<div id="loader"></div>
<script>
  const el = MagicLoading.create(document.getElementById('loader'), { text: 'Hello', size: 160 });
</script>
```

### Framework examples

```jsx
// React
import '@yeonseong/magic-loading';
function Loader({ text, value }) {
  return <magic-loading text={text} value={value} size={160} />;
}
```

```vue
<!-- Vue -->
<script setup>import '@yeonseong/magic-loading';</script>
<template>
  <magic-loading :text="text" :value="value" size="160" />
</template>
```

## Customization

Override colors with CSS custom properties — they feed the shader live (via a `MutationObserver` on the host).

```css
magic-loading {
  --ml-color-primary: #ff6b6b;   /* rings, glyphs, central symbol */
  --ml-color-secondary: #ffd93d; /* inner polygons */
  --ml-color-glow: #ff6b6b;      /* energy core, shockwave */
}
```

By default colors are deterministically derived from the text hash, so each text gets its own palette.

## Variants

| `variant` | Figures | Ornaments |
|-----------|---------|-----------|
| `summon` | pentagram, hexagram, seven-pointed star | sawtooth ring, 0–5 medallions |
| `alchemy` | two squares, three triangles, hexagram | petals or sawtooth, sun or triangle emblem, 3–4 medallions |
| `seal` | seven- and eight-pointed stars, pentagram | crown of rays, crescent moon, 0–6 medallions |

```html
<magic-loading text="Transmuting..." variant="alchemy" value="0.5"></magic-loading>
```

Styles are plain data in `src/core/variants.ts`.

## Animation modes

- **Determinate** (`value` set): the undrawn circle shows as a faint sketch. As `value/max` rises it is inscribed outside-in (outer runes → inner runes → sawtooth → star) by a bright pen tip, while the outer rim fills as a literal gauge. Jumps in value glide.
- **Indeterminate** (`indeterminate` / `value` omitted): looping pulse with constant rotation and a light orbiting the rim.
- **Burst** (`.complete()`): a 1s climax — the circle draws in, flashes, throws a shockwave and rays (or, tilted, a pillar of light), then burns away into sparks. The circle stays gone until new work starts or `reset()` is called. With `prefers-reduced-motion`, or while offscreen, the burst is skipped. The returned Promise resolves and a `complete` event fires.

## How it works

1. Input text is hashed with FNV-1a into deterministic parameters (style, star figure, ornament count, rune-band density, glyph set, colors, rotation directions).
2. The magic circle is rendered procedurally in a single fullscreen fragment shader (star polygon SDF, ornament ring, glyph-atlas rune bands, bounding circles, neon strokes, light motes + tonemap).
3. Glyphs are drawn to a Canvas2D atlas texture, baked for the element's pixel size with a blurred copy for the halo, and sampled in the shader, tinted per ring.
4. The same WGSL (WebGPU) and GLSL (WebGL2) shaders share one animation timeline; the renderer prefers WebGPU and falls back to WebGL2. All elements on a page share one GPU device/context, so many loaders can coexist.

The drawing rhythm lives in one small pure function, `chantSchedule()` in `src/core/chant.ts`.

## Development

```bash
npm install
npm run build
npx playwright install chromium   # once
npm test                          # renders both backends in software, needs a build
```

## Browser support

Requires WebGPU **or** WebGL2 (effectively all modern browsers). When neither is available, the element degrades gracefully to a quiet CSS pulse rather than a magic circle.

Calling `complete()` also stops the CSS pulse and clears the progress bar's busy state, even for indeterminate loaders. The component stops scheduling frames after completion. With reduced motion enabled, it redraws only when a setting or the rendering context changes.

## Upgrading to 0.4.0

`0.4.0` adds `variant`, `tilt` and `reset()`, and changes how existing circles look and behave:

- **Circles look different.** Each text still always gives the same circle, but not the same one as before. Lines are neon: a white core in a deeper color.
- **Progress draws the circle.** Rings are inscribed as `value` rises, and the outer rim is a gauge. At `0` only a faint sketch shows.
- **The circle stays gone after `complete()`.** It used to come back. Set `value` below `max`, change `text` or call `reset()` to summon it again.
- **`complete()` takes 1s**, up from 0.65s, so `await el.complete()` resolves later. It resolves at once with `prefers-reduced-motion` or offscreen.

`0.3.0` was never published to npm. Coming from `0.2.x`, the next section applies too.

## Migrating from 0.2.x (breaking)

`0.3.0` replaces the SVG renderer with GPU shaders and modernizes the API:

- **`progress` → `value` / `indeterminate`.** Use `value` (`0..max`) for determinate and the boolean `indeterminate` attribute for spinner mode. The `progress` attribute and `setProgress()` still work as deprecated aliases.
- **`create()` returns the element**, not a wrapper. Use `el.value = …`, `el.text = …`, `el.remove()`. `setProgress()` / `setText()` / `destroy()` remain as deprecated aliases.
- **`generateMagicCircle` export removed** (it was SVG-only).
- **No SVG fallback** — rendering now requires WebGPU or WebGL2.

## License

[MIT](https://github.com/YeonSeong-Lee/magic-loading/blob/main/LICENSE)
