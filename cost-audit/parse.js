/* Reads one Ads Manager screenshot from Tesseract word boxes. Shared by the page and the test. */
function amountCands(t){
  t=String(t).replace(/[Oo]/g,'0').replace(/[^\d.,]+$/,'').replace(/[^\d.,]/g,'#').replace(/^#+/,'#').replace(/,(\d{2})$/,'.$1');
  if(/\.\d$/.test(t))t+='0';
  if(!/\.\d{2}$/.test(t)&&/,\d{5}$/.test(t))t=t.slice(0,-2)+'.'+t.slice(-2);
  const m=t.match(/([\d#][\d,#]*\.\d{2})$/);if(!m)return [];
  let s=m[1];const out=[];
  const ok=x=>/^\d{1,3}(,\d{3})*\.\d{2}$/.test(x)||/^\d{4,}\.\d{2}$/.test(x)&&!x.includes(',')&&x.length<=9;
  const v=x=>parseFloat(x.replace(/,/g,''));
  if(s[0]==='#'){s=s.slice(1);if(ok(s))out.push(v(s));return out}
  if(ok(s))out.push(v(s));
  const d=s.slice(1);if(ok(d))out.push(v(d));
  return [...new Set(out)];
}
function intOf(t){const s=String(t).replace(/[,.]/g,'');return /^\d+$/.test(s)?parseInt(s,10):null}
function parseShot(data,W){
  const k=W/1920;
  const words=data.words.map(w=>({t:w.text.trim(),x0:w.bbox.x0,x1:w.bbox.x1,y0:w.bbox.y0,y1:w.bbox.y1})).filter(w=>w.t);
  words.forEach(w=>{w.cy=(w.y0+w.y1)/2;w.cx=(w.x0+w.x1)/2});
  const text=data.text||'';
  const H=Math.max(...words.map(w=>w.y1),1);
  // summary row: "Results from N ads"; the labels under it ("Leads (Form)", "Per lead (form)", "Total Spent") mark each column's right edge
  const rf=words.filter(w=>/^Results$/.test(w.t)&&words.some(f=>/^from$/i.test(f.t)&&Math.abs(f.cy-w.cy)<8*k&&f.x0>w.x1&&f.x0-w.x1<40*k)).sort((a,b)=>b.cy-a.cy)[0];
  if(!rf)return {error:'Could not find the summary row ("Results from … ads") at the bottom'};
  const sumY=rf.cy;
  const lab=words.filter(w=>w.cy>sumY+10*k&&w.cy<sumY+40*k);
  let cellHint=null;
  let spentLab=lab.find(w=>/Spent$/i.test(w.t)&&(/^Total/i.test(w.t)||lab.some(p=>/^Tota/i.test(p.t)&&p.x0<=w.x0)));
  if(!spentLab){/* fallback: the largest amount on the summary row is the total spent */
    const hd=words.filter(w=>/^Amount$/i.test(w.t)&&w.cy<sumY).sort((a,b)=>b.cy-a.cy)[0];
    const row=words.filter(w=>Math.abs(w.cy-sumY)<12*k&&w.x0>rf.x1&&amountCands(w.t).some(v=>v>0));
    const am=hd?row.filter(w=>w.x1>hd.x0-20*k&&w.x0<hd.x1+160*k).sort((a,b)=>Math.abs(a.x1-hd.x1-60*k)-Math.abs(b.x1-hd.x1-60*k))[0]:row.sort((a,b)=>Math.max(...amountCands(b.t))-Math.max(...amountCands(a.t)))[0];
    if(am)spentLab=am;
    else if(hd)cellHint={x0:hd.x0-30*k,x1:hd.x0+230*k};}
  const cell=spentLab?{x0:spentLab.x1-260*k,x1:spentLab.x1+14*k,y0:sumY-17*k,y1:sumY+11*k}:cellHint?{...cellHint,y0:sumY-17*k,y1:sumY+11*k}:null;
  const guessed=!lab.some(w=>/Spent$/i.test(w.t));
  const resLab=lab.find(w=>/^\(?Form\)?$/.test(w.t)&&lab.some(p=>/^Leads?$/.test(p.t)&&p.x1<w.x0&&w.x0-p.x1<30*k));
  const cprLab=lab.find(w=>/^\(?form\)?$/.test(w.t)&&lab.some(p=>/^lead$/.test(p.t)&&p.x1<w.x0&&w.x0-p.x1<30*k));
  const at=(w,lb,tol=28)=>lb&&Math.abs(w.x1-lb.x1)<tol*k;
  const camp=words.find(w=>/^Campaigns$/.test(w.t)&&w.cy<sumY);
  const top=camp?camp.cy+140*k:H*0.3;
  const sumRow=w=>Math.abs(w.cy-sumY)<12*k;
  let totalCands=[],totalRes=null,totalCpr=[];
  words.forEach(w=>{if(!sumRow(w))return;if(at(w,spentLab))totalCands=amountCands(w.t);if(at(w,resLab)&&intOf(w.t)!=null)totalRes=intOf(w.t);if(at(w,cprLab))totalCpr=amountCands(w.t)});
  const rows=[];
  words.forEach(w=>{if(w.cy<top||w.cy>sumY-14*k)return;if(!at(w,spentLab))return;const c=amountCands(w.t);if(!c.length)return;
    const same=x=>Math.abs(x.cy-w.cy)<12*k;
    const r=words.find(x=>same(x)&&at(x,resLab));const cp=words.find(x=>same(x)&&at(x,cprLab));
    const line=(data.lines||[]).find(l=>w.cy>=l.bbox.y0-4&&w.cy<=l.bbox.y1+4);
    const m=line&&line.text.match(/[A-Z8]\s?-?\s?\d{3}\s.*?(?=\s+\S*-day|\s+\S*click|\.\.|…|\s[@~©®]|\s(?:Active|Learning|Campaign off|Ongoing)\b|$)/);
    rows.push({name:m?m[0].replace(/^8/,'B').trim():'',cands:c,results:r?intOf(r.t):null,cpr:cp?amountCands(cp.t):[],y:w.cy});
  });
  const acc=(()=>{const ad=words.find(w=>/^Ads$/.test(w.t)&&w.cy<H*0.3&&w.x0<W*0.1);const op=words.find(w=>/^Opportunity$/i.test(w.t)&&w.cy<H*0.3);
    const ref=ad||op;if(!ref)return '';
    const ws=words.filter(w=>Math.abs(w.cy-ref.cy)<14*k&&(!ad||w.x0>ad.x1)&&(!op||w.x1<op.x0)).sort((a,b)=>a.x0-b.x0);
    let s=ws.map(w=>w.t).join(' ');const i=s.indexOf('(');if(i>=0)s=s.slice(0,i);
    s=s.replace(/^.*\bCampaigns?\b/,'');
    const tk=s.split(/\s+/);while(tk.length&&!(/^[A-Z]/.test(tk[0])&&/[A-Za-z]{2,}/.test(tk[0])||/^\d{6,}$/.test(tk[0]))&&tk.length>1)tk.shift();while(tk.length&&!(/[A-Za-z]{3,}/.test(tk[0])||/^\d{6,}$/.test(tk[0])||/^[A-Z]{2}$/.test(tk[0])&&/^[A-Z]{2,}/.test(tk[1]||'')))tk.shift();
    s=tk.filter(x=>x.length>=3||/^\d+$/.test(x)||/^[A-Z]{2}$/.test(x)).join(' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9)]+$/g,'').trim();
    return s})();
  const dm=text.replace(/\b0ct/g,'Oct').replace(/(\d)(Oct|Nov|Dec|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep)/g,'$1 $2').match(/(\d{1,2})\s*([A-Z][a-z]{2})\s*(\d{4})\s*[-–—]\s*(\d{1,2})\s*([A-Z][a-z]{2})\s*(\d{4})/);
  const mon={Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12};
  const iso=(d,m,y)=>mon[m]?`${y}-${String(mon[m]).padStart(2,'0')}-${String(d).padStart(2,'0')}`:null;
  const nAds=(text.match(/Results from (\d+) ads?/i)||[])[1];
  // choose the total: smallest candidate that is at least the sum of the smallest row readings
  const minRows=rows.reduce((a,r)=>a+Math.min(...r.cands),0);
  let total=null;const tc=[...totalCands].sort((a,b)=>a-b);
  const byCpr=totalRes>0&&totalCpr.length?tc.filter(c=>totalCpr.some(p=>Math.abs(c-totalRes*p)<=Math.max(2,c*.003))):[];
  total=byCpr.length===1?byCpr[0]:(tc.find(c=>c>=minRows-1)??tc[tc.length-1]??null);
  let estimated=false;
  if(total==null&&totalRes>0&&totalCpr.some(x=>x>0)){total=+(totalRes*Math.min(...totalCpr.filter(x=>x>0))).toFixed(2);estimated=true}
  if(total==null&&!rows.length)return {error:'Could not find the Amount spent total',cell};
  if(totalRes==null&&total&&totalCpr.length){const c=Math.min(...totalCpr.filter(x=>x>0));if(isFinite(c))totalRes=Math.round(total/c)}
  rows.forEach(r=>{if(r.results==null&&r.cpr.length){const c=r.cpr.filter(x=>x>0);if(c.length){const sp=Math.min(...r.cands);const g=Math.round(sp/Math.min(...c));r.results=isFinite(g)?g:null}}});
  return {cell,guessed:guessed||estimated,estimated,account:acc,from:dm?iso(dm[1],dm[2],dm[3]):null,to:dm?iso(dm[4],dm[5],dm[6]):null,total,totalCands,totalResults:totalRes,totalCpr,ads:nAds?+nAds:null,
    rows:rows.filter(r=>r.cands.some(c=>c>0)).map(r=>({name:r.name,results:r.results,cands:r.cands,cpr:r.cpr}))};
}
if(typeof module!=='undefined')module.exports={parseShot,amountCands};
