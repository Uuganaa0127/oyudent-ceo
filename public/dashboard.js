(()=>{
'use strict';
const sum=(a,f)=>a.reduce((v,x)=>v+f(x),0);
const spent=b=>sum(b.expenses,e=>e.void?0:e.amount);
const planned=b=>sum(b.plan.lines,l=>{
 let product=1n,divisor=1n;
 [l.qty,l.factor,l.price,l.fx].forEach((v,i)=>{const k=i===3?10000:100;product*=BigInt(Math.round(v*k));divisor*=BigInt(k)});
 return Number((product+divisor/2n)/divisor);
});
CEO.plannedAmount=planned;
let period=6;
CEO.pages.overview=ctx=>{
 const {root,s,t,esc:e,money,num,go,icon,today,date}=ctx;
 const ceo=s.user.admin,req=s.requests,pend=req.filter(b=>b.status==='pending'),approved=req.filter(b=>b.approved);
 const total=sum(approved,b=>b.approved),actual=sum(approved,spent);
 const courses=approved.filter(b=>b.status==='closed'&&b.plan.kind==='course');
 const profit=sum(courses,b=>b.result.revenue-spent(b)),rev=sum(courses,b=>b.result.revenue);
 const st=s.strategy,goals=st.goals,week=st.checkins.filter(c=>c.week===st.week&&s.people.some(p=>p.id===c.owner));
 const expected=ceo?s.people.length:1;
 const voices=s.feedback.responses||[],nps=voices.length?Math.round(100*sum(voices,r=>r.score>=9?1:r.score<7?-1:0)/voices.length):null;
 const reviews=(s.executive.items||[]).filter(r=>!r.closed);
 const pct=total?Math.round(100*actual/total):0;
 const label=(key,title)=>`<button class="small ghost" data-to="${key}">${title}${icon('arrow')}</button>`;
 const card=(key,pic,title,number,caption,color)=>`<button class="metric panel" data-to="${key}">
   <span class="actions"><i class="badgeicon ${color}">${icon(pic)}</i>${title}</span><strong>${number}</strong><small>${caption}</small></button>`;
 const goal=(g,n)=>`<div class="target"><div class="row"><b>${e(g.title)}</b><strong>${g.progress}%</strong></div>
 <div class="track"><i style="width:${g.progress}%;background:${n%2?'#7490de':'#0b9581'}"></i></div>
 <div class="row muted"><small>${num(g.current)} / ${num(g.target)} ${e(g.unit)}</small><small>${date(g.due)}</small></div></div>`;
 const empty=(txt,key,cta)=>`<div class="dash-empty"><p>${txt}</p>${label(key,cta)}</div>`;
 const targets={cash:t('Cash','Орлого'),connections:t('Connections','Холбоо'),both:t('Cash + connections','Орлого ба холбоо'),operations:t('Operations','Үйл ажиллагаа')};
 const amountCaption=(b)=>{
  const p=b.plan;
  if(p.kind==='general')return targets[p.goal];
  const gross=p.paid*p.fee;
  return [gross?(100*(gross-planned(b))/gross).toFixed(1)+'% '+t('margin','ашиг'):'',p.targets?p.targets+' '+t('contacts','холбоо'):''].filter(Boolean).join(' · ')||targets[p.goal]
 };
 const attention=(key,pic,title,hint,count,color='jade')=>`<button class="todo" data-to="${key}"><i class="badgeicon ${color}">${icon(pic)}</i><span><b>${title}</b><small>${hint}</small></span><b>${count}</b>${icon('chevron')}</button>`;
 root.innerHTML=`<div class="stack dash">
 <div class="row intro"><div><h1>${ceo?t('Executive overview','Удирдлагын тойм'):e(s.user.dept)}</h1>
 <p class="muted">${s.demo?t('Fictional data · Changes reset when you restart the demo.','Жишээ мэдээлэл · Дахин эхлүүлэхэд өөрчлөлт арилна.'):ceo?t('Company-wide results and decisions waiting for you.','Байгууллагын гүйцэтгэл, шийдвэр хүлээж буй хүсэлт.'):t('Your department’s budgets and company goals.','Танай хэлтсийн төсөв ба байгууллагын зорилго.')}</p></div>
 <div class="actions"><button data-to="${ceo?'yearplan':'coursebudget'}" data-id="${ceo?'new':''}">${icon('course')}${ceo?t('Plan a course','Сургалт төлөвлөх'):t('Course budget','Сургалтын төсөв')}</button>
 <button class="primary" data-to="budget" data-id="new">${icon('plus')}${t('New request','Шинэ хүсэлт')}</button></div></div>
 ${!req.length&&!goals.length?`<div class="panel row starter"><div><h2>${ceo?t('Set up your company','Байгууллагын тохиргоо'):t('Get started','Эхлэх')}</h2><p>${ceo?t('Invite your departments and publish your first company goal.','Хэлтсүүдээ урьж, эхний зорилгоо оруулна уу.'):t('Read the company vision and share this week’s forecast.','Компанийн чиглэлтэй танилцаж, долоо хоногийн төлвөө илгээнэ үү.')}</p></div>
 <div class="actions">${ceo?label('teams',t('Invite staff','Ажилтан урих')):label('weekly',t('Add forecast','Төлөв нэмэх'))}${label('strategy',t('Strategy','Стратеги'))}</div></div>`:''}
 <div class="grid4 metrics">
 ${card('budget','budget',t('Awaiting approval','Хүлээгдэж буй'),money(sum(pend,planned)),pend.length+' '+t('pending requests','хүсэлт'),'gold')}
 ${card('spend','spend',t('Actual spending','Бодит зарцуулалт'),money(actual),total?pct+'% '+t('of','/ ')+ ' '+money(total)+' '+t('approved','баталсан'):t('No approvals yet','Баталсан төсөв алга'),'jade')}
 ${card('course','course',t('Closed course profit','Дууссан сургалтын ашиг'),courses.length?money(profit):'—',courses.length+' '+t('closed','дууссан')+(rev?' · '+(100*profit/rev).toFixed(1)+'% '+t('margin','ашиг'):''),'blue')}
 ${ceo?card('feedback','feedback',t('Net Promoter Score','Зөвлөмжийн оноо'),nps===null?'—':(nps>0?'+':'')+nps,voices.length+' '+t('customer responses','хариулт'),'lilac'):card('weekly','weekly',t('My forecast','Миний төлөв'),week.length?t('Sent','Илгээсэн'):t('Due','Хүлээгдэж байна'),date(st.week),'lilac')}
 </div>
 <div class="dash-pair">
 <div class="panel graph"><div class="row"><h2>${t('Budget vs. spending','Төсөв ба зарцуулалт')}</h2>
 <select class="range" aria-label="Months">${[6,12].map(v=>`<option value="${v}" ${v===period?'selected':''}>${v} ${t('months','сар')}</option>`).join('')}</select></div>
 <div class="legend actions"><span>${t('Approved','Баталсан')}</span><span>${t('Spent','Зарцуулсан')}</span><small>${t('By planned date · MNT','Төлөвлөсөн огноогоор · ₮')}</small></div>
 <div id="bars"></div></div>
 <div class="panel goalsbox"><div class="row"><h2>${t('Company goals','Байгууллагын зорилго')}</h2>${label('strategy',t('View all','Бүгд'))}</div>
 ${goals.length?goals.slice(0,3).map(goal).join(''):empty(t('No company goals yet.','Зорилго алга.'),'strategy',t('Open strategy','Стратеги'))}
 <button data-to="weekly" class="forecast"><span><b>${t('Weekly forecasts','7 хоногийн төлөв')}</b><small>${week.length} / ${expected} ${t('submitted','илгээсэн')}</small></span>
 <span class="ring" style="--value:${Math.round(360*week.length/expected)}deg"><b>${Math.round(100*week.length/expected)}%</b></span></button>
 </div></div>
 <div class="dash-pair">
 <div class="panel queue"><div class="row"><h2>${t('Pending requests','Хүлээгдэж буй хүсэлт')} <span class="chip">${pend.length}</span></h2>${label('budget',t('All requests','Бүгд'))}</div>
 ${pend.length?pend.slice(0,5).map(b=>`<button class="qline" data-to="budget" data-id="${b.id}"><span><b>${e(b.plan.title)}</b><small>${e(b.plan.dept)} · ${date(b.plan.date)}</small></span><span><b>${money(planned(b))}</b><small>${amountCaption(b)}</small></span>${icon('chevron')}</button>`).join(''):empty(t('No requests awaiting a decision.','Хүлээгдэж буй хүсэлт байхгүй.'),'budget',t('Open budget requests','Төсөв харах'))}</div>
 <div class="panel queue"><div class="row"><h2>${t('Follow-up','Хяналт')}</h2></div>
 ${attention('spend','spend',t('Over budget','Төсөв хэтэрсэн'),t('Review actual costs','Зардал шалгах'),approved.filter(b=>spent(b)>b.approved).length,'gold')}
 ${ceo?attention('reviews','reviews',t('Open actions','Нээлттэй ажил'),t('Decisions, reviews and risks','Шийдвэр, үнэлгээ, эрсдэл'),reviews.length,'blue')+attention('feedback','feedback',t('Customer follow-up','Хэрэглэгчийн санал'),t('Unresolved responses','Шийдээгүй санал'),voices.filter(r=>r.status!=='resolved').length,'lilac'):
 attention('strategy','strategy',t('My priorities','Миний ажил'),t('Still open','Дуусаагүй'),st.priorities.filter(p=>!p.done&&p.owner===s.user.id).length)}
 ${attention('weekly','weekly',t('Weekly blockers','Саад бэрхшээл'),t('Reported this week','Энэ долоо хоногт'),week.filter(c=>c.blocker).length)}</div></div>
 </div>`;
 root.querySelectorAll('[data-to]').forEach(el=>el.onclick=()=>go(el.dataset.to,el.dataset.id||''));
 function bars(){
  const area=root.querySelector('#bars'),months=[];
  for(let i=0;i<period;i++){
   const day=new Date(today+'T00:00:00Z');day.setUTCDate(1);day.setUTCMonth(day.getUTCMonth()-period+i+1);
   const key=day.toISOString().slice(0,7),rs=approved.filter(b=>b.plan.date.startsWith(key));
   months.push({key,title:t(day.toLocaleString('en',{month:'short',timeZone:'UTC'}),String(day.getUTCMonth()+1)),a:sum(rs,b=>b.approved),b:sum(rs,spent)});
  }
  const max=Math.max(...months.map(m=>Math.max(m.a,m.b)));
  if(!max){area.innerHTML=empty(t('Approved budgets in this period will appear here.','Баталсан төсвүүд энд харагдана.'),'budget',t('Review budgets','Төсөв харах'));area.querySelector('button').onclick=()=>go('budget');return}
  const step=Math.pow(10,Math.floor(Math.log10(max/4))),top=Math.ceil(max/4/step)*step*4;
  const compact=v=>v>=1e6?num(v/1e6)+'M':v>=1e3?num(v/1e3)+'K':num(v);
  area.innerHTML=`<div class="plot">${[0,1,2,3,4].map(n=>`<div class="guide" style="bottom:${n*25}%"><small>${compact(top*n/4)}</small></div>`).join('')}
   ${months.map((m,i)=>`<button class="barpair" data-i="${i}" aria-label="${m.key} · ${money(m.a)} / ${money(m.b)}"><i style="height:${100*m.a/top}%"></i><i style="height:${100*m.b/top}%"></i><small>${period===12&&i%2===0?'':m.title}</small></button>`).join('')}</div><div class="readout"></div>`;
  function read(i){const m=months[i];area.querySelector('.readout').textContent=m.key+'   ·   '+t('Approved','Баталсан')+' '+money(m.a)+'   ·   '+t('Spent','Зарцуулалт')+' '+money(m.b)}
  area.querySelectorAll('.barpair').forEach(btn=>btn.onfocus=btn.onmouseenter=btn.onclick=()=>read(btn.dataset.i));read(period-1);
 }
 root.querySelector('.range').onchange=ev=>{period=+ev.target.value;bars()};bars()
};
CEO.pages.course=ctx=>results(ctx,false);
CEO.pages.eventresults=ctx=>results(ctx,true);
function results({s,root,t,esc:e,icon,money,num,go,date,csv,today},event){
 const which=event?'event':'course',budgetTab=event?'eventbudget':'coursebudget';
 const admin=s.user.admin;
 const local=admin?CEO.courseCalendar(s,which).calendar.filter(c=>c.p&&!c.budget).map(c=>({...c,v:CEO.courseMoney(s,c)})):[];
 const localRows=local.map(c=>[c.title,c.day,c.p.progress+'%',c.v?.cost??'',c.v?.paid??'',c.v?.received??'',c.v?.actualNet??'']);
 const localHead=[event?t('Event','Арга хэмжээ'):t('Course','Сургалт'),t('Date','Огноо'),t('Progress','Явц'),t('Planned cost','Төсөв'),t('Paid','Төлсөн'),t('Received','Орлого'),t('Net cash','Цэвэр мөнгөн дүн')];
 const localPanel=local.length?`<section class="panel stack cb"><div class="row"><h2>${event?t('Event budgets','Арга хэмжээний төсөв'):t('Course budgets','Сургалтын төсөв')}</h2>
   <button class="small" data-export-local>${icon('download')} CSV</button></div>
   <div class="tablewrap"><table><thead><tr>${localHead.map(h=>'<th>'+h+'</th>').join('')}</tr></thead>
    <tbody>${local.map(c=>`<tr><td><button class="small ghost" data-sheet="${c.p.id}">${e(c.title)}${icon('arrow')}</button></td><td>${date(c.day)}</td>
     <td>${c.p.progress}%</td>${['cost','paid','received','actualNet'].map(k=>`<td>${c.v?money(c.v[k]):'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`:'';
 const statuses={pending:t('Pending','Хүлээгдэж буй'),approved:t('Approved','Баталсан'),closed:t('Closed','Дууссан'),rejected:t('Rejected','Татгалзсан')};
 const data=s.requests.filter(b=>b.plan.kind===which).map(b=>{
   const p=b.plan,r=b.result,income=p.fee*p.paid,planCost=planned(b),profit=income-planCost;
   const links=s.strategy.goals.filter(g=>g.budgets.includes(b.id));
   const surveys=(s.feedback.campaigns||[]).filter(c=>c.budget_id===b.id).map(c=>c.id);
   const responses=(s.feedback.responses||[]).filter(v=>surveys.includes(v.campaign_id));
   const nps=responses.length?Math.round(100*sum(responses,v=>v.score>=9?1:v.score<=6?-1:0)/responses.length):null;
   const assignments=(s.payroll.entries||[]).filter(x=>x.status==='final').flatMap(x=>x.allocations.filter(a=>a.budgetId===b.id));
   const hours=sum(assignments,x=>x.hours),allocated=sum(assignments,x=>x.cost);
   return {b,p,r,links,income,planCost,profit,att:p.paid+p.free,actual:spent(b),net:r?r.revenue-spent(b):null,
      participants:r?r.paid+r.free:null,score:nps===null?'—':(nps>0?'+':'')+nps,answers:responses.length,hours,allocated};
 }).sort((a,b)=>b.p.date.localeCompare(a.p.date));
 const margin=(profit,revenue)=>revenue?(profit*100/revenue).toFixed(1)+'%':'—';
 const metric=(name,value,hint)=>`<div class="kpi"><small>${name}</small><strong>${value}</strong><small>${hint}</small></div>`;
 const cards=(rows)=>{
  const complete=rows.filter(x=>x.r),profit=sum(complete,x=>x.net),revenue=sum(complete,x=>x.r.revenue);
  return metric(t('Cash profit','Мөнгөн ашиг'),complete.length?money(profit):'—',complete.length+' '+t('closed','дууссан'))+
  metric(t('Actual margin','Ашгийн хувь'),margin(profit,revenue),money(revenue)+' '+t('revenue','орлого'))+
  metric(t('Attendees','Оролцогчид'),num(sum(complete,x=>x.participants)),num(sum(complete,x=>x.att))+' '+t('expected','төлөвлөсөн'))+
  metric(t('New contacts','Шинэ холбоо'),num(sum(complete,x=>x.r.contacts)),num(sum(complete,x=>x.p.targets))+' '+t('target','зорилт'));
 };
 const row=(k,x,y)=>`<tr><th>${k}</th><td>${x}</td><td>${y??'—'}</td></tr>`;
 const build=({b,p,r,links,income,planCost,profit,att,actual,net,participants,score,answers,hours,allocated})=>{
  const finished=!!r, started=b.status==='approved'||finished;
  const result=finished?net:profit;
  return `<details class="panel performance"><summary><span><b>${e(p.title)}</b><small>${e(p.dept)} · ${date(p.date)} · ${statuses[b.status]}</small></span>
   <span><b class="${result<0?'bad':'good'}">${money(result)}</b><small>${finished?t('Actual profit','Бодит ашиг'):t('Planned profit','Төлөвлөсөн ашиг')}</small></span>
   <span><b>${margin(result,finished?r.revenue:income)}</b><small>${t('Margin','Ашгийн хувь')}</small></span>
   <span><b>${num(finished?participants:att)}</b><small>${t('Attendees','Оролцогчид')}</small></span>
   <span><b>${num(finished?r.contacts:p.targets)}</b><small>${finished?t('Contacts','Холбоо'):t('Target contacts','Зорилтот холбоо')}</small></span>
   ${admin?`<span><b>${score}</b><small>NPS · ${answers}</small></span>`:''}${icon('chevron')}</summary>
   <div class="stack">
   <div class="grid2"><div class="tablewrap"><table><thead><tr><th>MNT</th><th>${t('Plan','Төлөвлөгөө')}</th><th>${t('Actual','Гүйцэтгэл')}</th></tr></thead><tbody>
   ${row(t('Paid seats','Төлбөртэй'),num(p.paid),finished?num(r.paid):null)}
   ${row(t('Free seats','Үнэгүй'),num(p.free),finished?num(r.free):null)}
   ${row(t('Revenue','Орлого'),money(income),finished?money(r.revenue):null)}
   ${row(t('Cost','Зардал'),money(planCost),started?money(actual):null)}
   ${row(t('Profit','Ашиг'),money(profit),finished?money(net):null)}
   ${row(t('Margin','Ашгийн хувь'),margin(profit,income),finished?margin(net,r.revenue):null)}
   ${row(t('Contacts','Холбоо'),num(p.targets),finished?num(r.contacts):null)}
   </tbody></table></div><div class="stack">
   <div><h3>${t('Expected benefit','Хүлээгдэж буй үр ашиг')}</h3><p>${e(p.benefit||p.purpose)}</p></div>
   <p>${t('Fee','Төлбөр')} ${money(p.fee)} · ${t('Break-even seats','Зардал нөхөх суудал')} ${p.fee?Math.ceil(planCost/p.fee):'—'}<br>${t('Approved','Баталсан')} ${started?money(b.approved):'—'}</p>
   ${links.length?'<p><b>'+t('Goals','Зорилго')+'</b><br>'+links.map(g=>e(g.title)+' · '+g.progress+'%').join('<br>')+'</p>':''}
   ${finished?'<div><h3>'+t('Outcome','Үр дүн')+'</h3><p>'+e(r.notes)+'</p></div>':''}
   ${hours?`<div class="privacy">${icon('lock')}<p>${t('Allocated from locked payslips','Баталсан цалингаас хуваарилсан')} · ${num(hours)} ${t('hours','цаг')} · ${money(allocated)}. ${t('Shown separately. Only expense entries reduce cash profit.','Зөвхөн бүртгэсэн зардлыг ашгаас хасна.')}</p></div>`:''}</div></div>
   <div class="actions"><button data-budget="${b.id}" class="primary">${t('Open budget','Төсөв харах')}${icon('arrow')}</button>
   ${admin?`<button data-makeform="${b.id}">${icon('forms')}${t('Create survey','Судалгаа үүсгэх')}</button>`:''}
   ${admin&&surveysAvailable(b.id)?`<button data-campaign="${b.id}">${t('View feedback','Санал харах')}</button>`:''}</div></div></details>`;
 };
 function surveysAvailable(id){return s.feedback.campaigns.some(c=>c.budget_id===id)}
 root.innerHTML=`<div class="stack"><div class="row"><h1>${event?t('Event results','Арга хэмжээний үр дүн'):t('Course results','Сургалтын үр дүн')}</h1><div class="actions"><button class="primary" id="plan">${icon('plus')}${admin?(event?t('Plan an event','Арга хэмжээ төлөвлөх'):t('Plan a course','Сургалт төлөвлөх')):t('Budget','Төсөв')}</button></div></div>
 ${localPanel}
 <div class="row" ${data.length?'':'hidden'}><h2>${t('Budget requests','Төсвийн хүсэлт')}</h2><button id="coursecsv">${icon('download')}CSV</button></div>
 <div class="grid4" ${data.length?'':'hidden'}>${cards(data)}</div>
 <div class="row" ${data.length?'':'hidden'}><p class="muted">${t('Totals cover closed records only. Expand a row to compare the plan with results.','Нийт дүнд дууссан арга хэмжээг оруулна. Дэлгэрэнгүйг дарж үзнэ үү.')}</p>
 <select aria-label="Status" class="range"><option value="">${t('All statuses','Бүх төлөв')}</option>${Object.entries(statuses).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></div>
 <div id="course-list" class="stack" ${!data.length&&local.length?'hidden':''}></div></div>`;
 root.querySelectorAll('[data-sheet]').forEach(b=>b.onclick=()=>go(budgetTab,b.dataset.sheet));
 if(local.length)root.querySelector('[data-export-local]').onclick=()=>csv((event?'Event-results-':'Course-results-')+today,[localHead,...localRows]);
 let shown=data;
 const redraw=()=>{
    const box=root.querySelector('#course-list');box.innerHTML=shown.map(build).join('')||`<p class="panel muted">${t('No matching courses or events.','Сургалт, арга хэмжээ байхгүй.')}</p>`;
    box.querySelectorAll('[data-budget]').forEach(b=>b.onclick=()=>go(budgetTab,b.dataset.budget));
    box.querySelectorAll('[data-makeform]').forEach(b=>b.onclick=()=>go('forms',b.dataset.makeform));
    box.querySelectorAll('[data-campaign]').forEach(b=>b.onclick=()=>{CEO.feedbackBudget=b.dataset.campaign;go('feedback')});
 };
 root.querySelector('#plan').onclick=()=>admin?go(event?'events':'yearplan','new'):go(budgetTab);
 root.querySelector('select').onchange=ev=>{shown=data.filter(x=>!ev.target.value||x.b.status===ev.target.value);redraw()};
 root.querySelector('#coursecsv').onclick=()=>csv((event?'Oyudent-Events-':'Oyudent-Courses-')+today,[['Title','Department','Date','Status','Planned seats','Fee MNT','Planned revenue','Planned cost','Planned profit','Approved','Spent','Actual attendees','Actual revenue','Actual profit','Contact target','Actual contacts',...(admin?['NPS','Responses']:[])],
 ...shown.map(x=>[x.p.title,x.p.dept,x.p.date,x.b.status,x.att,x.p.fee,x.income,x.planCost,x.profit,x.b.approved,x.actual,x.participants,x.r?.revenue,x.net,x.p.targets,x.r?.contacts,...(admin?[x.score,x.answers]:[])])]);redraw();
};
})();
