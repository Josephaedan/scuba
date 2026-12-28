// The loading screen's shaders. Everything is drawn in flat strips of colour, above and below the water.
//
// The view is cut at the lens, uNear metres in front of the eye. Each pixel whose point on the lens is under the
// waves shows the water, and every other pixel shows the air, so the water line climbs the screen as it sinks.
import { FLAG_Z } from "./boat-mesh";

const HEAD = `#version 300 es
precision highp float;
uniform mat4 uView;
uniform vec3 uEye, uRight, uUp, uAhead;
uniform vec2 uSpan, uSize;
uniform float uTime, uDist, uSpeed, uBlue, uDim, uNear;
uniform vec3 uSky[4], uSunDir, uSun, uSeaTint, uBoatTint;
uniform float uNight;

float wave(vec2 p) {
  float calm = exp(-length(p) * .018);
  p.x += uDist;
  return calm * (.16 * sin(p.x * .55 + uTime * .9 + p.y * .2)
    + .11 * sin(p.y * .8 - uTime * 1.1 + p.x * .33)
    + .06 * sin(p.x * 1.5 - p.y * 1.1 + uTime * 1.7));
}
`;

const FRAG = `
out vec4 o;
/* The way from the eye through this pixel: one metre ahead for each unit. */
vec3 ray() {
  vec2 s = gl_FragCoord.xy / uSize * 2. - 1.;
  return uAhead + uRight * s.x * uSpan.x + uUp * s.y * uSpan.y;
}
/* How far this pixel's point on the lens is above the water. */
float overWater() {
  vec3 p = uEye + ray() * uNear;
  return p.y - wave(p.xz);
}
/* The site's own water colour, from the surface down: blue, or else the green the strips are given in. */
vec3 water(vec3 c) {
  vec3 blue = mix(vec3(.05, .2, .43), vec3(.2, .58, .76), smoothstep(.3, .68, c.g));
  blue = mix(blue, vec3(.72, .9, .95), smoothstep(.68, .97, c.g));
  return mix(c, blue, uBlue) * uSeaTint * uDim;
}
/* The colour of the water at a height below the surface, in strips. */
vec3 deep(float y) {
  float d = -y;
  vec3 c = vec3(.31, .64, .57);
  c = mix(c, vec3(.227, .557, .5), step(2., d));
  c = mix(c, vec3(.184, .486, .447), step(5., d));
  c = mix(c, vec3(.165, .427, .388), step(8.5, d));
  c = mix(c, vec3(.137, .373, .36), step(12., d));
  c = mix(c, vec3(.106, .32, .34), step(16., d));
  return water(c);
}
`;

/** One triangle over the whole view. */
const FULL = `${HEAD}
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., .99999, 1);
}`;

export const BACKGROUND = [
  FULL,
  `${HEAD}${FRAG}
void main() {
  vec3 d = ray();
  if (overWater() < 0.) {
    o = vec4(deep(uEye.y + d.y * 11.), 1);
    return;
  }
  d = normalize(d);
  vec3 c = uSky[0];
  c = mix(c, uSky[1], step(.05, d.y));
  c = mix(c, uSky[2], step(.14, d.y));
  c = mix(c, uSky[3], step(.27, d.y));
  float a = acos(dot(d, normalize(uSunDir)));
  c = mix(c, mix(c, uSun, .3), step(a, .125));
  c = mix(c, uSun, step(a, .095));
  o = vec4(c, 1);
}`,
] as const;

export const SEA = [
  `${HEAD}
layout(location = 0) in vec2 at;
out vec3 w;
void main() {
  w = vec3(at.x, wave(at), at.y);
  gl_Position = uView * vec4(w, 1);
}`,
  `${HEAD}${FRAG}
in vec3 w;
float ripple(vec2 p) {
  return sin(p.x * 2.1 + sin(p.y * 2.7)) * sin(p.y * 2.3 + sin(p.x * 1.7));
}
/* From below: a window of light over the diver that fades, ring by ring, into the water around it. */
vec3 below() {
  float d = length(w - uEye) + wave(w.xz * 1.3) * 9. + ripple(vec2(w.x + uDist, w.z) * .28) * 1.6;
  vec3 c = vec3(.86, .95, .9);
  c = mix(c, vec3(.69, .88, .81), step(5.2, d));
  c = mix(c, vec3(.56, .8, .725), step(7.6, d));
  c = mix(c, vec3(.4, .7, .627), step(11., d));
  c = mix(c, vec3(.31, .64, .57), step(16., d));
  c = water(c);
  /* The last rings are the water's own strips, so the surface has no edge. */
  vec3 far = deep(uEye.y + ray().y * 11.);
  return mix(c, far, step(22., d));
}
vec3 above() {
  vec2 p = vec2(w.x + uDist, w.z);
  float d = length(w.xz - uEye.xz), h = w.y + .03 * ripple(p * .8);
  vec3 c = vec3(.227, .557, .5);
  c = mix(c, vec3(.31, .64, .57), step(-.06, h));
  c = mix(c, vec3(.4, .7, .627), step(.1, h));
  c = mix(c, vec3(.56, .8, .725), step(.215, h));
  c = mix(c, vec3(.4, .7, .627), step(38., d) * .6);
  c = mix(c, vec3(.56, .8, .725), step(80., d) * .75);
  c = water(c);
  vec3 foam = uSeaTint, thin = mix(vec3(.81, .914, .88), vec3(.8, .91, .96), uBlue) * uSeaTint;
  /* The wake. It shortens as the boat slows down. */
  float b = -w.x - 3.6, z = abs(w.z), q = ripple(p * 1.6) * .32;
  float F = 1. - b / (34. * uSpeed + .01);
  if (b > 0. && F > 0.) {
    float e = 1.1 + b * .2;
    float a = max(step(z, e + q) * step(e - .55 * F - .25, z + q), step(z + q * 2., 1.05 - b * .035));
    c = mix(c, thin, step(z, e + q) * step(.3, F));
    c = mix(c, foam, a * step(.08 + q * .5, F));
  }
  /* The water pushed aside along the hull. */
  float t = (w.x + 4.4) / 9.2;
  if (t > 0. && t < 1.03) {
    float hull = 1.3 * (t < .45 ? 1. : pow(max(0., 1. - pow((t - .45) / .55, 2.3)), .8));
    c = mix(c, foam, step(z - hull, (.3 + q + .5 * (1. - t)) * mix(.35, 1., uSpeed)));
  }
  return c;
}
void main() {
  o = vec4(overWater() < 0. ? below() : above(), 1);
}`,
] as const;

export const BOAT = [
  `${HEAD}
layout(location = 0) in vec3 at;
layout(location = 1) in vec3 tone;
uniform mat4 uModel;
out vec3 c, w;
out float flag;
void main() {
  vec3 q = at;
  c = tone;
  flag = 0.;
  if (at.z > ${FLAG_Z - 100}.) {
    float s = at.z - ${FLAG_Z}.;
    q.z = sin(s * 4. - uTime * 9.) * .16 * min(1., s * 2.);
    flag = 1.;
    c = vec3(s / 1.26 - (at.y - 3.55) / .7, 0, 0);
  }
  vec4 p = uModel * vec4(q, 1);
  w = p.xyz;
  gl_Position = uView * p;
}`,
  `${HEAD}${FRAG}
in vec3 c, w;
in float flag;
uniform float uFar;
uniform mat4 uModel;
void main() {
  /* The islands stand in the water, but are too far to see through it. */
  if (uFar > .5 && (w.y < 0. || overWater() < 0.)) discard;
  vec3 n = normalize(cross(dFdx(w), dFdy(w)));
  if (dot(n, uEye - w) < 0.) n = -n;
  /* The light goes with the boat: a face keeps its tone however the boat rolls and pitches. */
  float l = dot(n * mat3(uModel), normalize(vec3(.35, .8, .55)));
  float s = .68 + .14 * smoothstep(-.01, .05, l) + .15 * smoothstep(.35, .41, l) + .09 * smoothstep(.69, .75, l);
  /* The flag's cloth bends all the time, so its tone only drifts. */
  if (flag > .5) s = mix(.86, 1.04, smoothstep(-.4, .9, l));
  float lit = smoothstep(.82, .97, s);
  vec3 k = flag > .5 ? (abs(c.x) < .17 ? vec3(1) : vec3(.88, .2, .1)) : c;
  bool glass = distance(k, vec3(.227, .557, .502)) < .02;
  k *= mix(vec3(.86, .9, 1.08), vec3(1), lit) * mix(s, 1. + (s - 1.) * .35, uFar);
  k *= uBoatTint;
  /* The cabin is lit at night. */
  if (glass && uNight > .5) k = vec3(1, .76, .3) * mix(.9, 1., lit);
  if (overWater() < 0.) k = mix(k, deep(w.y - 4.), .5);
  o = vec4(k, 1);
}`,
] as const;

/**
 * The diver who waits below: the dive's own mesh and matrices (shaders/diver.ts), in flat strips of colour.
 * uPlace puts the site's metres into this sea.
 */
export const DIVER = [
  `${HEAD}
layout(location = 0) in vec3 at;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 tone;
layout(location = 3) in vec4 bone;
layout(location = 4) in vec2 extra;
uniform mat4 uBones[16], uPlace;
out vec3 w, n, c, q;
flat out int part;
void main() {
  int id = int(bone.x), m = id >> 4;
  mat4 M = uBones[id & 15] * bone.z + uBones[int(bone.y)] * (1. - bone.z - extra.y) + uBones[int(extra.x)] * extra.y;
  mat4 S = uBones[14];
  vec3 p = at, k = normal;
  part = m;
  q = at;
  c = tone;
  w = n = vec3(0);
  bool hold = S[1].z > .5;
  if ((m == 7 && hold) || ((m == 8 || m == 9) && !hold) || (m == 12 && S[2].w > .5)) {
    gl_Position = vec4(0, 0, -2, 1);
    return;
  }
  if (m == 9 && bone.w > 0.) p += vec3(-.012, .038, .01) * S[1].w * bone.w;
  if (m == 5 && bone.w > 0.) {
    float f = p.x < 0. ? S[0].x : S[1].x;
    p.z += f * bone.w * bone.w * .3;
    p.y += abs(f) * bone.w * bone.w * .08;
  }
  if (m == 6) p += k * mix(-.012, .036, S[1].y);
  if ((m < 4 || m == 6 || m == 8 || m == 9) && tone.r > 1.1 && tone.r < 2.) c = tone.r < 1.65 ? S[3].rgb : S[0].yzw;
  vec4 o = uPlace * (M * vec4(p, 1));
  w = o.xyz;
  n = mat3(uPlace) * (mat3(M) * k);
  gl_Position = uView * o;
}`,
  `${HEAD}${FRAG}
uniform mat4 uBones[16];
in vec3 w, n, c, q;
flat in int part;
void main() {
  vec3 accent = uBones[14][0].yzw, dark = vec3(.03, .024, .09), a = c;
  float side = abs(q.x);
  if (part == 11 && c.x < 0.) discard;
  if (part == 0 && c.r > 2.) { o = vec4(1, .97, .86, 1); return; }
  if (part == 4) {
    a = c.x > 0. ? accent : dark;
    if (q.y > .56 && side < .09) {
      vec2 h = vec2(q.x, q.y - .684);
      if (q.z < -.032 && length((h + vec2(0, .038)) / vec2(.04, .05)) < 1.) a = vec3(.5, .31, .21);
      if (q.z < -.032 && length(h / vec2(.067, .038)) < 1.) a = accent;
      if (q.z < -.048 && length(h / vec2(.06, .031)) < 1.) a = vec3(.12, .42, .5);
    }
  } else if (part == 5) {
    float edge = c.x - .118 - 9. * c.y * c.y;
    a = edge > 0. || abs(c.x - .078) < .0035 ? accent : uBones[14][2].rgb * (c.x > .3 ? 1.05 : .8);
  } else if (part == 2) {
    if (abs(q.y - .147) < .0045 || abs(q.y - .203) < .0045 || q.y < -.075) a = dark;
    if (abs(q.y - .335) < .009) a = accent;
  } else if (part == 11) a = vec3(.07, .08, .105);
  vec3 N = normalize(n);
  float l = N.y * .8 + dot(N, normalize(uEye - w)) * .35;
  float s = l > .55 ? 1.25 : l > .12 ? 1. : .74;
  vec3 k = pow(clamp(a * 1.25, 0., 1.), vec3(1. / 2.2)) * s;
  /* The water takes its share, more of the red. */
  k = mix(k * vec3(.86, .98, 1.02), deep(w.y + 2.), .16);
  o = vec4(k * mix(vec3(1), uSeaTint, .5), 1);
}`,
] as const;

/** Over everything: shafts of light under the water, and the bright line where the water meets the lens. */
export const LENS = [
  FULL,
  `${HEAD}${FRAG}
void main() {
  float over = overWater();
  vec3 d = ray();
  float line = step(abs(over + .02), .028);
  float slant = dot(d, uRight) - dot(d, uUp) * .4;
  float shaft = step(.55, sin(slant * 17. + uTime * .25)) * .6 + step(.72, sin(slant * 9.3 - uTime * .18)) * .4;
  shaft *= step(over, 0.) * smoothstep(-.5, .35, d.y) * exp(uEye.y * .14) * .34 * (1. - uNight * .7);
  o = vec4(mix(vec3(.86, .95, .9), vec3(1), line) * mix(uSeaTint, vec3(1), .4), max(line, shaft));
}`,
] as const;

/** Bubbles that rise past the lens. */
export const BUBBLES = [
  `${HEAD}
out float show;
float r(float n) { return fract(sin(n * 91.7) * 4731.3); }
void main() {
  float i = float(gl_VertexID);
  float far = 3.2 + r(i) * 6., rise = fract(r(i + 50.) + uTime * (.1 + .12 * r(i + 9.)));
  vec3 p = uEye + uAhead * far
    + uRight * (r(i + 20.) * 2. - 1.) * uSpan.x * far
    + uRight * sin(uTime * 2. + i) * .06
    + uUp * (rise * 2.6 - 1.3) * uSpan.y * far;
  show = step(p.y, wave(p.xz) - .15);
  gl_Position = uView * vec4(p, 1);
  gl_PointSize = uSize.y * (.03 + .06 * r(i + 70.)) / far;
}`,
  `${HEAD}${FRAG}
in float show;
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float d = length(p);
  if (show < .5 || d > 1. || overWater() > 0.) discard;
  float shine = step(length(p - vec2(-.35, -.35)), .28);
  o = vec4(mix(vec3(.75, .91, .85), vec3(1), shine) * uSeaTint, d > .78 || shine > .5 ? .95 : .4);
}`,
] as const;
