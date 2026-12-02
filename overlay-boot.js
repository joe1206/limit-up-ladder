// overlay-boot.js — 驱动透明 WebGL 玻璃 dock 覆盖层。
// 前置：标准版 index.html 未改动；本脚本在其后加载，注入浮层 canvas。
(function () {
  'use strict';
  if (!window.GlassOverlay) return;
  var VIEWS = GlassOverlay.VIEWS;

  var VW = window.innerWidth, VH = window.innerHeight;
  var dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  var isNative = /[?&]native=1/.test(location.search);
  var inset = isNative ? 20 : 0; // 鸿蒙手势条安全区

  // 当前视图索引：从 hash 读
  function currentViewIdx() {
    var m = location.hash.match(/view=([a-z]+)/);
    var i = VIEWS.indexOf(m ? m[1] : 'home');
    return i < 0 ? 0 : i;
  }

  // 创建透明浮层 canvas
  var cv = document.createElement('canvas');
  cv.id = 'glassDockCanvas';
  cv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:9999;pointer-events:none;touch-action:none;';
  document.body.appendChild(cv);

  var R, sim;
  try {
    R = new GlassOverlay.DockGL(cv, { vw: VW, vh: VH, dpr: dpr, inset: inset });
    sim = new GlassOverlay.DockSim(VW, VH, inset);
  } catch (e) {
    cv.remove();
    return; // WebGL 不可用 → 保持标准版原生底栏，无影响
  }
  sim.select(currentViewIdx());
  // 标记玻璃 dock 已启用：为标准版内容留出底部空间，避免被玻璃遮挡
  document.documentElement.setAttribute('data-glassdock', '1');

  /* ── html2canvas 截图 → 纹理 ── */
  var feedCanvas = document.createElement('canvas');
  feedCanvas.width = Math.round(VW * dpr);
  feedCanvas.height = Math.round(VH * dpr);
  var snapBusy = false, snapPending = true, lastSnapAt = 0;

  function snap() {
    if (snapBusy || !window.html2canvas) return;
    snapBusy = true; snapPending = false; lastSnapAt = Date.now();
    try {
      window.html2canvas(document.querySelector('.shell') || document.body, {
        backgroundColor: '#f7f3ec',
        scale: dpr,
        width: VW,
        height: VH,
        windowWidth: VW,
        windowHeight: VH,
        scrollX: 0,
        scrollY: -window.scrollY,
        ignoreElements: function (el) { return el.id === 'glassDockCanvas'; },
        logging: false,
        useCORS: true
      }).then(function (capture) {
        var c = feedCanvas.getContext('2d');
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, feedCanvas.width, feedCanvas.height);
        // 只取视口顶部一屏（capture 已按 windowHeight 裁切）
        c.drawImage(capture, 0, 0, feedCanvas.width, feedCanvas.height);
        R.setFeed(feedCanvas);
        snapBusy = false;
        if (snapPending) setTimeout(snap, 80);
      }).catch(function () { snapBusy = false; });
    } catch (e) { snapBusy = false; }
  }
  function requestSnap() { snapPending = true; if (!snapBusy && Date.now() - lastSnapAt > 150) snap(); }

  /* ── 手势：仅底部 dock 区域拦截事件 ── */
  function onBar(x, y) {
    var L = R.layout(sim.S.fl);
    return y > L.cy - L.h / 2 - 18 && y < L.cy + L.h / 2 + 18 && x > L.x0 - 8 && x < L.x0 + L.w + 8;
  }
  function pt(e) { return { x: e.clientX, y: e.clientY }; }

  var lastBarGesture = 0; // 最近一次 dock 手势时间，用于精准拦截随之派发的 click
  document.addEventListener('pointerdown', function (e) {
    var p = pt(e);
    if (!onBar(p.x, p.y)) return; // 非 dock 区域完全交给业务 DOM，不拦截
    lastBarGesture = Date.now();
    e.preventDefault(); e.stopPropagation();
    cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
    mode = 'bar'; sim.press(p.x);
  }, true);
  document.addEventListener('pointermove', function (e) {
    if (mode !== 'bar') return;
    e.preventDefault(); e.stopPropagation();
    sim.move(pt(e).x);
  }, true);
  function up(e) {
    if (mode !== 'bar') return;
    e.preventDefault(); e.stopPropagation();
    sim.release();
    var target = sim.S.idx;
    if (target !== lastIdx) {
      lastIdx = target;
      switchView(target);
    }
    mode = null;
  }
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  // 关键：pointer 拦截后浏览器仍会派发 click 到 pointerdown 的原始目标（下方标的卡片），
  // 会误触发 K 线弹窗。只在「刚发生 dock 手势」后的短时间内拦截 click，
  // 避免误伤用户直接点击 dock 上方标的的正常操作。
  document.addEventListener('click', function (e) {
    if (mode === 'bar' || Date.now() - lastBarGesture < 400) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  var mode = null, lastIdx = currentViewIdx();

  function switchView(i) {
    var view = VIEWS[i];
    // 改 hash 触发标准版 applyUrlState + render（业务内容原生切换，非 canvas 重画）
    var params = new URLSearchParams(location.hash.replace(/^#/, ''));
    params.set('view', view);
    var hash = '#' + params.toString();
    if (location.hash !== hash) location.hash = hash;
    // hashchange 由标准版监听，这里也主动触发一次兜底
    try { window.dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) {}
    requestSnap();
  }

  // 视图/滚动变化后重新截图（节流）
  window.addEventListener('hashchange', function () {
    lastIdx = currentViewIdx(); sim.select(lastIdx); requestSnap();
  });
  window.addEventListener('scroll', requestSnap, { passive: true });
  window.addEventListener('resize', function () {
    // 简化：resize 不重排 WebGL，仅重新截图
    requestSnap();
  });

  /* ── 渲染循环 ── */
  var prev = performance.now();
  function loop(now) {
    var dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    sim.step(dt);
    R.render(sim.view());
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // 首次截图（等页面渲染稳定）
  setTimeout(snap, 600);
  setTimeout(snap, 1500);

  window.__glassOverlay = { R: R, sim: sim, snap: snap, switchView: switchView };
})();
