// glass 核心：WebGL 玻璃合成器
// 基于画心人（simot0etf）dock-gl.js 改造，MIT 许可。
// 改动点：业务内容由外部 2D canvas 注入为 uFeed 纹理（不再内置假信息流）；
//         底栏标签/图标改为天梯视图；配色改红色系。着色器光学部分原样保留。
(function (root) {
  'use strict';
  const SLOTS = 5, PLUS = -1; // 天梯 5 视图：首页/梯队/清单/题材/归档；无加号
  const LABELS = ['首页', '梯队', '清单', '题材', '归档'];
  const ACCENT = '#c62828';

  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `precision highp float;
uniform sampler2D uFeed, uIcon;
uniform vec2 uView;      // 画面尺寸（CSS 像素）
uniform float uDpr, uFeedH, uScroll;
uniform vec4 uBar;       // 底栏：中心 x y，宽 高
uniform vec4 uBarP;      // 圆角，染色透明度，模糊半径，边缘折射
uniform vec3 uTint, uSelC;
uniform vec4 uSel;       // 选中胶囊：中心 x，宽，高，透明度
uniform vec4 uLens;      // 透镜：中心 x y，宽 高
uniform vec4 uLensP;     // 出现程度，放大倍数，边缘折射，彩边
uniform vec4 uIconR;     // 图标条：左边 x，每格宽，顶部 y，行高
uniform vec4 uSelW;      // 每格的"选中"程度（0..3）
uniform float uSelW4, uShadow, uRim, uLight;

float sdPill(vec2 p, vec2 hs, float r){ vec2 q = abs(p) - hs + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec3 feed(vec2 p){ return texture2D(uFeed, clamp(vec2(p.x / uView.x, (p.y + uScroll) / uFeedH), 0., 1.)).rgb; }
vec3 feedB(vec2 p, float b){
  if (b < .5) return feed(p);
  vec3 s = vec3(0.);
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) s += feed(p + vec2(float(i), float(j)) * b * .6);
  return s / 25.;
}
float selW(float k){ return k < .5 ? uSelW.x : k < 1.5 ? uSelW.y : k < 2.5 ? uSelW.z : k < 3.5 ? uSelW.w : uSelW4; }
float barD(vec2 p){ vec2 h = uBar.zw * .5; return sdPill(p - uBar.xy, h, min(uBarP.x, h.y)); }

// 没有透镜时的画面：业务内容 → 底栏玻璃 → 选中胶囊 → 图标
vec3 base(vec2 p){
  vec3 col = feed(p);
  vec2 h = uBar.zw * .5; float r = min(uBarP.x, h.y);
  float ds = sdPill(p - uBar.xy - vec2(0., 6.), h, r);
  col *= 1. - uShadow * (1. - smoothstep(-4., 20., ds));
  float d = barD(p);
  if (d < 1.) {
    vec2 e = vec2(.5, 0.);
    vec2 n = normalize(vec2(barD(p + e.xy) - barD(p - e.xy), barD(p + e.yx) - barD(p - e.yx)) + 1e-6);
    float t = clamp(-d / 12., 0., 1.);
    vec3 g = feedB(p - n * pow(1. - t, 2.) * uBarP.w, uBarP.z);
    g = mix(g, uTint, uBarP.y);
    float sd = sdPill(p - vec2(uSel.x, uBar.y), uSel.yz * .5, uSel.z * .5);
    g = mix(g, uSelC, uSel.w * (1. - smoothstep(-.7, .7, sd)));
    vec2 ip = vec2((p.x - uIconR.x) / (uIconR.y * 5.), (p.y - uIconR.z) / uIconR.w);
    if (ip.x > 0. && ip.x < 1. && ip.y > 0. && ip.y < 1.) {
      float w = selW(floor(ip.x * 5.));
      vec4 a0 = texture2D(uIcon, vec2(ip.x, ip.y * .5));
      vec4 a1 = texture2D(uIcon, vec2(ip.x, .5 + ip.y * .5));
      vec4 ic = mix(a0, a1, w);
      g = mix(g, ic.rgb, ic.a);
    }
    float rim = 1. - smoothstep(0., 1.4, -d);
    float lt = clamp(dot(n, normalize(vec2(-.4, -1.))), 0., 1.);
    g = mix(g, vec3(1.), rim * uRim * (.2 + .6 * lt));
    col = mix(col, g, clamp(.5 - d, 0., 1.));
  }
  return col;
}
float lensD(vec2 p){ vec2 h = uLens.zw * .5; return sdPill(p - uLens.xy, h, min(h.x, h.y)); }

void main(){
  vec2 p = vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y) / uDpr;
  vec3 col = base(p);
  float A = uLensP.x;
  if (A > .001) {
    vec2 h = uLens.zw * .5; float r = min(h.x, h.y);
    col *= 1. - .22 * A * (1. - smoothstep(-6., 18., sdPill(p - uLens.xy - vec2(0., 7.), h, r)));
    float d = lensD(p);
    if (d < 1.) {
      vec2 e = vec2(.5, 0.);
      vec2 n = normalize(vec2(lensD(p + e.xy) - lensD(p - e.xy), lensD(p + e.yx) - lensD(p - e.yx)) + 1e-6);
      float t = clamp(-d / (r * .42), 0., 1.), k = pow(1. - t, 2.5);
      // ① 放大：往透镜中心收着取色
      vec2 q = uLens.xy + (p - uLens.xy) / mix(1., uLensP.y, A);
      // ② 折射：越靠边，往里偏得越多
      vec2 off = -n * k * uLensP.z * A;
      // ③ 彩边：红绿蓝三个通道偏移量错开
      vec2 ca = -n * k * uLensP.w * A;
      vec3 g = vec3(base(q + off + ca).r, base(q + off).g, base(q + off - ca).b);
      g = g * 1.04 + .03 * A;
      float rim = 1. - smoothstep(0., 1.6, -d);
      float lt = clamp(dot(n, normalize(vec2(-.5, -1.))), 0., 1.), rb = clamp(dot(n, normalize(vec2(.5, 1.))), 0., 1.);
      g = mix(g, vec3(1.), rim * A * (.25 + .6 * lt + .35 * rb));
      g = mix(g, vec3(.35), uLight * A * .35 * (1. - smoothstep(0., 2.2, -d)) * (1. - lt));
      col = mix(col, g, clamp(.5 - d, 0., 1.) * smoothstep(0., .35, A));
    }
  }
  gl_FragColor = vec4(col, 1.);
}`;

  /* ───────── 图标条：天梯 5 视图（2D canvas 画，外部可覆盖） ───────── */
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y, x + w, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function tabIcon(c, i, cx, cy, col, on) {
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    if (i === 0) { // 首页：房子
      c.moveTo(cx - 10, cy - 1); c.lineTo(cx, cy - 10); c.lineTo(cx + 10, cy - 1); c.lineTo(cx + 10, cy + 9); c.lineTo(cx - 10, cy + 9); c.closePath();
    } else if (i === 1) { // 梯队：三级台阶
      c.moveTo(cx - 10, cy + 8); c.lineTo(cx - 10, cy + 2); c.lineTo(cx - 3, cy + 2); c.lineTo(cx - 3, cy - 3); c.lineTo(cx + 4, cy - 3); c.lineTo(cx + 4, cy - 8); c.lineTo(cx + 10, cy - 8);
    } else if (i === 2) { // 清单：列表
      c.moveTo(cx - 9, cy - 6); c.lineTo(cx + 9, cy - 6); c.moveTo(cx - 9, cy); c.lineTo(cx + 9, cy); c.moveTo(cx - 9, cy + 6); c.lineTo(cx + 6, cy + 6);
    } else if (i === 3) { // 题材：四宫格
      rr(c, cx - 9, cy - 9, 7.5, 7.5, 1.5); c.moveTo(cx + 1.5, cy - 9); rr(c, cx + 1.5, cy - 9, 7.5, 7.5, 1.5); c.moveTo(cx - 9, cy + 1.5);
      rr(c, cx - 9, cy + 1.5, 7.5, 7.5, 1.5); c.moveTo(cx + 1.5, cy + 1.5); rr(c, cx + 1.5, cy + 1.5, 7.5, 7.5, 1.5);
    } else { // 归档：时钟
      c.arc(cx, cy, 9, 0, 7); c.moveTo(cx, cy - 5); c.lineTo(cx, cy); c.lineTo(cx + 5, cy + 2);
    }
    on ? c.fill() : c.stroke();
  }
  function makeIcons(slotW, rowH, dpr, font) {
    const cv = document.createElement('canvas'); cv.width = Math.round(slotW * SLOTS * dpr); cv.height = Math.round(rowH * 2 * dpr);
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    const N = '#C9C9CF';
    for (let row = 0; row < 2; row++) for (let i = 0; i < SLOTS; i++) {
      const cx = slotW * (i + .5), cy = row * rowH + rowH * .5;
      const col = row ? ACCENT : N;
      tabIcon(c, i, cx, cy - 6, col, row === 1);
      c.fillStyle = col; c.font = `${row ? 700 : 400} 10.5px ${font}`; c.textAlign = 'center'; c.fillText(LABELS[i], cx, cy + 16);
      c.textAlign = 'left';
    }
    return cv;
  }
  function fallbackFeed(vw, vh, font) {
    const cv = document.createElement('canvas'); cv.width = vw; cv.height = vh;
    const c = cv.getContext('2d'); c.fillStyle = '#faf7f2'; c.fillRect(0, 0, vw, vh);
    c.fillStyle = '#8e1b1b'; c.font = `700 18px ${font}`; c.textAlign = 'center'; c.fillText('正在生成业务内容…', vw / 2, vh / 2);
    return cv;
  }

  // 底部安全区（px）：鸿蒙原生 WebView 全屏时手势条会遮挡底栏，由入口按 native 参数设置。
  let BOTTOM_INSET = 0;
  function setBottomInset(px) { BOTTOM_INSET = Math.max(0, Number(px) || 0); }
  function layout(vw, vh, float) {
    const H = 62, m = 14 * float, bottom = 22 * float + BOTTOM_INSET * float;
    const h = H + (1 - float) * 26;
    const w = vw - 2 * m;
    const cy = vh - bottom - h / 2;
    const iconTop = cy - h / 2;
    return {cx: vw / 2, cy, w, h, r: 31 * float + 0.01, rowH: H, iconTop, x0: m, slotW: w / SLOTS, barCy: iconTop + H / 2};
  }

  function DockGL(canvas, opt) {
    const o = Object.assign({vw: 390, vh: 844, dpr: 2, feedH: 2600, font: "'PingFang SC','Microsoft YaHei',sans-serif", feed: null}, opt || {});
    canvas.width = Math.round(o.vw * o.dpr); canvas.height = Math.round(o.vh * o.dpr);
    const gl = canvas.getContext('webgl', {preserveDrawingBuffer: true, antialias: false, alpha: false});
    if (!gl) throw new Error('WebGL 不可用');
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const pg = gl.createProgram(); gl.attachShader(pg, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg); gl.useProgram(pg);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const al = gl.getAttribLocation(pg, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['uFeed', 'uIcon', 'uView', 'uDpr', 'uFeedH', 'uScroll', 'uBar', 'uBarP', 'uTint', 'uSelC', 'uSel', 'uLens', 'uLensP', 'uIconR', 'uSelW', 'uSelW4', 'uShadow', 'uRim', 'uLight'].forEach((n) => (U[n] = gl.getUniformLocation(pg, n)));
    const tex = (unit, src) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); return t;
    };
    let light = -1, fl = -1, tF = null, tI = null, needFeed = true;
    this.setFeed = (cv) => { o.feed = cv; needFeed = true; };
    this.setFeedH = (h) => { o.feedH = h; };
    this.setScrollMax = (h) => { o.feedH = h; };
    const ensure = (lt, float) => {
      if (needFeed) { if (tF) gl.deleteTexture(tF); tF = tex(0, o.feed || fallbackFeed(o.vw, o.vh, o.font)); needFeed = false; }
      if (lt !== light || Math.abs(float - fl) > 1e-3) { const L = layout(o.vw, o.vh, float); if (tI) gl.deleteTexture(tI); tI = tex(1, makeIcons(L.slotW, L.rowH, o.dpr, o.font)); fl = float; }
      light = lt;
    };
    this.render = (s) => {
      const lt = s.light ? 1 : 0; ensure(lt, s.float);
      const L = layout(o.vw, o.vh, s.float);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tF); gl.uniform1i(U.uFeed, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tI); gl.uniform1i(U.uIcon, 1);
      gl.uniform2f(U.uView, o.vw, o.vh); gl.uniform1f(U.uDpr, o.dpr); gl.uniform1f(U.uFeedH, o.feedH);
      gl.uniform1f(U.uScroll, Math.max(0, Math.min(o.feedH - o.vh, s.scroll || 0)));
      gl.uniform4f(U.uBar, L.cx, L.cy, L.w, L.h);
      gl.uniform4f(U.uBarP, L.r, lt ? 0.66 : 0.66, s.blur == null ? 4 : s.blur, s.barRefr == null ? 6 : s.barRefr);
      if (lt) { gl.uniform3f(U.uTint, 0.97, 0.97, 0.98); gl.uniform3f(U.uSelC, 0.90, 0.90, 0.92); } else { gl.uniform3f(U.uTint, 0.09, 0.09, 0.1); gl.uniform3f(U.uSelC, 0.27, 0.27, 0.29); }
      gl.uniform4f(U.uSel, s.selX, s.selW, s.selH, s.selA);
      gl.uniform4f(U.uLens, s.lensX, L.barCy, s.lensW, s.lensH);
      gl.uniform4f(U.uLensP, s.lensA, s.mag, s.refr, s.disp);
      gl.uniform4f(U.uIconR, L.x0, L.slotW, L.iconTop, L.rowH);
      gl.uniform4f(U.uSelW, s.sw[0], s.sw[1], s.sw[2], s.sw[3]); gl.uniform1f(U.uSelW4, s.sw[4]);
      gl.uniform1f(U.uShadow, (lt ? 0.14 : 0.4) * s.float); gl.uniform1f(U.uRim, lt ? 0.55 : 0.4); gl.uniform1f(U.uLight, lt);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    this.layout = (float) => layout(o.vw, o.vh, float);
    this.opt = o;
  }

  const DEF = {
    float: true, lens: true, optics: true, follow: true, skip: false,
    light: true, plain: false,
    lensW: 96, lensH: 84, selW: 64, selH: 50,
    mag: 1.28, refr: 9, disp: 1.6,
    stiff: 260, damp: 0.55, stretch: 0.00042,
  };
  function DockSim(vw, vh, opts) {
    const P = Object.assign({}, DEF, opts || {});
    const S = {idx: 0, x: 0, v: 0, amt: 0, amtV: 0, down: false, fx: 0, vel: 0, sw: [1, 0, 0, 0, 0], fl: P.float ? 1 : 0, lx: 0};
    const L = () => layout(vw, vh, S.fl);
    const slotX = (i) => { const l = L(); return l.x0 + l.slotW * (i + .5); };
    S.x = slotX(0);
    const nearest = (x) => {
      let best = 0, bd = 1e9;
      for (let i = 0; i < SLOTS; i++) { if (P.skip && i === PLUS) continue; const d = Math.abs(slotX(i) - x); if (d < bd) { bd = d; best = i; } }
      return best;
    };
    this.P = P; this.S = S;
    this.set = (o) => Object.assign(P, o);
    this.press = (x) => { S.down = true; S.fx = x; S.lx = x; S.vel = 0; };
    this.move = (x) => { if (S.down) S.fx = x; };
    // 吸附目标按手指终点 fx 判断：拖动时 fx=松开处，纯点击时 fx=点击处，两者都正确。
    // 若误用跟随位置 S.x，纯点击（未 move）时 S.x 还停在旧选项，会切错视图。
    this.release = () => { if (!S.down) return; S.down = false; S.idx = nearest(P.follow ? S.fx : S.fx); S.v = P.follow ? S.vel * 0.6 : 0; };
    this.select = (i) => { S.idx = i; };
    this.step = (dt) => {
      S.fl += ((P.float ? 1 : 0) - S.fl) * Math.min(1, dt * 10);
      const l = L(), lo = l.x0 + P.lensW * .32, hi = l.x0 + l.w - P.lensW * .32;
      const tx = slotX(S.idx);
      if (S.down && P.follow) {
        const nx = Math.max(lo, Math.min(hi, S.fx));
        const v = (nx - S.x) / Math.max(dt, 1e-3); S.vel += (v - S.vel) * Math.min(1, dt * 18);
        S.x = nx; S.v = 0;
      } else {
        if (P.follow) {
          const k = P.stiff, c = 2 * P.damp * Math.sqrt(k);
          const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
          for (let i = 0; i < n; i++) { S.v += (-k * (S.x - tx) - c * S.v) * h; S.x += S.v * h; }
        } else { S.x += (tx - S.x) * Math.min(1, dt * 14); S.v = 0; }
        S.vel *= Math.exp(-dt * 12);
      }
      const ta = S.down && P.lens ? 1 : 0, ka = 420, ca = 2 * 0.62 * Math.sqrt(ka);
      const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
      for (let i = 0; i < n; i++) { S.amtV += (-ka * (S.amt - ta) - ca * S.amtV) * h; S.amt += S.amtV * h; }
      for (let i = 0; i < SLOTS; i++) { const t = i === S.idx ? 1 : 0; S.sw[i] += (t - S.sw[i]) * Math.min(1, dt * 12); }
    };
    this.view = (scroll) => {
      const a = Math.max(0, S.amt), st = P.follow ? Math.min(0.35, Math.abs(S.vel) * P.stretch) * Math.min(1, a * 1.5) : 0;
      const lw = (P.selW + (P.lensW - P.selW) * a) * (1 + st), lh = (P.selH + (P.lensH - P.selH) * a) * (1 - st * 0.45);
      const o = P.optics ? 1 : 0;
      return {
        light: P.light, float: S.fl, scroll: scroll || 0,
        selX: S.x, selW: P.selW, selH: P.selH, selA: Math.max(0, 1 - a * 1.6),
        lensX: S.x, lensW: lw, lensH: lh, lensA: Math.min(1, a), mag: o ? P.mag : 1, refr: o ? P.refr : 0, disp: o ? P.disp : 0,
        sw: S.sw.slice(), blur: 4, barRefr: 6,
      };
    };
    this.slotX = slotX; this.nearest = nearest;
  }
  DockSim.DEF = DEF;

  const api = {DockGL, DockSim, layout, setBottomInset, SLOTS, LABELS, ACCENT};
  root.GlassDock = api;
})(typeof window !== 'undefined' ? window : globalThis);
