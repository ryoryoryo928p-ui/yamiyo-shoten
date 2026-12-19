// カサカサさん（段階5、バックヤード）：人の顔に蜘蛛の手足。半ブロックくらい。天井を這う。8体（もとは4体。バックヤードに満遍なく散らす）
// 真下に約1秒いると落ちてくる（予兆あり。同時に落ちるのは1体まで）。当たると体力-1（もとは-2）。外れたら天井に戻る（答え22）
// 懐中電灯の光を0.5秒当てると、その個体は逃げて戻ってこない。姿は暗くても見える
import * as THREE from '../vendor/three.module.js';
import { OFFICE, W, D, H, EYE, tileAt, isSolid, regionAt, BACK } from './map.js';
import { scene, camera } from './scene.js';
import { G, p } from './state.js';
import { hurt } from './shop.js';
import { spatial, burst, thud } from './sound.js';
import { chaseTick, resetChase, GIVEUP_SEC, lure, lureFor } from './grid.js';
import { spawnOk } from './doorguard.js';

const COUNT = 8, DAMAGE = 1;
const UNDER_R = 0.6;          // 「真下」とみなす横の距離（m）
const DROP_AFTER = 1.0;       // 真下にいてから落ちるまで（秒）。0.4秒から予兆
const WARN_AT = 0.4;
const FALL_SEC = 0.35, CLIMB_SEC = 1.6;
const HIT_R = 0.75;           // 落ちたとき、これより近ければ当たる
const LIGHT_SEC = 0.5;        // 光を当て続けると逃げる秒数
const NOTICE = 7, SPEED_WANDER = 0.7, SPEED_CHASE = 1.5;   // 案：気づく距離、這う速さ
const CEIL = H - 0.12;

// ---------- 仮のドット絵（16×16）：白い人の顔に、黒い蜘蛛の脚が8本 ----------
const ART = [
  '..L..........L..',
  '...L........L...',
  'L...L......L...L',
  '.L...L....L...L.',
  '..L...ffff...L..',
  '...LLffffffLL...',
  '.....fEffEf.....',
  'LLLLLfEffEfLLLLL',
  '.....ffffff.....',
  '...LLffmmffLL...',
  '..L..fmMMmf..L..',
  '.L....ffff....L.',
  'L...L......L...L',
  '...L........L...',
  '..L..........L..',
  '................',
];
const COL = { L: '#1a1416', f: '#d8cfc4', E: '#140808', m: '#6b2a2a', M: '#1a0505' };
const tex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
  ART.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = COL[ch]; g.fillRect(x, y, 1, 1); }));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t;
})();
const geo = new THREE.PlaneGeometry(0.6, 0.6);
const kasas = [];
for (let i = 0; i < COUNT; i++) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, fog: false }));
  m.visible = false; scene.add(m);
  kasas.push({ mesh: m, x: 0, z: 0, y: CEIL, state: 'gone', tx: 0, tz: 0, underT: 0, lightT: 0, t: 0, sndT: 0, phase: Math.random() * 6 });
}
const ceilCells = [];   // 這える天井（バックヤードの床の上。事務所は鍵の向こうなので除く）
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (tileAt(x, y) === 'B' && regionAt(x, y) === BACK && !(x >= OFFICE.x0 && x <= OFFICE.x1 && y <= OFFICE.y1)) ceilCells.push([x, y]);
const okCell = (x, z) => { const cx = Math.floor(x), cz = Math.floor(z); return tileAt(cx, cz) === 'B' && !(cx >= 54 && cz <= 7); };
const pick = a => a[Math.floor(Math.random() * a.length)];

function placeKasa() {
  // 満遍なく散らす：最初の1体は無作為。あとは「すでにいる仲間から遠い場所」の上位から、無作為に選ぶ
  let cand = ceilCells.filter(q => Math.hypot(q[0] + .5 - 2.5, q[1] + .5 - 17.5) >= 6);
  const far = cand.filter(([x, y]) => spawnOk(x, y)); if (far.length >= kasas.length) cand = far;   // 扉の出待ち禁止（のしのしさまのイベント中だけ）：扉から5m以内には出ない   // バックヤードの入口の真上はさける
  const used = [];
  for (const k of kasas) {
    let c = null;
    if (cand.length) {
      if (!used.length) c = pick(cand);
      else {
        const sc = cand.map(q => [Math.min(...used.map(u => Math.hypot(u[0] - q[0], u[1] - q[1]))), q]).sort((a, b) => b[0] - a[0]);
        c = pick(sc.slice(0, Math.max(3, Math.floor(sc.length * 0.04))))[1];
      }
    }
    if (!c) { k.state = 'gone'; k.mesh.visible = false; continue; }
    used.push(c);
    Object.assign(k, { x: c[0] + .5, z: c[1] + .5, y: CEIL, state: 'crawl', underT: 0, lightT: 0, t: 0 }); resetChase(k);
    k.tx = k.x; k.tz = k.z;
  }
}
// 懐中電灯の光の中にいるか（向きの角度と、さえぎる壁）
const fwd = new THREE.Vector3();
function inFlash(k) {
  if (!G.flashOn) return false;
  camera.getWorldDirection(fwd);
  const dx = k.x - p.x, dy = k.y - EYE, dz = k.z - p.z, d = Math.hypot(dx, dy, dz);
  if (d > 14 || d < 0.01) return false;
  if ((dx * fwd.x + dy * fwd.y + dz * fwd.z) / d < Math.cos(0.42)) return false;
  const n = Math.ceil(Math.hypot(dx, dz) / 0.25);
  for (let i = 1; i < n; i++) { const t = i / n; if (isSolid(Math.floor(p.x + dx * t), Math.floor(p.z + dz * t))) return false; }
  return true;
}
function updateKasa(dt) {
  const play = G.state === 'play', t = performance.now() / 1000;
  const falling = kasas.some(k => k.state === 'warn' || k.state === 'fall');
  for (const k of kasas) {
    // ブレーカーで明るい間は、光が苦手なので出てこない（どこかの暗がりに隠れている。落ちかけていたのも天井へ戻る）
    if (G.breakerT > 0 && k.state !== 'gone') { k.mesh.visible = false; if (k.state !== 'crawl') { k.state = 'crawl'; k.y = CEIL; } k.underT = 0; k.lightT = 0; continue; }
    k.mesh.visible = k.state !== 'gone' && G.state !== 'wait';
    if (!k.mesh.visible) continue;
    const dist = Math.hypot(p.x - k.x, p.z - k.z);
    // 光を当てられたら逃げる（落ちている途中でも）
    if (play && k.state !== 'flee' && inFlash(k)) { k.lightT += dt; if (k.lightT >= LIGHT_SEC) { k.state = 'flee'; k.t = 0; k.y = CEIL; const a = Math.atan2(k.z - p.z, k.x - p.x); k.vx = Math.cos(a) * 5; k.vz = Math.sin(a) * 5; } }
    else k.lightT = Math.max(0, k.lightT - dt * 0.5);
    if (k.state === 'crawl') {
      const inBack = regionAt(Math.floor(p.x), Math.floor(p.z)) === BACK;
      // 1分追いかけ続けたら、20秒は離れていく（その間は落ちてこない）
      const givingUp = play && chaseTick(k, inBack && dist < NOTICE, dt);
      if (givingUp) { const l = dist || 1; k.tx = k.x + (k.x - p.x) / l * 2; k.tz = k.z + (k.z - p.z) / l * 2; if (!okCell(k.tx, k.tz)) { const q = pick(ceilCells.filter(c => Math.hypot(c[0] + .5 - p.x, c[1] + .5 - p.z) > dist + 1 && Math.hypot(c[0] - k.x, c[1] - k.z) < 4)); if (q) { k.tx = q[0] + .5; k.tz = q[1] + .5; } } }
      else if (play && inBack && dist < NOTICE) { k.tx = p.x; k.tz = p.z; }
      else if (play && lureFor(k)) { k.tx = lure.x; k.tz = lure.z; }   // ぴとぴとさんの水滴の音へ集まる
      else if (Math.hypot(k.tx - k.x, k.tz - k.z) < 0.1) { const q = pick(ceilCells.filter(c => Math.hypot(c[0] - k.x, c[1] - k.z) < 5)) || [k.x, k.z]; k.tx = q[0] + .5; k.tz = q[1] + .5; }
      const sp = givingUp || (play && inBack && dist < NOTICE) || (play && lureFor(k)) ? SPEED_CHASE : SPEED_WANDER, l = Math.hypot(k.tx - k.x, k.tz - k.z);
      if (l > 0.02) { const st = Math.min(l, sp * dt), nx = k.x + (k.tx - k.x) / l * st, nz = k.z + (k.tz - k.z) / l * st; if (okCell(nx, nz)) { k.x = nx; k.z = nz; } else { k.tx = k.x; k.tz = k.z; } }
      if (play && dist < UNDER_R && !givingUp) k.underT += dt; else k.underT = Math.max(0, k.underT - dt);
      if (play && !falling && k.underT >= WARN_AT) { k.state = 'warn'; k.t = 0; }
      // カサカサ……という音（近いほど大きい）
      k.sndT -= dt; if (k.sndT <= 0) { const s = spatial(k.x, k.z, 11); burst({ vol: 0.18 * s.vol, pan: s.pan, freq: 2600 + Math.random() * 2400, q: 3, dur: 0.035 }); k.sndT = 0.08 + Math.random() * 0.22; }
    } else if (k.state === 'warn') {
      // 予兆：天井で小刻みにふるえて、カサカサが速く大きくなる
      k.t += dt; if (dist < UNDER_R) { k.x += (p.x - k.x) * Math.min(1, dt * 3); k.z += (p.z - k.z) * Math.min(1, dt * 3); }
      k.sndT -= dt; if (k.sndT <= 0) { const s = spatial(k.x, k.z, 8); burst({ vol: 0.35 * s.vol, pan: s.pan, freq: 3500 + Math.random() * 2000, q: 2, dur: 0.03 }); k.sndT = 0.03; }
      if (dist >= UNDER_R * 1.6) { k.state = 'crawl'; k.underT = 0; }
      else if (k.t >= DROP_AFTER - WARN_AT) { k.state = 'fall'; k.t = 0; }
    } else if (k.state === 'fall') {
      k.t += dt; k.y = CEIL - (CEIL - 0.35) * Math.min(1, (k.t / FALL_SEC) ** 2);
      if (k.t >= FALL_SEC) {
        thud(0.7);
        if (play && dist < HIT_R && hurt(DAMAGE, 'カサカサさんが落ちてきた')) { k.giveup = GIVEUP_SEC; k.chaseT = 0; }   // 当てたら、天井へ戻って離れていく
        k.state = 'climb'; k.t = 0;
      }
    } else if (k.state === 'climb') {
      k.t += dt; k.y = 0.35 + (CEIL - 0.35) * Math.min(1, k.t / CLIMB_SEC);
      if (k.t >= CLIMB_SEC) { k.state = 'crawl'; k.underT = 0; k.tx = k.x; k.tz = k.z; }
    } else if (k.state === 'flee') {
      // 光から逃げて、見えなくなる（もう戻ってこない）
      k.t += dt; const nx = k.x + k.vx * dt, nz = k.z + k.vz * dt;
      if (okCell(nx, nz)) { k.x = nx; k.z = nz; } else { k.vx = -k.vz; k.vz = k.vx; }
      k.y = Math.min(CEIL, k.y + dt * 3);
      k.mesh.material.opacity = Math.max(0, 1 - k.t / 0.8); k.mesh.material.alphaTest = 0;
      if (k.t >= 0.8) { k.state = 'gone'; k.mesh.visible = false; k.mesh.material.opacity = 1; k.mesh.material.alphaTest = 0.5; }
      k.sndT -= dt; if (k.sndT <= 0) { const s = spatial(k.x, k.z, 10); burst({ vol: 0.3 * s.vol, pan: s.pan, freq: 4000, q: 2, dur: 0.03 }); k.sndT = 0.04; }
    }
    // 向き：いつもプレイヤーのほうへ顔を向ける（天井に張りついたまま、こちらを見下ろす）。脚の揺れで這っているように見せる
    const m = k.mesh, shake = k.state === 'warn' ? (Math.random() - .5) * 0.06 : 0;
    m.position.set(k.x + shake, k.y, k.z + shake);
    m.lookAt(camera.position); m.rotateZ(Math.sin(t * 6 + k.phase) * 0.15);
  }
}
function hideKasa() { for (const k of kasas) k.mesh.visible = false; }
export { kasas, placeKasa, updateKasa, hideKasa };
