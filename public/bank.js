/* Reviewed bank payments remain separate from payroll, approvals and task costs. */
(()=>{
'use strict';
const choices={
 payroll:['Payroll','Цалин','#5ceaff'],rent:['Rent','Түрээс','#b495ff'],utilities:['Utilities','Ашиглалт','#61ecc6'],
 tax:['Taxes & insurance','Татвар, даатгал','#fbb66e'],supplies:['Supplies & equipment','Бараа, тоног төхөөрөмж','#96adff'],
 travel:['Travel','Томилолт','#ff85c4'],training:['Training','Сургалт','#99e773'],marketing:['Marketing','Маркетинг','#fb979d'],
 meals:['Meals','Хоол','#efcb57'],transport:['Transport','Тээвэр','#5bc6fc'],fees:['Bank fees','Банкны шимтгэл','#c6bdfa'],other:['Other','Бусад','#92a8c1']
};
const cat=(key,t)=>t(...(choices[key]||choices.other));
const tint=k=>(choices[k]||choices.other)[2];
const opts=(t,k)=>Object.keys(choices).map(x=>`<option value="${x}" ${x===k?'selected':''}>${cat(x,t)}</option>`).join('');
const total=rows=>rows.reduce((v,r)=>v+r.amount,0);
const prior=p=>String(+p.slice(5)===1?Number(p.slice(0,4))-1:p.slice(0,4))+'-'+String((+p.slice(5)+10)%12+1).padStart(2,'0');
const inMonth=(rows,p)=>rows.filter(r=>!r.void&&r.date.startsWith(p));
const monthOK=p=>/^[1-9]\d{3}-(0[1-9]|1[012])$/.test(p);
const kinds=t=>({sheet:t('Statement','Хуулга'),slip:t('Slip','Баримт'),text:t('Pasted text','Текст'),manual:t('Manual','Гараар')});
const dictionary=t=>({
 name:t('Bank expenses','Банкны зарлага'),when:t('Date','Огноо'),payee:t('Payee','Хүлээн авагч'),amount:t('Amount · MNT','Дүн · ₮'),
 category:t('Category','Ангилал'),company:t('Company','Компани'),detail:t('Description','Гүйлгээний утга'),ref:t('Bank reference','Гүйлгээний дугаар'),
 previous:t('Previous month','Өмнөх сар'),all:t('All categories','Бүх ангилал'),add:t('Upload slips','Баримт оруулах'),save:t('Save changes','Хадгалах'),
 manual:t('Enter manually','Гараар оруулах'),empty:t('No confirmed expenses','Баталсан зарлага алга'),map:t('Expense map','Зардлын зураглал'),
 leave:t('Discard unsaved expenses?','Хадгалаагүй зарлагыг орхих уу?')
});
CEO.bankModel=(s,t,p)=>{
 const all=s.bank?.items||[],rows=inMonth(all,p).sort((a,b)=>b.date.localeCompare(a.date));
 const previous=inMonth(all,prior(p));
 const groups=Object.keys(choices).map(k=>{
    const items=rows.filter(x=>x.category===k);
    return {key:k,name:cat(k,t),color:tint(k),items,total:total(items),old:total(previous.filter(x=>x.category===k))};
 }).filter(g=>g.items.length||g.old).sort((a,b)=>b.total-a.total||b.old-a.old);
 return {rows,groups,total:total(rows),old:total(previous),period:p,prior:prior(p)};
};
function expenseInputs(ctx,r){
 const {esc:e,t}=ctx,l=dictionary(t);
 const field=(k,label,type='text',more='')=>`<label>${label}<input type="${type}" name="${k}" value="${e(r[k]||'')}" ${more}></label>`;
 return `<div class="bk-fields">
    ${field('date',l.when,'date','required')}${field('amount',l.amount,'number','min="1" step="1" max="9007199254740991" required')}
    <label>${l.category}<select name="category">${opts(t,r.category||'other')}</select></label>
    ${field('payee',l.payee,'text','maxlength="240"')}${field('detail',l.detail,'text','maxlength="500"')}
    ${field('reference',l.ref,'text','maxlength="120"')}${field('company',l.company,'text','maxlength="240"')}
   </div>`;
}
CEO.expenseDetail=(ctx,row,editable=false)=>{
 const {modal,close,esc:e,t,date,money,api,refresh,toast,go}=ctx,l=dictionary(t);
 const details=[[l.when,date(row.date)],[l.category,cat(row.category,t)],[l.company,row.company],[l.payee,row.payee],[l.detail,row.detail],
   [l.ref,row.reference],[t('Source','Эх үүсвэр'),kinds(t)[row.kind]],[t('Void reason','Цуцалсан шалтгаан'),row.void]];
 const box=modal(l.name,`<section class="stack bk-detail"><h2>${money(row.amount)}</h2><dl>${details.filter(([,v])=>v).map(([k,v])=>`<div><dt>${k}</dt><dd>${e(v)}</dd></div>`).join('')}</dl>
   ${row.void?'':`<div class="actions">${editable?`<button data-edit>${t('Edit expense','Зардал засах')}</button><button data-void class="ghost bad">${t('Void expense','Зарлага цуцлах')}</button>`:`<button data-bank>${t('Open in Finance','Санхүү хэсэгт нээх')}</button>`}</div>`}
 </section>`);
 const q=sel=>box.querySelector(sel);
 if(row.void)return;
 if(!editable){q('[data-bank]').onclick=()=>go('bank',row.id);return}
 const editor=cancel=>{
   const title=cancel?t('Void expense','Зарлага цуцлах'):t('Edit expense','Зардал засах');
   const form=modal(title,`<form class="stack">${cancel?`<p>${money(row.amount)} · ${e(row.payee||row.detail)}</p>
      <label>${t('Reason for excluding this expense','Зардал хасах шалтгаан')}<input name="reason" maxlength="240" required></label>`:expenseInputs(ctx,row)}
      <button class="primary" type="submit">${cancel?title:l.save}</button></form>`).querySelector('form');
   form.onsubmit=async ev=>{
     ev.preventDefault();const values=Object.fromEntries(new FormData(form));
     const b=form.querySelector('button');b.disabled=true;
     try{
       await api({action:cancel?'bank.void':'bank.edit',id:row.id,rev:row.rev,confirmed:true,
         ...(cancel?values:{row:{...values,direction:'out',amount:Number(values.amount)}})});
       close();go('bank',cancel?row.date.slice(0,7):values.date.slice(0,7));
     }catch(err){toast(err.message);b.disabled=false}
   };
 };
 q('[data-edit]').onclick=()=>editor(false);q('[data-void]').onclick=()=>editor(true);
};
let saved={};
CEO.pages.bank=ctx=>{
 const {root,s,id,esc:e,t,today,date,money,icon,csv,api,toast,go}=ctx;
 if(!s.user.admin||s.manager)return;
 const l=dictionary(t),all=s.bank.items;
 if(saved.user!==s.user.id)saved={user:s.user.id,month:today.slice(0,7)};
 const requested=all.find(x=>x.id===id);
 if(requested)saved.month=requested.date.slice(0,7);
 else if(monthOK(id))saved.month=id;
 else if(id&&monthOK(id.slice(0,7))&&choices[id.slice(8)])saved.month=id.slice(0,7);
 const q=sel=>root.querySelector(sel);
 let filter=id&&choices[id.slice(8)]?id.slice(8):'',query='',company='',voids=false,page=0,busy=false,drafts=[],sources=[],issues=[];
 const pageSize=25;
 const prompt=t('Choose JPG, PNG or PDF slips up to 3 MB each (first 4 PDF pages), or a CSV, TSV or XLSX statement up to 2 MB.','JPG, PNG, PDF баримт тус бүр 3 МБ хүртэл (PDF-н эхний 4 хуудас), CSV, TSV эсвэл XLSX хуулга 2 МБ хүртэл байна.');
 const review=t('Check each outgoing payment before confirming. Only checked expenses are saved. Originals are not kept.','Зарлагын мөр бүрийг нягтална уу. Зөвхөн тэмдэглэсэн зардлыг хадгална. Эх файлыг хадгалахгүй.');
 function main(){
   const m=CEO.bankModel(s,t,saved.month);
   const companies=[...new Set(all.map(r=>r.company).filter(Boolean))].sort();
   const gap=m.total-m.old;
   root.innerHTML=`<div class="bk stack"><div class="row"><h1>${l.name}</h1><div class="actions">
     <button data-map>${icon('map')}${l.map}</button><button data-csv>${icon('download')}CSV</button></div></div>
     <section class="panel bk-import"><div><h2>${t('Import bank payments','Банкны гүйлгээ оруулах')}</h2><p>${prompt}</p>
     <p>${t('Review suggested categories locally. These records never change payroll or budget totals.','Ангиллыг шалгаж хадгална. Цалин болон төсвийн дүнд давхар нэмэгдэхгүй.')}</p></div>
     <div class="actions"><input type="file" id="bk-files" hidden multiple accept=".csv,.tsv,.xlsx,.jpg,.jpeg,.png,.pdf,.txt">
     <button class="primary" data-upload>${icon('budgetimport')}${l.add}</button><button data-paste>${t('Paste text','Текст оруулах')}</button>
     <button data-manual>${l.manual}</button><button class="small ghost" data-template>${icon('download')}${t('CSV template','CSV загвар')}</button></div><div class="bk-paste stack" hidden>
       <label>${t('Payment text','Гүйлгээний текст')}<textarea maxlength="80000" rows="4" placeholder="${t('Paste the date, payee, amount and transaction details','Огноо, хүлээн авагч, дүн болон гүйлгээний утга')}"></textarea></label>
       <div><button data-read>${t('Review text','Текст шалгах')}</button></div></div>
       <div data-progress role="status" hidden></div></section>
     <div class="row"><div class="actions"><input type="month" data-period min="1000-01" max="9999-12" aria-label="${t('Month','Сар')}" value="${m.period}">
     <button class="small" data-now>${t('This month','Энэ сар')}</button></div><small>${t('Confirmed outgoing bank payments only','Батлагдсан банкны зарлага')}</small></div>
     <section class="panel bk-analysis">
       <div><small>${t('Total expenses','Нийт зардал')} · ${m.period}</small><h2 data-bank-total>${money(m.total)}</h2>
       <p>${m.rows.length} ${t('payments','гүйлгээ')}</p>
       <div class="bk-meter">${m.groups.filter(g=>g.total).map(g=>`<span style="width:${100*g.total/m.total}%;background:${g.color}"></span>`).join('')}</div>
       <small>${l.previous} · ${m.prior}</small><b>${money(m.old)}</b>
       <small>${t('Change','Өөрчлөлт')}　${gap>0?'+':''}${money(gap)}</small></div>
       <div class="bk-groups">${m.groups.map(g=>`<button data-category="${g.key}" aria-pressed="false" style="--swatch:${g.color}">
         <i></i><span>${g.name}<small>${g.items.length} · ${m.total?Math.round(100*g.total/m.total):0}%</small></span><b>${money(g.total)}<small>${m.prior} · ${money(g.old)}</small></b></button>`).join('')||
       `<p class="muted">${t('Upload a slip to see spending by category.','Баримт оруулж зардлаа ангиллаар харна уу.')}</p>`}</div></section>
     <section class="panel stack"><div class="row"><h2>${t('Expense list','Зардлын жагсаалт')} <small data-count></small></h2>
       <label class="bk-check"><input type="checkbox" data-voids>${t('Show voided','Цуцалсныг харах')}</label></div>
       <div class="bk-filter"><input type="search" data-search placeholder="${t('Search payee, details or reference','Хүлээн авагч, утга эсвэл дугаар хайх')}" aria-label="${t('Search','Хайх')}">
        <select data-kind aria-label="${l.category}"><option value="">${l.all}</option>${opts(t,'')}</select>
        <select data-company aria-label="${l.company}"><option value="">${t('All companies','Бүх компани')}</option>${companies.map(c=>`<option>${e(c)}</option>`).join('')}</select></div>
       <div data-list></div><div data-pages></div></section></div>`;
   const change=p=>{if(monthOK(p)){saved.month=p;filter=query=company='';voids=false;page=0;main()}};
   q('[data-period]').onchange=ev=>change(ev.target.value);q('[data-now]').onclick=()=>change(today.slice(0,7));
   q('[data-map]').onclick=()=>go('map','bank:'+m.period);
   q('[data-upload]').onclick=()=>q('#bk-files').click();
   q('[data-template]').onclick=()=>csv('Bank-statement-template',[['Date','Payee','Description','Debit','Credit','Reference']]);
   q('[data-manual]').onclick=()=>{drafts=[blank()];showReview()};
   q('[data-paste]').onclick=()=>{const box=q('.bk-paste');box.hidden=!box.hidden;if(!box.hidden)box.querySelector('textarea').focus()};
   q('[data-read]').onclick=()=>read([],q('textarea').value);
   q('#bk-files').onchange=ev=>read([...ev.target.files]);
   function draw(){
     const rows=all.filter(r=>r.date.startsWith(m.period)&&(!r.void||voids)&&(!filter||filter===r.category)&&(!company||company===r.company)&&
       [r.payee,r.detail,r.reference,r.company,r.date].join(' ').toLowerCase().includes(query)).sort((a,b)=>b.date.localeCompare(a.date));
     const visible=rows.slice(page*pageSize,(page+1)*pageSize);
     q('[data-count]').textContent=' · '+rows.length+' · '+money(total(rows.filter(x=>!x.void)));
     q('[data-kind]').value=filter;
     root.querySelectorAll('[data-category]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===filter)));
     const head=[l.when,l.payee,l.detail,l.category,l.amount];
     q('[data-list]').innerHTML=visible.length?`<div class="tablewrap"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead>
       <tbody>${visible.map(r=>`<tr class="${r.void?'bk-void':''}"><td>${date(r.date)}</td><td><button class="small ghost" data-expense="${r.id}">${e(r.payee||r.detail)}${icon('arrow')}</button><small>${e(r.company)}</small></td>
         <td>${e(r.detail)}<small>${e(r.reference)}</small></td><td><span class="bk-badge" style="--swatch:${tint(r.category)}">${cat(r.category,t)}</span></td><td>${money(r.amount)}</td></tr>`).join('')}</tbody></table></div>`:`<p class="muted">${l.empty}</p>`;
     root.querySelectorAll('[data-expense]').forEach(b=>b.onclick=()=>CEO.expenseDetail(ctx,rows.find(r=>r.id===b.dataset.expense),true));
     paginate(q('[data-pages]'),rows.length,page,pageSize,n=>{page=n;draw()});
     q('[data-csv]').disabled=!rows.length;
     q('[data-csv]').onclick=()=>csv('Bank-expenses-'+m.period,[[...head,l.company,l.ref,t('Source','Эх үүсвэр'),t('Void reason','Цуцалсан шалтгаан')],...rows.map(r=>[r.date,r.payee,r.detail,cat(r.category,t),r.amount,r.company,r.reference,kinds(t)[r.kind],r.void])]);
   }
   const narrow=()=>{page=0;draw()};
   root.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{filter=filter===b.dataset.category?'':b.dataset.category;narrow()});
   q('[data-kind]').onchange=ev=>{filter=ev.target.value;narrow()};
   q('[data-search]').oninput=ev=>{query=ev.target.value.toLowerCase().trim();narrow()};
   q('[data-company]').onchange=ev=>{company=ev.target.value;narrow()};
   q('[data-voids]').onchange=ev=>{voids=ev.target.checked;narrow()};
   draw();
 }
 function paginate(area,n,p,size,next){
   area.innerHTML=n>size?`<div class="actions bk-pages"><button class="small" data-prev ${p?'':'disabled'}>← ${t('Previous','Өмнөх')}</button>
      <small>${p+1} / ${Math.ceil(n/size)}</small><button class="small" data-next ${(p+1)*size>=n?'disabled':''}>${t('Next','Дараах')} →</button></div>`:'';
   if(n>size){area.querySelector('[data-prev]').onclick=()=>next(p-1);area.querySelector('[data-next]').onclick=()=>next(p+1)}
 }
 const blank=()=>({date:today,amount:0,payee:'',detail:'',company:'',reference:'',category:'other',direction:'unknown',kind:'manual',source:'',line:0,checked:false});
 const fileData=(file,asText=false)=>new Promise((resolve,reject)=>{
   const reader=new FileReader();reader.onerror=()=>reject(Error(t('Cannot read file','Файл уншихад алдаа гарлаа')));
   reader.onload=()=>resolve(reader.result);asText?reader.readAsText(file):reader.readAsDataURL(file);
 });

 async function read(files,paste){
   if(busy)return;
   if(!files.length&&!paste?.trim())return toast(t('Choose a file or paste transaction text.','Файл сонгох эсвэл гүйлгээний текст оруулна уу.'));
   if(files.length>10||files.reduce((n,f)=>n+f.size,0)>15000000)return toast(t('Choose up to 10 files, 15 MB combined.','Нийт 15 МБ хүртэл 10 файл сонгоно уу.'));
   const status=q('[data-progress]');status.hidden=false;
   busy=true;drafts=[];issues=[];sources=[];
   const actions=[...root.querySelectorAll('.bk button,.bk input,.bk select,.bk textarea')];actions.forEach(b=>b.disabled=true);
   const batch=files.length?files:[null];let overflow=false;
   for(const [i,file] of batch.entries()){
     if(!status.isConnected)return;
     const title=file?.name||t('Pasted text','Текст');
     status.textContent=t('Reading locally','Дотоодод уншиж байна')+' · '+(i+1)+' / '+batch.length+' · '+title;
     try{
       let kind='text',payload={text:paste},pic='';
       if(file){
         const ext=file.name.split('.').pop().toLowerCase();
         if(['csv','tsv','xlsx'].includes(ext)){kind='sheet';payload={file:await CEO.sheetFile(file)}}
         else if(ext==='txt'&&file.size<=240000)payload={text:await fileData(file,true)};
         else if(['pdf','png','jpg','jpeg'].includes(ext)&&file.size<=3145728){
           kind='slip';
           const mime=ext==='pdf'?'application/pdf':ext==='png'?'image/png':'image/jpeg';
           const uri='data:'+mime+';base64,'+(await fileData(file)).split(',')[1];
           payload={receipt:uri};
           if(mime.startsWith('image/'))pic=uri;
         }else throw Error(prompt);
       }
       const data=await api({action:'bank.preview',kind,...payload});
       if(!status.isConnected)return;
       const rows=data.rows.filter(r=>r.direction!=='in');
       sources.push({title,text:data.extracted,pic});
       if(!rows.length){
         issues.push(title+' · '+t('No outgoing payments identified. Check the original before adding anything.','Зарлага танигдсангүй. Нэмэхээс өмнө эх баримтаа шалгана уу.'));
         if(kind==='slip'&&!data.extracted)rows.push({...blank(),date:''});
       }
       for(const [line,r] of rows.entries()){
         if(drafts.length>=1500){overflow=true;drafts=[];throw Error(t('Only 1,500 rows fit. Split this upload before saving.','1,500 мөрийн хязгаартай. Файлаа хувааж оруулна уу.'))}
         drafts.push({...blank(),...r,line,kind,title,source:data.source,checked:false});
       }
     }catch(err){issues.push(title+' · '+err.message);if(overflow)break}
   }
   busy=false;
   if(!status.isConnected)return;
   showReview();
 }
 function showReview(){
   let page=0,submitting=false;
   const size=10;
   const signedOff=()=>drafts.filter(x=>x.checked);
   const norm=v=>String(v||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
   const keys=r=>[JSON.stringify([r.date,r.amount,...(r.reference?['ref',norm(r.reference)]:['payee',norm(r.company),norm(r.payee),norm(r.detail)])]),
     ...(r.source?[r.source+'#'+r.line]:[])];
   const savedKeys=new Set(all.filter(x=>!x.void).flatMap(keys));
   const complete=r=>r.date&&Number.isSafeInteger(r.amount)&&r.amount>0&&(r.payee.trim()||r.detail.trim());
   const conflicts=()=>{
     const seen=new Set(savedKeys);
     for(const r of drafts){
       r.duplicate=keys(r).some(k=>seen.has(k));
       if(r.checked&&!r.duplicate)for(const k of keys(r))seen.add(k);
     }
   };
   const cancel=()=>{if(submitting)return;if(drafts.length&&!confirm(l.leave))return;CEO.unsaved=CEO.beforeLeave=null;drafts=[];sources=[];issues=[];main()};
   CEO.unsaved=()=>drafts.length>0;
   CEO.beforeLeave=()=>!submitting&&(!drafts.length||confirm(l.leave));
   root.innerHTML=`<section class="bk stack">
    <div class="row"><h1>${t('Review bank expenses','Банкны зардал шалгах')}</h1><button data-discard>${t('Cancel','Болих')}</button></div>
    <div class="panel stack bk-explainer"><p>${review}</p>
      <small>${t('Keep outgoing MNT payments only. Check the date, payee and amount against the original. Exclude transfers between your own accounts.','Зөвхөн төгрөгийн зарлагыг сонгоно. Огноо, хүлээн авагч, дүнг тулгаж, өөрийн данс хоорондын шилжүүлгийг хасна уу.')}</small>
      ${issues.map(str=>`<p class="bad">${e(str)}</p>`).join('')}
      ${sources.filter(x=>x.text||x.pic).map(x=>`<details><summary>${e(x.title)} · ${t('Check source','Эхийг шалгах')}</summary>${x.pic?`<img alt="${e(x.title)}" src="${x.pic}">`:''}${x.text?`<pre>${e(x.text)}</pre>`:''}</details>`).join('')}
    </div>
    <div class="row"><div class="actions"><button class="small" data-check-page>${t('Select detected payments on page','Энэ хуудасны танигдсан зарлагыг сонгох')}</button>
    <button class="small" data-clear>${t('Clear selection','Сонголт арилгах')}</button></div>
    <button class="small" data-new>${icon('plus')}${l.manual}</button></div>
    <div data-drafts class="stack"></div><div data-pages></div>
    <section class="panel row bk-commit"><b data-selected aria-live="polite"></b>
     <button class="primary" data-confirm disabled>${icon('check')}${t('Confirm selected expenses','Сонгосон зардал батлах')}</button></section></section>`;
   q('[data-discard]').onclick=cancel;
   const submit=q('[data-confirm]');
   const valid=r=>!!complete(r)&&!r.duplicate;
   function summary(){
     conflicts();
     const rows=signedOff(),bad=rows.filter(x=>!valid(x));
     q('[data-selected]').textContent=rows.length+' / '+drafts.length+' · '+money(total(rows.filter(valid)))+(bad.length?' · '+t('Check selected rows','Сонгосон мөрөө шалгана уу')+' '+bad.length:'');
     submit.disabled=submitting||!rows.length||bad.length>0;
     root.querySelectorAll('[data-draft]').forEach(el=>{
       const r=drafts[+el.dataset.draft];
       el.classList.toggle('bk-active',r.checked);
       const info=el.querySelector('[data-review]');
       info.textContent=r.duplicate?t('Duplicate · already included','Давхардсан · бүртгэлтэй'):!complete(r)?t('Check date, amount and payee','Огноо, дүн, хүлээн авагчаа шалгана уу'):r.direction!=='out'?t('Verify this is an expense','Зарлага мөн эсэхийг шалгах'):t('Outgoing payment','Зарлага');
       info.className=r.duplicate||!complete(r)?'bad':r.direction!=='out'?'bk-warn':'muted';
     });
   }
   function draw(){
     const start=page*size,rows=drafts.slice(start,start+size);
     q('[data-drafts]').innerHTML=rows.map((r,i)=>`<div class="panel stack bk-draft" data-draft="${start+i}">
       <div class="row"><label class="bk-check"><input type="checkbox" data-include ${r.checked?'checked':''}>
        <b>${t('Include','Оруулах')} · ${start+i+1}</b> <small>${e(r.title||l.manual)}</small></label><small data-review></small></div>
       ${expenseInputs(ctx,r)}</div>`).join('');
     root.querySelectorAll('[data-draft]').forEach(el=>{
       const row=drafts[+el.dataset.draft];
       el.querySelector('[data-include]').onchange=ev=>{row.checked=ev.target.checked;summary()};
       el.querySelectorAll('[name]').forEach(input=>input.oninput=input.onchange=()=>{
         row[input.name]=input.type==='number'?Number(input.value):input.value;
         summary();
       });
     });
     q('[data-check-page]').onclick=()=>{
       for(const r of rows)if(r.direction==='out'&&complete(r))r.checked=true;
       conflicts();for(const r of rows)if(r.duplicate)r.checked=false;
       draw();
     };
     q('[data-clear]').onclick=()=>{for(const r of drafts)r.checked=false;draw()};
     q('[data-new]').onclick=()=>{if(drafts.length>=1500)return;drafts.push(blank());page=Math.floor((drafts.length-1)/size);draw();q('[data-draft="'+(drafts.length-1)+'"] [name=payee]').focus()};
     paginate(q('[data-pages]'),drafts.length,page,size,n=>{page=n;draw();q('[data-drafts]').scrollIntoView({block:'start'})});
     summary();
   }
   submit.onclick=async()=>{
     if(submitting||submit.disabled)return;
     const rows=signedOff().map(({date,amount,payee,detail,reference,category,company,kind,source,line})=>({date,amount,payee,detail,reference,category,company,kind,source,line,direction:'out'}));
     submitting=true;submit.disabled=true;root.querySelector('.bk').inert=true;
     try{
       const res=await api({action:'bank.confirm',confirmed:true,rows});
       CEO.beforeLeave=CEO.unsaved=null;
       go('bank',res.period||rows[0].date.slice(0,7));
       toast(t('Saved','Хадгалсан')+' '+res.added+' · '+t('Duplicates skipped','Давхардсан')+' '+res.skipped);
     }catch(err){toast(err.message);submitting=false;submit.disabled=false;root.querySelector('.bk').inert=false}
   };
   draw();window.scrollTo(0,0);
 }
 main();
 if(requested)CEO.expenseDetail(ctx,requested,true);
};
})();
