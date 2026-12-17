// ぴとぴとさん（バックヤード）：天井や配管に張りついている。2体。自分ではダメージを与えない
// - 真下（0.8m以内）を通ると水滴が落ちて、その音で居場所がばれる（同じ個体は3秒に1回まで）
// - 音につられて、近くの怪異（カサカサさん、どろどろさん）が10秒の間、水滴の落ちた場所へ集まる
// - 音が届く範囲：忍び足（C キー／スマホは「忍」ボタン）4m、ふつうに歩く10m、走る16m（立ち止まっていても4m）
import * as THREE from '../vendor/three.module.js';
import { H, BACK, W } from './map.js';
import { scene, camera } from './scene.js';
import { G, p } from './state.js';
import { artTex } from './art.js';
import { audio, out, spatial } from './sound.js';
import { randomFloor, setLure } from './grid.js';

const COUNT = 2, UNDER_R = 0.8, COOL = 3, LURE_SEC = 10, CEIL = H - 0.1;
const RANGE = { still: 4, sneak: 4, walk: 10, run: 16 };
// 仮のドット絵（12×8）：天井に張りつく、青白いぶよぶよ
const C = { b: '#7f9aa6', B: '#5b737e', e: '#101418', w: '#d8eef4' };
const ART = ['...bbbbbb...', '.bbbbbbbbbb.', 'bbBbbbbbbBbb', 'bbbeebbeebbb', 'bbbbbbbbbbbb', '.bbBbbbbBbb.', '..bb.bb.bb..', '...w..w..w..'];
const tex = artTex(ART, C);
const P = [];
for (let i = 0; i < COUNT; i++) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.15, transparent: true, alphaTest: 0.5 }));
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), new THREE.MeshBasicMaterial({ color: 0xbfe4ee }));
  m.visible = drop.visible = false; scene.add(m); scene.add(drop);
  P.push({ mesh: m, drop, x: 0, z: 0, cool: 0, dy: -1 });
}
function placePito(on) {
  for (const o of P) { o.mesh.visible = o.drop.visible = false; o.on = false; }
  if (!on) return;
  const used = [];
  for (const o of P) {
    const c = randomFloor(BACK, (x, y) => Math.hypot(x - 2, y - 17) > 8 && used.every(u => Math.hypot(u[0] - x, u[1] - y) > 10));
    if (!c) continue; used.push(c);
    Object.assign(o, { on: true, x: c[0] + .5, z: c[1] + .5, cool: 0, dy: -1 });
  }
}
// ぽちゃん（水滴の音）
function plip(x, z) {
  const a = audio(); if (!a || a.state !== 'running') return;
  const s = spatial(x, z, 18), t = a.currentTime, o = a.createOscillator(), g = a.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(1800, t); o.frequency.exponentialRampToValueAtTime(600, t + 0.09);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 + 0.2 * s.vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  const pn = a.createStereoPanner ? a.createStereoPanner() : null; if (pn) pn.pan.value = s.pan;
  o.connect(g); (pn ? g.connect(pn) : g).connect(out()); o.start(t); o.stop(t + 0.2);
}
function updatePito(dt) {
  const show = G.state !== 'wait';
  for (const o of P) {
    o.mesh.visible = o.on && show; if (!o.mesh.visible) { o.drop.visible = false; continue; }
    if (G.state === 'play') {
      o.cool = Math.max(0, o.cool - dt);
      if (o.cool <= 0 && Math.hypot(p.x - o.x, p.z - o.z) < UNDER_R) {
        o.cool = COOL; o.dy = CEIL;   // 水滴が落ちはじめる
        setLure(o.x, o.z, RANGE[G.moveMode] || 10, LURE_SEC);
      }
    }
    if (o.dy > 0) {
      o.dy -= dt * 7; o.drop.visible = true; o.drop.position.set(o.x, Math.max(0.02, o.dy), o.z);
      if (o.dy <= 0) { o.dy = -1; o.drop.visible = false; plip(o.x, o.z); }
    }
    o.mesh.position.set(o.x, CEIL, o.z); o.mesh.lookAt(camera.position);
  }
}
function hidePito() { for (const o of P) { o.mesh.visible = o.drop.visible = false; } }
export { P as pitos, placePito, updatePito, hidePito };
