// Rings and wakes on water (kit.Ripples). Put before the shaders of the sea and of pools by ripples.blood, only in a game that says
// `ripples`. After a change: node kit/plain/make-shader.mjs

struct Rings {
  // how many
  many: vec4f,
  // round all of them, from the eye: least x and z, most x and z
  box: vec4f,
  // two for each. Its middle from the eye, and how far out the ring is; then 2 pi through the length of its waves, how steep they
  // are, how much foam, and how wide the band of them is
  all: array<vec4f, 128>,
}
@group(0) @binding(1) var<uniform> rings: Rings;

// What they do to the water at a place, counted from the eye: how steep it gets along x and z, and foam.
fn rings_at(place: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  if (rings.many.x < 0.5 || any(place.xz < rings.box.xy) || any(place.xz > rings.box.zw)) { return sum; }
  // one pixel covers more water the flatter one looks at it. Waves shorter than a few of them would only flicker
  let far = length(place);
  let pixel = far * length(frame.up.xyz) * 2.0 * frame.size.w / max(abs(place.y) / max(far, 0.001), 0.03);
  let count = u32(rings.many.x);
  for (var i = 0u; i < count; i++) {
    let a = rings.all[i * 2u];
    let b = rings.all[i * 2u + 1u];
    let to = place.xz - a.xz;
    let away = length(to);
    let off = (away - a.w) / b.w;
    if (abs(off) < 2.4 && abs(place.y - a.y) < 0.5) {
      let hull = exp(-off * off);
      let seen = smoothstep(2.0, 5.0, 6.2832 / (b.x * pixel));
      sum += vec3f(to / max(away, 0.0001) * sin(off * b.w * b.x) * b.y * hull * smoothstep(0.0, b.w, away) * seen, b.z * hull);
    }
  }
  return sum;
}
