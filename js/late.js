// 店内の怪異は、のっぺり＋もう1体（ランダム）で始まり、最初の1分で1体、そのあと2分ごとに、まだいない種類が1体ずつふえる。店内は最大4体（数字は案）
// - 入った直後から、遊んでいる時間（play のあいだ）を数える。店内にいるときに時間が来たら出す。バックヤードにいたら、店内に戻るまで待つ
// - 出るのは、いまの位置から25マス以上はなれた場所（それぞれの怪異の出し方のとおり）。画面に短い文字と低い音で知らせる
import { STORE, regionAt } from './map.js';
import { G, p } from './state.js';
import { toast } from './shop.js';
import { tone } from './sound.js';
import { byun, placeByun } from './byun.js';
import { neji, placeNeji } from './neji.js';
import { guru, placeGuru } from './guru.js';
import { hiso, placeHiso } from './hiso.js';
import { okai, placeOkai } from './okai.js';
import { nico, placeNico } from './nico.js';
import { peta, placePeta } from './peta.js';

const LATE_FIRST = 60, LATE_SEC = 120, MAX_STORE = 4;   // 1体めがふえるまで（秒）、そのあとのふえる間隔（秒）、店内の怪異の最大数（のっぺりを入れて）
const ALL = { byun: [byun, placeByun], neji: [neji, placeNeji], guru: [guru, placeGuru], hiso: [hiso, placeHiso], okai: [okai, placeOkai], nico: [nico, placeNico], peta: [peta, placePeta] };
const S = { seen: -1, t: 0, done: false, retry: 0 };
G.late = ''; G.lateList = [];   // いちばん新しくふえた怪異、ふえた怪異ぜんぶ
function updateLate(dt) {
  if (S.seen !== G.startTime) { S.seen = G.startTime; S.t = 0; S.done = false; S.retry = 0; G.late = ''; G.lateList = []; }
  if (G.state !== 'play' || !G.monsterOn || S.done) return;
  S.t += dt;
  if (S.t < (G.lateSec !== undefined ? G.lateSec : G.lateList.length ? LATE_SEC : LATE_FIRST) || regionAt(Math.floor(p.x), Math.floor(p.z)) !== STORE) return;
  if ((S.retry -= dt) > 0) return;
  const ids = Object.keys(ALL).filter(k => k !== G.extra && !G.lateList.includes(k));
  if (!ids.length) { S.done = true; return; }
  const id = G.forceLate && ids.includes(G.forceLate) ? G.forceLate : ids[Math.floor(Math.random() * ids.length)];
  ALL[id][1](true);
  if (!ALL[id][0].on) { S.retry = 5; return; }      // 出せなかった（置く場所がなかった）ときは、5秒あとにもう一度
  G.late = id; G.lateList.push(id); S.t = 0;
  if (2 + G.lateList.length >= MAX_STORE) S.done = true;   // のっぺり＋最初の1体＋ふえた分が最大数になったら、もうふえない
  toast('店のどこかで、何かが動きはじめた'); tone({ freq: 60, type: 'sawtooth', dur: 1.2, vol: 0.07, slide: 0.6 });
}
export { updateLate };
