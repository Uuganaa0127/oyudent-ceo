/* Survey studio. Template generation is deterministic and runs entirely on the user's device. */
(()=>{
  'use strict';
  const group=(xs,key)=>xs.filter(q=>q.type===key).length;
  const choice=type=>['single','multiple'].includes(type);
  function detect(title,budget){
    if (/\b(team|staff|employee|workplace|manager|hr)\b|ажилт|ажилч|хамт олон|багийн/i.test(title))return 'team';
    if (budget?.plan.kind==='course'||/course|workshop|lecture|webinar|training|class|seminar|сургалт|лекц|хичээл/i.test(title))return 'course';
    if (budget?.plan.kind==='event'||/event|meeting|conference|expo|арга хэмжээ|үзэсгэлэн|чуулган|хурал/i.test(title))return 'event';
    if (/clinic|patient|appointment|hospital|treatment|service|эмнэлэг|үйлчилгээ|эмчилгээ|үзлэг|цаг ав/i.test(title))return 'clinic';
    if (/product|order|scanner|equipment|delivery|package|material|showroom|support|supply|бүтээгдэхүүн|бараа|захиалг|сканнер|тоног|хүргэлт|материал/i.test(title))return 'product';
    return 'custom';
  }
  function question(type,prompt,options=[],required=type!=='text'){
    return {type,prompt,options,required};
  }
  function generate(topic,title,language,length){
    const t=(en,mn)=>language==='mn'?mn:en;
    const rank=prompt=>question('rating',prompt);
    const choose=(prompt,options,many=false)=>question(many?'multiple':'single',prompt,options.split('|'));
    const text=prompt=>question('text',prompt);
    const nps=subject=>question('nps',t(`How likely are you to recommend ${subject[0]} to someone else?`,`Та ${subject[1]} бусдад санал болгох магадлал хэр вэ?`));
    const change=text(t('What is the one thing we should improve first?','Бид хамгийн түрүүнд юуг сайжруулах хэрэгтэй вэ?'));
    const ask=t(`What worked well for you in “${title}”?`,`“${title}”-ийн ямар тал нь танд таалагдсан бэ?`);
    const sets={
      course:[
        nps(['this course','энэ сургалтыг']),
        rank(t('How useful was this course for your daily work?','Сургалт өдөр тутмын ажилд тань хэр хэрэгтэй байсан бэ?')),
        rank(t('How clearly did the instructor explain each step?','Багш алхам бүрийг хэр ойлгомжтой тайлбарласан бэ?')),
        choose(t('How was the pace?','Сургалтын хурд ямар байсан бэ?'),t('Too slow|Just right|Too fast','Хэт удаан|Тохиромжтой|Хэт хурдан')),
        choose(t('What would help you apply the skills?','Сурсан зүйлээ хэрэгжүүлэхэд юу хэрэгтэй вэ?'),t('More hands-on time|A checklist|Case reviews|A follow-up workshop|Other','Илүү их дадлага|Шалгах хуудас|Тохиолдол хэлэлцэх|Давтан сургалт|Бусад'),true),
        change,rank(t('How suitable were the materials and equipment?','Материал, тоног төхөөрөмж хэр тохиромжтой байсан бэ?')),
        text(t('What should the next course cover?','Дараагийн сургалтаар ямар сэдэв үзэхийг хүсэж байна вэ?'))
      ],
      clinic:[
        nps(['our clinic','манай эмнэлгийг']),
        rank(t('How easy was it to book your appointment?','Үзлэгийн цаг авахад хэр хялбар байсан бэ?')),
        choose(t('How long did you wait after your booked time?','Та товлосон цагаасаа хойш хэр удаан хүлээсэн бэ?'),t('No wait|1–10 minutes|11–30 minutes|Over 30 minutes|No appointment','Хүлээгээгүй|1–10 минут|11–30 минут|30 минутаас удаан|Цаг аваагүй')),
        rank(t('How clear were the explanations from our team?','Манай багийн тайлбар хэр ойлгомжтой байсан бэ?')),
        rank(t('How comfortable did you feel during your visit?','Үйлчлүүлэхэд хэр тухтай байсан бэ?')),change,
        choose(t('Which areas need attention?','Аль хэсгийг сайжруулах вэ?'),t('Booking|Reception|Waiting area|Billing|Follow-up|None','Цаг захиалга|Угтах үйлчилгээ|Хүлээлгийн хэсэг|Төлбөр|Эргэн холбогдох|Байхгүй'),true),
        text(ask)
      ],
      product:[
        nps(['this product','энэ бүтээгдэхүүнийг']),
        rank(t('How well does this product meet your needs?','Бүтээгдэхүүн таны хэрэгцээг хэр хангаж байна вэ?')),
        choose(t('How often do you use it?','Та хэр давтамжтай хэрэглэдэг вэ?'),t('Daily|Weekly|Monthly|Occasionally|Not yet','Өдөр бүр|Долоо хоног бүр|Сар бүр|Хааяа|Хэрэглэж эхлээгүй')),
        choose(t('What matters most to you?','Аль үзүүлэлт хамгийн чухал вэ?'),t('Quality|Availability|Price|Ease of use|Service','Чанар|Олдоц|Үнэ|Хэрэглэхэд хялбар байдал|Үйлчилгээ'),true),
        rank(t('How would you rate the value for money?','Үнэ, чанарын харьцааг хэрхэн үнэлэх вэ?')),change,
        rank(t('How easy was the ordering process?','Захиалга хийхэд хэр хялбар байсан бэ?')),text(ask)
      ],
      event:[
        nps(['this event','энэ арга хэмжээг']),
        rank(t('How useful was the event for you?','Арга хэмжээ танд хэр үр өгөөжтэй байсан бэ?')),
        choose(t('How many new professional connections did you make?','Та хэдэн шинэ ажил хэргийн холбоо тогтоосон бэ?'),'0|1–2|3–5|6+'),
        choose(t('What should we keep next time?','Дараа нь аль хэсгийг үргэлжлүүлэх вэ?'),t('Talks|Exhibition|Networking|Live demos|Q&A','Илтгэл|Үзэсгэлэн|Танилцах уулзалт|Бодит үзүүлбэр|Асуулт, хариулт'),true),
        rank(t('How well was the event organized?','Арга хэмжээний зохион байгуулалт ямар байсан бэ?')),change,
        rank(t('How suitable was the venue?','Байршил хэр тохиромжтой байсан бэ?')),text(ask)
      ],
      team:[
        rank(t('How clear are our priorities this week?','Энэ долоо хоногийн зорилт хэр тодорхой байна вэ?')),
        rank(t('How manageable is your workload?','Ажлын ачаалал тань хэр зохистой байна вэ?')),
        choose(t('Which resource would help you most?','Ямар дэмжлэг хамгийн их хэрэгтэй вэ?'),t('Time|Tools|Training|A decision|None','Цаг|Багаж хэрэгсэл|Сургалт|Шийдвэр|Байхгүй')),
        rank(t('How well are we coordinating across teams?','Багуудын хамтын ажиллагаа хэр сайн байна вэ?')),
        text(t('Which process slows work down?','Ямар үйл явц ажлыг удаашруулж байна вэ?')),change,
        rank(t('How useful was our last meeting?','Сүүлийн хурал хэр үр дүнтэй байсан бэ?')),text(ask)
      ],
      custom:[
        rank(t(`How would you rate your overall experience with “${title}”?`,`Та “${title}”-ийг ерөнхийд нь хэрхэн үнэлэх вэ?`)),
        rank(t('How well did it meet your expectations?','Таны хүлээлтэд хэр нийцсэн бэ?')),
        choose(t('What mattered most?','Танд юу хамгийн чухал байсан бэ?'),t('Quality|Clarity|Speed|Cost|Support|Other','Чанар|Ойлгомжтой байдал|Хурд|Зардал|Дэмжлэг|Бусад'),true),
        text(ask),choose(t('Would you take part again?','Та дахин оролцох уу?'),t('Yes|Maybe|No','Тийм|Магадгүй|Үгүй')),change,
        rank(t('How easy was it to get started?','Эхлэхэд хэр хялбар байсан бэ?')),
        text(t('What would you like us to add?','Бид цаашид юу нэмэх хэрэгтэй вэ?'))
      ]
    };
    const list=sets[topic];
    if(length==='brief')return [list[0],list[1],change];
    return list.slice(0,length==='full'?8:6);
  }
  let afterSave=null;
  window.CEO.pages.forms=ctx=>{
    const {s,root,t,esc:e,date,api,refresh,icon,modal,close,toast,csv}=ctx;
    if(!s.user?.admin||!s.forms?.surveys){root.replaceChildren();return}
    const list=s.forms.surveys,requests=s.requests,byID=id=>list.find(f=>f.id===id);
    const labels={
      course:t('Course','Сургалт'),event:t('Event','Арга хэмжээ'),clinic:t('Clinic visit','Эмнэлгийн үйлчилгээ'),
      product:t('Product','Бүтээгдэхүүн'),team:t('Team pulse','Багийн судалгаа'),custom:t('General','Ерөнхий')
    };
    const states={draft:t('Draft','Ноорог'),open:t('Open','Нээлттэй'),closed:t('Closed','Хаасан')};
    const types={rating:t('Rating · 1–5','Үнэлгээ · 1–5'),nps:t('Recommendation · 0–10','Санал болгох · 0–10'),
      single:t('Single choice','Нэг сонголт'),multiple:t('Multiple choice','Олон сонголт'),text:t('Written answer','Бичгээр хариулах')};
    const options=(values,selected)=>Object.entries(values).map(([key,label])=>`<option value="${e(key)}" ${key===selected?'selected':''}>${e(label)}</option>`).join('');
    const budgetOptions=id=>options({'':t('No budget link','Холбохгүй'),...Object.fromEntries(requests.map(b=>[b.id,b.plan.title+' · '+b.plan.date]))},id);
    const find=sel=>root.querySelector(sel);
    const stats=(label,value)=>`<div class="os-count"><strong>${value}</strong><span>${label}</span></div>`;
    const openLabel=t('Share & QR','Хуваалцах, QR');
    const button=(cmd,title,klass='')=>`<button type="button" class="small ${klass}" data-os="${cmd}">${title}</button>`;
    const back=()=>`<button type="button" class="ghost small" data-os="back">← ${t('All surveys','Бүх судалгаа')}</button>`;
    const scroll=()=>window.scrollTo({top:0,behavior:'instant'});
    const preview=form=>{
      const body=modal(t('Respondent preview','Урьдчилж харах'),'<div class="os-preview"></div>');
      window.OyudentSurvey.render(body.firstElementChild,form,form.language,null);
    };
    async function change(btn,body,share=false){
      if(btn.disabled)return;
      btn.disabled=true;
      try{
        const result=await api(body);
        if(!root.isConnected)return;
        afterSave=share?result.id:null;close();await refresh();
        toast(body.action==='forms.save'?t('Draft saved','Ноорог хадгаллаа'):t('Survey updated','Судалгаа шинэчлэгдлээ'));
      }catch(err){toast(err.message)}finally{btn.disabled=false}
    }
    function homepage(prefill){
      const prepared=requests.find(b=>b.id===prefill);
      root.innerHTML=`<div class="stack os-studio">
       <section class="os-hero"><div><div class="eyebrow">OYUDENT / ${t('Survey studio','Судалгааны төв')}</div>
       <h1>${t('Ask the right questions','Судалгаагаа үүсгээрэй')}</h1><p>${t('Generate an editable survey on this computer and share it by QR code.','Энэ компьютер дээр засах боломжтой судалгаа үүсгээд QR кодоор хуваалцаарай.')}</p></div>
       <div class="actions">${stats(t('Open','Нээлттэй'),list.filter(f=>f.status==='open').length)}${stats(t('Responses','Хариулт'),list.reduce((a,b)=>a+b.count,0))}</div></section>
       <form class="panel stack" id="os-auto">
        <div class="row"><h2>${t('Create a survey','Судалгаа үүсгэх')}</h2><span class="chip">${t('Offline templates','Офлайн загвар')}</span></div>
        <label>${t('Public title or short topic','Нийтийн гарчиг эсвэл товч сэдэв')}
          <input name="title" required maxlength="120" value="${e(prepared?.plan.title.slice(0,120))}" placeholder="${t('e.g. Digital dentistry course feedback','Жишээ нь Дижитал шүдний сургалтын үнэлгээ')}"></label>
        <div class="grid4">
        <label>${t('Purpose','Зорилго')}<select name="topic">${options({auto:t('Auto-detect','Автоматаар сонгох'),...labels},prepared?.plan.kind==='general'?'auto':prepared?.plan.kind)}</select></label>
        <label>${t('Questions','Асуулт')}<select name="length">${options({brief:t('3 · Quick','3 · Богино'),regular:t('6 · Standard','6 · Ердийн'),full:t('8 · Detailed','8 · Дэлгэрэнгүй')},'regular')}</select></label>
        <label>${t('Question language','Асуултын хэл')}<select name="language">${options({mn:'Монгол',en:'English'},t('en','mn'))}</select></label>
        <label>${t('Linked budget · private','Холбох төсөв · дотоод')}<select name="budgetId">${budgetOptions(prepared?.id)}</select></label>
        </div>
        <div class="row"><button type="button" data-empty>${t('Start blank','Хоосноос эхлэх')}</button><button class="primary" type="submit">${icon('ai')} ${t('Generate questions','Асуулт үүсгэх')}</button></div>
       </form>
       <div class="row"><h2>${t('Your surveys','Таны судалгаа')} · ${list.length}</h2>
       <div class="actions"><select class="os-filter" aria-label="${t('Status','Төлөв')}">${options({'':t('All statuses','Бүх төлөв'),...states},'')}</select>
       <button class="small" data-collect>${icon('refresh')}${t('Refresh','Шинэчлэх')}</button></div></div>
       <div class="stack" data-survey-list></div></div>`;
      const maker=find('#os-auto');
      maker.elements.budgetId.onchange=()=>{
        const item=requests.find(b=>b.id===maker.elements.budgetId.value);
        if(item&&!maker.elements.title.value.trim())maker.elements.title.value=item.plan.title.slice(0,120);
      };
      const begin=blank=>{
        const data=Object.fromEntries(new FormData(maker));
        data.title=data.title.trim();
        if(!blank&&!data.title){maker.elements.title.focus();return}
        const budget=requests.find(b=>b.id===data.budgetId);
        const topic=data.topic==='auto'?detect(data.title,budget):data.topic;
        const qs=blank?[question('rating','')]:generate(topic,data.title,data.language,data.length);
        edit({title:data.title,language:data.language,intro:'',topic,budgetId:data.budgetId,questions:qs,sync:group(qs,'nps')>0});
      };
      maker.onsubmit=ev=>{ev.preventDefault();begin(false)};
      maker.querySelector('[data-empty]').onclick=()=>begin(true);
      find('[data-collect]').onclick=()=>refresh();
      function draw(){
        const filter=find('.os-filter').value;
        const records=list.filter(f=>!filter||f.status===filter);
        const container=find('[data-survey-list]');
        container.innerHTML=records.map(f=>`<section class="panel stack" data-survey="${f.id}">
          <div class="row"><div><div class="actions"><span class="chip ${f.status==='open'?'good':''}">${states[f.status]}</span><small class="muted">${labels[f.topic]} · ${f.language==='en'?'EN':'МН'} · ${f.questions.length} ${t('questions','асуулт')}</small></div>
          <h3>${e(f.title)}</h3></div>
          <div class="os-total"><strong>${f.count}</strong> ${t(f.count===1?'response':'responses','хариулт')}</div></div>
          <div class="row"><div class="actions">
           ${f.status==='open'?button('share',openLabel,'primary'):button('publish',f.status==='draft'?t('Publish','Нийтлэх'):t('Reopen','Нээх'),'primary')}
           ${button('results',t('Results','Үр дүн'))}
           ${button('preview',t('Preview','Харах'))}
           ${f.status!=='open'&&!f.count?button('edit',t('Edit','Засах')):''}
           ${button('duplicate',t('Duplicate','Хуулах'))}
           ${f.status==='open'?button('close',t('Close survey','Судалгааг хаах'),'danger'):''}
          </div><small class="muted">${date(f.updated)}</small></div></section>`).join('')||
          `<p class="panel muted">${t('No surveys to show. Create a draft above.','Харуулах судалгаа алга. Дээрх хэсэгт ноорог үүсгэнэ үү.')}</p>`;
        container.querySelectorAll('[data-os]').forEach(btn=>btn.onclick=()=>{
          const survey=byID(btn.closest('[data-survey]').dataset.survey),key=btn.dataset.os;
          if(key==='preview')preview(survey);
          if(key==='results')results(survey);
          if(key==='share')shareSurvey(survey);
          if(key==='edit')edit(survey);
          if(key==='duplicate')edit({...survey,id:'',title:(t('Copy · ','Хуулбар · ')+survey.title).slice(0,120)});
          if(key==='publish')change(btn,{action:'forms.publish',id:survey.id,revision:survey.revision},true);
          if(key==='close'&&confirm(t('Close this survey and disable its link? Responses are retained.','Судалгааг хааж холбоосыг хүчингүй болгох уу? Хариултууд хадгалагдана.')))
            change(btn,{action:'forms.close',id:survey.id,revision:survey.revision});
        });
      }
      find('.os-filter').onchange=draw;draw();
      if(prefill){scroll();maker.elements.title.focus()}
    }
    function edit(original){
      const model=JSON.parse(JSON.stringify(original));
      const qs=model.questions;
      root.innerHTML=`<form class="stack os-studio" id="os-edit">
        <div class="row">${back()}<span class="chip">${labels[model.topic]}</span></div>
        <section class="panel stack">
         <div class="row"><h2>${t('Edit questions','Асуултаа засах')}</h2><span class="muted">${t('Save a draft before publishing.','Нийтлэхээс өмнө нооргоо хадгална уу.')}</span></div>
         <label>${t('Public title','Нийтийн гарчиг')}<input name="title" required maxlength="120" value="${e(model.title)}"></label>
         <label>${t('Introduction · optional','Танилцуулга · заавал биш')}<textarea name="intro" rows="2" maxlength="700">${e(model.intro)}</textarea></label>
         <div class="grid2"><label>${t('Linked budget · private','Холбох төсөв · дотоод')}<select name="budgetId">${budgetOptions(model.budgetId)}</select></label>
         <label>${t('Default form language','Судалгааны хэл')}<select name="language">${options({mn:'Монгол',en:'English'},model.language)}</select></label></div>
         <small class="muted">${t('Only include information you want everyone with the link to see. Language controls the interface. Edit question text in the intended language.','Холбоос авсан хүн бүрт харуулах мэдээллээ л оруулна уу. Хэл нь товчлуурын хэлийг тохируулна. Асуултаа тохирох хэлээр бичнэ үү.')}</small>
         <label class="os-toggle"><input type="checkbox" name="sync" ${model.sync?'checked':''}>
          ${t('Include each 0–10 score and first written answer in Customer feedback and linked course NPS.','0–10 оноо болон эхний бичсэн хариултыг хэрэглэгчийн санал, сургалтын оноонд оруулна.')}</label>
        </section>
        <div class="stack" data-questions></div>
        <div class="panel row"><div class="actions">
          <select data-kind class="os-kind" aria-label="${t('Question type','Асуултын төрөл')}">${options(types,'rating')}</select>
          ${button('add','+ '+t('Add question','Асуулт нэмэх'))}</div><span class="muted" data-size></span>
        </div>
        <div class="panel row os-controls"><span>${t('Visible after publishing','Нийтэлсний дараа харагдана')}</span><div class="actions">
        ${button('preview',t('Preview','Харах'))}<button class="primary" type="submit">${t('Save draft','Ноорог хадгалах')}</button></div></div></form>`;
      scroll();
      const form=find('#os-edit'),els=form.elements;
      const holder=find('[data-questions]');
      function draw(index,focus=false){
        holder.innerHTML=qs.map((q,i)=>`<section class="panel stack" data-index="${i}">
         <div class="row"><div class="actions"><b class="os-index">${i+1}</b>
          <select class="os-kind" aria-label="${t('Question type','Асуултын төрөл')} ${i+1}" data-type>${options(types,q.type)}</select></div>
          <div class="actions"><label class="os-toggle"><input type="checkbox" data-required ${q.required?'checked':''}>${t('Required','Заавал')}</label>
          <button type="button" class="small" data-move="-1" aria-label="${t('Move up','Дээш')} ${i+1}" ${!i?'disabled':''}>↑</button>
          <button type="button" class="small" data-move="1" aria-label="${t('Move down','Доош')} ${i+1}" ${i===qs.length-1?'disabled':''}>↓</button>
          <button type="button" class="small danger" data-remove ${qs.length===1?'disabled':''}>${t('Remove','Хасах')}</button></div>
         </div>
         <label>${t('Question','Асуулт')} ${i+1}<input data-prompt required maxlength="320" value="${e(q.prompt)}"></label>
         ${choice(q.type)?`<label>${t('Options · one per line, 2–12 choices','Сонголт · нэг мөрөнд нэг, 2–12 сонголт')}<textarea data-options required rows="${Math.min(7,Math.max(3,q.options.length))}" maxlength="1932">${e(q.options.join('\n'))}</textarea></label>`:''}
         </section>`).join('');
        find('[data-size]').textContent=qs.length+' / 25';
        find('[data-os=add]').disabled=qs.length>=25;
        const allowed=model.topic!=='team'&&group(qs,'nps')===1;
        els.sync.closest('label').hidden=!allowed;
        if(!allowed)els.sync.checked=false;
        if(index!==undefined){
          const card=holder.children[index];card?.scrollIntoView({block:'center'});
          if(focus)card?.querySelector('[data-prompt]').focus();
        }
      }
      draw();
      holder.oninput=ev=>{
        const el=ev.target,item=qs[+el.closest('[data-index]').dataset.index];
        if(el.hasAttribute('data-prompt'))item.prompt=el.value;
        if(el.hasAttribute('data-required'))item.required=el.checked;
        if(el.hasAttribute('data-options'))item.options=el.value.split('\n');
      };
      holder.onchange=ev=>{
        const el=ev.target;if(!el.hasAttribute('data-type'))return;
        const i=+el.closest('[data-index]').dataset.index;
        qs[i].type=el.value;
        draw(i);
      };
      holder.onclick=ev=>{
        const b=ev.target.closest('button');if(!b)return;
        const i=+b.closest('[data-index]').dataset.index;
        if(b.hasAttribute('data-remove')&&qs.length>1){qs.splice(i,1);draw(Math.min(i,qs.length-1))}
        if(b.hasAttribute('data-move')){
          const j=i+Number(b.dataset.move);
          if(qs[j]){[qs[i],qs[j]]=[qs[j],qs[i]];draw(j)}
        }
      };
      find('[data-os=add]').onclick=()=>{
        if(qs.length>=25)return;
        const kind=find('[data-kind]').value;
        qs.push(question(kind,''));draw(qs.length-1,true);
      };
      find('[data-os=back]').onclick=()=>{if(confirm(t('Leave without saving changes?','Өөрчлөлтийг хадгалалгүй гарах уу?'))){homepage();scroll()}};
      function read(){
        if(!form.reportValidity())return;
        if(group(qs,'nps')>1){toast(t('Keep only one recommendation question.','Зөвлөмжийн нэг асуулт үлдээнэ үү.'));return}
        const questions=qs.map(q=>({...q,prompt:q.prompt.trim(),options:choice(q.type)?q.options.map(x=>x.trim()).filter(Boolean):[]}));
        const bad=questions.findIndex(q=>!q.prompt||choice(q.type)&&(q.options.length<2||q.options.length>12||q.options.some(x=>x.length>160)||new Set(q.options.map(x=>x.toLowerCase())).size!==q.options.length));
        if(bad>=0){
          const card=holder.children[bad];
          card.querySelector(questions[bad].prompt?'[data-options]':'[data-prompt]').focus();
          toast(t('Enter a question and 2–12 unique choices, up to 160 characters each.','Асуултаа оруулаад ялгаатай 2–12 сонголт бичнэ үү. Нэг сонголт 160 тэмдэгт хүртэл байна.'));
          return;
        }
        if(!els.title.value.trim()){els.title.focus();return}
        return {title:els.title.value.trim(),intro:els.intro.value.trim(),topic:model.topic,language:els.language.value,
          questions,sync:els.sync.checked,budgetId:els.budgetId.value};
      }
      find('[data-os=preview]').onclick=()=>{const val=read();if(val)preview(val)};
      form.onsubmit=ev=>{
        ev.preventDefault();
        const val=read();if(!val)return;
        change(form.querySelector('[type=submit]'),{action:'forms.save',...val,...(model.id?{id:model.id,revision:model.revision}:{})});
      };
    }
    function shareSurvey(f){
      if(!f.token)return;
      const hosts=Array.from(new Set(s.surveyUrls?.length?s.surveyUrls:[s.lan||location.origin]));
      const box=modal(openLabel,`<div class="stack os-sharing">
        <h3>${e(f.title)}</h3>
        <label>${t('Network address','Сүлжээний хаяг')}<select data-host>${hosts.map(h=>`<option value="${e(h)}">${e(h)}</option>`).join('')}</select></label>
        <div data-address class="stack"></div>
        <div class="row">${button('rotate',t('Replace link','Холбоос солих'),'danger')}<small class="muted">${t('Replacing a link disables its old QR code.','Холбоос солиход хуучин QR код хүчингүй болно.')}</small></div></div>`);
      const select=box.querySelector('[data-host]'),area=box.querySelector('[data-address]');
      function address(){
        const url=new URL('/respond.html',select.value);url.hash=f.token;
        const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
        const qr=typeof CEO.qr==='function'?CEO.qr(url.href):'';
        const hint=local?t('Only this computer can open this link. Restart with Survey-LAN and reopen Share & QR for a Wi-Fi link.','Энэ холбоос зөвхөн үндсэн компьютер дээр ажиллана. Survey-LAN хувилбарыг ажиллуулж Wi-Fi холбоосоо дахин нээнэ үү.'):
          t('Join the same private Wi-Fi, then scan with your phone. Keep the host running. Anyone on the network with the link can respond.','Ижил дотоод Wi-Fi сүлжээнд холбогдоод утсаараа уншуулна уу. Серверийг асаалттай байлгана. Энэ сүлжээнд холбоос авсан хүн бүр хариулах боломжтой.');
        area.innerHTML=`<div class="os-notice">${hint} ${url.protocol==='http:'?t('HTTP is unencrypted. Avoid sensitive data.','HTTP шифрлэлтгүй. Нууц мэдээлэл оруулахгүй.'):''}</div>
          <div class="os-share-grid">
           ${qr?`<div class="os-qr">${qr}</div>`:''}
           <div class="stack"><label>${t('Survey link','Судалгааны холбоос')}<input readonly value="${e(url.href)}"></label>
            <div class="actions">${button('copy',t('Copy link','Хуулах'),'primary')}<a target="_blank" rel="noopener noreferrer" href="${e(url.href)}">${t('Open survey','Нээх')} ↗</a></div>
            ${qr&&!local?button('print',t('Print QR / Save PDF','QR хэвлэх / PDF хадгалах')):''}
            <small>${local?t('Use the network address for a phone QR code.','Утасны QR кодыг сүлжээний хаягаар үүсгэнэ үү.'):qr?t('Test this code on a phone before sharing.','Түгээхээс өмнө утсаар туршина уу.'):t('Use the link for this address.','Холбоосыг ашиглана уу.')}</small>
           </div></div>`;
        area.querySelector('[data-os=copy]').onclick=async()=>{
          const field=area.querySelector('input');field.select();
          try{await navigator.clipboard.writeText(url.href);toast(t('Link copied.','Холбоос хууллаа.'))}
          catch{toast(t('Use Copy on the selected link.','Сонгосон холбоосыг хуулна уу.'))}
        };
        const printer=area.querySelector('[data-os=print]');
        if(printer)printer.onclick=()=>{
          const page=document.createElement('div');page.id='os-print';
          page.innerHTML=`<strong>OYUDENT</strong><h1>${e(f.title)}</h1><p>${t('Connect to the same Wi-Fi and scan to respond.','Ижил Wi-Fi сүлжээнд холбогдоод QR кодыг уншуулна уу.')}</p><div>${qr}</div><p>${e(url.href)}</p>`;
          document.body.append(page);const dialog=box.closest('dialog');
          if(dialog?.open)dialog.close();
          try{window.print()}finally{page.remove();if(dialog?.isConnected&&!dialog.open)dialog.showModal()}
        };
      }
      select.onchange=address;address();
      box.querySelector('[data-os=rotate]').onclick=ev=>{
        if(confirm(t('Permanently disable the old link and QR code?','Хуучин холбоос болон QR кодыг бүрмөсөн хүчингүй болгох уу?')))
          change(ev.currentTarget,{action:'forms.rotate',id:f.id,revision:f.revision},true);
      };
    }
    async function results(f){
      root.innerHTML=`<section class="stack os-studio">
       <div class="row">${back()}<div class="actions">
        ${f.status==='open'?button('share',openLabel):''}
        ${button('reload',icon('refresh')+t('Refresh','Шинэчлэх'))}
       </div></div>
       <div class="panel stack">
        <div class="row"><h2>${e(f.title)}</h2><span class="chip">${states[f.status]}</span></div>
        <div role="status" data-loader>${t('Reading responses…','Хариулт ачаалж байна…')}</div>
       </div><div class="stack" data-analysis></div></section>`;
      scroll();
      const loading=find('[data-loader]'),analysis=find('[data-analysis]');
      find('[data-os=back]').onclick=()=>{homepage();scroll()};
      find('[data-os=reload]').onclick=()=>results(f);
      if(f.status==='open')find('[data-os=share]').onclick=()=>shareSurvey(f);
      const responses=[];
      try{
        let before;
        do{
          const page=await api({action:'forms.results',id:f.id,revision:f.revision,before});
          if(!loading.isConnected)return;
          responses.push(...page.responses);before=page.before;
          loading.textContent=responses.length+' '+t(responses.length===1?'response':'responses','хариулт');
        }while(before)
      }catch(err){loading.textContent=err.message;return}
      const n=responses.length;
      if(!n){loading.textContent=t('No responses yet.','Хариулт хараахан ирээгүй.');return}
      const qs=f.questions;
      const readable=(q,x)=>x===null?'':q.type==='single'?q.options[x]:q.type==='multiple'?x.map(i=>q.options[i]).join(' | '):x;
      const rows=()=>responses.map(r=>[r.created,...qs.map((q,i)=>readable(q,r.answers[i]))]);
      const part=(name,count,denom)=>{
        const width=denom?Math.round(100*count/denom):0;
        return `<div class="os-bar"><span>${e(name)}</span><div><i style="width:${width}%"></i></div><span>${count} · ${width}%</span></div>`;
      };
      loading.innerHTML=`<div class="row"><span>${n} ${t(n===1?'response':'responses','хариулт')} · ${t('Latest','Сүүлийн')} ${date(responses[0].created)}</span>${button('csv',icon('download')+t('Export answers CSV','Хариулт CSV татах'),'primary')}</div>`;
      find('[data-os=csv]').onclick=()=>csv('Oyudent-Survey-'+f.id.slice(0,8)+'-'+ctx.today+'.csv',[
        ['Submitted UTC',...qs.map((q,i)=>(i+1)+'. '+q.prompt)],...rows()
      ]);
      analysis.innerHTML=qs.map((q,i)=>{
        const vals=responses.map(r=>r.answers[i]).filter(v=>v!==null);
        const length=vals.length;
        let detail='';
        if(!length)detail=`<p class="muted">${t('No answers','Хариулт алга')}</p>`;
        else if(q.type==='text'){
          detail=`<div data-comments="${i}">${vals.slice(0,6).map(v=>`<p class="os-comment">${e(v)}</p>`).join('')}</div>
          ${length>6?`<button type="button" class="small" data-more="${i}">${t('More answers','Цааш үзэх')}</button>`:''}`;
        }else if(choice(q.type)){
          detail=q.options.map((name,k)=>part(name,vals.filter(v=>Array.isArray(v)?v.includes(k):v===k).length,length)).join('');
          if(q.type==='multiple')detail+=`<small class="muted">${t('Multiple selections allowed. Percentages can exceed 100% in total.','Олон сонголттой тул нийт хувь 100-аас их байж болно.')}</small>`;
        }else{
          const avg=(vals.reduce((a,b)=>a+b,0)/length).toFixed(1),nps=q.type==='nps';
          if(nps){
            const fans=vals.filter(x=>x>=9).length,low=vals.filter(x=>x<=6).length;
            const score=Math.round(100*(fans-low)/length);
            detail=`<div class="actions"><b class="os-number">NPS ${score>0?'+':''}${score}</b><span class="muted">${t('Average','Дундаж')} ${avg} / 10</span></div>`+
              part(t('Promoters · 9–10','Дэмжигч · 9–10'),fans,length)+part(t('Passives · 7–8','Төвийг сахисан · 7–8'),length-fans-low,length)+part(t('Detractors · 0–6','Сэтгэл дундуур · 0–6'),low,length);
          }else{
            detail=`<b class="os-number">${avg} / 5</b>`+[5,4,3,2,1].map(r=>part(String(r),vals.filter(v=>v===r).length,length)).join('');
          }
        }
        return `<section class="panel stack os-result"><small class="muted">${types[q.type]} · ${length} / ${n} ${t('answered','хариулсан')}</small><h3>${i+1}. ${e(q.prompt)}</h3>${detail}</section>`;
      }).join('');
      analysis.querySelectorAll('[data-more]').forEach(b=>b.onclick=()=>{
        const i=Number(b.dataset.more),texts=responses.map(r=>r.answers[i]).filter(v=>v!==null);
        const comments=analysis.querySelector('[data-comments="'+i+'"]'),start=comments.children.length;
        texts.slice(start,start+10).forEach(v=>{const p=document.createElement('p');p.className='os-comment';p.textContent=v;comments.append(p)});
        b.hidden=comments.children.length>=texts.length;
      });
    }
    const selected=afterSave;afterSave=null;
    if(ctx.id&&byID(ctx.id))results(byID(ctx.id));
    else{
      homepage(ctx.id);
      if(selected&&byID(selected)?.token)shareSurvey(byID(selected));
    }
  };
})();

