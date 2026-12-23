"""社内ネットワークに公開するときのログイン（ID・パスワード）。このMacだけで使うときは不要。"""
import hashlib
import secrets
import time

import db

COOKIE = "exr_session"
DAYS = 30


def _hash(pw, salt):
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 200_000).hex()


def has_users():
    return db.q1("SELECT id FROM users LIMIT 1") is not None


def create_user(login, name, pw, role="member"):
    login = (login or "").strip()
    if not login or len(pw or "") < 8:
        raise ValueError("IDと、8文字以上のパスワードを入れてください")
    if db.q1("SELECT id FROM users WHERE login=?", (login,)):
        raise ValueError("そのIDはすでに使われています")
    salt = secrets.token_hex(16)
    return db.ex("INSERT INTO users(login,name,pw_hash,salt,role) VALUES(?,?,?,?,?)",
                 (login, name or login, _hash(pw, salt), salt, role))


def check(login, pw):
    u = db.q1("SELECT * FROM users WHERE login=?", ((login or "").strip(),))
    if not u or not secrets.compare_digest(u["pw_hash"], _hash(pw or "", u["salt"])):
        return None
    return u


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
                    WHERE s.token=? AND s.expires>?""", (token(cookie_header), time.time()))


def logout(cookie_header):
    db.ex("DELETE FROM sessions WHERE token=?", (token(cookie_header),))
