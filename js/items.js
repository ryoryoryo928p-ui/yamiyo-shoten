// 持ち物・電池・回復アイテム（段階4）
// 持ち物は3枠。買い物のカゴとは別。枠に入るのは電池と救急箱だけ。枠がいっぱいなら拾えない（答え19）
// 懐中電灯は電池式。点けている間だけ減る。切れそうになるとちらつく。切れたら予備の電池に自動で入れかえる（答え18）
// 救急箱は体力+1。PC は数字キー1〜3、スマホは枠をタップして使う（案。Maro の確認待ち）
import { sfx } from './sound.js';
import * as THREE from '../vendor/three.module.js';
import { $, W, D, tileAt, isSolid, regionAt, STORE, BACK } from './map.js';
import { scene } from './scene.js';
import { flash } from './lights.js';
import { G, p, hpMax, slotCount } from './state.js';
import { batMul } from './tonight.js';
import { toast, renderHp } from './shop.js';
import { touch } from './player.js';
import { sparkTex } from './spark.js';
import { keys as keyItems } from './keys.js';

const BATTERY_SEC = 90;                          // 電池1本で点けていられる秒数（答え15）
const PLACE = { store: { battery: 3, heal: 1 }, back: { battery: 3 }, office: { heal: 1 } };   // 落ちている数（答え16、17）。バックヤードは電池だけ、救急箱は事務所（鍵の向こう）に1つ
const OFFICE = { x0: 54, x1: 56, y0: 1, y1: 7 };   // 事務所の部屋（keys.js と同じ）
const LOW_SEC = 15;                              // 残りこれ以下でちらつく
const PICK_DIST = 1.0;
const INFO = { battery: { name: '電池', icon: '🔋' }, heal: { name: '救急箱', icon: '✚' } };

// ---------- 見た目 ----------
const mat = c => new THREE.MeshLambertMaterial({ color: c });
function makeMesh(kind) {
  const g = new THREE.Group();
  if (kind === 'battery') {   // 単一電池を横に寝かせる：黒い胴、金色の帯、銀の頭
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 10), mat(0x1c1c1c)); body.rotation.z = Math.PI / 2; g.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.04, 10), mat(0xd9a520)); band.rotation.z = Math.PI / 2; band.position.x = 0.035; g.add(band);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.02, 8), mat(0xcfd4da)); tip.rotation.z = Math.PI / 2; tip.position.x = 0.075; g.add(tip);
    g.position.y = 0.045;
  } else {                     // 救急箱：緑の箱に白い十字
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.16), mat(0x2f8f4e)); g.add(box);
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.005, 0.035), mat(0xffffff)); c1.position.y = 0.066; g.add(c1);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.005, 0.11), mat(0xffffff)); c2.position.y = 0.066; g.add(c2);
    g.position.y = 0.065;
  }
  const holder = new THREE.Group(); holder.add(g);
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, color: kind === 'battery' ? 0xfff2c0 : 0xc8ffd8 }));
  spark.position.y = 0.15; spark.scale.set(0.3, 0.3, 1); holder.add(spark);
  holder.visible = false; scene.add(holder);
  return { holder, spark };
}
const items = [];   // { kind, x, z, got, holder, spark, phase }
for (const area of Object.values(PLACE)) for (const [kind, n] of Object.entries(area)) for (let i = 0; i < n; i++) items.push({ kind, ...makeMesh(kind), got: true, phase: Math.random() * 6 });

// ---------- 置き場所：毎回ランダム ----------
function reachable(sx, sy, reg) {   // 鍵のかかった扉は越えない。その領域の床だけ
  const seen = new Set([sx + ',' + sy]), q = [[sx, sy]], out = [];
  while (q.length) {
    const [x, y] = q.shift(); out.push([x, y]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
      if (seen.has(k) || isSolid(nx, ny) || regionAt(nx, ny) !== reg) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  return out;
}
function placeItems() {
  const keyPos = Object.values(keyItems).filter(k => k.pos).map(k => k.pos);
  const ok = ([x, y]) => (tileAt(x, y) === '_' || tileAt(x, y) === 'B') && Math.hypot(x + .5 - p.x, y + .5 - p.z) > 6
    && keyPos.every(k => Math.hypot(k[0] - x - .5, k[2] - y - .5) > 1.5)
    && G.list.every(i => Math.abs(i.cell[0] - x) + Math.abs(i.cell[1] - y) > 2)   // メモの商品のマスの近くには置かない（「取る」と重ならないように）
    && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isSolid(x + dx, y + dy));   // 壁や棚のきわに落ちている
  let storeSeed = null, backSeed = null;
  for (let y = 0; y < D && !(storeSeed && backSeed); y++) for (let x = 0; x < W; x++) {
    if (!storeSeed && tileAt(x, y) === '_' && regionAt(x, y) === STORE && !isSolid(x, y)) storeSeed = [x, y];
    if (!backSeed && tileAt(x, y) === 'B' && regionAt(x, y) === BACK && !isSolid(x, y)) backSeed = [x, y];
  }
  const office = [];
  for (let y = OFFICE.y0; y <= OFFICE.y1; y++) for (let x = OFFICE.x0; x <= OFFICE.x1; x++) if (tileAt(x, y) === 'B' && !isSolid(x, y)) office.push([x, y]);
  const pools = { store: storeSeed ? reachable(...storeSeed, STORE).filter(ok) : [], back: backSeed ? reachable(...backSeed, BACK).filter(ok) : [], office: office.filter(ok) };
  const used = new Set();
  let i = 0;
  for (const [area, list] of Object.entries(PLACE)) for (const [kind, n] of Object.entries(list)) for (let j = 0; j < n; j++, i++) {
    const it = items[i], cand = pools[area].filter(([x, y]) => !used.has(x + ',' + y));
    const c = cand[Math.floor(Math.random() * cand.length)];
    if (!c) { it.got = true; continue; }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) used.add((c[0] + dx) + ',' + (c[1] + dy));   // となり同士に置かない
    it.x = c[0] + .5 + (Math.random() - .5) * 0.4; it.z = c[1] + .5 + (Math.random() - .5) * 0.4; it.got = false;
    it.holder.position.set(it.x, 0, it.z); it.holder.rotation.y = Math.random() * 6;
  }
}
// 遊び始めるたびに：持ち物は空、電池は1本ぶん
function resetItems() { G.inv = []; G.battery = G.batCap || BATTERY_SEC; G.flashOn = true; placeItems(); renderInv(); }

// ---------- 持ち物の表示 ----------
function renderInv() {
  const inv = G.inv || [];
  $('inv').innerHTML = Array.from({ length: slotCount() }, (_, i) => {
    const k = inv[i];
    const ready = k === 'heal' && G.hp < hpMax();
    return `<div class="slot ${k || 'empty'}${ready ? ' ready' : ''}" data-i="${i}">${k ? INFO[k].icon : ''}<span class="n">${i + 1}</span>${k === 'heal' ? '<span class="use">使う</span>' : ''}</div>`;
  }).join('');
  // 体力が減っていて救急箱があるときは、使い方を出す
  const hi = inv.indexOf('heal'), el = $('healhint');
  el.style.display = hi >= 0 && G.hp < hpMax() && G.state === 'play' ? 'block' : 'none';
  el.textContent = touch ? '✚ 救急箱の枠をタップで回復' : `✚ ${hi + 1} キーで回復`;
}
function renderBattery() {
  const r = Math.min(1, Math.max(0, G.battery / (G.batCap || BATTERY_SEC))), el = $('bat');
  el.firstChild.style.width = (r * 100).toFixed(1) + '%';
  el.classList.toggle('low', G.battery <= LOW_SEC);
}

// ---------- 拾う、使う ----------
function itemAction() {
  if (G.state !== 'play') return null;
  for (const it of items) {
    if (it.got || Math.hypot(p.x - it.x, p.z - it.z) > PICK_DIST) continue;
    if (G.inv.length >= slotCount()) return { type: 'none', label: `持ち物がいっぱい（${INFO[it.kind].name}は拾えない）` };
    return { type: 'item', it, label: `${INFO[it.kind].name}を拾う` };
  }
  return null;
}
function doItemAction(a) {
  a.it.got = true; G.inv.push(a.it.kind); renderInv(); sfx('pick');
  const n = G.inv.length;
  toast(a.it.kind === 'heal' ? `救急箱を拾った（体力が減ったら ${touch ? '枠をタップ' : n + ' キー'} で使う）` : `電池を拾った（切れたら自動で入れかえる）`);
}
function useSlot(i) {
  if (G.state !== 'play') return;
  const k = G.inv[i]; if (!k) return;
  if (k === 'heal') {
    if (G.hp >= hpMax()) return toast('体力は減っていない');
    G.hp++; G.inv.splice(i, 1); renderHp(); renderInv(); sfx('heal'); toast('救急箱を使った。体力が1つ戻った');
  } else toast('電池は、切れたら自動で入れかえる');
}
// 予備の電池に入れかえる。なければ false
function swapBattery() {
  const i = G.inv.indexOf('battery'); if (i < 0) return false;
  G.inv.splice(i, 1); G.battery = G.batCap = BATTERY_SEC * batMul(); G.swapN = (G.swapN || 0) + 1; renderInv(); sfx('swap'); return true;   // swapN：右手の電池交換の動き（js/hand.js）
}
function toggleFlash() {
  sfx('click');
  if (G.flashOn) { G.flashOn = false; return; }
  if (G.battery <= 0 && !swapBattery()) return toast('電池がない');
  G.flashOn = true;
}

// ---------- 毎コマ ----------
function updateItems(dt) {
  const t = performance.now() / 1000;
  for (const it of items) {
    it.holder.visible = !it.got && G.state !== 'wait';
    if (!it.holder.visible) continue;
    const s = Math.pow(Math.max(0, Math.sin(t * 2 + it.phase)), 10);
    it.spark.material.opacity = 0.2 + 0.7 * s; const sz = 0.2 + 0.25 * s; it.spark.scale.set(sz, sz, 1);
  }
  if (G.state === 'play' && G.flashOn) {
    G.battery -= dt * (G.batDrain || 1);   // 消えた灯りの下では早く減る（ぽつぽつさん）
    if (G.battery <= 0) {
      if (swapBattery()) toast('電池が切れた……予備の電池に入れかえた');
      else { G.battery = 0; G.flashOn = false; toast('懐中電灯の電池が切れた'); }
    }
  }
  // 残りが少ないと、ちらつく（残りが少ないほど、よく消える）
  let k = 1;
  if (G.flashOn && G.battery <= LOW_SEC) {
    const r = G.battery / LOW_SEC, n = Math.sin(t * 23) * Math.sin(t * 7.7 + 1.3);
    k = n > 0.2 + 0.7 * r ? 0.08 : 0.55 + 0.45 * r;
  }
  flash.intensity = 2.2 * k;
  renderBattery();
}

const invEl = $('inv');
invEl.addEventListener('pointerdown', e => { const s = e.target.closest('.slot'); if (!s) return; e.stopPropagation(); useSlot(+s.dataset.i); });
addEventListener('keydown', e => { const m = /^Digit([1-4])$/.exec(e.code); if (m) useSlot(+m[1] - 1); });

export { BATTERY_SEC, items, resetItems, placeItems, itemAction, doItemAction, useSlot, toggleFlash, updateItems, renderInv };
