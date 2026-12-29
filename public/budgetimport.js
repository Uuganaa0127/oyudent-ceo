/* A spreadsheet creates one normal, pending request after an explicit review. */
(()=>{
'use strict';
CEO.pages.budgetimport=({s,root,t,esc:e,api,go,csv,money,icon,today,num,date,toast})=>{
 const labels={
   teacher:t('Teacher','Багш'),staff:t('Staff','Ажилтан'),food:t('Food','Хоол'),flight:t('Flight','Нислэг'),
   hotel:t('Hotel','Зочид буудал'),materials:t('Materials','Материал'),venue:t('Venue','Танхим'),
   transport:t('Transport','Тээвэр'),other:t('Other','Бусад')
 };
 const statuses={pending:t('Pending','Хүлээгдэж буй'),approved:t('Approved','Зөвшөөрсөн'),rejected:t('Rejected','Татгалзсан'),closed:t('Closed','Хаасан')};
 const kinds={general:t('General','Ерөнхий'),course:t('Course','Сургалт'),event:t('Event','Арга хэмжээ')};
 const goals={operations:t('Operations','Үйл ажиллагаа'),cash:t('Cash','Орлого'),connections:t('Connections','Шинэ холбоо'),both:t('Cash & connections','Орлого ба холбоо')};
 const options=obj=>Object.entries(obj).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
 const manager=s.manager,scope=manager&&s.exchange?.team?.dept;
 const teams=[...new Set([...s.people,...(s.hr?.records||[])].map(p=>p.dept))];
 const number=(k,label,min=0)=>`<label>${label}<input name="${k}" type="number" min="${min}" step="1" value="${min}" required></label>`;
 const imports=s.budgetimport.imports;
 const byId=new Map(s.requests.map(b=>[b.id,b]));
 const history=imports.map(item=>{
  const b=byId.get(item.id);
  if(!b)return '';
  return `<button type="button" data-open="${e(item.id)}"><span><b>${e(b.plan.title)}</b><small class="muted">${e(b.plan.dept)} · ${e(b.by)} · ${date(b.created)} · ${e(item.source)}</small></span><span><b>${money(item.total)}</b><small class="muted">${e(statuses[b.status])}</small></span>${icon('chevron')}</button>`;
 }).join('');
 root.innerHTML=`<div class="bi stack">
 <header class="row"><div><p class="eyebrow">${t('Finance','Санхүү')} / MNT</p><h1>${manager?t('New budget','Шинэ төсөв'):t('Import a budget','Төсөв импортлох')}</h1></div>
 <button type="button" data-open="">${icon('budget')}${t('Budget requests','Төсвийн хүсэлт')}</button></header>
 <form class="bi-main">
 <section class="stack panel">
  <div class="row"><h2>${t('Expense sheet','Зардлын файл')}</h2><button type="button" class="small ghost" data-template>${icon('download')}${t('CSV template','CSV загвар')}</button></div>
  ${manager?`<button type="button" data-manual>${t('Enter expenses manually','Зардал гараар оруулах')}</button>
    <div data-rows hidden class="stack"></div>
    <button type="button" data-add hidden>${icon('plus')}${t('Add expense','Зардал нэмэх')}</button>`:''}
  <label class="bi-drop">
    <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14v6h16v-6M12 15V3M6 9l6-6 6 6"/></svg>
    <b data-name>${t('Choose file or drop it here','Файл сонгох эсвэл энд чирэх')}</b><small class="muted">Excel .xlsx · CSV · TSV · 2 MB</small>
    <input type="file" accept=".xlsx,.csv,.tsv" aria-label="${t('Select expense sheet','Зардлын файл сонгох')}">
  </label>
  <p data-help class="muted">${t('One sheet per request. Replace the sample rows with up to 60 expenses.','Нэг хүсэлтэд нэг файл оруулна. Жишээ мөрүүдийг 60 хүртэлх зардлаар солино.')}</p>
  <div class="bi-guide"><strong>${t('How costs add up','Зардлын тооцоо')}</strong>
  <p>${t('Quantity × factor × unit price × exchange rate','Тоо хэмжээ × үржүүлэгч × нэгж үнэ × ханш')}</p>
  <small class="muted">${t('For 2 staff working 8 hours at ₮25,000 per hour, enter 2 × 8 × 25000. Total ₮400,000.','2 ажилтан тус бүр 8 цаг, цагийн ₮25,000 үнэлгээтэй бол 2 × 8 × 25000 гэж оруулна. Нийт ₮400,000.')}</small></div>
  <details><summary>${t('Columns & categories','Багана ба ангилал')}</summary>
   <p><code>category, name, qty, factor, price, currency, fx</code></p>
   <p class="muted">${t('Use a decimal point. Blank factor defaults to 1. Currency defaults to MNT. Enter MNT per unit for USD, EUR, CNY, JPY or KRW.','Бутархайг цэгээр бичнэ. Үржүүлэгчийг хоосон үлдээвэл 1, валютыг MNT гэж үзнэ. USD, EUR, CNY, JPY, KRW валютын нэгж тус бүрийн төгрөгийн ханшийг оруулна.')}</p>
   <div class="actions">${Object.entries(labels).map(([k,v])=>`<span class="chip">${t(k,k+' · '+v)}</span>`).join('')}</div>
  </details>
 </section>
 <section class="panel stack">
  <h2>${t('Request details','Хүсэлтийн мэдээлэл')}</h2>
  <div class="grid2">
   <label>${t('Title','Гарчиг')}<input name="title" maxlength="240" required></label>
   <label>${t('Department','Хэлтэс')}<input name="dept" list="bi-depts" maxlength="240" required value="${e(manager?scope||'':s.user.dept)}" ${scope||!s.user.admin?'readonly':''}></label>
   <datalist id="bi-depts">${teams.map(v=>`<option value="${e(v)}"></option>`).join('')}</datalist>
   <label>${t('Type','Төрөл')}<select name="kind">${options(kinds)}</select></label>
   <label>${t('Planned date','Огноо')}<input type="date" name="date" value="${today}" required></label>
   <label class="wide">${t('What will the money cover?','Төсвийг юунд зарцуулах вэ?')}<textarea required name="purpose" maxlength="4000" rows="2"></textarea></label>
   <label>${t('Main benefit','Үр өгөөж')}<select name="goal">${options(goals)}</select></label>
   ${number('targets',t('New contact target','Шинэ харилцагчдын тоо'))}
   <label class="wide">${t('Expected outcome & follow-up','Хүлээгдэж буй үр дүн, дараагийн алхам')}<input name="benefit" maxlength="4000"></label>
  </div>
  <fieldset class="grid2" hidden>
   <label>${t('Location','Байршил')}<input name="location" maxlength="240"></label>
   ${number('days',t('Days','Хоног'),1)}
   ${number('paid',t('Paying attendees','Төлбөртэй оролцогчид'))}
   ${number('free',t('Free seats','Үнэгүй суудал'))}
   ${number('fee',t('Fee per person · MNT','Нэг хүний төлбөр · ₮'))}
   <label class="bi-check"><input type="checkbox" name="overseas">${t('Overseas','Гадаадад')}</label>
  </fieldset>
  <div role="alert" class="bi-error bad" hidden></div>
  <div class="row"><small class="muted">${manager?t('Review and save a local request for export.','Хүсэлтээ шалгаж, экспортлохоор хадгална.'):t('Preview before sending to the CEO.','Захиралд илгээхээс өмнө шалгана уу.')}</small><button class="primary" type="submit">${t('Preview budget','Төсөв шалгах')}${icon('arrow')}</button></div>
 </section>
 </form>
 <section class="panel stack bi-review" hidden tabindex="-1"></section>
 <section class="panel stack"><div class="row"><h2>${t('Import history','Импортын түүх')}</h2><span class="chip">${num(imports.length)}</span></div>
 <div class="bi-history">${history||`<p class="muted">${t('Your submitted spreadsheets will appear here.','Илгээсэн төсвийн мэдээлэл энд харагдана.')}</p>`}</div></section>
 </div>`;
 const $=sel=>root.querySelector(sel), form=$('.bi-main'), f=form.elements, drop=$('.bi-drop'),input=drop.querySelector('input'),review=$('.bi-review'), error=$('.bi-error');
 const preview=form.querySelector('button[type=submit]');
 const caption=$('[data-name]'),initial=caption.textContent;
 let file, rev=0;
 const reset=()=>{rev++;review.hidden=true;review.replaceChildren();error.hidden=true};
 const warning=msg=>{error.textContent=msg;error.hidden=false};
 const choose=selected=>{reset();file=selected;caption.textContent=file?.name||initial;drop.classList.toggle('bi-selected',!!file)};
 input.onchange=()=>{choose(input.files[0]);input.value=''};
 drop.ondragover=ev=>{ev.preventDefault();drop.classList.add('bi-hover')};
 drop.ondragleave=()=>drop.classList.remove('bi-hover');
 drop.ondrop=ev=>{
   ev.preventDefault();drop.classList.remove('bi-hover');input.value='';
   const files=ev.dataTransfer.files;
   if(files.length===1)choose(files[0]);
   else{choose(null);warning(t('Choose one file.','Нэг файл сонгоно уу.'))}
 };
 let manual=false;
 const rows=$('[data-rows]'), add=$('[data-add]'), toggle=$('[data-manual]');
 if(manager){
   const original=toggle.textContent;
   const update=()=>{
     reset();
     add.disabled=rows.children.length>=60;
     rows.querySelectorAll('button').forEach(b=>b.disabled=rows.children.length===1);
   };
   add.onclick=()=>{
     const line=document.createElement('div');
     line.className='mgr-entry';
     line.innerHTML=`<label>${t('Category','Ангилал')}<select>${options(labels)}</select></label>
       <label>${t('Expense name','Зардлын нэр')}<input required maxlength="240"></label>
       <div class="grid2">
       <label>${t('Quantity','Тоо')}<input required type="number" min="0.01" step="0.01" value="1"></label>
       <label>${t('Factor','Үржүүлэгч')}<input required type="number" min="0.01" step="0.01" value="1"></label></div>
       <label>${t('Unit price · MNT','Нэгж үнэ · ₮')}<input required type="number" min="0" step="0.01"></label>
       <button class="ghost small" type="button">${t('Remove expense','Зардал устгах')}</button>`;
     line.querySelector('button').onclick=()=>{line.remove();update()};
     rows.append(line);update();
   };
   toggle.onclick=()=>{
     reset();manual=!manual;
     toggle.textContent=manual?t('Use a spreadsheet','Файл оруулах'):original;
     add.hidden=rows.hidden=!manual;
     drop.hidden=$('[data-help]').hidden=$('[data-template]').hidden=manual;
     if(manual&&!rows.children.length)add.click();
     rows.querySelectorAll('select,input').forEach(v=>v.disabled=!manual);
   };
 }
 function manualSheet(){
   const data=[['category','name','qty','factor','price']];
   for(const line of rows.children)data.push([...line.querySelectorAll('select,input')].map(v=>v.value));
   const content=data.map(row=>row.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\r\n');
   return new File([content],'manual.csv',{type:'text/csv'});
 }
 function constraints(){
   const course=f.kind.value!=='general', contacts=['connections','both'].includes(f.goal.value);
   form.querySelector('fieldset').hidden=!course;
   form.querySelector('fieldset').disabled=!course;
   f.targets.min=contacts?1:0;
   f.benefit.required=contacts;
 }
 constraints();
 f.kind.onchange=()=>{f.goal.value=f.kind.value==='general'?'operations':'cash';constraints()};
 f.goal.onchange=constraints;
 form.oninput=reset;
 form.onchange=reset;
 $('[data-template]').onclick=()=>csv('Oyudent-budget.csv',[
   ['category','name','qty','factor','price','currency','fx'],
   ['teacher',t('Instructor','Багш'),1,2,900000,'MNT',1],
   ['staff',t('Coordinator','Зохицуулагч'),1,16,25000,'MNT',1],
   ['food',t('Lunch','Өдрийн хоол'),22,2,20000,'MNT',1]
 ]);
 root.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>go('budget',b.dataset.open));
 form.onsubmit=async ev=>{
   ev.preventDefault();reset();
   const chosen=manual?manualSheet():file;
   if(!chosen){warning(t('Choose a spreadsheet first.','Эхлээд файл сонгоно уу.'));input.focus();return}
   const plan=Object.fromEntries(new FormData(form));
   plan.overseas=!!plan.overseas;
   for(const key of ['days','paid','free','fee','targets'])plan[key]=Number(plan[key]||(key==='days'?1:0));
   if(plan.kind!=='general'&&!plan.paid&&!plan.free){warning(t('Enter the expected attendance.','Оролцогчдын тоог оруулна уу.'));return}
   const current=rev;
   preview.disabled=true;
   try{
     const payload={plan,file:await CEO.sheetFile(chosen)};
     if(current!==rev||!form.isConnected)return;
     const result=await api({action:'budgetimport.preview',...payload});
     if(current!==rev||!form.isConnected)return;
     show(payload,result);
   }catch(err){if(current===rev)warning(err.message)}finally{preview.disabled=false}
 };
 function show(payload, data){
   const {lines,total,revenue,duplicate}=data,{plan}=payload;
   const seen=new Map(),repeated=[];
   for(const {number,...line} of lines){
     const key=JSON.stringify(line);
     if(seen.has(key))repeated.push(seen.get(key)+' + '+number);
     else seen.set(key,number);
   }
   const kpi=(name,value)=>`<div><small>${name}</small><strong>${value}</strong></div>`;
   review.innerHTML=`<div class="row"><div><p class="eyebrow">${e(plan.dept)} · ${date(plan.date)}</p><h2>${e(plan.title)}</h2></div><button data-edit>${t('Edit details','Засах')}</button></div>
    <div class="bi-kpis">
    ${kpi(t('Requested','Хүссэн төсөв'),money(total))}
    ${plan.kind==='general'?kpi(t('Expenses','Зардлын мөр'),num(lines.length)):kpi(t('Revenue','Орлого'),money(revenue))+kpi(t('Profit','Ашиг'),money(revenue-total))+kpi(t('Margin','Ашгийн хувь'),revenue?num(Math.round((revenue-total)*1000/revenue)/10)+'%':'—')}
    </div>
    ${repeated.length?`<p class="bi-error" role="status">${t('These rows are identical. Both amounts count toward the total. Check before sending.','Дараах мөрүүд ижил байна. Бүгд нийлбэрт орсон тул илгээхээсээ өмнө шалгана уу.')} ${repeated.join(', ')}</p>`:''}
    <div class="tablewrap"><table><thead><tr><th>#</th><th>${t('Expense','Зардал')}</th><th>${t('Qty × factor','Тоо × үржүүлэгч')}</th><th>${t('Price','Үнэ')}</th><th>${t('FX','Ханш')}</th><th>MNT</th></tr></thead>
    <tbody>${lines.map(l=>`<tr><td>${l.number}</td><td><b>${e(l.name)}</b><br><small class="muted">${labels[l.category]}</small></td><td>${num(l.qty)} × ${num(l.factor)}</td><td>${num(l.price)} ${e(l.currency)}</td><td>${num(l.fx)}</td><td><b>${money(l.total)}</b></td></tr>`).join('')}</tbody></table></div>
    <div class="row"><p class="muted">${duplicate?t('Already imported. Open the existing request.','Өмнө нь импортолсон байна. Өмнөх хүсэлтээ нээнэ үү.'):manager?t('Export your changes for the CEO to review.','Өөрчлөлтүүдээ экспортолж захиралд хянуулна уу.'):t('This creates one pending request for CEO approval.','Захирлын зөвшөөрөл хүлээсэн нэг хүсэлт үүснэ.')}</p>
    <button class="primary" data-send>${duplicate?t('Open request','Хүсэлт нээх'):manager?t('Save for export','Экспортлохоор хадгалах'):t('Submit for approval','Батлуулахаар илгээх')}${icon('arrow')}</button></div>`;
   review.hidden=false;
   review.focus({preventScroll:true});review.scrollIntoView({block:'start'});
   review.querySelector('[data-edit]').onclick=()=>{reset();f.title.focus()};
   const send=review.querySelector('[data-send]');
   send.onclick=async()=>{
     if(duplicate){go('budget',duplicate);return}
     send.disabled=true;
     review.querySelector('[data-edit]').disabled=true;
     form.inert=true;
     try{
       const r=await api({action:'budgetimport.submit',review:data.review,...payload});
       if(!form.isConnected)return;
       toast(r.duplicate?t('Already imported.','Өмнө импортолсон байна.'):manager?t('Saved locally. Export to share with your CEO.','Хадгаллаа. Экспортолж захиралд өгнө үү.'):t('Submitted for approval.','Батлуулахаар илгээлээ.'));
       go('budget',r.id);
     }catch(err){toast(err.message);send.disabled=false}
     finally{form.inert=false;review.querySelector('[data-edit]').disabled=false}
   };
 }
};
})();
