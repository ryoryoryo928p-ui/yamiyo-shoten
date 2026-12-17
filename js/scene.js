// 画面：レンダラー、シーン、カメラ
import * as THREE from '../vendor/three.module.js';
import { $ } from './map.js';

const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050508);
scene.fog = new THREE.FogExp2(0x050508, 0.065);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 80);
camera.rotation.order = 'YXZ';
scene.add(camera);
const ambient = new THREE.AmbientLight(0x6670a0, 0.35);   // バックヤードでは暗くする（main.js）
scene.add(ambient);

export { canvas, renderer, scene, camera, ambient };
