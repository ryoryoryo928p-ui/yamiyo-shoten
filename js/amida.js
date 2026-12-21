// 異界のあみだ（2026-12-21、まろ案「異界化して、あみだくじみたいな通路に」→「通路狭いし、元の通路を使わなくてもいい」で別の空間に。まろOK）
// のしのしさまのチェイスの間だけ。店の地図の外（OX, OZ から）に、赤黒い別の空間を組み立てて、そこへ飛ばす
// - 縦の道が LANES 本（1本の幅 LW m、あいだの壁 WW m）、奥行き DEPTH m。となり合う道のあいだに、横線（壁のすき間、2m）が RUNG 本ずつ、毎回ランダム
// - 奥まで抜けられる道は1本だけ（毎回ランダム）。ほかの道の奥は行き止まり。奥の扉をくぐると、ベーカリーの裏の扉から売場に出る（js/nosi.js）
// - スタートは真ん中の道の手前。のしのしさまは後ろの床から浮かび上がって、追ってくる。間の壁は乗りこえる（CLIMB_SEC、js/nosi.js）
// - 中にいる間は、霧・環境光の色が赤黒くなり、壁がどくどく脈打つ。ミニマップは赤いノイズ（js/minimap.js）
// - 当たり判定：中にいる間は、map.js の altSolid.fn で、この空間のマスだけを見る
import * as THREE from '../vendor/three.module.js';
import { altSolid, RAD, H } from './map.js';
import { scene, ambient } from './scene.js';
import { pool } from './lights.js';
import { p, G } from './state.js';
import { thud, tone, burst } from './sound.js';

// ---------- 数値（案、まろOK） ----------
const LANES = 5, LW = 2, WW = 1, DEPTH = 40;   // 道の本数、道の幅、あいだの壁の厚さ、奥行き（m）
const RUNG = [4, 6], RUNG_H = 2, RUNG_GAP = 5, RUNG_FROM = 8;   // 横線の数（となりの道との間ごと）、横線の幅、横線どうしの最小の間かく、手前から何m先から置くか
const START_ROW = 5;                            // スタートの位置（手前から何m）。のしのしさまは1.5m の所から出る
const TINT_SEC = 0.6;                           // 色が変わる秒数（暗転にかくれる）
const OX = 140, OZ = 2;                         // この空間の置き場所（店の地図 84×33 の外。霧で店は見えない）
const COLS = 2 + LANES * LW + (LANES - 1) * WW, ROWS = DEPTH + 3;   // 外の壁こみのマス数。0行目＝後ろの壁、1〜DEPTH行＝道、DEPTH+1行＝扉、DEPTH+2行＝扉の奥の壁

// ---------- 見た目 ----------
const fleshM = new THREE.MeshLambertMaterial({ color: 0x3a0b0d, emissive: 0x3a0606, emissiveIntensity: 0.5 });
const floorM = new THREE.MeshLambertMaterial({ color: 0x1e0708, emissive: 0x120202, emissiveIntensity: 1 });
const ceilM = new THREE.MeshBasicMaterial({ color: 0x0c0203 });
const doorM = new THREE.MeshLambertMaterial({ color: 0x8a7a62 });
const leakM = new THREE.MeshBasicMaterial({ color: 0xffe2b0 });
const group = new THREE.Group(); group.visible = false; scene.add(group);
const BASE = { fog: new THREE.Color(0x050508), amb: new THREE.Color(0x6670a0), lamp: new THREE.Color(0xdbeaff) };
const IKAI = { fog: new THREE.Color(0x1c0305), amb: new THREE.Color(0xb03838), lamp: new THREE.Color(0xff5040) };
// 赤い暗転（入るとき・出るとき）
const veil = document.createElement('div');
veil.style.cssText = 'position:fixed;inset:0;background:radial-gradient(circle,#3a0000 0%,#000 75%);opacity:0;pointer-events:none;z-index:4;transition:none';
document.body.appendChild(veil);

// ---------- 状態 ----------
const A = { on: false, tint: 0, cells: null, goal: 0, rungs: [], fade: null };
const laneCols = i => [1 + i * (LW + WW), 1 + i * (LW + WW) + LW - 1];   // 道 i のマスの列（左右）
const isWallCol = c => c > 0 && c < COLS - 1 && (c - 1) % (LW + WW) === LW;   // 道どうしのあいだの壁の列
const cellAt = (c, r) => (!A.cells || c < 0 || r < 0 || c >= COLS || r >= ROWS) ? 1 : A.cells[r * COLS + c];   // 0＝床、1＝外の壁、2＝間の壁（のしのしさまは乗りこえる）、3＝扉（くぐると出口）
const toCell = (x, z) => [Math.floor(x - OX), Math.floor(z - OZ)];

function layout() {
  const cells = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const outer = c === 0 || c === COLS - 1 || r === 0 || r >= DEPTH + 1;
    cells[r * COLS + c] = outer ? 1 : isWallCol(c) ? 2 : 0;
  }
  const rungs = [];
  for (let w = 0; w < LANES - 1; w++) {
    const c = laneCols(w)[1] + 1, n = RUNG[0] + Math.floor(Math.random() * (RUNG[1] - RUNG[0] + 1)), rows = [];
    for (let i = 0; i < 300 && rows.length < n; i++) {
      const r = RUNG_FROM + Math.floor(Math.random() * (DEPTH - RUNG_FROM - RUNG_H));
      if (!rows.some(u => Math.abs(u - r) < RUNG_GAP)) rows.push(r);
    }
    for (const r of rows) for (let k = 0; k < RUNG_H; k++) cells[(r + k) * COLS + c] = 0;
    rungs.push(rows.sort((a, b) => a - b));
  }
  const goal = Math.floor(Math.random() * LANES);
  for (const c of laneCols(goal)) cells[(DEPTH + 1) * COLS + c] = 3;
  return { cells, rungs, goal };
}

function build() {
  group.clear();
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); group.add(o); return o; };
  box(COLS, 0.1, ROWS, floorM, OX + COLS / 2, -0.05, OZ + ROWS / 2);
  box(COLS, 0.1, ROWS, ceilM, OX + COLS / 2, H + 0.05, OZ + ROWS / 2);
  // 壁：列ごとに、続いているマスをまとめて1枚の箱にする（扉のマスはあける）
  for (let c = 0; c < COLS; c++) {
    let r0 = -1;
    for (let r = 0; r <= ROWS; r++) {
      const v = r < ROWS ? cellAt(c, r) : 0, wall = v === 1 || v === 2;
      if (wall && r0 < 0) r0 = r;
      if (!wall && r0 >= 0) { box(1, H, r - r0, fleshM, OX + c + .5, H / 2, OZ + (r0 + r) / 2); r0 = -1; }
    }
  }
  // 奥の扉：ふつうの店の扉。すき間から店の明かりがもれる
  const [c0] = laneCols(A.goal), dz = OZ + DEPTH + 1.6;
  box(LW - 0.1, 2.05, 0.08, doorM, OX + c0 + LW / 2, 1.025, dz);
  box(LW - 0.1, 0.04, 0.02, leakM, OX + c0 + LW / 2, 0.03, dz - 0.05);
  box(0.03, 2.0, 0.02, leakM, OX + c0 + LW / 2, 1.0, dz - 0.05);
}

// 当たり判定（体の円と、この空間の壁のマス）
function solidAt(nx, nz) {
  for (let cz = Math.floor(nz - RAD); cz <= Math.floor(nz + RAD); cz++)
    for (let cx = Math.floor(nx - RAD); cx <= Math.floor(nx + RAD); cx++) {
      const v = cellAt(cx - OX, cz - OZ); if (v !== 1 && v !== 2) continue;
      const qx = Math.max(cx, Math.min(nx, cx + 1)), qz = Math.max(cz, Math.min(nz, cz + 1));
      if ((nx - qx) ** 2 + (nz - qz) ** 2 < RAD * RAD) return true;
    }
  return false;
}

// のしのしさまの道さがし：プレイヤーのマスからの歩数（間の壁も通れる。外の壁は通れない）
const dist = new Int16Array(COLS * ROWS);
let distFor = -1;
function distFrom(x, z) {
  const [c, r] = toCell(x, z), k = r * COLS + c;
  if (k === distFor) return dist;
  distFor = k; dist.fill(-1);
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return dist;
  const q = [k]; dist[k] = 0;
  for (let i = 0; i < q.length; i++) {
    const cur = q[i], cc = cur % COLS, rr = (cur / COLS) | 0;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = cc + dc, nr = rr + dr, n = nr * COLS + nc, v = cellAt(nc, nr);
      if (v === 1 || dist[n] >= 0) continue;
      dist[n] = dist[cur] + 1; q.push(n);
    }
  }
  return dist;
}
// 次に向かう所（ワールド座標）と、間の壁を乗りこえ中か、プレイヤーまでの歩数（m）
function chaseStep(nx, nz) {
  const d = distFrom(p.x, p.z), [c, r] = toCell(nx, nz), cur = (c >= 0 && r >= 0 && c < COLS && r < ROWS) ? d[r * COLS + c] : -1;
  const here = cellAt(c, r) === 2;
  if (cur <= 0) return { tx: p.x, tz: p.z, climb: here, steps: Math.max(0, cur) };
  for (const [dc, dr] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
    const nc = c + dc, nr = r + dr;
    if (nc >= 0 && nr >= 0 && nc < COLS && nr < ROWS && d[nr * COLS + nc] === cur - 1)
      return { tx: OX + nc + .5, tz: OZ + nr + .5, climb: here || cellAt(nc, nr) === 2, steps: cur };
  }
  return { tx: p.x, tz: p.z, climb: here, steps: cur };
}

// 赤い暗転：inSec 秒で暗くなり、mid() を呼んで、outSec 秒で明ける
function veilFade(inSec, outSec, mid) { A.fade = { t: 0, inSec, outSec, mid, done: false }; }

function enter() {
  const l = layout(); A.cells = l.cells; A.rungs = l.rungs; A.goal = l.goal; distFor = -1;
  build(); group.visible = true; A.on = true; G.ikai = true;
  altSolid.fn = solidAt;
  const [c0] = laneCols(Math.floor(LANES / 2));
  p.x = OX + c0 + LW / 2; p.z = OZ + START_ROW + .5; p.yaw = Math.PI; p.pitch = 0;   // 奥（z の大きい方）を向く
  thud(1); tone({ freq: 40, type: 'sawtooth', dur: 1.4, vol: 0.18, slide: 0.6 }); burst({ vol: 0.25, freq: 120, q: 0.6, dur: 1.2, type: 'lowpass' });
}
// 出る：to＝{ x, z, yaw } に置く
function leave(to) {
  A.on = false; G.ikai = false; altSolid.fn = null; group.visible = false; group.clear(); distFor = -1;
  if (to) { p.x = to.x; p.z = to.z; p.yaw = to.yaw; p.pitch = 0; }
}
// 片づけ（やり直し・怪異 OFF など）：暗転も色もすぐ戻す
function clear() { if (A.on) leave(null); A.fade = null; veil.style.opacity = 0; A.tint = 0; applyTint(); }
const atExit = () => { if (!A.on) return false; const [c, r] = toCell(p.x, p.z); return cellAt(c, r) === 3; };
const spawnSpot = () => { const [c0] = laneCols(Math.floor(LANES / 2)); return { x: OX + c0 + LW / 2, z: OZ + 1.5 }; };

function applyTint() {
  const k = A.tint * A.tint * (3 - 2 * A.tint);
  scene.fog.color.copy(BASE.fog).lerp(IKAI.fog, k); scene.background.copy(scene.fog.color);
  ambient.color.copy(BASE.amb).lerp(IKAI.amb, k);
  pool.forEach(l => l.color.copy(BASE.lamp).lerp(IKAI.lamp, k));
}
// 毎コマ：暗転、色、壁の脈
function updateAmida(dt) {
  const f = A.fade;
  if (f) {
    f.t += dt;
    if (f.t < f.inSec) veil.style.opacity = f.t / f.inSec;
    else {
      if (!f.done) { f.done = true; f.mid(); }
      veil.style.opacity = Math.max(0, 1 - (f.t - f.inSec) / f.outSec);
      if (f.t >= f.inSec + f.outSec) { A.fade = null; veil.style.opacity = 0; }
    }
  }
  const target = A.on ? 1 : 0;
  if (A.tint !== target) { A.tint = Math.max(0, Math.min(1, A.tint + Math.sign(target - A.tint) * dt / TINT_SEC)); applyTint(); }
  if (A.on) fleshM.emissiveIntensity = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(performance.now() / 260));   // どくん、どくん
}
export { A as amida, enter as amidaEnter, leave as amidaLeave, clear as amidaClear, veilFade, updateAmida, atExit, chaseStep, spawnSpot, cellAt as ikaiCell, toCell as ikaiToCell, OX as IKAI_OX, OZ as IKAI_OZ };
