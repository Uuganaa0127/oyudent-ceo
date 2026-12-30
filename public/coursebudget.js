/* The course editor and the Finance summary read the same saved amounts. */
(()=>{
 'use strict';
 const sum=(rows,key)=>rows.reduce((v,r)=>v+(r[key]||0),0);
 const keyOf=c=>c.p?.id||c.budget.id;
 const totals=(lines,income,received)=>{
   const cost=sum(lines,'cost'),paid=sum(lines,'paid');
   return {lines,income,received,cost,paid,remaining:cost-paid,plannedNet:income-cost,actualNet:received-paid};
 };
 CEO.courseMoney=(s,c)=>{
   if(c.p?.courseFinance){
     const f=c.p.courseFinance;
     return {...totals(f.items.map(x=>({title:x.title,cost:x.amount,paid:x.paid})),c.budget?c.budget.plan.fee*c.budget.plan.paid:0,c.budget?.result?.revenue||0),legacy:true};
   }
   if(!c.budget)return s.coursebudget?.items?.find(x=>x.id===c.p.id);
   const b=c.budget;
   const lines=b.plan.lines.map((line,i)=>({
     title:line.name,cost:CEO.plannedAmount({plan:{lines:[line]}}),
     paid:sum(b.expenses.filter(x=>!x.void&&x.line===i),'amount')
   }));
   for(const x of b.expenses)if(!x.void&&x.line===-1)lines.push({title:x.detail||x.payee||'—',cost:0,paid:x.amount});
   return totals(lines,b.plan.fee*b.plan.paid,b.result?.revenue||0);
 };
 const metric=(key,label,value,cls='')=>`<div><small>${label}</small><strong data-total="${key}" class="${cls}">${value}</strong></div>`;
 const cardRow=(t,money,v)=>`<div class="cb-summary" aria-live="polite">
    ${metric('cost',t('Planned cost','Төлөвлөсөн зардал'),money(v.cost))}
    ${metric('paid',t('Paid','Төлсөн'),money(v.paid),'cb-paid')}
    ${metric('remaining',v.remaining<0?t('Over budget','Хэтэрсэн'):t('Budget left','Төсвийн үлдэгдэл'),money(Math.abs(v.remaining)),v.remaining<0?'bad':'')}
    ${metric('actualNet',t('Received minus paid','Орлогоос төлбөрийг хассан дүн'),money(v.actualNet),v.actualNet<0?'bad':'good')}
  </div>`;
 const cols=t=>[t('Expense','Зардал'),t('Estimated cost','Тооцоолсон зардал'),t('Paid so far','Нийт төлсөн'),t('Difference','Зөрүү')];
 CEO.pages.coursebudget=ctx=>budgetPage(ctx,false);
 CEO.pages.eventbudget=ctx=>budgetPage(ctx,true);
 function budgetPage(ctx,event){
   const {root,s,t,esc:e,today,id,date,money,icon,api,refresh,toast,go,csv}=ctx;
   const admin=s.user.admin;
   const tab=event?'eventbudget':'coursebudget',key=event?'currentEvent':'currentCourse',budgetKey=event?'currentEventBudget':'currentBudget';
   const {calendar,budgets}=CEO.courseCalendar(s,event?'event':'course');
   const rows=calendar.filter(c=>admin||c.budget);
   const q=k=>root.querySelector(k);
   const pick=id||CEO[key]||CEO[budgetKey];
   // Event results also lists declined requests. Preserve that exact selection.
   const history=budgets.get(pick);
   if(history?.status==='rejected'&&!rows.some(x=>x.budget?.id===pick)){
     rows.push({budget:history,day:history.plan.date,title:history.plan.title});
   }
   const c=rows.find(x=>keyOf(x)===pick||x.budget?.id===pick)||(!id&&(rows.find(x=>x.day>=today)||rows.at(-1)));
   const title=event?t('Event budget','Арга хэмжээний төсөв'):t('Course budget','Сургалтын төсөв');
   const plan=event?t('Plan event','Арга хэмжээ төлөвлөх'):t('Plan course','Сургалт төлөвлөх');
   if(!c&&id){
     root.innerHTML=`<section class="stack"><h1>${title}</h1><div class="panel cb-empty">
       <h2>${t('This budget is unavailable.','Сонгосон сургалтын төсөв олдсонгүй.')}</h2>
       <button data-back>${t('Year plan','Жилийн төлөвлөгөө')}</button></div></section>`;
     q('[data-back]').onclick=()=>go(event?'events':'yearplan');
     return;
   }
   if(!c){
     root.innerHTML=`<section class="stack"><h1>${title}</h1><div class="panel cb-empty"><div>${icon('budget')}</div>
       <h2>${event?t('No event budgets yet','Арга хэмжээний төсөв алга'):t('No course budgets yet','Сургалтын төсөв алга')}</h2>
       <p class="muted">${admin?t('Enter a name and date to start a budget.','Төсөв гаргахын тулд нэр, огноог оруулна уу.'):t('Your department’s linked budgets will appear here.','Танай хэлтсийн холбогдсон төсөв энд харагдана.')}</p>
       ${admin?`<button class="primary" data-add>${icon('plus')}${plan}</button>`:''}</div></section>`;
     if(admin)q('[data-add]').onclick=()=>CEO.startProject(ctx,{course:true,event,due:today,after:tab});
     return;
   }
   CEO[key]=c.p?.id||'';CEO[budgetKey]=keyOf(c);
   const record=CEO.courseMoney(s,c);
   const locked=Boolean(c.budget||record?.legacy);
   const base=record||totals([],0,0);
   const heading=cols(t);
   const incomeLabel=t('Expected income','Хүлээгдэж буй орлого'),receivedLabel=t('Income received','Хүлээн авсан орлого');
   const amt=(name,value,label)=>`<input aria-label="${label}" type="number" inputmode="numeric" min="0" max="9007199254740991" step="1" name="${name}" value="${value||''}" placeholder="0">`;
   const line=(r={})=>`<div class="cb-line">
     <input name="title" aria-label="${heading[0]}" maxlength="240" placeholder="${t('Expense name','Зардлын нэр')}" value="${e(r.title)}">
     <label><small>${heading[1]}</small>${amt('cost',r.cost,heading[1])}</label>
     <label><small>${heading[2]}</small>${amt('paid',r.paid,heading[2])}</label>
     <output>${money((r.cost||0)-(r.paid||0))}</output>
     <button type="button" class="ghost small" data-remove aria-label="${t('Remove line','Мөр хасах')}">${icon('close')}</button></div>`;
   const sample=event?[t('Venue rental','Түрээс'),t('Catering','Хоол'),t('Promotion','Сурталчилгаа'),t('Equipment','Тоног төхөөрөмж')]:[t('Instructor fee','Багшийн хөлс'),t('Room rental','Танхимын түрээс'),t('Materials & kits','Материал, багаж'),t('Meals','Хоол')];
   const linked=`<div class="panel stack">
      <div class="row"><h2>${t('Recorded expenses','Бүртгэсэн зардал')}</h2><span class="chip">${c.budget?e(c.budget.status):t('Previously recorded','Өмнөх бүртгэл')}</span></div>
      <div class="tablewrap"><table><thead><tr>${heading.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>
        ${base.lines.map(x=>`<tr><td>${e(x.title)}</td><td>${money(x.cost)}</td><td>${money(x.paid)}</td><td>${money(x.cost-x.paid)}</td></tr>`).join('')}
      </tbody></table></div>
      <p>${incomeLabel} · ${money(base.income)}　 ${receivedLabel} · ${money(base.received)}</p>
      ${c.budget?`<p class="muted">${t('Record expenses in the linked budget request, then refresh these totals.','Анхны төсвийн хүсэлттэй холбоотой. Тэнд зардлаа бүртгээд дүнг шинэчилнэ үү.')}</p>
        <div class="actions"><button data-linked>${t('Show linked request','Холбогдсон хүсэлт харах')}</button><button data-reload>${icon('refresh')}${t('Refresh totals','Дүн шинэчлэх')}</button></div><div class="cb-linked"></div>`:''}
    </div>`;
   root.innerHTML=`<section class="cb stack">
     <div class="row"><h1>${title}</h1><div class="actions">
       <button data-export>${icon('download')} CSV</button>
       ${c.p?`<button data-detail>${icon('assignments')}${event?t('Event details','Арга хэмжээний мэдээлэл'):t('Course details','Сургалтын мэдээлэл')}</button>`:''}
       ${admin?`<button data-add>${icon('plus')}${plan}</button>`:''}</div></div>
     <label class="cb-select">${event?t('Event','Арга хэмжээ'):t('Course','Сургалт')}
       <select name="course">${rows.map(x=>`<option value="${keyOf(x)}" ${x===c?'selected':''}>${date(x.day)} · ${e(x.title)}</option>`).join('')}</select></label>
     <div class="cb-totals">${cardRow(t,money,base)}</div>
     ${locked?linked:`<form class="cb-form panel stack">
       <div class="row"><h2>${t('Expenses','Зардал')} · ₮</h2><button type="button" data-row class="small">${icon('plus')}${t('Add expense','Зардал нэмэх')}</button></div>
       <div><div class="cb-cols">${heading.map(h=>`<small>${h}</small>`).join('')}</div>
       <div class="cb-lines">${(record?record.lines:sample.map(title=>({title}))).map(line).join('')}</div></div>
       <div class="cb-revenue"><label>${incomeLabel}${amt('income',base.income,incomeLabel)}</label>
        <label>${receivedLabel}${amt('received',base.received,receivedLabel)}</label>
        <div><small>${t('Planned profit','Төлөвлөсөн ашиг')}</small><b data-net></b></div></div>
       <div class="row"><p class="muted">${t('Enter cumulative amounts in MNT. Saving records the figures only.','Нийт дүнг төгрөгөөр оруулна уу. Хадгалахад зөвхөн дүн бүртгэгдэнэ.')}</p>
         <div class="actions"><small data-edited class="muted"></small><button class="primary" type="submit">${icon('check')}${t('Save budget','Төсөв хадгалах')}</button></div></div>
      </form>`}
   </section>`;
   const pickCourse=q('select[name=course]');
   pickCourse.onchange=()=>{const key=pickCourse.value;pickCourse.value=keyOf(c);go(tab,key)};
   if(q('[data-detail]'))q('[data-detail]').onclick=()=>go(event?'eventwork':'coursework',c.p.id);
   if(q('[data-add]'))q('[data-add]').onclick=()=>{if(!CEO.beforeLeave||CEO.beforeLeave())CEO.startProject(ctx,{course:true,event,due:today,after:tab})};
   if(q('[data-linked]')){
     q('[data-linked]').onclick=()=>{
       const area=q('.cb-linked');
       if(!area.firstChild){
         const frame=document.createElement('iframe');
         frame.src='budget.html?section=requests&id='+encodeURIComponent(c.budget.id);
         frame.title=title;area.append(frame);
       }
       area.scrollIntoView({block:'start'});
     };
     q('[data-reload]').onclick=()=>go(tab,keyOf(c));
   }
   let values=base;
   q('[data-export]').onclick=()=>csv((event?'Event-budget-':'Course-budget-')+c.day,[[c.title,c.day,'MNT'],heading,
     ...values.lines.map(r=>[r.title,r.cost,r.paid,r.cost-r.paid]),[t('Total','Нийт'),values.cost,values.paid,values.remaining],
     [incomeLabel,values.income],[receivedLabel,values.received],[t('Planned profit','Төлөвлөсөн ашиг'),values.plannedNet],
     [t('Received minus paid','Орлогоос төлбөрийг хассан дүн'),values.actualNet]]);
   if(locked)return;
   const form=q('form'),amount=el=>Number(el.value)||0;
   let dirty=false;
   function recalc(changed=true){
     const rows=[...form.querySelectorAll('.cb-line')];
     const lines=rows.map(row=>{
       const title=row.querySelector('[name=title]'),cost=amount(row.querySelector('[name=cost]')),paid=amount(row.querySelector('[name=paid]'));
       const diff=row.querySelector('output');
       diff.textContent=money(cost-paid);diff.classList.toggle('bad',paid>cost);
       title.setCustomValidity((cost||paid)&&!title.value.trim()?t('Name this expense.','Зардлын нэрийг оруулна уу.'):'');
       return {title:title.value.trim(),cost,paid};
     }).filter(r=>r.title||r.cost||r.paid);
     values=totals(lines,amount(form.elements.income),amount(form.elements.received));
     q('.cb-totals').innerHTML=cardRow(t,money,values);
     q('[data-net]').textContent=money(values.plannedNet);
     if(changed)dirty=true;
     q('[data-edited]').textContent=dirty?t('Unsaved changes','Хадгалаагүй'):record?t('Saved','Хадгалсан'):'';
     q('[data-row]').disabled=rows.length>=200;
   }
   recalc(false);
   CEO.unsaved=()=>dirty;
   CEO.beforeLeave=()=>!dirty||confirm(t('Leave without saving this budget?','Төсвийг хадгалалгүй гарах уу?'));
   form.oninput=()=>recalc();
   q('[data-row]').onclick=()=>{
     q('.cb-lines').insertAdjacentHTML('beforeend',line());
     q('.cb-line:last-child input').focus();recalc();
   };
   form.onclick=ev=>{
     const b=ev.target.closest('[data-remove]');
     if(!b)return;
     const row=b.closest('.cb-line');
     if(amount(row.querySelector('[name=paid]'))&&!confirm(t('Remove this line and its recorded payment?','Мөр болон бүртгэсэн төлбөрийг хасах уу?')))return;
     row.remove();recalc();
   };
   form.onsubmit=async ev=>{
     ev.preventDefault();recalc(false);
     if(!form.reportValidity())return;
     const button=q('button[type=submit]');
     if(button.disabled)return;
     const {lines,income,received}=values;
     const controls=[...form.querySelectorAll('input,button')].filter(x=>!x.disabled);
     controls.forEach(el=>el.disabled=true);
     try{
       await api({action:'coursebudget.save',id:c.p.id,rev:base.rev||0,lines,income,received});
       if(!form.isConnected)return;
       dirty=false;await refresh();toast(t('Budget saved','Төсөв хадгалагдлаа'));
     }catch(err){controls.forEach(el=>el.disabled=false);toast(err.message)}
   };
 };

 let period='',owner='';
 CEO.pages.costs=ctx=>{
   const {s,root,icon,t,today,esc:e,date,money,api,csv,toast}=ctx;
   if(!s.user.admin||s.manager)return;
   if(owner!==s.user.id){period=today.slice(0,7);owner=s.user.id}
   const {calendar}=CEO.courseCalendar(s);
   const q=k=>root.querySelector(k);
   const labels=[t('Item','Нэр'),t('Group','Төрөл'),t('Scheduled date','Товлосон огноо'),t('Cost','Зардал'),t('Paid','Төлсөн'),t('Left to pay','Төлөх үлдэгдэл'),t('Over budget','Хэтэрсэн')];
   const task=t('Monthly tasks','Сарын ажлууд'),course=t('Courses','Сургалт'),eventGroup=t('Events','Арга хэмжээ'),linked=t('Linked course budgets','Холбоотой сургалтын төсөв'),linkedEvent=t('Linked event budgets','Холбоотой арга хэмжээний төсөв');
   root.innerHTML=`<section class="cb stack">
     <div class="row"><h1>${t('Cost tracker','Зардлын хяналт')}</h1><div class="actions">
       <input type="month" min="1000-01" max="9999-12" aria-label="${t('Month','Сар')}" value="${period}">
       <button class="small" data-now>${t('This month','Энэ сар')}</button><button data-csv>${icon('download')} CSV</button></div></div>
     <p class="muted">${t('Monthly tasks are grouped by task month. Course and event costs use their scheduled dates. Paid amounts are cumulative.','Сарын ажлыг тухайн сараар, сургалт, арга хэмжээг товлосон огноогоор харуулна. Төлбөр нь нийт төлсөн дүн.')}</p>
     <div class="cb-body stack"></div>
   </section>`;
   const input=q('input'),area=q('.cb-body'),download=q('[data-csv]');
   let seq=0;
   async function draw(){
     if(!input.value||!input.validity.valid)return;
     const request=++seq;
     period=input.value;download.disabled=true;
     area.textContent=t('Loading…','Уншиж байна…');
     let items;
     try{
       items=(period>=s.monthly.from&&period<=s.monthly.through)?
         [...s.monthly.items,...(s.monthly.upcoming||[])].filter(x=>x.period===period):
         (await api({action:'monthly.period',period})).items;
     }catch(err){if(seq===request){area.textContent=err.message;toast(err.message)}return}
     if(seq!==request||!area.isConnected)return;
     const rows=[];
     function add(group,title,day,cost=0,paid=0){
       rows.push({title,group,day,cost,paid,due:Math.max(0,cost-paid),over:Math.max(0,paid-cost)});
     }
     for(const m of items)if(!m.salaryAdvance&&(m.cost||m.paid))add(task,[m.title,m.company].filter(Boolean).join(' · '),m.due,m.cost,m.paid);
     const seen=new Set();
     for(const c of calendar){
       if(!c.day.startsWith(period)||c.budget?.status==='rejected')continue;
       if(c.budget&&seen.has(c.budget.id))continue;
       if(c.budget)seen.add(c.budget.id);
       const v=CEO.courseMoney(s,c);
       if(!v)continue;
       const g=c.isEvent?(c.budget?linkedEvent:eventGroup):(c.budget?linked:course);
       for(const row of v.lines)if(row.cost||row.paid)add(g,c.title+' · '+row.title,c.day,row.cost,row.paid);
     }
     const keys=['cost','paid','due','over'];
     area.innerHTML=`<div class="cb-summary">${keys.map((k,i)=>metric(k,labels[i+3],money(sum(rows,k)),k==='paid'?'cb-paid':k==='over'&&sum(rows,k)?'bad':'')).join('')}</div>
       ${[task,course,linked,eventGroup,linkedEvent].map(group=>{
         const entries=rows.filter(r=>r.group===group);
         if(!entries.length)return '';
         return `<section class="panel stack"><div class="row"><h2>${group} · ${entries.length}</h2>
           <small class="muted">${labels[4]} ${money(sum(entries,'paid'))} / ${money(sum(entries,'cost'))}</small></div>
          <div class="tablewrap"><table><thead><tr>${labels.filter((_,i)=>i!==1).map(l=>`<th>${l}</th>`).join('')}</tr></thead>
          <tbody>${entries.map(r=>`<tr><td>${e(r.title)}</td><td>${date(r.day)}</td>${keys.map(k=>`<td class="${k==='over'&&r.over?'bad':''}">${money(r[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
       }).join('')}
       ${rows.length?'':`<div class="panel cb-empty">${icon('spend')}<h2>${t('No costs for this month','Энэ сард зардал алга')}</h2>
        <p class="muted">${t('Costs recorded on monthly tasks, courses and events will appear here.','Сарын ажил болон сургалтад бүртгэсэн зардлууд энд харагдана.')}</p></div>`}`;
     download.disabled=!rows.length;
     download.onclick=()=>csv('Costs-'+period,[labels,...rows.map(r=>[r.title,r.group,r.day,...keys.map(k=>r[k])]),[t('Total','Нийт'),'',period,...keys.map(k=>sum(rows,k))]]);
   }
   input.onchange=draw;
   q('[data-now]').onclick=()=>{input.value=today.slice(0,7);draw()};
   draw();
 };
})();
