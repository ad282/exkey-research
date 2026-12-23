#!/usr/bin/env python3
"""外のサイトにつながずに動く確認。python3 tests/run_tests.py"""
import json, os, sys, tempfile, threading, time, urllib.error, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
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
print(f"\nすべて通りました（{n}件）")
