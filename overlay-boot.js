// overlay-boot.js — 驱动透明 WebGL 玻璃 dock 覆盖层。
// 前置：标准版 index.html 未改动；本脚本在其后加载，注入浮层 canvas。
(function () {
  'use strict';
  if (!window.GlassOverlay) return;
  var VIEWS = GlassOverlay.VIEWS;

  // 用 visualViewport 优先：它是真实可视区尺寸；window.innerHeight 在部分 WebView
  // 会包含系统导航区，导致 canvas 的 CSS 尺寸与绘制坐标系不一致、dock 无法贴底。
  var vv = window.visualViewport;
  var VW = vv ? vv.width : window.innerWidth, VH = vv ? vv.height : window.innerHeight;
  var dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  var isNative = /[?&]native=1/.test(location.search);
  var inset = 0; // 完全贴底，不留手势条安全区（否则下沿露内容）

  // 当前视图索引：从 hash 读
  function currentViewIdx() {
    var m = location.hash.match(/view=([a-z]+)/);
    var i = VIEWS.indexOf(m ? m[1] : 'home');
    return i < 0 ? 0 : i;
  }

  // 创建透明浮层 canvas
  var cv = document.createElement('canvas');
  cv.id = 'glassDockCanvas';
  // CSS 尺寸必须精确等于绘制坐标系 VW×VH（px），不能用 100%——
  // 否则 WebView 里 100% 与 innerHeight 不一致会让 dock 上移、下沿漏出内容。
  cv.style.cssText = 'position:fixed;left:0;top:0;width:' + VW + 'px;height:' + VH +
    'px;z-index:9999;pointer-events:none;touch-action:none;';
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
        ignoreElements: function (el) { return el.id === 'glassDockCanvas' || el.id === 'glassDockHit'; },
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

  /* ── 手势：透明 hit 挡板，dock 区域物理隔离，杜绝穿透 ──
     挡板 pointer-events:auto 且只覆盖 dock 胶囊矩形，所有事件直接打在挡板上，
     不会再落到下层标的卡片（click/touch 同样被隔离）。dock 外区域不覆盖，业务 DOM 正常交互。 */
  var hit = document.createElement('div');
  hit.id = 'glassDockHit';
  hit.style.cssText = 'position:fixed;z-index:10000;pointer-events:auto;touch-action:none;background:transparent;';
  document.body.appendChild(hit);

  function pt(e) { return { x: e.clientX, y: e.clientY }; }
  function syncHitRect() {
    var L = R.layout(sim.S.fl);
    // 垂直按滑块最大高度(72px)略扩 5px 让凸出的滑块也能点到；水平不加避免误触发
    var padY = 6, padX = 0;
    hit.style.left = (L.x0 - padX) + 'px';
    hit.style.top = (L.cy - L.h / 2 - padY) + 'px';
    hit.style.width = (L.w + padX * 2) + 'px';
    hit.style.height = (L.h + padY * 2) + 'px';
  }
  syncHitRect();

  hit.addEventListener('pointerdown', function (e) {
    e.preventDefault(); e.stopPropagation();
    hit.setPointerCapture && hit.setPointerCapture(e.pointerId);
    mode = 'bar'; sim.press(pt(e).x);
  });
  hit.addEventListener('pointermove', function (e) {
    if (mode !== 'bar') return;
    e.preventDefault(); e.stopPropagation();
    sim.move(pt(e).x);
  });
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
  hit.addEventListener('pointerup', up);
  hit.addEventListener('pointercancel', up);
  // 挡板上的 click 完全消费，绝不传到下层（虽然事件目标已是挡板，双保险）
  hit.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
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
  // 低频轮询 hash：归档点击日期等场景用 history.replaceState 改 view（不触发 hashchange），
  // 兜底同步胶囊位置，避免内容跳到首页但胶囊还停在归档。
  setInterval(function () {
    var idx = currentViewIdx();
    if (idx !== lastIdx) { lastIdx = idx; sim.select(idx); requestSnap(); }
  }, 200);
  window.addEventListener('scroll', requestSnap, { passive: true });
  window.addEventListener('resize', function () {
    // 设备旋转/窗口变化时，同步 canvas 的 CSS 像素尺寸到新视口，保证始终贴底
    var vv2 = window.visualViewport;
    var nw = vv2 ? vv2.width : window.innerWidth, nh = vv2 ? vv2.height : window.innerHeight;
    cv.style.width = nw + 'px'; cv.style.height = nh + 'px';
    requestSnap();
  });

  /* ── 渲染循环 ── */
  var prev = performance.now();
  function loop(now) {
    var dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    // K线/归档弹窗打开时隐藏玻璃 dock（弹窗 z-index=20，须盖住 dock），关闭后恢复
    var modalOpen = typeof window.isLimitUpModalOpen === 'function' && window.isLimitUpModalOpen();
    cv.style.display = modalOpen ? 'none' : '';
    hit.style.display = modalOpen ? 'none' : '';
    if (!modalOpen) {
      sim.step(dt);
      R.render(sim.view());
      syncHitRect(); // 挡板随 dock 布局（弹簧动画）实时同步
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // 首次截图（等页面渲染稳定）
  setTimeout(snap, 600);
  setTimeout(snap, 1500);

  window.__glassOverlay = { R: R, sim: sim, snap: snap, switchView: switchView };
})();
