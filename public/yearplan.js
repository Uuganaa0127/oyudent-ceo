/* The timetable is a view of real course projects. Tasks and checks live in workflow. */
(()=>{
  'use strict';
  // Home and the annual calendar count the same events and checklist steps.
  CEO.courseCalendar=(s,scope='all')=>{
    const {projects,tasks,proposals}=s.workflow;
    const budgetByProposal=new Map(proposals.map(p=>[p.id,p.budget]));
    const budgets=new Map(s.requests.filter(b=>['course','event'].includes(b.plan.kind)&&(scope==='all'||b.plan.kind===scope)).map(b=>[b.id,b]));
    const calendar=[];
    const grouped=new Map();
    for(const task of tasks){
      if(!task.project)continue;
      if(!grouped.has(task.project))grouped.set(task.project,[]);
      grouped.get(task.project).push(task);
    }
    const linked=new Set();
    for(const p of projects){
      if(!p.courseDate||(scope!=='all'&&Boolean(p.isEvent)!==(scope==='event')))continue;
      const budget=budgets.get(p.courseBudgetId??(p.budget||budgetByProposal.get(p.proposal)));
      if(budget)linked.add(budget.id);
      const all=grouped.get(p.id)||[];
      const pending=all.filter(x=>!x.done).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
      calendar.push({p,budget,isEvent:Boolean(p.isEvent),day:p.courseDate,all,pending,title:p.title});
    }
    for(const b of budgets.values())if(!linked.has(b.id)&&b.status!=='rejected'){
      calendar.push({budget:b,isEvent:b.plan.kind==='event',day:b.plan.date,title:b.plan.title,all:[],pending:[]});
    }
    calendar.sort((a,b)=>a.day.localeCompare(b.day)||a.title.localeCompare(b.title));
    return {calendar,budgets};
  };
  CEO.courseSummary=(list,today)=>{
    const tracked=list.filter(c=>c.p);
    const finished=tracked.filter(c=>c.p.status==='completed').length;
    const done=tracked.reduce((v,c)=>v+c.p.completedSteps,0);
    const total=tracked.reduce((v,c)=>v+c.p.totalSteps,0);
    const late=tracked.reduce((v,c)=>v+c.pending.filter(a=>a.due&&a.due<today).length,0);
    return {finished,done,total,late,percent:total?Math.floor(done*100/total):0};
  };
  function planner(event){
   let selected='',account='';
   return ctx=>{
    const {s,root,id,t,esc:e,today,go,icon,csv,date}=ctx;
    const admin=s.user.admin;
    if(account!==s.user.id){account=s.user.id;selected=''}
    if(/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(id))selected=id;
    if(!selected)selected=today.slice(0,4);
    const people=new Map([...s.people.map(r=>[r.id,r.name]),...s.hr.records.map(r=>[r.person,r.name])]);
    const owner=key=>people.get(key)||(key?t('Assigned employee','Хариуцсан ажилтан'):t('Unassigned','Хуваарилаагүй'));
    const {calendar,budgets}=CEO.courseCalendar(s,event?'event':'course');
    const taskTab=event?'eventtasks':'coursetasks';
    const summary=list=>CEO.courseSummary(list,today);
    const monthLabel=(n,short=false)=>t(new Intl.DateTimeFormat('en',{month:short?'short':'long'}).format(new Date(2024,n-1,1)),n+' сар');
    const metric=(title,value,detail,loud=false)=>`<div><small>${title}</small><strong class="${loud?'bad':''}">${value}</strong><span>${detail}</span></div>`;
    const track=percent=>`<span class="yp-track"><i style="width:${percent}%"></i></span>`;
    const plan=event?t('Plan event','Арга хэмжээ төлөвлөх'):t('Plan course','Сургалт төлөвлөх');
    const label=event?t('Annual event plan','Арга хэмжээний жилийн төлөвлөгөө'):t('Annual course plan','Сургалтын жилийн төлөвлөгөө');
    const due=t('Due date','Дуусах огноо'),assignee=t('Assigned to','Хариуцагч');
    const whole=t('All months','Бүх сар');
    const startBtn=()=>admin?`<button class="primary" data-plan>${icon('plus')}${plan}</button>`:'';
    function row(c){
      const {p,budget,all,day,title,pending}=c;
      const next=pending[0],funds=CEO.courseMoney(s,c);
      const expired=next&&next.due&&next.due<today;
      const open=p?`data-project="${p.id}"`:`data-budget="${budget.id}"`;
      return `<article class="yp-item">
        <div class="yp-date"><b>${Number(day.slice(8))}</b><small>${monthLabel(Number(day.slice(5,7)),true)}</small></div>
        <div class="yp-name"><button class="ghost" ${open}>${e(title)}</button><small>${p?e(owner(p.owner))+' · '+e(p.dept):e(budget.plan.dept)}</small>
          ${p?.venue?`<small>${e(p.venue)}</small>`:''}
          ${admin||budget?`<button class="ghost small yp-budget" data-budget="${p?.id||budget.id}">${icon('budget')}${funds?t('Paid','Төлсөн')+' '+ctx.money(funds.paid)+' / '+ctx.money(funds.cost):t('Add budget','Төсөв нэмэх')}</button>`:''}</div>
        ${p?`<div class="yp-meter"><div class="row"><b>${p.progress}%</b><small>${all.length-pending.length}/${all.length} ${t('tasks','ажил')}</small></div>${track(p.progress)}
          <small>${p.completedSteps} / ${p.totalSteps} ${t('steps','алхам')}</small>
          ${p.status==='completed'?`<small class="good">${t('Completed','Дууссан')}</small>`:''}</div>
        <div class="yp-next">${next?`<small class="${expired?'bad':''}">${expired?t('Overdue','Хоцорсон'):t('Next task','Дараагийн ажил')}${next.due?' · '+date(next.due):''}</small>
             <b>${e(next.title)}</b><small>${e(owner(next.owner))}</small>`:`<small>${p.status==='completed'?t('Completed','Дууссан'):all.length?t('Ready for review','Хянахад бэлэн'):t('No tasks yet','Ажил нэмээгүй')}</small>`}</div>
        <button class="small" data-tasks="${p.id}">${t('To-do list','Хийх ажил')}${icon('arrow')}</button>`:`<p class="muted yp-unlinked">${t('Budget only · no tasks yet','Зөвхөн төсөвтэй · ажил нэмээгүй')}</p>
        ${admin?`<button class="small" data-source="${budget.id}">${t('Start plan','Төлөвлөгөө үүсгэх')}</button>`:''}`}
      </article>`;
    }
    function draw(){
      const year=selected.slice(0,4),annual=calendar.filter(c=>c.day.startsWith(year)),subset=annual.filter(c=>c.day.startsWith(selected));
      const stats=summary(annual),planned=annual.filter(c=>c.p).length;
      root.innerHTML=`<div class="yp stack">
        <div class="row"><h1>${label}</h1><div class="actions"><button data-csv ${subset.length?'':'disabled'}>${icon('download')}CSV</button>${startBtn()}</div></div>
        <section class="panel yp-year">
          <div class="row">
            <div class="actions"><button class="small" data-year="-1" aria-label="${t('Previous year','Өмнөх жил')}" ${+year<=1000?'disabled':''}>←</button>
            <h2>${year}</h2>
            <button class="small" data-year="1" aria-label="${t('Next year','Дараагийн жил')}" ${+year>=9999?'disabled':''}>→</button>
            <button class="ghost small" data-window="${today.slice(0,4)}" ${selected===today.slice(0,4)?'disabled':''}>${t('This year','Энэ жил')}</button></div>
            <button class="small" data-window="${year}" aria-pressed="${selected===year}">${whole}</button>
          </div>
          <div class="yp-metrics">${metric(event?t('Events','Арга хэмжээ'):t('Courses','Сургалт'),annual.length,t('With task plans','Төлөвлөгөөтэй')+' · '+planned)}
            ${metric(t('Completed','Дууссан'),stats.finished+' / '+planned,event?t('Event plans','Арга хэмжээний төлөвлөгөө'):t('Course plans','Сургалтын төлөвлөгөө'))}
            ${metric(t('Task progress','Ажлын явц'),stats.total?stats.percent+'%':'—',stats.done+' / '+stats.total+' '+t('steps','алхам'))}
            ${metric(t('Overdue','Хоцорсон'),stats.late,t('Open tasks past due','Хугацаа хэтэрсэн ажил'),stats.late>0)}</div>
          <div class="yp-grid">${Array.from({length:12},(_,index)=>{
            const period=year+'-'+String(index+1).padStart(2,'0'),group=annual.filter(c=>c.day.startsWith(period)),m=summary(group);
            return `<button data-window="${period}" class="yp-month ${period===today.slice(0,7)?'yp-current':''}" aria-pressed="${selected===period}">
              <span class="row"><b>${monthLabel(index+1,true)}</b><small class="${m.late?'bad':''}">${m.late?'! ':''}${group.length||'—'}</small></span>
              ${track(m.percent)}<small>${m.total?m.done+'/'+m.total+' · '+m.percent+'%':group.length?t('No steps','Алхамгүй'):'—'}</small></button>`;
          }).join('')}</div>
        </section>
        <section class="yp-list panel">
          <div class="row"><h2>${selected===year?whole:monthLabel(Number(selected.slice(5)))} · ${subset.length}</h2>
            <button data-all-tasks class="ghost small">${event?t('All event tasks','Арга хэмжээний бүх ажил'):t('All course tasks','Сургалтын бүх ажил')}${icon('arrow')}</button></div>
          ${subset.map(row).join('')||`<div class="yp-empty">${icon('calendar')}<h3>${event?t('No events planned','Төлөвлөсөн арга хэмжээ алга'):t('No courses planned','Сургалт төлөвлөөгүй')}</h3>
          <p>${admin?t('Choose a date, then assign preparation tasks and track them here.','Огноог сонгож, бэлтгэл ажлуудаа хуваарилан явцыг эндээс хянаарай.'):t('Try another month or year.','Өөр сар эсвэл жил сонгоно уу.')}</p></div>`}
        </section></div>`;
      const create=(budget,fromHome=false)=>{
        const target=selected===year?year+'-01':selected;
        const suggested=fromHome||today.startsWith(selected)?today:target+'-01';
        CEO.startProject(ctx,{course:true,event,due:suggested,budget});
      };
      root.querySelector('.yp').onclick=ev=>{
        const btn=ev.target.closest('button');
        if(!btn)return;
        const d=btn.dataset;
        if(d.year){selected=String(+year+Number(d.year))+selected.slice(4);draw()}
        else if(d.window){selected=d.window;draw()}
        else if('plan' in d)create(null);
        else if(d.source)create(budgets.get(d.source));
        else if('allTasks' in d)go(taskTab,'all');
        else if(d.tasks)go(taskTab,d.tasks);
        else if('project' in d)go(event?'eventwork':'coursework',d.project);
        else if(d.budget)go(event?'eventbudget':'coursebudget',d.budget);
        else if('csv' in d){
          csv((event?'Events-':'Courses-')+selected,[[event?t('Event','Арга хэмжээ'):t('Course','Сургалт'),t('Date','Огноо'),t('Progress %','Явц %'),t('Task','Ажил'),assignee,due,t('Done','Дууссан'),t('Checklist','Жагсаалт')],
            ...subset.flatMap(c=>(c.all.length?c.all:[null]).map(task=>[c.title,c.day,c.p?.progress??'',task?.title||'',task?owner(task.owner):'',task?.due||'',task?.completed||'',
              (task?.checklist||[]).map(r=>(r.done?'✓ ':'□ ')+r.title).join(' / ')]))]);
        }
      };
      if(admin&&id==='new'&&!idHandled){create(null,true);idHandled=true}
    }
    let idHandled=false;
    draw();
  };
  }
  CEO.pages.yearplan=planner(false);
  CEO.pages.events=planner(true);
})();
