// 롤러코스터만의 재질과 빛. world-shade.js 가 학원의 재질 앞에 LAMPS 를 붙이고, 레일과 열차는 COAST 로 그린다.
// 낮: 천장등이 드리우는 그림자(sun). 밤(night): 등이 꺼지고 달빛(dimCol)만 남으며, 열차의 전조등(spot)과 작은 빛들(dots)이 비춘다. 빛의 자리와 그림자 그림은 lamps.js 가 채운다.

/** 레일과 열차의 겉. 꼭짓점의 look 넷째 값에 적는다. */
export const SKIN = { plain: 0, paint: 1, rail: 2, block: 3, rubber: 4, wood: 5, rust: 6, seat: 7, lens: 8, zinc: 9, deck: 10, bulb: 11 };
export const DOTS = 6;

/** 빛의 셈. dim 은 LIGHT 의 airLight 와 mirror 가 함께 쓰므로 그 앞에 온다. */
export const DIM = /* glsl */`
uniform float night;                                          // 0 불 켜짐 ~ 1 불 꺼짐
uniform vec3 dimCol;                                          // 불이 꺼지고 남는 빛의 몫
uniform float roomOn[ZONES];                                  // 방마다 등이 되살아난 정도
vec3 dim(int z) { return mix(vec3(1.), mix(dimCol, vec3(1.), roomOn[z]), night); }
float lampOn(int z) { return mix(1., roomOn[z], night); }
`;

export const LAMPS = /* glsl */`
precision highp sampler2DShadow;
uniform sampler2D sunA, sunB;                                 // 위에서 본 레일(A)과 열차(B)의 거리
uniform mat4 sunMatA, sunMatB;
uniform vec3 sunSizeA, sunSizeB, sunDir;                      // 그림이 덮는 가로, 세로, 깊이(m)
uniform float sunOn;
uniform vec3 spotPos, spotDir, spotCol;
uniform vec2 spotCone;                                        // 안쪽과 바깥쪽 각의 cos
uniform mat4 spotMat;
uniform sampler2DShadow spotMap;
uniform vec4 dotPos[DOTS];                                    // 자리와 닿는 거리(0 이면 꺼짐)
uniform vec4 dotCol[DOTS];                                    // 색과 방 묶음(-1 이면 어디나)
uniform float groupOfZone[ZONES];

float speck() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); }
/** 천장등은 넓어서, 가린 것에서 멀수록 그림자가 퍼지고 옅어진다. */
float castBy(sampler2D map, mat4 m, vec3 size, vec3 p, float spin) {
  vec3 q = (m * vec4(p, 1.)).xyz * .5 + .5;
  if (q.x < .004 || q.y < .004 || q.x > .996 || q.y > .996 || q.z > 1.) return 0.;
  float gap = 0., n = 0., z = q.z - .004 / size.z;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 2.399 + spin; vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 6.) * .05 / size.xy;
    float d = textureLod(map, q.xy + o, 0.).r;
    if (d < z) { gap += z - d; n += 1.; }
  }
  if (n < .5) return 0.;
  float w = clamp(gap / n * size.z * .055, .004, .055), sum = 0.;
  for (int i = 0; i < SUN_TAPS; i++) {
    float a = float(i) * 2.399 + spin; vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / float(SUN_TAPS)) * w / size.xy;
    sum += step(textureLod(map, q.xy + o, 0.).r, z);
  }
  return sum / float(SUN_TAPS);
}
float sunShade(vec3 p) {
  if (sunOn < .01) return 0.;
  float spin = speck() * 6.2832;
  return max(castBy(sunA, sunMatA, sunSizeA, p, spin), castBy(sunB, sunMatB, sunSizeB, p, spin));
}
float spotOpen(vec3 p) {
  vec4 h = spotMat * vec4(p, 1.);
  vec3 q = h.xyz / h.w * .5 + .5;
  if (h.w <= 0. || q.z > 1.) return 1.;
  float e = 1.1 / float(SPOT_SIZE), s = 0.;
  s += texture(spotMap, q + vec3(-e, -e * .4, 0.)); s += texture(spotMap, q + vec3(e * .4, -e, 0.)); s += texture(spotMap, q + vec3(e, e * .4, 0.)); s += texture(spotMap, q + vec3(-e * .4, e, 0.));
  return s * .25;
}
float ggx(float nh, float a) { float q = nh * nh * (a * a - 1.) + 1.; return a * a / (3.14159 * q * q); }
/** 빛 하나가 고르게 퍼지는 몫(dif)과 번쩍이는 몫(shn)에 더하는 양 */
void lit(vec3 l, vec3 col, vec3 n, vec3 v, float rough, vec3 f0, inout vec3 dif, inout vec3 shn) {
  float nl = dot(n, l);
  if (nl <= 0.) return;
  vec3 h = normalize(l + v);
  float lh = max(dot(l, h), .05), a = max(rough * rough, .012);
  dif += col * nl;
  shn += col * nl * ggx(max(dot(n, h), 0.), a) * (f0 + (1. - f0) * pow(1. - lh, 5.)) * .25 / (lh * lh * (rough + .5));
}
/** 밤의 빛들: 전조등과 작은 빛 */
void lamps(vec3 p, vec3 n, vec3 v, float rough, vec3 f0, int z, inout vec3 dif, inout vec3 shn) {
  if (night < .001) return;
  vec3 l = spotPos - p; float d2 = dot(l, l), c = dot(-l, spotDir) / sqrt(d2);
  if (c > spotCone.y && spotCol.r > 0.) {
    float k = smoothstep(spotCone.y, spotCone.x, c), ring = 1. + .22 * smoothstep(.012, .0, abs(c - mix(spotCone.y, spotCone.x, .55)) - .004);      // 손전등처럼 가운데가 밝고 둘레에 옅은 테
    float beam = k * (.34 + .66 * smoothstep(spotCone.x - .02, 1., c)) * ring / (.8 + d2 * .8);
    lit(l / sqrt(d2), spotCol * beam * spotOpen(p + n * (.006 + sqrt(d2) * .006)), n, v, rough, f0, dif, shn);
  }
  for (int i = 0; i < DOTS; i++) {
    if (dotPos[i].w <= 0. || dotCol[i].w >= 0. && dotCol[i].w != groupOfZone[z]) continue;
    vec3 m = dotPos[i].xyz - p; float e2 = dot(m, m), r = dotPos[i].w, fall = clamp(1. - e2 / (r * r), 0., 1.);
    if (fall <= 0.) continue;
    vec3 w = m / sqrt(e2);
    lit(normalize(mix(w, n, .18)), dotCol[i].rgb * fall * fall / (.12 + e2), n, v, max(rough, .3), f0, dif, shn);
  }
}
`;

export const COAST = /* glsl */`
in vec3 vObj;
float hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float cloud(vec3 x) {
  vec3 i = floor(x), f = x - i; f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1., 0., 0.)), f.x), mix(hash3(i + vec3(0., 1., 0.)), hash3(i + vec3(1., 1., 0.)), f.x), f.y),
             mix(mix(hash3(i + vec3(0., 0., 1.)), hash3(i + vec3(1., 0., 1.)), f.x), mix(hash3(i + vec3(0., 1., 1.)), hash3(i + vec3(1., 1., 1.)), f.x), f.y), f.z);
}
/** 잔결로 법선을 흔든다. 멀어서 한 점보다 잘아지면 지운다. */
vec3 ripple(vec3 n, vec3 p, float freq, float amount, float px) {
  float keep = 1. - smoothstep(.25, .7, px * freq);
  if (keep <= 0.) return n;
  vec3 q = p * freq; float a = cloud(q);
  vec3 g = vec3(cloud(q + vec3(.35, 0., 0.)), cloud(q + vec3(0., .35, 0.)), cloud(q + vec3(0., 0., .35))) - a;
  return normalize(n - (g - n * dot(g, n)) * amount * keep);
}
void main() {
  vec3 n = normalize(vNor), v = normalize(cameraPosition - vPos), m = n;      // m 은 겉의 투명한 칠(두 번째 광택)의 법선
  vec3 base = fromSrgb(vCol.rgb);
  float ao = vCol.a, rough = vLook.x, metal = vLook.y, glow = vLook.z * 8., coat = 0., coatRough = .1, soft = 0.;
  int kind = int(vLook.w * 255. + .5);
  float px = max(length(dFdx(vObj)), length(dFdy(vObj)));
  if (kind == ${SKIN.paint}) {                                 // 자동차 같은 도장: 색 위에 투명한 칠. 구석에 때가 조금 낀다
    float a = cloud(vObj * 31.), b = cloud(vObj * 113.), grime = smoothstep(.42, .8, a * .62 + b * .38);
    base *= 1. + (a - .5) * .07;
    base = mix(base, vec3(.05, .043, .036), clamp((1. - ao) * .55 + grime * .05, 0., .6));
    coat = 1. - grime * .25; coatRough = .07 + grime * .16;
    m = ripple(n, vObj, 190., .012, px);
  } else if (kind == ${SKIN.rail}) {                           // 바퀴가 닿는 위와 옆은 칠이 벗겨져 쇠가 드러난다. uv 는 [둘레, 길이]
    float t = vUv.x * 6.28318, s = vUv.y, streak = cloud(vec3(vUv.x * 60., s * 3.5, 1.7)), edge = cloud(vec3(s * 21., vUv.x * 9., 4.)) * .16;
    float worn = max(smoothstep(.70 + edge, .93, sin(t)), smoothstep(.90 + edge * .6, 1., abs(cos(t))) * .55) * (.86 + .14 * streak);
    base = mix(base * (1. - .10 * streak), vec3(.60, .585, .56) * (.82 + .3 * streak), worn);
    metal = mix(0., 1., worn); rough = mix(.42, .17 + streak * .16, worn);
    coat = (1. - worn) * .9; coatRough = .14 + streak * .1;
  } else if (kind == ${SKIN.block}) {                          // 블록 장난감의 단단하고 매끈한 플라스틱(ABS)
    rough = .34; coat = 1.; coatRough = .13; soft = .22;
    m = ripple(n, vObj, 160., .02, px);
  } else if (kind == ${SKIN.rubber}) {
    float a = cloud(vObj * 260.);
    base *= .8 + .35 * a; rough = .62 + a * .2;
  } else if (kind == ${SKIN.wood}) {                           // 나무. uv 는 [결을 따라, 결을 가로질러](m)
    vec2 g = vUv * vec2(9., 150.); float wave = cloud(vec3(vUv * vec2(14., 60.), 2.)) * 3.2, ring = cloud(vec3(g.x, g.y + wave, 7.)), fine = cloud(vec3(vUv * vec2(60., 900.), 3.));
    base *= mix(.52, 1.18, ring) * mix(.82, 1.08, mix(fine, .5, smoothstep(.3, .8, px * 900.)));
    base = mix(base, vec3(dot(base, vec3(.33))) * vec3(1.06, 1., .92), .28);
    rough = .72 + ring * .12;
    n = ripple(n, vec3(vUv.x * .06, vUv.y, 0.), 420., .12, px); m = n;
  } else if (kind == ${SKIN.rust}) {
    float a = cloud(vObj * 70.) * .6 + cloud(vObj * 210.) * .4, r = smoothstep(.38, .62, a);
    base = mix(vec3(.10, .095, .09), mix(vec3(.20, .070, .024), vec3(.36, .15, .05), cloud(vObj * 330.)), r);
    metal = (1. - r) * .85; rough = mix(.42, .88, r);
    n = ripple(n, vObj, 260., .3 * r, px); m = n;
  } else if (kind == ${SKIN.seat}) {
    n = ripple(n, vObj, 620., .22, px); m = n;
    base *= .88 + .2 * cloud(vObj * 45.); rough = .5;
  } else if (kind == ${SKIN.zinc}) {                           // 아연 도금: 얼룩덜룩한 결정 무늬
    float a = cloud(vObj * 95.), b = cloud(vObj * 40. + 9.);
    base *= .84 + .14 * smoothstep(.46, .54, a) + .12 * b; rough = .3 + .16 * a;
  } else if (kind == ${SKIN.deck}) {                           // 승강장의 미끄럼 방지 바닥
    float a = cloud(vObj * 480.); base *= mix(.84, 1.1, mix(a, .5, smoothstep(.3, .8, px * 480.))); rough = .86;
    n = ripple(n, vObj, 480., .3, px); m = n;
  }
  vec3 lift = vPos + n * .035;
  int z = zoneAt(lift);
  Open o = openAt(lift);
  vec3 f0 = mix(vec3(.04), base, metal), skin = base * (1. - metal);
  float open = openTo(o, n), nv = clamp(dot(n, v), 0., 1.), mv = clamp(dot(m, v), 0., 1.), under = 1. - sunShade(vPos + n * .005), key = sunOn * .56;
  vec3 above = airLight(lift, vec3(0., 1., 0.), z), light = airLight(lift, n, z) * bounced(open, base) * ao * (1. - key);
  float nl = dot(n, sunDir), wrap = clamp((nl + soft) / (1. + soft), 0., 1.);
  light += above * key * wrap * under * mix(.5, 1., ao) * 1.12;      // 천장등에서 바로 오는 빛. 여기에 그림자가 진다
  vec2 s = sheen(rough, nv);
  vec3 r = reflect(-v, n), q = reflect(-v, m), c = skin * light;
  float shut = mix(ao, 1., .25) * mix(.62, 1., under);               // 구석과 그늘에는 덜 비친다
  if (envOn > .5) c += mirror(vPos, r, rough, z) * (f0 * s.x + s.y) * mix(.14, 1., openTo(o, r)) * shut * smoothstep(-.2, .15, dot(r, n));
  else c += (f0 * s.x + s.y) * light;
  vec3 dif = vec3(0.), shn = vec3(0.), d2 = vec3(0.), clear = vec3(0.);
  if (sunOn > .01) { lit(sunDir, above * key * under * .55, n, v, max(rough, .24), f0, d2, shn); if (coat > 0.) lit(sunDir, above * key * under * .5, m, v, coatRough + .1, vec3(.04), d2, clear); }
  lamps(vPos, n, v, rough, f0, z, dif, shn);
  if (night > .001 && coat > 0.) lamps(vPos, m, v, coatRough + .05, vec3(.04), z, d2, clear);
  c += skin * dif * mix(.6, 1., ao) + shn * mix(.5, 1., ao);
  if (coat > 0.) {
    float f = (.04 + .96 * pow(1. - mv, 5.)) * coat;
    c = c * (1. - f) + (envOn > .5 ? mirror(vPos, q, coatRough, z) * f * mix(.2, 1., openTo(o, q)) * shut * smoothstep(-.2, .15, dot(q, n)) : vec3(0.)) + clear * coat;
  }
  if (kind == ${SKIN.lens}) c += base * glow * (.55 + .45 * nv);
  else c += base * glow * (kind == ${SKIN.bulb} ? lampOn(z) : 1.);
  outColor = vec4(c, 1.);
}`;
