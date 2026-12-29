// 롤러코스터가 드리우는 그림자와 밤의 빛. 셈은 coast.js 의 LAMPS, 여기는 그림자 그림을 그리고 값을 채운다.
// 겹(layer): 0 학원, 1 레일과 기둥, 2 열차와 탄 사람, 3 그림자를 드리우지 않는 것(미리 보기, 표시, 하늘, 뚜껑), 4 밤에만 나오는 것(그림자를 드리운다)
import * as THREE from 'three';
import { DOTS } from './coast.js';

export const SIZES = { low: { rail: 1024, train: 512, spot: 512, taps: 6 }, mid: { rail: 2048, train: 768, spot: 1024, taps: 10 }, high: { rail: 3072, train: 1024, spot: 1536, taps: 16 } };
const SUN = new THREE.Vector3(.16, 1, .11).normalize();     // 천장등이 비추는 쪽. 거의 바로 위라 그림자가 레일 아래에 진다

const target = (size, compare) => {
  const t = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const d = t.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  if (compare) { d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; } else d.minFilter = d.magFilter = THREE.NearestFilter;
  return t;
};

export class Lamps {
  constructor(renderer, scene, shade, plan, tier) {
    const S = SIZES[tier] ?? SIZES.mid, u = shade.uniforms, zero = () => Array.from({ length: DOTS }, () => new THREE.Vector4());
    Object.assign(this, { renderer, scene, u, plan, rail: target(S.rail), train: target(S.train), spot: target(S.spot, true), dirty: true, on: 1, dots: zero(), cols: zero() });
    this.sunA = new THREE.OrthographicCamera(); this.sunB = new THREE.OrthographicCamera(); this.eye = new THREE.PerspectiveCamera(64, 1, .05, 12);
    this.sunA.layers.set(1); this.sunB.layers.set(2); this.eye.layers.set(0); this.eye.layers.enable(1); this.eye.layers.enable(4);
    this.deep = new THREE.RawShaderMaterial({ name: 'deep', glslVersion: THREE.GLSL3, side: THREE.DoubleSide, colorWrite: false, uniforms: { prints: u.prints },
      vertexShader: 'precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; in vec2 uv; in vec4 look; out vec2 vUv; flat out float vPage; void main() { vUv = uv; vPage = look.w * 255.; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }',
      fragmentShader: 'precision highp float; precision highp sampler2DArray; uniform sampler2DArray prints; in vec2 vUv; flat in float vPage; layout(location = 0) out vec4 o; void main() { if (vPage > 31.5 && vPage < 63.5 && texture(prints, vec3(vUv, vPage - 32.)).a < .4) discard; o = vec4(1.); }' });
    Object.assign(u, {
      night: { value: 0 }, dimCol: { value: new THREE.Vector3(.02, .03, .06) }, roomOn: { value: plan.names.map(() => 0) }, groupOfZone: { value: plan.group.map(Number) },
      sunA: { value: this.rail.depthTexture }, sunB: { value: this.train.depthTexture }, sunMatA: { value: new THREE.Matrix4() }, sunMatB: { value: new THREE.Matrix4() }, sunSizeA: { value: new THREE.Vector3(1, 1, 1) }, sunSizeB: { value: new THREE.Vector3(1, 1, 1) }, sunDir: { value: SUN }, sunOn: { value: 0 },
      spotPos: { value: new THREE.Vector3(0, -9, 0) }, spotDir: { value: new THREE.Vector3(1, 0, 0) }, spotCol: { value: new THREE.Vector3() }, spotCone: { value: new THREE.Vector2(.94, .85) }, spotMat: { value: new THREE.Matrix4() }, spotMap: { value: this.spot.depthTexture },
      dotPos: { value: this.dots }, dotCol: { value: this.cols },
    });
    this.again();
  }
  /** 그림자 그림을 비워 둔다. 한 번도 그리지 않은 깊이 그림을 셰이더가 읽으면 오류가 난다. 그래픽 문맥을 되찾았을 때도 부른다. */
  again() { for (const t of [this.rail, this.train, this.spot]) { this.renderer.setRenderTarget(t); this.renderer.clear(); } this.renderer.setRenderTarget(null); this.dirty = true; }
  /** 상자를 꽉 채우는 해의 눈. 상자는 [왼쪽 아래, 오른쪽 위] */
  frame(cam, box, mat, size, pad) {
    const r = new THREE.Vector3(1, 0, 0).addScaledVector(SUN, -SUN.x).normalize(), f = new THREE.Vector3().crossVectors(r, SUN), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], p = new THREE.Vector3();
    for (let i = 0; i < 8; i++) { p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z); [r, f, SUN].forEach((a, k) => { const v = p.dot(a); lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); }
    const w = hi[0] - lo[0] + pad * 2, h = hi[1] - lo[1] + pad * 2, deep = hi[2] - lo[2] + .4, c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    cam.position.set(0, 0, 0).addScaledVector(r, c[0]).addScaledVector(f, c[1]).addScaledVector(SUN, hi[2] + .2);
    cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, f.clone().negate(), SUN));
    Object.assign(cam, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, near: 0, far: deep });
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    mat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); size.value.set(w, h, deep);
  }
  shoot(cam, to) {
    const { renderer, scene } = this, auto = renderer.autoClear;
    renderer.autoClear = true; scene.overrideMaterial = this.deep;
    renderer.setRenderTarget(to); renderer.render(scene, cam);
    scene.overrideMaterial = null; renderer.autoClear = auto;
  }
  /** 매 장면 부른다. box: 레일이 든 상자(레일이 바뀌면 dirty 를 켠다), cars: 열차 칸들의 자리 */
  update({ box, cars }) {
    const u = this.u, sun = this.on * (1 - u.night.value);
    u.sunOn.value = sun;
    if (sun > .01) {
      if (this.dirty && box && !box.isEmpty()) { const b = box.clone(); b.min.y = 0; this.frame(this.sunA, b, u.sunMatA, u.sunSizeA, .3); this.shoot(this.sunA, this.rail); this.dirty = false; }
      if (cars?.length) {
        const b = new THREE.Box3(); for (const c of cars) b.expandByPoint(c);
        b.expandByScalar(.26); b.min.y = Math.max(0, b.min.y - 4); this.frame(this.sunB, b, u.sunMatB, u.sunSizeB, .1); this.shoot(this.sunB, this.train); this.had = true;
      } else if (this.had !== false) { u.sunSizeB.value.set(1, 1, 1); u.sunMatB.value.makeTranslation(0, 0, 99); this.had = false; }
    }
    if (u.night.value > .001 && u.spotCol.value.x > 0) {
      const e = this.eye, d = u.spotDir.value;
      e.fov = Math.acos(u.spotCone.value.y) * 360 / Math.PI + 3; e.position.copy(u.spotPos.value); e.up.set(0, 1, 0); if (Math.abs(d.y) > .95) e.up.set(1, 0, 0);
      e.lookAt(e.position.x + d.x, e.position.y + d.y, e.position.z + d.z); e.updateProjectionMatrix(); e.updateMatrixWorld(true);
      u.spotMat.value.multiplyMatrices(e.projectionMatrix, e.matrixWorldInverse);
      this.shoot(e, this.spot);
    }
  }
  /** 작은 빛 i. 거리 0 이면 끈다. zone 을 주면 그 방 묶음에만 닿는다. */
  dot(i, at, reach, color, zone = -1) { if (!at || !reach) { this.dots[i].w = 0; return; } this.dots[i].set(...at, reach); this.cols[i].set(...color, zone < 0 ? -1 : this.plan.group[zone]); }
}
