#!/usr/bin/env python3
"""テスト用：claude コマンドの代わり。決まった答えを返す。"""
import json, sys
if sys.argv[1:3] == ["auth", "status"]:
    print(json.dumps({"loggedIn": True})); sys.exit()
q = sys.stdin.read()
if "# 質問" in q:
    a = {"answer": "見本の答え\n・1つ目", "basis": ["見本"], "questions": ["次の質問"]}
elif '"headline"' in q:
    a = {"headline": "見本の結論", "findings": [{"title": "t", "detail": "d", "basis": "b", "certainty": "仮説"}], "groups": [{"name": "g", "items": ["a"], "reading": "r"}],
         "actions": [{"title": "a", "detail": "d", "priority": "高", "basis": "b"}], "cautions": ["c"], "questions": ["q"]}
else:
    a = {"summary": "見本のまとめ", "customer": [], "competitor": [], "company": [], "targets": [], "appeals": [], "measures": [], "checks": []}
print(json.dumps({"is_error": False, "result": "```json\n" + json.dumps(a, ensure_ascii=False) + "\n```"}))
