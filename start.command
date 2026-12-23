#!/bin/zsh -l
# ダブルクリックで起動。もう動いていれば画面だけ開く
cd "$(dirname "$0")"
if curl -s -m 2 http://localhost:8870/api/me >/dev/null; then open http://localhost:8870; exit; fi
python3 -c "import requests, bs4" 2>/dev/null || { echo "必要な部品がありません。次を実行してください： python3 -m pip install requests beautifulsoup4"; read -k1; exit 1; }
(sleep 2; open http://localhost:8870) &
python3 app.py
