// 床をたどる道の計算（追加の怪異で使う）
import { W, D, tileAt, isSolid, regionAt } from './map.js';
import { spawnOk, inSealedPharm } from './doorguard.js';
import { G } from './state.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const cellOk = (x, y, reg) => x >= 0 && y >= 0 && x < W && y < D && !isSolid(x, y) && regionAt(x, y) === reg;
// (cx, cy) からの歩数。その領域だけ
function bfsFrom(cx, cy, reg, out = new Int16Array(W * D)) {
  out.fill(-1); if (!cellOk(cx, cy, reg)) return out;
  const q = [cx + cy * W]; out[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i], x = c % W, y = (c / W) | 0;
    for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy, n = nx + ny * W; if (cellOk(nx, ny, reg) && out[n] < 0) { out[n] = out[c] + 1; q.push(n); } }
  }
  return out;
}
// 歩数の表で、1歩近づくマスの中心。なければ null
function nextStep(dist, x, z) {
  const mx = Math.floor(x), my = Math.floor(z), cur = dist[mx + my * W];
  if (cur <= 0) return null;
  for (const [dx, dy] of DIRS) { const nx = mx + dx, ny = my + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < D && dist[nx + ny * W] === cur - 1) return [nx + .5, ny + .5]; }
  return null;
}
// (x, z) から (tx, tz) へ、速さ sp で進める
function stepTo(o, tx, tz, sp, dt) {
  const l = Math.hypot(tx - o.x, tz - o.z); if (l < 1e-4) return true;
  const st = Math.min(l, sp * dt); o.x += (tx - o.x) / l * st; o.z += (tz - o.z) / l * st; return st >= l;
}
// 通路をうろつく：まっすぐ進み、行き止まりや分かれ道でときどき曲がる（引き返すのは最後の手段）
function wander(o, reg, sp, dt, turnP = 0.25) {
  if (o.tx === undefined || Math.hypot(o.tx - o.x, o.tz - o.z) < 1e-3) {
    const x = Math.floor(o.x), y = Math.floor(o.z);
    const opts = DIRS.filter(([dx, dy]) => cellOk(x + dx, y + dy, reg) && tileAt(x + dx, y + dy) !== 'P' && !(dx === -o.dx && dy === -o.dy));
    const straight = opts.find(([dx, dy]) => dx === o.dx && dy === o.dy);
    const d = straight && Math.random() > turnP ? straight : opts.length ? opts[Math.floor(Math.random() * opts.length)] : [-(o.dx || 1), -(o.dy || 0)];
    if (!cellOk(x + d[0], y + d[1], reg)) { o.tx = x + .5; o.tz = y + .5; o.dx = -o.dx || 0; o.dy = -o.dy || 0; return; }
    o.dx = d[0]; o.dy = d[1]; o.tx = x + d[0] + .5; o.tz = y + d[1] + .5;
  }
  stepTo(o, o.tx, o.tz, sp, dt);
}
// その領域の床から、条件に合うマスをランダムに1つ
// 扉の出待ち禁止（js/doorguard.js。のしのしさまのイベント中だけ）：扉から5m以内には出さない。そこしかなければ、しかたなく扉の近くも使う。薬局の中は、いつも出さない
// 棚から浮かび上がった怪異（js/emerge.js）は、G.spawnCell に決めた場所へそのまま出す
function randomFloor(reg, ok = () => true) {
  if (G.spawnCell) return G.spawnCell;
  const c = [], near = [];
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if ((tileAt(x, y) === '_' || tileAt(x, y) === 'B') && cellOk(x, y, reg) && ok(x, y) && !inSealedPharm(x, y)) (spawnOk(x, y) ? c : near).push([x, y]);
  const a = c.length ? c : near;
  return a.length ? a[Math.floor(Math.random() * a.length)] : null;
}
export { DIRS, cellOk, bfsFrom, nextStep, stepTo, wander, randomFloor };

// しつこく追わない：近くで追いかけ続けて CHASE_MAX 秒たったら、GIVEUP_SEC 秒のあいだ離れていく（ゆか、ヒタヒタさんは使わない）
const CHASE_MAX = 60, GIVEUP_SEC = 20;
// chasing：いま追いかけているか。あきらめて離れている間は true を返す
function chaseTick(o, chasing, dt) {
  if (o.giveup > 0) { o.giveup -= dt; if (o.giveup <= 0) { o.giveup = 0; o.chaseT = 0; } return true; }
  if (chasing) { o.chaseT = (o.chaseT || 0) + dt; if (o.chaseT >= CHASE_MAX) { o.giveup = GIVEUP_SEC; return true; } }
  else o.chaseT = Math.max(0, (o.chaseT || 0) - dt * 2);   // 追っていない間は、ゆっくり戻る
  return false;
}
function resetChase(o) { o.chaseT = 0; o.giveup = 0; }
// 歩数の表で、1歩遠ざかるマスの中心（同じ領域だけ）。なければ null
function awayStep(dist, x, z, reg) {
  const mx = Math.floor(x), my = Math.floor(z), cur = dist[mx + my * W];
  if (cur < 0) return null;
  const c = DIRS.map(([dx, dy]) => [mx + dx, my + dy]).filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < W && ny < D && dist[nx + ny * W] > cur && regionAt(nx, ny) === reg);
  if (!c.length) return null;
  const [nx, ny] = c[Math.floor(Math.random() * c.length)]; return [nx + .5, ny + .5];
}
export { CHASE_MAX, GIVEUP_SEC, chaseTick, resetChase, awayStep };

// 音で怪異を呼び寄せる（ぴとぴとさんの水滴）。r の中にいる怪異が、t 秒の間 (x, z) へ集まる
const lure = { x: 0, z: 0, r: 0, t: 0 };
function setLure(x, z, r, t = 10) { Object.assign(lure, { x, z, r, t }); }
function lureFor(o) { return lure.t > 0 && Math.hypot(o.x - lure.x, o.z - lure.z) < lure.r ? lure : null; }
export { lure, setLure, lureFor };
