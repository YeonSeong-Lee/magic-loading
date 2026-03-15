# magic-loading

Turn boring loading spinners into unique fantasy magic circles.

Each text string deterministically generates a distinct magic circle with runes, alchemical symbols, concentric rings, and polygons — all rendered as resolution-independent SVG.

## Features

- **Deterministic** — same text always produces the same magic circle
- **Framework-agnostic** — Web Component + Programmatic API
- **Lightweight** — ~5KB gzipped, zero dependencies
- **SVG-based** — crisp at any resolution
- **Animated** — determinate progress, indeterminate pulsing, burst completion
- **Customizable** — CSS custom properties for color override

## Install

```bash
npm install @yeonseong/magic-loading
```

## Usage

### Web Component

```html
<script type="module">
  import '@yeonseong/magic-loading';
</script>

<!-- Determinate (progress 0~1) -->
<magic-loading text="Loading..." progress="0.5" size="120"></magic-loading>

<!-- Indeterminate (no progress attribute) -->
<magic-loading text="Please wait" size="120"></magic-loading>
```

#### Attributes

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `text` | `string` | — | Text to hash into a magic circle (required) |
| `progress` | `number \| null` | `null` | Progress 0–1. Omit for indeterminate mode |
| `size` | `number` | `120` | Width/height in pixels |

#### Methods

```js
const el = document.querySelector('magic-loading');
await el.complete(); // trigger burst animation
```

### Programmatic API

```js
import { create } from '@yeonseong/magic-loading';

const loader = create(document.getElementById('container'), {
  text: 'Loading...',
  size: 160,
  progress: 0,
});

loader.setProgress(0.5);
loader.setText('Almost done...');
await loader.complete(); // burst animation
loader.destroy();
```

### CDN (IIFE)

```html
<script src="https://unpkg.com/@yeonseong/magic-loading/dist/index.global.js"></script>
<script>
  const loader = MagicLoading.create(document.body, { text: 'Hello', size: 120 });
</script>
```

## Customization

Override colors with CSS custom properties:

```css
magic-loading {
  --ml-color-primary: #ff6b6b;
  --ml-color-secondary: #ffd93d;
  --ml-color-glow: #ff6b6b;
}
```

## How It Works

1. Input text is hashed with FNV-1a to produce deterministic parameters
2. Parameters control: ring count, polygon sides, glyph set (runes / alchemy / zodiac / geometric), colors, rotation directions
3. SVG is generated with concentric rings, glyphs, inner polygons, and a central symbol
4. Animation adapts to progress — layers activate sequentially, rotation accelerates, glow intensifies

## Glyph Sets

| Set | Symbols |
|-----|---------|
| Elder Futhark | ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ᚷ ᚹ ... |
| Alchemy | ☉ ☽ ☿ ♀ ♂ ♃ ♄ △ ... |
| Zodiac | ♈ ♉ ♊ ♋ ♌ ♍ ♎ ♏ ... |
| Geometric | ✡ ⬡ ◈ △ ☆ ✧ ◇ ◉ ... |

## License

MIT
