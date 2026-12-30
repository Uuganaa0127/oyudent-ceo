/* A combined, live view. Updates always go to the original task. */
(()=>{
'use strict';
const lastDay=period=>{const d=new Date(period+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1,0);return d.toISOString().slice(0,10)};
CEO.assignmentRows=({s,t})=>{
 const w=s.workflow, projects=new Map(w.projects.map(p=>[p.id,p])), meetings=new Map(w.meetings.map(m=>[m.id,m]));
 const people=new Map(s.people.map(p=>[p.id,p.name]));
 for(const p of s.hr.records)people.set(p.person,[p.name,p.code].filter(Boolean).join(' · '));
 const employee=id=>id?people.get(id)||t('Team member','Багийн гишүүн'):t('Unassigned','Хуваарилаагүй');
 const rows=w.tasks.map(x=>{
   const project=projects.get(x.project),meeting=meetings.get(x.meeting);
   const kind=project?.isEvent?'event':project?.courseDate?'course':project?'project':'meeting';
   return {...x,kind,deadline:x.due,ic:kind==='event'?'calendar':kind==='course'?'yearplan':project?'projects':'meetings',
    route:kind==='event'?'eventwork':kind==='course'?'coursework':project?'projects':'meetings',target:x.project||x.meeting,who:employee(x.owner),group:project?.title||meeting?.title,
    editable:project?.status!=='completed'&&(s.user.admin||[x.owner,project?.owner,meeting?.author].includes(s.user.id))};
 });
 for(const x of s.monthly.items)rows.push({...x,kind:'monthly',ic:'monthly',deadline:x.due||lastDay(x.period),owner:x.person||'company',
   who:x.person?employee(x.person):x.company||t('All companies','Бүх компани'),group:t('Monthly tasks','Сарын ажлууд')+' · '+x.period,
   route:x.salaryAdvance&&s.user.admin&&!s.manager?'salaryadvances':'monthly',target:x.id,editable:!x.salaryAdvance&&(s.user.admin||x.person===s.user.id),checklist:[]});
 return rows.sort((a,b)=>Number(a.done)-Number(b.done)||(a.deadline||'9999-99').localeCompare(b.deadline||'9999-99')||a.title.localeCompare(b.title));
};
const filters={};
CEO.pages.assignments=ctx=>showTasks(ctx,'');
CEO.pages.projecttasks=ctx=>showTasks(ctx,'project');
CEO.pages.eventtasks=ctx=>showTasks(ctx,'event');
CEO.pages.coursetasks=ctx=>showTasks(ctx,'course');
function showTasks(ctx,scope){
 const event=scope==='event',courseMode=event||scope==='course',projectMode=scope==='project';
 const {s,root,t,today,date,icon,id,go,esc:e,api,refresh,toast,csv}=ctx;
 const view=scope||'all';
 if(filters[view]?.account!==s.user.id)filters[view]={account:s.user.id,status:'open',person:'*',kind:'',query:'',course:'',expanded:new Set()};
 const f=filters[view];
 const courses=scope?s.workflow.projects.filter(p=>courseMode?p.courseDate&&Boolean(p.isEvent)===event:!p.courseDate)
   .sort((a,b)=>(a.courseDate||a.due||'9999').localeCompare(b.courseDate||b.due||'9999')):[];
 const selected=courses.find(p=>p.id===(id||(event?CEO.currentEvent:courseMode?CEO.currentCourse:f.course)));
 if(event)CEO.currentEvent=selected?.id||'';else if(courseMode)CEO.currentCourse=selected?.id||'';
 f.course=selected?.id||'';
 const rows=CEO.assignmentRows(ctx).filter(r=>!scope||(r.kind===scope&&(!selected||r.project===selected.id)));
 if(scope&&id&&id!=='all'){
   Object.assign(f,{person:'*',status:'all',query:'',expanded:new Set(rows.map(r=>r.id))});
 }
 const who=new Map([['*',t('All assignees','Бүх хариуцагч')],['',t('Unassigned','Хуваарилаагүй')],['company',t('Company tasks','Компанийн ажил')]]);
 if(scope)who.delete('company');
 for(const r of s.hr.records)if(r.active)who.set(r.person,[r.name,r.code].filter(Boolean).join(' · '));
 for(const r of rows)if(r.owner&&r.owner!=='company')who.set(r.owner,r.who);
 if(id==='all-open'){f.person='*';f.status='open';f.kind='';f.query=''}
 if(id&&who.has(id)){f.person=id;f.status='open';f.kind='';f.query=''}
 if(!who.has(f.person))f.person='*';
 const kinds={'':t('All sources','Бүх төрөл'),project:t('Projects','Төслүүд'),course:t('Courses','Сургалт'),event:t('Events','Арга хэмжээ'),monthly:t('Monthly tasks','Сарын ажлууд'),meeting:t('Meetings','Хурал')};
 const tabs={open:t('Open','Нээлттэй'),late:t('Overdue','Хоцорсон'),today:t('Due today','Өнөөдөр'),done:t('Completed','Дууссан'),all:t('All','Бүгд')};
 const options=(items,v)=>Array.from(items,([k,label])=>`<option value="${e(k)}" ${k===v?'selected':''}>${e(label)}</option>`).join('');
 const matches=(r,key)=>({open:!r.done,late:!r.done&&r.deadline&&r.deadline<today,today:!r.done&&r.deadline===today,done:r.done,all:true})[key];
 const tally=r=>r.checklist?.length ? r.checklist.filter(x=>x.done).length+'/'+r.checklist.length:'';
 const q=k=>root.querySelector(k);
 const title=projectMode?t('Project tasks','Төслийн ажлууд'):event?t('Event tasks','Арга хэмжээний ажлууд'):courseMode?t('Course tasks','Сургалтын ажлууд'):t('Assignments','Ажлын хуваарилалт');
 const detail=projectMode?t('Filter tasks by project or assignee.','Төсөл, хариуцагчаар ажлаа шүүнэ үү.'):event?t('Track invitations, venue checks and follow-up.','Урилга, бэлтгэл болон дараах ажлыг хянах.'):courseMode?t('Check off preparation and follow-up steps. Open a course to add or reassign tasks.','Бэлтгэл болон дараах ажлын алхмаа тэмдэглээрэй. Ажил нэмэх, хуваарилахын тулд сургалтаа нээнэ үү.'):
   t('Review each person’s work and check off steps across projects, courses and monthly lists.','Төсөл, сургалт, сарын ажлыг хариуцагчаар нь харж, алхам бүрийг тэмдэглэнэ.');
 const sources=scope?[['',event?t('All events','Бүх арга хэмжээ'):courseMode?t('All courses','Бүх сургалт'):t('All projects','Бүх төсөл')],...courses.map(p=>[p.id,(p.courseDate?date(p.courseDate)+' · ':'')+p.title])]:Object.entries(kinds);
 const start=event?t('Plan event','Арга хэмжээ төлөвлөх'):courseMode?t('Plan course','Сургалт төлөвлөх'):t('Start project','Төсөл эхлүүлэх');
 root.innerHTML=`<section class="su-assign stack">
  <div class="row"><div><h1>${title}</h1><p class="muted">${detail}</p></div>
  <div class="actions"><button data-export>${icon('download')} CSV</button>${s.user.admin?`<button class="primary" data-start>${icon('plus')}${start}</button>`:''}</div></div>
  ${selected?`<section class="su-block su-course">
     <div class="row"><div><small class="muted">${date(selected.courseDate||selected.due,true)}</small><h2>${e(selected.title)}</h2></div>
     <div class="actions">
       ${s.user.admin&&courseMode?`<button data-budget class="small">${icon('budget')}${t('Budget','Төсөв')}</button>`:''}
       <button data-project class="small">${event?t('Edit event tasks','Арга хэмжээний ажил засах'):courseMode?t('Edit course tasks','Сургалтын ажил засах'):t('Open project','Төсөл нээх')}${icon('arrow')}</button>
     </div></div>
     <div class="su-course-total"><progress max="100" value="${selected.progress}" aria-label="${t('Progress','Явц')}"></progress>
       <strong>${selected.progress}%</strong> <small>${selected.completedSteps} / ${selected.totalSteps} ${t('steps','алхам')}</small></div>
   </section>`:''}
  <div class="su-block">
   <div class="su-filters"><input type="search" aria-label="${t('Find a task','Ажил хайх')}" placeholder="${t('Search tasks or checklist steps','Ажил, алхам хайх')}" value="${e(f.query)}">
    <select aria-label="${t('Assignee','Хариуцагч')}" data-person>${options(who,f.person)}</select>
    <select aria-label="${event?t('Event','Арга хэмжээ'):courseMode?t('Course','Сургалт'):projectMode?t('Project','Төсөл'):t('Source','Төрөл')}" data-kind>${options(sources,scope?f.course:f.kind)}</select></div>
   <div class="su-status"></div><div class="su-results"></div>
  </div></section>`;
 if(q('[data-start]'))q('[data-start]').onclick=()=>courseMode?
   CEO.startProject(ctx,{course:true,event,due:today,after:event?'eventtasks':'coursetasks'}):CEO.startProject(ctx);
 if(q('[data-project]'))q('[data-project]').onclick=()=>go(event?'eventwork':courseMode?'coursework':'projects',selected.id);
 if(q('[data-budget]'))q('[data-budget]').onclick=()=>go(event?'eventbudget':'coursebudget',selected.id);
 q('input').oninput=ev=>{f.query=ev.target.value;draw()};
 q('[data-person]').onchange=ev=>{f.person=ev.target.value;draw()};
 q('[data-kind]').onchange=ev=>{
   if(scope){
     f.course=ev.target.value;
     go(event?'eventtasks':courseMode?'coursetasks':'projecttasks',f.course||'all');
   }else{f.kind=ev.target.value;draw()}
 };
 function draw(){
   const term=f.query.trim().toLocaleLowerCase(),base=rows.filter(r=>(f.person==='*'||f.person===r.owner)&&(!f.kind||r.kind===f.kind)&&
    [r.title,r.who,r.group,...(r.checklist||[]).map(x=>x.title)].join(' ').toLocaleLowerCase().includes(term));
   const shown=base.filter(r=>matches(r,f.status));
   q('.su-status').innerHTML=Object.entries(tabs).map(([key,name])=>`<button data-status="${key}" aria-pressed="${f.status===key}">${name}<b>${base.filter(r=>matches(r,key)).length}</b></button>`).join('');
   root.querySelectorAll('[data-status]').forEach(b=>b.onclick=()=>{f.status=b.dataset.status;draw()});
   const box=(r,i,title,done,step)=>`<input type="checkbox" data-index="${i}" ${step===undefined?'':'data-step="'+step+'"'} aria-label="${e(title)}" ${done?'checked':''} ${r.editable?'':'disabled'}>`;
   q('.su-results').innerHTML=shown.map((r,i)=>`<article class="su-task">
    <div>${r.checklist?.length?`<button class="small su-expand" data-toggle="${i}" aria-expanded="${f.expanded.has(r.id)}" aria-label="${t('Checklist','Алхмууд')} · ${e(r.title)}">${icon('chevron')}</button>`:box(r,i,r.title,r.done)}
    <button class="su-detail" data-open="${i}"><strong>${e(r.title)}</strong><small>${icon(r.ic)} ${e(r.group)} ${tally(r)?' · '+tally(r):''}</small></button>
    <button class="su-by" data-by="${e(r.owner)}">${icon('people')}${e(r.who)}</button>
    <small class="${matches(r,'late')?'bad':'muted'}">${date(r.deadline)}</small></div>
    ${r.checklist?.length&&f.expanded.has(r.id)?`<section>${r.checklist.map((c,j)=>`<label>${box(r,i,c.title,c.done,j)} ${e(c.title)}</label>`).join('')}</section>`:''}
   </article>`).join('')||`<div class="su-empty"><i>${icon('assignments')}</i><div><b>${t('No matching tasks','Тохирох ажил алга')}</b><p>${event?t('Add tasks in Event details, or change the filters.','Арга хэмжээний мэдээлэл хэсэгт ажил нэмэх эсвэл шүүлтүүрээ өөрчилнө үү.'):courseMode?t('Open course details to add tasks, or change the filters.','Сургалтаа нээж ажил нэмэх эсвэл шүүлтүүрээ өөрчилнө үү.'):t('Add a task to a project or a monthly list, or change the filters.','Шүүлтүүрээ солих эсвэл төсөл, сарын жагсаалтад ажил нэмнэ үү.')}</p></div></div>`;
   root.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{const r=shown[b.dataset.open];go(r.route,r.target)});
   root.querySelectorAll('[data-by]').forEach(b=>b.onclick=()=>{f.person=b.dataset.by;q('[data-person]').value=f.person;draw()});
   root.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>{const r=shown[b.dataset.toggle];if(f.expanded.has(r.id))f.expanded.delete(r.id);else f.expanded.add(r.id);draw()});
   root.querySelectorAll('[data-index]').forEach(b=>b.onchange=async()=>{
     const r=shown[b.dataset.index];
     b.disabled=true;
     const body={id:r.id,rev:r.rev,action:r.kind==='monthly'?'monthly.toggle':'workflow.toggle'};
     if(r.kind==='monthly')Object.assign(body,{done:b.checked,period:r.period});
     if(b.dataset.step!==undefined)body.step=Number(b.dataset.step);
     try{await api(body);if(root.isConnected)await refresh()}catch(err){toast(err.message);draw()}
   });
   const download=q('[data-export]');download.disabled=!shown.length;
   download.onclick=()=>csv((event?'Event-tasks-':courseMode?'Course-tasks-':projectMode?'Project-tasks-':'Assignments-')+today,[[t('Task','Ажил'),t('Source','Эх үүсвэр'),t('Owner','Хариуцагч'),t('Due','Хугацаа'),t('Status','Төлөв'),t('Checklist','Алхмууд')],
    ...shown.map(r=>[r.title,r.group,r.who,r.deadline,r.done?tabs.done:tabs.open,tally(r)])]);
 }
 draw();
};
})();
