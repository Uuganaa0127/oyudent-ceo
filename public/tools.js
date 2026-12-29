(()=>{
'use strict';
CEO.pages.reviews=({s,root,act,t,today,icon,esc:e,date,modal,close,toast})=>{
 const kinds={decision:t('Decision','Шийдвэр'),risk:t('Risk','Эрсдэл'),review:t('Assessment','Үнэлгээ')};
 const areas={strategy:t('Strategy','Стратеги'),operations:t('Operations','Үйл ажиллагаа'),customers:t('Customer experience','Хэрэглэгчийн туршлага'),finance:t('Finance','Санхүү'),people:t('Team processes','Багийн үйл явц')};
 const options=obj=>Object.entries(obj).map(([k,v])=>`<option value="${k}">${e(v)}</option>`).join('');
 const list=s.executive.items;
 const active=list.filter(x=>!x.closed).sort((a,b)=>a.due.localeCompare(b.due));
 const completed=list.filter(x=>x.closed);
 const ratings=Object.keys(areas).map(k=>list.find(x=>x.kind==='review'&&x.area===k));
 function items(rows){
  return rows.map(x=>`<div class="entry"><div class="row"><div class="actions"><span class="chip ${x.kind==='risk'?'bad':''}">${kinds[x.kind]}</span>
  <small class="muted">${areas[x.area]}${x.rating?' · '+x.rating+' / 5':''} · ${date(x.created)}</small></div>
  <small class="${x.closed?'good':x.due<today?'bad':'muted'}">${e(x.name)} · ${x.closed?t('Completed','Дууссан')+' '+date(x.closed):t('Due','Хугацаа')+' '+date(x.due)}</small></div>
  <h3>${e(x.title)}</h3><p>${e(x.next)}</p>${x.closed?`<p class="good">${e(x.outcome)}</p>`:`<button class="small" data-finish="${x.id}">${icon('check')}${t('Record outcome','Үр дүн бүртгэх')}</button>`}</div>`).join('')||`<p class="muted">${t('No entries yet.','Одоогоор бүртгэл алга.')}</p>`;
 }
 root.innerHTML=`<div class="stack"><div class="row"><div><h1>${t('Decision log','Шийдвэрийн бүртгэл')}</h1>
 <p class="muted">${t('Private CEO notes. Assign a follow-up here and share the work through company priorities.','Захирлын хувийн тэмдэглэл. Ажлыг зорилтын хэсэгт тусад нь хуваарилна.')}</p></div>
 <div class="actions"><button data-create="review">${t('Assess an area','Үнэлгээ өгөх')}</button><button data-create="risk">${t('Add risk','Эрсдэл нэмэх')}</button>
 <button data-create="decision" class="primary">${icon('plus')}${t('New decision','Шинэ шийдвэр')}</button></div></div>
 <div class="panel stack"><div class="row"><h2>${t('Latest assessment by area','Сүүлийн үнэлгээ')}</h2><small class="muted">${t('1 needs attention · 5 working well','1 анхаарах · 5 сайн')}</small></div>
 <div class="ratings">${ratings.map((x,i)=>`<div><small>${Object.values(areas)[i]}</small><strong>${x?x.rating+' / 5':'—'}</strong><div class="track"><i style="width:${(x?.rating||0)*20}%;background:#0b927e"></i></div><small class="muted">${x?date(x.created):t('No rating','Үнэлгээгүй')}</small></div>`).join('')}</div></div>
 <div class="panel stack"><div class="row"><h2>${t('Open actions','Хэрэгжиж буй ажил')} · ${active.length}</h2><span class="chip">${active.filter(x=>x.due<today).length} ${t('overdue','хугацаа хэтэрсэн')}</span></div>${items(active)}</div>
 <details class="panel"><summary>${t('Completed actions','Дууссан ажил')} · ${completed.length}</summary>${items(completed)}</details></div>`;
 function form(title,html,base){
  const box=modal(title,`<form class="stack">${html}<button class="primary">${t('Save','Хадгалах')}</button></form>`);
  box.querySelector('form').onsubmit=async ev=>{
    ev.preventDefault();const values=Object.fromEntries(new FormData(ev.target));if(values.rating)values.rating=Number(values.rating);
    const b=ev.target.querySelector('button');b.disabled=true;
    try{await act({...base,...values});close();toast(t('Saved','Хадгалсан'))}catch{b.disabled=false}
  }
 }
 root.querySelectorAll('[data-create]').forEach(b=>b.onclick=()=>{
  const kind=b.dataset.create;
  form(kinds[kind],`<div class="grid2"><label>${t('Business area','Чиглэл')}<select name="area">${options(areas)}</select></label>
   ${kind==='review'?`<label>${t('Process score','Үйл явцын оноо')}<select name="rating" required><option value="">—</option>${[1,2,3,4,5].map(i=>'<option>'+i+'</option>').join('')}</select></label>`:''}
   <label class="wide">${t('Summary','Товч агуулга')}<input name="title" required maxlength="240"></label>
   <label class="wide">${t('Evidence and next step','Үндэслэл болон дараагийн алхам')}<textarea name="next" required maxlength="1000"></textarea></label>
   <label>${t('Responsible person','Хариуцагч')}<select name="owner">${s.people.map(p=>`<option value="${p.id}">${e(p.name)}</option>`).join('')}</select></label>
   <label>${t('Follow-up date','Хяналтын огноо')}<input type="date" required name="date" value="${today}"></label></div>`,{action:'executive.create',kind});
 });
 root.querySelectorAll('[data-finish]').forEach(b=>b.onclick=()=>form(t('Record outcome','Үр дүн бүртгэх'),
   `<p>${e(list.find(x=>x.id===b.dataset.finish).title)}</p><label>${t('What happened?','Ямар үр дүн гарсан бэ?')}<textarea name="outcome" required maxlength="1000"></textarea></label>`,
   {action:'executive.close',id:b.dataset.finish}));
};
CEO.pages.ai=({s,root,t,today,icon,api,save,toast,esc:e})=>{
 const title=t('Local AI briefing','Дотоод AI тайлан');
 const q=t('Which three issues should I focus on this week? Use the numbers in this report and explain what we still need to verify.','Энэ долоо хоногт ямар гурван асуудалд анхаарах вэ? Тайлангийн тоон үзүүлэлтэд үндэслэж, юуг нягтлах хэрэгтэйг монголоор тайлбарлана уу.');
 root.innerHTML=`<div class="stack local-ai"><div><h1>${title}</h1><p class="muted">${t('Export a summary, then ask a model installed on the host computer.','Тайлангаа татаж, үндсэн компьютерийн загвараар шинжлүүлээрэй.')}</p></div>
 <div class="grid2">
 <section class="panel stack"><span class="eyebrow">01 &nbsp; / &nbsp; ${t('Business data','Байгууллагын мэдээлэл')}</span>
 <h2>${t('Create a CEO report','Захирлын тайлан гаргах')}</h2>
 <p>${t('Includes budget totals, course and event outcomes, goal progress, team forecasts, feedback scores and open actions. Uses all records and this week’s forecasts.','Нийт төсөв, сургалтын үр дүн, зорилтын явц, энэ долоо хоногийн таамаг, хэрэглэгчийн оноо, нээлттэй ажлын тоог нэгтгэнэ.')}</p>
 <div class="privacy">${icon('lock')}<p>${t('Excludes payroll, names, emails, comments, private notes, survey links and receipts. Keep financial totals private.','Цалин, нэр, имэйл, сэтгэгдэл, тэмдэглэл, санал асуулгын холбоос, баримт орохгүй. Санхүүгийн нийлбэр дүнг хамгаална уу.')}</p></div>
 <button class="primary" id="export">${icon('download')}${t('Export JSON report','JSON тайлан татах')}</button>
 <details id="reportpreview" hidden><summary>${t('Inspect selected report','Сонгосон тайланг үзэх')}</summary><pre></pre></details>
 <p class="muted">${t('To use a different AI computer, move the JSON file and local_ollama.py to that machine. The guide includes commands.','Өөр компьютер ашиглах бол JSON файл болон local_ollama.py файлыг хуулна уу. Зааварт командууд бий.')}</p></section>
 <section class="panel stack"><span class="eyebrow">02 &nbsp; / &nbsp; OLLAMA</span><h2>${t('Ask your local model','Дотоод загвараас асуух')}</h2>
 <label>${t('Load an exported JSON file','JSON файл сонгох')}<input id="readfile" type="file" accept=".json,application/json"></label>
 <small id="source" class="muted">${t('No report selected. Export or open a JSON file.','Тайлан үүсгэх эсвэл файл сонгоно уу.')}</small>
 <button id="models">${icon('refresh')}${t('Find local models','Дотоод загвар хайх')}</button><label id="choose" hidden>${t('Model','Загвар')}<select id="model"></select></label>
 <label>${t('Your question','Асуулт')}<textarea id="question" rows="4" maxlength="1200">${q}</textarea></label>
 <small class="muted">${t('Uses 127.0.0.1:11434 on the server. Disable cloud features in Ollama and avoid sensitive details in your question.','Сервер дээрх 127.0.0.1:11434 холболт. Ollama-ийн үүлэн үйлчилгээг хааж, асуултад нууц мэдээлэл бүү оруул.')}</small>
 <button id="ask" class="primary" disabled>${icon('ai')}${t('Analyze report','Шинжлэх')}</button><p role="status" id="aistatus"></p></section></div>
 <section class="panel stack" id="answer" hidden><h2>${t('Briefing for review','Нягтлах тайлан')}</h2><p class="muted">${t('Verify figures before acting. This tool cannot approve budgets or change records.','Тоонуудыг шалгана уу. AI төсөв батлах, бүртгэл өөрчлөх эрхгүй.')}</p>
 <div id="reply"></div><button id="savetext">${t('Save briefing as text','Тайланг текстээр татах')}</button></section></div>`;
 const find=id=>root.querySelector('#'+id),status=find('aistatus');
 let report=null;
 const ready=()=>{find('ask').disabled=!report||!find('model').value||!find('question').value.trim()};
 const message=(v,err=false)=>{status.textContent=v;status.className=err?'bad':'muted'};
 const reset=()=>{find('answer').hidden=true;find('reply').textContent='';message('')};
 const choose=(value,name)=>{
    reset();report=value;find('source').textContent=name;
    find('reportpreview').hidden=!value;find('reportpreview').querySelector('pre').textContent=value?JSON.stringify(value,null,2):'';ready();
 };
 find('export').onclick=async()=>{
    try{const {report:value}=await api({action:'executive.export'});const filename='Oyudent-CEO-'+value.as_of+'.json';
    find('readfile').value='';choose(value,filename);save(filename,JSON.stringify(value,null,2),'application/json')}catch(err){toast(err.message)}
 };
 find('readfile').onchange=async ev=>{
    const file=ev.target.files[0];choose(null,'—');if(!file)return;
    try{if(file.size>65536)throw Error();const value=JSON.parse(await file.text());
     if(value.schema!=='oyudent-ceo/1'||value.currency!=='MNT')throw Error();
     choose(value,file.name);
    }catch{message(t('Choose an Oyudent CEO JSON export.','Oyudent CEO JSON тайлан сонгоно уу.'),true)}
 };
 find('models').onclick=async ev=>{
    const b=ev.currentTarget;b.disabled=true;reset();find('model').replaceChildren();ready();find('choose').hidden=true;
    message(t('Looking for installed models…','Загвар хайж байна…'));
    try{const {models}=await api({action:'ollama.models'});if(!models.length)throw Error(t('No local model found. Install a model in Ollama first.','Ollama дээр загвар суулгана уу.'));
     for(const m of models)find('model').add(new Option(m,m));find('choose').hidden=false;ready();message('');
    }catch(err){message(err.message,true)}finally{b.disabled=false}
 };
 find('question').oninput=ready;
 find('ask').onclick=async()=>{
    const controls=Array.from(root.querySelectorAll('input,textarea,button,select'));controls.forEach(n=>n.disabled=true);
    reset();message(t('Analyzing on the host computer…','Үндсэн компьютер дээр шинжилж байна…'));
    try{const {answer}=await api({action:'ollama.ask',report,model:find('model').value,question:find('question').value.trim()});
     find('reply').textContent=answer;find('answer').hidden=false;message('');find('answer').scrollIntoView({behavior:'smooth'});
    }catch(err){message(err.message,true)}finally{controls.forEach(n=>n.disabled=false);ready()}
 };
 find('savetext').onclick=()=>save('CEO-brief-'+today+'.txt',find('reply').textContent,'text/plain;charset=utf-8');
};
})();
