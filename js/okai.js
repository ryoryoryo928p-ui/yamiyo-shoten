// おかいけいさん（店内、サービスカウンター付近）：会計の列に並んでいる、顔のない店員
// - 会計が済むまでの間、床をたどって秒速0.4mでプレイヤーへ近づく（待たされている）
// - プレイヤーが6m以内で足を止めている間は、止まる。動き出すと、また近づく
// - ぶつかったら体力-1で、列の場所へ戻る。会計が済んだら、列でおじぎをして、もう動かない
import * as THREE from '../vendor/three.module.js';
import { STORE, W, D, LOCKS, tileAt, regionAt, isSolid } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { hurt } from './shop.js';
import { artTex } from './art.js';
import { spatial, burst } from './sound.js';
import { bfsFrom, nextStep, stepTo, chaseTick, resetChase } from './grid.js';

const SPEED = 0.4, STOP_R = 6, HIT_R = 0.7, DAMAGE = 1;
// 仮のドット絵（10×18）：顔のない店員（のっぺりした顔、赤いエプロン、名札）
const C = { h: '#2a2220', s: '#e2d3c4', S: '#cdbcae', w: '#efefe8', r: '#a8323a', n: '#f0e6a0', k: '#222226' };
const ART = [
  '...hhhh...', '..hhhhhh..', '.hssssssh.', '.hssssssh.', '.hssssssh.', '.hsSSSSsh.', '..ssssss..',
  '..wwwwww..', '.wrrrrrrw.', '.wrnrrrrw.', '.wrrrrrrw.', 's.rrrrrr.s', 's.rrrrrr.s', '..rrrrrr..', '..kk..kk..', '..kk..kk..', '..kk..kk..', '.kkk..kkk.'];
const tex = artTex(ART, C);
const mat = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.15, transparent: true, alphaTest: 0.5 });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.65), mat);
mesh.visible = false; scene.add(mesh);
const O = { on: false, state: 'wait', x: 0, z: 0, hx: 0, hz: 0, still: 0, bow: 0, sndT: 0 };
const dist = new Int16Array(W * D), home = new Int16Array(W * D); let distFor = -1;

// 列の場所：サービスカウンターの扉の近くの、店内の床
function queueCell() {
  const [cx, cy] = LOCKS.counter.cells[0] || [46, 28];
  let best = null, bd = 1e9;
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    if (tileAt(x, y) !== '_' || regionAt(x, y) !== STORE || isSolid(x, y)) continue;
    const d = Math.hypot(x - (cx - 1.5), y - cy); if (d < bd) { bd = d; best = [x, y]; }
  }
  return best;
}
function placeOkai(on) {
  O.on = on; mesh.visible = false; if (!on) return;
  const c = queueCell(); if (!c) { O.on = false; return; }
  Object.assign(O, { state: 'wait', x: c[0] + .5, z: c[1] + .5, hx: c[0] + .5, hz: c[1] + .5, still: 0, bow: 0 }); resetChase(O);
  bfsFrom(c[0], c[1], STORE, home);
}
function updateOkai(dt) {
  mesh.visible = O.on && G.state !== 'wait'; if (!mesh.visible) return;
  let bow = 0;
  if (G.state === 'play') {
    const d = Math.hypot(p.x - O.x, p.z - O.z), pcx = Math.floor(p.x), pcy = Math.floor(p.z);
    if (G.paid && O.state !== 'done' && O.state !== 'home') O.state = 'home';
    if (O.state === 'wait') {
      // 足を止めている（ほぼ動いていない）か
      O.still = G.moveMode === 'still' ? O.still + dt : 0;
      const stopped = d < STOP_R && O.still > 0.3;
      const giving = chaseTick(O, !stopped && regionAt(pcx, pcy) === STORE, dt);
      if (giving) { const s = nextStep(home, O.x, O.z); if (s) stepTo(O, s[0], s[1], SPEED * 2, dt); }
      else if (!stopped && regionAt(pcx, pcy) === STORE) {
        if (distFor !== pcx + pcy * W) { bfsFrom(pcx, pcy, STORE, dist); distFor = pcx + pcy * W; }
        const s = nextStep(dist, O.x, O.z);
        if (s) stepTo(O, s[0], s[1], SPEED, dt); else if (dist[Math.floor(O.x) + Math.floor(O.z) * W] === 0) stepTo(O, p.x, p.z, SPEED, dt);
        // ずっ……ずっ……（すり足）
        O.sndT -= dt; if (O.sndT <= 0) { const q = spatial(O.x, O.z, 9); burst({ vol: 0.14 * q.vol, pan: q.pan, freq: 500, q: 0.8, dur: 0.25, type: 'lowpass' }); O.sndT = 1.1; }
      }
      if (d < HIT_R && hurt(DAMAGE, 'おかいけいさんにぶつかった')) { O.x = O.hx; O.z = O.hz; resetChase(O); }
    } else if (O.state === 'home') {
      // 会計が済んだ：列へ戻って、おじぎ
      const s = nextStep(home, O.x, O.z);
      if (s) stepTo(O, s[0], s[1], SPEED * 3, dt); else if (stepTo(O, O.hx, O.hz, SPEED * 3, dt)) { O.state = 'done'; O.bow = 0; }
    } else if (O.state === 'done') { O.bow = Math.min(1, O.bow + dt); }
  }
  if (O.state === 'done') bow = Math.sin(Math.min(1, O.bow) * Math.PI) * 0.6;
  mesh.position.set(O.x, 0.82, O.z); mesh.rotation.set(0, Math.atan2(p.x - O.x, p.z - O.z), 0); mesh.rotateX(-bow);
}
function hideOkai() { mesh.visible = false; }
export { O as okai, placeOkai, updateOkai, hideOkai };
