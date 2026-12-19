// 扉の出待ち禁止（2026-12-18、まろの依頼）。**のしのしさまのイベント中だけ**有効（G.doorGuard。店内の怪異も含む）。
// イベント外は、怪異が扉の近くにいたり待ち伏せしたりするのは従来どおり（下の3つは全部切れる）。
// 目的：チェイスでベーカリーの裏の扉を抜けた先に、店内の怪異が出待ちしていないこと。
// 有効な期間（js/main.js で決める）：イベントが起きた（バタン）ときから、ベーカリーの裏の扉を抜けて「扉を通った直後」の猶予が終わるまで。
//   チェイスが終わった瞬間には切れない（抜けた先で、すぐ怪異に当たらないように）。のしのしさま本人は対象外（止まらない）。
// 1. 出現：扉から SPAWN_R m 以内には出ない（grid.js の randomFloor、のっぺり、カサカサさんの出る場所）
// 2. 寄らない：扉から KEEP_R m 以内には入らない。プレイヤーが扉の向こう（別の領域）にいるときは、境目の扉から KEEP_FAR m。
//    ただし、同じ領域で CHASE_R m 以内にいて、さえぎる物なしにプレイヤーが見えている（＝離れた所から追ってきた）ときは入ってよい。
//    すでに中にいたら、外へ押し出す（PUSH m/秒）。見つめられて止まっているのっぺりは押さない（止まる決まりのまま）
// 3. 通った直後：プレイヤーが扉のマスに入ってから、出たあと GRACE_SEC 秒か、扉から GRACE_DIST m 離れるまで、
//    怪異は全員その場で止まる（動きも当たりもタイマーも。ホイッスルと同じ止め方）。扉に立ち止まっても、止めるのは最初の GRACE_SEC 秒だけ
// どれも、扉から離れた場所から追ってくること自体は止めない
// 別の決まり（イベントとは関係なく、いつも有効）：封鎖中の薬局（テープの内側）には怪異を出さない（inSealedPharm）
import { W, D, tileAt, isSolid, regionAt, BORDER, TAPE, lockedCells, findSpot } from './map.js';
import { G, p } from './state.js';

const SPAWN_R = 5, KEEP_R = 3, KEEP_FAR = 6, CHASE_R = 6, PUSH = 1.5, GRACE_SEC = 3, GRACE_DIST = 4;   // 数値（案）

const DOOR_T = new Set(['P', 'K', 'D', 'L', 'W']);   // 通れるドア、立入禁止の扉、出入口、搬入口、風除室の内側の自動ドア
const doors = [];
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (DOOR_T.has(tileAt(x, y))) doors.push([x + .5, y + .5]);
const isDoorCell = (x, y) => DOOR_T.has(tileAt(x, y));
function nearestDoor(x, z) {
  let best = null, bd = 1e9;
  for (const d of doors) { const l = Math.hypot(d[0] - x, d[1] - z); if (l < bd) { bd = l; best = d; } }
  return { door: best, d: bd };
}

// 薬局（テープで囲った所）：テープがまだ閉まっている間は、怪異を出さない（中に湧いて閉じ込められることがあった。2026-12-18、まろ）
// 薬局の床＝テープの内側（スタートから歩いて行けない床）。js/shop.js の pharmFloor と同じ求め方
let pharm = null;
function pharmCells() {
  if (pharm) return pharm;
  pharm = new Set();
  const reach = new Set(), s0 = findSpot(), q0 = [[Math.floor(s0.x), Math.floor(s0.z)]]; reach.add(q0[0].join(','));
  while (q0.length) { const [x, y] = q0.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (reach.has(k) || isSolid(nx, ny)) continue; reach.add(k); q0.push([nx, ny]); } }
  const q = [...TAPE].map(k => k.split(',').map(Number));
  while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (pharm.has(k) || reach.has(k) || tileAt(nx, ny) !== '_') continue; pharm.add(k); q.push([nx, ny]); } }
  for (const k of TAPE) pharm.add(k);
  return pharm;
}
const inSealedPharm = (x, y) => [...TAPE].some(k => lockedCells.has(k)) && pharmCells().has(x + ',' + y);
// マス (x, y) に出してよいか（扉から SPAWN_R m より遠い）
// イベント中（G.doorGuard）だけ、扉から SPAWN_R m 以内を避ける。薬局の中は、いつも避ける
const spawnOk = (x, y) => !inSealedPharm(x, y) && (!G.doorGuard || nearestDoor(x + .5, y + .5).d > SPAWN_R);

// ---------- 通った直後 ----------
const gr = { t: 0, door: null, inDoor: false, inT: 0 };
function updateGrace(dt) {
  const cx = Math.floor(p.x), cz = Math.floor(p.z), inDoor = isDoorCell(cx, cz);
  if (inDoor) {
    if (!gr.inDoor) { gr.inT = 0; gr.door = [cx + .5, cz + .5]; }
    gr.inT += dt; gr.t = gr.inT < GRACE_SEC ? GRACE_SEC : 0;            // 扉に立っている間は最初の GRACE_SEC 秒だけ
  } else {
    if (gr.inDoor && gr.inT < GRACE_SEC + 1) gr.t = GRACE_SEC;           // 扉を抜けたところから、もう GRACE_SEC 秒
    if (gr.t > 0) { gr.t -= dt; if (!gr.door || Math.hypot(p.x - gr.door[0], p.z - gr.door[1]) > GRACE_DIST) gr.t = 0; }
  }
  gr.inDoor = inDoor;
  if (gr.t < 0) gr.t = 0;
  return gr.t > 0;
}
function resetGrace() { gr.t = 0; gr.inDoor = false; gr.inT = 0; gr.door = null; }

// ---------- 寄らない ----------
// 扉ごとの、近づいてはいけない半径：売場とバックヤードの境目の扉（ベーカリーの裏、立入禁止の扉）は、プレイヤーが向こう側にいる間は KEEP_FAR
const border = doors.map(([x, z]) => { const t = tileAt(Math.floor(x), Math.floor(z)); return t === 'K' || regionAt(Math.floor(x), Math.floor(z)) === BORDER; });
// どれだけ扉に寄りすぎているか（0＝寄っていない）と、離れる向き
function crowd(x, z, far) {
  let sc = 0;
  doors.forEach(([dx, dz], i) => {
    const r = far && border[i] ? KEEP_FAR : KEEP_R, l = Math.hypot(x - dx, z - dz);
    if (l < r) sc += r - l;
  });
  return { sc };
}
// list：{ o, watched } の並び（o は x, z を持つ怪異）。prev：更新前の位置。hasLOS：さえぎる物がないか
function snapshot(list) { return list.map(({ o }) => [o.x, o.z]); }
function keepAway(list, prev, dt, hasLOS) {
  const preg = regionAt(Math.floor(p.x), Math.floor(p.z));
  list.forEach(({ o, watched }, i) => {
    const reg = regionAt(Math.floor(o.x), Math.floor(o.z)), far = reg && preg && reg !== preg;
    const now = crowd(o.x, o.z, far);
    if (!now.sc) return;
    const dp = Math.hypot(p.x - o.x, p.z - o.z);
    if (!far && dp < CHASE_R && hasLOS(o.x, o.z, p.x, p.z)) return;   // 近くの見えているプレイヤーを追っている：通ってよい
    const [px, pz] = prev[i];
    if (now.sc > crowd(px, pz, far).sc + 1e-6) {                        // 扉へ寄ろうとした：戻す
      o.x = px; o.z = pz;
      // うろつく怪異は、行き先を選び直させる（扉の前で足ぶみしたままにならないように）
      if ('underT' in o) { o.tx = o.x; o.tz = o.z; }                     // カサカサさん（天井）
      else if ('tx' in o) { o.tx = undefined; if (o.dx !== undefined) { o.dx = -o.dx; o.dy = -o.dy; } }
    }
    if (watched) return;
    // 扉から遠ざける：となりのマス（同じ領域の床）のうち、一番扉から離れられるマスの中心へ歩かせる（壁は抜けない）
    const cx = Math.floor(o.x), cz = Math.floor(o.z);
    let best = null, bs = crowd(o.x, o.z, far).sc;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz;
      if (isSolid(nx, nz) || regionAt(nx, nz) !== reg || tileAt(nx, nz) === 'P' || tileAt(nx, nz) === 'K') continue;
      const sc = crowd(nx + .5, nz + .5, far).sc; if (sc < bs - 1e-6) { bs = sc; best = [nx + .5, nz + .5]; }
    }
    if (!best) best = [cx + .5, cz + .5];   // となりも同じなら、マスの真ん中へ
    const l = Math.hypot(best[0] - o.x, best[1] - o.z);
    if (l > 1e-3) { const st = Math.min(l, PUSH * dt); o.x += (best[0] - o.x) / l * st; o.z += (best[1] - o.z) / l * st; }
  });
}
export { inSealedPharm, SPAWN_R, KEEP_R, KEEP_FAR, CHASE_R, GRACE_SEC, GRACE_DIST, doors, isDoorCell, nearestDoor, spawnOk, updateGrace, resetGrace, gr as grace, snapshot, keepAway };
