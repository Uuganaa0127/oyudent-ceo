/* Local content calendar. No publishing or network integrations. */
(()=>{
 'use strict';
 const channels=['Facebook','Instagram','TikTok','YouTube','LinkedIn','Telegram','Other'];
 const formats=['Post','Story','Reel','Video','Carousel','Live'];
 const views=['calendar','list','review'];
 const pad=n=>String(n).padStart(2,'0');
 const dateFor=(year,month,day=1)=>new Date(Date.UTC(year,month-1,day));
 const shift=(period,n)=>{
   const [year,month]=period.split('-').map(Number);
   return dateFor(year,month+n).toISOString().slice(0,7);
 };
 let prefs;
 CEO.pages.social=ctx=>{
   const {s,id,root,t,esc:e,icon,today,date,modal,api,go,close,toast,csv,refresh}=ctx;
   if(!s.user?.admin||!s.social?.posts){root.textContent=t('CEO access only.','Зөвхөн захирал хандана.');return}
   const posts=s.social.posts, current=today.slice(0,7);
   const labels={
     draft:t('Draft','Ноорог'),review:t('In review','Хянаж буй'),approved:t('Approved','Баталсан'),
     scheduled:t('Scheduled','Товлосон'),posted:t('Posted','Нийтэлсэн'),
     calendar:t('Calendar','Хуанли'),list:t('List','Жагсаалт'),queue:t('Review queue','Хянах постууд'),
     all:t('All statuses','Бүх төлөв'),brands:t('All brands','Бүх брэнд'),channels:t('All channels','Бүх суваг'),
     new:t('New post','Пост нэмэх'),edit:t('Edit draft','Ноорог засах'),ai:t('Draft with AI','AI-аар бичүүлэх'),
     caption:t('Caption','Постын текст'),note:t('Production notes','Бэлтгэл ажлын тэмдэглэл'),
     title:t('Working title','Гарчиг'),brand:t('Brand','Брэнд'),channel:t('Channel','Суваг'),
     status:t('Status','Төлөв'),format:t('Format','Төрөл'),owner:t('Responsible person','Хариуцах хүн'),
     project:t('Project, course or event','Төсөл, сургалт эсвэл арга хэмжээ'),date:t('Planned date','Товлосон огноо'),
     time:t('Time in Ulaanbaatar','Улаанбаатарын цаг'),empty:t('Unassigned','Хуваарилаагүй'),
     none:t('No linked project','Холбоогүй'),copy:t('Copy caption','Текст хуулах'),
     more:t('more','бусад'),save:t('Save draft','Ноорог хадгалах'),cancel:t('Cancel','Болих'),
     postNotice:t('Times are shown in Ulaanbaatar time. Publish manually on each channel.',
                  'Улаанбаатарын цагаар харуулна. Постыг суваг бүрд өөрөө нийтэлнэ үү.')
   };
   const formatName={Post:t('Post','Пост'),Story:t('Story','Стори'),Reel:t('Reel','Рийл'),Video:t('Video','Видео'),
     Carousel:t('Carousel','Цуврал зураг'),Live:t('Live','Шууд дамжуулалт')};
   const channelName=c=>c==='Other'?t('Other','Бусад'):c;
   const brands=[...new Set(['Oyudent LLC','Centech LLC',...s.hr.records.map(p=>p.company),...posts.map(p=>p.brand)].filter(Boolean))];
   const team=new Map(s.hr.records.map(p=>[p.person,p])), projects=new Map(s.workflow.projects.map(p=>[p.id,p]));
   const who=key=>!key?labels.empty:team.get(key)?.name||t('Former employee','Өмнөх ажилтан');
   const linked=key=>!key?labels.none:projects.get(key)?.title||t('Unavailable project','Төсөл олдсонгүй');
   const q=sel=>root.querySelector(sel);
   const opt=(key,text,value)=>`<option value="${e(key)}"${value===key?' selected':''}>${e(text)}</option>`;
   const options=(list,value,render=x=>x)=>list.map(key=>opt(key,render(key),value)).join('');
   const status=x=>`<span class="sp-tag sp-${x.status}">${labels[x.status]}</span>`;
   const badge=x=>`<span class="sp-channel" data-net="${e(x.channel)}">${e(channelName(x.channel))}</span>`;
   const postById=key=>posts.find(p=>p.id===key);
   // Resolve the review against fresh workspace data. Navigation never writes a post.
   const [intent,runId]=(id||'').split(':');
   const reviewingCaption=intent==='review-caption', copyingCaption=intent==='new-caption';
   const review=(reviewingCaption||copyingCaption)&&s.agents?.runs?.find(r=>r.id===runId&&r.agent==='social'&&r.caption);
   const original=review&&postById(review.source.id);
   const currentDraft=original?.status==='draft'&&original.rev===review.source.rev;
   const target=reviewingCaption?original:postById(id);
   if(prefs?.user!==s.user.id)prefs={user:s.user.id,period:current,view:'calendar',brand:'',channel:'',stage:''};
   const f=prefs;
   const clearFilters=()=>{f.stage='';f.brand='';f.channel=''};
   if(views.includes(id)){
     f.view=id;clearFilters();
   }else if(target){
     if(f.view==='review'&&target.status!=='review')f.view='list';
     f.period=target.date.slice(0,7);clearFilters();
   }
   if(f.brand&&!brands.includes(f.brand))f.brand='';
   const defaultDate=()=>f.period===current?today:f.period+'-01';
   const statuses=['draft','review','approved','scheduled','posted'];
   const monthName=()=>new Intl.DateTimeFormat(t('en-GB','mn-MN'),{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(f.period+'-01T00:00:00Z'));
   const fullReview=posts.filter(x=>x.status==='review');
   const now=new Date(Date.now()+28800000).toISOString().slice(0,16);
   const due=x=>x.status!=='posted'&&x.date+'T'+x.time<now;

   function render(){
     const reviewing=f.view==='review';
     const month=posts.filter(x=>x.date.startsWith(f.period+'-'));
     const pool=(reviewing?fullReview:month).filter(x=>(!f.brand||x.brand===f.brand)&&(!f.channel||x.channel===f.channel));
     const rows=pool.filter(x=>reviewing||!f.stage||x.status===f.stage);
     const byDay=new Map();
     for(const x of rows){if(!byDay.has(x.date))byDay.set(x.date,[]);byDay.get(x.date).push(x)}
     const step=(n,text)=>`<button class="small" data-step="${n}" aria-label="${text}" ${f.period===(n===1?'9999-12':'1000-01')?'disabled':''}>${icon('chevron')}</button>`;
     const tabs=views.map(v=>`<button type="button" data-view="${v}" aria-pressed="${f.view===v}">${v==='review'?labels.queue+' <b>'+fullReview.length+'</b>':labels[v]}</button>`).join('');
     root.innerHTML=`<section class="sp stack">
       <div class="row sp-heading"><div><h1>${t('Social planner','Сошиал төлөвлөгөө')}</h1><p class="muted">${labels.postNotice}</p></div>
         <div class="actions"><button data-ai>${icon('ai')}${labels.ai}</button><button class="primary" data-new>${icon('plus')}${labels.new}</button></div>
       </div>
       <div class="row"><div class="sp-tabs">${tabs}</div>
         <div class="actions sp-filters">
           <select data-filter="brand" aria-label="${labels.brand}">${opt('',labels.brands,f.brand)+options(brands,f.brand)}</select>
           <select data-filter="channel" aria-label="${labels.channel}">${opt('',labels.channels,f.channel)+options(channels,f.channel,channelName)}</select>
           <button data-export ${rows.length?'':'disabled'}>${icon('download')}CSV</button>
         </div>
       </div>
       <section class="panel sp-schedule">
         <div class="row sp-dates">${reviewing?
           `<h2>${t('Waiting for approval','Батлахыг хүлээж буй')} · ${rows.length}</h2><small class="muted">${t('All months','Бүх сар')}</small>`:
           `<div class="actions">${step(-1,t('Previous month','Өмнөх сар'))}
             <label class="sp-picker"><b>${e(monthName())}</b><input type="month" min="1000-01" max="9999-12" value="${f.period}" aria-label="${t('Choose month','Сар сонгох')}"></label>
             ${step(1,t('Next month','Дараагийн сар'))}
             <button class="small ghost" data-current ${f.period===current?'disabled':''}>${t('This month','Энэ сар')}</button>
            </div><span class="muted">${t('Planned posts','Төлөвлөсөн пост')} · ${rows.length} </span>`}
         </div>
         ${reviewing?'':`<div class="sp-legend">${['',...statuses].map(v=>`<button class="sp-${v||'all'}" data-stage="${v}" aria-pressed="${f.stage===v}">${v?labels[v]:t('All','Бүгд')} <b>${v?pool.filter(x=>x.status===v).length:pool.length}</b></button>`).join('')}</div>`}
         ${f.view==='calendar'?calendar(byDay):list(rows)}
         ${!rows.length&&f.view!=='calendar'?`<div class="sp-empty"><h3>${reviewing?t('No posts awaiting review','Хянах пост алга'):t('No posts in this view','Пост алга')}</h3>
           ${(f.brand||f.channel||f.stage)?`<button data-clear>${t('Clear filters','Шүүлтүүр цэвэрлэх')}</button>`:
           `<p class="muted">${reviewing?t('Open a saved draft and send it to review.','Хадгалсан нооргоо нээгээд хяналтад илгээнэ үү.'):t('Add a draft for this month or choose another month.','Энэ сард ноорог нэмэх эсвэл өөр сар сонгоно уу.')}</p>
           <button data-empty>${reviewing?t('Open calendar','Хуанли нээх'):labels.new}</button>`}
           </div>`:''}
       </section>
     </section>`;
     q('[data-new]').onclick=()=>edit();
     q('[data-ai]').onclick=()=>go('socialagent','social');
     q('[data-export]').onclick=()=>{
       const keys=['date','time','brand','channel','format','title','status','owner','project','caption','note'];
       csv('Social-'+(reviewing?'review':f.period),[keys.map(k=>labels[k]),...rows.map(p=>[p.date,p.time,p.brand,channelName(p.channel),
         formatName[p.format],p.title,labels[p.status],p.owner?who(p.owner):'',p.project?linked(p.project):'',p.caption,p.note])]);
     };
     for(const b of root.querySelectorAll('[data-view]'))b.onclick=()=>{f.view=b.dataset.view;f.stage='';render()};
     for(const select of root.querySelectorAll('[data-filter]'))select.onchange=()=>{f[select.dataset.filter]=select.value;render()};
     for(const b of root.querySelectorAll('[data-step]'))b.onclick=()=>{f.period=shift(f.period,+b.dataset.step);render()};
     for(const b of root.querySelectorAll('[data-stage]'))b.onclick=()=>{f.stage=f.stage===b.dataset.stage?'':b.dataset.stage;render()};
     if(!reviewing){
       q('[data-current]').onclick=()=>{f.period=current;render()};
       const picker=q('.sp-picker input');
       if(picker.type!=='month')picker.parentElement.classList.add('sp-plain');
       picker.onchange=()=>{if(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(picker.value)){f.period=picker.value;render()}};
       picker.onclick=()=>{try{picker.showPicker?.()}catch{}};
     }
     if(q('[data-clear]'))q('[data-clear]').onclick=()=>{clearFilters();render()};
     if(q('[data-empty]'))q('[data-empty]').onclick=()=>{if(reviewing){f.view='calendar';render()}else edit()};
     for(const b of root.querySelectorAll('[data-add]')){
       b.onclick=()=>edit(null,{date:b.dataset.add});
       b.parentElement.onclick=ev=>{if(ev.target===b.parentElement)b.click()};
     }
     for(const b of root.querySelectorAll('[data-day]'))b.onclick=()=>{
       const day=b.dataset.day;
       const box=modal(date(day,true),list(byDay.get(day))+`<button class="primary" data-day-new>${icon('plus')}${labels.new}</button>`);
       box.querySelector('[data-day-new]').onclick=()=>edit(null,{date:day});bindPosts(box);
     };
     bindPosts(root);
   }
   function bindPosts(area){
     for(const b of area.querySelectorAll('[data-post]'))b.onclick=()=>detail(postById(b.dataset.post));
   }
   function list(rows){
     return `<div class="sp-list">${rows.map(p=>`<button data-post="${p.id}">
       <span class="sp-when">${date(p.date)}<small class="${due(p)?'sp-late':''}">${p.time}${due(p)?' · '+t('Past due','Хоцорсон'):''}</small></span>
       <span class="sp-list-title"><b>${e(p.title)}</b><small>${e([p.brand,who(p.owner),p.project&&linked(p.project)].filter(Boolean).join(' · '))}</small></span>
       <span>${badge(p)}<small>${formatName[p.format]}</small></span>${status(p)}${icon('chevron')}</button>`).join('')}</div>`;
   }
   function calendar(byDay){
     const [year,month]=f.period.split('-').map(Number);
     const first=(dateFor(year,month).getUTCDay()+6)%7, count=dateFor(year,month+1,0).getUTCDate();
     const prev=dateFor(year,month,0).getUTCDate();
     const days=t(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],['Дав','Мяг','Лха','Пүр','Баа','Бям','Ням']);
     let cells=days.map(day=>`<b class="sp-weekday">${day}</b>`).join('');
     for(let i=1-first;i<=Math.ceil((first+count)/7)*7-first;i++){
       if(i<1||i>count){cells+=`<div class="sp-off" aria-hidden="true">${i<1?prev+i:i-count}</div>`;continue}
       const key=f.period+'-'+pad(i),items=byDay.get(key)||[];
       const add=`${labels.new} · ${date(key,true)}`;
       cells+=`<div class="sp-day${key===today?' sp-today':''}">
         <button class="sp-add" data-add="${key}" aria-label="${e(add)}" title="${e(add)}"><b>${i}</b>${icon('plus')}</button>
         ${items.slice(0,2).map(p=>`<button class="sp-slot sp-${p.status}" data-post="${p.id}" title="${e([p.time,p.brand,p.channel,p.title,labels[p.status]].join(' · '))}">
           <small>${p.time} · ${e(channelName(p.channel))}</small><span>${e(p.title)}</span></button>`).join('')}
         ${items.length>2?`<button class="sp-over" data-day="${key}">+${items.length-2} ${labels.more}</button>`:''}
         ${items.length?`<button class="sp-tiny" data-day="${key}" aria-label="${date(key)} · ${items.length}">${items.length}</button>`:''}
       </div>`;
     }
     return `<div class="sp-calendar">${cells}</div>`;
   }
   function edit(old=null,prefill={}){
     const p={...old,...prefill};
     const suggestion=old&&prefill.caption!==undefined;
     const people=[...team.values()].filter(person=>person.active).sort((a,b)=>a.name.localeCompare(b.name));
     const when=/^[1-9]\d{3}-\d\d-\d\d$/.test(p.date)?p.date:defaultDate();
     const box=modal(old?labels.edit:labels.new,`<form class="sp-form stack">
       <label>${labels.title}<input required name="title" maxlength="160" value="${e(p.title||'')}" placeholder="${t('e.g. Course registration opens','Жишээ нь, Сургалтын бүртгэл эхэллээ')}"></label>
       <div class="sp-3">
         <label>${labels.brand}<input list="sp-brands" name="brand" maxlength="120" required value="${e(p.brand||f.brand||brands[0])}">
           <datalist id="sp-brands">${options(brands,'')}</datalist></label>
         <label>${labels.channel}<select name="channel">${options(channels,p.channel||f.channel,channelName)}</select></label>
         <label>${labels.format}<select name="format">${options(formats,p.format,k=>formatName[k])}</select></label>
       </div>
       <div class="grid2">
         <label>${labels.date}<input type="date" required min="1000-01-01" max="9999-12-31" name="date" value="${e(when)}"></label>
         <label>${labels.time}<input type="time" required name="time" value="${e(p.time||'10:00')}"></label>
         <label>${labels.owner}<select name="owner">${opt('',labels.empty,p.owner)}
           ${people.map(r=>opt(r.person,[r.name,r.code,r.company,r.dept].filter(Boolean).join(' · '),p.owner)).join('')}</select></label>
         <label>${labels.project}<select name="project">${opt('',labels.none,p.project)}
           ${[...projects.values()].map(r=>opt(r.id,r.title,p.project)).join('')}</select></label>
       </div>
       ${suggestion?`<div class="sp-preview"><b>${t('Review the suggested caption before saving.','Санал болгосон текстийг хадгалахаас өмнө хянана уу.')}</b>
         ${old.caption?`<details class="sp-detail"><summary>${t('Original caption','Өмнөх текст')}</summary><p>${e(old.caption)}</p></details>`:''}</div>`:''}
       <label><span class="row">${labels.caption}<small class="muted" data-count></small></span>
         <textarea rows="4" name="caption" maxlength="8000" placeholder="${t('Write a caption or save the idea for later.','Текстээ бичих эсвэл санаагаа хадгалаарай.')}">${e(p.caption||'')}</textarea></label>
       <label>${labels.note}<textarea rows="2" name="note" maxlength="2000" placeholder="${t('Visuals, filming instructions, asset location…','Зураг, бичлэгийн заавар, файлын байршил…')}">${e(p.note||'')}</textarea></label>
       <div class="row"><button type="button" class="ghost" data-cancel>${labels.cancel}</button>
         <div class="actions"><button type="button" data-save-ai>${icon('ai')}${t('Save & ask AI','Хадгалаад AI-аас асуух')}</button>
           <button class="primary" type="submit" value="draft">${labels.save}</button></div></div>
     </form>`);
     const form=box.querySelector('form'),caption=form.elements.caption;
     caption.oninput=()=>{box.querySelector('[data-count]').textContent=caption.value.length+' / 8000'};
     caption.oninput();(suggestion?caption:form.elements.title).focus();
     box.querySelector('[data-cancel]').onclick=()=>old?detail(old):close();
     form.onsubmit=ev=>{ev.preventDefault();saveDraft(false)};
     box.querySelector('[data-save-ai]').onclick=()=>{if(form.reportValidity())saveDraft(true)};
     async function saveDraft(ai){
       const data=Object.fromEntries(new FormData(form));
       const buttons=form.querySelectorAll('button');
       buttons.forEach(b=>b.disabled=true);
       try{
         const res=await api({action:'social.save',...(old?{rev:old.rev,id:old.id}:{rev:0}),...data});
         f.period=data.date.slice(0,7);clearFilters();
         if(f.view==='review')f.view='list';
         if(!form.isConnected){await refresh();return}
         if(ai)go('socialagent','social:'+res.id);
         else go('social',res.id);
       }catch(err){buttons.forEach(b=>b.disabled=false);toast(err.message)}
     }
   }
   function detail(p){
     const actions={
       draft:['review',t('Send to review','Хяналтад оруулах')],
       review:['approved',t('Approve caption','Текст батлах')],
       approved:['scheduled',t('Add to schedule','Хуваарьт оруулах')],
       scheduled:['posted',t('Mark as posted','Нийтэлсэн гэж тэмдэглэх')],
       posted:['scheduled',t('Undo posted status','Нийтэлсэн төлөв буцаах')]
     };
     const [next,call]=actions[p.status],draft=p.status==='draft',posted=p.status==='posted';
     const box=modal(p.title,`<section class="sp-detail stack">
       <div class="row"><div class="actions">${badge(p)}<b>${e(p.brand)}</b><small class="muted">${formatName[p.format]}</small></div>${status(p)}</div>
       <div class="sp-preview"><div class="row"><b>${labels.caption}</b>
         <button class="small" data-copy ${!p.caption?'disabled':''}>${labels.copy}</button></div>
         <p data-text>${e(p.caption||t('Add text before sending to review.','Хяналтад оруулахаас өмнө текст нэмнэ үү.'))}</p></div>
       <div class="grid2 sp-meta">
         <div><small>${labels.date}</small><b>${date(p.date,true)} · ${p.time} UBT</b></div>
         <div><small>${labels.owner}</small><b>${e([who(p.owner),team.get(p.owner)?.code].filter(Boolean).join(' · '))}</b></div>
         ${p.project?`<div><small>${labels.project}</small><button class="small" data-link>${e(linked(p.project))}${icon('arrow')}</button></div>`:''}
         ${p.approvedAt?`<div><small>${labels.approved}</small><b>${date(p.approvedAt)}</b></div>`:''}
       </div>
       ${p.note?`<div><b>${labels.note}</b><p class="muted">${e(p.note)}</p></div>`:''}
       <div class="actions sp-secondary">
         ${draft?`<button class="small" data-edit>${labels.edit}</button>`:''}
         <button class="small" data-duplicate>${t('Duplicate as draft','Ноорог болгож хуулах')}</button>
         <button class="small" data-ai>${icon('ai')}${t('Ask social agent','Сошиал AI-аас асуух')}</button>
         ${draft?`<button class="danger small" data-delete>${t('Delete draft','Ноорог устгах')}</button>`:''}
       </div>
       <div class="row"><small class="muted">${t('Planning only. Nothing is published automatically.','Зөвхөн төлөвлөнө. Автоматаар нийтлэхгүй.')}</small>
       <div class="actions">${!draft&&!posted?`<button data-reset>${t('Return to draft','Ноорог руу буцаах')}</button>`:''}
         <button class="${posted?'':'primary'}" data-advance ${draft&&!p.caption?'disabled':''}>${call}</button>
       </div></div>
     </section>`);
     const find=key=>box.querySelector('[data-'+key+']');
     find('copy').onclick=async()=>{
       try{await navigator.clipboard.writeText(p.caption);toast(t('Caption copied','Текст хууллаа'))}
       catch{
         const selection=window.getSelection(),range=document.createRange();
         range.selectNodeContents(find('text'));selection.removeAllRanges();selection.addRange(range);
         toast(t('Press ⌘C or Ctrl+C to copy.','Хуулахын тулд ⌘C эсвэл Ctrl+C дарна уу.'));
       }
     };
     if(p.project)find('link').onclick=()=>go('projects',p.project);
     if(draft)find('edit').onclick=()=>edit(p);
     find('duplicate').onclick=()=>edit(null,{...p,date:defaultDate()});
     find('ai').onclick=()=>go('socialagent','social:'+p.id);
     const move=async status=>{
       if(status==='posted'&&!confirm(t('Have you already published this post on the selected channel?','Сонгосон сувагт энэ постыг нийтэлсэн үү?')))return;
       if(status==='remove'&&!confirm(t('Delete this draft?','Энэ нооргийг устгах уу?')))return;
       const buttons=box.querySelectorAll('button');
       buttons.forEach(b=>b.disabled=true);
       try{
         await api({action:status==='remove'?'social.remove':'social.transition',id:p.id,rev:p.rev,status,confirmed:status==='posted'});
         if(box.isConnected)close();
         await refresh();
         toast(status==='remove'?t('Draft deleted','Ноорог устгалаа'):t('Updated locally','Компьютерт хадгаллаа')+' · '+labels[status]);
       }catch(err){buttons.forEach(b=>b.disabled=false);toast(err.message)}
     };
     if(draft)find('delete').onclick=()=>move('remove');
     if(find('reset'))find('reset').onclick=()=>move('draft');
     find('advance').onclick=()=>move(next);
   }
   render();
   if(reviewingCaption||copyingCaption){
     if(!review)return toast(t('Review unavailable. Run the social agent again.','Тайлан олдсонгүй. Сошиал агентыг дахин ажиллуулна уу.'));
     if(reviewingCaption){
       if(!currentDraft)return toast(t('The original draft changed or was removed. Run a new review.','Эх ноорог өөрчлөгдсөн эсвэл устсан байна. Дахин хянана уу.'));
       edit(original,{caption:review.caption});
     }else{
       const {title,brand,channel,format,project}=review.source;
       const defaults=currentDraft?original:{title:title||review.prompt.slice(0,160),brand,channel,format,project};
       edit(null,{...defaults,caption:review.caption});
     }
   }else if(intent==='project'&&projects.has(runId)){
     const project=projects.get(runId);
     edit(null,{project:project.id,title:project.title.slice(0,160),date:today});
   }else if(target)detail(target);
   else if(id==='new')edit();
 };
})();
