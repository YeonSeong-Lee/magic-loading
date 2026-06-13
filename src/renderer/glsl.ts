// GLSL ES 3.00 shaders for the WebGL2 fallback. Mirrors wgsl.ts.
// Reference-style magic circle: central star (pentagram-like) + knot ornaments,
// an inner sawtooth/triangle ring, and two dense rune bands, all as clean
// glowing strokes. Uniforms arrive as a flat 16×vec4 block (see uniforms.ts).

export const VERT_GLSL = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

export const FRAG_GLSL = `#version 300 es
precision highp float;

uniform vec4 uData[16];
uniform sampler2D uAtlas;
out vec4 fragColor;

const float PI = 3.14159265;
const float HALF_PI = 1.57079633;
const float TAU = 6.28318530718;

float triwave(float x) { return abs(fract(x) - 0.5) * 2.0; }

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

float circ(vec2 p, float r, float hw, float aa) {
  float d = abs(length(p) - r);
  return 1.0 - smoothstep(hw, hw + aa, d);
}

float swp(float ang, float lr) {
  if (lr >= 0.999) return 1.0;
  float an = (ang + PI) / TAU;
  return smoothstep(lr + 0.03, lr - 0.03, an);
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

float starMask(vec2 p, float R, int N, float rot, float aa) {
  int stp = N / 2;
  float best = 1e9;
  for (int i = 0; i < 7; i++) {
    if (i >= N) break;
    float a0 = rot + TAU * float(i) / float(N);
    float a1 = rot + TAU * float((i + stp) - ((i + stp) / N) * N) / float(N);
    vec2 A = R * vec2(cos(a0), sin(a0));
    vec2 B = R * vec2(cos(a1), sin(a1));
    best = min(best, sdSegment(p, A, B));
  }
  return 1.0 - smoothstep(0.012, 0.012 + aa, best);
}

float knotMask(vec2 p, float R, int N, float rot, float aa) {
  float m = 0.0;
  for (int i = 0; i < 7; i++) {
    if (i >= N) break;
    float a = rot + TAU * float(i) / float(N);
    vec2 c = R * vec2(cos(a), sin(a));
    float d = abs(length(p - c) - 0.02);
    m = max(m, 1.0 - smoothstep(0.006, 0.006 + aa, d));
  }
  return m;
}

float teethMask(vec2 p, float rIn, float rOut, float count, float rot, float aa) {
  float a = atan(p.y, p.x) - rot;
  float tw = triwave(a / TAU * count);
  float f = mix(rOut, rIn, tw);
  float d = abs(length(p) - f);
  return 1.0 - smoothstep(0.009, 0.009 + aa, d);
}

vec3 bandDraw(vec2 p, float baseAng, float rin, float rout, float mid, float count,
              float start, float rot, vec3 col, float op, float lr, float aa) {
  vec3 e = vec3(0.0);
  float sw = swp(baseAng, lr);
  e += col * circ(p, rin, 0.009, aa) * op * sw;
  e += col * circ(p, rout, 0.009, aa) * op * sw;
  int cnt = int(count + 0.5);
  float gsize = (rout - rin) * 0.40;
  for (int j = 0; j < 48; j++) {
    if (j >= cnt) break;
    float a = TAU * float(j) / count + rot;
    vec2 gp = mid * vec2(cos(a), sin(a));
    float cell = mod(start + float(j) * 7.0, 24.0);
    float ga = glyphAlpha(p, gp, cell, gsize, a - HALF_PI);
    float gAng = mod(a, TAU) / TAU;
    float gg = (lr >= 0.999) ? 1.0 : smoothstep(lr + 0.04, lr - 0.04, gAng);
    e += col * ga * op * gg * 1.25;
  }
  return e;
}

void main() {
  vec2 iRes = uData[0].xy;
  float iTime = uData[0].z;
  float iReveal = uData[1].x;
  float iBurst = uData[1].y;
  float iCore = uData[1].w;
  vec3 colP = uData[2].xyz;
  float exposure = uData[2].w;
  vec3 colS = uData[3].xyz;
  vec3 colG = uData[4].xyz;
  int starN = int(uData[5].x + 0.5);
  float starR = uData[5].y, starRot = uData[5].z, knotR = uData[5].w;
  float teethCount = uData[6].x, teethIn = uData[6].y, teethOut = uData[6].z, teethRot = uData[6].w;
  float b0Count = uData[7].x, b0In = uData[7].y, b0Out = uData[7].z, b0Rot = uData[7].w;
  float b1Count = uData[8].x, b1In = uData[8].y, b1Out = uData[8].z, b1Rot = uData[8].w;
  float b0Mid = uData[9].x, b1Mid = uData[9].y, b0Start = uData[9].z, b1Start = uData[9].w;
  float starCircle = uData[10].x, rim = uData[10].y;
  float b0Op = uData[11].x, b1Op = uData[11].y, teethOp = uData[11].z, starOp = uData[11].w;

  vec2 p = (gl_FragCoord.xy / iRes) * 2.0 - 1.0;
  float r = length(p);
  float baseAng = atan(p.y, p.x);
  float aaW = (2.0 / iRes.y) * 1.5;

  float lrStar = clamp(iReveal * 5.0, 0.0, 1.0);
  float lrTeeth = clamp(iReveal * 5.0 - 1.0, 0.0, 1.0);
  float lrB0 = clamp(iReveal * 5.0 - 2.0, 0.0, 1.0);
  float lrB1 = clamp(iReveal * 5.0 - 3.0, 0.0, 1.0);

  vec3 emis = vec3(0.0);

  // Central star + knots (secondary accent) + circumscribed circle (primary)
  float starFade = (iReveal >= 0.999) ? 1.0 : smoothstep(0.0, 0.4, lrStar);
  emis += colS * (starMask(p, starR, starN, starRot, aaW) + knotMask(p, knotR, starN, starRot, aaW)) * starOp * starFade;
  emis += colP * circ(p, starCircle, 0.010, aaW) * starOp * swp(baseAng, lrStar);

  // Inner sawtooth / triangle ring
  emis += colP * teethMask(p, teethIn, teethOut, teethCount, teethRot, aaW) * teethOp * swp(baseAng, lrTeeth);

  // Two dense rune bands
  emis += bandDraw(p, baseAng, b0In, b0Out, b0Mid, b0Count, b0Start, b0Rot, colP, b0Op, lrB0, aaW);
  emis += bandDraw(p, baseAng, b1In, b1Out, b1Mid, b1Count, b1Start, b1Rot, colP, b1Op, lrB1, aaW);
  emis += colP * circ(p, rim, 0.011, aaW) * b1Op * swp(baseAng, lrB1);

  // Subtle center glow for life
  emis += colG * exp(-r * r * 40.0) * iCore * 0.35;

  // Completion shockwave + flash
  if (iBurst >= 0.0) {
    float bp = iBurst;
    float shockR = clamp(bp, 0.0, 1.3) * 0.95;
    float sd = abs(r - shockR);
    emis += colG * exp(-sd * sd * 130.0) * max(0.0, 1.0 - bp * 0.7) * 2.0;
    emis += colG * max(0.0, 0.3 - bp) * 1.8;
  }

  vec3 col = vec3(1.0) - exp(-emis * exposure);
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  fragColor = vec4(col, a);
}`;
