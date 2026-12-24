export const VERTEX = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

export const FRAGMENT = `
precision mediump float;
uniform vec2 size;
uniform float time;
uniform float renderScale;

const float dotSize = 13.5;
const float speed = 0.35;
const float waveWidth = 1.25;
const float colorSplit = 10.0;
const float spinAmount = 8.0;
const float sway = 10.0;
const float waveGap = 3.2;

uniform float revealProgress;
uniform float frozenWaveTime;
uniform vec2 imageSize;
uniform sampler2D image;
uniform sampler2D backdrop;
uniform vec2 backdropSize;

float brightnessAt(vec2 uv) {
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return dot(texture2D(image, uv).rgb, vec3(0.299, 0.587, 0.114)) * inside.x * inside.y;
}

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// How much light one moving band puts on point p, as red, green and blue.
vec3 wave(vec2 p, float turnIndex) {
  float cycle = 3.0 * waveGap;
  float waveTime = frozenWaveTime > 0.0 ? frozenWaveTime : time;
  float clock = waveTime * speed + 1.2 - turnIndex * waveGap;
  float age = mod(clock, cycle);
  if (age > 3.8) return vec3(0.0);
  float fade = smoothstep(0.0, 0.45, age) * (1.0 - smoothstep(2.7, 3.8, age));
  fade = mix(fade, 1.0, revealProgress);

  vec2 trip = vec2(mod(floor(clock / cycle), 97.0), turnIndex * 19.0 + 31.0);
  float spin = (hash(trip + 17.0) - 0.5) * spinAmount;
  float angle = hash(trip) * 6.28318 + (age / 3.8 - 0.5) * spin;
  vec2 dir = vec2(cos(angle), sin(angle));

  // Push the point around with noise, so the band is not a straight stripe.
  float seed = hash(trip + 3.0) * 40.0;
  float scale = 0.9 + 1.6 * hash(trip + 5.0);
  vec2 bend = vec2(
    noise(p * scale + vec2(seed + time * 0.19, 0.0)),
    noise(p * scale + vec2(5.2, seed - time * 0.16))
  );
  vec2 q = p + (0.4 + 0.8 * hash(trip + 9.0)) * (bend - 0.5);

  float alongBand = dot(q, vec2(-dir.y, dir.x));
  float curve = (hash(trip + 11.0) - 0.5) * 0.9;
  float ripple = noise(vec2(alongBand * 2.4 + seed, time * 0.15)) - 0.5;
  float fromMiddle = dot(q, dir) - (age * 0.72 - 1.25) + curve * alongBand * alongBand + 0.55 * ripple;
  float thick = 0.55 + 0.9 * noise(vec2(alongBand * 1.7 - seed, time * 0.12));

  // Red and blue are measured slightly off from green, which gives the band colored edges.
  vec3 fromMiddleRgb = fromMiddle + vec3(0.06, 0.0, -0.06);
  vec3 width = mix(vec3(0.44), vec3(0.24), step(0.0, fromMiddleRgb)) * waveWidth * thick;
  width *= 1.0 + 6.0 * revealProgress * revealProgress * revealProgress;
  vec3 x = fromMiddleRgb / width;
  return fade * exp(-x * x);
}

// 1 inside a dot, 0 between dots.
float dots(vec2 px) {
  mat2 tilt = mat2(0.891, 0.454, -0.454, 0.891);
  vec2 p = tilt * px / dotSize;
  vec2 cell = vec2(1.0, 1.732);
  vec2 a = mod(p, cell) - cell * 0.5;
  vec2 b = mod(p - cell * 0.5, cell) - cell * 0.5;
  float d = min(length(a), length(b));
  return smoothstep(0.42, 0.22, d);
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y * renderScale - gl_FragCoord.y) / renderScale;
  vec2 p = px / size * 2.0 - 1.0;

  vec3 light = max(wave(p, 0.0), max(wave(p, 1.0), wave(p, 2.0)));
  float lum = dot(light, vec3(0.333));
  if (lum < 0.004 && revealProgress == 0.0) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 0.35);
    return;
  }

  vec2 swayed = px + sway * vec2(
    sin(px.y * 0.017 + time * 1.1),
    sin(px.x * 0.015 - time * 0.9)
  );
  float reach = colorSplit * (1.0 + 0.6 * sin(p.x * 2.6 + p.y * 3.1 - time * 0.8));
  vec2 split = vec2(0.45 * sin(p.y * 2.0 + time * 0.6), 1.0) * reach;
  vec3 dot3 = vec3(dots(swayed + split), dots(swayed), dots(swayed - split));

  float shown = smoothstep(0.05, 0.7, lum);
  vec3 color = vec3(0.30) + shown * (0.46 * dot3 - 0.09 * (dot3.gbr + dot3.brg));
  color += (hash(px + fract(time) * 91.0) - 0.5) * 0.05;

  float alpha = 0.35 + 0.5 * lum;
  vec3 rgb = color * light;
  if (revealProgress == 0.0) {
    gl_FragColor = vec4(rgb, alpha);
    return;
  }

  float start = mix(1.05, 0.25, smoothstep(0.0, 0.7, revealProgress));
  float seeThrough = max(
    smoothstep(start, start + 0.3, lum),
    smoothstep(0.7, 1.0, revealProgress)
  );

  vec2 fitted = imageSize * min(size.x / imageSize.x, size.y / imageSize.y);
  vec2 uv = (px - (size - fitted) * 0.5) / fitted;
  vec2 stepUv = 4.0 / fitted;

  float here = brightnessAt(uv);
  float detail = abs(here - brightnessAt(uv + vec2(stepUv.x, 0.0))) +
                abs(here - brightnessAt(uv + vec2(0.0, stepUv.y)));
  detail = clamp(here * 0.45 + detail * 3.5, 0.0, 1.0);

  vec3 tint = mix(vec3(dot(dot3, vec3(0.333))), dot3, 0.55);
  vec3 glow = tint * (0.1 + 0.6 * detail) * 4.0 * seeThrough * (1.0 - seeThrough);

  vec2 covering = backdropSize * max(size.x / backdropSize.x, size.y / backdropSize.y);
  vec3 behind = texture2D(backdrop, (px - (size - covering) * 0.5) / covering).rgb;

  float rest = 1.0 - seeThrough;
  gl_FragColor = vec4(
    (behind * (1.0 - alpha) + rgb) * rest + glow,
    max(rest, max(glow.r, max(glow.g, glow.b)))
  );
}
`;
