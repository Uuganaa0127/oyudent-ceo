/* Oyudent Link reads the Mac's Live workspace. Device settings stay on the host. */
(()=>{
 'use strict';
 CEO.pages.computers=ctx=>{
  const {s,root,t,esc:e,api,modal,close,toast,icon,go}=ctx;
  if(!s.live||!s.user?.admin||s.manager)return;
  if(!s.computersAvailable){
   root.innerHTML=`<section class="panel pc-page"><h1>Oyudent Link</h1>
    <p>${t('Save your work and restart Live with version 3.0.0 on the Mac.','Ажлаа хадгалаад Mac дээр Live 3.0.0-г дахин эхлүүлнэ үү.')}</p></section>`;
   return;
  }
  const remote=!!s.link, lang=t('en','mn');
  const names={mac:'Mac',home:t('Home PC','Гэрийн компьютер'),work:t('Work PC','Ажлын компьютер')};
  const agents={ceo:t('Executive briefing','Удирдлагын тойм'),projects:t('Projects','Төслүүд'),courses:t('Courses','Сургалт'),
    events:t('Events','Арга хэмжээ'),hr:t('HR','Хүний нөөц'),finance:t('Finance','Санхүү'),social:t('Social media','Сошиал')};
  const stages={queued:t('Queued','Дараалалд'),sent:t('Awaiting reply','Хариу хүлээж байна'),done:t('Done','Дууссан'),
    failed:t('Failed','Амжилтгүй'),expired:t('Expired','Хугацаа дууссан')};
  const builtin=t('Built-in summary','Үндсэн хураангуй'),send=t('Send task','Даалгавар илгээх');
  const pairing=t('Create AI pairing code','AI холбох код үүсгэх'),ip=t('Tailscale IPv4 address','Tailscale IPv4 хаяг');
  const refresh=`<button type="button" class="small" data-pc-refresh>${icon('refresh')}${t('Refresh','Шинэчлэх')}</button>`;
  const stamp=new Intl.DateTimeFormat(t('en-GB','mn-MN'),{timeZone:'Asia/Ulaanbaatar',month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  const when=seconds=>e(stamp.format(seconds*1000));
  const options=(choices,current)=>Object.entries(choices).map(([key,label])=>
    `<option value="${e(key)}" ${key===current?'selected':''}>${e(label)}</option>`).join('');
  const setup=`<details class="pc-guide panel" data-pc-guide>
    <summary>${icon('link')}${t('How to connect','Хэрхэн холбох вэ')}${icon('chevron')}</summary>
    <ol>
     <li><b>${t('Shared Live workspace','Нэгдсэн Live орчин')}</b>
      ${t('With Tailscale connected on both computers, enable sharing and choose Pair a PC. Open Oyudent Link on Windows and enter the six digits in your browser. Use your own PCs only. Each paired browser has full owner access.','Хоёр компьютер дээр Tailscale холбоод Mac дээр хандалт нээж Компьютер холбох товчийг дарна уу. Windows дээр Oyudent Link нээж хөтөчдөө зургаан оронтой кодоо оруулна. Хөтөч бүр эзэмшигчийн бүрэн эрхтэй.')}</li>
     <li><b>${t('AI tasks','AI даалгавар')}</b>
      ${t('For optional AI tasks, create a separate code on the Home PC or Work PC card. On Windows, choose AI receiver and enter that code. Keep the launcher open.','AI даалгавар хүлээж авахын тулд гэрийн эсвэл ажлын компьютерт тусдаа код үүсгэнэ. Windows дээр AI хүлээн авагч сонгож кодоо оруулна уу. Аппыг нээлттэй үлдээнэ.')}</li>
     <li><b>${t('Remote desktop','Алсын удирдлага')}</b>
      ${t('On the Mac, save each device’s private Tailscale IPv4 address. Use Windows App for a Windows Pro PC with Remote Desktop enabled. For Mac Screen Sharing, use TigerVNC on the PC. You configure access separately on each device.','Mac дээр төхөөрөмж бүрийн Tailscale IPv4 хаягийг хадгална. Remote Desktop идэвхтэй Windows Pro компьютерт Windows App ашиглана. Mac-ийн Screen Sharing-д компьютероос TigerVNC ашиглана. Хандалтын эрхийг төхөөрөмж бүр дээр тусад нь тохируулна.')}</li>
    </ol>
   </details>`;
  function history(jobs){
   return `<section class="panel pc-results" data-pc-jobs>
    <div class="row"><div><h2>${t('PC tasks','Компьютерын даалгаврууд')}</h2><small>${t('Ulaanbaatar time','Улаанбаатарын цагаар')}</small></div>${refresh}</div>
    ${jobs.map(job=>`<details data-job="${e(job.id)}"><summary>
      <span class="pc-status" data-status="${e(job.status)}">${e(stages[job.status])}</span>
      <b>${e(agents[job.agent])}</b><span>${e(names[job.peer])}</span>
      <time>${when(job.created)}</time>${icon('chevron')}</summary>
      ${job.question?`<p class="pc-question">${e(job.question)}</p>`:''}
      ${job.text?`<div class="pc-text">${e(job.text)}</div>`:''}
      <p>${job.status==='done'?e(job.model||builtin):job.status==='expired'?t('Send another task for current figures.','Шинэ тоон мэдээлэл авахын тулд дахин илгээнэ үү.'):
        t('Check that Oyudent Link is running on the selected PC, then refresh.','Сонгосон компьютер дээр Oyudent Link ажиллаж байгаа эсэхийг шалгаад шинэчилнэ үү.')}</p>
     </details>`).join('')||`<p>${t('Send a review to a paired PC to see its progress and result here.','Холбосон компьютер руу шалгалт илгээж явц, үр дүнг эндээс харна уу.')}</p>`}
    </section>`;
  }
  function peerCard(p){
   const mac=p.id==='mac';
   const headline=mac?t('Live workspace host','Live сангийн үндсэн төхөөрөмж'):
    !p.paired?t('AI not paired','AI холбоогүй'):p.seen?t('Last contact','Сүүлд холбогдсон')+' · '+when(p.seen):t('Waiting for first contact','Анхны холболтыг хүлээж байна');
   return `<article class="panel pc-peer" data-pc-peer="${e(p.id)}">
    <div class="pc-name"><i>${icon('computers')}</i><div><h2>${e(names[p.id])}</h2><small>${headline}</small></div></div>
    <div class="pc-agent">
     ${mac?`<button type="button" data-pc-agents>${icon('agents')}${t('Open Mac agents','Mac-ийн агентууд')}${icon('arrow')}</button>`:
      p.paired?`<button class="primary" type="button" data-pc-run>${icon('ai')}${send}</button>
        <div class="row"><small>${e(p.model||builtin)}</small>
         ${remote?'':`<button class="small ghost" type="button" data-pc-unpair>${t('Unpair','Холболт салгах')}</button>`}</div>`:
      remote?`<p>${t('Pair this PC from the Mac first.','Эхлээд энэ компьютерийг Mac дээрээс холбоно уу.')}</p>`:
       `<button type="button" data-pc-create>${icon('link')}${pairing}</button>`}
    </div>
    <div class="pc-remote">
     ${p.address?`<button class="small" type="button" data-pc-connect>${icon('diagonal')}${mac?(remote?t('Mac screen sharing','Mac дэлгэц хуваалцах'):t('Profile for PCs','PC-д зориулсан файл')):t('Remote desktop','Алсын удирдлага')}</button>`:''}
     ${remote?`<small>${e(p.address||t('Add this device’s address on the Mac.','Энэ төхөөрөмжийн хаягийг Mac дээр нэмнэ үү.'))}</small>`:
       `<button class="small ghost" type="button" data-pc-address title="${ip}">${p.address?e(p.address):t('Add Tailscale IP','Tailscale IP нэмэх')}${icon('edit')}</button>`}
    </div>
   </article>`;
  }
  function draw(state){
   const opened=new Set([...root.querySelectorAll('details[data-job][open]')].map(x=>x.dataset.job));
   const guide=root.querySelector('[data-pc-guide]')?.open;
   root.innerHTML=`<div class="pc-page stack">
    <div class="row"><h1>Oyudent Link</h1><span class="pc-device">${icon('lock')}${remote?t('Remote session','Алсын хандалт'):t('This Mac','Энэ Mac')}</span></div>
    <div class="row"><p>${t('Use the same Live records on the Mac from all three computers.','Гурван компьютер дээрээс Mac-ийн нэг Live санг ашиглана.')}</p>
      <button type="button" class="small ghost" data-pc-home>${t('Open Command','Удирдлага нээх')}${icon('arrow')}</button></div>
    ${remote?'':'<section class="panel pc-sharing" data-link-controls></section>'}
    ${setup}
    <div class="pc-grid">${state.peers.map(peerCard).join('')}</div>
    ${history(state.jobs)}
   </div>`;
   if(!remote)sharing.mount();
   root.querySelector('[data-pc-guide]').open=!!guide;
   root.querySelector('[data-pc-home]').onclick=()=>go('home');
   root.querySelectorAll('[data-job]').forEach(x=>x.open=opened.has(x.dataset.job));
   root.querySelector('[data-pc-refresh]').onclick=()=>submit('status');
   root.querySelectorAll('[data-pc-peer]').forEach((card,i)=>bindPeer(card,state.peers[i]));
  }
  const sharing=remote?null:CEO.linkControls(ctx,()=>submit('status'));
  let busy=false;
  async function submit(action,fields={},body=null){
   if(busy)return;
   busy=true;root.inert=true;
   if(body)body.inert=true;
   try{
    const state=await api({action:'computers.'+action,...fields});
    if(!root.isConnected||!root.querySelector('.pc-page,[data-pc-loading]'))return;
    if(body?.isConnected)close();
    draw(state);
    if(action!=='status')toast(action==='run'?t('Task queued','Даалгавар дараалалд орлоо'):t('Saved','Хадгаллаа'));
   }catch(err){
    if(!root.isConnected||!root.querySelector('.pc-page,[data-pc-loading]'))return;
    if(root.querySelector('.pc-page'))toast(err.message);
    else{
     root.innerHTML=`<section class="panel" data-pc-loading><p role="alert">${e(err.message)}</p>${refresh}</section>`;
     root.querySelector('[data-pc-refresh]').onclick=()=>submit('status');
    }
   }finally{busy=false;root.inert=false;if(body)body.inert=false}
  }
  function bindPeer(card,p){
   const peer=p.id,title=names[peer];
   const on=(name,fn)=>card.querySelector('[data-pc-'+name+']')?.addEventListener('click',fn);
   function edit(action,label,html,button,values){
    const body=modal(title+' · '+label,`<form class="pc-sheet stack" autocomplete="off">${html}
      <button type="submit" class="primary">${button}</button></form>`);
    const form=body.querySelector('form');
    form.onsubmit=ev=>{ev.preventDefault();submit(action,{peer,...values(form.elements)},body)};
   }
   on('agents',()=>go('agents'));
   on('connect',()=>CEO.desktopProfile(ctx,p));
   on('run',()=>edit('run',send,`
    <p>${t('The selected PC receives review counts and your question. It returns a report without changing records or running commands.','Сонгосон компьютер шалгалтын тоон мэдээлэл, асуултыг хүлээн авна. Бүртгэл өөрчлөхгүй, команд ажиллуулахгүйгээр тайлан буцаана.')}</p>
    <label>${t('Review','Шалгалт')}<select name="agent">${options(agents,'ceo')}</select></label>
    <label>${t('Language','Хэл')}<select name="lang">${options({en:'English',mn:'Монгол'},lang)}</select></label>
    <label>${t('Optional question','Нэмэлт асуулт')} · ${e(p.model||builtin)}
     <textarea name="question" rows="3" maxlength="1200" ${p.model?'':'disabled'}></textarea></label>
    <p>${p.model?t('Keep names, passwords and private details out of your question.','Асуултдаа нэр, нууц үг болон хувийн мэдээлэл бүү оруулаарай.'):
      t('To ask a question, select an installed local Ollama model in Oyudent Link on this PC, then refresh here.','Асуулт асуухын тулд тухайн компьютер дээр Oyudent Link дотроос суулгасан Ollama загвараа сонгоод энд шинэчилнэ үү.')}</p>`,
     send,f=>({agent:f.agent.value,lang:f.lang.value,question:p.model?f.question.value.trim():''})));
   if(remote)return;
   on('address',()=>edit('address',ip,`<label>${ip}
      <input name="address" type="text" maxlength="15" spellcheck="false" value="${e(p.address)}" placeholder="100.x.x.x"></label>
     <p>${t('Use this device’s address from Tailscale, in the range 100.64.0.0 to 100.127.255.255. Leave blank to remove the shortcut.','Тухайн төхөөрөмжийн Tailscale дахь 100.64.0.0–100.127.255.255 мужийн хаягийг оруулна. Товчлолыг арилгах бол хоосон хадгална.')}</p>`,
    t('Save address','Хаяг хадгалах'),f=>({address:f.address.value.trim()})));
   on('create',()=>sharing.invite(peer));
   on('unpair',()=>{
    if(confirm(title+' · '+t('Revoke AI access for this PC?','Энэ компьютерын AI хандалтыг салгах уу?')))submit('unpair',{peer});
   });
  }
  root.innerHTML=`<p role="status" data-pc-loading>${t('Loading computers…','Компьютеруудыг ачаалж байна…')}</p>`;
  submit('status');
 };
})();

