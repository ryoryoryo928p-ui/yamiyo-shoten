// キラリと光る星の絵（鍵、電池、救急箱で使う）
import * as THREE from '../vendor/three.module.js';

export const sparkTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fffbe0'); r.addColorStop(0.25, '#ffe58a88'); r.addColorStop(1, '#ffe58a00');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fffbe8';
  g.beginPath(); g.moveTo(32, 2); g.lineTo(35, 29); g.lineTo(62, 32); g.lineTo(35, 35); g.lineTo(32, 62); g.lineTo(29, 35); g.lineTo(2, 32); g.lineTo(29, 29); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

