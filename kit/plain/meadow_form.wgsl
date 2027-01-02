@fragment fn fs(p: Blade) -> @location(0) vec4f { return vec4f(0.0, 0.0, pack_normal(normalize(p.normal))); }
