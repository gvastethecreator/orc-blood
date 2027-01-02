// Light in smoke: added to sprite.wgsl only for a game that says `lit_smoke` (smoke.blood). After a change: node kit/plain/make-shader.mjs

// What the lamps give a puff of smoke. Reckoned for its middle; `side` goes from there to a corner, so that the side towards a fire is the bright
// one. No shadows. Smoke between the lamp and here takes its share: without that a whole column would glow alike.
fn lamps_in_smoke(middle: vec3f, side: vec3f, look: f32) -> vec3f {
  var given = vec3f(0.0);
  var from_where = vec3f(0.0);
  var weights = 0.0;
  if (look != 1.0) { return given; }
  for (var i = 0u; i < u32(frame.nebula.w); i++) {
    let lamp = frame.lamps[i * 2u];
    let way = lamp.xyz - middle;
    let near = dot(way, way);
    if (near >= lamp.w * lamp.w) { continue; }
    let far = sqrt(near);
    let left = 1.0 - pow(far / lamp.w, 4.0);
    let light = frame.lamps[i * 2u + 1u];
    // spread evenly in all directions
    let here = light.rgb * (left * left * exp(-0.9 * far) * spot_weight(i, -way / max(far, 0.001)) / (4.0 * PI * (near + light.w * light.w + 0.15)));
    given += here;
    let strong = max(here.r, max(here.g, here.b));
    weights += strong;
    from_where += way / (far + 0.2) * strong;
  }
  // a near lamp doesn't burn it out
  let most = max(given.r, max(given.g, given.b));
  return given / (1.0 + most / 0.5) * (0.6 + 0.5 * dot(side, from_where / max(weights, 0.00001)));
}

// Where smoke is thin and the sun or the moon stands behind it, their light comes through.
fn sun_through_smoke(place: vec3f, cover: f32) -> f32 {
  return pow(max(dot(normalize(place), sun.to_sun.xyz), 0.0), 10.0) * (1.0 - cover) * 2.0;
}
