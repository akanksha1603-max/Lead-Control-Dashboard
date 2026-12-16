/* Monthly invoice audit: Maven invoices (PDF) against Ads Manager screenshots (Amount spent totals). */
{
const $=id=>document.getElementById(id);
const C=window.CA;const {esc,inr,num,norm}=C;
const st={invoices:[],shots:[],busy:false,stop:false,files:[]};let upds=[];

/* ---------- tabs ---------- */
function route(){const m=location.hash==='#monthly';$('weekly').hidden=m;$('monthly').hidden=!m;
  $('tabW').setAttribute('aria-selected',String(!m));$('tabM').setAttribute('aria-selected',String(m))}
addEventListener('hashchange',route);route();

/* ---------- intake ---------- */
const drop=$('mdrop');
['dragenter','dragover'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.add('over')}));
['dragleave','drop'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.remove('over')}));
drop.addEventListener('drop',e=>add([...e.dataTransfer.files]));
$('mpick').addEventListener('change',e=>{add([...e.target.files]);e.target.value=''});
$('mpickLbl').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('mpick').click()}});
$('mstop').onclick=()=>{st.stop=true};
$('mclear').onclick=()=>{if(st.busy)return;st.invoices=[];st.shots=[];st.files=[];$('mshots').innerHTML='';$('mout').innerHTML='';$('mrev').hidden=true;$('mclear').hidden=true;$('mfiles').textContent='';say('');showEmpty()};
['fee','mtol'].forEach(id=>$(id).addEventListener('change',()=>{if(st.invoices.length||st.shots.length)render()}));
function say(t){const m=$('mmsg');m.textContent=t||'';m.hidden=!t}

async function add(files){
  if(st.busy)return;say('');
  const pdfs=[],imgs=[];
  try{for(const f of files){const n=f.name.toLowerCase();
    if(n.endsWith('.zip')){const z=await JSZip.loadAsync(f);const zn=f.name.replace(/\.zip$/i,'');
      for(const [p,e] of Object.entries(z.files)){if(e.dir||/(^|\/)(__macosx|\.)/i.test(p))continue;const b=p.toLowerCase(),parts=p.split('/'),base=parts.pop();
        const group=parts.length?parts[parts.length-1]:zn;
        if(b.endsWith('.pdf'))pdfs.push({name:base,buf:await e.async('arraybuffer')});
        else if(/\.(png|jpe?g|webp)$/.test(b)){const type=b.endsWith('png')?'image/png':b.endsWith('webp')?'image/webp':'image/jpeg';imgs.push({file:new File([await e.async('blob')],base,{type}),group,path:p,src:zn})}}}
    else if(n.endsWith('.pdf'))pdfs.push({name:f.name,buf:await f.arrayBuffer()});
    else if(/\.(png|jpe?g|webp)$/.test(n))imgs.push({file:f,group:(f.webkitRelativePath||'').split('/').slice(-2,-1)[0]||'Screenshots',path:f.name,src:'Loose screenshots'});}}
  catch(e){return say('Could not open one of the files. Check the zip is a normal .zip file.')}
  if(!pdfs.length&&!imgs.length)return say('No invoices (.pdf) or screenshots (.png/.jpg) found in what you dropped.');
  st.busy=true;$('mclear').hidden=false;
  for(const p of pdfs){try{const inv=await readPdf(p);st.invoices.push(...inv);st.files.push(p.name)}catch(e){say(`Could not read ${p.name}: ${e.message||e}`)}}
  imgs.sort((a,b)=>a.path.localeCompare(b.path,undefined,{numeric:true}));
  if(imgs.length)await readShots(imgs);
  st.busy=false;listFiles();render();
}
function listFiles(){$('mfiles').textContent=`${st.invoices.length} invoice${st.invoices.length===1?'':'s'} from ${st.files.length} PDF${st.files.length===1?'':'s'} · ${st.shots.length} screenshot${st.shots.length===1?'':'s'}`}

/* ---------- invoices ---------- */
async function readPdf({name,buf}){
  const lib=window.pdfjsLib;if(!lib)throw new Error('PDF reader did not load');
  lib.GlobalWorkerOptions.workerSrc=new URL('tess/pdf.worker.min.js',location.href).href;
  const doc=await lib.getDocument({data:new Uint8Array(buf)}).promise;const out=[];
  for(let p=1;p<=doc.numPages;p++){const tc=await (await doc.getPage(p)).getTextContent();
    const t=tc.items.map(i=>i.str.trim()).filter(Boolean).join(' | ');const inv=parseInvoice(t);if(inv){inv.file=name;inv.page=p;out.push(inv)}}
  if(!out.length)throw new Error('no Maven invoice found in it');
  return out;
}
const amt=s=>s==null?null:parseFloat(String(s).replace(/[₹,\s]/g,''));
function parseInvoice(t){
  const no=(t.match(/INV-[\w\/-]+/)||[])[0];const sub=amt((t.match(/Sub Total \| ([\d,]+\.\d{2})/)||[])[1]);
  if(!no||sub==null)return null;
  const it=t.match(/\| (Facebook Ads Spent|Agency Fees?|[A-Z][A-Za-z &]+?) \| (?:([^|]*?) \| )?\d{6} \|/);
  const label=it?it[1]:'';let project=it&&it[2]&&!/^\d/.test(it[2])?it[2].trim():'';
  const tax=[];for(const m of t.matchAll(/(IGST|CGST|SGST)\d* \((\d+(?:\.\d+)?)%\) \| ([\d,]+\.\d{2})/g))tax.push({k:m[1],pct:+m[2],v:amt(m[3])});
  const total=amt((t.match(/\| Total \| ₹?([\d,]+\.\d{2})/)||[])[1]);
  const paid=amt((t.match(/Payment Made \| \(-\) ([\d,]+\.\d{2})/)||[])[1])||0;
  const due=amt((t.match(/Balance Due \| ₹?([\d,]+\.\d{2})/)||[])[1]);
  const date=(t.match(/Invoice Date \| : (\d{2}\/\d{2}\/\d{4})/)||t.match(/: (\d{2}\/\d{2}\/\d{4})/)||[])[1]||'';
  const pos=((t.match(/Place Of Supply \| : ([^|]+)/)||[])[1]||'').trim();
  const bill=((t.match(/INVESTOXPERT ADVISORS PRIVATE LIMITED ([A-Z.\s]+?) \|/)||[])[1]||'').trim();
  const kind=/ads?\s*spen/i.test(label)?'spend':/agency|fee/i.test(label)?'fee':'other';
  return {no,date,label,project,kind,sub,tax,total,paid,due,pos,bill};
}

/* ---------- screenshots ---------- */
async function readShots(list){
  const box=$('mshots');const base=st.shots.length;
  const cards=list.map((o,i)=>{const d=document.createElement('div');d.className='shot';o.url=URL.createObjectURL(o.file);
    d.innerHTML=`<img alt="" src="${o.url}"><div><span>${esc(o.group)} · ${esc(o.file.name.replace(/\.[^.]+$/,''))}</span><span class="st-wait">Waiting</span></div>`;box.append(d);return d.querySelector('div span:last-child')});
  $('mstop').hidden=false;$('mpick').disabled=true;st.stop=false;
  const note=t=>{$('mout').innerHTML=`<div class="wrap"><p class="calm">${esc(t)}</p><div class="prog"><i id="mpg"></i></div></div>`};
  let w;try{w=await C.getOcr(note)}catch(e){$('mstop').hidden=true;$('mpick').disabled=false;return say('The text reader could not load. Reload the page and try again.')}
  for(let i=0;i<list.length&&!st.stop;i++){const o=list[i],s=cards[i];s.className='st-run';s.textContent='Reading';
    note(`Reading screenshot ${i+1} of ${list.length}: ${o.group} / ${o.file.name}`);const pg=$('mpg');if(pg)pg.style.width=(i/list.length*100)+'%';
    const shot={file:o.file.name,group:o.group,src:o.src,url:o.url,account:'',total:null,cands:[],from:null,to:null};
    try{const img=await createImageBitmap(o.file);const c=C.prep(img);const r=await w.recognize(c,{},{blocks:true,text:true});
      const lines=[];(r.data.blocks||[]).forEach(b=>(b.paragraphs||[]).forEach(p=>(p.lines||[]).forEach(l=>lines.push(l))));
      const p=await C.refineTotal(img,C.parseShot({words:lines.flatMap(l=>l.words||[]),lines,text:r.data.text},c.width),2.5);
      if(p.error&&p.total==null)throw new Error(p.error);
      Object.assign(shot,{account:p.account||'',total:p.total,cands:p.totalCands||[],from:p.from,to:p.to,guessed:p.guessed,estimated:p.estimated,rowsum:(p.rows||[]).reduce((a,r)=>a+Math.min(...r.cands),0)});
      s.className='st-ok';s.textContent='Read'}
    catch(e){shot.failed=String(e.message||e);s.className='st-bad';s.textContent='Type in'}
    st.shots.push(shot)}
  $('mstop').hidden=true;$('mpick').disabled=false;$('mshots').innerHTML='';
}

/* ---------- audit ---------- */
const tolPct=()=>Math.max(0,num($('mtol').value)??.05);
const feePct=()=>Math.max(0,num($('fee').value)??13);
function audit(){
  const inv=st.invoices.map((x,i)=>({...x,i,kindUsed:x.kind,note:''}));
  /* duplicate screenshots: same account and the same total */
  const seen=new Map();st.shots.forEach(s=>{s.dup=null;if(s.total==null)return;const k=s.src+'|'+s.total.toFixed(2);if(seen.has(k))s.dup=seen.get(k);else seen.set(k,s.file)});
  const shots=st.shots.filter(s=>!s.dup&&s.total!=null);
  /* a fee invoice that is fee% of another fee invoice of the same project is really ad spend */
  const fee=feePct()/100;
  inv.filter(a=>a.kind==='fee').forEach(a=>{const b=inv.find(b=>b!==a&&b.kind==='fee'&&norm(b.project)===norm(a.project)&&Math.abs(b.sub-a.sub*fee)<=Math.max(1,a.sub*fee*.01));
    if(b){a.kindUsed='spend';a.note='Labelled "Agency Fees", but the amount is the ad spend (the other fee invoice for this project is '+feePct()+'% of it).';a.mislabel=true}});
  const spend=inv.filter(x=>x.kindUsed==='spend').sort((a,b)=>b.sub-a.sub);
  /* groups: folders, or single screenshots when everything is in one folder and there are several spend invoices */
  const byFolder=new Map();shots.forEach(s=>{const k=s.src+'\u0000'+s.group;if(!byFolder.has(k))byFolder.set(k,[]);byFolder.get(k).push(s)});
  let groups=[...byFolder].map(([k,l])=>({name:l[0].group,src:l[0].src,shots:l,sum:+l.reduce((a,s)=>a+s.total,0).toFixed(2)}));
  const srcs=[...new Set(groups.map(g=>g.src))];
  if(groups.length===1&&spend.length>1&&shots.length<=16)groups=shots.map(s=>({name:s.group+' / '+s.file.replace(/\.[^.]+$/,''),src:s.src,shots:[s],sum:s.total}));
  const tolOf=v=>Math.max(2,v*tolPct()/100);
  /* exact cover: every spend invoice gets a set of groups adding up to it */
  const N=groups.length;let best=null;const t0=performance.now();
  (function go(k,used,assign,err){if(performance.now()-t0>1500)return;
    if(k===spend.length){if(!best||err<best.err)best={assign:[...assign],err,used};return}
    const I=spend[k],tol=tolOf(I.sub),free=[];for(let g=0;g<N;g++)if(!(used>>g&1))free.push(g);
    const opts=[];const F=free.length;if(F>18)return;
    for(let m=1;m<1<<F;m++){let s=0,mask=0,src=null,mix=false;for(let j=0;j<F;j++)if(m>>j&1){const g=groups[free[j]];if(src==null)src=g.src;else if(g.src!==src){mix=true;break}s+=g.sum;mask|=1<<free[j]}if(!mix&&Math.abs(s-I.sub)<=tol)opts.push({mask,d:Math.abs(s-I.sub)})}
    opts.sort((a,b)=>a.d-b.d);for(const o of opts.slice(0,6)){assign[k]=o.mask;go(k+1,used|o.mask,assign,err+o.d)}
    assign[k]=0;go(k+1,used,assign,err+I.sub)})(0,0,[],0);
  const rows=spend.map((I,k)=>{const mask=best?best.assign[k]:0;const gs=groups.filter((g,j)=>mask>>j&1);const sum=+gs.reduce((a,g)=>a+g.sum,0).toFixed(2);
    return {I,gs,sum,diff:gs.length?+(I.sub-sum).toFixed(2):null,ok:gs.length>0}});
  let usedMask=best?best.used:0;
  /* phase 2: a reading with two possible values (the ₹ sign is often read as a digit) may be what stops a match: try the alternatives */
  rows.filter(r=>!r.ok).forEach(r=>{const tol=1;const t1=performance.now();
    srcs.some(z=>{const G=groups.map((g,j)=>({g,j})).filter(o=>o.g.src===z&&!(usedMask>>o.j&1)).slice(0,8);
      const opts=G.map(({g})=>{const drop=v=>{const t=v.toFixed(2);return t.length>4&&/^\d\d/.test(t)?+t.slice(1):v};
        const base=g.shots.map(s=>s.total);const alts=g.shots.map(s=>s.checked||s.total==null?[]:[...new Set([...s.cands,...[s.total,...s.cands].map(drop)])].filter(v=>v!=null&&Math.abs(v-s.total)>.001));
        const mk=pick=>({sum:pick.reduce((a,v)=>a+(v||0),0),pick});const combos=[mk(base)];
        alts.forEach((A,i)=>A.forEach(v=>{const p=[...base];p[i]=v;combos.push(mk(p))}));
        alts.forEach((A,i)=>A.forEach(v=>alts.forEach((B,j)=>{if(j<=i)return;B.forEach(u=>{const p=[...base];p[i]=v;p[j]=u;combos.push(mk(p))})})));
        return combos.slice(0,400)});
      /* subset sum over groups, one reading-combination per group, exact to ₹1 */
      const T=Math.round(r.I.sub*100),TC=Math.round(tol*100);const layers=[new Map([[0,null]])];
      for(let i=0;i<G.length;i++){const prev=layers[i],next=new Map();prev.forEach((v,s)=>next.set(s,{s,o:null}));
        prev.forEach((v,s)=>opts[i].forEach(o=>{const t=s+Math.round(o.sum*100);if(t<=T+TC&&!next.has(t))next.set(t,{s,o})}));
        if(next.size>300000)break;layers.push(next)}
      let hit=null;const last=layers[layers.length-1];let end=null;for(const t of last.keys())if(Math.abs(t-T)<=TC&&t>0&&(end==null||Math.abs(t-T)<Math.abs(end-T)))end=t;
      if(end!=null){hit=[];let t=end;for(let i=layers.length-1;i>0;i--){const e=layers[i].get(t);hit[i-1]=e.o;t=e.s}}
      if(!hit)return false;
      hit.forEach((c,i)=>{if(!c)return;const g=G[i].g;g.shots.forEach((s,k)=>{if(s.total!==c.pick[k]){s.total=c.pick[k];s.auto=true}});g.sum=+c.pick.reduce((a,v)=>a+v,0).toFixed(2);usedMask|=1<<G[i].j});
      r.gs=hit.map((c,i)=>c?G[i].g:null).filter(Boolean);r.sum=+r.gs.reduce((a,g)=>a+g.sum,0).toFixed(2);r.diff=+(r.I.sub-r.sum).toFixed(2);r.ok=true;return true})});
  groups.forEach((g,j)=>{g.shots.forEach(s=>s.matched=!!(usedMask>>j&1))});
  const spare=groups.filter((g,j)=>!(usedMask>>j&1));
  rows.filter(r=>!r.ok).forEach(r=>{const c=srcs.map(z=>{const gs=spare.filter(g=>g.src===z);return {z,gs,sum:+gs.reduce((a,g)=>a+g.sum,0).toFixed(2)}}).filter(o=>o.gs.length).sort((a,b)=>Math.abs(a.sum-r.I.sub)-Math.abs(b.sum-r.I.sub))[0];
    if(c&&rows.filter(x=>!x.ok).length===1){r.near=c;r.gs=c.gs;r.sum=c.sum;r.diff=+(r.I.sub-c.sum).toFixed(2);c.gs.forEach(g=>g.near=true)}});
  const invSpend=+spend.reduce((a,x)=>a+x.sub,0).toFixed(2), ssTotal=+groups.reduce((a,g)=>a+g.sum,0).toFixed(2);
  /* agency fee pairs */
  const fees=inv.filter(x=>x.kindUsed==='fee').map(F=>{let base=spend.find(S=>F.project&&norm(S.project)===norm(F.project));
    if(!base)base=[...spend].sort((a,b)=>Math.abs(F.sub-a.sub*fee)-Math.abs(F.sub-b.sub*fee))[0];
    const exp=base?+(base.sub*fee).toFixed(2):null;return {F,base,exp,rate:base?F.sub/base.sub*100:null,diff:exp==null?null:+(F.sub-exp).toFixed(2)}});
  /* per-invoice tax and total */
  const taxes=inv.map(x=>{const tsum=x.tax.reduce((a,t)=>a+t.v,0),tpct=x.tax.reduce((a,t)=>a+t.pct,0);
    const expTax=x.tax.map(t=>+(x.sub*t.pct/100).toFixed(2));const taxOk=x.tax.length>0&&x.tax.every((t,j)=>Math.abs(t.v-expTax[j])<=.02)&&Math.abs(tpct-18)<.01;
    const totOk=x.total!=null&&Math.abs(x.sub+tsum-x.total)<=.02;return {x,tsum,tpct,taxOk,totOk}});
  const dupShots=st.shots.filter(s=>s.dup),blank=st.shots.filter(s=>s.total==null);
  return {inv,spend,rows,groups,spare,invSpend,ssTotal,fees,taxes,dupShots,blank,shots};
}

/* ---------- render ---------- */
function showEmpty(){$('mout').innerHTML=`<div class="wrap"><p class="calm">Results appear here once invoices and screenshots are added. Each invoice page is read on its own, so one PDF with several invoices is fine.</p></div>`}
function render(){
  if(!st.invoices.length&&!st.shots.length)return showEmpty();
  const a=audit();const tp=tolPct();
  const gap=+(a.invSpend-a.ssTotal).toFixed(2), within=a.shots.length>0&&Math.abs(gap)<=Math.max(2,a.ssTotal*tp/100);
  const badRows=a.rows.filter(r=>!r.ok).length, badFees=a.fees.filter(f=>f.diff==null||Math.abs(f.diff)>Math.max(1,f.exp*.001)).length;
  const badTax=a.taxes.filter(t=>!t.taxOk||!t.totOk).length, mis=a.inv.filter(x=>x.mislabel).length;
  const problems=(within?0:1)+badRows+badFees+badTax+mis+(a.blank.length?1:0)+(a.spare.some(g=>!g.near)?1:0);
  const ok=problems===0&&a.spend.length>0;
  const tick=b=>b?'<span class="tk ok">✓</span>':'<span class="tk bad">✕</span>';
  const head=!a.spend.length?'Add the ad-spend invoices':!a.shots.length?'Add the screenshots':ok?'The invoices match the screenshots':`${problems} ${problems===1?'thing':'things'} to check`;
  const sub=!a.spend.length||!a.shots.length?'':within?`Ad-spend invoices are ${inr(Math.abs(gap))} ${gap>=0?'above':'below'} the screenshots, within ${tp}%.`:`Ad-spend invoices are ${inr(Math.abs(gap))} ${gap>=0?'more':'less'} than the screenshots' Amount spent.`;
  const invRows=a.rows.map(r=>`<tr class="${r.ok?'':'flag'}"><td>${esc(r.I.no)}${r.I.mislabel?' <span class="pill red">labelled Agency Fees</span>':''}</td><td>${esc(r.I.project||(r.near?r.near.z:'')||r.I.bill||'—')}</td><td class="n">${inr(r.I.sub)}</td>
    <td>${r.gs.length?(r.near?'<span class="miss">Doesn\'t add up. Closest: </span>':'')+r.gs.map(g=>`<details class="fold"><summary>${esc(g.name)} <span class="note">${inr(g.sum)} · ${g.shots.length} screenshot${g.shots.length===1?'':'s'}</span></summary>${g.shots.map(s=>`<div class="note">${esc(s.file.replace(/\.[^.]+$/,''))}: ${inr(s.total)}${s.auto&&!s.checked?' <span class="pill">picked to match</span>':''}${s.checked?' <span class="pill">typed</span>':''}</div>`).join('')}</details>`).join(''):'<span class="miss">No set of screenshots adds up to this</span>'}</td><td class="n">${r.gs.length?inr(r.sum):'—'}</td><td class="n">${r.gs.length?tick(r.ok)+' '+inr(r.diff,true):''}</td></tr>`).join('');
  const spareRows=a.spare.filter(g=>!g.near).map(g=>`<li class="${within?'calmi':'issue'}"><b>${esc(g.name)}: ${inr(g.sum)}</b><span class="note">${g.shots.length} screenshot${g.shots.length===1?'':'s'} not matched to an ad-spend invoice</span></li>`).join('');
  const feeRows=a.fees.map(f=>{const bad=f.diff==null||Math.abs(f.diff)>Math.max(1,f.exp*.001);return `<tr class="${bad?'flag':''}"><td>${esc(f.F.no)}</td><td>${esc(f.F.project||'—')}</td><td class="n">${f.base?inr(f.base.sub):'—'}</td><td class="n">${inr(f.F.sub)}</td><td class="n">${f.rate==null?'—':f.rate.toFixed(2)+'%'}</td><td class="n">${f.exp==null?'—':inr(f.exp)}</td><td class="n">${tick(!bad)} ${f.diff==null?'no base':inr(f.diff,true)}</td></tr>`}).join('');
  const taxRows=a.taxes.map(t=>`<tr class="${t.taxOk&&t.totOk?'':'flag'}"><td>${esc(t.x.no)}</td><td>${esc(t.x.kindUsed==='spend'?'Ad spend':t.x.kindUsed==='fee'?'Agency fee':t.x.label)}${t.x.project?' · '+esc(t.x.project):''}</td><td class="n">${inr(t.x.sub)}</td><td class="n">${esc(t.x.tax.map(z=>z.k+' '+z.pct+'%').join(' + ')||'—')}</td><td class="n">${inr(t.tsum)}</td><td class="n">${inr(t.x.total)}</td><td class="n">${tick(t.taxOk&&t.totOk)}</td><td class="n">${t.x.due>0?`<span class="pill red">${inr(t.x.due)} due</span>`:'<span class="pill grn">Paid</span>'}</td></tr>`).join('');
  const notes=[...a.rows.filter(r=>!r.ok&&r.near).map(r=>`<li class="issue"><b>${esc(r.I.no)} is ${inr(Math.abs(r.diff))} ${r.diff>0?'more':'less'} than the ${esc(r.near.z)} screenshots</b><span class="note">${r.diff>0?'A screenshot for one of the ad accounts may be missing, or the invoice covers spend that is not in these screenshots.':'Some screenshots may belong to another invoice or month.'}</span></li>`),...a.inv.filter(x=>x.mislabel).map(x=>`<li class="issue"><b>${esc(x.no)} · ${esc(x.project)}</b><span class="note">${esc(x.note)}</span></li>`),
    ...a.dupShots.map(s=>`<li class="calmi"><b>Duplicate screenshot left out: ${esc(s.group)} / ${esc(s.file)}</b><span class="note">Same account and Amount spent as ${esc(s.dup)}</span></li>`),
    ...a.blank.map(s=>`<li class="issue"><b>No Amount spent total read: ${esc(s.group)} / ${esc(s.file)}</b><span class="note">Type it in below.</span></li>`)].join('');
  const totFee=a.fees.reduce((x,f)=>x+f.F.sub,0),grand=a.inv.reduce((x,i)=>x+(i.total||0),0),dueAll=a.inv.reduce((x,i)=>x+(i.due||0),0);
  $('mout').innerHTML=`<div class="wrap">
  <div class="vgrid"><div>
    <span class="tag ${ok?'ok':'bad'}">${ok?'Invoices are correct':'Needs checking'}</span>
    <p class="head">${esc(head)}</p>
    ${a.spend.length&&a.shots.length?`<div class="key"><b>${inr(gap,true)}</b><span>ad-spend invoices minus screenshots</span></div><p class="calm" style="margin-top:12px">${esc(sub)}</p>`:''}
  </div><div>
    <h2>Things to look at</h2>${notes?`<ul class="list">${notes}</ul>`:'<p class="calm">Nothing to flag.</p>'}
  </div></div>
  <div class="figs" style="margin-top:28px"><div><b>${inr(a.invSpend)}</b><span>Ad spend invoiced (before GST)</span></div><div><b>${inr(a.ssTotal)}</b><span>Screenshots amount spent</span></div><div><b>${inr(totFee)}</b><span>Agency fees</span></div><div><b>${inr(grand)}</b><span>All invoices incl. GST</span></div>${dueAll>0?`<div><b>${inr(dueAll)}</b><span>Balance still due</span></div>`:''}</div>
  <h2 style="margin-top:36px">Ad-spend invoices (before GST) vs screenshots</h2>
  <div class="scroll"><table class="tot"><thead><tr><th>Invoice</th><th>Project</th><th class="n">Invoiced</th><th>Screenshot folders that add up to it</th><th class="n">Screens total</th><th class="n">Diff</th></tr></thead><tbody>${invRows||'<tr><td colspan="6" class="calm">No ad-spend invoices yet.</td></tr>'}</tbody>
  <tfoot><tr><th colspan="2">All ad-spend invoices</th><td class="n"><b>${inr(a.invSpend)}</b></td><th>All screenshots</th><td class="n"><b>${inr(a.ssTotal)}</b></td><td class="n">${a.shots.length&&a.spend.length?tick(within)+' '+inr(gap,true):''}</td></tr></tfoot></table></div>
  <p class="note" style="margin-top:8px">Screenshots are grouped by their folder in the zip, and each invoice is matched to the folders whose Amount spent totals add up to it, to the rupee. Names on the invoice are not needed.</p>
  ${spareRows?`<div class="grp"><h3>Screenshots not in any invoice</h3><ul class="list">${spareRows}</ul></div>`:''}
  <h2 style="margin-top:36px">Agency fee (${feePct()}% of ad spend)</h2>${feeRows?`<div class="scroll"><table><thead><tr><th>Invoice</th><th>Project</th><th class="n">Ad spend</th><th class="n">Fee</th><th class="n">Rate</th><th class="n">Expected</th><th class="n">Diff</th></tr></thead><tbody>${feeRows}</tbody></table></div>`:'<p class="calm">No agency-fee invoices yet.</p>'}
  <h2 style="margin-top:36px">GST and totals, invoice by invoice</h2>
  <div class="scroll"><table><thead><tr><th>Invoice</th><th>Type</th><th class="n">Amount</th><th class="n">GST</th><th class="n">GST amount</th><th class="n">Total</th><th class="n">Adds up</th><th class="n">Status</th></tr></thead><tbody>${taxRows||'<tr><td colspan="8" class="calm">No invoices yet.</td></tr>'}</tbody></table></div>
  </div>`;
  renderReview();
}
function renderReview(){
  const el=$('mrev');if(!st.shots.length){el.hidden=true;return}el.hidden=false;
  upds=[];const gk=s=>s.src+' / '+s.group;const groups=[...new Set(st.shots.map(gk))];
  el.innerHTML=`<div class="wrap"><h2>What was read from each screenshot</h2><p class="calm" style="margin-bottom:6px">Check each Amount spent against its image and fix anything misread; the audit updates as you type. Click an image to enlarge it.</p>${groups.map((g,i)=>`<div class="grp"><h3>${esc(g)}</h3><div class="review" data-i="${i}"></div></div>`).join('')}</div>`;
  st.shots.forEach(s=>{const box=el.querySelector(`.review[data-i="${groups.indexOf(gk(s))}"]`);const d=document.createElement('div');d.className='rc';
    const warn=()=>s.total==null?'Amount spent total not found. Type it from the image.':s.dup?`Duplicate of ${s.dup}; left out.`:s.estimated&&!s.checked&&!s.matched?'Hidden in the screenshot, so estimated from leads × cost per lead. Type the exact amount.':!s.matched&&!s.checked?'Not part of a matching invoice. Check this total against the image.':s.auto&&!s.checked?'Read two ways; the value that matches the invoice was used.':'';
    d.innerHTML=`<img alt="Screenshot ${esc(s.file)}" src="${s.url}"><div class="f"><label>Account<input type="text" data-k="account" value="${esc(s.account)}"></label><label>Amount spent ₹<input type="number" step="0.01" inputmode="decimal" data-k="total" value="${s.total??''}"></label><span class="w"></span><span class="note">${esc(s.file)}</span></div>`;
    const upd=()=>{const inp=d.querySelector('[data-k=total]');if(document.activeElement!==inp)inp.value=s.total??'';const w=warn();d.querySelector('.w').textContent=w;d.classList.toggle('warn',!!w&&!s.dup)};
    d.querySelector('img').onclick=()=>d.classList.toggle('big');
    d.querySelectorAll('input').forEach(inp=>inp.addEventListener('input',()=>{const k=inp.dataset.k;s[k]=k==='account'?inp.value:(inp.value===''?null:num(inp.value));if(k==='total'){s.cands=[s.total];s.checked=true}
      upd();clearTimeout(renderReview.t);renderReview.t=setTimeout(()=>{const y=scrollY;renderMain();upds.forEach(f=>f());scrollTo(0,y)},350)}));
    upd();upds.push(upd);box.append(d)});
}
let renderReviewOff=false;
function renderMain(){renderReviewOff=true;try{render()}finally{renderReviewOff=false}}
const _rr=renderReview;
renderReview=function(){if(!renderReviewOff)_rr()};
showEmpty();
}
