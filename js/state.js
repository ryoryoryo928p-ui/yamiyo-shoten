// 遊んでいる間に変わる値（いくつかのファイルから読み書きするので、ここにまとめる）
import { findSpot, leftUnlocked } from './map.js';

const HP_BASE = 3, SAFE_SEC = 5, START_FREEZE = 5;   // SAFE_SEC：捕まったあと捕まらない秒。START_FREEZE：入ってから怪異が動かない秒
// state：wait → play → caught / win。hp と safeT（捕まらない残り時間、ゲーム内の秒）、list（買い物メモ）、paid（会計済み）
export const G = {
  state: 'wait', flashOn: true, running: false, monsterOn: true,
  startName: 'right', exitName: 'right', tourMode: false,
  hp: HP_BASE, safeT: 0, freezeT: 0, list: [], paid: false, startTime: 0,
  keys: new Set(),        // その回に持っている鍵（counter / backyard / office / old）
  grab: 0, extra: '',     // grab：どろどろさんに掴まれている間、振りほどくまでの残り回数。extra：その回の店内の追加の怪異
  inv: [], battery: 90,   // 持ち物（'battery' / 'heal'、3枠）と、いま入っている電池の残り秒
};
const p = Object.assign(findSpot(), { pitch: 0, bob: 0 });
const mon = { region: 1, x: 0, z: 0, watched: false, speed: 2.4 };   // region：いる領域（1＝店内、2＝バックヤード）

// 体力の最大：3。旧出入口の鍵を手に入れたら（ブラウザに記録）4
const hpMax = () => HP_BASE + (leftUnlocked() ? 1 : 0);
export { HP_BASE, hpMax, SAFE_SEC, START_FREEZE, p, mon };
