// 파일을 읽어 화면에 쓰기 좋은 모양으로 바꾼다. academy/site/app/world-load.js 를 투어에 맞게 고친 것이다.
// 달라진 점: tools/prepare.py 가 만든 lite/ 의 조각(공간별 glb, 양자화, gzip, WebP)을 차례로 받는다. 구운 빛이 3D와 같은 판인지는 prepare.py 가 미리 견준다.
import * as THREE from 'three';

const TEXTURES = ['maple', 'ply', 'floor', 'peg', 'needles', 'slot', 'keys', 'exit'];      // academy/site/bake.py 와 같은 차례
const GRAINS = ['weave', 'plush', 'fleece', 'leather', 'wood', 'board', 'paper', 'grit', 'brushed', 'net', 'foliage', 'bark', 'earth'];      // 재질의 결. bake.py 와 같은 차례
const PRINT = 32, GRAIN = 64;          // 꼭짓점에 적는 그림 번호: 1~ 바닥 같은 그림, 32~ 인쇄물, 64~ 결, 255 벽의 윗면
const BRIGHT = {'warm-led': 5, lamp: 3, led: 3.5, bulb: 2, 'shade-lit': 1.4};             // 켜진 등은 실제처럼 밝게

export const traffic = {bytes: 0, files: 0};      // 받은 양(시험할 때 본다)

/** 받으면서 얼마나 왔는지 알린다. */
async function bytes(url, onPart) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} 을(를) 읽지 못했습니다(${r.status}).`);
  if (!r.body || !onPart) { const b = await r.arrayBuffer(); traffic.bytes += b.byteLength; traffic.files++; onPart?.(b.byteLength); return b; }
  const parts = [], reader = r.body.getReader();
  for (let p; !(p = await reader.read()).done;) { parts.push(p.value); onPart(p.value.length); traffic.bytes += p.value.length; }
  traffic.files++;
  return new Blob(parts).arrayBuffer();
}

const canUnzip = typeof DecompressionStream === 'function';
const unzip = buf => new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

/** 어디서 무엇을 받을지. hd 는 큰 화면용 3D(lite/hd/)를 쓸지. 그 판이 없으면 가벼운 판을 쓴다. */
async function source(hd) {
  let manifest = null;
  try { const r = await fetch('./lite/manifest.json'); if (r.ok) manifest = await r.json(); } catch { /* 아래에서 알린다 */ }
  if (manifest?.format !== 'tour-lite/2') throw new Error('둘러볼 자료(lite 폴더)가 없거나 예전 것입니다. python tools/prepare.py 를 먼저 실행해 주세요.');
  const sizes = manifest.files, zipped = name => canUnzip && sizes[name]?.gz, set = hd && manifest.sets.hd ? 'hd' : 'lite';
  return {
    manifest, hd: set === 'hd', ...manifest.sets[set],
    size: name => zipped(name) ? sizes[name].gz : sizes[name]?.bytes ?? 0,
    async get(name, onPart) {
      if (!zipped(name)) return bytes(`./lite/${name}`, onPart);
      try { return await unzip(await bytes(`./lite/${name}.gz`, onPart)); } catch { return bytes(`./lite/${name}`); }
    },
  };
}

// ---------- glb ----------

function openGlb(buf) {
  const v = new DataView(buf), n = v.getUint32(12, true);
  return {json: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n))), buf, at: 28 + n};
}

const ARRAYS = {5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array};
const WIDTH = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4};

function accessor(g, i) {
  const a = g.json.accessors[i], v = g.json.bufferViews[a.bufferView], T = ARRAYS[a.componentType], w = WIDTH[a.type];
  const at = g.at + (v.byteOffset || 0) + (a.byteOffset || 0), step = (v.byteStride || 0) / T.BYTES_PER_ELEMENT;
  if (step && step !== w) {
    const all = new T(g.buf.slice(at, at + v.byteStride * (a.count - 1) + w * T.BYTES_PER_ELEMENT)), out = new T(a.count * w);
    for (let k = 0; k < a.count; k++) for (let j = 0; j < w; j++) out[k * w + j] = all[k * step + j];
    return out;
  }
  return at % T.BYTES_PER_ELEMENT ? new T(g.buf.slice(at, at + a.count * w * T.BYTES_PER_ELEMENT)) : new T(g.buf, at, a.count * w);
}

/** 자리. 줄인 조각은 16비트로 적혀 있어 accessor 의 min, max 로 푼다. */
function positions(g, i) {
  const a = g.json.accessors[i], raw = accessor(g, i);
  if (a.componentType === 5126) return raw;
  const out = new Float32Array(raw.length), top = a.componentType === 5123 ? 65535 : a.componentType === 5121 ? 255 : 1;
  const lo = a.min, k = a.max.map((v, j) => (v - lo[j]) / top);
  for (let n = 0; n < raw.length; n += 3) { out[n] = lo[0] + raw[n] * k[0]; out[n + 1] = lo[1] + raw[n + 1] * k[1]; out[n + 2] = lo[2] + raw[n + 2] * k[2]; }
  return out;
}

const srgb = c => (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055) * 255;

function imageName(g, m) {
  const t = m.pbrMetallicRoughness.baseColorTexture;
  return t && g.json.images[g.json.textures[t.index].source].name.replace(/^tex-/, '');
}

/** 재질 하나를 꼭짓점에 적는 여덟 값으로 바꾼다: 색 세 개와 불투명도, 거칠기, 금속, 발광/8, 그림 번호. */
function surface(g, m) {
  const p = m.pbrMetallicRoughness, base = m.name.split('#')[0], c = p.baseColorFactor || [1, 1, 1, 1];
  const e = Math.max(...(m.emissiveFactor || [0])) * (m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1) * (BRIGHT[base] || 1);
  const image = imageName(g, m);
  const v = [srgb(c[0]), srgb(c[1]), srgb(c[2]), (c[3] ?? 1) * 255, (p.roughnessFactor ?? 1) * 255, (p.metallicFactor ?? 1) * 255, Math.min(e / 8, 1) * 255,
    base === 'wall-top' ? 255 : !image ? 0 : image.startsWith('grain-') ? GRAIN + GRAINS.indexOf(image.slice(6)) : g.pages.includes(image) ? PRINT + g.pages.indexOf(image) : g.layers.indexOf(image) + 1].map(Math.round);
  if (base === 'blind') v[6] = 5;                                 // 바깥의 낮빛이 옅게 비친다
  const kind = m.alphaMode === 'BLEND' ? 1 : base === 'screen' ? 2 : 0;
  if (kind === 1) v[7] = base.startsWith('frost') ? 1 : 0;        // 반투명 시트인지
  // 뚫린 그림(잎)은 앞뒤가 같은 빛을 받아야 덩어리처럼 부드럽다. print 는 구운 벽에 들어 있지 않아 따로 그린다
  return {v, kind, twice: m.doubleSided && kind === 0, leafy: m.alphaMode === 'MASK', print: v[7] >= PRINT && v[7] < GRAIN};
}

/** 프리미티브들을 하나로 합친다. 묶음은 [불투명, 유리, 화면] 차례다. m 을 주면 월드 좌표로 옮기고, only 를 주면 그것이 고른 재질만 묶음 없이 합친다. */
export function merge(g, parts, only) {
  const lists = [[], [], []];
  let nv = 0, ni = 0;
  for (const {prim, m, hung} of parts) {
    const s = g.surfaces[prim.material];
    if (only && !only(s)) continue;
    const pos = positions(g, prim.attributes.POSITION), idx = accessor(g, prim.indices), k = s.twice ? 2 : 1;
    lists[s.kind].push({prim, m, s, pos, idx, hung});
    nv += pos.length / 3 * k;
    ni += idx.length * k;
  }
  if (!ni) return null;
  const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4), L = new Uint8Array(nv * 4);
  const I = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni), q = new THREE.Vector3(), nm = new THREE.Matrix3(), geo = new THREE.BufferGeometry();
  let v = 0, i = 0;
  lists.forEach((list, kind) => {
    const from = i;
    for (const {prim, m, s, pos, idx, hung} of list) {
      const nor = accessor(g, prim.attributes.NORMAL), uv = 'TEXCOORD_0' in prim.attributes ? accessor(g, prim.attributes.TEXCOORD_0) : null;
      const unit = nor instanceof Float32Array ? 1 : 1 / 127;
      if (m) nm.getNormalMatrix(m);
      for (let side = 1; side > (s.twice ? -2 : 0); side -= 2) {
        for (let k = 0; k < idx.length; k += 3) {
          I[i + k] = v + idx[k];
          I[i + k + 1] = v + idx[k + (side > 0 ? 1 : 2)];
          I[i + k + 2] = v + idx[k + (side > 0 ? 2 : 1)];
        }
        i += idx.length;
        for (let k = 0; k < pos.length / 3; k++, v++) {
          q.fromArray(pos, k * 3);
          if (m) q.applyMatrix4(m);
          q.toArray(P, v * 3);
          q.set(nor[k * 3] * unit, nor[k * 3 + 1] * unit, nor[k * 3 + 2] * unit);
          if (m) q.applyMatrix3(nm).normalize();
          for (let j = 0; j < 3; j++) N[v * 4 + j] = Math.round(q.getComponent(j) * 127 * (s.leafy ? 1 : side));
          if (hung) N[v * 4 + 3] = 127;                     // 벽에 걸린 물건(재질의 HUNG)
          if (uv) { U[v * 2] = uv[k * 2]; U[v * 2 + 1] = uv[k * 2 + 1]; }
          for (let j = 0; j < 4; j++) { C[v * 4 + j] = s.v[j]; L[v * 4 + j] = s.v[4 + j]; }
        }
      }
    }
    if (!only && i > from) geo.addGroup(from, i - from, kind);
  });
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
  geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 4, true));
  geo.setAttribute('look', new THREE.BufferAttribute(L, 4, true));
  geo.setIndex(new THREE.BufferAttribute(I, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 노드를 훑어 [{node, m, up, above}] 로 편다. up 은 천장에 달린 것인지. */
function flatten(g) {
  const out = [], q = new THREE.Vector3(), r = new THREE.Quaternion(), s = new THREE.Vector3();
  const go = (i, parent, up, above) => {
    const n = g.json.nodes[i], m = new THREE.Matrix4();
    if (n.matrix) m.fromArray(n.matrix);
    else m.compose(q.fromArray(n.translation || [0, 0, 0]), r.fromArray(n.rotation || [0, 0, 0, 1]), s.fromArray(n.scale || [1, 1, 1]));
    m.premultiply(parent);
    const x = n.extras || {}, top = up || x.type === 'ceiling';
    if (n.mesh !== undefined) out.push({node: n, x, id: x.id || n.name, m, up: top, above, prims: g.json.meshes[n.mesh].primitives});
    for (const c of n.children || []) go(c, m, top, x.id || n.name);
  };
  for (const r0 of g.json.scenes[g.json.scene || 0].nodes) go(r0, new THREE.Matrix4(), false, null);
  return out;
}

/** 그림을 세 장으로 나눠 겹쳐 담는다: 나무나 바닥(layers), 재질의 결(grains: 밝기, 노멀 둘, 거칠기), 인쇄물과 잎(prints).
 *  sizes 는 [layers, grains, prints] 의 한 변. again() 은 그래픽 문맥을 되찾았을 때 인쇄물을 다시 올린다. */
async function pictures(g, renderer, [size, small, large]) {
  const names = (g.json.images || []).map(i => i.name.replace(/^tex-/, '')), gl = renderer.getContext();
  g.pages = names.filter(n => /^(print|cut)-/.test(n));
  g.layers = [...TEXTURES, ...names.filter(n => !TEXTURES.includes(n) && !g.pages.includes(n) && !n.startsWith('grain-'))];
  const open = k => {
    const im = g.json.images[k], v = g.json.bufferViews[im.bufferView];
    return createImageBitmap(new Blob([new Uint8Array(g.buf, g.at + (v.byteOffset || 0), v.byteLength)], {type: im.mimeType}), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  };
  const array = (data, size, count, color) => {
    const t = new THREE.DataArrayTexture(data, size, size, count);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = large > 1024 ? 8 : 4;
    t.needsUpdate = true;
    return t;
  };
  const draw = size => { const c = new OffscreenCanvas(size, size).getContext('2d', {willReadFrequently: true}); return b => { c.drawImage(b, 0, 0, size, size); b.close(); return c.getImageData(0, 0, size, size).data; }; };
  const color = new Uint8Array(size * size * 4 * g.layers.length).fill(255), grain = new Uint8Array(small * small * 4 * GRAINS.length).fill(128), big = draw(size), sheet = draw(small * 2);
  const prints = array(null, large, Math.max(1, g.pages.length), true);
  prints.source.dataReady = false;                                // 자리만 잡고 그림은 바로 올린다. 뚫린 곳의 색이 지워지지 않고 메모리도 덜 쓴다
  const page = async n => {
    const bmp = await open(names.indexOf(n));
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(prints).__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, g.pages.indexOf(n), Math.min(large, bmp.width), Math.min(large, bmp.height), 1, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    bmp.close();
  };
  const again = async () => {
    renderer.initTexture(prints);
    await Promise.all(g.pages.map(page));
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(prints).__webglTexture);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  };
  await Promise.all([again(), ...names.map(async (n, k) => {
    if (g.pages.includes(n)) return;
    const bmp = await open(k), kind = GRAINS.indexOf(n.slice(6));
    if (!n.startsWith('grain-')) color.set(big(bmp), size * size * 4 * g.layers.indexOf(n));
    else if (kind >= 0) {                                         // 회색 그림 한 장에 넷: 밝기 | 노멀 x / 노멀 y | 거칠기
      const a = sheet(bmp), w = small * 2, at = small * small * 4 * kind;
      for (let y = 0; y < small; y++) for (let x = 0; x < small; x++) {
        const i = (y * w + x) * 4, o = at + (y * small + x) * 4;
        grain[o] = a[i]; grain[o + 1] = a[i + small * 4]; grain[o + 2] = a[i + w * small * 4]; grain[o + 3] = a[i + (w + 1) * small * 4];
      }
    } else bmp.close();
  })]);
  const layers = array(color, size, g.layers.length, true), grains = array(grain, small, GRAINS.length, false);
  layers.wrapS = layers.wrapT = grains.wrapS = grains.wrapT = THREE.RepeatWrapping;
  return {layers, grains, prints, again};
}

// ---------- 구운 빛 ----------

function volume(data, [w, h, d]) {
  const t = new THREE.Data3DTexture(data, w, h, d * 6);
  t.format = THREE.RGBFormat;
  t.type = THREE.UnsignedInt5999Type;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 4;
  t.needsUpdate = true;
  return t;
}

/** 구운 빛이 없을 때 쓰는 공중의 빛. 등의 자리와 세기로 어림한다. */
function guessProbes(data) {
  const step = .3, blocks = [];
  let W = 0;
  for (const s of data.spaces) {
    const xs = s.polygon.map(p => p[0]), ys = s.polygon.map(p => p[1]);
    const lo = [Math.min(...xs) + .06, Math.min(...ys) + .06, .05], hi = [Math.max(...xs) - .06, Math.max(...ys) - .06, s.ceiling - .05];
    const n = lo.map((v, k) => Math.max(2, Math.round((hi[k] - v) / step) + 1));
    blocks.push({space: s.id, lo, hi, n, x: W});
    W += n[0];
  }
  const H = Math.max(...blocks.map(b => b.n[1])), D = Math.max(...blocks.map(b => b.n[2])), out = new Uint32Array(W * H * D * 6);
  const pack = c => {
    const top = Math.max(...c, 1e-9), e = Math.max(-16, Math.floor(Math.log2(top))) + 16, d = 2 ** (e - 24), m = c.map(v => Math.min(511, Math.floor(v / d + .5)));
    return ((e << 27) | (m[2] << 18) | (m[1] << 9) | m[0]) >>> 0;
  };
  const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  blocks.forEach(b => {
    const warm = data.windows.some(w => w.space === b.space) && b.space !== 'lobby' ? [1, .98, .97] : [1, .93, .78];
    const lamps = data.items.filter(i => i.space === b.space && i.lamp).map(i => [i.center[0], i.bottom, i.center[1]]);
    const area = (b.hi[0] - b.lo[0]) * (b.hi[1] - b.lo[1]), power = area * .55 / Math.max(1, lamps.length);
    for (let i = 0; i < b.n[0]; i++) for (let j = 0; j < b.n[1]; j++) for (let k = 0; k < b.n[2]; k++) {
      const at = (v, a) => b.lo[a] + (b.hi[a] - b.lo[a]) * v / (b.n[a] - 1), p = [at(i, 0), at(k, 2), at(j, 1)];
      dirs.forEach((n, f) => {
        let e = f === 2 ? .42 : f === 3 ? .5 : .47;
        for (const l of lamps) {
          const d = l.map((v, a) => v - p[a]), r = Math.max(.35, Math.hypot(...d)), c = (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / r;
          if (c > 0) e += power * c * Math.max(0, d[1] / r) / (r * r);
        }
        out[((f * D + k) * H + j) * W + b.x + i] = pack(warm.map(v => v * e));
      });
    }
  });
  return {tex: volume(out, [W, H, D]), blocks, size: [W, H, D]};
}

/** 구운 빛 파일들. 다른 파일과 함께 바로 받기 시작한다. */
async function loadLight(src, tick) {
  try {
    const [meta, shell, blob, probes] = await Promise.all([src.get('light/meta.json').then(b => JSON.parse(new TextDecoder().decode(b))), src.get('light/shell.glb', tick),
      src.get('light/light.jpg', tick).then(b => new Blob([b], {type: 'image/jpeg'})), src.get('light/probes.bin', tick)]);
    if (meta.signature !== src.manifest.light) throw new Error('구운 빛이 3D와 다른 판입니다(올리는 중에 파일이 섞였을 수 있습니다).');
    const map = new THREE.Texture(await createImageBitmap(blob, {colorSpaceConversion: 'none', imageOrientation: 'flipY'}));
    map.flipY = false;
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.generateMipmaps = false;
    map.needsUpdate = true;
    const s = openGlb(shell), parts = s.json.nodes.map(n => {
      const p = s.json.meshes[n.mesh].primitives[0], a = p.attributes, geo = new THREE.BufferGeometry(), [up, space, lit] = n.name.split('/');
      const put = (name, key, w, norm) => geo.setAttribute(name, new THREE.BufferAttribute(accessor(s, a[key]), w, norm));
      put('position', 'POSITION', 3), put('normal', 'NORMAL', 3, true), put('uv', 'TEXCOORD_0', 2), put('uv1', 'TEXCOORD_1', 2, true), put('color', 'COLOR_0', 4, true), put('look', '_MAT', 4, true);
      geo.setIndex(new THREE.BufferAttribute(accessor(s, p.indices), 1));
      geo.computeBoundingSphere();
      return {geo, up: up === 'roof', space, lit: lit === 'light'};
    });
    return {meta, map, parts, probes: {tex: volume(new Uint32Array(probes), meta.probes.size), blocks: meta.probes.blocks, size: meta.probes.size}};
  } catch (e) {
    console.warn('미리 구운 빛을 읽지 못해 어림한 빛으로 보여 줍니다.', e);
    return null;
  }
}

async function loadLook(src, tick) {
  try {
    const a = new Uint8Array(await src.get('light/look.bin', tick)), n = Math.round(Math.cbrt(a.length / 4));
    const t = new THREE.Data3DTexture(a, n, n, n);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  } catch { return null; }
}

/** 방마다 한 번에 그릴 수 있게 붙박이를 합친다. 구운 빛이 없을 때, 그리고 구운 벽에 들어 있지 않은 인쇄물에 쓴다. */
function shellFromPack(g, nodes, spaces, only) {
  const by = new Map();
  for (const n of nodes) {
    const key = `${n.up ? 'roof' : 'room'}/${spaces.has(n.x.space) ? n.x.space : 'out'}`;
    if (!by.has(key)) by.set(key, []);
    for (const prim of n.prims) by.get(key).push({prim, m: n.m});
  }
  return [...by].map(([key, parts]) => ({geo: merge(g, parts, only), up: key.startsWith('roof'), space: key.split('/')[1], lit: false})).filter(p => p.geo);
}

/** 첫 화면에 필요한 것: 좌표, 벽과 문, 그림, 빛, 그리고 first 에 적은 공간의 물건. onProgress 는 0~1. */
export async function loadCore(onProgress, {renderer, first = [], hd = false, pictureSizes}) {
  const src = await source(hd), spaceFile = id => src.spaces.find(s => s.id === id)?.file;
  const need = ['map.json', src.core, 'light/shell.glb', 'light/light.jpg', 'light/probes.bin', 'light/look.bin', ...first.map(spaceFile).filter(Boolean)].reduce((n, f) => n + src.size(f), 0) || 6e6;
  let come = 0;
  const tick = n => { come += n; onProgress?.(Math.min(.9, come / need * .9)); };
  const lightRaw = loadLight(src, tick);
  const early = new Map(first.filter(spaceFile).map(id => [id, src.get(spaceFile(id), tick)]));      // 첫 공간의 물건도 함께 받기 시작한다
  for (const p of early.values()) p.catch(() => {});
  const [json, buf, look] = await Promise.all([src.get('map.json', tick), src.get(src.core, tick), loadLook(src, tick)]);
  const data = JSON.parse(new TextDecoder().decode(json)), g = openGlb(buf);
  const [textures, light] = await Promise.all([pictures(g, renderer, pictureSizes), lightRaw]);
  g.surfaces = g.json.materials.map(m => surface(g, m));
  const shell = [], leaves = [];
  for (const n of flatten(g)) (n.x.type === 'door-leaf' ? leaves : shell).push(n);
  const rooms = new Set(data.spaces.map(s => s.id));
  onProgress?.(.92);
  return {src, data, g, look, textures, light, shell, leaves, items: new Map(data.items.map(i => [i.id, i])), early,
    still: light ? [...light.parts, ...shellFromPack(g, shell, rooms, s => s.print)] : shellFromPack(g, shell, rooms, s => s.kind === 0),
    probes: light?.probes || guessProbes(data)};
}

/** 한 공간의 물건들. [{...노드, item}] 과 그것을 읽을 glb 를 준다. */
export async function loadSpace(files, id) {
  const {src, g, items} = files, entry = src.spaces.find(s => s.id === id);
  if (!entry) return {g, things: []};
  const part = openGlb(await (files.early.get(id) ?? src.get(entry.file)));
  files.early.delete(id);
  part.layers = g.layers, part.pages = g.pages;
  part.surfaces = part.json.materials.map(m => surface(part, m));
  return {g: part, things: flatten(part).filter(n => items.has(n.id)).map(n => ({...n, item: items.get(n.id)}))};
}
