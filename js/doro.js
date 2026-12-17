// どろどろさん（バックヤード）：下半身が溶けている怪異。バックヤードをゆっくり徘徊する
// プレイヤーの足を掴んで動けなくする。体力は削らない（カサカサさんと組むと厄介）
// 案：速さ秒速1m。外し方は連打（PC は E、スマホは「振りほどく」ボタンを約10回）。外れたあと5秒は掴まない
import * as THREE from '../vendor/three.module.js';
import { BACK, W, D, regionAt } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { toast } from './shop.js';
import { artTex } from './art.js';
import { spatial, burst } from './sound.js';
import { bfsFrom, nextStep, stepTo, wander, randomFloor, chaseTick, resetChase, awayStep, GIVEUP_SEC, lure, lureFor } from './grid.js';

const SPEED = 1.0, NOTICE = 9, GRAB_R = 0.65, PRESSES = 10, COOL_SEC = 5;
// 仮のドット絵（14×16）：上半身は人、下半身は床に広がる泥
const ART = [
  '....hhhhh.....', '...hhhhhhh....', '...hsssssh....', '...hesesh.....', '...hsssssh....', '....smmms.....', '...ccccccc....', '..cccccccccc..',
  '.sccccccccccs.', '.s.ccccccccc.s', '...gggggggg...', '..gggGgggGgg..', '.ggGgggggGggg.', 'gggggGgggggggg', 'ggGgggggggGggg', '.gggggggggggg.'];
const tex = artTex(ART, { h: '#141010', s: '#b9a593', e: '#000', m: '#3a1a1a', c: '#4a4038', g: '#3a2c22', G: '#5a4636' });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.05), new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.12, transparent: true, alphaTest: 0.5 }));
mesh.visible = false; scene.add(mesh);
const R = { on: false, x: 0, z: 0, cool: 0, dx: 1, dy: 0, tx: undefined, tz: undefined, sndT: 0 };
const dist = new Int16Array(W * D); let distFor = -1;
const ldist = new Int16Array(W * D); let lureFor_ = -1;

function placeDoro(on) {
  R.on = on; mesh.visible = false; G.grab = 0; if (!on) return;
  const c = randomFloor(BACK, (x, y) => Math.hypot(x - 2, y - 17) > 12 && !(x >= 54 && y <= 7));
  if (!c) { R.on = false; return; }
  Object.assign(R, { x: c[0] + .5, z: c[1] + .5, cool: 0, tx: undefined }); resetChase(R);
}
function updateDoro(dt) {
  mesh.visible = R.on && G.state !== 'wait'; if (!mesh.visible) return;
  if (G.state === 'play') {
    R.cool = Math.max(0, R.cool - dt);
    const d = Math.hypot(p.x - R.x, p.z - R.z), pcx = Math.floor(p.x), pcy = Math.floor(p.z);
    const chasing = G.grab <= 0 && R.cool <= 0 && regionAt(pcx, pcy) === BACK && d < NOTICE;
    const givingUp = G.grab <= 0 && chaseTick(R, chasing, dt);   // 1分追いかけ続けたら、20秒は離れていく（その間は掴まない）
    if (G.grab > 0) { /* 掴んでいる間は動かない */ }
    else if (givingUp) {
      if (distFor !== pcx + pcy * W) { bfsFrom(pcx, pcy, BACK, dist); distFor = pcx + pcy * W; }
      const s = awayStep(dist, R.x, R.z, BACK); if (s) stepTo(R, s[0], s[1], SPEED, dt); R.tx = undefined;
    }
    else if (chasing) {
      if (distFor !== pcx + pcy * W) { bfsFrom(pcx, pcy, BACK, dist); distFor = pcx + pcy * W; }
      const s = nextStep(dist, R.x, R.z); if (s) stepTo(R, s[0], s[1], SPEED, dt); else stepTo(R, p.x, p.z, SPEED, dt);
      R.tx = undefined;
      if (d < GRAB_R) { G.grab = PRESSES; toast('どろどろさんに足を掴まれた！　E を連打して振りほどけ'); }
    } else if (R.cool <= 0 && lureFor(R)) {
      // ぴとぴとさんの水滴の音へ集まる
      const lc = Math.floor(lure.x) + Math.floor(lure.z) * W;
      if (lureFor_ !== lc) { bfsFrom(Math.floor(lure.x), Math.floor(lure.z), BACK, ldist); lureFor_ = lc; }
      const s = nextStep(ldist, R.x, R.z); if (s) stepTo(R, s[0], s[1], SPEED, dt); R.tx = undefined;
    } else if (R.cool <= 0) wander(R, BACK, SPEED * 0.6, dt, 0.3);
    // ずる……ずる……（泥を引きずる音）
    R.sndT -= dt; if (R.sndT <= 0) { const s = spatial(R.x, R.z, 10); burst({ vol: 0.2 * s.vol, pan: s.pan, freq: 250, q: 0.6, dur: 0.35, type: 'lowpass' }); R.sndT = 0.9; }
  }
  mesh.position.set(R.x, 0.5, R.z); mesh.rotation.y = Math.atan2(p.x - R.x, p.z - R.z);
}
// 連打で振りほどく
function struggle() {
  if (G.grab <= 0) return;
  G.grab--; burst({ vol: 0.25, freq: 600, q: 1, dur: 0.06 });
  if (G.grab <= 0) {
    R.cool = COOL_SEC; R.giveup = GIVEUP_SEC; R.chaseT = 0; toast('振りほどいた');   // 振りほどいたら、どろどろさんは離れていく
    const l = Math.hypot(R.x - p.x, R.z - p.z) || 1; R.x += (R.x - p.x) / l * 0.6; R.z += (R.z - p.z) / l * 0.6;   // 少し離れる
  }
}
function hideDoro() { mesh.visible = false; G.grab = 0; }
export { R as doro, placeDoro, updateDoro, hideDoro, struggle };
