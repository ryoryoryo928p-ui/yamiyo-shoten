// もちょもちょさん「ゆか」（段階5、店内）：迷子と名のってついてくる女の子（答え23）
// - サービスカウンターの鍵を取ると、店内のどこか（歩いて20〜45マス）に出て、泣き声がする。1回の挑戦で1回だけ
// - 泣き声の大きさと左右で、場所が分かる。1分放っておくと、泣きながら襲うもちょもちょさんに変わる（1発アウト）
// - 近づくと（2.5m以内で見える）、案内できるようになって、ついてくる。ここからは下の決まり
// - 約2m後ろをついてくる。目を離した時間が合計30秒で溶けて襲う（見ている間は、半分の速さで戻る）。溶ける10秒前から予兆
// - 連れ回して合計3分でもアウト。残りは画面に出さず、声と表情で知らせる
// - サービスカウンターに連れていくと助かる（そのままカウンターに残る）。連れている途中でバックヤードの鍵を取ったら、カウンターに入ってこなくても、自動で助かったことにする（2026-12-18、まろ）
// - 捕まっても死なない：体力が1まで減って（瀕死）、ゆかは消える（2026-12-18、まろ。もとは1発アウト）
import * as THREE from '../vendor/three.module.js';
import { W, D, tileAt, isSolid, regionAt, STORE, LOCKS } from './map.js';
import { scene, camera } from './scene.js';
import { G, p } from './state.js';
import { hasLOS } from './monster.js';
import { hurt } from './shop.js';
import { artTex, seenBy } from './art.js';
import { say } from './voice.js';
import { audio, out, spatial } from './sound.js';

const AWAY_MAX = 30, WARN_BEFORE = 10, BACK_RATE = 0.5;   // 目を離した合計（秒）、予兆、見ている間に戻る速さ
const ESCORT_MAX = 180;                                   // 連れ回せる合計（秒）
const FOLLOW = 2.0, SPEED = 3.1, SPEED_FAR = 5.0, SPEED_MELT = 4.2, CATCH_R = 0.7;
const SAVE_R = 2.2;
const LOST_MAX = 60, LOST_WARN = 45, FIND_R = 2.5;        // 放っておける時間（秒）、予兆、見つけたことにする距離
const CRY_RANGE = 40, CRY_EVERY = 2.2;                    // 泣き声の聞こえる距離（m）、間かく（秒）

// ---------- 仮のドット絵（12×20）：おかっぱの女の子／溶けかけ／溶けた ----------
const C = { h: '#1b1414', s: '#e9cdb6', e: '#1a1010', m: '#a04848', d: '#c9445a', D: '#8e2b3f', l: '#e9cdb6', w: '#f2f2f2', k: '#2a2a2a', g: '#b9998a', r: '#7a1f2a' };
const NORMAL = [
  '...hhhhhh...', '..hhhhhhhh..', '.hhhhhhhhhh.', '.hhsssssshh.', '.hsessssesh.',
  '.hssssssssh.', '.hsssmmsssh.', '..hssssssh..', '...ssssss...', '..dddddddd..', '.dddddddddd.', '.ddDddddDdd.',
  '.ldddddddddl', '.ldddddddddl', '..dddddddd..', '..DDDDDDDD..', '...ll..ll...', '...ll..ll...', '...ww..ww...', '..kkk..kkk..'];
const WARN = NORMAL.map((r, y) => y === 4 ? '.hseesseesh.' : y === 6 ? '.hssmmmmssh.' : y === 7 ? '..hsgsgssh..' : r);
const MELT = [
  '...hhhhhh...', '..hhhhhhhh..', '.hhhhhhhhhh.', '.hhgggggghh.', '.hgrgggrgghh', '.hgrgggrggh.', '.hggrrrrggh.', '..hgrgrgrh..',
  '...grgrgr...', '..ddrdrddd..', '.dddrdrdddd.', '.ddDrdrdDdd.', '.gdrdrdrddg.', '.gddrdrdddg.', '..grgrgrgg..', '..rrrrrrrr..',
  '.rrrrrrrrrr.', 'rrrrrrrrrrrr', '.rrrrrrrrrr.', '..r..r...r..'];
const tex = { normal: artTex(NORMAL, C), warn: artTex(WARN, C), melt: artTex(MELT, C) };
const mat = new THREE.MeshLambertMaterial({ map: tex.normal, emissiveMap: tex.normal, emissive: 0xffffff, emissiveIntensity: 0.25, transparent: true, alphaTest: 0.5 });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 1.1), mat);
mesh.visible = false; scene.add(mesh);
const setTex = k => { if (mat.map !== tex[k]) { mat.map = mat.emissiveMap = tex[k]; mat.needsUpdate = true; } };

const Y = { state: 'none', x: 0, z: 0, away: 0, escort: 0, lost: 0, cryT: 0, said: new Set(), used: false };

// 店内の道（鍵のかかった扉と、バックヤードは通らない）。プレイヤーのマスからの歩数
const dist = new Int16Array(W * D); let distFor = -1;
function bfs(cx, cy) {
  dist.fill(-1); const q = [cx + cy * W]; dist[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i], x = c % W, y = (c / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, n = nx + ny * W;
      if (nx < 0 || ny < 0 || nx >= W || ny >= D || dist[n] >= 0 || isSolid(nx, ny) || regionAt(nx, ny) !== STORE) continue;
      dist[n] = dist[c] + 1; q.push(n);
    }
  }
  distFor = cx + cy * W;
}
function stepToward(speed, dt, stopAt) {
  const pcx = Math.floor(p.x), pcy = Math.floor(p.z);
  if (regionAt(pcx, pcy) === STORE && distFor !== pcx + pcy * W) bfs(pcx, pcy);
  const d = Math.hypot(p.x - Y.x, p.z - Y.z); if (d <= stopAt) return;
  let tx = p.x, tz = p.z;
  const mx = Math.floor(Y.x), my = Math.floor(Y.z), cur = dist[mx + my * W];
  if (cur > 0) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = mx + dx, ny = my + dy, n = nx + ny * W;
    if (nx >= 0 && ny >= 0 && nx < W && ny < D && dist[n] === cur - 1) { tx = nx + .5; tz = ny + .5; break; }
  }
  else if (cur < 0) return;   // 道がない（プレイヤーがバックヤードにいる、など）：その場で待つ
  const l = Math.hypot(tx - Y.x, tz - Y.z); if (l < 0.001) return;
  const st = Math.min(l, speed * dt); Y.x += (tx - Y.x) / l * st; Y.z += (tz - Y.z) / l * st;
}
function appear() {
  // 店内のどこか（歩いて20〜45マス）。見えていない所を先にえらぶ
  bfs(Math.floor(p.x), Math.floor(p.z));
  let cand = [];
  for (const [lo, hi] of [[20, 45], [12, 60], [5, 999]]) {
    for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) { const d = dist[x + y * W]; if (d >= lo && d <= hi && tileAt(x, y) === '_') cand.push([x, y]); }
    if (cand.length) break;
  }
  if (!cand.length) return;
  const hidden = cand.filter(([x, y]) => !seenBy(camera, hasLOS, p, x + .5, y + .5));
  const c = (hidden.length ? hidden : cand)[Math.floor(Math.random() * (hidden.length || cand.length))];
  Object.assign(Y, { state: 'lost', x: c[0] + .5, z: c[1] + .5, away: 0, escort: 0, lost: 0, cryT: 0, used: true });
  Y.said.clear(); setTex('normal');
  say('', '（どこかで、子どもの泣き声がする）', 'none');
}
// 泣き声（ひっく、えーん）。プレイヤーとの距離で大きさ、左右で向きが分かる
function cry(harsh) {
  const a = audio(); if (!a || a.state !== 'running') return;
  const { vol, pan } = spatial(Y.x, Y.z, CRY_RANGE); if (vol < 0.01) return;
  const v = 0.03 + vol * 0.14;
  const parts = harsh ? [[0, 0.5, 380, 0.6]] : [[0, 0.09, 700, 0.8], [0.16, 0.09, 680, 0.8], [0.4, 0.75, 620, 0.7]];
  for (const [at, dur, f0, sl] of parts) {
    const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter(), vib = a.createOscillator(), vg = a.createGain();
    o.type = harsh ? 'sawtooth' : 'triangle';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * sl, t + dur);
    vib.frequency.value = 7; vg.gain.value = f0 * 0.04; vib.connect(vg).connect(o.frequency);
    lp.type = 'lowpass'; lp.frequency.value = harsh ? 1100 : 1600;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pn = a.createStereoPanner ? a.createStereoPanner() : null; if (pn) pn.pan.value = pan;
    o.connect(lp).connect(g); (pn ? g.connect(pn) : g).connect(out());
    o.start(t); vib.start(t); o.stop(t + dur + 0.02); vib.stop(t + dur + 0.02);
  }
}
// 声で知らせる（1回ずつ）
function once(key, text, tone) { if (Y.said.has(key)) return; Y.said.add(key); say('ゆか', text, tone); }
function counterSpot() { const c = LOCKS.counter.cells[0]; return c ? [c[0] + 1.5, c[1] + .5] : null; }

function resetYuka() { Y.state = 'none'; Y.used = false; Y.lost = 0; mesh.visible = false; }
function updateYuka(dt) {
  const play = G.state === 'play';
  if (Y.state === 'none') { if (play && !Y.used && G.keys.has('counter')) appear(); mesh.visible = false; return; }
  if (Y.state === 'gone') { mesh.visible = false; return; }   // 襲ったあと：消える
  mesh.visible = G.state !== 'wait';
  const d = Math.hypot(p.x - Y.x, p.z - Y.z);
  if (Y.state === 'lost' && play) {
    // 迷子：その場で泣いている。1分で、もちょもちょさんに変わる
    Y.lost += dt; Y.cryT -= dt;
    if (Y.cryT <= 0) { Y.cryT = CRY_EVERY * (Y.lost > LOST_WARN ? 0.6 : 1) * (0.8 + Math.random() * 0.4); cry(false); }
    if (Y.lost > LOST_WARN) { setTex('warn'); once('l1', '……ひっく……だれも、きてくれない……', 'low'); }
    if (d < FIND_R && seenBy(camera, hasLOS, p, Y.x, Y.z)) {
      Y.state = 'follow'; Y.away = 0; Y.escort = 0; setTex('normal');
      say('ゆか', '……ひっく。みつけて、くれた？　ゆか、まいごなの。いっしょにいて？', 'small');
    } else if (Y.lost >= LOST_MAX) {
      Y.state = 'melt'; setTex('melt'); Y.cryT = 0;
      say('ゆか', 'ウ……ウワアアアン……ナンデ、キテクレナイノ……', 'melt');
    }
  } else if (Y.state === 'follow' && play) {
    const watched = seenBy(camera, hasLOS, p, Y.x, Y.z);
    Y.away = watched ? Math.max(0, Y.away - dt * BACK_RATE) : Y.away + dt;
    Y.escort += dt;
    stepToward(d > 6 ? SPEED_FAR : SPEED, dt, FOLLOW);
    // 3分の残りは、声と表情で（数字は出さない）
    if (Y.escort > 90) once('e1', '……おなか、すいた');
    if (Y.escort > 140) once('e2', '……まだ？　ねえ、まだ？', 'low');
    if (Y.escort > 165) once('e3', '……もう、がまん、できない', 'low');
    const warn = Y.away > AWAY_MAX - WARN_BEFORE || Y.escort > ESCORT_MAX - 15;
    if (Y.away > AWAY_MAX - WARN_BEFORE) once('w1', '……どこ、みてるの。こっち、みて', 'low');
    setTex(warn ? 'warn' : 'normal');
    if (Y.away >= AWAY_MAX || Y.escort >= ESCORT_MAX) { Y.state = 'melt'; setTex('melt'); say('ゆか', 'ア……アア……とけ、ちゃう……', 'melt'); }
    // サービスカウンターに連れてきたら助かる
    const cs = counterSpot();
    // バックヤードの鍵はサービスカウンターの中にある。取れたなら、そこまで連れてきたことにする（ゆかがカウンターに入ってこない回があったので）
    const keyed = G.keys.has('backyard');
    if (cs && (keyed || Math.hypot(Y.x - cs[0], Y.z - cs[1]) < SAVE_R && Math.hypot(p.x - cs[0], p.z - cs[1]) < SAVE_R + 1)) {
      Y.state = 'saved'; Y.x = cs[0] + 1; Y.z = cs[1]; setTex('normal');
      say('ゆか', 'ありがとう。ここで、おかあさん、まってる', 'small');
    }
  } else if (Y.state === 'melt' && play) {
    stepToward(SPEED_MELT, dt, 0);
    Y.cryT -= dt; if (Y.cryT <= 0) { Y.cryT = 1.4; cry(true); }   // 泣きながら襲う
    if (d < CATCH_R && hurt(Math.max(0, G.hp - 1), 'ゆかに襲われた')) { Y.state = 'gone'; mesh.visible = false; say('ゆか', '……ごめん、なさい……', 'low'); }   // 即死ではなく瀕死（体力が1になる）。そのあとゆかは消える
  }
  mesh.position.set(Y.x, 0.55 - (Y.state === 'melt' ? 0.08 : 0), Y.z);
  mesh.rotation.y = Math.atan2(p.x - Y.x, p.z - Y.z);
}
function hideYuka() { mesh.visible = false; }
export { Y as yuka, resetYuka, updateYuka, hideYuka };
