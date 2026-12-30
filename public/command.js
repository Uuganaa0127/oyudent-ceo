/* Search entirely in the signed-in user's already authorized records. */
(()=>{
'use strict';
CEO.search=({s,go,t,icon,esc:e,items,modal,close,money,today})=>{
 const label=Object.fromEntries(items.map(([key,title])=>[key,title])),w=s.workflow;
 const all=[],add=(key,title,sub='',id='')=>{
   if(label[key]&&title)all.push({key,title,sub,id,search:[label[key],title,sub].join(' ').toLocaleLowerCase()});
 };
 add('forms',t('New survey','Шинэ судалгаа'),label.forms,'new');
 add('proposals',t('Submit a proposal','Санал илгээх'),label.proposals,'new');
 if(s.user.admin){
   add('projects',t('Start project','Төсөл эхлүүлэх'),label.projects,'new');
   add('events',t('Plan an event','Арга хэмжээ төлөвлөх'),label.events,'new');
   add('yearplan',t('Plan a course','Сургалт төлөвлөх'),label.yearplan,'new');
 }
 add('coursebudget',t('Course budget','Сургалтын төсөв'),label.yearplan);
 add('social',t('New post','Пост үүсгэх'),label.social,'new');
 if(s.user.admin)add('hr',t('Add employee','Ажилтан нэмэх'),label.hr,'new');
 for(const x of s.todos||[])add('home',x.title,[t('My to-do list','Миний ажлын жагсаалт'),x.due,x.done?'✓':''].filter(Boolean).join(' · '),x.id);
 for(const p of s.social?.posts||[])add('social',p.title,[p.brand,p.channel,p.date,p.status].join(' · '),p.id);
 for(const [id,name] of Object.entries({ceo:'CEO',projects:label.projects,courses:label.yearplan,events:label.events,hr:label.hr,finance:t('Finance','Санхүү'),social:label.social}))
   add('agents',name+' '+t('agent','агент'),label.agents,id);
 add('budget',t('Request a budget','Төсөв хүсэх'),label.budget,'new');
 for(const x of s.bank?.items||[])if(!x.void)add('bank',x.payee||x.detail,[x.date,x.detail,x.reference,x.company,money(x.amount)].filter(Boolean).join(' · '),x.id);
 for(const a of s.travel?.items||[])add('travel',a.name,label.travel+' · '+a.location,a.id);
 for(const a of s.recap?.items||[])add(a.kind==='event'?'eventreport':'coursereport',a.title,a.recipient+' · '+a.date,a.plan);
 for(const [key,title] of items)add(key,title,key.startsWith('salary')||key==='payroll'?t('Salary','Цалин'):'');
 for(const b of s.requests)add('budget',b.plan.title,b.plan.dept+' · '+b.status+' · '+b.plan.date,b.id);
 for(const k of ['projects','proposals','meetings','agreements'])for(const r of w[k])add(r.isEvent?'eventwork':r.courseDate?'coursework':k,r.title,r.dept+' · '+(r.status||r.date||'')+' '+(r.due||''),r.id);
 for(const r of s.monthly?.items||[])add(r.salaryAdvance&&label.salaryadvances?'salaryadvances':'monthly',r.title,[r.period,r.company,r.due,(s.hr.records||[]).find(p=>p.person===r.person)?.name].filter(Boolean).join(' · '),r.id);
 for(const r of w.tasks){
   const assignee=s.hr.records.find(p=>p.person===r.owner)?.name||s.people.find(p=>p.id===r.owner)?.name;
   const plan=w.projects.find(p=>p.id===r.project);
   const route=r.project?(plan?.isEvent?'eventwork':plan?.courseDate?'coursework':'projects'):'meetings',target=r.project||r.meeting;
   add(route,r.title,[r.due,assignee].filter(Boolean).join(' · '),target);
   for(const item of r.checklist||[])add(route,item.title,r.title,target);
 }
 for(const r of s.forms?.surveys||[])add('forms',r.title,r.status+' · '+r.count,r.id);
 for(const r of s.strategy.goals)add('strategy',r.title,r.progress+'%',r.id);
 if(!s.personal)for(const r of s.people)add('people',r.name,r.dept,r.id);
 for(const r of s.hr.records)if(r.active)add('hr',r.name,(r.code||'')+' · '+r.dept,r.person);
 for(const r of s.timesheets.sheets)add('timesheets',r.name,r.period+' · '+r.status,r.id);
 for(const r of s.mindmap.notes)add('map',r.title,r.done?'✓':'',r.id);
 const box=modal(t('Find a record or action','Бүртгэл, үйлдэл хайх'),`<div class="stack">
 <input type="search" placeholder="${t('Search a budget, person, project or survey…','Төсөв, ажилтан, төсөл эсвэл судалгаа…')}" aria-label="${t('Search','Хайх')}" maxlength="150">
 <div class="quickresults"></div></div>`);
 const input=box.querySelector('input'),out=box.querySelector('.quickresults');
 function draw(){
   const words=input.value.toLocaleLowerCase().trim().split(/\s+/);
   const results=all.filter(r=>words.every(v=>r.search.includes(v))).slice(0,70);
   out.innerHTML=results.map((r,i)=>`<button data-index="${i}">${icon(r.key)}<span>${e(r.title)}<small>${e([label[r.key],r.sub].filter((v,j,a)=>v&&v!==r.title&&a.indexOf(v)===j).join(' · '))}</small></span>${icon('chevron')}</button>`).join('')||`<p class="muted">${t('Nothing found.','Илэрц байхгүй.')}</p>`;
   out.scrollTop=0;
   out.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{close();go(results[i].key,results[i].id)});
 }
 input.oninput=draw;
 box.onkeydown=ev=>{
   if(ev.key==='Enter'&&ev.target===input){ev.preventDefault();out.firstElementChild?.click()}
   if(['ArrowDown','ArrowUp'].includes(ev.key)){
     ev.preventDefault();const chain=[input,...out.querySelectorAll('button')];
     chain[Math.max(0,Math.min(chain.length-1,chain.indexOf(ev.target)+(ev.key==='ArrowUp'?-1:1)))].focus();
   }
 };
 draw();input.focus();
};
})();
