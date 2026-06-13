// GLSL ES 3.00 shaders for the WebGL2 fallback backend.
// Mirrors the WGSL in wgsl.ts. The magic circle is rendered procedurally on a
// fullscreen quad: SDF rings + dashes, polygon(s), glyph-atlas sampling,
// energy core, fbm distortion, orbiting sparks, draw-on reveal and a neon
// bloom tonemap. Uniforms arrive as a flat 16×vec4 block (see uniforms.ts).

export const VERT_GLSL = `#version 300 es
in vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

export const FRAG_GLSL = `#version 300 es
precision highp float;

uniform vec4 uData[16];
uniform sampler2D uAtlas;
out vec4 fragColor;

const float TAU = 6.28318530718;

float hash11(float n) { return fract(sin(n) * 43758.5453123); }
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 x) {
  vec2 i = floor(x); vec2 f = fract(x);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 x) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * vnoise(x); x *= 2.0; a *= 0.5; }
  return v;
}

float glyphAlpha(vec2 pos, vec2 center, float cell, float hsize) {
  vec2 local = (pos - center) / (2.0 * hsize) + 0.5;
  if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) return 0.0;
  float col = mod(cell, 8.0);
  float row = floor(cell / 8.0);
  vec2 uv = vec2((col + local.x) / 8.0, (row + (1.0 - local.y)) / 3.0);
  return texture(uAtlas, uv).a;
}

float polygonMask(vec2 p, float r, float n, float rot, float aa) {
  float a = atan(p.y, p.x) + rot;
  float seg = TAU / n;
  float dd = cos(floor(0.5 + a / seg) * seg - a) * length(p);
  float edge = r * cos(seg * 0.5);
  float dist = abs(dd - edge);
  return 1.0 - smoothstep(0.011, 0.011 + aa, dist);
}

void main() {
  vec2 iRes = uData[0].xy;
  float iTime = uData[0].z;
  float iReveal = uData[1].x;
  float iBurst = uData[1].y;
  float iGlow = uData[1].z;
  float iCore = uData[1].w;
  int ringCount = int(uData[2].x + 0.5);
  float polySides = uData[2].y;
  float polyR = uData[2].z;
  float polyOp = uData[2].w;
  vec3 colP = uData[3].xyz;
  float distort = uData[3].w;
  vec3 colS = uData[4].xyz;
  float reduced = uData[4].w;
  vec3 colG = uData[5].xyz;
  float centerOp = uData[5].w;
  float centerCell = uData[11].x;
  float exposure = uData[11].y;
  float sparkSeed = uData[11].w;

  float ringRad[4]; float ringRot[4]; float ringOp[4]; float glyphCnt[4]; float glyphStart[4];
  ringRad[0] = uData[6].x; ringRad[1] = uData[6].y; ringRad[2] = uData[6].z; ringRad[3] = uData[6].w;
  ringRot[0] = uData[7].x; ringRot[1] = uData[7].y; ringRot[2] = uData[7].z; ringRot[3] = uData[7].w;
  ringOp[0] = uData[8].x; ringOp[1] = uData[8].y; ringOp[2] = uData[8].z; ringOp[3] = uData[8].w;
  glyphCnt[0] = uData[9].x; glyphCnt[1] = uData[9].y; glyphCnt[2] = uData[9].z; glyphCnt[3] = uData[9].w;
  glyphStart[0] = uData[10].x; glyphStart[1] = uData[10].y; glyphStart[2] = uData[10].z; glyphStart[3] = uData[10].w;

  vec2 p = (gl_FragCoord.xy / iRes) * 2.0 - 1.0;
  float r = length(p);
  float baseAng = atan(p.y, p.x);
  float aaW = (2.0 / iRes.y) * 1.5; // derivative-free antialias width

  float warp = fbm(p * 3.0 + iTime * 0.4);
  vec2 pd = p + (warp - 0.5) * distort * 0.06;

  vec3 emis = vec3(0.0);

  for (int i = 0; i < 4; i++) {
    if (i >= ringCount) break;
    float rr = ringRad[i];
    float rot = ringRot[i];
    float op = max(ringOp[i], 0.0);

    float localReveal = clamp(iReveal * float(ringCount + 1) - float(i), 0.0, 1.0);
    float aNorm = (baseAng + 3.14159265) / TAU;
    float gate = smoothstep(localReveal + 0.03, localReveal - 0.03, aNorm);
    if (iReveal >= 0.999) gate = 1.0;

    float d = abs(length(pd) - rr);
    float line = 1.0 - smoothstep(0.012, 0.012 + aaW, d);
    float halo = exp(-d * 55.0);

    float even = mod(float(i), 2.0);
    float dashCount = even < 0.5 ? 18.0 : 30.0;
    float ratio = even < 0.5 ? 0.65 : 0.4;
    float angR = atan(pd.y, pd.x) - rot;
    float td = fract(angR / TAU * dashCount);
    float dash = smoothstep(ratio + 0.06, ratio - 0.06, td) * 0.6 + 0.4;

    float flick = 0.85 + 0.15 * fbm(p * 5.0 + iTime + float(i));
    emis += colP * (line + halo * 0.5) * op * dash * gate * flick;

    int gcount = int(glyphCnt[i] + 0.5);
    float gc = glyphCnt[i];
    float start = glyphStart[i];
    for (int j = 0; j < 12; j++) {
      if (j >= gcount) break;
      float ga = TAU * float(j) / gc + rot;
      vec2 gp = rr * vec2(cos(ga), sin(ga));
      float cell = mod(start + float(j) * 7.0, 24.0);
      float a2 = glyphAlpha(pd, gp, cell, 0.05);
      float gAng = mod(ga, TAU) / TAU;
      float gGate = smoothstep(localReveal + 0.05, localReveal - 0.05, gAng);
      if (iReveal >= 0.999) gGate = 1.0;
      emis += colP * a2 * op * gGate * 1.3;
    }
  }

  // Inner polygon(s)
  float revealPoly = iReveal >= 0.999 ? 1.0 : smoothstep(0.5, 0.85, iReveal);
  float poly = polygonMask(pd, polyR, polySides, iTime * 0.1, aaW);
  if (polySides >= 4.0) poly += polygonMask(pd, polyR * 0.7, polySides, TAU / polySides * 0.5 - iTime * 0.1, aaW);
  emis += colS * poly * polyOp * revealPoly;

  // Energy core
  emis += colG * exp(-r * r * 18.0) * iCore * 1.4;
  emis += colG * exp(-r * r * 120.0) * (0.4 + iCore);

  // Central glyph
  float cA = glyphAlpha(pd, vec2(0.0), centerCell, 0.085);
  emis += colP * cA * centerOp * 1.5;

  // Orbiting sparks / embers
  if (reduced < 0.5) {
    for (int i = 0; i < 24; i++) {
      float fi = float(i);
      float h = hash11(fi + sparkSeed * 97.0);
      float h2 = hash11(fi * 1.7 + 3.3);
      float orbitR = mix(0.3, 0.95, h);
      float speed = mix(0.2, 0.8, h2) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
      float ang = iTime * speed + h * TAU;
      vec2 sp = orbitR * vec2(cos(ang), sin(ang));
      float dd = length(p - sp);
      float life = 0.5 + 0.5 * sin(iTime * 2.0 + h * 10.0);
      emis += colP * exp(-dd * dd * 900.0) * life * (0.4 + iGlow);
    }
  }

  // Completion shockwave + flash
  if (iBurst >= 0.0) {
    float bp = iBurst;
    float shockR = clamp(bp, 0.0, 1.3) * 1.15;
    float sd = abs(r - shockR);
    emis += colG * exp(-sd * sd * 110.0) * max(0.0, 1.0 - bp * 0.7) * 2.2;
    emis += colG * max(0.0, 0.35 - bp) * 2.0;
  }

  vec3 col = vec3(1.0) - exp(-emis * exposure);
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  fragColor = vec4(col, a);
}`;
