/* Personal work is scoped to the signed-in account. Notifications point to their source. */
(()=>{
 'use strict';
 function empty(icon,title,hint){
  return `<div class="cmd-empty"><span>${icon}</span><strong>${title}</strong><p>${hint}</p></div>`;
 }
 CEO.updateAlerts=ctx=>{
  const {t,esc:e,icon,modal,go}=ctx,button=document.querySelector('#notifications');
  if(!button)return;
  const alerts=CEO.notifications(ctx),count=alerts.length,label=t('Notifications','Мэдэгдэл');
  const badge=button.querySelector('b');
  button.setAttribute('aria-label',label+' · '+count);
  badge.hidden=!count;badge.textContent=count>99?'99+':String(count);
  function display(target,limit){
   target.innerHTML=alerts.slice(0,limit).map((item,i)=>`<button class="cmd-alert ${item.urgent?'late':''}" data-alert="${i}">
     <i>${icon(item.ic)}</i><span><strong>${e(item.title)}</strong><small>${e(item.detail)}</small></span>${icon('chevron')}
    </button>`).join('')||empty(icon('bell'),t('All caught up','Шинэ мэдэгдэл алга'),t('Deadlines and requests for review will appear here.','Хугацаа дөхсөн ажил, хянуулах хүсэлт энд харагдана.'));
   target.querySelectorAll('[data-alert]').forEach(b=>b.onclick=()=>{
    const item=alerts[+b.dataset.alert];
    go(item.route,item.id);
   });
  }
  button.onclick=()=>{
   const body=modal(label+' · '+count,'<div class="cmd-feed"></div>');
   display(body.firstElementChild,count);
  };
 };

 CEO.pages.home=ctx=>{
  const {s,root,t,esc:e,today,date,icon,api,modal,close,toast,id,syncView={}}=ctx;
  const q=selector=>root.querySelector(selector);
  const heading=t('My to-do list','Миний ажлын жагсаалт');
  const dueLabel=t('Due date','Дуусах өдөр');
  const weekday=new Date(today+'T00:00:00Z').toLocaleDateString(t('en-GB','mn-MN'),{weekday:'long',timeZone:'UTC'});
  const ready=Array.isArray(s.todos),linked=ready&&s.todoTopics,taskLabel=t('Task','Ажил');
  const names={open:t('Open','Нээлттэй'),today:t('Today','Өнөөдөр'),done:t('Done','Дууссан')};
  const dueInput=value=>`<input name="due" class="cmd-date" type="date" aria-label="${dueLabel}" min="1000-01-01" max="9999-12-31" value="${e(value)}">`;
  root.innerHTML=`<section class="cmd-page">
   ${s.user.admin&&!s.manager?'<nav class="brief-strip" data-brief-strip></nav>':''}
   <div class="cmd-columns">
    <section class="cmd-box cmd-todos" aria-labelledby="cmd-list-title" id="personal-list">
     <header class="cmd-heading">
      <time datetime="${today}">${icon('calendar')} ${e(weekday)} · ${date(today,true)}</time>
      <button class="ghost small" data-map-jump aria-label="${t('Go to map','Зураглал руу очих')}">${icon('map')}</button>
     </header>
     <div class="cmd-title"><h2 id="cmd-list-title">${icon('assignments')}${heading}</h2>
      <small>${icon('lock')}${t('Only me','Зөвхөн би')}</small></div>
     ${ready?`<form class="cmd-create" autocomplete="off">
      <input name="title" required maxlength="240" aria-label="${taskLabel}" placeholder="${t('Add a task…','Ажил нэмэх…')}">
      <label class="cmd-picker">${icon('calendar')}<span>${dueLabel}</span>${dueInput('')}</label>
      ${linked?`<label class="cmd-link" title="${t('Link to map','Зураглалтай холбох')}">${icon('link')}<span></span><select name="topic" aria-label="${t('Map topic','Зураглалын сэдэв')}"></select></label>`:''}
      <button class="primary" type="submit" data-add-todo>${icon('plus')}${t('Add','Нэмэх')}</button>
     </form>
     <div class="cmd-filters" role="group" aria-label="${heading}"></div>
     <div class="cmd-tasks" aria-live="polite"></div>
     ${s.live&&!linked?`<small class="cmd-upgrade">${icon('link')}${t('Restart Live to link tasks to the map.','Ажлаа зураглалтай холбохын тулд Live-г дахин эхлүүлнэ үү.')}</small>`:''}`:empty(icon('refresh'),t('Restart to enable personal tasks','Хувийн ажлаа идэвхжүүлэхийн тулд дахин эхлүүлнэ үү'),
      t('This window is using an older server. Save your work and restart Oyudent 3.0.0.','Хуучин хувилбар ажиллаж байна. Ажлаа хадгалаад Oyudent 3.0.0-г дахин эхлүүлнэ үү.'))}
    </section>
    <section class="cmd-map" aria-label="${t('Command map','Удирдлагын зураглал')}" id="command-map">
     <h1>${t('Command map','Удирдлагын зураглал')}</h1>
     <button data-tasks-jump>${icon('assignments')}${heading} <b></b></button>
     <div class="cmd-canvas"></div>
    </section>
   </div>
  </section>`;
  const command={edit,view:syncView.map,add:key=>{
   topic.value=key;topic.onchange();showList();title.focus({preventScroll:true});
  }};
  const reveal=selector=>q(selector).scrollIntoView({block:matchMedia('(max-width:960px)').matches?'start':'nearest'});
  const showList=()=>reveal('.cmd-todos');
  const showMap=()=>reveal('.cmd-map');
  q('[data-tasks-jump]').onclick=showList;
  q('[data-map-jump]').onclick=showMap;
  let map;
  function mount(){
   map=CEO.pages.map({...ctx,id:'',command,root:q('.cmd-canvas'),refresh:syncMap,
    act:async body=>{
     try{await api(body);close();await syncMap()}catch(err){toast(err.message);throw err}
    }
   });
  }
  // Map mutations refresh just this panel so drafts and filters stay intact.
  async function syncMap(){
   const fresh=await api();
   if(!root.isConnected||fresh.user?.id!==s.user.id)return;
   s.mindmap=fresh.mindmap;
   if(ready&&!saving)s.todos=fresh.todos;
   mount();
   if(linked){topic.innerHTML=options(topic.value);topic.onchange()}
   if(ready)draw();
   CEO.updateAlerts(ctx);
  }
  const byKey=key=>map.topics.find(x=>x.key===key);
  const options=selected=>`<option value="">${t('No map link','Холбоосгүй')}</option>`+map.topics.map(x=>
    `<option value="${e(x.key)}" ${x.key===selected?'selected':''}>${e(x.note?(byKey(x.parent)?.name||'')+' › '+x.name:x.name)}</option>`).join('');
  mount();
  syncView.map=command.view;
  if(!ready)return;
  const create=q('.cmd-create'),title=create.elements.title,due=create.elements.due;
  const filters=q('.cmd-filters'),list=q('.cmd-tasks'),topic=create.elements.topic;
  if(linked){
   topic.innerHTML=options('');
   topic.onchange=()=>{
    const selected=byKey(topic.value);
    q('.cmd-link span').textContent=selected?.name||t('Link','Холбох');
    q('.cmd-link').classList.toggle('has-topic',!!selected);
   };
   topic.onchange();
  }
  let filter=syncView.filter||'open',saving=false;
  const task=s.todos.find(r=>r.id===id);
  if(task?.done)filter='done';
  const hasDraft=()=>Boolean(title.value||due.value||topic?.value||saving);
  CEO.unsaved=hasDraft;
  CEO.beforeLeave=()=>!hasDraft()||confirm(t('Leave without saving this task?','Ажлаа хадгалахгүй гарах уу?'));
  const shortDate=value=>value===today?t('Today','Өнөөдөр'):date(value);
  due.onchange=()=>{
   q('.cmd-picker span').textContent=due.value?shortDate(due.value):dueLabel;
   q('.cmd-picker').classList.toggle('has-date',!!due.value);
  };
  // Leave a native date field for browsers without a showPicker implementation.
  due.onclick=()=>{try{due.showPicker?.()}catch{}};
  title.oninput=()=>title.setCustomValidity('');
  function draw(){
   if(q('[data-brief-strip]'))CEO.renderBriefStrip(ctx);
   syncView.filter=filter;
   const open=s.todos.filter(r=>!r.done);
   const groups={open,today:open.filter(r=>r.due===today),done:s.todos.filter(r=>r.done)};
   const rows=groups[filter];
   q('[data-tasks-jump] b').textContent=open.length;
   map.reflectTasks();
   filters.innerHTML=Object.entries(names).map(([key,label])=>`<button data-filter="${key}" aria-pressed="${filter===key}">${label} <b>${groups[key].length}</b></button>`).join('');
   filters.querySelectorAll('button').forEach(b=>b.onclick=()=>{
    filter=b.dataset.filter;draw();filters.querySelector('[aria-pressed=true]').focus({preventScroll:true});
   });
   list.innerHTML=rows.map((r,i)=>{
    const branch=byKey(r.topic);
    const late=!r.done&&r.due&&r.due<today;
    const when=(late?t('Overdue · ','Хоцорсон · '):'')+(r.due?shortDate(r.due):'');
    return `<div class="cmd-task ${r.done?'complete':''}" data-todo="${e(r.id)}">
     <label><input type="checkbox" data-check="${i}" aria-label="${e((r.done?t('Reopen','Нээх'):t('Complete','Дуусгах'))+' · '+r.title)}" ${r.done?'checked':''}><span>${icon('check')}</span></label>
     <button data-edit="${i}" title="${t('Edit task','Ажил засах')}">
      <strong>${e(r.title)}</strong>${when?`<small class="${late?'late':''}">${e(when)}</small>`:''}${icon('edit')}
     </button>
     ${branch?`<button class="cmd-topic-tag" data-topic="${e(branch.key)}" title="${t('Show on map','Зураглал дээр харах')}">${icon('link')}<span>${e(branch.name)}</span></button>`:''}
    </div>`;
   }).join('');
   if(!rows.length){
    if(filter==='today')list.innerHTML=empty(icon('calendar'),t('Nothing due today','Өнөөдөр дуусах ажил алга'),t('Choose today as a due date to see a task here.','Дуусах өдрийг өнөөдрөөр сонговол энд харагдана.'));
    else if(filter==='done')list.innerHTML=empty(icon('check'),t('No completed tasks yet','Дууссан ажил алга'),t('Check off a task to move it here.','Ажлыг дууссан гэж тэмдэглэвэл энд шилжинэ.'));
    else if(s.todos.length)list.innerHTML=empty(icon('check'),t('All tasks complete','Бүх ажил дууссан'),t('You can reopen a task from Done.','Дууссан хэсгээс ажлыг дахин нээж болно.'));
    else list.innerHTML=empty(icon('assignments'),t('Your list is empty','Жагсаалт хоосон байна'),t('Type your first task above and press Enter.','Дээр нь эхний ажлаа бичээд Enter дарна уу.'));
   }
   list.querySelectorAll('[data-check]').forEach(b=>b.onchange=async()=>{
    const item=rows[+b.dataset.check];
    if(!await save({id:item.id,rev:item.rev,done:b.checked}))b.checked=item.done;
    else{
     const next=list.querySelectorAll('[data-check]');
     (next[Math.min(+b.dataset.check,next.length-1)]||filters.querySelector('[aria-pressed=true]')).focus({preventScroll:true});
     toast(item.done?t('Task reopened','Ажлыг дахин нээлээ'):t('Moved to Done','Дууссан хэсэгт шилжүүллээ'));
    }
   });
   list.querySelectorAll('[data-topic]').forEach(b=>b.onclick=()=>{
    map.jump(b.dataset.topic);showMap();
   });
   list.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(rows[+b.dataset.edit]));
  }
  async function save(fields,remove=false){
   if(saving)return false;
   saving=true;
   create.inert=list.inert=filters.inert=true;
   try{
    const result=await api({action:remove?'todos.remove':'todos.save',...fields});
    if(!root.isConnected)return false;
    s.todos=s.todos.filter(r=>r.id!==result.id);
    if(!remove){
     s.todos.unshift(result);
     s.todos.sort((a,b)=>Number(a.done)-Number(b.done)||(a.due||'9999-99').localeCompare(b.due||'9999-99'));
     if(!fields.id)filter=filter==='today'&&result.due===today?'today':'open';
     else if(filter==='today'&&!result.done&&result.due!==today)filter='open';
    }
    draw();CEO.updateAlerts(ctx);return true;
   }catch(err){toast(err.message);return false}
   finally{saving=false;create.inert=list.inert=filters.inert=false}
  }
  function valid(input){
   if(input.value.trim())return true;
   input.setCustomValidity(t('Enter a task.','Ажлаа оруулна уу.'));input.reportValidity();return false;
  }
  create.onsubmit=async ev=>{
   ev.preventDefault();
   if(!valid(title))return;
   if(await save({title:title.value.trim(),due:due.value,...(linked?{topic:topic.value}:{})})){
    create.reset();due.onchange();if(linked){topic.value='';topic.onchange()}title.focus({preventScroll:true});
   }
  };
  function edit(item){
   const body=modal(t('Edit task','Ажил засах'),`<form class="cmd-edit stack" autocomplete="off">
    <label>${taskLabel}<input name="title" value="${e(item.title)}" maxlength="240" required></label>
    <label>${dueLabel}${dueInput(item.due)}</label>
    ${linked?`<label>${t('Map topic','Зураглалын сэдэв')}<select name="topic">${options(item.topic)}</select></label>`:''}
    <div class="row"><button type="button" class="danger" data-delete-todo>${icon('trash')}${t('Delete','Устгах')}</button>
     <button type="submit" class="primary">${t('Save changes','Хадгалах')}</button></div>
   </form>`);
   const form=body.querySelector('form'),input=form.elements.title;
   const key={id:item.id,rev:item.rev};
   input.oninput=()=>input.setCustomValidity('');
   form.onsubmit=async ev=>{
    ev.preventDefault();
    if(!valid(input))return;
    form.inert=true;
    if(await save({...key,title:input.value.trim(),due:form.elements.due.value,...(linked?{topic:form.elements.topic.value}:{})})&&body.isConnected)close();
    form.inert=false;
   };
   form.querySelector('[data-delete-todo]').onclick=async()=>{
    if(!confirm(t('Delete this task?','Энэ ажлыг устгах уу?')))return;
    form.inert=true;
    if(await save(key,true)&&body.isConnected)close();
    form.inert=false;
   };
   input.focus();
  }
  draw();
  if(task)edit(task);
 };
})();
