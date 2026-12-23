/* GitHub Pages で見せる公開版。サーバーの代わりに、作り物の見本データを返す（会社名・数字はすべて架空） */
window.DEMO = true;
(() => {
  const DAY = 864e5, base = Date.UTC(2026, 11, 20), iso = t => new Date(t).toISOString().slice(0, 10), AT = '2026-12-23 10:00';
  const wave = (i, a, b, p) => Math.round(Math.max(5, Math.min(100, a + b * Math.sin((i - p) / 52 * 2 * Math.PI) + (i * 7 % 5) - 2)));
  const line = (n, f) => Array.from({length: n}, (_, i) => ({date: iso(base - (n - 1 - i) * 7 * DAY), values: f(i), partial: false}));
  const KW = ['蓄電池', '太陽光発電'];
  const GEO = KW.map((_, k) => Object.fromEntries(Object.keys(PREF).map((c, i) => [c, 30 + (i * (k ? 29 : 17) + 11) % 66])));
  GEO[0]['20'] = 100; GEO[1]['37'] = 100;
  const SETS = {
    '蓄電池': [['補助金', 'お金・補助', ['いくら', 'いつまで', '条件']], ['価格', 'お金・補助', ['相場', '家庭用']], ['後付け', '知りたい・やり方', ['費用', '注意点']], ['容量', '知りたい・やり方', ['目安', '計算']], ['比較', '比較・評判', ['メーカー', '選び方']], ['寿命', '知りたい・やり方', ['交換']], ['東京', '場所', ['補助金']], ['家庭用', 'その他', ['価格', 'おすすめ']]],
    '太陽光発電': [['費用', 'お金・補助', ['相場', '回収']], ['補助金', 'お金・補助', ['条件', '申請']], ['仕組み', '知りたい・やり方', ['図解']], ['デメリット', '比較・評判', ['屋根', '費用']], ['売電価格', 'お金・補助', ['推移']], ['点検', '知りたい・やり方', ['費用']], ['蓄電池', 'その他', ['セット', '後付け']]]};
  const cross = k => ({keyword: k, tree: SETS[k].map(([word, , children]) => ({word, children})), words: SETS[k].flatMap(([w, intent, c]) => [{word: w, query: `${k} ${w}`, top: true, intent}, ...c.map(x => ({word: `${w} ${x}`, query: `${k} ${w} ${x}`, top: false, intent}))])});
  const rel = k => ({top: SETS[k].map(([w], i) => ({query: `${k} ${w}`, value: 100 - i * 11, label: String(100 - i * 11)})), rising: SETS[k].slice(0, 5).map(([w, , c], i) => ({query: `${k} ${w} ${c[0]}`, value: 180 - i * 30, label: `${180 - i * 30}% 増加`}))});
  const site = (domain, name, i, x) => ({input: domain, domain, url: `https://${domain}/`, at: AT, title: `${name}｜${x.t}`, og_title: '', description: x.d, h1: [x.h], h2: x.h2, ctas: x.c, forms: 1, tel: i ? '' : '0000-00-0000', claims: x.n, words: x.w.map((word, j) => ({word, count: 30 - j * 5})), social: {}, text: '', tags: x.g,
    sitemap: {count: x.p, capped: false, dirs: [['/column/', .5], ['/case/', .3], ['/area/', .12], ['/', .08]].map(([dir, r]) => ({dir, count: Math.round(x.p * r)})), updated: [{month: '2026-11', count: 8 + i * 5}, {month: '2026-12', count: 5 + i * 4}]},
    rank: {rank: x.r, history: Array.from({length: 30}, (_, j) => ({date: iso(base - (29 - j) * DAY), rank: Math.round(x.r * (1.06 - j * .002 + (j * 3 % 4) * .004))}))}});
  const SITES = {
    'mihon-a.example': site('mihon-a.example', '見本ソーラー', 0, {t: '自社施工の太陽光・蓄電池', d: '見本ソーラーは、調査から工事、点検まで自社で行う架空の会社です。', h: '工事まで、ひとつの会社で。', h2: ['選ばれる理由', '施工の流れ', '施工事例', 'よくある質問'], c: ['無料で相談する', '施工事例を見る'], n: ['施工実績1,200件（見本）', '保証15年（見本）'], w: ['蓄電池', '自社施工', '補助金', '点検', '保証'], g: ['Google タグマネージャー', 'Google アナリティクス', 'Google広告'], p: 180, r: 1840000}),
    'mihon-b.example': site('mihon-b.example', '見本くらべ', 1, {t: '太陽光・蓄電池の一括見積もり', d: '見本くらべは、複数の会社の見積もりを比べられる架空のサイトです。', h: '見積もりを、まとめて比べる。', h2: ['利用の流れ', '費用の相場', '補助金を調べる', '利用者の声'], c: ['無料で見積もりを比べる', '補助金を調べる'], n: ['最短60秒で依頼（見本）', '最大3社を比較（見本）'], w: ['見積もり', '比較', '無料', '補助金', '相場'], g: ['Google タグマネージャー', 'Google広告', 'Meta広告', 'Yahoo!広告'], p: 760, r: 920000}),
    'mihon-c.example': site('mihon-c.example', '見本でんき', 2, {t: '電気代から考える蓄電池', d: '見本でんきは、電気代の見直しから蓄電池を提案する架空の会社です。', h: '電気代の不安から、見直す。', h2: ['電気代のしくみ', 'シミュレーション', '導入までの流れ'], c: ['電気代を試算する', '資料請求'], n: ['相談無料（見本）'], w: ['電気代', '試算', '蓄電池', '節約', '相談'], g: ['Google アナリティクス', 'Meta広告'], p: 320, r: 2650000})};
  const NAMES = {'mihon-a.example': '見本ソーラー', 'mihon-b.example': '見本くらべ', 'mihon-c.example': '見本でんき'};
  const TR = {'mihon-a.example': [4200, 1300, 310, 28, 900], 'mihon-b.example': [18600, 5400, 1240, 96, 2600], 'mihon-c.example': [7100, 0, 520, 0, 3900]};
  const traffic = d => { const [organic, paid, organic_kw, paid_kw, meta] = TR[d]; return {domain: d, auto: {found: true, organic, organic_kw, paid, paid_kw, at: AT}, manual: {domain: d, source: '見本の記録', month: '2026-12', organic: null, google: null, meta, meta_ads: Math.round(meta / 300)}}; };
  const A = (headline, f, g, a, c, q) => ({headline, findings: f.map(([title, detail, basis, certainty]) => ({title, detail, basis, certainty})), groups: g.map(([name, items, reading]) => ({name, items, reading})), actions: a.map(([priority, title, detail, basis]) => ({priority, title, detail, basis})), cautions: c, questions: q});
  const AN = {
    keyword: A('補助金と価格を調べる語を広告の中心にし、比較や注意点を調べる語は記事で受けるのがよいと考えられます（見本）。', [['費用に関する語が多い', '「補助金」「価格」に続けて「いくら」「相場」が調べられています。金額を確かめたい人が多いと考えられます。', '掛け合わせワード', '仮説'], ['検索には季節の波がある', '1年の中で検索の強い時期と弱い時期があります。強い時期の前に広告とページを整えておくと使いやすくなります。', '検索の強さの推移', 'データで確認']], [['費用を知りたい', ['補助金', '価格', '費用'], '導入を前提に金額を調べている可能性があります。'], ['不安を確かめたい', ['デメリット', '寿命', '点検'], '失敗を避けたい気持ちが読み取れます。']], [['高', '補助金と価格で広告を分ける', '「補助金」と「価格・相場」で広告グループを分け、見出しとページの内容をそろえます。', '掛け合わせワード'], ['中', '注意点の記事を用意する', '後付けの注意点や寿命を正直に説明し、相談へつなげます。', '検索の目的の分類']], ['見本のデータです。実際の検索動向ではありません。'], ['補助金を調べる人向けの見出しを5本出して']),
    sites: A('見本くらべは集客の量、見本ソーラーは自社施工の安心感、見本でんきは電気代の切り口が中心です（見本）。', [['流入の中心が違う', '見本くらべは自然検索と検索広告、見本でんきはMeta広告の比率が高い状態です。', '流入元の比較', 'データで確認'], ['入口の言葉が違う', '「無料で見積もりを比べる」と「無料で相談する」では、期待される行動が異なります。', 'ボタンの文言', '仮説']], [['比較型', ['見本くらべ'], '選ぶ手間を減らす訴求です。'], ['施工会社型', ['見本ソーラー', '見本でんき'], '直接の相談につなげる訴求です。']], [['高', '施工まで任せられることを最初に伝える', 'ファーストビューで調査・工事・点検の担当範囲を示します。', '大見出し・説明文'], ['中', '費用の目安を載せる', '容量別の費用と条件を表で示し、比較サイトへ戻る人を減らします。', '中見出し']], ['会社名・数字はすべて架空です。'], ['見本ソーラーのファーストビュー案を出して'])};
  AN.industry = AN.sites;
  AN.own = A('自然検索が流入の中心で、Google広告は成果につながる割合が高い状態です（見本）。', [['広告の訪問は成果につながりやすい', '有料検索は、セッションあたりのキーイベントが自然検索より多くなっています。', 'チャネル別', 'データで確認']], [['成果に近い流入', ['Paid Search'], '予算を増やして試す候補です。']], [['高', '成果の出ている検索語を広告に加える', 'サーチコンソールでクリックの多い語を、広告の語句と見比べます。', '検索された語']], ['見本のデータです。'], ['次に直すべきページは？']);
  const VIEWS = {keyword: '広告運用', sites: 'LP・訴求', industry: '総合', own: '総合'};
  const PROPOSAL = {id: 1, title: '見本：蓄電池の集客提案', status: 'done', at: AT, error: null, material: {}, prompt: null, input: {keywords: KW.join(','), competitors: 'mihon-b.example,mihon-c.example', own_url: 'mihon-a.example'}, result: {
    summary: '費用と補助金を調べる人に、施工まで任せられる安心感を伝え、無料相談につなげる提案です（見本）。',
    customer: [{point: '補助金や価格を調べる語が多く、金額を確かめたい人がいると考えられる（仮説）', basis: '掛け合わせワード'}], competitor: [{point: '見本くらべは、複数社を比べられることを訴求している', basis: '大見出し・ボタンの文言'}], company: [{point: '見本ソーラーは、調査から点検まで自社で行う点が違いになる', basis: '説明文'}],
    targets: [{name: '費用を確かめたい人', situation: '導入を考え、金額と制度を調べている', need: '総額と、使える制度を知りたい', keywords: ['蓄電池 補助金', '蓄電池 価格'], message: '費用の内訳と制度の確認方法を、まとめてご案内します。'}, {name: '業者選びに迷う人', situation: '比較サイトや訪問販売で提案を受けている', need: '任せてよい会社かを確かめたい', keywords: ['蓄電池 比較'], message: '調査から点検まで、同じ会社が担当します。'}],
    appeals: [{axis: '費用の分かりやすさ', copy: '蓄電池の費用を、内訳からご説明', why: '価格・相場の検索に合う'}, {axis: '施工の安心', copy: '調査から点検まで、ひとつの会社で', why: '比較サイトとの違いを示せる'}],
    measures: [{priority: '高', title: '検索広告', detail: '補助金・価格の語から始め、相談につながる語を見極める', basis: '掛け合わせワード'}, {priority: '中', title: '費用のページを作る', detail: '容量別の費用と条件を表にする', basis: '競合の中見出し'}], checks: ['対応できる地域と、月の予算', '補助金の最新の条件']}};
  const g3 = l => l.map(([name, ...v]) => ({name, v})), s4 = l => l.map(([name, clicks, imp, pos]) => ({name, clicks, imp, ctr: +(clicks / imp * 100).toFixed(1), pos}));
  const days = Array.from({length: 28}, (_, i) => [iso(Date.UTC(2026, 10, 25) + i * DAY), 120 + (i * 37 % 60) + i]), sum = days.reduce((a, d) => a + d[1], 0);
  const OWN = {days: 28, ga: {from: days[0][0], to: days[27][0], total: [sum, Math.round(sum * .8), 96], prev: [Math.round(sum * .88), Math.round(sum * .71), 81], daily: days.map(([name, v]) => ({name, v: [v, v, 3]})),
    channels: g3([['Organic Search', 1960, 1600, 34], ['Paid Search', 1120, 930, 41], ['Paid Social', 760, 690, 12], ['Direct', 520, 400, 7], ['Referral', 160, 130, 2]]), sources: g3([['google / organic', 1720, 1420, 31], ['google / cpc', 1120, 930, 41], ['facebook / paid', 760, 690, 12], ['(direct) / (none)', 520, 400, 7]]), landing: g3([['/', 1650, 1300, 38], ['/price/', 940, 800, 29], ['/column/hojokin/', 830, 760, 14], ['/case/', 410, 350, 9]])},
    gsc: {from: days[0][0], to: days[25][0], total: {clicks: 1690, imp: 48200, ctr: 3.5, pos: 11.2}, prev: {clicks: 1480, imp: 45100, ctr: 3.3, pos: 12}, daily: days.slice(0, 26).map(([name, v]) => ({name, clicks: Math.round(v / 2.4), imp: v * 12, ctr: 3.5, pos: 11})), queries: s4([['見本ソーラー', 420, 900, 1.2], ['蓄電池 補助金', 310, 9800, 7.4], ['蓄電池 価格', 180, 7600, 9.1], ['太陽光 点検 費用', 95, 2100, 5.8]]), pages: s4([['https://mihon-a.example/', 610, 9200, 6.1], ['https://mihon-a.example/column/hojokin/', 480, 15100, 8.2], ['https://mihon-a.example/price/', 240, 8800, 9.5]])}};
  const IND = {id: 1, name: '見本：太陽光・蓄電池', keywords: KW, sites: Object.entries(NAMES).map(([domain, name]) => ({name, domain}))};
  const no = m => { throw Error(m || 'この公開版では、保存やAIの実行はできません。上の「アプリを開く」からお使いください'); };
  const rise = l => l.map((query, i) => ({query, value: 300 - i * 40, label: `${300 - i * 40}% 増加`})), top = l => l.map((query, i) => ({query, value: 100 - i * 14, label: String(100 - i * 14)}));

  window.api = async (path, body, raw) => {
    if (body || raw) no();
    const [p, qs] = path.split('?'), q = Object.fromEntries(new URLSearchParams(qs || ''));
    if (p === 'me') return {user: {name: '', role: 'member'}, open: false};
    if (p === 'home') return {daily: await api('daily'), line: line(53, i => [wave(i, 60, 22, 8)]).map(x => x.values[0]), history: (await api('history')).items, industries: [{id: 1, name: IND.name}]};
    if (p === 'history') return {items: [{kind: 'キーワード', label: KW.join('、'), hash: '#/keyword?kws=' + encodeURIComponent(KW.join(',')), at: AT}, {kind: '競合', label: Object.values(NAMES).join('、'), hash: '#/sites?urls=' + Object.keys(NAMES).join(','), at: AT}]};
    if (p === 'daily') return {at: AT, items: ['蓄電池', '太陽光発電'].map((word, i) => ({word, traffic: `${500 - i * 300}+`, news: '見本のニュース見出しです', url: '', source: '見本'}))};
    if (p === 'category') return {categories: [['11', '住まい・庭'], ['7', '金融'], ['45', '健康']], id: ['11', '7', '45'].includes(q.id) ? q.id : '11', rising: rise(KW.flatMap(k => [k, k + ' 補助金'])), top: top(KW.flatMap(k => [k, k + ' 費用']))};
    if (p === 'keyword') {
      const kws = list(q.kws), ix = kws.map(k => KW.indexOf(k)); if (ix.includes(-1)) no(`この公開版で見られる語は「${KW.join('」「')}」だけです。ほかの語は「アプリを開く」から調べてください`);
      const n = {'3m': 13, '5y': 261}[q.period] || 53;
      return {keywords: kws, volumes: {}, trends: {keywords: kws, period: q.period, line: line(n, i => { const j = i + 261 - n; return ix.map(k => k ? wave(j, 46, 10, 2) : wave(j, 68, 20, 12)); }), geo: ix.map(k => GEO[k]), related: kws.map(rel)}, cross: kws.map(cross)};
    }
    if (p === 'sites' || p === 'traffic') {
      const u = list(q.urls); if (u.some(d => !SITES[d])) no('この公開版で見られるサイトは、架空の見本3社だけです。実際のサイトは「アプリを開く」から調べてください');
      return p === 'sites' ? {sites: u.map(d => SITES[d])} : {items: u.map(traffic), on: true, free: true, left: 80};
    }
    if (p === 'industries') return {items: [IND]};
    if (p === 'industry') return {...IND, brand_error: null, trends: {period: '5y', line: line(261, i => [wave(i, 62, 18, 12), wave(i, 44, 10, 2)])}, sites: Object.keys(SITES).map((d, i) => { const s = SITES[d]; return {name: NAMES[d], domain: d, error: null, rank: s.rank.rank, history: s.rank.history, pages: s.sitemap.count, capped: false, title: s.title, description: s.description, claims: s.claims, tags: s.tags, brand: [46, 100, 28][i]}; })};
    if (p === 'google/props') return {ga: [{id: '1', name: '見本ソーラー', account: '見本'}], gsc: ['sc-domain:mihon-a.example']};
    if (p === 'own') return {...OWN, ga: q.ga ? OWN.ga : null, gsc: q.gsc ? OWN.gsc : null};
    if (p === 'proposals') return {items: [{id: 1, title: PROPOSAL.title, status: 'done', at: AT}], ai_note: ''};
    if (p === 'proposal') return PROPOSAL;
    if (p === 'analyses') return {items: [{id: 1, view: VIEWS[q.kind], question: '', result: AN[q.kind], status: 'done', error: null, at: AT}], ai_note: '', views: ['総合', 'ターゲット像', '広告運用', 'SEO・記事', 'LP・訴求']};
    if (p === 'volumes') return {count: 0, at: null};
    no();
  };
  // 見本の入口。自社サイト分析は、選ばなくても見本が出るようにする
  const own = PAGES.own; PAGES.own = (p, ok) => own(p.ga || p.gsc ? p : {...p, ga: '1', gsc: 'sc-domain:mihon-a.example'}, ok);
  document.body.insertAdjacentHTML('afterbegin', `<div id="demo"><b>見本データの公開版です。</b>会社名と数字はすべて架空です。<a href="#/keyword?kws=${encodeURIComponent(KW.join(','))}">キーワードの見本</a><a href="#/sites?urls=${Object.keys(NAMES).join(',')}">競合の見本</a><a href="#/industry?id=1">業界の見本</a><a class="btn mini" href="http://localhost:8870" title="アプリを起動しているパソコンで開けます">アプリを開く</a></div>`);
})();
