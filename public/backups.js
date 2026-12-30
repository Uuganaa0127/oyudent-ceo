/* Restore always refers to a verified snapshot from this Live workspace. */
(()=>{
 'use strict';
 CEO.pages.backups=ctx=>{
  const {s,root,api,t,esc:e,icon,num,go,today,modal,close,toast,refresh}=ctx;
  if(!s.user?.admin||s.link||!s.backupsAvailable||!s.live||!s.personal)return;
  const q=selector=>root.querySelector(selector);
  const title=t('Backups','Нөөц хуулбар');
  const labels={daily:t('Daily','Өдөр тутмын'),manual:t('Manual','Гар аргын'),safety:t('Before restore','Сэргээхийн өмнөх')};
  const stamp=iso=>new Intl.DateTimeFormat(t('en-GB','mn-MN'),{timeZone:'Asia/Ulaanbaatar',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(iso));
  const localDay=iso=>new Date(Date.parse(iso)+28800000).toISOString().slice(0,10);
  const size=n=>n<1048576?num(Math.ceil(n/1024))+' KB':num(Math.ceil(n/104857.6)/10)+' MB';
  let busy=false,view;
  const create=t('Back up now','Одоо нөөцлөх'),restore=t('Restore','Сэргээх'),retry=t('Refresh','Шинэчлэх');
  const block=()=>view.workerSharing||view.privateSharing||view.workspaceRev!==s.workspaceRev;
  function render(){
   const day=view.latestDaily,latest=view.backups.find(x=>x.verified);
   const state=day&&localDay(day)===today?t('Daily backup complete','Өнөөдрийн нөөц хуулбар бэлэн'):t('Waiting for today’s backup','Өнөөдрийн хуулбарыг хүлээж байна');
   const problems=[];
   if(view.warning)problems.push(e(view.warning));
   if(view.privateSharing)problems.push(t('Stop private sharing in Computers before restoring.','Сэргээхээс өмнө Компьютерууд хэсэгт хувийн хандалтыг зогсооно уу.'));
   if(view.workerSharing)problems.push(t('Stop worker access in Timesheets before restoring.','Сэргээхээс өмнө Цагийн бүртгэл хэсэгт ажилтны хандалтыг зогсооно уу.'));
   if(view.workspaceRev!==s.workspaceRev)problems.push(t('The workspace changed. Refresh and review before restoring.','Мэдээлэл өөрчлөгдсөн байна. Шинэчилж шалгасны дараа сэргээнэ үү.'));
   root.innerHTML=`<div class="bk-page stack">
    <div class="bk-row"><div><div class="eyebrow">${t('Local Live workspace','Дотоод Live сан')}</div><h1>${title}</h1></div><div class="actions">
     <button data-bk-refresh>${icon('refresh')}${retry}</button><button class="primary" data-bk-create>${icon('plus')}${create}</button></div></div>
    <section class="bk-summary panel"><i>${icon('versions')}</i><div><h2>${state}</h2>
     <p>${latest?t('Latest verified copy','Сүүлд шалгасан хуулбар')+' · '+e(stamp(latest.created))+' UBT · '+size(latest.bytes):t('No verified copies yet.','Шалгасан хуулбар алга.')}</p>
     <p>${t('While Live is open, the host keeps the latest 14 daily copies. Manual copies and pre-restore copies are kept separately. All copies are on this computer.','Live нээлттэй үед өдөр тутмын сүүлийн 14 хуулбарыг хадгална. Гар аргаар болон сэргээхийн өмнө авсан хуулбар тусдаа үлдэнэ. Бүгд энэ компьютерт хадгалагдана.')}</p></div>
    </section>
    ${problems.length?`<section class="panel bk-warning" role="alert">${problems.map(p=>`<p>${p}</p>`).join('')}<div class="actions">${view.privateSharing?`<button data-bk-link>${t('Computers','Компьютерууд')}</button>`:''}${view.workerSharing?`<button data-bk-workers>${t('Timesheets','Цагийн бүртгэл')}</button>`:''}</div></section>`:''}
    <section class="panel bk-list"><div class="bk-row"><h2>${t('Restore points','Сэргээх хувилбарууд')}</h2><small>${t('Ulaanbaatar time','Улаанбаатарын цагаар')}</small></div>
     ${view.backups.map((x,i)=>`<article class="bk-entry" data-bk-kind="${e(x.kind)}"><div><strong>${e(stamp(x.created))}</strong><small>${labels[x.kind]} · ${size(x.bytes)} · ${t('Revision','Засвар')} ${num(x.revision)}</small></div>
       <span class="bk-valid" data-ok="${x.verified}">${x.verified?icon('check')+t('Verified','Шалгасан'):t('Unavailable','Ашиглах боломжгүй')}</span>
       <button class="small" data-bk-restore="${i}" ${!x.verified||block()?'disabled':''}>${restore}</button>
      </article>`).join('')||`<p>${t('Create a backup to add a restore point.','Сэргээх хувилбар үүсгэхийн тулд нөөц хуулбар хийнэ үү.')}</p>`}
    </section>
    <p class="bk-foot">${t('Restores apply to business records and personal tasks. Device pairing, sign-in details and access settings stay separate. Local copies cannot protect against loss of the computer.','Ажлын бүртгэл болон хувийн ажлыг сэргээнэ. Төхөөрөмжийн холболт, нэвтрэх мэдээлэл, эрхийн тохиргоо тусдаа хэвээр үлдэнэ. Компьютер алдагдвал дотоод хуулбарыг мөн алдана.')}</p>
   </div>`;
   q('[data-bk-refresh]').onclick=()=>refresh();
   q('[data-bk-create]').onclick=()=>run('create');
   q('[data-bk-link]')?.addEventListener('click',()=>go('computers'));
   q('[data-bk-workers]')?.addEventListener('click',()=>go('timesheets'));
   root.querySelectorAll('[data-bk-restore]').forEach(b=>b.onclick=()=>confirmRestore(view.backups[+b.dataset.bkRestore]));
  }
  function confirmRestore(x){
   if(!x?.verified||block()||busy)return;
   const panel=modal(t('Restore this backup?','Энэ хуулбарыг сэргээх үү?'),`<form class="stack bk-form" autocomplete="off">
    <strong>${e(stamp(x.created))} UBT · ${labels[x.kind]} · ${size(x.bytes)}</strong>
    <p>${t('This replaces current business records with the selected copy. A safety copy is saved first. Finish edits on other screens before continuing. Check employee PINs and survey links afterward.','Сонгосон хувилбараар одоогийн бүртгэлийг солино. Эхлээд аюулгүйн хуулбар үүсгэнэ. Бусад цонх дахь засвараа дуусгана уу. Дараа нь ажилтны ПИН болон судалгааны холбоосыг шалгана уу.')}</p>
    <label>${t('Type RESTORE to continue','Үргэлжлүүлэх бол RESTORE гэж бичнэ үү')}<input name="confirm" required pattern="RESTORE" maxlength="7" spellcheck="false"></label>
    <div class="actions"><button type="button" data-bk-cancel>${t('Cancel','Болих')}</button>
     <button type="submit" class="danger" disabled data-bk-confirm>${restore}</button></div>
   </form>`);
   const form=panel.querySelector('form'),input=form.elements.confirm,button=form.querySelector('[data-bk-confirm]');
   input.oninput=()=>button.disabled=input.value!=='RESTORE';
   form.querySelector('[data-bk-cancel]').onclick=close;
   form.onsubmit=ev=>{ev.preventDefault();if(input.value==='RESTORE')run('restore',{id:x.id,confirm:input.value,revision:s.workspaceRev},panel)};
  }
  async function run(action,extra={},panel=null){
   if(busy)return;
   busy=true;root.inert=true;
   const host=q('.bk-page');
   if(panel)panel.inert=true;
   try{
    const result=await api({action:'backup.'+action,...extra});
    if(!root.isConnected||!host?.isConnected)return;
    view=result;
    if(action==='restore'){
     close();CEO.clearAttendance?.();await refresh();
     toast(t('Records restored. A pre-restore copy is available in Backups.','Бүртгэлийг сэргээлээ. Өмнөх хуулбар Нөөц хуулбар хэсэгт бий.'));
    }else{
     render();
     if(action==='create')toast(t('Backup saved and checked.','Хуулбарыг хадгалж шалгалаа.'));
    }
   }catch(err){
    if(!host?.isConnected)return;
    if(panel)close();
    if(view)toast(err.message);
    else{
     root.innerHTML=`<section class="panel bk-page"><h1>${title}</h1><p role="alert">${e(err.message)}</p><button data-bk-refresh>${retry}</button></section>`;
     q('[data-bk-refresh]').onclick=()=>run('status');
    }
   }finally{busy=false;root.inert=false;if(panel)panel.inert=false}
  }
  root.innerHTML=`<div class="bk-page"><p role="status">${t('Checking restore points…','Хуулбар шалгаж байна…')}</p></div>`;
  run('status');
 };
})();
