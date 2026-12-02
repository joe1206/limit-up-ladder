// paint.js — 用 2D canvas 把天梯业务数据画成长图纹理，喂给 WebGL 玻璃合成器。
// 数据源：window.HISTORY（data.js）。题材分类规则复用 index.html 的 GROUP_RULES / 覆盖表。
(function (root) {
  'use strict';
  const C = {
    bg: '#faf7f2', card: '#ffffff', ink: '#241b1a', soft: '#6d5f5a',
    red: '#c62828', redDeep: '#8e1b1b', redSoft: '#fdecec',
    green: '#1f7a55', greenSoft: '#e8f4ee', gold: '#c89b3c',
    line: '#e7dccd', chip: '#f4efe7', shadow: 'rgba(120,90,60,.10)',
  };
  const FONT = "'PingFang SC','Microsoft YaHei',sans-serif";

  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2); c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function text(c, s, x, y, size, color, weight) {
    c.font = `${weight || 400} ${size}px ${FONT}`; c.fillStyle = color || C.ink; c.fillText(String(s), x, y);
  }
  function wrap(c, s, x, y, maxW, size, color, weight, lh) {
    c.font = `${weight || 400} ${size}px ${FONT}`; c.fillStyle = color || C.soft;
    let line = '', yy = y; lh = lh || size * 1.45;
    for (const ch of String(s)) {
      if (c.measureText(line + ch).width > maxW && line) { c.fillText(line, x, yy); line = ch; yy += lh; }
      else line += ch;
    }
    if (line) c.fillText(line, x, yy);
    return yy + lh;
  }
  function card(c, x, y, w, h, radius) {
    c.save(); c.shadowColor = C.shadow; c.shadowBlur = 12; c.shadowOffsetY = 3;
    c.fillStyle = C.card; rr(c, x, y, w, h, radius || 14); c.fill(); c.restore();
  }
  function pad(n) { return String(n).padStart(2, '0'); }

  /* ───────── 题材分类规则（复用 index.html） ───────── */
  const GROUP_RULES = [
    { name: "稀土永磁", note: "稀土价格近期上涨，机器人拉动磁材需求", words: ["稀土", "永磁", "磁材", "钕铁硼", "磁组件", "粉末冶金"] },
    { name: "北斗导航", note: "力箭一号一箭3星发射天罡卫星，低轨导航增强；商业航天事件催化", words: ["北斗", "卫星导航", "卫星互联网", "车载模组", "商业航天"] },
    { name: "电力储能", note: "Bloom Energy大涨，SpaceX拟采用其燃料电池，SOFC与电力链受关注", words: ["SOFC", "燃料电池", "水电", "绿电", "供热特许", "供热", "绿电交易", "电力设备", "火电"] },
    { name: "玄学概念", note: "跨行业名字玄学炒作，重点看梯队是否延续", words: ["玄学概念", "祈福", "字辈", "东方系"] },
    { name: "医药医疗", note: "生物制造产业十五五规划+创新药三期数据，医药与合成生物活跃", words: ["抗流感", "流感", "创新药", "血竭", "医药", "医疗", "疫苗", "生物制品", "中药", "化学制药", "原料药", "CDMO", "细胞与基因治疗", "细胞免疫", "细胞存储", "合成生物", "阿尔茨海默", "脑机接口", "酶制剂", "创口贴", "科研试剂", "兽药", "甜味剂"] },
    { name: "半导体产业链", note: "AI硬件需求持续，芯片与PCB方向扩散", words: ["半导体", "芯片", "存储", "先进封装", "光刻胶", "光刻机", "PCB", "HDI", "先进光源", "CPO", "光模块", "电子元件", "MicroLED", "硅基OLED", "折叠屏铰链", "长春光机所", "荣耀", "HBM", "电子化学品", "端侧AI", "光通信", "覆铜板", "高速连接器", "石英晶体", "电子皮肤", "洁净室", "集成电路", "晶圆", "硅片", "碳化硅", "磷化铟", "铌酸锂", "砷化镓", "MLCC", "封装基板", "电子布", "电子特气", "溅射靶材", "玻璃基板", "印制电路板", "电路板", "磁性元器件", "偏光片", "硅光", "OCS", "铪", "锆", "高纯铟", "小金属", "白银", "黄金", "金属镍", "铜基材料", "六氟化钨", "聚乳酸", "环氧丙烷", "环氧树脂", "电子级", "铟", "复合铜箔", "铜箔", "HVLP", "高速数据线", "电解电容", "铟靶", "靶材"] },
    { name: "机器人", note: "马斯克Optimus预期催化，机器人产业链反复活跃", words: ["机器人", "人形机器人", "减速器", "柔性自动化", "物理AI", "伺服", "具身智能", "灵巧手", "滚珠丝杠", "行星滚柱丝杠", "六维力传感", "机器视觉", "传感器", "光栅传感", "柔性传感", "工业母机", "数控机床", "机床", "丝杠", "3D打印", "自动化"] },
    { name: "国产算力", note: "算力租赁、数据中心与华为昇腾方向", words: ["算力", "数据中心", "东数西算", "华为昇腾", "华为算力", "智算", "液冷", "超节点", "服务器", "华为欧拉", "开源鸿蒙", "鸿蒙", "华为盘古", "盘古", "燧原", "中国电子云", "国产CPU", "海光", "数据库", "数据要素", "数据安全", "星闪", "6G", "IT服务", "软件开发", "通信服务", "光纤光缆", "智能电网", "电网设备", "电力", "UPS电源", "储能", "核聚变电源", "四代核电", "空调压缩机", "空冷器", "电磁线", "电连接", "电源", "华为合作", "高德合作"] },
    { name: "AI应用", note: "AIGC商业化验证落地，短剧传媒与AI眼镜方向活跃", words: ["AI应用", "AIGC", "短剧", "传媒", "游戏", "漫剧", "词元", "出版", "AI眼镜", "AI影视", "影视", "电影院线", "院线", "AI安全", "AI教育", "AI玩具", "AI营销", "AI金融", "AI智能体", "人工智能", "AI", "数字营销", "智慧教育", "金融科技", "银行核心系统", "保险IT", "证券", "金融信息服务", "数字"] },
    { name: "大消费", note: "食品饮料、零售电商与美好寓意方向", words: ["零售", "食品", "饮料", "白酒", "乳业", "乳制品", "免税", "百货", "商贸", "美好寓意", "预制菜", "休闲食品", "家电", "小家电", "厨电", "厨房小家电", "清洁电器", "消费电子", "皮革", "皮鞋", "皮具", "毛毯", "服装", "职业装", "定制家居", "家居", "黑色食养", "冰雪旅游", "冰雪经济", "冰雪产业", "冰雪工程"] },
    { name: "大农业", note: "生猪价格与水产养殖方向异动", words: ["农牧饲渔", "养殖", "生猪", "猪肉", "水产", "农业", "种业", "种子", "玉米", "种植", "饲料", "海参", "农药", "远洋捕捞", "蓝藻治理"] },
    { name: "化工", note: "甲醇尿素等基础化工品价格齐升", words: ["化工", "甲醇", "尿素", "化学原料", "化肥", "染料", "氯化", "钛白粉", "光引发剂", "铬盐", "长链二元酸", "BOPP", "电工膜", "橡胶", "玻纤", "先进陶瓷", "锆基材料", "MOFs材料", "纳米炭铁", "高速电子树脂"] },
    { name: "能源", note: "天然气与油气链的方向轮动", words: ["天然气", "石油", "油气", "能源", "燃气轮机", "氢能", "光伏", "储能电池", "固态电池", "硅碳负极", "真空灭弧室", "煤炭", "石化仓储", "铀资源", "核聚变", "核电"] },
    { name: "军工", note: "航空军工方向的事件驱动", words: ["军工", "航空", "低空", "防空预警", "雷达", "无人飞行平台", "中国航展", "民爆", "盾构机"] },
    { name: "汽车链", note: "汽车零部件与内饰方向", words: ["汽车内饰", "汽车零部件", "汽车", "无人驾驶", "智能车灯", "轨交", "轨道交通", "轨交装备", "电梯", "轨道扣件", "eSIM"] },
    { name: "地产基建", note: "地产与基建链的低位轮动", words: ["房地产", "建筑", "基建", "装饰", "工程设计", "PCCP管道", "物料输送", "通用设备", "专用设备", "物业", "公建物业"] },
    { name: "摘帽重组", note: "摘帽、重组与股权变更类事件驱动", words: ["摘帽", "撤销风险警示", "撤销退市", "重组", "资产重组", "股权转让", "股份转让", "协议转让", "控制权变更", "要约收购", "收购", "回购", "增持", "员工持股", "股权激励", "资产剥离", "资产注入", "换股吸并", "重整", "复牌", "定增", "董事会换届", "聘任", "组织变革", "解除冻结", "地天板", "超跌反弹", "涨价", "项目定点", "并购"] }
  ];
  const DRIVER_OVERRIDE = {
    "2026-12-01": {
      "司南导航": "北斗导航", "波导股份": "北斗导航", "九菱科技": "稀土永磁",
      "先导基电": "电力储能", "振华股份": "电力储能", "祥和实业": "半导体产业链"
    }
  };
  const GENERIC_DRIVERS = ["回购", "回购完成", "回购进展", "回购贷款", "增持", "股权激励", "员工持股", "战略合作", "对外投资", "临时股东会", "高管增持", "控股股东增持"];
  function groupOf(theme) {
    for (const r of GROUP_RULES) for (const w of r.words) if (theme.indexOf(w) !== -1) return r;
    return { name: "其他概念", note: "尚未归入主线题材的个股", words: [] };
  }
  function groupOfStock(stock, date) {
    const override = DRIVER_OVERRIDE[date] || {};
    if (override[stock.name]) { const f = GROUP_RULES.filter(r => r.name === override[stock.name])[0]; if (f) return f; }
    const primary = String(stock.primaryTheme || "");
    const byP = groupOf(primary); if (byP.name !== "其他概念") return byP;
    let clean = String(stock.theme || ""); GENERIC_DRIVERS.forEach(w => { clean = clean.split(w).join("+"); });
    return groupOf(clean);
  }
  function buildGroups(data) {
    const groups = {};
    data.tiers.forEach(ti => ti.stocks.forEach(s => {
      const r = groupOfStock(s, data.meta && data.meta.date);
      if (!groups[r.name]) groups[r.name] = { name: r.name, note: r.note, stocks: [], levels: {} };
      groups[r.name].stocks.push({ name: s.name, level: ti.level, code: s.code });
      groups[r.name].levels[ti.level] = (groups[r.name].levels[ti.level] || 0) + 1;
    }));
    return Object.keys(groups).map(k => groups[k]).sort((a, b) => {
      const ma = Math.max(0, ...Object.keys(a.levels).map(Number)), mb = Math.max(0, ...Object.keys(b.levels).map(Number));
      return (mb - ma) || (b.stocks.length - a.stocks.length);
    });
  }

  /* ───────── 首页 ───────── */
  function paintHome(c, data, VW) {
    const m = data.market || {}, meta = data.meta || {}, stats = data.stats || [];
    let y = 16;
    // hero —— 与标准版首页一致：大标题"首页" + 副标题 + 日期 + 周几·收盘后整理
    const g = c.createLinearGradient(0, y, VW, y + 132);
    g.addColorStop(0, C.redDeep); g.addColorStop(.6, C.red); g.addColorStop(1, '#d4a24a');
    c.fillStyle = g; rr(c, 14, y, VW - 28, 132, 18); c.fill();
    c.fillStyle = 'rgba(255,255,255,.95)'; c.font = `800 30px ${FONT}`; c.fillText('首页', 32, y + 44);
    c.fillStyle = 'rgba(255,255,255,.82)'; c.font = `400 12.5px ${FONT}`;
    c.fillText(data.reference || '连板高度 · 题材分布 · 晋级结构', 32, y + 66);
    c.fillStyle = 'rgba(255,255,255,.92)'; c.font = `600 15px ${FONT}`;
    c.fillText(meta.date || '', 32, y + 96);
    c.fillStyle = 'rgba(255,255,255,.72)'; c.font = `400 11.5px ${FONT}`;
    c.fillText(`${meta.weekday || ''} · 收盘后整理`, 32, y + 118);
    y += 146;

    // stats 四宫格
    if (stats.length) {
      const cols = 2, cw = (VW - 28 - 10) / cols, ch = 62;
      stats.forEach((s, i) => {
        const cx = 14 + (i % cols) * (cw + 10), cy = y + Math.floor(i / cols) * (ch + 10);
        card(c, cx, cy, cw, ch, 12);
        text(c, s.label, cx + 14, cy + 25, 12, C.soft, 500);
        const col = s.tone === 'up' ? C.red : s.tone === 'down' ? C.green : C.ink;
        text(c, s.value, cx + 14, cy + 50, 24, col, 800);
        text(c, s.unit || '', cx + 14 + c.measureText(s.value).width + 6, cy + 50, 12, C.soft, 500);
      });
      y += Math.ceil(stats.length / 2) * (ch + 10) + 6;
    }

    // 市场概况 —— 与标准版一致：总成交额 + 较昨日 + 上涨占比
    card(c, 14, y, VW - 28, 62, 12);
    text(c, '市场概况', 28, y + 26, 15, C.ink, 800);
    const deltaRaw = String(m.turnoverDelta || '');
    const deltaLabel = /^(较昨日|较上个交易日|较上一交易日)\s*/.test(deltaRaw) ? '较昨日 ' : '';
    const delta = deltaRaw.replace(/^(较昨日|较上个交易日|较上一交易日)\s*/, '');
    const deltaColor = /^[-−]/.test(delta) ? C.green : C.red;
    c.font = `700 12.5px ${FONT}`;
    let tx = 28;
    c.fillStyle = C.soft; c.fillText('总成交额 ', tx, y + 49); tx += c.measureText('总成交额 ').width;
    c.fillStyle = C.ink; c.fillText(m.turnover || '—', tx, y + 49); tx += c.measureText(m.turnover || '—').width + 5;
    c.fillStyle = C.soft; c.fillText(deltaLabel, tx, y + 49); tx += c.measureText(deltaLabel).width;
    c.fillStyle = deltaColor; c.fillText(delta, tx, y + 49); tx += c.measureText(delta).width + 5;
    c.fillStyle = C.soft; c.fillText('· 上涨占比 ', tx, y + 49); tx += c.measureText('· 上涨占比 ').width;
    c.fillStyle = C.ink; c.fillText(m.upRatio || '—', tx, y + 49);
    y += 76;

    // 指数卡片 2 列
    const indices = Array.isArray(m.indices) ? m.indices : [];
    if (indices.length) {
      const cols = 2, cw = (VW - 28 - 10) / cols, ch = 106;
      indices.forEach((ix, i) => {
        const cx = 14 + (i % cols) * (cw + 10), cy = y + Math.floor(i / cols) * (ch + 10);
        card(c, cx, cy, cw, ch, 12);
        text(c, ix.name, cx + 12, cy + 22, 12.5, C.soft, 600);
        text(c, ix.value, cx + 12, cy + 47, 19, C.ink, 800);
        const up = ix.tone !== 'down';
        text(c, ix.change, cx + cw - 12 - c.measureText(ix.change || '').width, cy + 47, 13.5, up ? C.red : C.green, 800);
        // spark
        const pts = String(ix.spark || '').trim().split(/\s+/).map(p => p.split(',').map(Number)).filter(p => p.length === 2 && !isNaN(p[0]));
        if (pts.length > 1) {
          const sx = cx + 12, sy = cy + 58, sw = cw - 24, sh = 38;
          const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
          const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
          const px = v => sx + (v - minX) / (maxX - minX || 1) * sw;
          const py = v => sy + sh - (v - minY) / (maxY - minY || 1) * sh;
          c.beginPath(); c.moveTo(px(xs[0]), py(ys[0]));
          pts.forEach(p => c.lineTo(px(p[0]), py(p[1])));
          c.strokeStyle = up ? C.red : C.green; c.lineWidth = 1.8; c.stroke();
        }
      });
      y += Math.ceil(indices.length / 2) * (ch + 10) + 6;
    }

    // 涨跌分布柱状图
    const breadth = m.breadth || { bars: [], up: 0, down: 0, flat: 0 };
    const bars = Array.isArray(breadth.bars) ? breadth.bars : [];
    if (bars.length) {
      card(c, 14, y, VW - 28, 188, 14);
      text(c, '涨跌分布', 28, y + 26, 15, C.ink, 800);
      text(c, '柱状图含 ST／北交所等全市场口径，与上方涨停池封板数略有差异', 28, y + 45, 10, C.soft, 400);
      const maxV = Math.max(...bars.map(b => b.value)) || 1;
      const bx = 28, by = y + 150, bw = (VW - 56) / bars.length, maxH = 92;
      bars.forEach((b, i) => {
        const h = Math.max(4, Math.sqrt(b.value / maxV) * maxH);
        const col = b.tone === 'down' ? C.green : b.tone === 'neutral' ? C.gold : C.red;
        c.fillStyle = col; rr(c, bx + i * bw + bw * .18, by - h, bw * .64, h, 4); c.fill();
        text(c, b.value, bx + i * bw + bw / 2, by - h - 6, 11, col, 800);
        c.textAlign = 'center'; text(c, b.label, bx + i * bw + bw / 2, by + 18, 11, C.soft, 500); c.textAlign = 'left';
      });
      y += 202;
    }

    // 题材预览（进攻前 6 组）
    const groups = buildGroups(data);
    card(c, 14, y, VW - 28, 44 + groups.slice(0, 6).length * 44, 14);
    text(c, '题材驱动 · 进攻主线', 28, y + 27, 15, C.ink, 800);
    groups.slice(0, 6).forEach((g, i) => {
      const gy = y + 48 + i * 44;
      c.fillStyle = C.chip; rr(c, 28, gy, VW - 56, 38, 9); c.fill();
      text(c, g.name, 38, gy + 24, 13, C.redDeep, 700);
      const maxL = Math.max(0, ...Object.keys(g.levels).map(Number));
      const cnt = `${g.stocks.length}只 · 最高${maxL || 1}板`;
      text(c, cnt, VW - 38 - c.measureText(cnt).width, gy + 24, 11.5, C.soft, 600);
    });
    y += 58 + groups.slice(0, 6).length * 44;

    c.textAlign = 'center';
    text(c, '仅供复盘记录，不构成投资建议。市场有风险，决策需谨慎。', VW / 2, y + 16, 10.5, C.soft, 400);
    c.textAlign = 'left';
    return y + 34;
  }

  /* ───────── 梯队视图 ───────── */
  function paintLadder(c, data, VW) {
    let y = 20;
    text(c, `${data.meta.date || ''} 涨停梯队`, 16, y, 20, C.redDeep, 800); y += 28;
    const palette = { 5: C.redDeep, 4: C.red, 3: '#d4703a', 2: C.gold, 1: '#7b8a6b' };
    (data.tiers || []).forEach(tier => {
      const badgeH = 34;
      c.fillStyle = palette[tier.level] || C.red; rr(c, 14, y, VW - 28, badgeH, 9); c.fill();
      c.fillStyle = '#fff'; c.font = `800 15px ${FONT}`; c.fillText(tier.label, 26, y + 23);
      c.font = `600 12px ${FONT}`; const cnt = `${tier.stocks.length}只`;
      c.fillText(cnt, VW - 26 - c.measureText(cnt).width, y + 23);
      y += badgeH + 10;
      const cols = 2, cw = (VW - 28 - 8) / cols, ch = 74;
      tier.stocks.forEach((s, i) => {
        const cx = 14 + (i % cols) * (cw + 8), cy = y + Math.floor(i / cols) * (ch + 8);
        card(c, cx, cy, cw, ch, 10);
        text(c, s.name, cx + 10, cy + 23, 14, C.ink, 800);
        text(c, s.code, cx + cw - 10 - c.measureText(String(s.code || '')).width, cy + 22, 10.5, C.soft, 500);
        const badge = s.boardType === '一字板' ? '一字' : s.boardType === 'T字板' ? 'T字' : (s.limitTime || '换手');
        c.fillStyle = C.redSoft; rr(c, cx + 10, cy + 30, c.measureText(badge).width + 30, 18, 6); c.fill();
        text(c, badge, cx + 18, cy + 43, 10, C.red, 700);
        let reason = String(s.theme || '').replace(/\+/g, ' · ');
        wrap(c, reason, cx + 10, cy + 62, cw - 20, 10.5, C.soft, 400, 12);
      });
      y += Math.ceil(tier.stocks.length / 2) * (ch + 8) + 14;
    });
    return y + 20;
  }

  /* ───────── 清单视图 ───────── */
  function paintTable(c, data, VW) {
    let y = 20;
    text(c, `${data.meta.date || ''} 涨停清单`, 16, y, 20, C.redDeep, 800); y += 30;
    const head = ['梯队', '股票', '代码', '题材'];
    const colX = [16, 72, 156, 224];
    c.fillStyle = C.redDeep; rr(c, 12, y, VW - 24, 30, 7); c.fill();
    c.fillStyle = '#fff'; c.font = `700 11.5px ${FONT}`;
    head.forEach((h, i) => c.fillText(h, colX[i], y + 20)); y += 30;
    let row = 0;
    (data.tiers || []).forEach(tier => tier.stocks.forEach(s => {
      if (row % 2 === 0) { c.fillStyle = '#f5f0e8'; rr(c, 12, y, VW - 24, 30, 6); c.fill(); }
      text(c, tier.label, colX[0], y + 20, 10.5, C.soft, 500);
      text(c, s.name, colX[1], y + 20, 11.5, C.ink, 700);
      text(c, s.code, colX[2], y + 20, 10.5, C.soft, 500);
      const reason = String(s.theme || '').replace(/\+/g, '·');
      c.font = `400 10px ${FONT}`; c.fillStyle = C.soft;
      const maxW = VW - 24 - colX[3] - 6;
      let clipped = reason; while (c.measureText(clipped).width > maxW && clipped.length > 1) clipped = clipped.slice(0, -1);
      c.fillText(clipped, colX[3], y + 20);
      y += 30; row++;
    }));
    return y + 20;
  }

  /* ───────── 题材视图 ───────── */
  function paintTheme(c, data, VW) {
    let y = 20;
    text(c, `${data.meta.date || ''} 题材驱动`, 16, y, 20, C.redDeep, 800); y += 34;
    const groups = buildGroups(data);
    groups.forEach(g => {
      const maxL = Math.max(0, ...Object.keys(g.levels).map(Number)) || 1;
      // 先按说明文字估算卡片高度
      c.font = `400 11.5px ${FONT}`;
      let lineCount = 1, line = '';
      for (const ch of g.note) { if (c.measureText(line + ch).width > VW - 60 && line) { lineCount++; line = ch; } else line += ch; }
      const chipRows = Math.ceil(Math.min(g.stocks.length, 12) / 5);
      const h = 48 + lineCount * 16 + 10 + chipRows * 26 + 16;
      card(c, 14, y, VW - 28, h, 12);
      c.fillStyle = C.redDeep; rr(c, 14, y, VW - 28, 4, 2); c.fill();
      text(c, g.name, 26, y + 26, 15, C.ink, 800);
      const meta = `${g.stocks.length}只 · 最高${maxL}板`;
      text(c, meta, VW - 26 - c.measureText(meta).width, y + 26, 11.5, C.soft, 700);
      const noteEnd = wrap(c, g.note, 26, y + 46, VW - 52, 11.5, C.soft, 400, 16);
      let cy = noteEnd + 4;
      g.stocks.slice(0, 12).forEach((s, i) => {
        const col = i % 5, rowi = Math.floor(i / 5);
        const cx = 26 + col * ((VW - 52) / 5), yy = cy + rowi * 26;
        const label = s.name + (s.level > 1 ? ` ${s.level}` : '');
        c.fillStyle = s.level > 2 ? C.redSoft : C.chip; rr(c, cx, yy, (VW - 52) / 5 - 6, 22, 6); c.fill();
        text(c, label, cx + 5, yy + 15, 10, s.level > 2 ? C.red : C.ink, s.level > 2 ? 700 : 500);
      });
      y += h + 10;
    });
    return y + 16;
  }

  /* ───────── 归档视图 ───────── */
  function paintArchive(c, data, VW, history) {
    let y = 20;
    text(c, '历史归档', 16, y, 20, C.redDeep, 800); y += 30;
    (history || []).slice().reverse().forEach((h, i) => {
      const cnt = (h.tiers || []).reduce((a, t) => a + t.stocks.length, 0);
      card(c, 14, y, VW - 28, 58, 11);
      text(c, h.meta.date, 28, y + 25, 14, C.ink, 800);
      text(c, h.meta.weekday || '', 28 + c.measureText(h.meta.date).width + 10, y + 25, 11, C.soft, 500);
      text(c, `${cnt} 只涨停`, VW - 28 - c.measureText(`${cnt} 只涨停`).width, y + 25, 11.5, C.red, 700);
      text(c, h.meta.sourceLabel || '', 28, y + 45, 10.5, C.soft, 400);
      y += 68;
    });
    return y + 16;
  }

  // offsetY：滚动偏移，内容整体上移，只把当前视口区间画进 canvas（视口切片）。
  function paint(view, canvas, data, history, VW, dpr, offsetY) {
    const c = canvas.getContext('2d');
    const off = Math.max(0, Number(offsetY) || 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = C.bg; c.fillRect(0, 0, canvas.width, canvas.height); // 背景铺满物理像素
    c.setTransform(dpr, 0, 0, dpr, 0, -off * dpr);                     // 内容按滚动偏移绘制
    c.textBaseline = 'alphabetic';
    let h;
    if (view === 'ladder') h = paintLadder(c, data, VW);
    else if (view === 'table') h = paintTable(c, data, VW);
    else if (view === 'theme') h = paintTheme(c, data, VW);
    else if (view === 'archive') h = paintArchive(c, data, VW, history);
    else h = paintHome(c, data, VW);
    return Math.max(h, 900);
  }

  root.GlassPaint = { paint, buildGroups, C };
})(typeof window !== 'undefined' ? window : globalThis);
