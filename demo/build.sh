#!/bin/zsh
# 公開版（docs/ → https://ad282.github.io/exkey-research/）を作り直す。画面を直したら実行してpushする
set -e
cd "$(dirname "$0")/.."
mkdir -p docs; cp static/*.css static/*.js demo/demo.js docs/; touch docs/.nojekyll
cat >> docs/style.css <<'C'
#demo{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;padding:9px 20px;background:#fff1da;color:#5c3500;font-size:13px}
#demo a{color:#5c3500}
#demo .btn{margin-left:auto;background:#fff}
C
sed -e 's#href="/style.css"#href="style.css"#' -e 's#src="/#src="#' -e 's#<script src="more.js"></script>#<script src="more.js"></script><script src="demo.js"></script>#' -e 's#<title>#<meta name="robots" content="noindex"><title>#' static/index.html > docs/index.html
sed -i '' -e 's#（Googleトレンド）'"'"'#（見本の数字）'"'"'#g' docs/app.js  # 架空の数字に実在の出所を付けない
