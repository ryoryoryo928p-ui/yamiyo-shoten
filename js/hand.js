// 右手：懐中電灯を持ったローポリの手。画面の右下に、別の小さなシーンとして重ねて描く（壁にめりこまない）
// 色数を少なく（トゥーンの2段の陰）して、粗いドットで描くと、怪異のドット絵と見た目がそろう
import * as THREE from '../vendor/three.module.js';
import { renderer } from './scene.js';
import { flash } from './lights.js';
import { G, p } from './state.js';

const PIXEL = 3;              // 何ピクセルを1ドットにするか（1でなめらか）
const SKIN = 0xd2a68a, SKIN_D = 0xa57a64, SLEEVE = 0x3a4566, CUFF = 0x262c42, BODY = 0xb8962e, BODY_D = 0x1c1c22, RING = 0x9aa0aa, LENS = 0xfff2cc;

const hScene = new THREE.Scene();
const hCam = new THREE.PerspectiveCamera(50, 1, 0.01, 5);
hScene.add(hCam);
// 陰は2段だけ（トゥーン）
const grad = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 255, 255, 255, 255]), 2, 1, THREE.RGBAFormat);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const mat = c => new THREE.MeshToonMaterial({ color: c, gradientMap: grad, flatShading: true });
const mSkin = mat(SKIN), mSkinD = mat(SKIN_D), mSleeve = mat(SLEEVE), mCuff = mat(CUFF), mBody = mat(BODY), mBodyD = mat(BODY_D), mRing = mat(RING);
const mLens = new THREE.MeshBasicMaterial({ color: LENS });

const rig = new THREE.Group();   // 手と懐中電灯（懐中電灯の向き＝-z）
hCam.add(rig);
function box(m, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); rig.add(o); return o;
}
function cyl(m, r1, r2, len, seg, x, y, z) {
  const g = new THREE.CylinderGeometry(r1, r2, len, seg); g.rotateX(Math.PI / 2);   // 長さの向きを z に
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); rig.add(o); return o;
}
// 懐中電灯：胴（8角）、頭（広がる）、銀の輪、レンズ
const R = 0.021;
cyl(mBody, R, R, 0.17, 8, 0, 0, 0.0);
cyl(mBodyD, 0.034, R, 0.05, 8, 0, 0, -0.11);
cyl(mRing, 0.036, 0.036, 0.012, 8, 0, 0, -0.138);
const lens = cyl(mLens, 0.03, 0.03, 0.004, 8, 0, 0, -0.145);
cyl(mRing, R + 0.002, R + 0.002, 0.008, 8, 0, 0, 0.083);     // おしりの輪
box(mRing, 0.012, 0.008, 0.02, 0, R + 0.002, -0.06);          // スイッチ
// 手：手の甲は右上、指は下から左へ回りこんで握る、親指は上に乗せる
box(mSkin, 0.032, 0.058, 0.07, 0.031, -0.002, 0.012, 0, 0, 0.3);           // 手の甲（右がわ）
box(mSkinD, 0.024, 0.022, 0.072, 0.024, -0.029, 0.012, 0, 0, 0.9);        // 指のつけね（下）
for (let i = 0; i < 4; i++) {                                           // 指4本：下→左に巻く（ひとさし指が前）
  const z = -0.02 + i * 0.019, s = i === 3 ? 0.85 : 1;
  box(i % 2 ? mSkinD : mSkin, 0.03 * s, 0.017, 0.017 * s, 0.002, -0.031, z);
  box(i % 2 ? mSkinD : mSkin, 0.016, 0.022 * s, 0.016 * s, -0.024, -0.016, z, 0, 0, 0.5);
}
box(mSkin, 0.02, 0.018, 0.034, 0.006, 0.024, -0.022, 0, 0.2, -0.6);    // 親指（上から少し巻く）
box(mSkinD, 0.016, 0.016, 0.02, 0.022, 0.02, 0.0, 0, 0, -0.3);          // 親指のつけね
// 手首と袖（6角）：うしろの右下へのびる
const arm = new THREE.Group(); rig.add(arm);
arm.position.set(0.032, -0.01, 0.06); arm.rotation.set(0.55, 0.55, 0);
const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.06, 6).rotateX(Math.PI / 2), mSkin); wrist.position.z = 0.03; arm.add(wrist);
const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.025, 6).rotateX(Math.PI / 2), mCuff); cuff.position.z = 0.07; arm.add(cuff);
const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.3, 6).rotateX(Math.PI / 2), mSleeve); sleeve.position.z = 0.23; arm.add(sleeve);

// 点いているときの、頭のまわりのぼんやりした光
const gc = document.createElement('canvas'); gc.width = gc.height = 32;
{ const c = gc.getContext('2d'), g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff6d8'); g.addColorStop(0.35, '#ffe9a066'); g.addColorStop(1, '#ffe9a000'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); }
const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
glow.scale.setScalar(0.11); glow.position.set(0, 0, -0.15); rig.add(glow);
// 明かり：全体（場所の明るさに合わせる）＋左上から少し＋レンズのもれ光（指が少し照らされる）
const amb = new THREE.AmbientLight(0xaab0d0, 1);
const key = new THREE.DirectionalLight(0xdbe4ff, 0.6); key.position.set(-1, 1.5, 0.5);
const spill = new THREE.PointLight(0xfff2cc, 0.5, 0.3, 0); spill.position.set(-0.01, 0.01, -0.14);
hScene.add(amb, key); rig.add(spill);

// 粗いドットで描くための小さい画面
const rt = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
rt.texture.colorSpace = THREE.SRGBColorSpace;
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: rt.texture, transparent: true, depthTest: false, depthWrite: false }));
const qScene = new THREE.Scene(), qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qScene.add(quad);

// 置き場所（カメラから見て）と揺れ
const BASE = new THREE.Vector3(0.13, -0.105, -0.3);
rig.scale.setScalar(0.7);
const st = { yaw: 0, pitch: 0, lagX: 0, lagY: 0, drop: 0, shake: 0, hp: null, bat: null, swapN: 0, swapT: 0, deadT: 0 };
const SWAP_SEC = 0.6, DEAD_SEC = 0.8;   // 電池を替えるとき手が下がって戻る秒、電池切れで懐中電灯を振る秒
function resizeHand(w, h) {
  hCam.aspect = w / h; hCam.updateProjectionMatrix();   // 手は視野を狭く（50度）して、ゆがみを少なくする
  rt.setSize(Math.max(1, Math.round(w / PIXEL)), Math.max(1, Math.round(h / PIXEL)));
}
// 毎コマ：ゲームの画面を描いたあとに呼ぶ。moving：0〜1（歩いているか）、run：走っているか、amb：いまの全体の明るさ
function renderHand(dt, moving, run, ambI) {
  if (G.state === 'wait') { st.hp = st.bat = null; return; }
  // 見回すと、手が少し遅れてついてくる
  const dy = p.yaw - st.yaw, dp = p.pitch - st.pitch; st.yaw = p.yaw; st.pitch = p.pitch;
  st.lagX += (Math.max(-0.08, Math.min(0.08, dy)) * 0.6 - st.lagX) * Math.min(1, dt * 10);
  st.lagY += (Math.max(-0.08, Math.min(0.08, dp)) * 0.6 - st.lagY) * Math.min(1, dt * 10);
  // 懐中電灯を消すと、手を少し下げる
  st.drop += ((G.flashOn ? 0 : 1) - st.drop) * Math.min(1, dt * 6);
  // 体力が減ったら、手がびくっとする
  if (st.hp !== null && G.hp < st.hp) st.shake = 0.35; st.hp = G.hp;
  st.shake = Math.max(0, st.shake - dt);
  // 電池を替えた→手を一度下げて戻す。電池が切れた→懐中電灯を2回振る
  if ((G.swapN || 0) !== st.swapN) { st.swapN = G.swapN || 0; st.swapT = SWAP_SEC; }
  if (st.bat !== null && st.bat > 0 && G.battery <= 0) st.deadT = DEAD_SEC;
  st.bat = G.battery;
  st.swapT = Math.max(0, st.swapT - dt); st.deadT = Math.max(0, st.deadT - dt);
  const swap = st.swapT > 0 ? Math.sin(Math.PI * (1 - st.swapT / SWAP_SEC)) : 0;
  const dead = st.deadT > 0 ? Math.sin((1 - st.deadT / DEAD_SEC) * Math.PI * 4) * (st.deadT / DEAD_SEC) : 0;
  const a = (run ? 1.7 : 1) * moving, b = p.bob, sh = st.shake > 0 ? st.shake * 0.04 : 0;
  rig.position.set(
    BASE.x + Math.cos(b) * 0.007 * a + st.lagX * 0.25 + (Math.random() - 0.5) * sh,
    BASE.y - Math.abs(Math.sin(b)) * 0.008 * a - st.drop * 0.04 - swap * 0.07 - st.lagY * 0.15 + (Math.random() - 0.5) * sh,
    BASE.z);
  rig.rotation.set(0.06 - st.drop * 0.35 - swap * 0.5 + st.lagY * 0.8 + dead * 0.15, 0.03 + st.lagX * 1.2, -0.05 + Math.cos(b) * 0.02 * a + dead * 0.35);
  // レンズ：懐中電灯の光と同じだけ光る（電池が少ないとちらつく）
  const k = G.flashOn ? Math.min(1, flash.intensity / 2.2) : 0;
  mLens.color.setHex(LENS).multiplyScalar(0.12 + 0.88 * k);
  spill.intensity = 0.5 * k; glow.material.opacity = 0.75 * k;
  amb.intensity = 0.1 + ambI * 1.3; key.intensity = 0.05 + ambI * 1.0;
  renderer.autoClear = false;
  if (PIXEL > 1) {
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(hScene, hCam);
    renderer.setRenderTarget(null); renderer.render(qScene, qCam);
  } else { renderer.clearDepth(); renderer.render(hScene, hCam); }
  renderer.autoClear = true;
}
export { renderHand, resizeHand, rig as handRig };
