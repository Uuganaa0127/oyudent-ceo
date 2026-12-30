/* Workspace navigation and launchpad. Each route belongs to exactly one app. */
(()=>{
'use strict';
const initials=name=>name.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase();
const brandMark='<svg viewBox="0 0 36 36" aria-hidden="true" width="34" height="34"><rect x="1" y="1" width="34" height="34" rx="11" fill="#76f4cf"/><g stroke="#112638" stroke-width="4.3" stroke-linecap="round"><path d="M10.5 16v9m7.5-15v15m7.5-12v12"/></g></svg>';
function catalog(s,t,today){
 const admin=s.user.admin;
 const link=(key,en,mn,show=true)=>show?[key,t(en,mn)]:null;
 const app=(key,ic,en,mn,links,agent='')=>{
   const label=t(en,mn);
   const assistant=admin&&agent?(key==='planning'?'home':key)+'agent':'';
   if(assistant)links.push([assistant,(agent==='ceo'?'CEO':label)+' '+t('agent','агент')]);
   return {key,ic,label,links:links.filter(Boolean),agent,assistant};
 };
 const hr=link('hr',admin?'Employees':'My work',admin?'Ажилтнууд':'Миний ажил');
 const staff=link('staffwork','Staff planner','Ажлын төлөвлөгөө',admin);
 const hours=link('timesheets','Timesheets','Цагийн бүртгэл');
 const exchange=link('exchange','Manager files','Менежерийн файл',admin);
 const budget=link('budget','Budget requests','Төсвийн хүсэлт'),upload=link('budgetimport','Upload budget','Төсөв оруулах');
 if(s.manager)return [app('manager','exchange','Manager','Менежер',[exchange,...(s.exchange?.team?[hr,staff,hours,budget,upload]:[])])];
 return [
  app('home','command','Command','Удирдлага',[link('home','Command','Удирдлага'),
    link('briefing','Daily briefing','Өдрийн тойм',admin),link('approvals','Approval inbox','Шийдвэрлэх хүсэлт',admin),
    link('backups','Backups','Нөөц хуулбар',admin&&s.backupsAvailable&&!s.link)]),
  app('planning','compass','Planning','Төлөвлөлт',[
   link('assignments','All tasks','Бүх ажил'),link('workspace','Calendar & progress','Хуанли, явц'),link('overview','Overview','Тойм'),link('map','Command map','Зураглал'),
   link('strategy','Strategy & goals','Стратеги, зорилго'),link('weekly','Weekly forecasts','7 хоногийн төлөв'),
   link('reviews','Decisions & reviews','Шийдвэр, үнэлгээ',admin),link('versions','Version history','Түүх',admin)
  ],'ceo'),
  app('projects','portfolio','Projects','Төслүүд',[
   link('projects','Projects','Төслүүд'),link('projecttasks','Project tasks','Төслийн ажлууд'),
   link('proposals','Proposals','Санал'),link('meetings','Meetings','Хурал'),link('agreements','Agreements','Гэрээ')
  ],'projects'),
  app('courses','yearplan','Courses','Сургалт',[
   link('yearplan','Year plan','Жилийн төлөвлөгөө'),link('coursework','Course details','Сургалтын мэдээлэл'),
   link('coursetasks','Tasks','Ажлууд'),link('coursebudget','Course budget','Сургалтын төсөв'),link('travel','Overseas agreements','Гадаад сургалтын гэрээ',admin),
   link('course','Results','Үр дүн'),link('coursereport','After-course report','Сургалтын тайлан',admin)
  ],'courses'),
  app('events','calendar','Events','Арга хэмжээ',[
   link('events','Year plan','Жилийн төлөвлөгөө'),link('eventwork','Event details','Арга хэмжээний мэдээлэл'),
   link('eventtasks','Tasks','Ажлууд'),link('eventbudget','Event budget','Арга хэмжээний төсөв'),
   link('eventresults','Results','Үр дүн'),link('eventreport','After-event report','Арга хэмжээний тайлан',admin)
  ],'events'),
  app('monthly','monthly','Monthly to-do','Сарын ажлууд',[link('monthly','Monthly tasks','Сарын ажлууд')],'ceo'),
  app('hr','people','HR','Хүний нөөц',[hr,staff,!admin&&hours,link('people','People & org chart','Бүтэц'),
   link('teams','Departments','Хэлтсүүд',admin&&!s.personal),exchange],'hr'),
  ...(admin?[app('salary','payroll','Salary','Цалин',[
   link('payroll','Payroll','Цалин бодох'),link('salaryemployees','Employees','Ажилтнууд'),
   link('attendance','Attendance import','Ирц оруулах'),hours,link('salaryadvances','Advances','Урьдчилгаа'),
   link('salarytax','Tax calculator','Татвар бодох'),link('salaryreports','Reports & exports','Тайлан, экспорт')
  ])]:[]),
  app('finance','spend','Finance','Санхүү',[budget,link('bank','Bank slips','Банкны баримт',admin),link('costs','Cost tracker','Зардлын хяналт',admin),upload,link('spend','Spending & results','Зарцуулалт, үр дүн')],'finance'),
  ...(admin?[
   app('social','social','Social media','Сошиал',[link('social','Social planner','Нийтлэлийн төлөвлөгөө'),link('forms','Survey studio','Судалгаа'),link('feedback','Customer feedback','Хэрэглэгчийн санал')],'social'),
   app('agents','ai','AI agents','AI агентууд',[link('agents','Command center','Удирдлагын төв'),link('computers','Computers','Компьютерууд',!!s.live),link('agentreports','Connect & report','Агент холбоод тайлагнах'),link('reportinbox','Report inbox','Тайлангийн хайрцаг'),link('ai','Local AI reports','Дотоод AI тайлан')])
  ]:[])
 ];
}
const sectionIcons={
  approvals:'reviews',briefing:'overview',backups:'versions',
  projecttasks:'assignments',coursetasks:'assignments',eventtasks:'assignments',events:'calendar',
  coursework:'course',eventwork:'calendar',coursebudget:'budget',eventbudget:'budget',eventresults:'weekly',
  travel:'agreements',coursereport:'reviews',eventreport:'reviews',bank:'spend',costs:'weekly',
  payroll:'payroll',salaryemployees:'people',attendance:'budgetimport',salaryadvances:'monthly',
  salarytax:'budget',salaryreports:'download',agentreports:'link',reportinbox:'list',workspace:'calendar'
};
CEO.suite=({s,t,icon,today,esc:e,lang,night,route,go})=>{
 const apps=catalog(s,t,today),items=apps.flatMap(a=>a.links);
 if(route==='salary')route='payroll';
 if(route==='command')route='home';
 const current=apps.find(a=>a.links.some(x=>x[0]===route))||apps[0];
 if(!items.some(x=>x[0]===route))route=current.links[0][0];
 const name=items.find(x=>x[0]===route)[1],admin=s.user.admin&&!s.manager;
 const menu=route!=='home',labels=t('Apps','Аппууд'),alerts=t('Notifications','Мэдэгдэл');
 const counts={
  approvals:admin?CEO.approvalItems(s,t).length:0,
  budget:s.requests.filter(b=>b.status==='pending').length,
  hr:admin?s.hr.leave.filter(l=>l.status==='pending').length:0,
  timesheets:s.timesheets.sheets.filter(h=>h.status===(admin?'submitted':'returned')&&
    !s.time_requests?.items?.some(r=>r.sheetId===h.id&&r.status==='pending')).length+(admin?s.time_requests?.items?.filter(r=>r.status==='pending').length||0:0),
  monthly:(s.monthly.items||[]).filter(x=>!x.done&&x.period===today.slice(0,7)).length,
  proposals:(s.workflow.proposals||[]).filter(p=>admin&&p.status==='ceo'||p.status==='department'&&p.reviewer===s.user.id).length,
  social:(s.social.posts||[]).filter(p=>p.status==='review').length
 };
 const status=s.live?t('Live','Үндсэн'):s.manager?t('Manager','Менежер'):s.demo?t('Temporary demo','Туршилт'):s.personal?t('Saved locally','Дотоод хадгалалт'):s.surveyOnly?'Survey LAN':s.lan?'Office LAN':t('Protected','Хамгаалалттай');
 const renderLink=([key,label])=>`<button data-route="${key}" ${key===route?'aria-current="page"':''}>${icon(key.endsWith('agent')?'ai':sectionIcons[key]||key)}<span>${e(label)}</span>${counts[key]?'<b>'+counts[key]+'</b>':''}</button>`;
 const agentName=current.agent==='ceo'?'CEO':current.label;
 const frame=!s.manager&&['budget','spend','teams'].includes(route);
 const appButtons=apps.map(a=>`<button data-app="${a.key}" data-route="${a.links[0][0]}" class="su-switch ${a===current?'chosen':''}" ${a===current?'aria-current="'+(menu?'true':'page')+'"':''}>
    <i>${icon(a.ic)}</i><span>${a.label}</span></button>`).join('');
 const html=`<div class="layout su-layout ${menu?'with-menu':'is-command'}" data-app="${current.key}">
  <div class="su-head">
   <header class="topbar">
    <div class="su-current">
     ${menu?`<button class="small ghost" id="mobile" aria-controls="app-menu" aria-expanded="false" aria-label="${t('Menu','Цэс')}">${icon('menu')}</button>`:''}
     <button class="su-brand" data-route="${apps[0].links[0][0]}" aria-label="Oyudent · ${apps[0].label}">${brandMark}<span>${s.manager?'Manager':t('Command','Удирдлага')}</span></button>
     <button id="app-list" aria-label="${labels}" title="${labels}" aria-haspopup="dialog">${icon('overview')}<span>${labels}</span></button>
     ${s.demo?`<span class="su-mode su-demo">${status}</span>`:''}
    </div>
    <div class="actions">
     <button class="small" id="finder" aria-label="${t('Search','Хайх')}" title="Ctrl / ⌘ + K">${icon('search')}<span>${t('Search','Хайх')}</span><kbd>⌘ K</kbd></button>
     ${s.manager?'':`<button class="small ghost" id="notifications" title="${alerts}" aria-label="${alerts}" aria-haspopup="dialog">${icon('bell')}<b hidden></b></button>`}
     <details class="su-account"><summary aria-label="${e(s.user.name)}" title="${e(s.user.name)}"><span class="avatar">${e(initials(s.user.name))}</span></summary>
      <div><strong>${e(s.user.name)}</strong><small>${s.manager?t('Manager','Менежер'):admin?t('Chief executive','Захирал'):e(s.user.dept)}</small>
       <small>${status} · v${e(s.version)}</small>
       ${admin&&s.backupsAvailable&&!s.link?`<button class="small ghost" data-route="backups">${icon('versions')}${t('Backups','Нөөц хуулбар')}</button>`:''}
       ${s.link?'<button id="link-exit" class="small ghost">'+icon('logout')+t('Disconnect from Mac','Mac-аас салгах')+'</button>':''}
       <section><button class="small ghost" aria-label="${t('Refresh','Шинэчлэх')}" title="${t('Refresh','Шинэчлэх')}" id="refresh">${icon('refresh')}</button>
     <button class="small ghost" aria-label="${t('Switch theme','Өнгө солих')}" title="${t('Switch theme','Өнгө солих')}" id="theme">${icon(night?'sun':'moon')}</button>${lang()}</section>
       ${s.personal||s.demo?'':'<button id="logout" class="small ghost">'+icon('logout')+t('Sign out','Гарах')+'</button>'}
      </div></details>
    </div>
   </header>
  </div>
  ${menu?`<button id="shade" tabindex="-1" aria-label="${t('Close menu','Цэс хаах')}"></button>
  <aside class="rail su-dock" id="app-menu">
   <div class="su-side-title">${icon(current.ic)}<strong>${current.label}</strong><button class="ghost small" id="close-menu" aria-label="${t('Close menu','Цэс хаах')}">${icon('close')}</button></div>
   <nav class="su-tabs" aria-label="${current.label}">${current.links.filter(([key])=>key!==current.assistant).map(renderLink).join('')}</nav>
   ${admin&&current.agent?`<button class="su-agent-btn small" data-route="${current.assistant}" data-link-id="${current.agent}" ${route===current.assistant?'aria-current="page"':''}>${icon('ai')}<span>${agentName} ${t('agent','агент')}</span></button>`:''}
  </aside>`:''}
  <div class="work"><main id="content" class="${frame?'frame':'space'+(route==='map'?' mapspace':'')}"></main></div></div>`;
 return {route,name,items,html,bind({modal,close}){
   document.documentElement.dataset.suite=current.key;
   const layout=document.querySelector('.su-layout'),q=x=>layout.querySelector(x);
   const account=q('.su-account');
   const size=window.matchMedia('(max-width: 840px)');
   const narrow=()=>size.matches;
   const onSize=()=>{if(!narrow()&&layout.isConnected)setMenu(false,false)};
   const setMenu=(open,focus=true)=>{
     if(!menu)return;
     size.removeEventListener?.('change',onSize);
     if(open)size.addEventListener?.('change',onSize,{once:true});
     layout.classList.toggle('expanded',open);
     q('.su-head').inert=q('.work').inert=open;
     q('#mobile').setAttribute('aria-expanded',String(open));
     if(focus)(open?q('#close-menu'):q('#mobile')).focus();
   };
   if(menu){
    q('#mobile').onclick=()=>setMenu(true);
    q('#shade').onclick=q('#close-menu').onclick=()=>setMenu(false);
   }
   layout.addEventListener('keydown',ev=>{
    if(ev.key==='Escape'){
     if(layout.classList.contains('expanded'))setMenu(false);
     if(account.open){account.open=false;account.querySelector('summary').focus()}
    }
   });
   layout.addEventListener('click',ev=>{
     if(layout.classList.contains('expanded')&&ev.target.closest('#app-menu [data-route]'))setMenu(false,false);
   });
   const hideAccount=ev=>{if(!account.contains(ev.target))account.open=false};
   layout.addEventListener('pointerdown',hideAccount);
   layout.addEventListener('focusin',hideAccount);
   q('#app-list').onclick=()=>{
    const body=modal(labels,`<section class="su-launcher">
      <label class="su-find">${icon('search')}<input type="search" autocomplete="off" aria-label="${t('Find a function','Үйлдэл хайх')}" placeholder="${t('Search apps and functions…','Апп, үйлдэл хайх…')}"></label>
      <nav class="su-grid-menu" aria-label="${labels}">${appButtons}</nav>
      <div class="su-functions" hidden></div>
     </section>`);
    const grid=body.querySelector('.su-grid-menu'),target=body.querySelector('.su-functions');
    const search=body.querySelector('input');
    function show(app,term=''){
     grid.hidden=!!(app||term);
     target.hidden=!grid.hidden;
     target.replaceChildren();
     if(target.hidden)return;
     const list=app?[app]:apps;
     const entries=list.map(a=>{
      const links=a.links.filter(([key,label])=>!term||[a.label,label,key].join(' ').toLocaleLowerCase().includes(term));
      if(!links.length)return '';
      return `<section data-app="${a.key}">
       <h3>${icon(a.ic)}${e(a.label)}</h3><div>${links.map(renderLink).join('')}</div></section>`;
     }).join('');
     target.innerHTML=`<button class="ghost small" data-back-apps>${icon('left')}${t('All apps','Бүх апп')}</button>${entries||`<p class="muted">${t('No matching functions','Тохирох үйлдэл алга')}</p>`}`;
     target.querySelector('[data-back-apps]').onclick=()=>{
       search.value='';show();(app?grid.querySelector('[data-app="'+app.key+'"]'):search).focus();
     };
     target.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>go(b.dataset.route));
     if(app)target.querySelector('[data-route]')?.focus({preventScroll:true});
    }
    grid.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>show(apps[i]));
    search.oninput=()=>show(null,search.value.trim().toLocaleLowerCase());
    search.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing)target.querySelector('[data-route]')?.click()};
    if(!narrow())search.focus();
   };
 }};
};
for(const key of ['home','monthly','finance','hr','projects','courses','events','social']){
 const agent=['home','monthly'].includes(key)?'ceo':key;
 CEO.pages[key+'agent']=ctx=>CEO.pages.agents({...ctx,fixed:agent,app:key});
}
CEO.pages.workspace=ctx=>{
 const {s,t,today,date,esc:e,icon,root,go}=ctx;
 const admin=s.user.admin,month=today.slice(0,7),year=today.slice(0,4);
 const w=s.workflow,active=w.projects.filter(p=>!p.courseDate&&p.status!=='completed');
 const {calendar}=CEO.courseCalendar(s,'course'),events=CEO.courseCalendar(s,'event').calendar;
 const recent=active.slice().sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
 const allTasks=CEO.assignmentRows(ctx),open=allTasks.filter(x=>!x.done);
 const overdue=open.filter(x=>x.deadline&&x.deadline<today);
 const links=(route,id='')=>`data-open="${route}" data-id="${e(id)}"`;
 const action=(route,id,ic,name,cls='')=>`<button ${links(route,id)} class="${cls}">${icon(ic)}${name}</button>`;
 const person=id=>s.hr.records.find(x=>x.person===id)?.name||s.people.find(x=>x.id===id)?.name;
 const agenda=[
  ...open.filter(x=>x.deadline).map(x=>({title:x.title,hint:[x.group,x.who].filter(Boolean).join(' · '),due:x.deadline,ic:x.ic,route:x.route,id:x.target})),
  ...[...calendar,...events].filter(c=>c.p?c.p.status==='active':c.day>=today&&c.budget.status!=='closed').map(c=>({
    title:c.title,hint:c.isEvent?t('Event','Арга хэмжээ'):t('Course','Сургалт'),due:c.day,ic:c.isEvent?'calendar':'yearplan',route:c.isEvent?(c.p?'eventwork':'events'):(c.p?'coursework':'yearplan'),id:c.p?.id||c.day.slice(0,7)})),
  ...(s.travel?.items||[]).filter(a=>a.reportDue&&!s.recap?.items?.some(r=>r.plan===a.course&&r.status==='ready')).map(a=>({title:a.name,hint:t('Overseas course report due','Гадаад сургалтын тайлангийн хугацаа'),due:a.reportDue,ic:'list',route:'coursereport',id:a.course})),
  ...(s.social.posts||[]).filter(x=>x.status!=='posted').map(x=>({title:x.title,hint:x.channel+' · '+x.time,due:x.date,ic:'social',route:'social',id:x.id}))
 ].sort((a,b)=>a.due.localeCompare(b.due));
 const dateLine=t(new Date(today+'T00:00:00Z').toLocaleDateString('en-GB',{weekday:'long',timeZone:'UTC'})+' · '+date(today,true),date(today,true));
 const advances=admin?s.monthly.items.filter(r=>r.salaryAdvance&&r.period===month):[];
 const newTeam=s.live&&admin&&!s.hr.records.some(p=>p.active&&!p.admin);
 const planned=newTeam?t('Add your employees, then set a fixed mid-month advance for each person.','Ажилтнуудаа нэмж, хүн бүрийн сар бүр авах тогтмол урьдчилгааг тохируулаарай.'):t('Plan your next course or start a project with just a name.','Сургалтаа төлөвлөх эсвэл төслийн нэрээ оруулаад эхлээрэй.');
 const summary=t(`${open.length} open ${open.length===1?'task':'tasks'} · ${overdue.length} overdue · ${active.length} active ${active.length===1?'project':'projects'}`,`Нээлттэй ${open.length} · Хоцорсон ${overdue.length} · Идэвхтэй төсөл ${active.length}`);
 root.innerHTML=`<div class="su-home">
   <section class="su-hero">
    <div class="su-hero-copy"><div>${icon('calendar')}${dateLine}</div>
     <h1>${t('Calendar & progress','Хуанли, явц')}</h1>
     <p>${active.length||allTasks.length?summary:admin?planned:t('Explore your team’s projects and upcoming tasks.','Багийн төсөл, ажлын хуваариа хараарай.')}</p>
     <div class="su-hero-actions">${newTeam?
       action('hr','new','plus',t('Add employee','Ажилтан нэмэх'),'su-light')+action('salaryadvances',month,'payroll',t('Salary advances','Урьдчилгаа цалин')):admin?
       action('projects','new','plus',t('Start project','Төсөл эхлүүлэх'),'su-light')+action('yearplan','new','yearplan',t('Plan course','Сургалт төлөвлөх')):
       action('assignments','all-open','assignments',t('Assignments','Хуваарилалт'),'su-light')+action('timesheets','','timesheets',t('Timesheets','Цагийн бүртгэл'))}
     </div></div>
    <img src="workspace.svg" class="su-illustration" alt="">
   </section>
   ${admin&&!newTeam&&(s.live||advances.length)?`<button class="su-payday" ${links('salaryadvances',month)}>
     ${icon('payroll')}<span><strong>${t('Salary advances','Урьдчилгаа цалин')}</strong>
     <small>${advances.length?t('Recorded this month','Энэ сард олгосон')+' · ₮'+advances.reduce((a,x)=>a+BigInt(x.paid),0n).toLocaleString('en-US'):
       t('Set a fixed amount and payday per employee','Ажилтан бүрийн урьдчилгаа, олгох өдрийг тохируулна')}</small></span>
     <b>${advances.length?advances.filter(x=>x.done).length+' / '+advances.length:t('Set up','Тохируулах')}</b>${icon('arrow')}</button>`:''}
   <div class="su-columns">
    <section class="su-block"><div class="su-line"><h2>${t('Project progress','Төслийн явц')}</h2>
      <button class="ghost small" ${links('projects')}>${t('View projects','Төслүүд')}${icon('arrow')}</button></div>
      ${recent.length?recent.slice(0,5).map(p=>`<button class="su-project" ${links('projects',p.id)}>
       <span><strong>${e(p.title)}</strong><small>${e(person(p.owner)||p.dept)} · ${p.completedSteps||0}/${p.totalSteps||0} ${t('steps','алхам')}${p.due?' · '+date(p.due):''}</small></span>
       <progress max="100" value="${p.progress}"></progress><b>${p.progress}%</b></button>`).join(''):`<div class="su-empty"><i>${icon('portfolio')}</i><div><b>${t('No active projects','Идэвхтэй төсөл алга')}</b><p>${t('Track progress here as your team checks off tasks.','Ажлаа дуусгах бүрд явц энд шинэчлэгдэнэ.')}</p></div></div>`}
    </section>
    <section class="su-block"><div class="su-line"><h2>${t('Next up','Удахгүй')}</h2><button class="ghost small" ${links('assignments','all-open')}>${t('Assignments','Хуваарилалт')}${icon('arrow')}</button></div>
      ${agenda.length?agenda.slice(0,5).map(x=>`<button class="su-event" ${links(x.route,x.id)}>
       <i>${icon(x.ic)}</i><span><strong>${e(x.title)}</strong><small>${e(x.hint)}</small></span><small class="${x.due<today?'bad':''}">${date(x.due)}</small></button>`).join(''):`<div class="su-empty"><i>${icon('calendar')}</i><div><b>${t('No deadlines yet','Хугацаатай ажил алга')}</b><p>${t('Dated tasks, courses and planned posts appear here.','Хугацаатай ажил, сургалт, пост энд харагдана.')}</p></div></div>`}
    </section>
   </div>
   <section class="su-block su-year"></section>
  </div>`;
 const bindLinks=parent=>parent.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>go(b.dataset.open,b.dataset.id));
 bindLinks(root);
 const schedule=root.querySelector('.su-year');
 function showCalendar(y){
   const rows=calendar.filter(c=>c.day.startsWith(y)),stats=CEO.courseSummary(rows,today);
   const progress=stats.total?stats.done+' / '+stats.total+' '+t('steps','алхам')+' · '+stats.percent+'%':t('No steps yet','Алхам нэмээгүй');
   schedule.innerHTML=`<div class="su-line">
     <h2>${t('Course calendar','Сургалтын хуанли')}</h2>
     <div class="actions">
      <button class="small ghost" data-year="-1" aria-label="${t('Previous year','Өмнөх жил')}" ${y==='1000'?'disabled':''}>←</button><b>${y}</b>
      <button class="small ghost" data-year="1" aria-label="${t('Next year','Дараагийн жил')}" ${y==='9999'?'disabled':''}>→</button>
      <button class="ghost small" ${links('yearplan',y)}>${t('Year plan','Жилийн төлөвлөгөө')}${icon('arrow')}</button>
     </div></div>
     <p class="su-year-total">${rows.length} ${t('courses','сургалт')} · ${progress}</p>
     <div>${Array.from({length:12},(_,i)=>{
       const key=y+'-'+String(i+1).padStart(2,'0'),courses=rows.filter(c=>c.day.startsWith(key));
       const m=CEO.courseSummary(courses,today);
       const label=t('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[i],(i+1)+' сар');
       return `<button ${links('yearplan',key)} ${key===month?'aria-current="date"':''}><b>${label}</b><small>${courses.length?courses.length+(m.total?' · '+m.percent+'%':''):'—'}</small>
         <progress aria-label="${label} · ${m.done}/${m.total}" max="100" value="${m.percent}"></progress></button>`;
     }).join('')}</div>`;
   bindLinks(schedule);
   schedule.querySelectorAll('[data-year]').forEach(btn=>btn.onclick=()=>showCalendar(String(+y+Number(btn.dataset.year))));
 }
 showCalendar(year);
};
})();
