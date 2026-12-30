/* Pending decisions come straight from the current owner's authorized view. */
(()=>{
 'use strict';
 const kinds=t=>({
  budget:t('Budget','Төсөв'),proposal:t('Proposal','Санал'),leave:t('Leave','Чөлөө'),
  sheet:t('Timesheet','Цагийн бүртгэл'),change:t('Time correction','Цагийн засвар'),social:t('Social post','Сошиал пост')
 });
 const leaveName=(t,key)=>({
  annual:t('Annual leave','Ээлжийн амралт'),personal:t('Personal leave','Хувийн чөлөө'),
  sick:t('Sick leave','Өвчний чөлөө'),unpaid:t('Unpaid leave','Цалингүй чөлөө'),other:t('Other leave','Бусад чөлөө')
 })[key]||key;
 const routeMap={budget:'budget',proposal:'proposals',leave:'hr',sheet:'timesheets',change:'timesheets',social:'social'};
 const join=(...parts)=>parts.filter(Boolean).join(' · ');
 const people=s=>new Map([...(s.people||[]).map(p=>[p.id,p.name]),...(s.hr?.records||[]).filter(r=>r.active).map(r=>[r.person,r.name])]);
 const permitted=s=>!!s?.user?.admin&&!s.manager;
 // Keep long captions, employee notes and source records out of Command previews.
 CEO.approvalItems=(s,t=en=>en)=>{
  if(!permitted(s))return [];
  const result=[],labels=kinds(t),names=people(s);
  const add=(kind,item,title,detail,date,due='',target=item.id)=>{
   const route=routeMap[kind];
   result.push({key:kind+':'+item.id,kind,id:item.id,category:labels[kind],title,detail,date:date||'',due:due||'',route,target,ic:route});
  };
  const corrections=new Set();
  for(const r of s.time_requests?.items||[]){
   if(r.status!=='pending'||corrections.has(r.sheetId))continue;
   corrections.add(r.sheetId);
   add('change',r,r.name,join(r.period,r.dept),r.submitted,'',r.sheetId);
  }
  for(const r of s.timesheets?.sheets||[])if(r.status==='submitted'&&!corrections.has(r.id)){
   add('sheet',r,r.name,join(r.period,r.dept),r.updated);
  }
  for(const r of s.requests||[])if(r.status==='pending'){
   add('budget',r,r.plan.title,join(r.plan.dept,r.by),r.created,r.plan.date);
  }
  for(const p of s.workflow?.proposals||[])if(p.status==='ceo'||(p.status==='department'&&p.reviewer===s.user.id&&p.author!==s.user.id)){
   add('proposal',p,p.title,join(p.dept,names.get(p.author)),p.updated||p.created,p.due);
  }
  for(const r of s.hr?.leave||[])if(r.status==='pending'){
   add('leave',r,r.name,join(leaveName(t,r.kind),r.dept),r.created,r.start,'leave');
  }
  for(const p of s.social?.posts||[])if(p.status==='review'){
   add('social',p,p.title,join(p.brand,p.channel),p.updated||p.created,p.date);
  }
  return result.sort((a,b)=>a.date.localeCompare(b.date)||a.key.localeCompare(b.key));
 };

 let prefs;
 CEO.pages.approvals=ctx=>{
  const {s,id,root,esc:e,icon,num,money,t,date,today,go,api,refresh,modal,close,toast}=ctx;
  if(!permitted(s)){
   prefs=null;
   root.textContent=t('Only the owner can review requests here.','Хүсэлтийг зөвхөн эзэмшигч хянана.');
   return;
  }
  const rows=CEO.approvalItems(s,t),labels=kinds(t),names=people(s);
  const account=s.user.id;
  if(!prefs||prefs.account!==account||id)prefs={account,kind:'',key:id||'',search:'',sort:'oldest'};
  const f=prefs;
  const count=kind=>rows.filter(r=>!kind||kind===r.kind).length;
  if(!count(f.kind))f.kind='';
  const available=['',...Object.keys(labels).filter(count)];
  const heading=t('Approval inbox','Шийдвэрлэх хүсэлт');
  const category=k=>labels[k]||t('All','Бүгд');
  const complete=t('No requests awaiting your decision','Таны шийдвэрийг хүлээж буй хүсэлт алга');
  const pending=t('Awaiting your decision','Таны шийдвэрийг хүлээж байна');
  const showDate=v=>v?date(v,true):'—';
  const who=person=>names.get(person)||t('Unavailable','Мэдээлэл алга');
  const allSources={budget:s.requests,proposal:s.workflow?.proposals,change:s.time_requests?.items,
    sheet:s.timesheets?.sheets,leave:s.hr?.leave,social:s.social?.posts};
  const source=row=>allSources[row.kind].find(item=>item.id===row.id);
  const q=key=>root.querySelector(key);
  const sourceTitles={budget:t('Open budget','Төсөв нээх'),leave:t('Leave register','Чөлөөний бүртгэл'),
   sheet:t('Review hours','Цагийг хянах'),change:t('Open timesheet','Цагийн бүртгэл нээх'),
   proposal:t('Open proposal','Санал нээх'),social:t('Open post','Пост нээх')};
  root.innerHTML=`<div class="ap-inbox">
   <header class="ap-heading"><div>
    <div class="eyebrow">${t('Owner review','Удирдлагын хяналт')}</div>
    <h1>${heading} <span data-ap-count>${num(rows.length)}</span></h1></div>
    <button class="small" data-ap-refresh>${icon('refresh')}${t('Refresh','Шинэчлэх')}</button>
   </header>
   ${id&&!rows.some(r=>r.key===id)?`<p class="muted" role="status">${t('This request is no longer pending.','Энэ хүсэлт хүлээгдэж буй жагсаалтаас гарсан байна.')}</p>`:''}
   ${rows.length?`<div class="ap-tools">
    <div class="ap-tabs" role="group" aria-label="${t('Request type','Хүсэлтийн төрөл')}">
     ${available.map(key=>`<button type="button" class="small" data-ap-kind="${key}" aria-pressed="${key===f.kind}">${category(key)}<b>${num(count(key))}</b></button>`).join('')}
    </div>
    <label class="ap-search">${icon('search')}<input type="search" data-ap-search
     aria-label="${t('Search pending requests','Хүлээгдэж буй хүсэлт хайх')}" value="${e(f.search)}"
     placeholder="${t('Name, team or title','Нэр, хэлтэс эсвэл гарчиг')}"></label>
   </div>
   <div class="ap-work">
    <section class="panel ap-list">
     <div class="ap-head"><b aria-live="polite" data-ap-total></b>
      <select aria-label="${t('Sort requests','Хүсэлт эрэмбэлэх')}" data-ap-sort>
       <option value="oldest">${t('Oldest first','Хуучнаас')}</option>
       <option value="newest">${t('Newest first','Шинээс')}</option>
       <option value="due">${t('Earliest date','Ойрын огноогоор')}</option>
      </select>
     </div>
     <div data-ap-rows role="group" aria-label="${pending}"></div>
    </section>
    <section class="panel ap-detail" aria-labelledby="ap-title" data-ap-detail tabindex="-1"></section>
   </div>`:`<section class="panel ap-empty">
    <i>${icon('check')}</i><h2>${complete}</h2>
    <p>${t('Budgets, proposals, leave, hours, corrections and social posts will appear here when ready for review.',
       'Төсөв, санал, чөлөө, цагийн бүртгэл, засвар болон сошиал пост хянуулахад бэлэн болмогц энд харагдана.')}</p>
    <button type="button" data-ap-home>${t('Open Command','Удирдлага нээх')}${icon('arrow')}</button>
   </section>`}
  </div>`;
  q('[data-ap-refresh]').onclick=()=>refresh();
  if(!rows.length){
   f.key=f.kind=f.search='';
   q('[data-ap-home]').onclick=()=>go('home');
   return;
  }
  const list=q('[data-ap-rows]'),panel=q('[data-ap-detail]'),search=q('[data-ap-search]'),sort=q('[data-ap-sort]');
  const openSource=row=>go(row.route,row.target);
  const marker=row=>`<span class="ap-type ap-${row.kind}">${icon(row.ic)}${row.category}</span>`;
  const facts=entries=>`<dl class="ap-facts">${entries.map(([key,value])=>`<div><dt>${e(key)}</dt><dd>${e(value??'—')}</dd></div>`).join('')}</dl>`;
  const note=(key,text)=>text?`<section class="ap-copy"><h3>${key}</h3><p>${e(text)}</p></section>`:'';
  const rowDate=row=>`<time datetime="${e(row.date)}">${e(date(row.date))}</time>`;
  const why=t('Reason','Шалтгаан');
  const buttons=(...items)=>items.map(([decision,caption,style=''])=>`<button class="${style}" data-ap-decision="${decision}">${caption}</button>`).join('');
  const rejection=['rejected',t('Reject','Татгалзах'),'danger'];
  const nextSteps={
   budget:t('Approval sets a spending limit. No payment is sent.','Батлахад зарцуулалтын дээд хэмжээ тогтоно. Мөнгө шилжихгүй.'),
   proposal:t('Approval creates a project. Review spending separately in Budgets.','Батлахад төсөл үүснэ. Зарцуулалтыг Төсөв хэсэгт тусад нь хянана.'),
   leave:t('This decision leaves timesheet and payroll amounts unchanged.','Шийдвэр гаргахад цагийн бүртгэл болон цалин өөрчлөгдөхгүй.'),
   sheet:t('Check the daily entries before approving hours or returning them for correction.','Цаг батлах эсвэл буцаахаас өмнө өдөр бүрийн бүртгэлийг шалгана уу.'),
   change:t('Compare the original and requested hours before deciding. A linked draft salary may change.','Шийдэхийн өмнө эх бүртгэл ба хүсэлтийг харьцуулна уу. Холбоотой цалингийн ноорог өөрчлөгдөж болно.'),
   social:t('Approving a caption keeps it in your calendar. Publishing is a separate step.','Баталсан текст хуанлид үлдэнэ. Нийтлэх нь тусдаа үйлдэл.')
  };
  const selectRow=(row,move=false)=>{
   if(!row){
    panel.hidden=true;
    f.key='';
    return;
   }
   panel.hidden=false;
   f.key=row.key;
   for(const button of list.querySelectorAll('[data-ap-item]'))button.setAttribute('aria-pressed',String(button.dataset.apItem===row.key));
   const r=source(row);
   const {detail,choices,notice}=describe(row,r);
   const open=`<button type="button" class="${row.kind==='sheet'?'primary':'small'}" data-ap-open>${sourceTitles[row.kind]}${icon('diagonal')}</button>`;
   panel.innerHTML=`<div class="ap-top">${marker(row)}${row.kind==='sheet'?'':open}</div>
    <div class="ap-record"><h2 id="ap-title">${e(row.title)}</h2>
     <p>${e(row.detail)}</p>
     <small>${t('Submitted','Илгээсэн')} · ${e(showDate(row.date))}</small>
    </div>
    ${detail}
    <footer class="ap-footer"><p>${e(notice||nextSteps[row.kind])}</p>
     <div class="actions">${row.kind==='sheet'?open:choices}</div>
    </footer>`;
   panel.querySelector('[data-ap-open]').onclick=()=>openSource(row);
   for(const button of panel.querySelectorAll('[data-ap-decision]')){
    button.onclick=()=>confirmDecision(row,r,button.dataset.apDecision,button.textContent,notice);
   }
   const compare=panel.querySelector('[data-ap-compare]');
   if(compare)compare.onclick=async()=>{
    compare.disabled=true;
    try{
     await OyuChanges.review({...ctx,api:async body=>{
      const result=await api(body);
      if(!compare.isConnected&&body.action==='time_requests.detail')throw Error();
      return result;
     }},r.id,true);
    }catch(err){if(compare.isConnected&&err.message)toast(err.message)}finally{compare.disabled=false}
   };
   panel.scrollTop=0;
   if(move&&panel.getBoundingClientRect().top>window.innerHeight*0.5){
    panel.scrollIntoView({block:'start'});panel.focus({preventScroll:true});
   }
  };

  function describe(row,r){
   const summary=t('Summary','Товч мэдээлэл'),total=t('Requested budget','Хүссэн төсөв');
   if(row.kind==='budget'){
    const p=r.plan,amount=CEO.plannedAmount(r);
    const lines=p.lines.map(line=>{
     const basis=`${num(line.qty)} × ${num(line.factor)} × ${num(line.price)} ${e(line.currency)}${line.currency==='MNT'?'':' × '+num(line.fx)}`;
     return `<li><div>${e(line.name)}<small>${basis}</small></div><b>${money(CEO.plannedAmount({plan:{lines:[line]}}))}</b></li>`;
    }).join('');
    const purpose={cash:t('Revenue','Орлого'),connections:t('Connections','Харилцаа'),both:t('Revenue and connections','Орлого ба харилцаа'),
     operations:t('Operations','Үйл ажиллагаа')};
    const info=[[total,money(amount)],[t('Planned date','Төлөвлөсөн өдөр'),showDate(p.date)],
     [t('Objective','Зорилго'),purpose[p.goal]],[t('Location','Байршил'),p.location||'—']];
    if(p.kind!=='general')info.push([t('Attendees','Оролцогчид'),num(p.paid+p.free)],
     [t('Expected revenue','Хүлээгдэж буй орлого'),money(p.paid*p.fee)]);
    if(p.targets)info.push([t('Target contacts','Холбоо тогтоох зорилт'),num(p.targets)]);
    return {
     detail:facts(info)+note(t('Purpose','Зориулалт'),p.purpose)+note(t('Expected benefit','Хүлээгдэж буй үр ашиг'),p.benefit)+
      `<section class="ap-copy"><h3>${t('Expenses','Зардал')} · ${num(p.lines.length)}</h3><ul class="ap-lines">${lines}</ul></section>`,
     choices:buttons(rejection,['approved',t('Approve budget','Төсөв батлах'),'primary'])
    };
   }
   if(row.kind==='proposal'){
    const delegated=r.status==='department',owner=(s.people||[]).some(p=>p.id===r.owner&&(p.admin||p.dept===r.dept));
    const choices=[['revision',t('Request changes','Засвар хүсэх')]];
    if(!delegated)choices.unshift(rejection);
    if(delegated)choices.push(['forward',t('Forward to CEO','Захиралд шилжүүлэх'),'primary']);
    else if(owner)choices.push(['approved',t('Approve proposal','Санал батлах'),'primary']);
    const linked=s.requests?.find(b=>b.id===r.budget);
    return {
     detail:facts([[t('Project owner','Төсөл хариуцагч'),who(r.owner)],[t('Due date','Дуусах огноо'),showDate(r.due)],
      [t('Estimated cost','Тооцоолсон зардал'),money(r.cost)],[t('Expected revenue','Хүлээгдэж буй орлого'),money(r.income)],
      [t('Expected net','Тооцоолсон цэвэр дүн'),money(r.income-r.cost)],[t('Contacts','Харилцагч'),num(r.contacts)]])+
      note(summary,r.summary)+note(t('Business benefit','Үр ашиг'),r.benefit)+note(t('Risks','Эрсдэл'),r.risks)+
      note(t('Linked budget','Холбоотой төсөв'),linked?.plan.title)+
      (r.history||[]).filter(x=>x.note).map(x=>note(e(join(x.by,date(x.at))),x.note)).join(''),
     notice:delegated?t('The CEO makes the final decision.','Эцсийн шийдвэрийг захирал гаргана.'):
      !owner?t('Request a new project owner before approving.','Батлахаас өмнө шинэ хариуцагч томилуулах хүсэлт гаргана уу.'):'',
     choices:buttons(...choices)
    };
   }
   if(row.kind==='leave'){
    return {
     detail:facts([[t('From','Эхлэх'),showDate(r.start)],[t('Through','Дуусах'),showDate(r.end)],
      [t('Calendar days','Хуанлийн өдөр'),num(1+(Date.parse(r.end)-Date.parse(r.start))/86400000)]])+note(t('Employee note','Ажилтны тайлбар'),r.note),
     choices:buttons(rejection,['approved',t('Approve leave','Чөлөө зөвшөөрөх'),'primary'])
    };
   }
   if(row.kind==='social'){
    return {
     detail:facts([[t('Planned for','Төлөвлөсөн хугацаа'),join(showDate(r.date),r.time+' UBT')],
      [t('Responsible person','Хариуцагч'),r.owner?who(r.owner):'—']])+
      note(t('Caption','Постын текст'),r.caption)+note(t('Notes','Тэмдэглэл'),r.note),
     choices:buttons(['draft',t('Return to draft','Ноорог руу буцаах')],['approved',t('Approve caption','Текст батлах'),'primary'])
    };
   }
   if(row.kind==='change'){
    return {
     detail:note(t('Reason for the correction','Засварын шалтгаан'),r.reason),
     choices:`<button class="primary" data-ap-compare>${t('Compare changes','Засварыг харьцуулах')}${icon('arrow')}</button>`
    };
   }
   return {
    detail:facts([[t('Days worked','Ажилласан өдөр'),num(r.days)],[t('Other branch days','Салбарын өдөр'),num(r.otherBranchDays||0)],
     [t('Regular hours','Үндсэн цаг'),num(r.hours)],[t('Overtime','Илүү цаг'),num(r.overtime)],
     [t('Meal days','Хоолны өдөр'),num(r.mealDays)],[t('Submitted by','Илгээсэн'),r.actor]])
   };
  }
  function confirmDecision(row,r,status,title,notice){
   const askReason=['rejected','revision'].includes(status);
   const budget=row.kind==='budget',cap=budget&&status==='approved'?CEO.plannedAmount(r):0;
   const noteLabel=askReason?why:t('Comments (optional)','Тайлбар (заавал биш)');
   const box=modal(title,`<form class="ap-confirm stack">
    <div><h3>${e(row.title)}</h3><p class="muted">${e(row.detail)}</p></div>
    ${cap?`<label>${t('Approved amount','Батлах дүн')} · MNT<input ${CEO.mnt.attrs} name="amount" min="1" max="${cap}" required value="${CEO.mnt.format(cap)}">
      <small class="muted">${t('Requested','Хүссэн дүн')} · ${money(cap)}</small></label>`:''}
    ${row.kind==='leave'?`<p>${e(showDate(r.start))} – ${e(showDate(r.end))}</p>`:''}
    ${row.kind==='social'?`<p class="ap-caption">${e(r.caption)}</p>`:
      `<label>${noteLabel}<textarea name="comment" rows="3" maxlength="${row.kind==='proposal'?2000:500}" ${askReason?'required':''}></textarea></label>`}
    ${status==='approved'?`<p class="muted">${e(notice||nextSteps[row.kind])}</p>`:''}
    <div class="row"><button type="button" data-ap-cancel>${t('Cancel','Болих')}</button>
     <button type="submit" class="${status==='rejected'?'danger':'primary'}" data-ap-confirm>${title}</button></div>
   </form>`);
   box.querySelector('[data-ap-cancel]').onclick=close;
   const form=box.querySelector('form'),comment=form.elements.comment,field=form.elements.amount;
   form.onsubmit=async event=>{
    event.preventDefault();
    if(form.inert||!form.isConnected)return;
    const text=comment?.value.trim()||'',amount=field?CEO.mnt.read(field):0;
    if(askReason&&!text){comment.focus();toast(t('Enter a reason.','Шалтгаанаа бичнэ үү.'));return}
    if(field&&(!Number.isSafeInteger(amount)||amount<1||amount>cap)){
     field.focus();toast(t('Enter a whole amount within the request.','Хүссэн дүнгээс хэтрэхгүй бүхэл тоо оруулна уу.'));return;
    }
    const options={
     budget:{action:'decide',approved:amount,status,decision:text},
     proposal:{action:'workflow.decision',rev:r.rev,decision:status,note:text},
     leave:{action:'hr.review',rev:r.rev,status,decision:text},
     social:{action:'social.transition',rev:r.rev,status}
    };
    const dialog=box.closest('dialog');
    form.inert=true;
    if(dialog)dialog.inert=true;
    try{
     await api({id:r.id,...options[row.kind]});
     if(!box.isConnected)return;
     close();await refresh();toast(t('Decision saved','Шийдвэр хадгалагдлаа'));
    }catch(error){toast(error.message)}finally{
     form.inert=false;
     if(dialog)dialog.inert=false;
    }
   };
  }

  function filter(){
   const term=f.search.trim().toLocaleLowerCase();
   const visible=rows.filter(row=>(!f.kind||row.kind===f.kind)&&
    (!term||join(row.title,row.detail,row.due,row.date,row.category).toLocaleLowerCase().includes(term)));
   if(f.sort==='newest')visible.reverse();
   if(f.sort==='due')visible.sort((a,b)=>(a.due||'9999-12-31').localeCompare(b.due||'9999-12-31'));
   q('[data-ap-total]').textContent=t('Pending','Хүлээгдэж буй')+' · '+num(visible.length);
   const selected=visible.find(r=>r.key===f.key)||visible[0];
   list.innerHTML=visible.map(row=>`<button data-ap-item="${e(row.key)}">
    <span class="ap-top">${marker(row)}${rowDate(row)}</span>
    <strong>${e(row.title)}</strong><span class="ap-meta">${e(row.detail)}</span>
    ${row.due?`<span class="ap-due ${row.due<today?'ap-past':''}">${icon('calendar')}${e(date(row.due,true))}</span>`:''}
   </button>`).join('')||`<div class="ap-none"><p>${t('No matching requests.','Тохирох хүсэлт алга.')}</p>
    <button class="small" data-ap-clear>${t('Clear filters','Шүүлтүүр арилгах')}</button></div>`;
   list.querySelectorAll('[data-ap-item]').forEach((button,i)=>button.onclick=()=>selectRow(visible[i],true));
   q('[data-ap-clear]')?.addEventListener('click',()=>{f.search=search.value='';setKind('')});
   selectRow(selected);
   const button=list.querySelector('[aria-pressed=true]');
   if(button&&button.offsetTop+button.offsetHeight>list.clientHeight)list.scrollTop=Math.max(0,button.offsetTop-8);
  }
  function setKind(key){
   f.kind=key;
   for(const button of root.querySelectorAll('[data-ap-kind]'))button.setAttribute('aria-pressed',String(button.dataset.apKind===key));
   filter();
  }
  for(const button of root.querySelectorAll('[data-ap-kind]'))button.onclick=()=>setKind(button.dataset.apKind);
  search.oninput=()=>{f.search=search.value;filter()};
  sort.value=f.sort;
  sort.onchange=()=>{f.sort=sort.value;filter()};
  filter();
 };
})();
