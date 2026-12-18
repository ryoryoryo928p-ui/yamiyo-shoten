// 5分たつと、店内の怪異がもう1体ふえる（今いる店内の怪異とはちがう1種類。数字は案）
// - 入った直後から、遊んでいる時間（play のあいだ）を数える。店内にいるときに時間が来たら出す。バックヤードにいたら、店内に戻るまで待つ
// - 出るのは、いまの位置から25マス以上はなれた場所（それぞれの怪異の出し方のとおり）。画面に短い文字と低い音で知らせる
import { STORE, regionAt } from './map.js';
import { G, p, mon } from './state.js';
import { mMesh, spawnMonster } from './monster.js';
import { toast } from './shop.js';
import { tone } from './sound.js';
import { byun, placeByun } from './byun.js';
import { neji, placeNeji } from './neji.js';
import { guru, placeGuru } from './guru.js';
import { hiso, placeHiso } from './hiso.js';
import { okai, placeOkai } from './okai.js';
import { nico, placeNico } from './nico.js';
import { peta, placePeta } from './peta.js';

const LATE_SEC = 300;
const ALL = { byun: [byun, placeByun], neji: [neji, placeNeji], guru: [guru, placeGuru], hiso: [hiso, placeHiso], okai: [okai, placeOkai], nico: [nico, placeNico], peta: [peta, placePeta] };
// のっぺりは、いまの位置から15m以上はなれた所に出す
function placeNoppe() { for (let i = 0; i < 12; i++) { spawnMonster(); if (Math.hypot(mon.x - p.x, mon.z - p.z) >= 15) break; } G.noppe = true; mMesh.visible = G.monsterOn; }
const S = { seen: -1, t: 0, done: false, retry: 0 };
G.late = '';
function updateLate(dt) {
  if (S.seen !== G.startTime) { S.seen = G.startTime; S.t = 0; S.done = false; S.retry = 0; G.late = ''; }
  if (G.state !== 'play' || !G.monsterOn || S.done) return;
  S.t += dt;
  if (S.t < (G.lateSec !== undefined ? G.lateSec : LATE_SEC) || regionAt(Math.floor(p.x), Math.floor(p.z)) !== STORE) return;
  if ((S.retry -= dt) > 0) return;
  const ids = [...Object.keys(ALL), 'noppe'].filter(k => k !== G.extra);
  const id = G.forceLate && (ALL[G.forceLate] || G.forceLate === 'noppe') ? G.forceLate : ids[Math.floor(Math.random() * ids.length)];
  if (id === 'noppe') placeNoppe(); else ALL[id][1](true);
  if (id !== 'noppe' && !ALL[id][0].on) { S.retry = 5; return; }      // 出せなかった（置く場所がなかった）ときは、5秒あとにもう一度
  S.done = true; G.late = id;
  toast('店のどこかで、何かが動きはじめた'); tone({ freq: 60, type: 'sawtooth', dur: 1.2, vol: 0.07, slide: 0.6 });
}
export { updateLate };
