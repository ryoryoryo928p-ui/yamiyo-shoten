// ひそひそさん（店内）：棚の陰に立ち、ずっと背を向けている。近づくと、ひそひそ声が大きくなる
// - 声が聞こえる8m以内で、懐中電灯の光を0.3秒当てると、振り返って秒速5mで走ってくる。当たったら体力-1
// - 当てたあとや、1分追いかけたあとは、元の棚の陰へ戻って、また背を向ける。光を当てずに通り過ぎれば何も起きない
import * as THREE from '../vendor/three.module.js';
import { STORE, W, D, isSolid, tileAt } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { hurt } from './shop.js';
import { artTex } from './art.js';
import { inFlashAt } from './flash.js';
import { spatial, burst } from './sound.js';
import { bfsFrom, nextStep, stepTo, randomFloor, chaseTick, resetChase, GIVEUP_SEC } from './grid.js';

const HEAR = 8, LIGHT_SEC = 0.3, RUN = 5, BACK_SPEED = 1.6, HIT_R = 0.7, DAMAGE = 1;
// 仮のドット絵（10×18）：背中（灰色の上着、ぼさぼさの髪）／振り返った顔（目がなく、口だけ大きい）
const C = { h: '#1c1a1a', c: '#4c4f55', C: '#3a3c41', s: '#d9c8b8', m: '#3a0e12', t: '#e8e2d0', p: '#2a2a30' };
const BACKA = [
  '...hhhh...', '..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', '.hhhhhhhh.', '..hhhhhh..', '...ssss...',
  '..cccccc..', '.cccccccc.', '.cCccccCc.', '.cccccccc.', '.cccccccc.', 's.cccccc.s', '..cccccc..', '..pp..pp..', '..pp..pp..', '..pp..pp..', '.ppp..ppp.'];
const FRONT = [
  '...hhhh...', '..hsssshh.', '.hssssssh.', '.hssssssh.', '.hsmmmmsh.', '.hmtmtmmh.', '..smmmms..',
  '..cccccc..', '.cccccccc.', '.cCccccCc.', '.cccccccc.', 's.cccccc.s', 's.cccccc.s', '..cccccc..', '..pp..pp..', '..pp..pp..', '..pp..pp..', '.ppp..ppp.'];
const tex = { back: artTex(BACKA, C), front: artTex(FRONT, C) };
const mat = new THREE.MeshLambertMaterial({ map: tex.back, emissiveMap: tex.back, emissive: 0xffffff, emissiveIntensity: 0.12, transparent: true, alphaTest: 0.5 });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.7), mat);
mesh.visible = false; scene.add(mesh);
const setTex = k => { if (mat.map !== tex[k]) { mat.map = mat.emissiveMap = tex[k]; mat.needsUpdate = true; } };
const S = { on: false, state: 'idle', x: 0, z: 0, hx: 0, hz: 0, lightT: 0, sndT: 0, stepT: 0 };
const dist = new Int16Array(W * D), home = new Int16Array(W * D); let distFor = -1;

// 棚のとなりの床（棚の陰）
const byShelf = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isSolid(x + dx, y + dy) && tileAt(x + dx, y + dy) !== '#');
function placeHiso(on) {
  S.on = on; mesh.visible = false; if (!on) return;
  const d = bfsFrom(Math.floor(p.x), Math.floor(p.z), STORE);
  const c = randomFloor(STORE, (x, y) => d[x + y * W] >= 25 && byShelf(x, y)) || randomFloor(STORE, (x, y) => d[x + y * W] >= 25);
  if (!c) { S.on = false; return; }
  Object.assign(S, { state: 'idle', x: c[0] + .5, z: c[1] + .5, hx: c[0] + .5, hz: c[1] + .5, lightT: 0 }); resetChase(S);
  bfsFrom(c[0], c[1], STORE, home); setTex('back');
}
function goHome() { S.state = 'return'; setTex('back'); S.giveup = 0; S.chaseT = 0; }
function updateHiso(dt) {
  mesh.visible = S.on && G.state !== 'wait'; if (!mesh.visible) return;
  if (G.state === 'play') {
    const d = Math.hypot(p.x - S.x, p.z - S.z), pcx = Math.floor(p.x), pcy = Math.floor(p.z);
    if (S.state === 'idle') {
      // ひそひそ声（8m以内で聞こえる。近いほど大きい）
      S.sndT -= dt; if (S.sndT <= 0) { const s = spatial(S.x, S.z, HEAR); burst({ vol: 0.16 * s.vol, pan: s.pan, freq: 4200 + Math.random() * 1800, q: 1.5, dur: 0.06 + Math.random() * 0.1 }); S.sndT = 0.07 + Math.random() * 0.25; }
      if (d < HEAR && inFlashAt(S.x, 1.1, S.z, HEAR)) { S.lightT += dt; if (S.lightT >= LIGHT_SEC) { S.state = 'run'; setTex('front'); resetChase(S); burst({ vol: 0.5, freq: 2500, q: 0.6, dur: 0.4 }); } }
      else S.lightT = Math.max(0, S.lightT - dt);
    } else if (S.state === 'run') {
      const giving = chaseTick(S, true, dt);
      if (giving || G.safeT > 0 && d > 3) goHome();
      else {
        if (distFor !== pcx + pcy * W) { bfsFrom(pcx, pcy, STORE, dist); distFor = pcx + pcy * W; }
        const s = nextStep(dist, S.x, S.z);
        if (s) stepTo(S, s[0], s[1], RUN, dt); else if (dist[Math.floor(S.x) + Math.floor(S.z) * W] === 0) stepTo(S, p.x, p.z, RUN, dt); else goHome();
        S.stepT -= dt; if (S.stepT <= 0) { const q = spatial(S.x, S.z, 14); burst({ vol: 0.3 * q.vol, pan: q.pan, freq: 200, q: 0.7, dur: 0.06, type: 'lowpass' }); S.stepT = 0.22; }
        if (d < HIT_R) { hurt(DAMAGE, 'ひそひそさんがぶつかってきた'); goHome(); }
      }
    } else if (S.state === 'return') {
      const s = nextStep(home, S.x, S.z);
      if (s) stepTo(S, s[0], s[1], BACK_SPEED, dt);
      else if (stepTo(S, S.hx, S.hz, BACK_SPEED, dt)) { S.state = 'idle'; S.lightT = 0; }
    }
  }
  mesh.position.set(S.x, 0.85, S.z); mesh.rotation.y = Math.atan2(p.x - S.x, p.z - S.z);   // 絵がいつもこちらを向く（背中の絵なので、背を向けて見える）
}
function hideHiso() { mesh.visible = false; }
export { S as hiso, placeHiso, updateHiso, hideHiso, tex as hisoTex };
