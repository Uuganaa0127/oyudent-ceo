/* Calculate the whole matched month on the server. Only the explicit approval
   action below records hours, advance receipts and payroll drafts. */
(()=>{
 'use strict';
 CEO.attendancePayroll=(ctx,{period,list,person,conflict,rows,select,edit,submitted,dirty})=>{
  const {s,t,esc:e,root,api,money,num,go,toast,modal,close,refresh}=ctx;
  const area=root.querySelector('[data-salaries]');
  const title=t('Salary preview','Цалингийн тооцоо'), due=t('Month-end pay','Сарын эцэст олгох');
  const paid=t('Already paid','Олгосон'), meals=t('Meals','Хоол'), tax=t('Income tax','ХХОАТ'), ins=t('Insurance','НДШ');
  const fix=t('Review','Шалгах'),settings=t('Pay settings','Цалингийн тохиргоо');
  const latest=()=>area.isConnected;
  let revision=0,stats=[],timer;
  const current=CEO.paySchedule.bind(ctx,period,()=>update(stats));
  const monthEnd=period+'-'+new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).getUTCDate();
  function manual(g,result){
   const profile=person(g.person);
   if(period>ctx.today.slice(0,7))return toast(t('Enter payments after they have been made.','Олгосны дараа төлөлтийг бүртгэнэ үү.'));
   const lastDate=monthEnd<ctx.today?monthEnd:ctx.today;
   const cost=g.advancePaid||result.scheduledAdvance||'';
   const box=modal(t('Record an advance already paid','Олгосон урьдчилгаа бүртгэх'),`
    <form class="stack"><b>${e(profile.name)} · ${period}</b>
     <label>${t('Amount paid (₮)','Олгосон дүн (₮)')}<input name="amount" ${CEO.mnt.attrs} min="1" required value="${e(CEO.mnt.format(cost))}" placeholder="1,250,000"></label>
     <label>${t('Payment date','Олгосон огноо')}<input name="paidDate" type="date" min="${period}-01" max="${lastDate}" required value="${g.advanceDate||(period+'-15'<lastDate?period+'-15':lastDate)}"></label>
     <small class="muted">${t('The amount is deducted once in the preview. Saving drafts records it in Advances and Monthly to-do. No money is sent.','Тооцоонд нэг удаа суутгана. Ноорог хадгалахад Сарын ажлуудад төлөлт бүртгэгдэнэ. Мөнгө шилжүүлэхгүй.')}</small>
     <button type="submit" class="primary" data-apply-paid>${t('Apply to preview','Тооцоонд оруулах')}</button>
    </form>`);
   const form=box.querySelector('form');
   form.onsubmit=ev=>{
    ev.preventDefault();
    g.advancePaid=CEO.mnt.read(form.elements.amount);g.advanceDate=form.elements.paidDate.value;
    dirty(g);close();update(stats);
   };
  }
  function update(values,delay=0){
   stats=values;
   const seq=++revision;
   clearTimeout(timer);
   const plan=current();
   area.inert=false;area.removeAttribute('aria-busy');
   if(!plan||!stats.length){
    area.innerHTML=`<h2>${title}</h2><p class="muted">${t('Save this month’s working days above to calculate salaries automatically.','Ажлын өдрөө дээр хадгалахад цалин автоматаар бодогдоно.')}</p>`;
    return;
   }
   const {workdays,hoursPerDay}=plan;
   const base={period,workdays,hoursPerDay};
   const counts=new Map();
   for(const g of list)counts.set(g.person,(counts.get(g.person)||0)+1);
   const items=[],problems=list.map((g,i)=>{
    const r=person(g.person),days=stats[i];
    if(!r)return t('Match a clock ID','Дугаар холбох');
    if(counts.get(g.person)>1)return t('Two IDs for one employee','Давхардсан ажилтан');
    const {entry,sheet}=conflict(g);
    if(entry)return entry.status==='final'?t('Locked payslip','Баталсан цалин'):t('Draft already saved','Ноорог хадгалсан');
    if(sheet&&sheet.status!=='approved')return t('Review existing timesheet','Бүртгэлээ шалгана уу');
    if(days.branches.invalid)return t('Check the branch day total','Өөр салбарын өдрийг шалгана уу');
    if(days.pending)return t('Days to check','Шалгах өдөр')+' · '+days.pending;
    if(!days.ready)return t('No included days','Тооцох өдөр алга');
    items.push({person:g.person,rows:rows(g),otherBranchDays:days.branches.count,...(g.advancePaid?{advancePaid:g.advancePaid,advanceDate:g.advanceDate}:{})});
    return '';
   });
   area.inert=true;area.setAttribute('aria-busy','true');
   if(!area.querySelector('.at-pay-list'))area.innerHTML=`<p class="muted" role="status">${t('Calculating salaries…','Цалин бодож байна…')}</p>`;
   async function calculate(){
    if(!latest()||seq!==revision)return;
    try{
     const results=items.length?(await api({...base,items,action:'payroll.attendancePreview'})).items:[];
     if(!latest()||seq!==revision)return;
     const byPerson=new Map(results.map(r=>[r.person,r]));
     let changed=false;
     for(const g of list)if(g.advancePaid&&byPerson.get(g.person)?.advanceRecorded){
      delete g.advancePaid;delete g.advanceDate;changed=true;
     }
     if(changed){
      toast(t('Using the payment already recorded in Advances.','Сарын ажлуудад бүртгэсэн төлөлтийг ашиглалаа.'));
      update(stats);return;
     }
     paint(base,items,problems,byPerson);
    }catch(err){
     if(!latest()||seq!==revision)return;
     area.innerHTML=`<p role="alert">${e(err.message)}</p><button data-retry>${t('Retry','Дахин оролдох')}</button>`;
     area.querySelector('[data-retry]').onclick=refresh;
    }finally{if(seq===revision){area.inert=false;area.removeAttribute('aria-busy')}}
   }
   if(delay)timer=setTimeout(calculate,delay);else calculate();
  }
  function paint(base,items,problems,results){
   const ready=items.filter(it=>results.get(it.person)?.entry);
   const total=key=>ready.reduce((sum,it)=>sum+results.get(it.person).entry[key],0);
   const written=ready.filter(it=>it.advancePaid);
   const amount=written.reduce((sum,it)=>sum+it.advancePaid,0);
   const field=(name,value,more='')=>`<div><small>${name}</small><strong>${value}</strong>${more?`<small>${more}</small>`:''}</div>`;
   const groupHTML=list.map((g,i)=>{
    const emp=person(g.person),result=results.get(g.person);
    const pay=result?.entry,issue=problems[i]||result?.error;
    const name=emp?emp.name:t('Match employee','Ажилтан сонгох');
    const label=`<button class="at-pay-name" data-jump="${i}">${e(name)}<small>${g.manualOnly?t('Manual days','Гараар оруулсан өдөр'):e('ID '+g.code)} · ${fix}</small></button>`;
    const setup=emp&&!conflict(g).entry?`<button class="small ghost" data-edit-pay="${i}">${settings}</button>`:'';
    const recorded=result?.advanceRecorded||0;
    const advance=result?`<div class="at-paid-box">
      <label class="at-check"><input type="checkbox" data-already="${i}" ${recorded||g.advancePaid?'checked':''} ${recorded?'disabled':''}>${paid}</label>
      ${recorded?`<strong>${money(recorded)}</strong><small>${t('Recorded','Бүртгэсэн')}</small>`:
       `<button class="small ghost" data-amount="${i}">${g.advancePaid?money(g.advancePaid):result.scheduledAdvance?t('Planned ','Төлөвлөсөн ')+money(result.scheduledAdvance):t('Enter amount','Дүн оруулах')}</button>`}
     </div>`:'';
    if(issue)return `<div class="at-pay-issue">${label}<small>${e(issue)}</small>${advance}${setup}</div>`;
    const baseLabel=pay.mode==='monthly'?t('Base salary','Үндсэн цалин'):t('Hourly rate','Цагийн хөлс');
    const earned=pay.regular+pay.overtimePay;
    const worked=num(pay.workedDays)+' / '+num(base.workdays)+' '+t('days worked','ажилласан өдөр')+
     (pay.otherBranchDays?'<br>'+t('Other branch','Өөр салбар')+' · '+pay.otherBranchDays+' · ₮0':'');
    const above=pay.scheduled&&pay.hours>pay.scheduled?num((Math.round(pay.hours*100)-Math.round(pay.scheduled*100))/100)+' '+t('h extra at regular rate','цаг энгийн тарифаар'):'';
    return `<article class="at-pay-row" data-salary="${i}">
     <div>${label}<small data-days-worked>${worked}</small>${setup}</div>
     ${field(baseLabel,money(pay.rate),num(pay.hours)+' '+t('h regular','цаг')+(pay.overtime?' + '+num(pay.overtime)+' '+t('h OT','цаг илүү'):'')+(above?' · '+above:''))}
     ${field(t('Earned pay','Бодогдсон цалин'),money(earned),meals+' + '+money(pay.meals)+' · '+pay.mealDays+' '+t('days','өдөр'))}
     ${field(t('Salary for tax','Татварын суурь'),pay.taxMode==='none'?t('Off','Үгүй'):money(pay.assessmentBase),tax+' '+money(pay.tax)+'<br>'+ins+' '+money(pay.insurance))}
     ${advance}
     ${field(due,money(pay.net),pay.secondPayment?
       t('Second ','Хоёр дахь ')+money(pay.secondDue)+'<br>'+t('Separate ','Тусад нь ')+money(pay.separateDue)+
       (pay.secondDue<pay.secondPayment?'<br>'+t('Limited to net pay','Үлдэгдлээр хязгаарлав'):''):
       t('Gross ','Нийт ')+money(pay.gross))}
    </article>`;
   }).join('');
   const skipped=stats.reduce((n,r)=>n+r.skipped,0);
   const waiting=list.length-ready.length;
   const status=`${ready.length} / ${list.length} ${t('ready','бэлэн')} · ${waiting} ${t('excluded','тооцоогүй')} · ${skipped} ${t('days skipped','өдөр алгассан')}`;
   const summary=t('Tax & insurance','ХХОАТ, НДШ');
   const scroll=area.querySelector('.at-pay-list')?.scrollTop||0;
   area.innerHTML=`<div class="row"><div><h2>${title} · ${period}</h2><small class="muted" role="status">${status}</small></div>
    <button class="small" data-open-pay>${t('Open payroll','Цалин нээх')}</button></div>
    <div class="at-pay-list">${groupHTML}</div>
    <div class="row at-pay-footer"><div><small>${due} · ${ready.length}</small><strong data-month-net>${money(total('net'))}</strong></div>
     <button class="primary" data-batch-review ${ready.length?'':'disabled'}>${t('Review drafts','Ноорог шалгах')} · ${ready.length}</button></div>
    <small class="muted">${t('Only checked payments reduce pay. Extra time uses the regular rate unless you enter overtime.','Зөвхөн олгосон дүнг хасна. Илүү цаг гэж тэмдэглээгүй цагийг энгийн тарифаар бодно.')}</small>`;
   area.querySelector('.at-pay-list').scrollTop=scroll;
   area.querySelector('[data-open-pay]').onclick=()=>go('payroll',period);
   area.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>select(+b.dataset.jump));
   area.querySelectorAll('[data-edit-pay]').forEach(b=>b.onclick=()=>edit(list[+b.dataset.editPay]));
   area.querySelectorAll('[data-amount]').forEach(b=>b.onclick=()=>{
    const g=list[+b.dataset.amount];manual(g,results.get(g.person));
   });
   area.querySelectorAll('[data-already]').forEach(box=>box.onchange=()=>{
    const g=list[+box.dataset.already];
    if(box.checked){box.checked=false;manual(g,results.get(g.person))}
    else{delete g.advancePaid;delete g.advanceDate;dirty(g);update(stats)}
   });
   area.querySelector('[data-batch-review]').onclick=()=>{
    const seq=revision;
    const dlg=modal(t('Approve attendance and save drafts','Ирц баталж ноорог хадгалах'),`<div class="stack">
     <b>${period} · ${base.workdays} × ${num(base.hoursPerDay)} ${t('hours','цаг')}</b>
     <small class="muted">${status}</small>
     <div class="at-pay-review">${ready.map(it=>{
       const {entry:r}=results.get(it.person);
       const parts=CEO.salary.paymentLabels(t);
       return `<div class="row"><span>${e(r.name)}
        ${it.advancePaid?`<small>${paid} · ${it.advanceDate} · ${money(it.advancePaid)}</small>`:''}
        ${r.secondPayment?`<small>${parts.second} ${money(r.secondDue)} · ${parts.separate} ${money(r.separateDue)}</small>`:''}</span>
        <b>${money(r.net)}</b></div>`;
     }).join('')}</div>
     <div class="at-stats">${field(meals,money(total('meals')))}${field(summary,money(total('employeeWithheld')))}${field(paid,money(total('advance')))}${field(due,money(total('net')))}</div>
     ${written.length?`<b>${t('New payments to record in Advances','Урьдчилгаа хэсэгт бүртгэх шинэ олголт')} · ${written.length} · ${money(amount)}</b>`:''}
     <p>${t('After approval, workers can request corrections until payroll is locked. No money is sent.','Цалин түгжихээс өмнө ажилтан цагийн засвар хүсэж болно. Мөнгө шилжүүлэхгүй.')}</p>
     <div class="actions"><button data-cancel>${t('Back','Буцах')}</button><button class="primary" data-save-drafts>${t('Approve & save drafts','Баталж ноорог хадгалах')} · ${ready.length}</button></div></div>`);
    dlg.querySelector('[data-cancel]').onclick=close;
    const submit=dlg.querySelector('[data-save-drafts]');
    submit.onclick=async()=>{
     if(seq!==revision||!latest()||submit.disabled)return;
     submit.disabled=true;dlg.inert=area.closest('.at-page').inert=true;
     try{
      const reviewed=ready.map(it=>({...it,proof:results.get(it.person).proof}));
      await api({...base,items:reviewed,action:'payroll.attendanceSave'});
      if(!latest())return;
      for(const g of list)if(results.get(g.person)?.entry)submitted(g);
      close();toast(t('Payroll drafts saved','Цалингийн ноорог хадгаллаа')+' · '+ready.length);
      if(waiting)await refresh();else go('payroll',period);
     }catch(err){close();toast(err.message);if(latest())await refresh()}
     finally{dlg.inert=false;const page=area.closest('.at-page');if(page)page.inert=false}
    };
   };
  }
  return update;
 };
})();
