/* Private staff planning. Hours here never modify the payroll or attendance register. */
(()=>{
 'use strict';
 let returning;
 const uid=()=>{
   const a=crypto.getRandomValues(new Uint8Array(16));
   a[6]=64|(a[6]&15); a[8]=128|(a[8]&63);
   return Array.from(a,(x,i)=>([4,6,8,10].includes(i)?'-':'')+x.toString(16).padStart(2,'0')).join('');
 };
 CEO.pages.staffwork=({s,root,t,esc:e,today,date,num,modal,close,api,toast,go,refresh,icon,csv,id})=>{
   if(!s.user.admin)return;
   const kinds={shift:t('Shift','Ээлж'),onboarding:t('Onboarding','Шинэ ажилтны хөтөлбөр'),training:t('Training','Сургалт'),
     certificate:t('Certificate','Сертификат'),checkin:t('Performance check-in','Гүйцэтгэлийн уулзалт')};
   const statuses={planned:t('Open','Хүлээгдэж буй'),done:t('Completed','Дууссан'),cancelled:t('Cancelled','Цуцалсан')};
   const categoryIcon={shift:'timesheets',onboarding:'people',training:'course',certificate:'agreements',checkin:'reviews'};
   const roster=[...s.hr.records].sort((a,b)=>a.name.localeCompare(b.name));
   const active=roster.filter(p=>p.active), employees=new Map(roster.map(r=>[r.person,r]));
   const entries=s.staffwork.items, isShift=r=>r.type==='shift', isCert=r=>r.type==='certificate';
   const q=sel=>root.querySelector(sel);
   const open=r=>r.status==='planned', overdue=r=>r.date<today&&open(r);
   const future=n=>new Date(Date.parse(today)+86400000*n).toISOString().slice(0,10);
   const weekEnd=future(6), monthEnd=future(30);
   const expiring=r=>isCert(r)&&open(r)&&r.date<=monthEnd;
   const weekly=r=>isShift(r)&&r.status!=='cancelled'&&r.date>=today&&r.date<=weekEnd;
   const onLeave=r=>isShift(r)&&r.status!=='cancelled'&&s.hr.leave.some(l=>l.person===r.person&&l.status==='approved'&&r.date>=l.start&&r.date<=l.end);
   const desc=r=>employees.get(r.person)||{name:t('Inactive employee','Идэвхгүй ажилтан'),dept:'',code:'',active:false};
   const fullName=p=>[p.name,p.code,p.dept].filter(Boolean).join(' · ');
   const options=(pairs,selected)=>pairs.map(([key,value])=>`<option value="${e(key)}" ${key===selected?'selected':''}>${e(value)}</option>`).join('');
   const empOptions=people=>people.map(p=>[p.person,fullName(p)]);
   const saved=returning?.owner===s.user.id?returning:null;
   returning=null;
   const all=t('All items','Бүх бүртгэл'), allPeople=t('All employees','Бүх ажилтан'), allTypes=t('All types','Бүх төрөл');
   const labels={person:t('Employee','Ажилтан'),type:t('Category','Төрөл'),date:t('Date','Огноо'),status:t('Status','Төлөв'),
     title:t('Title','Гарчиг'),start:t('Start','Эхлэх цаг'),end:t('End','Дуусах цаг'),note:t('Notes','Тэмдэглэл'),
     breakMinutes:t('Break (minutes)','Завсарлага (минут)'),hours:t('Planned hours','Төлөвлөсөн цаг')};
   const initial={owner:s.user.id,person:employees.has(id)?id:'',type:'',view:'all',query:''};
   const f=saved||{...initial};
   const views={all,open:t('Open items','Хүлээгдэж буй'),week:t('Shifts · next 7 days','Ээлж · ирэх 7 хоног'),
     due:t('Overdue','Хугацаа хэтэрсэн'),expiry:t('Expiring or expired','Хугацаа дуусах, дууссан'),done:statuses.done,cancelled:statuses.cancelled};
   const chosen=r=>({all:true,week:weekly(r),open:open(r),due:overdue(r),expiry:expiring(r),done:r.status==='done',cancelled:r.status==='cancelled'})[f.view];
   const h=t('h','цаг');
   const dateLabel=kind=>kind==='certificate'?t('Expiration date','Дуусах огноо'):['training','onboarding'].includes(kind)?t('Due date','Гүйцэтгэх огноо'):labels.date;
   const flag=r=>!open(r)?statuses[r.status]:overdue(r)?(isCert(r)?t('Expired','Дууссан'):views.due):
     expiring(r)?t('Expires in 30 days or less','30 хоногийн дотор дуусна'):r.date===today?t('Today','Өнөөдөр'):statuses.planned;
   const warning=r=>onLeave(r)?t('Overlaps approved leave','Батлагдсан чөлөөтэй давхцсан'):'';
   const setFilter=(selector,attribute,value)=>{
     const el=q(selector);el.value=value;
     el.oninput=()=>{f[attribute]=el.value;draw()};
   };
   root.innerHTML=`<section class="stack sw">
     <div class="row intro"><div><h1>${t('Staff planner','Ажлын төлөвлөгөө')}</h1>
       <p class="muted">${t('Plan shifts, training and employee follow-ups.','Ээлж, сургалт болон уулзалтаа төлөвлөнө үү.')}</p></div>
       <div class="actions"><button data-sw-export>${icon('download')}${t('Export CSV','CSV татах')}</button>
       <button class="primary" data-sw-add>${icon('plus')}${t('Add item','Бүртгэл нэмэх')}</button></div></div>
     <div class="grid4 sw-stats"></div>
     <section class="panel stack">
       <div class="row"><h2>${t('Schedule & deadlines','Хуваарь, хугацаа')}</h2><button class="ghost small" data-sw-reset>${t('Clear filters','Шүүлтүүр арилгах')}</button></div>
       <div class="sw-tools">
        <input type="search" aria-label="${t('Search schedule','Хуваарь хайх')}" placeholder="${t('Name, team, title…','Нэр, хэлтэс, гарчиг…')}">
        <select data-sw-person aria-label="${labels.person}">${options([['',allPeople],...empOptions(roster)],f.person)}</select>
        <select data-sw-type aria-label="${labels.type}">${options([['',allTypes],...Object.entries(kinds)],f.type)}</select>
        <select data-sw-view aria-label="${t('Show','Харуулах')}">${options(Object.entries(views),f.view)}</select>
       </div>
       <div class="row"><small class="muted" data-sw-count aria-live="polite"></small>
        <small class="muted">${t('Scheduled hours do not change timesheets or pay.','Төлөвлөсөн цаг нь цагийн бүртгэл болон цалинд нөлөөлөхгүй.')}</small></div>
       <div data-sw-list></div>
     </section>
   </section>`;
   const exportBtn=q('[data-sw-export]'),addBtn=q('[data-sw-add]');
   function bind(){
     setFilter('.sw-tools input','query',f.query);
     setFilter('[data-sw-person]','person',f.person);
     setFilter('[data-sw-type]','type',f.type);
     setFilter('[data-sw-view]','view',f.view);
   }
   bind();
   q('[data-sw-reset]').onclick=()=>{Object.assign(f,initial,{person:''});bind();draw()};
   addBtn.onclick=()=>active.length?editor():go('hr');
   if(!active.length)addBtn.textContent=t('Add employee','Ажилтан нэмэх');
   function draw(){
     const search=f.query.trim().toLocaleLowerCase();
     const subset=entries.filter(r=>(!f.person||r.person===f.person)&&
       (!search||[fullName(desc(r)),r.title,r.note,kinds[r.type]].join(' ').toLocaleLowerCase().includes(search)));
     const shifts=subset.filter(weekly);
     const toMins=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
     const minutes=shifts.reduce((n,r)=>n+toMins(r.end)-toMins(r.start)-r.breakMinutes,0);
     const tiles=[
       ['week',num(Math.round(minutes/60*100)/100)+' '+h,'timesheets','jade'],
       ['open',num(subset.filter(open).length),'list','blue'],
       ['due',num(subset.filter(overdue).length),'calendar','lilac'],
       ['expiry',num(subset.filter(expiring).length),'agreements','gold']
     ];
     q('.sw-stats').innerHTML=tiles.map(([k,v,ic,tint])=>`<button class="panel sw-stat" data-view="${k}" aria-pressed="${f.view===k&&!f.type}">
       <span><small>${views[k]}</small><strong>${v}</strong></span><i class="badgeicon ${tint}">${icon(ic)}</i></button>`).join('');
     root.querySelectorAll('.sw-stat').forEach(b=>b.onclick=()=>{f.view=f.view===b.dataset.view&&!f.type?'all':b.dataset.view;f.type='';bind();draw()});
     const rows=subset.filter(r=>(!f.type||f.type===r.type)&&chosen(r)).sort((a,b)=>
       Number(open(b))-Number(open(a)) || (open(a)?1:-1)*a.date.localeCompare(b.date) || (a.start||'').localeCompare(b.start||''));
     q('[data-sw-count]').textContent=num(rows.length)+' / '+num(entries.length)+' · '+t('Open items first','Хүлээгдэж буйг эхэнд');
     q('[data-sw-list]').innerHTML=rows.map((r,i)=>{
       const p=desc(r);
       return `<article class="sw-item">
         <div class="sw-label"><span class="badgeicon ${isShift(r)?'jade':isCert(r)?'gold':'blue'}">${icon(categoryIcon[r.type])}</span>
         <div><small>${kinds[r.type]} · v${r.rev}</small><b>${e(r.title)}</b></div></div>
         <div><b>${e(p.name)}</b><small>${e([p.code,p.dept].filter(Boolean).join(' · '))}</small></div>
         <div><b>${date(r.date)}</b><small>${isShift(r)?e(r.start)+' – '+e(r.end)+' · '+num(r.hours)+' '+h:dateLabel(r.type)}</small></div>
         <div><span class="chip ${overdue(r)?'bad':r.status==='done'?'good':expiring(r)?'gold':''}">${flag(r)}</span></div>
         <button class="small" data-sw-index="${i}">${p.active?t('Edit','Засах'):t('View','Харах')}</button>
         ${warning(r)?`<small class="bad sw-extra">${warning(r)}</small>`:''}
         ${r.note?`<p class="sw-extra">${e(r.note)}</p>`:''}
       </article>`;
     }).join('')||`<div class="sw-empty muted">${icon('calendar')}<b>${entries.length?t('No matching items','Тохирох бүртгэл алга'):t('Add the first shift or deadline.','Эхний ээлж эсвэл хугацааг оруулна уу.')}</b></div>`;
     root.querySelectorAll('[data-sw-index]').forEach(b=>b.onclick=()=>editor(rows[Number(b.dataset.swIndex)]));
     exportBtn.disabled=!rows.length;
     exportBtn.onclick=()=>csv('Oyudent-staff-planner-'+today,[
       [labels.person,t('Code','Код'),t('Department','Хэлтэс'),labels.type,labels.title,labels.date,labels.start,labels.end,
        labels.breakMinutes,labels.hours,labels.status,t('Alert','Сануулга'),labels.note,t('Revision','Хувилбар'),'ID'],
       ...rows.map(r=>[desc(r).name,desc(r).code,desc(r).dept,kinds[r.type],r.title,r.date,r.start,r.end,r.breakMinutes,r.hours,statuses[r.status],
         [flag(r)!==statuses[r.status]?flag(r):'',warning(r)].filter(Boolean).join(' · '),r.note,r.rev,r.id])
     ]);
   }
   function editor(old){
     const person=old?.person||(employees.get(f.person)?.active?f.person:active[0].person);
     const employee=employees.get(person);
     const viewOnly=!!old&&!employee?.active;
     const key=old?.id||uid();
     const kind=old?.type||f.type||(f.view==='expiry'?'certificate':'shift');
     const box=modal(old?t('Planner item','Ажлын бүртгэл'):t('Add item','Бүртгэл нэмэх'),`
      <form class="stack">
       <div class="grid2">
       <label>${labels.person}<select name="person" ${old?'disabled':''}>${options(old?[[person,fullName(desc(old))]]:empOptions(active),person)}</select></label>
       <label>${labels.type}<select name="type" ${old?'disabled':''}>${options(Object.entries(kinds),kind)}</select></label>
       <label class="wide">${labels.title}<input name="title" maxlength="140" required value="${e(old?.title)}"></label>
       <label><span data-day></span><input type="date" name="date" value="${e(old?.date||today)}" required></label>
       <label>${labels.status}<select name="status">${options(Object.entries(statuses),old?.status||'planned')}</select></label></div>
       <fieldset class="sw-shift"><div class="grid3">
         <label>${labels.start}<input type="time" name="start" value="${e(old?.start||'09:00')}" required></label>
         <label>${labels.end}<input type="time" name="end" value="${e(old?.end||'18:00')}" required></label>
         <label>${labels.breakMinutes}<input type="number" step="1" min="0" max="1439" name="breakMinutes" required value="${e(old?.breakMinutes??60)}"></label>
       </div><small data-calc aria-live="polite"></small></fieldset>
       <small data-hint class="muted"></small>
       <label>${labels.note}<textarea name="note" maxlength="1600" rows="3" placeholder="${t('Outcome or next step','Үр дүн эсвэл дараагийн алхам')}">${e(old?.note)}</textarea></label>
       <small class="muted">${t('These notes are included in manager files. Leave out personal or clinical details.','Тэмдэглэл менежерийн файлд орно. Хувийн болон эмнэлгийн мэдээлэл бүү оруулна уу.')}</small>
       <p class="bad" role="alert" hidden></p>
       ${viewOnly?`<p>${t('This employee is inactive.','Энэ ажилтан идэвхгүй байна.')}</p>`:`<button class="primary">${t('Save item','Хадгалах')}</button>`}
      </form>`);
     const form=box.querySelector('form'), get=k=>form.elements.namedItem(k);
     const group=box.querySelector('fieldset'),hint=box.querySelector('[data-hint]'),alert=box.querySelector('[role=alert]');
     function adjust(){
       const kind=get('type').value;
       box.querySelector('[data-day]').textContent=dateLabel(kind);
       group.hidden=group.disabled=kind!=='shift';
       if(kind==='shift'){
         const minutes=(get('end').valueAsNumber-get('start').valueAsNumber)/60000-get('breakMinutes').valueAsNumber;
         box.querySelector('[data-calc]').textContent=minutes>0?labels.hours+' · '+num(Math.round(minutes/60*100)/100)+' '+h:
           t('Check the shift times and break.','Ээлжийн цаг, завсарлагаа шалгана уу.');
       }
       const overlap=onLeave({type:kind,status:get('status').value,person:get('person').value,date:get('date').value});
       hint.className=overlap?'bad':'muted';
       hint.textContent=overlap?t('This shift overlaps approved leave. Review the schedule.','Ээлж баталсан чөлөөтэй давхцаж байна. Хуваариа шалгана уу.'):
        kind==='certificate'?t('Open certificates are flagged from 30 days before expiry. Mark the old record complete when renewed.','Дуусахаас 30 хоногийн өмнө сануулна. Сунгавал өмнөх бүртгэлийг дууссан гэж тэмдэглэнэ үү.'):
        kind==='shift'?t('Use one day per shift. Enter actual hours in Timesheets.','Ээлж нэг өдөрт багтана. Бодит цагийг цагийн бүртгэлд оруулна уу.'):
        t('Open items appear overdue after the selected date.','Товлосон өдөр өнгөрвөл хугацаа хэтэрсэн гэж харагдана.');
     }
     form.oninput=adjust;adjust();
     if(viewOnly){form.querySelectorAll('input,select,textarea').forEach(el=>el.disabled=true);form.onsubmit=event=>event.preventDefault();return}
     form.onsubmit=async event=>{
        event.preventDefault();const btn=form.querySelector('button');btn.disabled=true;alert.hidden=true;
        const data=Object.fromEntries(new FormData(form));
        data.person=get('person').value;data.type=get('type').value;
        if(data.type==='shift')data.breakMinutes=Number(data.breakMinutes);
        try{
          await api({...data,action:'staffwork.save',id:key,rev:old?.rev||0});
          if(!root.isConnected)return;
          returning=old?{...f}:{...initial,person:data.person};close();await refresh();toast(t('Planner item saved','Бүртгэл хадгалагдлаа'));
        }catch(err){btn.disabled=false;alert.textContent=err.message;alert.hidden=false}
     };
   }
   draw();
 };
})();
