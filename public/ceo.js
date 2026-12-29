'use strict';
window.CEO={pages:{}};
(()=>{
 const $=x=>document.querySelector(x),app=$('#app'),dialog=$('#modal');
 let s,seq=0,mn=false,navID='',route='',timer,authMode='';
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
 exchange:'M3 7h17l-5-5M21 17H4l5 5',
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
 async function api(body){
   const url=body?(['exchange.accept','exchange.preview','exchange.apply'].includes(body.action)?'/api/transfer':'/api/action'):'/api/state';
   const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
   const data=await r.json();
   if(!r.ok||data.error){
     if(r.status===401&&s?.user){close();s=null;refresh()}
     throw Error(data.error||t('Request failed','Хүсэлт амжилтгүй'))
   }
   return data;
 }
 async function act(body){try{const res=await api(body);if(['setup','join','login','logout'].includes(body.action)){try{localStorage.setItem('oyudent-relogin',String(Date.now()))}catch{}}await refresh();return res}catch(err){toast(err.message);throw err}}
 function go(page,id=''){
   close();navID=id;route=page==='requests'?'budget':page;
   if(location.hash!=='#'+route)history.pushState({navID},'','#'+route);
   window.scrollTo(0,0);refresh();
 }
 window.onpopstate=()=>{close();route=location.hash.slice(1);navID=history.state?.navID||'';refresh()};
 function lang(){
   return '<button class="lang small" id="lang" aria-label="English / Монгол"><span class="'+(!mn?'on':'')+'">EN</span><span class="'+(mn?'on':'')+'">МН</span></button>';
 }
 function bindLang(){
   $('#lang').onclick=()=>{mn=!mn;try{localStorage.setItem('oyudent-lang',mn?'mn':'en')}catch{}render()};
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
 function render(){
   document.documentElement.lang=mn?'mn':'en';
   if(!s?.user)return login();
   const admin=s.user.admin,manager=s.manager;
   const exchange=['exchange',t('Manager files','Менежерийн файл'),true];
   const planner=['staffwork',t('Staff planner','Ажлын төлөвлөгөө'),true];
   const groups=manager?[
     [t('Local workspace','Дотоод ажлын орчин'),[exchange]],
     ...(s.exchange?.team?[
       [t('Team','Баг'),[['hr',t('Employees','Ажилтны бүртгэл')],planner,['timesheets',t('Timesheets','Цагийн бүртгэл')]]],
       [t('Budget','Төсөв'),[['budget',t('Budgets & spending','Төсөв, зарцуулалт')],['budgetimport',t('New budget','Шинэ төсөв')]]]
     ]:[])
   ]:[
    [t('Workspace','Ажлын орчин'),[['map',t('Command map','Удирдлагын зураглал')],['overview',t('Overview','Тойм')],['strategy',t('Strategy & goals','Стратеги, зорилго')],['weekly',t('Weekly forecasts','7 хоногийн төлөв')],['reviews',t('Decisions & reviews','Шийдвэр, үнэлгээ'),true]]],
    [t('Execution','Гүйцэтгэл'),[['proposals',t('Proposals','Төслийн санал')],['projects',t('Projects','Төслүүд')],['meetings',t('Meetings','Хурал')],['agreements',t('Agreements','Гэрээ')]]],
    [t('Finance','Санхүү'),[['budget',t('Budget requests','Төсвийн хүсэлт')],['budgetimport',t('Upload budget','Төсөв оруулах')],['spend',t('Spending & results','Зарцуулалт, үр дүн')],['course',t('Courses & events','Сургалт, арга хэмжээ')],['payroll',t('Payroll','Цалин'),true]]],
    [t('Organization','Байгууллага'),[exchange,['hr',admin?t('Employees','Ажилтны бүртгэл'):t('My work','Миний ажил')],planner,['timesheets',t('Timesheets','Цагийн бүртгэл')],['people',t('People & org chart','Ажилтнууд, бүтэц')],['teams',t('Departments','Хэлтсүүд'),true],['forms',t('Survey studio','Судалгаа үүсгэх'),true],['feedback',t('Customer feedback','Хэрэглэгчийн санал'),true],['ai',t('Local AI','Дотоод AI'),true],['versions',t('Version history','Хувилбарын түүх'),true]]]
   ];
   const items=groups.flatMap(g=>g[1]).filter(m=>!m[2]||admin);
   if(!items.some(x=>x[0]===route))route=manager?'exchange':'map';
   const name=items.find(x=>x[0]===route)[1],pending=s.requests.filter(b=>b.status==='pending').length;
   const frame=!manager&&['budget','spend','teams'].includes(route);
   const countProposals=(s.workflow?.proposals||[]).filter(p=>admin&&p.status==='ceo'||p.status==='department'&&p.reviewer===s.user.id).length;
   const username=esc(s.user.name),initials=esc(s.user.name.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase());
   const hourQueue=s.timesheets.sheets.filter(r=>r.status===(admin&&!manager?'submitted':'returned')).length;
   const requests=admin&&!manager?s.hr.leave.filter(r=>r.status==='pending').length:0;
   document.title=name+' · Oyudent '+(manager?t('Manager','Менежер'):'CEO')+' '+s.version;
   const railScroll=$('.rail nav')?.scrollTop||0;
   app.innerHTML=`<div class="layout"><button id="shade" aria-label="Close menu"></button><aside class="rail">
    ${logo()}<div class="hr-version">v${esc(s.version)} · ${manager?t('LOCAL ONLY','ДОТООД') :s.demo?'DEMO':s.surveyOnly?'SURVEY LAN':s.lan?'OFFICE LAN':'OYUDENT'}</div><nav>${groups.map(([title,links])=>`<div class="sectionlabel">${title}</div>`+links.filter(item=>!item[2]||admin).map(([key,label])=>
      `<button class="navitem ${key===route?'active':''}" data-route="${key}" ${key===route?'aria-current="page"':''}>${icon(key)}${label}${key==='timesheets'&&hourQueue?'<b>'+hourQueue+'</b>':key==='hr'&&requests?'<b>'+requests+'</b>':key==='budget'&&pending?'<b>'+pending+'</b>':key==='proposals'&&countProposals?'<b>'+countProposals+'</b>':''}</button>`).join('')).join('')}</nav>
    <footer><span class="avatar">${initials}</span><div><b>${username}</b><small>${manager?t('Manager','Менежер'):admin?t('Chief executive','Гүйцэтгэх захирал'):esc(s.user.dept)}</small></div>
    ${s.demo?'':'<button id="logout" title="'+t('Sign out','Гарах')+'" class="ghost small">'+icon('logout')+'</button>'}</footer></aside>
    <div class="work"><header class="topbar"><div class="actions"><button class="ghost small" id="mobile" aria-label="Menu">${icon('menu')}</button>
    <b>${name}</b>${manager?'<span class="demotag">'+t('Manager','Менежер')+'</span>':s.demo?'<span class="demotag">'+t('Demo','Туршилт')+'</span>':''}</div>
    <div class="actions"><button class="small" id="finder" aria-label="${t('Search','Хайх')}" title="Ctrl / ⌘ + K">${icon('search')}<span>${t('Find','Хайх')}</span><kbd>⌘ K</kbd></button><span class="day">${icon('calendar')}${date(today(),true)}</span><button class="small ghost" title="${t('Refresh','Шинэчлэх')}" id="refresh">${icon('refresh')}</button><button class="small ghost" id="theme" title="${t('Switch theme','Өнгө солих')}">${icon(night?'sun':'moon')}</button>${lang()}</div></header>
    <main id="content" class="${frame?'frame':route==='map'?'space mapspace':'space'}"></main></div></div>`;
   bindLang();
   $('.rail nav').scrollTop=railScroll;
   if(manager)$('#finder').remove();else $('#finder').onclick=()=>CEO.search({s,go,t,icon,esc,items,modal,close,money,today:today()});
   $('#theme').onclick=()=>{
     night=!night;document.documentElement.classList.toggle('night',night);
     $('#theme').innerHTML=icon(night?'sun':'moon');
     document.querySelector('.frame iframe')?.contentDocument?.documentElement.classList.toggle('night',night);
     try{localStorage.setItem('oyudent-theme',night?'night':'day')}catch{}
   };
   $('#mobile').onclick=()=>$('.layout').classList.add('expanded');
   $('#shade').onclick=()=>$('.layout').classList.remove('expanded');
   document.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>go(b.dataset.route));
   if($('#logout'))$('#logout').onclick=async()=>{try{route='map';authMode='';navID='';await act({action:'logout'});history.replaceState(null,'',location.pathname)}catch{}};
   $('#refresh').onclick=()=>refresh();
   const root=$('#content');
   if(frame){
     const query=new URLSearchParams({section:route==='budget'?'requests':route});
     if(['course','new'].includes(navID))query.set('new',navID);else if(navID)query.set('id',navID);
     const iframe=document.createElement('iframe');iframe.src='budget.html?'+query;iframe.title=name;root.append(iframe);navID='';return;
   }
   const id=navID;navID='';
   const context={s,id,root,t,esc,money,num,date,today:today(),act,api,modal,close,toast,go,icon,csv,save,refresh};
   if(manager&&route!=='exchange'){
     const hint=document.createElement('div');
     hint.className='manager-guide';
     hint.innerHTML='<span><b>'+esc(s.exchange.team.dept||t('All departments','Бүх хэлтэс'))+'</b> · '+t('Changes stay on this computer until you export a file.','Экспорт хийх хүртэл өөрчлөлт зөвхөн энэ компьютерт хадгалагдана.')+'</span><button class="small">'+icon('exchange')+t('Manager files','Менежерийн файл')+'</button>';
     root.before(hint);
     hint.querySelector('button').onclick=()=>go('exchange');
   }
   if(manager&&route==='budget')CEO.pages.managerbudget(context);
   else CEO.pages[route](context);
 }
 async function refresh(){
   const n=++seq;
   try{const result=await api();if(n!==seq)return;s=result;render()}
   catch(err){console.error(err);if(!s){app.innerHTML='<div class="waiting"><button id="retry">Retry / Дахин оролдох</button></div>';$('#retry').onclick=refresh}toast(err.message)}
 }
 window.addEventListener('message',ev=>{
   if(ev.origin!==location.origin||ev.source!==document.querySelector('.frame iframe')?.contentWindow||!s?.user)return;
   const {pending,userID}=ev.data||{};
   if(!Number.isSafeInteger(pending)||pending<0)return;
   if(userID!==s.user.id){location.reload();return}
   const link=document.querySelector('[data-route="budget"]');
   link.querySelector('b')?.remove();
   if(pending){const badge=document.createElement('b');badge.textContent=pending;link.append(badge)}
 });
 window.addEventListener('storage',ev=>{if(ev.key==='oyudent-relogin')location.reload()});
 window.addEventListener('keydown',ev=>{
   if((ev.metaKey||ev.ctrlKey)&&ev.key.toLowerCase()==='k'&&$('#finder')&&!dialog.open){ev.preventDefault();$('#finder').click()}
   if(ev.key==='Escape')$('.layout')?.classList.remove('expanded');
 });
 window.addEventListener('DOMContentLoaded',()=>{route=location.hash.slice(1);refresh()});
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
 setInterval(()=>{if(s?.user&&!document.hidden&&!dialog.open&&route==='overview')refresh()},60000);
})();
