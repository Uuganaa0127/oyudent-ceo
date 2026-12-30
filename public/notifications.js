/* Derive actionable alerts from the signed-in view. Nothing is copied into browser storage. */
(()=>{
 'use strict';
 CEO.notifications=({s,t,today})=>{
  if(!s?.user||s.manager)return [];
  const {admin,id:me}=s.user,month=today.slice(0,7);
  const week=new Date(Date.parse(today+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
  const join=(...parts)=>parts.filter(Boolean).join(' · ');
  const when=due=>due<today?join(t('Overdue','Хоцорсон'),due):due===today?t('Due today','Өнөөдөр'):due;
  const overdue=[],now=[],reviews=[],later=[];
  function add(key,title,detail,route,id,ic,due=''){
   const queue=!due?reviews:due<today?overdue:due===today?now:later;
   queue.push({key,title,detail,route,id,ic,urgent:queue===overdue});
  }

  for(const task of (s.todos||[]).filter(x=>!x.done&&x.due&&x.due<=week).sort((a,b)=>a.due.localeCompare(b.due))){
   add('todo:'+task.id,task.title,join(when(task.due),t('My to-do','Миний ажил')),'home',task.id,'assignments',task.due);
  }
  // A pending correction takes precedence over the original submission.
  const pending=new Set();
  for(const r of s.time_requests?.items||[]){
   if(r.status!=='pending'||pending.has(r.sheetId))continue;
   pending.add(r.sheetId);
   if(admin)add('change:'+r.id,join(t('Timesheet change','Цагийн засвар'),r.name),
    join(t('Compare changes','Засварыг харьцуулах'),r.period),'timesheets',r.sheetId,'timesheets');
  }
  for(const r of s.timesheets?.sheets||[]){
   if(pending.has(r.id)||r.status!==(admin?'submitted':'returned'))continue;
   add('sheet:'+r.id,admin?join(t('Review timesheet','Цагийн бүртгэл хянах'),r.name):t('Correct your timesheet','Цагийн бүртгэлээ засна уу'),
    join(r.period,admin?t('Submitted','Илгээсэн'):t('Returned','Буцаасан')),'timesheets',r.id,'timesheets');
  }
  if(admin){
   for(const b of s.requests||[])if(b.status==='pending'){
    add('budget:'+b.id,b.plan.title,join(t('Review budget','Төсөв хянах'),b.plan.dept),'budget',b.id,'budget');
   }
   for(const r of s.hr?.leave||[])if(r.status==='pending'){
    add('leave:'+r.id,join(t('Leave request','Чөлөөний хүсэлт'),r.name),
     r.start===r.end?r.start:r.start+' – '+r.end,'hr','leave','hr',r.start<=today?r.start:'');
   }
   for(const p of s.social?.posts||[])if(p.status==='review'){
    add('social:'+p.id,p.title,join(t('Review post','Пост хянах'),p.channel,p.date),'social',p.id,'social',p.date<=today?p.date:'');
   }
   for(const x of s.executive?.items||[])if(!x.closed&&x.due&&x.due<=today){
    add('review:'+x.id,x.title,join(when(x.due),t('Record outcome','Үр дүн бүртгэх')),'reviews','','reviews',x.due);
   }
  }
  for(const p of s.workflow?.proposals||[]){
   const revise=p.status==='revision'&&p.author===me;
   if(revise||(admin&&p.status==='ceo')||(p.status==='department'&&p.reviewer===me)){
    add('proposal:'+p.id,p.title,join(revise?t('Revise proposal','Санал засах'):t('Review proposal','Санал хянах'),p.dept),
     'proposals',p.id,'proposals');
   }
  }

  // Recurring tasks can have years of historical occurrences. Keep that backlog together.
  const advances=new Map(),locked=new Set((s.payroll?.entries||[]).filter(p=>p.status==='final').map(p=>p.period+':'+p.person));
  let backlog=0,priorDue='';
  const rows=s.workflow?.tasks&&s.monthly?.items?CEO.assignmentRows({s,t}):[];
  for(const x of rows){
   if(x.done||!x.deadline||x.deadline>today)continue;
   if(x.salaryAdvance?(!admin||locked.has(x.period+':'+x.person)):!x.editable)continue;
   if(x.kind==='monthly'&&x.repeat&&x.period<month){backlog++;priorDue=x.deadline;continue}
   if(x.salaryAdvance){
    const group=advances.get(x.period)||{count:0,due:x.deadline};
    group.count++;advances.set(x.period,group);
   }else{
    const source=x.kind==='monthly'?t('Monthly task','Сарын ажил'):x.group;
    add('task:'+x.id,x.title,join(when(x.deadline),source,x.owner!==me?x.who:''),x.route,x.target,x.ic,x.deadline);
   }
  }
  for(const [period,{count,due}] of advances){
   add('advances:'+period,t('Salary advances','Цалингийн урьдчилгаа'),join(when(due),t(count+' outstanding',count+' үлдсэн')),
    'salaryadvances',period,'payroll',due);
  }
  if(backlog)add('monthly:prior',t('Past monthly tasks','Өмнөх саруудын ажил'),t(backlog+' overdue',backlog+' ажил хоцорсон'),
   'assignments','all-open','monthly',priorDue);
  return [...overdue,...now,...reviews,...later];
 };
})();
