// WGSL shader for the primary WebGPU backend. Mirrors glsl.ts exactly.
// Y is flipped in the fragment entry so the coordinate frame matches the
// y-up GLSL backend. Uses textureSampleLevel (allowed in non-uniform control
// flow) and a derivative-free, resolution-based antialias width.

export const WGSL_SHADER = `
struct U { data: array<vec4<f32>, 16> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var atlasTex: texture_2d<f32>;
@group(0) @binding(2) var atlasSamp: sampler;

const TAU: f32 = 6.28318530718;

fn hash11(n: f32) -> f32 { return fract(sin(n) * 43758.5453123); }
fn hash21(pp: vec2<f32>) -> f32 {
  var p = fract(pp * vec2<f32>(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
fn vnoise(x: vec2<f32>) -> f32 {
  let i = floor(x);
  let f = fract(x);
  let a = hash21(i);
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  let uu = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, uu.x), mix(c, d, uu.x), uu.y);
}
fn fbm(x0: vec2<f32>) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var x = x0;
  for (var i = 0; i < 4; i = i + 1) { v += a * vnoise(x); x *= 2.0; a *= 0.5; }
  return v;
}
fn fmod(a: f32, b: f32) -> f32 { return a - floor(a / b) * b; }

fn glyphAlpha(pos: vec2<f32>, center: vec2<f32>, cell: f32, hsize: f32) -> f32 {
  let local = (pos - center) / (2.0 * hsize) + vec2<f32>(0.5);
  if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) { return 0.0; }
  let col = fmod(cell, 8.0);
  let row = floor(cell / 8.0);
  let uv = vec2<f32>((col + local.x) / 8.0, (row + (1.0 - local.y)) / 3.0);
  return textureSampleLevel(atlasTex, atlasSamp, uv, 0.0).a;
}

fn polygonMask(p: vec2<f32>, r: f32, n: f32, rot: f32, aa: f32) -> f32 {
  let a = atan2(p.y, p.x) + rot;
  let seg = TAU / n;
  let dd = cos(floor(0.5 + a / seg) * seg - a) * length(p);
  let edge = r * cos(seg * 0.5);
  let dist = abs(dd - edge);
  return 1.0 - smoothstep(0.011, 0.011 + aa, dist);
}

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
  var pos = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  return vec4<f32>(pos[vi], 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
  let iRes = u.data[0].xy;
  let iTime = u.data[0].z;
  let iReveal = u.data[1].x;
  let iBurst = u.data[1].y;
  let iGlow = u.data[1].z;
  let iCore = u.data[1].w;
  let ringCount = i32(u.data[2].x + 0.5);
  let polySides = u.data[2].y;
  let polyR = u.data[2].z;
  let polyOp = u.data[2].w;
  let colP = u.data[3].xyz;
  let distort = u.data[3].w;
  let colS = u.data[4].xyz;
  let reduced = u.data[4].w;
  let colG = u.data[5].xyz;
  let centerOp = u.data[5].w;
  let centerCell = u.data[11].x;
  let exposure = u.data[11].y;
  let sparkSeed = u.data[11].w;

  let frag = vec2<f32>(fragPos.x, iRes.y - fragPos.y);
  let p = (frag / iRes) * 2.0 - vec2<f32>(1.0);
  let r = length(p);
  let baseAng = atan2(p.y, p.x);
  let aaW = (2.0 / iRes.y) * 1.5;

  let warp = fbm(p * 3.0 + vec2<f32>(iTime * 0.4));
  let pd = p + (warp - 0.5) * distort * 0.06;

  var emis = vec3<f32>(0.0);

  for (var i = 0; i < 4; i = i + 1) {
    if (i >= ringCount) { break; }
    let rr = u.data[6][i];
    let rot = u.data[7][i];
    let op = max(u.data[8][i], 0.0);

    let localReveal = clamp(iReveal * f32(ringCount + 1) - f32(i), 0.0, 1.0);
    let aNorm = (baseAng + 3.14159265) / TAU;
    var gate = smoothstep(localReveal + 0.03, localReveal - 0.03, aNorm);
    if (iReveal >= 0.999) { gate = 1.0; }

    let d = abs(length(pd) - rr);
    let line = 1.0 - smoothstep(0.012, 0.012 + aaW, d);
    let halo = exp(-d * 55.0);

    let even = fmod(f32(i), 2.0);
    var dashCount = 30.0;
    var ratio = 0.4;
    if (even < 0.5) { dashCount = 18.0; ratio = 0.65; }
    let angR = atan2(pd.y, pd.x) - rot;
    let td = fract(angR / TAU * dashCount);
    let dash = smoothstep(ratio + 0.06, ratio - 0.06, td) * 0.6 + 0.4;

    let flick = 0.85 + 0.15 * fbm(p * 5.0 + vec2<f32>(iTime + f32(i)));
    emis += colP * (line + halo * 0.5) * op * dash * gate * flick;

    let gcount = i32(u.data[9][i] + 0.5);
    let gc = u.data[9][i];
    let start = u.data[10][i];
    for (var j = 0; j < 12; j = j + 1) {
      if (j >= gcount) { break; }
      let ga = TAU * f32(j) / gc + rot;
      let gp = rr * vec2<f32>(cos(ga), sin(ga));
      let cell = fmod(start + f32(j) * 7.0, 24.0);
      let a2 = glyphAlpha(pd, gp, cell, 0.05);
      let gAng = fmod(ga, TAU) / TAU;
      var gGate = smoothstep(localReveal + 0.05, localReveal - 0.05, gAng);
      if (iReveal >= 0.999) { gGate = 1.0; }
      emis += colP * a2 * op * gGate * 1.3;
    }
  }

  var revealPoly = smoothstep(0.5, 0.85, iReveal);
  if (iReveal >= 0.999) { revealPoly = 1.0; }
  var poly = polygonMask(pd, polyR, polySides, iTime * 0.1, aaW);
  if (polySides >= 4.0) { poly = poly + polygonMask(pd, polyR * 0.7, polySides, TAU / polySides * 0.5 - iTime * 0.1, aaW); }
  emis += colS * poly * polyOp * revealPoly;

  emis += colG * exp(-r * r * 18.0) * iCore * 1.4;
  emis += colG * exp(-r * r * 120.0) * (0.4 + iCore);

  let cA = glyphAlpha(pd, vec2<f32>(0.0), centerCell, 0.085);
  emis += colP * cA * centerOp * 1.5;

  if (reduced < 0.5) {
    for (var i = 0; i < 24; i = i + 1) {
      let fi = f32(i);
      let h = hash11(fi + sparkSeed * 97.0);
      let h2 = hash11(fi * 1.7 + 3.3);
      let orbitR = mix(0.3, 0.95, h);
      var dir = 1.0;
      if (fmod(fi, 2.0) >= 0.5) { dir = -1.0; }
      let speed = mix(0.2, 0.8, h2) * dir;
      let ang = iTime * speed + h * TAU;
      let sp = orbitR * vec2<f32>(cos(ang), sin(ang));
      let dd = length(p - sp);
      let life = 0.5 + 0.5 * sin(iTime * 2.0 + h * 10.0);
      emis += colP * exp(-dd * dd * 900.0) * life * (0.4 + iGlow);
    }
  }

  if (iBurst >= 0.0) {
    let bp = iBurst;
    let shockR = clamp(bp, 0.0, 1.3) * 1.15;
    let sd = abs(r - shockR);
    emis += colG * exp(-sd * sd * 110.0) * max(0.0, 1.0 - bp * 0.7) * 2.2;
    emis += colG * max(0.0, 0.35 - bp) * 2.0;
  }

  let col = vec3<f32>(1.0) - exp(-emis * exposure);
  let a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  return vec4<f32>(col, a);
}
`;
