// ぺたぺたさん（店内）：床にうつぶせで這い、手のひらの跡だけを残して移動する。追いかけてはこない
// - 通ったあとに、濡れた手形が1.2mおきに点々とつく。手形は40秒残って、最後の10秒で薄くなって消える
// - 手形をたどると本体に着く。手形を踏むと、3秒のあいだ歩く速さが0.7倍（続けて踏んでも重ならず、3秒が延びるだけ）
// - 本体に触れると体力-1。そのあとは、しばらく当たらず、離れた所へ這っていく
import * as THREE from '../vendor/three.module.js';
import { STORE, W } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { hurt } from './shop.js';
import { artTex } from './art.js';
import { spatial, burst } from './sound.js';
import { bfsFrom, nextStep, stepTo, wander, randomFloor, GIVEUP_SEC } from './grid.js';

const SPEED = 0.8, PRINT_GAP = 1.2, PRINT_SEC = 40, FADE_SEC = 10, HEAVY_SEC = 3, STEP_R = 0.35, HIT_R = 0.7, DAMAGE = 1, MAXP = 40;
// 仮のドット絵：うつぶせの白い人影（上から見た形。頭が前、両手を前に伸ばす）（10×20）
const BODY = [
  '.h......h.', '.hh....hh.', '..h....h..', '..a.hh.a..', '..a.hhh.a.', '..aahhhaa.', '...wwwww..', '..wwwwwww.', '..wwwwwww.', '..wwwwwww.',
  '..wwwwwww.', '...wwwww..', '...wwwww..', '...ww.ww..', '...ww.ww..', '...ww.ww..', '...ww.ww..', '...ww.ww..', '...ss.ss..', '..........'];
const bodyTex = artTex(BODY, { h: '#d8d2c8', a: '#cfc8bc', w: '#bfbab0', s: '#9a948a' });
const body = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.4), new THREE.MeshLambertMaterial({ map: bodyTex, emissiveMap: bodyTex, emissive: 0xffffff, emissiveIntensity: 0.12, transparent: true, alphaTest: 0.5 }));
body.rotation.x = -Math.PI / 2; body.rotation.order = 'YXZ'; body.visible = false; scene.add(body);
// 手形（8×9）：濡れて黒っぽい手のひら
const HAND = ['.f.f.f..', '.f.f.f..', '.f.f.f.t', '.ffffftt', '.fffffft', '.ffffff.', '.ffffff.', '..ffff..', '..ffff..'];
const handTex = artTex(HAND, { f: '#1d2226', t: '#1d2226' });
const handGeo = new THREE.PlaneGeometry(0.2, 0.22);
const prints = Array.from({ length: MAXP }, () => {
  const m = new THREE.Mesh(handGeo, new THREE.MeshLambertMaterial({ map: handTex, transparent: true, depthWrite: false, opacity: 0 }));
  m.rotation.order = 'YXZ'; m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return { m, t: -1, x: 0, z: 0 };
});
let pi = 0;
const S = { on: false, x: 0, z: 0, tx: undefined, tz: undefined, dx: 1, dy: 0, gap: 0, side: 1, yaw: 0, cool: 0, leave: null, sndT: 0 };

function placePeta(on) {
  S.on = on; body.visible = false; for (const q of prints) { q.t = -1; q.m.visible = false; } G.heavyT = 0;
  if (!on) return;
  const d = bfsFrom(Math.floor(p.x), Math.floor(p.z), STORE);
  const c = randomFloor(STORE, (x, y) => d[x + y * W] >= 25);
  if (!c) { S.on = false; return; }
  Object.assign(S, { x: c[0] + .5, z: c[1] + .5, tx: undefined, gap: 0, cool: 0, leave: null });
}
function drop() {
  const q = prints[pi]; pi = (pi + 1) % MAXP;
  const ox = Math.cos(S.yaw) * 0.14 * S.side, oz = -Math.sin(S.yaw) * 0.14 * S.side; S.side = -S.side;
  q.x = S.x + ox; q.z = S.z + oz; q.t = 0; q.m.visible = true; q.m.position.set(q.x, 0.012, q.z); q.m.rotation.y = S.yaw + Math.PI;
  const s = spatial(S.x, S.z, 10); burst({ vol: 0.16 * s.vol, pan: s.pan, freq: 700, q: 1, dur: 0.08, type: 'lowpass' });   // ぺた
}
function updatePeta(dt) {
  if (!S.on) { body.visible = false; return; }
  body.visible = G.state !== 'wait';
  const play = G.state === 'play';
  // 手形：薄くなって消える。踏んだら足が重くなる
  for (const q of prints) {
    if (q.t < 0) continue;
    if (play) q.t += dt;
    if (q.t >= PRINT_SEC) { q.t = -1; q.m.visible = false; continue; }
    q.m.visible = G.state !== 'wait';
    q.m.material.opacity = 0.85 * Math.min(1, (PRINT_SEC - q.t) / FADE_SEC);
    if (play && Math.hypot(p.x - q.x, p.z - q.z) < STEP_R) G.heavyT = HEAVY_SEC;
  }
  if (play) {
    const x0 = S.x, z0 = S.z;
    S.cool = Math.max(0, S.cool - dt);
    if (S.leave) {                                    // 触れたあとは、離れた所へ這っていく
      const s = nextStep(S.leave, S.x, S.z);
      if (s) stepTo(S, s[0], s[1], SPEED * 1.5, dt); else S.leave = null;
    } else wander(S, STORE, SPEED, dt, 0.35);
    const mv = Math.hypot(S.x - x0, S.z - z0);
    if (mv > 1e-4) S.yaw = Math.atan2(S.x - x0, S.z - z0);
    S.gap += mv; if (S.gap >= PRINT_GAP) { S.gap = 0; drop(); }
    if (S.cool <= 0 && Math.hypot(p.x - S.x, p.z - S.z) < HIT_R && hurt(DAMAGE, 'ぺたぺたさんに触れてしまった')) {
      S.cool = GIVEUP_SEC;
      const pd = bfsFrom(Math.floor(p.x), Math.floor(p.z), STORE), c = randomFloor(STORE, (x, y) => pd[x + y * W] >= 15);
      S.leave = c ? bfsFrom(c[0], c[1], STORE) : null;
    }
  }
  body.position.set(S.x, 0.03, S.z); body.rotation.y = S.yaw + Math.PI;
}
function hidePeta() { body.visible = false; for (const q of prints) q.m.visible = false; }
export { S as peta, prints as petaPrints, placePeta, updatePeta, hidePeta };
