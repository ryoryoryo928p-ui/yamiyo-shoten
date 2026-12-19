// 怪異が「飲料とお酒の棚」から浮かび上がって出てくる（2026-12-19、まろ「どこでもかんでも湧いて落ちてきても怖くないし意味がわからん。ドリンクとか酒コーナーの棚から浮かび上がるのがいい」）
// - 出る場所：飲料 b・お酒 g の棚に面した、店内の床だけ。まろから歩いて25マス以上はなれた所（いままでの条件のまま）
// - 流れ（約2.6秒）：瓶や缶がカタカタ鳴って棚の明かりがちらつく → 棚の中から黒い影がにじみ出て浮かび上がる → 棚の前の床へ降りる → 本物の怪異に入れかわる
// - 浮かんでいる間は、ただの影なので当たらない
// - 扉の出待ち禁止（js/doorguard.js、のしのしさまのイベント中だけ）と、薬局のテープの中に出さない決まりは、そのまま守る
import * as THREE from '../vendor/three.module.js';
import { W, D, tileAt, regionAt, isSolid, STORE } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { bfsFrom } from './grid.js';
import { spawnOk, inSealedPharm } from './doorguard.js';
import { tone, spatial } from './sound.js';

const MIN_STEPS = 25, DUR = 2.6, RISE0 = 0.6, RISE1 = 1.6, FADE = 0.3;   // 数値（案）
const SHELF_KINDS = { b: '飲料', g: 'お酒' };
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// 棚に面した床：[床x, 床y, 棚x, 棚y, 種類]。地図は変わらないので、最初に1回だけ集める
let spots = null;
function allSpots() {
  if (spots) return spots;
  spots = [];
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    if (tileAt(x, y) !== '_' || isSolid(x, y) || regionAt(x, y) !== STORE) continue;
    for (const [dx, dy] of DIRS) { const k = tileAt(x + dx, y + dy); if (SHELF_KINDS[k]) { spots.push([x, y, x + dx, y + dy, k]); break; } }
  }
  return spots;
}
// 出る場所を1つ選ぶ。なければ null（そのときは、いままでの出方にもどす）
function pickShelfSpot(minSteps = MIN_STEPS) {
  const d = bfsFrom(Math.floor(p.x), Math.floor(p.z), STORE);
  const all = allSpots().filter(([x, y]) => !inSealedPharm(x, y) && d[x + y * W] >= 0);
  const pick = a => a.length ? a[Math.floor(Math.random() * a.length)] : null;
  for (const min of [minSteps, 12]) {
    const far = all.filter(([x, y]) => d[x + y * W] >= min);
    const ok = far.filter(([x, y]) => spawnOk(x, y));   // のしのしさまのイベント中は、扉から5m以内に出ない
    const c = pick(ok) || pick(far); if (c) return c;
  }
  return null;
}

// 黒い影（人の形がにじんだもの）
function shadowTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  const grad = (x, y, r) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(0,0,0,1)'); q.addColorStop(0.75, 'rgba(0,0,0,1)'); q.addColorStop(1, 'rgba(0,0,0,0)'); return q; };
  g.fillStyle = grad(32, 24, 18); g.fillRect(0, 0, 64, 60);                      // 頭
  g.fillStyle = grad(32, 72, 34); g.fillRect(0, 30, 64, 98);                     // 体
  g.fillStyle = 'rgba(255,50,40,1)'; g.fillRect(25, 22, 4, 2); g.fillRect(36, 22, 4, 2);   // 目のような赤い点
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const TEX = shadowTex();
const list = [];
let seen = -1;

// 棚から浮かび上がらせる。終わったら onDone(x, y) を呼ぶ（そこで本物の怪異を出す）
function emergeFrom(spot, onDone) {
  const [fx, fy, sx, sy, kind] = spot;
  const mat = new THREE.MeshBasicMaterial({ map: TEX, transparent: true, opacity: 0, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.9), mat); mesh.visible = false; scene.add(mesh);
  const light = new THREE.PointLight(0xc8d8ff, 0, 5, 2); light.position.set(sx + .5, 2.2, sy + .5); scene.add(light);
  // 影は、棚の面（床側のきわ）から、にじみ出るように出る
  const ix = sx + .5 + (fx - sx) * 0.56, iz = sy + .5 + (fy - sy) * 0.56;
  const e = { fx, fy, ix, iz, kind, t: 0, mesh, mat, light, onDone, clinkT: 0 };
  list.push(e);
  return e;
}
function clink(e, low) {
  const s = spatial(e.ix, e.iz, 45); if (s.vol <= 0.01) return;
  if (low) { tone({ freq: 70, type: 'sawtooth', dur: 1.0, vol: 0.08 * s.vol + 0.03, slide: 0.6, pan: s.pan }); return; }
  const f = e.kind === 'g' ? 2600 + Math.random() * 1400 : 1500 + Math.random() * 900;   // 瓶は高く、缶は少し低く
  tone({ freq: f, type: 'triangle', dur: 0.05, vol: 0.06 * s.vol, slide: 0.9, pan: s.pan });
}
function remove(e) { scene.remove(e.mesh); scene.remove(e.light); e.mesh.geometry.dispose(); e.mat.dispose(); list.splice(list.indexOf(e), 1); }
function clearEmerge() { while (list.length) remove(list[0]); }

function updateEmerge(dt) {
  if (seen !== G.startTime) { seen = G.startTime; clearEmerge(); }   // やり直したら、浮かびかけの影は消す
  if (G.state !== 'play') return;                                     // 止まっている間は、影も止まる
  for (const e of [...list]) {
    e.t += dt;
    const t = e.t;
    // カタカタ（浮かび上がるまで）
    if (t < RISE1 && (e.clinkT -= dt) <= 0) { e.clinkT = 0.06 + Math.random() * 0.16; clink(e); }
    if (!e.lowDone && t >= RISE1) { e.lowDone = true; clink(e, true); }
    // 棚の明かりがちらつく
    e.light.intensity = t < RISE1 + 0.3 ? (Math.random() < 0.5 ? 0 : 2.5 + Math.random() * 2) : 0;
    // 影
    let x = e.ix, z = e.iz, y = -0.6, op = 0;
    let wide = 1;
    if (t >= RISE0 && t < RISE1) { const k = (t - RISE0) / (RISE1 - RISE0), s = k * k * (3 - 2 * k); y = -0.6 + 1.9 * s; op = s; wide = 0.25 + 0.75 * s; }
    else if (t >= RISE1) {
      const k = Math.min(1, (t - RISE1) / (DUR - RISE1)), s = k * k * (3 - 2 * k);
      x = e.ix + (e.fx + .5 - e.ix) * s; z = e.iz + (e.fy + .5 - e.iz) * s; y = 1.3 - 0.35 * s;
      op = (t > DUR - FADE ? Math.max(0, (DUR - t) / FADE) : 1);
    }
    e.mesh.visible = op > 0.01; e.mat.opacity = op; e.mesh.scale.x = wide;   // 細くにじみ出て、だんだん人の幅になる
    e.mesh.position.set(x, y + Math.sin(t * 9) * 0.02, z);
    e.mesh.rotation.y = Math.atan2(p.x - x, p.z - z);
    if (t >= DUR) { remove(e); e.onDone(e.fx, e.fy); }
  }
}
const shelfName = k => SHELF_KINDS[k];

export { pickShelfSpot, emergeFrom, updateEmerge, clearEmerge, shelfName };
