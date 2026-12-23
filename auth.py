"""社内ネットワークに公開するときのログイン（ID・パスワード）。このMacだけで使うときは不要。"""
import hashlib
import os
import re
import secrets
import time

import db

COOKIE = "exr_session"
DAYS = 30
DOMAIN = os.environ.get("RESEARCH_DOMAIN", "exkey.jp")  # 登録を申請できるメールの範囲
_fails = {}


def _hash(pw, salt):
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 200_000).hex()


def has_users():
    return db.q1("SELECT id FROM users LIMIT 1") is not None


def create_user(login, name, pw, role="member", status="active"):
    login = (login or "").strip().lower()
    if not login or len(pw or "") < 8:
        raise ValueError("IDと、8文字以上のパスワードを入れてください")
    if db.q1("SELECT id FROM users WHERE login=?", (login,)):
        raise ValueError("そのIDはすでに使われています")
    salt = secrets.token_hex(16)
    return db.ex("INSERT INTO users(login,name,pw_hash,salt,role,status) VALUES(?,?,?,?,?,?)",
                 (login, (name or login).strip()[:40], _hash(pw, salt), salt, role, status))


def signup(login, name, pw):
    """社員が自分で申請する。管理者が承認するまでは入れない。"""
    login = (login or "").strip().lower()
    if not re.fullmatch(r"[a-z0-9._+-]+@" + re.escape(DOMAIN), login):
        raise ValueError(f"@{DOMAIN} のメールアドレスで登録してください")
    if not (name or "").strip():
        raise ValueError("名前を入れてください")
    if db.q1("SELECT COUNT(*) AS n FROM users WHERE status='pending'")["n"] >= 50:
        raise ValueError("承認待ちが多いため、管理者に連絡してください")
    return create_user(login, name, pw, "member", "pending")


def check(login, pw, ip=""):
    """続けて間違えたら10分止める"""
    login, now = (login or "").strip().lower(), time.time()
    keys = [("a", ip, login, 8), ("b", ip, "", 30)]
    for k in keys:
        _fails[k] = [t for t in _fails.get(k, []) if t > now - 600]
        if len(_fails[k]) >= k[3]:
            raise ValueError("続けて間違えたため、10分ほど待ってからお試しください")
    u = db.q1("SELECT * FROM users WHERE login=?", (login,))
    if not secrets.compare_digest(u["pw_hash"] if u else "", _hash(pw or "", u["salt"] if u else "x")):
        for k in keys:
            _fails[k].append(now)
        return None
    _fails.pop(keys[0], None)
    if u["status"] != "active":
        raise ValueError("管理者の承認待ちです。承認されるとログインできます")
    return u


def users():
    return db.q("SELECT id,login,name,role,status FROM users ORDER BY status DESC,id")


def approve(uid):
    db.ex("UPDATE users SET status='active' WHERE id=?", (uid,))


def remove(uid):
    db.ex("DELETE FROM sessions WHERE user_id=?", (uid,))
    db.ex("DELETE FROM users WHERE id=?", (uid,))


def new_session(uid):
    tok = secrets.token_urlsafe(32)
    db.ex("DELETE FROM sessions WHERE expires<?", (time.time(),))
    db.ex("INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)", (tok, uid, time.time() + DAYS * 86400))
    return tok


def token(cookie_header):
    for part in (cookie_header or "").split(";"):
        k, _, v = part.strip().partition("=")
        if k == COOKIE:
            return v
    return ""


def user(cookie_header):
    return db.q1("""SELECT u.id,u.login,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id
                    WHERE s.token=? AND s.expires>? AND u.status='active'""", (token(cookie_header), time.time()))


def logout(cookie_header):
    db.ex("DELETE FROM sessions WHERE token=?", (token(cookie_header),))
