#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把指定交易日的涨停天梯归档写入项目 data.js。

用法：
    python3 update_archive.py 2026-11-28
    python3 update_archive.py          # 默认今天

数据源：
    东方财富涨停池：连板梯队与完整名单
    同花顺涨停池：当前炒作概念、板型、首封时间、N天M板
    新浪财经：全市场涨跌分布、封板率、三市成交额（收盘准确值）；大跌≥8%名单
    东方财富跌停池：当日跌停股、连续跌停天数、行业（退潮题材池）
    腾讯行情历史日K：指数点位、涨跌幅与迷你走势
    晋级率：由今/昨两日连板梯队推导
"""

import collections
import datetime
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(BASE_DIR, "data.js")
NOTICE_FILE = os.path.join(BASE_DIR, "notice.json")
UA = {"User-Agent": "Mozilla/5.0"}

EASTMONEY = (
    "https://push2ex.eastmoney.com/getTopicZTPool"
    "?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt"
    "&Pageindex=0&pagesize=1000&sort=fbt%3Aasc&date={date}"
)
EASTMONEY_DT = (
    "https://push2ex.eastmoney.com/getTopicDTPool"
    "?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt"
    "&Pageindex={page}&pagesize=50&sort=zdp%3Aasc&date={date}"
)
EM_PROFILE = (
    "https://push2.eastmoney.com/api/qt/stock/get"
    "?secid={secid}&fields=f57,f58,f127,f128,f129"
)
EBB_THRESHOLD = 8.0   # 当日大跌口径：跌幅 ≤ -8%（含跌停）
THS_FIELDS = "199112,10,9001,330323,330324,330325,9002,330329,133971,133970,1968584,3475914,9003,9004"
THS = (
    "https://data.10jqka.com.cn/dataapi/limit_up/limit_up_pool"
    "?page={page}&limit=100&field=" + THS_FIELDS +
    "&filter=HS,GEM2STAR&order_field=330324&order_type=0&date={date}"
)
TENCENT_KLINE = "https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param={code},day,2026-10-15,{date},60"

INDEX_NAMES = {
    "sh000001": "上证指数",
    "sz399001": "深证成指",
    "sh000688": "科创50",
    "sz399006": "创业板指",
    "sh000300": "沪深300",
    "bj899050": "北证50",
}
# 腾讯日K对北证50只返回当日一行，无法算涨跌幅/走势；改用新浪30日历史K线
SINA_KLINE = "https://quotes.sina.cn/cn/api/json_v2.php/CN_MarketDataService.getKLineData?symbol={code}&scale=240&ma=no&datalen=30"

# 当日消息面：同花顺7x24 + 新浪7x24 双源，按题材关键词命中（抓不到留空，绝不编造）
THS_NEWS = "https://news.10jqka.com.cn/tapp/news/push/stock/?page=1&tag=&track=website&pagesize=40"
SINA_NEWS = "https://zhibo.sina.com.cn/api/zhibo/feed?page=1&page_size=50&zhibo_id=152&tag_id=0&dire=f&dpc=1"
VETERAN_MIN_LV = 5   # 老龙池门槛：历史最高连板≥5（不足5板不称龙）
ZHONGJUN_CAP = 100   # 百亿中军门槛：总市值≥100亿元

SOURCES = [
    {"label": "腾讯新闻 · 每日涨跌停股分析 / 焦点复盘 / 连板股分析", "url": "https://news.qq.com/"},
    {"label": "腾讯行情 · 指数历史日K", "url": "https://web.ifzq.gtimg.cn/"},
    {"label": "新浪财经 · 全市场涨跌分布 / 三市成交额（收盘准确值）", "url": "https://vip.stock.finance.sina.com.cn/"},
    {"label": "东方财富 · 涨停池（连板数与完整名单）", "url": "https://push2ex.eastmoney.com/getTopicZTPool"},
    {"label": "同花顺涨停池 · 当前炒作概念与N天M板", "url": "https://data.10jqka.com.cn/dataapi/limit_up/limit_up_pool"}
]

XUANXUE = {
    "2026-11-20": {"东方海洋": "玄学概念·东方字辈", "大东方": "玄学概念·东方字辈"},
    "2026-11-23": {"东方海洋": "玄学概念·东方字辈", "大东方": "玄学概念·东方字辈"},
    "2026-11-24": {"九阳股份": "玄学概念·羊字辈", "东方海洋": "玄学概念·羊字辈", "光洋股份": "玄学概念·羊字辈",
                   "海洋王": "玄学概念·羊字辈", "阳光照明": "玄学概念·羊字辈", "泉阳泉": "玄学概念·羊字辈"},
    "2026-11-25": {"福瑞达": "玄学概念·美好寓意", "桂发祥": "玄学概念·美好寓意", "万事利": "玄学概念·美好寓意",
                   "合富中国": "玄学概念·美好寓意", "人民同泰": "玄学概念·美好寓意",
                   "九阳股份": "玄学概念·羊字辈", "东方海洋": "玄学概念·羊字辈"},
    "2026-11-26": {"金牛化工": "玄学概念·金字辈", "金三江": "玄学概念·金字辈", "金正大": "玄学概念·金字辈",
                   "金健米业": "玄学概念·金字辈", "金螳螂": "玄学概念·金字辈", "金麒麟": "玄学概念·金字辈",
                   "金辰股份": "玄学概念·金字辈"},
}

CAPTIONS = {6: "最高标", 5: "空间板", 4: "中位梯队", 3: "晋级观察", 2: "低位梯队", 1: "首板池"}
GENERIC_TAGS = {"回购", "股权激励", "战略合作", "新签订单增长", "并购重组", "增持", "业绩增长", "获批", "中标", "其他", "未标注"}


def primary_theme(theme):
    """从同花顺多概念串中提取最可能是涨停主因的概念。"""
    if not theme:
        return "未标注"
    if str(theme).startswith("玄学概念·"):
        return str(theme)
    parts = [part.strip() for part in str(theme).split("+") if part.strip()]
    for part in parts:
        if part not in GENERIC_TAGS:
            return part
    return parts[0] if parts else "未标注"


def get_text(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read().decode("utf-8", "replace")


def get_json(url):
    return json.loads(get_text(url))


def get_sina(url):
    """新浪接口需带 Referer，返回 GBK 解码文本。"""
    headers = {"User-Agent": "Mozilla/5.0", "Referer": "https://finance.sina.com.cn"}
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read().decode("gbk", "replace")


def load_history():
    script = (
        "global.window={};require(" + json.dumps(DATA_FILE) + ");"
        "process.stdout.write(JSON.stringify(global.window.LADDER_HISTORY));"
    )
    raw = subprocess.check_output(["node", "-e", script]).decode("utf-8")
    return json.loads(raw)


def cap_map_from_sina(rows):
    """新浪快照已含 mktcap(万元)/nmc(万元)，建 code→{cap,floatCap} 映射，零新增数据源。"""
    out = {}
    for r in rows:
        code = str(r.get("code") or "")
        if not code:
            continue
        try:
            mktcap = float(r.get("mktcap") or 0)   # 总市值，万元
            nmc = float(r.get("nmc") or 0)         # 流通市值，万元
        except (ValueError, TypeError):
            continue
        out[code] = {
            "total": round(mktcap / 10000, 1),     # 转为亿元
            "float": round(nmc / 10000, 1),
            "isZhongjun": mktcap >= ZHONGJUN_CAP * 10000
        }
    return out


def veteran_pool(old_history, day):
    """从历史归档推导老龙池：当日之前、曾走出≥3连板的人气票，按最高板与出现天数排序。"""
    stats = {}
    for old in old_history:
        if old.get("meta", {}).get("date", "") >= day:
            continue
        for tier_item in old.get("tiers", []):
            lv = tier_item.get("level") or 0
            for stock in tier_item.get("stocks", []):
                code = str(stock.get("code") or "")
                if not code:
                    continue
                rec = stats.setdefault(code, {
                    "code": code, "name": stock.get("name", ""), "maxLv": 0,
                    "days": 0, "lastSeen": "", "themes": {}
                })
                rec["maxLv"] = max(rec["maxLv"], lv)
                rec["days"] += 1
                d = old["meta"]["date"]
                if d > rec["lastSeen"]:
                    rec["lastSeen"] = d
                theme = stock.get("primaryTheme") or "未标注"
                rec["themes"][theme] = rec["themes"].get(theme, 0) + 1
    vets = [r for r in stats.values() if r["maxLv"] >= VETERAN_MIN_LV]
    for r in vets:
        r["topTheme"] = max(r["themes"], key=r["themes"].get) if r["themes"] else "未标注"
        r.pop("themes", None)
    vets.sort(key=lambda x: (-x["maxLv"], -x["days"]))
    return vets[:40]


def fetch_news(day):
    """抓取当日 7x24 快讯标题，同花顺主源+新浪备用；按日期过滤，失败留空不编造。"""
    items = []
    # 同花顺主源
    try:
        data = get_json(THS_NEWS).get("data") or {}
        for x in (data.get("list") or []):
            title = (x.get("title") or "").strip()
            stamp = x.get("time") or x.get("ctime") or ""
            # 同花顺 time 为秒级时间戳
            tstr = ""
            if str(stamp).isdigit():
                try:
                    tstr = datetime.datetime.fromtimestamp(
                        int(stamp), datetime.timezone(datetime.timedelta(hours=8))
                    ).strftime("%Y-%m-%d %H:%M")
                except Exception:
                    tstr = ""
            if title and (not tstr or tstr[:10] == day):
                items.append({"t": title, "tm": tstr, "src": "同花顺"})
    except Exception:
        pass
    # 新浪备用（同花顺为空或不足时补充）
    if len(items) < 8:
        try:
            raw = json.loads(get_sina(SINA_NEWS))
            feed = (raw.get("result") or {}).get("data", {}).get("feed", {}) or {}
            for x in (feed.get("list") or []):
                text = (x.get("rich_text") or "").strip()
                tstr = (x.get("create_time") or "")[:16]
                if text and tstr[:10] == day:
                    items.append({"t": text[:120], "tm": tstr, "src": "新浪"})
        except Exception:
            pass
    # 去重、限流
    seen, uniq = set(), []
    for x in items:
        if x["t"] in seen:
            continue
        seen.add(x["t"])
        uniq.append(x)
    return uniq[:60]


def match_news_to_themes(news, tiers):
    """把新闻标题按题材关键词命中到涨停梯队，生成每个题材的当日催化候选。"""
    # 题材词：取所有 primaryTheme，过滤过短/泛化词
    skip = {"未标注", "其他", "首板", "其他概念"}
    theme_words = {}
    for tier_item in tiers:
        for stock in tier_item.get("stocks", []):
            tw = (stock.get("primaryTheme") or "").strip()
            if tw and tw not in skip and len(tw) >= 2:
                theme_words.setdefault(tw, {"names": set(), "hits": []})
                theme_words[tw]["names"].add(stock.get("name", ""))
    result = {}
    for tw, info in theme_words.items():
        for n in news:
            title = n["t"]
            # 命中：题材词完整出现，或去掉常见后缀后的词根出现
            root = re.sub(r"(概念|板块|产业链|产业|题材)$", "", tw)
            if (tw in title) or (len(root) >= 2 and root in title):
                info["hits"].append({"t": title, "tm": n["tm"], "src": n["src"]})
        if info["hits"]:
            result[tw] = {
                "names": sorted(info["names"]),
                "hits": info["hits"][:4]
            }
    return result


def eastmoney_pool(compact):
    """涨停池：东财主源多次重试；失败或用东财备用接口/同花顺兜底，绝不静默返回空。"""
    for attempt in range(3):
        try:
            data = get_json(EASTMONEY.format(date=compact)).get("data") or {}
            pool = data.get("pool") or []
            if pool:
                return pool
        except Exception:
            pass
    # 备用：东财另一个涨停池接口（push2ex 带 _ 时间戳）
    try:
        alt = EASTMONEY.format(date=compact) + "&_=" + str(int(time.time() * 1000))
        data = get_json(alt).get("data") or {}
        pool = data.get("pool") or []
        if pool:
            return pool
    except Exception:
        pass
    # 备用2：同花顺涨停池（code/name 字段转成东财结构）
    try:
        data = get_json(THS.format(date=compact, page=1)).get("data") or {}
        info = data.get("info") or []
        if info:
            return [{"c": str(x.get("code") or ""), "n": x.get("name") or "",
                     "lbc": x.get("high_days") or 1, "fbt": x.get("first_limit_up_time") or 0,
                     "hybk": x.get("reason_type") or ""} for x in info if x.get("code")]
    except Exception:
        pass
    raise RuntimeError("涨停池所有数据源均失败（%s）：东财3次重试+备用接口+同花顺都拿不到数据" % compact)


def ths_pool(compact):
    out = {}
    for page in range(1, 8):
        data = get_json(THS.format(date=compact, page=page)).get("data") or {}
        info = data.get("info") or []
        if not info:
            break
        for item in info:
            if item and item.get("code"):
                out[item["code"]] = item
        if len(info) < 100:
            break
    return out


def eastmoney_dt_pool(compact):
    """东财跌停池：代码/名称/跌幅/连续跌停天数/行业，分页拉取；失败返回空（由新浪快照兜底）。"""
    out = []
    seen = set()
    total = None
    for page in range(0, 8):
        raw = None
        for attempt in range(3):
            try:
                raw = get_json(EASTMONEY_DT.format(page=page, date=compact))
                break
            except Exception:
                raw = None
        if not raw:
            break
        data = raw.get("data") or {}
        if total is None:
            total = data.get("tc")
        pool = data.get("pool") or []
        if not pool:
            break
        for x in pool:
            c = str(x.get("c") or "")
            if c and c not in seen:
                seen.add(c)
                out.append(x)
        if total is not None and len(out) >= int(total or 0):
            break
    return out


def eastmoney_profile(code):
    """个股行业+概念（东财 f127/f129），仅用于未曾在归档涨停的补跌股补全题材。"""
    secid = ("1." if code.startswith("6") else "0.") + code
    try:
        data = (get_json(EM_PROFILE.format(secid=secid)) or {}).get("data") or {}
    except Exception:
        return {"industry": "", "concepts": []}
    concepts = [x.strip() for x in str(data.get("f129") or "").split(",") if x.strip() and x.strip() != "-"]
    return {"industry": str(data.get("f127") or ""), "concepts": concepts[:12]}


def _is_st(name):
    return "ST" in str(name or "").upper()


def _guess_limit_down(code, chg):
    """东财跌停池不可用时的兜底：按板块跌停幅度反推（主板10/创业科创20/北交所30）。"""
    return chg <= -(_limit_pct(code) * 100) + 0.55


def ebb_pool(day, sina_rows, old_history, em_dt=None):
    """当日退潮池：跌幅 ≤ -8% 的个股（含跌停），标注前期涨停题材/连板高度/连续跌停天数。
    数据源：东财跌停池（连续跌停天数+行业）+ 新浪全市场快照（跌幅+完整名单）；
    东财失败时由新浪按跌停幅度识别兜底；前期题材取最近一次归档涨停时的 primaryTheme/theme。
    """
    compact = day.replace("-", "")
    if em_dt is None:
        em_dt = eastmoney_dt_pool(compact)
    dt_map = {}
    for x in em_dt or []:
        if x.get("c"):
            dt_map[str(x["c"])] = x
    # 前期涨停档案：仅取 day 之前、按日期倒序，name -> 最近一次
    lookup = {}
    for old in sorted(old_history or [], key=lambda x: (x.get("meta") or {}).get("date", ""), reverse=True):
        d = (old.get("meta") or {}).get("date", "")
        if not d or d >= day:
            continue
        for tier_item in old.get("tiers") or []:
            for s in tier_item.get("stocks") or []:
                name = s.get("name")
                if name and name not in lookup:
                    lookup[name] = {
                        "date": d,
                        "lv": int(tier_item.get("level") or 1),
                        "theme": s.get("theme") or "",
                        "primaryTheme": s.get("primaryTheme") or "",
                    }
    decliners = []
    for r in sina_rows or []:
        try:
            chg = float(r.get("changepercent") or 0)
        except (TypeError, ValueError):
            continue
        if chg > -EBB_THRESHOLD:
            continue
        code = str(r.get("code") or "")
        if not code:
            continue
        decliners.append({"code": code, "name": str(r.get("name") or ""), "chg": round(chg, 2)})

    stocks = []
    for r in sorted(decliners, key=lambda x: x["chg"]):
        code, name, chg = r["code"], r["name"], r["chg"]
        dti = dt_map.get(code)
        is_dt = dti is not None or (not dt_map and _guess_limit_down(code, chg))
        hist = lookup.get(name)
        industry = str((dti or {}).get("hybk") or "")
        theme = primary = ""
        prev = prev_date = ""
        if hist:
            theme = hist["theme"] or hist["primaryTheme"]
            primary = hist["primaryTheme"] or hist["theme"]
            prev_date = hist["date"]
            prev = "%s·%d板" % (hist["date"][5:], hist["lv"])
        if (not theme or not industry) and not _is_st(name):
            prof = eastmoney_profile(code)
            if not industry:
                industry = prof["industry"]
            if not theme and prof["concepts"]:
                theme = "+".join(prof["concepts"])
                primary = prof["concepts"][0]
        if not theme:
            theme = industry or "未标注"
        if not primary:
            primary = theme
        stocks.append({
            "name": name, "code": code, "chg": chg,
            "limitDown": 1 if is_dt else 0,
            "days": int((dti or {}).get("days") or 0) if dti else 0,
            "industry": industry,
            "theme": theme, "primaryTheme": primary,
            "prev": prev, "prevDate": prev_date,
            "st": 1 if _is_st(name) else 0,
        })
    return {
        "date": day,
        "threshold": int(EBB_THRESHOLD),
        "total": len(stocks),
        "limitDown": sum(1 for x in stocks if x["limitDown"]),
        "st": sum(1 for x in stocks if x["st"]),
        "stocks": stocks,
    }


def _limit_pct(code):
    """按代码段返回涨停幅度，用于识别曾涨停/封住。"""
    if code.startswith(("43", "83", "87", "92")):
        return 0.30   # 北交所 30%
    if code.startswith(("300", "301", "688", "689")):
        return 0.20   # 创业板 / 科创板 20%
    return 0.10       # 主板 10%（ST 5% 另判）


def sina_all_stocks():
    """分页拉取新浪全市场 A 股实时快照（收盘后为准确值）。"""
    base = ("https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/"
            "Market_Center.getHQNodeData?page=%d&num=100&sort=changepercent&asc=0&node=hs_a")
    rows = []
    for page in range(1, 61):
        arr = None
        for attempt in range(3):
            try:
                raw = get_sina(base % page)
                arr = json.loads(raw)
                break
            except Exception:
                pass
        if arr is None:
            if rows:
                break  # 已拿到部分数据，跳过失败页继续
            raise RuntimeError("新浪全市场快照第%d页拉取失败（3次重试）" % page)
        if not arr:
            break
        rows.extend(arr)
        if len(arr) < 100:
            break
    return rows


def sina_turnover():
    """新浪三市实时指数行情，返回沪深北成交额合计（元）与大盘日期。"""
    txt = get_sina("https://hq.sinajs.cn/list=sh000001,sz399001,bj899050")
    total = 0.0
    for line in txt.strip().split("\n"):
        m = re.search(r'hq_str_\w+="([^"]+)"', line)
        if not m:
            continue
        f = m.group(1).split(",")
        try:
            total += float(f[9])  # 第10位为成交额（元）
        except (ValueError, IndexError):
            pass
    return total


def sina_market_data(day, old_history, rows=None):
    """用新浪全市场数据生成涨跌分布、封板率、成交额与较昨日变化。"""
    if rows is None:
        rows = sina_all_stocks()
    labels = ["涨停", "＞7%", "5～7%", "3～5%", "0～3%", "平盘",
              "0～-3%", "-3～-5%", "-5～-7%", "＜-7%", "跌停"]
    counter = dict((x, 0) for x in labels)
    touched = sealed = 0
    for r in rows:
        try:
            code = r["code"]
            change = float(r.get("changepercent") or 0)
            trade = float(r.get("trade") or 0)
            high = float(r.get("high") or 0)
            prev = float(r.get("settlement") or 0)
        except (ValueError, TypeError, KeyError):
            continue
        # 涨跌分档
        if change >= 9.8:
            counter["涨停"] += 1
        elif change > 7:
            counter["＞7%"] += 1
        elif change >= 5:
            counter["5～7%"] += 1
        elif change >= 3:
            counter["3～5%"] += 1
        elif change > 0:
            counter["0～3%"] += 1
        elif change == 0:
            counter["平盘"] += 1
        elif change > -3:
            counter["0～-3%"] += 1
        elif change > -5:
            counter["-3～-5%"] += 1
        elif change > -7:
            counter["-5～-7%"] += 1
        elif change > -9.8:
            counter["＜-7%"] += 1
        else:
            counter["跌停"] += 1
        # 封板率：曾触及涨停价 / 收盘封住涨停价
        if prev > 0:
            lp = round(prev * (1 + _limit_pct(code)), 2)
            if high >= lp * 0.998:
                touched += 1
                if trade >= lp * 0.998:
                    sealed += 1
    bars = []
    for label in labels:
        tone = ("flat" if label == "平盘" else
                "limitUp" if label == "涨停" else
                "limitDown" if label == "跌停" else
                ("down" if "-" in label or "＜" in label else "up"))
        bars.append({"label": label, "value": counter[label], "tone": tone})
    seal_rate = ("%.1f%%" % (sealed / touched * 100)) if touched else "—"

    # 成交额：新浪三市收盘准确值；较昨日由前一交易日成交额计算
    cur_yuan = sina_turnover()
    turnover = ("%.2f万亿" % (cur_yuan / 1e12)) if cur_yuan else "—"
    prev_yuan = None
    for old in sorted(old_history, key=lambda x: x["meta"]["date"], reverse=True):
        if old["meta"]["date"] < day:
            m = re.search(r"([\d.]+)万亿", old.get("market", {}).get("turnover", ""))
            if m:
                prev_yuan = float(m.group(1)) * 1e12
            break
    if cur_yuan and prev_yuan:
        diff = round((cur_yuan - prev_yuan) / 1e8)
        turnover_delta = "较昨日 %s%d亿" % ("+" if diff >= 0 else "-", abs(diff))
    else:
        turnover_delta = "—"
    return bars, seal_rate, turnover, turnover_delta


def promotion_from_history(tiers, old_history):
    """由今/昨两日连板梯队推导晋级率，替代打板客晋级数据。"""
    prev = None
    for old in sorted(old_history, key=lambda x: x["meta"]["date"], reverse=True):
        if old["meta"]["date"] < tiers["_date"]:
            prev = old
            break
    if not prev:
        return []
    cur_count = dict((t["level"], len(t["stocks"])) for t in tiers["tiers"])
    prev_count = dict((t["level"], len(t["stocks"])) for t in prev["tiers"])
    out = []
    for lv in range(1, 9):
        base = prev_count.get(lv, 0)
        if not base:
            continue
        advanced = cur_count.get(lv + 1, 0)
        out.append({
            "label": "%d进%d" % (lv, lv + 1),
            "sample": "%d/%d" % (advanced, base),
            "rate": "%.1f%%" % (advanced / base * 100)
        })
    return out


def tencent_indices(day):
    indices = []
    for code, name in INDEX_NAMES.items():
        closes = []
        close = None
        if code == "bj899050":
            # 北证50：新浪30日历史K线；15:31 抓数时当日K线常未生成，用实时行情兜底
            rows = []
            try:
                raw = json.loads(get_text(SINA_KLINE.format(code=code)))
                rows = raw if isinstance(raw, list) else []
            except Exception:
                pass
            idx = next((i for i, r in enumerate(rows) if r.get("day") == day), None)
            if idx is not None:
                close = float(rows[idx]["close"])
                upto = [r for r in rows[:idx + 1] if float(r.get("day", "")[:4] or 0) <= int(day[:4])]
                closes = [float(r["close"]) for r in upto[-20:]]
            else:
                # 兜底：新浪实时指数，f[3]=当前点位，f[2]=昨收
                try:
                    txt = get_sina("https://hq.sinajs.cn/list=" + code)
                    m = re.search(r'hq_str_\w+="([^"]+)"', txt)
                    if m:
                        f = m.group(1).split(",")
                        close = float(f[3])
                        prev = float(f[2])
                        hist = [float(r["close"]) for r in rows
                                if r.get("day", "") < day and float(r.get("day", "")[:4] or 0) <= int(day[:4])]
                        closes = (hist[-19:] if hist else [prev]) + [close]
                        if not prev:
                            close = None
                except Exception:
                    close = None
        else:
            # 腾讯日K做主源；接口抖动时重试，仍失败则用新浪日K兜底，避免指数被静默丢弃（曾导致首页只剩4个指数）
            rows = []
            for attempt in range(3):
                try:
                    data = get_json(TENCENT_KLINE.format(code=code, date=day)).get("data") or {}
                    rows = (data.get(code) or {}).get("day") or []
                    if rows:
                        break
                except Exception:
                    pass
            idx = next((i for i, row in enumerate(rows) if row[0] == day), None)
            if idx is None:
                # 新浪日K兜底：day/close 字段，取到当日及前19日
                try:
                    raw = json.loads(get_text(SINA_KLINE.format(code=code)))
                    srows = raw if isinstance(raw, list) else []
                    sidx = next((i for i, r in enumerate(srows) if r.get("day") == day), None)
                    if sidx is not None:
                        close = float(srows[sidx]["close"])
                        closes = [float(r["close"]) for r in srows[max(0, sidx - 19):sidx + 1]]
                except Exception:
                    pass
            else:
                close = float(rows[idx][2])
                closes = [float(row[2]) for row in rows[max(0, idx - 19):idx + 1]]
        if close is None or len(closes) < 2:
            continue
        prev = closes[-2]
        change = (close - prev) / prev * 100 if prev else 0
        lo, hi = min(closes), max(closes)
        span = hi - lo or 1
        spark = " ".join(
            "%.1f,%.1f" % (i / (len(closes) - 1) * 100, 28 - (v - lo) / span * 24)
            for i, v in enumerate(closes)
        )
        indices.append({
            "name": name, "value": "%.2f" % close,
            "change": "%+.2f%%" % change,
            "tone": "up" if change >= 0 else "down",
            "spark": spark
        })
    return indices


def build_day(day, old_history):
    compact = day.replace("-", "")
    em = eastmoney_pool(compact)
    ths = ths_pool(compact)
    # 新浪全市场快照复用：市值映射 + 涨跌分布（避免重复拉取）
    sina_rows = sina_all_stocks()
    bars, seal_rate, turnover, turnover_delta = sina_market_data(day, old_history, sina_rows)
    indices = tencent_indices(day)

    groups = collections.defaultdict(list)
    for item in em:
        groups[item.get("lbc") or 1].append(item)

    tiers = []
    for level in sorted(groups.keys(), reverse=True):
        stocks = []
        for item in sorted(groups[level], key=lambda x: x.get("fbt", 0)):
            info = ths.get(item.get("c"), {}) or {}
            stamp = info.get("first_limit_up_time")
            limit_time = ""
            if stamp:
                limit_time = datetime.datetime.fromtimestamp(
                    int(stamp), datetime.timezone(datetime.timedelta(hours=8))
                ).strftime("%H:%M:%S")
            name = item.get("n", "")
            theme = info.get("reason_type") or (item.get("hybk") or "未标注")
            theme = XUANXUE.get(day, {}).get(name, theme)
            stocks.append({
                "name": name,
                "code": item.get("c", ""),
                "tag": ("%d连板" % level) if level > 1 else "首板",
                "theme": theme,
                "primaryTheme": primary_theme(theme),
                "note": info.get("high_days") or "首板",
                "boardType": info.get("limit_up_type") or "换手板",
                "limitTime": limit_time
            })
        tiers.append({
            "level": level,
            "label": ("%d 连板" % level) if level > 1 else "首板",
            "caption": CAPTIONS.get(level, "连板梯队"),
            "stocks": stocks
        })

    # 晋级率由今/昨两日梯队推导（新浪全市场数据无法直接给出）
    promotion = promotion_from_history({"_date": day, "tiers": tiers}, old_history)

    up = sum(b["value"] for b in bars if b["tone"] in ("limitUp", "up"))
    down = sum(b["value"] for b in bars if b["tone"] in ("limitDown", "down"))
    total = up + down + sum(b["value"] for b in bars if b["tone"] == "flat")
    limit_down = next((b["value"] for b in bars if b["label"] == "跌停"), 0)
    connected = sum(len(t["stocks"]) for t in tiers if t["level"] > 1)

    # ── 主线五步法所需三项增量数据 ──
    cap_map = cap_map_from_sina(sina_rows)
    vets = veteran_pool(old_history, day)
    news = fetch_news(day)
    # 当日涨停票名单（含代码与题材），用于老龙异动与中军命中
    today_codes = {}
    for tier_item in tiers:
        for stock in tier_item["stocks"]:
            today_codes[stock["code"]] = stock
    # 中军：当日涨停且总市值≥100亿
    zhongjun = []
    for code, stock in today_codes.items():
        cap = cap_map.get(code)
        if cap and cap["isZhongjun"]:
            zhongjun.append({
                "name": stock["name"], "code": code,
                "cap": cap["total"], "theme": stock.get("primaryTheme", "")
            })
    zhongjun.sort(key=lambda x: -x["cap"])
    # 老龙异动：历史≥3板老龙今日重新涨停
    veteran_moves = []
    vet_by_code = dict((v["code"], v) for v in vets)
    for code, stock in today_codes.items():
        if code in vet_by_code:
            v = vet_by_code[code]
            veteran_moves.append({
                "name": v["name"], "code": code, "maxLv": v["maxLv"],
                "lastSeen": v["lastSeen"], "theme": stock.get("primaryTheme", "")
            })
    news_by_theme = match_news_to_themes(news, tiers)
    ebb = ebb_pool(day, sina_rows, old_history)
    enrich = {
        "zhongjun": zhongjun,
        "veteranMoves": veteran_moves,
        "veteranPool": vets[:20],
        "news": news[:30],
        "newsByTheme": news_by_theme,
        "capCount": len(cap_map)
    }

    sources = SOURCES
    return {
        "enrich": enrich,
        "meta": {
            "date": day, "title": "涨停梯队",
            "weekday": "周" + "一二三四五六日"[datetime.date.fromisoformat(day).weekday()],
            "sourceLabel": "腾讯新闻 · 财联社", "reference": "短线资讯 · 涨停梯队"
        },
        "stats": [
            {"key": "limitUp", "label": "涨停家数", "value": str(len(em)), "unit": "只", "tone": "up"},
            {"key": "limitDown", "label": "跌停家数", "value": str(limit_down), "unit": "只", "tone": "down"},
            {"key": "connected", "label": "连板股", "value": str(connected), "unit": "只", "tone": "neutral"},
            {"key": "sealRate", "label": "封板率", "value": seal_rate.replace("%", ""), "unit": "%", "tone": "neutral"}
        ],
        "market": {
            "turnover": turnover, "turnoverDelta": turnover_delta,
            "upRatio": ("约%d%%" % round(up / total * 100)) if total else "—",
            "indices": indices,
            "breadth": {"bars": bars, "up": up, "down": down}
        },
        "promotion": promotion,
        "ebb": ebb,
        "tiers": tiers,
        "sources": sources
    }


HEADER = """/* 涨停天梯数据：由 update_archive.py 生成，所有归档均保存在本项目中。 */
function idx(name, value, change, tone, spark) {
  return { name: name, value: value, change: change, tone: tone, spark: spark };
}
function st(name, code, tag, theme, note, boardType, limitTime, primaryTheme) {
  return { name: name, code: code, tag: tag, theme: theme, note: note, boardType: boardType, limitTime: limitTime, primaryTheme: primaryTheme };
}
function tier(level, label, caption, stocks) {
  return { level: level, label: label, caption: caption, stocks: stocks };
}

"""


def js(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def write_data(history):
    parts = [HEADER, "var COMMON_SOURCES = " + js(SOURCES) + ";\n\n", "var HISTORY = [\n"]
    for i, day in enumerate(history):
        parts.append("  {\n")
        parts.append("    meta: " + js(day["meta"]) + ",\n")
        parts.append("    enrich: " + js(day.get("enrich", {})) + ",\n")
        parts.append("    stats: " + js(day["stats"]) + ",\n")
        parts.append("    market: " + js(day["market"]) + ",\n")
        parts.append("    promotion: " + js(day.get("promotion", [])) + ",\n")
        if day.get("ebb"):
            parts.append("    ebb: " + js(day["ebb"]) + ",\n")
        parts.append("    tiers: [\n")
        for j, tier_item in enumerate(day["tiers"]):
            parts.append("      tier(%s, %s, %s, [\n" % (
                js(tier_item["level"]), js(tier_item["label"]), js(tier_item["caption"])
            ))
            for k, stock in enumerate(tier_item["stocks"]):
                comma = "," if k < len(tier_item["stocks"]) - 1 else ""
                parts.append("        st(%s, %s, %s, %s, %s, %s, %s, %s)%s\n" % (
                    js(stock.get("name", "")), js(stock.get("code", "")), js(stock.get("tag", "")),
                    js(stock.get("theme", "")), js(stock.get("note", "")),
                    js(stock.get("boardType", "换手板")), js(stock.get("limitTime", "")),
                    js(stock.get("primaryTheme", "未标注")), comma
                ))
            parts.append("      ])" + ("," if j < len(day["tiers"]) - 1 else "") + "\n")
        parts.append("    ],\n")
        parts.append("    sources: COMMON_SOURCES\n")
        parts.append("  }" + ("," if i < len(history) - 1 else "") + "\n")
    parts.append("];\n\nwindow.LADDER_HISTORY = HISTORY;\nwindow.LADDER_DATA = HISTORY[HISTORY.length - 1];\n")
    with open(DATA_FILE, "wb") as fh:
        fh.write(b"\xef\xbb\xbf" + "".join(parts).encode("utf-8"))


def main():
    day = sys.argv[1] if len(sys.argv) > 1 else datetime.date.today().isoformat()
    datetime.date.fromisoformat(day)
    history = load_history()
    new_day = build_day(day, history)
    # 空归档保护：抓不到涨停票说明数据源全挂，绝不写入空报告覆盖历史
    total = sum(len(t["stocks"]) for t in new_day["tiers"])
    if total == 0:
        raise RuntimeError("当日(%s)抓取到0只涨停票，疑似数据源全挂，拒绝写入空归档" % day)
    # 指数缺失保护：首页固定6个指数，少于6个说明抓数有遗漏
    idxs = (new_day.get("market") or {}).get("indices") or []
    if len(idxs) < 6:
        raise RuntimeError("当日(%s)只抓到%d个指数（应6个），拒绝写入残缺归档" % (day, len(idxs)))
    history = [h for h in history if h["meta"]["date"] != day]
    history.append(new_day)
    history.sort(key=lambda h: h["meta"]["date"])
    write_data(history)
    # 轻量通知标记：App 启动时读取，发现日期变化即弹本地通知
    notice = {
        "date": new_day["meta"]["date"],
        "count": sum(len(t["stocks"]) for t in new_day["tiers"]),
        "ts": int(time.time())
    }
    with open(NOTICE_FILE, "w", encoding="utf-8") as fh:
        json.dump(notice, fh, ensure_ascii=False)
    print("已归档 %s：%d 只，%d 个梯队，写入 %s；通知标记 %s" % (
        day,
        sum(len(t["stocks"]) for t in new_day["tiers"]),
        len(new_day["tiers"]),
        DATA_FILE,
        NOTICE_FILE
    ))


if __name__ == "__main__":
    main()
