// 今夜の条件：遊ぶたびに、条件が1つ決まる。開始画面に出る（選べない）。続きから遊ぶときは、保存したものを使う
// 条件は、ほんの少しだけ遊びを変える。数値は案（変えるときはこのファイルの先頭）
import { $ } from './map.js';
import { G } from './state.js';
import { scene } from './scene.js';

const FOG_BASE = 0.065;
const TONIGHT = [
  { id: '', name: 'ふつうの夜', info: 'いつもどおりの夜。', w: 2 },
  { id: 'blackout', name: '停電の夜', info: '店内の明かりが、ほとんど消えている。懐中電灯が頼り。', w: 1 },
  { id: 'fog', name: '霧の夜', info: '店の中に、濃い霧が出ている。遠くが見えない。', w: 1 },
  { id: 'lowbat', name: '電池の少ない夜', info: '電池が、半分の時間（45秒）しかもたない。', w: 1 },
  { id: 'fast', name: '足の速い夜', info: '怪異の動きが、25%速い。', w: 1 },
  { id: 'quiet', name: '静かな夜', info: '音楽が止まっている。自分の足音が、よく響く。', w: 1 },
  { id: 'many', name: '買い物の多い夜', info: '買い物メモが、5品ある。', w: 1 },
];
const cur = () => TONIGHT.find(t => t.id === G.tonight) || TONIGHT[0];
const is = id => G.tonight === id;
// 条件ごとの数値
const lightMul = () => is('blackout') ? 0.3 : 1;      // 店内の天井の明かり
const ambientMul = () => is('blackout') ? 0.5 : 1;    // 店内の全体の明るさ
const fogMul = () => is('fog') ? 2.2 : 1;             // 霧の濃さ
const batMul = () => is('lowbat') ? 0.5 : 1;          // 電池の持ち時間
const monMul = () => is('fast') ? 1.25 : 1;           // 怪異の速さ（動きの時間の進み方）
const quiet = () => is('quiet');                      // BGM なし、足音が大きい
const listN = () => is('many') ? 5 : 3;               // 買い物メモの品数

function setTonight(id) {
  G.tonight = TONIGHT.some(t => t.id === id) ? id : '';
  scene.fog.density = FOG_BASE * fogMul();
  const t = cur();
  const el = $('tonight'); if (el) el.innerHTML = `🌙 今夜は、${t.name}<span class="i">${t.info}</span>`;
  const tn = $('tn'); if (tn) tn.textContent = G.tonight ? '🌙 ' + t.name : '';
}
// 開始画面を出すたびに、新しく決める（G.forceTonight：試験用に固定）
function rollTonight() {
  if (G.forceTonight !== undefined) return setTonight(G.forceTonight);
  const sum = TONIGHT.reduce((a, t) => a + t.w, 0); let r = Math.random() * sum;
  for (const t of TONIGHT) { r -= t.w; if (r < 0) return setTonight(t.id); }
  setTonight('');
}
rollTonight();
export { TONIGHT, cur as tonightNow, setTonight, rollTonight, lightMul, ambientMul, fogMul, batMul, monMul, quiet, listN };
