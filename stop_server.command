#!/bin/zsh
# 本体の自動起動と自動更新を止める。もう一度動かすときは setup_server.command
L="${RESEARCH_LABEL:-jp.exkey.research}"
for n in "$L" "$L-update"; do launchctl bootout "gui/$(id -u)/$n" 2>/dev/null && echo "止めました：$n"; rm -f "$HOME/Library/LaunchAgents/$n.plist"; done
echo "調べた内容（data フォルダ）は残っています"
