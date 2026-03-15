import type { MagicCircleParams } from './types.js';
import { createSvgElement, createSvgRoot, polarToCartesian, describePolygon } from '../renderer/svg.js';
import { pickGlyphs } from '../glyphs/runes.js';

let filterIdCounter = 0;

export function generateMagicCircle(
  params: MagicCircleParams,
  size: number,
): SVGSVGElement {
  const CX = 100;
  const CY = 100;
  const filterId = `ml-glow-${filterIdCounter++}`;

  const svg = createSvgRoot(size);
  svg.style.setProperty('--ml-color-primary', `hsl(${params.primaryHue}, 80%, 65%)`);
  svg.style.setProperty('--ml-color-secondary', `hsl(${params.secondaryHue}, 70%, 55%)`);
  svg.style.setProperty('--ml-color-glow', `hsl(${params.primaryHue}, 90%, 70%)`);

  // <defs> with glow filter
  const defs = createSvgElement('defs');
  const filter = createSvgElement('filter', {
    id: filterId,
    x: '-50%',
    y: '-50%',
    width: '200%',
    height: '200%',
  });
  const blur = createSvgElement('feGaussianBlur', {
    in: 'SourceGraphic',
    stdDeviation: '2',
    result: 'blur',
  });
  const merge = createSvgElement('feMerge');
  const mergeBlur = createSvgElement('feMergeNode', { in: 'blur' });
  const mergeSource = createSvgElement('feMergeNode', { in: 'SourceGraphic' });
  merge.appendChild(mergeBlur);
  merge.appendChild(mergeSource);
  filter.appendChild(blur);
  filter.appendChild(merge);
  defs.appendChild(filter);
  svg.appendChild(defs);

  // Rings (outermost first)
  const ringSpacing = 60 / params.ringCount;
  for (let i = 0; i < params.ringCount; i++) {
    const radius = 90 - i * ringSpacing;
    const g = createSvgElement('g');
    g.classList.add('ml-ring');
    g.dataset.ring = String(i);
    g.style.opacity = '0.15';
    g.style.willChange = 'transform, opacity';

    // Decorative circle
    const circle = createSvgElement('circle', {
      cx: String(CX),
      cy: String(CY),
      r: String(radius),
      fill: 'none',
      'stroke-width': i === 0 ? '1.5' : '1',
      'stroke-dasharray': i % 2 === 0 ? '6 3' : '2 4',
    });
    circle.style.stroke = 'var(--ml-color-primary)';
    g.appendChild(circle);

    // Glyphs around the ring
    const glyphCount = params.glyphsPerRing[i];
    const glyphs = pickGlyphs(params.glyphSetIndex, glyphCount, params.seed + i);
    for (let j = 0; j < glyphCount; j++) {
      const angle = (360 / glyphCount) * j;
      const { x, y } = polarToCartesian(CX, CY, radius, angle);
      const text = createSvgElement('text', {
        x: String(x),
        y: String(y),
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': i === 0 ? '10' : '8',
      });
      text.style.fill = 'var(--ml-color-primary)';
      text.textContent = glyphs[j];
      g.appendChild(text);
    }

    g.setAttribute('filter', `url(#${filterId})`);
    svg.appendChild(g);
  }

  // Inner polygon
  const polyG = createSvgElement('g');
  polyG.classList.add('ml-polygon');
  polyG.style.opacity = '0.15';
  polyG.style.willChange = 'transform, opacity';
  const polyRadius = 90 - params.ringCount * ringSpacing - 5;
  const polyPath = createSvgElement('path', {
    d: describePolygon(CX, CY, polyRadius, params.polygonSides, 0),
    fill: 'none',
    'stroke-width': '1.2',
  });
  polyPath.style.stroke = 'var(--ml-color-secondary)';
  polyG.appendChild(polyPath);

  // Secondary inner polygon (rotated)
  if (params.polygonSides >= 4) {
    const innerPolyPath = createSvgElement('path', {
      d: describePolygon(CX, CY, polyRadius * 0.7, params.polygonSides, 360 / params.polygonSides / 2),
      fill: 'none',
      'stroke-width': '0.8',
    });
    innerPolyPath.style.stroke = 'var(--ml-color-secondary)';
    polyG.appendChild(innerPolyPath);
  }

  polyG.setAttribute('filter', `url(#${filterId})`);
  svg.appendChild(polyG);

  // Central symbol
  const centerG = createSvgElement('g');
  centerG.classList.add('ml-center');
  centerG.style.opacity = '0.15';
  centerG.style.willChange = 'transform, opacity';
  const centralGlyphs = pickGlyphs(params.glyphSetIndex, 24, params.seed);
  const centralText = createSvgElement('text', {
    x: String(CX),
    y: String(CY),
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-size': '18',
  });
  centralText.style.fill = 'var(--ml-color-primary)';
  centralText.textContent = centralGlyphs[params.centralSymbolIndex % centralGlyphs.length];
  centerG.appendChild(centralText);
  centerG.setAttribute('filter', `url(#${filterId})`);
  svg.appendChild(centerG);

  return svg;
}
