// WGSL shader for the primary WebGPU backend. Mirrors glsl.ts exactly (see the
// comments there); tests/render.spec.ts compares the two pixel by pixel.
// Y is flipped in the fragment entry to match the y-up GLSL frame; uses
// textureSampleLevel and a derivative-free, resolution-based antialias width.

import { EYE } from './view.js';
import { MOTES_VEC, STAR_VEC, UNIFORM_VEC4_COUNT, VIEW_VEC } from './uniforms.js';

export const WGSL_SHADER = `
struct U { data: array<vec4<f32>, ${UNIFORM_VEC4_COUNT}> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var atlasTex: texture_2d<f32>;
@group(0) @binding(2) var atlasSamp: sampler;

const PI: f32 = 3.14159265;
const HALF_PI: f32 = 1.57079633;
const TAU: f32 = 6.28318530718;
const SKETCH: f32 = 0.10;

fn triwave(x: f32) -> f32 { return abs(fract(x) - 0.5) * 2.0; }
fn fmod(a: f32, b: f32) -> f32 { return a - floor(a / b) * b; }

fn sdSegment(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
  return length(pa - ba * h);
}

fn deepen(c: vec3<f32>) -> vec3<f32> { return mix(c, c * c, 0.8); }

fn stroke(d: f32, hw: f32, px: f32) -> f32 {
  return clamp((hw - d) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * hw / px);
}

fn neon(d: f32, whole: f32, hw: f32, sketch: f32, ink: vec3<f32>, halo: f32, px: f32) -> vec3<f32> {
  let body = stroke(d, hw, px);
  return ink * (body * 2.6 + halo * (0.30 * exp(-d * 55.0) + 0.10 * exp(-d * 14.0)))
       + vec3<f32>(0.75) * stroke(d, hw * 0.4, px)
       + ink * 2.0 * sketch * stroke(whole, hw, px) * (1.0 - body);
}

fn turnOf(ang: f32, rot: f32) -> f32 { return fract((HALF_PI + rot - ang) / TAU); }
fn atTurn(t: f32, rot: f32) -> vec2<f32> {
  let a = HALF_PI + rot - TAU * t;
  return vec2<f32>(cos(a), sin(a));
}

fn drawn(turn: f32, amount: f32) -> f32 {
  if (amount >= 0.999) { return 1.0; }
  if (amount <= 0.0) { return 0.0; }
  return 1.0 - smoothstep(amount - 0.006, amount, turn);
}

fn arcDist(p: vec2<f32>, turn: f32, radius: f32, rot: f32, amount: f32) -> f32 {
  if (amount <= 0.0) { return 9.0; }
  if (amount >= 0.999 || turn <= amount) { return abs(length(p) - radius); }
  return min(length(p - radius * atTurn(0.0, rot)), length(p - radius * atTurn(amount, rot)));
}

fn tipOn(amount: f32) -> f32 {
  return smoothstep(0.0, 0.02, amount) * (1.0 - smoothstep(0.97, 1.0, amount));
}

fn penTip(p: vec2<f32>, at: vec2<f32>, glow: vec3<f32>) -> vec3<f32> {
  let d = p - at;
  let q = dot(d, d);
  return vec3<f32>(1.0) * exp(-q * 3000.0) * 1.6 + glow * exp(-q * 260.0) * 0.9;
}

fn glyphAt(pos: vec2<f32>, center: vec2<f32>, cell: f32, hsize: f32, ang: f32) -> vec2<f32> {
  let d = pos - center;
  let c = cos(ang);
  let s = sin(ang);
  let rd = vec2<f32>(c * d.x + s * d.y, -s * d.x + c * d.y);
  let local = rd / (2.0 * hsize) + vec2<f32>(0.5);
  if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) { return vec2<f32>(0.0); }
  let col = fmod(cell, 8.0);
  let row = floor(cell / 8.0);
  let uv = vec2<f32>((col + local.x) / 8.0, (row + (1.0 - local.y)) / 3.0);
  return textureSampleLevel(atlasTex, atlasSamp, uv, 0.0).rg;
}

fn starDraw(p: vec2<f32>, R: f32, knotR: f32, N: i32, col: vec3<f32>, glow: vec3<f32>,
            amount: f32, sketch: f32, halo: f32, px: f32) -> vec3<f32> {
  var outline = 1e9;
  var ink = 1e9;
  var knots = 1e9;
  var inkedKnots = 1e9;
  var tip = vec3<f32>(0.0);
  for (var k = 0; k < N; k++) {
    let edge = u.data[${STAR_VEC} + k];
    let t = clamp(amount * f32(N) - f32(k), 0.0, 1.0);
    let knot = abs(length(p - edge.xy * (knotR / R)) - 0.02);
    let d = sdSegment(p, edge.xy, edge.zw);
    outline = min(outline, d);
    knots = min(knots, knot);
    if (t >= 1.0) { ink = min(ink, d); }
    else if (t > 0.0) {
      let head = mix(edge.xy, edge.zw, t);
      ink = min(ink, sdSegment(p, edge.xy, head));
      tip = penTip(p, head, glow);
    }
    if (t > 0.0) { inkedKnots = min(inkedKnots, knot); }
  }
  return neon(ink, outline, 0.008, sketch, col, halo, px)
       + neon(inkedKnots, knots, 0.004, sketch, col, halo, px)
       + tip;
}

fn ringRadius(turn: f32, ring: vec4<f32>, kind: i32) -> f32 {
  if (kind == 1) { return ring.z; }
  if (kind == 2) { return mix(ring.y, ring.z, abs(sin(PI * turn * ring.x))); }
  return mix(ring.z, ring.y, triwave(turn * ring.x));
}

fn ringDraw(p: vec2<f32>, ang: f32, ring: vec4<f32>, kind: i32, col: vec3<f32>, glow: vec3<f32>,
            amount: f32, sketch: f32, halo: f32, px: f32) -> vec3<f32> {
  let r = length(p);
  let turn = turnOf(ang, ring.w);
  var d: f32;
  var lit: f32;
  if (kind == 1) {
    let n = ring.x * 2.0;
    let j = fmod(floor(turn * n + 0.5), n);
    let dir = atTurn(j / n, ring.w);
    let top = select(mix(ring.y, ring.z, 0.5), ring.z, fmod(j, 2.0) < 0.5);
    d = sdSegment(p, ring.y * dir, top * dir);
    lit = clamp(amount * n - j, 0.0, 1.0);
  } else {
    let bend = select(1.0 / PI, 0.5 * abs(cos(PI * turn * ring.x)), kind == 2);
    let slope = (ring.z - ring.y) * ring.x * bend / max(r, 0.01);
    d = abs(r - ringRadius(turn, ring, kind)) / sqrt(1.0 + slope * slope);
    lit = drawn(turn, amount);
  }
  let head = ringRadius(amount, ring, kind) * atTurn(amount, ring.w);
  return neon(mix(1.0, d, lit), d, 0.0045, sketch, col, halo, px) + penTip(p, head, glow) * tipOn(amount);
}

fn heartDraw(p: vec2<f32>, R: f32, kind: i32, col: vec3<f32>, amount: f32, sketch: f32, halo: f32, px: f32) -> vec3<f32> {
  let r = length(p);
  var d: f32;
  if (kind == 1) { d = abs(max(r - R, 0.82 * R - length(p - vec2<f32>(0.42, 0.12) * R))); }
  else if (kind == 2) { d = min(abs(r - R), max(r - 0.22 * R, 0.0)); }
  else { d = abs(max(p.y, max(-0.5 * p.y + 0.866 * p.x, -0.5 * p.y - 0.866 * p.x)) - 0.5 * R); }
  return mix(neon(9.0, d, 0.006, sketch, col, halo, px),
             neon(d, d, 0.006, sketch, col, halo, px), smoothstep(0.88, 1.0, amount));
}

fn bandDraw(p: vec2<f32>, ang: f32, rin: f32, rout: f32, mid: f32, count: f32,
            start: f32, rot: f32, medals: f32, reach: f32, col: vec3<f32>, glow: vec3<f32>, amount: f32, sketch: f32, halo: f32, px: f32) -> vec3<f32> {
  let r = length(p);
  let turn = turnOf(ang, rot);
  var e = neon(arcDist(p, turn, rout, rot, amount), abs(r - rout), 0.007, sketch, col, halo, px)
        + neon(arcDist(p, turn, rin, rot, amount), abs(r - rin), 0.0035, sketch, col, halo * 0.6, px);
  if (r > rin && r < rout) {
    let j = fmod(floor(turn * count + 0.5), count);
    let dir = atTurn(j / count, rot);
    let cell = fmod(start + j * 7.0, 24.0);
    var g = glyphAt(p, mid * dir, cell, (rout - rin) * 0.40, rot - TAU * j / count);
    if (medals > 0.5 && abs(fract(j / count * medals + 0.5) - 0.5) < reach * medals) { g = vec2<f32>(0.0); }
    let lead = amount * count - j;
    let on = clamp(lead, 0.0, 1.0);
    let flare = on * exp(-max(lead, 0.0) * 0.5) * tipOn(amount);
    e += g.x * (col * max(sketch, on) * 2.4 + vec3<f32>(1.0) * (on * 0.35 + flare * 1.4));
    e += g.y * col * on * (0.35 * halo + flare);
  }
  let head = atTurn(amount, rot);
  e += (penTip(p, rin * head, glow) + penTip(p, rout * head, glow)) * tipOn(amount);
  return e;
}

fn satelliteDraw(p: vec2<f32>, ang: f32, n: f32, R: f32, orbit: f32, start: f32, rot: f32,
                 col: vec3<f32>, amount: f32, sketch: f32, halo: f32, px: f32) -> vec4<f32> {
  let j = fmod(floor(turnOf(ang, rot) * n + 0.5), n);
  let c = orbit * atTurn(j / n, rot);
  let r = length(p - c);
  if (r > R * 2.0) { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
  let on = smoothstep(j / n, j / n + 0.08, amount);
  let edge = abs(r - R);
  let inner = abs(r - R * 0.8);
  let g = glyphAt(p, c, fmod(start + j * 5.0, 24.0), R * 0.74, rot - TAU * j / n);
  let e = neon(mix(9.0, edge, on), edge, 0.006, sketch, col, halo * 0.7, px)
        + neon(mix(9.0, inner, on), inner, 0.003, sketch, col, halo * 0.4, px)
        + g.x * (col * max(sketch, on) * 2.4 + vec3<f32>(0.6) * on)
        + g.y * col * on * 0.5 * halo;
  return vec4<f32>(e, clamp((r - R) / px + 0.5, 0.0, 1.0));
}

fn motesDraw(at: vec2<f32>, count: i32, ink: vec3<f32>, px: f32) -> vec3<f32> {
  var e = vec3<f32>(0.0);
  let s = max(0.007, px * 0.7);
  for (var i = 0; i < count; i++) {
    let mote = u.data[${MOTES_VEC} + i];
    let d = (at - mote.xy) / s;
    let q = dot(d, d);
    if (q < 50.0) { e += (vec3<f32>(0.9) * exp(-q) + ink * 0.8 * exp(-q * 0.12)) * mote.z; }
  }
  return e;
}

fn pillarDraw(at: vec2<f32>, foot: vec4<f32>, strength: f32, time: f32, ink: vec3<f32>) -> vec3<f32> {
  let x = at.x / foot.x;
  if (strength <= 0.0 || abs(x) >= 1.0) { return vec3<f32>(0.0); }
  let bow = sqrt(1.0 - x * x);
  let front = (at.y - foot.z + foot.y * bow) / foot.w;
  let back = (at.y - foot.z - foot.y * bow) / foot.w;
  var wall = 0.0;
  if (front > 0.0) { wall += pow(max(0.0, 1.0 - front), 2.0); }
  if (back > 0.0) { wall += 0.5 * pow(max(0.0, 1.0 - back), 2.0); }
  let edge = min(2.0, 0.5 / bow) * smoothstep(0.0, 0.3, bow);
  let streaks = 0.75 + 0.25 * sin(asin(x) * 17.0 + time) * sin(asin(x) * 7.0 - time * 1.6);
  return ink * wall * edge * streaks * strength * (1.0 - smoothstep(0.4, 0.95, at.y));
}

fn hash(c: vec2<f32>) -> f32 {
  var q = fract(vec3<f32>(c.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn noise(x: vec2<f32>) -> f32 {
  let c = floor(x);
  let g = fract(x);
  let f = g * g * (3.0 - 2.0 * g);
  return mix(mix(hash(c), hash(c + vec2<f32>(1.0, 0.0)), f.x),
             mix(hash(c + vec2<f32>(0.0, 1.0)), hash(c + vec2<f32>(1.0, 1.0)), f.x), f.y);
}

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
  var pos = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  return vec4<f32>(pos[vi], 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
  let iRes = u.data[0].xy;
  let time = u.data[0].z;
  let sketch = SKETCH * u.data[1].x;
  let iCore = u.data[1].w;
  let exposure = u.data[2].w;
  let colP = deepen(u.data[2].xyz);
  let colS = deepen(u.data[3].xyz);
  let colG = u.data[4].xyz;
  let deepG = deepen(colG);
  let halo = 0.7 + 0.5 * u.data[1].z;
  let star = u.data[5];
  let teeth = u.data[6];
  let b0 = u.data[7];
  let b1 = u.data[8];
  let bm = u.data[9];
  let rim = u.data[10];
  let op = u.data[11];
  let amt = u.data[12];
  let gauge = u.data[13];
  let fig = u.data[14];
  let sat = u.data[15];

  let frag = vec2<f32>(fragPos.x, iRes.y - fragPos.y);
  let view = u.data[${VIEW_VEC}];
  let burst = u.data[${VIEW_VEC + 1}];
  let pillar = u.data[${VIEW_VEC + 2}];
  let light = u.data[${VIEW_VEC + 3}];

  let at = (frag / iRes) * 2.0 - vec2<f32>(1.0);
  let y = at.y - view.z;
  let below = view.y * ${EYE.toFixed(1)} - y * view.x;
  let size = view.w * burst.x;
  var depth = 1.0;
  var p = vec2<f32>(9.0);
  if (below > 0.05) {
    let v = y * ${EYE.toFixed(1)} / below;
    depth = (${EYE.toFixed(1)} + v * view.x) / ${EYE.toFixed(1)};
    p = vec2<f32>(at.x * depth, v) / size;
  }
  let r = length(p);
  let pixel = 2.0 / iRes.y;

  var emis = vec3<f32>(0.0);

  if (r < 1.0) {
    let ang = atan2(p.y, p.x);
    let recede = view.y * ${(EYE * EYE).toFixed(1)} / (below * below);
    let px = pixel / size * length(vec2<f32>(depth * p.x, recede * p.y)) / max(r, 1e-4);

    if (r < star.y + 0.3) {
      emis += op.w * starDraw(p, star.y, star.w, i32(star.x + 0.5), colS, colG, amt.x, sketch, halo, px);
      if (fig.y > 0.5) { emis += op.w * heartDraw(p, fig.z, i32(fig.y + 0.5), colS, amt.x, sketch, halo, px); }
    }
    emis += op.w * neon(arcDist(p, turnOf(ang, star.z), rim.x, star.z, amt.x), abs(r - rim.x), 0.005, sketch, colP, halo, px);

    emis += op.z * ringDraw(p, ang, teeth, i32(fig.w + 0.5), colP, colG, amt.y, sketch, halo * 0.6, px);

    emis += op.x * bandDraw(p, ang, b0.y, b0.z, bm.x, b0.x, bm.z, b0.w, 0.0, 0.0, colP, colG, amt.z, sketch, halo, px);
    emis += op.y * bandDraw(p, ang, b1.y, b1.z, bm.y, b1.x, bm.w, b1.w, sat.x, sat.w, colP, colG, amt.w, sketch, halo, px);

    if (sat.x > 0.5) {
      let m = satelliteDraw(p, ang, sat.x, sat.y, bm.y, sat.z, b1.w, colP, amt.w, sketch, halo, px);
      emis = emis * m.w + op.y * m.xyz;
    }

    emis += gauge.y * neon(arcDist(p, turnOf(ang, 0.0), rim.y, 0.0, gauge.x), abs(r - rim.y), 0.015, sketch, colP, halo * 1.4, px);
    emis += gauge.y * penTip(p, rim.y * atTurn(rim.z, 0.0), colG) * rim.w;

    emis *= 1.0 + 0.16 * gauge.w * sin(ang * 3.0 - time * 1.7 + r * 12.0);

    emis += deepG * exp(-r * r * 14.0) * iCore * 0.45;

    if (light.z > 0.0) {
      let left = noise(p * 26.0) * 0.6 + noise(p * 61.0) * 0.4 + 0.3 - light.z * 1.3;
      emis = emis * smoothstep(-0.05, 0.3, left) * (1.0 + 1.5 * exp(-abs(left) * 12.0));
    }

    let inside = 1.0 - smoothstep(0.75, 1.0, r);
    let sd = r - burst.z;
    emis += colG * (burst.y + burst.w * exp(-sd * sd * 130.0)) * inside;
    if (light.y > 0.0) {
      let beam = max(0.0, sin(ang * 7.0 + 0.6 + time * 0.3) * sin(ang * 12.0 - time * 0.2));
      emis += colG * light.y * beam * exp(-r * 1.8) * 1.3 * inside;
    }

    emis *= 1.0 - smoothstep(0.88, 1.0, r);
  }

  emis += pillarDraw(at, pillar, light.x, time * gauge.w * 1.5, mix(deepG, colG, 0.5));
  emis += motesDraw(at, i32(gauge.z + 0.5), deepG, pixel);

  let border = abs(at);
  emis *= 1.0 - smoothstep(0.92, 1.0, max(border.x, border.y));

  let col = vec3<f32>(1.0) - exp(-emis * exposure);
  let a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  return vec4<f32>(col, a);
}
`;
