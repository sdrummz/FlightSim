// Afternoon coast. The sky, the fog, and the sun are the same light.
// Surface detail is computed here from position. Nothing is sampled from an image.

export const SKY_VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vNdc;
void main() {
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.999, 1.0);
}`;

export const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uSun;
uniform float uAspect;
uniform float uTan;
uniform float uAltitude;
uniform float uTime;
out vec4 fragColor;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float value = 0.0;
  float weight = 0.55;
  for (int i = 0; i < 3; i++) {
    value += weight * noise(p);
    p = p * 2.05 + vec2(1.7, 9.2);
    weight *= 0.5;
  }
  return value;
}
void main() {
  vec3 dir = normalize(uForward + uRight * vNdc.x * uAspect * uTan + uUp * vNdc.y * uTan);
  vec3 sunDir = normalize(uSun);
  float alt = clamp(uAltitude / 4500.0, 0.0, 1.0);
  vec3 horizon = mix(vec3(0.78, 0.72, 0.64), vec3(0.50, 0.66, 0.84), alt);
  vec3 zenith = mix(vec3(0.16, 0.36, 0.72), vec3(0.04, 0.12, 0.36), alt);
  float skyT = pow(clamp(dir.y, 0.0, 1.0), 0.48);
  vec3 color = mix(horizon, zenith, skyT);
  float sunFlat = max(dot(normalize(dir.xz), normalize(sunDir.xz)), 0.0);
  float band = exp(-abs(dir.y - 0.03) * 14.0) * pow(sunFlat, 1.4);
  color += vec3(0.42, 0.22, 0.08) * band * (1.0 - alt);
  float facing = max(dot(dir, sunDir), 0.0);
  color += vec3(1.0, 0.68, 0.38) * pow(facing, 5.0) * 0.32 * (1.0 - skyT * 0.55);
  color += vec3(1.0, 0.95, 0.84) * pow(facing, 220.0);
  color += vec3(1.0, 0.84, 0.58) * pow(facing, 14.0) * 0.16;
  if (dir.y > 0.015) {
    vec2 p = dir.xz / (dir.y + 0.20);
    p += vec2(uTime * 0.007, uTime * 0.0025);
    float deck = fbm(p * 0.32);
    float clouds = smoothstep(0.46, 0.68, deck);
    float lit = 0.38 + 0.62 * pow(facing, 0.4);
    vec3 base = mix(vec3(0.42, 0.46, 0.54), vec3(0.98, 0.97, 0.93), lit);
    base = mix(base, vec3(1.0, 0.96, 0.88), deck * facing * 0.45);
    float fade = smoothstep(0.015, 0.16, dir.y);
    color = mix(color, base, clamp(clouds, 0.0, 0.93) * fade);
    color += vec3(1.0, 0.86, 0.62) * clouds * pow(facing, 1.6) * fade * 0.18;
    float high = fbm(p * 0.95 + vec2(5.0, 2.0));
    float cirrus = smoothstep(0.60, 0.84, high) * 0.42;
    color = mix(color, vec3(0.97, 0.96, 0.93), cirrus * fade * (1.0 - clouds));
  }
  if (dir.y < 0.0) color = horizon;
  fragColor = vec4(color, 1.0);
}`;

export const SCENE_VERT = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec2 aUv;
uniform mat4 uViewProj;
uniform float uTime;
uniform int uMode;
uniform vec3 uEye;
uniform vec2 uOriginEN;
uniform float uFade0;
uniform float uFade1;
uniform vec3 uShift;
out vec3 vNormal;
out vec3 vColor;
out vec3 vPos;
out vec2 vUv;
out float vCoverage;
float waveHeight(vec2 p, float t) {
  return 0.32 * sin(dot(p, vec2(0.031, 0.022)) + t * 0.62)
       + 0.16 * sin(dot(p, vec2(-0.048, 0.057)) - t * 0.88)
       + 0.07 * sin(dot(p, vec2(0.09, -0.07)) + t * 1.35);
}
void main() {
  vNormal = aNormal;
  vColor = aColor;
  vUv = aUv;
  vec3 pos = aPos + uShift;
  float cover = 1.0;
  if (uFade1 > uFade0 + 1.0) {
    vec2 world = vec2(pos.x + uOriginEN.x, uOriginEN.y - pos.z);
    vec2 eyeW = vec2(uEye.x + uOriginEN.x, uOriginEN.y - uEye.z);
    float t = smoothstep(uFade0, uFade1, distance(world, eyeW));
    if (uMode == 0) pos.y += aUv.y * t;
    cover = 1.0 - t;
  }
  if (uMode == 2) pos.y += waveHeight(pos.xz, uTime);
  vCoverage = cover;
  vPos = pos;
  gl_Position = uViewProj * vec4(pos, 1.0);
}`;

export const SCENE_FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec3 vNormal;
in vec3 vColor;
in vec3 vPos;
in vec2 vUv;
in float vCoverage;
uniform vec3 uSun;
uniform vec3 uEye;
uniform vec2 uOriginEN;
uniform float uFogDensity;
uniform float uAltitude;
uniform int uMode;
uniform float uHalfWidth;
uniform float uTime;
out vec4 fragColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float value = 0.0;
  float weight = 0.5;
  for (int i = 0; i < 3; i++) {
    value += weight * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    weight *= 0.5;
  }
  return value;
}
vec2 worldOf(vec3 pos) {
  return vec2(pos.x + uOriginEN.x, uOriginEN.y - pos.z);
}
vec3 fogColor() {
  float alt = clamp(uAltitude / 4500.0, 0.0, 1.0);
  return mix(vec3(0.73, 0.80, 0.88), vec3(0.46, 0.64, 0.84), alt);
}
vec2 waveGrad(vec2 p, float t) {
  float p1 = dot(p, vec2(0.031, 0.022)) + t * 0.62;
  float p2 = dot(p, vec2(-0.048, 0.057)) - t * 0.88;
  float p3 = dot(p, vec2(0.09, -0.07)) + t * 1.35;
  vec2 g = 0.32 * cos(p1) * vec2(0.031, 0.022);
  g += 0.16 * cos(p2) * vec2(-0.048, 0.057);
  g += 0.07 * cos(p3) * vec2(0.09, -0.07);
  return g;
}
int glyphRow(int digit, int row) {
  if (digit == 1) {
    if (row == 0) return 4;
    if (row == 1) return 12;
    if (row == 6) return 14;
    return 4;
  }
  if (digit == 2) {
    if (row == 0) return 14;
    if (row == 1) return 17;
    if (row == 2) return 1;
    if (row == 3) return 2;
    if (row == 4) return 4;
    if (row == 5) return 8;
    return 31;
  }
  if (digit == 3) {
    if (row == 0 || row == 6) return 30;
    if (row == 3) return 14;
    return 1;
  }
  if (digit == 4) {
    if (row < 3) return 18;
    if (row == 3) return 31;
    return 2;
  }
  if (digit == 5) {
    if (row == 0) return 31;
    if (row == 1 || row == 2) return 16;
    if (row == 3 || row == 6) return 30;
    return 1;
  }
  if (digit == 6) {
    if (row == 0 || row == 6) return 14;
    if (row == 1 || row == 2) return 16;
    if (row == 3) return 30;
    return 17;
  }
  if (digit == 7) {
    if (row == 0) return 31;
    if (row == 1) return 1;
    if (row == 2) return 2;
    if (row == 3) return 4;
    return 8;
  }
  if (digit == 8) {
    if (row == 0 || row == 3 || row == 6) return 14;
    return 17;
  }
  if (digit == 9) {
    if (row == 0) return 14;
    if (row == 1 || row == 2) return 17;
    if (row == 3) return 15;
    if (row == 6) return 14;
    return 1;
  }
  if (row == 0 || row == 6) return 14;
  if (row == 2) return 19;
  if (row == 3) return 21;
  if (row == 4) return 25;
  return 17;
}
float digitMask(int digit, vec2 uv) {
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  int col = clamp(int(floor(uv.x * 5.0)), 0, 4);
  int row = clamp(int(floor((1.0 - uv.y) * 7.0)), 0, 6);
  int bits = glyphRow(digit, row);
  return float((bits >> (4 - col)) & 1);
}
float paintNumber(vec2 uv, float along0, float heading) {
  float along = uv.y - along0;
  float across = uv.x;
  if (along < 0.0 || along > 22.0 || abs(across) > 9.0) return 0.0;
  float hdg = mod(heading, 360.0);
  float num = (hdg < 5.0 || hdg >= 355.0) ? 36.0 : floor(hdg / 10.0 + 0.5);
  int tens = int(num / 10.0);
  int ones = int(mod(num, 10.0));
  float width = 4.4;
  float gap = 1.15;
  float left = -(width * 2.0 + gap) * 0.5;
  float v = along / 22.0;
  float u0 = (across - left) / width;
  float u1 = (across - left - width - gap) / width;
  return max(digitMask(tens, vec2(u0, v)), digitMask(ones, vec2(u1, v)));
}
float runwayNumbers(vec2 uv, float len, float heading) {
  if (len < 160.0) return 0.0;
  float nearPaint = paintNumber(uv, 72.0, heading);
  float farPaint = paintNumber(vec2(-uv.x, len - uv.y), 72.0, heading + 180.0);
  return max(nearPaint, farPaint);
}
void main() {
  vec3 sunDir = normalize(uSun);
  vec3 viewDir = normalize(uEye - vPos);
  float dist = length(vPos - uEye);
  float alt = clamp(uAltitude / 4500.0, 0.0, 1.0);
  vec3 haze = fogColor();
  float fog = 1.0 - exp(-dist * uFogDensity * mix(1.08, 0.58, alt));
  fog = clamp(fog, 0.0, 1.0);

  if (uMode == 5) {
    fragColor = vec4(0.02, 0.025, 0.02, vColor.r * (1.0 - fog));
    return;
  }

  if (uMode == 8) {
    float disc = 1.0 - smoothstep(0.12, 0.5, length(vUv - vec2(0.5)));
    float alpha = vColor.r * disc * (1.0 - fog * 0.35);
    fragColor = vec4(0.73, 0.64, 0.50, alpha);
    return;
  }

  if (uMode == 2) {
    float depth = clamp(vUv.x, 0.0, 1.0);
    vec2 g = waveGrad(vPos.xz, uTime);
    vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
    vec3 shallow = vec3(0.30, 0.58, 0.56);
    vec3 deep = vec3(0.02, 0.12, 0.28);
    vec3 water = mix(shallow, deep, smoothstep(0.0, 0.75, depth));
    vec2 world = worldOf(vPos);
    float streak = noise(world * 0.07 + vec2(uTime * 0.04, 0.0));
    float shore = smoothstep(0.5, 0.02, depth + (streak - 0.5) * 0.22);
    float crest = smoothstep(0.55, 0.9, streak);
    float foam = clamp(shore * (0.45 + 0.7 * crest) + shore * shore * 0.35, 0.0, 1.0);
    water = mix(water, vec3(0.86, 0.90, 0.88), foam);
    vec3 refl = reflect(-viewDir, n);
    float up = pow(clamp(refl.y, 0.0, 1.0), 0.65);
    vec3 sky = mix(haze, vec3(0.20, 0.38, 0.68), up);
    float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.4);
    float spec = pow(max(dot(refl, sunDir), 0.0), 140.0);
    vec3 color = mix(water, sky, fres * 0.72);
    color += spec * vec3(1.0, 0.95, 0.82);
    color += pow(max(dot(refl, sunDir), 0.0), 28.0) * vec3(1.0, 0.90, 0.68) * 0.28;
    float alpha = mix(0.68, 0.96, max(fres, foam * 0.55)) * vCoverage;
    fragColor = vec4(mix(color, haze, fog), alpha);
    return;
  }

  if (uMode == 7) {
    float kind = floor(vUv.x + 0.001);
    vec3 albedo = vColor;
    vec3 n = normalize(vNormal);
    float ndl = dot(n, sunDir);
    float sun = clamp(ndl, 0.0, 1.0);
    float hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 ambient = mix(vec3(0.24, 0.19, 0.14), vec3(0.38, 0.48, 0.62), hemi);
    if (kind < 0.5) {
      float across = fract(vUv.x) / 0.49;
      float edge = smoothstep(0.62, 0.86, abs(across - 0.5) * 2.0);
      albedo = mix(albedo, vec3(0.50, 0.47, 0.42), edge);
      float dash = step(0.55, fract(vUv.y * 0.045));
      float center = smoothstep(0.12, 0.0, abs(across - 0.5));
      albedo = mix(albedo, vec3(0.78, 0.74, 0.62), center * dash);
    } else if (kind < 1.5) {
      float along = fract(vUv.x) / 0.49;
      float story = fract(vPos.y * 0.42);
      float bay = fract(along * 6.5);
      float pane = step(0.16, story) * step(story, 0.78) * step(0.18, bay) * step(bay, 0.78);
      float glow = step(0.74, hash(floor(vec2(along * 6.5, floor(vPos.y * 0.42) + vColor.r * 19.0))));
      vec3 glass = mix(albedo * 0.32, vec3(1.0, 0.78, 0.42), glow * (0.35 + 0.65 * (1.0 - sun)));
      albedo = mix(albedo, glass, pane);
    }
    vec3 lit = albedo * (ambient * 0.7 + vec3(1.0, 0.90, 0.74) * sun * 1.05);
    if (kind > 1.5 && kind < 2.5) lit *= 0.92;
    fragColor = vec4(mix(lit, haze, fog), 1.0);
    return;
  }

  vec3 albedo = vColor;
  vec3 n = normalize(vNormal);

  if (uMode == 0) {
    vec2 world = worldOf(vPos);
    float macro = fbm(world * 0.0024);
    float greenness = albedo.g - max(albedo.r, albedo.b);
    float meadow = smoothstep(0.015, 0.07, greenness) * smoothstep(0.12, 0.02, 1.0 - n.y);
    float woods = smoothstep(0.42, 0.74, fbm(world * 0.0048 + vec2(8.0, 3.0)));
    albedo *= 0.72 + 0.48 * macro;
    albedo *= mix(vec3(1.0), vec3(1.08, 0.96, 0.82), meadow * clamp(macro - 0.35, 0.0, 1.0));
    albedo *= mix(1.0, 0.62, woods * meadow);
    vec2 warp = vec2(noise(world * 0.0016), noise(world * 0.0016 + vec2(5.0, 1.0)));
    vec2 field = world * 0.0044 + (warp - 0.5) * 2.8;
    float hedgerow = smoothstep(0.42, 0.5, max(abs(fract(field.x) - 0.5), abs(fract(field.y) - 0.5)));
    float plot = noise(floor(field * 0.5) + 2.0);
    albedo = mix(albedo, albedo * vec3(0.78 + 0.36 * plot, 1.02, 0.8), meadow * 0.55);
    albedo = mix(albedo, albedo * vec3(0.7, 0.8, 0.62), hedgerow * meadow * 0.22);
    float cloud = smoothstep(0.42, 0.75, noise(world * 0.00018 + vec2(uTime * 0.0012, 0.4)));
    albedo *= mix(1.0, 0.86, cloud * meadow);
    float e = 3.2;
    float scale = 0.11;
    float h0 = noise(world * scale);
    float he = noise((world + vec2(e, 0.0)) * scale);
    float hn = noise((world + vec2(0.0, e)) * scale);
    float fine = 0.34;
    h0 += noise(world * fine) * 0.45;
    he += noise((world + vec2(e, 0.0)) * fine) * 0.45;
    hn += noise((world + vec2(0.0, e)) * fine) * 0.45;
    float snow = smoothstep(0.72, 0.9, min(albedo.r, albedo.b));
    float slope = smoothstep(0.04, 0.4, 1.0 - n.y);
    float amp = mix(1.6, 3.4, slope) * (1.0 - snow * 0.85);
    float dhdx = (he - h0) / e;
    float dhdn = (hn - h0) / e;
    n = normalize(n + vec3(-dhdx, 0.0, dhdn) * amp);
  }

  if (uMode == 1) {
    float len = max(vColor.r, 1.0);
    float halfW = max(vColor.g * 0.5, uHalfWidth);
    vec2 world = worldOf(vPos);
    float grain = noise(world * 0.22);
    float speckle = noise(world * 1.15 + vec2(4.0, 1.0));
    float streak = noise(vec2(vUv.x * 0.35, vUv.y * 0.02));
    vec3 asphalt = vec3(0.20, 0.20, 0.21) * (0.62 + 0.55 * grain + 0.18 * speckle);
    float lane = min(abs(abs(vUv.x) - 3.5), abs(abs(vUv.x) - 8.2));
    float wear = smoothstep(2.2, 0.2, lane);
    asphalt *= 1.0 - 0.22 * wear;
    asphalt *= 0.88 + 0.16 * streak;
    float edge = step(halfW - 0.4, abs(vUv.x));
    float dash = step(0.58, fract(vUv.y / 20.0));
    float center = step(abs(vUv.x), 0.16) * dash;
    float stripe = step(0.42, fract((vUv.x + halfW) / 2.7));
    float keysNear = step(12.0, vUv.y) * step(vUv.y, 48.0);
    float keysFar = step(len - 48.0, vUv.y) * step(vUv.y, len - 12.0);
    float keys = max(keysNear, keysFar) * stripe * step(abs(vUv.x), halfW - 1.1);
    float aimSide = step(3.4, abs(vUv.x)) * step(abs(vUv.x), 10.0);
    float aim = step(260.0, vUv.y) * step(vUv.y, 330.0) * aimSide;
    float zone = step(150.0, vUv.y) * step(vUv.y, 190.0) * aimSide;
    float nums = runwayNumbers(vUv, len, vColor.b);
    float numberBand = 0.0;
    if (len > 160.0) {
      numberBand = step(72.0, vUv.y) * step(vUv.y, 94.0);
      numberBand = max(numberBand, step(len - 94.0, vUv.y) * step(vUv.y, len - 72.0));
    }
    center *= 1.0 - numberBand;
    float marks = max(max(edge, center), max(keys, max(aim, max(zone, nums))));
    albedo = mix(asphalt, vec3(0.94, 0.93, 0.88), marks);
  }

  float ndl = dot(n, sunDir);
  float sun = clamp(ndl, 0.0, 1.0);
  float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
  float hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = mix(vec3(0.24, 0.19, 0.14), vec3(0.38, 0.48, 0.62), hemi);
  float soft = mix(sun, wrap, (uMode == 0 || uMode == 4 || uMode == 6) ? 0.55 : (uMode == 3 ? 0.28 : 0.08));
  vec3 lit = albedo * (ambient * 0.58 + vec3(1.0, 0.90, 0.74) * soft * 1.18);
  if (uMode == 4 || uMode == 6) lit *= 0.76 + 0.24 * hemi;
  if (uMode == 6) lit *= mix(0.84, 1.14, smoothstep(0.2, 0.92, n.y));
  // The cockpit looks at undersides the chase camera rarely shows. A ground bounce
  // keeps those faces in their paint instead of dropping to black.
  if (uMode == 3) lit += albedo * vec3(0.22, 0.18, 0.15) * (1.0 - hemi);

  int kind = int(floor(vUv.x + 0.5));
  if (uMode == 3) {
    if (kind == 6) {
      float blink = step(0.6, fract(uTime * 0.8));
      lit = albedo * (0.15 + 1.7 * blink);
      fog *= 0.35;
    } else if (kind == 4) {
      lit = albedo * 1.55;
      fog *= 0.4;
    } else {
      float power = 34.0;
      float amount = 0.2;
      if (kind == 1) { power = 110.0; amount = 0.78; }
      else if (kind == 2) { power = 80.0; amount = 0.5; }
      else if (kind == 3) { power = 5.0; amount = 0.025; }
      else if (kind == 5) { power = 42.0; amount = 0.16; }
      vec3 halfVec = normalize(sunDir + viewDir);
      lit += pow(max(dot(n, halfVec), 0.0), power) * vec3(1.0, 0.96, 0.88) * amount;
      if (kind == 1) {
        float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 2.5);
        lit = mix(lit, vec3(0.58, 0.72, 0.84), fres * 0.55);
      }
      if (kind == 0 || kind == 5) {
        float coord = kind == 0 ? vUv.y * 0.78 : vUv.y * 4.0;
        float f = fract(coord);
        float seam = smoothstep(0.045, 0.0, min(f, 1.0 - f));
        lit *= 1.0 - seam * 0.22;
      }
    }
  } else if (uMode == 1) {
    vec3 halfVec = normalize(sunDir + viewDir);
    lit += pow(max(dot(n, halfVec), 0.0), 18.0) * vec3(0.7, 0.68, 0.62) * 0.045;
    float len = max(vColor.r, 1.0);
    float halfW = max(vColor.g * 0.5, uHalfWidth);
    float edgeLamp = step(halfW - 1.45, abs(vUv.x)) * step(abs(vUv.x), halfW - 0.35);
    float lampOn = step(0.82, fract(vUv.y / 28.0));
    if (edgeLamp * lampOn > 0.5) lit = vec3(0.98, 0.93, 0.75);
    float bar = step(0.42, fract((vUv.x + halfW) / 3.4));
    float nearL = step(4.0, vUv.y) * step(vUv.y, 12.0);
    float farL = step(len - 12.0, vUv.y) * step(vUv.y, len - 4.0);
    if (max(nearL, farL) * bar * step(abs(vUv.x), halfW - 1.8) > 0.5) lit = vec3(0.32, 0.90, 0.46);
  }

  float coverage = (uMode == 0 || uMode == 6) ? vCoverage : 1.0;
  fragColor = vec4(mix(lit, haze, fog), coverage);
}`;
