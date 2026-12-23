const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const main = $('#main');
let me = null, run = 0, cards = [];

async function api(path, body, raw) {
  const o = body || raw ? {method: 'POST', headers: {'X-App': '1', 'Content-Type': raw ? 'application/octet-stream' : 'application/json'}, body: raw || JSON.stringify(body)} : {};
  let r;
  try { r = await fetch('/api/' + path, o); } catch { throw Error('アプリにつながりません。起動しているか確認してください'); }
  const d = await r.json();
  if (r.status === 401 && path !== 'login') { showLogin(); throw Error('ログインしてください'); }
  if (!r.ok) throw Error(d.error || 'エラーが出ました');
  return d;
}
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); };
const link = u => /^https?:\/\//.test(u || '') ? esc(u) : '#';
const list = s => [...new Set(String(s || '').split(/[,、\n]/).map(x => x.trim()).filter(Boolean))].slice(0, 5);
const go = (p, o) => { const h = '#/' + p + (o ? '?' + new URLSearchParams(o) : ''); location.hash === h ? render() : location.hash = h; };
const loading = m => `<div class="load"><i><u></u><u></u><u></u><u></u></i>${esc(m)}</div>`;
const err = m => `<p class="err">${esc(m)}</p>`;
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(h => `<th class="${h[1] || ''}">${esc(h[0])}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${head[i][1] || ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

/* 見出し・説明・CSV・表切り替えつきの枠。data = {head:[], rows:[[]]} を渡すとCSVと表が使える */
function card(title, sub, body, {data, wide, chart} = {}) {
  const id = cards.push({title, data, body}) - 1;
  return `<section class="card ${wide ? 'wide' : ''}" data-card="${id}"><header><div><h3>${esc(title)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
  ${data ? `<div class="tools">${chart ? `<button class="btn mini" data-act="table">表で見る</button>` : ''}<button class="btn mini" data-act="csv">CSV</button></div>` : ''}</header><div class="body">${body}</div></section>`;
}
function saveFile(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// 表計算ソフトで式として動かないよう、先頭の記号には ' を付ける
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && isNaN(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; };

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b) {
    const c = b.closest('[data-card]'), d = cards[c.dataset.card];
    if (b.dataset.act === 'csv') saveFile(d.title + '.csv', '\ufeff' + [d.data.head, ...d.data.rows].map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv');
    else { const t = b.textContent === '表で見る'; b.textContent = t ? 'グラフで見る' : '表で見る'; $('.body', c).innerHTML = t ? table(d.data.head.map(h => [h]), d.data.rows) : d.body; }
  }
  const k = e.target.closest('[data-kw]');
  if (k) go('keyword', {kws: k.dataset.kw});
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset?.kw) go('keyword', {kws: e.target.dataset.kw}); });

const NAV = [['', 'ホーム'], ['keyword', 'キーワード分析'], ['sites', '競合分析'], ['industry', '業界分析'], ['trend', 'トレンド'], ['own', '自社サイト分析'], ['proposals', '提案づくり'], ['settings', '設定・データ取込']];
const ICON = {'': 'M3 11l9-7 9 7M6 9.5V20h12V9.5', keyword: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16.2 16.2L21 21', sites: 'M4 5h7v14H4zM13 9h7v10h-7z', industry: 'M4 20V4M4 20h16M9 15h.01M13 9h.01M17 12h.01', trend: 'M3 17l6-6 4 4 8-9M15 6h6v6', own: 'M3 12h4l3-7 4 14 3-7h4', proposals: 'M6 3h9l4 4v14H6zM9 12h7M9 16h5', settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4'};
function nav(cur) {
  $('#nav').innerHTML = `<a class="brand" href="#/" aria-label="ExKey リサーチ ホーム"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#bfe8d6"/><path d="M8 23v-7M14 23V9M20 23v-9" stroke="#0b2a23" stroke-width="3.6" stroke-linecap="round"/><circle cx="24.5" cy="8.5" r="2.8" fill="#ff6a45"/></svg><span>ExKey リサーチ</span></a>
    <button class="find" id="find">すぐ調べる <kbd>${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl '}K</kbd></button>` + NAV.map(([p, n]) => { const on = cur === p || (cur === 'proposal' && p === 'proposals'); return `<a class="item ${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''} href="#/${p}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[p]}"/></svg>${n}</a>`; }).join('') +
    `<div class="foot">${me?.name ? esc(me.name) + ' <button class="btn mini" id="out">ログアウト</button>' : window.DEMO ? '見本データの公開版' : 'このMacだけで動作中'}</div>`;
  $('#find').onclick = openFind;
  $('#out')?.addEventListener('click', async () => { await api('logout', {}); location.reload(); });
}

/* 1つの検索窓：URLなら競合分析、それ以外はキーワード分析へ */
const isUrl = s => /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(s);
const omniHtml = '<form class="omni"><input type="text" name="v" aria-label="キーワードまたはサイトのURL" placeholder="キーワードか、サイトのURL" autocomplete="off" required><button class="btn main">調べる</button></form><div class="guess" aria-live="polite"></div>';
function omni(box, done) {
  const f = $('.omni', box), g = $('.guess', box), hint = 'カンマで区切ると、5つまで並べて比べられます';
  const kind = () => { const l = list(f.v.value); return l.length && l.every(isUrl) ? 'sites' : 'keyword'; };
  g.textContent = hint;
  f.v.oninput = () => { const l = list(f.v.value); g.textContent = !l.length ? hint : kind() === 'sites' ? `${l.length}つのサイトの競合分析をします` : `${l.length}語のキーワード分析をします`; };
  f.onsubmit = e => { e.preventDefault(); const l = list(f.v.value).join(','); if (!l) return; done?.(); kind() === 'sites' ? go('sites', {urls: l}) : go('keyword', {kws: l}); };
}
async function openFind() {
  if (!me || $('dialog')) return;
  const d = document.createElement('dialog'); d.setAttribute('aria-label', 'すぐ調べる');
  d.innerHTML = omniHtml + '<div class="recent"></div>'; document.body.append(d);
  d.onclose = () => d.remove(); d.onclick = e => { if (e.target === d || e.target.closest('a')) d.close(); };
  omni(d, () => d.close()); d.showModal(); $('input', d).focus();
  try { const h = await api('history'); if (h.items.length && d.isConnected) $('.recent', d).innerHTML = `<p class="small" style="margin:14px 0 0">最近調べたもの</p>${histList(h.items)}`; } catch {}
}
const histList = h => `<ul class="list">${h.map(x => `<li><span class="tag">${esc(x.kind)}</span><a class="grow" href="${esc(x.hash)}">${esc(x.label)}</a><span class="small">${esc(x.at.slice(5))}</span></li>`).join('')}</ul>`;
document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openFind(); } });

const kpis = a => `<div class="kpis">${a.map(([l, v, s]) => `<div class="kpi"><span>${esc(l)}</span><b class="${/[ぁ-んァ-ヶ一-龠]{3}/.test(v) ? 't' : ''}">${esc(v)}</b><small>${esc(s)}</small></div>`).join('')}</div>`;
/* 直近とその前を比べた増減（％） */
const change = v => { const h = Math.floor(v.length / 2), a = x => x.reduce((p, c) => p + c, 0) / (x.length || 1), p = a(v.slice(0, h)), n = a(v.slice(h)); return p ? Math.round((n / p - 1) * 100) : null; };
const pct = n => n == null ? '—' : (n > 0 ? '+' : '') + n + '%';
function jump() {
  const c = $$('#r .card[data-card]'); if (c.length < 4) return '';
  const j = document.createElement('nav'); j.className = 'jump'; j.setAttribute('aria-label', '項目へ移動');
  c.forEach(x => { const b = document.createElement('button'); b.textContent = $('h3', x).textContent; b.onclick = () => x.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'}); j.append(b); });
  const k = $('#r .kpis'); k ? k.after(j) : $('#r').prepend(j);
}
/* データ／AI分析の切り替え */
function tabs() {
  const s = $('#seg'); s.innerHTML = '<div class="seg noprint" role="tablist"><button role="tab" aria-selected="true" data-t="r">データ</button><button role="tab" aria-selected="false" data-t="ai">AI分析<i hidden></i></button></div>';
  const show = t => { $$('button', s).forEach(b => b.setAttribute('aria-selected', b.dataset.t === t)); $('#r').hidden = t !== 'r'; $('#ai').hidden = t !== 'ai'; };
  $$('button', s).forEach(b => b.onclick = () => show(b.dataset.t)); show('r');
}

const PAGES = {
  async ''(p, ok) {
    main.innerHTML = `<section class="hero"><svg class="bg" viewBox="0 0 1200 400" preserveAspectRatio="none" aria-hidden="true"></svg><h1>市場の動きを、<br>提案の根拠に変える。</h1><p>検索の動き、競合サイトの訴求、業界での立ち位置を調べて、AIが分析から提案の下書きまでまとめます。</p>${omniHtml}<div class="hot"></div></section>
      <div class="grid" id="h2">${loading('今日の急上昇を読み込んでいます')}</div>`;
    omni(main);
    const d = await api('home'); if (!ok()) return;
    if (d.line?.length) { const n = d.line.length - 1; $('.hero .bg').innerHTML = `<path class="draw" pathLength="1" fill="none" stroke="#bfe8d6" stroke-width="2" vector-effect="non-scaling-stroke" d="M${d.line.map((v, i) => `${(i / n * 1200).toFixed(1)} ${(385 - v * 2.6).toFixed(1)}`).join('L')}"/>`; }
    const day = d.daily.items || [];
    if (day.length) $('.hot').innerHTML = '<span>いま急上昇</span>' + day.slice(0, 5).map(i => `<button data-kw="${esc(i.word)}">${esc(i.word)}</button>`).join('');
    $('#h2').innerHTML = card('最近調べたもの', '', d.history.length ? histList(d.history.slice(0, 7)) : '<p class="empty">調べた内容がここに残ります</p>') +
      card('登録した業界', '検索需要と各社の立ち位置を見られます', `<ul class="list">${d.industries.map(i => `<li><a class="grow" href="#/industry?id=${i.id}">${esc(i.name)}</a></li>`).join('')}</ul><a class="btn" style="margin-top:12px" href="#/industry?edit=new">業界を登録する</a>`) +
      card('今日の急上昇', 'Googleで検索が急に増えている語（日本）', d.daily.error ? err(d.daily.error) : `<ul class="list">${day.slice(0, 8).map((i, n) => `<li><span class="no">${n + 1}</span><span class="grow"><a href="#" onclick="return false" data-kw="${esc(i.word)}">${esc(i.word)}</a><span class="basis">${esc(i.news)}</span></span><span class="small">${esc(i.traffic)}</span></li>`).join('')}</ul>`, {wide: true});
  },

  async keyword(p, ok) {
    const kws = list(p.kws), per = ['3m', '12m', '5y'].includes(p.period) ? p.period : '12m';
    main.innerHTML = `<h1>キーワード分析</h1><form class="bar noprint"><label>キーワード <span class="small">カンマ区切りで5語まで比較できます</span><input type="text" name="kws" value="${esc(kws.join(', '))}" placeholder="例：蓄電池, 太陽光発電" required></label>
      <label style="flex:none;min-width:130px">期間<select name="period">${[['3m', '直近3か月'], ['12m', '直近1年'], ['5y', '直近5年']].map(([v, n]) => `<option value="${v}" ${v === per ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button class="btn main">調べる</button></form><div id="seg"></div><div id="ai" hidden></div><div id="r"></div>`;
    $('form', main).onsubmit = e => { e.preventDefault(); go('keyword', {kws: list(e.target.kws.value).join(','), period: e.target.period.value}); };
    if (!kws.length) { $('#r').innerHTML = '<p class="empty">キーワードを入れて「調べる」を押してください</p>'; return; }
    $('#r').innerHTML = loading('検索の動きと掛け合わせワードを集めています（10〜30秒ほど）');
    const d = await api('keyword?' + new URLSearchParams({kws: kws.join(','), period: per})); if (!ok()) return;
    showKeyword(d, 0); aiPanel('keyword', {kws: kws.join(','), period: per}, ok);
  },

  async sites(p, ok) {
    const urls = list(p.urls);
    main.innerHTML = `<h1>競合分析</h1><form class="bar noprint"><label>サイトのURL <span class="small">カンマ区切りで5つまで。LPのURLも入れられます</span><input type="text" name="urls" value="${esc(urls.join(', '))}" placeholder="例：tainavi.com, solar-partners.jp" required></label><button class="btn main">比べる</button></form><div id="seg"></div><div id="ai" hidden></div><div id="r"></div>`;
    $('form', main).onsubmit = e => { e.preventDefault(); go('sites', {urls: list(e.target.urls.value).join(',')}); };
    if (!urls.length) { $('#r').innerHTML = '<p class="empty">自社と競合のURLを入れて「比べる」を押してください</p>'; return; }
    $('#r').innerHTML = loading('各サイトの公開ページを読んでいます（10〜40秒ほど）');
    const d = await api('sites?' + new URLSearchParams({urls: urls.join(',')})); if (!ok()) return;
    showSites(d.sites); trafficCard(urls, ok).catch(x => { if (ok()) $('#traffic').innerHTML = err(x.message); }); if (d.sites.some(s => !s.error)) aiPanel('sites', {urls: urls.join(',')}, ok);
  },

  async industry(p, ok) {
    main.innerHTML = loading('読み込んでいます');
    const {items} = await api('industries'); if (!ok()) return;
    const cur = items.find(i => i.id == p.id), edit = p.edit || !items.length;
    main.innerHTML = `<h1>業界分析</h1><p class="lead">調べたい業界を、代表的なキーワードと主なサイトで登録します。検索需要の動きと、各社の立ち位置が見られます。</p>
      <div class="row noprint" style="margin-bottom:18px"><div class="chips">${items.map(i => `<a class="chip ${i.id == p.id && !p.edit ? 'on' : ''}" href="#/industry?id=${i.id}">${esc(i.name)}</a>`).join('')}</div><a class="btn mini" href="#/industry?edit=new">＋ 業界を登録</a></div><div id="seg"></div><div id="ai" hidden></div><div id="r"></div>`;
    if (edit) return industryForm(cur);
    if (!cur) { $('#r').innerHTML = '<p class="empty">上から業界を選んでください</p>'; return; }
    $('#r').innerHTML = loading('業界の検索需要と各サイトを調べています（初回は1分ほど）');
    const d = await api('industry?id=' + cur.id); if (!ok()) return;
    showIndustry(d); aiPanel('industry', {id: d.id}, ok);
  },

  async trend(p, ok) {
    main.innerHTML = `<h1>トレンド</h1><p class="lead">いま検索が増えている語を、今日の話題とジャンル別で確認できます。</p><div id="r">${loading('急上昇を集めています')}</div>`;
    const [day, cat] = await Promise.all([api('daily').catch(e => ({error: e.message})), api('category?id=' + (p.cat || '')).catch(e => ({error: e.message}))]); if (!ok()) return;
    const kwRows = l => l?.length ? `<div class="scroll"><table><tbody>${l.map(x => `<tr><td><a href="#" onclick="return false" data-kw="${esc(x.query)}">${esc(x.query)}</a></td><td class="n">${esc(x.label)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">データがありません</p>';
    const data = l => ({head: ['キーワード', '値'], rows: (l || []).map(x => [x.query, x.label])});
    $('#r').innerHTML = (cat.error ? err(cat.error) : `<h2 style="margin-top:0">ジャンル別（直近3か月）</h2><div class="chips noprint" style="margin-bottom:14px">${cat.categories.map(([i, n]) => `<a class="chip ${i === cat.id ? 'on' : ''}" href="#/trend?cat=${i}">${esc(n)}</a>`).join('')}</div>
      <div class="grid">${card('急上昇ワード', 'その前の3か月と比べた検索の増え方', kwRows(cat.rising), {data: data(cat.rising)})}${card('よく検索される語', '最も多い語を100とした相対値', kwRows(cat.top), {data: data(cat.top)})}</div>`) +
      `<h2>今日の急上昇</h2>` + (day.error ? err(day.error) : card('日本で急に検索されている語', '検索数はGoogleが示すおおよその値', `<div class="scroll"><table><thead><tr><th>キーワード</th><th class="n">検索数</th><th>関連ニュース</th></tr></thead><tbody>${day.items.map(i => `<tr><td><a href="#" onclick="return false" data-kw="${esc(i.word)}">${esc(i.word)}</a></td><td class="n">${esc(i.traffic)}</td><td><a href="${link(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.news)}</a> <span class="small">${esc(i.source)}</span></td></tr>`).join('')}</tbody></table></div>`, {data: {head: ['キーワード', '検索数', 'ニュース', 'URL'], rows: day.items.map(i => [i.word, i.traffic, i.news, i.url])}}));
  },

  async proposals(p, ok) {
    main.innerHTML = loading('読み込んでいます');
    const d = await api('proposals'); if (!ok()) return;
    main.innerHTML = `<h1>提案づくり</h1><p class="lead">競合とキーワードを自動で調べ、3C・ターゲット・訴求・施策案の下書きをAIがまとめます。</p>
      ${d.ai_note ? `<p class="note">${esc(d.ai_note)}</p>` : ''}
      <div class="grid"><form class="card form"><label>案件名<input type="text" name="title" required placeholder="例：〇〇様 蓄電池の集客提案"></label><label>商材・サービス<input type="text" name="product" placeholder="例：家庭用蓄電池の販売・施工"></label>
      <label>自社（お客様）サイトのURL<input type="text" name="own_url" placeholder="example.co.jp"></label><label>競合サイトのURL <span class="small">1行に1つ、5つまで</span><textarea name="competitors"></textarea></label>
      <label>キーワード <span class="small">カンマ区切りで5語まで</span><input type="text" name="keywords"></label><label>目的・目標<input type="text" name="goal" placeholder="例：資料請求を月50件"></label>
      <label>補足 <span class="small">予算、エリア、強みなど</span><textarea name="memo"></textarea></label><button class="btn main">調べて下書きを作る</button></form>
      <div>${card('作った提案', '', d.items.length ? `<ul class="list">${d.items.map(i => `<li><a class="grow" href="#/proposal?id=${i.id}">${esc(i.title)}</a><span class="small">${{running: '作成中', done: '完成', error: '未完成'}[i.status]}　${esc(i.at.slice(5))}</span></li>`).join('')}</ul>` : '<p class="empty">まだありません</p>')}</div></div>`;
    $('form', main).onsubmit = async e => {
      e.preventDefault(); const b = $('button', e.target); b.disabled = true;
      try { const r = await api('proposal', Object.fromEntries(new FormData(e.target))); go('proposal', {id: r.id}); } catch (x) { toast(x.message); b.disabled = false; }
    };
  },

  async proposal(p, ok) {
    main.innerHTML = loading('読み込んでいます');
    let d;
    while (true) {
      d = await api('proposal?id=' + encodeURIComponent(p.id)); if (!ok()) return;
      if (d.status !== 'running') break;
      main.innerHTML = `<h1>${esc(d.title)}</h1>` + loading(d.material ? 'AIが提案をまとめています（1〜3分ほど）' : '競合とキーワードを調べています（1分ほど）') + '<p class="empty">ほかの画面に移っても作成は続きます</p>';
      await new Promise(r => setTimeout(r, 2500)); if (!ok()) return;
    }
    showProposal(d);
  },

  async settings(p, ok) {
    const v = await api('volumes'); if (!ok()) return;
    main.innerHTML = `<h1>設定・データ取込</h1><div class="grid">
      ${card('月間検索数の取込', 'Google広告のキーワードプランナーで書き出したCSVを入れると、キーワード分析に実際の検索数が出ます', `<p class="small">いま ${num(v.count)} 語を保存中${v.at ? `（最終 ${esc(v.at)}）` : ''}</p><input type="file" id="csv" accept=".csv,.tsv,.txt" aria-label="キーワードプランナーのCSV"><ol class="plain small" style="margin-top:14px"><li>Google広告の「ツール」→「キーワードプランナー」を開く</li><li>「新しいキーワードを見つける」で語を入れる</li><li>右上の「キーワード候補をダウンロード」→「.csv」を選ぶ</li><li>そのファイルをここで選ぶ</li></ol>`)}
      ${card('このアプリの数字について', '', `<ul class="plain"><li><b>検索の強さ</b>：選んだ語と期間の中の最大を100とした相対値です。検索回数ではありません（Googleトレンド）。</li><li><b>サイト規模の順位</b>：世界のサイトの中での順位です。訪問者数ではなく、海外や別サービスの影響も受けます（Tranco）。</li><li><b>広告タグ</b>：サイトに設置された計測タグです。いま広告を出しているとは限りません。</li><li><b>出せない数字</b>：競合の訪問者の性別・年代・年収と、Meta広告からの流入の自動取得には対応していません。</li><li><b>流入の推定</b>：検索順位と検索数から計算した目安で、実測ではありません。</li></ul>`)}
</div><div class="grid" id="more" style="margin-top:18px"></div>`;
    $('#csv').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const r = await api('planner', null, await f.arrayBuffer()); toast(`${num(r.count)}語の検索数を取り込みました`); render(); } catch (x) { toast(x.message); e.target.value = ''; }
    };
    await settingsMore(p, ok);
  },
};

/* AIの分析欄：見方を選んで詳しい分析、続けて質問 */
function analysisText(x) {
  const r = x.result;
  if (x.question) return `Q. ${x.question}\n\n${r.answer}\n\n根拠：${r.basis.join('、')}\n`;
  return `【AI分析：${x.view}】\n${r.headline}\n\n■ 分かったこと\n${r.findings.map(f => `・${f.title}（${f.certainty || ''}）\n  ${f.detail}\n  根拠：${f.basis || '—'}`).join('\n')}\n\n■ まとまり\n${r.groups.map(g => `・${g.name}：${g.items.join('、')}\n  ${g.reading}`).join('\n')}\n\n■ 打ち手\n${r.actions.map(a => `・【${a.priority}】${a.title}\n  ${a.detail}\n  根拠：${a.basis || '—'}`).join('\n')}\n\n■ 注意点\n${r.cautions.map(c => '・' + c).join('\n')}\n`;
}
function analysisBody(x) {
  const r = x.result;
  if (x.status === 'running') return loading(x.question ? 'AIが答えを考えています（30秒ほど）' : 'AIがデータを詳しく読んでいます（1〜3分ほど）');
  if (!r) return err(x.error) + (x.prompt ? `<div class="form"><p class="small" style="margin:0">依頼文をコピーしてClaudeに貼り、返ってきた答えを下に貼り付けると、ここに分析として表示します。</p><div><button class="btn" data-ai="prompt" data-id="${x.id}">依頼文をコピー</button></div><label>Claudeの答え<textarea data-ans="${x.id}"></textarea></label><div><button class="btn" data-ai="paste" data-id="${x.id}">分析にする</button></div></div>` : '');
  const qs = r.questions.length ? `<div class="noprint" style="margin-top:16px"><p class="small" style="margin:0 0 6px">続けて聞く</p><div class="chips">${r.questions.map(q => `<button class="chip" data-ask="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>` : '';
  if (x.question) return `<p class="ans">${esc(r.answer)}</p>${r.basis.length ? `<span class="basis">根拠：${esc(r.basis.join('、'))}</span>` : ''}${qs}`;
  return `<p class="sum">${esc(r.headline)}</p><h4>分かったこと</h4><ul class="points">${r.findings.map(f => `<li><b>${esc(f.title)}</b> <span class="tag">${esc(f.certainty || '仮説')}</span><br>${esc(f.detail)}<span class="basis">根拠：${esc(f.basis || '—')}</span></li>`).join('')}</ul>
    ${r.groups.length ? `<h4>まとまりごとの読み取り</h4><div class="scroll" style="max-height:none"><table><thead><tr><th>まとまり</th><th>語・サイト</th><th>読み取れること</th></tr></thead><tbody>${r.groups.map(g => `<tr><td style="min-width:110px"><b>${esc(g.name)}</b></td><td>${g.items.map(i => `<span class="tag">${esc(i)}</span>`).join('')}</td><td style="min-width:180px">${esc(g.reading)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <h4>打ち手</h4><div class="scroll" style="max-height:none"><table><thead><tr><th>優先度</th><th>打ち手</th><th>具体的なやり方</th></tr></thead><tbody>${r.actions.map(a => `<tr><td>${esc(a.priority)}</td><td style="min-width:130px"><b>${esc(a.title)}</b></td><td style="min-width:200px">${esc(a.detail)}<span class="basis">根拠：${esc(a.basis || '—')}</span></td></tr>`).join('')}</tbody></table></div>
    ${r.cautions.length ? `<h4>注意点</h4><ul class="points">${r.cautions.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}${qs}`;
}
async function aiPanel(kind, params, ok) {
  let view = '総合', d = await api('analyses?' + new URLSearchParams({kind, ...params})); if (!ok()) return;
  const box = $('#ai'); tabs();
  const post = async (path, body) => { try { await api(path, body); await load(); return true; } catch (x) { toast(x.message); } };
  const ask = q => post('analysis', {kind, ...params, view, question: q});
  const draw = () => {
    const badge = $('#seg i'); badge.hidden = !d.items.length; badge.textContent = d.items.length;
    const busy = d.items.some(x => x.status === 'running'), last = d.items.at(-1);
    box.innerHTML = `<section class="card aibox"><header><div><h3>AIの詳しい分析</h3><p>この画面のデータをAIが読み、分かったこと・理由・打ち手をまとめます。見方を選べます</p></div></header>
      ${d.ai_note ? `<p class="note">${esc(d.ai_note)}</p>` : ''}
      <div class="row noprint"><div class="chips">${d.views.map(v => `<button class="chip ${v === view ? 'on' : ''}" aria-pressed="${v === view}" data-view="${esc(v)}">${esc(v)}</button>`).join('')}</div><button class="btn main" data-ai="run" ${busy ? 'disabled' : ''}>分析する</button></div>
      ${d.items.map(x => `<details class="ana" ${x === last ? 'open' : ''}><summary>${esc(x.question ? '質問：' + x.question : 'AI分析：' + x.view)} <span class="small">${esc(x.at.slice(5))}</span></summary><div>${analysisBody(x)}${x.status === 'running' ? '' : `<div class="row noprint" style="margin-top:14px">${x.result ? `<button class="btn mini" data-ai="copy" data-id="${x.id}">文章をコピー</button>` : ''}<button class="btn mini" data-ai="del" data-id="${x.id}">削除</button></div>`}</div></details>`).join('')}
      <form class="bar noprint" style="margin:16px 0 0"><label>このデータについて質問する<input type="text" name="q" required placeholder="例：広告で最初に狙うべき語は？その理由も"></label><button class="btn" ${busy ? 'disabled' : ''}>聞く</button></form></section>`;
    $('form', box).onsubmit = e => { e.preventDefault(); ask(e.target.q.value); };
  };
  const load = async () => {
    d = await api('analyses?' + new URLSearchParams({kind, ...params})); if (!ok()) return;
    const typed = $('form input', box)?.value; draw(); if (typed && !d.items.some(x => x.question === typed)) $('form input', box).value = typed;
    if (d.items.some(x => x.status === 'running')) { clearTimeout(aiPanel.t); aiPanel.t = setTimeout(() => { if (ok()) poll().catch(x => toast(x.message)); }, 2500); }
  };
  // 終わるまでは描き直さない（入力中の文字やカーソルを保つため）
  const poll = async () => {
    const n = await api('analyses?' + new URLSearchParams({kind, ...params})); if (!ok()) return;
    if (n.items.some(x => x.status === 'running')) aiPanel.t = setTimeout(() => { if (ok()) poll().catch(x => toast(x.message)); }, 2500); else await load();
  };
  box.onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    const x = d.items.find(i => i.id == t.dataset.id);
    if (t.dataset.view) { view = t.dataset.view; $$('[data-view]', box).forEach(b => { b.classList.toggle('on', b === t); b.setAttribute('aria-pressed', b === t); }); }
    if (t.dataset.ask) ask(t.dataset.ask);
    if (t.dataset.ai === 'run') ask('');
    if (t.dataset.ai === 'copy' || t.dataset.ai === 'prompt') { try { await navigator.clipboard.writeText(t.dataset.ai === 'copy' ? analysisText(x) : x.prompt); toast('コピーしました'); } catch { toast('コピーできませんでした'); } }
    if (t.dataset.ai === 'paste') post('analysis/paste', {id: x.id, text: $(`[data-ans="${x.id}"]`).value});
    if (t.dataset.ai === 'del' && confirm('この分析を削除しますか？')) post('analysis/delete', {id: x.id});
  };
  await load();
}

function showKeyword(d, sel) {
  cards = [];
  const kws = d.keywords, t = d.trends, x = d.cross[sel], kw = kws[sel], line = t.line || [], many = kws.length > 1;
  const full = line.filter(p => !p.partial), vol = d.volumes, geo = t.geo?.[sel] || {}, rel = t.related?.[sel] || {top: [], rising: []};
  const months = Array.from({length: 12}, (_, m) => { const v = full.filter(p => +p.date.slice(5, 7) === m + 1).map(p => p.values[sel]); return {label: `${m + 1}月`, value: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0, n: v.length}; });
  const wordsAll = x.words || [], cats = {};
  wordsAll.forEach(w => cats[w.intent] = (cats[w.intent] || 0) + 1);
  const hasVol = wordsAll.some(w => vol[w.query]), rows = hasVol ? [...wordsAll].sort((a, b) => (vol[b.query]?.avg ?? -1) - (vol[a.query]?.avg ?? -1)) : wordsAll;
  const relT = l => l.length ? `<div class="scroll"><table><tbody>${l.map(r => `<tr><td><a href="#" onclick="return false" data-kw="${esc(r.query)}">${esc(r.query)}</a></td><td class="n">${esc(r.label)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">検索が少なく、データがありません</p>';
  const geoRows = Object.entries(PREF).map(([c, [n]]) => [n, geo[c] ?? '']).sort((a, b) => (b[1] || 0) - (a[1] || 0));
  const vals = full.map(p => p.values[sel]), ch = change(vals), peak = vals.length ? full[vals.indexOf(Math.max(...vals))] : null, spanN = {'3m': '1か月半', '12m': '半年', '5y': '2年半'}[t.period];
  $('#r').innerHTML = `${t.error ? '' : kpis([[`「${kw}」の勢い`, pct(ch), `直近${spanN}と、その前の${spanN}の平均を比較`], ['最も検索された時期', peak ? `${peak.date.slice(0, 4)}年${+peak.date.slice(5, 7)}月` : '—', 'この期間でのピーク'], ['関心が高い県', geoRows[0]?.[1] ? geoRows[0][0] : '—', geoRows[1]?.[1] ? `次いで${geoRows[1][0]}、${geoRows[2][0]}` : '検索が少なくデータなし'], ['急上昇ワード 1位', rel.rising[0]?.query || '—', rel.rising[0]?.label || 'データなし']])}${t.error ? err(t.error) : ''}${t.stale ? `<p class="note">最新を取れなかったため、${esc(t.stale)} 時点のデータを表示しています</p>` : ''}
    <div class="grid">${t.error ? '' : card('検索の強さの推移', '選んだ語・期間の中の最大を100とした相対値（Googleトレンド）', lineChart(line, kws, {max: 100, wide: true}), {wide: true, chart: true, data: {head: ['週・日', ...kws], rows: line.map(p => [p.date, ...p.values])}})}
    ${card('月間検索数', 'キーワードプランナーから取り込んだ値', kws.some(k => vol[k]) ? table([['キーワード'], ['月間検索数', 'n'], ['競合性'], ['上部掲載の入札単価', 'n']], kws.map(k => vol[k] ? [k, num(vol[k].avg), vol[k].competition || '—', vol[k].bid_low != null ? `${num(vol[k].bid_low)}〜${num(vol[k].bid_high)}円` : '—'] : [k, '未取込', '—', '—'])) : '<p class="empty">まだ取り込んでいません。<br><a href="#/settings">キーワードプランナーのCSVを取り込む</a>と、実際の検索数が出ます</p>')}
    ${t.error || full.length < 40 ? '' : card('月ごとの検索の強さ', `「${kw}」の月別の平均。どの月に検索が増えるか`, columns(months), {chart: true, data: {head: ['月', '検索の強さ'], rows: months.map(m => [m.label, m.n ? m.value : ''])}})}</div>
    ${many ? `<h2>1語ずつ詳しく見る</h2><div class="chips noprint" id="sel">${kws.map((k, i) => `<button class="chip ${i === sel ? 'on' : ''}" data-i="${i}">${esc(k)}</button>`).join('')}</div>` : ''}
    <div class="grid" style="margin-top:16px">
    ${x.error ? err(x.error) : card(`「${kw}」のつながり`, '一緒に検索される語と、その次に続く語。クリックするとその語を調べます', `<div class="scroll" style="max-height:none"><div style="min-width:680px">${wordMap(kw, x.tree)}</div></div>`, {wide: true, chart: true, data: {head: ['1語目', '続く語'], rows: x.tree.flatMap(a => a.children.length ? a.children.map(c => [a.word, c]) : [[a.word, '']])}}) +
      card('掛け合わせワード', `Googleの検索候補から${wordsAll.length}語。検索の目的は語の内容から自動で分類`, `<div class="chips noprint" id="cats" style="margin-bottom:10px"><button class="chip on" data-c="">すべて ${wordsAll.length}</button>${Object.entries(cats).sort((a, b) => (a[0] === 'その他') - (b[0] === 'その他') || b[1] - a[1]).map(([c, n]) => `<button class="chip" data-c="${esc(c)}">${esc(c)} ${n}</button>`).join('')}</div>
      <div class="scroll"><table><thead><tr><th>掛け合わせワード</th><th>検索の目的</th><th class="n">月間検索数</th></tr></thead><tbody id="cw">${rows.map(w => `<tr data-c="${esc(w.intent)}"><td><a href="#" onclick="return false" data-kw="${esc(w.query)}">${esc(w.word)}</a></td><td>${esc(w.intent)}</td><td class="n">${vol[w.query] ? num(vol[w.query].avg) : '—'}</td></tr>`).join('')}</tbody></table></div>`, {data: {head: ['検索語', '掛け合わせワード', '検索の目的', '月間検索数'], rows: rows.map(w => [w.query, w.word, w.intent, vol[w.query]?.avg ?? ''])}})}
    ${t.error ? '' : card('都道府県別の関心', '人口差をならした値。最も高い県を100とする', Object.keys(geo).length ? prefMap(geo) : '<p class="empty">検索が少なく、データがありません</p>', {chart: true, data: {head: ['都道府県', '関心の高さ'], rows: geoRows}}) +
      card('一緒に調べられている語', '同じ人が調べている語。最も多い語を100とする', relT(rel.top), {data: {head: ['キーワード', '値'], rows: rel.top.map(r => [r.query, r.label])}}) +
      card('急上昇している語', '前の同じ期間と比べた増え方', relT(rel.rising), {data: {head: ['キーワード', '増え方'], rows: rel.rising.map(r => [r.query, r.label])}})}</div>`;
  jump();
  $$('#sel button').forEach(b => b.onclick = () => { const y = scrollY; showKeyword(d, +b.dataset.i); scrollTo(0, y); });
  $$('#cats button').forEach(b => b.onclick = () => { $$('#cats button').forEach(c => c.classList.toggle('on', c === b)); $$('#cw tr').forEach(r => r.hidden = b.dataset.c && r.dataset.c !== b.dataset.c); });
}

function showSites(all) {
  cards = [];
  const ss = all.filter(s => !s.error), bad = all.filter(s => s.error);
  const ul = a => a?.length ? `<ul>${a.map(v => `<li>${esc(v)}</li>`).join('')}</ul>` : '<span class="small">見つかりませんでした</span>';
  const head = `<thead><tr><th>項目</th>${ss.map(s => `<th><a href="${link(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.domain)}</a></th>`).join('')}</tr></thead>`;
  const tb = rows => `<div class="scroll" style="max-height:none"><table class="cmp">${head}<tbody>${rows.map(([n, f]) => `<tr><td>${n}</td>${ss.map(s => `<td>${f(s)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const csv = rows => ({head: ['項目', ...ss.map(s => s.domain)], rows: rows.map(([n, g]) => [n, ...ss.map(g)])});
  const j = a => (a || []).join(' ／ '), pages = s => s.sitemap.count ? num(s.sitemap.count) + (s.sitemap.capped ? '以上' : '') : '—';
  const tags = [...new Set(ss.flatMap(s => s.tags))];
  const hist = ss.filter(s => s.rank.history.length), dates = [...new Set(hist.flatMap(s => s.rank.history.map(h => h.date)))].sort();
  const q = s => s.domain.replace(/^www\./, '');
  $('#r').innerHTML = bad.map(s => err(`${s.input}：${s.error}`)).join('') + ss.filter(s => s.note).map(s => `<p class="note">${esc(s.domain)}：${esc(s.note)}</p>`).join('') + '<div id="traffic" class="grid" style="margin-bottom:18px"></div>' + (ss.length ? `<div class="grid">
    ${card('基本の比較', '', tb([['サイト規模の順位', s => s.rank.rank ? `世界 ${num(s.rank.rank)}位` : s.rank.failed ? '取得できず' : '圏外（順位なし）'], ['ページ数', s => pages(s) + (s.sitemap.count ? '' : ` <span class="small">${s.sitemap.failed ? 'サイトマップを読めず' : 'サイトマップなし'}</span>`)], ['直近の更新', s => s.sitemap.updated.length ? `${esc(s.sitemap.updated.at(-1).month.replace('-', '/'))}（${num(s.sitemap.updated.at(-1).count)}ページ）` : '—'],
      ['電話の案内', s => s.tel ? 'あり' : '—'], ['SNS', s => Object.entries(s.social).map(([n, u]) => `<a href="${link(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}</a>`).join('、') || '—'],
      ['出稿中の広告を見る', s => `<a href="https://adstransparency.google.com/?region=JP&domain=${encodeURIComponent(q(s))}" target="_blank" rel="noopener noreferrer">Google</a>　<a href="https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=JP&q=${encodeURIComponent(q(s))}" target="_blank" rel="noopener noreferrer">Meta</a>`]]),
      {wide: true, data: csv([['サイト規模の順位', s => s.rank.rank ?? ''], ['ページ数', s => s.sitemap.count || ''], ['電話の案内', s => s.tel ? 'あり' : ''], ['SNS', s => j(Object.keys(s.social))]])})}
    ${card('訴求の比較', '入力したURLのページに書かれている内容', tb([['タイトル', s => esc(s.title)], ['説明文', s => esc(s.description) || '—'], ['大見出し', s => ul(s.h1)], ['中見出し', s => ul(s.h2.slice(0, 8))], ['数字の訴求', s => ul(s.claims)], ['ボタンの文言', s => ul(s.ctas)], ['よく出る言葉', s => s.words.slice(0, 14).map(w => `<span class="tag">${esc(w.word)} ${w.count}</span>`).join('')]]),
      {wide: true, data: csv([['タイトル', s => s.title], ['説明文', s => s.description], ['大見出し', s => j(s.h1)], ['中見出し', s => j(s.h2)], ['数字の訴求', s => j(s.claims)], ['ボタンの文言', s => j(s.ctas)], ['よく出る言葉', s => j(s.words.map(w => w.word))]])})}
    ${card('計測・広告タグ', '設置されているタグ。広告媒体のタグがあれば、その媒体を使っている（使っていた）可能性がある', tags.length ? tb(tags.map(t => [esc(t), s => s.tags.includes(t) ? '● あり' : '—'])) : '<p class="empty">見つかりませんでした</p>', {wide: true, data: csv(tags.map(t => [t, s => s.tags.includes(t) ? 'あり' : '']))})}
    ${hist.length ? hist.map(s => card(`順位の動き：${s.domain}`, '上にいくほど規模が大きい（直近約1か月）', lineChart(s.rank.history.map(h => ({date: h.date, values: [h.rank]})), [s.domain], {reverse: true, fmt: v => v >= 1e4 ? (v / 1e4).toLocaleString('ja-JP', {maximumFractionDigits: 1}) + '万' : num(v)}), {chart: true, data: {head: ['日付', '順位'], rows: s.rank.history.map(h => [h.date, h.rank])}})).join('') : ''}
    ${ss.filter(s => s.sitemap.count).map(s => card(`どこにページが多いか：${s.domain}`, `サイトマップの${pages(s)}ページを階層ごとに集計。力を入れている内容が分かる`, hbars(s.sitemap.dirs.slice(0, 8).map(v => ({label: v.dir, value: v.count}))), {data: {head: ['階層', 'ページ数'], rows: s.sitemap.dirs.map(v => [v.dir, v.count])}})).join('')}</div>` : '');
  if (ss.length) jump();
}

function industryForm(cur) {
  $('#r').innerHTML = `<form class="card form"><h3>${cur ? '業界を編集' : '業界を登録'}</h3><label>業界名<input type="text" name="name" required value="${esc(cur?.name)}" placeholder="例：住宅用太陽光・蓄電池"></label>
    <label>代表的なキーワード <span class="small">カンマ区切りで5語まで</span><input type="text" name="keywords" value="${esc(cur?.keywords.join(', '))}"></label>
    <label>主なサイト <span class="small">1行に「サイト名, URL」で10社まで。サイト名は指名検索の比較にも使います</span><textarea name="sites" style="min-height:170px" placeholder="タイナビ, tainavi.com">${esc(cur?.sites.map(s => `${s.name}, ${s.domain}`).join('\n'))}</textarea></label>
    <div class="row"><button class="btn main">保存して調べる</button>${cur ? '<button type="button" class="btn" id="del">この業界を削除</button>' : ''}</div></form>`;
  $('form', main).onsubmit = async e => { e.preventDefault(); try { const r = await api('industry', {id: cur?.id, ...Object.fromEntries(new FormData(e.target))}); go('industry', {id: r.id}); } catch (x) { toast(x.message); } };
  $('#del')?.addEventListener('click', async () => { if (confirm(`「${cur.name}」を削除しますか？`)) { await api('industry/delete', {id: cur.id}); go('industry'); } });
}

const AXES = {rank: {label: 'サイト規模', log: true, reverse: true, low: '小さい', high: '大きい', get: s => s.rank, show: v => `世界${num(v)}位`},
  brand: {label: '指名検索の強さ', low: '弱い', high: '強い', get: s => s.brand, show: num}, pages: {label: 'ページ数', log: true, low: '少ない', high: '多い', get: s => s.pages, show: num}};
function showIndustry(d) {
  cards = [];
  const t = d.trends, ss = d.sites, st = {x: 'rank', y: 'brand'};
  const by = k => ss.filter(s => s[k] != null).sort((a, b) => b[k] - a[k]), brand = by('brand');
  const ranked = [...ss].sort((a, b) => (a.rank ?? 1e12) - (b.rank ?? 1e12));
  $('#r').innerHTML = `<div class="row noprint" style="margin-bottom:14px"><h2 style="margin:0">${esc(d.name)}</h2><a class="btn mini" href="#/industry?id=${d.id}&edit=1">編集</a></div>${t?.error ? err(t.error) : ''}${d.brand_error ? err('指名検索：' + d.brand_error) : ''}<div class="grid">
    ${t && !t.error ? card('業界の検索需要（5年）', '最大を100とした相対値（Googleトレンド）', lineChart(t.line, d.keywords, {max: 100, wide: true}), {wide: true, chart: true, data: {head: ['週', ...d.keywords], rows: t.line.map(p => [p.date, ...p.values])}}) : ''}
    ${ss.length ? `<section class="card wide"><header><div><h3>立ち位置マップ</h3><p>右・上にいくほど大きい、または強い</p></div><div class="tools">${['x', 'y'].map(a => `<select data-ax="${a}" aria-label="${a === 'x' ? '横' : '縦'}の軸" style="width:auto;padding:4px 8px;font-size:13px">${Object.entries(AXES).map(([k, v]) => `<option value="${k}" ${st[a] === k ? 'selected' : ''}>${a === 'x' ? '横' : '縦'}：${v.label}</option>`).join('')}</select>`).join('')}</div></header><div id="map"></div></section>
    ${card('サイトのランキング', 'サイト規模の順位が高い順', `<div class="scroll"><table><thead><tr><th>サイト</th><th class="n">世界順位</th><th class="n">ページ数</th></tr></thead><tbody>${ranked.map(s => `<tr><td><a href="#/sites?urls=${encodeURIComponent(s.domain)}">${esc(s.name)}</a>${s.error ? `<span class="basis">${esc(s.error)}</span>` : ''}</td><td class="n">${s.rank ? num(s.rank) : '—'}</td><td class="n">${s.pages ? num(s.pages) + (s.capped ? '以上' : '') : '—'}</td></tr>`).join('')}</tbody></table></div>`, {data: {head: ['サイト', 'URL', '世界順位', 'ページ数', '指名検索の強さ'], rows: ranked.map(s => [s.name, s.domain, s.rank ?? '', s.pages ?? '', s.brand ?? ''])}})}
    ${brand.length ? card('指名検索の強さ', 'サイト名で検索される量。最も強い社を100とする（直近1年）。同じ名前の別の物も含む', hbars(brand.map(s => ({label: s.name, value: s.brand}))), {data: {head: ['サイト', '指名検索の強さ'], rows: brand.map(s => [s.name, s.brand])}}) : ''}
    <div class="wide row noprint" style="grid-column:1/-1"><a class="btn" href="#/sites?urls=${encodeURIComponent(ranked.slice(0, 5).map(s => s.domain).join(','))}">上位5社の訴求を比べる</a></div>` : ''}</div>`;
  if (ss.length > 1 || t) { const f = t?.line?.filter(p => !p.partial) || [], top = ranked.find(s => s.rank); $('#r').insertAdjacentHTML('afterbegin', kpis([...(f.length ? [[`「${d.keywords[0]}」の需要`, pct(change(f.map(p => p.values[0]))), '直近2年半と、その前の2年半の平均を比較']] : []), ...(top ? [['サイト規模の1位', top.name, `世界${num(top.rank)}位`]] : []), ...(brand[0] ? [['指名検索の1位', brand[0].name, brand[1] ? `2位の${brand[1].name}は、1位を100として${num(brand[1].brand)}` : '']] : [])])); }
  if (!ss.length) return;
  const draw = () => {
    const ax = AXES[st.x], ay = AXES[st.y], ok = ss.filter(s => ax.get(s) != null && ay.get(s) != null), ng = ss.filter(s => !ok.includes(s));
    $('#map').innerHTML = (ok.length ? scatter(ok.map(s => ({name: s.name, x: ax.get(s), y: ay.get(s), tip: `${s.name}\n${ax.label}：${ax.show(ax.get(s))}\n${ay.label}：${ay.show(ay.get(s))}`})), ax, ay) : '<p class="empty">この2つの軸がそろうサイトがありません</p>') + (ng.length ? `<p class="small">データがそろわず表示していないサイト：${esc(ng.map(s => s.name).join('、'))}</p>` : '');
  };
  $$('[data-ax]').forEach(s => s.onchange = () => { st[s.dataset.ax] = s.value; draw(); });
  draw();
}

function proposalText(d) {
  const r = d.result, P = a => a.map(x => `- ${x.point}（根拠：${x.basis || '—'}）`).join('\n');
  return `# ${d.title}\n\n## まとめ\n${r.summary}\n\n## 市場・顧客\n${P(r.customer)}\n\n## 競合\n${P(r.competitor)}\n\n## 自社\n${P(r.company)}\n\n## ターゲット\n${r.targets.map(t => `### ${t.name}\n- 状況：${t.situation}\n- 求めていること：${t.need}\n- 検索語：${[].concat(t.keywords || []).join('、')}\n- 伝える内容：${t.message}`).join('\n')}\n\n## 訴求案\n${r.appeals.map(a => `- ${a.axis}：「${a.copy}」（${a.why}）`).join('\n')}\n\n## 施策案\n${r.measures.map(m => `- 【${m.priority}】${m.title}：${m.detail}（根拠：${m.basis || '—'}）`).join('\n')}\n\n## 提案前に確認すること\n${r.checks.map(c => `- ${c}`).join('\n')}\n`;
}
function showProposal(d) {
  cards = [];
  const r = d.result, pts = a => a.length ? `<ul class="points">${a.map(x => `<li>${esc(x.point)}<span class="basis">根拠：${esc(x.basis || '—')}</span></li>`).join('')}</ul>` : '<p class="empty">なし</p>';
  main.innerHTML = `<h1>${esc(d.title)}</h1><p class="lead">${esc(d.at)} 作成。AIの下書きです。お客様に出す前に、根拠と表現を確認してください。</p>
    ${d.error ? err(d.error) : ''}<div class="row noprint" style="margin-bottom:18px">${r ? '<button class="btn main" id="copy">文章をコピー</button><button class="btn" id="md">テキストで保存</button><button class="btn" id="pr">印刷・PDF</button>' : ''}<button class="btn" id="re">作り直す</button><button class="btn" id="del">削除</button></div>
    ${r ? `<div class="grid">${card('まとめ', '', `<p class="sum">${esc(r.summary)}</p>`, {wide: true})}</div>
    <h2>3C分析</h2><div class="grid g3">${card('市場・顧客', '', pts(r.customer))}${card('競合', '', pts(r.competitor))}${card('自社', '', pts(r.company))}</div>
    <h2>ターゲット</h2><div class="grid">${r.targets.map(t => card(t.name, '', `<p style="margin:0 0 8px"><b>状況</b>　${esc(t.situation)}</p><p style="margin:0 0 8px"><b>求めていること</b>　${esc(t.need)}</p><p style="margin:0 0 8px"><b>伝える内容</b>　${esc(t.message)}</p>${[].concat(t.keywords || []).map(k => `<span class="tag">${esc(k)}</span>`).join('')}`)).join('')}</div>
    <h2>訴求案</h2>${card('広告・LPの切り口', '', table([['訴求軸'], ['見出しの例'], ['理由']], r.appeals.map(a => [a.axis, a.copy, a.why])), {data: {head: ['訴求軸', '見出しの例', '理由'], rows: r.appeals.map(a => [a.axis, a.copy, a.why])}})}
    <h2>施策案</h2>${card('優先順位つきの施策', '', table([['優先度'], ['施策'], ['内容'], ['根拠']], r.measures.map(m => [m.priority, m.title, m.detail, m.basis])), {data: {head: ['優先度', '施策', '内容', '根拠'], rows: r.measures.map(m => [m.priority, m.title, m.detail, m.basis])}})}
    <h2>提案前に確認すること</h2><div class="card"><ul class="points">${r.checks.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
    ${!r && d.prompt ? `<div class="card form noprint"><h3>Claudeに貼って作る</h3><p class="small" style="margin:0">調査データの収集は終わっています。依頼文をコピーしてClaudeに貼り、返ってきた答えを下に貼り付けると、提案の画面になります。</p><div><button class="btn main" id="cp">依頼文をコピー</button></div><label>Claudeの答え<textarea id="ans"></textarea></label><div><button class="btn" id="ps">提案にする</button></div></div>` : ''}
    ${d.material ? `<div class="noprint"><h2>使った調査データ</h2><div class="chips">${d.input.keywords ? `<a class="chip" href="#/keyword?kws=${encodeURIComponent(list(d.input.keywords).join(','))}">キーワード分析を見る</a>` : ''}${d.input.competitors ? `<a class="chip" href="#/sites?urls=${encodeURIComponent(list([d.input.own_url, d.input.competitors].filter(Boolean).join(',')).join(','))}">競合分析を見る</a>` : ''}</div></div>` : ''}`;
  const on = (s, f) => $(s)?.addEventListener('click', async () => { try { await f(); } catch (x) { toast(x.message); } });
  const copy = async t => { await navigator.clipboard.writeText(t); toast('コピーしました'); };
  on('#copy', () => copy(proposalText(d))); on('#md', () => saveFile(d.title.replace(/[\\/:*?"<>|]/g, '_') + '.md', proposalText(d), 'text/markdown')); on('#pr', () => print());
  on('#cp', () => copy(d.prompt)); on('#ps', async () => { await api('proposal/paste', {id: d.id, text: $('#ans').value}); render(); });
  on('#re', async () => { if (!r || confirm('いまの内容は新しい下書きに置き換わります。作り直しますか？')) { await api('proposal/retry', {id: d.id}); render(); } });
  on('#del', async () => { if (confirm('この提案を削除しますか？元に戻せません')) { await api('proposal/delete', {id: d.id}); go('proposals'); } });
}

async function showLogin(join) {
  const s = await (await fetch('/api/me')).json(); run++;
  $('#nav').innerHTML = '';
  if (s.setup && !s.local) { main.innerHTML = '<p class="empty">最初の管理者を、本体のMacで登録してください</p>'; return; }
  const named = s.setup || join, t = s.setup ? '最初の管理者を登録' : join ? 'ユーザー登録' : 'ExKey リサーチにログイン';
  main.innerHTML = `<form class="card form login"><h3>${t}</h3>${join ? '<p class="small" style="margin:0">管理者が承認すると使えるようになります。</p>' : ''}${named ? '<label>名前<input type="text" name="name" required autocomplete="name"></label>' : ''}<label>会社のメールアドレス<input type="text" name="login" required autocomplete="username"></label><label>パスワード${named ? '（8文字以上）' : ''}<input type="password" name="password" required ${named ? 'minlength="8"' : ''} autocomplete="${named ? 'new' : 'current'}-password"></label><button class="btn main">${named ? '登録する' : 'ログイン'}</button>${s.setup ? '' : `<button type="button" class="btn" id="swap">${join ? 'ログインに戻る' : 'はじめての方：ユーザー登録'}</button>`}</form>`;
  $('#swap')?.addEventListener('click', () => showLogin(!join));
  $('form', main).onsubmit = async e => {
    e.preventDefault();
    try { await api(s.setup ? 'setup' : join ? 'signup' : 'login', Object.fromEntries(new FormData(e.target))); if (join) { main.innerHTML = '<p class="empty">登録を受け付けました。管理者が承認するとログインできます</p>'; } else start(); } catch (x) { toast(x.message); }
  };
}

async function render() {
  const n = ++run, ok = () => n === run;
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?'), page = PAGES[path] ? path : '';
  cards = []; nav(page); $('#tip').style.opacity = 0; main.innerHTML = ''; scrollTo(0, 0);
  document.title = (NAV.find(x => x[0] === page)?.[1] || '提案') + '｜ExKey リサーチ';
  try { await PAGES[page](Object.fromEntries(new URLSearchParams(qs || '')), ok); }
  catch (e) { console.error(e); if (ok()) { const r = $('#r') || $('#h2'); r ? r.innerHTML = err(e.message) : main.innerHTML = err(e.message); } }
}
async function start() {
  try { const s = await api('me'); me = s.user; window.IS_OPEN = s.open; me ? render() : showLogin(); } catch (e) { main.innerHTML = err(e.message); }
}
addEventListener('DOMContentLoaded', start);
addEventListener('hashchange', () => { $('dialog')?.close(); if (me) render(); });
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
