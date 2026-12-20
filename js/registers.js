// レジのまわり：セルフレジとセミセルフの精算機、サッカー台、天井の番号札、レジ台
import * as THREE from '../vendor/three.module.js';
import { H, W, D, tileAt, isSolid, sackerBack } from './map.js';
import { scene } from './scene.js';
import { unit, regCells, deskCells, sackerCells } from './store.js';

// ---------- registers: セルフレジ（白い本体・画面・読み取り台）。R=電源が入っている、4=電源が切れている ----------
if (regCells.length) {
  const isReg = (x, y) => { const c = tileAt(x, y); return c === 'R' || c === '4' || c === 'r'; };
  const white = new THREE.MeshLambertMaterial({ color: 0xe3e6ec }), grey = new THREE.MeshLambertMaterial({ color: 0x8d93a0 }), dark = new THREE.MeshLambertMaterial({ color: 0x2a2e37 });
  const scrOn = new THREE.MeshBasicMaterial({ color: 0xa9e2ff }), scrOff = new THREE.MeshLambertMaterial({ color: 0x050609, emissive: 0x04050a });
  const ledOn = new THREE.MeshBasicMaterial({ color: 0x5dff8a }), basketMat = new THREE.MeshLambertMaterial({ color: 0xc0392b });
  const part = (g, w, h, d, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); m.rotation.z = rz; g.add(m); return m; };
  for (const [x, y, t] of regCells) {
    const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5);
    // 向き：背中合わせの相手がいたら反対側が正面。いなければ通れる側
    const dirs = [[1, 0, 0], [-1, 0, Math.PI], [0, 1, -Math.PI / 2], [0, -1, Math.PI / 2]];
    let ang = 0;
    // セルフレジ（R・4）：通路をはさんで向かいにセルフレジの列があれば、そちらを向く（向かい合わせ。2026-12-19、まろ）
    // セミセルフの精算機（r）は、組の相手（向かいの精算機）を見つけて、その反対（外）を向く
    const isSelf = (a, b) => { const c = tileAt(a, b); return t === 'r' ? c === 'r' : c === 'R' || c === '4'; };
    // いちばん近い向かいの台（どの方向にもいれば、近いほう）
    const nearN = ([dx, dy]) => isSolid(x + dx, y + dy) ? 99 : ([2, 3, 4].find(n => [-2, -1, 0, 1, 2].some(o => isSelf(x + dx * n + dy * o, y + dy * n + dx * o))) || 99);
    const across = dirs.map(d => [d, nearN(d)]).filter(([, n]) => n < 99).sort((a, b) => a[1] - b[1]).map(([d]) => d)[0];
    const partner = dirs.find(([dx, dy]) => isReg(x + dx, y + dy));
    if (across && t === 'r') ang = dirs.find(([a, b]) => a === -across[0] && b === -across[1])[2];   // セミセルフは向かいの台と背中合わせ（外向き。2026-12-19、まろ「そとむき」）
    else if (across) ang = across[2];
    else if (partner) { const [dx, dy] = partner; ang = dirs.find(([a, b]) => a === -dx && b === -dy)[2]; }
    else { const open = dirs.find(([dx, dy]) => !isSolid(x + dx, y + dy)); if (open) ang = open[2]; }
    g.rotation.y = ang;
    if (t === 'r') {                                              // セミセルフの精算機（店員が商品を通し、お客がここで払う。2026-12-19、まろ：有人レジはやめる）
      part(g, 0.46, 0.34, 0.6, dark, -0.12, 0.17, 0);             // 黒い下の箱
      part(g, 0.02, 0.12, 0.3, white, 0.115, 0.2, 0);             // 下のカゴ置き
      part(g, 0.46, 0.66, 0.6, white, -0.12, 0.67, 0);            // 本体（写真の白い精算機）
      part(g, 0.36, 0.42, 0.5, white, -0.14, 1.2, 0);             // 上の段（お金の口）
      part(g, 0.04, 0.24, 0.04, grey, -0.2, 1.5, 0);              // 画面の柱
      part(g, 0.02, 0.05, 0.22, dark, 0.085, 1.08, -0.1);         // お札の口
      part(g, 0.02, 0.07, 0.1, dark, 0.085, 0.98, 0.14);          // 小銭の口
      part(g, 0.14, 0.04, 0.2, grey, 0.14, 0.96, 0.14);           // 小銭の受け皿
      part(g, 0.06, 0.46, 0.5, white, -0.02, 1.62, 0, 0.32);      // 画面のふち
      part(g, 0.04, 0.38, 0.42, scrOff, 0.005, 1.62, 0, 0.32);    // 画面（消えている）
      part(g, 0.12, 0.08, 0.14, dark, 0.12, 1.3, 0.22);           // カード読み取り機
      scene.add(g); continue;
    }
    const on = t === 'R';                                         // セルフレジ（縦長の本体、胸の高さに大きい画面）
    part(g, 0.44, 1.12, 0.68, white, -0.24, 0.56, 0);             // 本体
    part(g, 0.02, 0.5, 0.5, grey, -0.01, 0.66, 0);                // 前面パネル
    part(g, 0.02, 0.05, 0.22, dark, 0.005, 0.78, -0.1);           // お札の口
    part(g, 0.02, 0.07, 0.1, dark, 0.005, 0.6, -0.15);            // 小銭の口
    part(g, 0.02, 0.03, 0.18, dark, 0.005, 0.5, 0.12);            // レシートの口
    part(g, 0.34, 0.05, 0.6, grey, 0.14, 0.9, 0);                 // 読み取り台
    part(g, 0.22, 0.012, 0.26, dark, 0.14, 0.93, 0);              // スキャナーの窓
    part(g, 0.04, 0.24, 0.34, dark, -0.02, 1.02, 0);              // 縦のスキャナー
    part(g, 0.06, 0.6, 0.66, white, -0.1, 1.45, 0, 0.32);         // 画面のふち
    part(g, 0.04, 0.5, 0.56, on ? scrOn : scrOff, -0.075, 1.45, 0, 0.32); // 画面
    part(g, 0.14, 0.1, 0.16, dark, 0.1, 1.02, 0.3);               // カード読み取り機
    part(g, 0.04, 0.5, 0.04, grey, -0.4, 1.37, 0.3);              // ランプの柱
    if (on) {
      part(g, 0.09, 0.09, 0.09, ledOn, -0.4, 1.66, 0.3);          // 緑のランプ
      part(g, 0.26, 0.13, 0.36, basketMat, 0.16, 0.99, -0.12);    // 台の上のカゴ
      const l = new THREE.PointLight(0x9fdcff, 4.5, 9, 2); l.position.set(0.5, 1.5, 0); g.add(l);
    } else part(g, 0.09, 0.09, 0.09, dark, -0.4, 1.66, 0.3);
    scene.add(g);
  }
}

// ---------- サッカー台（壁ぞいの袋詰め台）：白い台、奥に低い板、ロール袋 ----------
if (sackerCells.length) {
  const white = new THREE.MeshLambertMaterial({ color: 0xe6e8ee }), grey = new THREE.MeshLambertMaterial({ color: 0x8d93a0 }), dark = new THREE.MeshLambertMaterial({ color: 0x3a3f4a });
  const roll = new THREE.MeshLambertMaterial({ color: 0xd8dfd0 }), basketMat = new THREE.MeshLambertMaterial({ color: 0xc0392b });
  const part = (g, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m; };
  for (const [x, y] of sackerCells) {
    const [dx, dy] = sackerBack(x, y);
    const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5);
    g.rotation.y = Math.atan2(-dx, -dy);                          // 手前(+z)が通路、奥(-z)が壁
    part(g, 1.0, 0.82, 0.56, white, 0, 0.41, -0.2);               // 台
    part(g, 1.0, 0.04, 0.6, grey, 0, 0.84, -0.2);                 // 天板
    part(g, 1.0, 0.36, 0.04, white, 0, 1.04, -0.48);              // 奥の板
    part(g, 0.03, 0.2, 0.14, dark, 0.3, 1.1, -0.42);              // ロール袋の金具
    const rl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8), roll);
    rl.rotation.z = Math.PI / 2; rl.position.set(0.2, 1.12, -0.36); g.add(rl);  // ロール袋
    if ((x * 7 + y * 3) % 3 === 0) part(g, 0.34, 0.13, 0.26, basketMat, -0.2, 0.93, -0.15); // 置きっぱなしのカゴ
    scene.add(g);
  }
}

// ---------- 天井から吊るした番号札（R1, R2…、セルフレジは「セルフ」） ----------
if (regCells.length) {
  const sorted = [...regCells].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x555a63 });
  sorted.forEach(([x, y, t], i) => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 80;
    const c = cv.getContext('2d');
    c.fillStyle = '#1d2027'; c.beginPath(); c.roundRect(4, 4, 120, 72, 30); c.fill();
    c.strokeStyle = '#e8e8e8'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#f2f2f2'; c.font = 'bold 40px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('R' + (i + 1), 64, 34);
    c.font = 'bold 15px sans-serif'; c.fillStyle = t === 'R' ? '#6dff9a' : t === 'r' ? '#bbb' : '#8fd3ff';
    c.fillText(t === 'r' ? 'セミセルフ' : t === 'R' ? 'セルフ 利用可' : 'セルフ', 64, 62);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, color: t === 'R' ? 0xffffff : 0x9a9a9a });
    for (const r of [0, Math.PI]) {                                // 両面（裏返しの文字にならないよう2枚）
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.39), mat);
      m.position.set(x + .5 + (r ? -0.001 : 0.001) * 0, 2.35, y + .5 + (r ? -0.012 : 0.012)); m.rotation.y = r; scene.add(m);
    }
    for (const dx of [-0.22, 0.22]) { const w = new THREE.Mesh(unit, poleMat); w.scale.set(0.015, H - 2.55, 0.015); w.position.set(x + .5 + dx, (H + 2.55) / 2, y + .5); scene.add(w); }
  });
}

// ---------- レジ台: セミセルフの精算機の手前＝商品を置くベルト、それ以外＝袋詰め台 ----------
if (deskCells.length) {
  const white = new THREE.MeshLambertMaterial({ color: 0xe3e6ec }), grey = new THREE.MeshLambertMaterial({ color: 0x8d93a0 }), dark = new THREE.MeshLambertMaterial({ color: 0x2a2e37 });
  const belt = new THREE.MeshLambertMaterial({ color: 0x3a3f4a }), basketMat = new THREE.MeshLambertMaterial({ color: 0xc0392b }), bag = new THREE.MeshLambertMaterial({ color: 0xcfd6c8 });
  const part = (g, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m; };
  for (const [x, y] of deskCells) {
    const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5);
    const isBelt = tileAt(x, y + 1) === 'r';
    part(g, 0.88, 0.86, 0.9, white, 0, 0.43, 0);                  // 台の本体
    if (isBelt) {
      part(g, 0.7, 0.03, 0.9, belt, 0, 0.88, 0);                  // ベルト
      for (let i = 0; i < 5; i++) part(g, 0.7, 0.012, 0.03, grey, 0, 0.9, -0.36 + i * 0.18); // ベルトの筋
      part(g, 0.09, 0.05, 0.92, grey, -0.4, 0.9, 0); part(g, 0.09, 0.05, 0.92, grey, 0.4, 0.9, 0); // 縁
      part(g, 0.34, 0.12, 0.26, basketMat, 0, 1.0, -0.15);        // お客のカゴ
    } else {
      part(g, 0.9, 0.04, 0.92, grey, 0, 0.88, 0);                 // 天板
      part(g, 0.06, 0.34, 0.06, grey, 0.3, 1.07, 0.3);            // レジ袋スタンド
      part(g, 0.16, 0.2, 0.05, bag, 0.3, 1.1, 0.3);               // 袋
      part(g, 0.3, 0.1, 0.24, basketMat, -0.12, 0.97, -0.1);      // 置かれたカゴ
    }
    scene.add(g);
  }
}

// ---------- アテンダントの台（地図の「3」）：セルフレジを見守る店員が立つ、小さい台とモニター、呼び出しランプ。会計はできない ----------
{
  const white = new THREE.MeshLambertMaterial({ color: 0xe3e6ec }), grey = new THREE.MeshLambertMaterial({ color: 0x8d93a0 }), dark = new THREE.MeshLambertMaterial({ color: 0x2a2e37 });
  const scr = new THREE.MeshLambertMaterial({ color: 0x0a0d12, emissive: 0x0b1a26 }), lamp = new THREE.MeshLambertMaterial({ color: 0x5a1a1a, emissive: 0x220404 });
  const part = (g, w, h, d, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); m.rotation.z = rz; g.add(m); return m; };
  const dirs = [[1, 0, 0], [-1, 0, Math.PI], [0, 1, -Math.PI / 2], [0, -1, Math.PI / 2]];
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    if (tileAt(x, y) !== '3') continue;
    const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5);
    const open = dirs.find(([dx, dy]) => !isSolid(x + dx, y + dy)); if (open) g.rotation.y = open[2];   // +x が店員の立つ側
    part(g, 0.5, 1.0, 0.8, white, -0.15, 0.5, 0);                // 台
    part(g, 0.56, 0.04, 0.86, grey, -0.15, 1.02, 0);             // 天板
    part(g, 0.02, 0.6, 0.6, grey, 0.105, 0.5, 0);                // 前の板
    part(g, 0.06, 0.3, 0.06, grey, -0.25, 1.18, 0);              // モニターの柱
    part(g, 0.05, 0.34, 0.5, dark, -0.22, 1.42, 0, -0.3);        // モニター（セルフレジの様子）
    part(g, 0.02, 0.28, 0.44, scr, -0.195, 1.42, 0, -0.3);
    part(g, 0.25, 0.04, 0.32, dark, 0.0, 1.06, 0.1);             // キーボード
    part(g, 0.04, 0.9, 0.04, grey, -0.35, 1.45, -0.36);          // 呼び出しランプの柱
    part(g, 0.1, 0.12, 0.1, lamp, -0.35, 1.95, -0.36);           // 呼び出しランプ（消えている）
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 40; const c = cv.getContext('2d');
    c.fillStyle = '#1d3f78'; c.fillRect(0, 0, 128, 40); c.fillStyle = '#fff'; c.font = 'bold 18px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('アテンダント', 64, 21);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.16), new THREE.MeshLambertMaterial({ map: tex }));
    pl.position.set(0.115, 0.85, 0); pl.rotation.y = Math.PI / 2; g.add(pl);
    scene.add(g);
  }
}

const copiers = [];   // コピー機の位置と、正面の向き（ox, oz）。js/events.js で使う
// ---------- コピー機・両替機・電子レンジのコーナー（地図の「5」、まろ 2026-12-19）：並びの順に、コピー機、両替機、電子レンジの台をくり返す。使えない飾り ----------
{
  const white = new THREE.MeshLambertMaterial({ color: 0xe8eaee }), grey = new THREE.MeshLambertMaterial({ color: 0x8d93a0 }), dark = new THREE.MeshLambertMaterial({ color: 0x2a2e37 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x1a2430, emissive: 0x05080c }), green = new THREE.MeshLambertMaterial({ color: 0x2f7a5a });
  const part = (g, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m; };
  const label = (g, text, bg, y) => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 36; const c = cv.getContext('2d');
    c.fillStyle = bg; c.fillRect(0, 0, 128, 36); c.fillStyle = '#fff'; c.font = 'bold 18px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 64, 19);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.14), new THREE.MeshLambertMaterial({ map: tex })); pl.position.set(0.32, y, 0); pl.rotation.y = Math.PI / 2; g.add(pl);
  };
  const dirs = [[1, 0, 0], [-1, 0, Math.PI], [0, 1, -Math.PI / 2], [0, -1, Math.PI / 2]];
  const cells = []; for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (tileAt(x, y) === '5') cells.push([x, y]);
  cells.forEach(([x, y], i) => {
    const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5);
    const open = dirs.find(([dx, dy]) => !isSolid(x + dx, y + dy)); if (open) g.rotation.y = open[2];   // +x が通路側
    const k = i % 3;
    if (k === 0) {            // コピー機
      part(g, 0.6, 0.9, 0.8, white, 0, 0.45, 0); part(g, 0.62, 0.1, 0.82, grey, 0, 0.95, 0); part(g, 0.4, 0.02, 0.5, glass, 0, 1.01, 0);
      part(g, 0.12, 0.08, 0.3, dark, 0.26, 0.92, 0.2); part(g, 0.3, 0.04, 0.5, grey, 0.0, 0.6, -0.42); label(g, 'コピー', '#1d3f78', 0.7);
      const lamp = part(g, 0.03, 0.025, 0.03, new THREE.MeshBasicMaterial({ color: 0x1c2a1c }), 0.3, 0.97, 0.06);   // 動いている間だけ緑に点滅（js/events.js の「コピー機の暴走」）
      copiers.push({ x: x + .5, z: y + .5, ox: open ? open[0] : 1, oz: open ? open[1] : 0, lamp });
    } else if (k === 1) {     // 両替機
      part(g, 0.55, 1.5, 0.6, white, -0.05, 0.75, 0); part(g, 0.02, 0.3, 0.4, glass, 0.23, 1.15, 0);
      part(g, 0.02, 0.05, 0.22, dark, 0.235, 0.9, -0.08); part(g, 0.12, 0.08, 0.2, grey, 0.27, 0.6, 0.1); label(g, '両替機', '#2f7a5a', 1.42);
    } else {                  // 電子レンジの台：台の上にレンジ2台
      part(g, 0.6, 0.85, 0.8, grey, -0.05, 0.425, 0); part(g, 0.62, 0.04, 0.82, white, -0.05, 0.87, 0);
      for (const z of [-0.2, 0.2]) { part(g, 0.4, 0.26, 0.36, white, -0.05, 1.02, z); part(g, 0.02, 0.18, 0.24, glass, 0.155, 1.02, z - 0.03); part(g, 0.02, 0.2, 0.06, dark, 0.155, 1.02, z + 0.13); }
      part(g, 0.03, 0.1, 0.5, green, 0.25, 0.75, 0); label(g, '電子レンジ', '#7a3b24', 0.6);
    }
    scene.add(g);
  });
}
export { copiers };
