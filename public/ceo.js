'use strict';
window.CEO={pages:{}};
(()=>{
 const $=x=>document.querySelector(x),app=$('#app'),dialog=$('#modal');
 let s,seq=0,mn=false,navID='',route='',timer,authMode='';
 let writes=0,writeSeq=0,loading=false,view={};
 try{mn=localStorage.getItem('oyudent-lang')==='mn'}catch{}
 let night=true;
 try{night=localStorage.getItem('oyudent-theme')!=='day'}catch{}
 document.documentElement.classList.toggle('night',night);
 const t=(en,mon)=>mn?mon:en;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=v=>new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(+v||0);
 const money=v=>(v<0?'−':'')+'₮'+num(Math.abs(v));
 const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
 const date=(v,full=false)=>{
   if(!v)return '—';
   const day=new Date(v.length===10?v+'T00:00:00Z':v);
   if(mn){
    const [year,month,dayNum]=new Date(day.getTime()+28800000).toISOString().slice(0,10).split('-');
    return full?year+' оны '+Number(month)+' сарын '+Number(dayNum):[year,month,dayNum].join('.');
   }
   return day.toLocaleDateString('en-GB',{day:'numeric',month:full?'long':'short',year:'numeric',timeZone:'Asia/Ulaanbaatar'});
 };
 const paths={
 computers:'M3 4h18v13H3zM12 17v4m-4 0h8',
 command:'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 8l4 4-4 4m6 0h4',
 bell:'M18 10a6 6 0 0 0-12 0c0 5-2.5 5.2-2.5 7h17c0-1.8-2.5-2-2.5-7ZM10 20q2 2.5 4 0M12 4V2',
 edit:'m15 5 4 4M4 20l4-1L21 6l-4-4L4 15zM13 20h8',
 trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 4v7m4-7v7',
 home:'M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9',
 yearplan:'M2 9l10-5 10 5-10 5-10-5 M6 11v6q6 5 12 0v-6 M22 9v8',
 course:'M4 3h16v13H4zM8 20l4-4 4 4 M8 12v-2m4 2V7m4 5V9',
 assignments:'M4 6l2 2 4-5 M13 6h7 M4 14l2 2 4-5 M13 14h7M13 19h7',
 agents:'M12 2v4m-3-4h6 M4 9a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM2 11v4m20-4v4M9 11v2m6-2v2m-5 3h4',
 social:'M3 10V8l16-5v14L3 12v-2ZM6 13l2 7h4l-2-6M22 8v4',
 compass:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M16 8l-2.7 5.3L8 16l2.7-5.3Z',
 portfolio:'M3 6h6l2 2h10v11H3z M3 9v-5h7l2 2h7v2 M7 13h6',
 diagonal:'M6 18 18 6 M7 6h11v11',
 focus:'M4 9V5h5m6 0h5v4m0 6v4h-5m-6 0H4v-4 M9 12l2 2 4-4',

 exchange:'M3 7h17l-5-5M21 17H4l5 5',
 monthly:'M7 3v4m10-4v4M3 10h18M4 5h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1 M8 15l3 3 5-5',
 staffwork:'M4 5h16v16H4zM9 3v4m6-4v4M4 10h16M9 15l2 2 4-4',

 hr:'M6 4H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M9 2h6v4H9zM11 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0M5 17c0-4 8-4 8 0m2-6h4m-4 4h3',
 timesheets:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
 budgetimport:'M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M12 16V3M6 9l6-6 6 6',
 versions:'M3 6v5h5M4 10a9 9 0 1 1 1 7M12 7v5l4 2',

 map:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M6 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M22 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M6 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M22 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M6 6l3 3m6 0 3-3M6 18l3-3m6 0 3 3',
 proposals:'M5 10V3h10l4 4v14H5v-5 M14 3v5h5 M2 13h12 M10 9l4 4-4 4',
 projects:'M3 5h18v15H3z M9 9v7M15 9v4',
 meetings:'M9 4h11v13h-5l-4 4v-4H4V4h5 M8 9h8M8 13h5',
 agreements:'M12 3H5v18h14v-7 M10 15l1-4 8-8 3 3-8 8z M8 18h8',
 forms:'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2 M8 8l1 1 2-2M14 8h3M8 14l1 1 2-2M14 14h3',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
 moon:'M21 14A10 10 0 0 1 10 3 9.4 9.4 0 1 0 21 14',
 search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0 M16 16l5 5',
 fit:'M3 9V3h6 M15 3h6v6 M21 15v6h-6M9 21H3v-6 M9 9h6v6H9z',
 link:'M10 15l4-6 M8 9l-3 3a5 5 0 0 0 7 7l3-3M16 15l3-3a5 5 0 0 0-7-7l-3 3',
 minus:'M5 12h14', left:'M20 12H4 M10 6l-6 6 6 6',
 list:'M4 5h.1M9 5h11M4 12h.1M9 12h11M4 19h.1M9 19h11',
 overview:'M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z',
 strategy:'M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5 M12 12 21 3 M16 4v4h4',
 weekly:'M3 18V6 M3 18h18 M6 13l5-5 4 3 6-7 M17 4h4v4',
 budget:'M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 12h8 M8 16h5',
 spend:'M20 8V6H5a2 2 0 0 1 0-4h11v4 M3 4v14a2 2 0 0 0 2 2h15v-5 M14 10h7v5h-7z',
 payroll:'M2 5h20v14H2z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M5 12h.1 M19 12h.1',
 feedback:'M21 5v11a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2 M7 9h10 M7 13h6',
 people:'M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M3 21a8 7 0 0 1 16 0 M18 5q5 4 0 7 M20 15q3 2 3 6',
 teams:'M9 2h6v6H9z M3 16h6v6H3z M15 16h6v6h-6z M6 16v-4h12v4 M12 8v4',
 reviews:'M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8 M8 10l4 4 9-10',
 ai:'M10 3l2.2 6.8L19 12l-6.8 2.2L10 21l-2.2-6.8L1 12l6.8-2.2z M19 1v6 M16 4h6 M20 16v5 M17.5 18.5h5',
 menu:'M3 5h18M3 12h18M3 19h18',close:'M5 5l14 14M5 19 19 5',
 plus:'M5 12h14M12 5v14',chevron:'M9 5l7 7-7 7',logout:'M10 4H4v16h6 M8 12h13 M16 7l5 5-5 5',
 refresh:'M20 10A8 8 0 1 0 19 17M21 4v6h-6',calendar:'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18',
 download:'M4 15v5h16v-5 M12 3v12 M7 10l5 5 5-5',arrow:'M5 12h14 M13 6l6 6-6 6',
 course:'M2 9l10-5 10 5-10 5z M6 11v6l6 3 6-3v-6 M22 9v7',check:'M4 12l5 5 11-11',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3'};
 const icon=key=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[key]||paths.chevron)+'"/></svg>';
 const logo=()=>'<div class="brand"><svg viewBox="0 0 38 38" width="36" height="36" fill="none"><rect width="38" height="38" rx="11" fill="#98ebc6"/><path d="M10 25v-6m9 6V10m9 15V15" stroke="#143d40" stroke-width="5" stroke-linecap="round"/></svg>Oyudent <span>'+(s?.manager?t('Manager','Менежер'):'CEO')+'</span></div>';
 function save(filename,contents,type){
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([contents],{type}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 }
 const csv=(file,rows)=>save(file.replace(/\.csv$/i,'')+'.csv','\ufeff'+rows.map(row=>row.map(value=>'"'+(typeof value==='string'&&/^\s*[=+@-]/.test(value)?"'":"")+String(value??'').replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv;charset=utf-8');
 function toast(v){
   const box=$('#toast');clearTimeout(timer);box.textContent=v;box.hidden=false;
   if(dialog.open)dialog.append(box);else document.body.append(box);
   timer=setTimeout(()=>box.hidden=true,4600);
 }
 function close(){
   if(dialog.contains($('#toast')))document.body.append($('#toast'));
   if(dialog.open)dialog.close();dialog.replaceChildren();
 }
 dialog.oncancel=ev=>{ev.preventDefault();close()};
 function modal(title,html){
   close();dialog.innerHTML='<div class="row dialogtitle"><h2 id="heading"></h2><button class="ghost small" aria-label="Close">'+icon('close')+'</button></div><div class="dialogbody">'+html+'</div>';
   dialog.setAttribute('aria-labelledby','heading');dialog.querySelector('h2').textContent=title;
   dialog.querySelector('button').onclick=close;dialog.showModal();return dialog.querySelector('.dialogbody');
 }
 // Background lookups and device control do not write shared records. A real
 // edit must use the revision the operator saw, never the latest poll result.
 const readOnly=new Set(['setup','join','login','logout','agents.models','agents.connection','agents.connections',
   'hr.bankDetails','time_requests.detail','versions.list','versions.detail','monthly.period','timesheets.history',
   'forms.results','workflow.docx','travel.docx','travel.print','executive.export','payroll.attendancePreview']);
 function sharedEdit(action){
   return !readOnly.has(action)&&!action.endsWith('.preview')&&!/^(backup|computers|link|workers|ollama)\./.test(action);
 }
 async function api(body){
   if(!body)return request();
   writes++;writeSeq++;
   try{return await request(body)}finally{writes--}
 }
 async function request(body){
   const snapshot=s;
   const url=body?(['exchange.accept','exchange.preview','exchange.apply'].includes(body.action)?'/api/transfer':'/api/action'):'/api/state';
   const headers={'Content-Type':'application/json'};
   if(body&&isLive()&&sharedEdit(body.action))headers['X-Oyudent-Revision']=String(snapshot.workspaceRev);
   const r=await fetch(url,body?{method:'POST',headers,body:JSON.stringify(body)}:{cache:'no-store'});
   const data=await r.json();
   if(!r.ok||data.error){
     if(r.status===401&&data.linkExpired){close();s=null;CEO.unsaved=null;location.replace('/')}
     else if(r.status===401&&s?.user){close();s=null;refresh()}
     else if(r.status===409&&snapshot===s&&isLive()&&data.error?.startsWith('Another computer saved changes.')){
       syncStatus('pending');
       throw Error(t(data.error,'Өөр компьютер дээр өөрчлөлт хадгалсан байна. Засвараа хуулж аваад хуудсаа шинэчилж, харьцуулсны дараа хадгална уу.'));
     }
     throw Error(data.error||t('Request failed','Хүсэлт амжилтгүй'))
   }
   const revision=r.headers.get('X-Oyudent-Revision');
   if(body&&snapshot===s&&s?.live&&/^\d+\/\d+$/.test(revision)){
     const [prior,next]=revision.split('/').map(Number);
     if(prior===s.workspaceRev&&Number.isSafeInteger(next)&&next>=prior)s.workspaceRev=next;
   }
   if(!body)CEO.payPolicy?.restore(data);
   else if(CEO.payPolicy?.saved(s,body,data)===false)toast(t('Amounts saved. Browser storage unavailable for extra settings.','Дүн хадгалагдсан ч нэмэлт тохиргоог хөтөч дээр хадгалж чадсангүй.'));
   return data;
 }
 async function act(body){try{const res=await api(body);if(['setup','join','login','logout'].includes(body.action)){try{localStorage.setItem('oyudent-relogin',String(Date.now()))}catch{}}await refresh();return res}catch(err){toast(err.message);throw err}}
 function go(page,id=''){
   // Older shortcuts may still contain a course ID under the legacy project route.
   if(id&&['projects','coursework','coursebudget','coursetasks'].includes(page)){
     const p=s?.workflow?.projects?.find(p=>p.id===id);
     if(page==='projects'&&p?.courseDate)page='coursework';
     if(p?.isEvent||page==='coursebudget'&&s?.requests?.some(b=>b.id===id&&b.plan.kind==='event'))
       page=({coursework:'eventwork',coursebudget:'eventbudget',coursetasks:'eventtasks'})[page]||page;
   }
   if(CEO.beforeLeave&&!CEO.beforeLeave())return;
   CEO.beforeLeave=null;
   close();navID=id;route=page==='requests'?'budget':page;
   if(location.hash!=='#'+route || history.state?.navID!==navID)history.pushState({navID},'','#'+route);
   window.scrollTo(0,0);refresh();
 }
 window.onpopstate=()=>{
   if(CEO.beforeLeave&&!CEO.beforeLeave()){history.pushState(null,'','#'+route);return}
   CEO.beforeLeave=null;close();route=location.hash.slice(1);navID=history.state?.navID||'';refresh()};
 function lang(){
   return '<button class="lang small" id="lang" aria-label="English / Монгол"><span class="'+(!mn?'on':'')+'">EN</span><span class="'+(mn?'on':'')+'">МН</span></button>';
 }
 function bindLang(){
   $('#lang').onclick=()=>{if(CEO.beforeLeave&&!CEO.beforeLeave())return;mn=!mn;try{localStorage.setItem('oyudent-lang',mn?'mn':'en')}catch{}render()};
 }
 function login(){
   const manager=s.manager;
   document.title=manager?t('Oyudent Manager','Oyudent Менежер'):'Oyudent CEO';
   const mode=s.setup?'setup':authMode==='join'?'join':'login',join=mode==='join',setup=s.setup;
   app.innerHTML=`<div class="signin"><aside>${logo()}<div><div class="eyebrow">OYUDENT &nbsp; / &nbsp; ${manager?t('MANAGER','МЕНЕЖЕР'):t('LEADERSHIP','УДИРДЛАГА')}</div>
   <h1>${manager?t('Prepare your team’s records offline.','Багийн бүртгэлээ дотоодод бэлтгэнэ үү.'):t('From company goals to weekly decisions.','Байгууллагын зорилгоос долоо хоногийн шийдвэр хүртэл.')}</h1>
   <p>${manager?t('Load the file from your CEO. Update team records here, then export your work for review.','Захирлаас авсан файлаа нээнэ. Бүртгэлээ шинэчилж, хянуулахаар файл үүсгэнэ.'):t('Plan courses, review team forecasts and see where your budget goes.','Сургалтаа төлөвлөж, багийн төлөв болон төсвийн зарцуулалтаа хянаарай.')}</p></div>
   <div class="art"><svg viewBox="0 0 500 150" fill="none"><path d="M0 125Q50 80 100 100T200 80T300 70T400 50T500 20V155H0" fill="#5ae1b321" stroke="#74d8bb" stroke-width="3"/><path d="M0 145Q50 120 100 128T200 118T300 98T400 88T500 48V155H0" fill="#76ccff28" stroke="#91bce5" stroke-width="3"/></svg></div></aside>
   <section><form class="stack"><div class="row"><div class="eyebrow">OYUDENT ${manager?t('MANAGER','МЕНЕЖЕР'):'CEO'}</div>${lang()}</div><h1>${setup?t('Create your workspace','Ажлын орчин үүсгэх'):join?t('Join a department','Хэлтэст нэгдэх'):t('Welcome back','Тавтай морил')}</h1>
   ${manager?'<p>'+t('Use a separate manager login on this computer. Your CEO’s database stays on their computer.','Энэ компьютер дээр менежерийн тусдаа эрх ашиглана. Захирлын мэдээллийн сан тусдаа байна.')+'</p>':setup?'<p>'+t('Set up the private CEO account on this computer.','Энэ компьютер дээр удирдлагын бүртгэл үүсгэнэ үү.')+'</p>':''}
   ${mode!=='login'?'<label>'+t('Full name','Нэр')+'<input name="name" required autocomplete="name" maxlength="240"></label>':''}
   <label>${t('Email','Цахим шуудан')}<input type="email" name="email" required autocomplete="username"></label>
   ${join?'<label>'+t('Invitation code','Урилгын код')+'<input name="code" required></label>':''}
   <label>${t('Password','Нууц үг')}<input name="password" type="password" autocomplete="${mode==='login'?'current':'new'}-password" required minlength="10" maxlength="256" placeholder="${t('At least 10 characters','10-аас доошгүй тэмдэгт')}"></label>
   <button class="primary">${manager&&setup?t('Create manager account','Менежерийн эрх үүсгэх'):setup?t('Create CEO account','Бүртгэл үүсгэх'):join?t('Join team','Нэгдэх'):t('Sign in','Нэвтрэх')}${icon('arrow')}</button>
   ${setup||manager?'':'<button class="ghost" type="button" id="mode">'+(join?t('Back to sign in','Нэвтрэх'):t('Use an invitation code','Урилгын код ашиглах'))+'</button>'}
   </form></section></div>`;
   bindLang();
   if(!setup&&!manager)$('#mode').onclick=()=>{authMode=join?'login':'join';login()};
   $('form').onsubmit=async ev=>{
     ev.preventDefault();const button=ev.target.querySelector('.primary');button.disabled=true;
     try{authMode='';await act({action:mode,...Object.fromEntries(new FormData(ev.target))})}catch{}finally{button.disabled=false}
   }
 }
 function render(restore={}){
   view=restore;view.shownDate=today();
   CEO.detachMap?.();
   document.documentElement.lang=mn?'mn':'en';
   if(!s?.user||CEO.workspaceOwner!==s.user.id||!s.user.admin)CEO.clearAttendance?.();
   if(!s?.user)return login();
   const admin=s.user.admin,manager=s.manager;
   if(CEO.workspaceOwner!==s.user.id){CEO.workspaceOwner=s.user.id;CEO.salaryMonth='';CEO.currentCourse='';CEO.currentBudget='';CEO.currentEvent='';CEO.currentEventBudget=''}
   CEO.beforeLeave=null;CEO.unsaved=null;
   const shell=CEO.suite({s,t,icon,today:today(),esc,lang,night,route,go,date});
   const {items,name}=shell;
   route=shell.route;
   const frame=!manager&&['budget','spend','teams'].includes(route);
   document.title=name+' · Oyudent '+(manager?t('Manager','Менежер'):'CEO')+' '+s.version;
   app.innerHTML=shell.html;
   if(isLive())syncStatus('ready');
   document.querySelectorAll('#app [data-route]').forEach(b=>b.onclick=()=>go(b.dataset.route,b.dataset.linkId||''));
   shell.bind({modal,close});
   bindLang();
   if(manager)$('#finder').remove();else $('#finder').onclick=()=>CEO.search({s,go,t,icon,esc,items,modal,close,money,today:today()});
   $('#theme').onclick=()=>{
     night=!night;document.documentElement.classList.toggle('night',night);
     $('#theme').innerHTML=icon(night?'sun':'moon');
     document.querySelector('.frame iframe,.cb-linked iframe')?.contentDocument?.documentElement.classList.toggle('night',night);
     try{localStorage.setItem('oyudent-theme',night?'night':'day')}catch{}
   };
   if($('#logout'))$('#logout').onclick=async()=>{if(CEO.beforeLeave&&!CEO.beforeLeave())return;try{route='home';authMode='';navID='';await act({action:'logout'});history.replaceState(null,'',location.pathname)}catch{}};
   if($('#link-exit'))$('#link-exit').onclick=async()=>{
     if(CEO.beforeLeave&&!CEO.beforeLeave())return;
     try{
       const reply=await fetch('/link-logout',{method:'POST'});
       if(!reply.ok&&reply.status!==401)throw Error();
       close();CEO.unsaved=null;s=null;location.replace('/');
     }catch{toast(t('Could not disconnect. Close the browser and lock Link on the Mac.','Салгаж чадсангүй. Хөтчөө хаагаад Mac дээр Link-г түгжинэ үү.'))}
   };
   $('#refresh').onclick=manualRefresh;
   const root=$('#content');
   if(s.live&&s.user.admin&&!s.timesheets?.clientField&&['hr','attendance','payroll','salaryemployees','salaryadvances','salaryreports','timesheets'].includes(route)){
     const notice=document.createElement('div');
     notice.className='manager-guide';
     notice.textContent=t('Older Live window. Start Live v3.0.0 for employee PINs and client entries.',
      'Хуучин Live хувилбар. Ажилтны ПИН, харилцагчийн бүртгэлд Live v3.0.0 хувилбарыг нээнэ үү.');
     root.before(notice);
   }
   if(frame){
     updateAlerts();
     const query=new URLSearchParams({section:route==='budget'?'requests':route});
     if(['course','new'].includes(navID))query.set('new',navID);else if(navID)query.set('id',navID);
     const iframe=document.createElement('iframe');iframe.src='budget.html?'+query;iframe.title=name;root.append(iframe);navID='';return;
   }
   const id=navID;navID='';
   const context={s,id,root,t,esc,money,num,date,today:today(),act,api,modal,close,toast,go,icon,csv,save,refresh,syncView:view};
   if(manager&&route!=='exchange'){
     const hint=document.createElement('div');
     hint.className='manager-guide';
     hint.innerHTML='<span><b>'+esc(s.exchange.team.dept||t('All departments','Бүх хэлтэс'))+'</b> · '+t('Changes stay on this computer until you export a file.','Экспорт хийх хүртэл өөрчлөлт зөвхөн энэ компьютерт хадгалагдана.')+'</span><button class="small">'+icon('exchange')+t('Manager files','Менежерийн файл')+'</button>';
     root.before(hint);
     hint.querySelector('button').onclick=()=>go('exchange');
   }
   if(manager&&route==='budget')CEO.pages.managerbudget(context);
   else CEO.pages[route](context);
   if(admin&&!manager&&s.time_requests?.items)CEO.requestBadge(context);
   updateAlerts();
 }
 function updateAlerts(){
   if(s?.user&&!s.manager)CEO.updateAlerts({s,t,icon,esc,today:today(),modal,go});
 }
 async function refresh(){
   const n=++seq;
   loading=true;
   try{const result=await api();if(n!==seq)return;s=result;render()}
   catch(err){console.error(err);if(!s){app.innerHTML='<div class="waiting"><button id="retry">Retry / Дахин оролдох</button></div>';$('#retry').onclick=refresh}toast(err.message)}
   finally{if(n===seq)loading=false}
 }
 function budgetCount(pending){
   const link=document.querySelector('.su-tabs [data-route="budget"]');
   if(link){
     link.querySelector('b')?.remove();
     if(pending){const badge=document.createElement('b');badge.textContent=pending;link.append(badge)}
   }
 }
 window.addEventListener('message',async ev=>{
   if(ev.origin!==location.origin||ev.source!==document.querySelector('.frame iframe')?.contentWindow||!s?.user)return;
   const {pending,userID}=ev.data||{};
   if(!Number.isSafeInteger(pending)||pending<0)return;
   if(userID!==s.user.id){location.reload();return}
   budgetCount(pending);
   if(s.user.admin&&pending!==s.requests.filter(b=>b.status==='pending').length){
     const snapshot=s;
     try{
       const fresh=await api();
       if(s===snapshot&&s.user.id===fresh.user?.id){s.requests=fresh.requests;updateAlerts()}
     }catch(err){toast(err.message)}
   }
 });
 window.addEventListener('storage',ev=>{if(ev.key==='oyudent-relogin')location.reload()});
 window.addEventListener('keydown',ev=>{
   if((ev.metaKey||ev.ctrlKey)&&ev.key.toLowerCase()==='k'&&$('#finder')&&!dialog.open){ev.preventDefault();$('#finder').click()}
   if(ev.key==='Escape'&&$('.layout.expanded'))$('#shade')?.click();
 });
 window.addEventListener('DOMContentLoaded',()=>{route=location.hash.slice(1);refresh()});
 window.addEventListener('beforeunload',ev=>{if(CEO.unsaved?.()){ev.preventDefault();ev.returnValue=''}});
 const isLive=()=>s?.live&&s.user?.admin&&!s.manager&&!s.demo&&Number.isSafeInteger(s.workspaceRev);
 function manualRefresh(){
   if(isLive()&&(loading||writes||dialog.open))return;
   if(CEO.beforeLeave&&!CEO.beforeLeave())return;
   if(isLive()&&!CEO.beforeLeave&&!safePage()&&!confirm(t(
    'Refresh this page? Unsaved edits and imports will be lost.',
    'Хуудсыг шинэчлэх үү? Хадгалаагүй засвар болон оруулсан файл устах болно.')))return;
   refresh();
 }
 // Only remount screens with a read-only register or explicitly retained view state.
 // Editors, imports, worker pairing and embedded budgets stay mounted until the user leaves.
 const registers=new Set(['home','briefing','approvals','map','overview','strategy','weekly','reviews','assignments','projecttasks','coursetasks','eventtasks',
   'projects','proposals','meetings','agreements','coursework','eventwork','yearplan','events',
   'course','eventresults','travel','monthly','salaryadvances','hr','people','salaryemployees',
   'payroll','salaryreports','timesheets','social','feedback','reportinbox']);
 function safePage(){
   if(!registers.has(route)||CEO.unsaved?.()||$('#content iframe,#content input[type=file],#content textarea,#content [contenteditable],#content form:not(.cmd-create):not(#pay-calendar)'))return false;
   if(route==='payroll'||route==='salaryreports'){
     if(!$('#pay-month'))return false; // Never leave a payslip or editor.
     const cal=$('#pay-calendar');
     if(cal){
       const plan=CEO.paySchedule.get(s,$('#pay-month').value);
       if(cal.elements.days.value!==String(plan.workdays||'')||+cal.elements.daily.value!==plan.hoursPerDay)return false;
     }
   }
   if(route==='monthly'||route==='salaryadvances'){
     // Historical periods outside the loaded range would issue a POST on mount.
     return !$('#content [data-roster-search]')?.value&&[...app.querySelectorAll('.mt [data-month],.mt [data-compare-month]')]
       .every(x=>x.value>=s.monthly.from&&x.value<=s.monthly.through);
   }
   if(['assignments','projecttasks','coursetasks','eventtasks','travel','feedback','social'].includes(route))return true; // filters are retained
   if($('#content .ag-inbox-pager [data-newer]:enabled'))return false;
   if($('#content input[type=search]')?.value||$('#content [data-view=leave][aria-pressed=true]'))return false;
   return ![...app.querySelectorAll('#content select')].some(x=>x.selectedIndex>0&&!x.matches('[data-period],#pay-quick')&&route!=='overview');
 }
 function canApply(budget){
   return !document.hidden&&!dialog.open&&!loading&&!writes&&!$('.su-layout.expanded,details[open],.nm-window:active,[aria-busy=true]')&&
    !document.activeElement?.matches('input,select,textarea,[contenteditable]')&&
    !window.getSelection()?.toString()&&(budget?budget.ready():safePage());
 }
 const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Ulaanbaatar'});
 let lastChecked;
 function syncStatus(mode){
   let label=$('#sync-status');
   if(!label){
     label=document.createElement('span');
     label.id='sync-status';label.className='su-mode';label.setAttribute('role','status');
     $('.su-current').append(label);
     const details=document.createElement('small');
     details.id='sync-details';$('.su-account>div small:last-of-type').after(details);
   }
   const pending=mode==='pending',retry=mode==='retry';
   if(!retry)lastChecked=Date.now();
   const status=retry?t('Offline · retrying','Сүлжээнд дахин холбогдож байна'):pending?t('Sync paused','Шинэчлэл түр зогссон'):t('Synced','Шинэчлэгдсэн');
   const stamp=t('Last checked','Сүүлд шалгасан')+' '+clock.format(lastChecked)+' UBT';
   label.title=t('Auto sync','Автомат шинэчлэл')+' · '+stamp;
   $('#sync-details').textContent=status+' · '+stamp;
   if(label.dataset.state===mode)return;
   label.dataset.state=mode;
   label.textContent=status;
   $('#link-update')?.remove();
   if(!pending&&!retry)return;
   const button=document.createElement('button');
   button.className='small';button.id='link-update';
   button.textContent=retry?t('Connection lost · Retry','Холболт тасарлаа · Дахин оролдох'):t('New changes · Refresh','Өөрчлөлт орлоо · Шинэчлэх');
   button.onclick=retry?checkRequests:manualRefresh;
   $('.su-layout').append(button);
 }
 const newRequest=items=>items.some(r=>r.status==='pending'&&!s.time_requests.items.some(x=>r.id===x.id));
 const notifyRequest=()=>toast(t('New timesheet change request in Salary → Timesheets.','Цалин → Цагийн бүртгэлд засварын хүсэлт ирлээ.'));
 function updateRequests(incoming){
   const prior=s.time_requests.items;
   if(incoming.items.length===prior.length&&incoming.items.every((r,i)=>r.id===prior[i].id&&r.status===prior[i].status))return;
   const isNew=newRequest(incoming.items);
   s.time_requests=incoming;
   const ctx={s,root:$('#content'),t,esc,money,num,date,api,modal,close,toast,icon,refresh};
   CEO.requestBadge(ctx);
   updateAlerts();
   if(route==='timesheets'&&!$('[data-change-inbox] details[open]'))CEO.requestInbox(ctx);
   if(isNew)notifyRequest();
 }
 // A poll may overlap navigation, a save, a drag or the start of a draft. Check
 // the same view and write generation both before and after fetching its data.
 let checkingChanges=false;
 async function checkRequests(){
   if(!s?.user?.admin||s.manager||s.demo||!s.time_requests?.items||(!isLive()&&dialog.open)||document.hidden||checkingChanges||loading||writes)return;
   const snapshot=s,n=seq,w=writeSeq,screen=view;
   const current=()=>snapshot===s&&n===seq&&w===writeSeq&&screen===view&&!document.hidden;
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
   async function read(path){
     const res=await fetch(path,{cache:'no-store',signal:controller.signal});
     if(res.status===401&&snapshot===s&&s.link){
       close();CEO.unsaved=null;s=null;app.replaceChildren();location.replace('/');return;
     }
     if(!res.ok)throw Error('Sync failed');
     return res.json();
   }
   checkingChanges=true;
   try{
     if(!isLive()){
       const incoming=await read('/api/time-requests');
       if(current()&&!dialog.open&&Array.isArray(incoming.items))updateRequests(incoming);
       return;
     }
     const latest=await read('/api/revision');
     if(!current())return;
     if(!Number.isSafeInteger(latest.workspaceRev))throw Error('Missing workspace revision');
     const budget=$('#content.frame iframe')?.contentWindow?.budgetSync;
     const shown=budget?.revision??s.workspaceRev;
     const newDay=(route==='home'||route==='briefing'||route==='approvals')&&screen.shownDate!==today();
     if(latest.workspaceRev===shown&&!newDay){syncStatus('ready');return}
     if((latest.workspaceRev>shown||newDay)&&canApply(budget)){
       const fresh=await read('/api/state');
       if(!current())return;
       if(!fresh.live||!fresh.user?.admin||fresh.user.id!==s.user.id||!!fresh.link!==!!s.link||
          !Number.isSafeInteger(fresh.workspaceRev)||fresh.workspaceRev<latest.workspaceRev)throw Error('Workspace changed');
       if(canApply(budget)){
         const added=newRequest(fresh.time_requests.items);
         CEO.payPolicy?.restore(fresh);
         if(budget){
           if(!budget.apply(fresh)){syncStatus('pending');return}
           s=fresh;budgetCount(s.requests.filter(x=>x.status==='pending').length);
           updateAlerts();syncStatus('ready');
           if(added)notifyRequest();
           return;
         }
         const scroll=['.cmd-tasks','.wf-list','.nm-list','[data-roster]','.su-tabs'].map(key=>[key,$(key)?.scrollTop]);
         const {scrollX,scrollY}=window;
         s=fresh;render(screen);
         for(const [key,top] of scroll)if(top&&$(key))$(key).scrollTop=top;
         if(scrollX||scrollY)window.scrollTo(scrollX,scrollY);
         if(added)notifyRequest();
         return;
       }
     }
     syncStatus('pending');
     if(!dialog.open&&view.requestsRev!==latest.workspaceRev){
       const incoming=await read('/api/time-requests');
       if(current()&&!dialog.open&&Array.isArray(incoming.items)){
         updateRequests(incoming);
         view.requestsRev=latest.workspaceRev;
       }
     }
   }catch{if(current()&&isLive())syncStatus('retry')}
   finally{clearTimeout(timeout);checkingChanges=false}
 }
 setInterval(()=>isLive()&&checkRequests(),5000);
 setInterval(()=>!isLive()&&checkRequests(),20000);
 document.addEventListener('visibilitychange',checkRequests);
 window.addEventListener('online',checkRequests);
 window.addEventListener('pageshow',e=>{if(e.persisted)isLive()?checkRequests():refresh()});
 setInterval(()=>{if(!isLive()&&s?.user&&!document.hidden&&!dialog.open&&route==='overview')refresh()},60000);
})();
