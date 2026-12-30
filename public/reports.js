/* The local report inbox brings ready course and event reports together for the CEO. */
(()=>{
 'use strict';
 CEO.recapIndex=({root,s,t,esc:e,date,icon,go})=>{
   const area=root.querySelector('[data-recap-index]');
   if(!area||!s.user.admin||s.manager)return;
   const reports=(s.recap?.items||[]).filter(r=>r.status==='ready').sort((a,b)=>b.updated.localeCompare(a.updated));
   const summary=t('Courses & events','Сургалт, арга хэмжээ');
   const hint=t('Ready reports are saved here. The recipient is for your reference. Share a downloaded copy manually.','Бэлэн тайланг энд хадгална. Хүлээн авагчийн нэр нь тэмдэглэл тул татсан файлаа өөрөө дамжуулна уу.');
   area.innerHTML=`<section class="panel stack">
     <div class="row"><h2>${summary} · ${reports.length}</h2><div class="actions">
       <button class="small" data-new="coursereport">${icon('course')}${t('Course report','Сургалтын тайлан')}</button>
       <button class="small" data-new="eventreport">${icon('calendar')}${t('Event report','Арга хэмжээний тайлан')}</button>
     </div></div>
     <p class="muted">${hint}</p>
     ${reports.length?`<div class="tablewrap"><table><thead><tr>
        <th>${t('Date held','Болсон огноо')}</th><th>${t('Report','Тайлан')}</th>
        <th>${t('Intended recipient','Хүлээн авагч')}</th><th>${t('Delivery','Илгээлт')}</th>
       </tr></thead><tbody>${reports.map(r=>`<tr><td>${date(r.date)}</td>
        <td><button class="small ghost" data-recap="${e(r.plan)}">${icon(r.kind==='event'?'calendar':'course')}${e(r.title)} ${icon('arrow')}</button></td>
        <td>${e(r.recipient)}</td><td>${t('Saved locally','Дотоод хадгалалт')}</td></tr>`).join('')}</tbody></table></div>`:
       `<p>${t('Choose Ready for review on a course or event report to list it here.','Сургалт эсвэл арга хэмжээний тайланг хянахад бэлэн болгосноор энд харагдана.')}</p>`}
   </section>`;
   area.querySelectorAll('[data-new]').forEach(b=>b.onclick=()=>go(b.dataset.new));
   area.querySelectorAll('[data-recap]').forEach(b=>b.onclick=()=>{
     const item=reports.find(r=>r.plan===b.dataset.recap);
     go(item.kind==='event'?'eventreport':'coursereport',item.plan);
   });
 };
})();
