/* Keep the HR register separate from the shared organization chart. */
(()=>{
'use strict';
CEO.pages.hr=ctx=>{
 const {s,root,t,esc:e,date,money,today,id,go,act,api,refresh,toast,modal,close,csv,icon,num}=ctx;
 const manager=s.manager,team=s.exchange?.team,scope=manager&&team?.dept,showPay=!manager||team?.pay;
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
 const teams=Array.from(new Set([...records.map(r=>r.dept),...s.people.map(p=>p.dept)])).sort();
 const employee=key=>records.find(r=>r.person===key);
 let tab=admin&&id!=='leave'?'directory':'leave',query='',dept='',status='active';
 const profileName=r=>`<div class="hr-person"><span class="avatar">${initials(r)}</span><div><b>${e(r.name)}</b><small>${e(r.code||t('No code','Кодгүй'))} · ${e(title(r)||r.dept)}</small></div></div>`;
 function draw(){
   const hours=s.timesheets.sheets.filter(r=>r.status===(admin?'submitted':'returned')).length;
   const actions=[
    ['timesheets',t('Timesheets','Цагийн бүртгэл'),admin&&!manager?t(`${hours} waiting for approval`,`${hours} батлах шаардлагатай`):t('Upload or enter hours','Цаг оруулах')],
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
     <button ${manager?'hidden':''} data-hrgo="people">${t('Org chart','Бүтэц')}${icon('arrow')}</button></div>`:''}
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
    <div class="row"><div><h2>${t('Employee directory','Ажилтны жагсаалт')}</h2><small class="muted">${manager?t('Local manager','Менежер'):t('CEO only','Зөвхөн захирал')} · ${teams.length} ${t('departments','хэлтэс')} · ${expiring} ${t('contracts due within 30 days or past due','гэрээний хугацаа дууссан эсвэл 30 хоногт дуусна')}</small></div>
    <button data-export class="small">${icon('download')}${t('Export CSV','CSV татах')}</button></div>
    <div class="hr-filters"><input type="search" placeholder="${t('Search by name, code or role','Нэр, код, албан тушаал')}" aria-label="${t('Find employee','Ажилтан хайх')}" value="${e(query)}">
    <select aria-label="${t('Department','Хэлтэс')}" data-dept>${options({'':t('All departments','Бүх хэлтэс'),...Object.fromEntries(teams.map(n=>[n,n]))},dept)}</select>
    <select aria-label="${t('Employment status','Ажил эрхлэлтийн төлөв')}" data-status>${options({active:t('Active','Идэвхтэй'),missing:t('Needs setup','Тохиргоо дутуу'),expiring:t('Contract due','Гэрээ дуусах'),inactive:t('Inactive','Идэвхгүй'),all:t('All employees','Бүх ажилтан')},status)}</select></div>
    <div data-directory></div></section>`;
   q('input[type=search]').oninput=ev=>{query=ev.target.value;filter()};
   q('[data-dept]').onchange=ev=>{dept=ev.target.value;filter()};
   q('[data-status]').onchange=ev=>{status=ev.target.value;filter()};
   filter();
 }
 function filter(){
   const list=records.filter(r=>(!dept||r.dept===dept)&&[r.name,r.code,title(r),r.email,r.dept].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase().trim())&&
     ({all:true,active:r.active,inactive:!r.active,missing:r.active&&(!r.code||(showPay&&!r.rate)),expiring:contractSoon(r)})[status]).sort((a,b)=>a.name.localeCompare(b.name));
   q('[data-directory]').innerHTML=list.length?`<div class="tablewrap"><table><thead><tr>${[t('Employee','Ажилтан'),t('Department','Хэлтэс'),t('Contract','Гэрээ'),t('Pay basis','Цалин'),manager?t('Status','Төлөв'):t('Access','Эрх'),''].map(v=>`<th>${v}</th>`).join('')}</tr></thead>
    <tbody>${list.map(r=>`<tr><td><button class="ghost" data-person="${r.person}">${profileName(r)}</button></td><td>${e(r.dept)}</td>
    <td>${contracts[r.contract]||'—'}${r.end?`<small class="${contractSoon(r)?'hr-alert':''}">${fmt(r.end)}</small>`:''}</td><td>${modes[r.mode]||'—'}</td>
    <td><span class="chip ${r.active&&r.account?'good':''}">${!r.active?t('Inactive','Идэвхгүй'):manager?t('Active','Идэвхтэй'):r.account?t('Account','Бүртгэлтэй'):r.invited?t('Invited','Урьсан'):t('No login','Эрхгүй')}</span></td>
    <td><button class="small" data-person="${r.person}">${r.rev?t('View','Харах'):t('Set up','Тохируулах')}</button></td></tr>`).join('')}</tbody></table></div>`:`<p class="muted">${t('No matching employees.','Ажилтан олдсонгүй.')}</p>`;
   root.querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>detail(employee(b.dataset.person)));
   q('[data-export]').disabled=!list.length;
   q('[data-export]').onclick=()=>csv('employee-directory.csv',[['Code','Name','Department','Role','Contract','Start','End','Pay basis','Active'],...list.map(r=>[r.code,r.name,r.dept,title(r),r.contract,r.start,r.end,r.mode,r.active])]);
 }
 function detail(r){
   const rows=[[t('Department','Хэлтэс'),r.dept],[t('Contract','Гэрээ'),contracts[r.contract]||'—'],[t('Start date','Эхлэх'),fmt(r.start)],[t('End date','Дуусах'),fmt(r.end)],
    [t('Pay basis','Цалин'),modes[r.mode]||'—'],[t('Base rate','Үндсэн дүн'),r.rate?money(r.rate):'—'],[t('Scheduled hours','Төлөвлөгөөт цаг'),r.scheduled||'—'],[t('Overtime / h','Илүү цагийн хөлс'),r.overtimeRate?money(r.overtimeRate):'—']];
   if(!showPay){rows.splice(7,1);rows.splice(5,1)}
   const box=modal(t('Employee record','Ажилтны мэдээлэл'),`<div class="stack">
    <div class="row">${profileName(r)}<button class="primary" data-edit>${r.rev?t('Edit record','Засах'):t('Set up','Тохируулах')}</button></div>
    <div class="hr-facts">${rows.map(([k,v])=>`<div><small>${k}</small><b>${e(v)}</b></div>`).join('')}</div>
    ${!manager&&r.notes?`<p class="hr-note">${e(r.notes)}</p>`:''}
    <div class="actions">${r.active?`<button data-page="timesheets">${t('Enter hours','Цаг оруулах')}</button><button data-page="staffwork">${t('Staff planner','Ажлын төлөвлөгөө')}</button>${manager?'':'<button data-page="payroll">'+t('Payroll','Цалин')+'</button>'}`:''}
    ${!manager&&r.account&&r.active?`<button data-page="people">${t('Team profile','Багийн мэдээлэл')}</button>`:''}
    ${!manager&&r.rev?`<button data-page="versions">${t('History','Түүх')} · v${r.rev}</button>`:''}</div>
    ${manager?'':r.invited||r.account?`<div class="row"><small>${e(r.invited||r.email)}</small><button class="small" data-departments>${t('Manage access','Эрх удирдах')}</button></div>`:
      r.active&&r.rev?`<form class="stack" data-invite><label>${t('Invite to this employee record','Энэ бүртгэлд ажилтан урих')}<input name="email" type="email" autocomplete="off" required placeholder="name@example.com"></label><small>${t('The employee can view their own timesheets and department budgets. No email is sent.','Өөрийн цагийн бүртгэл болон хэлтсийн төсвийг харах эрхтэй болно. Имэйл илгээхгүй.')}</small><button>${t('Create invitation','Урилга үүсгэх')}</button></form>`:''}
    </div>`);
   box.querySelector('[data-edit]').onclick=()=>edit(r);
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
 function edit(r={}){
  const fixed=r.fixed||r.account||r.invited,cap=!showPay?t('Work schedule','Ажлын хуваарь'):t('Pay defaults · MNT','Цалингийн тохиргоо · ₮');
  const field=(key,caption,type='text',extra='',value=r[key])=>`<label>${caption}<input type="${type}" name="${key}" value="${e(value)}" ${extra}></label>`;
  const box=modal(r.person?t('Edit employee','Ажилтан засах'):t('Add employee','Ажилтан нэмэх'),`<form class="stack">
    <div class="grid2">${field('code',t('Employee code','Ажилтны код'),'text','required maxlength="40" placeholder="OD-001"')}
    ${field('name',t('Full name','Овог нэр'),'text','required maxlength="240" '+(fixed?'readonly':''))}
    ${field('dept',t('Department','Хэлтэс'),'text','required list="hr-depts" maxlength="240" '+(fixed||scope?'readonly':''),scope||r.dept)}
    ${field('title',t('Job title','Албан тушаал'),'text','maxlength="120"',title(r))}
    <datalist id="hr-depts">${teams.map(n=>`<option value="${e(n)}"></option>`).join('')}</datalist>
    <label>${t('Contract','Гэрээ')}<select name="contract">${options(contracts,r.contract)}</select></label>
    <label>${t('Status','Төлөв')}<select name="active" ${fixed||manager?'disabled':''}>${options({yes:t('Active','Идэвхтэй'),no:t('Inactive','Идэвхгүй')},r.active===false?'no':'yes')}</select></label>
    ${field('start',t('Start date','Эхлэх огноо'),'date')}${field('end',t('Contract end','Гэрээ дуусах'),'date')}</div>
    <h3>${cap}</h3><div class="grid2">
    <label>${t('Pay basis','Цалин')}<select name="mode">${options(modes,r.mode)}</select></label>
    ${!showPay?'':field('rate',t('Salary or hourly rate','Сарын цалин эсвэл цагийн хөлс'),'number','min="0" step="1"',r.rate||'')}
    ${field('scheduled',t('Monthly scheduled hours','Сарын төлөвлөгөөт цаг'),'number','min="0" max="744" step=".01"')}
    ${!showPay?'':field('overtimeRate',t('Overtime rate per hour','Илүү цагийн хөлс'),'number','min="0" step="1"',r.overtimeRate||'')}</div>
    <label ${manager?'hidden':''}>${t('Private notes','Хувийн тэмдэглэл')}<textarea name="notes" maxlength="2000">${manager?'':e(r.notes)}</textarea></label>
    <small class="muted">${manager?t('Save changes here, then export a file for CEO review.','Өөрчлөлтөө хадгалаад захиралд хянуулахаар экспортолно уу.'):t('Only the CEO sees this form. Changes apply to new payroll drafts. Use the org chart for the shared job title.','Зөвхөн захирал харна. Шинэ цалингийн ноорогт үйлчилнэ. Нийтийн албан тушаалыг бүтцийн хэсгээс засна.')}</small>
    <button class="primary">${t('Save employee','Хадгалах')}</button></form>`);
  const form=box.querySelector('form');
  if(showPay)form.elements.mode.onchange=()=>{form.elements.rate.value=''};
  form.onsubmit=async ev=>{
    ev.preventDefault();const data=Object.fromEntries(new FormData(form));
    for(const k of ['rate','scheduled','overtimeRate'])data[k]=Number(data[k]||0);
    if(manager){
      data.notes='';
      if(!showPay)data.rate=data.overtimeRate=0;
    }
    data.active=form.elements.active.value==='yes';
    const b=form.querySelector('button');b.disabled=true;
    try{await act({...data,action:'hr.save',person:r.person||'',rev:r.rev||0});close();toast(t('Employee saved','Хадгаллаа'))}catch{b.disabled=false}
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
 draw();
 if(admin&&employee(id))detail(employee(id));
};
})();
