// WGSL shader for the primary WebGPU backend. Mirrors glsl.ts exactly (see the
// comments there); tests/render.spec.ts compares the two pixel by pixel.
// Y is flipped in the fragment entry to match the y-up GLSL frame; uses
// textureSampleLevel and a derivative-free, resolution-based antialias width.

export const WGSL_SHADER = `
struct U { data: array<vec4<f32>, 16> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var atlasTex: texture_2d<f32>;
@group(0) @binding(2) var atlasSamp: sampler;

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

fn starDraw(p: vec2<f32>, R: f32, knotR: f32, N: i32, rot: f32, col: vec3<f32>, glow: vec3<f32>,
            amount: f32, sketch: f32, halo: f32, px: f32) -> vec3<f32> {
  let stp = (N - 1) / 2;
  var outline = 1e9;
  var ink = 1e9;
  var knots = 1e9;
  var inkedKnots = 1e9;
  var tip = vec3<f32>(0.0);
  for (var k = 0; k < N; k++) {
    var s = k * stp;
    if (N == 6 && k >= 3) { s += 1; }
    s = s % N;
    let e = (s + stp) % N;
    let dirA = atTurn(f32(s) / f32(N), rot);
    let A = R * dirA;
    let B = R * atTurn(f32(e) / f32(N), rot);
    let t = clamp(amount * f32(N) - f32(k), 0.0, 1.0);
    let knot = abs(length(p - knotR * dirA) - 0.02);
    outline = min(outline, sdSegment(p, A, B));
    knots = min(knots, knot);
    if (t > 0.0) {
      let head = mix(A, B, t);
      ink = min(ink, sdSegment(p, A, head));
      inkedKnots = min(inkedKnots, knot);
      if (t < 1.0) { tip = penTip(p, head, glow); }
    }
  }
  return neon(ink, outline, 0.008, sketch, col, halo, px)
       + neon(inkedKnots, knots, 0.004, sketch, col, halo, px)
       + tip;
}

fn teethRadius(turn: f32, rIn: f32, rOut: f32, count: f32) -> f32 {
  return mix(rOut, rIn, triwave(turn * count));
}

fn bandDraw(p: vec2<f32>, ang: f32, rin: f32, rout: f32, mid: f32, count: f32,
            start: f32, rot: f32, col: vec3<f32>, glow: vec3<f32>, amount: f32, sketch: f32, halo: f32, px: f32) -> vec3<f32> {
  let r = length(p);
  let turn = turnOf(ang, rot);
  var e = neon(arcDist(p, turn, rout, rot, amount), abs(r - rout), 0.007, sketch, col, halo, px)
        + neon(arcDist(p, turn, rin, rot, amount), abs(r - rin), 0.0035, sketch, col, halo * 0.6, px);
  if (r > rin && r < rout) {
    let j = fmod(floor(turn * count + 0.5), count);
    let dir = atTurn(j / count, rot);
    let cell = fmod(start + j * 7.0, 24.0);
    let g = glyphAt(p, mid * dir, cell, (rout - rin) * 0.40, rot - TAU * j / count);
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

fn motes(p: vec2<f32>, time: f32, strength: f32, ink: vec3<f32>, px: f32) -> vec3<f32> {
  var e = vec3<f32>(0.0);
  let s = max(0.007, px * 0.7);
  for (var i = 0; i < 16; i++) {
    let n = f32(i);
    let cycle = time * (0.10 + 0.13 * fract(n * 0.755)) + fract(n * 0.618);
    let phase = fract(cycle);
    let x = fract(n * 0.618 + floor(cycle) * 0.382) * 1.5 - 0.75;
    let at = vec2<f32>(x + 0.03 * sin(phase * 9.0 + n), mix(-0.75, 0.85, phase));
    let d = p - at;
    let q = dot(d, d) / (s * s);
    let life = smoothstep(0.0, 0.2, phase) * (1.0 - smoothstep(0.55, 1.0, phase));
    if (q < 50.0) { e += (vec3<f32>(0.9) * exp(-q) + ink * 0.8 * exp(-q * 0.12)) * life; }
  }
  return e * strength;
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
  let iBurst = u.data[1].y;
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

  let frag = vec2<f32>(fragPos.x, iRes.y - fragPos.y);
  let p = (frag / iRes) * 2.0 - vec2<f32>(1.0);
  let r = length(p);
  if (r >= 1.0) { return vec4<f32>(0.0); }
  let ang = atan2(p.y, p.x);
  let px = 2.0 / iRes.y;

  var emis = vec3<f32>(0.0);

  emis += op.w * starDraw(p, star.y, star.w, i32(star.x + 0.5), star.z, colS, colG, amt.x, sketch, halo, px);
  emis += op.w * neon(arcDist(p, turnOf(ang, star.z), rim.x, star.z, amt.x), abs(r - rim.x), 0.005, sketch, colP, halo, px);

  let tt = turnOf(ang, teeth.w);
  let saw = abs(r - teethRadius(tt, teeth.y, teeth.z, teeth.x));
  emis += op.z * neon(mix(1.0, saw, drawn(tt, amt.y)), saw, 0.0045, sketch, colP, halo * 0.6, px);
  emis += op.z * penTip(p, teethRadius(amt.y, teeth.y, teeth.z, teeth.x) * atTurn(amt.y, teeth.w), colG) * tipOn(amt.y);

  emis += op.x * bandDraw(p, ang, b0.y, b0.z, bm.x, b0.x, bm.z, b0.w, colP, colG, amt.z, sketch, halo, px);
  emis += op.y * bandDraw(p, ang, b1.y, b1.z, bm.y, b1.x, bm.w, b1.w, colP, colG, amt.w, sketch, halo, px);

  emis += gauge.y * neon(arcDist(p, turnOf(ang, 0.0), rim.y, 0.0, gauge.x), abs(r - rim.y), 0.015, sketch, colP, halo * 1.4, px);
  emis += gauge.y * penTip(p, rim.y * atTurn(rim.z, 0.0), colG) * rim.w;

  emis *= 1.0 + 0.16 * gauge.w * sin(ang * 3.0 - time * 1.7 + r * 12.0);

  emis += deepG * exp(-r * r * 14.0) * iCore * 0.45;

  emis += motes(p, time, gauge.z, deepG, px);

  if (iBurst >= 0.0) {
    let inside = 1.0 - smoothstep(0.8, 1.0, r);
    let shockR = clamp(iBurst, 0.0, 1.3) * 0.95;
    let sd = abs(r - shockR);
    emis += colG * exp(-sd * sd * 130.0) * max(0.0, 1.0 - iBurst * 0.7) * 2.0 * inside;
    emis += colG * max(0.0, 0.3 - iBurst) * 1.8 * inside;
  }

  emis *= 1.0 - smoothstep(0.88, 1.0, r);

  let col = vec3<f32>(1.0) - exp(-emis * exposure);
  let a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  return vec4<f32>(col, a);
}
`;
