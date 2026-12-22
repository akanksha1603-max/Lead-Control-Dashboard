/* Maven Weekly Cost — dashboard version of the "maven-weekly-cost-audit" procedure.
   Weekly Maven files → campaign lines → project (by campaign NAME, matched to the
   month's Master) → project × week tables, file checks, payment-chain check and
   reconciliation to invoice / Ads Manager / Agency monthly sheet. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>{if(v==null||v==='')return null;if(typeof v==='number')return isFinite(v)?v:null;const t=String(v).replace(/[₹,\s]/g,'').replace(/^\((.*)\)$/,'-$1');const n=parseFloat(t);return isFinite(n)?n:null};
const inr=(v,d=0)=>v==null||!isFinite(v)?'—':'₹'+Number(v).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d});
const int=v=>v==null?'—':Number(v).toLocaleString('en-IN',{maximumFractionDigits:0});
const SC=1.1398;                                   // normal service-charge factor on spend + GST
const CODES={'N-001':'Noida','P-081':'Pune','M-031':'Mumbai','M-100':'Mumbai NRI (Sanjiv)','C-001':'Chennai','B-003':'Bangalore','H-001':'Hyderabad','K-001':'Kolkata'};
const FIRMS=[[/xperto\s*noida/i,'Noida'],[/xperto\s*bang?lore|bangalore/i,'Bangalore'],[/xpert\s*chennai|chennai/i,'Chennai'],[/sanjeev|sanjiv/i,'Mumbai NRI (Sanjiv)'],[/hyderabad/i,'Hyderabad'],[/kolkata/i,'Kolkata'],[/investo\s*expert\b/i,'Pune'],[/investo\s*xpert\b/i,'Mumbai']];
const MASTER_CITY=c=>({'Mumbai NRI (Sanjiv)':['mumbai','nri','dubai'],'Noida':['noida','gurugram','delhi'],'Chennai':['chennai','kochi']}[c]||[String(c||'').toLowerCase()]);
const STOP=new Set('the and for with new lead leads form forms meta campaign campaigns ads ad nri domestic phase tower towers project projects city launch pre lp lf mv maven fb ig retarget retargeting lookalike broad interest web website whatsapp call calls copy video static carousel noida pune mumbai bangalore bengaluru chennai hyderabad kolkata gurugram delhi kochi dubai greater west east north south'.split(' '));
const AGENCIES=[['Maven',/maven|\bmv\b/i],['GTF',/\bgtf\b|\bgtpl\b|google\s*ads/i],['DMXD',/dmxd/i],['XD',/(^|[^a-z])xdd?([^a-z]|$)/i],['Aajneeti',/aaj\s*neeti|\bajn\b/i],['Wolf Media',/wolf/i],['Graffino',/graff?ino|\bgraf\b/i],['Growth Nest',/growth\s*nest/i],['99 Acres',/99\s*acres/i]];
const agencyKey=t=>{for(const [a,re] of AGENCIES)if(re.test(String(t||'')))return a;return null};
const MONTHS={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};

const st={files:[],master:null,masterSrc:'',view:'sp'};

/* ---------------- reading a weekly file ---------------- */
function isoD(d,m,y){y=+y;if(y<100)y+=2000;return y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0')}
function findDates(A,name){
  const txt=A.slice(0,12).map(r=>r.map(c=>c instanceof Date?c.toISOString().slice(0,10):String(c??'')).join(' ')).join(' ')+' '+name;
  let m=txt.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\s*(?:-|–|to|till)\s*(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/i);
  if(m)return [isoD(m[1],m[2],m[3]),isoD(m[4],m[5],m[6])];
  m=txt.match(/(\d{4}-\d{2}-\d{2})\s*(?:_to_|to|-|–)\s*(\d{4}-\d{2}-\d{2})/);if(m)return [m[1],m[2]];
  const MO=x=>MONTHS[String(x).slice(0,3).toLowerCase()];
  m=txt.match(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9}),?\s+(\d{4})\s*(?:-|–|to)\s*(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9}),?\s+(\d{4})/i);
  if(m&&MO(m[2])&&MO(m[5]))return [isoD(m[1],MO(m[2]),m[3]),isoD(m[4],MO(m[5]),m[6])];
  m=txt.match(/\b([a-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\s*(?:-|–|to)\s*([a-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/i);
  if(m&&MO(m[1])&&MO(m[4]))return [isoD(m[2],MO(m[1]),m[3]),isoD(m[5],MO(m[4]),m[6])];
  m=txt.match(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*(\d{1,2})(?:st|nd|rd|th)?\s*([a-z]{3})[a-z]*[\s'-]*(\d{2,4})?/i);
  if(m&&MONTHS[m[3].toLowerCase()]){const y=m[4]||new Date().getFullYear();return [isoD(m[1],MONTHS[m[3].toLowerCase()],y),isoD(m[2],MONTHS[m[3].toLowerCase()],y)]}
  m=txt.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);if(m){const d=isoD(m[1],m[2],m[3]);return [d,d]}
  return null;
}
function readAoa(name,buf){
  if(/\.csv$/i.test(name)||/\.txt$/i.test(name)){
    const u=new Uint8Array(buf);let txt;
    if(u[0]===0xFF&&u[1]===0xFE)txt=new TextDecoder('utf-16le').decode(u.subarray(2));
    else if(u[0]===0xFE&&u[1]===0xFF)txt=new TextDecoder('utf-16be').decode(u.subarray(2));
    else if(u.length>3&&u[1]===0&&u[3]===0)txt=new TextDecoder('utf-16le').decode(u);
    else txt=new TextDecoder('utf-8').decode(u).replace(/^\uFEFF/,'');
    const lines=txt.split(/\r?\n/);const tabs=(lines.slice(0,10).join('').match(/\t/g)||[]).length;
    const wb=XLSX.read(tabs?lines.map(l=>l.split('\t').map(c=>/[",\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c).join(',')).join('\n'):txt,{type:'string',raw:true});
    return {A:XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:null}),csv:true};
  }
  const wb=XLSX.read(buf,{type:'array',cellDates:true});
  return {A:XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:null}),csv:false};
}
function parseWeekly(name,buf,path){
  const R=readAoa(name,buf);const A=R.A;
  const low=r=>r.map(c=>String(c??'').trim().toLowerCase());
  const key=s=>s.replace(/[\s.]/g,'');
  let h=-1,c={};
  for(let i=0;i<Math.min(A.length,60);i++){const L=low(A[i]);
    const isName=x=>x.includes('campaign name')||x==='campaign'||x.includes('ad name')||x==='ad set name';
    const isSpend=x=>/^(spent|amount spent|spend|cost|total cost|amount)(\s*\((inr|₹|rs\.?)\))?$/.test(x);
    if(L.some(isName)&&L.some(isSpend)){
      h=i;c.name=L.findIndex(x=>x.includes('campaign name'));if(c.name<0)c.name=L.findIndex(isName);
      c.res=L.findIndex(x=>/^(results|result|leads|lead|conversions|conv\.?|all conv\.?)$/.test(x));c.sp=L.findIndex(isSpend);c.acct=L.findIndex(x=>/^account( name)?$/.test(x));
      c.gst=L.findIndex(x=>key(x)==='spent+gst');c.fin=L.findIndex(x=>key(x)==='spent+gst+sc');c.cplfin=L.findIndex(x=>key(x)==='cpl+gst+sc');
      c.orig=L.findIndex(x=>/orig(i)?nal|orignal/.test(x));break}}
  if(h<0)throw new Error('no header row with a campaign column and a Spent / Cost column');
  const rows=[];let totals=null;
  for(let i=h+1;i<A.length;i++){const r=A[i]||[];const nm=r[c.name];const lab=low(r).join(' ');
    if(/^\s*total\s*:/i.test(String(nm??''))||/^\s*total\s*:/i.test(String(r[0]??''))){if(!totals&&/campaign/i.test(String(nm??r[0])))totals={res:num(r[c.res]),sp:num(r[c.sp]),gst:null,fin:null};continue}
    if(/^\s*totals?\b/i.test(String(nm??''))||(!nm&&rows.length&&num(r[c.sp])!=null&&!lab.includes('payment'))){totals={res:num(r[c.res]),sp:num(r[c.sp]),gst:c.gst>=0?num(r[c.gst]):null,fin:c.fin>=0?num(r[c.fin]):null};break}
    if(lab.includes('payment summary'))break;
    if(!nm){if(rows.length&&!lab.trim())continue;if(!rows.length)continue;break}
    rows.push({name:String(nm).replace(/â€“/g,'–').trim(),res:num(r[c.res])||0,sp:num(r[c.sp])||0,gst:c.gst>=0?num(r[c.gst]):null,fin:c.fin>=0?num(r[c.fin]):null,cplfin:c.cplfin>=0?num(r[c.cplfin]):null,orig:c.orig>=0?String(r[c.orig]??'').trim():'',acct:c.acct>=0?String(r[c.acct]??'').trim():''});
  }
  const find=re=>{for(const r of A){const i=(r||[]).findIndex(x=>re.test(String(x??'')));if(i>=0){const v=r.slice(i+1).map(num).find(x=>x!=null);return v??0}}return null};
  let firm=null;for(const r of A.slice(0,10))for(const x of (r||[])){const s=String(x??'');const m=s.match(/firm\s*name\s*:?\s*(.+)/i);if(m){firm=m[1].trim();break}if(!firm&&/investo/i.test(s))firm=s.trim()}
  const agency=agencyKey(path||name)||(R.csv&&A.some(r=>(r||[]).some(x=>/campaign status/i.test(String(x??''))))?'GTF':null)||agencyKey(firm)||(firm&&/investo/i.test(firm)?'Maven':null)||'Maven';
  return {file:name,firm,agency,rows,totals,dates:findDates(A,(path||name).replace(/[\/_]/g,' ')),pay:{prev:find(/previous\s+remaining/i),bill:find(/total\s+bill/i),paid:find(/total\s+paid/i),rem:find(/total\s+remaining/i)},hasPay:A.some(r=>(r||[]).some(x=>/payment\s+summary/i.test(String(x??''))))};
}
function cityOf(f){
  const cnt={};f.rows.forEach(r=>{const m=r.name.match(/\b([A-Z])\s*-\s*(\d{3})\b/);if(m){const k=m[1]+'-'+m[2];if(CODES[k])cnt[CODES[k]]=(cnt[CODES[k]]||0)+1}});
  const best=Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0];if(best)return best[0];
  if(f.firm)for(const [re,c] of FIRMS)if(re.test(f.firm))return c;
  for(const [re,c] of FIRMS)if(re.test(f.path||f.file))return c;
  const ac={};f.rows.forEach(r=>{const m=String(r.acct||'').toLowerCase().match(/noida|gurugram|gurgaon|pune|mumbai|bangalore|bengaluru|chennai|hyderabad|kolkata|kochi|dubai/);if(m)ac[m[0]]=(ac[m[0]]||0)+1});
  const b2=Object.entries(ac).sort((a,b)=>b[1]-a[1])[0];if(b2)return b2[0][0].toUpperCase()+b2[0].slice(1);
  return 'Unknown city';
}

/* ---------------- Master ---------------- */
function normMaster(headers,rows){
  const H=headers.map(h=>String(h||'').trim());const pick=re=>H.find(h=>re.test(h));
  const k={status:pick(/^status$/i),loc:pick(/^location$/i),proj:pick(/project\s*name/i),cc:pick(/cost\s*cent/i),agency:pick(/agency/i),live:pick(/live\s*date/i),pause:pick(/pause\s*date/i),rem:pick(/^remarks?$/i)};
  if(!k.proj||!k.cc)throw new Error('Master has no "Project Name" / "Cost Centre" columns');
  return rows.map(r=>({status:String(r[k.status]??'').trim(),loc:String(r[k.loc]??'').trim(),project:String(r[k.proj]??'').trim(),cc:String(r[k.cc]??'').trim(),agency:String(r[k.agency]??'').trim(),live:String(r[k.live]??'').trim(),pause:String(r[k.pause]??'').trim(),remarks:String(r[k.rem]??'').trim()}))
    .filter(r=>r.project&&!/^project\s*name$/i.test(r.project));
}
function masterFromAoa(A){
  for(let i=0;i<Math.min(A.length,30);i++){const L=(A[i]||[]).map(x=>String(x??'').trim());if(L.some(x=>/project\s*name/i.test(x))&&L.some(x=>/cost\s*cent/i.test(x))){
    const rows=A.slice(i+1).map(r=>{const o={};L.forEach((hh,j)=>o[hh]=r[j]??'');return o});return normMaster(L,rows)}}
  throw new Error('no header row with "Project Name" and "Cost Centre"');
}
function loadParentMaster(){
  try{const P=window.parent&&window.parent!==window?window.parent:null;const m=P&&P.M1P&&P.M1P.master;
    if(m&&m.rows&&m.rows.length){st.master=normMaster(m.headers,m.rows);st.masterSrc='dashboard ('+(m.fileName||'Master')+')';return true}}catch(e){console.warn(e)}
  return false;
}
const toks=s=>String(s||'').toLowerCase().replace(/&/g,' and ').replace(/\b[a-z]\s*-\s*\d{3}\b/g,' ').replace(/[^a-z0-9]+/g,' ').split(' ').filter(t=>t.length>=3&&!STOP.has(t)&&!/^\d+$/.test(t));
function matchProject(name,orig,city,agency){
  if(!st.master)return null;
  const same=st.master.filter(m=>agencyKey(m.agency)===agency);
  const pool=same.length?same:st.master;const cityWords=MASTER_CITY(city);
  const score=(text,m)=>{const pt=toks(m.project);if(!pt.length)return 0;const tt=new Set(toks(text));let hit=0;pt.forEach(t=>{if(tt.has(t)||[...tt].some(x=>x.length>=5&&(x.startsWith(t)||t.startsWith(x))))hit++});
    let s=hit/pt.length;if(hit&&cityWords.some(w=>m.loc.toLowerCase().includes(w)||m.project.toLowerCase().includes(w)))s+=.15;return hit?s:0};
  let best=null,bs=0;
  for(const m of pool){const s=Math.max(score(name,m),orig?score(orig,m)*.9:0);if(s>bs){bs=s;best=m}}
  return bs>=.5?best:null;
}

/* ---------------- loading files ---------------- */
async function addFiles(list){
  const items=[];
  for(const f of list){
    if(/\.zip$/i.test(f.name)){const z=await JSZip.loadAsync(await f.arrayBuffer());
      for(const [p,e] of Object.entries(z.files)){if(e.dir||!/\.(xlsx|xls|csv)$/i.test(p)||/__MACOSX|\/\.|^~\$/.test(p))continue;items.push({name:p.split('/').pop(),path:p,buf:await e.async('arraybuffer')})}}
    else if(/\.(xlsx|xls|csv|txt)$/i.test(f.name))items.push({name:f.name,path:f.name,buf:await f.arrayBuffer()});
  }
  for(const it of items){
    if(st.files.some(x=>x.path===it.path))continue;
    try{const p=parseWeekly(it.name,it.buf,it.path);p.path=it.path;p.acctCity=cityOf(p);p.city=p.agency==='Maven'?p.acctCity:'By project';st.files.push(p)}
    catch(e){st.files.push({file:it.name,path:it.path,error:e.message,rows:[]})}
  }
  render();
}

/* ---------------- analysis ---------------- */
function analyse(){
  const month=$('fmonth').value;const issues=[];const lines=[];
  const ok=st.files.filter(f=>!f.error);
  st.files.filter(f=>f.error).forEach(f=>issues.push({lvl:'bad',file:f.file,msg:'Could not read: '+f.error}));
  ok.forEach(f=>{
    const wk=f.dates?f.dates[0]+'|'+f.dates[1]:'undated|'+f.file;
    // file checks
    const s=f.rows.reduce((a,r)=>a+r.sp,0),res=f.rows.reduce((a,r)=>a+r.res,0);
    f.sumSp=s;f.sumRes=res;
    f.totOk=!f.totals||f.totals.sp==null||Math.abs(f.totals.sp-s)<=1;
    if(!f.totOk)issues.push({lvl:'bad',file:f.file,msg:`Lines add up to ${inr(s,2)} but the file's TOTALS say ${inr(f.totals.sp,2)} (gap ${inr(f.totals.sp-s,2)}).`});
    if(!f.dates)issues.push({lvl:'amb',file:f.file,msg:'No date range found in the file or its name — it is shown as "undated".'});
    else if(f.dates[0]===f.dates[1])issues.push({lvl:'amb',file:f.file,msg:`Single-day file (${f.dates[0]}). Old Maven structure: check the days around it are not missing.`});
    if(!f.hasPay)issues.push({lvl:'amb',file:f.file,msg:'No PAYMENT SUMMARY block — the opening-balance chain cannot be checked for this week.'});
    let brokenSC=0,lowSC=0;
    f.rows.forEach(r=>{
      let billed=r.fin,note='';
      const gst=r.gst!=null?r.gst:r.sp*1.18;const isMaven=f.agency==='Maven';
      if(!isMaven){if(billed==null){billed=+gst.toFixed(2);note='No billed column — spend + 18% GST used'}}
      else if(r.fin!=null&&r.sp>0&&Math.abs(r.fin-r.sp)<5){billed=r.cplfin&&r.cplfin>r.sp?r.cplfin:+(gst*SC).toFixed(2);brokenSC++;note='Spent+GST+SC broken; used '+(r.cplfin&&r.cplfin>r.sp?'CPL+GST+SC column':'spend+GST × 1.1398')}
      else if(isMaven&&r.fin!=null&&gst>0&&r.fin/gst<1.125)lowSC++;
      if(billed==null)billed=+(gst*SC).toFixed(2);
      const m=matchProject(r.name,r.orig,f.city,f.agency);
      const city=isMaven?f.city:(m&&m.loc?m.loc:f.acctCity);
      lines.push({agency:f.agency,city,acct:r.acct,file:f.file,week:wk,from:f.dates?f.dates[0]:'',to:f.dates?f.dates[1]:'',campaign:r.name,orig:r.orig,project:m?m.project:'(Unmapped) '+r.name,head:m?m.cc:'(Unmapped)',status:m?m.status:'',pause:m?m.pause:'',remarks:m?m.remarks:'',mapped:!!m,res:r.res,sp:r.sp,gst:+gst.toFixed(2),billed:+billed.toFixed(2),note});
    });
    if(brokenSC)issues.push({lvl:'bad',file:f.file,msg:`${brokenSC} line(s) where "Spent + GST + SC" ≈ spend (broken column) — billed value taken from the CPL + GST + SC column or spend + GST × 1.1398.`});
    if(lowSC)issues.push({lvl:'amb',file:f.file,msg:`${lowSC} line(s) billed at about 13% service charge instead of ~14%.`});
  });
  // payment chain + gaps/overlaps per city
  const byCity={};ok.filter(f=>f.dates).forEach(f=>{const k=f.agency==='Maven'?f.agency+' · '+f.city:f.agency;(byCity[k]=byCity[k]||[]).push(f)});
  Object.entries(byCity).forEach(([c,L])=>{
    L.sort((a,b)=>a.dates[0].localeCompare(b.dates[0])||a.dates[1].localeCompare(b.dates[1]));
    for(let i=1;i<L.length;i++){const p=L[i-1],q=L[i];
      const pe=new Date(p.dates[1]),qs=new Date(q.dates[0]);const gap=Math.round((qs-pe)/864e5);
      if(gap>1)issues.push({lvl:'bad',file:q.file,msg:`${c}: ${gap-1} day(s) missing between ${p.dates[1]} and ${q.dates[0]} — a weekly file may be missing.`});
      if(gap<1)issues.push({lvl:'bad',file:q.file,msg:`${c}: dates overlap with ${p.file} (${p.dates[0]}–${p.dates[1]}) — the same days may be billed twice.`});
      if(p.pay.rem!=null&&q.pay.prev!=null&&p.hasPay&&q.hasPay){const exp=p.pay.rem;if(Math.abs(q.pay.prev-exp)>1)issues.push({lvl:'bad',file:q.file,msg:`${c}: Previous Remaining ${inr(q.pay.prev,2)} ≠ previous file's TOTAL REMAINING ${inr(exp,2)} (gap ${inr(q.pay.prev-exp,2)}). A bill or payment between ${p.dates[1]} and ${q.dates[0]} is missing or overlapping.`})}
    }
    if(month){const [y,m]=month.split('-').map(Number);const last=new Date(Date.UTC(y,m,0)).getUTCDate();
      const inM=L.filter(f=>f.dates[1].slice(0,7)===month||f.dates[0].slice(0,7)===month);
      if(inM.length){const first=inM[0].dates[0],end=inM[inM.length-1].dates[1];
        if(first>month+'-01')issues.push({lvl:'amb',file:inM[0].file,msg:`${c}: first file starts ${first}, not on the 1st.`});
        if(end<month+'-'+String(last).padStart(2,'0'))issues.push({lvl:'amb',file:inM[inM.length-1].file,msg:`${c}: last file ends ${end}, before month end.`});}}
  });
  // master-based flags
  const seen=new Set();
  lines.forEach(l=>{
    if(!l.mapped&&!seen.has('u'+l.campaign)){seen.add('u'+l.campaign);issues.push({lvl:'amb',file:l.file,msg:`${l.agency} campaign "${l.campaign}" not matched to a ${l.agency} project in the Master — check the name or add the project.`})}
    const pd=looseDate(l.pause,(l.from||'').slice(0,4));
    if(l.mapped&&/paus/i.test(l.status)&&l.sp>0&&(!pd||!l.to||l.to>pd)&&!seen.has('p'+l.project+l.week)){seen.add('p'+l.project+l.week);issues.push({lvl:'amb',file:l.file,msg:`${l.project} is PAUSED in the Master${l.pause?' (pause date '+l.pause+')':''} but shows ${inr(l.sp)} spend in ${l.from||'?'} – ${l.to||'?'}.`})}
    if(l.mapped&&/shift|moved|handover|hand\s*over|transferr/i.test(l.remarks)&&!seen.has('h'+l.project)){seen.add('h'+l.project);issues.push({lvl:'amb',file:l.file,msg:`${l.project}: Master remark mentions a handover ("${l.remarks.slice(0,80)}") — split its cost between Sales Heads by date.`})}
  });
  return {lines,issues};
}

/* ---------------- render ---------------- */
/* "16 Nov", "16th oct 26", "16-Nov-2026", "11/22/2026", "2026-11-16" → ISO date (null if unreadable) */
function looseDate(t,yr){t=String(t||'').trim();if(!t)return null;let m=t.match(/(\d{4})-(\d{2})-(\d{2})/);if(m)return m[0];
  m=t.match(/(\d{1,2})(?:st|nd|rd|th)?[\s-]*([a-z]{3})[a-z]*[\s',-]*(\d{2,4})?/i);if(m&&MONTHS[m[2].toLowerCase()])return isoD(m[1],MONTHS[m[2].toLowerCase()],m[3]||yr||new Date().getFullYear());
  m=t.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);if(m){let a=+m[1],b=+m[2];if(a<=12&&b>12)return isoD(b,a,m[3]);return isoD(a,b,m[3])}return null}
function weekLabel(w){if(w.startsWith('undated'))return 'Undated';const [a,b]=w.split('|');const f=d=>{const [y,m,dd]=d.split('-');return +dd+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m-1]};return a===b?f(a):f(a)+'–'+f(b)}
function filterLines(all){
  const c=$('fcity').value,h=$('fhead').value,m=$('fmonth').value,a=$('fagency').value;
  return all.filter(l=>(!a||l.agency===a)&&(!c||l.city===c)&&(!h||l.head===h)&&(!m||!l.from||l.from.slice(0,7)===m||l.to.slice(0,7)===m));
}
function fillSelect(id,vals,keep){const s=$(id),cur=s.value;s.innerHTML=s.options[0].outerHTML+vals.map(v=>`<option${v===cur?' selected':''}>${esc(v)}</option>`).join('')}
function render(){
  const ok=st.files.filter(f=>!f.error);
  $('flist').innerHTML=st.files.length?st.files.map(f=>`<div>${f.error?'<span class="bad">✕</span>':'✓'} ${esc(f.path)} ${f.error?'— '+esc(f.error):`<span class="pill">${esc(f.agency)}</span><span class="pill">${esc(f.city)}</span><span class="pill">${f.dates?esc(weekLabel(f.dates.join('|'))):'no dates'}</span><span class="pill">${f.rows.length} campaigns</span>`}</div>`).join('')+'<div style="margin-top:6px"><button class="btn ghost" id="clr" type="button">Clear files</button></div>':'';
  if($('clr'))$('clr').onclick=()=>{st.files=[];render()};
  $('mstat').innerHTML=st.master?`✓ Master: <b>${st.master.length}</b> projects from ${esc(st.masterSrc)} · ${Object.entries(st.master.reduce((a,m)=>{const k=agencyKey(m.agency);if(k)a[k]=(a[k]||0)+1;return a},{})).map(([k,v])=>k+' '+v).join(' · ')}.`:'<span class="amb">No Master yet.</span> Open "01 CRM Mapping Mismatch" once so the dashboard loads it live, or upload the Master .xlsx here. Without it campaigns stay unmapped.';
  if(!$('fmonth').value){const d=ok.map(f=>f.dates&&f.dates[0]).filter(Boolean).sort();const cnt={};d.forEach(x=>cnt[x.slice(0,7)]=(cnt[x.slice(0,7)]||0)+1);const m=Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0];if(m)$('fmonth').value=m[0]}
  if(!ok.length){$('out').innerHTML='';return}
  const A=analyse();
  fillSelect('fagency',[...new Set(A.lines.map(l=>l.agency))].sort());
  fillSelect('fcity',[...new Set(A.lines.map(l=>l.city))].sort());
  fillSelect('fhead',[...new Set(A.lines.map(l=>l.head))].sort());
  const L=filterLines(A.lines);st.cur={A,L};
  const weeks=[...new Set(L.map(l=>l.week))].sort();
  const PK=l=>l.agency+'\u0001'+l.project;
  const projs=[...new Set(L.map(PK))].sort((a,b)=>{const x=a.split('\u0001')[1],y=b.split('\u0001')[1];return (x.startsWith('(Unmapped)')-y.startsWith('(Unmapped)'))||a.localeCompare(b)});
  const tot=k=>L.reduce((a,l)=>a+l[k],0);
  const sp=tot('sp'),bl=tot('billed'),gs=tot('gst'),rs=tot('res');
  const V={sp:['Spend before GST',v=>inr(v)],gst:['Spend + GST',v=>inr(v)],billed:['Billed',v=>inr(v)],res:['Leads',int],cpl:['CPL (before GST)',v=>inr(v)]};
  const cell=(rows)=>{if(st.view==='cpl'){const s=rows.reduce((a,l)=>a+l.sp,0),r=rows.reduce((a,l)=>a+l.res,0);return r?s/r:null}return rows.reduce((a,l)=>a+l[st.view],0)};
  const relIss=A.issues.filter(i=>(!$('fcity').value&&!$('fagency').value&&!$('fhead').value)||L.some(l=>l.file===i.file)||!A.lines.some(l=>l.file===i.file));
  const inv=num($('finv').value),ads=num($('fads').value),mon=num($('fmon').value);
  const rec=[['Sum of weekly files (spend before GST)',sp]].concat(mon!=null?[['Agency monthly sheet',mon]]:[],ads!=null?[['Ads Manager amount spent',ads]]:[],inv!=null?[['Invoice sub-total (ad spend before GST)',inv]]:[]);
  const scope=[$('fagency').value||'All agencies',$('fcity').value||'All cities',$('fhead').value||'All Sales Heads',$('fmonth').value||'all months'].join(' · ');
  $('out').innerHTML=`
  <div class="kpis">
    <div class="kpi"><span>Spend before GST</span><b>${inr(sp)}</b></div>
    <div class="kpi"><span>Spend + 18% GST</span><b>${inr(gs)}</b></div>
    <div class="kpi"><span>Billed (weekly files${L.some(l=>l.agency==='Maven')?', Maven incl. SC':''})</span><b>${inr(bl)}</b></div>
    <div class="kpi"><span>Leads</span><b>${int(rs)}</b></div>
    <div class="kpi"><span>CPL (before GST)</span><b>${rs?inr(sp/rs):'—'}</b></div>
  </div>
  <div class="card">
    <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px"><h2 style="margin:0">Project × week <span class="pill">${esc(scope)}</span></h2><button class="btn" id="xl" type="button">⬇ Download workbook (.xlsx)</button></div>
    <div class="tabs">${Object.entries(V).map(([k,v])=>`<button data-v="${k}" class="${st.view===k?'on':''}">${v[0]}</button>`).join('')}</div>
    <div class="scroll"><table><thead><tr><th>Agency</th><th>Project</th><th>Sales Head</th>${weeks.map(w=>`<th class="n">${esc(weekLabel(w))}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
    ${projs.map(pk=>{const R=L.filter(l=>PK(l)===pk);const p=R[0].project;return `<tr class="${p.startsWith('(Unmapped)')?'warn':''}"><td>${esc(R[0].agency)}</td><td>${esc(p)}${/paus/i.test(R[0].status)?'<span class="pill">PAUSED</span>':''}</td><td>${esc(R[0].head)}</td>${weeks.map(w=>{const x=R.filter(l=>l.week===w);return `<td class="n">${x.length?V[st.view][1](cell(x)):''}</td>`}).join('')}<td class="n"><b>${V[st.view][1](cell(R))}</b></td></tr>`}).join('')}
    </tbody><tfoot><tr><td>Total</td><td></td><td></td>${weeks.map(w=>`<td class="n">${V[st.view][1](cell(L.filter(l=>l.week===w)))}</td>`).join('')}<td class="n">${V[st.view][1](cell(L))}</td></tr></tfoot></table></div>
    <p class="note" style="margin:8px 0 0">Billed = the agency file's billed column (Maven: spend + GST + service charge). Where a file has none, spend + 18% GST is used. Maven invoices bill ad spend + 18% GST only — never approve the weekly "billed incl. SC" figure as the invoice amount.</p>
  </div>
  <div class="card"><h2>Reconciliation</h2>
    ${rec.length>1?`<table style="max-width:720px"><thead><tr><th>Source</th><th class="n">Amount</th><th class="n">vs weekly files</th></tr></thead><tbody>${rec.map(([k,v],i)=>`<tr class="${i&&Math.abs(v-sp)>Math.max(100,sp*.005)?'flag':''}"><td>${esc(k)}</td><td class="n">${inr(v,2)}</td><td class="n">${i?(Math.abs(v-sp)<=Math.max(100,sp*.005)?'<span class="ok">✓ matches</span>':`<span class="bad">${inr(v-sp,2)}</span>`):''}</td></tr>`).join('')}</tbody></table>
    <p class="note">A gap within ₹100 or 0.5% is treated as a match. To place a gap in a week, compare per campaign with the Detail sheet and use the payment-summary chain in the checks below.</p>`:'<p class="note">Enter the invoice sub-total, Ads Manager amount and/or Maven monthly spend above to compare them with the weekly files.</p>'}
  </div>
  <div class="card"><h2>Checks <span class="pill">${relIss.filter(i=>i.lvl==='bad').length} problems · ${relIss.filter(i=>i.lvl!=='bad').length} warnings</span></h2>
    ${relIss.length?`<ul class="iss">${relIss.map(i=>`<li><span class="${i.lvl==='bad'?'bad':'amb'}">${i.lvl==='bad'?'✕':'!'}</span> ${esc(i.msg)} <span class="note">— ${esc(i.file)}</span></li>`).join('')}</ul>`:'<p class="ok">✓ Every file adds up to its TOTALS, the payment chain carries over and the weeks have no gaps or overlaps.</p>'}
  </div>
  <div class="card"><h2>Files</h2><div class="scroll"><table><thead><tr><th>File</th><th>Agency</th><th>City</th><th>Week</th><th class="n">Lines spend</th><th class="n">TOTALS spend</th><th class="n">Leads</th><th class="n">Prev. remaining</th><th class="n">Total bill</th><th class="n">Paid</th><th class="n">Total remaining</th></tr></thead><tbody>
  ${ok.filter(f=>(!$('fcity').value||f.city===$('fcity').value||f.city==='By project')&&(!$('fagency').value||f.agency===$('fagency').value)).sort((a,b)=>a.city.localeCompare(b.city)||String(a.dates&&a.dates[0]).localeCompare(String(b.dates&&b.dates[0]))).map(f=>`<tr class="${f.totOk?'':'flag'}"><td>${esc(f.file)}</td><td>${esc(f.agency)}</td><td>${esc(f.city)}</td><td>${f.dates?esc(weekLabel(f.dates.join('|'))):'—'}</td><td class="n">${inr(f.sumSp,2)}</td><td class="n">${f.totals&&f.totals.sp!=null?inr(f.totals.sp,2):'—'}</td><td class="n">${int(f.sumRes)}</td><td class="n">${inr(f.pay.prev,2)}</td><td class="n">${inr(f.pay.bill,2)}</td><td class="n">${inr(f.pay.paid,2)}</td><td class="n">${inr(f.pay.rem,2)}</td></tr>`).join('')}
  </tbody></table></div></div>`;
  document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{st.view=b.dataset.v;render()});
  $('xl').onclick=()=>workbook(A,L,weeks,projs,scope);
}

/* ---------------- workbook ---------------- */
function workbook(A,L,weeks,projs,scope){
  const wb=XLSX.utils.book_new();
  // Detail
  const D=[['Agency','City','Sales Head','Project','Campaign','Week','From','To','Leads','Spend before GST','Spend + GST','Billed','Project column in file','Ad account','Note','File']]
    .concat(L.map(l=>[l.agency,l.city,l.head,l.project,l.campaign,weekLabel(l.week),l.from,l.to,l.res,l.sp,l.gst,l.billed,l.orig,l.acct||'',l.note,l.file]));
  const wsD=XLSX.utils.aoa_to_sheet(D);wsD['!cols']=[12,14,24,34,44,12,11,11,8,15,15,15,26,22,40,40].map(w=>({wch:w}));
  // Summary with SUMIFS over Detail
  const n=D.length,rng=c=>`Detail!$${c}$2:$${c}$${n}`;
  const S=[['Weekly cost — '+scope],[],['Spend before GST by project and week'],['Project','Sales Head',...weeks.map(weekLabel),'Total']];
  const wsS=XLSX.utils.aoa_to_sheet(S);
  const put=(r,c,v,f,z)=>{const a=XLSX.utils.encode_cell({r,c});wsS[a]=f?{t:'n',v,f,z:z||'#,##0'}:{t:typeof v==='number'?'n':'s',v,z}};
  const block=(start,title,col,fmt)=>{
    put(start,0,title);const hr=start+1;['Agency','Project','Sales Head',...weeks.map(weekLabel),'Total'].forEach((h,i)=>put(hr,i,h));
    const PK=l=>l.agency+'\u0001'+l.project;
    projs.forEach((pk,i)=>{const r=hr+1+i,R=L.filter(l=>PK(l)===pk);put(r,0,R[0].agency);put(r,1,R[0].project);put(r,2,R[0].head);
      weeks.forEach((w,j)=>{const v=R.filter(l=>l.week===w).reduce((a,l)=>a+l[col.k],0);put(r,3+j,+v.toFixed(2),`SUMIFS(${rng(col.c)},${rng('A')},$A${r+1},${rng('D')},$B${r+1},${rng('F')},${XLSX.utils.encode_col(3+j)}$${hr+1})`,fmt)});
      const tv=R.reduce((a,l)=>a+l[col.k],0);put(r,3+weeks.length,+tv.toFixed(2),`SUM(${XLSX.utils.encode_col(3)}${r+1}:${XLSX.utils.encode_col(2+weeks.length)}${r+1})`,fmt)});
    const tr=hr+1+projs.length;put(tr,0,'Total');
    for(let j=0;j<=weeks.length;j++){const cl=XLSX.utils.encode_col(3+j);const v=j<weeks.length?L.filter(l=>l.week===weeks[j]).reduce((a,l)=>a+l[col.k],0):L.reduce((a,l)=>a+l[col.k],0);put(tr,3+j,+v.toFixed(2),`SUM(${cl}${hr+2}:${cl}${tr})`,fmt)}
    return tr+3;
  };
  let r=2;r=block(r,'Spend before GST (₹)',{k:'sp',c:'J'});r=block(r,'Billed (₹)',{k:'billed',c:'L'});r=block(r,'Leads',{k:'res',c:'I'},'#,##0');
  put(0,0,'Weekly cost — '+scope);
  wsS['!ref']=XLSX.utils.encode_range({s:{r:0,c:0},e:{r:r,c:4+weeks.length}});wsS['!cols']=[{wch:12},{wch:40},{wch:26},...weeks.map(()=>({wch:14})),{wch:15}];
  // Check vs files
  const ok=st.files.filter(f=>!f.error);
  const C=[['File','Agency','City','From','To','Lines spend','TOTALS spend','Lines = TOTALS?','Previous remaining','Total bill','Total paid','Total remaining']].concat(ok.map(f=>[f.file,f.agency,f.city,f.dates?f.dates[0]:'',f.dates?f.dates[1]:'',+f.sumSp.toFixed(2),f.totals&&f.totals.sp!=null?f.totals.sp:'',f.totOk?'Yes':'NO',f.pay.prev??'',f.pay.bill??'',f.pay.paid??'',f.pay.rem??'']));
  const wsC=XLSX.utils.aoa_to_sheet(C);wsC['!cols']=[40,14,11,11,14,14,10,16,14,14,16].map(w=>({wch:w}));
  // Issues + reconciliation
  const inv=num($('finv').value),ads=num($('fads').value),mon=num($('fmon').value),sp=L.reduce((a,l)=>a+l.sp,0);
  const I=[['Level','Issue','File']].concat(A.issues.map(i=>[i.lvl==='bad'?'Problem':'Warning',i.msg,i.file]));
  I.push([],['Reconciliation','Amount','Gap vs weekly files'],['Sum of weekly files (spend before GST)',+sp.toFixed(2),'']);
  [['Agency monthly sheet',mon],['Ads Manager amount spent',ads],['Invoice sub-total',inv]].forEach(([k,v])=>{if(v!=null)I.push([k,v,+(v-sp).toFixed(2)])});
  const wsI=XLSX.utils.aoa_to_sheet(I);wsI['!cols']=[{wch:40},{wch:110},{wch:40}];
  XLSX.utils.book_append_sheet(wb,wsS,'Summary');XLSX.utils.book_append_sheet(wb,wsD,'Detail');XLSX.utils.book_append_sheet(wb,wsC,'Check vs files');XLSX.utils.book_append_sheet(wb,wsI,'Issues');
  const nm=('Weekly cost '+scope).replace(/[\\/:*?"<>|·]+/g,' ').replace(/\s+/g,' ').trim();
  XLSX.writeFile(wb,nm+'.xlsx');
}

/* ---------------- wiring ---------------- */
const drop=$('drop'),pick=$('pick');
drop.onclick=()=>pick.click();
pick.onchange=()=>{addFiles([...pick.files]);pick.value=''};
['dragenter','dragover'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.add('on')}));
['dragleave','drop'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.remove('on')}));
drop.addEventListener('drop',ev=>addFiles([...ev.dataTransfer.files]));
$('mpick').onchange=async ev=>{const f=ev.target.files[0];if(!f)return;try{const wb=XLSX.read(await f.arrayBuffer(),{type:'array'});const nm=wb.SheetNames.find(n=>/^master\s*sheet$/i.test(n))||wb.SheetNames.find(n=>/master/i.test(n))||wb.SheetNames[0];
  st.master=masterFromAoa(XLSX.utils.sheet_to_json(wb.Sheets[nm],{header:1,raw:false,defval:''}));st.masterSrc=f.name+' › '+nm}catch(e){alert('Could not read the Master: '+e.message)}ev.target.value='';render()};
$('mreload').onclick=()=>{if(!loadParentMaster())alert('The dashboard has no Master loaded yet. Open "01 CRM Mapping Mismatch" once (it loads the live Master), or upload the Master here.');render()};
['fagency','fcity','fhead','fmonth','finv','fads','fmon'].forEach(id=>$(id).addEventListener('change',render));
loadParentMaster();render();
window.MavenWeekly={st,parseWeekly,matchProject,analyse};
})();
