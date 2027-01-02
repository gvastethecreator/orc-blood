// Blades of grass out of a net of numbers (kit/meadow.blood). There is no list of blades: each corner finds its place from its own number, so a
// meadow costs the card its net and nothing more. The same in the depth and in the light. Behind frame.wgsl and wind.wgsl.

// Three times all corners of the net, row by row: how high the ground is, how long the blades are with their colour, and the marks.
@group(0) @binding(1) var<storage, read> net: array<u32>;

struct Plot {
  @builtin(vertex_index) v: u32,
  // where it begins, seen from the camera (x, z), and how large it is
  @location(0) at: vec4f,
  // its first corner of the net (x, z), and how many corners the net has that way
  @location(1) net: vec4f,
  // metres between two corners of the net (x, z), its number, corners of one blade in this ring
  @location(2) ring: vec4f,
  // blades where they stand closest, up to how many metres that is, how far one sees any, metres across a pixel one metre away
  @location(3) many: vec4f,
}
struct Blade {
  @invariant @builtin(position) at: vec4f,
  @location(0) place: vec3f, @location(1) normal: vec3f, @location(2) color: vec3f,
  // 0 at the ground to 1 at the tip
  @location(3) up: f32,
}

// Four even numbers from 0 to 1 out of a whole one: multiplied and folded a few times, as chance in heavens.wgsl.
fn dice(n: u32) -> vec4f {
  var h = n * vec2u(0x9e6c63a5u, 0xc2f90b4du) + vec2u(0x35a7d1c3u, 0x7be1946bu);
  h = (h ^ (h >> vec2u(15u))) * vec2u(0x8d2b59e5u, 0xb5470f1bu);
  h = (h ^ (h >> vec2u(13u))) * vec2u(0xc73a8f2du, 0x94d5e6b3u);
  h ^= h >> vec2u(16u);
  return vec4f(vec4u(h & vec2u(65535u), h >> vec2u(16u))) / 65536.0;
}

@vertex fn vs(p: Plot) -> Blade {
  var out: Blade;
  // nowhere, for a blade that doesn't stand
  out.at = vec4f(2.0, 2.0, 0.5, 1.0);
  let corners = u32(p.ring.w);
  let b = p.v / corners;
  let k = p.v % corners;
  let t = f32(k / 2u) / f32((corners - 1u) / 2u);
  let luck = dice(u32(p.ring.z) * 4096u + b);
  // so spread that the first ten cover the plot as evenly as all of them: with distance the last ones go
  let q = fract(dice(u32(p.ring.z) * 4096u + 4095u).xy + f32(b) * vec2f(0.7548777, 0.5698403));
  let here = p.at.xy + q * p.at.zw;
  let cell = p.net.xy + q * p.at.zw / p.ring.xy;
  let i = clamp(floor(cell), vec2f(0.0), p.net.zw - 2.0);
  let f = cell - i;
  let row = u32(p.net.z);
  let all = row * u32(p.net.w);
  let first = u32(i.y) * row + u32(i.x);
  // each blade belongs to one corner, the near ones more often, so that no edge of a path follows the net
  let own = first + select(0u, 1u, luck.x < f.x) + select(0u, row, luck.y < f.y);
  let look = net[all + own];
  let mark = net[2u * all + own];
  let flat_ = smoothstep(0.0, 1.0, f32((mark >> 8u) & 255u) / 255.0);
  let gone = f32((mark >> 16u) & 255u) / 255.0;
  let burnt = f32(mark >> 24u) / 255.0;

  let g = vec4f(bitcast<f32>(net[first]), bitcast<f32>(net[first + 1u]), bitcast<f32>(net[first + row]), bitcast<f32>(net[first + row + 1u]));
  let low = mix(mix(g.x, g.y, f.x), mix(g.z, g.w, f.x), f.y);
  let slope = vec2f(mix(g.y - g.x, g.w - g.z, f.y), mix(g.z - g.x, g.w - g.y, f.x)) / p.ring.xy;
  let root = vec3f(here.x, low - frame.eye.y, here.y);
  let far = length(root);
  let near = p.many.y / max(far, p.many.y);
  let dense = near * sqrt(near);
  // the last ones of a ring shrink into the ground before they go
  let stands = saturate((dense * p.many.x - f32(b)) / (0.25 * dense * p.many.x + 1.0)) * saturate((p.many.z - far) / (0.2 * p.many.z));
  let world = here + frame.eye.xz;
  let patch_ = 0.5 + 0.25 * sin(world.x * 0.43 + 1.7 * sin(world.y * 0.31)) + 0.25 * sin(world.y * 0.57 + 1.3 * sin(world.x * 0.23 + 2.0));
  // the same shares as in kit/meadow.blood: change both
  let high = f32(look >> 16u) / 16383.0 * mix(0.68, 1.12, luck.z) * mix(0.9, 1.1, patch_) * (1.0 - 0.88 * gone) * (1.0 - 0.7 * burnt) * stands;
  if (high < 0.003) { return out; }

  let turn = luck.w * 6.2831853;
  let face = vec2f(sin(turn), cos(turn));
  let blow = min(wind_at(world), 1.6);
  let beat = frame.more.w * (2.4 + 1.1 * luck.z);
  let limp = smoothstep(0.03, 0.3, high);
  var lean = face * (0.16 + 0.26 * luck.y)
    + limp * (frame.wind.xy * blow * (0.42 + 0.20 * sin(beat + turn)) + vec2f(-frame.wind.y, frame.wind.x) * blow * 0.12 * sin(beat * 1.37 + turn * 2.0));
  let yaw = f32(mark & 255u) * 0.024543693;
  lean = mix(lean, -vec2f(sin(yaw), cos(yaw)) * (0.94 + 0.04 * luck.y) + face * 0.16, flat_);
  lean *= min(1.0, 0.985 / max(length(lean), 0.0001));
  let rise = sqrt(1.0 - dot(lean, lean));
  // it leaves the ground upwards and bends over from there, along the slope
  let knee = vec3f(lean.x * 0.3, mix(0.62, 0.16, flat_) + dot(slope, lean) * 0.3, lean.y * 0.3) * high;
  let tip = vec3f(lean.x, rise * 0.94 + 0.05 + dot(slope, lean), lean.y) * high;
  let place = root + 2.0 * t * (1.0 - t) * knee + t * t * tip;
  let grows = normalize(mix(knee, tip - knee, t) + vec3f(0.0, 0.0001, 0.0));
  let over = lean / max(length(lean), 0.0001);
  let side = vec3f(over.y, 0.0, -over.x);
  // fewer blades are wider ones, and none is thinner than a pixel, or a far meadow would glitter
  let sown = p.many.x / (p.at.z * p.at.w);
  let wide = max(min((0.066 + 0.051 * luck.y) * sqrt(max(high, 0.05) / 0.4) / sqrt(dense * sown), high * 0.2), 0.55 * p.many.w * far);
  let left = select(1.0, -1.0, (k & 1u) == 0u);
  out.place = place + side * (left * wide * (1.0 - t * t) * f32(k != corners - 1u));
  out.at = frame.matrix * vec4f(out.place, 1.0);

  var n = cross(side, grows);
  if (n.y < 0.0) { n = -n; }
  // most of the light is that of the whole meadow, or each blade would be a spark of its own
  out.normal = normalize(mix(normalize(vec3f(-slope.x, 1.0, -slope.y)), normalize(n + side * left * 0.5), 0.42));
  let raw = vec3f(f32((look >> 11u) & 31u) / 31.0, f32((look >> 5u) & 63u) / 63.0, f32(look & 31u) / 31.0);
  var color = raw * raw * mix(0.78, 1.22, 0.5 * (patch_ + luck.z));
  color = mix(color, color * vec3f(1.5, 1.2, 0.8), max(0.45 * step(0.86, luck.x), 0.7 * gone));
  out.color = mix(color, vec3f(0.011, 0.010, 0.009), smoothstep(0.0, 0.7, burnt));
  out.up = t;
  return out;
}
