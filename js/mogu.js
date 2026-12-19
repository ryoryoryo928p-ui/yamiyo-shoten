// もぐもぐさん（2026-12-19、まろの依頼）：イートインの取引。固定イベント。怪異の抽選の枠には入らない。交換は1回の挑戦で1回まで
// - MOGU_P の確率で、イートインのカウンター席（椅子3つ）の1席に、背を向けて座って食べている。会計の前だけいる（会計したら消えている）
// - 顔は見えない。咀嚼の音だけが聞こえる（字幕つき）。イートインには入れないまま。カウンターの外側から近づく
// - 近づくと（TALK_R m）カウンター越しに話しかけてくる（字幕）。操作は奪わない。通り過ぎてもよい。追ってこない
//   「……たべる？」「かごの、ひとつと こうかん」。カゴが空なら「からっぽやね」、体力が満タンなら「げんきやね」（そのときは交換できない）
// - 話しかけられた状態で決定（E／決定ボタン）：長い手で食べ物を差し出してきて、体力+1。かわりにカゴの品がランダムに1つなくなり、
//   メモのチェックが外れる（取り直し）。交換したら、もう差し出してこない
// - 断って通り過ぎると、小声で「……そう」と言うだけ。何も起きない
// - 怪異 OFF／見学モードでは出ない
import * as THREE from '../vendor/three.module.js';
import { W, D, tileAt, isSolid, regionAt, STORE } from './map.js';
import { scene } from './scene.js';
import { G, p, hpMax } from './state.js';
import { eatCells } from './store.js';
import { artTex } from './art.js';
import { renderHp, renderMemo, toast } from './shop.js';
import { say } from './voice.js';
import { spatial, burst, sfx } from './sound.js';

// ---------- 数値（案。ここだけ変えればよい） ----------
const MOGU_P = 0.5;         // 出る確率
const TALK_EXTRA = 1.7;     // 話しかけてくる距離：いちばん近い床からの距離 + これ（m）
const CHEW_R = 12;          // 咀嚼の音が聞こえる距離（m）
const CHEW_SUB_R = 9;       // 咀嚼の字幕が出る距離（m）
const HEAL = 1;             // 体力の回復
const WHO = 'イートインの人';

// ---------- 場所：カウンター席（js/rooms.js のイートインと同じ並び）。通路にいちばん近い1席に座る ----------
let SEAT = null, TALK_R = 3;
if (eatCells.length) {
  const xs = eatCells.map(c => c[0]), ys = eatCells.map(c => c[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, y1 = Math.max(...ys) + 1;
  const floor = [];
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (tileAt(x, y) === '_' && !isSolid(x, y) && regionAt(x, y) === STORE) floor.push([x + .5, y + .5]);
  let bd = 1e9;
  for (let i = 0; i < 3; i++) {
    const sx = x0 + 0.5 + i * (x1 - x0 - 1) / 2, sz = y1 - 0.75;
    const d = Math.min(...floor.map(([fx, fz]) => Math.hypot(fx - sx, fz - sz)));
    if (d < bd) { bd = d; SEAT = { x: sx, z: sz }; }
  }
  TALK_R = bd + TALK_EXTRA;
}

// ---------- 見た目：背中を向けて座っている人（ドット絵）。頭は咀嚼に合わせて小さく揺れる ----------
const PAL = { k: '#121014', h: '#221c1e', c: '#4a4a3e', C: '#3a3a30', s: '#2c2c26' };
const HEAD = ['..kkkk..', '.kkkkkk.', 'kkkhkkkk', 'kkkkkkhk', 'kkhkkkkk', '.kkkkkk.', '..kkkk..'];
const BODY = ['...kkkkkk...', '..cckkkkcc..', '.cccckkcccc.', 'cccccccccccc', 'cccccCcccccc', 'ccccCCCccccc', 'cccccCcccccc', 'ccccccccccCc', 'Cccccccccccc', '.cccccccccc.', '.ssssssssss.', '..ss....ss..'];
const PX = 0.065;
const mk = rows => { const t = artTex(rows, PAL); return new THREE.MeshLambertMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.12, transparent: true, alphaTest: 0.5 }); };
const plane = (rows, m) => { const g = new THREE.PlaneGeometry(rows[0].length * PX, rows.length * PX); g.translate(0, rows.length * PX / 2, 0); return new THREE.Mesh(g, m); };
const grp = new THREE.Group(); grp.visible = false; scene.add(grp);
const bodyM = plane(BODY, mk(BODY)); bodyM.position.y = 0.42; grp.add(bodyM);
const headM = plane(HEAD, mk(HEAD)); grp.add(headM);
const HEAD_Y = 0.42 + BODY.length * PX - 0.04;
// 長い手（交換のとき、カウンター越しに差し出す）：くすんだ袖、白っぽい手、おにぎり
const lam = c => new THREE.MeshLambertMaterial({ color: c });
const arm = new THREE.Group(); arm.visible = false; scene.add(arm);
const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 1), lam(0x3a3a30)); sleeve.geometry.translate(0, 0, 0.5); arm.add(sleeve);
const handG = new THREE.Group(); arm.add(handG);
handG.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.14), lam(0xc9c2b8)), {}));
for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.1), lam(0xc9c2b8)); f.position.set(-0.035 + i * 0.023, -0.02, 0.1); f.rotation.x = 0.5; handG.add(f); }
const onigiri = new THREE.Group(); handG.add(onigiri); onigiri.position.set(0, 0.06, 0.05);
{ const g = new THREE.CylinderGeometry(0.075, 0.075, 0.05, 3); g.rotateX(Math.PI / 2); const o = new THREE.Mesh(g, lam(0xf2f0ea)); onigiri.add(o); const n = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.055), lam(0x10140f)); n.position.y = -0.04; onigiri.add(n); }

// ---------- 状態（G.room.mogu に残す。途中セーブにも入る） ----------
const S = () => G.room && G.room.mogu;
const M = { inRange: false, offered: false, chewT: 0, subT: 2, bob: 0, armT: -1, armLen: 1, armYaw: 0, lineT: 0 };
const active = () => G.monsterOn && !G.tourMode;
const visible = () => { const s = S(); return !!(SEAT && s && s.on && active() && !G.paid && (G.state === 'play' || G.state === 'carried')); };
const gotItems = () => G.list.filter(i => i.got);
const hpFull = () => G.hp >= hpMax();

// 近づいたときの台詞（プレイヤーの状態で変わる）。交換の条件は、食べる前に台詞で分かる
function greet() {
  const s = S(); clearTimeout(M.lineT);
  if (s.used) { say('', '（もぐ……もぐ……　こちらを気にせず、食べている）', 'none'); return; }
  say(WHO, '……たべる？', 'low'); M.offered = true;
  const next = !gotItems().length ? '……からっぽやね' : hpFull() ? '……げんきやね。いらんね' : 'かごの、ひとつと こうかん';
  M.lineT = setTimeout(() => { if (M.inRange && visible()) say(WHO, next, 'low'); }, 1700);
}
function trade() {
  const s = S(), got = gotItems(); if (!s || s.used || !got.length || hpFull()) return;
  s.used = 1; M.offered = false; clearTimeout(M.lineT);
  const it = got[Math.floor(Math.random() * got.length)]; it.got = false;
  if (it.k === 'n') G.medPaid = false;   // 薬なら、薬品レジの会計もやり直し
  G.hp = Math.min(hpMax(), G.hp + HEAL); renderHp(); renderMemo(); sfx('heal');
  M.armT = 0; M.armYaw = Math.atan2(p.x - SEAT.x, p.z - SEAT.z); M.armLen = Math.max(0.6, Math.min(2.8, Math.hypot(p.x - SEAT.x, p.z - SEAT.z) - 0.55));
  say(WHO, '……どうぞ。こっちは、もらうね', 'low');
  toast(`差し出された おにぎりを食べた。体力が1つ戻った……カゴの${it.name}が、なくなっている`);
}
// 決定ボタンでできること（js/shop.js の nearAction から）
function eventAction() {
  const s = S(); if (!visible() || !M.inRange || !M.offered || s.used) return null;
  if (!gotItems().length) return { type: 'none', label: `${WHO}：「からっぽやね」（カゴが空だと、交換できない）` };
  if (hpFull()) return { type: 'none', label: `${WHO}：「げんきやね」（体力が満タンだと、食べられない）` };
  return { type: 'room', label: '食べ物を受け取る（カゴの品1つと交換・体力+1）', btn: '受け取る', run: trade };
}
G.eventAction = eventAction;

function updateMogu(dt) {
  if (!G.room) return;
  if (!G.room.mogu) { const r = G.forceMogu !== undefined ? G.forceMogu : Math.random() < MOGU_P; G.room.mogu = { on: r ? 1 : 0, used: 0 }; Object.assign(M, { inRange: false, offered: false, armT: -1 }); }   // 新しい回。テスト用：G.forceMogu = true / false
  const v = visible();
  grp.visible = v; if (!v) { arm.visible = false; M.inRange = false; M.offered = false; return; }
  M.bob += dt;
  const chew = Math.abs(Math.sin(M.bob * Math.PI / 0.55));
  grp.position.set(SEAT.x, 0, SEAT.z); grp.rotation.y = Math.atan2(p.x - SEAT.x, p.z - SEAT.z);
  headM.position.y = HEAD_Y + chew * 0.025; headM.rotation.z = Math.sin(M.bob * 0.7) * 0.05;
  if (G.state !== 'play') return;
  const d = Math.hypot(p.x - SEAT.x, p.z - SEAT.z);
  // 咀嚼の音（字幕も）
  M.chewT -= dt;
  if (d < CHEW_R && M.chewT <= 0) { const sp = spatial(SEAT.x, SEAT.z, CHEW_R); burst({ vol: 0.02 + 0.12 * sp.vol, freq: 260, q: 0.8, dur: 0.09, type: 'lowpass', pan: sp.pan }); burst({ vol: 0.01 + 0.07 * sp.vol, freq: 900, q: 1.5, dur: 0.05, at: 0.13, pan: sp.pan }); M.chewT = 0.55; }
  M.subT -= dt;
  if (d < CHEW_SUB_R && !M.inRange && M.subT <= 0) { say('', '（もぐ……もぐ……　何かを食べる音）', 'none'); M.subT = 6; }
  // 話しかけてくる／通り過ぎる
  const inR = d < TALK_R;
  if (inR && !M.inRange) greet();
  if (!inR && M.inRange) { clearTimeout(M.lineT); if (M.offered && !S().used) say(WHO, '……そう', 'none'); M.offered = false; M.subT = 4; }
  M.inRange = inR;
  // 長い手：0.5秒でのびて、0.6秒持って、0.6秒で戻る
  if (M.armT >= 0) {
    M.armT += dt; const t = M.armT, k = t < 0.5 ? t / 0.5 : t < 1.1 ? 1 : Math.max(0, 1 - (t - 1.1) / 0.6);
    arm.visible = k > 0.01; arm.position.set(SEAT.x, 1.05, SEAT.z); arm.rotation.y = M.armYaw;
    const L = M.armLen * k; sleeve.scale.z = Math.max(0.01, L); handG.position.set(0, 0, L); onigiri.visible = t < 1.1;
    if (t > 1.7) { M.armT = -1; arm.visible = false; }
  }
}
const mogu = { get state() { return S(); }, M, get seat() { return SEAT; }, get talkR() { return TALK_R; } };
export { mogu, updateMogu, MOGU_P };
