/* Monthly company and staff checklists. */
(()=>{
 'use strict';
 let saved,savedAdvances;
 const validMonth=month=>/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month);
 const monthShift=(p,n)=>{
   const d=new Date(p+'-01T00:00:00Z');
   d.setUTCMonth(d.getUTCMonth()+n);
   return d.toISOString().slice(0,7);
 };
 const endOfMonth=p=>{
   const d=new Date(p+'-01T00:00:00Z');
   d.setUTCMonth(d.getUTCMonth()+1,0);
   return d.toISOString().slice(0,10);
 };
 const normalize=v=>v.trim().replace(/\s+/g,' ').toLowerCase();
 CEO.pages.monthly=ctx=>checklist(ctx,false);
 CEO.pages.salaryadvances=ctx=>checklist(ctx,true);
 function checklist({s,id,root,t,esc:e,num,today,date,api,modal,close,toast,refresh,go,icon,csv},advancesOnly){
   if(advancesOnly&&(!s.user?.admin||s.manager)){
     root.textContent=t('Only the CEO can see salary advances.','Цалингийн урьдчилгааг зөвхөн захирал харна.');
     return;
   }
   const q=sel=>root.querySelector(sel);
   const {admin}=s.user,current=today.slice(0,7);
   const visible=rows=>advancesOnly?rows.filter(x=>x.salaryAdvance):rows;
   const items=visible([...s.monthly.items,...(s.monthly.upcoming||[])]);
   const mnt=amount=>'₮'+amount.toLocaleString('en-US');
   const payroll=admin&&!s.manager?(s.payroll?.entries||[]):[];
   const loaded=new Map(),loading=new Set(),failed=new Map();
   const L={
     title:t('Monthly tasks','Сарын ажлууд'), all:t('All tasks','Бүх ажил'),
     company:t('Company tasks','Компанийн ажлууд'), everyone:t('All companies','Бүх компани'),
     person:t('Employee','Ажилтан'), add:t('Add task','Ажил нэмэх'), edit:t('Edit task','Ажил засах'),
     mine:t('My tasks','Миний ажлууд'), companies:t('Company','Компани'), name:t('Task','Ажил'),
     high:t('High priority','Чухал'), normal:t('Normal','Энгийн'), due:t('Due date','Дуусах огноо'),
     open:t('Open','Хийх'), done:t('Completed','Дууссан'), allStatus:t('All','Бүгд'),
     overdue:t('Overdue','Хугацаа хэтэрсэн'), priority:t('Priority','Ач холбогдол'),
     note:t('Notes','Тэмдэглэл'), cancel:t('Cancel','Болих'), remove:t('Remove','Устгах'),
     search:t('Search tasks','Ажил хайх'), copy:t('Copy unfinished','Дуусаагүйг хуулах'),
     cost:t('Planned cost','Төлөвлөсөн зардал'),paid:t('Paid','Төлсөн'),balance:t('Remaining','Үлдэгдэл'),
     paidDate:t('Last payment','Сүүлд төлсөн огноо'),pay:t('Update payment','Төлөлт засах'),full:t('Paid in full','Бүрэн төлсөн'),
     repeat:t('Repeat monthly','Сар бүр давтах'),monthly:t('Monthly','Сар бүр'),until:t('Final month (optional)','Сүүлийн сар (заавал биш)'),
     inactive:t('Inactive employee','Идэвхгүй ажилтан'), assigned:t('Task list','Ажлын жагсаалт'),
     advance:t('Salary advance','Цалингийн урьдчилгаа'),advances:t('Salary advances','Цалингийн урьдчилгаа'),
     advanced:t('Advances paid','Олгосон урьдчилгаа'),advanceCost:t('Fixed advance','Тогтмол урьдчилгаа'),
     record:t('Record payment','Төлөлт бүртгэх'),locked:t('Payroll locked','Цалин баталсан'),
     payroll:t('Payroll','Цалин'),addEmployee:t('Add employee','Ажилтан нэмэх')
   };
   if(advancesOnly)Object.assign(L,{
     title:L.advances,all:t('All employees','Бүх ажилтан'),cost:t('Scheduled','Товлосон дүн'),
     search:t('Search by employee or ID','Нэр, дугаараар хайх'),edit:t('Edit advance','Урьдчилгаа засах'),
     done:L.full,open:t('Payment due','Үлдэгдэлтэй'),name:L.advance
   });
   const options=(pairs,value)=>pairs.map(([key,label])=>
     `<option value="${e(key)}" ${value===key?'selected':''}>${e(label)}</option>`).join('');
   const roster=admin?[...s.hr.records]:[{person:s.user.id,name:s.user.name,dept:s.user.dept,active:true,
     company:items.find(x=>x.person===s.user.id)?.company||''}];
   const people=new Map(roster.map(p=>[p.person,p]));
   for(const x of [...payroll,...items])if(x.person&&!people.has(x.person)){
     const p={person:x.person,name:x.name||L.inactive,company:x.company,code:x.code||x.person.slice(0,6),active:false};
     roster.push(p);people.set(p.person,p);
   }
   roster.sort((a,b)=>Number(b.active)-Number(a.active)||a.name.localeCompare(b.name));
   const active=roster.filter(p=>p.active);
   const employeeName=p=>[p.name,p.code,p.dept,p.company].filter(Boolean).join(' · ');
   const display=x=>x.person?employeeName(people.get(x.person)):(x.company||L.everyone);
   const slipFor=x=>payroll.find(r=>r.person===x.person&&r.period===x.period);
   const locked=x=>slipFor(x)?.status==='final';
   const addEmployee=()=>go(advancesOnly?'salaryemployees':'hr','new');
   const openPayroll=x=>go('payroll',advancesOnly&&loaded.has(x.period)?x.person:x.id);
   const companies=new Map();
   for(const name of [...(admin?['Oyudent LLC','Centech LLC']:[]),...roster.map(p=>p.company),...items.map(x=>x.company),...payroll.map(x=>x.company)]){
     if(name&&!companies.has(normalize(name)))companies.set(normalize(name),name);
   }
   const requested=items.find(x=>x.id===id);
   const shared=advancesOnly&&validMonth(CEO.salaryMonth)?CEO.salaryMonth:current;
   const initial={owner:s.user.id,month:requested?.period||(validMonth(id)?id:shared),scope:requested?.person??(people.has(id)?id:'*'),
     company:'',status:!advancesOnly&&admin&&id==='advances'?'advance':'all',search:'',compare:'',payScope:'all'};
   const last=advancesOnly?savedAdvances:saved;
   const f=!id&&last?.owner===s.user.id&&(!advancesOnly||last.month===shared)?last:initial;
   if(advancesOnly){
     savedAdvances=f;
     CEO.salaryMonth=f.month;
   }else saved=f;
   if(f.scope&&f.scope!=='*'&&!people.has(f.scope))f.scope='*';
   if(!companies.has(f.company))f.company='';
   const scopeLabel=key=>key==='*'?L.all:!key?L.company:admin?people.get(key).name:L.mine;
   const monthName=p=>t(new Date(p+'-01T00:00:00Z').toLocaleDateString('en-US',
     {month:'long',year:'numeric',timeZone:'UTC'}),`${p.slice(0,4)} оны ${Number(p.slice(5))}-р сар`);
   const overdue=x=>!x.done&&(x.due||endOfMonth(x.period))<today;
   const statuses=advancesOnly?{all:L.allStatus,unpaid:L.open,late:L.overdue,paid:L.full}:
     {all:L.allStatus,open:L.open,late:L.overdue,high:L.high,done:L.done,repeat:L.monthly,
     ...(admin?{advance:L.advances,unpaid:t('Payment due','Үлдэгдэлтэй'),paid:L.full}:{})};
   const priorityOptions=[['normal',L.normal],['high',L.high]];
   const changeMonth=(month)=>{
     if(!validMonth(month)){q('[data-month]').value=f.month;return}
     if(advancesOnly)CEO.salaryMonth=month;
     f.month=month;draw();
   };
   root.innerHTML=`<section class="stack mt${advancesOnly?' mt-advances':''}">
     <div class="row intro"><div><h1>${L.title}</h1>
       <p class="muted">${advancesOnly?t('Schedule fixed monthly advances. Record what you paid to deduct it once from that month’s salary.','Сар бүрийн тогтмол урьдчилгааг товлоно. Бүртгэсэн төлөлтийг тухайн сарын цалингаас нэг удаа хасна.'):
         admin?t('Schedule bills and tasks. Record mid-month advances to deduct them from payroll.','Ажил, төлбөрөө төлөвлөнө. Сарын дундуур олгосон урьдчилгааг бүртгэхэд цалингаас хасна.'):
         t('Check off your tasks and follow company progress.','Өөрийн ажлаа дууссан гэж тэмдэглэж, компанийн ажлын явцыг харна уу.')}</p></div>
       <div class="actions"><button data-export>${icon('download')}${t('Export CSV','CSV татах')}</button>
       ${advancesOnly?`<button data-add-advance class="primary">${icon('plus')}${t('Schedule advance','Урьдчилгаа товлох')}</button>`:
         admin?`<button data-add-advance>${icon('payroll')}${L.advance}</button>
       <button data-add class="primary">${icon('plus')}${L.add}</button>`:''}</div>
     </div>
     <div class="row mt-period">
       <div class="actions">
         <button data-step="-1" aria-label="${t('Previous month','Өмнөх сар')}">${icon('left')}</button>
         <label class="mt-picker">${icon('calendar')}<b data-month-label></b>
           <input data-month type="month" min="1000-01" max="9999-12" aria-label="${t('Month','Сар')}">
         </label>
         <button data-step="1" aria-label="${t('Next month','Дараагийн сар')}">${icon('arrow')}</button>
         <button class="small ghost" data-current>${t('This month','Энэ сар')}</button>
       </div>
       <select data-company aria-label="${L.companies}">${options([['',L.everyone],...companies],f.company)}</select>
     </div>
     ${admin&&!advancesOnly?`<section class="panel mt-compare" data-compare>
       <div class="row mt-compare-head">
         <div><h2>${t('Month comparison','Сарын харьцуулалт')}</h2><small class="muted" data-compare-label></small></div>
         <div class="actions">
           <label>${t('Compare with','Харьцуулах сар')}<input type="month" data-compare-month min="1000-01" max="9999-12" placeholder="YYYY-MM"></label>
           <button class="small ghost" data-compare-reset>${t('Use prior month','Өмнөх сартай харьцуулах')}</button>
           <label>${t('Salary','Цалин')}<select data-pay-scope>${options([['all',t('Include drafts','Ноорог оруулах')],['final',t('Locked only','Зөвхөн баталсан')]],f.payScope)}</select></label>
         </div>
       </div>
       <div data-compare-values aria-live="polite"></div>
     </section>`:''}
     <div class="mt-layout">
       <section class="panel mt-lists">
         <div data-main-lists></div>
         <div class="mt-roster-title"><b>${admin?t('Employees','Ажилтнууд'):L.mine}</b>
           ${admin?`<button class="small ghost" data-hr aria-label="${t('Add employee','Ажилтан нэмэх')}" title="${t('Add employee','Ажилтан нэмэх')}">${icon('plus')}</button>`:''}</div>
         ${admin?`<input data-roster-search type="search" placeholder="${t('Find an employee','Ажилтан хайх')}" aria-label="${t('Find an employee','Ажилтан хайх')}">`:''}
         <div data-roster></div>
       </section>
       <section class="panel mt-board">
         <div class="row mt-head"><div><h2 data-heading></h2><small data-progress-text class="muted"></small></div>
           <div class="actions"><strong data-percent></strong>${admin&&!advancesOnly?`<button class="small" data-copy>${icon('arrow')}${L.copy}</button>`:''}</div>
         </div>
         <progress data-progress max="1" value="0" aria-label="${t('Completion','Гүйцэтгэл')}"></progress>
         ${admin?`<div class="mt-totals" data-totals aria-live="polite"></div>
           ${advancesOnly?'':'<div class="mt-advance-summary" data-advance-totals aria-live="polite" hidden></div>'}`:''}
         <div class="mt-tools">
           <input type="search" data-search placeholder="${L.search}" aria-label="${L.search}" value="${e(f.search)}">
           <select data-status aria-label="${t('Status','Төлөв')}">${options(Object.entries(statuses),f.status)}</select>
         </div>
         <small class="muted" data-results aria-live="polite"></small>
         <div data-tasks></div>
       </section>
     </div>
   </section>`;
   const picker=q('[data-month]');
   picker.onchange=()=>changeMonth(picker.value);
   if(picker.type==='month'&&picker.showPicker)picker.onclick=()=>{try{picker.showPicker()}catch{}};
   else q('.mt-picker').classList.add('mt-native');
   root.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>changeMonth(monthShift(f.month,Number(b.dataset.step))));
   q('[data-current]').onclick=()=>changeMonth(current);
   q('[data-company]').onchange=ev=>{
     f.company=ev.target.value;
     if(people.has(f.scope)&&f.company&&normalize(people.get(f.scope).company||'')!==f.company)f.scope='*';
     if(admin)q('[data-roster-search]').value='';
     draw();
   };
   q('[data-search]').oninput=ev=>{f.search=ev.target.value;draw()};
   q('[data-status]').onchange=ev=>{f.status=ev.target.value;draw()};
   if(admin&&!advancesOnly){
     q('[data-compare-month]').onchange=ev=>{
       const value=ev.target.value;
       if(value&&(!validMonth(value)||value===f.month)){
         toast(t('Choose a different month.','Өөр сар сонгоно уу.'));
       }else f.compare=value;
       draw();
     };
     q('[data-compare-reset]').onclick=()=>{f.compare='';draw()};
     q('[data-pay-scope]').onchange=ev=>{f.payScope=ev.target.value;draw()};
     q('[data-add]').onclick=()=>edit();
   }
   if(admin){
     q('[data-hr]').onclick=addEmployee;
     q('[data-roster-search]').oninput=()=>draw();
     q('[data-add-advance]').onclick=()=>advance();
   }
   function resetFilters(){
     f.status=q('[data-status]').value='all';
     f.search=q('[data-search]').value='';
   }
   const byCompany=v=>!f.company||normalize(v||'')===f.company;
   const payCompany=x=>x.company||people.get(x.person)?.company||'';
   const prior=()=>f.compare||(f.month==='1000-01'?'':monthShift(f.month,-1));
   function listFor(period){
     if(!period)return [];
     if(period<s.monthly.from||period>s.monthly.through){
       if(!loaded.has(period)){
         if(!loading.has(period)&&!failed.has(period)){
           loading.add(period);
           api({action:'monthly.period',period}).then(r=>loaded.set(period,visible(r.items)))
             .catch(err=>failed.set(period,err.message)).finally(()=>{
               loading.delete(period);
               if(root.isConnected&&(period===f.month||(admin&&period===prior())))draw();
             });
         }
         return null;
       }
       return loaded.get(period).filter(x=>byCompany(x.company));
     }
     return items.filter(x=>x.period===period&&byCompany(x.company));
   }
   function pending(box,period){
     if(!failed.has(period)){
       box.innerHTML='<p class="muted">'+t('Loading month…','Сарыг ачаалж байна…')+'</p>';
       return;
     }
     box.innerHTML=`<div class="row"><span class="bad">${e(failed.get(period))}</span><button data-retry>${t('Retry','Дахин оролдох')}</button></div>`;
     box.querySelector('[data-retry]').onclick=()=>{failed.delete(period);draw()};
   }
   function compare(month,previous){
     const base=prior(),box=q('[data-compare-values]');
     q('[data-compare-month]').value=base;
     q('[data-compare-reset]').disabled=!f.compare;
     q('[data-compare-label]').textContent=[companies.get(f.company)||L.everyone,scopeLabel(f.scope)].join(' · ');
     if(!base){box.textContent=t('Choose another month to compare.','Харьцуулах сараа сонгоно уу.');return}
     if(!month||!previous){pending(box,!month?f.month:base);return}
     function summary(period,rows){
       const tasks=f.scope==='*'?rows:rows.filter(x=>x.person===f.scope);
       const done=tasks.filter(x=>x.done).length;
       const entries=payroll.filter(x=>x.period===period&&byCompany(payCompany(x))&&(!people.has(f.scope)||x.person===f.scope));
       const locked=entries.filter(x=>x.status==='final'),salaries=f.payScope==='final'?locked:entries;
       const sum=(list,k)=>list.reduce((n,x)=>n+BigInt(x[k]||0),0n);
       return {count:tasks.length,done,open:tasks.length-done,paid:sum(tasks.filter(x=>!x.salaryAdvance),'paid'),
         advance:sum(tasks.filter(x=>x.salaryAdvance),'paid'),
         net:salaries.length?sum(salaries,'net'):null,gross:salaries.length?sum(salaries,'gross'):null,
         locked:locked.length,draft:entries.length-locked.length};
     }
     const a=summary(f.month,month),b=summary(base,previous);
     const amount=(val,currency,diff=false)=>{
       if(val===null)return '—';
       const sign=val<0?'−':diff&&val>0?'+':'',value=val<0?-val:val;
       return sign+(currency?mnt(value):num(value));
     };
     const line=(key,label,currency=false)=>{
       const delta=a[key]===null||b[key]===null?null:a[key]-b[key];
       return `<tr data-metric="${key}"><th scope="row">${label}</th><td>${amount(a[key],currency)}</td>
         <td>${amount(b[key],currency)}</td><td>${amount(delta,currency,true)}</td></tr>`;
     };
     const table=(label,rows)=>`<div class="tablewrap"><table aria-label="${label}">
       <thead><tr><th scope="col">${label}</th><th scope="col">${f.month}</th><th scope="col">${base}</th>
       <th scope="col" title="${f.month} − ${base}">${t('Change','Зөрүү')}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
     const staff=people.has(f.scope)?t('Salary','Цалин'):t('Team payroll','Багийн цалин');
     box.innerHTML=`<div class="mt-comparison-grid">
       ${table(t('Tasks','Ажлууд'),line('count',t('Scheduled','Төлөвлөсөн'))+line('done',L.done)+line('open',L.open)+line('paid',t('Expenses paid','Төлсөн зардал'),true)+line('advance',L.advanced,true))}
       ${table(staff,line('gross',t('Gross pay','Нийт цалин'),true)+line('net',t('Net pay','Гарт олгох'),true)+line('locked',t('Locked slips','Баталсан'))+line('draft',t('Draft slips','Ноорог')))}
     </div>
     <small class="muted">${t('Expenses exclude salary advances. Net pay is the remaining amount after advances and other deductions.','Олгосон урьдчилгааг зардлаас тусад нь харуулна. Гарт олгох цалин нь урьдчилгаа болон бусад суутгалыг хассан дүн.')}
       ${a.net===null||b.net===null?t('A dash means no matching payslip.','Зураас нь тохирох цалингийн бүртгэл байхгүйг заана.'):''}</small>`;
   }
   function draw(){
     picker.value=f.month;
     q('[data-month-label]').textContent=monthName(f.month);
     q('[data-step="-1"]').disabled=f.month==='1000-01';
     q('[data-step="1"]').disabled=f.month==='9999-12';
     q('[data-current]').disabled=f.month===current;
     if(f.compare===f.month)f.compare='';
     const month=listFor(f.month),previous=admin&&!advancesOnly?listFor(prior()):[];
     if(admin&&!advancesOnly)compare(month,previous);
     if(!month){
       q('.mt-board').setAttribute('aria-busy','true');
       q('[data-tasks]').innerHTML='';
       if(!admin||advancesOnly)pending(q('[data-tasks]'),f.month);
       for(const sel of ['[data-copy]','[data-export]','[data-add]','[data-add-advance]'])if(q(sel))q(sel).disabled=true;
       return;
     }
     q('.mt-board').removeAttribute('aria-busy');
     if(admin){
       if(!advancesOnly)q('[data-add]').disabled=false;
       q('[data-add-advance]').disabled=f.month==='9999-12';
     }
     const byScope=new Map([['*',month]]);
     for(const task of month){
       if(!byScope.has(task.person))byScope.set(task.person,[]);
       byScope.get(task.person).push(task);
     }
     const listButton=(scope,p)=>{
       const tasks=byScope.get(scope)||[],completed=tasks.filter(x=>x.done).length;
       const symbol=p?e(p.name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()):icon(scope?'list':'teams');
       const info=p?[p.active?p.dept:L.inactive,p.code].filter(Boolean).join(' · '):'';
       return `<button data-scope="${e(scope)}" aria-pressed="${f.scope===scope}">
         <span class="mt-icon">${symbol}</span><span class="mt-person">${e(scopeLabel(scope))}${info?`<small>${e(info)}</small>`:''}</span>
         <small class="mt-total ${tasks.length&&completed===tasks.length?'good':''}">${completed}/${tasks.length}</small></button>`;
     };
     q('[data-main-lists]').innerHTML=listButton('*')+(advancesOnly?'':listButton(''));
     const lookup=normalize(q('[data-roster-search]')?.value||'');
     const comparedEmployees=new Set(payroll.filter(x=>(x.period===f.month||x.period===prior())&&byCompany(payCompany(x))).map(x=>x.person));
     for(const x of previous||[])if(x.person)comparedEmployees.add(x.person);
     const shown=roster.filter(p=>(comparedEmployees.has(p.person)||byScope.has(p.person)||p.active&&byCompany(p.company))&&normalize(employeeName(p)).includes(lookup));
     const directory=q('[data-roster]'),scroll=directory.scrollTop;
     directory.innerHTML=shown.map(p=>listButton(p.person,p)).join('')||
       `<small class="muted">${t('No matching employees','Тохирох ажилтан алга')}</small>`;
     directory.scrollTop=scroll;
     root.querySelectorAll('[data-scope]').forEach(btn=>btn.onclick=()=>{f.scope=btn.dataset.scope;resetFilters();draw()});
     const group=byScope.get(f.scope)||[],total=group.length,completed=group.filter(x=>x.done).length;
     const late=group.filter(overdue).length;
     q('[data-heading]').textContent=scopeLabel(f.scope);
     q('[data-progress-text]').textContent=advancesOnly?
       t(`${completed} of ${total} paid in full · ${late} overdue`,`${total} урьдчилгаанаас ${completed} бүрэн олгосон · ${late} хугацаа хэтэрсэн`):
       `${completed} / ${total} ${t('completed','дууссан')} · ${total-completed} ${t('open','хийх')} · ${late} ${t('overdue','хугацаа хэтэрсэн')}`;
     q('[data-percent]').textContent=(total?Math.round(completed/total*100):0)+'%';
     q('[data-progress]').max=total||1;
     q('[data-progress]').value=completed;
     if(admin){
       const amounts=advancesOnly?group:group.filter(x=>!x.salaryAdvance);
       const sum=(list,key)=>list.reduce((a,x)=>a+BigInt(x[key]||0),0n);
       const total=sum(amounts,'cost'),paid=sum(amounts,'paid');
       q('[data-totals]').innerHTML=[[L.cost,total,''],[L.paid,paid,'good'],[L.balance,total-paid,total>paid?'mt-owed':'']].map(([label,value,cls])=>
         `<div><small>${label}</small><strong class="${cls}">${mnt(value)}</strong></div>`).join('');
       const summary=q('[data-advance-totals]'),advances=group.filter(x=>x.salaryAdvance);
       if(summary){summary.replaceChildren();summary.hidden=!advances.length}
       if(summary&&advances.length){
         const planned=sum(advances,'cost'),paid=sum(advances,'paid');
         summary.innerHTML=`<div><strong>${icon('payroll')}${L.advances}</strong>
           <span>${L.paid} <b>${mnt(paid)}</b> / ${mnt(planned)}</span>
           <span class="${planned>paid?'mt-owed':'good'}">${planned>paid?L.balance+' '+mnt(planned-paid):L.full}</span></div>
           <button class="small" type="button" aria-pressed="${f.status==='advance'}">
             ${f.status==='advance'?L.allStatus:t('Show advances','Урьдчилгаа харах')}</button>`;
         summary.querySelector('button').onclick=()=>{
           const show=f.status!=='advance';resetFilters();
           if(show)f.status=q('[data-status]').value='advance';
           draw();
         };
       }
     }
     const search=normalize(f.search);
     const rows=group.filter(x=>({all:true,open:!x.done,late:overdue(x),done:x.done,high:x.priority==='high',repeat:x.repeat,advance:x.salaryAdvance,unpaid:x.balance>0,paid:x.cost>0&&!x.balance})[f.status]&&
       normalize([x.title,x.note,display(x)].join(' ')).includes(search)).sort((a,b)=>
        Number(a.done)-Number(b.done)||Number(overdue(b))-Number(overdue(a))||
        (a.due||'9999-12-31').localeCompare(b.due||'9999-12-31')||Number(b.priority==='high')-Number(a.priority==='high'));
     q('[data-results]').textContent=`${num(rows.length)} / ${num(total)} · `+
       (advancesOnly?t('Outstanding advances first','Үлдэгдэлтэй урьдчилгааг эхэнд'):t('Open tasks first','Хийх ажлууд эхэнд'));
     if(admin&&!advancesOnly){
       const pending=rows.filter(x=>!x.salaryAdvance&&!x.done&&!x.repeat&&!x.paid&&(!x.person||people.get(x.person).active));
       q('[data-copy]').disabled=!pending.length||f.month==='9999-12';
       q('[data-copy]').onclick=()=>copy(pending);
     }
     const exportButton=q('[data-export]');
     exportButton.disabled=!rows.length;
     exportButton.onclick=()=>advancesOnly?csv('Oyudent-advances-'+f.month,[
       [t('Month','Сар'),L.companies,L.person,t('Employee ID','Ажилтны дугаар'),L.due,L.advanceCost+' (MNT)',L.paid+' (MNT)',L.balance+' (MNT)',L.paidDate],
       ...rows.map(x=>[x.period,x.company,people.get(x.person).name,people.get(x.person).code||'',x.due,x.cost,x.paid,x.balance,x.paidDate])]):
       csv('Oyudent-monthly-'+f.month,[
       [t('Month','Сар'),L.companies,L.person,L.name,L.priority,L.due,t('Status','Төлөв'),L.note,L.repeat,...(admin?[L.cost+' (MNT)',L.paid+' (MNT)',L.balance+' (MNT)',L.paidDate,t('Type','Төрөл')]:[])],
       ...rows.map(x=>[x.period,x.company||(!x.person?L.everyone:''),x.person?people.get(x.person).name:'',
         x.title,x.priority==='high'?L.high:L.normal,x.due,x.done?L.done:overdue(x)?L.overdue:L.open,x.note,x.repeat?L.monthly:'',...(admin?[x.cost,x.paid,x.balance,x.paidDate,x.salaryAdvance?L.advance:L.name]:[])])]);
     q('[data-tasks]').innerHTML=rows.map(x=>{
       const dueTitle=x.done?L.done:overdue(x)?L.overdue:x.due===today?t('Today','Өнөөдөр'):'';
       const label=x.done?t('Reopen','Дахин нээх'):t('Mark complete','Дууссан гэж тэмдэглэх');
       const paymentLabel=x.salaryAdvance&&!x.paid?L.record:L.pay;
       const person=people.get(x.person);
       const title=advancesOnly?person.name:x.salaryAdvance?L.advance+' · '+person.name:x.title;
       const detail=advancesOnly?[person.code,person.dept,person.company].filter(Boolean).join(' · '):
         x.person?display(x):L.companies+' · '+display(x);
       return `<article class="mt-task ${x.done?'mt-complete':''}" data-id="${e(x.id)}" ${x.salaryAdvance?'data-advance':''}>
         ${x.salaryAdvance?`<span class="mt-advance-mark">${icon('payroll')}</span>`:
           `<input type="checkbox" ${x.done?'checked':''} ${admin||x.person===s.user.id?'':'disabled'} aria-label="${e(label+' · '+x.title)}" title="${e(label)}">`}
         <div class="mt-detail"><b>${e(title)}</b>
           <div class="mt-tags"><small>${e(detail)}</small>
            ${!advancesOnly&&x.priority==='high'?`<small class="chip gold">${L.high}</small>`:''}
            ${x.repeat?`<small class="mt-recurs">${icon('refresh')}${x.repeats?L.monthly:t('Final month','Сүүлийн сар')}</small>`:''}
            ${x.copied?`<small>${t('Carried over','Өмнөх сараас хуулсан')}</small>`:''}</div>
           ${x.note?`<p>${e(x.note)}</p>`:''}
           ${admin&&x.cost?`<div class="mt-amounts">
             <span>${L.paid} <strong>${mnt(x.paid)}</strong> / ${mnt(x.cost)}</span>
             <span class="${x.balance?'mt-owed':'good'}">${x.balance?L.balance+' '+mnt(x.balance):L.full}</span>
             ${x.salaryAdvance&&x.paidDate?`<span class="muted">${date(x.paidDate)}</span>`:''}
             ${x.salaryAdvance&&locked(x)?`<span class="chip">${L.locked}</span>`:
               `<button data-pay class="ghost small" aria-label="${e(paymentLabel+' · '+title)}">${paymentLabel}</button>`}
             ${x.salaryAdvance?`<button data-payroll class="ghost small">${L.payroll}${icon('arrow')}</button>`:''}
           </div>`:''}</div>
         <div class="mt-due">${dueTitle?`<small class="${x.done?'good':overdue(x)?'bad':''}">${dueTitle}</small>`:''}
           ${x.due?`<small>${advancesOnly?t('Due','Төлөх өдөр')+' ':''}${date(x.due)}</small>`:''}</div>
         ${admin?`<button class="small" data-edit aria-label="${e(L.edit+' · '+title)}">${t('Edit','Засах')}</button>`:''}
       </article>`;
     }).join('')||(admin&&(advancesOnly||f.status==='advance')&&!group.some(x=>x.salaryAdvance)?`<div class="mt-empty muted">${icon('payroll')}
       <b>${t('No advances scheduled this month','Энэ сард урьдчилгаа товлоогүй байна')}</b>
       <button class="small" data-first-advance ${f.month==='9999-12'?'disabled':''}>${active.length?L.advance:L.addEmployee}</button>
       ${total?`<button class="small ghost" data-empty>${t('Clear filters','Шүүлтүүр арилгах')}</button>`:''}</div>`:`<div class="mt-empty muted">${icon('reviews')}
       <b>${advancesOnly?t('No advances match the filters','Шүүлтүүрт тохирох урьдчилгаа алга'):
         total?t('No tasks match the filters','Шүүлтүүрт тохирох ажил алга'):t('No tasks for this month','Энэ сард төлөвлөсөн ажил алга')}</b>
       ${total||admin?`<button class="small" data-empty>${total?t('Clear filters','Шүүлтүүр арилгах'):L.add}</button>`:''}</div>`);
     if(q('[data-first-advance]'))q('[data-first-advance]').onclick=()=>active.length?advance():addEmployee();
     if(q('[data-empty]'))q('[data-empty]').onclick=()=>{if(total){resetFilters();draw()}else edit()};
     root.querySelectorAll('.mt-task').forEach((el,i)=>{
       const x=rows[i],box=el.querySelector('input');
       if(box)box.onchange=async()=>{
         box.disabled=true;
         try{
           await api({action:'monthly.toggle',id:x.id,period:x.period,rev:x.rev,done:box.checked});
           if(!root.isConnected)return;
           await refresh();
           toast(x.done?t('Task reopened','Ажлыг дахин нээлээ'):t('Task completed','Ажил дууссан'));
         }catch(err){box.checked=x.done;box.disabled=false;toast(err.message)}
       };
       if(admin)el.querySelector('[data-edit]').onclick=()=>x.salaryAdvance?advance(x):edit(x);
       const pay=el.querySelector('[data-pay]');
       if(pay)pay.onclick=()=>payment(x);
       const linked=el.querySelector('[data-payroll]');
       if(linked)linked.onclick=()=>openPayroll(x);
     });
     if(admin&&f.addNext){
       const due=f.addNext;delete f.addNext;
       if(due.startsWith(f.month+'-'))advance(null,due);
     }
     if(admin&&f.justAdded){
       const row=q(`.mt-task[data-id="${f.justAdded}"]`);delete f.justAdded;
       row?.scrollIntoView({block:'center'});
     }
   }
   function amountFields(x,quick=false){
     return `<div class="mt-finance">
       <div class="mt-pair">
         <label>${x?.salaryAdvance?L.advanceCost:L.cost} · ₮<input ${CEO.mnt.attrs} name="cost" min="0" max="9007199254740991" value="${e(CEO.mnt.format(x?.cost||''))}" placeholder="0" ${quick?'readonly':''}></label>
         <label>${t('Paid so far','Нийт төлсөн')} · ₮<input ${CEO.mnt.attrs} name="paid" min="${x?.salaryAdvance&&!x.paid?1:0}" value="${e(CEO.mnt.format(x?.paid||''))}" placeholder="0" ${x?.salaryAdvance?'required':''}></label>
       </div>
       <div class="row"><strong data-balance aria-live="polite"></strong>
         ${advancesOnly&&x?.paid?`<button type="button" class="small ghost" data-clear-payment>${t('Clear payment','Төлөлт арилгах')}</button>`:''}
         <button type="button" class="small" data-full>${t('Fill full amount','Бүтэн дүн оруулах')}</button></div>
       <label data-payment-date>${L.paidDate}<input name="paidDate" type="date" value="${e(x?.paidDate||today)}" ${x?.salaryAdvance?`max="${today}"`:''}></label>
       <small class="muted">${x?.salaryAdvance?t(
         `Enter the total already paid for ${x.period}, even if paid early or late. Payroll deducts this amount once. No money is transferred.`,
         `${x.period} сарын урьдчилгаанд эрт эсвэл орой олгосон дүнг оролцуулж нийт олгосон дүнг оруулна. Үүнийг цалингаас нэг удаа хасна. Мөнгө шилжүүлэхгүй.`):
         t('Only the CEO sees these amounts. Payments apply to this month only.','Эдгээр дүнг зөвхөн захирал харна. Төлөлт зөвхөн энэ сард хамаарна.')}</small>
       ${x?.salaryAdvance?'<strong data-adjustment aria-live="polite"></strong>':''}
     </div>`;
   }
   function bindAmounts(form,x){
     const {cost,paid,paidDate}=form.elements;
     const sum=form.querySelector('[data-balance]'),full=form.querySelector('[data-full]');
     const update=()=>{
       const total=CEO.mnt.read(cost),amount=CEO.mnt.read(paid),left=total-amount;
       paid.max=Number.isFinite(total)?String(total):'';
       CEO.mnt.validate(paid);
       if(!Number.isFinite(left)){
         sum.textContent=t('Check the amounts.','Дүнг шалгана уу.');sum.className='bad';full.disabled=true;
         const info=form.querySelector('[data-adjustment]');if(info)info.textContent='';
         return;
       }
       sum.textContent=left<0?t('Paid exceeds cost','Төлсөн дүн зардлаас их байна'):L.balance+' '+mnt(left);
       sum.className=left<0?'bad':'';
       full.disabled=!total||total===amount;
       form.querySelector('[data-payment-date]').hidden=!amount;
       paidDate.required=amount>0;
       if(x?.salaryAdvance){
         const info=form.querySelector('[data-adjustment]'),slip=slipFor(x);
         if(advancesOnly&&x.paid)form.querySelector('.primary').textContent=amount?
           t('Confirm payment record','Төлөлтийн бүртгэл батлах'):t('Confirm clearing payment','Төлөлт арилгахыг батлах');
         if(!amount&&x.paid)info.textContent=t('This clears the recorded advance and its payroll deduction.','Олгосон урьдчилгаа болон цалингийн суутгалыг цуцална.');
         else if(slip&&slip.advance===x.paid)info.textContent=t('Remaining draft pay','Нооргийн үлдэгдэл цалин')+' · '+mnt(slip.net+x.paid-amount);
         else info.textContent='';
       }
     };
     const clear=form.querySelector('[data-clear-payment]');
     if(clear)clear.onclick=()=>{CEO.mnt.set(paid,0);update();paid.focus()};
     const changeAmount=()=>{if(!advancesOnly)paidDate.value=today;update()};
     full.onclick=()=>{CEO.mnt.set(paid,cost.value);changeAmount()};
     cost.oninput=update;paid.oninput=changeAmount;update();
   }
   function payment(x){
     const slip=x.salaryAdvance&&slipFor(x);
     if(slip&&slip.advance&&slip.advance!==slip.taskAdvance){
       const box=modal(L.advance,`<div class="stack"><b>${e(display(x))} · ${x.period}</b>
         <p>${t(`This draft already has a manual advance of ${mnt(slip.advance)}. Review it in Payroll. Clear the manual amount there before recording the same payment here.`,
         `Цалингийн ноорогт ${mnt(slip.advance)} урьдчилгааг гараар оруулсан байна. Цалин хэсгээс шалгаад ижил төлөлтийг энд бүртгэхийн өмнө гараар оруулсан дүнг арилгана уу.`)}</p>
         <div class="actions"><button data-cancel>${L.cancel}</button><button data-payroll class="primary">${L.payroll}${icon('arrow')}</button></div></div>`);
       box.querySelector('[data-cancel]').onclick=close;
       box.querySelector('[data-payroll]').onclick=()=>openPayroll(x);
       return;
     }
     const box=modal(x.salaryAdvance?L.advance:L.pay,`<form class="stack mt-editor"><div><small class="eyebrow">${monthName(x.period)}</small><h3>${e(x.salaryAdvance?display(x):x.title)}</h3></div>
       ${amountFields(x,true)}<p class="bad" role="alert" hidden></p>
       <div class="actions"><button type="button" data-cancel>${L.cancel}</button>
       <button class="primary">${x.salaryAdvance?t('Confirm payment record','Төлөлтийн бүртгэл батлах'):t('Save payment','Төлөлт хадгалах')}</button></div></form>`);
     const form=box.querySelector('form'),fields=form.elements;
     box.querySelector('[data-cancel]').onclick=close;bindAmounts(form,x);fields.paid.focus();fields.paid.select();
     submit(form,()=>({action:'monthly.pay',id:x.id,period:x.period,rev:x.rev,paid:CEO.mnt.read(fields.paid),paidDate:fields.paidDate.value}),
       ()=>advancesOnly&&!CEO.mnt.read(fields.paid)?t('Payment cleared','Төлөлтийг арилгалаа'):t('Payment updated','Төлөлт шинэчлэгдлээ'));
   }
   function advance(old,nextDue){
     const period=f.month;
     const scheduled=new Set((loaded.get(period)||items).filter(x=>x.period===period&&x.salaryAdvance).map(x=>x.person));
     const eligible=active.filter(p=>!scheduled.has(p.person)&&!locked({person:p.person,period}));
     if(!old&&!eligible.length){
       const message=!active.length?t('Add an employee first, then set a fixed monthly advance.','Эхлээд ажилтан нэмээд сар бүр олгох тогтмол урьдчилгааг тохируулна уу.'):
         t('All active employees have an advance scheduled or a locked payslip this month. Edit an existing task or select a different month.','Энэ сард бүх идэвхтэй ажилтны урьдчилгааг товлосон эсвэл цалинг баталсан байна. Одоо байгаа ажлыг засах эсвэл өөр сар сонгоно уу.');
       const box=modal(L.advance,`<div class="stack"><small class="eyebrow">${monthName(period)}</small><p>${message}</p>
         <div class="actions"><button data-cancel>${L.cancel}</button>
         <button class="primary" data-add-employee>${icon('plus')}${L.addEmployee}</button></div></div>`);
       box.querySelector('[data-cancel]').onclick=close;
       box.querySelector('[data-add-employee]').onclick=addEmployee;
       return;
     }
     const person=old?.person||(eligible.some(p=>p.person===f.scope)?f.scope:eligible.length===1?eligible[0].person:'');
     const choices=old?[[person,employeeName(people.get(person))]]:
       [['',t('Choose an employee','Ажилтан сонгох')],...eligible.map(p=>[p.person,employeeName(p)])];
     const inactive=old&&!people.get(person).active;
     const stopOnly=old&&(inactive||locked(old));
     const repeatOptions=[
       ['keep',t('Edit this month only','Зөвхөн энэ сарыг засах')],
       ['future',t('Edit this and following months','Энэ болон дараагийн саруудыг засах')],
       ['stop',t('Stop after this month','Энэ сараар дуусгах')]
     ];
     const box=modal(L.advance,`<form class="stack mt-editor" data-advance-form>
       <div class="mt-advance-intro">${icon('payroll')}<div>
         <b>${old?monthName(period):t(`Monthly from ${monthName(period)}`,`${monthName(period)}аас эхлэн сар бүр`)}</b>
         <p>${t('Only payments you record reduce this employee’s final salary. Scheduling an advance does not transfer money.',
           'Бүртгэсэн төлөлтийн дүнгээр л тухайн ажилтны эцсийн цалин буурна. Урьдчилгааг товлоход мөнгө шилжихгүй.')}</p>
       </div></div>
       <label>${L.person}<select name="person" required ${old?'disabled':''}>${options(choices,person)}</select></label>
       ${!old&&eligible.length<active.length?`<small class="muted">${t('Employees with a scheduled advance or locked payslip this month are hidden.','Энэ сард урьдчилгааг нь товлосон эсвэл цалинг нь баталсан ажилтнуудыг харуулахгүй.')}</small>`:''}
       <div class="mt-pair">
         <label>${L.advanceCost} · ₮<input name="cost" ${CEO.mnt.attrs} required min="${old?.paid||1}" step="1" max="9007199254740991" placeholder="₮" value="${e(CEO.mnt.format(old?.cost||''))}" ${stopOnly?'readonly':''}></label>
         <label>${old?L.due:t('First due date','Эхний товлосон өдөр')}<input name="due" type="date" required min="${period}-01" max="${endOfMonth(period)}" value="${e(old?.due||nextDue||period+'-15')}" ${stopOnly?'readonly':''}></label>
       </div>
       ${old?.paid?`<small>${L.paid} · ${mnt(old.paid)} · ${date(old.paidDate)}</small>`:''}
       ${stopOnly?`<b class="muted">${inactive?L.inactive:L.locked}</b>`:''}
       ${old?.repeat?`<label>${L.repeat}<select name="repeatAction">${options(stopOnly?repeatOptions.slice(-1):repeatOptions,stopOnly?'stop':'keep')}</select></label>`:''}
       <label data-until>${L.until}<input type="month" name="repeatUntil" min="${monthShift(period,1)}" max="9999-12" value="${old?.repeatUntil>period?old.repeatUntil:''}"></label>
       <small class="muted" data-repeat-hint></small>
       <p class="bad" role="alert" hidden></p>
       <div class="row">
         ${old&&!old.paid?`<button type="button" class="danger" data-remove>${old.repeat?t('Skip this month','Энэ сарыг алгасах'):L.remove}</button>`:'<span></span>'}
         <div class="actions">
           <button type="button" data-cancel>${L.cancel}</button>
           ${stopOnly&&!old.repeat?'':`<button type="submit" class="primary">${stopOnly?repeatOptions[2][1]:old?t('Save changes','Өөрчлөлт хадгалах'):t('Schedule advance','Урьдчилгаа товлох')}</button>`}
           ${!old&&eligible.length>1?`<button type="submit" data-add-next>${t('Save & add another','Хадгалаад дахин нэмэх')}</button>`:''}
         </div>
       </div>
     </form>`);
     const form=box.querySelector('form'),fields=form.elements;
     const schedule=()=>{
       const following=!old||fields.repeatAction?.value==='future',stop=fields.repeatAction?.value==='stop';
       form.querySelector('[data-until]').hidden=fields.repeatUntil.disabled=!following;
       form.querySelector('[data-repeat-hint]').textContent=stop?
         t('Later scheduled advances will stop. Existing saved months and payments stay unchanged.','Дараагийн саруудын давталт зогсоно. Хадгалсан сарууд болон төлөлт хэвээр үлдэнэ.'):
         following?t('The amount repeats on the same day each month. Every new month starts unpaid.','Сар бүрийн энэ өдөр ижил дүнгээр давтана. Шинэ сар бүр төлөлтгүй эхэлнэ.'):'';
     };
     if(fields.repeatAction)fields.repeatAction.onchange=schedule;
     schedule();
     form.querySelector('[data-cancel]').onclick=close;
     const remove=form.querySelector('[data-remove]');
     if(remove)remove.onclick=()=>confirmAction(old.repeat?t('Skip this month only?','Зөвхөн энэ сарыг алгасах уу?'):t('Remove task?','Ажлыг устгах уу?'),
       display(old)+' · '+period,old.repeat?t('Skip','Алгасах'):L.remove,'danger',{action:'monthly.remove',id:old.id,period,rev:old.rev},()=>t('Task removed','Ажил устгалаа'));
     if(!form.querySelector('button.primary')){form.onsubmit=ev=>ev.preventDefault();return}
     const next=form.querySelector('[data-add-next]');
     let payload,another;
     submit(form,event=>{
       another=!!next&&event.submitter===next;
       const who=fields.person.value;
       payload={action:'monthly.save',salaryAdvance:true,person:who,period,priority:'high',
         title:(L.advance+' · '+people.get(who).name).slice(0,160),cost:CEO.mnt.read(fields.cost),due:fields.due.value,
         repeat:!old,repeatAction:fields.repeatAction?.value||'keep',repeatUntil:fields.repeatUntil.disabled?'':fields.repeatUntil.value,
         ...(old?{id:old.id,rev:old.rev,note:old.note}:{rev:0})};
       return payload;
     },response=>{
       if(!byCompany(people.get(payload.person).company))f.company='';
       if(!old){
         f.scope='*';resetFilters();
         if(!advancesOnly)f.status='advance';
         if(another)f.addNext=payload.due;
         else f.justAdded=response.id;
       }
       return t('Advance schedule saved','Урьдчилгааны хуваарь хадгалагдлаа');
     });
     (person?fields.cost:fields.person).focus();
   }
   function edit(old){
     const person=old?.person||(people.get(f.scope)?.active?f.scope:'');
     const company=old&&!old.person?old.company:companies.get(f.company)||'';
     const choices=[['',L.company],...active.map(p=>[p.person,employeeName(p)])];
     if(person&&!people.get(person).active)choices.push([person,employeeName(people.get(person))]);
     const box=modal(old?L.edit:L.add,`<form class="stack mt-editor">
       <small class="eyebrow">${monthName(f.month)}</small>
       <label>${L.name}<input name="title" required maxlength="160" value="${e(old?.title)}" autofocus></label>
       <label>${L.assigned}<select name="person">${options(choices,person)}</select></label>
       <label data-company-field>${L.companies}<input name="company" maxlength="120" list="mt-companies"
          value="${e(company)}" placeholder="${L.everyone}">
          <datalist id="mt-companies">${[...companies.values()].map(v=>`<option value="${e(v)}"></option>`).join('')}</datalist></label>
       <small class="muted" data-visibility></small>
       <div class="grid2">
         <label>${L.due}<input type="date" name="due" value="${e(old?.due)}" min="${f.month}-01" max="${endOfMonth(f.month)}"></label>
         <label>${L.priority}<select name="priority">${options(priorityOptions,old?.priority||'normal')}</select></label></div>
       <div class="mt-schedule">
         ${old?.repeat?`<label>${L.repeat}<select name="repeatAction">${options([['keep',t('Edit this month only','Зөвхөн энэ сарыг засах')],['future',t('Edit this and following months','Энэ болон дараагийн саруудыг засах')],['stop',t('Stop after this month','Энэ сараар дуусгах')]],'keep')}</select></label>`:
           `<label class="mt-check"><input type="checkbox" name="repeat" ${f.month==='9999-12'?'disabled':''}>${L.repeat}</label>`}
         <label data-until hidden>${L.until}<input type="month" name="repeatUntil" min="${monthShift(f.month,1)}" max="9999-12" value="${old?.repeatUntil>f.month?old.repeatUntil:''}"></label>
         <small class="muted" data-repeat-hint></small>
       </div>
       ${amountFields(old)}
       <label>${L.note}<textarea name="note" rows="2" maxlength="1200">${e(old?.note)}</textarea></label>
       <p class="bad" role="alert" hidden></p>
       <div class="row">${old&&!old.paid?`<button type="button" class="danger" data-remove>${old.repeat?t('Skip this month','Энэ сарыг алгасах'):L.remove}</button>`:'<span></span>'}
       <div class="actions"><button type="button" data-cancel>${L.cancel}</button>
       <button class="primary">${old?t('Save changes','Өөрчлөлт хадгалах'):L.add}</button></div></div>
     </form>`);
     const form=box.querySelector('form'),fields=form.elements;
     bindAmounts(form);
     const schedule=()=>{
       const following=fields.repeat?.checked||fields.repeatAction?.value==='future', stop=fields.repeatAction?.value==='stop';
       form.querySelector('[data-until]').hidden=fields.repeatUntil.disabled=!following;
       form.querySelector('[data-repeat-hint]').textContent=stop?
         t('Later scheduled tasks will stop. Saved edits, payments and checkmarks stay.','Дараагийн саруудын давталт зогсоно. Хадгалсан засвар, төлөлт, тэмдэглэгээ үлдэнэ.'):
         following?t('New months start open with zero paid. Individually saved months stay unchanged.','Шинэ сар бүр төлөлтгүй, нээлттэй эхэлнэ. Тусад нь хадгалсан сарууд өөрчлөгдөхгүй.'):'';
     };
     (fields.repeat||fields.repeatAction).onchange=schedule;schedule();
     const visibility=()=>{
       const p=people.get(fields.person.value);
       form.querySelector('[data-company-field]').hidden=!!p;
       const hint=form.querySelector('[data-visibility]');
       if(p&&!p.active)hint.textContent=t('Choose an active employee to reassign this task.','Ажлыг идэвхтэй ажилтанд шилжүүлнэ үү.');
       else if(s.personal)hint.textContent=p?
         t('Saved in this employee’s list on this computer.','Энэ компьютер дээр тухайн ажилтны жагсаалтад хадгална.'):
         t('Choose or type a company. Leave blank for work across all companies.','Компанийн нэрийг сонгох эсвэл бичнэ үү. Бүх компанид хамаарах бол хоосон үлдээнэ үү.');
       else if(p)hint.textContent=t('Visible to the CEO and selected employee.','Зөвхөн захирал болон сонгосон ажилтан харна.');
       else hint.textContent=fields.company.value.trim()?t('Employees of this company can read this task.','Энэ компанийн ажилтнууд уг ажлыг харна.'):
         t('All employees can read this task. Type a company to limit access.','Бүх ажилтан харна. Хандалтыг хязгаарлах бол компанийн нэрийг оруулна уу.');
     };
     fields.person.onchange=visibility;fields.company.oninput=visibility;visibility();
     box.querySelector('[data-cancel]').onclick=close;
     if(old&&!old.paid)box.querySelector('[data-remove]').onclick=()=>confirmAction(old.repeat?t('Skip this month only?','Зөвхөн энэ сарыг алгасах уу?'):t('Remove task?','Ажлыг устгах уу?'),
       old.title,old.repeat?t('Skip','Алгасах'):L.remove,'danger',{action:'monthly.remove',id:old.id,period:old.period,rev:old.rev},()=>t('Task removed','Ажил устгалаа'));
     submit(form,()=>({action:'monthly.save',...Object.fromEntries(new FormData(form)),period:f.month,
       cost:CEO.mnt.read(fields.cost),paid:CEO.mnt.read(fields.paid),repeat:!!fields.repeat?.checked,
       ...(old?{id:old.id,rev:old.rev}:{rev:0})}),()=>{
         const person=fields.person.value, chosen=normalize(person?(people.get(person).company||''):fields.company.value);
         if(f.company!==chosen)f.company='';
         if(f.scope!=='*')f.scope=person;
         resetFilters();
         return t('Task saved','Ажил хадгалагдлаа');
       });
   }
   function submit(form,payload,after){
     form.onsubmit=async event=>{
       event.preventDefault();
       const alert=form.querySelector('[role=alert]'),button=form.querySelector('button.primary,button[type=submit]');
       if(button.disabled)return;
       const extra=form.querySelector('[data-add-next]');
       if(extra)extra.disabled=true;
       button.disabled=true;alert.hidden=true;
       try{
         const response=await api(payload(event));
         if(!root.isConnected)return;
         const message=after(response);
         if(form.isConnected)close();
         await refresh();
         toast(message);
       }catch(err){button.disabled=false;if(extra)extra.disabled=false;alert.textContent=err.message;alert.hidden=false}
     };
   }
   function confirmAction(title,message,label,kind,payload,after){
     const box=modal(title,`<form class="stack mt-editor"><p>${e(message)}</p><p role="alert" class="bad" hidden></p>
       <div class="actions"><button type="button" data-cancel>${L.cancel}</button>
       <button type="submit" class="${kind}">${label}</button></div></form>`);
     box.querySelector('[data-cancel]').onclick=close;
     submit(box.querySelector('form'),()=>payload,after);
   }
   function copy(rows){
     const next=monthName(monthShift(f.month,1));
     confirmAction(L.copy,
       t(`Copy ${rows.length} visible unfinished tasks to ${next}? This month stays unchanged. Existing copies are skipped.`,
         `Харагдаж буй ${rows.length} дуусаагүй ажлыг ${next} руу хуулах уу? Энэ сарын ажил хэвээр үлдэнэ. Өмнө хуулсан ажлыг алгасна.`),
       t('Copy tasks','Хуулах'),'primary',{action:'monthly.copy',period:f.month,items:rows.map(({id,rev})=>({id,rev}))},
       ({copied,period,skipped})=>{
         f.month=period;resetFilters();
         return t(`${copied} copied · ${skipped} skipped`,`${copied} ажил хуулж, ${skipped} ажил алгаслаа`);
       });
   }
   draw();
   if(requested)q(`[data-id="${requested.id}"]`)?.scrollIntoView({block:'center'});
   if(admin&&id==='advances')q('.mt-board').scrollIntoView({block:'start'});
 };
})();
