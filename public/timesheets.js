/* Hours go through a preview, an employee submission and an explicit CEO decision. */
(()=>{
'use strict';
CEO.pages.timesheets=ctx=>{
 const {s,id,t,root,api,refresh,modal,close,toast,go,csv,esc:e,date,icon,today,num}=ctx;
 const manager=s.manager,admin=s.user.admin, sheets=s.timesheets.sheets, current=today.slice(0,7);
 const inSalary=admin&&!manager;
 const payEntries=inSalary?s.payroll?.entries||[]:[];
 const linkedPay=sheet=>payEntries.find(r=>r.timesheetId===sheet.id&&r.timesheetRev===sheet.rev&&r.person===sheet.person&&r.period===sheet.period);
 const accounts=s.people.filter(p=>!s.personal||!p.admin||s.hr.records.some(r=>r.person===p.id&&r.active));
 const people=admin?[...accounts,...s.hr.records.filter(r=>r.active&&!r.account).map(r=>({id:r.person,name:r.name,dept:r.dept}))]:[s.user];
 const person=key=>people.find(p=>p.id===key);
 const staffProfiles=new Map(s.hr.records.map(r=>[r.person,r]));
 const staffDetails=(key,dept)=>{
   const profile=staffProfiles.get(key);
   return [profile?.code,profile?.company,dept].filter(Boolean).join(' · ');
 };
 const regular=t('Regular hours','Үндсэн цаг'), extra=t('Overtime','Илүү цаг'), day=t('Date','Огноо');
 const note=t('Work details','Хийсэн ажил'), budget=t('Budget','Төсөв'), month=t('Month','Сар'), who=t('Employee','Ажилтан');
 const status={submitted:t('Awaiting approval','Хүлээгдэж буй'),approved:t('Approved','Баталсан'),returned:t('Returned','Буцаасан')};
 const chip=r=>'<span class="chip '+({submitted:'gold',approved:'good',returned:'bad'})[r.status]+'">'+status[r.status]+'</span>';
 const client=t('Client','Харилцагч'),withClient=!!s.timesheets.clientField;
 const header=['date','hours','overtime','note','budgetId',...(withClient?['client']:[])];
 const daysWorked=t('Days worked','Ажилласан өдөр'),branchDays=t('Other branch days','Өөр салбарт ажилласан өдөр');
 const sheetCSV=r=>{
   const data=r.rows.map(line=>header.map(k=>line[k]));
   if(!r.otherBranchDays)return [header,...data];
   const entries=data.length?data:[header.map(()=>'')];
   return [[...header,'otherBranch','branchName','otherBranchDays'],
    ...entries.map((cells,i)=>[...cells,r.rows[i]?.otherBranch?1:'',r.rows[i]?.branchName||'',i?'':r.otherBranchDays])];
 };
 const clockIn=t('Clock in','Ирсэн цаг'), clockOut=t('Clock out','Явсан цаг'), pause=t('Break (min)','Завсарлага (мин)');
 const clockFields=['clockIn','clockOut','breakMinutes'];
 const option=(v,label,selected)=>'<option value="'+e(v)+'" '+(v===selected?'selected':'')+'>'+e(label)+'</option>';
 const card=(name,value)=>'<div class="kpi"><small>'+name+'</small><strong>'+num(value)+'</strong></div>';
 const sum=(list,k)=>list.reduce((a,r)=>a+r[k],0);
 const summary=r=>'<div class="ts-numbers">'+[card(t('Days worked','Ажилласан өдөр'),r.days),...(r.otherBranchDays?[card(t('Other branch · ₮0','Өөр салбар · ₮0'),r.otherBranchDays)]:[]),card(regular,r.hours),card(extra,r.overtime)].join('')+'</div>';
 const table=r=>{
   const unlisted=(r.otherBranchDays||0)-r.rows.filter(x=>x.otherBranch).length;
   const countNote=unlisted>0?`<small class="muted" data-undated-branch>${t('Other branch days without dates','Огноогүй бүртгэсэн өөр салбарын өдөр')} · ${num(unlisted)} · ${t('No local hours, pay or meals.','Энд цаг, цалин, хоолны мөнгө тооцохгүй.')}</small>`:'';
   if(!r.rows.length)return countNote;
   const timed=r.rows.some(x=>x.clockIn);
   const hasClients=r.rows.some(x=>x.client);
   const headings=[day,...(timed?[t('In – out','Ирсэн – явсан'),pause]:[]),regular,extra,...(hasClients?[client]:[]),note,budget];
   const attendance=x=>!timed?'':x.clockIn?
    '<td class="ts-range">'+e(x.clockIn)+' – '+e(x.clockOut)+'</td><td>'+num(x.breakMinutes)+'</td>':'<td>—</td><td>—</td>';
   return countNote+'<div class="tablewrap ts-scroll"><table><thead><tr>'+headings.map(x=>'<th>'+x+'</th>').join('')+
    '</tr></thead><tbody>'+r.rows.map(x=>'<tr><td>'+e(x.date)+'</td>'+attendance(x)+'<td>'+num(x.hours)+'</td><td>'+num(x.overtime)+'</td>'+
      (hasClients?'<td class="ts-client-value">'+e(x.client||'—')+'</td>':'')+'<td>'+e(x.note||'—')+'</td><td>'+e(x.budgetTitle||'—')+'</td></tr>').join('')+'</tbody></table></div>';
 };
 const guard=async(btn,fn)=>{
   btn.disabled=true;
   try{await fn()}catch(err){toast(err.message)}finally{btn.disabled=false}
 };
 async function save(body,message){
   await api(body);
   if(inSalary&&body.action==='timesheets.submit')CEO.salaryMonth=body.period;
   close();await refresh();toast(message);
 }
 function list(){
  root.innerHTML=`<div class="stack">
   <div class="row intro"><div><h1>${t('Timesheets','Цагийн бүртгэл')}</h1>
   <p class="muted">${manager?t('Prepare hours for CEO review. Export the manager file when finished.','Цагаа бүртгээд захиралд хянуулахаар файл үүсгэнэ үү.'):admin?t('Review monthly hours before preparing payroll.','Цалин бодохоос өмнө сарын цагийг шалгана уу.'):t('Submit a single timesheet for each month.','Сар бүр нэг удаа цагийн бүртгэл илгээнэ.')}</p></div>
   <div class="actions">${admin&&!manager?'<button data-attendance>'+icon('budgetimport')+t('Import attendance','Ирц оруулах')+'</button>':''}
   <button class="primary" data-new>${icon('plus')}${t('New timesheet','Шинэ бүртгэл')}</button></div></div>
   ${!manager&&s.time_requests?.items?'<div data-change-inbox></div>':''}
   <div class="grid4 metrics" data-stats></div>
   <section class="panel stack"><div class="ts-tools"><h2>${t('Monthly register','Сарын бүртгэл')}</h2>
   <input type="search" aria-label="${who}" placeholder="${t('Name, code, company or department','Нэр, код, компани эсвэл хэлтэс')}">
   <select aria-label="${month}" data-period>${option('',t('All months','Бүх сар'))}${[...new Set([current,...(inSalary&&CEO.salaryMonth?[CEO.salaryMonth]:[]),...sheets.map(r=>r.period),...payEntries.map(r=>r.period)])].sort().reverse().map(v=>option(v,v)).join('')}</select>
   <select aria-label="${t('Status','Төлөв')}" data-state>${option('',t('All statuses','Бүх төлөв'))}${Object.entries(status).map(([k,v])=>option(k,v)).join('')}</select>
   ${inSalary?'<div data-ts-excel></div>':''}</div>
   <div data-register></div><div class="row"><small class="muted" data-count></small><button class="small" data-export>${icon('download')}${t('Export register CSV','Жагсаалт CSV татах')}</button></div>
   </section></div>`;
  const q=x=>root.querySelector(x);
  CEO.requestInbox(ctx);
  if(inSalary){
   const picker=q('[data-period]');
   picker.value=CEO.salaryMonth||'';
   picker.onchange=()=>{CEO.salaryMonth=picker.value};
  }
  if(q('[data-attendance]'))q('[data-attendance]').onclick=()=>go('attendance');
  q('[data-new]').onclick=()=>people.length?edit():go(inSalary?'salaryemployees':'hr','new');
  if(!people.length)q('[data-new]').textContent=t('Add an employee first','Эхлээд ажилтан нэмнэ үү');
  const filter=()=>{
   const search=q('.ts-tools input').value.trim().toLocaleLowerCase(), period=q('[data-period]').value, state=q('[data-state]').value;
   const rows=sheets.filter(r=>(!state||r.status===state)&&(!period||r.period===period)&&(r.name+' '+staffDetails(r.person,r.dept)).toLocaleLowerCase().includes(search));
   const approved=rows.filter(r=>r.status==='approved');
   q('[data-stats]').innerHTML=card(status.submitted,rows.filter(r=>r.status==='submitted').length)+card(status.returned,rows.filter(r=>r.status==='returned').length)+card(t('Approved regular hours','Баталсан үндсэн цаг'),sum(approved,'hours'))+card(t('Approved overtime','Баталсан илүү цаг'),sum(approved,'overtime'));
   q('[data-register]').innerHTML=rows.map((r,i)=>`<button class="ts-item" data-open="${i}">
     <span><b>${e(r.name)}</b><small>${e(staffDetails(r.person,r.dept))} · v${r.rev}</small>
       <small data-ts-days>${daysWorked} · ${num(r.days)}${r.otherBranchDays?' · '+branchDays+' · '+num(r.otherBranchDays):''}</small></span><b>${e(r.period)}</b>
     <span>${num(r.hours)} <small>${regular}</small></span><span>${num(r.overtime)} <small>${extra}</small></span>
     ${chip(r)}${icon('chevron')}</button>`).join('')||'<p class="dash-empty">'+t('No timesheets here. Use New timesheet to upload Excel, CSV or enter hours.','Бүртгэл алга. Шинэ бүртгэл нээж Excel, CSV оруулах эсвэл цагаа бичнэ үү.')+'</p>';
   q('[data-count]').textContent=rows.length+' / '+sheets.length;
   root.querySelectorAll('[data-register] [data-open]').forEach(b=>b.onclick=()=>guard(b,()=>historyView(rows[+b.dataset.open])));
   const excel=q('[data-ts-excel]');
   if(excel){
    // A register filter must never download the full payroll by surprise.
    const whole=period&&!search&&!state&&payEntries.some(r=>r.period===period);
    const single=!whole&&rows.length===1&&linkedPay(rows[0]);
    if(whole||single){
     const label=single?t('Excel payslip','Цалингийн хуудас Excel'):t('Monthly Excel','Сарын Excel');
     const title=label+' · '+(single?e(single.name)+' · '+single.period:t('All payslips, including drafts','Ноорог болон баталсан бүх цалин')+' · '+period);
     excel.innerHTML=`<button class="small" title="${title}" aria-label="${title}">${icon('download')}${label}</button>`;
     excel.querySelector('button').onclick=ev=>CEO.salary.downloadExcel(ctx,ev.currentTarget,single?single.period:period,whole?null:single);
    }else{
     const hint=!payEntries.length?t('Save payroll to enable Excel.','Цалин хадгалсны дараа Excel татна.'):
      !period?t('Select a month for salary Excel.','Цалингийн Excel татах сараа сонгоно уу.'):
      !payEntries.some(r=>r.period===period)?t('No saved payslips this month.','Энэ сард хадгалсан цалин алга.'):
      t('Clear filters for monthly Excel.','Сарын Excel татахын тулд шүүлтүүрээ арилгана уу.');
     excel.innerHTML=`<small class="muted">${hint}</small>`;
    }
   }
   q('[data-export]').disabled=!rows.length;
   q('[data-export]').onclick=()=>csv('Timesheets',[[who,t('Department','Хэлтэс'),month,daysWorked,branchDays,regular,extra,t('Status','Төлөв'),'Version','ID'],...rows.map(r=>[r.name,r.dept,r.period,r.days,r.otherBranchDays||0,r.hours,r.overtime,status[r.status],r.rev,r.id])]);
  };
  root.querySelectorAll('.ts-tools input,.ts-tools select').forEach(el=>el.oninput=filter);filter();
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
   const pending=s.time_requests?.items?.find(item=>item.sheetId===r.id&&item.status==='pending');
   const payslip=s.payroll?.entries?.find(p=>p.person===r.person&&p.period===r.period);
   const pay=latest&&admin&&!manager&&r.status==='approved'&&person(r.person);
   const linked=latest&&linkedPay(r);
   detail.innerHTML=`<div class="row"><div class="actions">${chip(r)}<small>${e(r.actor)} · ${new Date(r.updated).toLocaleString(t('en-GB','mn-MN'),{timeZone:'Asia/Ulaanbaatar'})}</small></div>
    <div class="actions">${linked?`<button class="small" data-slip-excel>${icon('download')}${t('Excel payslip','Цалингийн хуудас Excel')}</button>`:''}
    <button class="small" data-csv>${icon('download')}CSV</button></div></div>
    ${r.reason?'<div class="privacy ts-note">'+e(r.reason)+'</div>':''}${summary(r)}${table(r)}
    ${latest&&pending?`<button data-view-request>${t('Compare pending changes','Ирсэн засварыг харьцуулах')}</button>`:''}
    ${!admin&&latest&&!pending&&s.time_requests?.items&&r.status!=='returned'?
     `<button class="primary" data-correction>${t('Request changes','Засвар хүсэх')}</button>`:''}
    ${latest&&r.status==='returned'&&!pending&&person(r.person)?'<button class="primary" data-edit>'+t('Correct and resubmit','Засаад дахин илгээх')+'</button>':''}
    ${pay?(payslip?.status==='final'?'<div class="privacy">'+t('Payroll already locked for this month.','Энэ сарын цалинг баталсан.')+'</div>':'<button class="primary" data-pay>'+t('Review in payroll','Цалин бодох')+'</button>'):''}
    ${review&&!pending?`<label>${t('Review note · required when returning','Тайлбар · буцаахад заавал бичнэ')}<textarea maxlength="500"></textarea></label>
    <small class="muted">${t('Approval locks these hours. Payroll is reviewed separately.','Баталсан цагийг өөрчлөхгүй. Цалинг тусад нь шалгана.')}</small>
    <div class="row"><button data-action="return">${t('Return for correction','Засуулахаар буцаах')}</button>
    <button class="primary" data-action="approve">${t('Approve hours','Цаг батлах')}</button></div>`:''}`;
   if(linked)detail.querySelector('[data-slip-excel]').onclick=ev=>CEO.salary.downloadExcel(ctx,ev.currentTarget,r.period,linked);
   detail.querySelector('[data-csv]').onclick=()=>csv('Timesheet-'+r.period+'-v'+r.rev,sheetCSV(r));
   const revise=detail.querySelector('[data-edit]'),payButton=detail.querySelector('[data-pay]');
   const correction=detail.querySelector('[data-correction]'),view=detail.querySelector('[data-view-request]');
   if(correction)correction.onclick=()=>{close();OyuChanges.edit(ctx,r,list)};
   if(view)view.onclick=()=>guard(view,()=>OyuChanges.review(ctx,pending.id,admin));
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
  const initial=old?.period||(inSalary&&CEO.salaryMonth)||current;
  root.innerHTML=`<form class="stack ts-edit"><div class="row"><div><div class="eyebrow">${t('01 · Record hours','01 · Цаг оруулах')}</div><h1>${old?t('Correction','Засвар'):t('New timesheet','Шинэ бүртгэл')}</h1></div>
    <button type="button" data-back>${t('Cancel','Цуцлах')}</button></div>
    ${old?'<p class="privacy ts-note">'+e(old.reason)+'</p>':''}
    <section class="panel stack">
     <div class="grid2"><label>${who}<select data-person ${!admin||old?'disabled':''}>${people.map(p=>option(p.id,p.name+' · '+staffDetails(p.id,p.dept),pid)).join('')}</select></label>
     <label>${month}<input data-month type="month" required pattern="[0-9]{4}-[0-9]{2}" placeholder="YYYY-MM" value="${initial}" ${old?'disabled':''}></label></div>
     ${s.timesheets.branchCounts?`<div class="at-branch-count">
       <label>${branchDays}<input type="number" name="otherBranchDays" data-branch-count min="0" max="31" step="1" inputmode="numeric" value="${old?.otherBranchDays||0}"></label>
       <div><small class="muted">${t('Enter the total for the month, including dated branch days. Leave the work log blank if all days were at another branch.','Огноотой бүртгэсэн өдрийг багтаасан сарын нийлбэрийг оруулна. Бүх өдрийг өөр салбарт ажилласан бол доорх бүртгэлийг хоосон үлдээнэ.')}</small>
        <small data-count-info></small></div>
     </div>`:''}
     <div data-conflict hidden class="privacy"></div>
     <div class="ts-upload"><div><h3>${t('Upload Excel or CSV','Excel эсвэл CSV оруулах')}</h3>
      <p class="muted">${t('Use the template or enter hours below. Import replaces the lines in this editor.','Загвар ашиглах эсвэл доор цагаа оруулна уу. Файл оруулахад доорх мөрүүд солигдоно.')}</p></div>
      <div class="actions"><button type="button" data-template>${icon('download')}${t('CSV template','CSV загвар')}</button>
      <button type="button" data-load class="primary">${t('Choose file','Файл сонгох')}</button></div>
      <input type="file" accept=".csv,.tsv,.xlsx" hidden></div>
    </section>
    <section class="panel stack"><div class="row"><h2>${t('Work log','Ажлын бүртгэл')}</h2><span class="chip" data-total aria-live="polite"></span></div>
     <small class="muted">${t('Enter paid hours (7.5 = 7 h 30 min) or use clock times for a same-day shift.','Цалинтай цагаа оруулна уу (7.5 = 7 цаг 30 минут). Эсвэл нэг өдрийн ирсэн, явсан цагаар бодно.')}
      ${withClient?t('Use a separate row for each client or budget. Times must not overlap.','Харилцагч, төсөв тус бүрд шинэ мөр үүсгэнэ. Цагууд давхцахгүй байна.'):t('Use separate lines for different budgets.','Төсөв тус бүрд шинэ мөр үүсгэнэ.')}</small>
     <details data-ids><summary>${t('Budget IDs for spreadsheets','Хүснэгтэд оруулах төсвийн дугаар')}</summary><div class="tablewrap"></div></details>
     <div data-lines></div>
     <div class="row"><button type="button" data-add>${icon('plus')}${t('Add row','Мөр нэмэх')}</button>
     <button class="primary" type="submit">${t('Preview timesheet','Бүртгэл шалгах')}${icon('chevron')}</button></div>
    </section></form>`;
  const q=x=>root.querySelector(x), employee=q('[data-person]'), period=q('[data-month]'), lines=q('[data-lines]'), file=q('[type=file]');
  const count=q('[data-branch-count]');
  const hasWork=r=>!!(r.date||r.otherBranch||r.workFromHome||r.client?.trim()||r.note||r.budgetId||r.hours||Number(r.overtime)||r.clockIn!==undefined);
  const budgets=()=>s.requests.filter(r=>r.plan.dept===person(employee.value)?.dept&&['closed','approved'].includes(r.status));
  const budgetOptions=value=>option('',t('No budget','Төсөвгүй'))+budgets().map(r=>option(r.id,r.plan.title+' · '+r.plan.date,value)).join('');
  const getRows=()=>Array.from(lines.children,line=>{
   const value=k=>line.querySelector('[name="'+k+'"]').value;
   const record=Object.fromEntries(header.map(k=>[k,value(k)]));
   if(line.querySelector('[data-clock-toggle]').checked){
    record.clockIn=value('clockIn'); record.clockOut=value('clockOut'); record.breakMinutes=Number(value('breakMinutes'));
   }
   if(line.dataset.branch!==undefined){
    record.otherBranch=true;record.branchName=line.dataset.branch;
   }
   if(line.dataset.home && !record.clockIn){
    record.workFromHome=true;
    record.includeMeal=line.dataset.home==='meal';
   }
   return record;
  });
  const total=()=>{
   const rows=getRows();
   let dayInfo='';
   if(count){
    const localDates=new Set(rows.filter(r=>r.date&&!r.otherBranch).map(r=>r.date));
    const dated=rows.filter(r=>r.otherBranch).length, n=Number(count.value);
    const max=period.value?new Date(Date.UTC(+period.value.slice(0,4),+period.value.slice(5),0)).getUTCDate():31;
    count.min=dated;count.max=Math.max(0,max-localDates.size);count.required=dated>0;
    const message=q('[data-count-info]');
    message.className=count.validity.valid?'':'at-alert';
    message.textContent=count.validity.valid?
     t('Dated branch days','Огноотой өдрийн тоо')+' · '+dated+' · '+t('No local pay or meals','Энд цалин, хоолны мөнгө бодохгүй'):
     t(`Enter a whole number from ${dated} to ${count.max}.`,`${dated}–${count.max} хооронд бүхэл тоо оруулна уу.`);
    // A blank row must not force a worker to invent a local shift.
    rows.forEach((r,i)=>{
      const optional=n>0&&!hasWork(r);
      for(const key of ['date','hours','overtime'])lines.children[i].querySelector('[name='+key+']').required=!optional;
    });
    dayInfo=daysWorked+' '+num(localDates.size+(count.validity.valid?n:dated))+' · ';
   }
   q('[data-total]').textContent=dayInfo+regular+' '+num(rows.reduce((s,r)=>s+Number(r.hours),0))+' · '+extra+' '+num(rows.reduce((s,r)=>s+Number(r.overtime),0));
  };
  function add(r={}){
   if(lines.children.length>=124)return toast(t('Limit of 124 rows.','124 мөрийн хязгаарт хүрсэн.'));
   const line=document.createElement('div');line.className=withClient?'ts-day ts-client-row':'ts-day';
   if(r.workFromHome)line.dataset.home=r.includeMeal===false?'no-meal':'meal';
   const input=(nm,label,attrs,v)=>'<label>'+label+'<input required name="'+nm+'" '+attrs+' value="'+e(v)+'"></label>';
   const attrs='type="number" min="0" max="24" step="0.01"';
   line.innerHTML=input('date',day,'type="date"',r.date)+input('hours',regular,attrs,r.hours)+input('overtime',extra,attrs,r.overtime??0)+
    (withClient?'<label class="ts-client">'+client+'<input name="client" maxlength="120" autocomplete="off" placeholder="'+t('Optional','Заавал биш')+'" value="'+e(r.client||'')+'"></label>':'')+
    '<label class="ts-work">'+note+'<input maxlength="500" name="note" value="'+e(r.note)+'"></label><label class="ts-budget">'+budget+'<select name="budgetId">'+budgetOptions(r.budgetId)+'</select></label>'+
    '<button class="small ghost" type="button" aria-label="'+t('Remove row','Мөр хасах')+'">'+icon('close')+'</button>'+
    '<label class="ts-clock-toggle"><input type="checkbox" data-clock-toggle '+(r.clockIn?'checked':'')+'>'+t('Use clock times','Ирсэн, явсан цагаар бодох')+'</label>'+
    '<div class="ts-clock" hidden>'+input('clockIn',clockIn,'type="time" step="60"',r.clockIn)+input('clockOut',clockOut,'type="time" step="60"',r.clockOut)+
    input('breakMinutes',pause,'type="number" min="0" max="1439" step="1"',r.breakMinutes??30)+
    '<small class="muted">'+t('Regular hours exclude the break and overtime. Set the break to 0 if fully paid.','Үндсэн цагаас завсарлага, илүү цагийг хасна. Завсарлага цалинтай бол 0 гэж оруулна уу.')+'</small></div>';
   const field=k=>line.querySelector('[name="'+k+'"]');
   const toggle=line.querySelector('[data-clock-toggle]'), hours=field('hours'), ot=field('overtime');
   const start=field('clockIn'), end=field('clockOut'), rest=field('breakMinutes');
   const calculate=()=>{
    end.setCustomValidity('');rest.setCustomValidity('');ot.setCustomValidity('');
    if(!toggle.checked)return;
    hours.value='';
    if(!start.value||!end.value||!rest.value||!rest.validity.valid||!ot.value||!ot.validity.valid)return;
    const duration=(end.valueAsNumber-start.valueAsNumber)/60000;
    if(duration<=0)return end.setCustomValidity(t('Enter a later time on the same day.','Тухайн өдрийн ирсэн цагаас хойших цаг оруулна уу.'));
    if(duration<=rest.valueAsNumber)return rest.setCustomValidity(t('Break must be shorter than the shift.','Завсарлага ажлын хугацаанаас богино байна.'));
    const paid=Math.round((duration-rest.valueAsNumber)*100/60);
    const regularHours=paid-Math.round(ot.valueAsNumber*100);
    if(regularHours<0)return ot.setCustomValidity(t('Overtime exceeds paid hours.','Илүү цаг нь цалинтай цагаас их байна.'));
    hours.value=regularHours/100;
   };
   let manual=hours.value;
   function setMode(){
    if(toggle.checked)manual=hours.value;else hours.value=manual;
    hours.readOnly=toggle.checked;
    line.querySelector('.ts-clock').hidden=!toggle.checked;
    for(const k of clockFields)field(k).disabled=!toggle.checked;
    calculate();
   }
   line.oninput=ev=>{
    if(ev.target===toggle)setMode();
    else if(clockFields.includes(ev.target.name)||ev.target===ot)calculate();
   };
   setMode();
   if(r.otherBranch){
    line.dataset.branch=r.branchName||'';
    hours.readOnly=ot.readOnly=true;
    field('budgetId').disabled=toggle.disabled=true;
    toggle.hidden=true;toggle.parentElement.lastChild.textContent=t('Other branch · ₮0','Өөр салбар · ₮0');
   }
   line.querySelector('button').onclick=()=>{
    if(count&&r.otherBranch)count.value=Math.max(0,Number(count.value)-1);
    line.remove();total();
   };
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
   if((Number(count?.value)||getRows().some(hasWork))&&!confirm(t('Switching employees clears the work log. Continue?','Ажилтан солиход оруулсан мөрүүд арилна. Үргэлжлүүлэх үү?'))){employee.value=lastEmployee;return}
   lastEmployee=employee.value;if(count)count.value=0;replace([{}]);check();
  };
  if(count)count.oninput=total;
  period.onchange=()=>{check();total()};check();
  lines.oninput=total;
  q('[data-add]').onclick=()=>{add();total()};
  q('[data-back]').onclick=list;
  q('[data-template]').onclick=()=>csv('Timesheet-template-'+period.value,[header,[period.value+'-01',8,0,t('Example · replace this row','Жишээ · энэ мөрийг солино уу'),'',...(withClient?['']:[])]]);
  q('[data-load]').onclick=()=>file.click();
  const base=()=>({person:employee.value,period:period.value,rev:old?.rev||0,
   ...(count?{otherBranchDays:Number(count.value)}:{})});
  file.onchange=()=>{
   const chosen=file.files[0];file.value='';if(!chosen)return;
   if(count&&!count.reportValidity())return;
   if(getRows().some(hasWork)&&!confirm(t('Replace the work log with this file?','Одоогийн мөрүүдийг файлын мэдээллээр солих уу?')))return;
   const form=q('form'), request=base();
   // Let the file supply the total if the editor has no branch days yet.
   if(request.otherBranchDays===0)delete request.otherBranchDays;
   guard(q('[data-load]'),async()=>{
    form.inert=true;
    try{
     const result=await api({...request,action:'timesheets.preview',file:await CEO.sheetFile(chosen)});
     if(!form.isConnected)return;
     if(count)count.value=result.otherBranchDays||0;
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
     const rows=request.otherBranchDays?getRows().filter(hasWork):getRows();
     const result=await api({...request,action:'timesheets.preview',rows});
     if(form.isConnected)preview(result,request);
    }finally{form.inert=false}
   });
  };
  replace(old?.rows||[{}]);
 }
 function preview(r,request,review){
   const panel=modal(t('02 · Review and submit','02 · Шалгаж илгээх'),`<div class="stack">
    <h3>${e(person(request.person).name)} · ${e(request.period)}</h3>
    ${review?'<p class="ts-note">'+e(review.caption)+'</p>':''}${summary(r)}${table(r)}
    <p class="muted">${t('Corrections after submission need owner approval.','Илгээсний дараа засварыг захирал батална.')}</p>
    <div class="row"><button data-edit>${t('Back to editing','Засварлах')}</button>
    <button data-send class="primary">${manager?t('Save for export','Экспортод хадгалах'):t('Submit for approval','Батлуулахаар илгээх')}</button></div></div>`);
   panel.querySelector('[data-edit]').onclick=close;
   const b=panel.querySelector('[data-send]');
   b.onclick=()=>guard(b,async()=>{
    await save({...request,action:'timesheets.submit',rows:r.rows,otherBranchDays:r.otherBranchDays},manager?t('Saved locally. Export to share with your CEO.','Хадгалагдлаа. Захиралд өгөхийн тулд экспорт хийнэ үү.'):t('Timesheet submitted.','Бүртгэл илгээгдлээ.'));
    review?.onSubmitted();
   });
  }
 if(ctx.attendanceReview&&admin&&!manager){
  const {sheet,request}=ctx.attendanceReview;
  return preview(sheet,request,ctx.attendanceReview);
 }
 if(id&&person(id))edit(id);
 else{
  list();
  const target=sheets.find(r=>r.id===id);
  if(target)historyView(target).catch(err=>toast(err.message));
 }
};
})();
