// 操作：キーボード、マウス、タッチ、歩く、開始画面と、選んだ扉から入る
import { clearRun, refreshContinue } from './runsave.js';
import { renderRecords } from './save.js';
import { $, leftUnlocked, EXITS, openCells, entranceSpot, blockedAt, relockAll } from './map.js';
import { placeKeys } from './keys.js';
import { resetItems, toggleFlash } from './items.js';
import { placeKasa } from './kasa.js';
import { resetYuka } from './yuka.js';
import { resetHita } from './hita.js';
import { placeByun } from './byun.js';
import { placeNeji } from './neji.js';
import { placeGuru } from './guru.js';
import { placeDoro } from './doro.js';
import { placeNico } from './nico.js';
import { placeHiso } from './hiso.js';
import { placeOkai } from './okai.js';
import { placePito } from './pito.js';
import { applyCarry } from './carry.js';
import { setTonight, rollTonight, tonightNow } from './tonight.js';
// 1回の挑戦で出る怪異（案）：店内は のっぺり／びゅんびゅんさま／ネジネジくん／ぐるぐるさん／ひそひそさん／おかいけいさん／ニコニコさん から1種類（のっぺりは出やすく、重み3。ほかは重み1）。
// バックヤードは カサカサさん＋どろどろさん。ゆかは条件つき、ヒタヒタさんは演出なので数えない
const EXTRA = ['noppe', 'noppe', 'noppe', 'byun', 'neji', 'guru', 'hiso', 'okai', 'nico'];   // 店内：このうち1種類（のっぺりは3枚で出やすい）
const EXTRA_BACK = ['doro', 'pito'];                              // バックヤード：カサカサさん＋このうち1種類
import { canvas } from './scene.js';
import { setExitSigns, setSeal } from './doors.js';
import { G, p, START_FREEZE } from './state.js';
import { mMesh, spawnMonster } from './monster.js';
import { newList, toast } from './shop.js';

// ---------- player ----------
const keys = {};
function setMonster(v) { G.monsterOn = v; mMesh.visible = v && G.noppe; $('mon').textContent = v ? '👻 ON' : '👻 OFF'; }
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyF' && !e.repeat) toggleFlash(); if (e.code === 'KeyM') setMonster(!G.monsterOn); });
addEventListener('keyup', e => { keys[e.code] = false; });
const stick = { x: 0, y: 0 };
function move(dx, dz) {
  if (G.grab > 0 || G.state === 'carried') return;   // 足を掴まれている／運ばれている間は動けない
  if (!blockedAt(p.x + dx, p.z)) p.x += dx;
  if (!blockedAt(p.x, p.z + dz)) p.z += dz;
}

// ---------- input ----------
const touch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
if (touch) document.body.classList.add('touch');
function look(dx, dy, s) { p.yaw -= dx * s; p.pitch = Math.max(-1.2, Math.min(1.2, p.pitch - dy * s)); }
let locked = false;
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
addEventListener('mousemove', e => { if (locked) look(e.movementX, e.movementY, 0.0024); else if (e.buttons === 1 && !touch) look(e.movementX, e.movementY, 0.0035); });
// 開始画面で選んだ出入口から入る。出口は毎回ランダム（右・搬入口、解放済みなら左も）。入った扉が出口になることもある
// opt：続きから遊ぶとき、出口と追加の怪異と持ち込みと今夜の条件を前と同じにする（{ exit, extra, extraBack, carry, tonight }）
function begin(name, opt = {}) {
  if (name === 'left' && !leftUnlocked()) return;
  if (!opt.exit) clearRun();                     // 新しく始めたら、途中のセーブは消す
  G.startName = name;
  setTonight(opt.tonight !== undefined ? opt.tonight : G.tonight);   // 今夜の条件（開始画面で出ていたもの。続きから遊ぶときは保存したもの）
  applyCarry(opt.carry);                          // 持ち込みアイテム（開始画面で選んだもの。続きから遊ぶときは保存したもの）
  const cand = ['right', 'dock', ...(leftUnlocked() ? ['left'] : [])].filter(n => EXITS[n]);
  G.exitName = opt.exit && EXITS[opt.exit] ? opt.exit : cand[Math.floor(Math.random() * cand.length)];
  openCells.clear(); setExitSigns(G.exitName);
  setSeal(!(leftUnlocked() && (G.startName === 'left' || G.exitName === 'left')));
  Object.assign(p, entranceSpot(name), { pitch: 0 });
  relockAll(); G.keys.clear();                 // 鍵と扉は毎回はじめから（旧出入口の鍵の記録だけは残る）
  setMonster(!G.tourMode); spawnMonster(); newList(); placeKeys(); resetItems(); placeKasa(); resetYuka(); resetHita();
  G.extra = opt.extra || G.forceExtra || EXTRA[Math.floor(Math.random() * EXTRA.length)];
  G.extraBack = opt.extraBack || G.forceBack || EXTRA_BACK[Math.floor(Math.random() * EXTRA_BACK.length)];
  G.noppe = G.extra === 'noppe'; mMesh.visible = G.monsterOn && G.noppe;   // のっぺりは、毎回出るとはかぎらない
  placeByun(G.extra === 'byun'); placeNeji(G.extra === 'neji'); placeGuru(G.extra === 'guru');
  placeHiso(G.extra === 'hiso'); placeOkai(G.extra === 'okai'); placeNico(G.extra === 'nico');
  placeDoro(G.extraBack === 'doro'); placePito(G.extraBack === 'pito');
  G.state = 'play'; G.startTime = performance.now(); G.freezeT = START_FREEZE;
  if (G.tonight) toast('🌙 今夜は、' + tonightNow().name);
  $('start').style.display = 'none'; $('over').style.display = 'none'; $('win').style.display = 'none';
  $('memo').style.display = 'block'; document.body.classList.remove('title');
  if (!touch) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
}
function showStart() {
  rollTonight();
  G.state = 'wait'; $('over').style.display = 'none'; $('win').style.display = 'none'; $('memo').style.display = 'none';
  $('start').style.display = 'flex'; document.body.classList.add('title'); refreshLeft(); renderRecords(); refreshContinue();
  if (document.pointerLockElement) document.exitPointerLock();
}
$('goR').addEventListener('click', e => { e.stopPropagation(); begin('right'); });
$('goL').addEventListener('click', e => { e.stopPropagation(); begin('left'); });
canvas.addEventListener('click', () => { if (!touch && $('start').style.display === 'none' && !locked) { try { canvas.requestPointerLock(); } catch (e) {} } });
$('fl').addEventListener('pointerdown', e => { e.stopPropagation(); toggleFlash(); });
// 忍び足（スマホ）：押すたびに入／切
$('sn').addEventListener('pointerdown', e => { e.stopPropagation(); G.sneak = !G.sneak; $('sn').classList.toggle('on', G.sneak); });
$('mon').addEventListener('pointerdown', e => { e.stopPropagation(); setMonster(!G.monsterOn); });
$('tour').addEventListener('click', e => { e.stopPropagation(); G.tourMode = !G.tourMode; setMonster(!G.tourMode); $('tour').classList.toggle('on', G.tourMode); $('tour').textContent = '見学モード（怪異なし）：' + (G.tourMode ? 'ON' : 'OFF'); });
$('how').innerHTML = (touch ? ['左をなぞって移動', '右をなぞって見回し', '右上の🔦で懐中電灯', '「忍」で忍び足', '持ち物の枠をタップで使う'] : ['WASD / 矢印キーで移動', 'マウスで見回し（ドラッグでも可）', 'Shiftで走る', 'Cで忍び足', 'Fで懐中電灯', '1〜3で持ち物', 'Vで音', 'Escでカーソル解除']).map(t => '<span>' + t + '</span>').join('、');
$('goR').textContent = '右の出入口から入る';
// 左の出入口のボタン：旧出入口の鍵を拾ったことがあれば選べる（開始画面を出すたびに見なおす）
function refreshLeft() { const u = leftUnlocked(); $('goL').classList.toggle('lock', !u); $('goL').innerHTML = u ? '左の出入口（旧出入口）から入る' : '🔒 左の出入口（旧出入口）<small>旧出入口の鍵を手に入れると選べる</small>'; }
refreshLeft(); renderRecords();
// touch zones
const sk = $('stick'), kb = $('knob');
let sid = null, sx = 0, sy = 0, lid = null, lx = 0, ly = 0;
$('zl').addEventListener('pointerdown', e => { sid = e.pointerId; sx = e.clientX; sy = e.clientY; e.target.setPointerCapture(sid); sk.style.display = 'block'; sk.style.left = sx + 'px'; sk.style.top = sy + 'px'; });
$('zl').addEventListener('pointermove', e => {
  if (e.pointerId !== sid) return; let dx = e.clientX - sx, dy = e.clientY - sy; const l = Math.hypot(dx, dy), m = 45;
  if (l > m) { dx *= m / l; dy *= m / l; } stick.x = dx / m; stick.y = dy / m; kb.style.left = (30 + dx) + 'px'; kb.style.top = (30 + dy) + 'px';
});
const endS = e => { if (e.pointerId !== sid) return; sid = null; stick.x = stick.y = 0; sk.style.display = 'none'; kb.style.left = kb.style.top = '30px'; };
$('zl').addEventListener('pointerup', endS); $('zl').addEventListener('pointercancel', endS);
$('zr').addEventListener('pointerdown', e => { lid = e.pointerId; lx = e.clientX; ly = e.clientY; e.target.setPointerCapture(lid); });
$('zr').addEventListener('pointermove', e => { if (e.pointerId !== lid) return; look(e.clientX - lx, e.clientY - ly, 0.0055); lx = e.clientX; ly = e.clientY; });
const endL = e => { if (e.pointerId === lid) lid = null; };
$('zr').addEventListener('pointerup', endL); $('zr').addEventListener('pointercancel', endL);

export { keys, stick, touch, move, begin, showStart, setMonster };
