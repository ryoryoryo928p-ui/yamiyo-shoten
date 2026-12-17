// 明かり：天井の蛍光灯、近くの点光源、懐中電灯
import * as THREE from '../vendor/three.module.js';
import { H, lightsOn } from './map.js';
import { scene, camera } from './scene.js';

// ---------- lights (emissive tubes + nearest point lights) ----------
{
  const tube = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.05, 0.18), new THREE.MeshBasicMaterial({ color: 0xe8f4ff }), lightsOn.length);
  const m = new THREE.Matrix4();
  lightsOn.forEach((l, i) => { m.makeTranslation(l.x + .5, H - 0.04, l.y + .5); tube.setMatrixAt(i, m); });
  scene.add(tube);
}
const pool = Array.from({ length: 8 }, () => { const l = new THREE.PointLight(0xdbeaff, 6.5, 13, 2); l.position.set(0, -10, 0); scene.add(l); return l; });
const flash = new THREE.SpotLight(0xfff2cc, 2.2, 16, 0.5, 0.6, 0.8);
flash.position.set(0.1, -0.1, 0.6); // 少し後ろから照らして、壁に近づいても白飛びしにくくする
flash.target.position.set(0, 0, -1);
camera.add(flash, flash.target);

export { pool, flash };
