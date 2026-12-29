const $ = id => document.getElementById(id);
const circle = $('circle');
const editor = $('editor');
const dial = $('interactive-preview');
const sky = dial.parentElement;
const journey = $('journey');
const terrace = $('terrace');
const surface = $('surface');
const spell = $('text-input');
const progress = $('progress-slider');
const tilt = $('tilt-slider');
const size = $('size-slider');
const renderer = $('renderer');
const loop = $('loop-btn');
const castButton = $('complete-btn');
const motion = matchMedia('(prefers-reduced-motion: reduce)');

let noticeTimer;
function notify(message) {
  clearTimeout(noticeTimer);
  $('notice').textContent = message;
  noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, 2400);
}

function updateRange(slider, output, unit) {
  const fraction = (slider.valueAsNumber - slider.min) / (slider.max - slider.min);
  slider.style.setProperty('--fill', fraction * 100 + '%');
  $(output).value = slider.value + unit;
}

function drawProgress() {
  updateRange(progress, 'progress-value', '%');
  if (loop.getAttribute('aria-pressed') === 'true') {
    circle.indeterminate = true;
    $('progress-value').value = 'Loop';
  } else {
    circle.value = progress.valueAsNumber / 100;
  }
}

let descent = 0;
function previewTilt() {
  const angle = tilt.valueAsNumber;
  const preview = angle + Math.round((Number(tilt.max) - angle) * descent * 10) / 10;
  if (circle.getAttribute('tilt') !== String(preview)) circle.tilt = preview;
}
function drawTilt() {
  updateRange(tilt, 'tilt-value', '°');
  previewTilt();
  dial.classList.toggle('tilted', tilt.valueAsNumber > 5);
}

function setProgress() {
  loop.setAttribute('aria-pressed', 'false');
  drawProgress();
}
progress.oninput = setProgress;
loop.onclick = () => {
  loop.setAttribute('aria-pressed', String(!circle.indeterminate));
  drawProgress();
};
tilt.oninput = drawTilt;

// The preview normally fits the stage. Keep an explicit size across rotations.
let preferredSize;
function fit() {
  const available = sky.clientWidth;
  if (!available) return;
  size.max = available;
  size.value = preferredSize ?? available;
  updateRange(size, 'size-value', ' px');
  dial.style.width = size.value + 'px';
  if (circle.size !== size.valueAsNumber) circle.size = size.valueAsNumber;
  if (descent) updateJourney();
}
new ResizeObserver(fit).observe(sky);
size.oninput = () => {
  preferredSize = size.valueAsNumber;
  fit();
};
$('fit').onclick = () => {
  preferredSize = undefined;
  fit();
  $('settings-dialog').close();
};

// Runes, inner figure and the burst each use a separate shader color.
const palettes = {
  Amethyst: ['#a67aff', '#ffe0a0', '#bf89ff'],
  Sapphire: ['#578aff', '#9aeaff', '#77aeff'],
  Frost: ['#4bdcff', '#dbefff', '#80eeff'],
  Jade: ['#43e5ae', '#e6ff97', '#73ffc3'],
  Amber: ['#ffb24f', '#fff5bb', '#ffb86c'],
  Rose: ['#ff6c9d', '#ffc6ce', '#ff80a2'],
};
const channels = ['primary', 'secondary', 'glow'];
const pickers = channels.map(channel => $('pick-' + channel));

function applyPalette(name) {
  const colors = name === 'custom' ? pickers.map(input => input.value) : palettes[name];
  channels.forEach((channel, i) => {
    circle.style.setProperty('--ml-color-' + channel, colors?.[i] ?? '');
    if (colors) pickers[i].value = colors[i];
  });
  dial.style.setProperty('--aura', colors?.[2] ?? '#917ae4');
  $('derived').setAttribute('aria-pressed', String(!colors));
  for (const button of $('colors').children) {
    button.setAttribute('aria-pressed', String((button.dataset.color ?? 'custom') === name));
  }
}

for (const [name, [primary]] of Object.entries(palettes)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.title = name;
  button.setAttribute('aria-label', name);
  button.style.setProperty('--swatch', primary);
  button.dataset.color = name;
  button.onclick = () => applyPalette(name);
  $('colors').insertBefore(button, $('colors').lastElementChild);
}
pickers.forEach(input => { input.oninput = () => applyPalette('custom'); });
$('derived').onclick = () => {
  applyPalette('derived');
  $('palette').close();
};

// In auto mode the component falls back to WebGL. Report an unsupported
// explicit choice instead of leaving the previous renderer's name on screen.
let backendTimer;
function awaitingRenderer() {
  clearTimeout(backendTimer);
  backendTimer = setTimeout(() => {
    $('status').classList.remove('live');
    $('backend-badge').textContent = 'CSS fallback';
    $('renderer-info').textContent = 'No GPU renderer available. The preview uses a simple pulse.';
    if (renderer.value !== 'auto') {
      renderer.value = 'auto';
      $('renderer-info').textContent = 'That renderer is unavailable. Trying Auto.';
      renderSpell();
    }
  }, 3500);
}
circle.addEventListener('ready', event => {
  clearTimeout(backendTimer);
  const name = event.detail.renderer === 'webgpu' ? 'WebGPU' : 'WebGL';
  $('backend-badge').textContent = name;
  $('status').classList.add('live');
  $('renderer-info').textContent = 'Currently using ' + name + '. Auto tries WebGPU first, then WebGL.';
});

let typeTimer;
function renderSpell() {
  clearTimeout(typeTimer);
  const text = spell.value || ' ';
  const variant = editor.elements.variant.value;
  if (circle.text === text && circle.variant === variant && circle.getAttribute('renderer') === renderer.value) return;
  awaitingRenderer();
  circle.text = text;
  circle.variant = variant;
  circle.setAttribute('renderer', renderer.value);
}
// Don't restart the GPU inscription for every intermediate IME keystroke.
spell.oninput = () => {
  clearTimeout(typeTimer);
  typeTimer = setTimeout(renderSpell, 110);
};
renderer.onchange = renderSpell;
editor.onchange = renderSpell;
const spells = {
  Stardust: ['summon', 'Amethyst'],
  'Solar Flare': ['alchemy', 'Amber'],
  Moonrise: ['seal', 'Frost'],
  Aurora: ['summon', 'Jade'],
  Celestia: ['alchemy', 'Rose'],
  Eclipse: ['seal', 'Sapphire'],
};
function selectSpell(name) {
  const [variant, palette] = spells[name];
  spell.value = name;
  editor.elements.variant.value = variant;
  applyPalette(palette);
  progress.value = 100;
  setProgress();
  renderSpell();
}
$('random').onclick = () => {
  const choices = Object.keys(spells).filter(name => name !== spell.value);
  selectSpell(choices[Math.floor(Math.random() * choices.length)]);
};
document.querySelectorAll('[data-spell]').forEach(button => {
  button.onclick = () => {
    selectSpell(button.dataset.spell);
    $('guide').close();
  };
});
function reset() {
  preferredSize = undefined;
  renderer.value = 'auto';
  fit();
  selectSpell('Stardust');
  tilt.value = 0;
  drawTilt();
}
editor.onreset = event => {
  event.preventDefault();
  reset();
};
reset();

// The shader's shockwave ends at the canvas bounds. Carry a few embers
// past that edge, using the same timing as the flash in burstAt().
function scatter() {
  if (motion.matches) return;
  const slope = circle.tilt / Number(tilt.max);
  const origin = circle.size * .17 * slope;
  for (let i = 0; i < 54; i++) {
    const spark = document.createElement('i');
    spark.className = 'spark';
    const angle = (i + Math.random()) * 2 * Math.PI / 54;
    const radius = circle.size * (.35 + .28 * Math.random());
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius * (1 - .7 * slope);
    const lift = 20 + slope * circle.size * Math.random() * .48;
    spark.style.setProperty('--diameter', 1 + Math.random() * 4 + 'px');
    dial.append(spark);
    spark.animate([
      { transform: `translateY(${origin}px) scale(.4)`, opacity: 0 },
      { transform: `translate(${x * .7}px, ${origin + y * .7 - lift * .15}px)`, opacity: 1, offset: .3 },
      { transform: `translate(${x}px, ${origin + y - lift}px) scale(.35)`, opacity: 0 },
    ], { delay: 180, duration: 750 + Math.random() * 550, fill: 'both', easing: 'cubic-bezier(.23,1,.32,1)' })
      .onfinish = () => spark.remove();
  }
}

async function cast() {
  if (castButton.hasAttribute('aria-busy')) return;
  renderSpell();
  scatter();
  castButton.setAttribute('aria-busy', 'true');
  castButton.querySelector('span').textContent = 'Casting…';
  try {
    await circle.complete();
    circle.reset();
    if (motion.matches) notify('Spell cast. Reduced motion is on.');
  } finally {
    castButton.removeAttribute('aria-busy');
    castButton.querySelector('span').textContent = 'Cast spell';
  }
}
editor.onsubmit = event => {
  event.preventDefault();
  cast();
};

// Use a native click for tap, keyboard and assistive technology. Suppress
// only the click produced by a drag, including one that ends outside the ring.
let drag;
surface.onpointerdown = event => {
  if (descent || !event.isPrimary || event.button !== 0) return;
  surface.setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, y: event.clientY, start: circle.tilt, moved: false };
};
surface.onpointermove = event => {
  if (drag?.id !== event.pointerId) return;
  const distance = event.clientY - drag.y;
  if (!drag.moved && Math.abs(distance) < 5) return;
  drag.moved = true;
  const delta = distance * 150 / Math.max(240, circle.size);
  tilt.value = Math.round(drag.start === 0 ? Math.abs(delta) : drag.start + delta);
  drawTilt();
};
surface.onpointerup = () => { if (drag) drag.id = null; };
surface.onpointercancel = () => { drag = null; };
surface.onclick = event => {
  if (!drag?.moved || event.detail === 0) cast();
  drag = null;
};
if (matchMedia('(pointer: coarse)').matches) $('gesture').textContent = 'Tap';

// Keep the poster local until the visitor explicitly starts playback.
const playVideo = $('play-video');
playVideo.onclick = event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const player = document.createElement('iframe');
  player.title = 'Magic Loading video';
  player.allow = 'autoplay; encrypted-media; picture-in-picture';
  player.allowFullscreen = true;
  player.referrerPolicy = 'strict-origin-when-cross-origin';
  player.src = 'https://www.youtube-nocookie.com/embed' + playVideo.pathname + '?autoplay=1&playsinline=1';
  playVideo.replaceWith(player);
  player.focus();
};

function toggleFocus() {
  const focus = document.body.classList.toggle('focus');
  if (focus) document.querySelector('#video iframe')?.replaceWith(playVideo);
  $('focus').querySelector('span').textContent = focus ? 'Exit focus' : 'Focus mode';
  $('focus').querySelector('use').setAttribute('href', focus ? '#collapse' : '#expand');
  window.scrollTo(0, 0);
}
$('focus').onclick = toggleFocus;
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.querySelector('dialog[open]') && document.body.classList.contains('focus')) toggleFocus();
});

// Start only after the last controls are in view. Use transforms so scrolling
// never reallocates the GPU textures. The terrace then leaves in normal flow.
let armed = true;
let released = false;
function updateJourney(scrolling = false) {
  document.body.classList.toggle('scrolled', window.scrollY > 65);
  const height = terrace.offsetHeight;
  const bottom = Math.round($('demo').getBoundingClientRect().bottom);
  const travel = height ? Math.max(0, 1 - bottom / height) : 0;
  if (scrolling && released && travel >= 1) return;
  released = travel >= 1;
  if (travel < .25) armed = true;
  if (!travel && !descent) return;

  const t = Math.min(1, travel / .8);
  descent = t * t * (3 - 2 * t);
  if (!travel) {
    journey.classList.remove('descending', 'immersive', 'landed');
    previewTilt();
    dial.style.transform = '';
    terrace.style.transform = '';
    terrace.style.opacity = '';
    return;
  }

  const box = sky.getBoundingClientRect();
  const scale = box.width / sky.offsetWidth;
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const sticky = getComputedStyle(sky.parentElement).position === 'sticky';
  const startY = sticky ? Math.max(y, sky.offsetTop + box.height / 2) : y + height - bottom;
  const width = document.documentElement.clientWidth;
  const zoom = 1 + (Math.min(width * 1.07, height * .97) / box.width - 1) * descent;
  // At 70 degrees the shader projects the rim 17% below the canvas center.
  const ground = height * .83 - circle.size * scale * zoom * .17;
  const dx = (width / 2 - x) * descent;
  const dy = startY + (ground - startY) * descent + Math.min(0, bottom) - y;
  const controls = Math.max(0, 1 - travel / .16);
  journey.classList.add('descending');
  journey.classList.toggle('immersive', controls === 0);
  journey.classList.toggle('landed', t === 1);
  journey.style.setProperty('--controls', controls);
  journey.style.setProperty('--backplate', Math.max(0, 2 - travel / .16));
  previewTilt();
  dial.style.transform = `translate3d(${dx / scale}px, ${dy / scale}px, 0) scale(${zoom})`;
  terrace.style.transform = `translateY(${-Math.max(0, bottom)}px)`;
  terrace.style.opacity = descent;

  // Skipping straight to the video or guide must not fire an offscreen spell.
  if (armed && t === 1) {
    armed = false;
    if (scrolling && bottom > -height * .15 && !document.hidden && !document.querySelector('dialog[open]')) cast();
  }
}
let scrollFrame;
window.addEventListener('scroll', () => {
  if (scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = undefined;
    updateJourney(true);
  });
}, { passive: true });
const layout = new ResizeObserver(() => updateJourney());
layout.observe($('demo'));
layout.observe(terrace);

// Serialize the actual element so a copied example always matches the preview.
function showCode() {
  renderSpell();
  const example = circle.cloneNode(false);
  example.removeAttribute('id');
  example.removeAttribute('label');
  example.tilt = tilt.valueAsNumber;
  if (example.indeterminate) example.removeAttribute('value');
  if (example.getAttribute('renderer') === 'auto') example.removeAttribute('renderer');
  if (!example.tilt) example.removeAttribute('tilt');
  const markup = example.outerHTML.replace('<magic-loading ', '<magic-loading\n  ')
    .replace(/" (?=[a-z]+=)/g, '"\n  ').replace('></magic-loading>', '\n></magic-loading>');
  $('snippet').textContent =
    '<script src="https://unpkg.com/@yeonseong/magic-loading@0.4.0/dist/index.global.js"></script>\n\n' +
    markup;
  $('copy-btn').querySelector('span').textContent = 'Copy code';
}
document.querySelectorAll('[data-copy]').forEach(button => {
  const code = $(button.dataset.copy);
  const label = button.querySelector('span');
  button.onclick = async () => {
    let message = 'Copied!';
    try {
      await navigator.clipboard.writeText(code.textContent);
    } catch {
      window.getSelection().selectAllChildren(code);
      message = 'Select and copy manually';
    }
    if (label) label.textContent = message;
    else notify(message);
  };
});

document.querySelectorAll('[data-open]').forEach(button => {
  button.onclick = () => {
    if (button.dataset.open === 'export') showCode();
    $(button.dataset.open).showModal();
  };
});
document.querySelectorAll('dialog').forEach(dialog => {
  const close = document.createElement('button');
  close.className = 'close';
  close.setAttribute('aria-label', 'Close');
  close.innerHTML = '<svg><use href="#close"/></svg>';
  close.onclick = () => dialog.close();
  dialog.prepend(close);
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  };
});
