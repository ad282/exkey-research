/* 流入元の比較・自社サイト分析・接続設定・ユーザー管理 */
const today = () => new Date().toLocaleDateString('sv');
const field = (n, l, o = '') => `<label>${l}<input type="text" name="${n}" ${o}></label>`;

/* 競合分析の「流入元の比較」。推定と手入力を混ぜず、必ず出所を出す */
async function trafficCard(urls, ok) {
  const d = await api('traffic?' + new URLSearchParams({urls: urls.join(',')})); if (!ok()) return;
  const box = $('#traffic'), T = d.items, v = (n, s) => n == null ? null : {n, s};
  const ch = [
    ['自然検索', t => v(t.auto?.organic, '推定') || v(t.manual?.organic, t.manual?.source)],
    ['Google広告', t => v(t.auto?.paid, '推定・検索広告のみ') || v(t.manual?.google, t.manual?.source)],
    ['Meta広告', t => v(t.manual?.meta, t.manual?.source)]];
  const cell = x => x ? `<b>${num(x.n)}</b><br><span class="small">${esc(x.s)}</span>` : '<span class="small">未取得</span>';
  const lib = t => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=JP&q=${encodeURIComponent(t.domain)}`;
  const need = T.some(t => !t.auto), used = d.free && d.left < 1;
  const free = t => [['Similarweb', `https://www.similarweb.com/website/${encodeURIComponent(t.domain)}/`], ['Ahrefs', `https://ahrefs.com/traffic-checker/?input=${encodeURIComponent(t.domain)}&mode=subdomains`], ['Semrush', `https://www.semrush.com/website/${encodeURIComponent(t.domain)}/overview/`]].map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${n}</a>`).join('　');
  const rows = [...ch.map(([n, f]) => [n + 'からの流入（月間）', t => cell(f(t)), t => f(t)?.n ?? '']),
    ['自然検索で表示される語数', t => num(t.auto?.organic_kw), t => t.auto?.organic_kw ?? ''], ['検索広告で表示される語数', t => num(t.auto?.paid_kw), t => t.auto?.paid_kw ?? ''],
    ['Meta広告の出稿本数', t => `${t.manual?.meta_ads == null ? '未記録' : num(t.manual.meta_ads) + '本'}　<a href="${lib(t)}" target="_blank" rel="noopener noreferrer">広告ライブラリで確認</a>`, t => t.manual?.meta_ads ?? ''],
    ['無料の調査ページ', free, () => ''],
    ['データの時点', t => [t.auto && '推定 ' + t.auto.at.slice(0, 10), t.manual && `記録 ${t.manual.month}（${t.manual.source}）`].filter(Boolean).map(esc).join('<br>') || '—', t => [t.auto?.at, t.manual?.month].filter(Boolean).join(' / ')]];
  const bars = ch.map(([n, f]) => { const r = T.map(t => [t, f(t)]).filter(x => x[1]); return `<div><h4 style="margin:0 0 8px">${n}</h4>${r.length ? hbars(r.map(([t, x]) => ({label: t.domain, value: x.n, tip: `${t.domain}\n${n}：${num(x.n)}（${x.s}）`}))) : `<p class="small">${n === 'Meta広告' ? '自動では取れません。下から記録できます' : 'まだ取得していません'}</p>`}</div>`; }).join('');
  box.innerHTML = card('流入元の比較', '月にどのくらい訪問されているかの目安。実測ではなく推定です', `<div class="tri">${bars}</div><p class="small">棒の長さは、同じ媒体の中でサイトどうしを比べたものです。</p>
    <div class="scroll" style="max-height:none;margin-top:18px"><table class="cmp"><thead><tr><th>項目</th>${T.map(t => `<th>${esc(t.domain)}</th>`).join('')}</tr></thead><tbody>${rows.map(([n, f]) => `<tr><td>${n}</td>${T.map(t => `<td>${f(t)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="small">自然検索とGoogle広告は、検索順位と検索数から外部サービス（DataForSEO）が計算した推定です。Google広告は検索広告だけで、ディスプレイやP-MAXの検索以外の配信は含みません。小さいサイトは「未取得」になることがあります。</p>
    <div class="row noprint">${d.on ? `<button class="btn main" id="tget" ${need && !used ? '' : 'disabled'}>${need ? '推定データを取る' : '取得済み'}</button><span class="small">${d.free ? (used ? '無料枠を使い切りました' : `無料枠であと約${d.left}サイト`) : '1サイトごとに約2円かかります'}。30日以内に取ったサイトは使い回します</span>` : '<a class="btn" href="#/settings">推定データをつなぐ</a><span class="small">自然検索・Google広告の推定には、設定での接続が必要です</span>'}</div>
    <details class="ana noprint"><summary>無料の調査ページで見た数字や、手元の数字を記録する</summary><form class="form" id="tman" style="margin-top:12px"><label>サイト<select name="domain">${T.map(t => `<option>${esc(t.domain)}</option>`).join('')}</select></label>
      ${field('source', '数字の出所', 'required placeholder="例：お客様からの共有、広告ライブラリを目視"')}<label>いつの数字か<input type="month" name="month" required value="${today().slice(0, 7)}"></label>
      <label>月間の訪問数（全体） <span class="small">割合（例：35.2%）で入れるときだけ必要。訪問数に直して保存します</span><input type="text" name="visits" inputmode="numeric"></label>
      <div class="two">${field('organic', '自然検索（月間の訪問）', 'inputmode="numeric"')}${field('google', 'Google広告（月間の訪問）', 'inputmode="numeric"')}${field('meta', 'Meta広告（月間の訪問）', 'inputmode="numeric"')}${field('meta_ads', 'Meta広告の出稿本数', 'inputmode="numeric"')}</div>
      <p class="small" style="margin:0">Similarwebの「ソーシャル」は広告以外の訪問も含むため、Meta広告の欄には入れないでください。規約で社外のツールへの転載やAIへの入力が制限されているサービス（Dockpitなど）の数字は、許可を得てから入れてください。1サイトにつき最新の1件を保存します。</p>
      <div class="row"><button class="btn main">記録する</button>${T.filter(t => t.manual).map(t => `<button type="button" class="btn mini" data-del="${esc(t.domain)}">${esc(t.domain)}の記録を消す</button>`).join('')}</div></form></details>`,
    {wide: true, data: {head: ['項目', ...T.map(t => t.domain)], rows: rows.map(([n, , g]) => [n, ...T.map(g)])}});
  const act = async (path, body, m) => { try { await api(path, body); toast(m); } catch (x) { toast(x.message); } if (ok()) await trafficCard(urls, ok); };
  $('#tget')?.addEventListener('click', e => { e.target.disabled = true; e.target.textContent = '取得しています'; act('traffic/fetch', {urls: urls.join(',')}, '推定データを取りました'); });
  $('#tman').onsubmit = async e => { e.preventDefault(); try {
    const f = Object.fromEntries(new FormData(e.target)), all = Number(f.visits.replaceAll(',', ''));
    for (const k of ['organic', 'google', 'meta']) if (/[%％]$/.test(f[k].trim())) {
      const r = parseFloat(f[k]); if (!(all > 0) || !(r >= 0 && r <= 100)) throw Error('割合で入れるときは、月間の訪問数（全体）も入れてください');
      f[k] = String(Math.round(all * r / 100));
    }
    await api('traffic/manual', f); toast('記録しました'); if (ok()) trafficCard(urls, ok); } catch (x) { toast(x.message); } };
  $$('[data-del]', box).forEach(b => b.onclick = () => confirm('この記録を消しますか？') && act('traffic/manual/delete', {domain: b.dataset.del}, '消しました'));
}

const diff = (a, b) => b ? `前の期間比 ${pct(Math.round((a - b) / b * 100))}` : '前の期間のデータなし';
PAGES.own = async function (p, ok) {
  main.innerHTML = `<h1>自社サイト分析</h1><p class="lead">自社やお客様のサイトの、GA4とサーチコンソールの実際の数字を見られます。</p><div id="sel"></div><div id="seg"></div><div id="ai" hidden></div><div id="r">${loading('見られるサイトを確認しています')}</div>`;
  const c = await api('google/props'); if (!ok()) return;
  if (c.off) { $('#r').innerHTML = `<p class="empty">まだGoogleがつながっていません。${me.role === 'admin' ? '<a href="#/settings">設定・データ取込</a>からつなげます。' : '管理者に接続を依頼してください。'}</p>`; return; }
  if (!c.ga.length && !c.gsc.length) { $('#r').innerHTML = '<p class="empty">見られるサイトがまだありません。管理者に公開を依頼してください</p>'; return; }
  const days = ['7', '28', '90'].includes(p.days) ? p.days : '28', opt = (v, n, s) => `<option value="${esc(v)}" ${v === s ? 'selected' : ''}>${esc(n)}</option>`;
  $('#sel').innerHTML = `<form class="bar noprint"><label>GA4<select name="ga">${opt('', '選ばない', p.ga || '')}${c.ga.map(x => opt(x.id, `${x.name}（${x.account}）`, p.ga)).join('')}</select></label><label>サーチコンソール<select name="gsc">${opt('', '選ばない', p.gsc || '')}${c.gsc.map(x => opt(x, x.replace('sc-domain:', ''), p.gsc)).join('')}</select></label>
    <label style="flex:none;min-width:130px">期間<select name="days">${[['7', '7日間'], ['28', '28日間'], ['90', '90日間']].map(([v, n]) => opt(v, n, days)).join('')}</select></label><button class="btn main">見る</button></form>`;
  $('#sel form').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); f.ga || f.gsc ? go('own', f) : toast('サイトを選んでください'); };
  if (!p.ga && !p.gsc) { $('#r').innerHTML = '<p class="empty">サイトを選んで「見る」を押してください</p>'; return; }
  const q = {ga: p.ga || '', gsc: p.gsc || '', days};
  $('#r').innerHTML = loading('Googleから数字を読み込んでいます');
  const d = await api('own?' + new URLSearchParams(q)); if (!ok()) return;
  cards = [];
  const g = d.ga?.error ? null : d.ga, s = d.gsc?.error ? null : d.gsc, ds = x => x.replaceAll('-', '/');
  const gt = (t, sub, l) => card(t, sub, l.length ? table([['名前'], ['セッション', 'n'], ['ユーザー', 'n'], ['キーイベント', 'n']], l.map(x => [x.name, ...x.v.map(num)])) : '<p class="empty">データがありません</p>', {data: {head: ['名前', 'セッション', 'ユーザー', 'キーイベント'], rows: l.map(x => [x.name, ...x.v])}});
  const st = (t, sub, l) => card(t, sub, l.length ? table([['名前'], ['クリック', 'n'], ['表示', 'n'], ['クリック率', 'n'], ['平均順位', 'n']], l.map(x => [x.name, num(x.clicks), num(x.imp), x.ctr + '%', x.pos])) : '<p class="empty">データがありません</p>', {wide: true, data: {head: ['名前', 'クリック', '表示', 'クリック率(%)', '平均順位'], rows: l.map(x => [x.name, x.clicks, x.imp, x.ctr, x.pos])}});
  $('#r').innerHTML = [d.ga, d.gsc].filter(x => x?.error).map(x => err(x.error)).join('') +
    kpis([...(g ? [['セッション', num(g.total[0]), diff(g.total[0], g.prev[0])], ['ユーザー', num(g.total[1]), diff(g.total[1], g.prev[1])], ['キーイベント', num(g.total[2]), diff(g.total[2], g.prev[2])]] : []), ...(s ? [['検索からのクリック', num(s.total.clicks), diff(s.total.clicks, s.prev.clicks)], ['検索での表示', num(s.total.imp), diff(s.total.imp, s.prev.imp)]] : [])]) +
    '<div class="grid">' + (g ? card('セッションの推移', `GA4　${ds(g.from)}〜${ds(g.to)}`, lineChart(g.daily.map(x => ({date: x.name, values: [x.v[0]]})), ['セッション'], {wide: true}), {wide: true, chart: true, data: {head: ['日付', 'セッション'], rows: g.daily.map(x => [x.name, x.v[0]])}}) +
      card('どこから来たか', 'チャネル別のセッション', hbars(g.channels.map(x => ({label: x.name, value: x.v[0]}))), {chart: true, data: {head: ['チャネル', 'セッション', 'ユーザー', 'キーイベント'], rows: g.channels.map(x => [x.name, ...x.v])}}) + gt('参照元と媒体', 'Google広告やMeta広告などの内訳', g.sources) + gt('最初に開いたページ', 'ランディングページ別', g.landing) : '') +
    (s ? card('検索クリックの推移', `サーチコンソール　${ds(s.from)}〜${ds(s.to)}`, lineChart(s.daily.map(x => ({date: x.name, values: [x.clicks]})), ['クリック'], {wide: true}), {wide: true, chart: true, data: {head: ['日付', 'クリック', '表示'], rows: s.daily.map(x => [x.name, x.clicks, x.imp])}}) + st('検索された語', 'クリックの多い順に200語まで。件数が少ない語はGoogleが表示しないため、合計とは一致しません', s.queries) + st('検索から開かれたページ', '', s.pages) : '') + '</div>';
  if (g || s) { jump(); aiPanel('own', q, ok); }
};

/* 設定画面に足す部分 */
async function settingsMore(p, ok) {
  if (p.google) { toast(p.google === 'ok' ? 'Googleにつながりました' : p.google); history.replaceState(null, '', '#/settings'); }
  if (me.role !== 'admin') return;
  const box = $('#more'), again = () => render();
  const [c, u] = await Promise.all([api('connections'), window.IS_OPEN ? api('users') : null]); if (!ok()) return;
  const run1 = async (path, body, m) => { try { const r = await api(path, body); if (m) toast(m); return r || true; } catch (x) { toast(x.message); } };
  const st = on => `<span class="tag">${on ? '接続済み' : '未接続'}</span>`;
  box.innerHTML = card('競合の流入の推定（DataForSEO）', '自然検索とGoogle検索広告からの流入を推定します。新規登録で付く無料枠（1ドル・約80サイト分）だけで使えます', `<p>${st(c.dfs)}${c.dfs ? ` <span class="small">${c.usage.free ? `無料枠であと約${c.usage.left}サイト。使い切ると自動で止まります` : '有料でも続ける設定です'}</span>` : ''}</p>${c.dfs ? `<label class="ck"><input type="checkbox" id="dfspaid" ${c.usage.free ? '' : 'checked'}> 無料枠を超えても続ける（有料）</label>` : ''}<form class="form" id="dfs"><label>APIログイン名<input type="text" name="login" autocomplete="off" required></label><label>APIパスワード<input type="password" name="password" autocomplete="new-password" required></label><div class="row"><button class="btn main">${c.dfs ? '入れ直す' : 'つなぐ'}</button>${c.dfs ? '<button type="button" class="btn" id="dfsoff">接続を消す</button>' : ''}</div></form><ol class="plain small" style="margin-top:14px"><li><a href="https://app.dataforseo.com/register" target="_blank" rel="noopener noreferrer">DataForSEO</a>で会社のアカウントを1つ作る（入金やカード登録はしない）</li><li>管理画面の「API Access」にあるログイン名とパスワードをここに入れる</li></ol>`) +
    card('GA4・サーチコンソール', '読み取りだけの権限でつなぎます', `<p>${st(c.google)}</p>${!c.local ? '<p class="small">接続は、アプリを動かしているMacで行ってください。</p>' : `<label class="small">OAuthクライアントのJSON ${c.client ? '（登録済み）' : ''}<br><input type="file" id="gcl" accept=".json,application/json"></label><div class="row" style="margin-top:12px"><button class="btn main" id="gon" ${c.client ? '' : 'disabled'}>${c.google ? 'つなぎ直す' : 'Googleとつなぐ'}</button>${c.google ? '<button class="btn" id="goff">接続を切る</button>' : ''}</div><details class="ana"><summary>初回の準備</summary><ol class="plain small"><li><a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">Google Cloud</a>を ad@exkey.jp で開き、プロジェクトを作る</li><li>「APIとサービス」で Google Analytics Admin API、Google Analytics Data API、Google Search Console API を有効にする</li><li>「OAuth同意画面」の対象を「内部」にする</li><li>「認証情報」で「OAuthクライアントID」→「ウェブアプリケーション」を選び、承認済みのリダイレクトURIに次を入れる<br><code>${esc(c.redirect)}</code></li><li>JSONをダウンロードして上で選び、「Googleとつなぐ」を押す</li></ol></details>`}<div id="gprops"></div>`) +
    (window.IS_OPEN ? card('AIの自動分析（会社のAPIキー）', '入れると社員全員がボタン1つでAI分析を使えます。使った分だけClaude APIの費用がかかります', `<p>${st(c.aikey)}</p><form class="form" id="aik"><label>APIキー<input type="password" name="key" autocomplete="new-password" required placeholder="sk-ant-"></label><div class="row"><button class="btn main">保存</button>${c.aikey ? '<button type="button" class="btn" id="aikoff">キーを消す</button>' : ''}</div></form>`) : '') +
    (u ? card('使う人', `@exkey.jp の人が自分で登録を申請できます。承認すると使えます`, `<ul class="list">${u.items.map(x => `<li><span class="grow">${esc(x.name)}<span class="basis">${esc(x.login)}</span></span><span class="tag">${x.status === 'pending' ? '承認待ち' : x.role === 'admin' ? '管理者' : '利用中'}</span>${x.status === 'pending' ? `<button class="btn mini main" data-ok="${x.id}">承認</button>` : ''}${x.id === u.me ? '' : `<button class="btn mini" data-rm="${x.id}">${x.status === 'pending' ? '断る' : '削除'}</button>`}</li>`).join('')}</ul>`) : '');
  $('#dfs').onsubmit = async e => { e.preventDefault(); if (await run1('dfs', Object.fromEntries(new FormData(e.target)), '保存しました')) again(); };
  $('#aik')?.addEventListener('submit', async e => { e.preventDefault(); if (await run1('aikey', {key: e.target.key.value}, '保存しました')) again(); });
  $('#aikoff')?.addEventListener('click', async () => { if (confirm('キーを消しますか？') && await run1('aikey', {}, '消しました')) again(); });
  $('#dfspaid')?.addEventListener('change', async e => { if (e.target.checked && !confirm('無料枠を超えると費用がかかります。続ける設定にしますか？')) { e.target.checked = false; return; } if (await run1('dfs/paid', {on: e.target.checked}, '保存しました')) again(); });
  $('#dfsoff')?.addEventListener('click', async () => { if (confirm('接続情報を消しますか？') && await run1('dfs', {clear: true}, '消しました')) again(); });
  $('#gcl')?.addEventListener('change', async e => { const f = e.target.files[0]; if (f && await run1('google/client', {json: await f.text()}, '登録しました')) again(); });
  $('#gon')?.addEventListener('click', async () => { const r = await run1('google/start', {}); if (r) location.href = r.url; });
  $('#goff')?.addEventListener('click', async () => { if (confirm('Googleとの接続を切りますか？') && await run1('google/disconnect', {}, '切りました')) again(); });
  box.onclick = async e => { const t = e.target.dataset; if (t.ok && await run1('user/approve', {id: t.ok}, '承認しました')) again(); if (t.rm && confirm('この人を削除しますか？') && await run1('user/delete', {id: t.rm}, '削除しました')) again(); };
  if (!c.google || !window.IS_OPEN) return;
  try {
    const g = await api('google/props'); if (!ok()) return;
    const ck = (k, v, n) => `<label class="ck"><input type="checkbox" name="${k}" value="${esc(v)}" ${g.allowed[k].includes(v) ? 'checked' : ''}> ${esc(n)}</label>`;
    $('#gprops').innerHTML = `<h4>社員に見せるサイト</h4><form><div class="scroll" style="max-height:260px">${g.ga.map(x => ck('ga', x.id, `GA4：${x.name}（${x.account}）`)).join('')}${g.gsc.map(x => ck('gsc', x, `検索：${x.replace('sc-domain:', '')}`)).join('')}</div><button class="btn" style="margin-top:10px">保存</button></form>`;
    $('#gprops form').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); run1('google/allowed', {ga: f.getAll('ga'), gsc: f.getAll('gsc')}, '保存しました'); };
  } catch (x) { if (ok()) $('#gprops').innerHTML = err(x.message); }
}
