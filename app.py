#!/usr/bin/env python3
"""ExKey リサーチ … 競合・キーワード・業界を調べて提案の下書きまで作る社内アプリ。
起動: python3 app.py → http://localhost:8870
社内に公開: RESEARCH_HOST=0.0.0.0 python3 app.py（ログイン必須になる。最初の管理者は本体のMacで作る）
"""
import json
import os
import re
import sys
import threading
import traceback
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse

import requests

import ai
import auth
import connect as C
import db
import sources as S

HOST = os.environ.get("RESEARCH_HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT") or 8870)
OPEN = HOST not in ("127.0.0.1", "localhost")
STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml"}


def words(s, n=5):
    out = list(dict.fromkeys(re.sub(r"[\s　]+", " ", w).strip()[:80] for w in re.split(r"[,、\n]", s or "")))
    return [w for w in out if w][:n]


def safe(fn, *a):
    """まとめて調べるとき、1つ失敗しても全体は止めない"""
    try:
        return fn(*a)
    except S.SourceError as e:
        return {"error": str(e)}
    except (requests.RequestException, ValueError, KeyError) as e:
        print("取得失敗", fn.__name__, a, repr(e), file=sys.stderr)
        return {"error": "データを取れませんでした"}


def remember(kind, label, h):
    db.ex("INSERT OR REPLACE INTO history(kind,label,hash,at) VALUES(?,?,?,?)", (kind, label, h, db.now()))


def keyword(p):
    kws = words(p.get("kws"))
    period = p.get("period") if p.get("period") in S.PERIODS else "12m"
    if not kws:
        raise S.SourceError("キーワードを入れてください")
    with ThreadPoolExecutor(2) as ex:
        t, c = ex.submit(safe, S.trends, kws, period), ex.submit(lambda: [safe(S.crosswords, k) for k in kws])
        t, c = t.result(), c.result()
    vol = S.volumes(kws + [w["query"] for x in c for w in x.get("words", [])])
    return {"keywords": kws, "trends": t, "cross": c, "volumes": vol}


def sites(p):
    urls = words(p.get("urls"))
    if not urls:
        raise S.SourceError("サイトのURLを入れてください")
    with ThreadPoolExecutor(5) as ex:
        return {"sites": [dict(r, input=u) for u, r in zip(urls, ex.map(lambda u: safe(S.site, u), urls))]}


def industry(iid):
    row = db.q1("SELECT * FROM industries WHERE id=?", (iid,))
    if not row:
        raise S.SourceError("その業界は見つかりません")
    kws, ss = json.loads(row["keywords"]), json.loads(row["sites"])
    with ThreadPoolExecutor(6) as ex:
        t = ex.submit(safe, S.trends, kws, "5y") if kws else None
        b = ex.submit(safe, S.brand_interest, [s["name"] for s in ss]) if ss else None
        rs = list(ex.map(lambda s: safe(S.site, s["domain"]), ss))
        t, b = t.result() if t else None, b.result() if b else {}
    out = []
    for s, r in zip(ss, rs):
        if r.get("error"):  # ページは読めなくても、規模の順位は別の所から取れる
            r["rank"] = safe(S.tranco, S.clean_domain(s["domain"])[0])
        out.append({"name": s["name"], "domain": s["domain"], "error": r.get("error"),
                    "rank": (r.get("rank") or {}).get("rank"), "history": (r.get("rank") or {}).get("history", []),
                    "pages": (r.get("sitemap") or {}).get("count") or None, "capped": (r.get("sitemap") or {}).get("capped"),
                    "title": r.get("title"), "description": r.get("description"), "claims": r.get("claims"),
                    "tags": r.get("tags"), "brand": (b.get("values") or {}).get(s["name"])})
    return {"id": iid, "name": row["name"], "keywords": kws, "trends": t, "brand_error": b.get("error"), "sites": out}


def kw_material(kws, period="12m", many=False):
    """many=True は詳しい分析用に、県別・週ごとの動き・語の分類まで入れる"""
    d = keyword({"kws": ",".join(kws), "period": period})
    t, vol, out = d["trends"], d["volumes"], []
    for i, w in enumerate(d["keywords"]):
        vals = [(x["date"], x["values"][i]) for x in t.get("line", []) if not x["partial"]]
        half = len(vals) // 2
        avg = lambda v: round(sum(x[1] for x in v) / len(v), 1) if v else None
        rel = (t.get("related") or [{}] * 5)[i]
        cw = d["cross"][i].get("words", [])
        v = vol.get(w)
        m = {"語": w, "検索の強さ_期間の後半平均": avg(vals[half:]), "検索の強さ_期間の前半平均": avg(vals[:half]),
             "最も検索された時期": max(vals, key=lambda x: x[1])[0] if vals else None,
             "月間検索数_キーワードプランナー": v["avg"] if v else "未取込",
             "一緒に調べられている語": [x["query"] for x in rel.get("top", [])[:25 if many else 12]],
             "急上昇": [f'{x["query"]}（{x["label"]}）' for x in rel.get("rising", [])[:25 if many else 12]]}
        if many:
            bym = {}
            for dt, n in vals:
                bym.setdefault(dt[:7], []).append(n)
            m["月ごとの検索の強さ"] = {k: round(sum(n) / len(n)) for k, n in list(bym.items())[-24:]}
            names = {f"{n:02d}": p for n, p in enumerate(PREFS, 1)}
            geo = sorted(((t.get("geo") or [{}] * 5)[i]).items(), key=lambda x: -x[1])
            m["関心が高い県"] = {names[c]: n for c, n in geo[:10]}
            m["関心が低い県"] = {names[c]: n for c, n in geo[-5:]}
            m["掛け合わせワード"] = [x["word"] + (f'（月間{vol[x["query"]]["avg"]}）' if x["query"] in vol else "") for x in cw[:160]]
            if v:
                m["月ごとの検索数"] = v["monthly"]
                m["入札単価_円"] = [v["bid_low"], v["bid_high"]]
        else:
            m["掛け合わせワード"] = [x["word"] for x in cw[:40]]
        out.append(m)
    return out


PREFS = ("北海道 青森 岩手 宮城 秋田 山形 福島 茨城 栃木 群馬 埼玉 千葉 東京 神奈川 新潟 富山 石川 福井 山梨 長野 岐阜 静岡 愛知 三重 "
         "滋賀 京都 大阪 兵庫 奈良 和歌山 鳥取 島根 岡山 広島 山口 徳島 香川 愛媛 高知 福岡 佐賀 長崎 熊本 大分 宮崎 鹿児島 沖縄").split()


def site_material(urls, chars=1500):
    out = []
    for s in sites({"urls": ",".join(urls)})["sites"]:
        out.append({"URL": s["input"], "取得できず": s["error"]} if s.get("error") else {
            "URL": s["url"], "タイトル": s["title"], "説明文": s["description"], "大見出し": s["h1"], "中見出し": s["h2"],
            "ボタンの文言": s["ctas"], "数字の訴求": s["claims"], "見つかった計測・広告タグ": s["tags"],
            "世界でのサイト規模順位": s["rank"]["rank"], "ページ数_サイトマップ": s["sitemap"]["count"] or "不明",
            "ページが多い階層": s["sitemap"]["dirs"][:8], "月別の更新ページ数": s["sitemap"]["updated"][-6:],
            "流入の推定": C.traffic_material(s["url"]), "読み取りの注意": s.get("note"), "本文の冒頭": s["text"][:chars]})
    return out


def material(inp):
    """提案の材料。AIに渡す分だけに絞る。"""
    kws, comp, own = words(inp.get("keywords")), words(inp.get("competitors")), words(inp.get("own_url"), 1)
    return {"キーワード": kw_material(kws) if kws else [], "自社サイト": site_material(own)[0] if own else None,
            "競合サイト": site_material(comp) if comp else []}


def page_material(kind, p):
    if kind == "keyword":
        return {"期間": {"3m": "直近3か月", "12m": "直近1年", "5y": "直近5年"}.get(p.get("period"), "直近1年"),
                "キーワード": kw_material(words(p.get("kws")), p.get("period"), True)}
    if kind == "sites":
        return {"サイト": site_material(words(p.get("urls")), 4000)}
    if kind == "own":
        return C.own_material(p.get("ga"), p.get("gsc"), p.get("days"))
    d = industry(int(p.get("id") or 0))
    return {"業界": d["name"], "検索需要": kw_material(d["keywords"], "5y", True) if d["keywords"] else [],
            "サイト": [{"名前": s["name"], "世界でのサイト規模順位": s["rank"], "ページ数": s["pages"], "指名検索の強さ_最大100": s["brand"],
                     "見つかった計測・広告タグ": s["tags"], "タイトル": s["title"], "説明文": s["description"], "数字の訴求": s["claims"]} for s in d["sites"]]}


def page_key(kind, p):
    if kind == "keyword":
        per = p.get("period") if p.get("period") in S.PERIODS else "12m"
        return f"keyword:{per}:" + ",".join(words(p.get("kws")))
    if kind == "own":
        return f"own:{p.get('ga') or ''}:{p.get('gsc') or ''}:{p.get('days') or 28}"
    return "sites:" + ",".join(words(p.get("urls"))) if kind == "sites" else f"industry:{int(p.get('id') or 0)}"


def ai_ok(me):
    """社内公開中は、個人のClaude契約を社員で使い回さない。会社のAPIキーがあれば全員、なければ管理者だけ自動。"""
    return (not OPEN or ai.key() or me["role"] == "admin") and ai.ready()


def ai_note(me):
    if ai_ok(me):
        return ""
    if OPEN and me["role"] != "admin":
        return "自動のAI分析は、会社のAPIキーを設定すると使えます。それまでは、作った依頼文をコピーしてご自分のClaudeに貼り、答えを貼り戻してください。"
    return "AIがまだつながっていません。このMacのターミナルで claude auth login を実行し、ログイン後に開き直してください。つながる前でも、依頼文をコピーしてClaudeに貼る使い方はできます。"


def ask_ai(auto, prompt, read):
    if not auto:
        raise ai.AIError("依頼文ができました。コピーしてご自分のClaudeに貼ってください")
    return ai.run(prompt, read)


def make_analysis(aid, kind, p, view, question, auto=True):
    try:
        prev = []
        if question:
            prev = [{"質問": x["question"] or "詳しい分析", "答え": json.loads(x["result"])} for x in db.q(
                "SELECT question,result FROM analyses WHERE page=? AND status='done' AND id<? ORDER BY id DESC LIMIT 4", (page_key(kind, p), aid))][::-1]
        prompt = ai.analysis_prompt(kind, page_material(kind, p), view, question, prev)
        db.ex("UPDATE analyses SET prompt=? WHERE id=?", (prompt, aid))
        res = ask_ai(auto, prompt, ai.parse_answer if question else ai.parse_analysis)
        db.ex("UPDATE analyses SET result=?,status='done',error=NULL WHERE id=?", (json.dumps(res, ensure_ascii=False), aid))
    except (ai.AIError, S.SourceError) as e:
        db.ex("UPDATE analyses SET status='error',error=? WHERE id=?", (str(e), aid))
    except Exception:
        traceback.print_exc()
        db.ex("UPDATE analyses SET status='error',error='分析中に想定外のエラーが出ました' WHERE id=?", (aid,))


def make_proposal(pid, inp, auto=True):
    try:
        m = material(inp)
        db.ex("UPDATE proposals SET material=? WHERE id=?", (json.dumps(m, ensure_ascii=False), pid))
        res = ask_ai(auto, ai.build_prompt(inp, m), ai.parse)
        db.ex("UPDATE proposals SET result=?,status='done',error=NULL WHERE id=?", (json.dumps(res, ensure_ascii=False), pid))
    except (ai.AIError, S.SourceError) as e:
        db.ex("UPDATE proposals SET status='error',error=? WHERE id=?", (str(e), pid))
    except Exception:
        traceback.print_exc()
        db.ex("UPDATE proposals SET status='error',error='作成中に想定外のエラーが出ました' WHERE id=?", (pid,))


def proposal(pid):
    r = db.q1("SELECT * FROM proposals WHERE id=?", (pid,))
    if not r:
        raise S.SourceError("その提案は見つかりません")
    for k in ("input", "material", "result"):
        r[k] = json.loads(r[k]) if r[k] else None
    r["prompt"] = ai.build_prompt(r["input"], r["material"]) if r["material"] else None
    return r


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *a):
        pass

    def send(self, code, body, ctype="application/json", extra=None):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        return self.client_address[0] in ("127.0.0.1", "::1")

    def do_GET(self):
        self.handle_any("GET")

    def do_POST(self):
        self.handle_any("POST")

    def handle_any(self, method):
        try:
            u = urlparse(self.path)
            # このMacだけで使うとき、ほかのサイトから別名で呼ばれるのを防ぐ
            if not OPEN and (self.headers.get("Host") or "").split(":")[0] not in ("localhost", "127.0.0.1"):
                return self.send(403, {"error": "このアドレスからは使えません"})
            raw = b""
            if method == "POST":
                n = int(self.headers.get("Content-Length") or 0)
                if n > 30_000_000:
                    self.close_connection = True
                    return self.send(413, {"error": "ファイルが大きすぎます（30MBまで）"})
                raw = self.rfile.read(n)
                if self.headers.get("X-App") != "1":
                    return self.send(403, {"error": "画面を開き直してください"})
            if not u.path.startswith("/api/"):
                return self.static(u.path)
            p = {k: v[0] for k, v in parse_qs(u.query).items()}
            if method == "POST" and u.path != "/api/planner":
                p.update(json.loads(raw or b"{}"))
            self.api(method, u.path[5:], p, raw)
        except S.SourceError as e:
            self.send(400, {"error": str(e)})
        except ValueError as e:
            self.send(400, {"error": str(e) if re.search(r"[ぁ-ん]", str(e)) else "入力の形が正しくありません"})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except requests.RequestException:
            self.send(502, {"error": "データの取得先につながりませんでした。少し時間をおいてください"})
        except Exception:
            traceback.print_exc()
            self.send(500, {"error": "想定外のエラーが出ました"})

    def static(self, path):
        f = os.path.basename(path) or "index.html"
        full = os.path.join(STATIC, f)
        if not os.path.isfile(full):
            return self.send(404, {"error": "見つかりません"})
        with open(full, "rb") as fh:
            self.send(200, fh.read(), TYPES.get(os.path.splitext(f)[1], "application/octet-stream"))

    def api(self, method, path, p, raw):
        cookie = self.headers.get("Cookie")
        me = auth.user(cookie) if OPEN else {"name": "", "role": "admin"}
        login = lambda uid: {"Set-Cookie": f"{auth.COOKIE}={auth.new_session(uid)}; Path=/; Max-Age={auth.DAYS*86400}; HttpOnly; SameSite=Lax"}
        r = (method, path)
        if r == ("GET", "me"):
            return self.send(200, {"user": me, "open": OPEN, "setup": OPEN and not auth.has_users(), "local": self.local()})
        if r == ("POST", "setup"):
            if not OPEN or auth.has_users() or not self.local():
                return self.send(403, {"error": "最初の管理者は、本体のMacで作ってください"})
            return self.send(200, {"ok": True}, extra=login(auth.create_user(p.get("login"), p.get("name"), p.get("password"), "admin")))
        if r == ("POST", "login"):
            u = auth.check(p.get("login"), p.get("password"), self.client_address[0])
            if not u:
                return self.send(401, {"error": "IDかパスワードが違います"})
            return self.send(200, {"ok": True}, extra=login(u["id"]))
        if r == ("POST", "signup"):
            if not OPEN or not auth.has_users():
                return self.send(403, {"error": "いまは登録を受け付けていません"})
            auth.signup(p.get("login"), p.get("name"), p.get("password"))
            return self.send(200, {"ok": True})
        if not me:
            return self.send(401, {"error": "ログインしてください"})
        if r == ("POST", "logout"):
            auth.logout(cookie)
            return self.send(200, {"ok": True})
        admin = me["role"] == "admin"
        if not admin and path in ("user", "users", "user/approve", "user/delete", "dfs", "dfs/paid", "aikey", "google/client", "google/start", "google/callback", "google/disconnect", "google/allowed"):
            return self.send(403, {"error": "管理者だけができる操作です"})
        if r == ("GET", "users"):
            return self.send(200, {"items": auth.users(), "me": me.get("id")})
        if r == ("POST", "user/approve"):
            auth.approve(int(p["id"]))
            return self.send(200, {"ok": True})
        if r == ("POST", "user/delete"):
            if int(p["id"]) == me.get("id"):
                raise S.SourceError("自分自身は削除できません")
            auth.remove(int(p["id"]))
            return self.send(200, {"ok": True})
        if r == ("GET", "connections"):
            return self.send(200, {"dfs": bool(C.get("dfs")), "usage": C.usage(), "client": bool(C.get("google_client")), "google": bool(C.get("google_token")), "aikey": bool(ai.key()),
                                   "local": self.local(), "redirect": f"http://localhost:{PORT}/api/google/callback"})
        if r == ("POST", "aikey"):
            k = (p.get("key") or "").strip()
            if k and not re.fullmatch(r"sk-ant-[\w-]{20,}", k):
                raise S.SourceError("Claude APIのキー（sk-ant- で始まるもの）を入れてください")
            C.put("ai_key", k or None)
            return self.send(200, {"ok": True})
        if r == ("POST", "dfs/paid"):
            C.put("dfs_paid", True if p.get("on") is True else None)
            return self.send(200, {"ok": True})
        if r == ("POST", "dfs"):
            C.put("dfs", None) if p.get("clear") else C.set_dfs(p.get("login"), p.get("password"))
            return self.send(200, {"ok": True})
        if path in ("google/client", "google/start", "google/callback") and not self.local():
            return self.send(403, {"error": "Googleの接続は、アプリを動かしているMacで行ってください"})
        if r == ("POST", "google/client"):
            C.set_client(p.get("json"))
            return self.send(200, {"ok": True})
        if r == ("POST", "google/start"):
            return self.send(200, {"url": C.auth_url(f"http://localhost:{PORT}/api/google/callback")})
        if r == ("GET", "google/callback"):
            try:
                C.callback(p.get("code"), p.get("state"))
                to = "/#/settings?google=ok"
            except S.SourceError as e:
                to = "/#/settings?google=" + quote(str(e))
            return self.send(302, b"", "text/plain", {"Location": to})
        if r == ("POST", "google/disconnect"):
            C.disconnect()
            return self.send(200, {"ok": True})
        if r == ("GET", "google/props"):
            return self.send(200, C.props(admin) if C.get("google_token") else {"off": True})
        if r == ("POST", "google/allowed"):
            C.put("google_allowed", {k: [str(x) for x in p.get(k) or []] for k in ("ga", "gsc")})
            return self.send(200, {"ok": True})
        if r == ("GET", "own"):
            return self.send(200, C.own(*C.check(p, admin), p.get("days")))
        if r == ("GET", "traffic"):
            return self.send(200, {"items": C.traffic(words(p.get("urls"))), "on": bool(C.get("dfs")), **C.usage()})
        if r == ("POST", "traffic/fetch"):
            C.fetch_traffic(words(p.get("urls")))
            return self.send(200, {"ok": True})
        if r == ("POST", "traffic/manual"):
            C.save_manual(p)
            return self.send(200, {"ok": True})
        if r == ("POST", "traffic/manual/delete"):
            db.ex("DELETE FROM traffic_manual WHERE domain=?", (str(p.get("domain")),))
            return self.send(200, {"ok": True})
        if r == ("POST", "user"):
            auth.create_user(p.get("login"), p.get("name"), p.get("password"))
            return self.send(200, {"ok": True})

        if r == ("GET", "home"):
            last = db.q1("SELECT body FROM cache WHERE key LIKE 'tr2:%' ORDER BY at DESC LIMIT 1")  # 背景の線は、最後に調べた語の実際の推移
            line = [p["values"][0] for p in json.loads(last["body"])["line"]] if last else []
            return self.send(200, {"daily": safe(S.daily), "line": line, "history": db.q("SELECT kind,label,hash,at FROM history ORDER BY id DESC LIMIT 12"),
                                   "industries": db.q("SELECT id,name FROM industries ORDER BY id")})
        if r == ("GET", "history"):
            return self.send(200, {"items": db.q("SELECT kind,label,hash,at FROM history ORDER BY id DESC LIMIT 8")})
        if r == ("GET", "keyword"):
            d = keyword(p)
            remember("キーワード", "、".join(d["keywords"]), "#/keyword?kws=" + quote(",".join(d["keywords"])))
            return self.send(200, d)
        if r == ("GET", "sites"):
            d = sites(p)
            us = [s["input"] for s in d["sites"]]
            remember("競合", "、".join(us), "#/sites?urls=" + quote(",".join(us)))
            return self.send(200, d)
        if r == ("GET", "daily"):
            return self.send(200, S.daily())
        if r == ("GET", "category"):
            cat = p.get("id") if p.get("id") in dict(S.CATEGORIES) else S.CATEGORIES[0][0]
            return self.send(200, {"categories": S.CATEGORIES, "id": cat, **S.category_rising(cat)})
        if r == ("GET", "industries"):
            rows = db.q("SELECT * FROM industries ORDER BY id")
            for x in rows:
                x["keywords"], x["sites"] = json.loads(x["keywords"]), json.loads(x["sites"])
            return self.send(200, {"items": rows})
        if r == ("GET", "industry"):
            return self.send(200, industry(int(p.get("id") or 0)))
        if r == ("POST", "industry"):
            name = (p.get("name") or "").strip()[:60]
            kws, ss = words(p.get("keywords")), []
            for line in (p.get("sites") or "").splitlines()[:10]:
                if line.strip():
                    parts = [x.strip() for x in re.split(r"[,、\t]", line) if x.strip()]
                    if len(parts) != 2:
                        raise S.SourceError(f"「サイト名, URL」の形で入れてください：{line[:40]}")
                    S.clean_domain(parts[1])
                    ss.append({"name": parts[0][:40], "domain": parts[1]})
            if not name or not (kws or ss):
                raise S.SourceError("業界名と、キーワードかサイトのどちらかを入れてください")
            v = (name, json.dumps(kws, ensure_ascii=False), json.dumps(ss, ensure_ascii=False), db.now())
            if p.get("id"):
                db.ex("UPDATE industries SET name=?,keywords=?,sites=?,at=? WHERE id=?", v + (int(p["id"]),))
                return self.send(200, {"id": int(p["id"])})
            return self.send(200, {"id": db.ex("INSERT INTO industries(name,keywords,sites,at) VALUES(?,?,?,?)", v)})
        if r == ("POST", "industry/delete"):
            db.ex("DELETE FROM industries WHERE id=?", (int(p["id"]),))
            return self.send(200, {"ok": True})
        if r == ("GET", "proposals"):
            return self.send(200, {"items": db.q("SELECT id,title,status,at FROM proposals ORDER BY id DESC LIMIT 100"), "ai_note": ai_note(me)})
        if r == ("GET", "proposal"):
            return self.send(200, proposal(int(p.get("id") or 0)))
        if r == ("POST", "proposal"):
            inp = {k: str(p.get(k) or "").strip()[:3000] for k in ("title", "product", "own_url", "competitors", "keywords", "goal", "memo")}
            if not inp["title"] or not (inp["competitors"] or inp["keywords"]):
                raise S.SourceError("案件名と、競合URLかキーワードのどちらかを入れてください")
            pid = db.ex("INSERT INTO proposals(title,input,status,at) VALUES(?,?,'running',?)", (inp["title"], json.dumps(inp, ensure_ascii=False), db.now()))
            threading.Thread(target=make_proposal, args=(pid, inp, ai_ok(me)), daemon=True).start()
            return self.send(200, {"id": pid})
        if r == ("POST", "proposal/retry"):
            d = proposal(int(p["id"]))
            if d["status"] != "running":
                db.ex("UPDATE proposals SET status='running',error=NULL WHERE id=?", (d["id"],))
                threading.Thread(target=make_proposal, args=(d["id"], d["input"], ai_ok(me)), daemon=True).start()
            return self.send(200, {"ok": True})
        if r == ("POST", "proposal/paste"):
            try:
                res = ai.parse(p.get("text"))
            except ai.AIError as e:
                raise S.SourceError(str(e))
            db.ex("UPDATE proposals SET result=?,status='done',error=NULL WHERE id=?", (json.dumps(res, ensure_ascii=False), int(p["id"])))
            return self.send(200, {"ok": True})
        if r == ("POST", "proposal/delete"):
            db.ex("DELETE FROM proposals WHERE id=?", (int(p["id"]),))
            return self.send(200, {"ok": True})
        if path in ("analyses", "analysis") and p.get("kind") not in ("keyword", "sites", "industry", "own"):
            raise S.SourceError("分析の種類が正しくありません")
        if path in ("analyses", "analysis") and p["kind"] == "own":
            C.check(p, admin)
        if r == ("GET", "analyses"):
            rows = db.q("SELECT id,view,question,result,status,error,at,CASE WHEN status='error' THEN prompt END AS prompt FROM analyses WHERE page=? ORDER BY id", (page_key(p["kind"], p),))
            for x in rows:
                x["result"] = json.loads(x["result"]) if x["result"] else None
            return self.send(200, {"items": rows, "ai_note": ai_note(me), "views": list(ai.VIEWS)})
        if r == ("POST", "analysis"):
            view = p.get("view") if p.get("view") in ai.VIEWS else next(iter(ai.VIEWS))
            question, key = (p.get("question") or "").strip()[:1000], page_key(p["kind"], p)
            if db.q1("SELECT id FROM analyses WHERE page=? AND status='running'", (key,)):
                raise S.SourceError("前の分析がまだ終わっていません")
            keep = {k: p.get(k) for k in ("kws", "period", "urls", "id", "ga", "gsc", "days")}
            aid = db.ex("INSERT INTO analyses(page,kind,params,view,question,status,at) VALUES(?,?,?,?,?,'running',?)",
                        (key, p["kind"], json.dumps(keep, ensure_ascii=False), view, question, db.now()))
            threading.Thread(target=make_analysis, args=(aid, p["kind"], keep, view, question, ai_ok(me)), daemon=True).start()
            return self.send(200, {"id": aid})
        if r == ("POST", "analysis/paste"):
            row = db.q1("SELECT question FROM analyses WHERE id=?", (int(p["id"]),)) or {}
            try:
                res = (ai.parse_answer if row.get("question") else ai.parse_analysis)(p.get("text"))
            except ai.AIError as e:
                raise S.SourceError(str(e))
            db.ex("UPDATE analyses SET result=?,status='done',error=NULL WHERE id=?", (json.dumps(res, ensure_ascii=False), int(p["id"])))
            return self.send(200, {"ok": True})
        if r == ("POST", "analysis/delete"):
            db.ex("DELETE FROM analyses WHERE id=?", (int(p["id"]),))
            return self.send(200, {"ok": True})
        if r == ("GET", "volumes"):
            return self.send(200, db.q1("SELECT COUNT(*) AS count, MAX(at) AS at FROM volumes"))
        if r == ("POST", "planner"):
            rows = S.parse_planner(raw)
            db.many("INSERT OR REPLACE INTO volumes VALUES(?,?,?,?,?,?,?)", [(v["keyword"], v["avg"], v["competition"], v["bid_low"],
                    v["bid_high"], json.dumps(v["monthly"]), db.now()) for v in rows])
            return self.send(200, {"count": len(rows)})
        self.send(404, {"error": "見つかりません"})


def main():
    db.init()
    srv = ThreadingHTTPServer((HOST, PORT), H)
    print(f"ExKey リサーチ → http://localhost:{PORT}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
