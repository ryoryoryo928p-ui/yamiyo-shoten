// ぐるぐるさん（店内）：透明人間。頭の段ボール、手袋、靴だけが見える
// 捕まると頭（段ボール）に詰め込まれ、店内のどこかへ運ばれる。運ばれている間は、ほかの怪異に干渉されない
// 案：運ばれる時間は約5秒。カゴの商品、鍵、持ち物はそのまま。予兆は段ボールがこすれる音と靴の足音
// 案：手袋は白い軍手、靴は黒い長靴。暗い所ではほとんど見えず、懐中電灯で見える。近づいてくる速さ秒速2m（12m以内）
import * as THREE from '../vendor/three.module.js';
import { $, STORE, W, D } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { toast } from './shop.js';
import { spatial, burst } from './sound.js';
import { bfsFrom, nextStep, stepTo, wander, randomFloor, chaseTick, resetChase, awayStep } from './grid.js';

const NOTICE = 12, SPEED = 2.0, WALK = 1.2, CATCH_R = 0.7, CARRY_SEC = 5;
const lam = c => new THREE.MeshLambertMaterial({ color: c });
const g = new THREE.Group();
const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), lam(0x8a6a44)); box.position.y = 1.62; g.add(box);
const tape = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.02, 0.08), lam(0xb59a6a)); tape.position.y = 1.83; g.add(tape);
const gloves = [-1, 1].map(s => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.06), lam(0xd8d4c8)); m.position.set(s * 0.3, 0.95, 0); g.add(m); return m; });
const shoes = [-1, 1].map(s => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.3, 0.26), lam(0x141414)); m.position.set(s * 0.12, 0.15, 0.03); g.add(m); return m; });
g.visible = false; scene.add(g);
const U = { on: false, x: 0, z: 0, dx: 1, dy: 0, tx: undefined, tz: undefined, t: 0, walk: 0, sndT: 0, stepT: 0 };
const dist = new Int16Array(W * D); let distFor = -1;

function placeGuru(on) {
  U.on = on; g.visible = false; if (!on) return;
  const d = bfsFrom(Math.floor(p.x), Math.floor(p.z), STORE);
  const c = randomFloor(STORE, (x, y) => d[x + y * W] >= 25);
  if (!c) { U.on = false; return; }
  Object.assign(U, { x: c[0] + .5, z: c[1] + .5, tx: undefined }); resetChase(U);
}
function carry() {
  // 段ボールの中：真っ暗、揺れる音。終わったら店内の離れたどこかで降ろされる
  G.state = 'carried'; U.t = 0; $('box').style.display = 'flex';
  if (document.pointerLockElement) document.exitPointerLock();
}
function drop() {
  const d = bfsFrom(Math.floor(p.x), Math.floor(p.z), STORE);
  const c = randomFloor(STORE, (x, y) => d[x + y * W] >= 15) || [Math.floor(p.x), Math.floor(p.z)];
  p.x = c[0] + .5; p.z = c[1] + .5;
  // ぐるぐるさんは、降ろした所から離れた所へ
  const c2 = randomFloor(STORE, (x, y) => Math.hypot(x - c[0], y - c[1]) > 12); if (c2) { U.x = c2[0] + .5; U.z = c2[1] + .5; U.tx = undefined; }
  G.state = 'play'; G.safeT = Math.max(G.safeT, 2); $('box').style.display = 'none';
  toast('……どこかで降ろされた');
}
function updateGuru(dt) {
  g.visible = U.on && G.state !== 'wait' && G.state !== 'carried';
  if (G.state === 'carried') {
    U.t += dt; U.sndT -= dt;
    if (U.sndT <= 0) { burst({ vol: 0.2, freq: 900 + Math.random() * 500, q: 0.8, dur: 0.12 }); U.sndT = 0.3 + Math.random() * 0.3; }
    if (U.t >= CARRY_SEC) drop();
    return;
  }
  if (!g.visible) return;
  if (G.state === 'play') {
    const d = Math.hypot(p.x - U.x, p.z - U.z), pcx = Math.floor(p.x), pcy = Math.floor(p.z);
    let moving = true;
    const givingUp = chaseTick(U, d < NOTICE && G.safeT <= 0, dt);   // 1分追いかけ続けたら、20秒は離れていく（その間は捕まえない）
    if (G.call && !(G.call.r && Math.hypot(U.x - G.call.x, U.z - G.call.z) > G.call.r)) {   // 店内放送（js/rooms.js）の間は、呼ばれた売り場へ行く（r があれば、その範囲にいるときだけ。ちかちかさん）
      const cx = Math.floor(G.call.x), cy = Math.floor(G.call.z);
      if (distFor !== cx + cy * W) { bfsFrom(cx, cy, STORE, dist); distFor = cx + cy * W; }
      const s = nextStep(dist, U.x, U.z); if (s) stepTo(U, s[0], s[1], SPEED, dt); else moving = false; U.tx = undefined;
      if (d < CATCH_R && G.safeT <= 0) { carry(); return; }
    }
    else if (givingUp) {
      if (distFor !== pcx + pcy * W) { bfsFrom(pcx, pcy, STORE, dist); distFor = pcx + pcy * W; }
      const s = awayStep(dist, U.x, U.z, STORE); if (s) stepTo(U, s[0], s[1], SPEED, dt); else moving = false; U.tx = undefined;
    }
    else if (d < NOTICE && G.safeT <= 0) {
      if (distFor !== pcx + pcy * W) { bfsFrom(pcx, pcy, STORE, dist); distFor = pcx + pcy * W; }
      const s = nextStep(dist, U.x, U.z);
      if (s) stepTo(U, s[0], s[1], SPEED, dt); else if (dist[Math.floor(U.x) + Math.floor(U.z) * W] === 0) stepTo(U, p.x, p.z, SPEED, dt); else moving = false;
      U.tx = undefined;
      if (d < CATCH_R) { carry(); return; }
    } else wander(U, STORE, WALK, dt, 0.3);
    // 予兆：段ボールがこすれる音と、靴の足音（近いほど大きい）
    U.sndT -= dt; if (U.sndT <= 0) { const s = spatial(U.x, U.z, 12); burst({ vol: 0.14 * s.vol, pan: s.pan, freq: 1100, q: 0.9, dur: 0.1 }); U.sndT = 0.5 + Math.random() * 0.6; }
    U.stepT -= dt; if (moving && U.stepT <= 0) { const s = spatial(U.x, U.z, 12); burst({ vol: 0.22 * s.vol, pan: s.pan, freq: 180, q: 0.7, dur: 0.08, type: 'lowpass' }); U.stepT = 0.42; }
    U.walk += dt * (moving ? 8 : 0);
  }
  g.position.set(U.x, 0, U.z); g.rotation.y = Math.atan2(p.x - U.x, p.z - U.z);
  shoes[0].position.z = 0.03 + Math.sin(U.walk) * 0.12; shoes[1].position.z = 0.03 - Math.sin(U.walk) * 0.12;
  gloves[0].position.z = -Math.sin(U.walk) * 0.1; gloves[1].position.z = Math.sin(U.walk) * 0.1;
}
function hideGuru() { g.visible = false; if (G.state === 'carried') drop(); }
export { U as guru, placeGuru, updateGuru, hideGuru };
