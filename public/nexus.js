/* Command map. Business records and personal map edits have separate lifecycles. */
(()=>{
'use strict';
const colors=['#58e3cf','#a694ff','#ffc477','#57bcff','#f094c7','#9bdc86'];
const clamp=(a,x,b)=>Math.min(b,Math.max(a,x));
let view={};
let stop=()=>{};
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
 if(view.user!==s.user.id)view={user:s.user.id,focus:'root',page:0,zoom:1,dx:0,dy:0,list:matchMedia('(max-width:680px)').matches};
 const pending=s.requests.filter(b=>b.status==='pending');
 const approvals=w.proposals.filter(p=>(admin&&p.status==='ceo')||(p.status==='department'&&p.reviewer===s.user.id));
 const projects=w.projects.filter(p=>p.status!=='completed'),due=w.tasks.filter(t=>!t.done).sort((a,b)=>a.due.localeCompare(b.due));
 const overdue=due.filter(t=>t.due<today),reported=st.checkins.filter(c=>c.week===st.week&&s.people.some(p=>p.id===c.owner));
 const openForms=forms.filter(f=>f.status==='open'),responses=sum(forms,f=>f.count);
 const unhandled=feedback.filter(f=>f.status!=='resolved'),review=(s.executive.items||[]).filter(r=>!r.closed);
 const planned=s.requests.filter(b=>b.plan.kind!=='general'&&b.status!=='closed'&&b.status!=='rejected');
 const locked=(s.payroll.entries||[]).filter(x=>x.period===today.slice(0,7)&&x.status==='final');
 const done=st.goals.filter(g=>g.progress===100).length;
 const records={},children={root:[]};
 const add=(parent,key,name,hint,ic,page='',ref='',extra={})=>{
  const item=records[key]={key,parent,name,hint,ic,page,ref,color:records[parent]?.color||colors[0],...extra};
  (children[parent]??=[]).push(item);children[key]=[];return item;
 };
 const group=(key,name,hint,ic,i,page)=>add('root',key,name,hint,ic,page,'',{color:colors[i],branch:true});
 group('strategy',t('Strategy','Стратеги'),st.goals.length+' '+t(st.goals.length===1?'goal':'goals','зорилго')+' · '+done+' '+t('met','биелсэн'),'strategy',0,'strategy');
 group('delivery',t('Projects','Төслүүд'),projects.length+' '+t('active','идэвхтэй')+' · '+due.length+' '+t(due.length===1?'task':'tasks','ажил'),'projects',1,'projects');
 group('finance',t('Finance','Санхүү'),pending.length+' '+t(pending.length===1?'pending budget':'pending budgets','төсөв хүлээгдэж байна'),'spend',2,'budget');
 group('planning',t('Proposals','Төслийн санал'),w.proposals.filter(r=>['department','ceo'].includes(r.status)).length+' '+t('in review','хянаж байна'),'proposals',3,'proposals');
 group('team',t('People','Баг'),s.people.length+' '+t(s.people.length===1?'person':'people','хүн')+' · '+new Set(s.people.map(r=>r.dept)).size+' '+t(new Set(s.people.map(r=>r.dept)).size===1?'team':'teams','баг'),'people',4,'people');
 group('customers',admin?t('Surveys','Судалгаа'):t('Courses','Сургалт'),admin?openForms.length+' '+t('open','нээлттэй')+' · '+responses+' '+t(responses===1?'response':'responses','хариулт'):planned.length+' '+t('planned','төлөвлөсөн'),'forms',5,admin?'forms':'course');
 const leaf=(p,k,l,h,ic,pg,ref)=>add(p,'@'+k,l,h,ic,pg||ic,ref||'');
 leaf('strategy','goals',t('Goals & priorities','Зорилго, ажил'),st.priorities.filter(p=>!p.done).length+' '+t('open priorities','нээлттэй ажил'),'strategy');
 leaf('strategy','weekly',t('Weekly forecasts','7 хоногийн төлөв'),reported.length+'/'+(admin?s.people.length:1)+' '+t('submitted','илгээсэн'),'weekly');
 if(admin)leaf('strategy','risks',t('Decisions & risks','Шийдвэр ба эрсдэл'),review.length+' '+t('open actions','ажил'),'reviews');
 for(const g of st.goals)leaf('strategy',g.id,g.title,g.progress+'% · '+date(g.due),'strategy',null,g.id);
 leaf('finance','budgets',t('All budgets','Бүх төсөв'),s.requests.length+' '+t(s.requests.length===1?'request':'requests','хүсэлт'),'budget');
 leaf('finance','importBudget',t('Upload budget','Төсөв оруулах'),'XLSX · CSV','budgetimport');
 leaf('finance','spend',t('Spending','Зарцуулалт'),money(sum(s.requests,r=>sum(r.expenses,x=>x.void?0:x.amount))),'spend');
 leaf('finance','classes',t('Course results','Сургалтын үр дүн'),planned.length+' '+t('planned','төлөвлөсөн'),'course');
 if(admin)leaf('finance','pay',t('Payroll','Цалин'),locked.length+' '+t('locked this month','энэ сард баталсан'),'payroll');
 for(const r of pending)leaf('finance',r.id,r.plan.title,r.plan.dept+' · '+date(r.plan.date),'budget',null,r.id);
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
 leaf('team','org',t('Org chart','Бүтэц'),s.people.length+' '+t(s.people.length===1?'person':'people','хүн'),'people');
 if(admin)leaf('team','invites',t('Departments','Хэлтсүүд'),t('Manage access','Эрх удирдах'),'teams');
 for(const person of s.people)leaf('team',person.id,person.name,person.dept,'people',null,person.id);
 if(admin){
   leaf('customers','newSurvey',t('Create survey','Судалгаа үүсгэх'),t('Generate questions','Асуулт үүсгэх'),'plus','forms','new');
   leaf('customers','results',t('All surveys','Бүх судалгаа'),forms.length+' '+t(forms.length===1?'survey':'surveys','судалгаа'),'forms');
   leaf('customers','fb',t('Customer feedback','Хэрэглэгчийн санал'),unhandled.length+' '+t('unresolved','шийдээгүй'),'feedback');
   for(const f of forms)leaf('customers',f.id,f.title,f.count+' '+t(f.count===1?'response':'responses','хариулт'),'forms',null,f.id);
 }else{
   leaf('customers','allclasses',t('Courses & events','Сургалт, арга хэмжээ'),t('Compare outcomes','Үр дүн харьцуулах'),'course');
   for(const b of planned)leaf('customers',b.id,b.plan.title,date(b.plan.date),'course','budget',b.id);
 }
 for(const note of m.notes){
   add(note.parent,note.id,note.title,note.done?t('Completed','Дууссан'):note.detail||t('Personal note','Хувийн тэмдэглэл'),note.done?'check':'reviews','','',{note,branch:true});
 }
 for(const key in children)if(key!=='root')children[key].sort((a,b)=>Number(!!b.note)-Number(!!a.note));
 if(id&&records[id]?.branch)view.focus=id;
 if(!records[view.focus])view.focus='root';
 const jump=(key,keep=false)=>{
   Object.assign(view,{focus:key,page:0,zoom:1,dx:0,dy:0});
   render();if(!keep)root.querySelector('.nm-title')?.focus({preventScroll:true});
 };
 const buttons=(key,ref,txt,ic=key,css='')=>`<button class="${css}" data-go="${key}" data-id="${e(ref)}">${icon(ic)}${e(txt)}</button>`;
 const crumbs=()=>{
    const path=[];let k=view.focus;
    while(records[k]){path.unshift(records[k]);k=records[k].parent}
    return '<button data-focus="root">'+icon('map')+t('Company','Компани')+'</button>'+path.map(r=>icon('chevron')+'<button data-focus="'+r.key+'">'+e(r.name)+'</button>').join('');
 };
 const focus=()=>records[view.focus];
 const edit=(note=null)=>{
   const roots=children.root.map(r=>`<option value="${r.key}">${e(r.name)}</option>`).join('');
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
   const options=Object.values(records).filter(r=>r.branch);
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
    panel(t('Next deadlines','Ойрын хугацаа'),'projects',[
      ...due.map(a=>({d:a.due,line:row(a.project?'projects':'meetings',a.project||a.meeting,a.title,date(a.due),a.due<today?'#fa827f':colors[1])})),
      ...st.priorities.filter(p=>!p.done).map(p=>({d:p.due,line:row('strategy',p.goal,p.title,date(p.due),colors[0])}))
    ].sort((a,b)=>a.d.localeCompare(b.d)).map(a=>a.line),t('No open tasks.','Дуусаагүй ажил алга.'))+
    panel(t('Weekly pulse','Долоо хоногийн тойм'),'weekly',[
     row('weekly','',t('Team forecasts','Багийн төлөв'),reported.length+' / '+(admin?s.people.length:1)+' '+t('submitted','илгээсэн'),colors[0]),
     ...(admin?[row('forms','',t('Survey responses','Судалгааны хариу'),responses+' '+t('total','нийт')+' · '+openForms.length+' '+t(openForms.length===1?'open survey':'open surveys','судалгаа нээлттэй'),colors[5]),
     row('ai','',t('Local AI briefing','Дотоод AI тайлан'),t('Review company totals','Нийт дүнг шинжлэх'),colors[3])]:[
       row('meetings','',t('Meeting notes','Хурлын тэмдэглэл'),w.meetings.length+' '+t('records','бүртгэл'),colors[3])])])+'</div>';
 }
 let cleanup=()=>{};
 function render(){
  cleanup();
  const current=focus(),note=current?.note;
  const nodes=children[view.focus],count=nodes.length;
  const pages=Math.max(1,Math.ceil(count/6));view.page=clamp(0,view.page,pages-1);
  const visible=view.list?nodes:nodes.slice(view.page*6,view.page*6+6);
  const card=(r,i)=>`<button class="nm-card" data-node="${r.key}" style="--tint:${r.color}" title="${e(r.name)} · ${e(r.hint)}">
    <i>${icon(r.ic)}</i><span><b>${e(r.name)}</b><small>${e(r.hint)}</small></span>${icon(r.branch?'chevron':'arrow')}</button>`;
  const branchLinks=m.links.filter(p=>p.includes(view.focus)).map(p=>records[p.find(x=>x!==view.focus)]);
  const tool=(key,ic,name)=>`<button data-cmd="${key}" title="${name}" aria-label="${name}">${icon(ic)}</button>`;
  const controls=[tool('out','minus',t('Zoom out','Жижигрүүлэх')),'<small id="nm-zoom"></small>',tool('in','plus',t('Zoom in','Томруулах')),tool('fit','fit',t('Fit view','Багтаах')),tool('reset','refresh',t('Reset positions','Байрлал сэргээх'))].join('');
  root.innerHTML=`<div class="stack nm-shell"><div class="row nm-intro"><div><div class="eyebrow">OYUDENT &nbsp; / &nbsp; ${admin?t('EXECUTIVE WORKSPACE','ЗАХИРЛЫН САМБАР'):e(s.user.dept)}</div>
    <h1 class="nm-title" tabindex="-1">${t('Command map','Удирдлагын зураглал')}</h1></div><div class="actions">
    ${buttons('proposals','new',t('New proposal','Шинэ санал'),'proposals')}
    ${admin?buttons('forms','new',t('Create survey','Судалгаа үүсгэх'),'plus','primary'):buttons('budget','new',t('New budget','Шинэ төсөв'),'plus','primary')}</div></div>
    <section class="nm-console"><div class="nm-bar"><div class="nm-path">${crumbs()}</div>
    <div class="nm-controls">${tool('link','link',t('Connect branches','Салбар холбох'))}<button data-cmd="add">${icon('plus')}${t('Topic','Сэдэв')}</button>
     ${tool('list',view.list?'map':'list',view.list?t('Map view','Зураглал'):t('List view','Жагсаалт'))}</div></div>
    ${current?`<div class="nm-current"><div><b>${e(current.name)}</b><p>${e(current.hint)}${note&&note.done&&note.detail?' · '+e(note.detail):''}</p></div>
    <div class="actions">${current.page?buttons(current.page,'',t('Open','Нээх'),'arrow','small'):''}
     ${note?`<button data-cmd="edit">${t('Edit','Засах')}</button><button data-cmd="toggle">${note.done?t('Reopen','Нээх'):t('Complete','Дуусгах')}</button>
       ${!count?tool('remove','close',t('Delete topic','Устгах')):''}`:''}
    </div></div>`:''}
    ${branchLinks.length?`<div class="nm-pairs">${branchLinks.map(r=>`<button data-focus="${r.key}">${icon('link')}${e(r.name)}</button>`).join('')}</div>`:''}
    ${view.list?`<div class="nm-list">${visible.map(card).join('')||`<button data-cmd="add">${t('Add subtopic','Дэд сэдэв нэмэх')}</button>`}</div>`:
    `<div class="nm-window"><div class="nm-board"><div class="nm-orbit"></div><div class="nm-orbit wideorbit"></div>
      <svg class="nm-lines" viewBox="0 0 1000 450" aria-hidden="true"></svg>
      <button class="nm-center" data-cmd="core" style="--tint:${current?.color||colors[0]}">${dial()}<span>${icon(current?'left':'map')}<b>${current?t('Back','Буцах'):'OYUDENT'}</b><small>${current?t('Parent topic','Дээд түвшин'):t('Overview','Тойм')}</small></span></button>
      ${visible.map(card).join('')}</div>
      ${!visible.length?`<button class="nm-first" data-cmd="add">${icon('plus')}${t('Add a subtopic','Дэд сэдэв нэмэх')}</button>`:''}
     </div>`}
    <div class="nm-foot"><small><i></i>${s.demo?t('Demo · Fictional data','Туршилт · Жишээ өгөгдөл'):t('Local workspace','Дотоод систем')}</small>
     ${!view.list&&pages>1?`<div class="nm-controls">${tool('prev','left',t('Previous','Өмнөх'))}<small>${view.page+1}/${pages}</small>${tool('next','arrow',t('Next','Дараах'))}</div>`:''}
     <small class="nm-tip">${view.list?t('Select a topic to explore','Сэдвээ сонгоно уу'):t('Select to explore · Drag to arrange · Scroll to zoom','Сонгож нээнэ · Чирж байрлуулна · Гүйлгэж томруулна')}</small>
     ${view.list?'':'<div class="nm-controls">'+controls+'</div>'}</div>
    </section>${queue()}</div>`;
  const find=sel=>root.querySelector(sel);
  ongo();
  root.querySelectorAll('[data-focus]').forEach(b=>b.onclick=()=>jump(b.dataset.focus));
  let moved=false;
  root.querySelectorAll('[data-node]').forEach(b=>b.onclick=ev=>{
    if(moved&&ev.detail){moved=false;return}
    const r=records[b.dataset.node];if(r.branch)jump(r.key);else go(r.page,r.ref);
  });
  const surface=find('.nm-window'),board=find('.nm-board'),svg=find('.nm-lines');
  let zoom,fit,drag;
  const layout={};
  for(const [i,r] of visible.entries())layout[r.key]=m.layout[r.key]||points[posByCount[visible.length]?.[i]??0];
  function transform(){
    if(!surface)return;
    fit=Math.min(surface.clientWidth/1000,surface.clientHeight/450);
    zoom=fit*view.zoom;
    board.style.transform=`translate(${(surface.clientWidth-1000*zoom)/2+view.dx}px,${(surface.clientHeight-450*zoom)/2+view.dy}px) scale(${zoom})`;
    find('#nm-zoom').textContent=Math.round(view.zoom*100)+'%';
  }
  function lines(){
    let output='';
    for(const node of board.querySelectorAll('[data-node]')){
      const k=node.dataset.node,[x,y]=layout[k],color=records[k].color;
      node.style.left=x+'px';node.style.top=y+'px';
      const toX=x+(x>500?-127:127);
      const d=`M500 225 C ${500+(toX-500)*.6} 225 ${toX+(500-toX)*.5} ${y} ${toX} ${y}`;
      output+=`<g style="color:${color}"><path class="nm-halo" d="${d}"/><path d="${d}"/><path class="nm-flow" d="${d}" style="animation-delay:-${y%5}s"/><circle cx="${toX}" cy="${y}" r="4"/></g>`;
    }
    for(const [a,b] of m.links){
       if(!layout[a]||!layout[b])continue;
       const [x1,y1]=layout[a],[x2,y2]=layout[b];
       output+=`<path class="nm-cross" d="M${x1} ${y1} Q500 ${y1<225?0:450} ${x2} ${y2}"/>`;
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
    transform();lines();
    surface.addEventListener('wheel',ev=>{
      if(ev.ctrlKey||ev.metaKey)return;
      ev.preventDefault();scale(ev.deltaY>0?.91:1.1);
    },{passive:false});
    surface.onpointerdown=ev=>{
     moved=false;
     if(ev.button!==0||ev.target.closest('.nm-center,.nm-first'))return;
     const node=ev.target.closest('[data-node]'),k=node?.dataset.node;
     if(node&&!records[k].branch)return;
     drag={x:ev.clientX,y:ev.clientY,k,base:k?layout[k]:[view.dx,view.dy],node};
    };
    surface.onpointermove=ev=>{
      if(!drag)return;
      const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
      if(!moved&&Math.abs(dx)+Math.abs(dy)<5)return;
      if(!moved)surface.setPointerCapture(ev.pointerId);moved=true;
      const [x,y]=drag.base;
      if(drag.k){layout[drag.k]=[Math.round(clamp(132,x+dx/zoom,868)),Math.round(clamp(60,y+dy/zoom,390))];lines()}
      else{view.dx=clamp(-500*zoom,x+dx,500*zoom);view.dy=clamp(-225*zoom,y+dy,225*zoom);transform()}
    };
    surface.onpointercancel=()=>{drag=null;moved=false};
    surface.onpointerup=async()=>{
      const k=drag?.k;drag=null;if(!k||!moved)return;
      const [x,y]=layout[k];
      try{const result=await api({action:'mindmap.move',id:k,rev:m.rev,x,y});m.layout[k]=[x,y];m.rev=result.rev}
      catch(err){toast(err.message);await ctx.refresh()}
    };
  }
  root.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=async()=>{
    const cmd=b.dataset.cmd;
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
};
})();
