/* Hours go through a preview, an employee submission and an explicit CEO decision. */
(()=>{
'use strict';
CEO.pages.timesheets=ctx=>{
 const {s,id,t,root,api,refresh,modal,close,toast,go,csv,esc:e,date,icon,today,num}=ctx;
 const manager=s.manager,admin=s.user.admin, sheets=s.timesheets.sheets, current=today.slice(0,7);
 const people=admin?[...s.people,...s.hr.records.filter(r=>r.active&&!r.account).map(r=>({id:r.person,name:r.name,dept:r.dept}))]:[s.user];
 const person=key=>people.find(p=>p.id===key);
 const regular=t('Regular hours','Үндсэн цаг'), extra=t('Overtime','Илүү цаг'), day=t('Date','Огноо');
 const note=t('Work details','Хийсэн ажил'), budget=t('Budget','Төсөв'), month=t('Month','Сар'), who=t('Employee','Ажилтан');
 const status={submitted:t('Awaiting approval','Хүлээгдэж буй'),approved:t('Approved','Баталсан'),returned:t('Returned','Буцаасан')};
 const chip=r=>'<span class="chip '+({submitted:'gold',approved:'good',returned:'bad'})[r.status]+'">'+status[r.status]+'</span>';
 const header=['date','hours','overtime','note','budgetId'];
 const option=(v,label,selected)=>'<option value="'+e(v)+'" '+(v===selected?'selected':'')+'>'+e(label)+'</option>';
 const card=(name,value)=>'<div class="kpi"><small>'+name+'</small><strong>'+num(value)+'</strong></div>';
 const sum=(list,k)=>list.reduce((a,r)=>a+r[k],0);
 const summary=r=>'<div class="ts-numbers">'+[card(t('Days worked','Ажилласан өдөр'),r.days),card(regular,r.hours),card(extra,r.overtime)].join('')+'</div>';
 const table=r=>'<div class="tablewrap ts-scroll"><table><thead><tr>'+[day,regular,extra,note,budget].map(x=>'<th>'+x+'</th>').join('')+
   '</tr></thead><tbody>'+r.rows.map(x=>'<tr><td>'+e(x.date)+'</td><td>'+num(x.hours)+'</td><td>'+num(x.overtime)+'</td><td>'+e(x.note||'—')+'</td><td>'+e(x.budgetTitle||'—')+'</td></tr>').join('')+'</tbody></table></div>';
 const guard=async(btn,fn)=>{
   btn.disabled=true;
   try{await fn()}catch(err){toast(err.message)}finally{btn.disabled=false}
 };
 async function save(body,message){
   await api(body);close();await refresh();toast(message);
 }
 function list(){
  root.innerHTML=`<div class="stack">
   <div class="row intro"><div><h1>${t('Timesheets','Цагийн бүртгэл')}</h1>
   <p class="muted">${manager?t('Prepare hours for CEO review. Export the manager file when finished.','Цагаа бүртгээд захиралд хянуулахаар файл үүсгэнэ үү.'):admin?t('Review monthly hours before preparing payroll.','Цалин бодохоос өмнө сарын цагийг шалгана уу.'):t('Submit a single timesheet for each month.','Сар бүр нэг удаа цагийн бүртгэл илгээнэ.')}</p></div>
   <button class="primary" data-new>${icon('plus')}${t('New timesheet','Шинэ бүртгэл')}</button></div>
   <div class="grid4 metrics" data-stats></div>
   <section class="panel stack"><div class="ts-tools"><h2>${t('Monthly register','Сарын бүртгэл')}</h2>
   <input type="search" aria-label="${who}" placeholder="${t('Name or department','Нэр эсвэл хэлтэс')}">
   <select aria-label="${month}" data-period>${option('',t('All months','Бүх сар'))}${[...new Set([current,...sheets.map(r=>r.period)])].sort().reverse().map(v=>option(v,v)).join('')}</select>
   <select aria-label="${t('Status','Төлөв')}" data-state>${option('',t('All statuses','Бүх төлөв'))}${Object.entries(status).map(([k,v])=>option(k,v)).join('')}</select></div>
   <div data-register></div><div class="row"><small class="muted" data-count></small><button class="small" data-export>${icon('download')}${t('Export register CSV','Жагсаалт CSV татах')}</button></div>
   </section></div>`;
  const q=x=>root.querySelector(x);
  q('[data-new]').onclick=()=>people.length?edit():go('hr');
  if(!people.length)q('[data-new]').textContent=t('Add an employee first','Эхлээд ажилтан нэмнэ үү');
  const filter=()=>{
   const search=q('input').value.trim().toLocaleLowerCase(), period=q('[data-period]').value, state=q('[data-state]').value;
   const rows=sheets.filter(r=>(!state||r.status===state)&&(!period||r.period===period)&&(r.name+' '+r.dept).toLocaleLowerCase().includes(search));
   const approved=rows.filter(r=>r.status==='approved');
   q('[data-stats]').innerHTML=card(status.submitted,rows.filter(r=>r.status==='submitted').length)+card(status.returned,rows.filter(r=>r.status==='returned').length)+card(t('Approved regular hours','Баталсан үндсэн цаг'),sum(approved,'hours'))+card(t('Approved overtime','Баталсан илүү цаг'),sum(approved,'overtime'));
   q('[data-register]').innerHTML=rows.map((r,i)=>`<button class="ts-item" data-open="${i}">
     <span><b>${e(r.name)}</b><small>${e(r.dept)} · v${r.rev}</small></span><b>${e(r.period)}</b>
     <span>${num(r.hours)} <small>${regular}</small></span><span>${num(r.overtime)} <small>${extra}</small></span>
     ${chip(r)}${icon('chevron')}</button>`).join('')||'<p class="dash-empty">'+t('No timesheets here. Use New timesheet to upload Excel, CSV or enter hours.','Бүртгэл алга. Шинэ бүртгэл нээж Excel, CSV оруулах эсвэл цагаа бичнэ үү.')+'</p>';
   q('[data-count]').textContent=rows.length+' / '+sheets.length;
   root.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>guard(b,()=>historyView(rows[+b.dataset.open])));
   q('[data-export]').disabled=!rows.length;
   q('[data-export]').onclick=()=>csv('Timesheets',[[who,t('Department','Хэлтэс'),month,regular,extra,t('Status','Төлөв'),'Version','ID'],...rows.map(r=>[r.name,r.dept,r.period,r.hours,r.overtime,status[r.status],r.rev,r.id])]);
  };
  root.querySelectorAll('input,select').forEach(el=>el.oninput=filter);filter();
 }
 async function historyView(sheet){
  const {versions}=await api({action:'timesheets.history',id:sheet.id});
  if(!root.isConnected)return;
  const box=modal(sheet.name+' · '+sheet.period,`<div class="stack">
    <label>${t('Version history','Өөрчлөлтийн түүх')}<select>${versions.map((r,i)=>option(i,'v'+r.rev+' · '+status[r.status]+' · '+r.actor+' · '+date(r.updated))).join('')}</select></label>
    <div class="stack" data-version></div></div>`);
  const picker=box.querySelector('select'), detail=box.querySelector('[data-version]');
  picker.onchange=()=>{
   const r=versions[+picker.value], latest=r===versions[0], review=admin&&!manager&&latest&&r.status==='submitted';
   const payslip=s.payroll?.entries?.find(p=>p.person===r.person&&p.period===r.period);
   const pay=latest&&admin&&!manager&&r.status==='approved'&&person(r.person);
   detail.innerHTML=`<div class="row"><div class="actions">${chip(r)}<small>${e(r.actor)} · ${new Date(r.updated).toLocaleString(t('en-GB','mn-MN'),{timeZone:'Asia/Ulaanbaatar'})}</small></div>
    <button class="small" data-csv>${icon('download')}CSV</button></div>
    ${r.reason?'<div class="privacy ts-note">'+e(r.reason)+'</div>':''}${summary(r)}${table(r)}
    ${latest&&r.status==='returned'&&person(r.person)?'<button class="primary" data-edit>'+t('Correct and resubmit','Засаад дахин илгээх')+'</button>':''}
    ${pay?(payslip?.status==='final'?'<div class="privacy">'+t('Payroll already locked for this month.','Энэ сарын цалинг баталсан.')+'</div>':'<button class="primary" data-pay>'+t('Review in payroll','Цалин бодох')+'</button>'):''}
    ${review?`<label>${t('Review note · required when returning','Тайлбар · буцаахад заавал бичнэ')}<textarea maxlength="500"></textarea></label>
    <small class="muted">${t('Approval locks these hours. Payroll is reviewed separately.','Баталсан цагийг өөрчлөхгүй. Цалинг тусад нь шалгана.')}</small>
    <div class="row"><button data-action="return">${t('Return for correction','Засуулахаар буцаах')}</button>
    <button class="primary" data-action="approve">${t('Approve hours','Цаг батлах')}</button></div>`:''}`;
   detail.querySelector('[data-csv]').onclick=()=>csv('Timesheet-'+r.period+'-v'+r.rev,[header,...r.rows.map(line=>header.map(k=>line[k]))]);
   const revise=detail.querySelector('[data-edit]'),payButton=detail.querySelector('[data-pay]');
   if(revise)revise.onclick=()=>{close();edit(r.person,r)};
   if(payButton)payButton.onclick=()=>go('payroll',r.id);
   detail.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>guard(b,async()=>{
    const reason=detail.querySelector('textarea').value.trim(), action=b.dataset.action;
    if(action==='return'&&!reason)return toast(t('Explain what needs correction.','Засах зүйлээ бичнэ үү.'));
    await save({action:'timesheets.'+action,id:r.id,rev:r.rev,reason},action==='return'?status.returned:status.approved);
   }));
  };
  picker.onchange();
 }
 function edit(pid=people.find(p=>!p.admin)?.id||s.user.id,old=null){
  const initial=old?.period||current;
  root.innerHTML=`<form class="stack ts-edit"><div class="row"><div><div class="eyebrow">${t('01 · Record hours','01 · Цаг оруулах')}</div><h1>${old?t('Correction','Засвар'):t('New timesheet','Шинэ бүртгэл')}</h1></div>
    <button type="button" data-back>${t('Cancel','Цуцлах')}</button></div>
    ${old?'<p class="privacy ts-note">'+e(old.reason)+'</p>':''}
    <section class="panel stack">
     <div class="grid2"><label>${who}<select data-person ${!admin||old?'disabled':''}>${people.map(p=>option(p.id,p.name+' · '+p.dept,pid)).join('')}</select></label>
     <label>${month}<input data-month type="month" required pattern="[0-9]{4}-[0-9]{2}" placeholder="YYYY-MM" value="${initial}" ${old?'disabled':''}></label></div>
     <div data-conflict hidden class="privacy"></div>
     <div class="ts-upload"><div><h3>${t('Upload Excel or CSV','Excel эсвэл CSV оруулах')}</h3>
      <p class="muted">${t('Use the template or enter hours below. Import replaces the lines in this editor.','Загвар ашиглах эсвэл доор цагаа оруулна уу. Файл оруулахад доорх мөрүүд солигдоно.')}</p></div>
      <div class="actions"><button type="button" data-template>${icon('download')}${t('CSV template','CSV загвар')}</button>
      <button type="button" data-load class="primary">${t('Choose file','Файл сонгох')}</button></div>
      <input type="file" accept=".csv,.tsv,.xlsx" hidden></div>
    </section>
    <section class="panel stack"><div class="row"><h2>${t('Work log','Ажлын бүртгэл')}</h2><span class="chip" data-total aria-live="polite"></span></div>
     <small class="muted">${t('Use decimal hours. Enter 7.5 for 7 hours 30 minutes. Use separate lines for different budgets.','Цагийг аравтын бутархайгаар бичнэ. 7 цаг 30 минутыг 7.5 гэж бичнэ. Төсөв тус бүрд шинэ мөр үүсгэнэ.')}</small>
     <details data-ids><summary>${t('Budget IDs for spreadsheets','Хүснэгтэд оруулах төсвийн дугаар')}</summary><div class="tablewrap"></div></details>
     <div data-lines></div>
     <div class="row"><button type="button" data-add>${icon('plus')}${t('Add row','Мөр нэмэх')}</button>
     <button class="primary" type="submit">${t('Preview timesheet','Бүртгэл шалгах')}${icon('chevron')}</button></div>
    </section></form>`;
  const q=x=>root.querySelector(x), employee=q('[data-person]'), period=q('[data-month]'), lines=q('[data-lines]'), file=q('[type=file]');
  const budgets=()=>s.requests.filter(r=>r.plan.dept===person(employee.value)?.dept&&['closed','approved'].includes(r.status));
  const budgetOptions=value=>option('',t('No budget','Төсөвгүй'))+budgets().map(r=>option(r.id,r.plan.title+' · '+r.plan.date,value)).join('');
  const getRows=()=>Array.from(lines.children,line=>Object.fromEntries(header.map(k=>[k,line.querySelector('[name="'+k+'"]').value])));
  const total=()=>{
   const rows=getRows();
   q('[data-total]').textContent=regular+' '+num(rows.reduce((s,r)=>s+Number(r.hours),0))+' · '+extra+' '+num(rows.reduce((s,r)=>s+Number(r.overtime),0));
  };
  function add(r={}){
   if(lines.children.length>=124)return toast(t('Limit of 124 rows.','124 мөрийн хязгаарт хүрсэн.'));
   const line=document.createElement('div');line.className='ts-day';
   const input=(nm,label,attrs,v)=>'<label>'+label+'<input required name="'+nm+'" '+attrs+' value="'+e(v)+'"></label>';
   const attrs='type="number" min="0" max="24" step="0.01"';
   line.innerHTML=input('date',day,'type="date"',r.date)+input('hours',regular,attrs,r.hours)+input('overtime',extra,attrs,r.overtime??0)+
    '<label class="ts-work">'+note+'<input maxlength="500" name="note" value="'+e(r.note)+'"></label><label class="ts-budget">'+budget+'<select name="budgetId">'+budgetOptions(r.budgetId)+'</select></label>'+
    '<button class="small ghost" type="button" aria-label="'+t('Remove row','Мөр хасах')+'">'+icon('close')+'</button>';
   line.querySelector('button').onclick=()=>{line.remove();total()};
   lines.append(line);
  }
  function replace(rows){lines.replaceChildren();rows.forEach(add);total()}
  function check(){
   const eligible=budgets(), ids=q('[data-ids]');
   ids.hidden=!eligible.length;
   ids.querySelector('div').innerHTML='<table><tbody>'+eligible.map(r=>'<tr><td>'+e(r.plan.title)+'</td><td>'+e(r.plan.date)+'</td><td><code>'+e(r.id)+'</code></td></tr>').join('')+'</tbody></table>';
   const existing=sheets.find(r=>r.person===employee.value&&r.period===period.value&&r.id!==old?.id);
   const msg=q('[data-conflict]');msg.hidden=!existing;
   q('[type=submit]').disabled=!!existing;q('[data-load]').disabled=!!existing;
   if(existing){
    msg.innerHTML='<button type="button">'+status[existing.status]+' · '+t('Open existing timesheet','Бүртгэлийг нээх')+'</button>';
    const b=msg.querySelector('button');b.onclick=()=>guard(b,()=>historyView(existing));
   }
  }
  let lastEmployee=employee.value;
  employee.onchange=()=>{
   if(getRows().some(r=>r.date||r.note||r.budgetId||r.hours||Number(r.overtime))&&!confirm(t('Switching employees clears the work log. Continue?','Ажилтан солиход оруулсан мөрүүд арилна. Үргэлжлүүлэх үү?'))){employee.value=lastEmployee;return}
   lastEmployee=employee.value;replace([{}]);check();
  };
  period.onchange=check;check();
  lines.oninput=total;
  q('[data-add]').onclick=()=>{add();total()};
  q('[data-back]').onclick=list;
  q('[data-template]').onclick=()=>csv('Timesheet-template-'+period.value,[header,[period.value+'-01',8,0,t('Example · replace this row','Жишээ · энэ мөрийг солино уу'),'']]);
  q('[data-load]').onclick=()=>file.click();
  const base=()=>({person:employee.value,period:period.value,rev:old?.rev||0});
  file.onchange=()=>{
   const chosen=file.files[0];file.value='';if(!chosen)return;
   if(getRows().some(r=>r.date||r.note||r.budgetId||r.hours||Number(r.overtime))&&!confirm(t('Replace the work log with this file?','Одоогийн мөрүүдийг файлын мэдээллээр солих уу?')))return;
   const form=q('form'), request=base();
   guard(q('[data-load]'),async()=>{
    form.inert=true;
    try{
     const result=await api({...request,action:'timesheets.preview',file:await CEO.sheetFile(chosen)});
     if(!form.isConnected)return;
     replace(result.rows);preview(result,request);
    }finally{form.inert=false}
   });
  };
  q('form').onsubmit=event=>{
   event.preventDefault();
   const request=base(),form=q('form');
   guard(q('[type=submit]'),async()=>{
    form.inert=true;
    try{
     const result=await api({...request,action:'timesheets.preview',rows:getRows()});
     if(form.isConnected)preview(result,request);
    }finally{form.inert=false}
   });
  };
  function preview(r,request){
   const panel=modal(t('02 · Review and submit','02 · Шалгаж илгээх'),`<div class="stack">
    <h3>${e(person(request.person).name)} · ${e(request.period)}</h3>${summary(r)}${table(r)}
    <p class="muted">${t('After submission, only a return for correction allows edits.','Илгээсний дараа зөвхөн буцаасан бүртгэлийг засна.')}</p>
    <div class="row"><button data-edit>${t('Back to editing','Засварлах')}</button>
    <button data-send class="primary">${manager?t('Save for export','Экспортод хадгалах'):t('Submit for approval','Батлуулахаар илгээх')}</button></div></div>`);
   panel.querySelector('[data-edit]').onclick=close;
   const b=panel.querySelector('[data-send]');
   b.onclick=()=>guard(b,()=>save({...request,action:'timesheets.submit',rows:r.rows},manager?t('Saved locally. Export to share with your CEO.','Хадгалагдлаа. Захиралд өгөхийн тулд экспорт хийнэ үү.'):t('Timesheet submitted.','Бүртгэл илгээгдлээ.')));
  }
  replace(old?.rows||[{}]);
 }
 if(id&&person(id))edit(id);
 else{
  list();
  const target=sheets.find(r=>r.id===id);
  if(target)historyView(target).catch(err=>toast(err.message));
 }
};
})();
