#!/bin/zsh
# 本体で5分おきに動く。GitHubの新しい版を取り込み、確認に通ったときだけ入れ替える（だめなら元の版に戻す）
export PIP_DISABLE_PIP_VERSION_CHECK=1
cd "$(dirname "$0")" || exit 1
say() { echo "$(date '+%m-%d %H:%M') $1"; }
git fetch -q origin main || { say "GitHubにつながりません"; exit 0; }
OLD=$(git rev-parse HEAD); NEW=$(git rev-parse origin/main)
[ "$OLD" = "$NEW" ] && exit 0
[ "$(cat data/update_ng.txt 2>/dev/null)" = "$NEW" ] && exit 0
[ -z "$(git status --porcelain --untracked-files=no)" ] || { say "このMacで直接直した変更があるため、取り込みを保留"; exit 0; }
[ "$(sqlite3 data/research.db "SELECT (SELECT COUNT(*) FROM analyses WHERE status='running')+(SELECT COUNT(*) FROM proposals WHERE status='running')" 2>/dev/null || echo 0)" = "0" ] || { say "AI分析の実行中のため、次回に取り込み"; exit 0; }
back() { git reset -q --hard "$OLD"; .venv/bin/python -m pip install -q -r requirements.txt; echo "$NEW" > data/update_ng.txt; say "$1。元の版に戻しました"; }
restart() { launchctl kickstart -k "gui/$(id -u)/$RESEARCH_LABEL"; for i in {1..20}; do sleep 0.5; curl -s -m 2 "http://localhost:$PORT/api/me" | grep -q '"open": true' && return 0; done; return 1; }
git merge -q --ff-only origin/main || { say "取り込めません（履歴が違います）"; exit 0; }
if ! .venv/bin/python -m pip install -q -r requirements.txt || ! .venv/bin/python tests/run_tests.py > data/update_test.log 2>&1; then back "確認に通りませんでした"; exit 0; fi
if restart; then say "新しい版にしました（$(git log -1 --format='%h %s')）"; else back "起動しませんでした"; restart; fi
