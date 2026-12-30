/* Browser-only review of plain-text terminal logs. The timesheet API receives
   just the reviewed daily intervals, never the raw file or terminal flags. */
(()=>{
 'use strict';
 let batch=null;
 CEO.clearAttendance=()=>{batch=null};
 window.addEventListener('beforeunload',ev=>{
  if(batch?.dirty){ev.preventDefault();ev.returnValue=''}
 });
 const minutes=clock=>/^\d\d:\d\d$/.test(clock)?+clock.slice(0,2)*60 + +clock.slice(3):NaN;
 function check(day){
  const {clockIn,clockOut,breakMinutes,overtime,skipped,confirmed,issue}=day;
  if(skipped)return {skipped:true};
  if(day.otherBranch)return {regular:0,extra:0};
  if(day.workFromHome)return {regular:Math.round(day.hours*100),extra:Math.round(day.overtime*100)};
  const duration=minutes(clockOut)-minutes(clockIn);
  if(!Number.isFinite(duration))return {error:'missing'};
  if(duration<=0)return {error:'order'};
  if(breakMinutes===''||!Number.isInteger(+breakMinutes)||+breakMinutes<0||+breakMinutes>=duration)return {error:'break'};
  // Same hundredths-of-an-hour arithmetic as timesheets._attendance.
  const total=Math.round((duration-breakMinutes)*100/60),extra=Math.round(overtime*100);
  if(!/^\d+(?:\.\d{1,2})?$/.test(String(overtime))||extra>total)return {error:'overtime'};
  if(!confirmed&&(issue||duration<60||duration>840))return {error:'check'};
  return {regular:total-extra,extra};
 }
 function branchStats(group,period,sheet){
  const dated=group.days.filter(d=>!d.skipped&&d.otherBranch).length;
  const local=group.days.filter(d=>!d.skipped&&!d.otherBranch).length;
  const max=new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).getUTCDate()-local;
  const count=sheet?.otherBranchDays??group.branchTotal??dated;
  return {dated,max,count,invalid:!Number.isInteger(count)||count<dated||count>max};
 }
 function groupStats(group,period,sheet){
  const totals={pending:0,ready:0,skipped:0,regular:0,extra:0};
  for(const day of group.days){
   const result=check(day);
   if(result.skipped)totals.skipped++;
   else if(result.error)totals.pending++;
   else {totals.ready++;totals.regular+=result.regular;totals.extra+=result.extra}
  }
  const branches=branchStats(group,period,sheet);
  if(branches.invalid)totals.pending++;
  else totals.ready+=branches.count-branches.dated;
  return {...totals,branches};
 }
 CEO.pages.attendance=ctx=>{
  const {s,t,root,esc:e,num,icon,toast,api,refresh,go,modal,close}=ctx;
  if(!s.user.admin||s.manager)return;
  const {parse,decode,summarize}=CEO.attlog;
  const q=sel=>root.querySelector(sel);
  const title=t('Attendance import','Ирц оруулах'),pick=t('Choose file','Файл сонгох'),paste=t('Paste text','Текст оруулах');
  const employee=t('Employee','Ажилтан'),review=t('Needs review','Шалгах'),ready=t('Ready','Бэлэн');
  const skip=t('Skip day','Өдөр алгасах'),excluded=t('Skipped','Алгассан'),hrs=t('h','ц');
  const home=t('Work from home','Гэрээс ажилласан'),addHome=t('Add home day','Гэрээс ажилласан өдөр нэмэх');
  const branch=t('Other branch','Өөр салбар'),addBranch=t('Add branch day','Өөр салбарт ажилласан өдөр нэмэх');
  const branchLabel=t('Other branch days','Өөр салбарт ажилласан өдөр');
  const branchHint=t('Total for the month, including dated branch days. No local pay or meals.',
   'Огноотой бүртгэсэн өдрийг багтаасан сарын нийлбэр. Энд цалин, хоолны мөнгө бодохгүй.');
  const canCount=!!s.timesheets.branchCounts;
  const withClient=!!s.timesheets.clientField,client=t('Client','Харилцагч');
  const clientInput=day=>withClient?`<label class="at-client">${client}<input name="client" maxlength="120" autocomplete="off"
   value="${e(day?.client||'')}" placeholder="${t('Optional','Заавал биш')}"></label>`:'';
  const manualLabel=t('Manual days','Гараар оруулсан өдөр');
  const active=s.hr.records.filter(r=>r.active).sort((a,b)=>a.name.localeCompare(b.name));
  const person=id=>active.find(r=>r.person===id);
  const desc=r=>[r.name,r.code,r.company,r.dept].filter(Boolean).join(' · ');
  const deviceLabel=code=>t('ID ','Дугаар ')+code;
  const opt=(val,name,value)=>`<option value="${e(val)}" ${val===value?'selected':''}>${e(name)}</option>`;
  const display=v=>num(v/100)+' '+hrs;
  const warnings={
   single:t('One scan','Нэг бүртгэл'),multiple:t('Multiple scans','Олон бүртгэл'),
   short:t('Short shift','Богино ээлж'),long:t('Long shift','Урт ээлж'),
   missing:t('Enter both times','Хоёр цагийг оруулна уу'),order:t('Check the time order','Цагийн дарааллыг шалгана уу'),
   break:t('Check the break','Завсарлагаа шалгана уу'),overtime:t('Check overtime','Илүү цагаа шалгана уу'),
   check:t('Confirm times','Цагаа баталгаажуулна уу')
  };
  const fileHint=t('One scan per line with employee ID, date and time.','Мөр бүрд ажилтны дугаар, огноо, цаг байна.');
  const askDiscard=(retainClients=false)=>!batch?.dirty||confirm(retainClients?
   t('Keep clients for matching days and discard other unsaved changes?','Тохирох өдрүүдийн харилцагчийг хадгалж, бусад хадгалаагүй өөрчлөлтийг устгах уу?'):
   t('Discard your unsubmitted attendance changes?','Илгээгээгүй ирцийн өөрчлөлтийг устгах уу?'));
  const sourceKey=(device,code)=>JSON.stringify(['oyudent-attendance',s.user.id,device,code]);
  const codes=new Map(active.filter(r=>r.code).map(r=>[r.code.toLowerCase(),r.person]));
  const terminalKey=code=>JSON.stringify(['oyudent-terminal',s.user.id,code]);
  function mapped(device,code){
   try{
    const id=localStorage.getItem(sourceKey(device,code));
    if(id)return person(id)?id:'';
    const previous=localStorage.getItem(terminalKey(code));
    if(device&&previous&&previous!==device)return '';
   }catch{}
   return codes.get(code.toLowerCase())||'';
  }
  function dirty(g){batch.dirty=g.dirty=true}
  function submitted(g,payrollSaved=true){
   if(!g.manualOnly)try{
    localStorage.setItem(sourceKey(batch.device,g.code),g.person);
    if(batch.device)localStorage.setItem(terminalKey(g.code),batch.device);
   }catch{toast(t('Saved. Match this ID again next month.','Хадгаллаа. Дараагийн сард дугаарыг дахин холбоно уу.'))}
   if(payrollSaved){delete g.advancePaid;delete g.advanceDate}
   g.dirty=!!g.advancePaid;
   batch.dirty=[...batch.reviews.values()].some(m=>m.list.some(group=>group.dirty));
  }
  function rows(g){
   return g.days.filter(d=>!d.skipped).map(d=>{
    const row={date:d.date,budgetId:''};
    if(withClient&&d.client?.trim())row.client=d.client.trim();
    if(d.otherBranch)return {...row,otherBranch:true,branchName:d.branchName||'',hours:0,overtime:0,note:branch+(d.branchName?' · '+d.branchName:'')};
    if(d.workFromHome)return {...row,hours:d.hours,overtime:d.overtime,workFromHome:true,includeMeal:d.includeMeal,
     note:home+(d.includeMeal?'':' · '+t('No meal','Хоолгүй'))};
    return {...row,clockIn:d.clockIn,clockOut:d.clockOut,breakMinutes:+d.breakMinutes,overtime:+d.overtime,
     note:t('Attendance','Ирц')+' · '+deviceLabel(g.code)+(d.confirmed?' · '+t('Checked','Шалгасан'):'')};
   });
  }
  function load(text,name=''){
   const {punches,invalid,duplicates}=parse(text);
   if(invalid.length)throw Error(t('Fix the unreadable lines and try again. Lines ','Уншиж чадаагүй мөрүүдийг засаад дахин оруулна уу. Мөр ')+
    invalid.slice(0,8).map(row=>row.line).join(', ')+(invalid.length>8?' … ('+invalid.length+')':''));
   const device=name.match(/^(.+?)_attlog(?:[ ._(-]|$)/i)?.[1]||'';
   const months=new Map();
   for(const scan of punches){
    const key=scan.date.slice(0,7);
    if(!months.has(key))months.set(key,new Map());
    const groups=months.get(key);
    if(!groups.has(scan.code))groups.set(scan.code,[]);
    groups.get(scan.code).push(scan);
   }
   const periods=[...months.keys()].sort().reverse();
   const reviews=new Map();
   const sameSource=withClient&&batch&&batch.device===device&&(device||batch.name===name);
   let retained=false;
   for(const [period,groups] of months){
    if(groups.size>1000)throw Error(t('Split this export into smaller groups of employees.','Ажилтны жагсаалтыг жижиг хэсгүүдэд хуваана уу.'));
    const all=[...groups].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true}));
    const list=all.map(([code,scans])=>({
     code,person:mapped(device,code),count:scans.length,days:summarize(scans,30).map(day=>({...day,overtime:0}))
    }));
    // Keep client labels only in memory and only for the same terminal, worker and day.
    if(sameSource){
     const previous=new Map(batch.reviews.get(period)?.list.map(g=>[g.code,g]));
     for(const g of list){
      const prior=previous.get(g.code);
      if(!g.person||prior?.person!==g.person)continue;
      for(const day of g.days){
       const match=prior.days.find(d=>d.date===day.date&&d.times&&!d.skipped&&d.client?.trim());
       if(!match)continue;
       day.client=match.client;
       if(prior.dirty)retained=g.dirty=true;
      }
     }
    }
    reviews.set(period,{list,selected:0,pause:30});
   }
   if(!askDiscard(retained))return;
   batch={name,device,periods,period:[CEO.salaryMonth,ctx.id].find(p=>periods.includes(p))||periods[0],reviews,duplicates,dirty:retained};
   close();draw();
  }
  function pasteLog(){
   const box=modal(paste,`<div class="stack"><label>${fileHint}
    <textarea rows="9" spellcheck="false" placeholder="ID    YYYY-MM-DD HH:MM:SS" maxlength="8388608"></textarea></label>
    <button class="primary" data-read>${t('Review scans','Ирц шалгах')}${icon('arrow')}</button></div>`);
   box.querySelector('[data-read]').onclick=()=>{
    try{load(box.querySelector('textarea').value)}catch(err){toast(err.message)}
   };
   box.querySelector('textarea').focus();
  }
  async function readFile(file){
   if(!file)return;
   const page=q('.at-page');
   page.inert=true;
   try{
    if(file.size>8388608||file.size===0)throw Error(t('Choose a nonempty file up to 8 MB.','8 МБ хүртэлх хоосон бус файл сонгоно уу.'));
    const bytes=await file.arrayBuffer();
    if(page.isConnected)load(decode(bytes),file.name);
   }catch(err){toast(err.message)}finally{page.inert=false}
  }
  function draw(){
   root.innerHTML=`<div class="stack at-page">
    <div class="row intro"><h1>${title}</h1><div class="actions">
     ${batch?`<button class="small" data-pick>${icon('budgetimport')}${t('New file','Шинэ файл')}</button>
      <button class="small ghost" data-clear>${t('Clear review','Шалгаж буйг цэвэрлэх')}</button>`:''}
     <button class="small" data-register>${icon('timesheets')}${t('Timesheets','Цагийн бүртгэл')}</button>
    </div></div>
    <input type="file" hidden accept=".dat,.txt,.tsv,text/plain" aria-label="${pick}">
    ${batch?'<div class="stack" data-review></div>':`<section class="panel at-drop stack">
     <span class="at-symbol">${icon('budgetimport')}</span>
     <div><h2>${t('Drop your monthly clock file here','Сарын ирцийн файлаа энд чирж оруулна уу')}</h2>
     <p class="muted">.dat · .txt · .tsv &nbsp; / &nbsp; 8 MB</p></div>
     <div class="actions"><button class="primary" data-pick>${pick}</button>
      <button data-paste>${paste}</button></div>
     <small class="muted">${fileHint}</small>
     </section>
     <div class="at-steps">${[
      [t('Match employees','Ажилтантай холбох'),t('Connect each clock ID to an employee in Salary.','Төхөөрөмжийн дугаарыг ажилтантай холбоно.')],
      [t('Check the hours','Цагаа шалгах'),t('Review missing scans and adjust the 30-minute break.','Дутуу бүртгэл болон 30 минутын завсарлагыг шалгана.')],
      [t('Review salaries','Цалин шалгах'),t('Save the monthly workdays to preview all matched employees and their remaining pay.','Ажлын өдрөө хадгалаад холбосон бүх ажилтны олгох цалинг шалгана.')]
     ].map(([head,body],i)=>`<div class="panel"><span class="eyebrow">0${i+1}</span><h3>${head}</h3><p class="muted">${body}</p></div>`).join('')}</div>`}
   </div>`;
   const input=q('input[type=file]');
   q('[data-register]').onclick=()=>go('timesheets');
   q('[data-pick]').onclick=()=>input.click();
   input.onchange=()=>{const f=input.files[0];input.value='';readFile(f)};
   if(batch){
    q('[data-clear]').onclick=()=>{if(askDiscard()){batch=null;draw()}};
    showMonth();
   }else{
    q('[data-paste]').onclick=pasteLog;
    const drop=q('.at-drop');
    drop.ondragover=ev=>{ev.preventDefault();drop.classList.add('at-over')};
    drop.ondragleave=()=>drop.classList.remove('at-over');
    drop.ondrop=ev=>{
     ev.preventDefault();drop.classList.remove('at-over');
     if(ev.dataTransfer.files.length!==1)return toast(t('Choose one file.','Нэг файл сонгоно уу.'));
     readFile(ev.dataTransfer.files[0]);
    };
   }
  }
  let updatePayroll;
  function showMonth(){
   const {periods,period,reviews,name,duplicates}=batch;
   CEO.salaryMonth=period;
   const month=reviews.get(period),{list}=month;
   const days=list.flatMap(g=>g.days),count=list.reduce((n,g)=>n+g.count,0);
   const repeats=days.reduce((n,d)=>n+d.repeats,0);
   const stat=(label,val,id)=>`<div><small>${label}</small><strong data-stat="${id}">${num(val)}</strong></div>`;
   q('[data-review]').innerHTML=`<section class="panel at-summary stack">
    <div class="row at-source">
     <div><b>${e(name||t('Pasted text','Оруулсан текст'))}</b>
      <small class="muted">${t('Review stays in this tab until reload.','Шинэчлэх хүртэл энэ цонхонд хадгалагдана.')}</small></div>
     <select data-month aria-label="${t('Month','Сар')}">${periods.map(p=>opt(p,p,period)).join('')}</select>
     <button class="small" data-default>${icon('timesheets')}${t('Break','Завсарлага')} · ${month.pause} ${t('min','мин')}</button>
    </div>
    <div class="at-stats">${stat(t('Scans','Бүртгэл'),count,'scans')}${stat(t('Clock IDs','Дугаар'),list.filter(g=>!g.manualOnly).length,'ids')}${stat(ready,0,'ready')}${stat(review,0,'pending')}</div>
    <small class="muted">${t('Repeat scans grouped within 60 seconds','60 секунд доторх давхардсан бүртгэл')} · ${num(repeats)}
     ${duplicates?' · '+t('Exact duplicates in file','Файлын ижил давхардал')+' '+num(duplicates):''}
     <span data-excluded></span></small>
   </section>
   ${CEO.paySchedule.markup(ctx,period)}
   <section class="panel stack at-pay" data-salaries></section>
   <div class="row"><h2>${t('Review attendance','Ирц шалгах')}</h2><div class="actions">
     <button data-add-home>${icon('plus')}${addHome}</button>
     ${canCount?`<button data-add-branch-count>${icon('plus')}${branchLabel}</button>`:''}
     <button class="small ghost" data-add-branch>${canCount?t('Add branch date','Салбарын огноо нэмэх'):addBranch}</button></div></div>
   <section class="stack at-work">
    <div class="at-devices">${list.map((g,i)=>`<button data-device="${e(g.code)}" aria-pressed="${i===month.selected}">
     <span>${g.manualOnly?manualLabel:e(deviceLabel(g.code))}</span><small></small><small></small></button>`).join('')}</div>
    <div class="panel stack at-detail"></div></section>`;
   q('[data-month]').onchange=ev=>{batch.period=ev.target.value;showMonth()};
   q('[data-default]').onclick=()=>{
    const panel=modal(t('Daily break','Өдрийн завсарлага'),`<form class="stack">
     <label>${t('Minutes deducted per shift','Ээлж бүрээс хасах минут')}<input type="number" min="0" max="1439" required value="${month.pause}"></label>
     <p class="muted">${t('Apply to all IDs this month. Individual break edits will be replaced. Submitted sheets stay unchanged.','Энэ сарын бүх дугаарт үйлчилнэ. Өдөр бүрийн зассан завсарлагыг солино. Илгээсэн бүртгэл өөрчлөгдөхгүй.')}</p>
     <button class="primary">${t('Apply to month','Сард хэрэглэх')}</button></form>`);
    panel.querySelector('form').onsubmit=ev=>{
     ev.preventDefault();month.pause=panel.querySelector('input').valueAsNumber;
     for(const g of list){
      if(conflict(g).locked)continue;
      g.dirty=true;
      for(const d of g.days){if(!d.times)continue;d.breakMinutes=month.pause;d.confirmed=false}
     }
     batch.dirty=true;close();showMonth();
    };
   };
   function select(i,jump=true){
    month.selected=i;showDevice(month);
    root.querySelectorAll('[data-device]').forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)));
    if(jump)q('.at-work').scrollIntoView({block:'start'});
   }
   root.querySelectorAll('[data-device]').forEach((button,i)=>button.onclick=()=>select(i,false));
   q('[data-add-home]').onclick=()=>manualDay(month);
   q('[data-add-branch]').onclick=()=>manualDay(month,null,true);
   if(canCount)q('[data-add-branch-count]').onclick=()=>countDialog(month);
   updatePayroll=CEO.attendancePayroll(ctx,{period,list,person,conflict,rows,select,dirty,submitted,edit:g=>addEmployee(g,true)});
   showDevice(month);
  }
  function conflict(g){
   const matches=r=>g.person&&r.person===g.person&&r.period===batch.period;
   const sheet=s.timesheets.sheets.find(matches);
   const entry=s.payroll?.entries?.find(matches);
   const final=entry?.status==='final';
   return {sheet,entry,final,locked:!!(sheet||entry)};
  }
  function addEmployee(group,edit=false){
   const taken=s.hr.records.some(r=>r.code?.toLowerCase()===group.code.toLowerCase());
   CEO.pages.hr({...ctx,payMonth:batch.period,inlineEmployee:edit?person(group.person):{code:taken?'':group.code},act:async body=>{
    try{
     const result=await api(body);
     if(!edit||!body.active){delete group.advancePaid;delete group.advanceDate}
     group.person=body.active?result.id:'';
     await refresh();return result;
    }catch(err){toast(err.message);throw err}
   }});
  }

  // Includes employees who had no scans at this branch during the whole month.
  function countDialog(month){
   if(!active.length)return toast(t('Add an employee first.','Эхлээд ажилтан нэмнэ үү.'));
   const selected=month.list[month.selected].person;
   const box=modal(branchLabel,`<form class="stack" data-count-form>
    <label>${employee}<select name="person" required>${opt('',t('Select employee','Ажилтан сонгох'),selected)}${active.map(r=>opt(r.person,desc(r),selected)).join('')}</select></label>
    <label>${branchLabel} · ${batch.period}<input type="number" name="otherBranchDays" inputmode="numeric" step="1" required></label>
    <small class="muted">${branchHint}</small>
    <small data-count-note role="status"></small>
    <button class="primary" type="submit">${t('Apply to review','Ирцэд оруулах')}</button>
   </form>`);
   const form=box.querySelector('form'),who=form.elements.person,count=form.elements.otherBranchDays;
   const save=form.querySelector('button'),note=form.querySelector('[data-count-note]');
   let group;
   function choose(){
    const id=who.value,matches=month.list.filter(g=>g.person===id);
    group=matches[0]||{person:id,code:'manual:'+id,count:0,manualOnly:true,days:[]};
    const {sheet,locked}=conflict(group);
    const b=branchStats(group,batch.period,sheet);
    count.min=matches.length?b.dated:1;count.max=b.max;count.value=b.count||'';
    count.disabled=save.disabled=!id||locked||matches.length>1;
    note.textContent=!id?'':locked?t('This month already has a timesheet or payslip.','Энэ сарын цаг эсвэл цалин бүртгэгдсэн байна.'):
     matches.length>1?t('Resolve duplicate matches first.','Давхардсан холболтыг шалгана уу.'):
     t('Dated branch days','Огноотой өдрийн тоо')+' · '+b.dated;
   }
   who.onchange=choose;choose();
   form.onsubmit=ev=>{
    ev.preventDefault();if(save.disabled||!form.reportValidity())return;
    const total=count.valueAsNumber;
    group.branchTotal=total===branchStats(group,batch.period).dated?undefined:total;
    if(!month.list.includes(group))month.list.push(group);
    if(group.manualOnly&&!group.days.length&&!group.branchTotal){
     month.list.splice(month.list.indexOf(group),1);month.selected=0;
    }else month.selected=month.list.indexOf(group);
    dirty(group);close();showMonth();
   };
  }

  function manualDay(month,old,isBranch=!!old?.otherBranch){
   const period=batch.period,selected=month.list[month.selected];
   if(!active.length)return toast(t('Add an employee first.','Эхлээд ажилтан нэмнэ үү.'));
   const end=period+'-'+new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).getUTCDate();
   const defaultHours=CEO.paySchedule.get(s,period).hoursPerDay;
   const box=modal(isBranch?branch:home,`<form class="stack" data-home-form ${isBranch?'data-branch-form':''}>
    <label>${employee}<select name="person" required ${old?'disabled':''}>
     ${opt('',t('Select employee','Ажилтан сонгох'),selected.person)}${active.map(r=>opt(r.person,desc(r),selected.person)).join('')}
    </select></label>
    <label>${t('Date worked','Ажилласан огноо')}<input name="date" type="date" required min="${period}-01" max="${end}" value="${old?.date||''}"></label>
    ${isBranch?`<label>${t('Branch name (optional)','Салбарын нэр (заавал биш)')}<input name="branchName" maxlength="100" value="${e(old?.branchName||'')}"></label>
     <small class="muted">${t('Counts as one day worked. No salary or meal allowance here. The monthly schedule stays the same.','Ажилласан нэг өдөрт тооцно. Энд цалин, хоолны мөнгө бодохгүй. Сарын хуваарь өөрчлөгдөхгүй.')}</small>`:
    `<div class="grid2">
     <label>${t('Regular hours','Энгийн цаг')}<input name="hours" type="number" min="0" max="24" step="0.01" required value="${old?.hours??defaultHours}"></label>
     <label>${t('Overtime hours','Илүү цаг')}<input name="overtime" type="number" min="0" max="24" step="0.01" required value="${old?.overtime??0}"></label>
    </div>
    <small class="muted">${t('Enter paid hours after breaks. Overtime is added separately.','Завсарлагаа хассан цагаа оруулна уу. Илүү цагийг тусад нь нэмнэ.')}</small>
    <label class="at-check"><input type="checkbox" name="meal" ${old?.includeMeal===false?'':'checked'}>${t('Include meal allowance','Хоолны мөнгө нэмэх')}</label>`}
    ${clientInput(old)}
    <small data-home-error role="alert" class="at-alert"></small>
    <div class="actions"><button class="primary" type="submit">${old?t('Save changes','Хадгалах'):isBranch?addBranch:addHome}</button>
    ${old?`<button type="button" data-home-remove>${t('Remove day','Өдөр хасах')}</button>`:''}</div>
   </form>`);
   const form=box.querySelector('form'),inputs=form.elements;
   const error=msg=>{box.querySelector('[data-home-error]').textContent=msg};
   function finish(g){
    g.flagged=false;dirty(g);close();showMonth();
   }
   if(old)box.querySelector('[data-home-remove]').onclick=()=>{
    selected.days.splice(selected.days.indexOf(old),1);
    if(selected.manualOnly&&!selected.days.length&&!selected.branchTotal){
     month.list.splice(month.selected,1);month.selected=0;
    }
    finish(selected);
   };
   form.onsubmit=ev=>{
    ev.preventDefault();
    const id=inputs.person.value,date=inputs.date.value;
    const hours=isBranch?0:+inputs.hours.value,overtime=isBranch?0:+inputs.overtime.value;
    const total=Math.round(hours*100)+Math.round(overtime*100);
    if(!isBranch&&(total<=0||total>2400))return error(t('Enter more than 0 and up to 24 hours in total.','Нийт цаг 0-ээс их, 24-өөс хэтрэхгүй байна.'));
    const groups=month.list.filter(g=>g.person===id);
    if(groups.length>1)return error(t('Resolve duplicate matches first.','Давхардсан холболтыг шалгана уу.'));
    const g=groups[0]||{person:id,code:'manual:'+id,count:0,manualOnly:true,days:[]};
    if(conflict(g).locked)return error(t('This month already has a timesheet or payslip.','Энэ сарын цаг эсвэл цалин бүртгэгдсэн байна.'));
    if(g.days.some(d=>d!==old&&d.date===date))return error(t('This date already has an entry. Review that day instead.','Тухайн өдөр бүртгэлтэй байна. Өдрийн мөрөө шалгана уу.'));
    const day=isBranch?{date,otherBranch:true,branchName:inputs.branchName.value.trim(),repeats:0}:
     {date,hours,overtime,workFromHome:true,includeMeal:inputs.meal.checked,repeats:0};
    if(withClient)day.client=inputs.client.value.trim();
    if(old)Object.assign(old,day);else g.days.push(day);
    // Once all counted days have dates, the dated records are sufficient.
    if(isBranch&&g.branchTotal<=branchStats(g,batch.period).dated)delete g.branchTotal;
    g.days.sort((a,b)=>a.date.localeCompare(b.date));
    if(!groups.length)month.list.push(g);
    month.selected=month.list.indexOf(g);finish(g);
   };
  }

  function showDevice(month){
   const {list,selected}=month,g=list[selected];
   if(!person(g.person)){g.person='';delete g.advancePaid;delete g.advanceDate}
   const {sheet,entry,final,locked}=conflict(g);
   const buttons=[...root.querySelectorAll('[data-device]')];
   const panel=q('.at-detail'),warn=t('Flagged days','Шалгах өдрүүд');
   const statuses={submitted:t('Awaiting approval','Хүлээгдэж буй'),approved:t('Approved','Баталсан'),returned:t('Returned','Буцаасан')};
   const fields=[
    ['clockIn',t('Clock in','Ирсэн цаг'),'type="time" step="60"'],
    ['clockOut',t('Clock out','Явсан цаг'),'type="time" step="60"'],
    ['breakMinutes',t('Break (min)','Завсарлага (мин)'),'type="number" step="1" min="0" max="1439"'],
    ['overtime',t('Overtime (h)','Илүү цаг'),'type="number" step=".01" min="0" max="24"']
   ];
   function dayRow(day){
    const clientInfo=day.client?`<small>${client} · ${e(day.client)}</small>`:'';
    if(day.otherBranch&&!day.times)return `<article class="at-day at-home row" data-branch-date="${day.date}">
     <div><b>${day.date.slice(5)} · ${branch} ${e(day.branchName||'')}</b>
      <small>${t('1 day worked · ₮0 salary · ₮0 meals','1 өдөр ажилласан · Цалин ₮0 · Хоол ₮0')}</small>${clientInfo}</div>
      <button class="small" data-home-edit ${locked?'disabled':''}>${t('Edit','Засах')}</button></article>`;
    if(day.workFromHome)return `<article class="at-day at-home row" data-home-date="${day.date}">
     <div><b>${day.date.slice(5)} · ${home}</b><small>${num(day.hours)} ${hrs} · ${t('Overtime','Илүү цаг')} ${num(day.overtime)} ${hrs} · ${day.includeMeal?t('Meal included','Хоолтой'):t('No meal','Хоолгүй')}</small>${clientInfo}</div>
     <button class="small" data-home-edit ${locked?'disabled':''}>${t('Edit','Засах')}</button></article>`;
    return `<article class="at-day" data-day="${day.date}">
     <div class="row at-stamp">
      <div class="actions"><b>${day.date.slice(5)}</b>
       ${day.issue?`<span class="chip gold">${warnings[day.issue]}</span>`:''}
       <label class="at-check"><input type="checkbox" data-other-branch ${day.otherBranch?'checked':''}>${branch} · ₮0</label>
       <span class="at-times">${day.times.join(' · ')}</span>
       ${locked&&!day.client?'':clientInput(day)}
      </div>
      <strong data-result></strong>
     </div>
     <div class="at-inputs">
      ${fields.map(([key,label,spec])=>`<label>${label}<input name="${key}" ${spec} required value="${e(day[key])}"></label>`).join('')}
      <div class="actions">
       ${day.issue==='single'?`<button class="small" data-swap>${t('Swap in/out','Цаг солих')}</button>`:''}
       <label class="at-check" data-check><input type="checkbox" data-confirm ${day.confirmed?'checked':''}>${t('Checked','Шалгасан')}</label>
       <label class="at-check"><input type="checkbox" data-skip ${day.skipped?'checked':''}>${skip}</label>
      </div>
     </div></article>`;
   }
   panel.innerHTML=`<div class="at-match">
    <label>${g.manualOnly?manualLabel:e(deviceLabel(g.code))} · ${employee}
     <select data-map ${g.manualOnly?"disabled":""}>${opt('',t('Match employee…','Ажилтан сонгох…'),g.person)}${active.map(r=>opt(r.person,desc(r),g.person)).join('')}</select>
    </label>
    <button data-add-employee ${g.manualOnly?"hidden":""}>${icon('plus')}${t('Add employee','Ажилтан нэмэх')}</button>
   </div>
   ${locked?`<div class="row"><p data-blocked>${sheet?statuses[sheet.status]:final?t('Payroll locked','Цалин батлагдсан'):t('Draft saved','Ноорог хадгалсан')} · ${e(batch.period)}</p>
    <button data-view-sheet>${sheet?t('Open timesheet','Бүртгэл нээх'):t('Open payroll','Цалин нээх')}${icon('arrow')}</button></div>`:''}
   ${canCount?`<div class="at-branch-count">
     <label>${branchLabel}<input data-branch-count name="otherBranchDays" type="number" step="1" inputmode="numeric" ${locked?'disabled':''}></label>
     <div><small class="muted">${branchHint}</small><small role="status" data-count-info></small></div>
   </div>`:''}
   <div class="row at-totals"><div><h2 data-total></h2><small class="muted" data-next-step></small></div>
    <button class="primary" data-preview disabled>${t('Timesheet only','Зөвхөн цагийн бүртгэл')}${icon('chevron')}</button>
   </div>
   <div class="row">
    <div class="actions at-filter"><button class="small" data-filter="all">${t('All days','Бүх өдөр')} · ${g.days.length}</button>
     <button class="small" data-filter="flagged">${warn}</button></div>
    <small class="muted">${t('Original scans include seconds. Hours use HH:MM.','Эх цагийг секундтэй харуулна. Тооцоонд цаг, минут ашиглана.')}</small>
   </div>
   <div data-days>${g.days.map(dayRow).join('')}
    <p class="muted" hidden data-none>${t('No flagged days.','Шалгах өдөр алга.')}</p>
   </div>`;
   q('[data-add-employee]').onclick=()=>addEmployee(g);
   if(locked)q('[data-view-sheet]').onclick=()=>sheet?go('timesheets',sheet.id):go('payroll',entry?.id||batch.period);
   const preview=q('[data-preview]'),countInput=q('[data-branch-count]');
   if(countInput)countInput.oninput=()=>{
    const {dated}=branchStats(g,batch.period);
    g.branchTotal=countInput.validity.badInput?NaN:
      countInput.value===''||countInput.valueAsNumber===dated?undefined:countInput.valueAsNumber;
    dirty(g);update(180);
   };
   if(countInput)countInput.onblur=()=>{
    if(countInput.value===''&&!countInput.validity.badInput)countInput.value=branchStats(g,batch.period,sheet).count;
   };
   function markEdited(){dirty(g)}
   q('[data-map]').onchange=ev=>{
    delete g.advancePaid;delete g.advanceDate;
    g.person=ev.target.value;
    markEdited();showDevice(month);
   };
   function update(delay=0){
    let totalReady=0,totalPending=0,totalSkipped=0;
    const stats=list.map((group,i)=>{
     const old=conflict(group),totals=groupStats(group,batch.period,old.sheet),button=buttons[i],staff=person(group.person);
     totalReady+=totals.ready;totalPending+=totals.pending;totalSkipped+=totals.skipped;
     const [name,status]=button.querySelectorAll('small');
     name.textContent=staff?.name||t('Unmatched','Холбоогүй');
     status.textContent=old.sheet?statuses[old.sheet.status]:old.final?t('Payroll locked','Цалин батлагдсан'):
      old.entry?t('Draft saved','Ноорог хадгалсан'):totals.pending?`${review} · ${totals.pending}`:`${ready} · ${totals.ready}`;
     status.className=totals.pending&&!old.locked?'at-alert':'good';
     return totals;
    });
    updatePayroll(stats,delay);
    q('[data-stat=ready]').textContent=num(totalReady);
    q('[data-stat=pending]').textContent=num(totalPending);
    q('[data-excluded]').textContent=totalSkipped?` · ${excluded} ${totalSkipped}`:'';
    const {regular,extra,ready:included,pending,skipped}=stats[selected];
    const {dated,max,count,invalid}=stats[selected].branches;
    const branches=invalid?dated:count;
    if(countInput){
     countInput.min=dated;countInput.max=max;
     if(document.activeElement!==countInput)countInput.value=Number.isFinite(count)?count:'';
     const note=q('[data-count-info]');
     note.className=invalid?'at-alert':'';
     note.textContent=invalid?t(`Enter a whole number from ${dated} to ${max}.`,`${dated}–${max} хооронд бүхэл тоо оруулна уу.`):
       t('Dated','Огноотой')+' '+dated+' · '+t('Without dates','Огноогүй')+' '+(count-dated);
    }
    q('[data-total]').textContent=`${display(regular+extra)} · ${included} ${t('days worked','ажилласан өдөр')}`+(branches?' · '+branch+' '+branches:'');
    const duplicate=g.person&&list.some(other=>other!==g&&g.person===other.person);
    preview.disabled=!!(locked||!g.person||duplicate||pending||!included);
    q('[data-next-step]').textContent=locked?t('Existing records can’t be replaced here.','Одоо байгаа бүртгэлийг энд солих боломжгүй.'):
     duplicate?t('Two IDs link to the same employee. Check the match.','Нэг ажилтанд хоёр дугаар холбосон байна.'):
     !g.person?t('Match this ID to an employee.','Дугаарыг ажилтантай холбоно уу.'):
     pending?`${review} · ${pending} / ${g.days.length}`:
     !included?t('Include at least one day.','Дор хаяж нэг өдөр сонгоно уу.'):
     `${t('Regular','Үндсэн')} ${display(regular)} · ${t('Overtime','Илүү цаг')} ${display(extra)} · ${excluded} ${skipped}`;
   }
   const lines=[...panel.querySelectorAll('[data-day],[data-home-date],[data-branch-date]')];
   function filter(){
    let visible=0;
    lines.forEach((line,i)=>{
     const d=g.days[i];
     line.hidden=!!(g.flagged&&!d.issue&&!d.skipped&&!d.confirmed&&!check(d).error);
     if(!line.hidden)visible++;
    });
    q('[data-none]').hidden=!!visible;
    panel.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(!!g.flagged===(b.dataset.filter==='flagged'))));
   }
   panel.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{g.flagged=b.dataset.filter==='flagged';filter()});
   lines.forEach((line,i)=>{
    const day=g.days[i];
    if(!day.times){line.querySelector('[data-home-edit]').onclick=()=>manualDay(month,day);return}
    const branchBox=line.querySelector('[data-other-branch]');
    const skipBox=line.querySelector('[data-skip]'),confirmBox=line.querySelector('[data-confirm]');
    const summary=line.querySelector('[data-result]'),swap=line.querySelector('[data-swap]');
    const inputs=line.querySelectorAll('[name]');
    function paint(){
     const result=check(day);
     line.dataset.state=result.skipped?'skip':result.error?'warn':'ok';
     branchBox.disabled=locked;
     line.querySelector('.at-inputs').hidden=!!day.otherBranch;
     summary.textContent=day.otherBranch?t('1 day worked · ₮0','1 өдөр ажилласан · ₮0'):result.skipped?excluded:result.error?warnings[result.error]:
      (day.confirmed?'✓ '+t('Checked','Шалгасан')+' · ':'')+display(result.regular+result.extra);
     summary.setAttribute('aria-live','polite');
     for(const input of inputs)input.disabled=!!(locked||day.skipped);
     if(swap)swap.disabled=!!(locked||day.skipped);
     skipBox.disabled=locked;
     confirmBox.checked=!!day.confirmed;
     confirmBox.disabled=locked||!!day.skipped;
     confirmBox.parentElement.title=locked?t('Already submitted','Илгээсэн'):day.skipped?excluded:'';
    }
    function changed(delay=0){markEdited();paint();update(delay)}
    for(const input of inputs)input.oninput=()=>{
     day[input.name]=input.value;
     if(input.name!=='client')day.confirmed=false;
     changed(180);
    };
    if(swap)swap.onclick=()=>{
     [day.clockIn,day.clockOut]=[day.clockOut,day.clockIn];
     for(const input of inputs)input.value=day[input.name]??'';
     day.confirmed=false;changed();
    };
    branchBox.onchange=()=>{
     day.otherBranch=branchBox.checked;day.skipped=false;skipBox.checked=false;day.confirmed=false;
     if(day.otherBranch&&g.branchTotal<=branchStats(g,batch.period).dated)delete g.branchTotal;
     changed();
    };
    skipBox.onchange=()=>{day.skipped=skipBox.checked;day.confirmed=false;changed()};
    confirmBox.onchange=()=>{
     const error=check(day).error;
     if(confirmBox.checked&&error&&error!=='check'){
      confirmBox.checked=false;
      const field=error==='break'?'breakMinutes':error==='overtime'?'overtime':day.clockIn?'clockOut':'clockIn';
      const input=line.querySelector('[name='+field+']');
      input.focus();input.setCustomValidity(warnings[error]);input.reportValidity();input.setCustomValidity('');
      toast(warnings[error]+' · '+t('Correct the entry, then check it or skip the day.','Засаад шалгасан гэж тэмдэглэх эсвэл өдрийг алгасна уу.'));
      return;
     }
     day.confirmed=confirmBox.checked;changed();
    };
    paint();
   });
   filter();update();
   preview.onclick=async()=>{
    update();
    if(preview.disabled)return;
    const request={person:g.person,period:batch.period,rev:0,otherBranchDays:branchStats(g,batch.period).count};
    const excludedDates=g.days.filter(d=>d.skipped).map(d=>d.date);
    const requestRows=rows(g);
    const caption=[g.manualOnly?manualLabel:deviceLabel(g.code),desc(person(g.person)),excludedDates.length?excluded+' · '+excludedDates.join(', '):''].filter(Boolean).join(' / ');
    panel.inert=true;preview.disabled=true;
    try{
     const sheet=await api({...request,action:'timesheets.preview',rows:requestRows});
     if(!panel.isConnected)return;
     const onSubmitted=()=>submitted(g,false);
     CEO.pages.timesheets({...ctx,attendanceReview:{sheet,request,caption,onSubmitted}});
    }catch(err){toast(err.message)}finally{panel.inert=false;if(panel.isConnected)update()}
   };
  }

  const requested=/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(ctx.id)?ctx.id:CEO.salaryMonth;
  if(requested)CEO.salaryMonth=requested;
  if(batch?.periods.includes(requested))batch.period=requested;
  draw();
 };
})();

