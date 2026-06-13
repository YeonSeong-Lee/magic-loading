// WGSL shader for the primary WebGPU backend. Mirrors glsl.ts exactly.
// Y is flipped in the fragment entry to match the y-up GLSL frame; uses
// textureSampleLevel and a derivative-free, resolution-based antialias width.

export const WGSL_SHADER = `
struct U { data: array<vec4<f32>, 16> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var atlasTex: texture_2d<f32>;
@group(0) @binding(2) var atlasSamp: sampler;

const PI: f32 = 3.14159265;
const HALF_PI: f32 = 1.57079633;
const TAU: f32 = 6.28318530718;

fn triwave(x: f32) -> f32 { return abs(fract(x) - 0.5) * 2.0; }
fn fmod(a: f32, b: f32) -> f32 { return a - floor(a / b) * b; }

fn sdSegment(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

fn circ(p: vec2<f32>, r: f32, hw: f32, aa: f32) -> f32 {
  let d = abs(length(p) - r);
  return 1.0 - smoothstep(hw, hw + aa, d);
}

fn swp(ang: f32, lr: f32) -> f32 {
  if (lr >= 0.999) { return 1.0; }
  let an = (ang + PI) / TAU;
  return smoothstep(lr + 0.03, lr - 0.03, an);
}

fn glyphAlpha(pos: vec2<f32>, center: vec2<f32>, cell: f32, hsize: f32, ang: f32) -> f32 {
  let d = pos - center;
  let c = cos(ang);
  let s = sin(ang);
  let rd = vec2<f32>(c * d.x + s * d.y, -s * d.x + c * d.y);
  let local = rd / (2.0 * hsize) + vec2<f32>(0.5);
  if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) { return 0.0; }
  let col = fmod(cell, 8.0);
  let row = floor(cell / 8.0);
  let uv = vec2<f32>((col + local.x) / 8.0, (row + (1.0 - local.y)) / 3.0);
  return textureSampleLevel(atlasTex, atlasSamp, uv, 0.0).a;
}

fn starMask(p: vec2<f32>, R: f32, N: i32, rot: f32, aa: f32) -> f32 {
  let stp = N / 2;
  var best = 1e9;
  for (var i = 0; i < 7; i = i + 1) {
    if (i >= N) { break; }
    let a0 = rot + TAU * f32(i) / f32(N);
    let a1 = rot + TAU * f32((i + stp) % N) / f32(N);
    let A = R * vec2<f32>(cos(a0), sin(a0));
    let B = R * vec2<f32>(cos(a1), sin(a1));
    best = min(best, sdSegment(p, A, B));
  }
  return 1.0 - smoothstep(0.012, 0.012 + aa, best);
}

fn knotMask(p: vec2<f32>, R: f32, N: i32, rot: f32, aa: f32) -> f32 {
  var m = 0.0;
  for (var i = 0; i < 7; i = i + 1) {
    if (i >= N) { break; }
    let a = rot + TAU * f32(i) / f32(N);
    let c = R * vec2<f32>(cos(a), sin(a));
    let d = abs(length(p - c) - 0.02);
    m = max(m, 1.0 - smoothstep(0.006, 0.006 + aa, d));
  }
  return m;
}

fn teethMask(p: vec2<f32>, rIn: f32, rOut: f32, count: f32, rot: f32, aa: f32) -> f32 {
  let a = atan2(p.y, p.x) - rot;
  let tw = triwave(a / TAU * count);
  let f = mix(rOut, rIn, tw);
  let d = abs(length(p) - f);
  return 1.0 - smoothstep(0.009, 0.009 + aa, d);
}

fn bandDraw(p: vec2<f32>, baseAng: f32, rin: f32, rout: f32, mid: f32, count: f32,
            start: f32, rot: f32, col: vec3<f32>, op: f32, lr: f32, aa: f32) -> vec3<f32> {
  var e = vec3<f32>(0.0);
  let sw = swp(baseAng, lr);
  e += col * circ(p, rin, 0.009, aa) * op * sw;
  e += col * circ(p, rout, 0.009, aa) * op * sw;
  let cnt = i32(count + 0.5);
  let gsize = (rout - rin) * 0.40;
  for (var j = 0; j < 48; j = j + 1) {
    if (j >= cnt) { break; }
    let a = TAU * f32(j) / count + rot;
    let gp = mid * vec2<f32>(cos(a), sin(a));
    let cell = fmod(start + f32(j) * 7.0, 24.0);
    let ga = glyphAlpha(p, gp, cell, gsize, a - HALF_PI);
    let gAng = fmod(a, TAU) / TAU;
    var gg = 1.0;
    if (lr < 0.999) { gg = smoothstep(lr + 0.04, lr - 0.04, gAng); }
    e += col * ga * op * gg * 1.25;
  }
  return e;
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
  let iCore = u.data[1].w;
  let colP = u.data[2].xyz;
  let exposure = u.data[2].w;
  let colS = u.data[3].xyz;
  let colG = u.data[4].xyz;
  let starN = i32(u.data[5].x + 0.5);
  let starR = u.data[5].y;
  let starRot = u.data[5].z;
  let knotR = u.data[5].w;
  let teethCount = u.data[6].x;
  let teethIn = u.data[6].y;
  let teethOut = u.data[6].z;
  let teethRot = u.data[6].w;
  let b0Count = u.data[7].x;
  let b0In = u.data[7].y;
  let b0Out = u.data[7].z;
  let b0Rot = u.data[7].w;
  let b1Count = u.data[8].x;
  let b1In = u.data[8].y;
  let b1Out = u.data[8].z;
  let b1Rot = u.data[8].w;
  let b0Mid = u.data[9].x;
  let b1Mid = u.data[9].y;
  let b0Start = u.data[9].z;
  let b1Start = u.data[9].w;
  let starCircle = u.data[10].x;
  let rim = u.data[10].y;
  let b0Op = u.data[11].x;
  let b1Op = u.data[11].y;
  let teethOp = u.data[11].z;
  let starOp = u.data[11].w;

  let frag = vec2<f32>(fragPos.x, iRes.y - fragPos.y);
  let p = (frag / iRes) * 2.0 - vec2<f32>(1.0);
  let r = length(p);
  let baseAng = atan2(p.y, p.x);
  let aaW = (2.0 / iRes.y) * 1.5;

  let lrStar = clamp(iReveal * 5.0, 0.0, 1.0);
  let lrTeeth = clamp(iReveal * 5.0 - 1.0, 0.0, 1.0);
  let lrB0 = clamp(iReveal * 5.0 - 2.0, 0.0, 1.0);
  let lrB1 = clamp(iReveal * 5.0 - 3.0, 0.0, 1.0);

  var emis = vec3<f32>(0.0);

  var starFade = 1.0;
  if (iReveal < 0.999) { starFade = smoothstep(0.0, 0.4, lrStar); }
  emis += colS * (starMask(p, starR, starN, starRot, aaW) + knotMask(p, knotR, starN, starRot, aaW)) * starOp * starFade;
  emis += colP * circ(p, starCircle, 0.010, aaW) * starOp * swp(baseAng, lrStar);

  emis += colP * teethMask(p, teethIn, teethOut, teethCount, teethRot, aaW) * teethOp * swp(baseAng, lrTeeth);

  emis += bandDraw(p, baseAng, b0In, b0Out, b0Mid, b0Count, b0Start, b0Rot, colP, b0Op, lrB0, aaW);
  emis += bandDraw(p, baseAng, b1In, b1Out, b1Mid, b1Count, b1Start, b1Rot, colP, b1Op, lrB1, aaW);
  emis += colP * circ(p, rim, 0.011, aaW) * b1Op * swp(baseAng, lrB1);

  emis += colG * exp(-r * r * 40.0) * iCore * 0.35;

  if (iBurst >= 0.0) {
    let bp = iBurst;
    let shockR = clamp(bp, 0.0, 1.3) * 0.95;
    let sd = abs(r - shockR);
    emis += colG * exp(-sd * sd * 130.0) * max(0.0, 1.0 - bp * 0.7) * 2.0;
    emis += colG * max(0.0, 0.3 - bp) * 1.8;
  }

  let col = vec3<f32>(1.0) - exp(-emis * exposure);
  let a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  return vec4<f32>(col, a);
}
`;
