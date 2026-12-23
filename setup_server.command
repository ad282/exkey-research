#!/bin/zsh
# 常時起動のMac（本体）に入れる。2回目以降に実行しても大丈夫（設定のし直しになる）
set -e
export PIP_DISABLE_PIP_VERSION_CHECK=1
cd "$(dirname "$0")"
DIR="$(pwd)"; LABEL="${RESEARCH_LABEL:-jp.exkey.research}"; PORT="${PORT:-8870}"; AG="$HOME/Library/LaunchAgents"
echo "== 1/3 必要な部品を入れています"
command -v python3 >/dev/null || { echo "python3 がありません。https://www.python.org/downloads/ から入れて、もう一度実行してください"; exit 1; }
[ -d .venv ] || python3 -m venv .venv
.venv/bin/python -m pip install -q -r requirements.txt
.venv/bin/python tests/run_tests.py | tail -1

echo "== 2/3 自動起動と自動更新を設定しています"
mkdir -p data "$AG"
CL="$(zsh -lic 'whence -p claude' 2>/dev/null | tail -1 || true)"
XP="/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin"; [ -x "$CL" ] && XP="$(dirname "$CL"):$XP"
plist() { # 名前 追加の設定 実行するもの…
  local f="$AG/$1.plist" extra="$2" name="$1"; shift 2
  { echo '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>'
    echo "<key>Label</key><string>$name</string><key>WorkingDirectory</key><string>$DIR</string><key>RunAtLoad</key><true/>$extra<key>ProgramArguments</key><array>"
    for a in "$@"; do echo "<string>$a</string>"; done
    echo "</array><key>EnvironmentVariables</key><dict><key>PATH</key><string>$XP</string><key>RESEARCH_HOST</key><string>0.0.0.0</string><key>PORT</key><string>$PORT</string><key>RESEARCH_LABEL</key><string>$LABEL</string></dict>"
    echo "<key>StandardOutPath</key><string>$DIR/data/$name.log</string><key>StandardErrorPath</key><string>$DIR/data/$name.log</string></dict></plist>"; } > "$f"
  plutil -lint -s "$f"
  launchctl bootout "gui/$(id -u)/$name" 2>/dev/null || true
  for i in 1 2 3 4 5; do launchctl bootstrap "gui/$(id -u)" "$f" 2>/dev/null && return; sleep 1; done
  echo "自動起動を設定できませんでした（$name）"; exit 1
}
if ! launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1 && nc -z localhost "$PORT" 2>/dev/null; then
  echo "リサーチがすでに手動で起動しています。その画面（ターミナル）を閉じてから、もう一度実行してください"; exit 1
fi
plist "$LABEL" "<key>KeepAlive</key><true/>" /usr/bin/caffeinate -i -s "$DIR/.venv/bin/python" "$DIR/app.py"
plist "$LABEL-update" "<key>StartInterval</key><integer>300</integer>" /bin/zsh "$DIR/update.sh"

echo "== 3/3 起動を確かめています"
for i in {1..20}; do curl -s -m 2 "http://localhost:$PORT/api/me" | grep -q '"open": true' && OK=1 && break; sleep 0.5; done
[ -n "$OK" ] || { echo "起動を確認できませんでした。次の内容を伝えてください"; tail -20 "data/$LABEL.log"; exit 1; }
IP="$(ipconfig getifaddr en0 || ipconfig getifaddr en1 || true)"
echo ""; echo "起動しました。"
echo "・社員に伝えるURL： http://$(scutil --get LocalHostName).local:$PORT"
echo "　（開けないとき： http://$IP:$PORT）"
[ -x "$CL" ] || echo "・Claude Codeがこのユーザーに見つからないため、AI分析は依頼文をコピーして使う形になります"
echo "・「受信接続を許可しますか？」と出たら「許可」を押してください"
echo "・いま開く画面で、最初の管理者を登録してください"
[ -n "$RESEARCH_NO_OPEN" ] || open "http://localhost:$PORT"
