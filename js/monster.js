// 怪異：見つめている間は動かない。見ていないと、床をたどって近づいてくる
import { recordCaught } from './save.js';
import { sfx } from './sound.js';
import * as THREE from '../vendor/three.module.js';
import { PALETTE, MONSTER } from './sprites.js';
import { $, map, W, D, tiles, isSolid, SB, inBox, sightHeight, regionAt, STORE } from './map.js';
import { scene, camera } from './scene.js';
import { chaseTick, resetChase, awayStep } from './grid.js';
import { G, p, mon } from './state.js';
import { showStart } from './player.js';
import { spawnOk, inSealedPharm } from './doorguard.js';
import { onCatch } from './shop.js';
import { pickShelfSpot, emergeFrom } from './emerge.js';

// ---------- monster: 見つめている間は動かない ----------
function artTex(rows) {
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = PALETTE[ch]; g.fillRect(x, y, 1, 1); }));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}
const texFar = artTex(MONSTER.far), texNear = artTex(MONSTER.near);
const mMat = new THREE.MeshLambertMaterial({ map: texFar, emissiveMap: texFar, emissive: 0xffffff, emissiveIntensity: 0.3, transparent: true, alphaTest: 0.5 });
const mMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.9), mMat);
scene.add(mMesh);
const dist = new Int16Array(W * D);
let distFor = -1;
const walkable = (x, y) => x >= 0 && y >= 0 && x < W && y < D && !isSolid(x, y);
function bfs(cx, cy) {
  dist.fill(-1); const q = [cx + cy * W]; dist[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i], x = c % W, y = (c / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (walkable(nx, ny) && dist[nx + ny * W] < 0) { dist[nx + ny * W] = dist[c] + 1; q.push(nx + ny * W); }
    }
  }
  distFor = cx + cy * W;
}
// emerge：触れられて消えたあと出なおすとき。飲料かお酒の棚から浮かび上がって出てくる（js/emerge.js、2026-12-19 まろ）。浮かんでいる間は当たらない
function spawnMonster(emerge = false) {
  mon.hidden = false;
  if (emerge && mon.region === STORE) {
    const spot = pickShelfSpot(12);
    if (spot) {
      const run = G.startTime; mon.hidden = true; mMesh.visible = false;
      mon.x = spot[0] + .5; mon.z = spot[1] + .5; distFor = -1; resetChase(mon);
      emergeFrom(spot, () => { if (run !== G.startTime) return; mon.hidden = false; mMesh.visible = G.monsterOn && G.noppe; });
      return;
    }
  }
  // やるたびにランダム。「怪異の出現」の目印があればその中から、なければスタートから遠い床（歩いて40〜80マス）から選ぶ
  const marks = map.marks.filter(m => m.kind === 'monster');
  bfs(Math.floor(p.x), Math.floor(p.z));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  let cand = marks.filter(m => dist[m.x + m.y * W] >= 12).map(m => [m.x, m.y]);
  if (!cand.length) {
    for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
      const d = dist[x + y * W]; if (d >= 40 && d <= 80 && tiles[y][x] === '_') cand.push([x, y]);
    }
  }
  if (!cand.length) for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (dist[x + y * W] >= 10 && tiles[y][x] === '_') cand.push([x, y]);
  cand = cand.filter(([x, y]) => !inSealedPharm(x, y)) ;   // 薬局のテープが閉まっている間は、中に出さない
  const far = cand.filter(([x, y]) => spawnOk(x, y)); if (far.length) cand = far;   // 扉の出待ち禁止（のしのしさまのイベント中だけ）：扉から5m以内には出ない（js/doorguard.js）
  const c = pick(cand);
  if (c) { mon.x = c[0] + .5; mon.z = c[1] + .5; }
  distFor = -1; resetChase(mon);
}
function hasLOS(ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1);
  for (let i = 1; i < n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, gx = Math.floor(x), gz = Math.floor(z);
    if (sightHeight(gx, gz) < 1.5) continue;
    const b = SB[gx + ',' + gz];
    if (!b || inBox(b, x, z)) return false;
  }
  return true;
}
const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), tmp = new THREE.Vector3();
function isWatched() {
  camera.updateMatrixWorld(); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
  // 体の真ん中と左右の端（見ている向きに直角に ±0.35m）のどれかが、画面に入っていて、さえぎる物がなければ「見ている」
  const dx = mon.x - p.x, dz = mon.z - p.z, l = Math.hypot(dx, dz) || 1, ox = -dz / l * 0.35, oz = dx / l * 0.35;
  return [0, -1, 1].some(s => {
    const x = mon.x + ox * s, z = mon.z + oz * s;
    return [0.2, 0.95, 1.7].some(y => frustum.containsPoint(tmp.set(x, y, z))) && hasLOS(p.x, p.z, x, z);
  });
}
function updateMonster(dt) {
  if (mon.hidden) { mon.watched = false; mMesh.visible = false; return; }   // 棚から浮かび上がっている途中
  mon.watched = isWatched();
  const d = Math.hypot(p.x - mon.x, p.z - mon.z);
  // 近く（15m以内、同じ領域）で追いかけ続けて1分たったら、20秒は離れていく（その間は捕まえない）
  const near = d < 15 && regionAt(Math.floor(p.x), Math.floor(p.z)) === mon.region;
  const givingUp = G.state === 'play' && G.freezeT <= 0 && chaseTick(mon, near, dt);
  if (givingUp && G.state === 'play') {
    const pcx = Math.floor(p.x), pcy = Math.floor(p.z);
    if (distFor !== pcx + pcy * W) bfs(pcx, pcy);
    if (!mon.away || Math.hypot(mon.away[0] - mon.x, mon.away[1] - mon.z) < 0.02) mon.away = awayStep(dist, mon.x, mon.z, mon.region);
    if (mon.away) { const l = Math.hypot(mon.away[0] - mon.x, mon.away[1] - mon.z), st = Math.min(l, mon.speed * dt); if (l > 1e-4) { mon.x += (mon.away[0] - mon.x) / l * st; mon.z += (mon.away[1] - mon.z) / l * st; } }
  } else if (!mon.watched && G.state === 'play' && G.freezeT <= 0) {   // 入ってすぐ（freezeT の間）は動かない
    mon.away = null;
    // 店内放送（js/rooms.js）の間は、呼ばれた売り場へ行く
    const call = G.call && mon.region === STORE && !(G.call.r && Math.hypot(mon.x - G.call.x, mon.z - G.call.z) > G.call.r) ? G.call : null;   // r：その範囲の怪異だけ（ちかちかさん。店内放送は r なし）
    let tx = call ? call.x : p.x, tz = call ? call.z : p.z;
    const mc = Math.floor(mon.x) + Math.floor(mon.z) * W, pcx = Math.floor(tx), pcy = Math.floor(tz);
    if (distFor !== pcx + pcy * W) bfs(pcx, pcy);
    if (mc !== distFor) {
      const mx = Math.floor(mon.x), my = Math.floor(mon.z), cur = dist[mc];
      let found = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = mx + dx, ny = my + dy;
        // 怪異は自分の領域（のっぺりは店内）から出ない。プレイヤーが境界の向こうにいれば、境界の手前で立ち止まって待つ
        if (nx >= 0 && ny >= 0 && nx < W && ny < D && dist[nx + ny * W] >= 0 && dist[nx + ny * W] === cur - 1 && regionAt(nx, ny) === mon.region) { tx = nx + .5; tz = ny + .5; found = true; break; }
      }
      if (!found) { tx = mon.x; tz = mon.z; }
    }
    const l = Math.hypot(tx - mon.x, tz - mon.z);
    if (l > 0.001) { const st = Math.min(l, mon.speed * dt); mon.x += (tx - mon.x) / l * st; mon.z += (tz - mon.z) / l * st; }
  }
  mMesh.position.set(mon.x, 0.95, mon.z);
  mMesh.rotation.y = Math.atan2(p.x - mon.x, p.z - mon.z);
  const tx = d < 3.5 ? texNear : texFar;
  if (mMat.map !== tx) { mMat.map = mMat.emissiveMap = tx; mMat.needsUpdate = true; }
  if (G.state === 'play' && d < 0.75 && !(mon.giveup > 0)) onCatch();
}
function caught() {
  sfx('caught'); recordCaught();
  G.state = 'caught'; $('over').style.display = 'flex';
  if (document.pointerLockElement) document.exitPointerLock();
}
function retry() { showStart(); }  // やり直しは開始画面から（入る扉を選び直す）
$('over').addEventListener('click', retry);

// 扉が開いて通れる所が変わったら、道の計算をやり直す
function resetPath() { distFor = -1; }

export { mMesh, spawnMonster, updateMonster, caught, retry, resetPath, hasLOS };
