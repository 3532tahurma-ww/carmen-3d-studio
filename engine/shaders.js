// All GLSL. Lighting happens in linear colour; the last pass turns it into screen colour.

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow; precision highp sampler2DArray;
`;
const LIGHT = `
uniform vec3 uSun, uSunCol, uSkyCol, uGndCol, uFogCol, uEye, uTopCol;
uniform mat4 uShadowM; uniform sampler2DShadow uShadow; uniform sampler2D uNoise;
uniform float uTime, uNight, uFar;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
float shadowAt(vec3 p) {
  vec3 s = (uShadowM * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  vec2 e = abs(s.xy - 0.5) * 2.0; float edge = smoothstep(0.86, 1.0, max(e.x, e.y));
  if (edge >= 1.0 || s.z >= 1.0) return 1.0;
  float t = 1.0 / float(textureSize(uShadow, 0).x), a = 0.0;
  for (int i = 0; i < 9; i++) a += texture(uShadow, vec3(s.xy + (vec2(i % 3, i / 3) - 1.0) * t, s.z));
  return mix(a / 9.0, 1.0, edge);
}
float cloudShade(vec3 p) { return 1.0 - 0.35 * smoothstep(0.52, 0.7, texture(uNoise, p.xz * 0.0021 + uTime * 0.0012).r) * (1.0 - uNight); }
vec3 ambient(vec3 n) { return mix(uGndCol, uSkyCol, n.y * 0.5 + 0.5); }
vec3 fog(vec3 c, vec3 p) {
  vec3 d = p - uEye; float l = length(d), f = 1.0 - exp(-pow(l / uFar, 1.6)), s = pow(max(dot(d / l, uSun), 0.0), 6.0);
  return mix(c, uFogCol + uSunCol * s * 0.16, f * 0.94);
}
`;

export const SHADERS = {
  sky: [HEAD + `
uniform vec3 uRight, uUp, uFwd; out vec3 vD;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vD = uFwd + uRight * p.x + uUp * p.y; gl_Position = vec4(p, 0.99999, 1.0); }`, HEAD + LIGHT + `
in vec3 vD; out vec4 o; uniform float uStudio;
void main() {
  vec3 d = normalize(vD);
  float r = length(vec2(d.x * 0.8, d.y - 0.02));
  vec3 c = mix(uFogCol, uTopCol, smoothstep(0.0, 0.62, r));
  if (d.y < -0.001) { vec3 p = uEye - d * (uEye.y / d.y); float l = length(p.xz * vec2(1.0, 1.25)); c *= 1.0 - 0.5 * exp(-l * l * 14.0) - 0.16 * exp(-l * l * 2.2); }
  o = vec4(c, 1.0);
}`],

  // Skinned characters with cel shading. Materials: 0 skin 1 cloth 2 hair 3 metal 4 face 5 gem 6 leather
  actor: [HEAD + `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aB; layout(location=5) in vec4 aW;
uniform mat4 uView; uniform vec4 uBones[192]; uniform vec3 uCam; uniform float uLine;
out vec3 vP, vN, vC, vR; out vec2 vUv; flat out float vM;
void main() {
  ivec4 b = ivec4(aB + 0.5) * 3;
  vec4 x = uBones[b.x] * aW.x + uBones[b.y] * aW.y + uBones[b.z] * aW.z + uBones[b.w] * aW.w;
  vec4 y = uBones[b.x + 1] * aW.x + uBones[b.y + 1] * aW.y + uBones[b.z + 1] * aW.z + uBones[b.w + 1] * aW.w;
  vec4 z = uBones[b.x + 2] * aW.x + uBones[b.y + 2] * aW.y + uBones[b.z + 2] * aW.z + uBones[b.w + 2] * aW.w;
  vec4 p = vec4(aPos, 1.0); vP = vec3(dot(x, p), dot(y, p), dot(z, p)); vN = normalize(vec3(dot(x.xyz, aNor), dot(y.xyz, aNor), dot(z.xyz, aNor)));
  vC = aCol.rgb; vUv = aUv; vM = aCol.a; vR = aPos;
#ifdef LINE
  float d = distance(vP, uCam), w = min(0.0004 + d * 0.0006, 0.0065) * uLine; if (vM > 1.5 && vM < 2.5) w *= 0.25 + 0.75 * (1.0 - vUv.y);
  vP += vN * w;
#endif
  gl_Position = uView * vec4(vP, 1.0);
}`, HEAD + LIGHT + `
in vec3 vP, vN, vC, vR; in vec2 vUv; flat in float vM; out vec4 o;
uniform sampler2DArray uFace; uniform float uExpr, uStudio, uGone; uniform vec3 uHeadUp; uniform vec4 uGlow;
void main() {
  float burnt = uGone > 0.0 ? texture(uNoise, vec2(vR.x + vR.z * 0.7, vR.y) * 0.6).g * 0.7 + 0.15 + vR.y * 0.03 - uGone : 1.0;
  if (burnt < 0.0) discard;
#if defined(DEPTH)
  o = vec4(1);
#elif defined(LINE)
  vec3 c = lin(vC); float g = dot(c, vec3(0.33));
  c = mix(vec3(g), c, 1.35) * (vM == 4.0 || vM == 0.0 ? vec3(0.42, 0.2, 0.17) : vec3(0.2, 0.17, 0.22));
  o = vec4(fog(max(c, 0.0) * (uSunCol * 0.5 + uSkyCol), vP), 1.0);
#else
  vec3 n = normalize(vN), v = normalize(uEye - vP), c = vC; bool face = vM == 4.0, skin = vM < 0.5 || face, hair = vM == 2.0;
  float sh = uStudio > 0.5 ? 1.0 : shadowAt(vP + uSun * 0.5) * cloudShade(vP);
  vec4 t = vec4(0);
  if (face && vR.z > 0.0) { vec2 u = vec2(vR.x, 1.605 - vR.y) / 0.2 + 0.5; t = texture(uFace, vec3(u, uExpr)); c = pow(pow(c, vec3(2.2)) * (1.0 - t.a) + pow(t.rgb / max(t.a, 0.001), vec3(2.2)) * t.a, vec3(1.0 / 2.2)); }
  c = lin(c);
  float d = dot(n, uSun);
  if (hair) d += (texture(uNoise, vec2(vUv.x * 0.3 + vR.x * 1.7, vR.y * 0.35)).g - 0.5) * 0.25;
  float lit = (face ? smoothstep(-0.16, 0.06, d) : skin ? smoothstep(-0.02, 0.16, d) : smoothstep(0.02, 0.11, d)) * sh;
  // The fringe and the chin cast a painted shadow
  if (face) { float brow = smoothstep(1.632, 1.655, vR.y + abs(vR.x) * 0.1); lit *= 1.0 - brow * 0.75; }
  if (vM < 0.5 && vR.y > 1.4) lit *= smoothstep(1.475, 1.452, vR.y);
  vec3 tint = skin ? vec3(0.93, 0.66, 0.62) : hair ? vec3(0.72, 0.5, 0.58) : vec3(0.66, 0.64, 0.82);
  vec3 key = uSunCol * 0.53 + uSkyCol * 0.5, dim = (uSunCol * 0.27 + uSkyCol * 0.62) * tint;
  vec3 col = c * mix(dim, key, lit);
  vec3 h = normalize(uSun + v); float nh = max(dot(n, h), 0.0);
  if (hair) { // a broken ring of light around the crown, fading down the length
    vec3 up = uHeadUp; float ring = dot(normalize(n - up * dot(n, up) * 0.15), normalize(v + up * 0.55)), jag = texture(uNoise, vec2(vUv.x * 0.7 + vR.x * 3.1, vR.z * 2.3)).b;
    col += c * key * smoothstep(0.93, 0.965, ring + (jag - 0.5) * 0.06) * (0.35 + 0.5 * lit) * smoothstep(1.2, 1.6, vR.y);
    col *= 0.9 + 0.2 * texture(uNoise, vec2(vUv.x * 1.3 + vR.x * 5.0, vUv.y * 0.12)).b;
  }
  if (vM == 3.0) { float m = dot(n, normalize(v + vec3(0.2, 0.7, 0.1))); col = c * key * (0.42 + 0.75 * smoothstep(0.55, 0.62, m) + 0.4 * smoothstep(0.86, 0.9, m)) + key * smoothstep(0.975, 0.985, m) * 0.5; }
  if (vM == 5.0) col = c * (0.75 + 1.6 * pow(max(dot(n, v), 0.0), 2.0)) + smoothstep(0.93, 0.95, dot(n, normalize(v + vec3(0.3, 0.6, 0.0)))) * 0.8;
  if (vM == 6.0) col += key * smoothstep(0.86, 0.95, nh) * 0.07 * lit;
  if (vM == 1.0) col += c * key * 0.1 * smoothstep(0.4, 0.8, nh) * lit;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * (face ? 0.35 : 1.0);
  col += (uSunCol * 0.4 * c + uSkyCol * 0.08) * smoothstep(0.32, 0.5, rim) * (0.3 + 0.7 * smoothstep(-0.4, 0.4, d)) * sh;
  col = mix(col, uGlow.rgb, uGlow.a * (0.35 + 0.65 * smoothstep(0.1, 0.6, rim)));
  col += vec3(0.5, 2.0, 1.5) * smoothstep(0.07, 0.0, burnt);
  o = vec4(fog(col, vP), 1.0);
#endif
}`],

  bright: [HEAD + `out vec2 vUv; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0, 1); }`, HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex;
void main() { vec2 t = 1.0 / vec2(textureSize(uTex, 0)); vec3 c = vec3(0); for (int i = 0; i < 4; i++) c += min(texture(uTex, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * t).rgb, 4.0); c *= 0.25; float l = max(c.r, max(c.g, c.b)); o = vec4(c * smoothstep(0.85, 1.5, l), 1.0); }`],
  blur: [null, HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uDir;
void main() { vec2 t = uDir / vec2(textureSize(uTex, 0)); vec3 c = texture(uTex, vUv).rgb * 0.227; c += (texture(uTex, vUv + t * 1.385).rgb + texture(uTex, vUv - t * 1.385).rgb) * 0.316; c += (texture(uTex, vUv + t * 3.231).rgb + texture(uTex, vUv - t * 3.231).rgb) * 0.07; o = vec4(c, 1.0); }`],
  final: [null, HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex, uBloom, uBloom2; uniform float uFade;
void main() {
  vec3 c = texture(uTex, vUv).rgb + texture(uBloom, vUv).rgb * 0.45 + texture(uBloom2, vUv).rgb * 0.4;
  c = mix(c, 0.72 + 0.28 * (1.0 - exp(-(c - 0.72) / 0.28)), step(0.72, c)); // gentle shoulder
  float g = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(g), c, 1.12), 0.0);
  vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.32;
  o = vec4(pow(c, vec3(1.0 / 2.2)) * uFade, 1.0);
}`],
};
SHADERS.blur[0] = SHADERS.final[0] = SHADERS.bright[0];
