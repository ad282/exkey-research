#!/usr/bin/env python3
"""外のサイトにつながずに動く確認。python3 tests/run_tests.py"""
import json, os, sys, tempfile, threading, time, urllib.error, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
for k in ("RESEARCH_HOST", "ANTHROPIC_API_KEY", "RESEARCH_DOMAIN"): os.environ.pop(k, None)  # 本体の設定に左右されないようにする
os.environ["RESEARCH_DB"] = os.path.join(tempfile.mkdtemp(), "t.db")
os.environ["RESEARCH_CLAUDE"] = os.path.join(ROOT, "tests", "fake_claude.py")
import ai, app, auth, db, sources as S
from http.server import ThreadingHTTPServer
db.init()
n = 0
def ok(name, c):
    global n
    n += 1
    print("OK " if c else "NG ", name)
    if not c: sys.exit(1)
def raises(f, text):
    try: f()
    except (S.SourceError, ai.AIError) as e: return text in str(e)
    return False

ok("社内アドレスは拒否", all(raises(lambda u=u: S.fetch(u), "社内ネットワーク") for u in ("http://127.0.0.1/", "http://192.168.1.1/", "http://169.254.169.254/", "http://[::1]/")))
ok("http以外・別ポートは拒否", raises(lambda: S.fetch("file:///etc/passwd"), "http") and raises(lambda: S.fetch("http://example.com:22/"), "http"))
html = """<title>蓄電池なら見本社</title><meta name="description" content="累計3万件の実績"><h1>最短60秒で無料見積り</h1><script>fbq('init');</script>
<p>工事満足度98%の施工。</p><p>2024年3月1日更新</p><a href="/c">無料で相談する</a><a href="https://www.instagram.com/x">i</a><p>500万円以下</p>"""
d = S.read_html("https://a.example/", html.encode())
ok("訴求・ボタン・SNSの読み取り", "累計3万件の実績" in d["claims"] and any("98%" in c for c in d["claims"]) and not any("2024年" in c or c == "500万円以下" for c in d["claims"]) and d["ctas"] == ["無料で相談する"] and "Instagram" in d["social"])
en = "Keyword Stats\n2026-01\nKeyword\tCurrency\tAvg. monthly searches\tCompetition\tTop of page bid (low range)\tTop of page bid (high range)\tSearches: Nov 2025\tSearches: Dec 2025\n蓄電池　補助金\tJPY\t12,100\t高\t120\t560\t9900\t14800\n幅だけ\tJPY\t100 – 1000\t\t\t\t\t\n"
v = S.parse_planner(en.encode("utf-16"))
ok("プランナーCSV（英語・UTF-16）", len(v) == 1 and v[0]["keyword"] == "蓄電池 補助金" and v[0]["avg"] == 12100 and v[0]["monthly"] == {"2025-11": 9900, "2025-12": 14800} and v[0]["bid_high"] == 560)
v = S.parse_planner('キーワード,月間平均検索ボリューム,競合性,検索: 2025年12月\n"太陽光",5400,中,6600\n'.encode("cp932"))
ok("プランナーCSV（日本語）", v[0]["avg"] == 5400 and v[0]["monthly"] == {"2025-12": 6600})
ok("違うCSVは断る", raises(lambda: S.parse_planner(b"a,b\n1,2\n"), "見つかりません"))
ok("AIの答えの読み取り", ai.parse_answer('前置き {"answer":"1\n2"} 後')["answer"] == "1\n2" and raises(lambda: ai.parse_analysis("すみません"), "読み取れません"))
ok("検索の目的の分類", S.intent("補助金 東京都") == "お金・補助" and S.intent("口コミ") == "比較・評判")

S.trends = lambda k, p="12m": {"keywords": k, "period": p, "line": [{"date": f"2026-0{i}-01", "values": [i * 10] * len(k), "partial": False} for i in range(1, 9)], "geo": [{"13": 100, "47": 5}] * len(k), "related": [{"top": [], "rising": []}] * len(k)}
S.crosswords = lambda k: {"keyword": k, "words": [{"word": "補助金", "query": k + " 補助金", "top": True, "intent": "お金・補助"}], "tree": []}
srv = ThreadingHTTPServer(("127.0.0.1", 0), app.H); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f"http://127.0.0.1:{srv.server_port}"
def call(path, body=None, h=None, jar=None):
    hd = {"X-App": "1", "Content-Type": "application/json"} if h is None else h
    r = urllib.request.Request(B + path, data=None if body is None else json.dumps(body).encode(), headers=dict(hd, **({"Cookie": jar} if jar else {})))
    try:
        with urllib.request.urlopen(r) as x: return x.status, json.loads(x.read()), x.headers
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read()), e.headers
def wait(f):
    for _ in range(60):
        x = f()
        if x["status"] != "running": return x
        time.sleep(.2)
ok("印のない書き込みは拒否", call("/api/industry", {}, {})[0] == 403)
ok("別名ホストは拒否", call("/api/me", None, {"Host": "evil.example"})[0] == 403)
ok("画面以外のファイルは出さない", call("/../app.py")[0] == 404 and call("/data/research.db")[0] == 404)
Q = {"kind": "keyword", "kws": "蓄電池", "period": "12m"}
G = "/api/analyses?" + urllib.parse.urlencode(Q)
call("/api/analysis", dict(Q, view="広告運用"))
a = wait(lambda: call(G)[1]["items"][-1])
ok("AIの詳しい分析", a["status"] == "done" and a["view"] == "広告運用" and a["result"]["headline"] == "見本の結論")
call("/api/analysis", dict(Q, question="狙う語は？"))
a = wait(lambda: call(G)[1]["items"][-1])
ok("続けて質問", a["result"]["answer"].startswith("見本の答え") and "見本の結論" in db.q1("SELECT prompt FROM analyses ORDER BY id DESC")["prompt"])
i = call("/api/proposal", {"title": "見本", "keywords": "蓄電池"})[1]["id"]
ok("提案の作成", wait(lambda: call(f"/api/proposal?id={i}")[1])["result"]["summary"] == "見本のまとめ")
ok("業界の登録と入力チェック", call("/api/industry", {"name": "x", "sites": "名前だけ"})[0] == 400 and call("/api/industry", {"name": "x", "keywords": "a"})[0] == 200)
app.OPEN = True
ok("公開時はログイン必須", call("/api/home")[0] == 401 and call("/api/proposals")[0] == 401)
c = call("/api/setup", {"login": "a", "name": "A", "password": "password1"})[2]["Set-Cookie"].split(";")[0]
ok("ログイン後は使える・二重登録不可", call("/api/history", jar=c)[0] == 200 and call("/api/setup", {"login": "b", "password": "password1"})[0] == 403 and call("/api/login", {"login": "a", "password": "x"})[0] == 401)
import connect as C
import requests
ADM = c
ok("登録は会社のメールだけ", call("/api/signup", {"login": "x@gmail.com", "name": "X", "password": "password1"})[0] == 400 and call("/api/signup", {"login": "x@exkey.jp.evil.com", "name": "X", "password": "password1"})[0] == 400)
call("/api/signup", {"login": "M@exkey.jp", "name": "社員", "password": "password1", "role": "admin", "status": "active"})
M = {"login": "m@exkey.jp", "password": "password1"}
ok("承認前はログインできない", "承認待ち" in call("/api/login", M)[1]["error"])
us = call("/api/users", jar=ADM)[1]["items"]
mid = [u["id"] for u in us if u["login"] == "m@exkey.jp"][0]
call("/api/user/approve", {"id": mid}, jar=ADM)
c = call("/api/login", M)[2]["Set-Cookie"].split(";")[0]
ok("承認後は一般社員として使える", call("/api/me", jar=c)[1]["user"]["role"] == "member" and call("/api/home", jar=c)[0] == 200)
ok("管理者の操作は社員には不可", all(call("/api/" + x, {"id": mid}, jar=c)[0] == 403 for x in ("user", "user/approve", "user/delete", "dfs", "aikey", "google/client", "google/start", "google/allowed", "google/disconnect")) and call("/api/users", jar=c)[0] == 403)
ok("接続情報は画面に返さない", set(call("/api/connections", jar=c)[1]) == {"dfs", "usage", "client", "google", "aikey", "local", "redirect"})
call("/api/analysis", dict(Q, view="総合"), jar=c)
a = wait(lambda: call(G, jar=c)[1]["items"][-1])
ok("個人のAI契約は社員に使い回さない", a["status"] == "error" and "依頼文" in a["error"] and a["prompt"] and call(G, jar=c)[1]["ai_note"] and not call(G, jar=ADM)[1]["ai_note"])

K = "sk-ant-" + "x" * 30
ok("キーの形を確かめる・画面に返さない", call("/api/aikey", {"key": "abc"}, jar=ADM)[0] == 400 and call("/api/aikey", {"key": K}, jar=ADM)[0] == 200 and K not in json.dumps(call("/api/connections", jar=ADM)[1]) and ai._env()["ANTHROPIC_API_KEY"] == K)
call("/api/analysis", dict(Q, view="総合"), jar=c)
ok("会社のAPIキーがあれば社員も自動", wait(lambda: call(G, jar=c)[1]["items"][-1])["status"] == "done")
call("/api/aikey", {}, jar=ADM)

class R:
    def __init__(self, d, code=200): self.d, self.status_code, self.text, self.content = d, code, json.dumps(d), b"x"
    def json(self): return self.d
hits = []
def post(url, json=None, **k):
    hits.append(url)
    if "dataforseo" in url:
        t = json[0]["target"]
        return R({"cost": 0.0121, "tasks": [{"status_code": 20000, "result": [{"items": [] if t == "none.jp" else [{"metrics": {"organic": {"etv": 1234.5, "count": 88}, "paid": {"etv": 0, "count": 0, "estimated_paid_traffic_cost": 0}}}]}]}]})
    if "oauth2" in url: return R({"access_token": "a", "refresh_token": "r", "expires_in": 3600, "scope": " ".join(C.SCOPES)})
    v = lambda *n: [{"value": str(x)} for x in n]
    row = lambda name, *n: {"dimensionValues": v(name), "metricValues": v(*n)}
    if "batchRun" in url: return R({"reports": [{"rows": [{"metricValues": v(120, 100, 6)}]}, {"rows": [{"metricValues": v(100, 90, 5)}]}, {"rows": [row("20261201", 60, 50, 3), row("20261202", 60, 50, 3)]}, {"rows": [row("Organic Search", 80, 70, 4), row("Paid Social", 40, 30, 2)]}, {"rows": [row("google / cpc", 30, 20, 1)]}]})
    if "runReport" in url: return R({"rows": [row("/", 90, 80, 5)]})
    dim = json["dimensions"]
    return R({"rows": [{"keys": ["2026-12-01" if dim == ["date"] else "見本の語"] if dim else None, "clicks": 10, "impressions": 200, "ctr": .05, "position": 4.26}]})
def get(url, **k):
    if "accountSummaries" in url: return R({"accountSummaries": [{"displayName": "A社", "propertySummaries": [{"property": "properties/1", "displayName": "見せる"}, {"property": "properties/2", "displayName": "見せない"}]}]})
    return R({"siteEntry": [{"siteUrl": "sc-domain:a.jp", "permissionLevel": "siteOwner"}, {"siteUrl": "https://b.jp/", "permissionLevel": "siteOwner"}]})
C.requests = type("Rq", (), {"post": staticmethod(post), "get": staticmethod(get), "RequestException": requests.RequestException})
T = "/api/traffic?urls=www.a.jp,none.jp"
ok("未接続なら推定を取らない", call("/api/traffic/fetch", {"urls": "a.jp"}, jar=c)[0] == 400 and not hits)
call("/api/dfs", {"login": "l", "password": "p"}, jar=ADM)
call("/api/traffic/fetch", {"urls": "www.a.jp,none.jp"}, jar=c); call("/api/traffic/fetch", {"urls": "a.jp"}, jar=c)
t = call(T, jar=c)[1]["items"]
ok("流入の推定（0とデータなしを区別・二重課金なし）", t[0]["auto"]["organic"] == 1234 and t[0]["auto"]["paid"] == 0 and t[1]["auto"]["organic"] is None and len(hits) == 2)
C.put("dfs_usd", 0.995)
r = call("/api/traffic/fetch", {"urls": "new.jp"}, jar=c)
ok("無料枠を超える前に止まる", r[0] == 400 and "無料枠" in r[1]["error"] and len(hits) == 2 and call("/api/dfs/paid", {"on": True}, jar=c)[0] == 403)
call("/api/dfs/paid", {"on": True}, jar=ADM); call("/api/traffic/fetch", {"urls": "new.jp"}, jar=c)
ok("有料でも続けるを選んだときだけ取る", len(hits) == 3)
hits.pop()
ok("手元の数字は出所が必須", call("/api/traffic/manual", {"domain": "a.jp", "month": "2026-12", "meta": "50"}, jar=c)[0] == 400 and call("/api/traffic/manual", {"domain": "a.jp", "source": "共有資料", "month": "2026-12", "meta": "1,500"}, jar=c)[0] == 200 and call(T, jar=c)[1]["items"][0]["manual"]["meta"] == 1500)
ok("AIの材料に出所つきで入る", "実測ではない" in json.dumps(C.traffic_material("a.jp"), ensure_ascii=False) and C.traffic_material("x.jp") == "未取得")
ok("違うJSONは断る", call("/api/google/client", {"json": "{}"}, jar=ADM)[0] == 400)
call("/api/google/client", {"json": json.dumps({"web": {"client_id": "1.apps.googleusercontent.com", "client_secret": "s"}})}, jar=ADM)
u = call("/api/google/start", {}, jar=ADM)[1]["url"]
st = urllib.parse.parse_qs(urllib.parse.urlparse(u).query)["state"][0]
ok("Google接続（権限は読み取りだけ・偽の戻りは拒否）", raises(lambda: C.callback("x", "bad"), "途中で") and all(x.endswith("readonly") for x in C.SCOPES) and (C.callback("x", st) or C.get("google_token")["refresh"] == "r") and raises(lambda: C.callback("x", st), "途中で"))
call("/api/google/allowed", {"ga": ["1"], "gsc": ["sc-domain:a.jp"]}, jar=ADM)
ok("社員には許可したサイトだけ", [x["id"] for x in call("/api/google/props", jar=c)[1]["ga"]] == ["1"] and len(call("/api/google/props", jar=ADM)[1]["ga"]) == 2)
ok("許可外のサイトは数字もAI分析も不可", call("/api/own?ga=2&days=28", jar=c)[0] == 400 and call("/api/analyses?kind=own&ga=2&days=28", jar=c)[0] == 400 and call("/api/analysis", {"kind": "own", "gsc": "https://b.jp/"}, jar=c)[0] == 400)
o = call("/api/own?ga=1&gsc=sc-domain:a.jp&days=28", jar=c)[1]
ok("GA4・サーチコンソールの数字", o["ga"]["total"] == [120, 100, 6] and o["ga"]["daily"][0]["name"] == "2026-12-01" and o["ga"]["channels"][1]["v"][0] == 40 and o["gsc"]["total"]["clicks"] == 10 and o["gsc"]["queries"][0]["pos"] == 4.3)
O = {"kind": "own", "ga": "1", "gsc": "sc-domain:a.jp", "days": "28"}
call("/api/analysis", O, jar=ADM)
ok("自社サイトのAI分析", wait(lambda: call("/api/analyses?" + urllib.parse.urlencode(O), jar=ADM)[1]["items"][-1])["status"] == "done")
call("/api/user/delete", {"id": mid}, jar=ADM)
ok("削除した人はすぐ使えなくなる", call("/api/home", jar=c)[0] == 401)
for _ in range(8): call("/api/login", {"login": "a", "password": "bad"})
ok("続けて間違えると止まる", "10分" in call("/api/login", {"login": "a", "password": "password1"})[1]["error"])
print(f"\nすべて通りました（{n}件）")
if "--serve" in sys.argv:  # 見本データで画面を確認する（ID a / パスワード password1）
    auth._fails.clear(); auth.signup("shinjin@exkey.jp", "見本 新人", "password1"); print(B, flush=True); time.sleep(1800)
