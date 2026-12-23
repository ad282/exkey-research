/* グラフ部品（SVG）。値はすべて esc() を通して出す */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = n => n == null ? '—' : Number(n).toLocaleString('ja-JP');
const COLORS = ['var(--s1)','var(--s2)','var(--s3)','var(--s4)','var(--s5)'];
const legend = names => names.length < 2 ? '' :
  `<div class="legend">${names.map((n,i)=>`<span><i style="background:${COLORS[i]}"></i>${esc(n)}</span>`).join('')}</div>`;

// 表示幅に合わせて描く（引き伸ばすと文字の大きさが画面ごとに変わるため）
const chartW = wide => { const w = document.getElementById('main').clientWidth, one = innerWidth <= 860; return Math.max(300, one ? w-64 : wide ? w-118 : (w-90)/2-46); };
function lineChart(points, names, {max, reverse, wide, fmt = num} = {}) {
  // points: [{date, values:[]}]
  if (!points.length) return '<p class="empty">データがありません</p>';
  const W = chartW(wide), H = wide ? 290 : 240, L = 46, R = 14, T = 12, B = 28;
  const all = points.flatMap(p => p.values).filter(v => v != null);
  let lo = 0, hi = max ?? Math.max(...all, 1);
  if (reverse) { lo = Math.min(...all); hi = Math.max(...all); const pad = Math.max((hi-lo)*.15, 1); lo = Math.max(1, Math.floor(lo-pad)); hi = Math.ceil(hi+pad); }
  const x = i => L + (W-L-R) * (points.length < 2 ? .5 : i/(points.length-1));
  const y = v => { const t = (v-lo)/(hi-lo || 1); return reverse ? T+(H-T-B)*t : H-B-(H-T-B)*t; };
  const ticks = [0,.25,.5,.75,1].map(t => lo+(hi-lo)*t);
  const step = Math.ceil(points.length/Math.max(3, Math.floor(W/110)));
  const days = new Date(points.at(-1).date) - new Date(points[0].date) < 100*864e5; // 短い期間は月日で出す
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(names.join('、'))}の推移">`;
  for (const t of ticks) s += `<line x1="${L}" x2="${W-R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${L-7}" y="${y(t)+4}" text-anchor="end">${fmt(Math.round(t))}</text>`;
  points.forEach((p,i) => { if (i%step===0) s += `<text x="${x(i)}" y="${H-7}" text-anchor="middle">${esc((days ? p.date.slice(5,10) : p.date.slice(0,7)).replace('-','/'))}</text>`; });
  names.forEach((n,k) => {
    let d = '', on = false;
    points.forEach((p,i) => { const v = p.values[k]; if (v == null) { on = false; return; } d += `${on?'L':'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; on = true; });
    if (names.length === 1 && !reverse) s += `<path d="${d}L${x(points.length-1)} ${y(lo)}L${x(0)} ${y(lo)}Z" fill="${COLORS[0]}" opacity=".1"/>`;
    s += `<path class="draw" pathLength="1" d="${d}" fill="none" stroke="${COLORS[k]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  });
  s += `<line class="cross" y1="${T}" y2="${H-B}" stroke="var(--sub)" opacity="0"/>`;
  const w = (W-L-R)/Math.max(points.length-1,1);
  points.forEach((p,i) => { s += `<rect x="${x(i)-w/2}" y="${T}" width="${w}" height="${H-T-B}" fill="transparent" data-x="${x(i)}" data-tip="${esc(p.date.replaceAll('-','/')+(p.partial?'（途中）':'')+'\n'+names.map((n,k)=>`${n}：${fmt(p.values[k])}`).join('\n'))}"/>`; });
  return legend(names) + s + '</svg>';
}

function hbars(rows, unit = '') {
  // rows: [{label, value, tip}]
  const m = Math.max(...rows.map(r => r.value), 1);
  return rows.map(r => `<div class="hb" data-tip="${esc(r.tip || `${r.label}：${num(r.value)}${unit}`)}"><span>${esc(r.label)}</span><div><b style="width:${r.value/m*100}%${r.value ? '' : ';display:none'}"></b></div><span>${num(r.value)}${unit}</span></div>`).join('');
}

function columns(rows, unit = '') {
  const W = chartW(false), H = 230, B = 26, T = 22, m = Math.max(...rows.map(r => r.value), 1), w = W/rows.length, bw = Math.min(24, w*.6);
  const top = rows.reduce((a,r,i) => r.value > rows[a].value ? i : a, 0);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="月ごとの棒グラフ"><line x1="0" x2="${W}" y1="${H-B}" y2="${H-B}" stroke="var(--line)"/>` + rows.map((r,i) => {
    const h = (H-B-T)*r.value/m, x = w*i+(w-bw)/2, y = H-B-h, q = Math.min(4,h);
    return `<path d="M${x} ${H-B}V${y+q}Q${x} ${y} ${x+q} ${y}H${x+bw-q}Q${x+bw} ${y} ${x+bw} ${y+q}V${H-B}Z" fill="var(--s1)"/>
    ${i===top?`<text class="k" x="${x+bw/2}" y="${y-6}" text-anchor="middle">${num(r.value)}${unit}</text>`:''}
    <text x="${x+bw/2}" y="${H-8}" text-anchor="middle">${esc(r.label)}</text>
    <rect x="${w*i}" y="0" width="${w}" height="${H-B}" fill="transparent" data-tip="${esc(`${r.label}：${num(r.value)}${unit}`)}"/>`;
  }).join('') + '</svg>';
}

const PREF = {'01':['北海道',12,0],'02':['青森',12,1],'05':['秋田',11,2],'03':['岩手',12,2],'06':['山形',11,3],'04':['宮城',12,3],'17':['石川',9,4],'16':['富山',10,4],'15':['新潟',11,4],'07':['福島',12,4],
'18':['福井',8,5],'21':['岐阜',9,5],'20':['長野',10,5],'10':['群馬',11,5],'09':['栃木',12,5],'08':['茨城',13,5],'32':['島根',4,6],'31':['鳥取',5,6],'28':['兵庫',6,6],'26':['京都',7,6],'25':['滋賀',8,6],'23':['愛知',9,6],'19':['山梨',10,6],'11':['埼玉',11,6],'13':['東京',12,6],'12':['千葉',13,6],
'35':['山口',3,7],'34':['広島',4,7],'33':['岡山',5,7],'27':['大阪',7,7],'29':['奈良',8,7],'24':['三重',9,7],'22':['静岡',10,7],'14':['神奈川',12,7],'42':['長崎',0,8],'41':['佐賀',1,8],'40':['福岡',2,8],'44':['大分',3,8],'38':['愛媛',5,8],'37':['香川',6,8],'30':['和歌山',8,8],
'43':['熊本',2,9],'45':['宮崎',3,9],'39':['高知',5,9],'36':['徳島',6,9],'46':['鹿児島',2,10],'47':['沖縄',0,11]};
const RAMP = ['#edf4fd','#cfe2f9','#a3c8f3','#6ea8ea','#257de0','#14559f'];
function prefMap(geo) {
  const S = 44;
  return `<svg viewBox="0 0 ${14*S} ${12*S}" role="img" aria-label="都道府県別の関心の高さ">` + Object.entries(PREF).map(([c,[n,x,y]]) => {
    const v = geo[c], i = v == null ? -1 : Math.min(5, Math.floor(v/17));
    return `<g data-tip="${esc(`${n}：${v == null ? 'データなし' : v}`)}"><rect x="${x*S+1}" y="${y*S+1}" width="${S-2}" height="${S-2}" rx="4" fill="${i<0?'#eceeeb':RAMP[i]}"/>
    <text x="${x*S+S/2}" y="${y*S+S/2+4}" text-anchor="middle" style="fill:${i>3?'#fff':'#1c2321'};font-size:${n.length>2?11:12.5}px">${n}</text></g>`;
  }).join('') + '</svg>';
}

function wordMap(kw, tree) {
  // 左右に枝分かれする図。行ごとに高さを確保するので文字は重ならない
  if (!tree.length) return '<p class="empty">つながりを出せる候補がありませんでした</p>';
  const W = 960, RH = 25, half = Math.ceil(tree.length/2), sides = [tree.slice(0,half), tree.slice(half)];
  const rows = sides.map(s => s.reduce((a,t) => a+Math.max(1,t.children.length)+.5, 0)), H = Math.max(...rows, 4)*RH+10, cy = H/2;
  const cut = (s,n) => s.length > n ? s.slice(0,n-1)+'…' : s;
  let lines = '', nodes = '';
  sides.forEach((side,si) => {
    const d = si ? -1 : 1, x1 = W/2+d*150, x2 = W/2+d*285; let y = (H-rows[si]*RH)/2;
    for (const t of side) {
      const n = Math.max(1,t.children.length), my = y+n*RH/2, q = `${kw} ${t.word}`;
      lines += `<path d="M${W/2} ${cy}C${W/2+d*90} ${cy} ${x1-d*70} ${my} ${x1} ${my}" fill="none" stroke="#b9c1bc" stroke-width="1.5"/>`;
      const label = cut(t.word,8), w = [...label].length*13.5+18;
      nodes += `<g class="hit" data-kw="${esc(q)}" data-tip="${esc(q)}\nクリックで調べる" tabindex="0" role="link"><rect x="${d>0?x1-6:x1-w+6}" y="${my-13}" width="${w}" height="26" rx="6" fill="var(--accent-soft)"/><text class="k" x="${d>0?x1-6+w/2:x1+6-w/2}" y="${my+4.5}" text-anchor="middle" style="font-size:13px;font-weight:600">${esc(label)}</text></g>`;
      t.children.forEach((c,i) => {
        const yy = y+RH*(i+.5), sx = x1+d*(w-6);
        lines += `<path d="M${sx} ${my}C${sx+d*18} ${my} ${x2-d*18} ${yy} ${x2-d*5} ${yy}" fill="none" stroke="var(--line)"/>`;
        nodes += `<g class="hit" data-kw="${esc(q+' '+c)}" data-tip="${esc(q+' '+c)}\nクリックで調べる" tabindex="0" role="link"><rect x="${d>0?x2-4:x2-190}" y="${yy-12}" width="194" height="24" fill="transparent"/><text class="k" x="${x2}" y="${yy+4.5}" text-anchor="${d>0?'start':'end'}" style="font-size:13px">${esc(cut(c,14))}</text></g>`;
      });
      y += (n+.5)*RH;
    }
  });
  const c = cut(kw,10), cw = [...c].length*15+28;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(kw)}のつながり図">${lines}<rect x="${W/2-cw/2}" y="${cy-18}" width="${cw}" height="36" rx="8" fill="var(--accent)"/><text x="${W/2}" y="${cy+5}" text-anchor="middle" style="fill:#fff;font-size:15px;font-weight:700">${esc(c)}</text>${nodes}</svg>`;
}

function scatter(pts, ax, ay) {
  // ax/ay: {label, log, reverse, low, high}  右・上ほど「大きい／強い」に揃える
  const W = chartW(true), H = Math.min(480, Math.max(340, W*.5)), L = 60, R = 40, T = 24, B = 50;
  const f = (a,v) => a.log ? Math.log10(Math.max(v,1)) : v;
  const range = (a,k) => { const v = pts.map(p => f(a,p[k])); let lo = Math.min(...v), hi = Math.max(...v); const d = (hi-lo || 1)*.12; return [lo-d, hi+d]; };
  const rx = range(ax,'x'), ry = range(ay,'y');
  const px = v => { let t = (f(ax,v)-rx[0])/(rx[1]-rx[0]); if (ax.reverse) t = 1-t; return L+(W-L-R)*t; };
  const py = v => { let t = (f(ay,v)-ry[0])/(ry[1]-ry[0]); if (ay.reverse) t = 1-t; return H-B-(H-T-B)*t; };
  const boxes = pts.map(p => [px(p.x)-7, py(p.y)-7, px(p.x)+7, py(p.y)+7]);
  const hit = b => b[0] < 2 || b[2] > W-2 || b[1] < 2 || b[3] > H-B || boxes.some(o => b[0]<o[2] && b[2]>o[0] && b[1]<o[3] && b[3]>o[1]);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ax.label)}と${esc(ay.label)}の位置"><rect x="${L}" y="${T}" width="${W-L-R}" height="${H-T-B}" fill="none" stroke="var(--line)"/>
  <line x1="${(L+W-R)/2}" x2="${(L+W-R)/2}" y1="${T}" y2="${H-B}" stroke="var(--line)"/><line x1="${L}" x2="${W-R}" y1="${(T+H-B)/2}" y2="${(T+H-B)/2}" stroke="var(--line)"/>
  <text x="${L}" y="${H-B+19}">${esc(ax.low)}</text><text x="${W-R}" y="${H-B+19}" text-anchor="end">${esc(ax.high)}</text><text class="k" x="${(L+W-R)/2}" y="${H-10}" text-anchor="middle" style="font-weight:600">${esc(ax.label)}</text>
  <text x="${L}" y="${T-8}">${esc(ay.high)}</text><text x="${L+6}" y="${H-B-8}">${esc(ay.low)}</text><text class="k" transform="translate(${L-24} ${(T+H-B)/2}) rotate(-90)" text-anchor="middle" style="font-weight:600">${esc(ay.label)}</text>`;
  for (const p of pts) {
    const x = px(p.x), y = py(p.y), w = [...p.name].reduce((a,c) => a+(c.charCodeAt(0)<256?7.5:13),0);
    const cand = [[x+10,y-8,x+10+w,y+8,'start',x+10,y+4],[x-10-w,y-8,x-10,y+8,'end',x-10,y+4],[x-w/2,y-26,x+w/2,y-10,'middle',x,y-13],[x-w/2,y+10,x+w/2,y+26,'middle',x,y+22]];
    const c = cand.find(b => !hit(b)) || cand[2]; boxes.push(c.slice(0,4));
    s += `<g data-tip="${esc(p.tip)}"><circle cx="${x}" cy="${y}" r="16" fill="transparent"/><circle cx="${x}" cy="${y}" r="6" fill="var(--s1)" stroke="#fff" stroke-width="2"/><text class="k" x="${c[5]}" y="${c[6]}" text-anchor="${c[4]}" style="font-size:13px">${esc(p.name)}</text></g>`;
  }
  return s + '</svg>';
}

document.addEventListener('mousemove', e => {
  const t = e.target.closest?.('[data-tip]'), tip = document.getElementById('tip');
  document.querySelectorAll('.cross[opacity="1"]').forEach(c => c.setAttribute('opacity','0'));
  if (!t) { tip.style.opacity = 0; return; }
  if (t.dataset.x) { const c = t.parentNode.querySelector('.cross'); c.setAttribute('x1',t.dataset.x); c.setAttribute('x2',t.dataset.x); c.setAttribute('opacity','1'); }
  tip.textContent = t.dataset.tip; tip.style.opacity = 1;
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.min(e.clientX+14, innerWidth-r.width-8)+'px';
  tip.style.top = (e.clientY+r.height+22 > innerHeight ? e.clientY-r.height-12 : e.clientY+16)+'px';
});
