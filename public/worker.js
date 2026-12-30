(()=>{
 'use strict';
 const q=x=>document.querySelector(x),root=q('#worker'),dialog=q('#modal'),exit=q('#exit');
 let mn=(navigator.language||'').startsWith('mn'),timer,sequence=0;
 const t=(en,mon)=>mn?mon:en,esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=v=>Number(v||0).toLocaleString('en-US');
 const fragment=location.hash.slice(1);
 const prefill=(new URLSearchParams(fragment).get('id')||'').slice(0,40);
 // Older Live processes can still be running during an upgrade.
 let legacy=false,oldCode=/^[A-Z2-9]{12}$/.test(fragment)?fragment:'';
 if(location.hash)history.replaceState(null,'',location.pathname);
 const close=()=>{preserveAlert();if(dialog.open)dialog.close();dialog.replaceChildren()};
 function modal(title,html){
  close();dialog.innerHTML=`<div class="row"><h2>${esc(title)}</h2><button aria-label="Close">×</button></div><div class="inner">${html}</div>`;
  dialog.querySelector('button').onclick=close;dialog.showModal();return q('#modal .inner');
 }
 function toast(str){
  const note=q('#notification');
  (dialog.open?dialog:document.body).append(note);
  note.textContent=str;note.hidden=false;clearTimeout(timer);timer=setTimeout(()=>note.hidden=true,4600);
 }
 function preserveAlert(){if(dialog.contains(q('#notification')))document.body.append(q('#notification'))}
 dialog.oncancel=()=>preserveAlert();
 dialog.addEventListener('close',preserveAlert);
 const safeClose=close;
 async function api(body){
  const res=await fetch(body?'/worker':'/me',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await res.json();
  if(!res.ok){
   if(res.status===401){
    if(!body)legacy=data.error==='Sign in with your own code.';
    safeClose();login(body?.employee||'',legacy&&!body?oldCode:'');
    oldCode='';
    if(body?.action==='enter'&&!legacy)throw Error(t('Check your employee code and four-digit PIN.','Ажилтны код болон дөрвөн оронтой ПИН-ээ шалгана уу.'));
   }
   if(res.status===429)throw Error(t('Too many attempts. Try again in 10 minutes.','Олон удаа оролдсон байна. 10 минутын дараа дахин оролдоно уу.'));
   throw Error(data.error||t('Check the connection.','Холболтоо шалгана уу.'));
  }
  return data;
 }
 const ctx={t,esc,num,root,toast,api,modal,close:safeClose,refresh};
 function header(){
  q('#title').textContent=t('My timesheet','Миний цагийн бүртгэл');exit.textContent=t('Sign out','Гарах');
  q('#language').textContent=mn?'EN':'МН';document.documentElement.lang=mn?'mn':'en';
 }
 function login(employee='',pin=''){
  header();exit.hidden=true;
  root.innerHTML=`<form class="panel stack login"><small>OYUDENT · ${t('EMPLOYEE ACCESS','АЖИЛТАН')}</small><h1>${t('Open your timesheet','Цагийн бүртгэлээ нээх')}</h1>
   ${legacy?`<label>${t('One-time code','Нэг удаагийн код')}<input id="code" autocomplete="off" maxlength="16" required></label>`:`
   <p>${t('Use your employee code and the PIN your manager set for you.','Ажилтны код болон удирдлагын тохируулсан ПИН-ээр нэвтэрнэ үү.')}</p>
   <label>${t('Employee code','Ажилтны код')}<input id="employee" maxlength="40" required autocomplete="username" spellcheck="false" autocapitalize="off"></label>
   <label>${t('4-digit PIN','4 оронтой ПИН')}<input id="code" type="password" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" autocomplete="off" placeholder="••••" required></label>`}
   <button class="primary">${t('Continue','Үргэлжлүүлэх')}</button></form>`;
  if(!legacy)q('#employee').value=employee;
  q('#code').value=pin;
  q('.login').onsubmit=async ev=>{
   ev.preventDefault();
   const btn=q('.login button'),employee=q('#employee')?.value.trim(),pin=q('#code').value;
   if(!legacy&&(!employee||!/^[0-9]{4}$/.test(pin)))return toast(t('Enter your code and four-digit PIN.','Ажилтны код болон дөрвөн оронтой ПИН-ээ оруулна уу.'));
   btn.disabled=true;q('#code').value='';
   try{home(await api(legacy?{action:'enter',code:pin}:{action:'enter',employee,pin}))}
   catch(err){toast(err.message)}finally{btn.disabled=false}
  };
 }
 function home(data){
  header();exit.hidden=false;
  const labels=OyuChanges.labels(t);
  const pending=id=>data.requests.some(r=>r.sheetId===id&&r.status==='pending');
  root.innerHTML=`<div class="stack">
   <div class="row"><div><small>${t('MY ATTENDANCE','МИНИЙ ИРЦ')}</small><h1>${esc(data.name)}</h1></div><button id="reload">${t('Refresh','Шинэчлэх')}</button></div>
   <section class="panel stack"><h2>${t('Monthly timesheets','Сарын бүртгэл')}</h2>
    ${data.sheets.map((sheet,i)=>`<div class="row sheet"><div><b>${sheet.period}</b>
     <p>${num(sheet.days)} ${t('days','өдөр')} · ${num(sheet.hours)} ${t('regular hours','энгийн цаг')} · ${num(sheet.otherBranchDays)} ${t('branch days','салбарын өдөр')}</p>
     ${sheet.locked||pending(sheet.id)?`<small>${sheet.locked?t('Payroll locked','Цалин баталсан'):labels.pending}</small>`:''}</div>
     <button data-sheet="${i}">${pending(sheet.id)||sheet.locked?t('View','Харах'):t('Review & edit','Шалгаж засах')}</button></div>`).join('')||`<p>${t('No timesheets yet. Ask your manager to import your attendance.','Бүртгэл алга. Ирцийн файлаа оруулахыг захирлаас хүснэ үү.')}</p>`}
   </section>
   <section class="panel stack"><h2>${t('My change requests','Миний засварын хүсэлт')}</h2>
    ${data.requests.map((r,i)=>`<div class="row sheet"><div><b>${r.period} · ${labels[r.status]}</b><p>${esc(r.reason)}</p>
     ${r.response?`<p>${t('Reply','Хариу')} · ${esc(r.response)}</p>`:''}</div><button data-request="${i}">${t('Compare','Харьцуулах')}</button></div>`).join('')||`<p>${t('No requests yet.','Хүсэлт алга.')}</p>`}</section>
   </div>`;
  q('#reload').onclick=refresh;
  root.querySelectorAll('[data-sheet]').forEach(btn=>btn.onclick=async()=>{
   const sheet=data.sheets[+btn.dataset.sheet];btn.disabled=true;
   try{
    const current=await api({action:'sheet',id:sheet.id});
    if(btn.isConnected)OyuChanges.edit(ctx,current,refresh,sheet.locked||pending(sheet.id));
   }catch(err){toast(err.message)}finally{btn.disabled=false}
  });
  root.querySelectorAll('[data-request]').forEach(btn=>btn.onclick=()=>OyuChanges.review(ctx,data.requests[+btn.dataset.request].id,false).catch(err=>toast(err.message)));
 }
 async function refresh(){
  const seq=++sequence;
  try{const data=await api();if(seq===sequence)home(data)}catch(err){if(seq===sequence&&!q('#code')){login();toast(err.message)}}
 }
 exit.onclick=async()=>{
  try{await api({action:'exit'});sequence++;login()}catch(err){toast(err.message)}
 };
 q('#language').onclick=()=>{
  if(q('.tc-editor')&&!confirm(t('Leave the editor and change language?','Засвараас гарч хэлээ солих уу?')))return;
  mn=!mn;
  if(q('#code'))login(q('#employee')?.value||'',q('#code').value);else refresh();
 };
 if(prefill)login(prefill);else refresh();
})();
