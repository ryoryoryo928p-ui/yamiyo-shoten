// ちかちかさん（2026-12-19、まろの依頼）：偽の誘導灯。会計後の固定イベント。怪異の抽選の枠には入らない。1回の挑戦で1回まで
// - 会計が終わったとき、CHIKA_P の確率で、本物の出口とは別の出入口の誘導灯も緑に点く（偽物）
// - 偽物を置くのは店内の出入口（東・西）だけ。西は解放済みのときだけ（封鎖の板がある扉に点けると、見ただけで偽物と分かるため）
//   置ける扉がなければ起きない。西出入口の鍵を初めて取った回（出口が西に固定される回）は起きない。会計のあとで初めて取ったら、その場で消す
// - 見分ける手がかりは2つだけ：本物は安定して点灯、偽物は不規則にちかちか瞬く／偽物に近づくと小さな「ブーン」（字幕つき）。色や形は同じ
// - 偽物に OFF_R m まで近づくと灯りが消え、後ろで「バタン」。近く（LURE_R m 以内）の店内の怪異（店内放送に反応する、のっぺりとぐるぐるさん）が
//   LURE_SEC 秒、その場所へ寄ってくる。直接のダメージはなし。寄ってくる先は扉から LURE_FROM_DOOR m 以上はなれた床（扉の出待ちにならないように）
// - 消えたあとは本物だけが点いたまま。偽物はその回はもう点かない。本物から、ふつうに出られる
// - 怪異 OFF／見学モードでは起きない（点いている途中で OFF にしたら、そっと消える）
import * as THREE from '../vendor/three.module.js';
import { W, D, tileAt, isSolid, regionAt, STORE, EXITS, leftUnlocked } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { exitDoors, signMats, setSeal } from './doors.js';
import { doors as doorCells } from './doorguard.js';
import { say } from './voice.js';
import { spatial, burst, tone, thud } from './sound.js';

// ---------- 数値（案。ここだけ変えればよい） ----------
const CHIKA_P = 0.4;          // 会計のあとに起きる確率
const BUZZ_R = 10;            // 「ブーン」が聞こえはじめる距離（m、偽物の誘導灯から）
const OFF_R = 4.5;            // ここまで近づくと消える（m）
const LURE_R = 30;            // 寄ってくる怪異の範囲（m、寄ってくる先から）
const LURE_SEC = 10;          // 寄ってくる秒数
const LURE_FROM_DOOR = 6;     // 寄ってくる先は、扉からこれ以上はなれた床（m）

// その回の状態は G.room.chika に残す（途中セーブにも入る）：st＝''（まだ）／'lit'（偽物が点いている）／'off'（消えた）／'none'（起きなかった）、fake＝偽物の扉
const light = new THREE.PointLight(0x3dff7a, 0, 7, 2); light.position.set(0, -10, 0); scene.add(light);   // 本物と同じ緑の灯り
let flick = { on: true, t: 0 }, buzzT = 0, subT = 0;

const S = () => G.room && G.room.chika;
const fakeDoor = () => exitDoors.find(d => d.e.name === S().fake);
const active = () => G.monsterOn && !G.tourMode;

// 会計した瞬間（js/shop.js から呼ぶ）
function onPaid() {
  const s = S(); if (!s || s.st) return;
  const firstWest = s.westLocked0 && leftUnlocked();   // この回に西出入口の鍵を初めて取った
  const cand = ['right', 'left'].filter(n => EXITS[n] && n !== G.exitName && (n !== 'left' || leftUnlocked()));
  const roll = G.forceChika !== undefined ? G.forceChika : Math.random() < CHIKA_P;   // テスト用：G.forceChika = true / false
  if (!active() || firstWest || !cand.length || !roll) { s.st = 'none'; return; }
  s.fake = cand[Math.floor(Math.random() * cand.length)]; s.st = 'lit';
}
G.onPaid = onPaid;

// 寄ってくる先：偽物の扉から内側へ、扉から LURE_FROM_DOOR m 以上はなれた店内の床のうち、いちばん近いマス
function lurePoint(e) {
  const ax = e.cx + e.inX * (LURE_FROM_DOOR + 2), az = e.cz + e.inZ * (LURE_FROM_DOOR + 2);
  let best = null, bd = 1e9;
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    if (tileAt(x, y) !== '_' || isSolid(x, y) || regionAt(x, y) !== STORE) continue;
    if (doorCells.some(([dx, dz]) => Math.hypot(dx - x - .5, dz - y - .5) < LURE_FROM_DOOR)) continue;
    const d = Math.hypot(x + .5 - ax, y + .5 - az); if (d < bd) { bd = d; best = [x + .5, y + .5]; }
  }
  return best;
}
function goOut(d) {
  const s = S(); s.st = 'off';
  d.sign.material = signMats.off; light.intensity = 0;
  // 後ろで「バタン」：プレイヤーの真後ろ（4m）から
  const bx = p.x + Math.sin(p.yaw) * 4, bz = p.z + Math.cos(p.yaw) * 4, sp = spatial(bx, bz, 30);
  thud(0.8); burst({ vol: 0.45, freq: 420, q: 0.6, dur: 0.22, type: 'lowpass', pan: sp.pan }); tone({ freq: 90, type: 'square', dur: 0.1, vol: 0.1, slide: 0.5, pan: sp.pan });
  say('', 'フッ……（誘導灯が消えた）　バタン！（後ろで、何かが閉まる音）', 'none');
  const lp = lurePoint(d.e);
  if (lp) G.call = { x: lp[0], z: lp[1], t: LURE_SEC, r: LURE_R };   // 近くの店内の怪異が寄ってくる（js/monster.js、js/guru.js。店内放送と同じしくみ）
}
// そっと消す（音も字幕もなし。その回はもう点かない）
function cancel() { const s = S(), d = fakeDoor(); s.st = 'off'; light.intensity = 0; if (d && d.e.name !== G.exitName) d.sign.material = signMats.off; }

function updateChika(dt) {
  if (!G.room) return;
  if (!G.room.chika) G.room.chika = { st: '', fake: '', westLocked0: !leftUnlocked() };   // 新しい回
  const s = S();
  if (s.st !== 'lit') { light.intensity = 0; return; }
  const d = fakeDoor();
  if (!d || G.state === 'wait') { light.intensity = 0; return; }
  if (!active() || (s.westLocked0 && leftUnlocked()) || s.fake === G.exitName) { cancel(); return; }   // 怪異 OFF、西出入口の鍵を初めて取った、出口が移った
  if (s.fake === 'left') setSeal(false);   // 解放済みの西の封鎖の板は外す（板があると偽物と分かってしまう）
  // 不規則に瞬く：たいてい点いていて、ときどき短く消える（2回続けて消えることもある）
  flick.t -= dt;
  if (flick.t <= 0) {
    if (flick.on) { flick.on = false; flick.t = 0.05 + Math.random() * 0.14; }
    else { flick.on = true; flick.t = Math.random() < 0.3 ? 0.04 + Math.random() * 0.08 : 0.25 + Math.random() * 1.3; }
  }
  d.sign.material = flick.on ? signMats.on : signMats.off;
  light.position.copy(d.signPos); light.intensity = flick.on ? 4 : 0;
  if (G.state !== 'play') return;
  const dist = Math.hypot(p.x - d.signPos.x, p.z - d.signPos.z);
  // 近づくと「ブーン」（小さい音。字幕でも）
  if (dist < BUZZ_R) {
    buzzT -= dt; subT -= dt;
    if (buzzT <= 0) { const sp = spatial(d.signPos.x, d.signPos.z, BUZZ_R); tone({ freq: 118, type: 'sawtooth', dur: 0.9, vol: 0.012 + 0.05 * sp.vol, pan: sp.pan }); tone({ freq: 236, type: 'square', dur: 0.6, vol: 0.004 + 0.012 * sp.vol, pan: sp.pan, at: 0.1 }); buzzT = 0.85; }
    if (subT <= 0) { say('', 'ブーン……（誘導灯から、小さな音）', 'none'); subT = 3.2; }
  } else { buzzT = 0; subT = 0; }
  if (dist < OFF_R) goOut(d);
}
const chika = { get state() { return S(); }, light };
export { chika, updateChika, CHIKA_P, OFF_R, BUZZ_R };
