// 棚と売り場：金属の棚、冷蔵・生鮮の売り場、ベーカリー
import * as THREE from '../vendor/three.module.js';
import { SHELF_COL, rnd, heightOf, SB, FRESH } from './map.js';
import { scene } from './scene.js';
import { unit, shelfCells, bakeryCells } from './store.js';

// ---------- shelves: 金属の棚に商品が並ぶ ----------
const freezerDoors = [];   // 冷凍の縦型ケースの扉（出来事で開く。{ x, y, pivot, door, cx, cz, ox, oz }）
const doorGlass = new THREE.MeshLambertMaterial({ color: 0xcfe3ea, transparent: true, opacity: 0.22, depthWrite: false });
const doorFrame = new THREE.MeshLambertMaterial({ color: 0x2a2d33 }), doorHandle = new THREE.MeshLambertMaterial({ color: 0x9aa0ac });
{
  // 商品：高さのちがう箱や袋が並ぶ（色は売り場ごとにあとで掛ける）
  const pc = document.createElement('canvas'); pc.width = 32; pc.height = 12; const g = pc.getContext('2d');
  g.fillStyle = '#121216'; g.fillRect(0, 0, 32, 12);
  for (let i = 0, x = 0; x < 32; i++) {
    const w = 3 + Math.floor(rnd(i, 7) * 3), h = 6 + Math.floor(rnd(i, 9) * 6), v = 150 + Math.floor(rnd(i, 11) * 100);
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 12 - h, w - 1, h);
    g.fillStyle = `rgb(${Math.min(255, v + 60)},${Math.min(255, v + 60)},${Math.min(255, v + 60)})`; g.fillRect(x, 12 - h + Math.floor(h / 3), w - 1, 2);
    x += w;
  }
  const t = new THREE.CanvasTexture(pc); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  // 高さに合わせて段の数が変わる（0.4mごとに段板）
  const G = [], M = [], C = [];
  const COLORFUL = { a: [0xe8402a, 0xf2c230, 0x2f8fd9, 0xe86fa8, 0x7a3fb0, 0xf28a2a, 0x3fae5a, 0xf4f4f4], f: [0x3f9fe0, 0xf4f4f4, 0x8fd16b, 0xf2a0c0, 0x5a6fd1, 0xffd84a, 0x2ab0a0, 0xe86a3a], n: [0xf4f4f4, 0x3f7fd9, 0xe84a4a, 0x4fbf8a, 0xf2d24a, 0xb0b8c8, 0xf29ac0] };
  for (const [x, y, k] of shelfCells) {
    const bx = SB[x + ',' + y]; if (!bx || FRESH[x + ',' + y]) continue;
    const { cx, cz, sx, sz } = bx, base = new THREE.Color(SHELF_COL[k]);
    const h = heightOf(x, y, 1.75), nb = Math.max(2, Math.floor((h - 0.12) / 0.4) + 1), top = 0.12 + (nb - 1) * 0.4;
    M.push([cx, 0.05, cz, sx - 0.02, 0.1, sz - 0.02, 0x5d626d]);
    for (let b = 0; b < nb; b++) M.push([cx, 0.12 + b * 0.4, cz, sx, 0.05, sz, 0x9aa0ac]);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, c]) => M.push([cx + a * (sx / 2 - 0.03), (top + 0.03) / 2, cz + c * (sz / 2 - 0.03), 0.06, top + 0.03, 0.06, 0x6f7582]));
    if (k === 'm') {                                               // 調味料：しょうゆやお酢の細長い瓶（ふたつき）と、袋・チューブ・箱がぎっしり
      const alongX = sx >= sz, len = alongX ? sx : sz, dep = alongX ? sz : sx;
      const BOTTLE = [0x3a2414, 0x5a3418, 0xc98a2a, 0xe8eef0, 0xc9302c, 0x2f6b3a, 0xf2c230], POUCH = [0xf0e0b0, 0xe86a3a, 0xf4f4f4, 0xd23a2a, 0x8fbf5a, 0xf2c230, 0xe8a0a8, 0x4f8fd9], CAP = [0xc9302c, 0xf4f4f4, 0x2a2a2a, 0xf2c230];
      const put3 = (mid, py, w, hgt, d, c) => C.push(alongX ? [cx + mid, py, cz, w, hgt, d, c] : [cx, py, cz + mid, d, hgt, w, c]);
      for (let lv = 0; lv < nb - 1; lv++) {
        let u = -len / 2 + 0.03;
        for (let i = 0; u < len / 2 - 0.08; i++) {
          const r1 = rnd(x * 31 + lv * 7 + i, y * 17 + i), r2 = rnd(x * 7 + i, y * 29 + lv), r3 = rnd(i * 3 + lv, x + y * 5), r4 = rnd(x * 3 + i, y * 11 + lv * 13);
          const base = 0.12 + lv * 0.4 + 0.025;
          if (r1 < 0.55) {                                         // 瓶
            const w = Math.min(0.06 + r2 * 0.04, len / 2 - 0.03 - u), hgt = 0.22 + r3 * 0.13, mid = u + w / 2;
            put3(mid, base + hgt / 2, w - 0.008, hgt, dep * 0.4, BOTTLE[Math.floor(r4 * BOTTLE.length)]);
            put3(mid, base + hgt + 0.02, w * 0.55, 0.04, dep * 0.22, CAP[Math.floor(r2 * 7.3) % CAP.length]);
            u += w;
          } else {                                                 // 袋・チューブ・箱
            const w = Math.min(0.09 + r2 * 0.08, len / 2 - 0.03 - u), hgt = 0.12 + r3 * 0.14, mid = u + w / 2;
            put3(mid, base + hgt / 2, w - 0.01, hgt, dep * (0.5 + r2 * 0.3), POUCH[Math.floor(r4 * POUCH.length)]);
            u += w;
          }
        }
      }
      continue;
    }
    if (COLORFUL[k]) {                                             // お菓子・日用品・医薬品：大きさのちがう色とりどりの商品
      const alongX = sx >= sz, len = alongX ? sx : sz, dep = alongX ? sz : sx, pal = COLORFUL[k];
      for (let lv = 0; lv < nb - 1; lv++) {
        let u = -len / 2 + 0.03;
        for (let i = 0; u < len / 2 - 0.08; i++) {
          const r1 = rnd(x * 31 + lv * 7 + i, y * 17 + i), r2 = rnd(x * 7 + i, y * 29 + lv), r3 = rnd(i * 3 + lv, x + y * 5);
          const w = Math.min(0.07 + r1 * 0.12, len / 2 - 0.03 - u), hgt = 0.1 + r2 * 0.24, d = dep * (0.55 + r3 * 0.35);
          const c = pal[Math.floor(rnd(x * 3 + i, y * 11 + lv * 13) * pal.length)];
          const py = 0.12 + lv * 0.4 + 0.025 + hgt / 2, mid = u + w / 2;
          C.push(alongX ? [cx + mid, py, cz, w - 0.01, hgt, d, c] : [cx, py, cz + mid, d, hgt, w - 0.01, c]);
          u += w;
        }
      }
      continue;
    }
    for (let lv = 0; lv < nb - 1; lv++) {
      const f = 0.72 + rnd(x * 5 + lv, y * 3) * 0.5;
      G.push([cx, 0.12 + lv * 0.4 + 0.025 + 0.17, cz, sx - 0.06, 0.34, sz - 0.06, base.clone().multiplyScalar(f * 1.1)]);
    }
  }
  const goods = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial({ map: t }), G.length);
  const metal = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial(), M.length);
  const m = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion();
  const put = (mesh, i, [px, py, pz, sx, sy, sz, c]) => { m.compose(new THREE.Vector3(px, py, pz), q, new THREE.Vector3(sx, sy, sz)); mesh.setMatrixAt(i, m); mesh.setColorAt(i, col.set(c)); };
  G.forEach((g, i) => put(goods, i, g)); M.forEach((g, i) => put(metal, i, g));
  scene.add(goods, metal);
  if (C.length) { const cm = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial(), C.length); C.forEach((g, i) => put(cm, i, g)); scene.add(cm); }
}

// ---------- 冷蔵・生鮮の売り場：多段ケース、平台、野菜のカゴ、お惣菜のショーケース、卵の台車、瓶の棚 ----------
{
  const B = [], L = [], V = [], GL = [];                         // B=箱(色つき) L=光る帯 V=多面体(野菜・卵) GL=ガラス
  const PACK = {
    d: [0xd97a86, 0xc95b6b, 0xe8a0a8, 0xb84a5a, 0xe3b9a0], j: [0xf0e8e0, 0xe86f5a, 0x6f8fc9, 0xd9d2c8, 0xf2a07a],
    h: [0x6fbf4a, 0x3f8f35, 0xe08a2a, 0xd23a2a, 0x8a4fa8, 0xf0d050], l: [0xf3d34a, 0x8a4fa8, 0x3f6fc9, 0xf4f4f4, 0x4fae5a, 0xe8823a, 0x7fc4e8],
    b: [0x3a7fd1, 0xe84a3a, 0xf2f2f2, 0x4fbf5a, 0xf2c230, 0xf28a2a, 0x2a2a2a], g: [0xe8c34a, 0x3a7fd1, 0xd23a3a, 0xc9c9c9, 0x4fae5a, 0xf0f0f0, 0x8a5a2a],
    e: [0xe8a23a, 0xc9572a, 0xf0d070, 0x6fae4a, 0xf4f4f4, 0xb03a2a, 0x8a4a2a], k: [0xd9a066, 0xc98a50, 0xf0ebe0],
    m: [0x3a2414, 0xc98a2a, 0xe8eef0, 0xc9302c, 0x2f6b3a, 0xf2c230, 0xf0e0b0], a: [0xe8402a, 0xf2c230, 0x2f8fd9, 0xe86fa8, 0x7a3fb0, 0xf28a2a],
    c: [0xe8402a, 0xf2c230, 0x2f8fd9, 0x4fbf5a, 0xe86fa8, 0xf4f4f4, 0x7a3fb0, 0xf28a2a], i: [0xf0e0b0, 0xe8c070, 0xd9a040, 0xf4f0e8, 0xc9572a, 0xe8402a, 0xb07030],
  };
  const TRIM = { h: 0x2f7d3a, l: 0xe4e6ea, b: 0x2a5f9e, g: 0x1f5a4a };
  const VEG = [[0xa9d16b, 1.5, 1.2], [0x2f6b2a, 1.1, 1.0], [0xe07a2a, 0.5, 1.6], [0xd23a2a, 0.75, 0.7], [0xc9a06a, 0.8, 0.75], [0x8ec46b, 0.45, 2.2]];
  for (const [x, y, k] of shelfCells) {
    const f = FRESH[x + ',' + y]; if (!f) continue;
    const b = SB[x + ',' + y], pal = PACK[k];
    const pc = i => pal[Math.floor(rnd(x * 13 + i, y * 7 + i * 3) * pal.length)];
    // ローカル座標：u=横、v=背中からの距離、y=高さ（島は片側を「背中」とみなす）
    const [fx, fz] = f.front, depth = fx ? b.sx : b.sz;
    const backX = b.cx - fx * depth / 2, backZ = b.cz - fz * depth / 2;
    const put = (arr, u, v, py, su, sv, sy, c) => arr.push(fx ? [backX + fx * v, py, b.cz + u, sv, sy, su, c] : [b.cx + u, py, backZ + fz * v, su, sy, sv, c]);
    const putV = (u, v, py, c, sz, ratio, rr) => V.push(fx ? [backX + fx * v, py, b.cz + u, c, sz, ratio, rr] : [b.cx + u, py, backZ + fz * v, c, sz, ratio, rr]);
    if (f.kind === 'case') {
      const trim = TRIM[k] || 0x2a2d33, upright = 'bg'.includes(k);
      put(B, 0, 0.04, 1.0, 1.0, 0.08, 2.0, 0x1c1e23);              // 背板
      put(B, 0, 0.4, 0.27, 1.0, 0.8, 0.54, trim);                  // 下の台
      put(B, 0, 0.78, 0.6, 1.0, 0.04, 0.14, 0xd8dde3);             // 手前のふち
      put(B, 0, 0.22, 2.02, 1.0, 0.44, 0.08, trim);                // 上の屋根
      put(L, 0, 0.4, 1.97, 0.96, 0.05, 0.02, 0xf4fbff);            // 屋根の照明
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {    // 下の段
        const c = pc(i * 2 + j + 40);
        if (upright) { for (let n = 0; n < 2; n++) put(B, -0.38 + i * 0.32 + n * 0.12, 0.3 + j * 0.22, 0.62, 0.1, 0.1, 0.16, c); }
        else { put(B, -0.32 + i * 0.32, 0.3 + j * 0.24, 0.57, 0.28, 0.2, 0.02, 0xf2f2f2); put(B, -0.32 + i * 0.32, 0.3 + j * 0.24, 0.6, 0.24, 0.16, 0.04, c); }
      }
      for (let lv = 0; lv < 4; lv++) {                             // 上ほど奥行きが浅い棚
        const py = 0.86 + lv * 0.27, end = 0.66 - lv * 0.07;
        put(B, 0, (0.08 + end) / 2, py, 1.0, end - 0.08, 0.025, 0x8f959f);
        put(B, 0, end, py - 0.01, 1.0, 0.012, 0.05, 0xf2e6a0);     // 値札の帯
        put(L, 0, end - 0.06, py - 0.02, 0.94, 0.03, 0.01, 0xeaf6ff); // 棚の下の照明
        if (upright) {                                             // 缶やペットボトルを立てて並べる
          for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
            const v = end - 0.07 - j * 0.14; if (v < 0.12) continue;
            const tall = rnd(x * 3 + i, y + lv * 5) > 0.6, c = pc(lv * 11 + Math.floor(i / 2) + j);
            put(B, -0.42 + i * 0.12, v, py + 0.0125 + (tall ? 0.11 : 0.065), 0.08, 0.08, tall ? 0.22 : 0.13, c);
          }
        } else {
          for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
            const v = end - 0.12 - j * 0.2; if (v < 0.14) continue;
            const c = pc(lv * 9 + i * 2 + j), hh = k === 'l' ? 0.05 + rnd(i + lv, x + j) * 0.1 : 0.045;
            put(B, -0.32 + i * 0.32, v, py + 0.025, 0.28, 0.18, 0.02, k === 'l' ? c : 0xf2f2f2);  // トレー（乳製品は箱）
            put(B, -0.32 + i * 0.32, v, py + 0.035 + hh / 2, 0.24, 0.14, hh, c);
          }
        }
      }
    } else if (f.kind === 'deli') {
      // お惣菜のショーケース：木の腰板、2段の陳列、手前のガラス、上の照明
      put(B, 0, 0.42, 0.42, 1.0, 0.76, 0.84, 0x2a2d33);            // 本体
      put(B, 0, 0.79, 0.4, 1.0, 0.02, 0.8, 0x5a3b26);              // 木の腰板
      put(B, 0, 0.42, 0.86, 1.0, 0.76, 0.04, 0xc9ccd2);            // 下の段の台
      put(B, 0, 0.18, 1.08, 1.0, 0.3, 0.4, 0x2a2d33);              // 奥の高い段
      put(B, 0, 0.18, 1.29, 1.0, 0.3, 0.03, 0xc9ccd2);
      put(B, 0, 0.18, 1.62, 1.0, 0.04, 0.5, 0x3a2a1e);             // 奥の看板の板
      put(L, 0, 0.2, 1.62, 0.6, 0.045, 0.16, 0xf6e3b0);            // 看板（明るい）
      put(GL, 0, 0.76, 1.08, 1.0, 0.01, 0.42, 0);                  // 手前のガラス
      put(L, 0, 0.5, 1.48, 0.96, 0.04, 0.02, 0xfff1cf);            // 暖かい照明
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {    // 弁当・おかずのパック（黒い容器＋中身）
        const c = pc(i * 3 + j), u = -0.36 + i * 0.24;
        put(B, u, 0.45 + j * 0.2, 0.9, 0.2, 0.16, 0.03, 0x1b1b1b); put(B, u, 0.45 + j * 0.2, 0.93, 0.17, 0.13, 0.03, c);
      }
      for (let i = 0; i < 4; i++) { const c = pc(i + 20), u = -0.36 + i * 0.24;
        put(B, u, 0.18, 1.32, 0.2, 0.16, 0.03, 0x1b1b1b); put(B, u, 0.18, 1.35, 0.17, 0.13, 0.03, c); }
    } else if (f.kind === 'egg') {
      // 卵の台車：金属のかごに卵のパックを段々に積む
      const top = 1.6, dv = Math.min(depth, 0.75);
      for (const [u, v] of [[-0.44, 0.06], [0.44, 0.06], [-0.44, dv - 0.04], [0.44, dv - 0.04]]) put(B, u, v, top / 2, 0.03, 0.03, top, 0xa9aeb6);
      for (let lv = 0; lv < 5; lv++) {
        const py = 0.12 + lv * 0.32;
        put(B, 0, dv / 2, py, 0.92, dv - 0.06, 0.02, 0x9aa0ac);
        put(B, 0, dv - 0.03, py + 0.12, 0.9, 0.01, 0.015, 0xa9aeb6);  // 手前の柵
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          const u = -0.29 + i * 0.29, v = 0.2 + j * (dv - 0.32), brown = rnd(x + lv, y + i) > 0.35;
          for (let st = 0; st < 2; st++) {                         // パックを2つ重ねる
            const yy = py + 0.04 + st * 0.07;
            put(B, u, v, yy, 0.27, 0.15, 0.012, 0xe8ecef);         // 透明パックの底
            for (let e = 0; e < 5; e++) for (let w = 0; w < 2; w++)
              putV(u - 0.1 + e * 0.05, v - 0.035 + w * 0.07, yy + 0.03, brown ? (e + w) % 3 ? 0xd9a066 : 0xc98a50 : 0xf0ebe0, 0.25, 1.3, 0);
          }
        }
      }
    } else if (f.kind === 'flat') {
      // 平台：腰の高さの冷蔵ケース。上からパックが見える（お惣菜は木の腰板）
      const lw = f.alongX ? 1.0 : 0.9, ld = f.alongX ? 0.9 : 1.0;
      const wood = k === 'e' || k === 'i';
      B.push([b.cx, 0.38, b.cz, lw, 0.76, ld, k === 'e' ? 0x5a3b26 : k === 'i' ? 0x7a3b24 : 0x2a2d33]);
      B.push([b.cx, 0.79, b.cz, lw, 0.06, ld, 0x9aa0ac]);
      L.push([b.cx, 0.8, b.cz, lw * 0.9, 0.012, ld * 0.85, wood ? 0xfff1cf : 0xdfefff]);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const px = b.cx + (-0.3 + i * 0.3) * (f.alongX ? 1 : 0.9), pz = b.cz + (-0.28 + j * 0.28) * (f.alongX ? 0.9 : 1);
        B.push([px, 0.84, pz, 0.26, 0.02, 0.22, k === 'e' ? 0x1b1b1b : 0xf2f2f2]); B.push([px, 0.87, pz, 0.22, 0.045, 0.18, pc(i * 3 + j)]);
      }
      for (const s of [-1, 1]) B.push(f.alongX ? [b.cx, 0.72, b.cz + s * 0.455, 1.0, 0.05, 0.012, 0xf2e6a0] : [b.cx + s * 0.455, 0.72, b.cz, 0.012, 0.05, 1.0, 0xf2e6a0]);
    } else if (f.kind === 'pile') {
      // 平積み（乾いた商品）：腰より低い台に、段ボールごと商品を積む（2026-12-19、まろ）
      const lw = f.alongX ? 1.0 : 0.9, ld = f.alongX ? 0.9 : 1.0, pal = PACK[k] || [SHELF_COL[k] || 0x888888, 0xf4f4f4, 0xe8c070];
      B.push([b.cx, 0.27, b.cz, lw, 0.54, ld, 0x6a5a48]);                    // 台
      B.push([b.cx, 0.55, b.cz, lw, 0.03, ld, 0x9aa0ac]);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const px = b.cx + (i - .5) * lw * 0.48, pz = b.cz + (j - .5) * ld * 0.48, n = 1 + Math.floor(rnd(x * 3 + i, y * 7 + j) * 2);
        for (let s = 0; s < n; s++) {
          const c = pal[Math.floor(rnd(x * 5 + i + s, y * 3 + j) * pal.length)];
          B.push([px, 0.57 + s * 0.16 + 0.075, pz, lw * 0.44, 0.15, ld * 0.44, s === 0 && n > 1 ? 0xb08a5a : c]);   // 下は段ボール、上は商品
        }
      }
    } else if (f.kind === 'bottle') {
      // 瓶の棚（島）：両側から見える金属の棚に、酒瓶やペットボトルを並べる
      const dv = depth;
      for (const [u, v] of [[-0.47, 0.03], [0.47, 0.03], [-0.47, dv - 0.03], [0.47, dv - 0.03]]) put(B, u, v, 0.8, 0.05, 0.05, 1.6, 0x6f7582);
      put(B, 0, dv / 2, 0.8, 0.96, 0.03, 1.5, 0x5d626d);            // 真ん中の背板
      for (let lv = 0; lv < 4; lv++) {
        const py = 0.1 + lv * 0.4;
        put(B, 0, dv / 2, py, 1.0, dv, 0.04, 0x9aa0ac);
        if (lv === 3) continue;
        for (const side of [0, 1]) for (let i = 0; i < 6; i++) {
          const v = side ? dv * 0.75 : dv * 0.25, tall = rnd(x * 5 + i, y + lv + side) > 0.4;
          const c = k === 'g' ? [0x4a2a12, 0x1f4a2a, 0xd8e0e0, 0x6a3a1a, 0x2a2a2a][Math.floor(rnd(i + side, x * y + lv) * 5)] : pc(lv * 7 + i + side);
          put(B, -0.4 + i * 0.16, v, py + 0.02 + (tall ? 0.16 : 0.11), 0.08, 0.08, tall ? 0.32 : 0.22, c);
          if (tall) put(B, -0.4 + i * 0.16, v, py + 0.02 + 0.36, 0.03, 0.03, 0.08, c); // 瓶の首
        }
      }
    } else if (f.kind === 'freezer') {
      // 冷凍の縦型ケース：暗い茶色の台、ガラス扉（1マスに1枚）、白く光る棚に色とりどりの袋、上に売り場の看板
      const sign = [0x2b3a8a, 0xc8302c, 0xe0a020, 0x2f7d3a][Math.floor(rnd(x * 5, y * 3) * 4)];
      put(B, 0, 0.04, 1.0, 1.0, 0.08, 2.0, 0x1c1e23);                // 背板
      put(B, 0, 0.4, 0.17, 1.0, 0.8, 0.34, 0x4a2a26);                // 暗い茶色の台
      put(B, 0, 0.4, 2.05, 1.0, 0.8, 0.1, 0x2a2d33);                 // 上の枠
      put(B, 0, 0.79, 2.0, 0.9, 0.02, 0.16, sign);                   // 売り場の看板
      put(L, 0, 0.4, 1.99, 0.96, 0.05, 0.02, 0xf4fbff);              // 中の照明
      for (let lv = 0; lv < 5; lv++) {
        const py = 0.5 + lv * 0.3;
        put(B, 0, 0.38, py, 0.96, 0.62, 0.02, 0xe8ecef);             // 棚板
        put(L, 0, 0.7, py - 0.005, 0.94, 0.02, 0.03, 0xf4fbff);      // 棚の手前の白い帯
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          const h = 0.1 + rnd(x * 7 + i + lv, y * 3 + j) * 0.08, c = pc(lv * 7 + i * 2 + j);
          put(B, -0.32 + i * 0.32, 0.22 + j * 0.28, py + 0.01 + h / 2, 0.26, 0.2, h, c);
        }
      }
      {                                                              // ガラス扉：開け閉めできるように、1枚ずつ別の部品にする
        const o = fx ? [fx, 0, 0] : [0, 0, fz], ex = [o[2], 0, -o[0]];   // 外向きと、扉の横向き
        const cx0 = fx ? backX + fx * 0.79 : b.cx, cz0 = fx ? b.cz : backZ + fz * 0.79;
        const pivot = new THREE.Group(), door = new THREE.Group();
        pivot.position.set(cx0 - 0.49 * ex[0], 0, cz0 - 0.49 * ex[2]);   // 蝶番（扉の横のはし）
        pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...ex), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...o)));
        const part = (w, h, d, px, py, pz, mat) => { const mm = new THREE.Mesh(unit, mat); mm.scale.set(w, h, d); mm.position.set(px, py, pz); door.add(mm); };
        part(0.98, 1.7, 0.012, 0.49, 1.18, 0, doorGlass);
        for (const s of [-1, 1]) part(0.03, 1.7, 0.04, 0.49 + s * 0.485, 1.18, 0, doorFrame);
        part(0.02, 0.4, 0.03, 0.89, 1.15, 0.03, doorHandle);
        pivot.add(door); scene.add(pivot);
        freezerDoors.push({ x, y, pivot, door, cx: cx0, cz: cz0, ox: o[0], oz: o[2] });
      }
    } else if (f.kind === 'chest') {
      // 冷凍の平置き（島）：白い箱の上が開いていて、アイスのカップや袋が山盛りに見える
      const lw = f.alongX ? 1.0 : 0.9, ld = f.alongX ? 0.9 : 1.0;
      B.push([b.cx, 0.07, b.cz, lw - 0.08, 0.14, ld - 0.08, 0x2a2d33]);       // 足もとの暗い部分
      B.push([b.cx, 0.47, b.cz, lw, 0.66, ld, 0xdfe6ec]);                      // 白い本体
      for (const s of [-1, 1]) {                                               // 上の縁（4辺）
        B.push([b.cx + s * (lw / 2 - 0.02), 0.83, b.cz, 0.04, 0.06, ld, 0x9aa0ac]);
        B.push([b.cx, 0.83, b.cz + s * (ld / 2 - 0.02), lw, 0.06, 0.04, 0x9aa0ac]);
      }
      L.push([b.cx, 0.78, b.cz, lw * 0.9, 0.01, ld * 0.85, 0xdfefff]);          // 中の白い光
      const pal = PACK.c;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const px = b.cx + (-0.36 + i * 0.24) * (f.alongX ? 1 : 0.9), pz = b.cz + (-0.33 + j * 0.22) * (f.alongX ? 0.9 : 1);
        const cup = rnd(x * 3 + i, y * 5 + j) > 0.55, h = cup ? 0.07 : 0.05 + rnd(x + i * 2, y + j) * 0.05, c = cup ? [0xf0e8b0, 0xf2c230, 0xe86fa8, 0xf4f4f4][(i + j) % 4] : pal[Math.floor(rnd(x * 9 + i, y * 4 + j) * pal.length)];
        B.push([px, 0.8 + h / 2, pz, cup ? 0.16 : 0.22, h, cup ? 0.16 : 0.18, c]);
        if (rnd(x + j, y * 2 + i) > 0.6) B.push([px, 0.8 + h + 0.025, pz, 0.2, 0.05, 0.16, pal[(i * 3 + j) % pal.length]]);   // 重ねた袋
      }
      for (const s of [-1, 1]) B.push(f.alongX ? [b.cx, 0.9, b.cz + s * (ld / 2 - 0.005), lw, 0.02, 0.012, 0xcfe3ea] : [b.cx + s * (lw / 2 - 0.005), 0.9, b.cz, 0.012, 0.02, ld, 0xcfe3ea]);   // 手前の透明な縁
    } else if (f.kind === 'breadwall') {
      // 壁ぞいのパンの棚：赤みのある木の台に、奥から手前へ低くなる段。袋入りのパンが並ぶ
      put(B, 0, 0.04, 1.0, 1.0, 0.08, 2.0, 0x2a2020);                // 背板
      put(B, 0, 0.4, 0.25, 1.0, 0.8, 0.5, 0x7a3b24);                 // 木の台
      put(B, 0, 0.4, 0.51, 1.0, 0.8, 0.03, 0x2a2020);                // 台の縁
      put(L, 0, 0.3, 1.93, 0.96, 0.05, 0.02, 0xfff1cf);              // 暖かい照明
      for (let lv = 0; lv < 4; lv++) {
        const py = 0.62 + lv * 0.3, end = 0.72 - lv * 0.1;
        put(B, 0, (0.08 + end) / 2, py, 1.0, end - 0.08, 0.025, 0x2a2d33);
        put(B, 0, end, py - 0.01, 1.0, 0.012, 0.05, 0xf2e6a0);       // 値札の帯
        for (let i = 0; i < 4; i++) {
          const h = 0.09 + rnd(x * 5 + i, y * 3 + lv) * 0.09, c = pc(lv * 5 + i);
          put(B, -0.375 + i * 0.25, end - 0.13, py + 0.0125 + h / 2, 0.22, 0.2, h, c);
        }
      }
    } else if (f.kind === 'bread') {
      // 島のパンの棚：赤みのある木の台に、真ん中の黒い柱と、両側の段。袋入りの食パンや菓子パンを並べる
      const al = f.alongX, lw = al ? 1.0 : 0.9, ld = al ? 0.9 : 1.0;
      const pb = (u, w, py, su, sw, sy, c) => B.push(al ? [b.cx + u, py, b.cz + w, su, sy, sw, c] : [b.cx + w, py, b.cz + u, sw, sy, su, c]);
      pb(0, 0, 0.37, 1.0, 0.9, 0.74, 0x7a3b24);                      // 木の台
      pb(0, 0, 0.75, 1.0, 0.9, 0.03, 0x2a2020);                      // 台の縁
      pb(0, 0, 1.28, 0.05, 0.05, 1.0, 0x15161a);                     // 真ん中の黒い柱
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {                                // 台の上に直に置いた食パン
          const h = 0.1 + rnd(x * 5 + i, y + s) * 0.06;
          pb(-0.375 + i * 0.25, s * 0.28, 0.78 + h / 2, 0.22, 0.2, h, pc(i + s * 3 + 9));
        }
        for (let lv = 0; lv < 3; lv++) {
          const py = 1.0 + lv * 0.26, w = s * (0.3 - lv * 0.06);
          pb(0, w, py, 0.98, 0.26, 0.025, 0x2a2d33);                 // 段の板
          pb(0, w + s * 0.13, py - 0.01, 0.98, 0.012, 0.05, 0xf2e6a0); // 値札の帯
          for (let i = 0; i < 4; i++) {
            const h = 0.09 + rnd(x * 3 + i + lv, y * 7 + s) * 0.09;
            pb(-0.375 + i * 0.25, w, py + 0.0125 + h / 2, 0.22, 0.2, h, pc(lv * 5 + i + (s + 1) * 2));
          }
        }
      }
    } else {
      // 野菜のカゴ：木の台にカゴを段々に置いて山盛り
      const low = 0.55, top = 0.95;
      B.push([b.cx, low / 2, b.cz, 0.98, low, 0.9, 0x6b4426]);
      B.push([b.cx, low + (top - low) / 2, b.cz, 0.42, top - low, 0.42, 0x7d5130]);
      const spots = [[-0.26, -0.22, low], [0.26, -0.22, low], [-0.26, 0.22, low], [0.26, 0.22, low], [0, 0, top]];
      spots.forEach(([ox, oz, by], si) => {
        B.push([b.cx + ox, by + 0.06, b.cz + oz, 0.4, 0.12, 0.36, 0xa77b45]);
        const vk = VEG[Math.floor(rnd(x * 5 + si, y * 9 + si) * VEG.length)];
        for (let n = 0; n < 5; n++) {
          const a = rnd(x * 7 + si, y * 5 + n) * Math.PI * 2, rr = n === 4 ? 0 : 0.1;
          V.push([b.cx + ox + Math.cos(a) * rr, by + 0.17 + (n === 4 ? 0.07 : 0), b.cz + oz + Math.sin(a) * rr, vk[0], vk[1], vk[2], rnd(n, x + y + si)]);
        }
      });
    }
  }
  const m = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const inst = (geo, mat, arr, fn, ci) => { if (!arr.length) return; const im = new THREE.InstancedMesh(geo, mat, arr.length); arr.forEach((a, i) => { fn(a); im.setMatrixAt(i, m); if (ci !== undefined) im.setColorAt(i, col.set(a[ci])); }); scene.add(im); };
  const bx = a => m.compose(new THREE.Vector3(a[0], a[1], a[2]), q.identity(), new THREE.Vector3(a[3], a[4], a[5]));
  inst(unit, new THREE.MeshLambertMaterial(), B, bx, 6);
  inst(unit, new THREE.MeshBasicMaterial(), L, bx, 6);
  inst(unit, new THREE.MeshLambertMaterial({ color: 0xcfe3ea, transparent: true, opacity: 0.22, depthWrite: false }), GL, bx);
  inst(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), V,
    a => m.compose(new THREE.Vector3(a[0], a[1], a[2]), q.setFromEuler(e.set(a[6] * 3, a[6] * 6, a[5] > 1.5 ? 1.3 : 0)), new THREE.Vector3(a[4], a[4] * (a[5] > 1.5 ? 0.6 : 0.85), a[4] * a[5])), 3);
}

// ---------- bakery: 焼きたてパン（木のひな壇にカゴ、丸いパンを山盛り） ----------
if (bakeryCells.length) {
  const wood = [], baskets = [], buns = [];
  const BUN = [0xc98a3f, 0xb06a28, 0xdcae6a, 0x8f4f1e, 0xe8c58c, 0xa35a26];
  for (const [x, y] of bakeryCells) {
    const cx = x + .5, cz = y + .5, top = heightOf(x, y, 1.1);
    const low = Math.max(0.5, top - 0.35);
    wood.push([cx, low / 2, cz, 0.98, low, 0.98, 0x6b4426]);            // 下の台
    wood.push([cx, low + (top - low) / 2, cz, 0.5, top - low, 0.5, 0x7d5130]); // 上の段（真ん中が高い）
    const spots = [[-0.27, -0.27, low], [0.27, -0.27, low], [-0.27, 0.27, low], [0.27, 0.27, low], [0, 0, top]];
    spots.forEach(([ox, oz, by], si) => {
      baskets.push([cx + ox, by + 0.05, cz + oz, si === 4 ? 0.42 : 0.4, 0.1, si === 4 ? 0.42 : 0.4, 0xa77b45]);
      for (let b = 0; b < 5; b++) {
        const a = rnd(x * 7 + si, y * 5 + b) * Math.PI * 2, rr = b === 4 ? 0 : 0.1 + rnd(x + b, y + si) * 0.04;
        buns.push([cx + ox + Math.cos(a) * rr, by + 0.13 + (b === 4 ? 0.06 : 0), cz + oz + Math.sin(a) * rr,
          BUN[Math.floor(rnd(x * 3 + b, y * 11 + si) * BUN.length)], rnd(b, x * y + si)]);
      }
    });
  }
  const m = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const mk = (geo, mat, arr, fn) => { const im = new THREE.InstancedMesh(geo, mat, arr.length); arr.forEach((a, i) => { fn(a); im.setMatrixAt(i, m); im.setColorAt(i, col.set(a[a.length === 7 ? 6 : 3])); }); scene.add(im); };
  const box = a => m.compose(new THREE.Vector3(a[0], a[1], a[2]), q.identity(), new THREE.Vector3(a[3], a[4], a[5]));
  mk(unit, new THREE.MeshLambertMaterial(), wood, box);
  mk(unit, new THREE.MeshLambertMaterial(), baskets, box);
  // 丸いパン：ローポリの球を平たくつぶして、少し回す
  mk(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshLambertMaterial({ flatShading: true, emissive: 0x3a1a00 }), buns,
    a => m.compose(new THREE.Vector3(a[0], a[1], a[2]), q.setFromEuler(e.set(0, a[4] * 6, 0)), new THREE.Vector3(1.15, 0.7, 1.0)));
  // 売り場だけ少し暖かい光
  const c = bakeryCells.reduce((s, [x, y]) => [s[0] + x + .5, s[1] + y + .5], [0, 0]).map(v => v / bakeryCells.length);
  const warm = new THREE.PointLight(0xffb86b, 6, 9, 1.6); warm.position.set(c[0], 2.4, c[1]); scene.add(warm);
}
export { freezerDoors };
