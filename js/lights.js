// 明かり：天井の蛍光灯、近くの点光源、懐中電灯
import * as THREE from '../vendor/three.module.js';
import { H, lightsAll } from './map.js';
import { scene, camera } from './scene.js';

// ---------- lights (emissive tubes + nearest point lights) ----------
// 蛍光灯の管。消灯は暗い灰色、ちらつきは明るさを毎コマ変える
const tubeGeo = new THREE.BoxGeometry(1.1, 0.05, 0.18), tm = new THREE.Matrix4();
function tubes(list, color) {
  const mesh = new THREE.InstancedMesh(tubeGeo, new THREE.MeshBasicMaterial({ color }), Math.max(1, list.length));
  mesh.count = list.length;
  list.forEach((l, i) => { tm.makeTranslation(l.x + .5, H - 0.04, l.y + .5); mesh.setMatrixAt(i, tm); });
  scene.add(mesh); return mesh;
}
const onList = lightsAll.filter(l => l.mode === 'on');
const onTubes = tubes(onList, 0xe8f4ff);   // 出来事の停電で、色を暗くする
// 1本ずつ消す・点ける（ぽつぽつさん）。消えた灯りは l.off = true（近くの点光源も消える）
const litC = new THREE.Color(1, 1, 1), offC = new THREE.Color(0.16, 0.17, 0.19);
onList.forEach((l, i) => { l.tube = i; onTubes.setColorAt(i, litC); });
function setTubeLit(l, lit) {
  if (l.tube === undefined) return;
  l.off = !lit; onTubes.setColorAt(l.tube, lit ? litC : offC); onTubes.instanceColor.needsUpdate = true;
}
tubes(lightsAll.filter(l => l.mode === 'dark'), 0x2a2d33);
const flickers = lightsAll.filter(l => l.mode === 'flicker');
const flickTubes = tubes(flickers, 0xffffff);
const white = new THREE.Color(0xe8f4ff), dim = new THREE.Color(0x2a2d33), tc = new THREE.Color();
flickers.forEach((l, i) => { l.seed = i * 7.31 + 1.7; flickTubes.setColorAt(i, white); });
// ちらつきの明るさ（0〜1）。ふだんは点いていて、ときどき消えたり、ぱちぱちしたりする
function flickLevel(l, t) {
  const s = l.seed, slow = Math.sin(t * 0.9 + s) * Math.sin(t * 0.37 + s * 2.1);
  if (slow > 0.3) return 0.03;                                    // しばらく消える
  if (slow > 0.05) return Math.sin(t * 31 + s * 5) > 0 ? 1 : 0.1;  // ぱちぱち
  return 0.75 + 0.15 * Math.sin(t * 9 + s);
}
function updateFlicker(t) {
  flickers.forEach((l, i) => { l.level = flickLevel(l, t); flickTubes.setColorAt(i, tc.copy(dim).lerp(white, l.level)); });
  if (flickTubes.instanceColor) flickTubes.instanceColor.needsUpdate = true;
}
const pool = Array.from({ length: 8 }, () => { const l = new THREE.PointLight(0xdbeaff, 6.5, 13, 2); l.position.set(0, -10, 0); scene.add(l); return l; });
const flash = new THREE.SpotLight(0xfff2cc, 2.2, 16, 0.5, 0.6, 0.8);
flash.position.set(0.1, -0.1, 0.6); // 少し後ろから照らして、壁に近づいても白飛びしにくくする
flash.target.position.set(0, 0, -1);
camera.add(flash, flash.target);

export { pool, flash, updateFlicker, onTubes, setTubeLit };
