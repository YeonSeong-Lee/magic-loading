// GLSL ES 3.00 shaders for the WebGL2 fallback. Mirrors wgsl.ts.
// Reference-style magic circle: central star (pentagram-like) + knot ornaments,
// an inner sawtooth/triangle ring, two dense rune bands and an outer rim that
// doubles as the progress gauge. Every part has a faint undrawn sketch and is
// inscribed clockwise from the top of its own (rotating) ring, led by a bright
// pen tip. Drawn strokes are neon: white core, saturated body, soft halo.
// Uniforms arrive as a flat 16×vec4 block (see uniforms.ts).

export const VERT_GLSL = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

export const FRAG_GLSL = `#version 300 es
precision highp float;

uniform vec4 uData[16];
uniform sampler2D uAtlas;
out vec4 fragColor;

const float HALF_PI = 1.57079633;
const float TAU = 6.28318530718;
const float SKETCH = 0.10;

float triwave(float x) { return abs(fract(x) - 0.5) * 2.0; }

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
  return length(pa - ba * h);
}

// More saturated, leaving headroom for cores to burn white.
vec3 deepen(vec3 c) { return mix(c, c * c, 0.8); }

// Coverage of a line of half-width hw; lines thinner than a pixel dim instead.
float stroke(float d, float hw, float px) {
  return clamp((hw - d) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * hw / px);
}

// A neon line at distance d from its drawn part; whatever else of the whole
// shape (at distance whole) is still undrawn shows as a faint sketch.
vec3 neon(float d, float whole, float hw, float sketch, vec3 ink, float halo, float px) {
  float body = stroke(d, hw, px);
  return ink * (body * 2.6 + halo * (0.30 * exp(-d * 55.0) + 0.10 * exp(-d * 14.0)))
       + vec3(0.75) * stroke(d, hw * 0.4, px)
       + ink * 2.0 * sketch * stroke(whole, hw, px) * (1.0 - body);
}

// Clockwise turn (0..1) from the top of a ring rotated by rot, and its inverse.
float turnOf(float ang, float rot) { return fract((HALF_PI + rot - ang) / TAU); }
vec2 atTurn(float t, float rot) {
  float a = HALF_PI + rot - TAU * t;
  return vec2(cos(a), sin(a));
}

// 1 where the ring is already drawn.
float drawn(float turn, float amount) {
  if (amount >= 0.999) return 1.0;
  if (amount <= 0.0) return 0.0;
  return 1.0 - smoothstep(amount - 0.006, amount, turn);
}

// Distance to the drawn arc of a ring, ends included, so its halo rounds them off.
float arcDist(vec2 p, float turn, float radius, float rot, float amount) {
  if (amount <= 0.0) return 9.0;
  if (amount >= 0.999 || turn <= amount) return abs(length(p) - radius);
  return min(length(p - radius * atTurn(0.0, rot)), length(p - radius * atTurn(amount, rot)));
}

// Only while a ring is in progress does it have a pen tip.
float tipOn(float amount) {
  return smoothstep(0.0, 0.02, amount) * (1.0 - smoothstep(0.97, 1.0, amount));
}

vec3 penTip(vec2 p, vec2 at, vec3 glow) {
  vec2 d = p - at;
  float q = dot(d, d);
  return vec3(1.0) * exp(-q * 3000.0) * 1.6 + glow * exp(-q * 260.0) * 0.9;
}

// Sample the glyph atlas (8×3 grid) at a slot, oriented so the glyph faces
// outward. Returns the sharp glyph and its halo.
vec2 glyphAt(vec2 pos, vec2 center, float cell, float hsize, float ang) {
  vec2 d = pos - center;
  float c = cos(ang), s = sin(ang);
  vec2 rd = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  vec2 local = rd / (2.0 * hsize) + 0.5;
  if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) return vec2(0.0);
  float col = mod(cell, 8.0);
  float row = floor(cell / 8.0);
  vec2 uv = vec2((col + local.x) / 8.0, (row + (1.0 - local.y)) / 3.0);
  return textureLod(uAtlas, uv, 0.0).rg;
}

// Star and knots, drawn edge by edge along the pentagram path.
vec3 starDraw(vec2 p, float R, float knotR, int N, float rot, vec3 col, vec3 glow,
              float amount, float sketch, float halo, float px) {
  int stp = (N - 1) / 2;
  float outline = 1e9, ink = 1e9, knots = 1e9, inkedKnots = 1e9;
  vec3 tip = vec3(0.0);
  for (int k = 0; k < 7; k++) {
    if (k >= N) break;
    // A hexagram is two separate triangles; hop to the second one halfway.
    int s = k * stp + ((N == 6 && k >= 3) ? 1 : 0);
    s = s - (s / N) * N;
    int e = s + stp;
    e = e - (e / N) * N;
    vec2 dirA = atTurn(float(s) / float(N), rot);
    vec2 A = R * dirA;
    vec2 B = R * atTurn(float(e) / float(N), rot);
    float t = clamp(amount * float(N) - float(k), 0.0, 1.0);
    float knot = abs(length(p - knotR * dirA) - 0.02);
    outline = min(outline, sdSegment(p, A, B));
    knots = min(knots, knot);
    if (t > 0.0) {
      vec2 head = mix(A, B, t);
      ink = min(ink, sdSegment(p, A, head));
      inkedKnots = min(inkedKnots, knot);
      if (t < 1.0) tip = penTip(p, head, glow);
    }
  }
  return neon(ink, outline, 0.008, sketch, col, halo, px)
       + neon(inkedKnots, knots, 0.004, sketch, col, halo, px)
       + tip;
}

float teethRadius(float turn, float rIn, float rOut, float count) {
  return mix(rOut, rIn, triwave(turn * count));
}

vec3 bandDraw(vec2 p, float ang, float rin, float rout, float mid, float count,
              float start, float rot, vec3 col, vec3 glow, float amount, float sketch, float halo, float px) {
  float r = length(p);
  float turn = turnOf(ang, rot);
  // A firm edge outside, a hairline inside
  vec3 e = neon(arcDist(p, turn, rout, rot, amount), abs(r - rout), 0.007, sketch, col, halo, px)
         + neon(arcDist(p, turn, rin, rot, amount), abs(r - rin), 0.0035, sketch, col, halo * 0.6, px);
  if (r > rin && r < rout) {
    // Slots are evenly spaced, so only the nearest rune can cover this pixel.
    float j = mod(floor(turn * count + 0.5), count);
    vec2 dir = atTurn(j / count, rot);
    float cell = mod(start + j * 7.0, 24.0);
    vec2 g = glyphAt(p, mid * dir, cell, (rout - rin) * 0.40, rot - TAU * j / count);
    float lead = amount * count - j; // runes drawn since this one
    float on = clamp(lead, 0.0, 1.0);
    float flare = on * exp(-max(lead, 0.0) * 0.5) * tipOn(amount);
    e += g.x * (col * max(sketch, on) * 2.4 + vec3(1.0) * (on * 0.35 + flare * 1.4));
    e += g.y * col * on * (0.35 * halo + flare);
  }
  vec2 head = atTurn(amount, rot);
  e += (penTip(p, rin * head, glow) + penTip(p, rout * head, glow)) * tipOn(amount);
  return e;
}

// Motes of light drifting up through the circle, each on its own loop.
vec3 motes(vec2 p, float time, float strength, vec3 ink, float px) {
  vec3 e = vec3(0.0);
  float s = max(0.007, px * 0.7);
  for (int i = 0; i < 16; i++) {
    float n = float(i);
    float cycle = time * (0.10 + 0.13 * fract(n * 0.755)) + fract(n * 0.618);
    float phase = fract(cycle);
    float x = fract(n * 0.618 + floor(cycle) * 0.382) * 1.5 - 0.75;
    vec2 at = vec2(x + 0.03 * sin(phase * 9.0 + n), mix(-0.75, 0.85, phase));
    vec2 d = p - at;
    float q = dot(d, d) / (s * s);
    float life = smoothstep(0.0, 0.2, phase) * (1.0 - smoothstep(0.55, 1.0, phase));
    if (q < 50.0) e += (vec3(0.9) * exp(-q) + ink * 0.8 * exp(-q * 0.12)) * life;
  }
  return e * strength;
}

void main() {
  vec2 iRes = uData[0].xy;
  float time = uData[0].z;
  float sketch = SKETCH * uData[1].x;
  float iBurst = uData[1].y;
  float iCore = uData[1].w;
  float exposure = uData[2].w;
  vec3 colP = deepen(uData[2].xyz);
  vec3 colS = deepen(uData[3].xyz);
  vec3 colG = uData[4].xyz;
  vec3 deepG = deepen(colG);
  float halo = 0.7 + 0.5 * uData[1].z;
  vec4 star = uData[5];   // points, radius, rot, knotRadius
  vec4 teeth = uData[6];  // count, inner, outer, rot
  vec4 b0 = uData[7];     // count, inner, outer, rot
  vec4 b1 = uData[8];
  vec4 bm = uData[9];     // mid0, mid1, start0, start1
  vec4 rim = uData[10];   // starCircle, rim, tip turn, tip strength
  vec4 op = uData[11];    // band0, band1, teeth, star
  vec4 amt = uData[12];   // star, teeth, band0, band1
  vec4 gauge = uData[13]; // drawn, opacity, motes, shimmer

  vec2 p = (gl_FragCoord.xy / iRes) * 2.0 - 1.0;
  float r = length(p);
  if (r >= 1.0) { fragColor = vec4(0.0); return; }
  float ang = atan(p.y, p.x);
  float px = 2.0 / iRes.y;

  vec3 emis = vec3(0.0);

  // Central star + knots (secondary accent) + circumscribed circle (primary)
  emis += op.w * starDraw(p, star.y, star.w, int(star.x + 0.5), star.z, colS, colG, amt.x, sketch, halo, px);
  emis += op.w * neon(arcDist(p, turnOf(ang, star.z), rim.x, star.z, amt.x), abs(r - rim.x), 0.005, sketch, colP, halo, px);

  // Inner sawtooth / triangle ring
  float tt = turnOf(ang, teeth.w);
  float saw = abs(r - teethRadius(tt, teeth.y, teeth.z, teeth.x));
  emis += op.z * neon(mix(1.0, saw, drawn(tt, amt.y)), saw, 0.0045, sketch, colP, halo * 0.6, px);
  emis += op.z * penTip(p, teethRadius(amt.y, teeth.y, teeth.z, teeth.x) * atTurn(amt.y, teeth.w), colG) * tipOn(amt.y);

  // Two dense rune bands
  emis += op.x * bandDraw(p, ang, b0.y, b0.z, bm.x, b0.x, bm.z, b0.w, colP, colG, amt.z, sketch, halo, px);
  emis += op.y * bandDraw(p, ang, b1.y, b1.z, bm.y, b1.x, bm.w, b1.w, colP, colG, amt.w, sketch, halo, px);

  // Outer rim: the literal progress gauge, fixed to 12 o'clock
  emis += gauge.y * neon(arcDist(p, turnOf(ang, 0.0), rim.y, 0.0, gauge.x), abs(r - rim.y), 0.015, sketch, colP, halo * 1.4, px);
  emis += gauge.y * penTip(p, rim.y * atTurn(rim.z, 0.0), colG) * rim.w;

  // Energy wandering along the lines
  emis *= 1.0 + 0.16 * gauge.w * sin(ang * 3.0 - time * 1.7 + r * 12.0);

  // Subtle center glow for life
  emis += deepG * exp(-r * r * 14.0) * iCore * 0.45;

  emis += motes(p, time, gauge.z, deepG, px);

  // Completion shockwave + flash
  if (iBurst >= 0.0) {
    float inside = 1.0 - smoothstep(0.8, 1.0, r);
    float shockR = clamp(iBurst, 0.0, 1.3) * 0.95;
    float sd = abs(r - shockR);
    emis += colG * exp(-sd * sd * 130.0) * max(0.0, 1.0 - iBurst * 0.7) * 2.0 * inside;
    emis += colG * max(0.0, 0.3 - iBurst) * 1.8 * inside;
  }

  // Nothing may touch the canvas edge, or its square outline shows.
  emis *= 1.0 - smoothstep(0.88, 1.0, r);

  vec3 col = vec3(1.0) - exp(-emis * exposure);
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  fragColor = vec4(col, a);
}`;
