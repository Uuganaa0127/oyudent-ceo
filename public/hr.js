/* Keep the HR register separate from the shared organization chart. */
(()=>{
'use strict';
CEO.pages.salaryemployees=ctx=>{
 if(!ctx.s.user?.admin||ctx.s.manager){
   ctx.root.textContent=ctx.t('Only the CEO can see payroll.','Цалингийн мэдээллийг зөвхөн захирал харна.');
   return;
 }
 CEO.salaryMonth=CEO.salaryMonth||ctx.today.slice(0,7);
 return CEO.pages.hr({...ctx,salaryEmployees:true,payMonth:CEO.salaryMonth});
};
CEO.pages.hr=ctx=>{
 const {s,root,t,esc:e,date,money,today,id,go,act,api,refresh,toast,modal,close,csv,icon,num}=ctx;
 const manager=s.manager,local=s.personal,team=s.exchange?.team,scope=manager&&team?.dept,showPay=!manager||team?.pay;
 const admin=s.user.admin, records=s.hr.records, active=records.filter(r=>r.active);
 const contracts={full:t('Full-time','Бүтэн цаг'),part:t('Part-time','Хагас цаг'),contract:t('Contractor','Гэрээт'),intern:t('Intern','Дадлагажигч')};
 const modes={monthly:t('Monthly','Сараар'),hourly:t('Hourly','Цагаар')};
 const kinds={annual:t('Annual leave','Ээлжийн амралт'),personal:t('Personal','Хувийн чөлөө'),sick:t('Sick leave','Өвчний чөлөө'),unpaid:t('Unpaid','Цалингүй чөлөө'),other:t('Other','Бусад')};
 const statuses={approved:t('Approved','Зөвшөөрсөн'),rejected:t('Rejected','Татгалзсан'),pending:t('Pending','Хүлээгдэж буй'),cancelled:t('Cancelled','Цуцалсан')};
 const pending=s.hr.leave.filter(r=>r.status==='pending');
 const options=(obj,value)=>Object.entries(obj).map(([k,v])=>`<option value="${e(k)}" ${k===value?'selected':''}>${e(v)}</option>`).join('');
 const initials=r=>e(r.name.split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase());
 const title=r=>r.title||s.strategy.profiles?.find(p=>p.id===r.person)?.title||'';
 const fmt=(v)=>v?date(v):'—';
 const contractSoon=r=>r.end&&r.active&&Date.parse(r.end)-Date.parse(today)<=30*86400000;
 const q=sel=>root.querySelector(sel);
 const request=t('Request leave','Чөлөө хүсэх');
 const teams=Array.from(new Set([...records.map(r=>r.dept),...s.people.filter(p=>!local||!p.admin).map(p=>p.dept)])).sort();
 const companies=[...new Set(records.map(r=>r.company).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const suggestions=[...new Set(['Oyudent LLC','Centech LLC',...companies])];
 const companyLabel=t('Company','Компани');
 const banking=admin&&!manager?s.hr.bankProfiles:null;
 const bankName=t('Bank name','Банкны нэр'),bankAccount=t('Account number / IBAN','Дансны дугаар / IBAN');
 const showAccount=t('Show number','Дугаар харах'),hideAccount=t('Hide number','Дугаар нуух');
 const withholding=t('Tax & insurance','ХХОАТ ба НДШ');
 const mealLabel=t('Meals per day worked','Ажилласан өдрийн хоолны мөнгө');
 const rateLabel=mode=>mode==='hourly'?t('Hourly rate','Цагийн хөлс'):t('Monthly base salary','Сарын үндсэн цалин');
 const taxBaseLabel=t('Fixed monthly salary for tax','Татвар тооцох сарын тогтмол цалин');
 const grossLabel=t('Gross earnings','Нийт цалин');
 const manualLabel=t('Manual amounts','Гараар оруулах');
 const taxMode=r=>r.taxEnabled===undefined?manualLabel:r.taxEnabled?t('Withholding on','Суутгана'):t('No withholding','Суутгахгүй');
 const monthlyLabel=t('Monthly tasks','Сарын ажлууд');
 const advanceLabel=t('Fixed mid-month advance','Тогтмол урьдчилгаа цалин');
 const advancesLabel=t('Mid-month advances','Урьдчилгаа цалин');
 const fixedPaymentLabel=CEO.salary.paymentLabels(t).fixed;
 const payrollLabel=t('Payroll','Цалин бодох');
 const payMonth=ctx.payMonth||today.slice(0,7);
 const advances=manager?[]:[...(s.monthly?.items||[]),...(s.monthly?.upcoming||[])]
   .filter(x=>x.salaryAdvance&&x.period>=payMonth).sort((a,b)=>a.period.localeCompare(b.period));
 const plannedFor=person=>advances.find(x=>x.person===person);
 const advanceText=x=>money(x.cost)+' · '+t('Paid','Олгосон')+' '+money(x.paid||0);
 const nextCode=()=>{
   const used=new Set(records.map(r=>(r.code||'').toUpperCase()));
   let n=0,code;
   do {code='OD-'+String(++n).padStart(3,'0')} while(used.has(code));
   return code;
 };
 const employee=key=>records.find(r=>r.person===key);
 let tab=admin&&id!=='leave'?'directory':'leave',query='',dept='',company='',status='active';
 const profileName=r=>`<div class="hr-person"><span class="avatar">${initials(r)}</span><div><b>${e(r.name)}</b><small>${e(r.code||t('No code','Кодгүй'))} · ${e(title(r)||r.dept)}</small></div></div>`;
 function salaryEmployees(){
   const staff=active.slice().sort((a,b)=>a.name.localeCompare(b.name));
   const filters=[
     ['all',t('Active employees','Идэвхтэй ажилтнууд'),()=>true],
     ['missing',t('Missing code or pay rate','Код эсвэл цалин дутуу'),r=>!r.code||!r.rate],
     ['bank',t('No bank details','Данс оруулаагүй'),r=>!banking?.[r.person]],
     ['manual',t('Manual deductions','Суутгалыг гараар оруулах'),r=>r.taxEnabled===undefined],
     ['off',t('No withholding','Суутгалгүй'),r=>r.taxEnabled===false],
     ['on',t('Withholding on','Суутгалтай'),r=>r.taxEnabled===true],
     ['fixed',fixedPaymentLabel,r=>r.secondPayment>0]
   ];
   const search=t('Search name, code, company, department or bank','Нэр, код, компани, хэлтэс эсвэл банкаар хайх');
   root.innerHTML=`<div class="stack hr salary-employees">
    <div class="row"><div><h1>${t('Employees & bank details','Ажилтнууд ба цалингийн данс')}</h1>
     <p class="muted">${t('Pay settings apply to new drafts. Select a name to view account details.','Цалингийн тохиргоо шинэ ноорогт үйлчилнэ. Дансны мэдээллийг харахын тулд ажилтны нэрийг сонгоно уу.')}</p></div>
     <button class="primary" data-add>＋ ${t('Add employee','Ажилтан нэмэх')}</button></div>
    <section class="panel stack">
     <div class="row"><h2>${t('Pay settings','Цалингийн тохиргоо')} <span class="chip" data-staff-count aria-live="polite"></span></h2>
      <div class="actions"><button class="small" data-staff-advances>${advancesLabel}${icon('arrow')}</button>
      <button class="small" data-staff-payroll>${payrollLabel} · ${e(payMonth)}${icon('arrow')}</button></div></div>
     ${staff.length?`<div class="staff-filters">
       <input type="search" data-staff-search placeholder="${search}" aria-label="${search}">
       <select data-staff-filter aria-label="${t('Filter employees','Ажилтнуудыг шүүх')}">
        ${filters.map(([key,label,match])=>`<option value="${key}">${label} · ${staff.filter(match).length}</option>`).join('')}
       </select></div>`:''}
     <div data-staff-list></div>
    </section></div>`;
   q('[data-add]').onclick=()=>edit();
   q('[data-staff-advances]').onclick=()=>go('salaryadvances',payMonth);
   q('[data-staff-payroll]').onclick=()=>go('payroll',payMonth);
   const list=q('[data-staff-list]'),count=q('[data-staff-count]');
   if(!staff.length){
     count.textContent='0';
     list.innerHTML=`<div class="hr-empty">${icon('people')}<div><h3>${t('No active employees','Идэвхтэй ажилтан алга')}</h3>
      <p class="muted">${t('Add an employee to set pay, meals, deductions and a recurring advance.','Ажилтан нэмж цалин, хоолны мөнгө, суутгал болон тогтмол урьдчилгааг тохируулна уу.')}</p></div></div>`;
     return;
   }
   const input=q('[data-staff-search]'),select=q('[data-staff-filter]');
   function showStaff(){
     const term=input.value.trim().toLocaleLowerCase(),match=filters[select.selectedIndex][2];
     const rows=staff.filter(r=>match(r)&&[r.name,r.code,r.company,r.dept,banking?.[r.person]?.bankName]
       .join(' ').toLocaleLowerCase().includes(term));
     count.textContent=rows.length===staff.length?String(rows.length):rows.length+' / '+staff.length;
     list.innerHTML=rows.map(r=>{
       const key=e(r.person),bank=banking?.[r.person],plan=plannedFor(r.person);
       const taxSalary=r.taxEnabled?(r.taxBase?money(r.taxBase):grossLabel):'—';
       return `<article class="staff-row" data-staff-row="${key}">
        <button class="ghost" data-person="${key}"><b>${e(r.name)}</b>
         <small>${e([r.code||t('No code','Кодгүй'),r.company,r.dept].filter(Boolean).join(' · '))}</small></button>
        <div><small>${r.mode==='hourly'?rateLabel(r.mode):t('Monthly base','Үндсэн цалин')}</small>
         ${r.rate?`<b>${money(r.rate)}</b>`:`<b class="hr-alert">${t('Set rate','Дүн оруулах')}</b>`}
         ${r.secondPayment?`<small data-fixed-payment>${fixedPaymentLabel} · ${money(r.secondPayment)}</small>`:''}</div>
        <div><small>${t('Tax salary','Татварын суурь')}</small><b>${taxSalary}</b><small>${taxMode(r)}</small></div>
        <div><small>${t('Meals / day','Хоол / өдөр')}</small><b>${r.mealRate===undefined?manualLabel:money(r.mealRate)}</b></div>
        <button class="ghost" data-staff-advance="${key}"><small>${t('Advance','Урьдчилгаа')}</small>
         ${plan?`<b>${money(plan.cost)}</b><small>${fmt(plan.due)}</small>`:t('Schedule','Товлох')}</button>
        <button class="ghost" data-edit-bank="${key}"><small>${e(bank?.bankName||t('Salary account','Цалингийн данс'))}</small>
         ${bank?`<b dir="ltr">${e(bank.maskedAccount)}</b>`:t('Add bank','Данс нэмэх')}</button>
        <button class="small" data-edit-pay="${key}" aria-label="${t('Edit pay','Цалин засах')} · ${e(r.name)}">${t('Edit pay','Цалин засах')}</button>
       </article>`;
     }).join('')||`<p class="muted">${t('No matching employees.','Ажилтан олдсонгүй.')}</p>`;
   }
   list.onclick=ev=>{
     const button=ev.target.closest('button');
     if(!button)return;
     const r=employee(button.closest('[data-staff-row]').dataset.staffRow);
     if(button.hasAttribute('data-person'))detail(r);
     else if(button.hasAttribute('data-staff-advance'))go('salaryadvances',r.person);
     else edit(r,button.hasAttribute('data-edit-bank'));
   };
   input.oninput=select.onchange=showStaff;
   showStaff();
 }
 function draw(){
   const hours=s.timesheets.sheets.filter(r=>r.status===(admin?'submitted':'returned')).length;
   const actions=[
    ['timesheets',t('Timesheets','Цагийн бүртгэл'),admin&&!manager?t(`${hours} waiting for approval`,`${hours} батлах шаардлагатай`):t('Upload or enter hours','Цаг оруулах')],
    admin&&!manager?['monthly',monthlyLabel,t('Company and employee lists','Компани болон ажилтан тус бүрээр')]:
      ['budgetimport',manager?t('New budget','Шинэ төсөв'):t('Upload budget','Төсөв оруулах'),manager?t('Enter or upload expenses','Зардал бүртгэх эсвэл оруулах'):t('Excel or CSV','Excel эсвэл CSV')],
    manager?['exchange',t('Manager files','Менежерийн файл'),t('Export for your CEO','Захиралд экспортлох')]:[admin?'payroll':'budget',admin?t('Payroll','Цалин'):t('My department','Миний хэлтэс'),admin?t('Review monthly pay','Сарын цалин хянах'):t('Review requests','Хүсэлт хянах')]];
   root.innerHTML=`<div class="stack hr">
     <div class="row"><div><h1>${admin?t('Employees','Ажилтны бүртгэл'):e(s.user.name)}</h1>
     <p class="muted">${admin?t('Manage contracts, work hours and time off.','Гэрээ, ажлын цаг, амралт чөлөөг удирдана.'):e(s.user.dept)}</p></div>
     <div class="actions">${admin?`<button data-roster>${icon('budgetimport')}${t('Import roster','Жагсаалт оруулах')}</button><button class="primary" data-add>＋ ${t('Add employee','Ажилтан нэмэх')}</button>`:`<button class="primary" data-request>${request}</button>`}</div></div>
     <div class="hr-routes">${actions.map(([key,caption,description])=>`<button data-hrgo="${key}"><i>${icon(key)}</i><span><b>${caption}</b><small>${description}</small></span>${icon('arrow')}</button>`).join('')}</div>
     ${admin?`<div class="hr-tabs"><button data-view="directory" aria-pressed="${tab==='directory'}">${t('Directory','Ажилтнууд')} · ${active.length}</button>
     <button data-view="leave" aria-pressed="${tab==='leave'}">${t('Leave requests','Чөлөөний хүсэлт')}${pending.length?` <span class="chip">${pending.length}</span>`:''}</button>
     <button data-hrgo="staffwork">${t('Staff planner','Ажлын төлөвлөгөө')}${icon('arrow')}</button>
     <button ${manager||local?'hidden':''} data-hrgo="people">${t('Org chart','Бүтэц')}${icon('arrow')}</button></div>`:''}
     <div data-main class="stack"></div></div>`;
   root.querySelectorAll('[data-hrgo]').forEach(b=>b.onclick=()=>go(b.dataset.hrgo));
   root.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{tab=b.dataset.view;draw()});
   if(admin){
     q('[data-add]').onclick=()=>edit();
     q('[data-roster]').onclick=()=>{
       CEO.importRoster(ctx);
       if(manager){
         const note=document.createElement('p');
         note.className='hr-note';
         note.textContent=(scope?t('Use only this department','Зөвхөн энэ хэлтсийг оруулна уу')+' · '+scope+'. ':'')+
             (!showPay?t('Set rate and overtimeRate to 0. Pay rates are excluded.','rate болон overtimeRate утгыг 0 болгоно уу. Цалингийн дүн орохгүй.'):'');
         if(note.textContent)document.querySelector('#modal .dialogbody').prepend(note);
       }
     };
   }else q('[data-request]').onclick=()=>leaveForm();
   if(tab==='directory')directory();else leave();
 }
 function directory(){
   const expiring=active.filter(contractSoon).length;
   q('[data-main]').innerHTML=`<section class="panel stack hr-grid">
    <div class="row"><div><h2>${t('Employee directory','Ажилтны жагсаалт')}</h2><small class="muted">${manager?t('Local manager','Менежер'):local?t('Saved on this computer','Энэ компьютерт хадгалагдана'):t('CEO only','Зөвхөн захирал')} · ${teams.length} ${t('departments','хэлтэс')} · ${expiring} ${t('contracts due within 30 days or past due','гэрээний хугацаа дууссан эсвэл 30 хоногт дуусна')}</small></div>
    <button data-export class="small">${icon('download')}${t('Export CSV','CSV татах')}</button></div>
    <div class="hr-filters ${manager?'':'hr-with-company'}" ${records.length?'':'hidden'}><input type="search" placeholder="${t('Search by name, code or role','Нэр, код, албан тушаал')}" aria-label="${t('Find employee','Ажилтан хайх')}" value="${e(query)}">
    ${manager?'':`<select aria-label="${companyLabel}" data-company>
      <option value="">${t('All companies','Бүх компани')}</option>
      ${companies.map(name=>`<option value="${e(name)}" ${company===name?'selected':''}>${e(name)}</option>`).join('')}
      ${records.some(r=>!r.company)?`<option value=" " ${company===' '?'selected':''}>${t('No company assigned','Компани сонгоогүй')}</option>`:''}
    </select>`}
    <select aria-label="${t('Department','Хэлтэс')}" data-dept>${options({'':t('All departments','Бүх хэлтэс'),...Object.fromEntries(teams.map(n=>[n,n]))},dept)}</select>
    <select aria-label="${t('Employment status','Ажил эрхлэлтийн төлөв')}" data-status>${options({active:t('Active','Идэвхтэй'),missing:t('Needs setup','Тохиргоо дутуу'),expiring:t('Contract due','Гэрээ дуусах'),inactive:t('Inactive','Идэвхгүй'),all:t('All employees','Бүх ажилтан')},status)}</select></div>
    <div data-directory></div></section>`;
   q('input[type=search]').oninput=ev=>{query=ev.target.value;filter()};
   if(!manager)q('[data-company]').onchange=ev=>{company=ev.target.value;filter()};
   q('[data-dept]').onchange=ev=>{dept=ev.target.value;filter()};
   q('[data-status]').onchange=ev=>{status=ev.target.value;filter()};
   filter();
 }
 function filter(){
   const list=records.filter(r=>(!dept||r.dept===dept)&&(!company||(r.company||'')===company.trim())&&
     [r.name,r.code,title(r),r.email,r.dept,r.company].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase().trim())&&
     ({all:true,active:r.active,inactive:!r.active,missing:r.active&&(!r.code||(showPay&&!r.rate)),expiring:contractSoon(r)})[status]).sort((a,b)=>a.name.localeCompare(b.name));
   q('[data-directory]').innerHTML=list.length?`<div class="tablewrap"><table><thead><tr>${[t('Employee','Ажилтан'),manager?t('Department','Хэлтэс'):t('Company / Department','Компани / Хэлтэс'),t('Contract','Гэрээ'),t('Pay basis','Цалин'),manager||local?t('Status','Төлөв'):t('Access','Эрх'),''].map(v=>`<th>${v}</th>`).join('')}</tr></thead>
    <tbody>${list.map(r=>`<tr><td><button class="ghost" data-person="${r.person}">${profileName(r)}</button></td><td>${r.company?`<b>${e(r.company)}</b><small>${e(r.dept)}</small>`:e(r.dept)}</td>
    <td>${contracts[r.contract]||'—'}${r.end?`<small class="${contractSoon(r)?'hr-alert':''}">${fmt(r.end)}</small>`:''}</td><td>${modes[r.mode]||'—'}${manager?'':`<small>${taxMode(r)}</small>`}</td>
    <td><span class="chip ${r.active&&(r.account||local||manager)?'good':''}">${!r.active?t('Inactive','Идэвхгүй'):manager||local?t('Active','Идэвхтэй'):r.account?t('Account','Бүртгэлтэй'):r.invited?t('Invited','Урьсан'):t('No login','Эрхгүй')}</span></td>
    <td><button class="small" data-person="${r.person}">${r.rev?t('View','Харах'):t('Set up','Тохируулах')}</button></td></tr>`).join('')}</tbody></table></div>`:records.length?`<p class="muted">${t('No matching employees.','Ажилтан олдсонгүй.')}</p>`:
     `<div class="hr-empty">${icon('hr')}<div><h3>${t('Add your first employee','Эхний ажилтнаа нэмнэ үү')}</h3>
      <p class="muted">${manager?t('Save a name and department to start entering hours.','Цаг бүртгэхийн тулд нэр, хэлтсийг хадгална уу.'):t('Enter a name and department to assign tasks and record hours. You can add pay details later.','Ажил оноож, цаг бүртгэхийн тулд нэр, хэлтсийг оруулна уу. Цалинг дараа нь тохируулж болно.')}</p></div>
      <button data-first>${t('Start here','Эхлэх')}${icon('arrow')}</button></div>`;
   if(q('[data-first]'))q('[data-first]').onclick=()=>edit();
   root.querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>detail(employee(b.dataset.person)));
   q('[data-export]').disabled=!list.length;
   q('[data-export]').onclick=()=>csv('employee-directory.csv',[['Code','Name',...(manager?[]:['Company']),'Department','Role','Contract','Start','End','Pay basis','Active'],...list.map(r=>[r.code,r.name,...(manager?[]:[r.company]),r.dept,title(r),r.contract,r.start,r.end,r.mode,r.active])]);
 }
 function detail(r){
   const advance=plannedFor(r.person);
   const bank=banking?.[r.person];
   const rows=[[t('Department','Хэлтэс'),r.dept],[t('Contract','Гэрээ'),contracts[r.contract]||'—'],[t('Start date','Эхлэх'),fmt(r.start)],[t('End date','Дуусах'),fmt(r.end)],
    [t('Pay basis','Цалин'),modes[r.mode]||'—'],[rateLabel(r.mode),r.rate?money(r.rate):'—'],[t('Scheduled hours','Төлөвлөгөөт цаг'),r.scheduled||'—'],[t('Overtime / h','Илүү цагийн хөлс'),r.overtimeRate?money(r.overtimeRate):'—']];
   if(!showPay){rows.splice(7,1);rows.splice(5,1)}
   if(!manager){
    rows.unshift([companyLabel,r.company||'—']);
    rows.push([withholding,taxMode(r)],[mealLabel,r.mealRate===undefined?manualLabel:money(r.mealRate)]);
    if(r.taxEnabled)rows.push([taxBaseLabel,r.taxBase?money(r.taxBase):grossLabel]);
    if(advance)rows.push([advanceLabel+' · '+date(advance.due),advanceText(advance)]);
    if(s.hr.canSetSecondPayment)rows.push([fixedPaymentLabel,r.secondPayment?money(r.secondPayment):t('Off','Идэвхгүй')]);
   }
   const box=modal(t('Employee record','Ажилтны мэдээлэл'),`<div class="stack">
    <div class="row">${profileName(r)}<button class="primary" data-edit>${r.rev?t('Edit record','Засах'):t('Set up','Тохируулах')}</button></div>
    <div class="hr-facts">${rows.map(([k,v])=>`<div><small>${k}</small><b>${e(v)}</b></div>`).join('')}</div>
    ${banking?`<div class="hr-bank hr-bank-detail">
      <div><small class="muted">${bankName}</small><b>${e(bank?.bankName||'—')}</b></div>
      <div><small class="muted">${bankAccount}</small><b dir="ltr" data-bank-number>${e(bank?.maskedAccount||'—')}</b></div>
      ${bank?`<button type="button" class="small" data-show-bank aria-pressed="false">${showAccount}</button>`:
        `<button type="button" class="small" data-add-bank>${t('Add bank details','Данс нэмэх')}</button>`}
    </div>`:''}
    ${ctx.salaryEmployees?`<div class="actions"><button data-page="salaryadvances">${advancesLabel}</button><button data-page="payroll">${payrollLabel} · ${e(payMonth)}</button></div>`:`
    ${!manager&&r.notes?`<p class="hr-note">${e(r.notes)}</p>`:''}
    <div class="actions">${r.active?`<button data-page="timesheets">${t('Enter hours','Цаг оруулах')}</button><button data-page="staffwork">${t('Staff planner','Ажлын төлөвлөгөө')}</button>${manager?'':'<button data-page="assignments">'+t('Assignments','Хуваарилалт')+'</button><button data-page="monthly">'+monthlyLabel+'</button><button data-page="payroll">'+t('Payroll','Цалин')+'</button>'}`:''}
    ${advance?`<button data-advance-task>${t('Manage advance','Урьдчилгаа удирдах')}${icon('arrow')}</button>`:''}
    ${!manager&&!local&&r.account&&r.active?`<button data-page="people">${t('Team profile','Багийн мэдээлэл')}</button>`:''}
    ${!manager&&r.rev?`<button data-page="versions">${t('History','Түүх')} · v${r.rev}</button>`:''}</div>
    ${manager||local?'':r.invited||r.account?`<div class="row"><small>${e(r.invited||r.email)}</small><button class="small" data-departments>${t('Manage access','Эрх удирдах')}</button></div>`:
      r.active&&r.rev?`<form class="stack" data-invite><label>${t('Invite to this employee record','Энэ бүртгэлд ажилтан урих')}<input name="email" type="email" autocomplete="off" required placeholder="name@example.com"></label><small>${t('The employee can view their own timesheets and department budgets. No email is sent.','Өөрийн цагийн бүртгэл болон хэлтсийн төсвийг харах эрхтэй болно. Имэйл илгээхгүй.')}</small><button>${t('Create invitation','Урилга үүсгэх')}</button></form>`:''}
    `}
    </div>`);
   box.querySelector('[data-edit]').onclick=()=>edit(r);
   if(banking&&!bank)box.querySelector('[data-add-bank]').onclick=()=>edit(r,true);
   if(bank){
     const reveal=box.querySelector('[data-show-bank]'),number=box.querySelector('[data-bank-number]');
     reveal.onclick=async()=>{
       const show=reveal.getAttribute('aria-pressed')!=='true';
       reveal.disabled=true;
       try{
         const details=show?await api({action:'hr.bankDetails',person:r.person,rev:r.rev}):null;
         if(!box.isConnected)return;
         number.textContent=show?details.bankAccount:bank.maskedAccount;
         reveal.setAttribute('aria-pressed',String(show));
         reveal.textContent=show?hideAccount:showAccount;
       }catch(err){toast(err.message)}finally{reveal.disabled=false}
     };
   }
   if(advance&&!ctx.salaryEmployees)box.querySelector('[data-advance-task]').onclick=()=>go('salaryadvances',advance.id);
   box.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page,r.person));
   const access=box.querySelector('[data-departments]');if(access)access.onclick=()=>go('teams');
   const invite=box.querySelector('[data-invite]');
   if(invite)invite.onsubmit=async ev=>{
    ev.preventDefault(); const b=invite.querySelector('button');b.disabled=true;
    try{const result=await api({action:'hr.invite',person:r.person,rev:r.rev,email:invite.elements.email.value});
       modal(t('Single-use invitation','Нэг удаагийн урилга'),`<div class="stack"><p>${t('Give the employee this code privately. It expires in seven days.','Энэ кодыг зөвхөн тухайн ажилтанд дамжуулна уу. 7 хоног хүчинтэй.')}</p><input aria-label="Code" readonly value="${e(result.code)}"></div>`);await refresh()
    }catch(err){toast(err.message);b.disabled=false}
   };
 }
 function edit(r={},focusBank=false){
  const fixed=r.fixed||r.account||r.invited,cap=!showPay?t('Work schedule','Ажлын хуваарь'):t('Pay defaults · MNT','Цалингийн тохиргоо · ₮');
  const legacy=!!r.person&&r.taxEnabled===undefined;
  const advance=plannedFor(r.person);
  const bank=banking?.[r.person];
  const field=(key,caption,type='text',extra='',value=r[key])=>{
    const cash=type==='mnt';
    return `<label>${caption}<input ${cash?CEO.mnt.attrs:'type="'+type+'"'} name="${key}" value="${e(cash?CEO.mnt.format(value):value)}" ${extra}></label>`;
  };
  const box=modal(r.person?t('Edit employee','Ажилтан засах'):t('Add employee','Ажилтан нэмэх'),`<form class="stack">
    <div class="grid2">
    ${field('name',t('Full name','Овог нэр'),'text','required maxlength="240" '+(fixed?'readonly':''))}
    ${field('code',t('Employee code','Ажилтны код'),'text','required maxlength="40" placeholder="OD-001"',r.code||nextCode())}
    ${manager?'':field('company',companyLabel,'text','list="hr-companies" maxlength="120" placeholder="'+t('Choose or enter a company','Компани сонгох эсвэл бичих')+'"')}
    <datalist id="hr-companies">${suggestions.map(n=>`<option value="${e(n)}"></option>`).join('')}</datalist>
    ${field('dept',t('Department','Хэлтэс'),'text','required list="hr-depts" maxlength="240" '+(fixed||scope?'readonly':''),scope||r.dept)}
    ${field('title',t('Job title','Албан тушаал'),'text','maxlength="120"',title(r))}
    <datalist id="hr-depts">${teams.map(n=>`<option value="${e(n)}"></option>`).join('')}</datalist>
    <label>${t('Contract','Гэрээ')}<select name="contract">${options(contracts,r.contract)}</select></label>
    </div>
    ${banking?`<section class="hr-bank">
     <div class="row"><b>${t('Salary bank account','Цалингийн данс')}</b><small class="muted">${t('Private · CEO only','Хувийн · Зөвхөн захирал')}</small></div>
     <div class="grid2">
      ${field('bankName',bankName,'text','autocomplete="off" maxlength="120"',bank?.bankName||'')}
      ${field('bankAccount',bankAccount,'text','autocomplete="off" autocapitalize="characters" spellcheck="false" dir="ltr" maxlength="68" placeholder="'+e(bank?.maskedAccount||t('Account number or IBAN','Дансны дугаар эсвэл IBAN'))+'"','')}
     </div>
     <small class="muted">${bank?t('Leave the number blank to keep the saved account. Enter a new number to replace it.','Хадгалсан дугаарыг хэвээр үлдээвэл хоосон орхино. Солих бол шинэ дугаар оруулна уу.'):
       t('Optional. Keep leading zeros. Spaces and hyphens are removed.','Заавал биш. Эхний тэгүүдийг хэвээр оруулна уу. Зай, зураасыг арилгана.')}</small>
     ${bank?`<label class="hr-bank-remove"><input type="checkbox" data-remove-bank>${t('Remove bank details when saving','Хадгалах үед дансны мэдээллийг устгах')}</label>`:''}
    </section>`:''}
    <details class="hr-extra" ${r.person?'open':''}>
    <summary>${t('Employment dates and status','Ажил эрхлэлтийн огноо, төлөв')}</summary>
    <div class="grid3">
    <label>${t('Status','Төлөв')}<select name="active" ${fixed||manager?'disabled':''}>${options({yes:t('Active','Идэвхтэй'),no:t('Inactive','Идэвхгүй')},r.active===false?'no':'yes')}</select></label>
    ${field('start',t('Start date','Эхлэх огноо'),'date')}${field('end',t('Contract end','Гэрээ дуусах'),'date')}</div>
    </details>
    <details class="hr-extra" ${r.person||!manager?'open':''}>
    <summary>${cap}</summary><div class="grid2">
    <label>${t('Pay basis','Цалин')}<select name="mode">${options(modes,r.mode)}</select></label>
    ${!showPay?'':field('rate','<span data-rate-label>'+rateLabel(r.mode)+'</span>','mnt','min="0" step="1"',r.rate||'')}
    ${field('scheduled',t('Default hours per month (optional)','Сарын ажлын цаг (заавал биш)'),'number','min="0" max="744" step=".01"')}
    ${!showPay?'':field('overtimeRate',t('Overtime rate per hour','Илүү цагийн хөлс'),'mnt','min="0" step="1"',r.overtimeRate||'')}</div>
    ${manager?'':`<div class="hr-withholding">
      <div class="row">
       <label class="hr-withhold"><input type="checkbox" name="taxEnabled" ${(r.taxEnabled??!r.person)?'checked':''}>
        ${t('Withhold tax & insurance','ХХОАТ, НДШ суутгах')}</label>
       ${legacy?`<button type="button" class="small ghost" data-manual>${t('Keep manual amounts','Гараар оруулах хэвээр үлдээх')}</button>`:''}
      </div>
      <small class="muted" data-withhold-note aria-live="polite"></small>
      ${CEO.payPolicy?.notice(s,t)||''}
      <div class="grid2">
       ${field('taxBase',taxBaseLabel,'mnt','min="0" step="1" placeholder="'+grossLabel+'"',r.taxBase||'')}
       ${field('mealRate',mealLabel,'mnt','min="0" step="1" placeholder="'+(r.person&&r.mealRate===undefined?manualLabel:'0')+'"',r.mealRate??(r.person?'':10000))}
      </div>
      <div class="hr-advance" data-hr-advance>
       ${advance?`<div class="row"><b>${advanceLabel} · ${date(advance.due)}</b><span>${advanceText(advance)}</span></div>
         <small class="muted">${t('Edit the schedule or record payment under Mid-month advances.','Урьдчилгаа цалин хэсэгт хуваарь засах эсвэл олгосон дүнг бүртгэнэ.')}</small>`:
        s.hr.canScheduleAdvance?`<div class="grid2">
          ${field('advanceCost',advanceLabel,'mnt','min="1" step="1" max="9007199254740991" placeholder="'+t('Optional','Заавал биш')+'"')}
          ${field('advanceMonth',t('First advance month','Урьдчилгаа эхлэх сар'),'month','min="1000-01" max="9999-11"',payMonth)}
         </div>
         <small class="muted">${t('Enter an amount to add a task for the 15th of every month. Record payment under Mid-month advances to deduct it once.','Дүн оруулбал сар бүрийн 15-нд ажил үүснэ. Урьдчилгаа цалин хэсэгт олгосон дүнг бүртгэхэд цалингаас нэг удаа суутгана.')}</small>`:
        `<small class="muted">${t('Schedule advances in Monthly to-do.','Сарын ажлуудад урьдчилгаагаа товлоно уу.')}</small>`}
      </div>
      <div class="hr-advance">
       ${s.hr.canSetSecondPayment?`
        ${field('secondPayment',fixedPaymentLabel,'mnt','min="0" step="1" max="9007199254740991" placeholder="755,255" aria-describedby="hr-second-note"',r.secondPayment||'')}
        <small id="hr-second-note" class="muted">${t('Each month, split this amount from net pay after deductions and the advance. Pay the remainder separately. Leave blank or enter 0 to turn it off.',
          'Суутгал болон урьдчилгааг хассан цалингаас сар бүр энэ дүнг салгаж, үлдэгдлийг тусад нь олгоно. Идэвхгүй болгох бол хоосон үлдээх буюу 0 оруулна уу.')}</small>`:
        `<small class="muted">${t('Restart the updated app to set a fixed month-end payment.','Сарын эцсийн тогтмол олголтыг тохируулахын тулд шинэчилсэн аппыг дахин ажиллуулна уу.')}</small>`}
      </div>
      <small class="hr-pay-example" data-pay-example>${t('Example for a full month','Бүтэн сар ажилласан жишээ')} · ${t('Base','Үндсэн')} ${money(3000000)} · ${t('Tax base','Татварын суурь')} ${money(2500000)} · ${t('Advance','Урьдчилгаа')} ${money(1250000)} · ${fixedPaymentLabel} ${money(755255)}</small>
     </div>`}
    </details>
    <details class="hr-extra" ${manager?'hidden':''} ${r.notes?'open':''}>
      <summary>${t('Private notes','Хувийн тэмдэглэл')}</summary>
      <textarea aria-label="${t('Private notes','Хувийн тэмдэглэл')}" name="notes" maxlength="2000">${manager?'':e(r.notes)}</textarea>
    </details>
    <small class="muted">${manager?t('Save changes here, then export a file for CEO review.','Өөрчлөлтөө хадгалаад захиралд хянуулахаар экспортолно уу.'):local?t('Pay details are optional and apply to new drafts. You can edit them later.','Цалингийн мэдээллийг дараа нь оруулж болно. Өөрчлөлт нь шинэ ноорогт үйлчилнэ.'):t('Only the CEO sees this form. Changes apply to new payroll drafts. Use the org chart for the shared job title.','Зөвхөн захирал харна. Шинэ цалингийн ноорогт үйлчилнэ. Нийтийн албан тушаалыг бүтцийн хэсгээс засна.')}</small>
    <div class="actions hr-save">
     <button class="primary" type="submit">${t('Save employee','Хадгалах')}</button>
     ${manager||ctx.inlineDept||ctx.inlineEmployee||ctx.salaryEmployees?'':`<button type="submit" data-next="monthly">${t('Save & assign tasks','Хадгалаад ажил оноох')}</button>
     <button type="submit" data-next="payroll">${t('Save & open payroll','Хадгалаад цалин тооцох')}</button>`}
    </div></form>`);
  const form=box.querySelector('form');
  if(ctx.salaryEmployees&&r.person&&!focusBank)form.elements.rate.focus();
  const removeBank=form.querySelector('[data-remove-bank]');
  if(banking){
    const name=form.elements.bankName,number=form.elements.bankAccount;
    const syncBank=()=>{
      name.disabled=number.disabled=!!removeBank?.checked;
      name.required=!!bank||!!number.value.trim();
      number.required=name.value.trim()!==(bank?.bankName||'');
    };
    name.oninput=number.oninput=syncBank;
    if(removeBank)removeBank.onchange=syncBank;
    syncBank();
    if(focusBank)name.focus();
  }
  form.addEventListener('invalid',ev=>{const section=ev.target.closest('details');if(section)section.open=true},true);
  const nextButtons=form.querySelectorAll('[data-next]');
  const showNext=()=>{
    const inactive=form.elements.active.value!=='yes';
    for(const b of nextButtons)b.hidden=inactive;
    const plan=form.querySelector('[data-hr-advance]');
    if(plan){
      plan.hidden=inactive;
      for(const input of plan.querySelectorAll('input'))input.disabled=inactive;
    }
  };
  form.elements.active.onchange=showNext;showNext();
  if(showPay)form.elements.mode.onchange=()=>{
    CEO.mnt.set(form.elements.rate,'');
    form.querySelector('[data-rate-label]').textContent=rateLabel(form.elements.mode.value);
  };
  if(!manager){
    const check=form.elements.taxEnabled,base=form.elements.taxBase,restore=form.querySelector('[data-manual]');
    const cost=form.elements.advanceCost,first=form.elements.advanceMonth;
    if(cost)cost.oninput=()=>{first.required=!!cost.value};
    const showTax=()=>{
      base.parentElement.hidden=base.disabled=!check.checked||check.indeterminate;
      form.querySelector('[data-pay-example]').hidden=base.disabled||form.elements.mode.value!=='monthly';
      if(restore)restore.hidden=check.indeterminate;
      form.querySelector('[data-withhold-note]').textContent=check.indeterminate?
        t('Manual amounts are unchanged. Check the box to use automatic estimates.','Суутгалыг гараар оруулна. Автоматаар тооцоолох бол чагтална уу.'):
        check.checked?t('Use the verified tax salary for both deductions. Leave it blank to use gross earnings including meals.','ХХОАТ, НДШ-ийг баталгаажуулсан суурь цалингаас тооцно. Хоосон үлдээвэл хоолны мөнгө орсон нийт цалингаас тооцно.'):
        t('Income tax and employee insurance will both be zero. Verify eligibility before using this setting.','ХХОАТ болон ажилтны НДШ хоёулаа 0 болно. Суутгахгүй байх үндэслэлээ шалгана уу.');
    };
    check.indeterminate=legacy;
    check.onchange=showTax;
    form.elements.mode.addEventListener('change',showTax);
    if(restore)restore.onclick=()=>{check.checked=false;check.indeterminate=true;showTax()};
    showTax();
  }
  form.onsubmit=async ev=>{
    ev.preventDefault();const data=Object.fromEntries(new FormData(form));
    for(const k of ['rate','overtimeRate'])data[k]=CEO.mnt.parse(data[k]);
    data.scheduled=Number(data.scheduled||0);
    if(manager){
      data.notes='';
      if(!showPay)data.rate=data.overtimeRate=0;
    }else{
      if(removeBank?.checked){
        data.bankName=data.bankAccount='';
      }else if(banking&&!data.bankAccount.trim()&&data.bankName.trim()===(bank?.bankName||'')){
        delete data.bankName;delete data.bankAccount;
      }
      const check=form.elements.taxEnabled;
      if(!check.indeterminate){
        data.taxEnabled=check.checked;
        data.taxBase=check.checked?CEO.mnt.parse(data.taxBase):0;
      }
      if(data.mealRate===''&&r.person&&r.mealRate===undefined)delete data.mealRate;
      else data.mealRate=CEO.mnt.parse(data.mealRate);
      if(s.hr.canSetSecondPayment)data.secondPayment=CEO.mnt.parse(data.secondPayment);
      if(data.advanceCost)data.advancePlan={period:data.advanceMonth,cost:CEO.mnt.parse(data.advanceCost)};
      delete data.advanceCost;delete data.advanceMonth;
    }
    data.active=form.elements.active.value==='yes';
    const buttons=form.querySelectorAll('[type=submit]'),next=ev.submitter?.dataset.next;
    buttons.forEach(b=>b.disabled=true);
    try{
      const saved=await act({...data,action:'hr.save',person:r.person||'',rev:r.rev||0});
      close();toast(saved.advanceId?t('Employee saved. Monthly advance scheduled.','Ажилтныг хадгалж, сар бүрийн урьдчилгааг товлолоо.'):t('Employee saved','Хадгаллаа'));
      if(next&&data.active)go(next,next==='monthly'&&saved.advanceId?saved.advanceId:saved.id);
    }catch{buttons.forEach(b=>b.disabled=false)}
  };
 }
 function leave(){
   const rows=[...s.hr.leave].sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending'));
   q('[data-main]').innerHTML=`<section class="panel stack"><div class="row"><h2>${t('Leave requests','Чөлөөний хүсэлт')}</h2>${admin?`<button class="primary" data-request>${request}</button>`:''}</div>
   <small class="muted">${t('Leave decisions do not adjust timesheets or payroll automatically.','Чөлөөний шийдвэр цагийн бүртгэл, цалинд автоматаар нөлөөлөхгүй.')}</small>
   ${rows.map(r=>`<article class="hr-request"><div class="row"><b>${e(r.name)} · ${kinds[r.kind]}</b><span class="chip ${r.status==='approved'?'good':''}">${statuses[r.status]}</span></div>
     <p>${fmt(r.start)} – ${fmt(r.end)} · ${e(r.dept)}</p>${r.note?`<p>${e(r.note)}</p>`:''}
     ${r.decision?`<p class="muted">${e(r.decision)}</p>`:''}
     <div class="actions">${(manager?[]:r.status==='pending'?(admin?['approved','rejected']:['cancelled']):admin&&r.status==='approved'?['cancelled']:[]).map(k=>
       `<button class="small ${k==='approved'?'primary':''}" data-item="${r.id}" data-review="${k}">${{approved:t('Approve','Зөвшөөрөх'),rejected:t('Reject','Татгалзах'),cancelled:t('Cancel leave','Цуцлах')}[k]}</button>`).join('')}</div></article>`).join('')||`<p>${t('No requests yet.','Хүсэлт алга.')}</p>`}</section>`;
   if(admin)q('[data-request]').onclick=()=>active.length?leaveForm():edit();
   root.querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>leaveForm(rows.find(r=>r.id===b.dataset.item),b.dataset.review,b.textContent));
 }
 function leaveForm(r,status,caption){
   const box=modal(caption||request,`<form class="stack">${r?`<b>${e(r.name)} · ${fmt(r.start)} – ${fmt(r.end)}</b><label>${t('Decision note','Тайлбар')}<textarea name="decision" maxlength="500" ${status==='rejected'?'required':''}></textarea></label>`:`
    ${admin?`<label>${t('Employee','Ажилтан')}<select name="person">${options(Object.fromEntries(active.map(p=>[p.person,p.name+' · '+p.dept])),manager?active[0]?.person:s.user.id)}</select></label>`:''}
    <label>${t('Leave type','Чөлөөний төрөл')}<select name="kind">${options(kinds)}</select></label>
    <div class="grid2"><label>${t('From','Эхлэх')}<input type="date" name="start" value="${today}" required></label><label>${t('Through','Дуусах')}<input type="date" name="end" value="${today}" required></label></div>
    <label>${t('Note for the CEO','Захиралд өгөх тайлбар')}<textarea name="note" maxlength="500" placeholder="${t('Optional. Leave out medical details.','Эмнэлгийн мэдээлэл оруулахгүй.') }"></textarea></label>` }
    <button class="primary">${caption||request}</button></form>`);
   box.querySelector('form').onsubmit=async ev=>{
    ev.preventDefault();const b=ev.target.querySelector('button');b.disabled=true;
    try{await api({...Object.fromEntries(new FormData(ev.target)),action:r?'hr.review':'hr.request',id:r?.id,rev:r?.rev,status});close();go('hr','leave')}catch(err){toast(err.message);b.disabled=false}
   };
 }
 if(admin&&!manager&&ctx.salaryEmployees){
   salaryEmployees();
   if(id==='new')edit();
   else if(employee(id)?.active)detail(employee(id));
   return;
 }
 if(admin&&ctx.inlineEmployee)return edit(ctx.inlineEmployee);
 if(admin&&ctx.inlineDept)return edit({dept:ctx.inlineDept});
 draw();
 if(admin&&id==='new')edit();
 else if(admin&&employee(id))detail(employee(id));
};
})();
