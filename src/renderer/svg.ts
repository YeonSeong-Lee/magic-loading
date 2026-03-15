const SVG_NS = 'http://www.w3.org/2000/svg';

export function createSvgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag) as SVGElementTagNameMap[K];
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

export function createSvgRoot(size: number): SVGSVGElement {
  return createSvgElement('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 200 200',
    width: String(size),
    height: String(size),
  });
}

export function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

export function describePolygon(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotationDeg: number,
): string {
  const points: string[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = rotationDeg + (360 / sides) * i;
    const { x, y } = polarToCartesian(cx, cy, radius, angle);
    points.push(`${x},${y}`);
  }
  return `M${points.join('L')}Z`;
}
