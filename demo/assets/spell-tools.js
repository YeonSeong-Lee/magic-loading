// Keep the spell in the fragment, separate from both the server and page anchors.
export function spellLink({ text, variant, palette, colors, progress, loop, tilt, size, renderer }) {
  const hash = new URLSearchParams({ spell: text, variant, palette, progress, tilt });
  if (palette === 'custom') hash.set('colors', colors.join(','));
  if (loop) hash.set('loop', '1');
  if (size) hash.set('size', size);
  if (renderer !== 'auto') hash.set('renderer', renderer);
  const url = new URL(location.href);
  url.hash = hash.toString();
  return url.href;
}

export function readSpell(hash, palettes) {
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has('spell')) return null;
  const choice = (name, choices) => choices.includes(params.get(name)) ? params.get(name) : choices[0];
  function number(name, min, max, fallback) {
    const n = Number(params.get(name));
    return params.get(name) && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  }
  let palette = choice('palette', [...Object.keys(palettes), 'derived', 'custom']);
  const colors = (params.get('colors') || '').split(',');
  if (palette === 'custom' && (colors.length !== 3 || !colors.every(c => /^#[0-9a-f]{6}$/i.test(c)))) {
    palette = 'Amethyst';
  }
  return {
    text: params.get('spell').replace(/[\r\n]/g, '').slice(0, 80),
    variant: choice('variant', ['summon', 'alchemy', 'seal', 'auto']),
    palette, colors,
    progress: number('progress', 0, 100, 100),
    loop: params.get('loop') === '1',
    tilt: number('tilt', 0, 70, 0),
    size: number('size', 60, 840, undefined),
    renderer: choice('renderer', ['auto', 'webgpu', 'webgl']),
  };
}

export function codeFor(format, spell) {
  const { text, variant, size = 160, progress, loop, tilt, colors, renderer } = spell;
  const options = { text: text || ' ', variant, size };
  if (tilt) options.tilt = tilt;
  if (loop) options.indeterminate = true;
  else options.value = progress / 100;
  if (renderer !== 'auto') options.renderer = renderer;
  const style = colors?.map((color, i) =>
    '--ml-color-' + ['primary', 'secondary', 'glow'][i] + ': ' + color + ';'
  ).join(' ');
  // Honor a large size even in projects still using the fixed-width 0.4.0 canvas.
  const fit = size > 160 ? `${format === 'vue' ? '' : 'const '}fit = new ResizeObserver(([entry]) => {
  const width = Math.floor(entry.contentRect.width);
  if (width > 0) loader.size = Math.min(${size}, width);
});
fit.observe(loader.parentElement);` : '';
  const indent = (code, spaces) => code.split('\n').map(line => ' '.repeat(spaces) + line).join('\n');

  if (format === 'html') {
    const tag = document.createElement('magic-loading');
    for (const [name, value] of Object.entries(options)) tag.setAttribute(name, value === true ? '' : value);
    if (style) tag.setAttribute('style', style);
    const markup = tag.outerHTML.replace('<magic-loading ', '<magic-loading\n  ')
      .replace(/" (?=[a-z]+=)/g, '"\n  ').replace('></magic-loading>', '\n></magic-loading>');
    const resize = fit ? `
<script>
{
  const loader = document.currentScript.previousElementSibling;
${indent(fit, 2)}
}
</script>` : '';
    return '<script src="https://unpkg.com/@yeonseong/magic-loading@0.4/dist/index.global.js"></script>\n\n' + markup + resize;
  }

  // Keep user text inside a JS string even in a Vue single-file component.
  const props = JSON.stringify(options, null, 2).replaceAll('<', '\\u003c');
  const setup = 'const loader = create(' + (format === 'react' ? 'host.current' : 'host.value') + ', ' + props + ');' +
    (style ? '\nloader.style.cssText = ' + JSON.stringify(style) + ';' : '') + (fit ? '\n' + fit : '');
  const entry = "import { create } from '@yeonseong/magic-loading';";
  if (format === 'react') {
    return `import { useEffect, useRef } from 'react';
${entry}

export default function SpellLoader() {
  const host = useRef(null);
  useEffect(() => {
${indent(setup, 4)}
    return () => ${fit ? '{ fit.disconnect(); loader.remove(); }' : 'loader.remove()'};
  }, []);
  return <div ref={host} />;
}`;
  }
  return `<script setup>
import { onMounted, ${fit ? 'onBeforeUnmount, ' : ''}ref } from 'vue';
${entry}

const host = ref(null);${fit ? '\nlet fit;' : ''}
onMounted(() => {
${indent(setup, 2)}
});${fit ? '\nonBeforeUnmount(() => fit.disconnect());' : ''}
</script>

<template><div ref="host"></div></template>`;
}
