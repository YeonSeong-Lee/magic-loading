// GLSL ES 3.00 shaders for the WebGL2 fallback. Mirrors wgsl.ts.
// Magic circle: central star polygon with an emblem inside, an ornament ring
// (sawtooth, rays or petals), two dense rune bands with optional medallions, and
// an outer rim that doubles as the progress gauge; core/variants.ts picks which.
// Every part has a faint undrawn sketch and is inscribed clockwise from the top
// of its own (rotating) ring, led by a bright pen tip. Drawn strokes are neon:
// white core, saturated body, soft halo.
// Uniforms arrive as a flat vec4 block (see uniforms.ts).

import { EYE } from './view.js';
import { MOTES_VEC, STAR_VEC, UNIFORM_VEC4_COUNT, VIEW_VEC } from './uniforms.js';

export const VERT_GLSL = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

export const FRAG_GLSL = `#version 300 es
precision highp float;

uniform vec4 uData[${UNIFORM_VEC4_COUNT}];
uniform sampler2D uAtlas;
out vec4 fragColor;

const float PI = 3.14159265;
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

// Star polygon and knots, drawn edge by edge (edges come from figure.ts).
vec3 starDraw(vec2 p, float R, float knotR, int N, vec3 col, vec3 glow,
              float amount, float sketch, float halo, float px) {
  float outline = 1e9, ink = 1e9, knots = 1e9, inkedKnots = 1e9;
  vec3 tip = vec3(0.0);
  for (int k = 0; k < 9; k++) {
    if (k >= N) break;
    vec4 edge = uData[${STAR_VEC} + k];
    float t = clamp(amount * float(N) - float(k), 0.0, 1.0);
    float knot = abs(length(p - edge.xy * (knotR / R)) - 0.02);
    float d = sdSegment(p, edge.xy, edge.zw);
    outline = min(outline, d);
    knots = min(knots, knot);
    if (t >= 1.0) ink = min(ink, d);
    else if (t > 0.0) {
      vec2 head = mix(edge.xy, edge.zw, t);
      ink = min(ink, sdSegment(p, edge.xy, head));
      tip = penTip(p, head, glow);
    }
    if (t > 0.0) inkedKnots = min(inkedKnots, knot);
  }
  return neon(ink, outline, 0.008, sketch, col, halo, px)
       + neon(inkedKnots, knots, 0.004, sketch, col, halo, px)
       + tip;
}

// Radius of the ornament ring's line at a given turn.
float ringRadius(float turn, vec4 ring, int kind) {
  if (kind == 1) return ring.z;
  if (kind == 2) return mix(ring.y, ring.z, abs(sin(PI * turn * ring.x)));
  return mix(ring.z, ring.y, triwave(turn * ring.x));
}

// Ornament ring: 0 sawtooth, 1 rays, 2 petals. ring = count, inner, outer, rot
vec3 ringDraw(vec2 p, float ang, vec4 ring, int kind, vec3 col, vec3 glow,
              float amount, float sketch, float halo, float px) {
  float r = length(p);
  float turn = turnOf(ang, ring.w);
  float d, lit;
  if (kind == 1) {
    // Long and short rays in turn; only the nearest can cover this pixel.
    float n = ring.x * 2.0;
    float j = mod(floor(turn * n + 0.5), n);
    vec2 dir = atTurn(j / n, ring.w);
    float top = mod(j, 2.0) < 0.5 ? ring.z : mix(ring.y, ring.z, 0.5);
    d = sdSegment(p, ring.y * dir, top * dir);
    lit = clamp(amount * n - j, 0.0, 1.0);
  } else {
    // Dividing by the slope keeps the line equally thick where it is steep.
    float bend = kind == 2 ? 0.5 * abs(cos(PI * turn * ring.x)) : 1.0 / PI;
    float slope = (ring.z - ring.y) * ring.x * bend / max(r, 0.01);
    d = abs(r - ringRadius(turn, ring, kind)) / sqrt(1.0 + slope * slope);
    lit = drawn(turn, amount);
  }
  vec2 head = ringRadius(amount, ring, kind) * atTurn(amount, ring.w);
  return neon(mix(1.0, d, lit), d, 0.0045, sketch, col, halo, px) + penTip(p, head, glow) * tipOn(amount);
}

// Emblem inside the star: 1 moon, 2 sun, 3 triangle. Lights up as the star closes.
vec3 heartDraw(vec2 p, float R, int kind, vec3 col, float amount, float sketch, float halo, float px) {
  float r = length(p);
  float d;
  if (kind == 1) d = abs(max(r - R, 0.82 * R - length(p - vec2(0.42, 0.12) * R)));
  else if (kind == 2) d = min(abs(r - R), max(r - 0.22 * R, 0.0));
  else d = abs(max(p.y, max(-0.5 * p.y + 0.866 * p.x, -0.5 * p.y - 0.866 * p.x)) - 0.5 * R);
  return mix(neon(9.0, d, 0.006, sketch, col, halo, px),
             neon(d, d, 0.006, sketch, col, halo, px), smoothstep(0.88, 1.0, amount));
}

vec3 bandDraw(vec2 p, float ang, float rin, float rout, float mid, float count,
              float start, float rot, float medals, float reach, vec3 col, vec3 glow,
              float amount, float sketch, float halo, float px) {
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
    // Leave out runes a medallion would cut into.
    if (medals > 0.5 && abs(fract(j / count * medals + 0.5) - 0.5) < reach * medals) g = vec2(0.0);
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

// Rune medallions riding the outer band. w of the result is how much of the
// band behind stays visible.
vec4 satelliteDraw(vec2 p, float ang, float n, float R, float orbit, float start, float rot,
                   vec3 col, float amount, float sketch, float halo, float px) {
  float j = mod(floor(turnOf(ang, rot) * n + 0.5), n);
  vec2 c = orbit * atTurn(j / n, rot);
  float r = length(p - c);
  if (r > R * 2.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float on = smoothstep(j / n, j / n + 0.08, amount);
  float edge = abs(r - R), inner = abs(r - R * 0.8);
  vec2 g = glyphAt(p, c, mod(start + j * 5.0, 24.0), R * 0.74, rot - TAU * j / n);
  vec3 e = neon(mix(9.0, edge, on), edge, 0.006, sketch, col, halo * 0.7, px)
         + neon(mix(9.0, inner, on), inner, 0.003, sketch, col, halo * 0.4, px)
         + g.x * (col * max(sketch, on) * 2.4 + vec3(0.6) * on)
         + g.y * col * on * 0.5 * halo;
  return vec4(e, clamp((r - R) / px + 0.5, 0.0, 1.0));
}

// Specks of light, in screen space (positions come from figure.ts).
vec3 motesDraw(vec2 at, int count, vec3 ink, float px) {
  vec3 e = vec3(0.0);
  float s = max(0.007, px * 0.7);
  for (int i = 0; i < 32; i++) {
    if (i >= count) break;
    vec4 mote = uData[${MOTES_VEC} + i];
    vec2 d = (at - mote.xy) / s;
    float q = dot(d, d);
    if (q < 50.0) e += (vec3(0.9) * exp(-q) + ink * 0.8 * exp(-q * 0.12)) * mote.z;
  }
  return e;
}

// Upright cylinder of light standing on an ellipse (a, b, center y, height).
vec3 pillarDraw(vec2 at, vec4 foot, float strength, float time, vec3 ink) {
  float x = at.x / foot.x;
  if (strength <= 0.0 || abs(x) >= 1.0) return vec3(0.0);
  float bow = sqrt(1.0 - x * x);
  float front = (at.y - foot.z + foot.y * bow) / foot.w;
  float back = (at.y - foot.z - foot.y * bow) / foot.w;
  float wall = 0.0;
  if (front > 0.0) wall += pow(max(0.0, 1.0 - front), 2.0);
  if (back > 0.0) wall += 0.5 * pow(max(0.0, 1.0 - back), 2.0);
  // Seen edge-on, the wall is thicker at the sides.
  float edge = min(2.0, 0.5 / bow) * smoothstep(0.0, 0.3, bow);
  float streaks = 0.75 + 0.25 * sin(asin(x) * 17.0 + time) * sin(asin(x) * 7.0 - time * 1.6);
  return ink * wall * edge * streaks * strength * (1.0 - smoothstep(0.4, 0.95, at.y));
}

// Smooth noise in 0..1, for burning away.
float hash(vec2 c) {
  vec3 q = fract(vec3(c.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 x) {
  vec2 c = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(c), hash(c + vec2(1.0, 0.0)), f.x),
             mix(hash(c + vec2(0.0, 1.0)), hash(c + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 iRes = uData[0].xy;
  float time = uData[0].z;
  float sketch = SKETCH * uData[1].x;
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
  vec4 fig = uData[14];   // _, heart, heart radius, ring kind
  vec4 sat = uData[15];   // count, radius, glyph start, reach in turns
  vec4 gauge = uData[13]; // drawn, opacity, mote count, shimmer

  vec4 view = uData[${VIEW_VEC}];      // sin, cos, center y, fit
  vec4 burst = uData[${VIEW_VEC + 1}];     // scale, flash, shock radius, shock
  vec4 pillar = uData[${VIEW_VEC + 2}];    // foot ellipse, height
  vec4 light = uData[${VIEW_VEC + 3}];     // pillar strength, rays, dissolve

  // Where on the circle's plane does this pixel look? Face-on, p == at.
  vec2 at = (gl_FragCoord.xy / iRes) * 2.0 - 1.0;
  float y = at.y - view.z;
  float below = view.y * ${EYE.toFixed(1)} - y * view.x; // <= 0 past the horizon
  float size = view.w * burst.x;
  float depth = 1.0;
  vec2 p = vec2(9.0);
  if (below > 0.05) {
    float v = y * ${EYE.toFixed(1)} / below;
    depth = (${EYE.toFixed(1)} + v * view.x) / ${EYE.toFixed(1)};
    p = vec2(at.x * depth, v) / size;
  }
  float r = length(p);
  float pixel = 2.0 / iRes.y;

  vec3 emis = vec3(0.0);

  if (r < 1.0) {
    float ang = atan(p.y, p.x);
    // Size of a pixel on the plane, across a ring: stretched where it recedes.
    float recede = view.y * ${(EYE * EYE).toFixed(1)} / (below * below);
    float px = pixel / size * length(vec2(depth * p.x, recede * p.y)) / max(r, 1e-4);

    // Central star + knots (secondary accent) + circumscribed circle (primary)
    if (r < star.y + 0.3) { // its halo is spent beyond that
      emis += op.w * starDraw(p, star.y, star.w, int(star.x + 0.5), colS, colG, amt.x, sketch, halo, px);
      if (fig.y > 0.5) emis += op.w * heartDraw(p, fig.z, int(fig.y + 0.5), colS, amt.x, sketch, halo, px);
    }
    emis += op.w * neon(arcDist(p, turnOf(ang, star.z), rim.x, star.z, amt.x), abs(r - rim.x), 0.005, sketch, colP, halo, px);

    // Ornament ring
    emis += op.z * ringDraw(p, ang, teeth, int(fig.w + 0.5), colP, colG, amt.y, sketch, halo * 0.6, px);

    // Two dense rune bands
    emis += op.x * bandDraw(p, ang, b0.y, b0.z, bm.x, b0.x, bm.z, b0.w, 0.0, 0.0, colP, colG, amt.z, sketch, halo, px);
    emis += op.y * bandDraw(p, ang, b1.y, b1.z, bm.y, b1.x, bm.w, b1.w, sat.x, sat.w, colP, colG, amt.w, sketch, halo, px);

    if (sat.x > 0.5) {
      vec4 m = satelliteDraw(p, ang, sat.x, sat.y, bm.y, sat.z, b1.w, colP, amt.w, sketch, halo, px);
      emis = emis * m.w + op.y * m.xyz;
    }

    // Outer rim: the literal progress gauge, fixed to 12 o'clock
    emis += gauge.y * neon(arcDist(p, turnOf(ang, 0.0), rim.y, 0.0, gauge.x), abs(r - rim.y), 0.015, sketch, colP, halo * 1.4, px);
    emis += gauge.y * penTip(p, rim.y * atTurn(rim.z, 0.0), colG) * rim.w;

    // Energy wandering along the lines
    emis *= 1.0 + 0.16 * gauge.w * sin(ang * 3.0 - time * 1.7 + r * 12.0);

    // Subtle center glow for life
    emis += deepG * exp(-r * r * 14.0) * iCore * 0.45;

    // Burn away along a glowing front
    if (light.z > 0.0) {
      float left = noise(p * 26.0) * 0.6 + noise(p * 61.0) * 0.4 + 0.3 - light.z * 1.3;
      emis = emis * smoothstep(-0.05, 0.3, left) * (1.0 + 1.5 * exp(-abs(left) * 12.0));
    }

    // Completion flash, shockwave and rays
    float inside = 1.0 - smoothstep(0.75, 1.0, r);
    float sd = r - burst.z;
    emis += colG * (burst.y + burst.w * exp(-sd * sd * 130.0)) * inside;
    if (light.y > 0.0) {
      float beam = max(0.0, sin(ang * 7.0 + 0.6 + time * 0.3) * sin(ang * 12.0 - time * 0.2));
      emis += colG * light.y * beam * exp(-r * 1.8) * 1.3 * inside;
    }

    emis *= 1.0 - smoothstep(0.88, 1.0, r);
  }

  emis += pillarDraw(at, pillar, light.x, time * gauge.w * 1.5, mix(deepG, colG, 0.5));
  emis += motesDraw(at, int(gauge.z + 0.5), deepG, pixel);

  // Nothing may touch the canvas edge, or its square outline shows.
  vec2 border = abs(at);
  emis *= 1.0 - smoothstep(0.92, 1.0, max(border.x, border.y));

  vec3 col = vec3(1.0) - exp(-emis * exposure);
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  fragColor = vec4(col, a);
}`;
