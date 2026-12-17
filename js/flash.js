// 懐中電灯の光の中にあるか（向きの角度と、さえぎる壁）。ひそひそさんなどで使う
import * as THREE from '../vendor/three.module.js';
import { EYE, isSolid } from './map.js';
import { camera } from './scene.js';
import { G, p } from './state.js';

const fwd = new THREE.Vector3();
function inFlashAt(x, y, z, maxD = 14) {
  if (!G.flashOn) return false;
  camera.getWorldDirection(fwd);
  const dx = x - p.x, dy = y - EYE, dz = z - p.z, d = Math.hypot(dx, dy, dz);
  if (d > maxD || d < 0.01) return false;
  if ((dx * fwd.x + dy * fwd.y + dz * fwd.z) / d < Math.cos(0.42)) return false;
  const n = Math.ceil(Math.hypot(dx, dz) / 0.25);
  for (let i = 1; i < n; i++) { const t = i / n; if (isSolid(Math.floor(p.x + dx * t), Math.floor(p.z + dz * t))) return false; }
  return true;
}
export { inFlashAt };
