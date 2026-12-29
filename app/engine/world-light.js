// (academy/site/app/world-light.js 에서 가져옴. 격자 간격과 방향 수를 기기에 따라 바꾸고, 물건을 나중에 더해도 이미 잰 방은 다시 재지 않게 고쳤다)
// 옮길 수 있는 물건이 빛을 가리는 정도를 그 자리에서 잰다.
// 여러 방향에서 본 그림자를 겹쳐 부드럽게 만든다. 벽과 바닥은 빛 그림과 같은 칸에, 공중은 5cm 격자에 담는다.
// 물건을 옮기면 그 방만 다시 재고, 가만히 두면 방향을 늘려 더 곱게 만든다.
import * as THREE from 'three';
import {COMMON} from './world-shade.js';

const TILE = 512, COLS = 4, ROWS = 2, BATCH = COLS * ROWS;     // 한 번에 여덟 방향
export const FIRST = 32, MOST = 1024;                                 // 처음 보여 줄 때와 다 됐을 때의 방향 수
export const ENV = 256;                                        // 반사 풍경 한 장의 크기

const frac = v => v - Math.floor(v);

/** 빛이 오는 방향들. 천장 쪽이 밝고 벽 쪽은 어둡고, 바닥에서 튄 빛이 조금 있다. */
const DIRS = Array.from({length: MOST}, (_, i) => {
  const low = i % 4 === 3, y = (low ? -1 : 1) * (.06 + .94 * frac(.5 + i * .7548776662)), a = 2 * Math.PI * frac(.5 + i * .5698402909), r = Math.sqrt(1 - y * y);
  const t = Math.min(1, Math.max(0, (y - .15) / .5));
  return {d: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), w: low ? .7 : .32 + .68 * t * t * (3 - 2 * t)};
});

const FULL_V = `precision highp float; in vec3 position; void main() { gl_Position = vec4(position.xy, 0., 1.); }`;

export class FullScreen {
  constructor() {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.mesh);
  }
  draw(renderer, material, target, layer = 0) {
    this.mesh.material = material;
    renderer.setRenderTarget(target, layer);
    renderer.render(this.scene, this.camera);
  }
  static material(name, frag, uniforms, set = {}) {
    return new THREE.RawShaderMaterial({name, glslVersion: THREE.GLSL3, vertexShader: FULL_V, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...set});
  }
}

export class Shadows {
  constructor(renderer, full, plan, shade, still, last = MOST, CELL = .05) {
    Object.assign(this, {renderer, full, plan, last, casters: []});
    const {lo, hi} = plan, n = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z].map(v => Math.ceil(v / CELL)), cols = Math.max(1, Math.round(Math.sqrt(n[1] * n[2] / n[0])));
    const size = [cols * n[0], Math.ceil(n[1] / cols) * n[2]];
    this.n = n;
    const near = {minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, type: THREE.HalfFloatType};
    const soft = {minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, type: THREE.UnsignedByteType};
    this.sum = new THREE.WebGLRenderTarget(...size, {...near, count: 2});
    this.vol = new THREE.WebGLRenderTarget(...size, {...soft, count: 2});
    this.lit = still.filter(s => s.lit);
    const atlas = this.lit.length ? 2048 : 4;
    this.sumMap = new THREE.WebGLRenderTarget(atlas, atlas, near);
    this.map = new THREE.WebGLRenderTarget(atlas, atlas, {...soft, format: THREE.RedFormat});
    for (const t of [this.vol, this.map]) {                    // 다 잴 때까지는 가린 것이 없는 것으로 본다
      renderer.setRenderTarget(t);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear();
    }
    this.depth = new THREE.WebGLRenderTarget(TILE * COLS, TILE * ROWS, {depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
    this.depth.depthTexture = new THREE.DepthTexture(TILE * COLS, TILE * ROWS, THREE.UnsignedIntType);
    this.depth.depthTexture.compareFunction = THREE.LessEqualCompare;
    this.depth.depthTexture.minFilter = this.depth.depthTexture.magFilter = THREE.LinearFilter;

    Object.assign(shade.uniforms, {volA: {value: this.vol.textures[0]}, volB: {value: this.vol.textures[1]}, volLo: {value: lo}, volN: {value: new THREE.Vector3(...n)}, volTiles: {value: new THREE.Vector2(cols, 0)},
      volSize: {value: new THREE.Vector2(...size)}, openMap: {value: this.map.texture}});
    const u = shade.uniforms, plan_u = {zoneMap: u.zoneMap, zoneBox: u.zoneBox};
    this.rays = {sun: {value: Array.from({length: BATCH}, () => new THREE.Matrix4())}, dir: {value: Array.from({length: BATCH}, () => new THREE.Vector4())}, depthMap: {value: this.depth.depthTexture}, group: {value: 0},
      groupOf: {value: plan.group}, count: {value: BATCH}};
    const LOOK = `
      precision highp sampler2DShadow;
      uniform mat4 sun[${BATCH}];
      uniform vec4 dir[${BATCH}];
      uniform sampler2DShadow depthMap;
      uniform int group, groupOf[${plan.names.length}];
      float seen(vec3 p, int i) {
        vec3 q = (sun[i] * vec4(p, 1.)).xyz * .5 + .5;
        q.xy = clamp(q.xy, vec2(.002), vec2(.998));
        return texture(depthMap, vec3((q.xy + vec2(i % ${COLS}, i / ${COLS})) / vec2(${COLS}., ${ROWS}.), q.z - .0006));
      }`;
    const VOXEL = `
      uniform vec3 volLo, volN;
      uniform vec2 volTiles;
      vec3 voxel() { ivec2 f = ivec2(gl_FragCoord.xy), n = ivec2(volN.xz), t = f / n, q = f - t * n; return volLo + (vec3(q.x, t.y * int(volTiles.x) + t.x, q.y) + .5) * ${CELL}; }`;
    const vol_u = {volLo: u.volLo, volN: u.volN, volTiles: u.volTiles};
    const add = {blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, transparent: true};      // 지금까지의 평균에 새 묶음을 섞는다
    this.volAdd = FullScreen.material('open-air', COMMON + LOOK + VOXEL + `
      layout(location = 0) out vec4 a;
      layout(location = 1) out vec4 b;
      void main() {
        vec3 p = voxel();
        a = b = vec4(0.);
        if (groupOf[zoneAt(p)] != group) discard;
        for (int i = 0; i < ${BATCH}; i++) {
          float s = seen(p, i) * dir[i].w;
          vec3 d = dir[i].xyz, u = max(d, 0.) * s, v = max(-d, 0.) * s;
          a += vec4(u.x, v.x, u.y, v.y);
          b += vec4(u.z, v.z, 0., 0.);
        }
      }`, {...plan_u, ...this.rays, ...vol_u}, add);
    this.volEnd = FullScreen.material('open-air-end', COMMON + VOXEL + `
      uniform sampler2D sumA, sumB;
      uniform vec4 fullA, fullB;
      uniform int group, groupOf[${plan.names.length}];
      layout(location = 0) out vec4 a;
      layout(location = 1) out vec4 b;
      void main() {
        if (groupOf[zoneAt(voxel())] != group) discard;
        a = texelFetch(sumA, ivec2(gl_FragCoord.xy), 0) / fullA;
        b = texelFetch(sumB, ivec2(gl_FragCoord.xy), 0) / fullB;
      }`, {...plan_u, ...vol_u, group: this.rays.group, groupOf: this.rays.groupOf, sumA: {value: this.sum.textures[0]}, sumB: {value: this.sum.textures[1]}, fullA: {value: new THREE.Vector4()}, fullB: {value: new THREE.Vector4()}});
    this.mapAdd = new THREE.RawShaderMaterial({name: 'open-face', glslVersion: THREE.GLSL3, uniforms: this.rays, side: THREE.DoubleSide, depthTest: false, depthWrite: false, ...add,
      vertexShader: `precision highp float; in vec3 position, normal; in vec2 uv1; out vec3 p, n; void main() { p = position; n = normal; gl_Position = vec4(uv1 * 2. - 1., 0., 1.); }`,
      fragmentShader: `precision highp float; precision highp int; ${LOOK}
        in vec3 p, n;
        layout(location = 0) out vec4 a;
        void main() {
          vec3 m = normalize(n), q = p + m * .012;
          a = vec4(0.);
          for (int i = 0; i < ${BATCH}; i++) {
            float w = max(0., dot(m, dir[i].xyz)) * dir[i].w;
            if (w > 0.) a += vec4(w * seen(q, i), w, w * float(group + 1), 0.);
          }
        }`});
    this.mapEnd = FullScreen.material('open-face-end', `precision highp float; precision highp int; precision highp sampler2D;
      uniform sampler2D sum;
      uniform int ready;
      layout(location = 0) out vec4 a;
      void main() {
        ivec2 c = ivec2(gl_FragCoord.xy);
        vec4 s = texelFetch(sum, c, 0);
        for (int r = 1; r < 3 && s.y < .001; r++) for (int i = 0; i < 8 && s.y < .001; i++) {      // 조각 가장자리의 빈칸은 이웃으로 채운다
          ivec2 o = ivec2(i < 3 ? -1 : i < 5 ? 0 : 1, i == 0 || i == 3 || i == 5 ? -1 : i == 1 || i == 6 ? 0 : 1);
          s = texelFetch(sum, clamp(c + o * r, ivec2(0), textureSize(sum, 0) - 1), 0);
        }
        if (s.y > .001) {                                         // 이웃 두 칸까지 섞어 가는 물건 뒤의 거친 줄무늬를 고른다. 조각 사이는 네 칸이 비어 있다
          vec4 t = vec4(0.);
          for (int i = -2; i < 3; i++) for (int j = -2; j < 3; j++) t += texelFetch(sum, clamp(c + ivec2(i, j), ivec2(0), textureSize(sum, 0) - 1), 0) * exp(-.45 * float(i * i + j * j));
          s = t;
        }
        if (s.y < .001 || (ready >> (int(s.z / s.y + .5) - 1) & 1) == 0) discard;
        a = vec4(s.x / s.y);
      }`, {sum: {value: this.sumMap.texture}, ready: {value: 0}});

    this.groups = plan.boxes.map((box, i) => {
      const scene = new THREE.Scene();
      scene.matrixWorldAutoUpdate = false;
      for (const s of this.lit) if (plan.group[plan.names.indexOf(s.space)] === i) {
        const m = new THREE.Mesh(s.geo, this.mapAdd);
        m.frustumCulled = false;
        scene.add(m);
      }
      return {i, box, scene, k: 0, dirty: true, from: 0, firm: 0, count: 0};
    });
  }

  /** 그림자를 드리우는 것들. parts: [{mesh, index 범위를 가진 geometry, groups(문처럼 두 방에 걸친 것)}] */
  setCasters(list) {
    let nv = 0, ni = 0;
    const kinds = new Map();
    for (const c of list) {
      const g = c.mesh.geometry, r = g.groups.filter(q => q.materialIndex !== 1);
      c.ranges = r;
      nv += g.attributes.position.count;
      ni += r.reduce((t, q) => t + q.count, 0);
      kinds.set(g, 1);
    }
    const P = new Float32Array(nv * 3), K = new Uint16Array(nv);
    let v = 0;
    list.forEach((c, k) => {
      const g = c.mesh.geometry, p = g.attributes.position.array;
      P.set(p, v * 3);
      K.fill(k, v, v + p.length / 3);
      const n = c.ranges.reduce((t, q) => t + q.count, 0);
      c.index = new Uint32Array(n);
      let i = 0;
      for (const q of c.ranges) for (let j = 0; j < q.count; j++) c.index[i++] = g.index.array[q.start + j] + v;
      v += p.length / 3;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('which', new THREE.BufferAttribute(K, 1));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(ni + list.filter(c => c.both).reduce((t, c) => t + c.index.length, 0)), 1));
    const moves = new THREE.DataTexture(new Float32Array(16 * list.length), 4, list.length, THREE.RGBAFormat, THREE.FloatType);
    this.moves = moves;
    const mat = new THREE.RawShaderMaterial({name: 'caster', glslVersion: THREE.GLSL3, uniforms: {moves: {value: moves}, sun: {value: new THREE.Matrix4()}}, side: THREE.DoubleSide, colorWrite: false,
      vertexShader: `precision highp float; precision highp int; precision highp sampler2D;
        in vec3 position; in float which;
        uniform sampler2D moves; uniform mat4 sun;
        void main() { int k = int(which + .5); gl_Position = sun * mat4(texelFetch(moves, ivec2(0, k), 0), texelFetch(moves, ivec2(1, k), 0), texelFetch(moves, ivec2(2, k), 0), texelFetch(moves, ivec2(3, k), 0)) * vec4(position, 1.); }`,
      fragmentShader: `precision highp float; layout(location = 0) out vec4 a; void main() { a = vec4(1.); }`});
    this.caster = new THREE.Mesh(geo, mat);
    this.caster.frustumCulled = false;
    this.casterScene = new THREE.Scene();
    this.casterScene.matrixWorldAutoUpdate = false;
    this.casterScene.add(this.caster);
    this.casters = list;
    this.byMesh = new Map(list.map((c, k) => [c.mesh, k]));
    this.regroup = true;
    list.forEach((c, k) => {                                   // 전부터 있던 것은 자리만 다시 적는다. 그 방의 그늘을 처음부터 다시 재지 않는다
      if (!c.in) return this.touch(c.mesh);
      c.mesh.updateWorldMatrix(true, false);
      moves.image.data.set(c.mesh.matrixWorld.elements, k * 16);
    });
    moves.needsUpdate = true;
  }

  /** 그래픽 문맥을 잃었다가 되찾았다. 잰 것이 모두 지워졌으니 처음부터 다시 잰다. */
  again() {
    for (const t of [this.vol, this.map]) {
      this.renderer.setRenderTarget(t);
      this.renderer.setClearColor(0xffffff, 1);
      this.renderer.clear();
    }
    this.renderer.setRenderTarget(null);
    if (this.moves) this.moves.needsUpdate = true;
    for (const g of this.groups) { g.k = 0; g.dirty = false; }
  }

  /** 물건이 움직였거나 숨었거나 나타났다. 닫힌 문짝의 그늘은 구운 빛에 이미 들어 있다. */
  touch(mesh) {
    const k = this.byMesh.get(mesh);
    if (k === undefined) return;
    const c = this.casters[k];
    mesh.updateWorldMatrix(true, false);
    this.moves.image.data.set(mesh.matrixWorld.elements, k * 16);
    this.moves.needsUpdate = true;
    const now = mesh.visible && (!c.leaf || Math.abs(mesh.rotation.y) > .03) ? c.both || [this.plan.groupAt(mesh.matrixWorld.elements[12], mesh.matrixWorld.elements[14])] : [], old = c.in || [];
    for (const g of [...old, ...now]) this.groups[g].dirty = true;
    if (!c.in || now.length !== old.length || now.some((g, i) => g !== old[i])) { c.in = now; this.regroup = true; }
  }

  sortIndex() {
    const a = this.caster.geometry.index.array;
    let i = 0;
    for (const g of this.groups) {
      g.from = i;
      const put = leaf => { for (const c of this.casters) if (!c.leaf === !leaf && c.in.includes(g.i)) { a.set(c.index, i); i += c.index.length; } return i - g.from; };
      g.firm = put(false);
      g.count = put(true);
    }
    this.caster.geometry.index.needsUpdate = true;
    this.regroup = false;
  }

  aim(d, box, out) {
    const f = d, r = new THREE.Vector3(-f.z, 0, f.x).normalize(), u = new THREE.Vector3().crossVectors(f, r);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], p = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      [r, u, f].forEach((a, k) => { const v = p.dot(a); lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
    }
    const s = lo.map((v, k) => 2 / (hi[k] - v)), t = lo.map((v, k) => -(hi[k] + v) / (hi[k] - v));       // 깊이는 빛에 가까울수록 작다
    return out.set(r.x * s[0], r.y * s[0], r.z * s[0], t[0], u.x * s[1], u.y * s[1], u.z * s[1], t[1], -f.x * s[2], -f.y * s[2], -f.z * s[2], -t[2], 0, 0, 0, 1);
  }

  /** 한 방에 방향 여덟 개를 더 겹친다. */
  batch(g) {
    const {renderer, rays} = this, first = g.k === 0;
    for (let i = 0; i < BATCH; i++) {
      const s = DIRS[g.k + i];
      this.aim(s.d, g.box, rays.sun.value[i]);
      rays.dir.value[i].set(s.d.x, s.d.y, s.d.z, s.w);
    }
    renderer.setRenderTarget(this.depth);
    renderer.clear();
    for (let i = 0; i < BATCH && g.count; i++) {
      this.depth.viewport.set(i % COLS * TILE, Math.floor(i / COLS) * TILE, TILE, TILE);
      renderer.setRenderTarget(this.depth);
      this.caster.geometry.setDrawRange(g.from, (g.k + i) % 3 ? g.firm : g.count);        // 열린 문짝 뒤가 새까매지지 않게 문짝은 세 방향에 한 번만 가린다
      this.caster.material.uniforms.sun.value.copy(rays.sun.value[i]);
      this.caster.material.uniformsNeedUpdate = true;
      renderer.render(this.casterScene, this.full.camera);
    }
    rays.group.value = g.i;
    this.volAdd.blending = this.mapAdd.blending = first ? THREE.NoBlending : THREE.CustomBlending;
    this.volAdd.blendAlpha = this.mapAdd.blendAlpha = BATCH / (g.k + BATCH);
    this.full.draw(renderer, this.volAdd, this.sum);
    if (g.scene.children.length) {
      renderer.setRenderTarget(this.sumMap);
      renderer.render(g.scene, this.full.camera);
    }
    g.k += BATCH;
  }

  finish(g) {
    const a = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < g.k; i++) [0, 1, 2].forEach(k => { const v = DIRS[i].d.getComponent(k) * DIRS[i].w; a[k * 2] += Math.max(0, v); a[k * 2 + 1] += Math.max(0, -v); });
    a.forEach((v, i) => { a[i] = v * BATCH / g.k; });
    this.volEnd.uniforms.fullA.value.set(a[0], a[1], a[2], a[3]);
    this.volEnd.uniforms.fullB.value.set(a[4], a[5], 1, 1);
    this.rays.group.value = g.i;
    this.full.draw(this.renderer, this.volEnd, this.vol);
    if (g.scene.children.length) {
      this.mapEnd.uniforms.ready.value = 1 << g.i;
      this.full.draw(this.renderer, this.mapEnd, this.map);
    }
  }

  /** 프레임마다 부른다. budget 은 이번에 더 겹칠 묶음 수, prefer 는 먼저 잴 방 묶음. 할 일이 남았으면 true. */
  update(budget, prefer = -1) {
    if (this.regroup) this.sortIndex();
    const auto = this.renderer.autoClear;
    this.renderer.autoClear = false;
    let left = false;
    for (const g of [...this.groups].sort((a, b) => (a.k >= FIRST) - (b.k >= FIRST) || (b.i === prefer) - (a.i === prefer) || a.k - b.k)) {
      if (g.dirty && (g.k === 0 || g.k >= FIRST)) { g.k = 0; g.dirty = false; }                      // 처음 묶음을 겹치는 중이면 마친 뒤에 다시 시작한다
      while (budget > 0 && g.k < this.last) {
        this.batch(g);
        budget--;
        if (g.k >= FIRST && Number.isInteger(Math.log2(g.k))) { this.finish(g); break; }
      }
      left ||= g.k < this.last || g.dirty;
    }
    this.renderer.setRenderTarget(null);
    this.renderer.autoClear = auto;
    return left;
  }
}

/** 방마다 가운데에서 본 둘레 풍경. 바닥, 화면 유리, 우승컵에 비친다. */
export class Mirrors {
  constructor(renderer, full, plan, shade) {
    Object.assign(this, {renderer, full, plan, shade, wait: new Set()});
    const n = plan.names.length;
    this.target = new THREE.WebGLArrayRenderTarget(ENV, ENV, n * 6, {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false});
    this.cube = new THREE.WebGLCubeRenderTarget(ENV, {type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter});
    this.eye = new THREE.CubeCamera(.04, 60, this.cube);
    this.blur = FullScreen.material('mirror', `precision highp float; precision highp int;
      uniform samplerCube cube;
      uniform float rough;
      layout(location = 0) out vec4 a;
      vec3 way(vec2 u) {
        u = ((u - 1. / ${ENV}.) / (1. - 2. / ${ENV}.)) * 2. - 1.;
        vec3 d = vec3(u.x, 1. - abs(u.x) - abs(u.y), u.y);
        if (d.y < 0.) d.xz = (1. - abs(d.zx)) * vec2(d.x >= 0. ? 1. : -1., d.z >= 0. ? 1. : -1.);
        return normalize(d);
      }
      void main() {
        vec3 n = way(gl_FragCoord.xy / ${ENV}.);
        if (rough < .01) { a = vec4(min(textureLod(cube, n, 0.).rgb, vec3(24.)), 1.); return; }
        vec3 t = normalize(cross(abs(n.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), n)), b = cross(n, t), c = vec3(0.);
        float al = rough * rough, all = 0.;
        for (int i = 0; i < 96; i++) {
          float x = (float(i) + .5) / 96., y = fract(float(i) * .618034) * 6.283185, ch = sqrt((1. - x) / (1. + (al * al - 1.) * x)), sh = sqrt(1. - ch * ch);
          vec3 h = t * cos(y) * sh + b * sin(y) * sh + n * ch, l = 2. * ch * h - n;
          float nl = dot(n, l);
          if (nl <= 0.) continue;
          float q = ch * ch * (al * al - 1.) + 1., pdf = al * al / (3.14159 * q * q) * .25;
          float lod = max(0., .5 * log2(4. * 3.14159 / (96. * pdf + .0001) / (4. * 3.14159 / (6. * ${ENV * ENV}.))) + 1.);
          c += min(textureLod(cube, l, lod).rgb, vec3(24.)) * nl;
          all += nl;
        }
        a = vec4(c / all, 1.);
      }`, {cube: {value: this.cube.texture}, rough: {value: 0}});
    shade.uniforms.env = {value: this.target.texture};
    shade.uniforms.envOn = {value: 0};
  }

  shoot(scene, zones) {
    const on = this.shade.uniforms.envOn;
    on.value = 0;
    for (const z of zones) {
      this.eye.position.copy(this.plan.mid[z]);
      this.eye.updateMatrixWorld(true);
      this.eye.update(this.renderer, scene);
      for (let l = 0; l < 6; l++) {
        this.blur.uniforms.rough.value = l / 5;
        this.full.draw(this.renderer, this.blur, this.target, z * 6 + l);
      }
    }
    on.value = 1;
    this.renderer.setRenderTarget(null);
  }
}
