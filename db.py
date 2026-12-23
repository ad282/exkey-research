"""保存まわり（SQLite）。取得結果のキャッシュ・履歴・業界・提案・キーワードプランナーの検索数を持つ。"""
import json
import os
import sqlite3
import threading
import time
from datetime import datetime

PATH = os.environ.get("RESEARCH_DB") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "research.db")
_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS cache(key TEXT PRIMARY KEY, body TEXT, at REAL);
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY, kind TEXT, label TEXT, hash TEXT UNIQUE, at TEXT);
CREATE TABLE IF NOT EXISTS industries(id INTEGER PRIMARY KEY, name TEXT, keywords TEXT, sites TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS proposals(id INTEGER PRIMARY KEY, title TEXT, input TEXT, material TEXT, result TEXT,
  status TEXT, error TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS analyses(id INTEGER PRIMARY KEY, page TEXT, kind TEXT, params TEXT, view TEXT, question TEXT,
  prompt TEXT, result TEXT, status TEXT, error TEXT, at TEXT);
CREATE INDEX IF NOT EXISTS analyses_page ON analyses(page);
CREATE TABLE IF NOT EXISTS volumes(keyword TEXT PRIMARY KEY, avg INTEGER, competition TEXT, bid_low REAL, bid_high REAL,
  monthly TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, login TEXT UNIQUE, name TEXT, pw_hash TEXT, salt TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS traffic_auto(domain TEXT PRIMARY KEY, body TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS traffic_manual(domain TEXT PRIMARY KEY, source TEXT, month TEXT, organic INTEGER, google INTEGER, meta INTEGER,
  meta_ads INTEGER, at TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER, expires REAL);
"""


def now():
    return datetime.now().strftime("%Y-%m-%d %H:%M")


def _conn():
    c = sqlite3.connect(PATH, timeout=20)
    c.row_factory = sqlite3.Row
    return c


def init():
    os.makedirs(os.path.dirname(PATH), exist_ok=True)
    c = _conn()
    os.chmod(PATH, 0o600)  # 接続情報が入るので、本人以外は読めないようにする
    c.executescript(SCHEMA)
    if "status" not in [r["name"] for r in c.execute("PRAGMA table_info(users)")]:
        c.execute("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
    # 途中で止まった提案は「作成中」のまま残さない
    c.execute("UPDATE proposals SET status='error',error='アプリが途中で止まりました。もう一度作成してください' WHERE status='running'")
    c.execute("UPDATE analyses SET status='error',error='アプリが途中で止まりました。もう一度お試しください' WHERE status='running'")
    c.commit()
    c.close()


def q(sql, args=()):
    c = _conn()
    try:
        return [dict(r) for r in c.execute(sql, args).fetchall()]
    finally:
        c.close()


def q1(sql, args=()):
    r = q(sql, args)
    return r[0] if r else None


def ex(sql, args=()):
    with _lock:
        c = _conn()
        try:
            cur = c.execute(sql, args)
            c.commit()
            return cur.lastrowid
        finally:
            c.close()


def many(sql, rows):
    with _lock:
        c = _conn()
        try:
            c.executemany(sql, rows)
            c.commit()
        finally:
            c.close()


def cached(key, hours, fn):
    """期限内なら保存済みを返す。取得に失敗したら、古い保存分があればそれを返す（staleの印つき）。"""
    row = q1("SELECT body,at FROM cache WHERE key=?", (key,))
    if row and time.time() - row["at"] < hours * 3600:
        return json.loads(row["body"])
    try:
        val = fn()
    except Exception:
        if row:
            old = json.loads(row["body"])
            if isinstance(old, dict):
                old["stale"] = datetime.fromtimestamp(row["at"]).strftime("%Y-%m-%d %H:%M")
            return old
        raise
    ex("INSERT OR REPLACE INTO cache(key,body,at) VALUES(?,?,?)", (key, json.dumps(val, ensure_ascii=False), time.time()))
    return val
