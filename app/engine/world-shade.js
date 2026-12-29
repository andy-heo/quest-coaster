// (academy-tour/app/engine 에서 가져와 롤러코스터에 맞게 고쳤다: 카메라 쪽 벽을 낮게 자르고(cutWay), 레일과 열차(toy), 미리 보기(ghost), 레일 그늘(blob), 흩날리는 것(spark), 물(water)의 재질을 더했다)
// (academy/site/app/world-shade.js 에서 가져옴. 가림 격자의 간격만 기기에 따라 바꿀 수 있게 고쳤다)
// 재질. 구운 빛 × 물건이 가리는 정도(world-light.js) + 방을 비추는 반사. 물건은 자리만 옮기면 그 자리의 빛을 받는다.
import { CUT } from '../core/view.js';
import * as THREE from 'three';
import {COAST, DIM, DOTS, LAMPS} from './coast.js';

export const COMMON = /* glsl */`
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;
uniform sampler2D zoneMap;                                    // 평면도의 자리마다 방 번호
uniform vec4 zoneBox;                                         // 왼쪽 위 모서리와 1/크기
int zoneAt(vec3 p) { return int(texture(zoneMap, (p.xz - zoneBox.xy) * zoneBox.zw).r * 255. + .5); }
`;

const LIGHT = /* glsl */`
uniform sampler3D probes;                                     // 공중의 빛. 높이 방향으로 여섯 방향을 쌓았다
uniform vec3 probeSize;
uniform vec3 probeLo[ZONES], probeHi[ZONES], probeN[ZONES];
uniform float probeX[ZONES];
uniform sampler2D volA, volB;                                 // 물건이 가리고 남은 빛의 몫(+x -x +y -y), (+z -z)
uniform vec3 volLo, volN;
uniform vec2 volTiles, volSize;
uniform sampler2DArray env;                                   // 방마다 거칠기 여섯 단계의 둘레 풍경
uniform vec3 roomLo[ZONES], roomHi[ZONES], roomMid[ZONES];
uniform float envOn;

vec3 airLight(vec3 p, vec3 n, int z) {
  vec3 q = clamp((p.xzy - probeLo[z]) / (probeHi[z] - probeLo[z]), 0., 1.) * (probeN[z] - 1.) + .5;
  vec2 uv = vec2(probeX[z] + q.x, q.y) / probeSize.xy;
  vec3 w = n * n;
  vec3 d = (vec3(n.x > 0. ? 0. : 1., n.y > 0. ? 2. : 3., n.z > 0. ? 4. : 5.) * probeSize.z + q.z) / (probeSize.z * 6.);
  return (texture(probes, vec3(uv, d.x)).rgb * w.x + texture(probes, vec3(uv, d.y)).rgb * w.y + texture(probes, vec3(uv, d.z)).rgb * w.z) * dim(z);
}

struct Open { vec4 a; vec2 b; };
Open openAt(vec3 p) {
  vec3 q = clamp((p - volLo) / CELL, vec3(.5), volN - .5);
  float y = q.y - .5, s = floor(y), f = y - s;
  vec2 t0 = vec2(mod(s, volTiles.x), floor(s / volTiles.x)), t1 = vec2(mod(s + 1., volTiles.x), floor((s + 1.) / volTiles.x));
  if (s + 1. > volN.y - 1.) t1 = t0;
  vec2 u0 = (t0 * volN.xz + q.xz) / volSize, u1 = (t1 * volN.xz + q.xz) / volSize;
  return Open(mix(texture(volA, u0), texture(volA, u1), f), mix(texture(volB, u0).rg, texture(volB, u1).rg, f));
}
float openTo(Open o, vec3 n) {
  vec3 w = n * n;
  return (n.x > 0. ? o.a.x : o.a.y) * w.x + (n.y > 0. ? o.a.z : o.a.w) * w.y + (n.z > 0. ? o.b.x : o.b.y) * w.z;
}

vec2 octa(vec3 d) {
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 u = d.y >= 0. ? d.xz : (1. - abs(d.zx)) * vec2(d.x >= 0. ? 1. : -1., d.z >= 0. ? 1. : -1.);
  return (u * .5 + .5) * (1. - 2. / ENV_SIZE) + 1. / ENV_SIZE;
}
vec3 mirror(vec3 p, vec3 r, float rough, int z) {
  vec3 a = (roomLo[z] - p) / r, b = (roomHi[z] - p) / r, m = max(a, b);      // 방 벽까지의 거리로 비치는 자리를 바로잡는다
  float k = max(0., min(m.x, min(m.y, m.z)));
  vec3 d = normalize(mix(p + r * k - roomMid[z], r, rough * rough));
  float l = clamp(rough, 0., 1.) * 5., f = floor(l);
  vec2 u = octa(d);
  float base = float(z) * 6.;
  return mix(texture(env, vec3(u, base + f)).rgb, texture(env, vec3(u, base + min(f + 1., 5.))).rgb, l - f) * dim(z);
}
vec2 sheen(float rough, float nv) {                           // 반사 세기의 근사식(Karis)
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
// 가려진 곳에도 물건과 벽에 튄 빛이 조금 들어온다. 밝은 면일수록 많이 튄다
vec3 bounced(float open, vec3 base) { return max(vec3(.07, .06, .055), open / (1. - clamp(base, 0., .9) * .78 * (1. - open))); }
vec3 fromSrgb(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
`;

// centroid: 가는 면의 가장자리에서 그림의 바깥을 읽어 점선이 생기는 것을 막는다
const VERT = /* glsl */`
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
in vec3 position;
#ifdef HUNG
in vec4 normal;                                                // 넷째 값이 1 이면 벽에 걸린 물건
flat out float vHung;
#else
in vec3 normal;
#endif
in vec2 uv;
in vec4 color;
in vec4 look;
#ifdef BAKED
in vec2 uv1;
centroid out vec2 vUv1;
#endif
#ifdef LID
uniform vec4 cutWay;
#endif
centroid out vec3 vPos;
centroid out vec3 vNor;
centroid out vec2 vUv;
#ifdef COAST
out vec3 vObj;
#endif
out vec4 vCol;
flat out vec4 vLook;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.);
#ifdef LID
  p.y = min(cutWay.w + max(0., cutWay.z - dot(p.xz, cutWay.xy)) * CUT_RISE, position.y);      // cutTop 과 같은 셈
#endif
#ifdef PUFF
  { vec3 n = mat3(modelMatrix) * normal.xyz; p.xyz += normalize(n) * clamp(distance(p.xyz, cameraPosition) * PUFF, .0015, .06); }      // 겉으로 부풀려 테두리로 쓴다
#endif
#ifdef HUNG
  vHung = normal.w;
#endif
  vPos = p.xyz;
  vNor = mat3(modelMatrix) * normal.xyz;
  vUv = uv;
#ifdef COAST
  vObj = position;
#endif
  vCol = color;
  vLook = look;
#ifdef BAKED
  vUv1 = uv1;
#endif
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const FRAG_HEAD = /* glsl */`
centroid in vec3 vPos;
centroid in vec3 vNor;
centroid in vec2 vUv;
#ifdef HUNG
flat in float vHung;
#endif
in vec4 vCol;
flat in vec4 vLook;
layout(location = 0) out vec4 outColor;
uniform vec3 cameraPosition;
uniform sampler2DArray layers, grains, prints;                // 나무와 바닥 | 재질의 결(밝기, 노멀 둘, 거칠기) | 인쇄물과 잎. world-load.js 의 pictures
uniform vec4 cutWay;                                          // 인형의 집처럼 카메라 쪽 벽을 자른다: 카메라 쪽 방향(xz), 벽이 다시 높아지는 자리, 남기는 높이
// 초점보다 카메라 쪽의 벽은 낮게 자르고, 뒤의 벽은 가파르게 다시 높인다(core/view.js 의 CUT 과 같은 값)
float cutTop(vec3 p) { return cutWay.w + max(0., cutWay.z - dot(p.xz, cutWay.xy)) * CUT_RISE; }
bool cutOff(vec3 p) { return p.y > cutTop(p); }
const vec4 CAP = vec4(.76, .745, .715, 0.);                   // 자른 벽의 윗면. 벽보다 밝은 한 색이라 모형처럼 말끔해 보인다. 넷째 값이 0 이면 구석 그늘과 색 보정을 받지 않는다(world-post.js)
`;

const SOLID = /* glsl */`
#ifdef BAKED
centroid in vec2 vUv1;
uniform sampler2D lightMap, openMap;
uniform float lightRange;
#endif
void main() {
#ifdef HUNG
  if (vHung > .5 && cutOff(vPos)) discard;                     // 걸려 있던 벽이 잘렸으면 함께 자른다
#endif
#ifdef FIXED
  float left = cutTop(vPos) - vPos.y, edge = left / max(fwidth(left), 1e-5);
  if (left < 0.) discard;
  vec4 cap = vec4(CAP.rgb * mix(vec3(1.), vec3(.30, .34, .46), night), CAP.a);
  if (!gl_FrontFacing) { outColor = cap; return; }      // 자른 벽의 속이 윗면처럼 보인다
#endif
  vec3 n = normalize(vNor), v = normalize(cameraPosition - vPos);
  vec3 base = fromSrgb(vCol.rgb);
  float rough = vLook.x, metal = vLook.y, glow = vLook.z * 8.;
  int layer = int(vLook.w * 255. + .5);
  vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  if (layer == 255) { outColor = vec4(base * 1.35 * dim(zoneAt(vPos)), 1.); return; }                    // 벽의 윗면
  if (layer >= 64) {
    vec4 t = textureGrad(grains, vec3(vUv, float(layer - 64)), ux, uy);
    vec3 px = dFdx(vPos), py = dFdy(vPos);
    float turn = sign(ux.x * uy.y - uy.x * ux.y);
    vec3 a = (px * uy.y - py * ux.y) * turn, b = (py * ux.x - px * uy.x) * turn;      // 그림의 오른쪽과 아래쪽이 가리키는 방향
    a -= n * dot(a, n), b -= n * dot(b, n);
    vec2 bump = t.gb * 2. - 1.;
    n = normalize(n + a * bump.x / max(length(a), 1e-9) - b * bump.y / max(length(b), 1e-9));
    base *= fromSrgb(t.rrr);
    rough = clamp(rough * t.a, .05, 1.);
  } else if (layer >= 32) {
    vec4 t = textureGrad(prints, vec3(vUv, float(layer - 32)), ux, uy);
    vec2 wide = vec2(textureSize(prints, 0).xy);
    float lod = .5 * log2(max(1., max(dot(ux * wide, ux * wide), dot(uy * wide, uy * wide))));
    if (t.a * (1. + lod * .3) < .5) discard;                  // 멀어질수록 옅어지는 만큼 더 남겨 잎이 성겨지지 않게 한다
    base *= t.rgb;
  } else if (layer > 0) {
    vec3 t = textureGrad(layers, vec3(vUv, float(layer - 1)), ux, uy).rgb;
    base *= t;
    rough = clamp(rough + (dot(t, vec3(.33)) - .2) * .25 * float(layer == 3), .05, 1.);     // 바닥 무늬를 따라 윤이 조금씩 다르다
  }
  vec3 lift = vPos + n * .055;
  int z = zoneAt(lift);
  Open o = openAt(lift);
#ifdef BAKED
  vec3 light = pow(texture(lightMap, vUv1).rgb, vec3(2.2)) * lightRange * dim(z);
  float open = texture(openMap, vUv1).r;
#else
  vec3 light = airLight(lift, n, z);
  float open = openTo(o, n);
#endif
  if (n.y < -.7) open = mix(open, 1., .5);                    // 천장에는 넓게 번진 옅은 그늘만 남긴다
  light *= bounced(open, base);
  if (sunOn > .01) light *= 1. - .66 * sunOn * sunShade(vPos + n * .004) * clamp(dot(n, sunDir) + .12, 0., 1.);      // 레일과 열차가 드리우는 그림자
  vec3 c = base * (1. - metal) * light;
  float nv = clamp(dot(n, v), 0., 1.);
  vec2 s = sheen(rough, nv);
  vec3 f0 = mix(vec3(.04), base, metal), spec = f0 * s.x + s.y;
  vec3 r = reflect(-v, n);
  if (envOn > .5) c += mirror(vPos, r, rough, z) * spec * mix(.12, 1., openTo(o, r)) * smoothstep(-.2, .15, dot(r, n));
  else c += spec * light;
  vec3 dif = vec3(0.), shn = vec3(0.);
  lamps(vPos, n, v, rough, f0, z, dif, shn);
  c += base * (1. - metal) * dif * mix(.45, 1., open) + shn;
  if (layer == EXIT) c += base * night * .9;                  // 비상구 표지는 불이 꺼져도 켜져 있다
  outColor = vec4(c + base * glow * lampOn(z), 1.);
#ifdef FIXED
  outColor = mix(cap, outColor, smoothstep(0., 1.8, edge));      // 잘린 선의 계단을 없앤다
#endif
}`;

/** 뿌연 유리 뒤에 있는 것만 넷에 하나 크기로 모은다. 유리 앞의 물건은 빼고, 남은 몫을 불투명도에 적어 번질 때 섞이지 않게 한다. */
const VEIL = /* glsl */`
uniform sampler2D sharp, sharpDepth;                          // 유리를 빼고 그린 화면과 거리
uniform vec2 screen;
layout(location = 1) out vec4 outBlur;                        // 흐린 정도 × 몫. 유리에서 멀수록 크다
void main() {
  if (cutOff(vPos) || vLook.w < .002 || !gl_FrontFacing) discard;
  vec2 u = gl_FragCoord.xy / ceil(screen / 4.);
  float here = 1. / gl_FragCoord.w;
  outColor = outBlur = vec4(0.);
  for (int i = 0; i < 4; i++) {
    vec2 e = u + (vec2(i & 1, i >> 1) * 2. - 1.) / screen;
    float gap = textureLod(sharpDepth, e, 0.).r - here;
    if (gap < -.02) continue;
    outColor += vec4(min(textureLod(sharp, e, 0.).rgb, vec3(16.)), 1.) * .25;
    outBlur.r += clamp(gap * .38, .08, 1.) * .25;
  }
}`;

const CLEAR = /* glsl */`
uniform sampler2D veil, veilBlur;                             // VEIL 이 모은 것
uniform vec2 screen;
uniform float blurOn;
void main() {
  if (cutOff(vPos)) discard;
  vec3 v = normalize(cameraPosition - vPos), n = normalize(vNor);
  bool sheet = vLook.w > .002;                                // 반투명 시트. 앞뒤 두 장이라 보는 쪽 한 장만 그린다
  if (sheet && !gl_FrontFacing) discard;
  if (dot(n, v) < 0.) n = -n;
  vec3 base = fromSrgb(vCol.rgb), lift = vPos + n * .055;
  float rough = max(vLook.x, .12), nv = clamp(dot(n, v), 0., 1.);
  int z = zoneAt(lift);
  Open o = openAt(lift);
  vec3 light = airLight(lift, n, z) * bounced(openTo(o, n), base);
  vec2 s = sheen(rough, nv);
  float f = .04 * s.x + s.y;
  vec3 r = reflect(-v, n), shine = envOn > .5 ? mirror(vPos, r, rough, z) * f * mix(.2, 1., openTo(o, r)) : light * f;
  vec3 dif = vec3(0.), shn = vec3(0.);
  lamps(vPos, n, v, rough, vec3(.04), z, dif, shn);
  light += dif; shine += shn;
  if (sheet) {
    vec3 film = base * light * .85;
    if (blurOn > .5) {                                        // 뒤에 가까이 있는 것은 윤곽이, 먼 것은 색만 비친다
      vec2 u = gl_FragCoord.xy / screen, wide = vec2(screen.y / screen.x, 1.);
      float most = min(.26 * gl_FragCoord.w, .52), blur = 0., all = 0.;      // 가장 흐린 반지름(화면 높이의 비율)
      float lod = clamp(log2(most * screen.y * .06), 0., 7.);
      for (int i = 0; i < 8; i++) {
        float q = float(i) * 2.399;
        vec2 e = u + vec2(cos(q), sin(q)) * wide * sqrt((float(i) + .5) / 8.) * most * .5;
        blur += textureLod(veilBlur, e, lod).r;
        all += textureLod(veil, e, lod).a;
      }
      float spread = most * blur / max(all, 1e-4);
      lod = clamp(log2(spread * screen.y * .11), 0., 7.);
      vec4 b = vec4(0.);
      for (int i = 0; i < 16; i++) {                          // 가운데를 무겁게 두어 가장자리가 부드럽게 풀린다
        float q = float(i) * 2.399, k = (float(i) + .5) / 16.;
        b += textureLod(veil, u + vec2(cos(q), sin(q)) * wide * sqrt(k) * spread, lod) * exp(-2. * k);
      }
      vec3 tint = pow(base / max(base.r, max(base.g, base.b)), vec3(.7));
      outColor = vec4(mix(film, b.rgb / max(b.a, 1e-4) * tint, b.a > 1e-4 ? .30 : 0.) + shine, 1.);
      return;
    }
    outColor = vec4(film + shine, vCol.a);
    return;
  }
  float a = clamp(vCol.a * .55 + f, 0., 1.);                    // 비치는 빛은 불투명도와 상관없이 다 보이게 한다
  outColor = vec4((base * light * vCol.a * .55 + shine) / max(a, .001), a);
}`;

/** 붙이기 전의 미리 보기. 뒤가 비치고, 겹친 면은 한 번만 그린다. */
const GHOST = /* glsl */`
uniform vec3 tint;
uniform float strong;
void main() {
  vec3 n = normalize(vNor), v = normalize(cameraPosition - vPos);
  float rim = pow(1. - clamp(dot(n, v), 0., 1.), 2.);
  outColor = vec4(tint * (.75 + .35 * n.y + rim * .5), strong);
}`;

/** 레일과 열차 아래의 옅은 그늘. 바탕 색에 곱한다. */
const BLOB = /* glsl */`
void main() {
  float a = vCol.a * smoothstep(1., .25, abs(vUv.x)) * smoothstep(1., .25, abs(vUv.y));
  outColor = vec4(mix(vec3(1.), vec3(.30, .32, .40), a), 1.);
}`;

/** 색종이, 불꽃, 물방울. uv 는 -1~1, 불투명도는 색의 네 번째 값 */
const SPARK = /* glsl */`
void main() {
  float r = vLook.x > .5 ? 1. : smoothstep(1., .55, length(vUv));      // look.x 가 1 이면 네모
  if (vLook.y > .5) r *= smoothstep(.55, .85, length(vUv)) * .9 + .12;  // 비눗방울은 테두리만
  if (r < .01) discard;
  outColor = vec4(fromSrgb(vCol.rgb) * (1. + vLook.z * 8.), vCol.a * r);
}`;

const WATER = /* glsl */`
uniform float time;
void main() {
  vec3 v = normalize(cameraPosition - vPos), n = normalize(vNor);
  float w = sin(vPos.x * 38. + time * 5.) * sin(vPos.z * 31. - time * 4.) * .5 + sin((vPos.x + vPos.z) * 57. + time * 7.) * .3;
  n = normalize(n + vec3(w * .10, 0., -w * .08) * n.y);
  int z = zoneAt(vPos);
  float f = .06 + .94 * pow(1. - clamp(dot(n, v), 0., 1.), 4.);
  vec3 c = mix(vec3(.03, .30, .55), vec3(.35, .72, .85), .35 + .4 * w) * airLight(vPos, vec3(0., 1., 0.), z) * .9;
  vec3 r = reflect(-v, n);
  if (envOn > .5) c += mirror(vPos, r, .12, z) * f;
  outColor = vec4(c + smoothstep(.62, .8, w) * .35, .86);
}`;

const SCREEN = /* glsl */`
uniform sampler2D picture;
uniform float on, raw;                                        // raw 는 색을 직접 풀어야 하는 그림(영상)
uniform vec4 fitBox;                                          // 그림이 놓이는 배율과 여백
uniform mat3 turn;
void main() {
  if (vHung > .5 && cutOff(vPos)) discard;
  vec3 v = normalize(cameraPosition - vPos), n = normalize(vNor);
  if (on > .5) {
    vec2 u = (vUv - .5) * fitBox.xy + .5;
    vec3 c = vec3(0.);
    if (all(greaterThanEqual(u, vec2(0.))) && all(lessThanEqual(u, vec2(1.)))) {
      vec2 q = (turn * vec3(u, 1.)).xy;
      vec4 t = texture(picture, q);
      c = (raw > .5 ? fromSrgb(t.rgb) : t.rgb) * t.a;
    }
    outColor = vec4(c, 0.);                                   // 불투명도 0 은 색 보정을 거치지 말라는 표시다
    return;
  }
  vec3 lift = vPos + n * .055;
  int z = zoneAt(lift);
  Open o = openAt(lift);
  float nv = clamp(dot(n, v), 0., 1.);
  vec2 s = sheen(.1, nv);
  vec3 r = reflect(-v, n), c = vec3(.0035, .0037, .0045) * airLight(lift, n, z);
  if (envOn > .5) c += mirror(vPos, r, .22, z) * (.04 * s.x + s.y) * mix(.15, 1., openTo(o, r));
  outColor = vec4(c, 1.);
}`;

const SKY_V = /* glsl */`
precision highp float;
uniform mat4 viewMatrix, projectionMatrix;
in vec3 position;
out vec3 vDir;
void main() { vDir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww; }`;

const SKY_F = /* glsl */`
precision highp float;
in vec3 vDir;
uniform float plain, night;
layout(location = 0) out vec4 outColor;
void main() {
  float y = normalize(vDir).y;
  vec3 far = vec3(.80, .87, .95), c = y > 0. ? mix(far, vec3(.62, .76, .98), smoothstep(0., .7, y)) : mix(far, vec3(.70, .86, 1.02), smoothstep(0., -.6, y));
  outColor = vec4(mix(c * .95, vec3(1.84, 1.79, 1.70), plain) * mix(vec3(1.), vec3(.018, .027, .055), night), 1.);
}`;

// 벽 상자마다 자른 높이에 덮는 뚜껑. 이것이 없으면 자른 벽이 속 빈 상자로 보인다
const LID = /* glsl */`
void main() {
  if (cutTop(vPos) > vLook.x - .002) discard;
  outColor = vec4(CAP.rgb * mix(vec3(1.), vec3(.30, .34, .46), night), CAP.a);
}`;

export function makeShade(zones, envSize, cell = .05, {exit = -1, taps = 12, spot = 1024} = {}) {
  const uniforms = {};                                        // 모든 재질이 함께 쓰는 값
  const defines = {ZONES: zones, ENV_SIZE: envSize.toFixed(1), CELL: cell.toFixed(4), CUT_RISE: CUT.rise.toFixed(3), DOTS, EXIT: exit, SUN_TAPS: taps, SPOT_SIZE: spot};
  const raw = (name, frag, extra = {}, options = {}) => new THREE.RawShaderMaterial({name, glslVersion: THREE.GLSL3, uniforms: Object.assign(extra, uniforms), defines: {...defines, ...options.defines},
    vertexShader: VERT, fragmentShader: COMMON + DIM + LIGHT + LAMPS + FRAG_HEAD + frag, side: options.side ?? THREE.FrontSide, transparent: false, ...options.set});
  const shade = {
    uniforms,
    /** 함께 쓰는 값이 다 모인 뒤에 재질을 만든다. */
    build() {
      shade.air = raw('air', SOLID, {}, {defines: {HUNG: 1}});
      shade.fixed = raw('fixed', SOLID, {}, {defines: {FIXED: 1}});      // 붙박이와 문짝
      shade.baked = raw('baked', SOLID, {}, {defines: {BAKED: 1, FIXED: 1}});
      shade.clear = raw('clear', CLEAR, {}, {side: THREE.DoubleSide, set: {transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor}});
      shade.veil = raw('veil', VEIL, {}, {side: THREE.DoubleSide});
      const keep = {blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor}, over = {transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor};
      shade.lid = raw('lid', LID, {}, {side: THREE.DoubleSide, defines: {LID: 1}});              // 자른 벽의 윗면(world.js 의 lids)
      shade.toy = raw('toy', COAST, {}, {defines: {COAST: 1}});      // 레일, 열차, 탄 사람(coast.js)
      /** 한 색으로 비치게 그리는 재질. deep 이면 깊이도 적어 겹친 면이 한 번만 보인다. */
      shade.tinted = (color, strong, deep = true, over2 = {}) => raw('tinted', GHOST, {tint: {value: new THREE.Vector3(...color)}, strong: {value: strong}}, {set: {...over, depthWrite: deep, ...over2}});
      /** 고른 것: 화면에서 px 만큼 부풀려 칠한다. back 이면 뒷면만 그려 테두리가 된다. */
      shade.puffed = (color, px, back) => raw('puffed', GHOST, {tint: {value: new THREE.Vector3(...color)}, strong: {value: 1}}, {side: back ? THREE.BackSide : THREE.FrontSide, defines: {PUFF: (px * .00105).toFixed(5)}, set: over});
      shade.blob = raw('blob', BLOB, {}, {set: {transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, ...keep, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}});
      shade.spark = raw('spark', SPARK, {}, {side: THREE.DoubleSide, set: {...over, depthWrite: false}});
      shade.water = raw('water', WATER, {time: {value: 0}}, {set: over});
      shade.none = new THREE.MeshBasicMaterial({visible: false});
      shade.pane = new THREE.MeshBasicMaterial({visible: false, side: THREE.DoubleSide});      // 마우스 광선이 유리를 양쪽에서 맞히게 한다
      shade.sky = new THREE.RawShaderMaterial({name: 'sky', glslVersion: THREE.GLSL3, uniforms: {plain: {value: 0}, night: uniforms.night}, vertexShader: SKY_V, fragmentShader: SKY_F, side: THREE.BackSide, depthWrite: false});
    },
    screen() {
      return raw('screen', SCREEN, {picture: {value: null}, on: {value: 0}, raw: {value: 0}, fitBox: {value: new THREE.Vector4(1, 1, 0, 0)}, turn: {value: new THREE.Matrix3()}}, {defines: {HUNG: 1}});
    },
  };
  return shade;
}
