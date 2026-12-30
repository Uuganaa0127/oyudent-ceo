/* Private overseas agreement drafts. Print and Word both use a saved server revision. */
(()=>{
'use strict';
const selected=new Map();
CEO.pages.travel=ctx=>{
 const {s,root,t,esc:e,id,api,go,refresh,close,modal,toast,save,date,money,icon,today}=ctx;
 if(!s.user.admin||s.manager)return;
 const {items,templates,payers}=s.travel;
 const courses=s.workflow.projects.filter(p=>p.courseDate&&!p.isEvent).sort((a,b)=>a.courseDate.localeCompare(b.courseDate));
 const direct=items.find(a=>a.id===id);
 const course=courses.find(c=>c.id===(direct?.course||id||CEO.currentCourse))||courses.find(c=>c.courseDate>=today)||courses[0];
 const opt=(entries,key)=>entries.map(([k,v])=>`<option value="${e(k)}" ${key===k?'selected':''}>${e(v)}</option>`).join('');
 const L={title:t('Overseas agreements','Гадаад сургалтын гэрээ'),teacher:t('Teacher','Багш'),staff:t('Staff','Ажилтан'),
   draft:t('Draft','Ноорог'),review:t('In review','Хянаж байна'),signed:t('Signed separately','Тусад нь гарын үсэг зурсан'),
   cancel:t('Cancel','Цуцлах'),report:t('Post-trip report','Томилолтын дараах тайлан'),due:t('Report due','Тайлан өгөх огноо'),
   recipient:t('Submit report to','Тайлан хүлээн авах хүн'),airfare:t('Airfare','Нислэг'),lodging:t('Lodging','Байр'),
   allowance:t('Daily allowance','Томилолтын мөнгө'),notes:t('Additional terms','Нэмэлт нөхцөл'),work:t('Responsibilities','Хүлээх үүрэг'),
   teacherFee:t('Teaching fee','Багшийн хөлс'),staffFee:t('Course fee','Сургалтын төлбөр'),
   reviewBtn:t('Mark for review','Хянах төлөвт оруулах'),sign:t('Record signed copy','Гарын үсэгтэй хувийг бүртгэх'),
   safety:t('These records stay on this computer. No message, signature or payment is sent.','Бүртгэл энэ компьютерт хадгалагдана. Мессеж, гарын үсэг, төлбөр илгээхгүй.')};
 const heading=`<div><h1>${L.title}</h1><p class="muted">${L.safety}</p></div>`;
 if(!course){
   root.innerHTML=`<div class="stack trv">${heading}<div class="panel stack"><h2>${t('Plan a course first','Эхлээд сургалт төлөвлөнө үү')}</h2><div><button class="primary">${t('Plan course','Сургалт төлөвлөх')}</button></div></div></div>`;
   root.querySelector('button').onclick=()=>go('yearplan','new');return;
 }
 CEO.currentCourse=course.id;
 const rows=items.filter(a=>a.course===course.id);
 if(direct)selected.set(course.id,direct.id);
 const ref=x=>({id:x.id,rev:x.rev});
 const payer=key=>t(...payers[key]);
 const field=(label,value)=>`<div><small class="muted">${label}</small><strong>${e(value)}</strong></div>`;
 const btn=(key,label,cls='small')=>`<button type="button" class="${cls}" data-travel="${key}">${label}</button>`;
 const q=sel=>root.querySelector(sel);
 function draw(){
   const a=rows.find(x=>x.id===selected.get(course.id))||rows[0];
   const signed=a?.status==='signed';
   root.innerHTML=`<section class="stack trv">
     ${heading}
     <div class="row trv-tools"><label>${t('Course','Сургалт')}<select data-course>${opt(courses.map(c=>[c.id,c.courseDate+' · '+c.title]),course.id)}</select></label>
       <div class="actions">${btn('teacher',icon('plus')+L.teacher,'primary')}${btn('staff',icon('plus')+L.staff,'primary')}</div>
     </div>
     <div class="trv-layout">
       <section class="panel trv-list"><h2>${t('Agreements','Гэрээнүүд')} · ${rows.length}</h2>
        ${rows.map(x=>`<button type="button" data-select="${x.id}" aria-pressed="${a.id===x.id}">
         <strong>${e(x.name)}</strong><small>${L[x.role]} · ${L[x.status]}</small><small>${e(x.location)} · ${date(x.start)}</small></button>`).join('')||
           `<p class="muted">${t('No agreements for this course yet.','Энэ сургалтад гэрээ бүртгээгүй байна.')}</p>`}
       </section>
       <section class="panel stack trv-preview">${a?`
         <div class="row"><div><small class="muted">${L[a.role]} · ${a.lang.toUpperCase()} · v${a.rev}</small><h2>${e(a.name)}</h2></div>
           <span class="chip ${signed?'good':''}">${L[a.status]} ${signed?date(a.signedDate):''}</span></div>
         ${a.courseDate!==course.courseDate||a.courseTitle!==course.title?`<p class="bad">${t('The course name or date has changed. Check this saved agreement before using it.','Сургалтын нэр эсвэл огноо өөрчлөгдсөн тул гэрээгээ шалгана уу.')}</p>`:''}
         <div class="actions">${signed?'':btn('edit',t('Edit draft','Ноорог засах'))}
           ${btn('word',icon('download')+'Word')}${btn('print',t('Print / PDF','Хэвлэх / PDF'))}
           ${a.status==='draft'?btn('review',L.reviewBtn,'primary small'):a.status==='review'?btn('signed',L.sign,'primary small'):btn('copy',t('New draft from copy','Хуулбараас ноорог үүсгэх'))}</div>
         <div class="trv-facts">
           ${field(t('Company','Компани'),a.company)}${field(t('Course','Сургалт'),a.courseTitle+' · '+date(a.courseDate))}
           ${field(t('Host and location','Хүлээн авагч ба байршил'),a.host+' · '+a.location)}${field(t('Travel dates','Аяллын хугацаа'),date(a.start)+' – '+date(a.end))}
         </div>
         <div><h3>${L.work}</h3><p>${e(a.responsibilities)}</p></div>
         <div class="trv-facts">${field(L[a.role+'Fee'],money(a.fee))}${['airfare','lodging','allowance'].map(k=>field(L[k],payer(a[k]))).join('')}</div>
         <div class="trv-report"><h3>${L.report}</h3><p>${e(a.report)}</p>
           <div class="row"><strong>${e(a.recipient)} · ${date(a.reportDue)}</strong>${btn('report',t('Course report','Сургалтын тайлан')+icon('arrow'))}</div></div>
         ${a.notes?`<div><h3>${L.notes}</h3><p>${e(a.notes)}</p></div>`:''}
       `:`<div class="trv-empty">${icon('agreements')}<h2>${t('Choose a role to start a draft','Гэрээний төрлөө сонгоно уу')}</h2>
          <p>${t('Teacher covers course delivery and feedback. Staff covers attending training and sharing what was learned.','Багшийн гэрээнд хичээл заах, санал нэгтгэх ажлыг тусгана. Ажилтны гэрээнд сургалтад сууж, мэдлэгээ хуваалцах ажлыг тусгана.')}</p></div>`}</section>
     </div></section>`;
   q('[data-course]').onchange=event=>go('travel',event.target.value);
   root.querySelectorAll('[data-select]').forEach(b=>b.onclick=()=>{selected.set(course.id,b.dataset.select);draw()});
   root.querySelectorAll('[data-travel]').forEach(b=>b.onclick=async()=>{
     const k=b.dataset.travel;
     if(k==='teacher'||k==='staff')return edit(k);
     if(k==='edit'||k==='copy')return edit(a.role,a,k==='copy');
     if(k==='report')return go('coursereport',course.id);
     if(k==='signed')return signedForm(a);
     b.disabled=true;
     try{
       if(k==='review'){await api({action:'travel.status',...ref(a),status:'review'});await refresh()}
       if(k==='word'){
         const result=await api({action:'travel.docx',...ref(a)});
         save('Overseas-'+a.role+'-'+a.id.slice(0,8)+'-v'+a.rev+'.docx',Uint8Array.from(atob(result.document),ch=>ch.charCodeAt(0)),
             'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
       }
       if(k==='print'){
         const {sections}=await api({action:'travel.print',...ref(a)});
         if(!root.isConnected)return;
         const page=document.createElement('article');page.id='travel-print';
         page.innerHTML=sections.map(([label,value],i)=>`<section><h${i?3:1}>${e(label)}</h${i?3:1}><p>${e(value)}</p></section>`).join('');
         document.body.append(page);document.body.classList.add('travel-printing');
         try{window.print()}finally{page.remove();document.body.classList.remove('travel-printing')}
       }
     }catch(err){toast(err.message)}finally{b.disabled=false}
   });
 }
 const input=(name,label,value='',type='text',attrs='')=>`<label>${label}<input required name="${name}" type="${type}" maxlength="240" value="${e(value)}" ${attrs}></label>`;
 function editor(heading,body,submit,payload){
   const box=modal(heading,`<form class="stack trv-editor">${body}<p class="bad" role="alert" hidden></p>
     <div class="actions"><button type="button" data-cancel>${L.cancel}</button><button class="primary" type="submit">${submit}</button></div></form>`);
   const form=box.querySelector('form'),button=box.querySelector('[type=submit]'),error=box.querySelector('[role=alert]');
   box.querySelector('[data-cancel]').onclick=close;
   form.onsubmit=async ev=>{
     ev.preventDefault();if(button.disabled)return;
     button.disabled=true;error.hidden=true;
     try{
       const result=await api(payload(Object.fromEntries(new FormData(form))));
       selected.set(course.id,result.id);
       if(form.isConnected){close();await refresh();toast(t('Saved locally','Дотоодод хадгаллаа'))}
     }catch(err){error.textContent=err.message;error.hidden=false;button.disabled=false}
   };
   return form;
 }
 function signedForm(a){
   editor(L.sign,`<h3>${e(a.name)} · ${e(a.courseTitle)}</h3><p>${t('Use this only if an agreement was signed outside the app. Saving locks this record.','Гэрээнд тусад нь гарын үсэг зурсан үед л бүртгэнэ. Хадгалсны дараа уг бүртгэл түгжигдэнэ.')}</p>
     ${input('signedDate',t('Signature date','Гарын үсэг зурсан огноо'),today,'date','max="'+today+'"')}`,L.sign,
     data=>({action:'travel.status',...ref(a),status:'signed',signedDate:data.signedDate}));
 }
 function edit(role,old=null,copy=false){
   const lang=old?.lang||t('en','mn'),defaults=templates[lang][role];
   const roster=s.hr.records.filter(p=>p.active).map(p=>[p.person,[p.name,p.code,p.dept].filter(Boolean).join(' · ')]);
   if(old?.person&&!roster.some(([id])=>id===old.person))roster.push([old.person,old.name]);
   const nameEntry=t('Enter a name','Нэр оруулах');
   const text=(k,max=4000)=>`<label>${L[k]}<textarea name="${k}" rows="3" maxlength="${max}" ${k==='notes'?'':'required'}>${e(old?.[k]??defaults[k]??'')}</textarea></label>`;
   const form=editor(L[role]+' · '+L.title,`
     <h3>${e(course.title)} · ${date(course.courseDate)}</h3>
     <div class="grid2"><label>${t('Document language','Гэрээний хэл')}<select name="lang">${opt([['en','English'],['mn','Монгол']],lang)}</select></label>
       ${input('company',t('Company','Компани'),old?.company||'Oyudent LLC')}</div>
     <div class="grid2"><label>${L[role]}<select name="person">${opt([['',nameEntry],...roster],old?.person||'')}</select></label>
       ${input('name',t('Full name','Овог нэр'),old?.person?'':old?.name||'')}</div>
     <div class="grid2">${input('location',t('City and country','Хот, улс'),old?.location||course.venue)}${input('host',t('Host organization','Хүлээн авагч байгууллага'),old?.host)}</div>
     <div class="grid2">${input('start',t('Departure','Явах огноо'),old?.start||course.courseDate,'date')}${input('end',t('Return','Ирэх огноо'),old?.end||course.courseDate,'date')}</div>
     <div class="grid2 trv-payers">${input('fee',L[role+'Fee']+' · ₮',old?.fee||0,'number','min="0" step="1" max="9007199254740991"')}
       ${['airfare','lodging','allowance'].map(k=>`<label>${L[k]}<select name="${k}">${opt(Object.keys(payers).map(key=>[key,payer(key)]),old?.[k]||'pending')}</select></label>`).join('')}</div>
     <small class="muted">${t('Choose who covers each expense. Describe shared costs and any allowances in Additional terms.','Зардал бүрийг хэн хариуцахыг сонгоно. Хамтын зардлын задаргаа болон томилолтын мөнгийг нэмэлт нөхцөлд оруулна.')}</small>
     ${text('responsibilities')}${text('report')}
     <div class="grid2">${input('recipient',L.recipient,old?.recipient)}${input('reportDue',L.due,old?.reportDue,'date')}</div>
     ${text('notes',3000)}
     <small class="muted">${t('Check the wording before saving. Edits return a reviewed agreement to draft.','Хадгалахын өмнө бичвэрээ шалгана уу. Хянаж буй гэрээг засвал ноорог төлөвт шилжинэ.')}</small>`,
     t('Save draft','Ноорог хадгалах'),data=>({action:'travel.save',course:course.id,role,...data,fee:Number(data.fee),...(old&&!copy?ref(old):{rev:0})}));
   const f=form.elements,external=f.namedItem('name');
   function person(){external.closest('label').hidden=external.disabled=!!f.person.value}
   function dates(){f.end.min=f.start.value;f.reportDue.min=f.end.value}
   f.person.onchange=person;person();f.start.onchange=f.end.onchange=dates;dates();
   let last=lang;
   f.lang.onchange=()=>{
     const next=f.lang.value;
     for(const k of ['responsibilities','report'])if(f[k].value===templates[last][role][k])f[k].value=templates[next][role][k];
     last=next;
     toast(t('Custom text stays as entered. Check the document language.','Өөрийн бичсэн текст хэвээр үлдэнэ. Гэрээний хэлийг шалгана уу.'));
   };
 }
 draw();
};
})();
