// ミニマップ（左上）
import { SHELF, SOLID, SHELF_COL, FLOOR_COL, $, W, D, tiles, blocked, deco } from './map.js';
import { G, p } from './state.js';

// ---------- minimap ----------
const mini = $('mini'), MS = 3;
mini.width = W * MS; mini.height = D * MS;
const base = document.createElement('canvas'); base.width = mini.width; base.height = mini.height;
{
  const g = base.getContext('2d');
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    const t = tiles[y][x]; if (t === '.') continue;
    g.fillStyle = blocked.has(x + ',' + y) ? '#a33' : t === '#' ? '#778' : SHELF.includes(t) ? '#' + SHELF_COL[t].toString(16).padStart(6, '0') : t === 'q' ? '#b8742e' : SOLID.has(t) || deco.has(x + ',' + y) ? '#a86' : (FLOOR_COL[t] || '#333');
    g.fillRect(x * MS, y * MS, MS, MS);
  }
}
function drawMini() {
  const g = mini.getContext('2d');
  // 異界のあみだ（js/amida.js）の中：地図は赤いノイズで見えない
  if (G.ikai) { for (let i = 0; i < 160; i++) { g.fillStyle = `rgb(${60 + Math.random() * 120 | 0},0,${Math.random() * 20 | 0})`; g.fillRect(Math.random() * mini.width | 0, Math.random() * mini.height | 0, 6, 3); } g.fillStyle = 'rgba(10,0,0,0.25)'; g.fillRect(0, 0, mini.width, mini.height); return; }
  g.drawImage(base, 0, 0);
  // 防犯カメラを見ている間：店内の怪異の位置（js/rooms.js）
  if (G.camDots) for (const [x, z, c] of G.camDots) { g.fillStyle = c || '#f33'; g.beginPath(); g.arc(x * MS, z * MS, 3, 0, 7); g.fill(); }
  // のしのしさまに追われていて、閉まった扉に当たったか、しばらくたったら：ベーカリーの裏の扉が、ゆっくり点滅する（js/nosi.js）
  if (G.nosiGuide) { g.fillStyle = `rgba(255,214,120,${0.25 + 0.55 * (0.5 + 0.5 * Math.sin(performance.now() / 380))})`; g.beginPath(); g.arc(2.5 * MS, 18.5 * MS, 2.6, 0, 7); g.fill(); }
  g.fillStyle = '#ff0'; g.beginPath(); g.arc(p.x * MS, p.z * MS, 3, 0, 7); g.fill();
  g.strokeStyle = '#ff0'; g.beginPath(); g.moveTo(p.x * MS, p.z * MS); g.lineTo(p.x * MS - Math.sin(p.yaw) * 9, p.z * MS - Math.cos(p.yaw) * 9); g.stroke();
}

export { drawMini };
