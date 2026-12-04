// glass-overlay.js — 在标准版涨停天梯之上叠加透明 WebGL 液态玻璃 dock。
// 业务 DOM 一行不改：canvas 透明浮层只覆盖底部 dock 区域，其余 alpha=0 透出真实页面。
// 透镜折射的纹理来自 html2canvas 对页面视口的截图（满 dpr）。
// 基于画心人 dock-gl.js 改造，MIT。
(function (root) {
  'use strict';
  const VIEWS = ['home', 'ladder', 'table', 'theme', 'archive'];
  const LABELS = ['首页', '梯队', '清单', '题材', '归档'];
  const ACCENT = '#c62828';        // 选中：主题红
  const NORMAL = '#3d3d45';        // 未选中：深墨灰（浅色玻璃上对比强、显眼）
  const SLOTS = 5;

  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  // 关键改动：输出 alpha = dock 胶囊覆盖度，非 dock 区域透明。
  const FS = `precision highp float;
uniform sampler2D uFeed, uIcon;
uniform vec2 uView;
uniform float uDpr, uScroll;
uniform vec4 uBar;
uniform vec4 uBarP;
uniform vec3 uTint, uSelC;
uniform vec4 uSel;
uniform vec4 uLens;
uniform vec4 uLensP;
uniform vec4 uIconR;
uniform vec4 uSelW;
uniform float uSelW4, uShadow, uRim, uLight;

float sdPill(vec2 p, vec2 hs, float r){ vec2 q = abs(p) - hs + r; return length(max(q,0.)) + min(max(q.x,q.y),0.) - r; }
// 玻璃取样严格限制在 dock 带内：任何模糊/折射/色散采样点的 y 都钳制到底栏上下边界，
// 物理上杜绝把上方清单表格内容卷进玻璃里（如"拓维信息"被吸进透镜）。
vec3 feed(vec2 p){
  float yMin = uBar.y - uBar.zw.y * .5, yMax = uBar.y + uBar.zw.y * .5;
  vec2 q = vec2(p.x, clamp(p.y, yMin, yMax));
  return texture2D(uFeed, clamp(q / uView, 0., 1.)).rgb;
}
vec3 feedB(vec2 p, float b){
  if (b < .5) return feed(p);
  vec3 s = vec3(0.);
  for (int i=-2;i<=2;i++) for(int j=-2;j<=2;j++) s += feed(p + vec2(float(i),float(j))*b*.6);
  return s / 25.;
}
float selW(float k){ return k<.5?uSelW.x : k<1.5?uSelW.y : k<2.5?uSelW.z : k<3.5?uSelW.w : uSelW4; }
float barD(vec2 p){ vec2 h=uBar.zw*.5; return sdPill(p-uBar.xy,h,min(uBarP.x,h.y)); }
float lensD(vec2 p){ vec2 h=uLens.zw*.5; return sdPill(p-uLens.xy,h,min(h.x,h.y)); }
// 彩虹映射：沿法线角度产生色相渐变，用于边缘彩边
vec3 rainbow(float t){ return .55 + .45*cos(6.28318*(t + vec3(0.,.33,.67))); }

// dock 玻璃层：返回 rgb 与覆盖 alpha
void glass(vec2 p, out vec3 col, out float alpha){
  vec2 h = uBar.zw*.5; float r = min(uBarP.x,h.y);
  float d = barD(p);
  float cover = clamp(.5 - d, 0., 1.);     // 胶囊内=1，边缘=0
  // 玻璃底不再填满：中间透明，让下层 CSS backdrop-filter 模糊层透出来（iOS 26 质感）
  // alpha = 边缘高光带 + 图标，中间区域接近 0
  float edgeBand = 1. - smoothstep(0., 2.2, -d);  // 距边缘 2.2px 内=1，向内衰减到0
  alpha = cover * edgeBand * 0.9;
  vec3 g = vec3(1.);
  float sd = sdPill(p - vec2(uSel.x,uBar.y), uSel.yz*.5, uSel.z*.5);
  // 选中胶囊：浅色半透明底，仍让模糊透出
  float selC = uSel.w*(1.-smoothstep(-.7,.7,sd));
  g = mix(g, uSelC, selC);
  alpha = max(alpha, selC*0.55);
  vec2 ip = vec2((p.x-uIconR.x)/(uIconR.y*5.), (p.y-uIconR.z)/uIconR.w);
  if (ip.x>0.&&ip.x<1.&&ip.y>0.&&ip.y<1.){
    float w = selW(floor(ip.x*5.));
    vec4 a0=texture2D(uIcon,vec2(ip.x,ip.y*.5)), a1=texture2D(uIcon,vec2(ip.x,.5+ip.y*.5));
    vec4 ic=mix(a0,a1,w); g=mix(g,ic.rgb,ic.a); alpha=max(alpha, ic.a*cover);
  }
  vec2 n = normalize(vec2(barD(p+vec2(.5,0.))-barD(p-vec2(.5,0.)),barD(p+vec2(0.,.5))-barD(p-vec2(0.,.5)))+1e-6);
  float rim=1.-smoothstep(0.,1.4,-d), lt=clamp(dot(n,normalize(vec2(-.4,-1.))),0.,1.);
  // 底栏外沿用白色高光（不加彩虹环，避免整条底栏描一圈彩色）
  g = mix(g, vec3(1.), rim*uRim*(.25+.6*lt));
  col = g;
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uView.y*uDpr - gl_FragCoord.y)/uDpr;
  vec3 col; float alpha;
  glass(p, col, alpha);
  float A = uLensP.x;
  if (A > .001){
    float d = lensD(p);
    if (d < 1.){
      vec2 h=uLens.zw*.5; float r=min(h.x,h.y);
      vec2 n=normalize(vec2(lensD(p+vec2(.5,0.))-lensD(p-vec2(.5,0.)),lensD(p+vec2(0.,.5))-lensD(p-vec2(0.,.5)))+1e-6);
      float t=clamp(-d/(r*.42),0.,1.), k=pow(1.-t,2.5);
      vec2 q=uLens.xy+(p-uLens.xy)/mix(1.,uLensP.y,A);
      vec2 off=-n*k*uLensP.z*A;
      vec2 ca=-n*k*uLensP.w*A;
      // 透镜同样透明：只保留边缘光学与放大图标，不填不透明底
      vec3 g = vec3(1.);
      vec2 sq = q + off + ca;
      vec2 ip2 = vec2((sq.x-uIconR.x)/(uIconR.y*5.), (sq.y-uIconR.z)/uIconR.w);
      if (ip2.x>0.&&ip2.x<1.&&ip2.y>0.&&ip2.y<1.){
        float w2 = selW(floor(ip2.x*5.));
        vec4 a0=texture2D(uIcon,vec2(ip2.x,ip2.y*.5)), a1=texture2D(uIcon,vec2(ip2.x,.5+ip2.y*.5));
        vec4 ic=mix(a0,a1,w2);
        g=mix(g,ic.rgb,ic.a);
      }
      g=g*1.02+.02*A;
      float rim=1.-smoothstep(0.,1.6,-d), lt=clamp(dot(n,normalize(vec2(-.5,-1.))),0.,1.), rb=clamp(dot(n,normalize(vec2(.5,1.))),0.,1.);
      float ang2=atan(n.y,n.x)/6.28318+.5;
      vec3 edge2=mix(vec3(1.),rainbow(ang2),.8);
      g=mix(g,edge2,rim*A*(.3+.6*lt+.35*rb));
      // 透镜：中间透明（让下层模糊透出），仅边缘彩边+放大图标+轻微提亮可见
      float lensCover=clamp(.5-d,0.,1.)*smoothstep(0.,.35,A);
      float lensEdge=1.-smoothstep(0.,2.,-d);
      float la=lensCover*(lensEdge*.85+0.12);
      col=mix(col,g,la); alpha=max(alpha,la);
    }
  }
  // 严格裁剪：所有玻璃（含透镜滑动/吸附/变形）只允许在底栏胶囊内显示，
  // 绝不溢出到上方屏幕内容区。
  alpha *= clamp(.5 - barD(p), 0., 1.);
  if (alpha < .003) discard;
  gl_FragColor = vec4(col, alpha);
}`;

  /* 图标条（2 行：普通/选中） */
  function rr(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
  function tabIcon(c,i,cx,cy,col,on){
    c.strokeStyle=col;c.fillStyle=col;c.lineWidth=2;c.lineJoin='round';c.lineCap='round';c.beginPath();
    if(i===0){c.moveTo(cx-10,cy-1);c.lineTo(cx,cy-10);c.lineTo(cx+10,cy-1);c.lineTo(cx+10,cy+9);c.lineTo(cx-10,cy+9);c.closePath();}
    else if(i===1){c.moveTo(cx-10,cy+8);c.lineTo(cx-10,cy+2);c.lineTo(cx-3,cy+2);c.lineTo(cx-3,cy-3);c.lineTo(cx+4,cy-3);c.lineTo(cx+4,cy-8);c.lineTo(cx+10,cy-8);}
    else if(i===2){c.moveTo(cx-9,cy-6);c.lineTo(cx+9,cy-6);c.moveTo(cx-9,cy);c.lineTo(cx+9,cy);c.moveTo(cx-9,cy+6);c.lineTo(cx+6,cy+6);}
    else if(i===3){rr(c,cx-9,cy-9,7.5,7.5,1.5);c.moveTo(cx+1.5,cy-9);rr(c,cx+1.5,cy-9,7.5,7.5,1.5);c.moveTo(cx-9,cy+1.5);rr(c,cx-9,cy+1.5,7.5,7.5,1.5);c.moveTo(cx+1.5,cy+1.5);rr(c,cx+1.5,cy+1.5,7.5,7.5,1.5);}
    else{c.arc(cx,cy,9,0,7);c.moveTo(cx,cy-5);c.lineTo(cx,cy);c.lineTo(cx+5,cy+2);}
    // 一律用 stroke：清单/梯队/归档都是开放路径，fill() 无可见效果会导致选中时图标消失
    c.lineWidth = on ? 2.4 : 2;
    c.stroke();
  }
  function makeIcons(slotW,rowH,dpr,font){
    const cv=document.createElement('canvas');cv.width=Math.round(slotW*SLOTS*dpr);cv.height=Math.round(rowH*2*dpr);
    const c=cv.getContext('2d');c.scale(dpr,dpr);
    for(let row=0;row<2;row++)for(let i=0;i<SLOTS;i++){
      const cx=slotW*(i+.5), cy=row*rowH+rowH*.5, col=row?ACCENT:NORMAL;
      tabIcon(c,i,cx,cy-6,col,row===1);
      c.fillStyle=col;c.font=`${row?700:400} 10.5px ${font}`;c.textAlign='center';c.fillText(LABELS[i],cx,cy+16);c.textAlign='left';
    }
    return cv;
  }
  function layout(vw,vh,float,inset){
    // 完全贴底：dock 下沿与屏幕底边齐平，不留任何缝隙（否则缝隙会露出底层内容）
    const H=62,m=14*float, bottom=0;
    const h=H+(1-float)*26, w=vw-2*m, cy=vh-bottom-h/2, iconTop=cy-h/2;
    return {cx:vw/2,cy,w,h,r:31*float+.01,rowH:H,iconTop,x0:m,slotW:w/SLOTS,barCy:iconTop+H/2};
  }

  function DockGL(canvas,opt){
    const o=Object.assign({vw:390,vh:844,dpr:2,font:"'PingFang SC','Microsoft YaHei',sans-serif",inset:0},opt||{});
    canvas.width=Math.round(o.vw*o.dpr);canvas.height=Math.round(o.vh*o.dpr);
    const gl=canvas.getContext('webgl',{preserveDrawingBuffer:true,antialias:false,alpha:true,premultipliedAlpha:false});
    if(!gl) throw new Error('WebGL 不可用');
    gl.clearColor(0,0,0,0);
    const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));return x;};
    const pg=gl.createProgram();gl.attachShader(pg,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pg,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pg);gl.useProgram(pg);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const al=gl.getAttribLocation(pg,'a');gl.enableVertexAttribArray(al);gl.vertexAttribPointer(al,2,gl.FLOAT,false,0,0);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    const U={};['uFeed','uIcon','uView','uDpr','uScroll','uBar','uBarP','uTint','uSelC','uSel','uLens','uLensP','uIconR','uSelW','uSelW4','uShadow','uRim','uLight'].forEach(n=>U[n]=gl.getUniformLocation(pg,n));
    const tex=(unit,src)=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);return t;};
    let tF=null,tI=null,fl=-1,feedCv=null;
    this.setFeed=(cv)=>{feedCv=cv;if(tF)gl.deleteTexture(tF);tF=tex(0,cv);};
    this.render=(s)=>{
      const L=layout(o.vw,o.vh,s.float,o.inset);
      if(!tI||Math.abs(s.float-fl)>1e-3){if(tI)gl.deleteTexture(tI);tI=tex(1,makeIcons(L.slotW,L.rowH,o.dpr,o.font));fl=s.float;}
      gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT);
      if(!tF)return;
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tF);gl.uniform1i(U.uFeed,0);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,tI);gl.uniform1i(U.uIcon,1);
      gl.uniform2f(U.uView,o.vw,o.vh);gl.uniform1f(U.uDpr,o.dpr);gl.uniform1f(U.uScroll,0);
      gl.uniform4f(U.uBar,L.cx,L.cy,L.w,L.h);
      gl.uniform4f(U.uBarP,L.r,.66,s.blur==null?4:s.blur,s.barRefr==null?6:s.barRefr);
      // 与上版本玻璃版一致的浅色透明配色
      gl.uniform3f(U.uTint,.97,.97,.98);gl.uniform3f(U.uSelC,.90,.90,.92);
      gl.uniform4f(U.uSel,s.selX,s.selW,s.selH,s.selA);
      gl.uniform4f(U.uLens,s.lensX,L.barCy,s.lensW,s.lensH);
      gl.uniform4f(U.uLensP,s.lensA,s.mag,s.refr,s.disp);
      gl.uniform4f(U.uIconR,L.x0,L.slotW,L.iconTop,L.rowH);
      gl.uniform4f(U.uSelW,s.sw[0],s.sw[1],s.sw[2],s.sw[3]);gl.uniform1f(U.uSelW4,s.sw[4]);
      gl.uniform1f(U.uShadow,.14*s.float);gl.uniform1f(U.uRim,.55);gl.uniform1f(U.uLight,1);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    };
    this.layout=(f)=>layout(o.vw,o.vh,f,o.inset);
  }

  // 透镜高度必须 < 底栏高 62px，避免滑动/变形时溢出到上方内容区
  const DEF={float:true,lens:true,optics:true,follow:true,skip:false,lensW:92,lensH:56,selW:60,selH:44,mag:1.28,refr:9,disp:2.8,stiff:260,damp:.55,stretch:.00042};
  function DockSim(vw,vh,inset,opts){
    const P=Object.assign({},DEF,opts||{});
    const S={idx:0,x:0,v:0,amt:0,amtV:0,down:false,fx:0,vel:0,sw:[1,0,0,0,0],fl:P.float?1:0};
    const L=()=>layout(vw,vh,S.fl,inset);
    const slotX=i=>{const l=L();return l.x0+l.slotW*(i+.5);};
    S.x=slotX(0);
    const nearest=x=>{let best=0,bd=1e9;for(let i=0;i<SLOTS;i++){const d=Math.abs(slotX(i)-x);if(d<bd){bd=d;best=i;}}return best;};
    this.P=P;this.S=S;
    this.press=x=>{S.down=true;S.fx=x;S.vel=0;};
    this.move=x=>{if(S.down)S.fx=x;};
    this.release=()=>{if(!S.down)return;S.down=false;S.idx=nearest(S.fx);S.v=P.follow?S.vel*.6:0;};
    this.select=i=>{S.idx=i;};
    this.step=dt=>{
      S.fl+=((P.float?1:0)-S.fl)*Math.min(1,dt*10);
      const l=L(),lo=l.x0+P.lensW*.32,hi=l.x0+l.w-P.lensW*.32,tx=slotX(S.idx);
      if(S.down&&P.follow){const nx=Math.max(lo,Math.min(hi,S.fx));const v=(nx-S.x)/Math.max(dt,1e-3);S.vel+=(v-S.vel)*Math.min(1,dt*18);S.x=nx;S.v=0;}
      else{if(P.follow){const k=P.stiff,c=2*P.damp*Math.sqrt(k),n=Math.max(1,Math.ceil(dt/(1/240))),h=dt/n;for(let i=0;i<n;i++){S.v+=(-k*(S.x-tx)-c*S.v)*h;S.x+=S.v*h;}}else S.x+=(tx-S.x)*Math.min(1,dt*14);S.vel*=Math.exp(-dt*12);}
      const ta=S.down&&P.lens?1:0,ka=420,ca=2*.62*Math.sqrt(ka),n=Math.max(1,Math.ceil(dt/(1/240))),h=dt/n;
      for(let i=0;i<n;i++){S.amtV+=(-ka*(S.amt-ta)-ca*S.amtV)*h;S.amt+=S.amtV*h;}
      for(let i=0;i<SLOTS;i++){const t=i===S.idx?1:0;S.sw[i]+=(t-S.sw[i])*Math.min(1,dt*12);}
    };
    this.view=()=>{
      const a=Math.max(0,S.amt),st=P.follow?Math.min(.35,Math.abs(S.vel)*P.stretch)*Math.min(1,a*1.5):0;
      const lw=(P.selW+(P.lensW-P.selW)*a)*(1+st),lh=(P.selH+(P.lensH-P.selH)*a)*(1-st*.45),o=P.optics?1:0;
      return{float:S.fl,selX:S.x,selW:P.selW,selH:P.selH,selA:Math.max(0,1-a*1.6),lensX:S.x,lensW:lw,lensH:lh,lensA:Math.min(1,a),mag:o?P.mag:1,refr:o?P.refr:0,disp:o?P.disp:0,sw:S.sw.slice(),blur:4,barRefr:6};
    };
    this.slotX=slotX;this.nearest=nearest;
  }
  root.GlassOverlay={DockGL,DockSim,layout,VIEWS,LABELS};
})(typeof window!=='undefined'?window:globalThis);
