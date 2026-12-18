// 遊んでいる間に変わる値（いくつかのファイルから読み書きするので、ここにまとめる）
import { findSpot, leftUnlocked } from './map.js';

const HP_BASE = 3, SAFE_SEC = 5, START_FREEZE = 5;   // SAFE_SEC：捕まったあと捕まらない秒。START_FREEZE：入ってから怪異が動かない秒
// state：wait → play → caught / win。hp と safeT（捕まらない残り時間、ゲーム内の秒）、list（買い物メモ）、paid（会計済み）
export const G = {
  state: 'wait', flashOn: true, running: false, monsterOn: true, noppe: true, potsu: false, heavyT: 0, batDrain: 1,
  startName: 'right', exitName: 'right', tourMode: false,
  hp: HP_BASE, safeT: 0, freezeT: 0, list: [], paid: false, startTime: 0,
  keys: new Set(),        // その回に持っている鍵（counter / backyard / office / old）
  grab: 0, extra: '',     // grab：どろどろさんに掴まれている間、振りほどくまでの残り回数。extra：その回の店内の追加の怪異
  inv: [], battery: 90,   // 持ち物（'battery' / 'heal'、3枠）と、いま入っている電池の残り秒
  tonight: '',            // 今夜の条件（js/tonight.js）
  carry: '', whistleLeft: 0, whistleT: 0, batCap: 90,   // 持ち込みアイテム（js/carry.js）。whistleT：ホイッスルで怪異が止まっている残り秒。batCap：電池の表示の満タン
};
const p = Object.assign(findSpot(), { pitch: 0, bob: 0 });
const mon = { region: 1, x: 0, z: 0, watched: false, speed: 2.4 };   // region：いる領域（1＝店内、2＝バックヤード）

// 体力の最大：3。西出入口の鍵を手に入れたら（ブラウザに記録）4
const hpMax = () => HP_BASE + (leftUnlocked() ? 1 : 0) + (G.carry === 'vest' ? 1 : 0);   // 持ち込み「安全第一」で+1
const slotCount = () => 3 + (G.carry === 'bag' ? 1 : 0);                                  // 持ち込み「マイバッグ」で枠が4つ
const speedMul = () => G.carry === 'shoes' ? 1.2 : 1;                                     // 持ち込み「ランニングシューズ」
export { HP_BASE, hpMax, slotCount, speedMul, SAFE_SEC, START_FREEZE, p, mon };
