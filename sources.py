"""外の公開データを取ってくる係。推測の数字は作らず、取れなかったものは「取れなかった」と返す。

- Googleサジェスト … 掛け合わせワード
- Googleトレンド   … 検索の増減（最大=100の相対値）・県別・関連ワード・急上昇
- Tranco           … 世界のサイト規模の順位（訪問者数ではない）
- 各サイトの公開ページ … タイトル・訴求・CTA・計測タグ・サイトマップ
"""
import csv
import gzip
import io
import ipaddress
import json
import re
import socket
import threading
import time
import xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import unquote, urljoin, urlparse
from urllib.robotparser import RobotFileParser

import requests
from bs4 import BeautifulSoup

import db

BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36"
BOT = "Mozilla/5.0 (compatible; SiteResearch/1.0)"


class SourceError(Exception):
    """画面にそのまま出してよい日本語のエラー"""


class Unreachable(SourceError):
    """サイトにつながらない"""


# ---------- 掛け合わせワード ----------
INTENTS = [
    ("お金・補助", r"価格|料金|費用|値段|相場|安い|格安|無料|補助|助成|ローン|年収|給料|見積|いくら|節約"),
    ("比較・評判", r"比較|おすすめ|オススメ|ランキング|口コミ|評判|レビュー|違い|どっち|人気|最強|知恵袋|メリット|デメリット|失敗|後悔"),
    ("購入・申込", r"購入|通販|予約|申し?込|申請|販売|店舗|激安|セール|レンタル|リース|中古|資料請求|求人|募集"),
    ("場所", r"近く|東京|大阪|名古屋|福岡|札幌|横浜|京都|神戸|仙台|広島|埼玉|千葉|神奈川|愛知|兵庫|北海道|沖縄|駅|県|市$"),
    ("知りたい・やり方", r"とは|意味|方法|やり方|仕組み|使い方|作り方|英語|種類|いつ|なぜ|計算|寿命|効果|原因|レシピ|仕方|選び方"),
]


def intent(word):
    for name, pat in INTENTS:
        if re.search(pat, word):
            return name
    return "その他"


def _suggest(q):
    r = requests.get("https://suggestqueries.google.com/complete/search",
                     params={"client": "firefox", "hl": "ja", "gl": "jp", "ie": "utf8", "oe": "utf8", "q": q},
                     headers={"User-Agent": BROWSER}, timeout=10)
    if r.status_code != 200:
        raise SourceError("Googleの検索候補が取れませんでした。少し時間をおいてください")
    return [re.sub(r"\s+", " ", s).strip() for s in json.loads(r.content.decode("utf-8"))[1]]


def crosswords(kw):
    return db.cached(f"cross2:{kw}", 72, lambda: _crosswords(kw))


def _crosswords(kw):
    seeds = [kw + " "] + [f"{kw} {c}" for c in "あかさたなはまやらわ"]
    with ThreadPoolExecutor(4) as ex:
        lists = list(ex.map(_suggest, seeds))
    order, seen = [], {}
    n = len(kw.split())
    for li, words in enumerate(lists):
        for pos, w in enumerate(words):
            if not w.lower().startswith(kw.lower() + " "):
                continue
            tail = " ".join(w.split()[n:])
            if tail and tail not in seen:
                seen[tail] = True
                order.append({"word": tail, "query": w, "top": li == 0, "intent": intent(tail)})
    # つながり図：よく出る候補10語について、さらに次の候補を取る
    heads = []
    for o in order:
        h = o["word"].split()[0]
        if h not in heads:
            heads.append(h)
        if len(heads) == 10:
            break
    with ThreadPoolExecutor(4) as ex:
        subs = list(ex.map(lambda h: _suggest(f"{kw} {h} "), heads))
    tree = []
    for h, words in zip(heads, subs):
        kids = []
        for w in words:
            if w.lower().startswith(f"{kw} {h} ".lower()):
                t = w[len(f"{kw} {h} "):]
                if t not in kids:
                    kids.append(t)
        tree.append({"word": h, "children": kids[:4]})
        for t in kids:
            tail = f"{h} {t}"
            if tail not in seen:
                seen[tail] = True
                order.append({"word": tail, "query": f"{kw} {tail}", "top": False, "intent": intent(tail)})
    return {"keyword": kw, "words": order, "tree": tree}


# ---------- Googleトレンド ----------
_tr_lock = threading.Lock()
_tr = {"s": None, "last": 0.0}


def _tr_get(url, params):
    """間隔をあけて1本ずつ取る（混み合うと断られるため）"""
    with _tr_lock:
        for attempt in range(3):
            if _tr["s"] is None:
                _tr["s"] = requests.Session()
                _tr["s"].headers["User-Agent"] = BROWSER
                _tr["s"].get("https://trends.google.com/?geo=JP", timeout=15)
            time.sleep(max(0, 0.7 - (time.time() - _tr["last"])))
            r = _tr["s"].get(url, params=params, timeout=20)
            _tr["last"] = time.time()
            if r.status_code == 200:
                return json.loads(r.text[r.text.index("\n") + 1:] if r.text.startswith(")]}'") else r.text)
            if r.status_code == 429 and attempt < 2:
                _tr["s"] = None
                time.sleep(2 + attempt * 3)
                continue
            break
    if r.status_code == 429:
        raise SourceError("Googleトレンドが混み合っていて取れませんでした。数分おいてもう一度お試しください")
    raise SourceError(f"Googleトレンドから取れませんでした（{r.status_code}）")


PERIODS = {"3m": "today 3-m", "12m": "today 12-m", "5y": "today 5-y"}
_KIND = {"TIMESERIES": "multiline", "GEO_MAP": "comparedgeo", "RELATED_QUERIES": "relatedsearches"}


def _explore(kws, period, cat, want):
    req = {"comparisonItem": [{"keyword": k, "geo": "JP", "time": PERIODS[period]} for k in kws],
           "category": cat, "property": ""}
    ws = _tr_get("https://trends.google.com/trends/api/explore", {"hl": "ja", "tz": "-540", "req": json.dumps(req)})["widgets"]
    out = {}
    for w in ws:
        base = re.sub(r"_\d+$", "", w["id"])
        if base in want and base in _KIND and w.get("token"):
            out[w["id"]] = _tr_get("https://trends.google.com/trends/api/widgetdata/" + _KIND[base],
                                   {"hl": "ja", "tz": "-540", "req": json.dumps(w["request"]), "token": w["token"]})["default"]
    return out


def _related(d):
    r = {"top": [], "rising": []}
    for name, lst in zip(("top", "rising"), d.get("rankedList", [])):
        r[name] = [{"query": x["query"], "value": x["value"], "label": x["formattedValue"]} for x in lst.get("rankedKeyword", [])]
    return r


def trends(kws, period="12m"):
    """最大5語の比較。値は「選んだ語・期間の中の最大=100」の相対値。"""
    return db.cached(f"tr2:{period}:{json.dumps(kws, ensure_ascii=False)}", 24, lambda: _trends(kws, period))


def _trends(kws, period):
    d = _explore(kws, period, 0, _KIND)
    many = len(kws) > 1
    line = [{"date": time.strftime("%Y-%m-%d", time.gmtime(int(p["time"]) + 32400)), "values": p["value"],
             "partial": bool(p.get("isPartial"))} for p in d.get("TIMESERIES", {}).get("timelineData", [])]
    geo, rel = [], []
    for i in range(len(kws)):
        g = d.get(f"GEO_MAP_{i}" if many else "GEO_MAP", {})
        geo.append({x["geoCode"][3:]: x["value"][0] for x in g.get("geoMapData", []) if x.get("hasData", [False])[0]})
        rel.append(_related(d.get(f"RELATED_QUERIES_{i}" if many else "RELATED_QUERIES", {})))
    return {"keywords": kws, "period": period, "line": line, "geo": geo, "related": rel}


def brand_interest(names):
    """指名検索の強さ。5語までしか比べられないので、6社以上は基準の1社を挟んでつなぐ。"""
    names = list(dict.fromkeys(names))

    def run():
        means, anchor, rest = {}, None, names[:]
        while rest:
            take = rest[: 4 if anchor else 5]
            rest = rest[len(take):]
            batch = ([anchor] if anchor else []) + take
            tl = _explore(batch, "12m", 0, {"TIMESERIES"}).get("TIMESERIES", {}).get("timelineData", [])
            avg = [sum(p["value"][i] for p in tl) / len(tl) if tl else 0 for i in range(len(batch))]
            scale = (means[anchor] / avg[0] if avg[0] else 0) if anchor else 1
            for n, a in zip(batch, avg):
                means.setdefault(n, a * scale)
            anchor = anchor or (max(means, key=means.get) if any(means.values()) else None)
        top = max(means.values() or [0])
        return {"values": {k: round(v / top * 100, 1) if top else 0 for k, v in means.items()}}
    return db.cached("brand:" + json.dumps(names, ensure_ascii=False), 72, run)


CATEGORIES = [("44", "美容・フィットネス"), ("45", "健康"), ("7", "金融"), ("29", "不動産"), ("11", "住まい・庭"),
              ("47", "自動車"), ("67", "旅行"), ("71", "食品・飲料"), ("18", "ショッピング"), ("958", "仕事・教育"),
              ("12", "ビジネス・産業"), ("5", "コンピュータ・電化製品"), ("3", "エンタメ"), ("20", "スポーツ")]


def category_rising(cat):
    def run():
        d = _explore([""], "3m", int(cat), {"RELATED_QUERIES"})
        return _related(d.get("RELATED_QUERIES", {}))
    return db.cached(f"cat:{cat}", 24, run)


def daily():
    def run():
        r = requests.get("https://trends.google.com/trending/rss?geo=JP", headers={"User-Agent": BROWSER}, timeout=15)
        if r.status_code != 200:
            raise SourceError("今日の急上昇が取れませんでした")
        ns = "{https://trends.google.com/trending/rss}"
        items = []
        for it in ET.fromstring(r.content).iter("item"):
            n = it.find(ns + "news_item")
            items.append({"word": it.findtext("title"), "traffic": it.findtext(ns + "approx_traffic") or "",
                          "news": n.findtext(ns + "news_item_title") if n is not None else "",
                          "url": n.findtext(ns + "news_item_url") if n is not None else "",
                          "source": n.findtext(ns + "news_item_source") if n is not None else ""})
        return {"items": items, "at": db.now()}
    return db.cached("daily", 1, run)


# ---------- サイトの公開ページ ----------
def clean_domain(s):
    s = (s or "").strip()
    if not re.match(r"https?://", s, re.I):
        s = "https://" + s
    p = urlparse(s)
    host = (p.hostname or "").lower()
    if "." not in host or not re.match(r"^[a-z0-9.\-]+$", host):
        raise SourceError(f"URLの形を確認してください：{s[:80]}")
    return host, s


def _public(host):
    """社内の機器やこのMac自身には取りに行かない"""
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError:
        raise Unreachable(f"{host} が見つかりません。URLを確認してください")
    if not all(ipaddress.ip_address(i[4][0].split("%")[0]).is_global for i in infos):
        raise SourceError("社内ネットワークのアドレスは調べられません")


def fetch(url, limit=3_000_000, timeout=12):
    for _ in range(6):
        p = urlparse(url)
        if p.scheme not in ("http", "https") or not p.hostname or p.port not in (None, 80, 443):
            raise SourceError("http / https のURLだけ調べられます")
        _public(p.hostname)
        try:
            r = requests.get(url, headers={"User-Agent": BOT, "Accept-Language": "ja"}, timeout=timeout,
                             allow_redirects=False, stream=True)
        except requests.RequestException:
            raise Unreachable(f"{p.hostname} につながりませんでした")
        if r.is_redirect:
            url = urljoin(url, r.headers["Location"])
            r.close()
            continue
        body, end = b"", time.time() + 25
        try:
            for chunk in r.iter_content(65536):
                body += chunk
                if len(body) > limit or time.time() > end:
                    break
        except requests.RequestException:
            pass
        r.close()
        return r.status_code, url, body, r.headers.get("Content-Type", "")
    raise SourceError("転送が多すぎて開けませんでした")


def tranco(domain):
    def run():
        time.sleep(0.6)
        d = domain[4:] if domain.startswith("www.") else domain
        r = requests.get(f"https://tranco-list.eu/api/ranks/domain/{d}", timeout=20)
        if r.status_code != 200:
            raise SourceError("サイト規模の順位が取れませんでした")
        ranks = sorted(r.json().get("ranks", []), key=lambda x: x["date"])
        return {"rank": ranks[-1]["rank"] if ranks else None, "history": ranks}
    with _rank_lock:
        return db.cached(f"rank:{domain}", 24, run)


_rank_lock = threading.Lock()

TAGS = [
    ("Google タグマネージャー", r"googletagmanager\.com/gtm\.js|GTM-[A-Z0-9]{5,}"),
    ("Google アナリティクス4", r"\bG-[A-Z0-9]{8,12}\b"),
    ("Google 広告", r"\bAW-\d{8,}|googleadservices\.com/pagead/conversion"),
    ("Meta 広告（Facebook/Instagram）", r"connect\.facebook\.net|fbq\("),
    ("Yahoo!広告", r"s\.yimg\.jp/images/listing|yahoo_conversion|b\d+\.yahoo\.co\.jp|ytag\.js"),
    ("LINE 広告", r"d\.line-scdn\.net/n/line_tag|_lt\("),
    ("TikTok 広告", r"analytics\.tiktok\.com"),
    ("X 広告", r"static\.ads-twitter\.com"),
    ("Microsoft 広告", r"bat\.bing\.com"),
    ("Criteo", r"\.criteo\.(net|com)"),
    ("Microsoft Clarity", r"clarity\.ms"),
    ("Hotjar", r"hotjar\.com"),
    ("KARTE", r"karte\.io"),
    ("HubSpot", r"js\.hs-scripts\.com|hsforms"),
]
CTA = re.compile(r"無料|資料請求|問い?合わ?せ|予約|申し?込|見積|相談|診断|購入|カート|会員登録|ダウンロード|体験|シミュレーション|エントリー|応募")
CLAIM = re.compile(r"No\.?\s?1|ナンバーワン|第1位|[0-9０-９][0-9０-９,，.]*\s?(?:万|億)?\s?(?:%|％|円|社|件|人|名|店舗|年|棟|万人|台|冊|ヶ月|か月|日|分|秒)(?:以上|突破|超|保証|OFF|オフ|引き|から|〜)?")
STOP = set("こちら ページ サイト ホーム メニュー トップ 一覧 詳細 情報 記事 会社 株式会社 利用規約 プライバシーポリシー 個人情報 ログイン 検索 お知らせ ニュース "
           "サービス コンテンツ 以下 場合 方法 可能 対応 確認 掲載 Copyright もっと もっと見る 詳しく 日本 運営会社 閉じる 次へ 前へ 必要 ご利用 お客様".split())


BLOCK = ["p", "li", "h1", "h2", "h3", "h4", "h5", "dt", "dd", "td", "th", "div", "section", "figcaption"]


def _claims(parts):
    """数字の入った訴求を、文の区切りで切り出す"""
    out, seen = [], set()
    for part in parts:
        for s in re.split(r"(?<=[。！!？?])|[｜|\n]", re.sub(r"\s+", " ", part or "")):
            s = s.strip()
            m = CLAIM.search(s)
            # 日付・著作権表示・検索条件の選択肢（◯万円以下 など）は訴求ではない
            if not m or not 6 <= len(s) <= 70 or re.search(r"(19|20)\d\d\s?年|©|月\d+日|営業時間|Copyright|^[\d,.]+\s?(万円|分|年|m²)?(以上|以下|以内)$", s):
                continue
            key = re.sub(r"\W", "", s)[:14]
            if key in seen or any(m.group() in c for c in out):
                continue
            seen.add(key)
            out.append(s)
            if len(out) == 12:
                return out
    return out


def read_html(url, body, ctype=""):
    soup = BeautifulSoup(body, "html.parser", from_encoding=(re.search(r"charset=([\w\-]+)", ctype) or [None, None])[1])
    raw = str(soup)
    meta = lambda **k: ((soup.find("meta", attrs=k) or {}).get("content") or "").strip()
    title = soup.title.get_text(" ", strip=True) if soup.title else ""
    links = [(a.get_text(" ", strip=True) or (a.img.get("alt", "") if a.img else ""), urljoin(url, a["href"]))
             for a in soup.find_all("a", href=True)]
    buttons = [b.get_text(" ", strip=True) or b.get("value", "") for b in soup.find_all(["button", "input"])
               if b.name == "button" or b.get("type") == "submit"]
    ctas = [t for t, _ in Counter(re.sub(r"\s+", " ", t).strip() for t in [l[0] for l in links] + buttons
                                  if t and len(t) <= 30 and CTA.search(t)).most_common(12)]
    forms = len([f for f in soup.find_all("form") if len(f.find_all(["input", "select", "textarea"])) >= 3])
    hs = lambda tag, n: list(dict.fromkeys(h.get_text(" ", strip=True)[:90] for h in soup.find_all(tag) if h.get_text(strip=True)))[:n]
    h1, h2 = hs("h1", 3), hs("h2", 14)
    if not h1:
        h1 = [i["alt"][:90] for h in soup.find_all("h1") for i in h.find_all("img", alt=True) if i["alt"]][:2]
    og_title, desc = meta(property="og:title"), meta(name="description") or meta(property="og:description")
    alts = " ".join(i["alt"] for i in soup.find_all("img", alt=True)[:80])
    for x in soup(["script", "style", "noscript", "template"]):
        x.decompose()
    text = re.sub(r"\s+", " ", soup.get_text(" ", strip=True))
    blocks = [e.get_text("", strip=True) for e in soup.find_all(BLOCK) if not e.find(BLOCK)][:1500]
    claims = _claims([title, desc] + blocks)
    words = Counter(w for w in re.findall(r"[ァ-ヶー]{3,}|[一-龠]{2,6}", f"{title} {desc} {text[:40000]} {alts}") if w not in STOP)
    social = {}
    for name, pat in [("Instagram", "instagram.com"), ("X", r"(?:^|//|\.)(?:x|twitter).com"), ("Facebook", "facebook.com"), ("YouTube", "youtube.com"),
                      ("LINE", r"line\.me|lin\.ee"), ("TikTok", "tiktok.com"), ("note", "note.com")]:
        for _, h in links:
            if re.search(pat, h) and not re.search(r"share|intent|sharer", h):
                social[name] = h
                break
    return {"title": title, "og_title": og_title, "description": desc, "h1": h1, "h2": h2, "ctas": ctas, "forms": forms,
            "tel": next((h[4:] for _, h in links if h.startswith("tel:")), ""), "claims": claims,
            "words": [{"word": w, "count": c} for w, c in words.most_common(20)], "social": social,
            "text": text[:6000], "raw": raw, "links": [h for _, h in links]}


def _sitemap(host, robots_txt, base):
    todo = re.findall(r"(?im)^\s*sitemap:\s*(\S+)", robots_txt)[:5] or [urljoin(base, "/sitemap.xml")]
    pages, mods, seen, failed = set(), Counter(), set(), False
    end = time.time() + 25
    while todo and len(seen) < 8 and time.time() < end:
        u = todo.pop(0)
        if u in seen:
            continue
        seen.add(u)
        try:
            st, _, body, _ = fetch(u, 6_000_000, 10)
            if body[:2] == b"\x1f\x8b":
                body = gzip.GzipFile(fileobj=io.BytesIO(body)).read(20_000_000)
        except (SourceError, OSError, EOFError):
            failed = True
            continue
        if st != 200:
            continue
        x = body.decode("utf-8", "ignore")
        locs = [l.strip().replace("&amp;", "&") for l in re.findall(r"<loc>\s*(?:<!\[CDATA\[)?([^<\]]+)", x)]
        if "<sitemapindex" in x:
            todo += locs
        else:
            pages.update(locs)
            for m in re.findall(r"<lastmod>\s*(\d{4}-\d\d)", x):
                mods[m] += 1
    capped = bool(todo)
    dirs = Counter()
    for p in pages:
        seg = unquote(urlparse(p).path).strip("/").split("/")[0]
        dirs["/" + seg + "/" if seg else "/（トップ）"] += 1
    return {"count": len(pages), "capped": capped, "failed": failed, "dirs": [{"dir": d, "count": c} for d, c in dirs.most_common(12)],
            "updated": [{"month": m, "count": mods[m]} for m in sorted(mods)[-12:]]}


def site(url):
    host, full = clean_domain(url)
    path = urlparse(full).path or "/"

    def run():
        try:
            return _site(host, full)
        except Unreachable:
            if host.startswith("www.") or host.count(".") > 2:
                raise
            return _site(host, full.replace(host, "www." + host, 1))  # www付きでしか開けないサイト
    return db.cached(f"site4:{host}{path}", 72, run)


def _site(host, full):
    robots_txt, base = "", full
    try:
        st, _, body, _ = fetch(urljoin(full, "/robots.txt"), 300_000, 8)
        if st == 200 and b"<html" not in body[:500].lower():
            robots_txt = body.decode("utf-8", "ignore")
    except SourceError:
        pass
    rp = RobotFileParser()
    rp.parse(robots_txt.splitlines())
    if not rp.can_fetch(BOT, full):
        raise SourceError(f"{host} は自動での読み取りを断っているため、調べられません")
    st, final, body, ctype = fetch(full)
    if st >= 400:
        raise SourceError(f"{host} は自動での読み取りを受け付けていません（{st}）")
    d = read_html(final, body, ctype)
    # タグマネージャーの中身（公開スクリプト）も見て、広告タグを拾う
    hay = d.pop("raw")
    gtm = list(dict.fromkeys(re.findall(r"GTM-[A-Z0-9]{5,}", hay)))[:3]
    for g in gtm:
        try:
            hay += fetch(f"https://www.googletagmanager.com/gtm.js?id={g}", 3_000_000)[2].decode("utf-8", "ignore")
        except SourceError:
            pass
    d["tags"] = [n for n, pat in TAGS if re.search(pat, hay)]
    links = d.pop("links")
    if len(d["text"]) < 200:
        d["note"] = "文字がほとんど読めませんでした（画像中心か、表示に動きを使うサイトの可能性）。結果は参考程度にしてください"
    d["sitemap"] = _sitemap(host, robots_txt, final)
    if not d["sitemap"]["count"]:
        h = urlparse(final).hostname
        own = {l.split("#")[0] for l in links if urlparse(l).hostname == h}
        d["sitemap"]["home_links"] = len(own)
    try:
        d["rank"] = tranco(urlparse(final).hostname)
    except (SourceError, requests.RequestException, ValueError):
        d["rank"] = {"rank": None, "history": [], "failed": True}
    d.update(domain=host, url=final, at=db.now())
    return d


# ---------- キーワードプランナーのCSV ----------
def _num(s):
    s = (s or "").replace(",", "").replace("¥", "").replace("￥", "").strip()
    try:
        return float(s)
    except ValueError:
        return None


def parse_planner(raw):
    for enc in (["utf-16"] if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else ["utf-8-sig", "cp932"]):
        try:
            text = raw.decode(enc)
            break
        except UnicodeError:
            continue
    else:
        raise SourceError("ファイルの文字を読めませんでした。キーワードプランナーのCSVをそのまま選んでください")
    lines = text.splitlines()
    hi = next((i for i, l in enumerate(lines[:15]) if re.match(r'^"?(Keyword|キーワード)"?[\t,]', l)), None)
    if hi is None:
        raise SourceError("キーワードの列が見つかりません。キーワードプランナーの「キーワード候補をダウンロード」のCSVを選んでください")
    rows = list(csv.reader(lines[hi:], delimiter="\t" if "\t" in lines[hi] else ","))
    head = rows[0]

    def col(*pats):
        return next((i for i, h in enumerate(head) for p in pats if re.search(p, h, re.I)), None)
    c_avg = col(r"avg.*monthly", r"月間平均", r"平均.*検索")
    c_cmp = col(r"^competition$", r"^競合性$")
    c_lo, c_hi = col(r"bid.*low", r"入札単価.*低"), col(r"bid.*high", r"入札単価.*高")
    mon = {}
    en = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
    for i, h in enumerate(head):
        if not re.search(r"^search(es)?:|^検索", h, re.I) or i == c_avg:
            continue
        m = re.search(r"(20\d\d)\s?年\s?(\d+)", h) or re.search(r"(20\d\d)[-/](\d+)", h)
        e = re.search(r"([A-Za-z]{3})[a-z]*\.?\s+(20\d\d)", h)
        if m:
            mon[i] = f"{m[1]}-{int(m[2]):02d}"
        elif e and e[1].lower() in en:
            mon[i] = f"{e[2]}-{en[e[1].lower()]:02d}"
    if c_avg is None:
        raise SourceError("月間検索数の列が見つかりません。ダウンロードしたCSVをそのまま選んでください")
    get = lambda r, i: r[i] if i is not None and i < len(r) else ""
    out = []
    for r in rows[1:]:
        if not r or not r[0].strip() or _num(get(r, c_avg)) is None:
            continue
        out.append({"keyword": re.sub(r"\s+", " ", r[0]).strip().lower(), "avg": int(_num(get(r, c_avg))), "competition": get(r, c_cmp),
                    "bid_low": _num(get(r, c_lo)), "bid_high": _num(get(r, c_hi)),
                    "monthly": {m: int(_num(get(r, i))) for i, m in mon.items() if _num(get(r, i)) is not None}})
    if not out:
        raise SourceError("検索数の入った行がありませんでした（「100〜1000」のような幅の表示だと取り込めません）")
    return out


def volumes(kws):
    out = {}
    for k in kws:
        r = db.q1("SELECT * FROM volumes WHERE keyword=?", (re.sub(r"\s+", " ", k).strip().lower(),))
        if r:
            r["monthly"] = json.loads(r["monthly"])
            out[k] = r
    return out
