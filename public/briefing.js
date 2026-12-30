/* Command uses the same owner-visible records as the source screens. No external services. */
(()=>{
 'use strict';
 const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
 const localDay=v=>v&&/^\d{4}-\d\d-\d\d$/.test(v)?v:v&&Number.isFinite(Date.parse(v))?new Date(Date.parse(v)+28800000).toISOString().slice(0,10):'';
 const sum=(arr,k)=>arr.reduce((a,v)=>a+BigInt(v[k]||0),0n);
 const mnt=n=>n===null?'—':(n<0n?'−':'')+'₮'+(n<0n?-n:n).toLocaleString('en-US');
 const byDue=(a,b)=>a.deadline.localeCompare(b.deadline)||a.title.localeCompare(b.title);
 CEO.dailyModel=({s,t,today})=>{
  if(!s.user?.admin||s.manager)return null;
  const month=today.slice(0,7),prior=shift(month+'-01',-1).slice(0,7),yesterday=shift(today,-1),week=shift(today,7);
  const bills=s.monthly.items,slips=s.payroll.entries,bank=(s.bank?.items||[]).filter(x=>!x.void);
  const locked=new Set(slips.filter(x=>x.status==='final').map(x=>x.period+':'+x.person));
  const advancesLocked=x=>x.salaryAdvance&&locked.has(x.period+':'+x.person);
  const projected=(s.monthly.upcoming||[]).filter(x=>x.due&&x.due<=week);
  const rows=CEO.assignmentRows({s:projected.length?{...s,monthly:{...s.monthly,items:[...bills,...projected]}}:s,t});
  const personal=(s.todos||[]).map(x=>({...x,kind:'personal',group:t('My to-do list','Миний ажлын жагсаалт'),ic:'assignments',route:'home',target:x.id,deadline:x.due}));
  const tasks=[...personal,...rows.filter(x=>x.editable&&!x.salaryAdvance)].filter(x=>x.deadline&&x.deadline<=week);
  const open=tasks.filter(x=>!x.done).sort(byDue);
  const late=open.filter(x=>x.deadline<today),due=open.filter(x=>x.deadline===today);
  const calendar=[...s.workflow.meetings.map(x=>({...x,deadline:x.date,route:'meetings',target:x.id,ic:'meetings',group:t('Meeting','Хурал')})),
   ...s.workflow.projects.filter(x=>x.courseDate&&x.status!=='completed').map(x=>({...x,deadline:x.courseDate,route:x.isEvent?'eventwork':'coursework',target:x.id,
    ic:x.isEvent?'calendar':'course',group:x.isEvent?t('Event','Арга хэмжээ'):t('Course','Сургалт')}))].filter(x=>x.deadline>=today&&x.deadline<=week);
  const next=[...open.filter(x=>x.deadline>today),...calendar].sort(byDue);
  // An expense may be unpaid even when its task has been checked off.
  const payments=rows.filter(x=>x.kind==='monthly'&&x.period===month&&x.cost>x.paid&&!advancesLocked(x))
   .map(x=>({...x,balance:x.cost-x.paid,group:x.salaryAdvance?t('Salary advance','Цалингийн урьдчилгаа'):x.company||t('Monthly task','Сарын ажил')})).sort(byDue);
  const completed=rows.filter(x=>x.done&&!x.salaryAdvance&&localDay(x.completed)===yesterday);
  const expenses=bank.filter(x=>x.date===yesterday);
  function compare(period){
   const monthRows=bills.filter(x=>x.period===period),regular=monthRows.filter(x=>!x.salaryAdvance);
   const payroll=slips.filter(x=>x.period===period&&x.status==='final');
   const debits=bank.filter(x=>x.date.startsWith(period));
   return {count:regular.length,done:regular.filter(x=>x.done).length,
    paid:regular.length?sum(regular,'paid'):null,
    advances:monthRows.some(x=>x.salaryAdvance)?sum(monthRows.filter(x=>x.salaryAdvance),'paid'):null,
    net:payroll.length?sum(payroll,'net'):null,bank:debits.length?sum(debits,'amount'):null};
  }
  return {today,month,prior,yesterday,late,due,next,payments,completed,expenses,amount:sum(payments,'balance'),
   approvals:CEO.approvalItems(s,t),now:compare(month),then:compare(prior),yesterdayPaid:sum(expenses,'amount')};
 };
 const items=({t,num},m)=>[
  ['approvals','reviews',t('Approvals','Шийдвэрлэх'),num(m.approvals.length)],
  ['late','timesheets',t('Overdue','Хоцорсон'),num(m.late.length)],
  ['due','calendar',t('Due today','Өнөөдөр'),num(m.due.length)],
  ['payments','spend',t('Unpaid this month','Сарын үлдэгдэл'),mnt(m.amount)]
 ];
 CEO.renderBriefStrip=ctx=>{
  const {t,root,go,icon}=ctx,bar=root.querySelector('[data-brief-strip]'),m=CEO.dailyModel(ctx);
  if(!m||!bar)return;
  bar.setAttribute('aria-label',t('Today at a glance','Өнөөдрийн тойм'));
  bar.innerHTML=`<button class="bf-launch" data-bf="summary"><i>${icon('overview')}</i><span>${t('Daily briefing','Өдрийн тойм')}</span>${icon('arrow')}</button>`+
   items(ctx,m).map(([key,ic,label,value])=>`<button data-bf="${key}" class="bf-count" data-empty="${value==='0'||value==='₮0'}"><i>${icon(ic)}</i>
    <span>${label}</span><b>${value}</b></button>`).join('');
  bar.querySelectorAll('[data-bf]').forEach(b=>b.onclick=()=>b.dataset.bf==='approvals'?go('approvals'):go('briefing',b.dataset.bf));
 };
 CEO.pages.briefing=ctx=>{
  const {root,t,today,date,go,icon,esc:e,num,syncView={},id}=ctx,m=CEO.dailyModel(ctx);
  if(!m)return;
  const title=t('Daily briefing','Өдрийн тойм'),labels={
   summary:t('Overview','Тойм'),late:t('Overdue','Хоцорсон'),due:t('Due today','Өнөөдөр'),
   next:t('Next 7 days','Ойрын 7 хоног'),payments:t('Payments','Төлбөр'),compare:t('Compare months','Сарын харьцуулалт')};
  const tabs=Object.keys(labels);
  let tab=tabs.includes(id)?id:tabs.includes(syncView.briefTab)?syncView.briefTab:'summary';
  const q=selector=>root.querySelector(selector);
  const link=(page,label,target='',ic='arrow')=>`<button class="ghost small" data-bf-page="${page}" data-key="${e(target)}">${label}${icon(ic)}</button>`;
  const section=(heading,body,more='')=>`<section class="panel bf-panel"><div class="bf-heading"><h2>${heading}</h2>${more}</div>${body}</section>`;
  const more=(key,label)=>`<button class="small ghost" data-bf-more="${key}">${label}${icon('arrow')}</button>`;
  const empty=label=>`<p class="bf-empty">${icon('check')}${label}</p>`;
  const detail=x=>[x.group,x.who,x.deadline?date(x.deadline):''].filter(Boolean).join(' · ');
  function rows(list,none,paid=false,limit=100){
   if(!list.length)return empty(none);
   return list.slice(0,limit).map(x=>`<button class="bf-row" data-bf-page="${e(x.route)}" data-key="${e(x.target)}">
    <i>${icon(x.ic)}</i><span><strong>${e(x.title)}</strong><small>${e(detail(x))}</small></span>
    ${paid?`<b>${mnt(BigInt(x.balance))}</b>`:''}${icon('chevron')}</button>`).join('');
  }
  function compare(){
   const fields=[['count',t('Monthly tasks','Сарын ажлууд')],['done',t('Tasks completed','Дууссан ажлууд')],
    ['paid',t('Task costs paid','Ажлын төлсөн зардал')],['advances',t('Advances paid','Төлсөн урьдчилгаа')],
    ['net',t('Final payslips · net','Баталсан цалин · цэвэр')],['bank',t('Recorded bank expenses','Банкны бүртгэсэн зарлага')]];
   const format=v=>typeof v==='number'?num(v):mnt(v);
   return `<div class="bf-table"><table><thead><tr><th>${t('Measure','Үзүүлэлт')}</th><th>${m.prior}</th><th>${m.month}</th><th>${t('Change','Өөрчлөлт')}</th></tr></thead>
    <tbody>${fields.map(([key,name])=>{
     const a=m.now[key],b=m.then[key],diff=a===null||b===null?null:a-b;
     return `<tr><th>${name}</th><td>${format(b)}</td><td>${format(a)}</td><td>${diff!==null&&diff>0?'+':''}${format(diff)}</td></tr>`;
    }).join('')}</tbody></table></div>
    <p class="bf-note">${t('A dash means no matching record. Salary advances are separate from task counts and costs. Bank entries may cover the same payments.','Зураас нь тохирох бүртгэлгүйг илэрхийлнэ. Урьдчилгааг ажлын тоо, зардлаас тусад нь үзүүлэв. Банкны бүртгэлд ижил гүйлгээ байж болно.')}</p>`;
  }
  function summary(){
   const approvals=m.approvals.slice(0,3).map(x=>({...x,group:x.category,route:'approvals',target:x.key,deadline:x.due||''}));
   const highlights=[
    [t('Decisions waiting','Хүлээгдэж буй шийдвэр'),num(m.approvals.length),'approvals','reviews'],
    [t('Tasks overdue','Хугацаа хэтэрсэн ажил'),num(m.late.length),'late','timesheets'],
    [t('Tasks due today','Өнөөдөр дуусах ажил'),num(m.due.length),'due','calendar'],
    [t('Monthly payments left','Сарын төлбөрийн үлдэгдэл'),mnt(m.amount),'payments','spend']];
   const first=m.late[0]||m.due[0];
   const focus=first?`<button class="bf-focus" data-bf-page="${e(first.route)}" data-key="${e(first.target)}"><span>${icon('focus')}${first.deadline<today?t('Oldest overdue task','Хамгийн удаан хоцорсон ажил'):t('First due today','Өнөөдрийн эхний ажил')}</span><strong>${e(first.title)}</strong><small>${e(detail(first))}</small>${icon('arrow')}</button>`:'';
   const past=`<div class="bf-past"><span>${t('Team and monthly tasks completed','Багийн болон сарын дууссан ажил')}<b>${num(m.completed.length)}</b></span>
     <span>${t('Recorded bank expenses','Банкны бүртгэсэн зарлага')}<b>${m.expenses.length?mnt(m.yesterdayPaid):'—'}</b></span></div>`;
   return `<div class="bf-metrics">${highlights.map(([name,value,key,ic])=>`<button data-bf-more="${key}"><span>${icon(ic)}${name}</span><strong>${value}</strong></button>`).join('')}</div>
    ${focus}<div class="bf-grid">
    ${section(t('Needs approval','Шийдвэрлэх хүсэлт'),rows(approvals,t('No decisions waiting.','Хүлээгдэж буй шийдвэр алга.')),link('approvals',t('Inbox','Хүсэлтүүд')))}
    ${section(t('Due today','Өнөөдөр дуусах'),rows(m.due,t('No open tasks due today.','Өнөөдөр дуусах ажил алга.'),false,3),more('due',t('All','Бүгд')))}
    ${section(t('Upcoming','Удахгүй'),rows(m.next,t('No scheduled work in the next seven days.','Ойрын долоо хоногт товлосон ажил алга.'),false,3),more('next',labels.next))}
    ${section(t('Yesterday','Өчигдөр')+' · '+e(date(m.yesterday)),past+(m.completed.length?rows(m.completed,'',false,2):''),link('bank',t('Bank expenses','Банкны зарлага'),m.yesterday.slice(0,7)))}
    </div>`;
  }
  function draw(){
   syncView.briefTab=tab;
   const tip=tab==='payments'?t('Outstanding monthly costs and scheduled advances, including partially paid tasks. Advances on locked payslips are excluded.','Сарын төлбөр болон дутуу төлсөн ажлын үлдэгдэл, товлосон урьдчилгаа. Баталсан цалинд холбогдсон урьдчилгааг хасав.'):
    tab==='next'?t('Meetings, courses and events starting today or within seven days, plus upcoming task deadlines.','Өнөөдрөөс долоо хоногийн доторх хурал, сургалт, арга хэмжээ ба ажлын хугацаа.'):
    t('Personal, team and monthly work. Scheduled salary advances appear in Payments.','Хувийн, багийн болон сарын ажлууд. Урьдчилгаа цалинг Төлбөр хэсгээс харна уу.');
   const list=m[tab]||[];
   let limit=100;
   const listPage=()=>rows(list,t('Nothing outstanding here.','Энд хүлээгдэж буй зүйл алга.'),tab==='payments',limit)+(list.length>limit?`<button class="small" data-bf-all>${t('Show all','Бүгдийг харах')} · ${num(list.length)}</button>`:'');
   const body=tab==='summary'?summary():tab==='compare'?section(labels.compare,compare(),link('monthly',t('Monthly tasks','Сарын ажлууд'),m.month)):
     section(labels[tab]+' · '+num(list.length),`<p class="bf-note">${tip}</p><div data-bf-list>${listPage()}</div>`,tab==='payments'?`<b>${mnt(m.amount)}</b>`:'');
   root.innerHTML=`<div class="bf-page stack"><div class="bf-heading"><div><div class="eyebrow">${e(date(today,true))} · ${t('Ulaanbaatar','Улаанбаатар')}</div><h1>${title}</h1></div>
    <button class="bf-agent" data-bf-page="homeagent">${icon('ai')}${t('CEO agent','Захирлын агент')}</button></div>
    <nav aria-label="${title}" class="bf-tabs">${tabs.map(k=>`<button data-bf-more="${k}" aria-pressed="${tab===k}">${labels[k]}</button>`).join('')}</nav>
    ${body}</div>`;
   q('.bf-page').onclick=ev=>{
    const b=ev.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-bf-all')){limit=list.length;q('[data-bf-list]').innerHTML=listPage();return}
    const next=b.dataset.bfMore;
    if(next==='approvals')return go('approvals');
    if(tabs.includes(next)){tab=next;draw();q('.bf-tabs [aria-pressed=true]').focus({preventScroll:true});return}
    if(b.dataset.bfPage)go(b.dataset.bfPage,b.dataset.key||'');
   };
  }
  draw();
 };
})();
