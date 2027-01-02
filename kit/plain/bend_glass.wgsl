@group(3) @binding(2) var reflected_sky: texture_2d<f32>;

struct Glass {
  @builtin(position) at: vec4f,
  @location(0) place: vec3f,
  @location(1) normal: vec3f,
  @location(2) @interpolate(flat) tint: vec4f,
  @location(3) @interpolate(flat) flash: f32,
}

@vertex fn vs(@location(0) corner: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(4) shine: vec4f,
              @location(5) x: vec4f, @location(6) y: vec4f, @location(7) z: vec4f,
              @location(8) colour: vec4f, @location(9) surface: vec4f) -> Glass {
  let c = vec4f(corner, 1.0);
  let still = vec3f(dot(x, c), dot(y, c), dot(z, c));
  let foot = vec3f(x.w, y.w, z.w);
  let place = still + swayed(corner, foot, still.y - foot.y, mark_of(uv.y, shine.x), sway_of(surface.w)).xyz;
  let a = vec3f(x.x, y.x, z.x);
  let b = vec3f(x.y, y.y, z.y);
  let d = vec3f(x.z, y.z, z.z);
  let n = a * (normal.x / dot(a, a)) + b * (normal.y / dot(b, b)) + d * (normal.z / dot(d, d));
  return Glass(frame.matrix * vec4f(place, 1.0), place, n, vec4f(colour.rgb, surface.y), max(colour.a, 0.0));
}

@fragment fn fs(p: Glass, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  if (textureLoad(depth, vec2i(p.at.xy), 0) >= p.at.z) { discard; }
  let n = normalize(p.normal) * select(-1.0, 1.0, front);
  let way = vec2f(dot(n, normalize(frame.right.xyz)), -dot(n, normalize(frame.up.xyz)));
  // Project a bend in metres. The same pane takes up fewer pixels farther away.
  let scale = 0.5 * p.at.w / vec2f(length(frame.right.xyz), length(frame.up.xyz));
  let through = behind(p.at, p.at.xy * frame.size.zw + way * (0.15 * p.tint.w) * scale);
  let ray = normalize(p.place);
  let r = reflect(ray, n);
  var q = r.xz / (abs(r.x) + abs(r.y) + abs(r.z));
  if (r.y < 0.0) { q = (1.0 - abs(q.yx)) * select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0)); }
  var sky = textureSampleLevel(reflected_sky, smooth_back, q * 0.5 + 0.5, 0.0).rgb;
  var shine = 0.04 + 0.96 * pow(1.0 - clamp(dot(-ray, n), 0.0, 1.0), 5.0);
  // what has the sun in it is a broken pane, mostly in a room. Lying flat there it would mirror the bright sky through the roof, and the sun that is painted
  // into that sky, and look like paper: so the sun is in its sky while it turns, and hardly any of it at rest
  if (p.flash > 0.0) {
    shine = min(shine, mix(0.08, 0.20, min(p.flash, 1.0)));
    sky *= 1.0 - 0.80 * smoothstep(0.40, 0.93, dot(r, sun.to_sun.xyz)) * (1.0 - min(p.flash, 1.0));
  }
  let tinted = mix(haze_before(through.rgb, p.place), through.rgb, mix(vec3f(1.0), p.tint.rgb, 0.32));
  // the sun in it, for what has `glow`: wider than in a perfect mirror, or a turning shard would flash for less than one picture
  var sunny = vec3f(0.0);
  if (p.flash > 0.0) {
    // window glass is never quite flat: its waves draw the sun out sideways, so a sheet that only tips forwards catches it for a moment, too
    let off = r - sun.to_sun.xyz;
    let side = normalize(vec3f(sun.to_sun.z, 0.0, -sun.to_sun.x) + vec3f(0.0001, 0.0, 0.0));
    let apart = off - side * (0.7 * dot(off, side));
    let near = exp(-9.0 * dot(apart, apart));
    if (near > 0.001) { sunny = sun.sun_light.rgb * (near * p.flash * (0.55 + shine) * sun_shadow(p.place, n, p.at.xy)); }
  }
  return vec4f(mix(tinted, in_haze(sky, p.place), shine) + sunny, mix(through.a, 1.0, shine));
}
