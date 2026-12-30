/* Command map. Business records and personal map edits have separate lifecycles. */
(()=>{
'use strict';
const colors=['#58e3cf','#a694ff','#ffc477','#57bcff','#f094c7','#9bdc86','#70c9ff','#ef9984','#ff90ac'];
const clamp=(a,x,b)=>Math.min(b,Math.max(a,x));
let fullMap={};
let stop=()=>{};
CEO.detachMap=()=>{stop();stop=()=>{}};
const points=[[218,80],[782,80],[161,225],[839,225],[218,370],[782,370]];
const posByCount={1:[2],2:[2,3],3:[0,3,4],4:[0,1,4,5],5:[0,1,2,3,4],6:[0,1,2,3,4,5]};
function dial(){
 let rings='';
 for(let i=0;i<100;i++)rings+=`<path transform="rotate(${i*3.6} 110 110)" d="M110 5v${i%5===0?8:3}" stroke-width="${i%5===0?1.7:1}"/>`;
 return `<svg class="nm-dial" viewBox="0 0 220 220" fill="none" aria-hidden="true">
 <g stroke="currentColor" opacity=".53">${rings}</g>
 <circle cx="110" cy="110" r="94" stroke="currentColor" opacity=".22"/>
 <circle cx="110" cy="110" r="94" stroke="currentColor" stroke-width="2" stroke-dasharray="72 24 6 20 130 60 34 45 80 120"/>
 <circle cx="110" cy="110" r="83" stroke="currentColor" opacity=".42" stroke-dasharray="2 5"/></svg>`;
}
const sum=(rows,fn)=>rows.reduce((v,r)=>v+fn(r),0);
CEO.pages.map=ctx=>{
 stop();
 const {s,root,id,api,act,modal,close,t,esc:e,go,money,icon,today,num,date,toast}=ctx;
 const m=s.mindmap,admin=s.user.admin,w=s.workflow,st=s.strategy,forms=s.forms.surveys||[],feedback=s.feedback.responses||[];
 const embedded=!!ctx.command;
 const defaults=()=>({user:s.user.id,focus:'root',page:0,zoom:1,dx:0,dy:0,list:!embedded&&matchMedia('(max-width:680px)').matches});
 if(!embedded&&fullMap.user!==s.user.id)fullMap=defaults();
 const view=embedded?(ctx.command.view??=defaults()):fullMap;
 const editable=r=>!r?.auto&&(s.todoTopics||!['salary','agents'].includes(r?.key));
 const bankMonth=admin&&/^bank:[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(id)?id.slice(5):ctx.syncView?.bankMonth||today.slice(0,7);
 if(ctx.syncView&&id==='bank:'+bankMonth)ctx.syncView.bankMonth=bankMonth;
 const bank=admin?CEO.bankModel(s,t,bankMonth):null;
 const bankTitle=t('Bank expenses','Банкны зарлага');
 const pending=s.requests.filter(b=>b.status==='pending');
 const approvals=w.proposals.filter(p=>(admin&&p.status==='ceo')||(p.status==='department'&&p.reviewer===s.user.id));
 const projects=w.projects.filter(p=>!p.courseDate&&p.status!=='completed'),courseIds=new Set(w.projects.filter(p=>p.courseDate).map(p=>p.id)),due=w.tasks.filter(t=>!t.done&&!courseIds.has(t.project)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
 const overdue=due.filter(t=>t.due&&t.due<today),reported=st.checkins.filter(c=>c.week===st.week&&s.people.some(p=>p.id===c.owner));
 const openForms=forms.filter(f=>f.status==='open'),responses=sum(forms,f=>f.count);
 const unhandled=feedback.filter(f=>f.status!=='resolved'),review=(s.executive.items||[]).filter(r=>!r.closed);
 const planned=s.requests.filter(b=>b.plan.kind!=='general'&&b.status!=='closed'&&b.status!=='rejected');
 const activeCourses=w.projects.filter(p=>p.courseDate&&!p.isEvent&&p.status==='active');
 const activeEvents=w.projects.filter(p=>p.isEvent&&p.status==='active'),eventIds=new Set(w.projects.filter(p=>p.isEvent).map(p=>p.id));
 const courseTasks=w.tasks.filter(a=>!a.done&&courseIds.has(a.project)&&!eventIds.has(a.project));
 const eventTasks=w.tasks.filter(a=>!a.done&&eventIds.has(a.project));
 const openTasks=(s.monthly?.items||[]).filter(r=>!r.done);
 const roster=s.personal?s.hr.records.filter(r=>r.active):s.people;
 const locked=(s.payroll.entries||[]).filter(x=>x.period===today.slice(0,7)&&x.status==='final');
 const done=st.goals.filter(g=>g.progress===100).length;
 const records={},children={root:[]};
 const add=(parent,key,name,hint,ic,page='',ref='',extra={})=>{
  const item=records[key]={key,parent,name,hint,ic,page,ref,color:records[parent]?.color||colors[0],...extra};
  (children[parent]??=[]).push(item);children[key]=[];return item;
 };
 const group=(key,name,hint,ic,i,page,ref='')=>add('root',key,name,hint,ic,page,ref,{color:colors[i]||i,branch:true});
 group('strategy',t('Strategy','Стратеги'),st.goals.length+' '+t(st.goals.length===1?'goal':'goals','зорилго')+' · '+done+' '+t('met','биелсэн'),'strategy',0,'strategy');
 group('delivery',t('Projects','Төслүүд'),projects.length+' '+t('active','идэвхтэй')+' · '+due.length+' '+t(due.length===1?'task':'tasks','ажил'),'projects',1,'projects');
 group('courses',t('Courses','Сургалт'),activeCourses.length+' '+t('active','идэвхтэй')+' · '+courseTasks.length+' '+t('open tasks','дуусаагүй ажил'),'yearplan',6,'yearplan');
 group('events',t('Events','Арга хэмжээ'),activeEvents.length+' '+t('active','идэвхтэй')+' · '+eventTasks.length+' '+t('open tasks','дуусаагүй ажил'),'calendar',8,'events');
 group('finance',t('Finance','Санхүү'),pending.length+' '+t(pending.length===1?'pending budget':'pending budgets','төсөв хүлээгдэж байна'),'spend',2,'budget');
 group('monthly',t('Monthly to-do','Сарын ажлууд'),openTasks.filter(r=>r.period===today.slice(0,7)).length+' '+t('open this month','энэ сард үлдсэн'),'monthly',7,'monthly');
 group('planning',t('Proposals','Төслийн санал'),w.proposals.filter(r=>['department','ceo'].includes(r.status)).length+' '+t('in review','хянаж байна'),'proposals',3,'proposals');
 group('team',t('People','Баг'),roster.length+' '+t(roster.length===1?'person':'people','хүн')+' · '+new Set(roster.map(r=>r.dept)).size+' '+t(new Set(roster.map(r=>r.dept)).size===1?'team':'teams','баг'),'people',4,s.personal?'hr':'people');
 group('customers',admin?t('Social media','Сошиал'):t('Results','Үр дүн'),admin?openForms.length+' '+t('open','нээлттэй')+' · '+responses+' '+t(responses===1?'response':'responses','хариулт'):planned.length+' '+t('planned','төлөвлөсөн'),admin?'social':'weekly',5,admin?'social':'course');
 const leaf=(p,k,l,h,ic,pg,ref)=>add(p,'@'+k,l,h,ic,pg||ic,ref||'');
 if(admin){
   const month=today.slice(0,7),payroll=s.payroll.entries.filter(x=>x.period===month);
   const advances=s.monthly.items.filter(x=>x.salaryAdvance&&x.period===month);
   const waiting=new Set((s.time_requests?.items||[]).filter(r=>r.status==='pending').map(r=>r.sheetId));
   for(const sheet of s.timesheets.sheets)if(sheet.status==='submitted')waiting.add(sheet.id);
   const summary=month+' · '+locked.length+'/'+payroll.length+' '+t('locked','баталсан');
   group('salary',t('Salary','Цалин'),summary,'payroll','#7eccff','payroll',month);
   leaf('salary','pay',t('Payroll','Цалин бодох'),summary,'payroll','payroll',month);
   leaf('salary','salaryemployees',t('Employees','Ажилтнууд'),s.hr.records.filter(r=>r.active).length+' '+t('active','идэвхтэй'),'people','salaryemployees');
   leaf('salary','attendance',t('Attendance import','Ирц оруулах'),month+' · '+t('Review hours','Цагийг шалгах'),'budgetimport','attendance',month);
   leaf('salary','salaryhours',t('Timesheets','Цагийн бүртгэл'),waiting.size+' '+t('to review','хянах'),'timesheets');
   leaf('salary','salaryadvances',t('Advances','Урьдчилгаа'),month+' · '+advances.filter(a=>a.done).length+'/'+advances.length+' '+t('paid','олгосон'),'monthly','salaryadvances',month);
   leaf('salary','salarytax',t('Tax calculator','Татвар бодох'),t('Tax & insurance','Татвар, даатгал'),'budget','salarytax');
   leaf('salary','salaryreports',t('Reports & exports','Тайлан, экспорт'),month+' · '+t('Payslips & Excel','Цалингийн хуудас, Excel'),'download','salaryreports',month);

   const {total,reportCount,connectionCount}=s.agents;
   const ready=reportCount+' '+t(reportCount===1?'combined report':'combined reports','нэгтгэсэн тайлан');
   group('agents',t('AI agents','AI агентууд'),ready,'agents','#bb9bff','agents');
   leaf('agents','agents',t('Command center','Удирдлагын төв'),total+' '+t(total===1?'saved review':'saved reviews','хадгалсан тайлан'),'agents');
   if(s.live)leaf('agents','computers',t('Computers','Компьютерууд'),t('Live workspace & AI tasks','Live орчин ба AI даалгавар'),'computers');
   leaf('agents','agentreports',t('Connect & report','Агент холбох'),(connectionCount-reportCount)+' '+t('unfinished','дуусаагүй'),'link','agentreports');
   leaf('agents','reportinbox',t('Report inbox','Тайлангийн хайрцаг'),ready,'list','reportinbox');
   leaf('agents','ai',t('Local AI reports','Дотоод AI тайлан'),t('Review company data','Байгууллагын мэдээллийг хянах'),'ai');
 }
 leaf('strategy','goals',t('Goals & priorities','Зорилго, ажил'),st.priorities.filter(p=>!p.done).length+' '+t('open priorities','нээлттэй ажил'),'strategy');
 leaf('strategy','weekly',t('Weekly forecasts','7 хоногийн төлөв'),reported.length+'/'+(admin?s.people.length:1)+' '+t('submitted','илгээсэн'),'weekly');
 if(admin)leaf('strategy','risks',t('Decisions & risks','Шийдвэр ба эрсдэл'),review.length+' '+t('open actions','ажил'),'reviews');
 for(const g of st.goals)leaf('strategy',g.id,g.title,g.progress+'% · '+date(g.due),'strategy',null,g.id);
 if(admin){
   const hint=(value,old)=>money(value)+' · '+bank.prior+'　'+money(old);
   add('finance','@bank',bankTitle,bank.period+' · '+money(bank.total),'spend','bank',bank.period,{branch:true,auto:true,color:'#45f7df'});
   for(const g of bank.groups.filter(g=>g.items.length)){
     const code='@bank-'+g.key;
     add('@bank',code,g.name,hint(g.total,g.old),'spend','bank',bank.period+':'+g.key,{branch:true,auto:true,color:g.color});
     for(const payment of g.items){
       add(code,'@pay-'+payment.id,payment.payee||payment.detail,
           money(payment.amount)+' · '+date(payment.date),'budget','bank',payment.id,{payment});
     }
   }
 }
 leaf('finance','budgets',t('All budgets','Бүх төсөв'),s.requests.length+' '+t(s.requests.length===1?'request':'requests','хүсэлт'),'budget');
 leaf('finance','importBudget',t('Upload budget','Төсөв оруулах'),'XLSX · CSV','budgetimport');
 leaf('finance','spend',t('Spending','Зарцуулалт'),money(sum(s.requests,r=>sum(r.expenses,x=>x.void?0:x.amount))),'spend');
 if(admin)leaf('finance','costs',t('Cost tracker','Зардлын хяналт'),t('Task, course and event costs','Ажил, сургалт, арга хэмжээний зардал'),'spend','costs');
 leaf('courses','classes',t('Course results','Сургалтын үр дүн'),planned.filter(x=>x.plan.kind==='course').length+' '+t('planned','төлөвлөсөн'),'course');
 for(const r of pending)leaf('finance',r.id,r.plan.title,r.plan.dept+' · '+date(r.plan.date),'budget',null,r.id);
 if(admin){
   const current=today.slice(0,7),before=CEO.bankModel(s,t,current).prior;
   const pay=month=>{const list=s.payroll.entries.filter(r=>r.period===month);return list.length?money(sum(list,r=>r.net)):'—'};
   const tasks=month=>s.monthly.items.filter(r=>r.period===month).length;
   const advances=s.monthly.items.filter(r=>r.period===current&&r.salaryAdvance);
   if(advances.length)leaf('monthly','advances',t('Salary advances','Урьдчилгаа цалин'),t('Paid','Олгосон')+' · '+money(sum(advances,r=>r.paid))+' / '+money(sum(advances,r=>r.cost)),'payroll','monthly','advances');
   leaf('monthly','compare',t('Monthly comparison','Сарын харьцуулалт'),current+' · '+tasks(current)+' / '+before+' · '+tasks(before),'assignments','monthly');
   leaf('monthly','paychange',t('Net pay incl. drafts','Ноорогтой гарт олгох'),pay(current)+' / '+pay(before),'payroll','monthly');
 }
 leaf('monthly','monthly',t('Monthly tasks','Сарын ажлууд'),openTasks.filter(r=>r.period===today.slice(0,7)).length+' '+t('open this month','энэ сард үлдсэн'),'monthly');
 leaf('courses','yearplan',t('Yearly course plan','Жилийн сургалт'),activeCourses.length+' '+t('active','идэвхтэй'),'yearplan');
 leaf('courses','prep',t('Course tasks','Сургалтын ажлууд'),courseTasks.length+' '+t('open','нээлттэй'),'assignments','coursetasks','all');
 leaf('courses','coursecosts',t('Course budget','Сургалтын төсөв'),t('Compare estimates and payments','Төсөв ба төлбөрийг харьцуулах'),'budget','coursebudget');
 leaf('events','eventplan',t('Event calendar','Арга хэмжээний хуанли'),activeEvents.length+' '+t('active','идэвхтэй'),'calendar','events');
 leaf('events','eventprep',t('Event tasks','Арга хэмжээний ажил'),eventTasks.length+' '+t('open','нээлттэй'),'assignments','eventtasks','all');
 leaf('events','eventcosts',t('Event budget','Арга хэмжээний төсөв'),t('Planned and paid','Төсөв, төлбөр'),'budget','eventbudget');
 leaf('events','eventresults',t('Event results','Арга хэмжээний үр дүн'),planned.filter(x=>x.plan.kind==='event').length+' '+t('planned','төлөвлөсөн'),'weekly','eventresults');
 if(admin){
   leaf('courses','travel',t('Overseas agreements','Гадаад сургалтын гэрээ'),s.travel.items.length+' '+t('agreements','гэрээ'),'agreements','travel');
   leaf('courses','coursereport',t('After-course report','Сургалтын тайлан'),t('Outcomes and follow-up','Үр дүн, дараах ажил'),'list','coursereport');
   leaf('events','eventreport',t('After-event report','Арга хэмжээний тайлан'),t('Outcomes and follow-up','Үр дүн, дараах ажил'),'list','eventreport');
 }
 for(const p of activeEvents)leaf('events',p.id,p.title,p.progress+'% · '+date(p.courseDate),'calendar','eventwork',p.id);
 for(const p of activeCourses)leaf('courses',p.id,p.title,p.progress+'% · '+date(p.courseDate),'yearplan','coursework',p.id);
 for(const a of openTasks.filter(r=>r.period===today.slice(0,7)))leaf('monthly',a.id,a.title,date(a.due),'monthly',null,a.id);
 leaf('delivery','assignments',t('Project tasks','Төслийн ажлууд'),due.filter(a=>a.project).length+' '+t('open','нээлттэй'),'assignments','projecttasks','all');
 leaf('delivery','projects',t('All projects','Бүх төсөл'),overdue.length+' '+t(overdue.length===1?'overdue task':'overdue tasks','хугацаа хэтэрсэн ажил'),'projects');
 leaf('delivery','meetings',t('Meetings','Хурал'),w.meetings.length+' '+t(w.meetings.length===1?'record':'records','бүртгэл'),'meetings');
 for(const p of projects)leaf('delivery',p.id,p.title,p.progress+'% · '+date(p.due),'projects',null,p.id);
 for(const a of due)leaf('delivery',a.id,a.title,date(a.due),'check',a.project?'projects':'meetings',a.project||a.meeting);
 leaf('planning','new',t('New proposal','Шинэ санал'),t('Start a request','Санал гаргах'),'plus','proposals','new');
 leaf('planning','proposals',t('All proposals','Бүх санал'),approvals.length+' '+t('for your review','хянах санал'),'proposals');
 leaf('planning','agreements',t('Agreements','Гэрээ'),w.agreements.length+' '+t(w.agreements.length===1?'draft':'drafts','ноорог'),'agreements');
 for(const p of w.proposals)leaf('planning',p.id,p.title,p.dept+' · '+date(p.due),'proposals',null,p.id);
 leaf('team','staffRecords',admin?t('Employees','Ажилтны бүртгэл'):t('My work','Миний ажил'),t('Profiles & leave','Бүртгэл, чөлөө'),'hr');
 leaf('team','hours',t('Timesheets','Цагийн бүртгэл'),t('Upload or review hours','Цаг оруулах, хянах'),'timesheets');
 if(admin){
   leaf('team','handoff',t('Manager files','Менежерийн файл'),s.exchange.history.length+' '+t('recent imports','сүүлийн импорт'),'exchange');
   leaf('team','planner',t('Staff planner','Ажлын төлөвлөгөө'),s.staffwork.items.filter(r=>r.status==='planned').length+' '+t('planned','төлөвлөсөн'),'staffwork');
 }
 leaf('team','org',t('Org chart','Бүтэц'),roster.length+' '+t(roster.length===1?'person':'people','хүн'),'people');
 if(admin&&!s.personal)leaf('team','invites',t('Departments','Хэлтсүүд'),t('Manage access','Эрх удирдах'),'teams');
 for(const person of roster)leaf('team',person.person||person.id,person.name,person.dept,'people',s.personal?'hr':'people',person.person||person.id);
 if(admin){
   leaf('customers','social',t('Social planner','Сошиал төлөвлөгөө'),s.social.posts.filter(p=>p.status==='review').length+' '+t('in review','хянаж байна'),'social');
   leaf('customers','newSurvey',t('Create survey','Судалгаа үүсгэх'),t('Generate questions','Асуулт үүсгэх'),'plus','forms','new');
   leaf('customers','results',t('All surveys','Бүх судалгаа'),forms.length+' '+t(forms.length===1?'survey':'surveys','судалгаа'),'forms');
   leaf('customers','fb',t('Customer feedback','Хэрэглэгчийн санал'),unhandled.length+' '+t('unresolved','шийдээгүй'),'feedback');
   for(const f of forms)leaf('customers',f.id,f.title,f.count+' '+t(f.count===1?'response':'responses','хариулт'),'forms',null,f.id);
 }else{
   leaf('customers','allclasses',t('Course results','Сургалтын үр дүн'),t('Compare outcomes','Үр дүн харьцуулах'),'course');
   leaf('customers','allevents',t('Event results','Арга хэмжээний үр дүн'),t('Compare outcomes','Үр дүн харьцуулах'),'calendar','eventresults');
   for(const b of planned)leaf('customers','event-'+b.id,b.plan.title,date(b.plan.date),'course',b.plan.kind==='event'?'eventbudget':'coursebudget',b.id);
 }
 for(const note of m.notes){
   add(note.parent,note.id,note.title,note.done?t('Completed','Дууссан'):note.detail||t('Personal note','Хувийн тэмдэглэл'),note.done?'check':'reviews','','',{note,branch:true});
 }
 for(const key in children)if(key!=='root')children[key].sort((a,b)=>Number(!!b.note)-Number(!!a.note));
 if(admin&&id==='bank:'+bankMonth)Object.assign(view,{focus:'@bank',page:0,zoom:1,dx:0,dy:0});
 else if(id&&records[id]?.branch)view.focus=id;
 if(!records[view.focus])view.focus='root';
 const topics=Object.values(records).filter(r=>r.branch&&!r.auto);
 function reflectTasks(){
   if(!ctx.command||!s.todoTopics)return;
   const totals=new Map(),direct=[];
   for(const task of s.todos){
     if(task.done||!task.topic)continue;
     if(task.topic===view.focus)direct.push(task);
     for(let k=task.topic;records[k];k=records[k].parent)totals.set(k,(totals.get(k)||0)+1);
   }
   for(const button of root.querySelectorAll('[data-node]')){
     button.querySelector('.nm-count')?.remove();
     const total=totals.get(button.dataset.node);
     if(total)button.insertAdjacentHTML('beforeend',`<em class="nm-count" title="${t('My open tasks','Миний нээлттэй ажил')}">${total}</em>`);
   }
   const active=root.querySelector('.nm-ties');
   if(active){
     active.hidden=!direct.length;
     active.innerHTML=direct.map((task,i)=>`<button data-linked="${i}">${icon('assignments')}<span>${e(task.title)}</span></button>`).join('');
     active.querySelectorAll('button').forEach(b=>b.onclick=()=>ctx.command.edit(direct[+b.dataset.linked]));
   }
 }
 const jump=(key,keep=false)=>{
   Object.assign(view,{focus:key,page:0,zoom:1,dx:0,dy:0});
   render();if(!keep)root.querySelector(embedded?'.nm-path button:last-child':'.nm-title')?.focus({preventScroll:true});
 };
 const buttons=(key,ref,txt,ic=key,css='')=>`<button class="${css}" data-go="${key}" data-id="${e(ref)}">${icon(ic)}${e(txt)}</button>`;
 const crumbs=()=>{
    const path=[];let k=view.focus;
    while(records[k]){path.unshift(records[k]);k=records[k].parent}
    return '<button data-focus="root">'+icon('map')+t('Company','Компани')+'</button>'+path.map(r=>icon('chevron')+'<button data-focus="'+r.key+'">'+e(r.name)+'</button>').join('');
 };
 const focus=()=>records[view.focus];
 const edit=(note=null)=>{
   const roots=children.root.filter(editable).map(r=>`<option value="${r.key}">${e(r.name)}</option>`).join('');
   const box=modal(note?t('Edit topic','Сэдэв засах'):t('Add subtopic','Дэд сэдэв нэмэх'),`<form class="stack">
     <small class="muted">${t('These topics are private to your account.','Таны хувийн тэмдэглэл.')}</small>
     ${!note&&view.focus==='root'?'<label>'+t('Branch','Салбар')+'<select name="parent">'+roots+'</select></label>':''}
     <label>${t('Topic','Сэдэв')}<input required name="title" maxlength="96" value="${e(note?.title)}"></label>
     <label>${t('Notes','Тэмдэглэл')}<textarea rows="4" maxlength="1200" name="detail">${e(note?.detail)}</textarea></label>
     <button class="primary">${t('Save topic','Хадгалах')}</button></form>`);
   box.querySelector('form').onsubmit=async ev=>{
     ev.preventDefault();const draft=Object.fromEntries(new FormData(ev.target));
     const parent=note?.parent||draft.parent||view.focus;const b=ev.target.querySelector('button');b.disabled=true;
     try{const saved=await api({...draft,action:note?'mindmap.edit':'mindmap.add',rev:m.rev,id:note?.id,parent});view.focus=note?note.id:parent;view.page=0;close();await ctx.refresh()}catch(err){toast(err.message);b.disabled=false}
   }
 };
 function link(){
   const options=Object.values(records).filter(r=>r.branch&&editable(r));
   const opts=(key)=>options.map(r=>`<option value="${r.key}" ${r.key===key?'selected':''}>${e(r.name)}</option>`).join('');
   const box=modal(t('Personal connections','Миний холбоосууд'),`<div class="stack"><form class="stack">
    <div class="grid2"><label>${t('From','Эхлэл')}<select name="a">${opts(focus()?.key||'strategy')}</select></label>
    <label>${t('To','Төгсгөл')}<select name="b">${opts(view.focus==='delivery'?'finance':'delivery')}</select></label></div>
    <p class="muted">${t('Connect branches or notes. To remove a connection, select it below.','Салбар болон тэмдэглэл холбоно. Устгах холбоосоо доороос сонгоно уу.')}</p>
    <button class="primary">${t('Connect','Холбох')}</button></form>
    ${m.links.map(([a,b],i)=>`<button data-del="${i}">${e(records[a]?.name)} ↔ ${e(records[b]?.name)} ${icon('close')}</button>`).join('')}</div>`);
   const update=async(a,b)=>{try{await act({action:'mindmap.link',rev:m.rev,a,b});close()}catch{}};
   box.querySelector('form').onsubmit=ev=>{
    ev.preventDefault();const {a,b}=Object.fromEntries(new FormData(ev.target));
    if(m.links.some(x=>x.includes(a)&&x.includes(b)))return toast(t('Connection already exists.','Холбоос үүссэн байна.'));
    update(a,b);
   };
   box.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>update(...m.links[+b.dataset.del]));
 }
 const ongo=()=>root.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go,b.dataset.id||''));
 function queue(){
   const row=(k,ref,txt,hint,shade)=>`<button data-go="${k}" data-id="${ref}"><i style="--tint:${shade}">${icon(k)}</i><span><b>${e(txt)}</b><small>${e(hint)}</small></span>${icon('chevron')}</button>`;
   const panel=(title,pg,rows,more)=>`<section class="panel nm-panel"><div class="row"><h2>${title}</h2><button class="small ghost" data-go="${pg}" aria-label="${title}">${icon('arrow')}</button></div>
    ${rows.slice(0,3).join('')||'<p class="muted">'+more+'</p>'}</section>`;
   return `<div class="grid3 nm-panels">`+
    panel(t('Review queue','Хянах хүсэлт'),'budget',[
      ...(admin?s.timesheets.sheets.filter(r=>r.status==='submitted').map(r=>row('timesheets',r.id,r.name,t('Timesheet','Цагийн бүртгэл')+' · '+r.period,colors[4])):[]),
      ...(admin?s.hr.leave.filter(r=>r.status==='pending').map(r=>row('hr','leave',r.name,t('Leave','Чөлөө')+' · '+date(r.start),colors[0])):[]),
      ...approvals.map(r=>row('proposals',r.id,r.title,t('Proposal','Санал')+' · '+r.dept,colors[3])),
      ...pending.map(r=>row('budget',r.id,r.plan.title,t('Budget','Төсөв')+' · '+r.plan.dept,colors[2]))],t('No pending requests.','Хүлээгдэж буй хүсэлт алга.'))+
    panel(t('Next deadlines','Ойрын хугацаа'),'assignments',[
      ...eventTasks.filter(a=>a.due).map(a=>({d:a.due,line:row('eventwork',a.project,a.title,date(a.due),a.due<today?'#fa827f':colors[8])})),
      ...courseTasks.filter(a=>a.due).map(a=>({d:a.due,line:row('coursework',a.project,a.title,date(a.due),a.due<today?'#fa827f':colors[6])})),
      ...openTasks.filter(a=>a.due).map(a=>({d:a.due,line:row('monthly',a.id,a.title,date(a.due),a.due<today?'#fa827f':colors[4])})),
      ...due.filter(a=>a.due).map(a=>({d:a.due,line:row(a.project?'projects':'meetings',a.project||a.meeting,a.title,date(a.due),a.due<today?'#fa827f':colors[1])})),
      ...st.priorities.filter(p=>!p.done).map(p=>({d:p.due,line:row('strategy',p.goal,p.title,date(p.due),colors[0])}))
    ].sort((a,b)=>a.d.localeCompare(b.d)).map(a=>a.line),t('No open tasks.','Дуусаагүй ажил алга.'))+
    panel(t('Weekly pulse','Долоо хоногийн тойм'),'weekly',[
     row('weekly','',t('Team forecasts','Багийн төлөв'),reported.length+' / '+(admin?s.people.length:1)+' '+t('submitted','илгээсэн'),colors[0]),
     ...(admin?[row('forms','',t('Survey responses','Судалгааны хариу'),responses+' '+t('total','нийт')+' · '+openForms.length+' '+t(openForms.length===1?'open survey':'open surveys','судалгаа нээлттэй'),colors[5]),
     row('agents','ceo',t('AI command center','AI удирдлага'),t('Review company totals','Нийт дүнг шинжлэх'),colors[3])]:[
       row('meetings','',t('Meeting notes','Хурлын тэмдэглэл'),w.meetings.length+' '+t('records','бүртгэл'),colors[3])])])+'</div>';
 }
 let cleanup=()=>{};
 function render(){
  cleanup();
  const current=focus(),note=current?.note;
  const nodes=children[view.focus],count=nodes.length;
  const perPage=embedded?12:6;
  const pages=Math.max(1,Math.ceil(count/perPage));view.page=clamp(0,view.page,pages-1);
  const visible=view.list?nodes:nodes.slice(view.page*perPage,(view.page+1)*perPage);
  const card=(r,i)=>`<button class="nm-card" data-node="${r.key}" style="--tint:${r.color}" title="${e(r.name)} · ${e(r.hint)}">
    <i>${icon(r.ic)}</i><span><b>${e(r.name)}</b><small>${e(r.hint)}</small></span>${icon(r.branch?'chevron':'arrow')}</button>`;
  const branchLinks=m.links.filter(p=>p.includes(view.focus)).map(p=>records[p.find(x=>x!==view.focus)]).filter(Boolean);
  const tool=(key,ic,name)=>`<button data-cmd="${key}" title="${name}" aria-label="${name}">${icon(ic)}</button>`;
  const controls=[tool('out','minus',t('Zoom out','Жижигрүүлэх')),'<small id="nm-zoom"></small>',tool('in','plus',t('Zoom in','Томруулах')),tool('fit','fit',t('Fit view','Багтаах')),tool('reset','refresh',t('Reset positions','Байрлал сэргээх'))].join('');
  root.innerHTML=`<div class="stack nm-shell">${embedded?'':`<div class="row nm-intro"><div><div class="eyebrow">OYUDENT &nbsp; / &nbsp; ${admin?t('EXECUTIVE WORKSPACE','ЗАХИРЛЫН САМБАР'):e(s.user.dept)}</div>
    <h1 class="nm-title" tabindex="-1">${t('Command map','Удирдлагын зураглал')}</h1></div><div class="actions">
    ${admin?buttons('map','bank:'+bankMonth,t('Expense map','Зардлын зураглал'),'spend'):''}
    ${buttons('proposals','new',t('New proposal','Шинэ санал'),'proposals')}
    ${admin?buttons('forms','new',t('Create survey','Судалгаа үүсгэх'),'plus','primary'):buttons('budget','new',t('New budget','Шинэ төсөв'),'plus','primary')}</div></div>`}
    <section class="nm-console"><div class="nm-bar"><div class="nm-path">${crumbs()}</div>
    <div class="nm-controls">${current?.auto?`<input data-bank-month type="month" min="1000-01" max="9999-12" value="${bankMonth}" aria-label="${t('Bank month','Гүйлгээний сар')}">`:`${tool('link','link',t('Connect branches','Салбар холбох'))}${editable(current)?`<button data-cmd="add">${icon('plus')}${t('Topic','Сэдэв')}</button>`:''}`}
     ${tool('list',view.list?'map':'list',view.list?t('Map view','Зураглал'):t('List view','Жагсаалт'))}</div></div>
    ${current?`<div class="nm-current"><div><b>${e(current.name)}</b><p>${e(current.hint)}${note&&note.done&&note.detail?' · '+e(note.detail):''}</p></div>
    <div class="actions">${current.page?buttons(current.page,current.ref||'',current.auto?t('Expense list','Зардлын жагсаалт'):t('Open','Нээх'),'arrow','small'):''}
     ${embedded&&!current.auto&&s.todoTopics?`<button data-cmd="todo">${icon('plus')}${t('My task','Миний ажил')}</button>`:''}
     ${note?`<button data-cmd="edit">${t('Edit','Засах')}</button><button data-cmd="toggle">${note.done?t('Reopen','Нээх'):t('Complete','Дуусгах')}</button>
       ${!count?tool('remove','close',t('Delete topic','Устгах')):''}`:''}
    </div></div>`:''}
    ${embedded?'<div class="nm-ties" hidden></div>':''}
    ${branchLinks.length?`<div class="nm-pairs">${branchLinks.map(r=>`<button data-focus="${r.key}">${icon('link')}${e(r.name)}</button>`).join('')}</div>`:''}
    ${view.list?`<div class="nm-list">${visible.map(card).join('')||(current?.auto?buttons('bank',bankMonth,t('Upload a slip','Баримт оруулах'),'budgetimport'):`<button data-cmd="add">${t('Add subtopic','Дэд сэдэв нэмэх')}</button>`)}</div>`:
    `<div class="nm-window"><div class="nm-board"><div class="nm-orbit"></div><div class="nm-orbit wideorbit"></div>
      <svg class="nm-lines" viewBox="0 0 1000 450" aria-hidden="true"></svg>
      <button class="nm-center" data-cmd="core" style="--tint:${current?.color||colors[0]}">${dial()}<span>${icon(current?'left':'map')}<b>${current?t('Back','Буцах'):'OYUDENT'}</b><small>${current?t('Parent topic','Дээд түвшин'):t('Overview','Тойм')}</small></span></button>
      ${visible.map(card).join('')}</div>
      ${!visible.length&&current?.auto?buttons('bank',bankMonth,t('Upload a slip','Баримт оруулах'),'budgetimport','nm-first'):!visible.length?`<button class="nm-first" data-cmd="add">${icon('plus')}${t('Add a subtopic','Дэд сэдэв нэмэх')}</button>`:''}
     </div>`}
    <div class="nm-foot"><small><i></i>${s.demo?t('Demo · Fictional data','Туршилт · Жишээ өгөгдөл'):s.personal?t('Saved on this computer','Энэ компьютерт хадгална'):t('Local workspace','Дотоод систем')}</small>
     ${!view.list&&pages>1?`<div class="nm-controls">${tool('prev','left',t('Previous','Өмнөх'))}<small>${view.page+1}/${pages}</small>${tool('next','arrow',t('Next','Дараах'))}</div>`:''}
     <small class="nm-tip">${view.list?t('Select a topic to explore','Сэдвээ сонгоно уу'):t('Select to explore · Drag to arrange · Scroll to zoom','Сонгож нээнэ · Чирж байрлуулна · Гүйлгэж томруулна')}</small>
     ${view.list?'':'<div class="nm-controls">'+controls+'</div>'}</div>
    </section>${embedded?'':current?.auto?`<div class="panel stack bk-map-info">
       <div class="row"><h2>${e(current.name)} · ${bankMonth}</h2><small>${t('Confirmed bank payments only','Зөвхөн баталсан банкны зарлага')}</small></div>
       <div class="tablewrap"><table><thead><tr>${(view.focus==='@bank'?[t('Category','Ангилал'),t('Payments','Гүйлгээ'),bankMonth,bank.prior,t('Change','Өөрчлөлт')]:
          [t('Date','Огноо'),t('Payee','Хүлээн авагч'),t('Description','Гүйлгээний утга'),t('Company','Компани'),t('Paid','Төлсөн')]).map(h=>`<th>${h}</th>`).join('')}</tr></thead>
       <tbody>${view.focus==='@bank'?bank.groups.map(g=>`<tr><td>${g.items.length?`<button class="ghost small" data-focus="@bank-${g.key}">${e(g.name)}${icon('arrow')}</button>`:e(g.name)}</td>
         <td>${g.items.length}</td><td>${money(g.total)}</td><td>${money(g.old)}</td><td>${g.total>g.old?'+':''}${money(g.total-g.old)}</td></tr>`).join(''):
         nodes.map(({payment:x})=>`<tr><td>${date(x.date)}</td><td><button data-payment="${x.id}" class="ghost small">${e(x.payee||x.detail)}${icon('arrow')}</button></td>
         <td>${e(x.detail)}</td><td>${e(x.company)}</td><td>${money(x.amount)}</td></tr>`).join('')}</tbody></table></div>
       </div>`:queue()}</div>`;
  const find=sel=>root.querySelector(sel);
  ongo();reflectTasks();
  if(find('[data-bank-month]'))find('[data-bank-month]').onchange=ev=>{if(ev.target.value&&ev.target.validity.valid)go('map','bank:'+ev.target.value)};
  root.querySelectorAll('[data-payment]').forEach(b=>b.onclick=()=>CEO.expenseDetail(ctx,bank.rows.find(r=>r.id===b.dataset.payment)));
  root.querySelectorAll('[data-focus]').forEach(b=>b.onclick=()=>jump(b.dataset.focus));
  let moved=false;
  root.querySelectorAll('[data-node]').forEach(b=>b.onclick=ev=>{
    if(moved&&ev.detail){moved=false;return}
    const r=records[b.dataset.node];if(r.payment)CEO.expenseDetail(ctx,r.payment);else if(embedded&&r.auto)go('map','bank:'+bankMonth);else if(r.branch)jump(r.key);else go(r.page,r.ref);
  });
  const surface=find('.nm-window'),board=find('.nm-board'),svg=find('.nm-lines');
  let zoom,fit,drag,compact,width,height,cx,cy,half;
  const layout={};
  function arrange(phone){
    compact=phone;drag=null;
    const rows=Math.ceil(visible.length/2);
    width=phone?460:1000;height=phone?154+Math.max(2,rows)*84:embedded?600:450;
    cx=width/2;cy=phone?72:height/2;half=phone?98:126;
    board.classList.toggle('nm-compact',phone);
    board.style.width=width+'px';board.style.height=height+'px';
    surface.classList.toggle('nm-phone',phone);
    surface.style.setProperty('--rows',Math.max(2,rows));
    svg.setAttribute('viewBox','0 0 '+width+' '+height);
    visible.forEach((r,i)=>{
      if(phone){layout[r.key]=[i%2?350:110,188+Math.floor(i/2)*84];return}
      const stored=m.layout[r.key];
      if(stored){layout[r.key]=[stored[0],stored[1]*height/450];return}
      if(!embedded){layout[r.key]=points[posByCount[visible.length]?.[i]??0];return}
      // Opposite branches frame the hub. Keep the middle pairs clear of the circular controls.
      const row=Math.floor(i/2),side=i%2?1:-1,items=side<0?rows:Math.floor(visible.length/2);
      const spacing=items<2?0:Math.min(152, (height-100)/(items-1));
      const offset=(row-(items-1)/2)*spacing;
      layout[r.key]=[cx+side*(332-96*(offset/250)**2),cy+offset];
    });
    lines();
  }
  function transform(){
    if(!surface)return;
    const phone=!!(embedded&&surface.clientWidth&&surface.clientWidth<630);
    if(phone!==compact)arrange(phone);
    fit=Math.min(surface.clientWidth/width,surface.clientHeight/height)||1;
    zoom=fit*view.zoom;
    board.style.transform=`translate(${(surface.clientWidth-width*zoom)/2+view.dx}px,${(surface.clientHeight-height*zoom)/2+view.dy}px) scale(${zoom})`;
    find('#nm-zoom').textContent=Math.round(view.zoom*100)+'%';
  }
  function lines(){
    let output='';
    for(const node of board.querySelectorAll('[data-node]')){
      const k=node.dataset.node,[x,y]=layout[k],color=records[k].color;
      node.style.left=x+'px';node.style.top=y+'px';
      const toX=x+(x>cx?-half:half);
      const d=compact?`M${cx} ${cy} V${y-12} Q${cx} ${y} ${toX} ${y}`:
        `M${cx} ${cy} C ${cx+(toX-cx)*.6} ${cy} ${toX+(cx-toX)*.5} ${y} ${toX} ${y}`;
      output+=`<g style="color:${color}"><path class="nm-halo" d="${d}"/><path d="${d}"/><path class="nm-flow" d="${d}" style="animation-delay:-${y%5}s"/><circle cx="${toX}" cy="${y}" r="4"/></g>`;
    }
    for(const [a,b] of m.links){
       if(!layout[a]||!layout[b])continue;
       const [x1,y1]=layout[a],[x2,y2]=layout[b];
       output+=`<path class="nm-cross" d="M${x1} ${y1} Q${cx} ${y1<cy?0:height} ${x2} ${y2}"/>`;
    }
    svg.innerHTML=output;
  }
  function scale(factor){
    const was=view.zoom;view.zoom=clamp(.58,view.zoom*factor,2.8);
    view.dx*=view.zoom/was;view.dy*=view.zoom/was;transform();
  }
  if(surface){
    const resize=new ResizeObserver(transform);resize.observe(surface);
    cleanup=()=>resize.disconnect();stop=cleanup;
    transform();
    surface.addEventListener('wheel',ev=>{
      if(ev.ctrlKey||ev.metaKey||compact)return;
      ev.preventDefault();scale(ev.deltaY>0?.91:1.1);
    },{passive:false});
    surface.onpointerdown=ev=>{
     moved=false;
     if(ev.button!==0||ev.target.closest('.nm-center,.nm-first'))return;
     const node=ev.target.closest('[data-node]'),k=node?.dataset.node;
     if(node&&(compact||!records[k].branch||!editable(records[k])))return;
     if(compact&&view.zoom===1)return;
     drag={x:ev.clientX,y:ev.clientY,k,base:k?layout[k]:[view.dx,view.dy],node};
    };
    surface.onpointermove=ev=>{
      if(!drag)return;
      const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
      if(!moved&&Math.abs(dx)+Math.abs(dy)<5)return;
      if(!moved)surface.setPointerCapture(ev.pointerId);moved=true;
      const [x,y]=drag.base;
      if(drag.k){layout[drag.k]=[Math.round(clamp(132,x+dx/zoom,868)),Math.round(clamp(60*height/450,y+dy/zoom,390*height/450))];lines()}
      else{view.dx=clamp(-cx*zoom,x+dx,cx*zoom);view.dy=clamp(-height/2*zoom,y+dy,height/2*zoom);transform()}
    };
    surface.onpointercancel=()=>{drag=null;moved=false};
    surface.onpointerup=async()=>{
      const k=drag?.k;drag=null;if(!k||!moved)return;
      const [x,canvasY]=layout[k],y=Math.round(canvasY*450/height);
      try{const result=await api({action:'mindmap.move',id:k,rev:m.rev,x,y});m.layout[k]=[x,y];m.rev=result.rev}
      catch(err){toast(err.message);await ctx.refresh()}
    };
  }
  root.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=async()=>{
    const cmd=b.dataset.cmd;
    if(cmd==='todo')ctx.command.add(view.focus);
    if(cmd==='list'){view.list=!view.list;render()}
    if(cmd==='core')return current?jump(current.parent):go('overview');
    if(cmd==='add')edit();if(cmd==='edit')edit(note);if(cmd==='link')link();
    if(cmd==='in'||cmd==='out')scale(cmd==='in'?1.18:.85);
    if(cmd==='fit'){Object.assign(view,{zoom:1,dx:0,dy:0});transform()}
    if(cmd==='next'||cmd==='prev'){view.page=(view.page+(cmd==='next'?1:pages-1))%pages;render()}
    try{
     if(cmd==='toggle')await act({action:'mindmap.toggle',id:note.id,rev:m.rev});
     if(cmd==='remove'&&confirm(t('Delete this private topic?','Энэ хувийн сэдвийг устгах уу?'))){view.focus=note.parent;await act({action:'mindmap.remove',id:note.id,rev:m.rev})}
     if(cmd==='reset'&&confirm(t('Reset all node positions? Topics and connections stay.','Бүх байрлалыг сэргээх үү? Сэдэв ба холбоос үлдэнэ.'))){
       Object.assign(view,{zoom:1,dx:0,dy:0});await act({action:'mindmap.reset',rev:m.rev})
     }
    }catch{}
  });
 }
 render();
 return {topics,jump,reflectTasks};
};
})();
