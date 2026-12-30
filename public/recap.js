/* Private reports share the same editor, with separate course and event selectors. */
(()=>{
 'use strict';
 CEO.pages.coursereport=ctx=>render(ctx,false);
 CEO.pages.eventreport=ctx=>render(ctx,true);

 function render(ctx,event){
   const {s,id,t,esc:e,date,icon,money,root,go,api,save,toast,refresh,today}=ctx;
   if(!s.user.admin||s.manager)return;
   const route=event?'eventreport':'coursereport',current=event?'currentEvent':'currentCourse';
   const kind=event?'event':'course';
   const heading=event?t('After-event report','Арга хэмжээний тайлан'):t('After-course report','Сургалтын тайлан');
   const plans=CEO.courseCalendar(s,kind).calendar.filter(c=>c.p&&Boolean(c.p.isEvent)===event);
   const reports=new Map(s.recap.items.map(r=>[r.plan,r]));
   const pick=id||CEO[current];
   const c=plans.find(x=>x.p.id===pick)||(!id&&(plans.filter(x=>x.day<=today).at(-1)||plans[0]));
   const q=k=>root.querySelector(k);
   const label={
     plan:event?t('Event','Арга хэмжээ'):t('Course','Сургалт'),
     date:t('Date held','Болсон огноо'),location:t('Location','Байршил'),
     recipient:t('Intended recipient','Хүлээн авагч'),attendance:t('Actual attendance','Оролцсон хүний тоо'),
     outcomes:t('Outcomes','Үр дүн'),lessons:t('Lessons learned','Сургамж'),
     followup:t('Follow-up action','Дараагийн ажил'),owner:t('Owner','Хариуцагч'),deadline:t('Deadline','Дуусах хугацаа'),
     cost:t('Planned cost','Төсөвлөсөн зардал'),paid:t('Paid','Төлсөн'),
     income:t('Expected income','Хүлээгдэж буй орлого'),received:t('Income received','Хүлээн авсан орлого'),
     plannedNet:t('Planned net','Төлөвлөсөн ашиг'),actualNet:t('Received minus paid','Орлогоос төлсөн дүнг хассан нь'),
     financial:t('Financial summary','Санхүүгийн тойм'),draft:t('Private draft','Хувийн ноорог'),
     ready:t('Ready for review','Хянахад бэлэн'),empty:t('No saved budget','Хадгалсан төсөв алга')
   };
   const select=plans.length?`<label>${label.plan}<select name="plan">
     ${c?'':'<option value="">—</option>'}
     ${plans.map(x=>`<option value="${e(x.p.id)}" ${x===c?'selected':''}>${date(x.day)} · ${e(x.title)}${reports.has(x.p.id)?' · '+label[reports.get(x.p.id).status]:''}</option>`).join('')}
   </select></label>`:'';
   const bindPick=()=>{
     const node=q('select[name=plan]');
     if(node)node.onchange=()=>{const next=node.value;node.value=c?.p.id||'';if(next)go(route,next)};
   };
   if(!c){
     root.innerHTML=`<div class="stack"><h1>${heading}</h1><section class="panel stack">${select}
       <p class="muted">${id?t('This plan is unavailable.','Энэ төлөвлөгөө олдсонгүй.'):
         event?t('Plan an event to start its report.','Тайлан бичихийн тулд арга хэмжээ төлөвлөнө үү.'):
         t('Plan a course to start its report.','Тайлан бичихийн тулд сургалт төлөвлөнө үү.')}</p></section></div>`;
     bindPick();return;
   }
   const p=c.p,old=reports.get(p.id),b=c.budget;
   CEO[current]=p.id;
   const initial=old||{date:c.day,location:p.venue||b?.plan.location||'',attendance:b?.result?b.result.paid+b.result.free:null,
     outcomes:p.outcome||b?.result?.notes||''};
   const agreements=(s.travel?.items||[]).filter(x=>x.course===p.id);
   if(!old&&agreements.length){
     const recipients=[...new Set(agreements.map(a=>a.recipient).filter(Boolean))];
     const places=[...new Set(agreements.map(a=>a.location).filter(Boolean))];
     if(recipients.length===1)initial.recipient=recipients[0];
     if(!initial.location&&places.length===1)initial.location=places[0];
   }
   const fields=['cost','paid','income','received','plannedNet','actualNet'];
   const live=CEO.courseMoney(s,c);
   const latest=live?Object.fromEntries(fields.map(k=>[k,live[k]])):null;
   const changed=old&&fields.some(k=>old.finance?.[k]!==latest?.[k]);
   let figures=old?old.finance:latest,update=!old,dirty=false,saving=false;
   const input=(k,type='text',extra='')=>`<label>${label[k]}<input name="${k}" type="${type}" value="${e(initial[k])}" ${type==='text'?'maxlength="240"':''} ${extra}></label>`;
   const notes=(k,max=4000)=>`<label>${label[k]}<textarea name="${k}" rows="3" maxlength="${max}">${e(initial[k])}</textarea></label>`;
   const people=[...new Set([...s.hr.records.filter(r=>r.active),...s.people].map(x=>x.name))];
   const headingText=old?label[old.status]:t('New report','Шинэ тайлан');
   root.innerHTML=`<section class="rc stack">
     <div class="row"><h1>${heading}</h1><div class="actions">
       ${old?.status==='ready'?`<button data-inbox>${icon('list')}${t('Report inbox','Тайлангийн хайрцаг')}</button>`:''}
       <button data-text>${icon('download')}${t('Save text','Текст хадгалах')}</button>
       <button data-print>${t('Print / PDF','Хэвлэх / PDF')}</button></div></div>
     <div class="panel rc-pick">${select}<div><span class="chip ${old?.status==='ready'?'good':''}">${headingText}</span>
       ${old?`<small class="muted">v${old.rev} · ${date(old.updated)}</small>`:''}</div></div>
     <form class="rc-form stack">
       <div class="rc-columns">
         <div class="panel stack">
           <div class="grid2">${input('date','date','required')}${input('location')}
             ${input('attendance','number','min="0" max="9007199254740991" step="1"')}${input('recipient')}</div>
           ${agreements.length?`<details class="rc-duties" open><summary>${t('Reporting requirements','Тайлангийн шаардлага')} · ${agreements.length}</summary>
             ${agreements.map(a=>`<div><div class="row"><b>${e(a.name)}</b><span>${date(a.reportDue)}</span></div>
             <small>${a.role==='teacher'?t('Teacher','Багш'):t('Staff','Ажилтан')} → ${e(a.recipient)}</small><p>${e(a.report)}</p></div>`).join('')}
           </details>`:''}
           ${notes('outcomes')}${notes('lessons')}
         </div>
         <div class="stack">
           <section class="panel stack">
             <h2>${label.financial} · ₮</h2><div data-figures></div>
             <div data-change ${changed?'':'hidden'}><p class="muted">${t('The budget has changed since the last save.','Сүүлд хадгалснаас хойш төсөв өөрчлөгдсөн байна.')}</p>
               <button type="button" class="small" data-update>${icon('refresh')}${t('Use latest figures','Шинэ дүн авах')}</button></div>
           </section>
           <section class="panel stack">${notes('followup',2000)}
             <div class="grid2">${input('owner','text','list="rc-people"')}${input('deadline','date')}</div>
             <datalist id="rc-people">${people.map(name=>`<option value="${e(name)}"></option>`).join('')}</datalist>
           </section>
         </div>
       </div>
       <div class="panel row rc-foot">
         <div><p>${t('Ready reports appear in AI agents → Report inbox. Nothing is sent automatically.','Хянахад бэлэн тайлан AI агентууд → Тайлангийн хайрцагт харагдана. Автоматаар илгээхгүй.')}</p>
           <small class="muted" data-note role="status"></small></div>
         <div class="actions"><button type="submit" data-save="draft">${t('Save draft','Ноорог хадгалах')}</button>
           <button type="submit" class="primary" data-save="ready">${icon('check')}${label.ready}</button></div>
       </div>
     </form>
   </section>`;
   bindPick();
   const form=q('form.rc-form'),f=form.elements;
   if(q('[data-inbox]'))q('[data-inbox]').onclick=()=>go('reportinbox');
   const drawFigures=()=>{
     q('[data-figures]').innerHTML=figures?fields.map(k=>`<div class="rc-amount"><span>${label[k]}</span>
       <b class="${figures[k]<0?'bad':''}">${money(figures[k])}</b></div>`).join(''):`<small class="muted">${label.empty}</small>`;
   };
   drawFigures();
   const mark=(edited=true)=>{
     dirty=edited;
     q('[data-text]').disabled=q('[data-print]').disabled=!old||dirty;
     q('[data-note]').textContent=dirty||!old?t('Save to enable printing and export.','Хэвлэх, экспортлохын өмнө хадгална уу.'):
       t('Printing and export use the saved version.','Хадгалсан хувилбарыг хэвлэж, экспортолно.');
   };
   mark(false);
   CEO.unsaved=()=>dirty;
   CEO.beforeLeave=()=>!saving&&(!dirty||confirm(t('Leave without saving this report?','Тайланг хадгалалгүй гарах уу?')));
   q('[data-update]').onclick=()=>{figures=latest;update=true;drawFigures();q('[data-change]').hidden=true;mark()};
   form.oninput=()=>mark();
   form.onsubmit=async ev=>{
     ev.preventDefault();
     if(saving)return;
     const status=ev.submitter?.dataset.save||'draft';
     const data=Object.fromEntries(new FormData(form));
     const next=['followup','owner','deadline'];
     if(status==='ready'){
       const required=['location','attendance','recipient','outcomes','lessons'];
       if(next.some(k=>data[k].trim()))required.push(...next);
       const missing=required.find(k=>!data[k].trim());
       if(missing){f[missing].focus();toast(t('Complete this field','Энэ талбарыг бөглөнө үү')+' · '+label[missing]);return}
     }
     data.attendance=data.attendance===''?null:Number(data.attendance);
     saving=true;form.inert=true;
     try{
       await api({action:'recap.save',plan:p.id,rev:old?.rev||0,status,...data,refreshFigures:update,expectedFigures:figures});
       if(!form.isConnected)return;
       dirty=false;await refresh();
       toast(status==='ready'?t('Saved in Report inbox','Тайлангийн хайрцагт хадгаллаа'):t('Draft saved','Ноорог хадгаллаа'));
     }catch(err){toast(err.message)}
     finally{saving=false;form.inert=false}
   };
   if(!old)return;
   const lines=[heading,old.title,label[old.status]+' · v'+old.rev+' · '+date(old.updated),'',
      ...['date','location','attendance','recipient','outcomes','lessons','followup','owner','deadline'].map(k=>
        label[k]+' · '+(k==='date'||k==='deadline'?date(old[k]):old[k]===0?'0':old[k]||'—')),
      '',label.financial+' · MNT',...(old.finance?fields.map(k=>label[k]+' · '+money(old.finance[k])):[label.empty])];
   q('[data-text]').onclick=()=>save('Oyudent-'+kind+'-'+old.date+'-'+p.id.slice(0,8)+'-v'+old.rev+'.txt','\ufeff'+lines.join('\r\n'),'text/plain;charset=utf-8');
   q('[data-print]').onclick=()=>{
     const page=document.createElement('article');page.id='rc-print';
     lines.forEach((text,i)=>{
       const line=document.createElement(i===0?'h1':i===1||i===14?'h2':'p');
       line.textContent=text;page.append(line);
     });
     document.body.append(page);document.body.classList.add('rc-printing');
     try{window.print()}finally{page.remove();document.body.classList.remove('rc-printing')}
   };
 }
})();
