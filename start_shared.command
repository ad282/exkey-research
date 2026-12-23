#!/bin/zsh -l
# 社内のWi-Fiにいる人が、ユーザー登録して使えるように起動する（ダブルクリック）
cd "$(dirname "$0")"
if curl -s -m 2 http://localhost:8870/api/me | grep -q '"open": true'; then open http://localhost:8870; exit; fi
if curl -s -m 2 http://localhost:8870/api/me >/dev/null; then echo "このMacだけで動くリサーチが起動中です。そちらを閉じてから、もう一度開いてください"; read -k1; exit 1; fi
IP=$(ipconfig getifaddr en0 || ipconfig getifaddr en1)
echo "社内の人に伝えるURL： http://$IP:8870 （このMacが起きている間だけ使えます）"
(sleep 2; open http://localhost:8870) &
RESEARCH_HOST=0.0.0.0 caffeinate -i python3 app.py
