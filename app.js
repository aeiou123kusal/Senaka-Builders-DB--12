'use strict';
/* ═══════════════════════════════════════════════
   SENAKA GROUP DASHBOARD — app.js v6.0
   Real-time Operations & Finance Intelligence
═══════════════════════════════════════════════ */

/* ─── CONFIG ─── */
const SHEET_ID = '17XLTUh4GQ3uy11k26tovC3lgipijrwCMfxb_G7rPvTk';
const TABS = {
  bank:'BankPosition', cash:'CashInHand',
  invoices:'InvoiceReceivables', finance:'FinanceLiability',
  tenderCompleted:'Completed Tender Status', tenderOngoing:'On-going Tender Status',
  vehicle:'VehicleFleet', filling:'FillingStation', freshness:'DataFreshness'
};
const PAGES = ['bank','cash','invoices','finance','tender','vehicle','filling'];
const PAGE_TITLES = {
  bank:'🏦 Bank Position', cash:'💵 Cash in Hand', invoices:'📋 Invoice Receivables',
  finance:'🏛️ Finance Liability', tender:'🏗️ Tender / Production',
  vehicle:'🚛 Vehicle Fleet', filling:'⛽ Filling Station'
};
const FRESHNESS_MAP = {
  'bank position':'bank','cash in hand':'cash','invoice receivables':'invoices',
  'finance liability':'finance','tender production':'tender',
  'vehicle fleet':'vehicle','filling station':'filling'
};

/* ─── THEME ─── */
const C = {
  bg:'#0a0e1a', card:'#0d1526', primary:'#2563eb', sec:'#7c3aed',
  accent:'#a78bfa', text:'#e2e8f0', muted:'#94a3b8',
  green:'#34d399', amber:'#fbbf24', red:'#f87171', gray:'#64748b', blue:'#3b82f6',
  grid:'rgba(124,58,237,0.09)', tick:'#6b7280',
  PALETTE:['#2563eb','#7c3aed','#34d399','#fbbf24','#f87171','#3b82f6',
           '#a78bfa','#f59e0b','#10b981','#ef4444','#8b5cf6','#06b6d4','#ec4899','#84cc16']
};
const KPI_RGB = { green:'52,211,153', amber:'251,191,36', red:'248,113,113',
                  blue:'59,130,246', purple:'124,58,237', primary:'37,99,235' };

/* ─── STATE ─── */
const State = { currentPage:'bank', charts:{}, initialized:new Set(), freshnessData:[], tankLevels:{} };

/* ═══════════════════════════════════════════════
   ANIMATED BACKGROUND CANVAS
═══════════════════════════════════════════════ */
function initBgCanvas() {
  const canvas = document.getElementById('bg-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let W, H, dots = [];

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
    dots = Array.from({length: 55}, () => ({
      x:Math.random()*W, y:Math.random()*H,
      vx:(Math.random()-.5)*.25, vy:(Math.random()-.5)*.25,
      r:Math.random()*1.5+.5
    }));
  }
  function draw() {
    ctx.clearRect(0,0,W,H);
    for (let i=0; i<dots.length; i++) {
      const d = dots[i];
      d.x+=d.vx; d.y+=d.vy;
      if (d.x<0||d.x>W) d.vx*=-1;
      if (d.y<0||d.y>H) d.vy*=-1;
      ctx.beginPath(); ctx.arc(d.x,d.y,d.r,0,Math.PI*2);
      ctx.fillStyle='rgba(124,58,237,0.25)'; ctx.fill();
    }
    ctx.lineWidth=.5;
    for (let i=0; i<dots.length; i++) {
      for (let j=i+1; j<dots.length; j++) {
        const dx=dots[i].x-dots[j].x, dy=dots[i].y-dots[j].y;
        const dist=Math.sqrt(dx*dx+dy*dy);
        if (dist<110) {
          ctx.globalAlpha=(1-dist/110)*.12;
          ctx.strokeStyle='rgba(124,58,237,1)';
          ctx.beginPath(); ctx.moveTo(dots[i].x,dots[i].y); ctx.lineTo(dots[j].x,dots[j].y); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha=1;
    requestAnimationFrame(draw);
  }
  resize();
  window.addEventListener('resize', resize);
  draw();
}

/* ═══════════════════════════════════════════════
   SOUND EFFECTS
═══════════════════════════════════════════════ */
const Sound = {
  ctx:null, enabled:true,
  init() { try { this.ctx=new(window.AudioContext||window.webkitAudioContext)(); } catch(e){ this.enabled=false; } },
  unlock() { if (this.ctx?.state==='suspended') this.ctx.resume(); },
  async _tone(freq, type, dur, vol, sweep) {
    if (!this.enabled||!this.ctx) return;
    try {
      if (this.ctx.state==='suspended') await this.ctx.resume();
      const osc=this.ctx.createOscillator(), gain=this.ctx.createGain();
      osc.connect(gain); gain.connect(this.ctx.destination);
      osc.type=type||'sine';
      const t=this.ctx.currentTime;
      osc.frequency.setValueAtTime(freq,t);
      if (sweep) osc.frequency.exponentialRampToValueAtTime(sweep,t+dur*.75);
      gain.gain.setValueAtTime(vol||.08,t);
      gain.gain.exponentialRampToValueAtTime(.001,t+dur);
      osc.start(t); osc.stop(t+dur);
    } catch(e){}
  },
  nav()     { this._tone(480,'sine',.13,.12,740); setTimeout(()=>this._tone(740,'sine',.13,.10),85); },
  click()   { this._tone(880,'square',.05,.06); },
  chart()   { this._tone(660,'sine',.09,.08); setTimeout(()=>this._tone(990,'sine',.07,.06),65); },
  success() {
    this._tone(523,'sine',.18,.12);
    setTimeout(()=>this._tone(659,'sine',.18,.12),120);
    setTimeout(()=>this._tone(784,'sine',.26,.12),240);
  },
  warn()    { this._tone(280,'triangle',.22,.10,210); },
  refresh() { this._tone(580,'sine',.22,.10,920); },
  load()    { this._tone(320,'sine',.16,.08,500); setTimeout(()=>this._tone(440,'sine',.12,.06,520),140); },
  liquid()  {
    this._tone(155,'sine',.35,.10,185);
    setTimeout(()=>this._tone(195,'sine',.25,.08,152),175);
    setTimeout(()=>this._tone(140,'sine',.2,.06,165),320);
  }
};

/* ═══════════════════════════════════════════════
   UTILITIES
═══════════════════════════════════════════════ */
function fmtLKR(n, compact) {
  if (n==null||isNaN(n)) return '—';
  const abs=Math.abs(n);
  if (compact) {
    if (abs>=1e7) return (n/1e7).toFixed(2)+'Cr';
    if (abs>=1e5) return (n/1e5).toFixed(2)+'L';
    if (abs>=1e3) return (n/1e3).toFixed(1)+'K';
  }
  return new Intl.NumberFormat('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
}
function fmtLKRFull(n) {
  if (n==null||isNaN(n)) return '—';
  return new Intl.NumberFormat('en-LK',{minimumFractionDigits:0,maximumFractionDigits:0}).format(Math.round(n));
}
function fmtDate(d) {
  if (!d) return '—';
  if (d instanceof Date) return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
  return String(d);
}
function daysAgo(d) {
  if (!d) return null;
  const date=d instanceof Date?d:new Date(d); if (isNaN(date)) return null;
  const today=new Date(); today.setHours(0,0,0,0);
  const then=new Date(date); then.setHours(0,0,0,0);
  return Math.floor((today-then)/86400000);
}
function statusBadge(label, cls) { return `<span class="badge badge-${cls}">${label}</span>`; }
function progressBar(pct) {
  const p=Math.min(100,Math.max(0,pct||0));
  const col=p>=75?'var(--green)':p>=50?'var(--blue)':p>=25?'var(--amber)':'var(--red)';
  return `<div class="prog-bar-wrap"><div class="prog-bar-bg"><div class="prog-bar-fill" style="width:${p}%;background:${col}"></div></div><span class="prog-pct">${p.toFixed(0)}%</span></div>`;
}
function freshnessAge(d) {
  const days=daysAgo(d);
  if (days==null) return {badge:'ft-unknown',label:'Unknown',pill:'gray'};
  if (days===0)   return {badge:'ft-fresh',  label:'Live',    pill:'green'};
  if (days===1)   return {badge:'ft-warn',   label:'1d old',  pill:'amber'};
  return          {badge:'ft-stale',   label:`${days}d old`, pill:'red'};
}

/* ─── COUNTUP ─── */
function countUp(el, target, dur=1100, prefix='', suffix='') {
  if (!el) return;
  const start=performance.now();
  function tick(now) {
    const t=Math.min(1,(now-start)/dur);
    const ease=1-Math.pow(1-t,3);
    el.textContent=prefix+(target*ease>=1000?fmtLKR(target*ease):Math.round(target*ease).toLocaleString())+suffix;
    if (t<1) requestAnimationFrame(tick);
    else el.textContent=prefix+(target>=1000?fmtLKR(target):target.toLocaleString())+suffix;
  }
  requestAnimationFrame(tick);
}

/* ─── KPI RENDER ─── */
function renderKPIs(containerId, cards) {
  const el=document.getElementById(containerId); if (!el) return;
  el.innerHTML=cards.map((c,i)=>{
    const col=c.color||'primary';
    const rgb=KPI_RGB[col]||'37,99,235';
    return `<div class="kpi-card" style="--kpi-color:var(--${col});--kpi-rgb:${rgb};--stagger:${i}">
      <span class="kpi-icon">${c.icon||'📊'}</span>
      <div class="kpi-value" data-raw="${c.rawVal||0}" data-pfx="${c.prefix||''}" data-sfx="${c.suffix||''}">${c.value}</div>
      <div class="kpi-label">${c.label}</div>
      ${c.delta?`<div class="kpi-delta">${c.delta}</div>`:''}
    </div>`;
  }).join('');
}

/* ─── TOAST ─── */
function toast(msg, type='') {
  const wrap=document.getElementById('toast-wrap'); if (!wrap) return;
  const el=document.createElement('div');
  el.className=`toast toast-${type}`; el.textContent=msg;
  wrap.appendChild(el);
  setTimeout(()=>{ el.classList.add('hiding'); setTimeout(()=>el.remove(),350); },3200);
}

/* ─── NO-DATA STATE ─── */
function showNoData(sectionId, tabName, msg) {
  const pg=document.getElementById(sectionId); if (!pg) return;
  pg.querySelector('.no-data-state')?.remove();
  const el=document.createElement('div'); el.className='no-data-state';
  el.innerHTML=`<div class="no-data-icon">📭</div>
    <div class="no-data-title">${msg||'No data available'}</div>
    <div class="no-data-sub">Ensure the Google Sheet has a tab named <strong>"${tabName}"</strong>. Data appears automatically once updated.</div>
    <div class="no-data-sheet">Expected tab: ${tabName}</div>`;
  const ref=pg.querySelector('.kpi-row')||pg.querySelector('.charts-row')||pg.firstChild;
  pg.insertBefore(el,ref);
}

/* ─── TABLE HELPERS ─── */
function setTableCount(id, n) {
  const el=document.getElementById(id); if (el) el.textContent=`${n} record${n!==1?'s':''}`;
}
function filterRows(rows, q) {
  if (!q) return rows;
  const lq=q.toLowerCase();
  return rows.filter(r=>Object.values(r).some(v=>v!=null&&String(v).toLowerCase().includes(lq)));
}
function renderRowsInto(tbody, rows, renderer) {
  if (!tbody||!renderer) return;
  if (!rows?.length) { tbody.innerHTML=`<tr class="no-data"><td colspan="99">No records found</td></tr>`; return; }
  tbody.innerHTML=rows.map(renderer).join('');
  tbody.querySelectorAll('.expand-btn').forEach(btn=>{
    btn.addEventListener('click',function(){
      Sound.click();
      const next=this.closest('tr').nextElementSibling;
      if (next?.classList.contains('expand-row')) {
        this.classList.toggle('open');
        next.style.display=next.style.display==='none'?'':'none';
      }
    });
  });
}
function makeTableSortable(tableId, searchId, allRows) {
  const tbl=document.getElementById(tableId); if (!tbl) return;
  let sortCol=null, sortDir=1;
  function sorted(rows) {
    if (!sortCol) return rows;
    return [...rows].sort((a,b)=>{
      const av=a[sortCol],bv=b[sortCol];
      if (av==null) return 1; if (bv==null) return -1;
      if (av instanceof Date&&bv instanceof Date) return (av-bv)*sortDir;
      if (typeof av==='number'&&typeof bv==='number') return (av-bv)*sortDir;
      return String(av).localeCompare(String(bv))*sortDir;
    });
  }
  tbl.querySelectorAll('thead th[data-col]').forEach(th=>{
    th.addEventListener('click',()=>{
      Sound.click();
      const col=th.dataset.col;
      if (sortCol===col) sortDir*=-1; else { sortCol=col; sortDir=1; }
      tbl.querySelectorAll('thead th').forEach(t=>t.classList.remove('sort-asc','sort-desc'));
      th.classList.add(sortDir===1?'sort-asc':'sort-desc');
      const q=document.getElementById(searchId)?.value||'';
      renderRowsInto(tbl.querySelector('tbody'),sorted(filterRows(allRows,q)),allRows._renderer);
    });
  });
  const se=document.getElementById(searchId);
  if (se) se.addEventListener('input',()=>{
    renderRowsInto(tbl.querySelector('tbody'),sorted(filterRows(allRows,se.value)),allRows._renderer);
  });
}

/* ═══════════════════════════════════════════════
   GOOGLE SHEETS FETCHER
═══════════════════════════════════════════════ */
const Sheets = {
  SIGS: {
    'BankPosition':['bank name','account number'],'CashInHand':['cash float name'],
    'InvoiceReceivables':['invoice number','invoice amount'],'FinanceLiability':['loan account','capital outstanding'],
    'Completed Tender Status':['tender no','production start'],'On-going Tender Status':['total qty casted','balance to cast'],
    'VehicleFleet':['vehicle number','total distance'],'FillingStation':['petrol sales','diesel sales'],
    'DataFreshness':['page name','data owner']
  },
  async fetch(tabName) {
    const url=`https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(tabName)}&_t=${Date.now()}`;
    try {
      const res=await fetch(url); const text=await res.text();
      const match=text.match(/setResponse\(([\s\S]+?)\);\s*$/);
      if (!match) return null;
      const data=JSON.parse(match[1]);
      if (data.status!=='ok') return null;
      const parsed=this._parse(data.table,tabName);
      if (!this._verify(parsed,tabName)) { console.warn(`Tab mismatch: "${tabName}"`); return null; }
      return parsed;
    } catch(e){ console.warn(`Sheet error "${tabName}":`,e.message); return null; }
  },
  _parse(table,tabName) {
    if (!table?.cols||!table?.rows) return {cols:[],rows:[],tab:tabName};
    const cols=table.cols.map(c=>c.label||c.id||'');
    const rows=table.rows.filter(r=>r?.c).map(row=>{
      const obj={};
      row.c.forEach((cell,i)=>{
        const k=cols[i]; if (!k) return;
        if (!cell||cell.v==null) { obj[k]=null; return; }
        if (typeof cell.v==='string'&&cell.v.startsWith('Date(')) {
          const m=cell.v.match(/Date\((\d+),(\d+),(\d+)\)/);
          obj[k]=m?new Date(+m[1],+m[2],+m[3]):null;
        } else { obj[k]=cell.v; }
        if (cell.f) obj[`$${k}`]=cell.f;
      });
      return obj;
    }).filter(r=>r&&Object.values(r).some(v=>v!==null&&v!==''));
    return {cols,rows,tab:tabName};
  },
  _verify(data,tabName) {
    const sigs=this.SIGS[tabName]; if (!sigs) return true;
    if (!data?.cols.length) return false;
    const cl=data.cols.map(c=>c.toLowerCase());
    return sigs.some(s=>cl.some(c=>c.includes(s)));
  }
};

/* ═══════════════════════════════════════════════
   CHART FACTORY
═══════════════════════════════════════════════ */
const Charts = {
  _base() {
    return {
      responsive:true, maintainAspectRatio:false,
      animation:{ duration:950, easing:'easeInOutQuart' },
      plugins:{
        legend:{ labels:{ color:C.text, font:{family:"Georgia,'Times New Roman',serif",size:10}, padding:14, usePointStyle:true, pointStyleWidth:8 }},
        tooltip:{
          backgroundColor:'rgba(13,21,38,0.97)', borderColor:'rgba(124,58,237,0.45)', borderWidth:1,
          titleColor:C.accent, bodyColor:C.text,
          titleFont:{family:"Georgia,'Times New Roman',serif",size:11},
          bodyFont:{family:"Georgia,'Times New Roman',serif",size:11},
          padding:12, cornerRadius:9
        }
      }
    };
  },
  destroy(id) { if (State.charts[id]) { State.charts[id].destroy(); delete State.charts[id]; } },

  bar(id, labels, datasets, opts={}) {
    this.destroy(id);
    const canvas=document.getElementById(id); if (!canvas) return;
    const cfg=this._base();
    const axisStyle={ grid:{color:C.grid}, ticks:{color:C.tick,font:{family:"Georgia,'Times New Roman',serif",size:9}}, border:{display:false}};
    cfg.scales={ x:{...axisStyle}, y:{...axisStyle} };
    if (opts.horizontal) {
      cfg.indexAxis='y';
      cfg.scales.x.ticks.callback=v=>opts.currency?fmtLKR(v,true):v.toLocaleString();
      cfg.plugins.tooltip.callbacks={ label:ctx=>opts.currency?` Rs. ${fmtLKR(ctx.parsed.x)}`:`${ctx.parsed.x.toLocaleString()}${opts.unit||''}` };
    } else {
      cfg.scales.y.ticks.callback=v=>opts.currency?fmtLKR(v,true):v.toLocaleString();
      cfg.plugins.tooltip.callbacks={ label:ctx=>opts.currency?` Rs. ${fmtLKR(ctx.parsed.y)}`:`${ctx.parsed.y.toLocaleString()}${opts.unit||''}` };
    }
    if (opts.stacked) { cfg.scales.x.stacked=true; cfg.scales.y.stacked=true; }
    if (opts.extra) Object.assign(cfg,opts.extra);
    State.charts[id]=new Chart(canvas,{
      type:'bar',
      data:{ labels, datasets:datasets.map((d,i)=>({
        backgroundColor:d.colors||(Array.isArray(d.data)?d.data.map((_,j)=>C.PALETTE[j%C.PALETTE.length]):C.PALETTE[i%C.PALETTE.length]),
        borderRadius:opts.stacked?0:6, borderSkipped:false, ...d
      }))},
      options:cfg
    });
    canvas.addEventListener('click',()=>{ Sound.unlock(); Sound.chart(); },{passive:true});
    return State.charts[id];
  },

  donut(id, labels, data, opts={}) {
    this.destroy(id);
    const canvas=document.getElementById(id); if (!canvas) return;
    const cfg=this._base();
    cfg.cutout=opts.cutout||'62%';
    cfg.plugins.legend.position='bottom';
    if (opts.rotation) cfg.rotation=opts.rotation;
    if (opts.circumference) cfg.circumference=opts.circumference;
    cfg.plugins.tooltip.callbacks={
      label:ctx=>opts.currency?` ${ctx.label}: Rs. ${fmtLKR(ctx.parsed)}`:`${ctx.label}: ${ctx.parsed.toLocaleString()}${opts.unit||''}`
    };
    const plugins=[];
    if (opts.centerText) {
      plugins.push({
        id:'center',
        afterDraw(chart){
          const {ctx,chartArea:{left,right,top,bottom}}=chart;
          const cx=(left+right)/2, cy=opts.circumference?top+(bottom-top)*.82:(top+bottom)/2;
          ctx.save();
          ctx.font=`700 1.2rem Georgia,'Times New Roman',serif`;
          ctx.fillStyle=opts.centerColor||C.text;
          ctx.textAlign='center';
          ctx.fillText(opts.centerText,cx,cy);
          if (opts.centerSub){
            ctx.font=`0.62rem Georgia,'Times New Roman',serif`;
            ctx.fillStyle=C.muted;
            ctx.fillText(opts.centerSub,cx,cy+18);
          }
          ctx.restore();
        }
      });
    }
    State.charts[id]=new Chart(canvas,{
      type:'doughnut',
      data:{ labels, datasets:[{ data, backgroundColor:C.PALETTE.slice(0,data.length), borderColor:C.card, borderWidth:3, hoverOffset:8 }]},
      options:cfg, plugins
    });
    canvas.addEventListener('click',()=>{ Sound.unlock(); Sound.chart(); },{passive:true});
    return State.charts[id];
  },

  polar(id, labels, data, opts={}) {
    this.destroy(id);
    const canvas=document.getElementById(id); if (!canvas) return;
    const cfg=this._base();
    cfg.plugins.legend.position='right';
    cfg.scales={ r:{ grid:{color:C.grid}, ticks:{color:C.tick,font:{family:"Georgia,'Times New Roman',serif",size:9},backdropColor:'transparent'}, pointLabels:{color:C.muted,font:{family:"Georgia,'Times New Roman',serif",size:10}}}};
    cfg.plugins.tooltip.callbacks={ label:ctx=>` ${ctx.label}: ${ctx.parsed.r.toLocaleString()}${opts.unit||''}` };
    State.charts[id]=new Chart(canvas,{
      type:'polarArea',
      data:{ labels, datasets:[{ data, backgroundColor:C.PALETTE.slice(0,data.length).map(c=>c+'99'), borderColor:C.PALETTE.slice(0,data.length), borderWidth:1.5 }]},
      options:cfg
    });
    canvas.addEventListener('click',()=>{ Sound.unlock(); Sound.chart(); },{passive:true});
    return State.charts[id];
  },

  scatter(id, datasets, opts={}) {
    this.destroy(id);
    const canvas=document.getElementById(id); if (!canvas) return;
    const cfg=this._base();
    const axisStyle={ grid:{color:C.grid}, ticks:{color:C.tick,font:{family:"Georgia,'Times New Roman',serif",size:9}}, border:{display:false}};
    cfg.scales={
      x:{...axisStyle, title:{display:true,text:opts.xLabel||'X',color:C.muted,font:{family:"Georgia,'Times New Roman',serif",size:9}}},
      y:{...axisStyle, title:{display:true,text:opts.yLabel||'Y',color:C.muted,font:{family:"Georgia,'Times New Roman',serif",size:9}}}
    };
    cfg.plugins.tooltip.callbacks={ label:ctx=>`${ctx.raw.label||''} (${ctx.raw.x.toFixed(1)}, ${ctx.raw.y.toFixed(1)})` };
    cfg.plugins.legend.display=false;
    State.charts[id]=new Chart(canvas,{
      type:'scatter',
      data:{ datasets:datasets.map((d,i)=>({ borderColor:C.PALETTE[i%C.PALETTE.length], backgroundColor:C.PALETTE[i%C.PALETTE.length]+'88', pointRadius:6, pointHoverRadius:9, ...d }))},
      options:cfg
    });
    canvas.addEventListener('click',()=>{ Sound.unlock(); Sound.chart(); },{passive:true});
    return State.charts[id];
  }
};

/* ═══════════════════════════════════════════════
   DATA FRESHNESS
═══════════════════════════════════════════════ */
async function loadFreshnessData() {
  const d=await Sheets.fetch(TABS.freshness);
  if (!d?.rows.length) return;
  State.freshnessData=d.rows;
  renderFreshnessPanel();
  applyFreshnessBadges();
}
function renderFreshnessPanel() {
  const panel=document.getElementById('freshness-panel'); if (!panel) return;
  panel.innerHTML=State.freshnessData.map(r=>{
    const status=String(r['Status']||'').toLowerCase();
    const dot=status.includes('up to date')||status.includes('current')?'dot-green':status.includes('1 day')?'dot-amber':status.includes('stale')?'dot-red':'dot-gray';
    const owner=r['Data Owner']||'';
    const upd=fmtDate(r['Last Updated']);
    return `<div class="fresh-item" title="Owner: ${owner}${upd?' · Updated: '+upd:''}">
      <span class="fi-dot ${dot}"></span>
      <span class="fi-name">${r['Page Name']||'—'}</span>
    </div>`;
  }).join('');
}
function applyFreshnessBadges() {
  State.freshnessData.forEach(r=>{
    const pageId=FRESHNESS_MAP[String(r['Page Name']||'').toLowerCase()];
    if (!pageId) return;
    const status=String(r['Status']||'').toLowerCase();
    const isStale=status.includes('stale');
    const is1d=status.includes('1 day');
    const ft=document.getElementById(`fresh-${pageId}`);
    if (ft){ ft.textContent=r['Status']; ft.className=`freshness-tag ${isStale?(is1d?'ft-warn':'ft-stale'):'ft-fresh'}`; }
    const stale=document.getElementById(`stale-${pageId}`);
    if (stale) stale.classList.toggle('hidden',!(isStale&&!is1d));
    const nb=document.getElementById(`nb-${pageId}`);
    if (nb){
      const match=status.match(/(\d+)\s*day/);
      if (match){ nb.textContent=match[1]+'d'; nb.className=`nav-badge ${+match[1]>=2?'badge-stale':'badge-warn'}`; }
      else nb.className='nav-badge';
    }
  });
}

/* ═══════════════════════════════════════════════
   PAGE 1 — BANK POSITION
═══════════════════════════════════════════════ */
async function initBankPage() {
  Sound.load();
  const d=await Sheets.fetch(TABS.bank);
  if (!d?.rows.length){ showNoData('pg-bank',TABS.bank,'No bank data'); return; }
  const rows=d.rows;

  const deposits=rows.filter(r=>(r['Amount']||0)>0).reduce((s,r)=>s+(r['Amount']||0),0);
  const liabs=Math.abs(rows.filter(r=>(r['Amount']||0)<0).reduce((s,r)=>s+(r['Amount']||0),0));
  const net=deposits-liabs;
  const netPct=deposits?(net/deposits*100):0;

  renderKPIs('bank-kpis',[
    {icon:'📈',label:'Total Deposits',    value:'Rs. '+fmtLKRFull(deposits),  color:'green'},
    {icon:'📉',label:'Total Liabilities', value:'Rs. '+fmtLKRFull(liabs),     color:'red'},
    {icon:'⚖️',label:'Net Position',      value:'Rs. '+fmtLKRFull(net),       color:net>=0?'green':'red'},
    {icon:'🏦',label:'Bank Accounts',     value:rows.length,                   color:'blue'}
  ]);
  setTableCount('bank-count',rows.length);

  const sorted=[...rows].sort((a,b)=>(b['Amount']||0)-(a['Amount']||0));
  const bLabels=sorted.map(r=>(r['Bank Name']||'').replace('Peoples Bank ','PB ').replace('Commercial - ','Comm. ').replace('Sampath Bank-','Sampath ').replace('Seylan - ','Seylan ').replace('Seylan – ','Seylan '));
  const bData=sorted.map(r=>r['Amount']||0);
  Charts.bar('bank-bar',bLabels,[{label:'Balance (LKR)',data:bData,colors:bData.map(v=>v>=0?C.primary+'cc':C.red+'cc')}],{horizontal:true,currency:true});

  const groups={};
  rows.filter(r=>(r['Amount']||0)>0).forEach(r=>{
    const n=(r['Bank Name']||'Other').split(' ')[0].replace(/[^A-Za-z]/g,'').slice(0,8);
    groups[n]=(groups[n]||0)+r['Amount'];
  });
  Charts.donut('bank-donut',Object.keys(groups),Object.values(groups),{currency:true});

  Charts.donut('bank-gauge',[net>=0?'Net Positive':'Net Negative','Offset'],
    [Math.abs(netPct),100-Math.abs(netPct)],{
      cutout:'72%', circumference:Math.PI,rotation:-Math.PI/2*180/Math.PI*-1,
      centerText:netPct.toFixed(0)+'%', centerSub:'Net ratio',
      centerColor:net>=0?C.green:C.red
  });

  const bankGroups={};
  rows.forEach(r=>{ const k=(r['Bank Name']||'Other').split(' ')[0].replace(/[^A-Za-z]/g,'').slice(0,6); if(!bankGroups[k])bankGroups[k]={pos:0,neg:0}; const a=r['Amount']||0; a>=0?bankGroups[k].pos+=a:bankGroups[k].neg+=Math.abs(a); });
  const bgKeys=Object.keys(bankGroups);
  Charts.bar('bank-stacked',bgKeys,[
    {label:'Credit',   data:bgKeys.map(k=>bankGroups[k].pos), colors:bgKeys.map(()=>C.green+'bb')},
    {label:'Liability',data:bgKeys.map(k=>bankGroups[k].neg), colors:bgKeys.map(()=>C.red+'88')}
  ],{stacked:true,currency:true});

  rows._renderer=r=>{
    const days=daysAgo(r['Last Updated']), amt=r['Amount']||0;
    const f=freshnessAge(r['Last Updated']);
    const sb=statusBadge(f.label,f.pill);
    return `<tr>
      <td>${r['Bank Name']||'—'}</td>
      <td style="font-size:.7rem;font-variant-numeric:tabular-nums">${r['Account Number']||'—'}</td>
      <td>${r['Account Type']||'—'}</td>
      <td class="num ${amt<0?'text-red':amt===0?'text-muted':'text-green'}">Rs. ${fmtLKR(amt)}</td>
      <td>${fmtDate(r['Last Updated'])}</td>
      <td>${sb}</td>
    </tr>`;
  };
  renderRowsInto(document.getElementById('bank-tbody'),rows,rows._renderer);
  makeTableSortable('bank-tbl','bank-search',rows);
  Sound.success();
}

/* ═══════════════════════════════════════════════
   PAGE 2 — CASH IN HAND
═══════════════════════════════════════════════ */
async function initCashPage() {
  Sound.load();
  const d=await Sheets.fetch(TABS.cash);
  if (!d?.rows.length){ showNoData('pg-cash',TABS.cash,'No cash data'); return; }
  const rows=d.rows;
  const total=rows.reduce((s,r)=>s+(r['Amount']||0),0);
  const maxRow=rows.reduce((m,r)=>(r['Amount']||0)>(m['Amount']||0)?r:m,rows[0]);

  renderKPIs('cash-kpis',[
    {icon:'💰',label:'Total Cash in Hand',value:'Rs. '+fmtLKRFull(total),               color:'green'},
    {icon:'📍',label:'Number of Floats',  value:rows.length,                             color:'blue'},
    {icon:'⭐',label:'Largest Float',     value:'Rs. '+fmtLKRFull(maxRow['Amount']||0), color:'purple'},
    {icon:'📊',label:'Average Float',     value:'Rs. '+fmtLKRFull(total/rows.length),   color:'amber'}
  ]);
  setTableCount('cash-count',rows.length);

  const labels=rows.map(r=>r['Cash Float Name']||'—');
  const vals=rows.map(r=>r['Amount']||0);
  Charts.bar('cash-bar',labels,[{label:'Cash (LKR)',data:vals,colors:C.PALETTE.slice(0,vals.length).map(c=>c+'cc')}],{horizontal:true,currency:true});
  Charts.donut('cash-donut',labels,vals,{currency:true});

  rows._renderer=r=>{
    const f=freshnessAge(r['Last Updated']);
    return `<tr>
      <td>${r['Cash Float Name']||'—'}</td>
      <td class="num text-green">Rs. ${fmtLKR(r['Amount']||0)}</td>
      <td>${fmtDate(r['Last Updated'])}</td>
      <td>${statusBadge(f.label,f.pill)}</td>
    </tr>`;
  };
  renderRowsInto(document.getElementById('cash-tbody'),rows,rows._renderer);
  makeTableSortable('cash-tbl','cash-search',rows);
  Sound.success();
}

/* ═══════════════════════════════════════════════
   PAGE 3 — INVOICE RECEIVABLES
═══════════════════════════════════════════════ */
async function initInvoicesPage() {
  Sound.load();
  const d=await Sheets.fetch(TABS.invoices);
  if (!d?.rows.length){ showNoData('pg-invoices',TABS.invoices,'No invoice data'); return; }
  const rows=d.rows;
  const totalAmt=rows.reduce((s,r)=>s+(r['Invoice Amount']||0),0);
  const pending=rows.filter(r=>!r['Received Date']).length;
  const maxAge=Math.max(0,...rows.map(r=>r['Age Days']||0));

  renderKPIs('inv-kpis',[
    {icon:'💼',label:'Total Invoice Value',   value:'Rs. '+fmtLKRFull(totalAmt), color:'amber'},
    {icon:'📋',label:'Total Invoices',        value:rows.length,                  color:'blue'},
    {icon:'⏳',label:'Pending Collection',    value:pending,                      color:'red'},
    {icon:'📅',label:'Oldest Invoice (days)', value:maxAge,                       color:'purple'}
  ]);
  setTableCount('inv-count',rows.length);

  const buckets={'0–30d':0,'31–60d':0,'61–90d':0,'91+d':0};
  rows.forEach(r=>{ const age=r['Age Days']||0,amt=r['Invoice Amount']||0;
    if(age<=30)buckets['0–30d']+=amt; else if(age<=60)buckets['31–60d']+=amt;
    else if(age<=90)buckets['61–90d']+=amt; else buckets['91+d']+=amt;
  });
  Charts.bar('inv-age',Object.keys(buckets),[{label:'Amount (LKR)',data:Object.values(buckets),colors:[C.green+'cc',C.amber+'cc',C.red+'99',C.red+'dd']}],{currency:true});

  const byClient={};
  rows.forEach(r=>{ const ref=String(r['Client Ref']||'Unknown').split('/')[0]; byClient[ref]=(byClient[ref]||0)+(r['Invoice Amount']||0); });
  Charts.donut('inv-client',Object.keys(byClient),Object.values(byClient),{currency:true});

  const scatterData=rows.map(r=>({ x:r['Age Days']||0, y:(r['Invoice Amount']||0)/1e6, label:String(r['Invoice Number']||'') }));
  Charts.scatter('inv-scatter',[{label:'Invoices',data:scatterData}],{xLabel:'Age (days)',yLabel:'Amount (M LKR)'});

  const received=rows.filter(r=>r['Received Date']).length;
  Charts.polar('inv-status',['Received','Pending','Overdue (>30d)'],[received,pending,rows.filter(r=>(r['Age Days']||0)>30&&!r['Received Date']).length]);

  rows._renderer=r=>{
    const age=r['Age Days']||0, recv=r['Received Date'];
    const aCls=age<=30?'green':age<=60?'amber':'red';
    const sb=recv?statusBadge('Received','green'):age<=30?statusBadge('Current','blue'):age<=60?statusBadge('30d+','amber'):statusBadge('Overdue','red');
    return `<tr>
      <td><button class="expand-btn">▶</button></td>
      <td>${r['Invoice Number']||'—'}</td>
      <td>${fmtDate(r['Invoice Date'])}</td>
      <td class="num">Rs. ${fmtLKR(r['Invoice Amount']||0)}</td>
      <td class="num text-${aCls}">${age}</td>
      <td>${r['Client Ref']||'—'}</td>
      <td>${fmtDate(recv)||'<span class="text-muted">Pending</span>'}</td>
      <td>${sb}</td>
    </tr><tr class="expand-row" style="display:none"><td colspan="8">
      <div class="expand-content">
        <div class="expand-field"><div class="expand-field-label">Tender No</div><div class="expand-field-val">${r['Tender No']||'—'}</div></div>
        <div class="expand-field"><div class="expand-field-label">Pole Type</div><div class="expand-field-val">${r['Pole Type']||'—'}</div></div>
        <div class="expand-field"><div class="expand-field-label">Mfg. Location</div><div class="expand-field-val">${r['Manufactured Location']||'—'}</div></div>
        <div class="expand-field"><div class="expand-field-label">Tender Qty</div><div class="expand-field-val">${r['Tender Qty']||'—'}</div></div>
      </div>
    </td></tr>`;
  };
  renderRowsInto(document.getElementById('inv-tbody'),rows,rows._renderer);
  makeTableSortable('inv-tbl','inv-search',rows);
  Sound.success();
}

/* ═══════════════════════════════════════════════
   PAGE 4 — FINANCE LIABILITY
═══════════════════════════════════════════════ */
async function initFinancePage() {
  Sound.load();
  const d=await Sheets.fetch(TABS.finance);
  if (!d?.rows.length){ showNoData('pg-finance',TABS.finance,'No finance data'); return; }
  const rows=d.rows;
  const totalGranted=rows.reduce((s,r)=>s+(r['Loan Granted Amount']||0),0);
  const totalOuts=rows.reduce((s,r)=>s+(r['Capital Outstanding']||0),0);
  const totalMonthly=rows.reduce((s,r)=>s+(r['Monthly Installment']||0),0);
  const repaidPct=totalGranted?(totalGranted-totalOuts)/totalGranted*100:0;

  renderKPIs('fin-kpis',[
    {icon:'🏦',label:'Total Loans Granted',value:'Rs. '+fmtLKRFull(totalGranted),  color:'blue'},
    {icon:'💳',label:'Total Outstanding',  value:'Rs. '+fmtLKRFull(totalOuts),     color:'red'},
    {icon:'📅',label:'Monthly Obligations',value:'Rs. '+fmtLKRFull(totalMonthly),  color:'amber'},
    {icon:'✅',label:'Portfolio Repaid',    value:repaidPct.toFixed(1)+'%',         color:'green'}
  ]);
  setTableCount('fin-count',rows.length);

  const barLabels=rows.map(r=>(r['Bank Name']||'—').replace('Sampath Bank-','Sampath ').replace('Seylan – ','Seylan ').replace('Seylan - ','Seylan '));
  Charts.bar('fin-bar',barLabels,[{label:'Outstanding (LKR)',data:rows.map(r=>r['Capital Outstanding']||0)}],{horizontal:true,currency:true});

  const byBank={};
  rows.forEach(r=>{ const b=r['Bank Name']||'Other'; byBank[b]=(byBank[b]||0)+(r['Capital Outstanding']||0); });
  Charts.donut('fin-donut',Object.keys(byBank),Object.values(byBank),{currency:true});

  Charts.bar('fin-stacked',barLabels,[
    {label:'Repaid',     data:rows.map(r=>Math.max(0,(r['Loan Granted Amount']||0)-(r['Capital Outstanding']||0))),colors:rows.map(()=>C.green+'aa')},
    {label:'Outstanding',data:rows.map(r=>r['Capital Outstanding']||0),colors:rows.map(()=>C.red+'aa')}
  ],{horizontal:true,currency:true,stacked:true});

  const byType={};
  rows.forEach(r=>{ const t=r['Loan Type']||'Other'; byType[t]=(byType[t]||0)+(r['Monthly Installment']||0); });
  Charts.donut('fin-monthly',Object.keys(byType),Object.values(byType),{currency:true});

  rows._renderer=r=>{
    const granted=r['Loan Granted Amount']||0, outs=r['Capital Outstanding']||0;
    const pct=granted?Math.round((granted-outs)/granted*100):0;
    const ltype=r['Loan Type']||'—';
    const sCls=ltype.toLowerCase().includes('leas')?'purple':ltype.toLowerCase().includes('agro')?'green':'blue';
    return `<tr>
      <td><button class="expand-btn">▶</button></td>
      <td>${r['Bank Name']||'—'}</td>
      <td style="font-size:.7rem;font-variant-numeric:tabular-nums">${r['Loan Account No']||'—'}</td>
      <td>${statusBadge(ltype,sCls)}</td>
      <td class="num">Rs. ${fmtLKR(granted)}</td>
      <td class="num text-red">Rs. ${fmtLKR(outs)}</td>
      <td class="num text-muted">${(r['Age Days']||0).toLocaleString()}d</td>
      <td>${progressBar(pct)}</td>
    </tr><tr class="expand-row" style="display:none"><td colspan="8">
      <div class="expand-content">
        <div class="expand-field"><div class="expand-field-label">Granted Date</div><div class="expand-field-val">${fmtDate(r['Granted Date'])}</div></div>
        <div class="expand-field"><div class="expand-field-label">Monthly Instalment</div><div class="expand-field-val">Rs. ${fmtLKR(r['Monthly Installment']||0)}</div></div>
        <div class="expand-field"><div class="expand-field-label">% Repaid</div><div class="expand-field-val">${pct}%</div></div>
        <div class="expand-field"><div class="expand-field-label">Balance</div><div class="expand-field-val">Rs. ${fmtLKR(outs,true)}</div></div>
      </div>
    </td></tr>`;
  };
  renderRowsInto(document.getElementById('fin-tbody'),rows,rows._renderer);
  makeTableSortable('fin-tbl','fin-search',rows);
  Sound.success();
}

/* ═══════════════════════════════════════════════
   PAGE 5 — TENDER / PRODUCTION
═══════════════════════════════════════════════ */
async function initTenderPage() {
  Sound.load();
  const [dComp,dOngo]=await Promise.all([Sheets.fetch(TABS.tenderCompleted),Sheets.fetch(TABS.tenderOngoing)]);
  if (!dComp?.rows.length&&!dOngo?.rows.length){ showNoData('pg-tender',TABS.tenderOngoing,'No tender data'); return; }

  const completedRows=(dComp?.rows||[]).map(r=>({...r,_tabStatus:'Completed'}));
  const ongoingRows=(dOngo?.rows||[]).map(r=>({...r,_tabStatus:'On-Going'}));
  const allRows=[...ongoingRows,...completedRows];

  function renderView(rows) {
    const active=rows.filter(r=>r._tabStatus==='On-Going').length;
    const completed=rows.filter(r=>r._tabStatus==='Completed').length;
    const totalQty=rows.reduce((s,r)=>s+(r['Total Tender Qty']||r['Tender Qty']||0),0);
    const castQty=rows.reduce((s,r)=>s+(r['Total Qty Casted']||0),0);

    renderKPIs('tender-kpis',[
      {icon:'🔨',label:'On-Going Tenders', value:active,                              color:'blue'},
      {icon:'✅',label:'Completed',         value:completed,                           color:'green'},
      {icon:'📦',label:'Total Tender Qty', value:totalQty.toLocaleString()+' poles',  color:'purple'},
      {icon:'🏭',label:'Total Casted',     value:castQty.toLocaleString()+' poles',   color:'amber'}
    ]);
    setTableCount('tender-count',rows.length);

    const og=rows.filter(r=>r._tabStatus==='On-Going').slice(0,10);
    const pcts=og.map(r=>{ const t=r['Total Tender Qty']||1,c=r['Total Qty Casted']||0; return Math.min(100,c/t*100); });
    Charts.bar('tender-progress',og.map(r=>r['Tender No']||'—'),[{label:'% Complete',data:pcts,colors:pcts.map(p=>p>=90?C.green+'cc':p>=50?C.primary+'cc':C.amber+'cc')}]);

    const bySite={};
    rows.forEach(r=>{ const s=r['Site Name']||'Unknown'; bySite[s]=(bySite[s]||0)+1; });
    Charts.donut('tender-donut',Object.keys(bySite),Object.values(bySite));

    const sites=['KanabandiAra','Batatha','Embilipitiya','Godagama'];
    const siteData=sites.map(s=>rows.filter(r=>r['Site Name']===s).reduce((acc,r)=>acc+(r['Total Tender Qty']||r['Tender Qty']||0),0));
    Charts.polar('tender-radar',sites,siteData,{unit:' poles'});

    rows._renderer=r=>{
      const isOng=r._tabStatus==='On-Going';
      const tot=r['Total Tender Qty']||r['Tender Qty']||0, cast=r['Total Qty Casted']||0;
      const pct=tot?Math.round(cast/tot*100):(r._tabStatus==='Completed'?100:0);
      return `<tr>
        <td><button class="expand-btn">▶</button></td>
        <td>${r['Tender No']||'—'}</td>
        <td>${r['Site Name']||'—'}</td>
        <td>${r['Pole Type']||'—'}</td>
        <td>${statusBadge(r._tabStatus,r._tabStatus==='Completed'?'green':'blue')}</td>
        <td>${progressBar(pct)}</td>
        <td class="num">${tot.toLocaleString()}</td>
        <td class="num">${cast.toLocaleString()}</td>
      </tr><tr class="expand-row" style="display:none"><td colspan="8">
        <div class="expand-content">
          <div class="expand-field"><div class="expand-field-label">Status Detail</div><div class="expand-field-val">${isOng?r['Production Status']||'—':r['Tender Status']||'—'}</div></div>
          <div class="expand-field"><div class="expand-field-label">Start Date</div><div class="expand-field-val">${fmtDate(r['Production Start Date'])}</div></div>
          ${isOng?`
          <div class="expand-field"><div class="expand-field-label">Day Plan</div><div class="expand-field-val">${r['Day Plan']||'—'}</div></div>
          <div class="expand-field"><div class="expand-field-label">Balance to Cast</div><div class="expand-field-val">${(r['Balance To Cast']||0).toLocaleString()} poles</div></div>
          <div class="expand-field"><div class="expand-field-label">Remaining Days</div><div class="expand-field-val">${r['Remaining Days']||'—'}</div></div>`:''}
        </div>
      </td></tr>`;
    };
    renderRowsInto(document.getElementById('tender-tbody'),rows,rows._renderer);
    makeTableSortable('tender-tbl','tender-search',rows);
  }

  renderView(allRows);

  const siteEl=document.getElementById('tender-site');
  const statusEl=document.getElementById('tender-status');
  function applyFilters(){
    Sound.click();
    let rows=allRows;
    const site=siteEl?.value, status=statusEl?.value;
    if(site)   rows=rows.filter(r=>(r['Site Name']||'')===site);
    if(status) rows=rows.filter(r=>r._tabStatus===status);
    renderView(rows);
  }
  siteEl?.addEventListener('change',applyFilters);
  statusEl?.addEventListener('change',applyFilters);
  Sound.success();
}

/* ═══════════════════════════════════════════════
   PAGE 6 — VEHICLE FLEET
═══════════════════════════════════════════════ */
async function initVehiclePage() {
  Sound.load();
  const d=await Sheets.fetch(TABS.vehicle);
  if (!d?.rows.length){ showNoData('pg-vehicle',TABS.vehicle,'No vehicle data'); return; }
  const allRows=d.rows;

  function renderView(rows) {
    const totalDist=rows.reduce((s,r)=>s+(r['Total Distance (km)']||0),0);
    const totalFuel=rows.reduce((s,r)=>s+(r['Total Fuel Consumed (L)']||0),0);
    const active=new Set(rows.map(r=>r['Vehicle Number'])).size;
    const mRows=rows.filter(r=>r['Fuel Mileage (km/l)']);
    const avgMileage=mRows.length?mRows.reduce((s,r)=>s+(r['Fuel Mileage (km/l)']||0),0)/mRows.length:0;

    renderKPIs('veh-kpis',[
      {icon:'🛣️',label:'Total Distance',  value:Math.round(totalDist).toLocaleString()+' km', color:'blue'},
      {icon:'⛽',label:'Fuel Consumed',    value:totalFuel.toFixed(1)+' L',                    color:'amber'},
      {icon:'🚛',label:'Active Vehicles', value:active,                                         color:'green'},
      {icon:'📊',label:'Avg Mileage',     value:avgMileage.toFixed(1)+' km/L',                color:'purple'}
    ]);
    setTableCount('veh-count',rows.length);

    const byVeh={};
    rows.forEach(r=>{ const v=r['Vehicle Number']||'?'; byVeh[v]=(byVeh[v]||0)+(r['Total Distance (km)']||0); });
    Charts.bar('veh-km',Object.keys(byVeh),[{label:'Distance (km)',data:Object.values(byVeh),colors:Object.keys(byVeh).map((_,i)=>C.PALETTE[i%C.PALETTE.length]+'cc')}],{unit:' km'});

    const byVehFuel={};
    rows.forEach(r=>{ const v=r['Vehicle Number']||'?'; byVehFuel[v]=(byVehFuel[v]||0)+(r['Total Fuel Consumed (L)']||0); });
    Charts.bar('veh-fuel',Object.keys(byVehFuel),[{label:'Fuel (L)',data:Object.values(byVehFuel),colors:Object.keys(byVehFuel).map((_,i)=>C.PALETTE[(i+3)%C.PALETTE.length]+'cc')}],{unit:' L'});

    const scatterPts=rows.filter(r=>r['Fuel Mileage (km/l)']).map(r=>({ x:r['Total Distance (km)']||0, y:r['Fuel Mileage (km/l)']||0, label:r['Vehicle Number']||'' }));
    Charts.scatter('veh-scatter',[{label:'Vehicles',data:scatterPts,backgroundColor:C.primary+'88',borderColor:C.primary}],{xLabel:'Distance (km)',yLabel:'Mileage (km/L)'});

    Charts.polar('veh-polar',Object.keys(byVehFuel),Object.values(byVehFuel),{unit:' L'});

    rows._renderer=r=>{
      const dist=r['Total Distance (km)']||0, fuel=r['Total Fuel Consumed (L)']||0, mileage=r['Fuel Mileage (km/l)']||0;
      const mCls=mileage>=5?'green':mileage>=3.5?'amber':'red';
      return `<tr>
        <td><button class="expand-btn">▶</button></td>
        <td><strong>${r['Vehicle Number']||'—'}</strong></td>
        <td>${fmtDate(r['Date'])}</td>
        <td class="num">${dist.toFixed(0)} km</td>
        <td class="num">${r['Avg Speed (km/h)']||'—'} km/h</td>
        <td class="num text-${mCls}">${mileage.toFixed(1)} km/L</td>
        <td class="num">${fuel.toFixed(1)} L</td>
        <td>${statusBadge('Active','green')}</td>
      </tr><tr class="expand-row" style="display:none"><td colspan="8">
        <div class="expand-content">
          <div class="expand-field"><div class="expand-field-label">Route</div><div class="expand-field-val">${r['Start Location']||'?'} → ${r['End Location']||'?'}</div></div>
          <div class="expand-field"><div class="expand-field-label">Movement</div><div class="expand-field-val">${r['Movement Start']||'—'} – ${r['Movement End']||'—'}</div></div>
          <div class="expand-field"><div class="expand-field-label">Top Speed</div><div class="expand-field-val">${r['Top Speed (km/h)']||'—'} km/h</div></div>
          <div class="expand-field"><div class="expand-field-label">Engine Time</div><div class="expand-field-val">${r['Total Engine Time']||'—'}</div></div>
          <div class="expand-field"><div class="expand-field-label">Idle Duration</div><div class="expand-field-val">${r['Total Idle Duration']||'—'}</div></div>
          <div class="expand-field"><div class="expand-field-label">Start Fuel</div><div class="expand-field-val">${r['Start Fuel Level']||'—'}</div></div>
          <div class="expand-field"><div class="expand-field-label">End Fuel</div><div class="expand-field-val">${r['End Fuel Level']||'—'}</div></div>
          <div class="expand-field"><div class="expand-field-label">Refuel</div><div class="expand-field-val">${r['Total Refuel (L)']||'—'} L</div></div>
        </div>
      </td></tr>`;
    };
    renderRowsInto(document.getElementById('veh-tbody'),rows,rows._renderer);
    makeTableSortable('veh-tbl','veh-search',rows);
  }

  renderView(allRows);
  document.getElementById('vehicle-sel')?.addEventListener('change',function(){
    Sound.click();
    renderView(this.value?allRows.filter(r=>r['Vehicle Number']===this.value):allRows);
  });
  Sound.success();
}

/* ═══════════════════════════════════════════════
   PAGE 7 — FILLING STATION
═══════════════════════════════════════════════ */
async function initFillingPage() {
  Sound.load();
  const d=await Sheets.fetch(TABS.filling);
  if (!d?.rows.length){ showNoData('pg-filling',TABS.filling,'No filling station data'); return; }
  const rows=d.rows;
  const latest=rows[rows.length-1];

  const TANK_MAX={petrol:20000,diesel:30000,euro3:15000,extramile:10000};
  [
    {id:'petrol',   col:'Petrol Stock'},
    {id:'diesel',   col:'Diesel Stock'},
    {id:'euro3',    col:'Euro 3 Stock'},
    {id:'extramile',col:'Extra Mile Stock'}
  ].forEach(t=>{
    const stock=latest[t.col]||0;
    const pct=Math.min(100,Math.max(0,stock/TANK_MAX[t.id]*100));
    const fillEl=document.getElementById(`ffill-${t.id}`);
    const pctEl=document.getElementById(`fpct-${t.id}`);
    const stEl=document.getElementById(`fstock-${t.id}`);
    State.tankLevels[t.id]=pct;
    if (fillEl) setTimeout(()=>{ fillEl.style.height=pct+'%'; },500);
    if (pctEl)  pctEl.textContent=pct.toFixed(0)+'%';
    if (stEl)   stEl.textContent=(stock||0).toLocaleString()+' L';
  });

  const totRev=rows.reduce((s,r)=>s+(r['Petrol Sales (LKR)']||0)+(r['Diesel Sales (LKR)']||0)+(r['Euro 3 Sales (LKR)']||0)+(r['Extra Mile Sales (LKR)']||0),0);
  const totVol=rows.reduce((s,r)=>s+(r['Petrol Sales (L)']||0)+(r['Diesel Sales (L)']||0)+(r['Euro 3 Sales (L)']||0)+(r['Extra Mile Sales (L)']||0),0);
  const creditBal=rows.reduce((s,r)=>s+(r['Credit Sales']||0),0);

  renderKPIs('fill-kpis',[
    {icon:'💰',label:'Total Revenue',    value:'Rs. '+fmtLKRFull(totRev),    color:'green'},
    {icon:'🛢️',label:'Total Volume (L)',value:Math.round(totVol).toLocaleString()+' L', color:'blue'},
    {icon:'📋',label:'Credit Balance',  value:'Rs. '+fmtLKRFull(creditBal), color:'amber'},
    {icon:'📅',label:'Records',         value:rows.length+' days',           color:'purple'}
  ]);
  setTableCount('fill-count',rows.length);

  const fuelTypes=['Petrol','Diesel','Euro 3','Extra Mile'];
  const revVals=fuelTypes.map(f=>rows.reduce((s,r)=>s+(r[`${f} Sales (LKR)`]||0),0));
  Charts.bar('fill-rev',fuelTypes,[{label:'Revenue (LKR)',data:revVals,colors:[C.blue+'cc',C.amber+'cc',C.green+'cc',C.red+'cc']}],{currency:true});

  const sTypes=['Cash Sales','Card Sales','Bank Transfers','Credit Sales'];
  Charts.donut('fill-sales',sTypes,sTypes.map(k=>latest[k]||0),{currency:true});

  const volVals=fuelTypes.map(f=>rows.reduce((s,r)=>s+(r[`${f} Sales (L)`]||0),0));
  Charts.bar('fill-vol',fuelTypes,[{label:'Volume (L)',data:volVals,colors:[C.blue+'cc',C.amber+'cc',C.green+'cc',C.red+'cc']}],{unit:' L'});

  const cb={'0–30d':0,'31–60d':0,'61–90d':0,'91+d':0};
  rows.forEach(r=>{ const age=daysAgo(r['Date'])||0, cr=r['Credit Sales']||0;
    if(age<=30)cb['0–30d']+=cr; else if(age<=60)cb['31–60d']+=cr; else if(age<=90)cb['61–90d']+=cr; else cb['91+d']+=cr;
  });
  Charts.bar('fill-credit',Object.keys(cb),[{label:'Credit (LKR)',data:Object.values(cb),colors:[C.green+'cc',C.amber+'cc',C.red+'99',C.red+'dd']}],{currency:true});

  rows._renderer=r=>{
    const totR=(r['Petrol Sales (LKR)']||0)+(r['Diesel Sales (LKR)']||0)+(r['Euro 3 Sales (LKR)']||0)+(r['Extra Mile Sales (LKR)']||0);
    const cash=r['Cash Sales']||0, card=r['Card Sales']||0, credit=r['Credit Sales']||0;
    const total=cash+card+credit;
    const mix=total?`💵${Math.round(cash/total*100)}% 💳${Math.round(card/total*100)}%`:'—';
    return `<tr>
      <td>${fmtDate(r['Date'])}</td>
      <td class="num">${(r['Petrol Sales (L)']||0).toFixed(0)}</td>
      <td class="num">Rs. ${fmtLKR(r['Petrol Sales (LKR)']||0,true)}</td>
      <td class="num">${(r['Diesel Sales (L)']||0).toFixed(0)}</td>
      <td class="num">Rs. ${fmtLKR(r['Diesel Sales (LKR)']||0,true)}</td>
      <td class="num text-green">Rs. ${fmtLKR(totR,true)}</td>
    </tr>`;
  };
  renderRowsInto(document.getElementById('fill-tbody'),rows,rows._renderer);
  makeTableSortable('fill-tbl','fill-search',rows);
  Sound.success();
}

/* ═══════════════════════════════════════════════
   FUEL TANK — BUBBLES, SHAKE, TOUCH EFFECTS
═══════════════════════════════════════════════ */
const TANK_IDS = ['petrol','diesel','euro3','extramile'];
const _bubbleIntervals = {};

/* Creates one rising bubble inside a tank */
function spawnBubble(tankId) {
  const tank   = document.getElementById(`ftank-${tankId}`);
  if (!tank) return;
  const pct    = State.tankLevels[tankId] || 0;
  if (pct < 6)  return;                        // nearly empty — no bubbles

  const tankH  = tank.offsetHeight || 180;
  const fillH  = (pct / 100) * tankH;          // liquid height in px

  const el     = document.createElement('div');
  el.className = 'bubble';

  const size   = Math.random() * 5 + 1.5;      // 1.5 – 6.5 px diameter
  const leftPct= Math.random() * 55 + 12;      // 12 – 67 % from left
  /* start anywhere in the lower 40 % of the liquid column */
  const startBt= Math.random() * fillH * 0.4;
  /* rise between 55 % and 95 % of the fill height */
  const riseH  = -(fillH * (0.55 + Math.random() * 0.4));
  /* slight horizontal drift */
  const drift  = (Math.random() - 0.5) * 10;
  const dur    = Math.random() * 1.8 + 1.0;    // 1.0 – 2.8 s

  el.style.cssText = [
    `width:${size}px`,
    `height:${size}px`,
    `left:${leftPct}%`,
    `bottom:${startBt}px`,
    `--brise:${riseH.toFixed(1)}px`,
    `--bdrift:${drift.toFixed(1)}px`,
    `animation:bubbleRise ${dur.toFixed(2)}s ease-in forwards`
  ].join(';');

  tank.appendChild(el);
  setTimeout(() => el.remove(), dur * 1000 + 120);
}

/* Periodic bubble spawner for one tank (1–3 bubbles per cycle) */
function startBubbleLoop(tankId) {
  if (_bubbleIntervals[tankId]) return;          // already running
  _bubbleIntervals[tankId] = setInterval(() => {
    const count = Math.ceil(Math.random() * 2);  // 1 or 2 per tick
    for (let i = 0; i < count; i++) {
      setTimeout(() => spawnBubble(tankId), Math.random() * 700);
    }
  }, 1100);
}

/* Apply shaking CSS class + optional level wobble to one tank */
function shakeTank(tankId, wobble = true) {
  const tank   = document.getElementById(`ftank-${tankId}`);
  const fillEl = document.getElementById(`ffill-${tankId}`);
  if (!tank) return;

  tank.classList.add('shaking', 'touched');

  if (wobble && fillEl) {
    const orig  = State.tankLevels[tankId] || 0;
    const swing = 3 + Math.random() * 5;          // 3–8 % wobble amplitude
    const dir   = Math.random() > 0.5 ? 1 : -1;

    fillEl.style.transition = 'height 0.09s ease';
    fillEl.style.height = `${Math.min(100, orig + swing * dir)}%`;

    setTimeout(() => {
      fillEl.style.height = `${Math.max(0, orig - swing * 0.45 * dir)}%`;
    }, 110);

    setTimeout(() => {
      fillEl.style.transition = 'height 2s cubic-bezier(.34,1.15,.64,1)';
      fillEl.style.height = `${orig}%`;
    }, 260);
  }

  /* burst of extra bubbles during shake */
  for (let i = 0; i < 4; i++) {
    setTimeout(() => spawnBubble(tankId), i * 90);
  }

  setTimeout(() => tank.classList.remove('shaking', 'touched'), 900);
}

/* Shake all tanks (used on device-shake event) */
function shakeAllTanks() {
  Sound.liquid();
  TANK_IDS.forEach(id => shakeTank(id, true));
}

/* Wire up touch / click on each tank */
function initFuelTankEffects() {
  TANK_IDS.forEach(tankId => {
    startBubbleLoop(tankId);                       // start bubble spawner

    const tank = document.getElementById(`ftank-${tankId}`);
    if (!tank) return;

    const handleTouch = () => {
      Sound.liquid();
      shakeTank(tankId, true);
    };

    tank.addEventListener('touchstart', handleTouch, { passive: true });
    tank.addEventListener('mousedown',  handleTouch);
  });
}

/* Device motion / shake detection */
function initDeviceMotion() {
  if (typeof DeviceMotionEvent === 'undefined') return;

  const attach = () => {
    let prev = { x:0, y:0, z:0 }, lastFired = 0;

    window.addEventListener('devicemotion', e => {
      const a = e.accelerationIncludingGravity; if (!a) return;
      const now = Date.now();
      if (now - lastFired < 400) return;           // 400 ms cooldown

      const delta = Math.abs((a.x||0) - prev.x)
                  + Math.abs((a.y||0) - prev.y)
                  + Math.abs((a.z||0) - prev.z);

      if (delta > 22) {                             // shake threshold
        lastFired = now;
        shakeAllTanks();
      }
      prev = { x:a.x||0, y:a.y||0, z:a.z||0 };
    });
  };

  /* iOS 13 + requires a permission request triggered by a user gesture */
  if (typeof DeviceMotionEvent.requestPermission === 'function') {
    const ask = async () => {
      try {
        const perm = await DeviceMotionEvent.requestPermission();
        if (perm === 'granted') attach();
      } catch(e) {}
      document.removeEventListener('touchend', ask);
    };
    document.addEventListener('touchend', ask, { once: true });
  } else {
    attach();
  }
}

/* ═══════════════════════════════════════════════
   ROUTER & NAVIGATION
═══════════════════════════════════════════════ */
const PageInits={bank:initBankPage,cash:initCashPage,invoices:initInvoicesPage,finance:initFinancePage,tender:initTenderPage,vehicle:initVehiclePage,filling:initFillingPage};

async function loadPage(page,force=false) {
  if (State.initialized.has(page)&&!force) return;
  State.initialized.add(page);
  try { await PageInits[page](); } catch(e){ console.error(`Page "${page}":`,e); toast(`Error loading ${page}`,'error'); }
}

function navigate(page) {
  if (!PAGES.includes(page)) page='bank';
  // Close mobile sidebar if open
  const _mSb=document.getElementById('sidebar');
  const _mOv=document.getElementById('sidebar-overlay');
  if (_mSb?.classList.contains('mobile-open')) { _mSb.classList.remove('mobile-open'); _mOv?.remove(); }
  Sound.unlock(); Sound.nav();
  document.querySelectorAll('.page-section').forEach(s=>{ s.classList.add('hidden'); s.classList.remove('page-active'); });
  const target=document.getElementById(`pg-${page}`);
  if (target){ target.classList.remove('hidden'); requestAnimationFrame(()=>target.classList.add('page-active')); }
  document.querySelectorAll('.nav-item,.bnav-item').forEach(n=>n.classList.toggle('active',n.dataset.page===page));
  const te=document.getElementById('topbar-title');
  if (te) te.textContent=PAGE_TITLES[page]||page;
  history.replaceState(null,'','#'+page);
  State.currentPage=page;
  loadPage(page);
}

async function refreshCurrentPage() {
  const page=State.currentPage;
  State.initialized.delete(page);
  const btn=document.getElementById('refresh-btn');
  if (btn) btn.classList.add('spinning');
  Sound.refresh();
  toast('Refreshing data…','');
  await Promise.all([loadPage(page,true),loadFreshnessData()]);
  setTimeout(()=>btn?.classList.remove('spinning'),700);
  const now=new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  const el=document.getElementById('sb-refreshed'); if (el) el.textContent=`Refreshed ${now}`;
  toast('Data refreshed','success');
}

/* ─── SPLASH ─── */
async function runSplash() {
  const bar=document.getElementById('splash-progress');
  const st=document.getElementById('splash-status');
  const steps=[[10,'Connecting…'],[30,'Fetching data…'],[55,'Building charts…'],[80,'Rendering UI…'],[100,'Ready']];
  try {
    for (const [pct,msg] of steps) {
      await new Promise(r=>setTimeout(r,260));
      if (bar) bar.style.width=pct+'%';
      if (st)  st.textContent=msg;
    }
    await new Promise(r=>setTimeout(r,380));
  } finally {
    document.getElementById('splash')?.classList.add('fade-out');
    document.getElementById('app')?.classList.remove('hidden');
    setTimeout(()=>{ const s=document.getElementById('splash'); if(s)s.style.display='none'; },750);
  }
}

/* ─── CLOCK ─── */
function updateClock() {
  const now=new Date();
  const clk=document.getElementById('topbar-clock');
  if (clk) clk.textContent=now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const dt=document.getElementById('topbar-date');
  if (dt) dt.textContent=now.toLocaleDateString('en-GB',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});
}

/* ─── KEYBOARD NAVIGATION ─── */
function initKeyboard() {
  document.addEventListener('keydown',e=>{
    if (e.target.tagName==='INPUT'||e.target.tagName==='SELECT'||e.target.tagName==='TEXTAREA') return;
    const idx=PAGES.indexOf(State.currentPage);
    if ((e.key==='ArrowRight'||e.key==='ArrowDown')&&idx<PAGES.length-1) navigate(PAGES[idx+1]);
    else if ((e.key==='ArrowLeft'||e.key==='ArrowUp')&&idx>0) navigate(PAGES[idx-1]);
    else if (e.key==='r'||e.key==='R') refreshCurrentPage();
  });
}

/* ─── TOUCH SWIPE ─── */
function initSwipe() {
  let startX=0, startY=0, swipeTarget=null;
  document.addEventListener('touchstart',e=>{
    startX=e.touches[0].clientX;
    startY=e.touches[0].clientY;
    swipeTarget=e.target;
  },{passive:true});
  document.addEventListener('touchend',e=>{
    // Skip if swipe started inside scrollable/interactive areas
    if (swipeTarget?.closest('.tbl-wrap,.chart-box,.charts-row,.filter-bar,input,select,button,#sidebar,#bottom-nav')) return;
    const dx=e.changedTouches[0].clientX-startX;
    const dy=e.changedTouches[0].clientY-startY;
    // Require strong horizontal swipe (90px+) with horizontal dominant over vertical (2:1 ratio)
    if (Math.abs(dx)<90||Math.abs(dy)>Math.abs(dx)*0.5) return;
    const idx=PAGES.indexOf(State.currentPage);
    if (dx<0&&idx<PAGES.length-1) navigate(PAGES[idx+1]);
    else if (dx>0&&idx>0) navigate(PAGES[idx-1]);
  },{passive:true});
}

/* ─── INIT ─── */
async function init() {
  Sound.init();
  // Unlock AudioContext on first user gesture (required by mobile browsers)
  ['click','touchstart','keydown'].forEach(ev=>
    document.addEventListener(ev,()=>Sound.unlock(),{once:true,passive:true})
  );
  initBgCanvas();
  await runSplash();

  updateClock(); setInterval(updateClock,1000);

  document.getElementById('menu-btn')?.addEventListener('click',()=>{
    Sound.click();
    const sb=document.getElementById('sidebar');
    if (!sb) return;
    if (window.innerWidth<=768){
      sb.classList.toggle('mobile-open');
      let ov=document.getElementById('sidebar-overlay');
      if (!ov){ ov=document.createElement('div'); ov.id='sidebar-overlay'; document.body.appendChild(ov); ov.addEventListener('click',()=>{ sb.classList.remove('mobile-open'); ov.remove(); }); }
    } else { sb.classList.toggle('sidebar-collapsed'); }
  });

  document.querySelectorAll('.nav-item,.bnav-item').forEach(el=>el.addEventListener('click',e=>{ e.preventDefault(); navigate(el.dataset.page); }));
  document.getElementById('refresh-btn')?.addEventListener('click',refreshCurrentPage);

  const mo=document.getElementById('modal-overlay');
  document.getElementById('modal-close')?.addEventListener('click',()=>mo?.classList.add('hidden'));
  mo?.addEventListener('click',e=>{ if(e.target===mo) mo.classList.add('hidden'); });

  initKeyboard();
  initSwipe();
  initFuelTankEffects();
  initDeviceMotion();
  loadFreshnessData();

  const hash=location.hash.slice(1);
  navigate(PAGES.includes(hash)?hash:'bank');

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
}

init().catch(err=>{
  console.error('Dashboard init error:',err);
  const st=document.getElementById('splash-status');
  if (st) st.textContent='Load error — check console (F12)';
  const sp=document.getElementById('splash');
  if (sp) sp.style.background='#1a0505';
});
