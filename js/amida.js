// 異界のあみだくじ（2026-12-21、まろ案「異界化して、あみだくじみたいな通路に」。のしのしさまのチェイスの間だけ）
// - バタンと同時に、バックヤードが赤黒く染まり、床から薄い肉の壁がせり上がる。売場に出ると沈んで、元の色に戻る
// - 上の長い通路（1・2行目、2マス幅）は、真ん中の仕切りで2本の道に分かれる。それぞれの道に行き止まりが DEAD_TOP か所（壁ぞいの段ボールの山も行き止まり）、
//   仕切りのすき間（あみだの横線）が RUNG_TOP か所（通りぬけに要る所には必ず1つ置く）。正しいすき間で乗りかえないと、行き止まりにぶつかる
// - 左の縦の通路（1〜3列、3マス幅）は2枚の仕切りで3本に分かれ、ベーカリーの裏の扉につながるのは真ん中の1本だけ
// - 壁はマスの境目に立つ薄い板（map.js の thinWalls）。プレイヤーだけが当たる。のしのしさまは乗りこえる（js/nosi.js、CLIMB_SEC）
// - 置くたびに、いまの位置からベーカリーの裏の扉まで、必ず行けるのを確かめる（だめなら作りなおす）
// - ミニマップには出さない（異界の通路は地図に載らない）
// - 今までの段ボールのバリケード（js/rooms.js の blockRoutes）の代わり
import * as THREE from '../vendor/three.module.js';
import { W, D, tileAt, isSolid, regionAt, BACK, thinWalls } from './map.js';
import { scene, ambient } from './scene.js';
import { pool } from './lights.js';
import { p } from './state.js';
import { thud, tone, burst } from './sound.js';
import { resetPath } from './monster.js';

// ---------- 数値（案） ----------
const TOP = { y1: 1, y2: 2, x0: 4, x1: 69 };   // 上の通路の仕切り（1行目と2行目の境目、4〜69列）
const COL = { x0: 1, x1: 3, y0: 4, y1: 17 };   // 左の縦の通路（1〜3列、4〜17行）。入口は (3,3) の扉、出口は (2,18) のベーカリーの裏の扉
const GOAL = [2, 17];   // ベーカリーの裏の扉 (2,18) の手前のマス（扉のマス自体は閉まっている扱いのことがあるので）
const RUNG_TOP = [7, 9], RUNG_GAP = 4;          // 上の通路のすき間の数（7〜9）、すき間どうしの最小の間かく（マス）
const DEAD_TOP = [2, 3];                        // 上の通路の、1本の道あたりの行き止まりの数
const RUNG_COL = [2, 3], DEAD_COL = 1;          // 左の通路：仕切り1枚あたりのすき間の数、両わきの道1本あたりの行き止まり
const RISE_SEC = 1.0, TINT_SEC = 1.5;           // 壁がせり上がる秒数、色が変わる秒数
const WALL_H = 2.7, THICK = 0.12;

// ---------- 見た目 ----------
const mat = new THREE.MeshLambertMaterial({ color: 0x3a0b0d, emissive: 0x3a0606, emissiveIntensity: 0.5 });   // 暗い肉の色。どくどく脈打つ（updateAmida）
const group = new THREE.Group(); group.visible = false; scene.add(group);
const BASE = { fog: new THREE.Color(0x050508), amb: new THREE.Color(0x6670a0), lamp: new THREE.Color(0xdbeaff) };
const IKAI = { fog: new THREE.Color(0x1c0305), amb: new THREE.Color(0xb03838), lamp: new THREE.Color(0xff5040) };

// ---------- 状態 ----------
const A = { on: false, t: 0, tint: 0, edges: new Set() };
const idx = (x, y) => x + y * W;
const ek = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
const ri = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));
// (ax,ay) と (bx,by) のあいだに壁があるか（となりのマスどうし）
const wallBetween = (ax, ay, bx, by) => A.on && A.edges.has(ek(idx(ax, ay), idx(bx, by)));

// 壁の場所を決める。edges は "マス-マス" のキー、boxes は当たりの箱
function layout() {
  const edges = new Set(), boxes = [];
  const add = (ax, ay, bx, by) => {
    edges.add(ek(idx(ax, ay), idx(bx, by)));
    if (ay === by) boxes.push({ cx: Math.max(ax, bx), cz: ay + .5, sx: THICK, sz: 1.02 });   // 横どうしの境目：縦の板
    else boxes.push({ cx: ax + .5, cz: Math.max(ay, by), sx: 1.02, sz: THICK });            // 上下の境目：横の板
  };
  const pick = (n, lo, hi, gap, avoid = []) => {   // lo〜hi から n 個、おたがい gap 以上はなして（avoid とは2マス以上）
    const out = [];
    for (let i = 0; i < 200 && out.length < n; i++) { const v = lo + Math.floor(Math.random() * (hi - lo + 1)); if (!out.some(u => Math.abs(u - v) < gap) && !avoid.some(u => Math.abs(u - v) < 2)) out.push(v); }
    return out;
  };
  // 上の通路：それぞれの道の行き止まりを先に決めて、通りぬけられるように、すき間（乗りかえ）を置く
  // 「ふさがり」{ e, r }＝r 行目の道は、e 列と e+1 列のあいだを通れない。壁ぞいの段ボールの山（通れないマス）も、ふさがりとして数える
  const lanes = [TOP.y1, TOP.y2], solid = (x, r) => isSolid(x, r);
  const blocks = [];
  for (const r of lanes) for (let x = TOP.x0; x <= TOP.x1; x++) if (solid(x, r)) blocks.push({ e: x - 1, r }, { e: x, r });
  const shut = (e, r) => blocks.some(b => b.e === e && b.r === r);
  const dead = [];
  for (const r of lanes) {
    const o = lanes.find(u => u !== r);
    for (const e of pick(ri(DEAD_TOP), TOP.x0 + 2, TOP.x1 - 2, 6)) {
      if (shut(e, o) || shut(e, r)) continue;   // 両方の道が同じ所でふさがるのと、もうふさがっている所はやめる
      dead.push({ e, r }); blocks.push({ e, r });
    }
  }
  blocks.sort((a, b) => b.e - a.e);   // 右（事務所の側）から左へ進む順
  const rungs = new Set(), canRung = x => x > TOP.x0 && x < TOP.x1 && !solid(x, TOP.y1) && !solid(x, TOP.y2);
  for (let i = 1; i < blocks.length; i++) {
    const a = blocks[i - 1], b = blocks[i];
    if (a.r === b.r) continue;
    if (a.e === b.e) return null;   // 同じ所で両方ふさがる
    if ([...rungs].some(c => c >= b.e + 1 && c <= a.e)) continue;   // もう乗りかえられる
    const c = [];
    for (let x = b.e + 1; x <= a.e; x++) if (canRung(x)) c.push(x);
    if (!c.length) return null;
    rungs.add(c[Math.floor(Math.random() * c.length)]);
  }
  const want = ri(RUNG_TOP);
  for (let i = 0; i < 300 && rungs.size < want; i++) {   // 足りない分は、ほかのすき間から RUNG_GAP 以上はなして足す
    const x = TOP.x0 + 1 + Math.floor(Math.random() * (TOP.x1 - TOP.x0 - 1));
    if (canRung(x) && ![...rungs].some(u => Math.abs(u - x) < RUNG_GAP)) rungs.add(x);
  }
  for (let x = TOP.x0; x <= TOP.x1; x++) if (!rungs.has(x)) add(x, TOP.y1, x, TOP.y2);
  for (const { e, r } of dead) add(e, r, e + 1, r);
  // 左の縦の通路：2枚の仕切り（1|2列、2|3列）と、それぞれの道の行き止まり
  for (const x of [COL.x0, COL.x0 + 1]) {
    const r = pick(ri(RUNG_COL), COL.y0 + 1, COL.y1 - 1, 3);
    for (let y = COL.y0; y <= COL.y1; y++) if (!r.includes(y)) add(x, y, x + 1, y);
  }
  for (const x of [COL.x0, COL.x1]) for (const y of pick(DEAD_COL, COL.y0 + 1, COL.y1 - 2, 1)) add(x, y, x, y + 1);   // 行き止まりは両わきの道だけ（両わきは下でも行き止まり）
  return { edges, boxes };
}
// いまの位置からゴールまで、壁をよけて歩いて行けるか（歩数。行けなければ -1）
function pathLen(edges, from) {
  const ok = (x, y) => x >= 0 && y >= 0 && x < W && y < D && !isSolid(x, y) && regionAt(x, y) === BACK;
  const seen = new Map([[idx(...from), 0]]), q = [from];
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i], d = seen.get(idx(x, y)); if (x === GOAL[0] && y === GOAL[1]) return d;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, n = idx(nx, ny);
      if (seen.has(n) || !ok(nx, ny) || edges.has(ek(idx(x, y), n))) continue;
      seen.set(n, d + 1); q.push([nx, ny]);
    }
  }
  return -1;
}

function build(boxes) {
  group.clear();
  for (const b of boxes) {
    const g = new THREE.BoxGeometry(b.sx, WALL_H, b.sz); g.translate(0, WALL_H / 2, 0);
    const m = new THREE.Mesh(g, mat); m.position.set(b.cx, 0, b.cz); group.add(m);
  }
}
function setOn() {
  off(true);
  const from = [Math.floor(p.x), Math.floor(p.z)];
  let best = null;
  for (let i = 0; i < 80; i++) {   // いくつか作ってみる（1回の確かめは1ms未満）
    const l = layout(), n = l ? pathLen(l.edges, from) : -1;
    if (n > 0 && (!best || n > best.n)) best = { ...l, n };   // 行ける中で、いちばん遠回りになるもの
  }
  if (!best) return false;   // 作れなかったとき（まずない）は、壁なしで追ってくる
  A.edges = best.edges; thinWalls.length = 0; thinWalls.push(...best.boxes); build(best.boxes);
  A.on = true; A.t = 0; group.visible = true; group.scale.y = 0.01; resetPath();
  thud(1); tone({ freq: 40, type: 'sawtooth', dur: 1.4, vol: 0.18, slide: 0.6 }); burst({ vol: 0.25, freq: 120, q: 0.6, dur: 1.2, type: 'lowpass' });
  return true;
}
function off(now = false) {
  A.on = false; A.edges = new Set(); thinWalls.length = 0; resetPath();
  if (now) { group.visible = false; group.clear(); A.tint = 0; applyTint(); }
}
function applyTint() {
  const k = A.tint * A.tint * (3 - 2 * A.tint);
  scene.fog.color.copy(BASE.fog).lerp(IKAI.fog, k); scene.background.copy(scene.fog.color);
  ambient.color.copy(BASE.amb).lerp(IKAI.amb, k);
  pool.forEach(l => l.color.copy(BASE.lamp).lerp(IKAI.lamp, k));
}
// 毎コマ：壁がせり上がる・沈む、色が変わる、壁が脈打つ
function updateAmida(dt) {
  if (!A.on && A.tint <= 0 && !group.visible) return;
  A.t += dt;
  const target = A.on ? 1 : 0;
  A.tint = Math.max(0, Math.min(1, A.tint + Math.sign(target - A.tint) * dt / TINT_SEC)); applyTint();
  if (group.visible) {
    const s = A.on ? Math.min(1, A.t / RISE_SEC) : Math.max(0, group.scale.y - dt / RISE_SEC);
    group.scale.y = Math.max(0.01, s);
    if (!A.on && s <= 0) { group.visible = false; group.clear(); }
    mat.emissiveIntensity = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(performance.now() / 260));   // どくん、どくん
  }
}
export { setOn as amidaOn, off as amidaOff, updateAmida, wallBetween, A as amida, layout as amidaLayout, pathLen as amidaPath };
