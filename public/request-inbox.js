/* Timesheet access is separate from management login. No link is distributed by this screen. */
(()=>{
 'use strict';
 const run=async(btn,ctx,work)=>{
  btn.disabled=true;
  try{await work()}catch(err){ctx.toast(err.message)}finally{btn.disabled=false}
 };
 async function sharing(ctx){
  const {s,esc:e,t,api,modal,toast}=ctx;
  const call=(name,params={})=>api({action:'workers.'+name,...params});
  const host=modal(t('Worker access','Ажилтны хандалт'),`<div class="stack tc-portal">${t('Checking connection…','Холболт шалгаж байна…')}</div>`);
  const q=x=>host.querySelector(x);
  const employees=s.hr.records.filter(p=>p.active&&!p.admin&&p.person!==s.user.id&&(p.rev||p.account));
  const box=q('.tc-portal');
  async function operate(btn,action,extras={}){
   if(btn.disabled||box.inert)return;
   const person=extras.person||q('[data-worker]')?.value;
   const address=q('[data-address]')?.value;
   btn.disabled=true;box.inert=true;
   try{
    const next=await call(action,extras);
    paint(next,person);
    const select=q('[data-address]');
    if(select&&address&&Array.from(select.options).some(o=>o.value===address))select.value=address;
    if(action==='setPin')toast(t('PIN saved. Previous sign-ins have ended.','ПИН хадгалагдлаа. Өмнөх нэвтрэлтийг дуусгалаа.'));
    if(action==='revoke')toast(t('PIN removed.','ПИН устгалаа.'));
   }catch(err){toast(err.message)}
   finally{box.inert=false;btn.disabled=false}
  }
  function paint(r,person){
   if(!box.isConnected)return;
   const ready=r.pinDigits===4;
   const connected=r.connected||[],configured=r.configured||[];
   const active=employees.filter(p=>connected.includes(p.person));
   const network=r.url?`<div class="row"><b>${r.local?t('This computer only','Зөвхөн энэ компьютер'):t('Office Wi-Fi · active','Оффисын Wi-Fi · нээлттэй')}</b>
    <button data-stop-sharing class="small danger">${t('Stop access for all','Бүх хандалтыг хаах')}</button></div>
    <label>${t('Shared worker address','Ажилтны нэвтрэх хаяг')}<input readonly data-url value="${e(r.url)}"></label>`:`
    <h3>${t('Share timesheets on office Wi-Fi','Оффисын Wi-Fi-аар цагийн бүртгэл хуваалцах')}</h3>
    <label>${t('Network address','Сүлжээний хаяг')}<select data-address>
     ${r.addresses.map(ip=>`<option value="${e(ip)}">${e(ip)} · ${t('Office network','Оффисын сүлжээ')}</option>`).join('')}
     <option value="127.0.0.1">${t('This computer only · test','Зөвхөн энэ компьютер · туршилт')}</option>
    </select></label>
    ${!r.addresses.length?`<p class="muted">${t('Connect to Wi-Fi and reopen this window to share with other devices.','Бусад төхөөрөмжтэй хуваалцахын тулд Wi-Fi-д холбогдоод цонхоо дахин нээнэ үү.')}</p>`:''}
    <button class="primary" data-start-sharing>${t('Start worker access','Ажилтны хандалт нээх')}</button>`;
   box.innerHTML=`${network}
    ${r.tls||r.local?'':`<div class="privacy">${t('HTTP is unencrypted. Use only trusted private Wi-Fi. Choose a PIN used only for timesheets.','HTTP холболт шифрлэгдээгүй. Зөвхөн найдвартай дотоод сүлжээ, цагийн бүртгэлд зориулсан тусдаа ПИН ашиглана уу.')}</div>`}
    ${!ready?`<p>${t('This server uses one-time codes. Start the latest Live version to manage reusable PINs.','Энэ хувилбар нэг удаагийн код ашиглана. Байнгын ПИН тохируулахын тулд Live-ийн шинэ хувилбарыг нээнэ үү.')}</p>`:
     employees.length?`<label>${t('Employee','Ажилтан')}<select data-worker>
      ${employees.map(p=>`<option value="${e(p.person)}" ${p.person===person?'selected':''}>${e([p.name,p.code,p.company].filter(Boolean).join(' · '))}</option>`).join('')}
     </select></label><div data-pin-panel class="stack"></div>`:`<p>${t('Add an employee first.','Эхлээд ажилтан нэмнэ үү.')}</p>`}
    <div class="row"><h3>${t('Signed in','Нэвтэрсэн')} · ${active.length}</h3>
     <button class="small" data-refresh-access>${t('Refresh','Шинэчлэх')}</button></div>
    ${active.map(p=>`<div class="row"><span>${e(p.name)}</span><button type="button" class="small" data-select-person="${e(p.person)}">${ready?t('Manage PIN','ПИН тохируулах'):t('Revoke','Хаах')}</button></div>`).join('')}`;
   const start=q('[data-start-sharing]'),stop=q('[data-stop-sharing]');
   if(start)start.onclick=ev=>operate(ev.currentTarget,'start',{ip:q('[data-address]').value});
   if(stop)stop.onclick=ev=>operate(ev.currentTarget,'stop');
   if(q('[data-url]'))q('[data-url]').onclick=ev=>ev.target.select();
   q('[data-refresh-access]').onclick=ev=>operate(ev.currentTarget,'status');
   const choice=q('[data-worker]');
   box.querySelectorAll('[data-select-person]').forEach(btn=>btn.onclick=()=>{
    if(!ready)return operate(btn,'revoke',{person:btn.dataset.selectPerson});
    choice.value=btn.dataset.selectPerson;showEmployee();choice.focus();
   });
   if(choice){choice.onchange=showEmployee;showEmployee()}
   function showEmployee(){
    const panel=q('[data-pin-panel]'),p=employees.find(item=>item.person===choice.value);
    if(!p?.code){
     panel.textContent=t('Set an employee code in Salary → Employees first.','Цалин → Ажилтнууд хэсэгт эхлээд ажилтны кодыг оруулна уу.');
     return;
    }
    const saved=configured.includes(p.person);
    const link=saved&&r.url?r.url+'#id='+encodeURIComponent(p.code):'';
    const qr=link?CEO.qr(link):'';
    panel.innerHTML=`<form class="stack" data-pin-form autocomplete="off">
     <div class="row"><b>${saved?t('PIN set','ПИН тохируулсан'):t('No PIN yet','ПИН тохируулаагүй')}</b>
      ${saved?`<button type="button" class="small danger" data-revoke>${t('Remove PIN','ПИН устгах')}</button>`:''}</div>
     <div class="tc-pin-set">
      <label>${saved?t('New 4-digit PIN','Шинэ 4 оронтой ПИН'):t('4-digit PIN','4 оронтой ПИН')}
       <input id="worker-pin" type="password" inputmode="numeric" required maxlength="4" minlength="4" pattern="[0-9]{4}" autocomplete="new-password" placeholder="••••"></label>
      <button class="primary" type="submit" data-save-pin>${saved?t('Change PIN','ПИН солих'):t('Save PIN','ПИН хадгалах')}</button>
     </div>
     <small class="muted">${t('Give the PIN to this employee privately. It stays valid until changed or removed. A new sign-in ends the last session.','ПИН-ийг зөвхөн тухайн ажилтанд нууцаар өгнө үү. Солих эсвэл устгах хүртэл хүчинтэй. Дахин нэвтрэхэд өмнөх нэвтрэлт дуусна.')}</small>
    </form>
    ${link?`<div class="tc-share" data-issued>
     <div class="tc-qr">${qr}</div>
     <div class="stack"><b>${e(p.name)} · ${e(p.code)}</b>
      <small>${t('This link fills in the employee code. The employee enters their PIN.','Холбоос ажилтны кодыг бөглөнө. Ажилтан ПИН-ээ өөрөө оруулна.')}</small>
      <button data-copy-code class="small">${t('Copy sign-in link','Нэвтрэх холбоос хуулах')}</button>
      <input data-fallback readonly hidden value="${e(link)}"></div></div>`:''}`;
    q('[data-pin-form]').onsubmit=event=>{
     event.preventDefault();
     const input=q('#worker-pin'),pin=input.value;
     if(!/^[0-9]{4}$/.test(pin))return toast(t('Enter exactly four digits.','Дөрвөн цифр оруулна уу.'));
     input.value='';
     operate(q('[data-save-pin]'),'setPin',{person:p.person,pin});
    };
    if(saved)q('[data-revoke]').onclick=ev=>{
     if(confirm(t('Remove the PIN and sign out this employee?','ПИН-ийг устгаад ажилтныг системээс гаргах уу?')))operate(ev.currentTarget,'revoke',{person:p.person});
    };
    if(link)q('[data-copy-code]').onclick=async()=>{
     try{await navigator.clipboard.writeText(link);toast(t('Sign-in link copied.','Холбоос хуулагдлаа.'))}
     catch{q('[data-fallback]').hidden=false;q('[data-fallback]').select()}
    };
   }
  }
  try{paint(await call('status'))}catch(err){box.textContent=err.message}
 }
 CEO.requestBadge=({s,t})=>{
  const items=s.time_requests.items.filter(r=>r.status==='pending');
  const tab=document.querySelector('.su-tabs [data-route="timesheets"]');
  if(tab){
   const waiting=s.timesheets.sheets.filter(r=>r.status==='submitted'&&!items.some(a=>a.sheetId===r.id)).length+items.length;
   tab.querySelector('b')?.remove();
   if(waiting){const b=document.createElement('b');b.textContent=waiting;tab.append(b)}
  }
 };
 CEO.requestInbox=ctx=>{
  const {root,s,t,esc:e,refresh,icon}=ctx;
  const target=root.querySelector('[data-change-inbox]');
  const items=s.time_requests?.items;
  if(!target||!items||s.manager)return;
  const pending=items.filter(r=>r.status==='pending'),history=items.filter(r=>r.status!=='pending');
  const status=OyuChanges.labels(t);
  const row=r=>`<div class="row tc-item"><div><b>${e(s.user.admin?r.name:r.period)}</b> · ${s.user.admin?e(r.period)+' · ':''}${status[r.status]}
    <small> · ${ctx.date(r.submitted,true)}</small><p>${e(r.reason)}</p></div>
   <button data-compare-id="${e(r.id)}" class="small ${r.status==='pending'&&s.user.admin?'primary':''}">${t('Compare','Харьцуулах')} ${icon('arrow')}</button></div>`;
  target.innerHTML=`<section class="panel stack tc-inbox">
   <div class="row"><h2>${t('Change requests','Засварын хүсэлт')} <span class="tc-badge">${pending.length}</span></h2>
    <div class="actions"><button class="small" data-refresh-requests>${icon('refresh')}${t('Refresh','Шинэчлэх')}</button>
     ${s.workerAccess?`<button data-share-workers class="small">${icon('people')}${t('Worker access','Ажилтны хандалт')}</button>`:''}</div></div>
   ${pending.map(row).join('')||`<small class="muted">${s.user.admin?t('No changes awaiting review. Requests from all months appear here.','Хүлээгдэж буй хүсэлт алга. Бүх сарын хүсэлт энд ирнэ.'):t('Open a timesheet to request changes.','Цагийн бүртгэлээ нээгээд засвар хүснэ үү.')}</small>`}
   ${history.length?`<details><summary>${t('Decision history','Шийдвэрийн түүх')} · ${history.length}</summary><div class="stack">${history.map(row).join('')}</div></details>`:''}
  </section>`;
  target.querySelector('[data-refresh-requests]').onclick=refresh;
  target.querySelector('[data-share-workers]')?.addEventListener('click',()=>sharing(ctx));
  target.querySelectorAll('[data-compare-id]').forEach(b=>b.onclick=()=>run(b,ctx,()=>OyuChanges.review(ctx,b.dataset.compareId,s.user.admin)));
 };
})();
