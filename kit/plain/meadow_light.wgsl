// Blades share the scene's sun, lamps, shadows and mist. They throw no shadow themselves: it gets darker towards their feet instead.
@fragment fn fs(p: Blade) -> @location(0) vec4f {
  var s: Surface;
  s.albedo = p.color * mix(0.42, 1.1, p.up);
  s.roughness = 0.72;
  s.normal = normalize(p.normal);
  s.occlusion = textureSampleLevel(sky_seen, soft_, p.at.xy * frame.size.zw, 0.0).r * mix(0.45, 1.0, p.up);
  let view = -p.place / max(length(p.place), 0.0001);
  var shade = 1.0;
  if (any(sun.sun_light.rgb > vec3f(0.0))) { shade = sun_shadow_by(p.place, s.normal, p.at.xy, sun_looks(s)); }
  shade *= cloud_shade(p.place);
  var light = light_on(s, vec4f(s.normal, 1.0), view, p.place, shade, 1.0, s.normal, 0.0);
  // as through a leaf (thing.wgsl), where one looks towards the sun
  let through = 0.75 * pow(saturate(-dot(view, sun.to_sun.xyz)), 5.0);
  light += s.albedo * vec3f(1.5, 1.25, 0.35) * sun.sun_light.rgb * (shade * s.occlusion * through / PI);
  return vec4f(min(in_haze(light, p.place), vec3f(20000.0)), 1.0);
}
