// 鍵（段階2）：棚の「サービスカウンターの鍵」→ サービスカウンターの中の「バックヤードの鍵」→ バックヤードのどこかの「事務所の鍵」
// → 事務所の机の引き出しの「西出入口の鍵」（これだけ次の回へ持ち越し。拾った瞬間に記録）。
// 鍵はキラリと光って見える。持ち物の枠は取らない。置き場所は毎回ランダム（西出入口の鍵は事務所の机）
import { sfx } from './sound.js';
import * as THREE from '../vendor/three.module.js';
import { OFFICE, COUNTER_IN, W, D, tileAt, SB, LOCKS, lockedCells, unlock, saveLeftUnlocked, leftUnlocked, isSolid, pharmUnlocked, savePharmUnlocked, EXITS, openCells } from './map.js';
import { scene } from './scene.js';
import { sparkTex } from './spark.js';
import { G, p } from './state.js';
import { catCells, toast, renderMemo, renderHp } from './shop.js';
import { resetPath } from './monster.js';
import { setExitSigns, setSeal } from './doors.js';

const KEY_INFO = {
  counter: { name: 'サービスカウンターの鍵', opens: 'counter' },
  backyard: { name: 'バックヤードの鍵', opens: 'backyard' },
  office: { name: '事務所の鍵', opens: 'office' },
  old: { name: '西出入口の鍵' },
  pharm: { name: '薬局の鍵', opens: 'pharmacy' },   // 西出入口を解放したあと、引き出しに西出入口の鍵の代わりに入っている（これも持ち越し）
};
const PICK_DIST = 1.05, DOOR_DIST = 1.3;

// ---------- 見た目：金色の鍵と、キラリと光る星 ----------
const gold = new THREE.MeshLambertMaterial({ color: 0xe8c04a, emissive: 0x3a2a00 });
const keys = {};   // id → { group, spark, pos:[x, y, z], phase }
for (const id of Object.keys(KEY_INFO)) {
  const g = new THREE.Group(); g.visible = false; scene.add(g);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 10), gold); ring.position.x = -0.05; g.add(ring);
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.014, 0.014), gold); shaft.position.x = 0.03; g.add(shaft);
  const bit = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.03, 0.014), gold); bit.position.set(0.065, -0.018, 0); g.add(bit);
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  spark.scale.set(0.35, 0.35, 1); g.add(spark);
  keys[id] = { group: g, spark, pos: null, phase: Math.random() * 6 };
}
const pick = a => a[Math.floor(Math.random() * a.length)];
const put = (id, x, y, z, rotY = 0) => { const k = keys[id]; k.pos = [x, y, z]; k.group.position.set(x, y, z); k.group.rotation.set(y < 0.3 ? Math.PI / 2 : 0, rotY, 0); k.group.visible = true; };

// 遊び始めるたびに置きなおす
function placeKeys() {
  for (const k of Object.values(keys)) { k.pos = null; k.group.visible = false; }
  // サービスカウンターの鍵：行ける売り場の棚のどこか（メモの商品のマスはさける）。棚の通路側のふちに置く
  // メモの商品のマスから2マス以内はさける（「取る」と重ならないように）
  const shelves = Object.values(catCells).flat().filter(([x, y]) => G.list.every(i => Math.abs(i.cell[0] - x) + Math.abs(i.cell[1] - y) > 2));
  const sc = pick(shelves);
  if (sc) {
    const [x, y] = sc, b = SB[x + ',' + y] || { cx: x + .5, cz: y + .5, sx: 1, sz: 1 };
    const [dx, dy] = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([dx, dy]) => !isSolid(x + dx, y + dy)) || [0, 1];
    put('counter', b.cx + dx * (b.sx / 2 + 0.03), 1.0, b.cz + dy * (b.sz / 2 + 0.03), dx ? Math.PI / 2 : 0);
  }
  // バックヤードの鍵：サービスカウンターの中。カウンター（入口の扉と同じ並びのレジ台）の内側のふち
  // カウンターの中の床に面したレジ台（S）の、中がわのふち
  const desks = [];
  for (const [x, y] of COUNTER_IN.cells) for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) if (tileAt(x + dx, y + dy) === 'S') desks.push([x, y, dx, dy]);
  if (desks.length) { const [x, y, dx, dy] = pick(desks); put('backyard', x + .5 + dx * .46, 0.95, y + .5 + dy * .46, dx ? Math.PI / 2 : 0); }
  // 事務所の鍵：事務所以外のバックヤードの床のどこか（壁ぎわ）
  const by = [];
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    if (tileAt(x, y) !== 'B' || isSolid(x, y)) continue;
    if (x >= OFFICE.x0 && x <= OFFICE.x1 && y >= OFFICE.y0 && y <= OFFICE.y1) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(x + dx, y + dy) === '#')) by.push([x, y]);
  }
  const oc = pick(by); if (oc) put('office', oc[0] + .5 + (Math.random() - .5) * 0.4, 0.03, oc[1] + .5 + (Math.random() - .5) * 0.4, Math.random() * 6);
  // 事務所の机（引き出し）：西出入口の鍵。西出入口を解放したあとは薬局の鍵。両方とも解放したら空っぽ
  const inDrawer = !leftUnlocked() ? 'old' : !pharmUnlocked() ? 'pharm' : '';
  G.keysEmptyDrawer = !inDrawer;   // 空っぽの引き出しは js/rooms.js で開ける
  if (inDrawer) for (let y = OFFICE.y0; y <= OFFICE.y1; y++) for (let x = OFFICE.x0; x <= OFFICE.x1; x++) if (tileAt(x, y) === 'S' && !keys[inDrawer].pos) put(inDrawer, x + .5, 0.95, y + .5);
}
function updateKeys() {
  const t = performance.now() / 1000;
  for (const [id, k] of Object.entries(keys)) {
    k.group.visible = !!k.pos && !G.keys.has(id) && G.state !== 'wait';
    if (!k.group.visible) continue;
    const s = Math.pow(Math.max(0, Math.sin(t * 2.2 + k.phase)), 12);   // ときどき強くキラリ
    k.spark.material.opacity = 0.25 + 0.75 * s; const sz = 0.22 + 0.3 * s; k.spark.scale.set(sz, sz, 1);
  }
}
// いま近くでできること（鍵を拾う、扉の鍵を開ける）。なければ null
// サービスカウンターの中（扉の奥の4×4）にいるか
function inCounter() { const x = Math.floor(p.x), y = Math.floor(p.z), c = COUNTER_IN; return x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1; }
function keyAction() {
  if (G.state !== 'play') return null;
  for (const [id, k] of Object.entries(keys)) {
    if (!k.pos || G.keys.has(id)) continue;
    if (id === 'backyard' && !inCounter()) continue;   // サービスカウンターの中に入らないと拾えない（外から手をのばしても取れない）
    if (Math.hypot(p.x - k.pos[0], p.z - k.pos[2]) < PICK_DIST) return { type: 'key', id, label: id === 'old' || id === 'pharm' ? '机の引き出しを開ける' : `${KEY_INFO[id].name}を拾う` };
  }
  for (const [name, l] of Object.entries(LOCKS)) {
    if (!l.cells.some(([x, y]) => lockedCells.has(x + ',' + y))) continue;
    if (!l.cells.some(([x, y]) => Math.hypot(p.x - x - .5, p.z - y - .5) < DOOR_DIST)) continue;
    const has = Object.entries(KEY_INFO).some(([id, ki]) => ki.opens === name && G.keys.has(id));
    if (l.tape) return has ? { type: 'unlock', lock: name, label: '薬局の鍵で、テープを外す' } : { type: 'none', label: '薬局：テープで閉まっている' };
    return has ? { type: 'unlock', lock: name, label: `${l.name}の扉の鍵を開ける` } : { type: 'none', label: `${l.name}の扉：鍵がかかっている` };
  }
  return null;
}
function doKeyAction(a) {
  if (a.type === 'key') {
    G.keys.add(a.id); sfx('key');
    if (a.id === 'old') {
      const first = !leftUnlocked(); saveLeftUnlocked();
      if (first) {
        G.hp++; renderHp();   // 体力の最大が1つ増える（次の回からも4つ）。いまの回も1つ回復
        // 初めて西出入口の鍵を取った回は、出口を西出入口に決める（2026-12-18、まろ）。緑の誘導灯を西に移し、西の封鎖を外す
        if (EXITS.left) { G.exitName = 'left'; setExitSigns('left'); setSeal(false); if (G.paid) EXITS.left.cells.forEach(([x, y]) => openCells.add(x + ',' + y)); }
      }
      toast(first ? '引き出しに、西出入口の鍵があった。体力のハートが1つ増えた。出口は西出入口に決まった（緑の誘導灯が移った）。次から西出入口も選べる' : '引き出しに、西出入口の鍵があった');
    }
    else if (a.id === 'pharm') { savePharmUnlocked(); toast('引き出しに、薬局の鍵があった。薬局のテープを外せる（次からは、薬局は最初から開いている）'); }
    else toast(`${KEY_INFO[a.id].name}を手に入れた`);
    if (a.id === 'old' || a.id === 'pharm') G.onDrawer && G.onDrawer();   // 事務所の電話が鳴る（js/rooms.js）
    renderMemo();
  } else if (a.type === 'unlock') { unlock(a.lock); resetPath(); sfx('unlock'); toast(a.lock === 'backyard' && LOCKS.backyard.extra.length ? 'バックヤードの扉を開けた。売り場の上の「立入禁止の扉」も通れるようになった' : a.lock === 'pharmacy' ? '薬局のテープを外した' : `${LOCKS[a.lock].name}の扉を開けた`); }
}
const keyNames = () => [...G.keys].map(id => KEY_INFO[id].name);

export { KEY_INFO, placeKeys, updateKeys, keyAction, doKeyAction, keyNames, keys };
