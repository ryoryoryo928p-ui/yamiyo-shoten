// 売り場の看板：天井から吊った売り場名の札。同じ売り場の棚のかたまりごとに、だいたい6マスに1枚。
// 両面に同じ字（裏返しにならないよう2枚）。暗い店でも読めるよう、少し光る
import * as THREE from '../vendor/three.module.js';
import { H, SHELF_COL } from './map.js';
import { scene } from './scene.js';
import { unit, shelfCells, bakeryCells } from './store.js';

const SIGN_NAME = { a: 'お菓子', b: '飲料', c: '冷凍食品', d: '精肉', e: 'お惣菜', f: '日用品', g: 'お酒', h: '野菜・果物', i: 'パン', j: '水産', k: '卵', l: '乳製品', m: '調味料', n: '薬局', o: '雑誌', q: 'ベーカリー' };
const SIGN_Y = 2.45, SIGN_EVERY = 6;
const mats = {};
function signMat(k) {
  if (mats[k]) return mats[k];
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 80; const g = cv.getContext('2d');
  const col = '#' + (SHELF_COL[k] ?? 0xb8742e).toString(16).padStart(6, '0');
  g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 256, 80);
  g.fillStyle = col; g.fillRect(0, 0, 256, 14); g.fillRect(0, 66, 256, 14);
  g.fillStyle = '#1d2027'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SIGN_NAME[k] || k, 128, 41, 236);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return mats[k] = new THREE.MeshBasicMaterial({ map: t, color: 0xb4b4b4 });
}
const wireMat = new THREE.MeshLambertMaterial({ color: 0x555a63 });
const geo = new THREE.PlaneGeometry(0.9, 0.28);
// 同じ売り場で、上下左右につながった棚をひとかたまりにする
const all = [...shelfCells.filter(([, , k]) => SIGN_NAME[k]), ...bakeryCells.map(([x, y]) => [x, y, 'q'])];
const key = (x, y) => x + ',' + y, at = new Map(all.map(c => [key(c[0], c[1]), c])), seen = new Set();
for (const c0 of all) {
  if (seen.has(key(c0[0], c0[1]))) continue;
  const comp = [], q = [c0]; seen.add(key(c0[0], c0[1]));
  while (q.length) {
    const [x, y, k] = q.pop(); comp.push([x, y]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = at.get(key(x + dx, y + dy));
      if (n && n[2] === k && !seen.has(key(n[0], n[1]))) { seen.add(key(n[0], n[1])); q.push(n); }
    }
  }
  const k = c0[2], xs = comp.map(c => c[0]), ys = comp.map(c => c[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const vertical = y1 - y0 >= x1 - x0;                       // 縦に長い（z 方向に並ぶ）かたまり
  const len = (vertical ? y1 - y0 : x1 - x0) + 1, n = Math.max(1, Math.round(len / SIGN_EVERY));
  for (let i = 0; i < n; i++) {
    const t = (vertical ? y0 : x0) + (i + 0.5) * len / n;      // かたまりの長さを n 等分した真ん中
    const px = vertical ? (x0 + x1 + 1) / 2 : t, pz = vertical ? t : (y0 + y1 + 1) / 2;
    const g = new THREE.Group(); g.position.set(px, SIGN_Y, pz); g.rotation.y = vertical ? 0 : Math.PI / 2; scene.add(g);
    for (const r of [0, Math.PI]) { const m = new THREE.Mesh(geo, signMat(k)); m.rotation.y = r; m.position.z = r ? -0.006 : 0.006; g.add(m); }
    for (const dx of [-0.32, 0.32]) { const w = new THREE.Mesh(unit, wireMat); w.scale.set(0.012, H - SIGN_Y - 0.14, 0.012); w.position.set(dx, (H - SIGN_Y + 0.14) / 2, 0); g.add(w); }
  }
}
