"""外部サービスとの接続。流入の推定（DataForSEO）と、自社・お客様サイトの実測（GA4・サーチコンソール、読み取り専用）。"""
import json
import re
import secrets
import time
from datetime import date, datetime, timedelta
from urllib.parse import quote, urlencode

import requests

import db
from sources import SourceError, clean_domain

SCOPES = ["https://www.googleapis.com/auth/analytics.readonly", "https://www.googleapis.com/auth/webmasters.readonly"]
DFS = "https://api.dataforseo.com/v3/dataforseo_labs/google/domain_rank_overview/live"
DAILY_LIMIT = 100
FREE_USD, ONE_USD = 1.0, 0.0122  # 新規登録で付く無料枠と、1サイトあたりの目安。無料枠だけで使う設定なら、超える前に止める


def get(key, default=None):
    r = db.q1("SELECT value FROM settings WHERE key=?", (key,))
    return json.loads(r["value"]) if r else default


def put(key, val):
    if val is None:
        db.ex("DELETE FROM settings WHERE key=?", (key,))
    else:
        db.ex("INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)", (key, json.dumps(val, ensure_ascii=False)))


# ---------- 競合の流入の推定 ----------
def bare(u):
    d = clean_domain(u)[0]
    return d[4:] if d.startswith("www.") else d


def set_dfs(login, password):
    login, password = (login or "").strip(), (password or "").strip()
    if not login or not password:
        raise SourceError("ログイン名とAPIパスワードを入れてください")
    put("dfs", {"login": login, "password": password})


def usage():
    used = get("dfs_usd") or 0
    return {"free": not get("dfs_paid"), "left": max(0, int((FREE_USD - used) / ONE_USD + 1e-9))}


def _dfs(domain):
    c = get("dfs")
    if not c:
        raise SourceError("流入の推定データがまだつながっていません。「設定・データ取込」で接続してください")
    r = requests.post(DFS, auth=(c["login"], c["password"]), timeout=40,
                      json=[{"target": domain, "location_code": 2392, "language_code": "ja"}])
    if r.status_code in (401, 403):
        raise SourceError("DataForSEOのログイン名かAPIパスワードが違います")
    if r.status_code == 402:
        raise SourceError("DataForSEOの残高が足りません")
    try:
        d = r.json()
        t = (d.get("tasks") or [{}])[0]
    except ValueError:
        raise SourceError("流入の推定データを取れませんでした")
    put("dfs_usd", round((get("dfs_usd") or 0) + float(d.get("cost") or ONE_USD), 5))  # 実際にかかった額を積み上げる
    code = t.get("status_code") or d.get("status_code")
    if code != 20000:
        raise SourceError("DataForSEOの残高が足りません" if code in (40200, 40210) else f"流入の推定データを取れませんでした（{code}）")
    items = ((t.get("result") or [{}])[0] or {}).get("items") or []
    m = (items[0].get("metrics") if items else None) or {}
    o, p = m.get("organic") or {}, m.get("paid") or {}
    n = lambda v: None if v is None else round(v)
    # データがないサイトは0ではなく「データなし」にする
    return {"found": bool(items), "organic": n(o.get("etv")), "organic_kw": o.get("count"), "paid": n(p.get("etv")), "paid_kw": p.get("count"),
            "paid_cost": n(p.get("estimated_paid_traffic_cost"))}


def fetch_traffic(urls):
    """ボタンを押したときだけ呼ぶ（費用がかかるため）。30日以内に取ったものは使い回す。"""
    out = []
    for d in dict.fromkeys(bare(u) for u in urls):
        row = db.q1("SELECT at FROM traffic_auto WHERE domain=?", (d,))
        if row and row["at"] > (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d %H:%M"):
            continue
        day = date.today().isoformat()
        used = get("dfs_used") or {}
        used = used.get("n", 0) if used.get("day") == day else 0
        if used >= DAILY_LIMIT:
            raise SourceError(f"今日の取得上限（{DAILY_LIMIT}サイト）に達しました。明日お試しください")
        u = usage()
        if u["free"] and u["left"] < 1:
            raise SourceError("無料枠を使い切ったため止めました。無料の調査ページで見た数字は、下の欄に記録できます")
        v = _dfs(d)
        put("dfs_used", {"day": day, "n": used + 1})
        db.ex("INSERT OR REPLACE INTO traffic_auto(domain,body,at) VALUES(?,?,?)", (d, json.dumps(v), db.now()))
        out.append(d)
    return out


def traffic(urls):
    out = []
    for d in dict.fromkeys(bare(u) for u in urls):
        a = db.q1("SELECT body,at FROM traffic_auto WHERE domain=?", (d,))
        out.append({"domain": d, "auto": dict(json.loads(a["body"]), at=a["at"]) if a else None,
                    "manual": db.q1("SELECT * FROM traffic_manual WHERE domain=?", (d,))})
    return out


def save_manual(p):
    d, src, month = bare(p.get("domain") or ""), (p.get("source") or "").strip()[:80], (p.get("month") or "").strip()
    vals = []
    for k in ("organic", "google", "meta", "meta_ads"):
        s = str(p.get(k) or "").replace(",", "").strip()
        if s and not re.fullmatch(r"\d{1,12}", s):
            raise SourceError("数は半角の整数で入れてください")
        vals.append(int(s) if s else None)
    if not src or not re.fullmatch(r"\d{4}-\d{2}", month):
        raise SourceError("数字の出所と、いつの数字かを入れてください")
    if all(v is None for v in vals):
        raise SourceError("数字を1つ以上入れてください")
    db.ex("INSERT OR REPLACE INTO traffic_manual(domain,source,month,organic,google,meta,meta_ads,at) VALUES(?,?,?,?,?,?,?,?)", (d, src, month, *vals, db.now()))


def traffic_material(url):
    t = traffic([url])[0]
    a, m, out = t["auto"], t["manual"], {}
    if a:
        out["外部データの推定_月間"] = {"自然検索からの流入": a["organic"], "Google検索広告からの流入": a["paid"], "自然検索で表示される語数": a["organic_kw"],
                               "検索広告で表示される語数": a["paid_kw"], "取得日": a["at"][:10], "出所": "DataForSEO（順位×検索数からの推定。実測ではない）"}
    if m:
        out["担当者の記録"] = {"自然検索からの流入": m["organic"], "Google広告からの流入": m["google"], "Meta広告からの流入": m["meta"],
                         "Meta広告の出稿本数": m["meta_ads"], "時点": m["month"], "出所": m["source"]}
    return out or "未取得"


# ---------- Google（GA4・サーチコンソール） ----------
def set_client(text):
    try:
        d = json.loads(text or "")
        c = d.get("web") or d.get("installed") or {}
    except (ValueError, AttributeError):
        c = {}
    if not str(c.get("client_id", "")).endswith(".apps.googleusercontent.com") or not c.get("client_secret"):
        raise SourceError("Google Cloudで作った「OAuthクライアント」のJSONファイルを選んでください")
    put("google_client", {"id": c["client_id"], "secret": c["client_secret"]})
    put("google_token", None)


_states = {}


def auth_url(redirect):
    c = get("google_client")
    if not c:
        raise SourceError("先にOAuthクライアントのJSONを登録してください")
    now = time.time()
    for k in [k for k, v in _states.items() if v[0] < now]:
        del _states[k]
    st = secrets.token_urlsafe(24)
    _states[st] = (now + 600, redirect)
    return "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
        "client_id": c["id"], "redirect_uri": redirect, "response_type": "code", "scope": " ".join(SCOPES),
        "access_type": "offline", "prompt": "consent select_account", "state": st})


def _token(data):
    c = get("google_client")
    if not c:
        raise SourceError("Googleがまだつながっていません")
    r = requests.post("https://oauth2.googleapis.com/token", timeout=20, data={"client_id": c["id"], "client_secret": c["secret"], **data})
    d = r.json() if r.content else {}
    if r.status_code != 200:
        if d.get("error") == "invalid_grant":
            put("google_token", None)
            raise SourceError("Googleの接続が切れました。管理者が「設定・データ取込」でつなぎ直してください")
        raise SourceError("Googleにつなげませんでした。クライアントの設定を確認してください")
    return d


def callback(code, state):
    s = _states.pop(state or "", None)
    if not s or s[0] < time.time() or not code:
        raise SourceError("接続の手続きが途中で切れました。もう一度お試しください")
    d = _token({"code": code, "grant_type": "authorization_code", "redirect_uri": s[1]})
    if not set(SCOPES) <= set((d.get("scope") or "").split()):
        raise SourceError("アナリティクスとサーチコンソールの両方にチェックを入れて許可してください")
    if not d.get("refresh_token"):
        raise SourceError("Googleから接続情報が届きませんでした。もう一度お試しください")
    put("google_token", {"refresh": d["refresh_token"], "access": d["access_token"], "exp": time.time() + d["expires_in"] - 90})
    db.ex("DELETE FROM cache WHERE key LIKE 'g:%'")


def _access():
    t = get("google_token")
    if not t:
        raise SourceError("Googleがまだつながっていません")
    if t["exp"] < time.time():
        d = _token({"grant_type": "refresh_token", "refresh_token": t["refresh"]})
        t.update(access=d["access_token"], exp=time.time() + d["expires_in"] - 90)
        put("google_token", t)
    return t["access"]


def disconnect():
    t = get("google_token")
    if t:
        try:
            requests.post("https://oauth2.googleapis.com/revoke", data={"token": t["refresh"]}, timeout=15)
        except requests.RequestException:
            pass
    put("google_token", None)
    db.ex("DELETE FROM cache WHERE key LIKE 'g:%'")


def _g(url, body=None, params=None):
    h = {"Authorization": "Bearer " + _access()}
    r = requests.post(url, json=body, headers=h, timeout=40) if body is not None else requests.get(url, params=params, headers=h, timeout=40)
    if r.status_code == 403:
        off = "SERVICE_DISABLED" in r.text or "has not been used" in r.text
        raise SourceError("Google Cloudで必要なAPIが有効になっていません（Analytics Admin / Analytics Data / Search Console）" if off else "このサイトを見る権限がありません")
    if r.status_code == 429:
        raise SourceError("Googleの利用回数の上限に達しました。少し時間をおいてください")
    if r.status_code != 200:
        raise SourceError(f"Googleからデータを取れませんでした（{r.status_code}）")
    return r.json()


def _all_props():
    def go():
        ga, tok = [], None
        while True:
            d = _g("https://analyticsadmin.googleapis.com/v1beta/accountSummaries", params={"pageSize": 200, **({"pageToken": tok} if tok else {})})
            for a in d.get("accountSummaries", []):
                ga += [{"id": p["property"].split("/")[1], "name": p.get("displayName", ""), "account": a.get("displayName", "")} for p in a.get("propertySummaries", [])]
            tok = d.get("nextPageToken")
            if not tok:
                break
        sc = _g("https://www.googleapis.com/webmasters/v3/sites").get("siteEntry", [])
        return {"ga": ga, "gsc": sorted(s["siteUrl"] for s in sc if s.get("permissionLevel") != "siteUnverifiedUser")}
    return db.cached("g:props", 6, go)


def props(admin):
    d, al = _all_props(), get("google_allowed") or {"ga": [], "gsc": []}
    if admin:
        return dict(d, allowed=al)
    return {"ga": [x for x in d["ga"] if x["id"] in al["ga"]], "gsc": [x for x in d["gsc"] if x in al["gsc"]]}


def check(p, admin):
    """見てよいサイトかを必ず確かめてから読む"""
    ga, sc = str(p.get("ga") or ""), str(p.get("gsc") or "")
    if not ga and not sc:
        raise SourceError("サイトを選んでください")
    d = props(admin)
    if (ga and ga not in [x["id"] for x in d["ga"]]) or (sc and sc not in d["gsc"]):
        raise SourceError("このサイトを見る権限がありません")
    return ga, sc


def _span(days, lag):
    e = date.today() - timedelta(days=lag)
    s = e - timedelta(days=days - 1)
    pe = s - timedelta(days=1)
    return [(s.isoformat(), e.isoformat()), ((pe - timedelta(days=days - 1)).isoformat(), pe.isoformat())]


def ga4(pid, days):
    def go():
        cur, prev = [{"startDate": a, "endDate": b} for a, b in _span(days, 1)]
        ms = [{"name": n} for n in ("sessions", "activeUsers", "keyEvents")]
        req = lambda dims, n, rng=None: {"dimensions": [{"name": x} for x in dims], "metrics": ms, "dateRanges": rng or [cur], "limit": n,
                                         "orderBys": [{"dimension": {"dimensionName": "date"}}] if dims == ["date"] else [{"metric": {"metricName": "sessions"}, "desc": True}]}
        d = _g(f"https://analyticsdata.googleapis.com/v1beta/properties/{int(pid)}:batchRunReports", {"requests": [
            {"metrics": ms, "dateRanges": [cur]}, {"metrics": ms, "dateRanges": [prev]}, req(["date"], 400), req(["sessionDefaultChannelGroup"], 20),
            req(["sessionSourceMedium"], 25)]})["reports"]
        land = _g(f"https://analyticsdata.googleapis.com/v1beta/properties/{int(pid)}:runReport", req(["landingPage"], 25))
        val = lambda r: [round(float(x["value"])) for x in r["metricValues"]]
        rows = lambda r: [{"name": x["dimensionValues"][0]["value"], "v": val(x)} for x in r.get("rows", [])]
        tot = lambda r: val(r["rows"][0]) if r.get("rows") else [0, 0, 0]
        ds = rows(d[2])
        for x in ds:
            x["name"] = f'{x["name"][:4]}-{x["name"][4:6]}-{x["name"][6:]}'
        return {"from": cur["startDate"], "to": cur["endDate"], "total": tot(d[0]), "prev": tot(d[1]), "daily": ds, "channels": rows(d[3]), "sources": rows(d[4]), "landing": rows(land)}
    return db.cached(f"g:ga:{pid}:{days}:{date.today()}", 6, go)


def gsc(site, days):
    def go():
        cur, prev = _span(days, 3)  # サーチコンソールは反映まで2〜3日かかる
        url = f"https://www.googleapis.com/webmasters/v3/sites/{quote(site, safe='')}/searchAnalytics/query"
        q = lambda rng, dims, n: [{"name": (x.get("keys") or [""])[0], "clicks": round(x["clicks"]), "imp": round(x["impressions"]), "ctr": round(x["ctr"] * 100, 2), "pos": round(x["position"], 1)}
                                  for x in _g(url, {"startDate": rng[0], "endDate": rng[1], "dimensions": dims, "rowLimit": n}).get("rows", [])]
        zero = {"clicks": 0, "imp": 0, "ctr": 0, "pos": None}
        return {"from": cur[0], "to": cur[1], "total": (q(cur, [], 1) or [zero])[0], "prev": (q(prev, [], 1) or [zero])[0],
                "daily": sorted(q(cur, ["date"], 400), key=lambda x: x["name"]), "queries": q(cur, ["query"], 200), "pages": q(cur, ["page"], 50)}
    return db.cached(f"g:sc:{site}:{days}:{date.today()}", 6, go)


def own(ga, sc, days):
    days = int(days) if str(days) in ("7", "28", "90") else 28
    out = {"days": days}
    for k, v, f in (("ga", ga, ga4), ("gsc", sc, gsc)):
        try:
            out[k] = f(v, days) if v else None
        except SourceError as e:
            out[k] = {"error": str(e)}
    return out


def own_material(ga, sc, days):
    d = own(ga, sc, days)
    if not any(d[k] and not d[k].get("error") for k in ("ga", "gsc")):
        raise SourceError((d["ga"] or d["gsc"] or {}).get("error") or "データがありません")
    out, g, s = {}, d["ga"], d["gsc"]
    if g:
        lab = lambda v: dict(zip(("セッション", "ユーザー", "キーイベント"), v))
        out["GA4"] = g if g.get("error") else {"期間": [g["from"], g["to"]], "合計": lab(g["total"]), "その前の同じ日数": lab(g["prev"]),
            **{n: [{"名前": x["name"], **lab(x["v"])} for x in g[k]] for n, k in (("チャネル別", "channels"), ("参照元と媒体別", "sources"), ("最初に開いたページ別", "landing"))}}
    if s:
        lab = lambda x: {"クリック": x["clicks"], "表示": x["imp"], "クリック率_%": x["ctr"], "平均順位": x["pos"]}
        out["サーチコンソール"] = s if s.get("error") else {"期間": [s["from"], s["to"]], "合計": lab(s["total"]), "その前の同じ日数": lab(s["prev"]),
            "検索語": [{"語": x["name"], **lab(x)} for x in s["queries"][:120]], "ページ": [{"URL": x["name"], **lab(x)} for x in s["pages"][:30]]}
    return out
