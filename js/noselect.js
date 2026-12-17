// スマホでじゃまになる動きをぜんぶ止める：ダブルタップの拡大、ピンチ、長押しのコピー・選択・メニュー、ドラッグ
const stop = e => e.preventDefault();
// 拡大：ダブルタップ、ピンチ（iPhone の Safari は user-scalable=no を無視するので、ここで止める）
let lastEnd = 0;
addEventListener('touchend', e => { const t = Date.now(); if (t - lastEnd < 400) e.preventDefault(); lastEnd = t; }, { passive: false });
addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) addEventListener(t, stop, { passive: false });
// 長押し・選択・コピー・ドラッグ
for (const t of ['contextmenu', 'selectstart', 'dragstart', 'copy', 'cut']) document.addEventListener(t, stop);
