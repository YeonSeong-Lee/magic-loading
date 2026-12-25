// GLSL ES 3.00 shaders for the WebGL2 fallback. Mirrors wgsl.ts.
// Reference-style magic circle: central star (pentagram-like) + knot ornaments,
// an inner sawtooth/triangle ring, two dense rune bands and an outer rim that
// doubles as the progress gauge. Every part has a faint undrawn sketch and is
// inscribed clockwise from the top of its own (rotating) ring, led by a bright
// pen tip. Uniforms arrive as a flat 16×vec4 block (see uniforms.ts).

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

float stroke(float d, float hw, float aa) { return 1.0 - smoothstep(hw, hw + aa, d); }

float circ(vec2 p, float r, float hw, float aa) { return stroke(abs(length(p) - r), hw, aa); }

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

// Only while a ring is in progress does it have a pen tip.
float tipOn(float amount) {
  return smoothstep(0.0, 0.02, amount) * (1.0 - smoothstep(0.97, 1.0, amount));
}

vec3 penTip(vec2 p, vec2 at, vec3 glow) {
  vec2 d = p - at;
  float q = dot(d, d);
  return vec3(1.0) * exp(-q * 3000.0) * 1.6 + glow * exp(-q * 260.0) * 0.9;
}

// Sample the glyph atlas (8×3 grid) at a slot, oriented so the glyph faces outward.
float glyphAlpha(vec2 pos, vec2 center, float cell, float hsize, float ang) {
  vec2 d = pos - center;
  float c = cos(ang), s = sin(ang);
  vec2 rd = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  vec2 local = rd / (2.0 * hsize) + 0.5;
  if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) return 0.0;
  float col = mod(cell, 8.0);
  float row = floor(cell / 8.0);
  vec2 uv = vec2((col + local.x) / 8.0, (row + (1.0 - local.y)) / 3.0);
  return textureLod(uAtlas, uv, 0.0).a;
}

// Star and knots, drawn edge by edge along the pentagram path.
vec3 starDraw(vec2 p, float R, float knotR, int N, float rot, vec3 col, vec3 glow,
              float amount, float sketch, float aa) {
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
  float faint = max(stroke(outline, 0.012, aa), stroke(knots, 0.006, aa));
  float solid = stroke(ink, 0.012, aa) + stroke(inkedKnots, 0.006, aa);
  return col * max(faint * sketch, solid) + tip;
}

float teethRadius(float turn, float rIn, float rOut, float count) {
  return mix(rOut, rIn, triwave(turn * count));
}

vec3 bandDraw(vec2 p, float ang, float rin, float rout, float mid, float count,
              float start, float rot, vec3 col, vec3 glow, float amount, float sketch, float aa) {
  float r = length(p);
  float turn = turnOf(ang, rot);
  vec3 e = col * (circ(p, rin, 0.008, aa) + circ(p, rout, 0.008, aa)) * max(sketch, drawn(turn, amount));
  if (r > rin && r < rout) {
    // Slots are evenly spaced, so only the nearest rune can cover this pixel.
    float j = mod(floor(turn * count + 0.5), count);
    vec2 dir = atTurn(j / count, rot);
    float cell = mod(start + j * 7.0, 24.0);
    float g = glyphAlpha(p, mid * dir, cell, (rout - rin) * 0.40, rot - TAU * j / count);
    float lead = amount * count - j; // runes drawn since this one
    float on = clamp(lead, 0.0, 1.0);
    float flare = on * exp(-max(lead, 0.0) * 0.5) * tipOn(amount);
    e += g * (col * max(sketch * 1.4, on) * 1.25 + vec3(1.0) * flare * 1.4);
  }
  vec2 head = atTurn(amount, rot);
  e += (penTip(p, rin * head, glow) + penTip(p, rout * head, glow)) * tipOn(amount);
  return e;
}

void main() {
  vec2 iRes = uData[0].xy;
  float sketch = SKETCH * uData[1].x;
  float iBurst = uData[1].y;
  float iCore = uData[1].w;
  vec3 colP = uData[2].xyz;
  float exposure = uData[2].w;
  vec3 colS = uData[3].xyz;
  vec3 colG = uData[4].xyz;
  vec4 star = uData[5];   // points, radius, rot, knotRadius
  vec4 teeth = uData[6];  // count, inner, outer, rot
  vec4 b0 = uData[7];     // count, inner, outer, rot
  vec4 b1 = uData[8];
  vec4 bm = uData[9];     // mid0, mid1, start0, start1
  vec4 rim = uData[10];   // starCircle, rim, tip turn, tip strength
  vec4 op = uData[11];    // band0, band1, teeth, star
  vec4 amt = uData[12];   // star, teeth, band0, band1
  vec4 gauge = uData[13]; // drawn, opacity

  vec2 p = (gl_FragCoord.xy / iRes) * 2.0 - 1.0;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float aa = (2.0 / iRes.y) * 1.5;

  vec3 emis = vec3(0.0);

  // Central star + knots (secondary accent) + circumscribed circle (primary)
  emis += op.w * starDraw(p, star.y, star.w, int(star.x + 0.5), star.z, colS, colG, amt.x, sketch, aa);
  emis += op.w * colP * circ(p, rim.x, 0.009, aa) * max(sketch, drawn(turnOf(ang, star.z), amt.x));

  // Inner sawtooth / triangle ring
  float tt = turnOf(ang, teeth.w);
  float saw = stroke(abs(r - teethRadius(tt, teeth.y, teeth.z, teeth.x)), 0.008, aa);
  emis += op.z * colP * saw * max(sketch, drawn(tt, amt.y));
  emis += op.z * penTip(p, teethRadius(amt.y, teeth.y, teeth.z, teeth.x) * atTurn(amt.y, teeth.w), colG) * tipOn(amt.y);

  // Two dense rune bands
  emis += op.x * bandDraw(p, ang, b0.y, b0.z, bm.x, b0.x, bm.z, b0.w, colP, colG, amt.z, sketch, aa);
  emis += op.y * bandDraw(p, ang, b1.y, b1.z, bm.y, b1.x, bm.w, b1.w, colP, colG, amt.w, sketch, aa);

  // Outer rim: the literal progress gauge, fixed to 12 o'clock
  emis += gauge.y * colP * circ(p, rim.y, 0.014, aa) * max(sketch, 1.2 * drawn(turnOf(ang, 0.0), gauge.x));
  emis += gauge.y * penTip(p, rim.y * atTurn(rim.z, 0.0), colG) * rim.w;

  // Subtle center glow for life
  emis += colG * exp(-r * r * 40.0) * iCore * 0.35;

  // Completion shockwave + flash
  if (iBurst >= 0.0) {
    // Fade out before the canvas edge, or its square outline shows.
    float inside = 1.0 - smoothstep(0.8, 1.0, r);
    float shockR = clamp(iBurst, 0.0, 1.3) * 0.95;
    float sd = abs(r - shockR);
    emis += colG * exp(-sd * sd * 130.0) * max(0.0, 1.0 - iBurst * 0.7) * 2.0 * inside;
    emis += colG * max(0.0, 0.3 - iBurst) * 1.8 * inside;
  }

  vec3 col = vec3(1.0) - exp(-emis * exposure);
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  fragColor = vec4(col, a);
}`;
