// (academy/site/app/world-post.js 에서 가져와 밤의 빛줄기(beams)와 어두운 화면의 마무리(nightLook, fear)를 더했다)
// 그린 화면을 마무리한다: 구석의 잔그늘, 빛 번짐, 색 보정(pack/views 와 같은 AgX), 고른 물건의 테두리.
import * as THREE from 'three';
import {FullScreen} from './world-light.js';
import {DOTS} from './coast.js';

const HEAD = 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;\n';

export class Finish {
  constructor(renderer, full, look) {
    Object.assign(this, {renderer, full});
    const half = {type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter};
    this.small = new THREE.WebGLRenderTarget(4, 4, {...half, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true});
    this.far = new THREE.WebGLRenderTarget(4, 4, {...half, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});      // 거리와 구석 그늘
    this.shade = new THREE.WebGLRenderTarget(4, 4, {...half, format: THREE.RGFormat});
    this.veil = new THREE.WebGLRenderTarget(4, 4, {...half, count: 2, depthBuffer: true, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true});      // 뿌연 유리 뒤의 모습(world-shade.js 의 VEIL)
    this.mask = new THREE.WebGLRenderTarget(4, 4, {...half, format: THREE.RedFormat, samples: 4, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true});
    this.u = {color: {value: null}, depth: {value: null}, small: {value: this.small.texture}, far: {value: this.far.texture}, shade: {value: this.shade.texture}, mask: {value: this.mask.texture}, look: {value: look},
      px: {value: new THREE.Vector2()}, proj: {value: new THREE.Vector4()}, near: {value: new THREE.Vector2()}, ao: {value: 1}, edge: {value: new THREE.Vector4()}, exposure: {value: 2 ** -.4}, tint: {value: new THREE.Vector3(1, 1, 1)}};
    const u = this.u;
    const make = (name, frag, more = {}) => FullScreen.material(name, HEAD + frag, {...u, ...more});
    this.shrink = make('shrink', `uniform sampler2D color; uniform vec2 px; layout(location = 0) out vec4 o;
      void main() {
        vec2 p = gl_FragCoord.xy * 4. * px;
        vec3 c = vec3(0.);
        for (int i = 0; i < 4; i++) c += min(texture(color, p + (vec2(i & 1, i >> 1) * 2. - 1.) * px).rgb, vec3(16.));
        o = vec4(c * .25, 1.);
      }`);
    this.dim = make('corner', `uniform sampler2D depth; uniform vec2 px, near; uniform vec4 proj; uniform float ao; layout(location = 0) out vec4 o;
      float dist(vec2 u) { float z = textureLod(depth, u, 0.).r * 2. - 1.; return 2. * near.x * near.y / (near.y + near.x - z * (near.y - near.x)); }
      vec3 at(vec2 u) { float d = dist(u); return vec3(((u * 2. - 1.) + proj.zw) * proj.xy * d, -d); }
      void main() {
        vec2 u = gl_FragCoord.xy * 2. * px;
        vec3 p = at(u);
        if (ao < .5 || -p.z > 25.) { o = vec4(-p.z, 1., 0., 1.); return; }
        vec3 r = at(u + vec2(px.x, 0.)) - p, l = p - at(u - vec2(px.x, 0.)), t = at(u + vec2(0., px.y)) - p, b = p - at(u - vec2(0., px.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b)), v = normalize(-p);
        float R = .32, reach = min(R / proj.y / -p.z * .5, .22), sum = 0.;                 // 화면에서의 반지름(세로 비율)
        ivec2 c = ivec2(gl_FragCoord.xy) & 3;
        float turn = (float((c.x * 4 + c.y * 7 + (c.x ^ c.y) * 2) & 15) + .5) / 16., slip = (float((c.x * 5 + c.y * 3) & 7) + .5) / 8.;
        for (int s = 0; s < 3; s++) {                                                       // 세 갈래로 지평선을 찾는다
          float a = (float(s) + turn) * 1.0472;
          vec2 w = vec2(cos(a) * px.x / px.y, sin(a));
          vec3 sd = vec3(cos(a), sin(a), 0.), ax = normalize(cross(sd, v)), pn = n - ax * dot(n, ax), od = sd - v * dot(sd, v);
          float len = length(pn), g = sign(dot(od, pn)) * acos(clamp(dot(pn, v) / max(len, 1e-4), -1., 1.));
          float h0 = cos(g - 1.5708), h1 = cos(g + 1.5708);
          for (int k = 0; k < 5; k++) {
            float q = (float(k) + slip) / 5.;
            q = q * q * reach + 1.5 * px.y;
            vec3 e = at(u + w * q) - p, f = at(u - w * q) - p;
            float le = length(e), lf = length(f);
            h1 = max(h1, mix(-1., dot(e, v) / le, clamp(1.6 - 1.6 * le / R, 0., 1.)));
            h0 = max(h0, mix(-1., dot(f, v) / lf, clamp(1.6 - 1.6 * lf / R, 0., 1.)));
          }
          float a1 = g + min(acos(clamp(h1, -1., 1.)) - g, 1.5708), a0 = g + max(-acos(clamp(h0, -1., 1.)) - g, -1.5708);
          sum += len * .25 * ((cos(g) + 2. * a1 * sin(g) - cos(2. * a1 - g)) + (cos(g) + 2. * a0 * sin(g) - cos(2. * a0 - g)));
        }
        o = vec4(-p.z, clamp(sum / 3., 0., 1.), 0., 1.);
      }`);
    this.smooth = make('corner-smooth', `uniform sampler2D far; layout(location = 0) out vec4 o;
      void main() {
        ivec2 c = ivec2(gl_FragCoord.xy), m = textureSize(far, 0) - 1;
        float d = texelFetch(far, c, 0).r, s = 0., w = 0.;
        for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
          vec2 t = texelFetch(far, clamp(c + ivec2(x, y), ivec2(0), m), 0).rg;
          float k = max(.001, 1. - abs(t.r - d) / (d * .03));
          s += t.g * k; w += k;
        }
        o = vec4(d, s / w, 0., 1.);
      }`);
    // 구석 그늘은 유리를 그리기 전에 곱한다. 나중에 곱하면 흐린 유리 위로 뒤쪽 물건의 윤곽이 비친다
    this.darken = make('corner-apply', `uniform sampler2D color, shade; uniform vec2 px; layout(location = 0) out vec4 o;
      void main() {
        vec2 u = gl_FragCoord.xy * px;
        vec4 c = texture(color, u);
        float a = texture(shade, u).g;
        o = vec4(vec3(mix(mix(1., a / (.45 + .55 * a), .95), 1., max(1. - c.a, smoothstep(1.5, 4., max(c.r, max(c.g, c.b)))))), 1.);
      }`);
    Object.assign(this.darken, {transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor});
    this.last = make('finish', `uniform sampler2D color, small, mask; uniform sampler3D look; uniform vec2 out_px; uniform vec4 edge; uniform sampler2D beam; uniform float rim, exposure, flatLook, nightLook, fear, time, bloom, punch, smear, close; uniform vec3 tint; uniform sampler2D far; uniform vec4 proj; uniform mat4 eye, before; layout(location = 0) out vec4 o;
      vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
      vec3 simple(vec3 c) { c *= .9; return toSrgb(clamp(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0., 1.)); }      // 색 보정표가 없을 때
      void main() {
        vec2 u = gl_FragCoord.xy * out_px;
        vec4 c = texture(color, u);
        vec3 l = c.rgb;
        vec2 mid = u - .5;
        if (smear > 0.) {                                                                  // 달리는 동안의 흔들린 잔상. 함께 달리는 제 열차(close 보다 가까운 것)는 또렷하게 둔다
          float d = texture(far, u).r; vec4 q = before * vec4(eye[3].xyz + mat3(eye) * vec3(((u * 2. - 1.) + proj.zw) * proj.xy, -1.) * d, 1.);
          vec2 v = (u - (q.xy / q.w * .5 + .5)) * smear * smoothstep(close, close + .55, d); v *= min(1., .035 / max(length(v), 1e-5));
          if (dot(v, v) > 4e-7) {
            float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5, n = 1.;
            for (int i = 1; i <= 7; i++) { vec2 e = u + v * ((float(i) + j) / 7. - .5); float k = smoothstep(close, close + .14, texture(far, e).r); l += texture(color, e).rgb * k; n += k; }
            l /= n;
          }
        }
        if (fear > .01) { vec2 k = mid * dot(mid, mid) * fear * .09; l.r = texture(color, u + k).r; l.b = texture(color, u - k).b; }      // 무서운 순간에 가장자리의 색이 갈라진다
        vec3 glare = textureLod(small, u, 2.5).rgb + textureLod(small, u, 4.).rgb + textureLod(small, u, 5.5).rgb;
        if (nightLook > .01) { vec2 e = 2.2 * out_px; l += (texture(beam, u + e).rgb + texture(beam, u - e).rgb + texture(beam, u + vec2(e.x, -e.y)).rgb + texture(beam, u + vec2(-e.x, e.y)).rgb) * .25; }
        l = (mix(l, glare / 3., .012 + bloom) + max(glare / 3. - .9, 0.) * .10) * exposure * tint;      // 밝은 등 둘레만 번진다
        vec3 s;
        if (flatLook > .5) s = simple(l);
        else {
          float n = float(textureSize(look, 0).x);
          s = texture(look, clamp((log2(max(l, vec3(1e-6))) + 10.) / 16.5, 0., 1.) * (n - 1.) / n + .5 / n).rgb;
        }
        s = mix(toSrgb(clamp(c.rgb, 0., 1.)), s, clamp(c.a, 0., 1.));
        if (punch > .01) { s = mix(s, s * s * (3. - 2. * s), punch * c.a); s = mix(vec3(dot(s, vec3(.25, .62, .13))), s, 1. + .22 * punch * c.a); s *= 1. - smoothstep(.45, .95, length(mid)) * .22 * punch; }      // 사진처럼 대비를 준다
        if (nightLook > .01) {                                                             // 어두운 화면: 둘레가 더 어둡고, 색이 빠지고, 필름처럼 자글거린다
          float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.9898, 78.233))) * 43758.5453), r = length(mid * vec2(1.05, .95));
          s = mix(s, vec3(dot(s, vec3(.25, .62, .13))), clamp(.22 * nightLook + .45 * fear, 0., 1.));
          s *= 1. - smoothstep(.28 - .12 * fear, .86 - .22 * fear, r) * .72 * nightLook;
          s += (g - .5) * (.030 + .05 * fear) * nightLook * c.a;
        }
        if (edge.w > .001 && textureLod(mask, u, 5.).r > 0.) {                             // 고른 물건 둘레만 센다
          float m = textureLod(mask, u, 0.).r, e = m, w = m;
          for (int i = 0; i < 16; i++) {
            vec2 d = vec2(cos(float(i) * .3927), sin(float(i) * .3927)) * out_px;
            e = max(e, max(textureLod(mask, u + d * edge.w, 0.).r, textureLod(mask, u + d * edge.w * .5, 0.).r));
            w = max(w, textureLod(mask, u + d * (edge.w + rim), 0.).r);
          }
          s = mix(s, vec3(1.), clamp(max(w, e) - m, 0., 1.));                               // 바깥의 흰 선. 어떤 바탕에서도 색 선이 보이게 한다
          s = mix(s, edge.rgb, max(m * .07, clamp(e - m, 0., 1.)));
        }
        float d = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        o = vec4(s + (d - .5) / 255., 1.);
      }`,
    {out_px: {value: new THREE.Vector2()}, flatLook: {value: look ? 0 : 1}, rim: {value: 1}, beam: {value: null}, nightLook: {value: 0}, fear: {value: 0}, time: {value: 0}, bloom: {value: 0}, punch: {value: .42}, smear: {value: 0}, close: {value: .4}, eye: {value: new THREE.Matrix4()}, before: {value: new THREE.Matrix4()}});
    this.paint = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.DoubleSide, toneMapped: false});
    this.picked = new THREE.Scene();
    this.picked.matrixWorldAutoUpdate = false;
  }

  /** 전조등의 빛줄기. 먼지에 걸린 빛을 화면의 넷에 하나 크기로 모은다. 가구에 가린 곳은 줄기가 끊긴다. */
  link(u, tier) {
    this.shaft = new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter});
    this.last.uniforms.beam.value = this.shaft.texture;
    this.ray = FullScreen.material('beam', HEAD + `precision highp sampler2DShadow;
      uniform sampler2D far; uniform vec2 px; uniform vec4 proj; uniform mat4 eye, spotMat; uniform vec3 spotPos, spotDir, spotCol; uniform vec2 spotCone; uniform sampler2DShadow spotMap; uniform vec4 dotPos[${DOTS}], dotCol[${DOTS}]; uniform float thick;
      layout(location = 0) out vec4 o;
      void main() {
        vec2 u = gl_FragCoord.xy * 4. * px;
        float d = min(texture(far, u).r, 11.), spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        vec3 a = eye[3].xyz, w = mat3(eye) * vec3(((u * 2. - 1.) + proj.zw) * proj.xy, -1.), f = normalize(w), sum = vec3(0.);
        float near = 0., end = d * length(w);
        vec3 m = a - spotPos; float b = dot(m, f), h = b * b - dot(m, m) + 49.;             // 전조등에서 7m 안만 센다
        if (h > 0. && spotCol.r > 0.) {
          near = max(0., -b - sqrt(h)); float stop = min(end, -b + sqrt(h)), step1 = (stop - near) / float(__STEPS__);
          if (step1 > 0.) for (int i = 0; i < __STEPS__; i++) {
            vec3 p = a + f * (near + (float(i) + spin) * step1), l = p - spotPos; float r = length(l), c = dot(l, spotDir) / r;
            if (c < spotCone.y) continue;
            vec4 q = spotMat * vec4(p, 1.); vec3 s = q.xyz / q.w * .5 + .5;
            sum += spotCol * smoothstep(spotCone.y, 1., c) * smoothstep(.02, .3, r) / (.5 + r * r) * texture(spotMap, s) * step1;
          }
          sum *= thick * (.35 + .65 * pow(max(dot(f, -spotDir), 0.), 4.) + .5 * pow(max(dot(f, spotDir), 0.), 8.));
        }
        for (int i = 0; i < ${DOTS}; i++) if (dotPos[i].w > 0.) {                            // 작은 빛 둘레의 뿌연 기운
          vec3 k = dotPos[i].xyz - a; float t = clamp(dot(k, f), 0., end); vec3 g = k - f * t;
          sum += dotCol[i].rgb * thick * .35 * dotPos[i].w * exp(-dot(g, g) * 26.) * smoothstep(end + .15, end - .1, t);
        }
        o = vec4(sum, 1.);
      }`.replaceAll('__STEPS__', {low: 7, mid: 10, high: 16}[tier] ?? 10), {far: this.u.far, px: this.u.px, proj: this.u.proj, eye: {value: new THREE.Matrix4()}, spotMat: u.spotMat, spotPos: u.spotPos, spotDir: u.spotDir, spotCol: u.spotCol, spotCone: u.spotCone, spotMap: u.spotMap, dotPos: u.dotPos, dotCol: u.dotCol, thick: {value: .026}});
  }
  /** 잔상. amount 는 0(끔)~1. 카메라가 훌쩍 뛴 장면(보는 자리를 바꿈)에서는 끈다. */
  motion(camera, dt, amount, close = .4) {
    const l = this.last.uniforms, e = l.eye.value.elements, m = camera.matrixWorld.elements, hop = Math.hypot(e[12] - m[12], e[13] - m[13], e[14] - m[14]), turn = e[8] * m[8] + e[9] * m[9] + e[10] * m[10];
    l.close.value = close;
    l.smear.value = amount && dt > 0 && hop < .6 && turn > .8 ? amount * Math.min(1.4, .012 / dt) : 0;
    this.vp ??= new THREE.Matrix4(); l.before.value.copy(this.vp); this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); l.eye.value.copy(camera.matrixWorld);
  }
  beams(camera, u, dt) {
    const l = this.last.uniforms;
    l.nightLook.value = u.night.value; l.time.value = (l.time.value + dt) % 97;
    if (u.night.value < .01) return;
    this.ray.uniforms.eye.value.copy(camera.matrixWorld);
    this.full.draw(this.renderer, this.ray, this.shaft);
  }

  size(w, h) {
    const s = (t, k) => t.setSize(Math.max(1, Math.ceil(w / k)), Math.max(1, Math.ceil(h / k)));
    s(this.small, 4), s(this.veil, 4), this.shaft && s(this.shaft, 4), s(this.far, 2), s(this.shade, 2);
    this.u.px.value.set(1 / w, 1 / h);
  }

  /** 불투명한 것을 다 그린 뒤에 부른다. 흐린 유리가 쓸 그림과 구석 그늘을 만든다. */
  middle(target, camera, ao) {
    const u = this.u, e = camera.projectionMatrix.elements;
    u.color.value = target.texture;
    u.depth.value = target.depthTexture;
    u.near.value.set(camera.near, camera.far);
    u.proj.value.set(1 / e[0], 1 / e[5], e[8], e[9]);
    u.ao.value = ao ? 1 : 0;
    this.full.draw(this.renderer, this.shrink, this.small);
    this.full.draw(this.renderer, this.dim, this.far);
    if (!ao) return;
    this.full.draw(this.renderer, this.smooth, this.shade);
    this.renderer.autoClear = false;
    this.full.draw(this.renderer, this.darken, target);
  }

  outline(objects, camera, w, h) {
    this.picked.clear();
    for (const o of objects) o.traverseVisible(m => {
      if (!m.isMesh) return;
      const p = new THREE.Mesh(m.geometry, this.paint);
      p.matrixAutoUpdate = false;
      p.matrixWorld.copy(m.matrixWorld);
      this.picked.add(p);
    });
    if (!this.picked.children.length) return false;
    if (this.mask.width !== w || this.mask.height !== h) this.mask.setSize(w, h);
    this.renderer.setRenderTarget(this.mask);
    this.renderer.setClearColor(0, 1);
    this.renderer.clear();
    this.renderer.render(this.picked, camera);
    return true;
  }

  end(target, w, h, line) {
    this.u.color.value = target.texture;
    this.last.uniforms.out_px.value.set(1 / w, 1 / h);
    this.u.edge.value.set(line ? line.color.r : 0, line ? line.color.g : 0, line ? line.color.b : 0, line ? line.width * line.dpr : 0);
    this.last.uniforms.rim.value = line ? line.dpr : 0;
    this.full.draw(this.renderer, this.last, null);
  }
}
