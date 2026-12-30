/* Local Mac controls. No private code, login or device list is included in the shared workspace. */
(()=>{
 'use strict';
 CEO.linkControls=(ctx,refresh)=>{
  const {root,s,t,esc:e,api,modal,close,toast,icon}=ctx;
  let current=null,busy=false,timer=null,sequence=0,activeCode=null,pending=null;
  const label={
    install:[t('Connect your computers','Компьютерүүдээ холбох'),t('Install Tailscale on the Mac and both PCs. Sign in with the same owner account on each, then check again.','Mac болон хоёр компьютерт Tailscale суулгаж нэг эзэмшигчийн бүртгэлээр нэвтрээд дахин шалгана уу.')],
    signin:[t('Connect Tailscale','Tailscale холбох'),t('Open Tailscale on this Mac and sign in as the owner. Use a personal device with a private DNS name.','Mac дээр Tailscale нээж эзэмшигчээр нэвтэрнэ үү. Хувийн DNS нэртэй төхөөрөмж ашиглана уу.')],
    busy:[t('Private HTTPS is already in use','Хувийн HTTPS ашиглагдаж байна'),t('Another service uses port 443. Review your existing Tailscale Serve settings. No routes were replaced.','Өөр үйлчилгээ 443 порт ашиглаж байна. Tailscale Serve тохиргоогоо шалгана уу. Өмнөх холболтыг хэвээр үлдээлээ.')],
    unavailable:[t('Check Tailscale Serve','Tailscale Serve шалгах'),t('Open Tailscale and check that Serve is available for your account.','Tailscale нээгээд Serve ашиглах боломжтой эсэхийг шалгана уу.')],
    retry:[t('Sharing paused','Хуваалцахыг түр зогсоов'),t('Check your Tailscale account and HTTPS permissions. Check again to reconnect.','Tailscale бүртгэл, HTTPS зөвшөөрлөө шалгаад дахин холбогдоно уу.')],
    ready:[t('Ready to pair','Холбоход бэлэн'),t('Enable private sharing to use this Mac’s Live records on your own PCs.','Өөрийн компьютерээс Mac-ийн Live бүртгэл ашиглахын тулд хувийн хандалтыг асаана уу.')],
    starting:[t('Starting private sharing…','Хувийн хандалтыг эхлүүлж байна…'),t('Approve HTTPS in Tailscale if prompted. Keep this screen open.','Хүсэлт гарвал Tailscale-д HTTPS зөвшөөрч, энэ цонхыг нээлттэй байлгана уу.')],
    active:[t('Private sharing is on','Хувийн хандалт нээлттэй'),t('Open Oyudent Link on Windows, confirm the address, then enter the workspace code in your browser.','Windows дээр Oyudent Link нээгээд хаягаа шалгаж, хөтөчдөө нэвтрэх кодыг оруулна уу.')]
  };
  const diagnostics={
   offline:t('Waiting for Tailscale on this Mac. Check Wi-Fi and make sure Tailscale is connected.','Mac дээр Tailscale холбогдохыг хүлээж байна. Wi-Fi болон Tailscale холболтоо шалгана уу.'),
   login:t('Sign in to the original Tailscale account and check that this Mac is approved before starting sharing again.','Анхны Tailscale бүртгэлээр нэвтэрч, энэ Mac зөвшөөрөгдсөн эсэхийг шалгаад дахин хуваалцана уу.'),
   identity:t('Automatic sharing is paused. Check the Mac’s private name and original Tailscale account before enabling sharing.','Автомат хандалтыг түр зогсоолоо. Хандалт асаахаас өмнө Mac-ийн хувийн нэр, анхны Tailscale бүртгэлээ шалгана уу.'),
   approval:t('HTTPS setup timed out. Review your Tailscale HTTPS permissions before trying again.','HTTPS тохиргооны хугацаа дууслаа. Дахин оролдохын өмнө Tailscale-ийн HTTPS эрхээ шалгана уу.'),
   launch:t('The private service could not start. Close any other Link gateway and check Tailscale Serve before retrying.','Хувийн хандалт эхэлсэнгүй. Өөр Link холболт нээлттэй бол хааж, Tailscale Serve-ийг шалгаад дахин оролдоно уу.'),
   exhausted:t('Automatic attempts have paused. Check the connection, then enable private sharing to try again.','Автомат оролдлогыг түр зогсоолоо. Холболтоо шалгаад хувийн хандалтыг дахин асаана уу.')
  };
  function timeLeft(seconds){
   const minutes=Math.max(1,Math.ceil(seconds/60));
   if(minutes>=1440)return Math.floor(minutes/1440)+t(' d ',' өдөр ')+Math.floor(minutes%1440/60)+t(' h left',' цаг үлдлээ');
   if(minutes>=60)return Math.floor(minutes/60)+t(' h ',' цаг ')+minutes%60+t(' min left',' мин үлдлээ');
   return minutes+t(' min left',' мин үлдлээ');
  }
  const btn=(key,text,primary=false)=>`<button type="button" class="${primary?'primary':'small'}" data-link-action="${key}">${text}</button>`;
  const copy=async (text,el)=>{
   try{await navigator.clipboard.writeText(text);toast(t('Copied','Хууллаа'))}
   catch{getSelection()?.selectAllChildren(el);toast(t('Copy the selected text.','Сонгосон хэсгийг хуулна уу.'))}
  };
  function paint(){
   const box=root.querySelector('[data-link-controls]');
   if(!box||!box.isConnected)return;
   if(!s.linkAvailable){
    box.innerHTML=`<p>${t('Save your work and open Oyudent Link 3.0 on the Mac to manage sharing.','Хуваалцах тохиргоонд ажлаа хадгалаад Mac дээр Oyudent Link 3.0 нээнэ үү.')}</p>`;
    return;
   }
   if(!current){box.innerHTML=`<p role="status">${t('Checking private connection…','Холболт шалгаж байна…')}</p>`;return}
   const {phase,url,login,auto,approval,free,locked,sessions,devices=[],reason,paused,reconnectIn}=current;
   const active=phase==='active',starting=phase==='starting';
   const [title,hint]=label[phase]||label.retry;
   const diagnostic=diagnostics[paused]||diagnostics[reason];
   const retrying=Number.isFinite(reconnectIn)&&reconnectIn>0;
   const expanded=box.querySelector('.pc-advanced')?.open;
   const checkbox=box.querySelector('[data-link-auto]')===document.activeElement;
   const summary=box.querySelector('.pc-advanced summary')===document.activeElement;
   const focus=box.contains(document.activeElement)?document.activeElement.dataset.linkAction:null;
   box.dataset.phase=phase;
   box.innerHTML=`<div class="pc-link-summary"><div>
    <h2><span class="pc-light"></span>${retrying?t('Reconnecting to your private network','Хувийн сүлжээнд дахин холбогдож байна'):title}</h2>
    <p>${diagnostic||hint}</p>
    ${retrying?`<small role="status" data-retry>${t('Next check in ','Дараагийн шалгалт ')}${reconnectIn}${t(' seconds. You can keep working on this Mac.',' секундын дараа. Энэ Mac дээр үргэлжлүүлэн ажиллаж болно.')}</small>`:''}</div>
    <div class="pc-buttons">
     ${phase==='install'?`<a class="pc-download" href="https://tailscale.com/download/mac" rel="noopener noreferrer" target="_blank">${t('Get Tailscale','Tailscale татах')} ↗</a>`:''}
     ${phase==='ready'?btn('start',t('Enable private sharing','Хувийн хандалт асаах'),true):''}
     ${retrying?btn('stop',t('Cancel auto-resume','Автомат холболтыг цуцлах')):''}
     ${starting&&approval?`<a class="pc-download" href="${e(approval)}" target="_blank" rel="noopener noreferrer">${t('Review HTTPS setup','HTTPS тохируулах')} ↗</a>`:''}
     ${active&&free?btn('issue',t('Pair a PC','Компьютер холбох'),true):''}
     ${!active?btn('status',t('Check again','Дахин шалгах')):`<span class="pc-device">${sessions} / 2 ${t('browsers','хөтөч')}</span>`}
    </div></div>
    ${url&&['ready','starting','active'].includes(phase)?`<div class="pc-link-address"><code>${e(url)}</code>${btn('copy',t('Copy address','Хаяг хуулах'))}<small>${e(login)}</small></div>`:''}
    ${locked?`<p role="alert">${t('Too many attempts. Create a new code to unlock pairing.','Олон удаа буруу оруулсан тул шинэ код үүсгэнэ үү.')}</p>`:''}
    ${devices.map((d,i)=>`<div class="pc-linked"><div><b>${e(d.label)}</b><small>${d.trusted?t('Trusted','Итгэмжлэгдсэн'):t('Temporary','Түр')} · ${timeLeft(d.expiresIn)}</small></div>${btn('remove-'+i,t('Disconnect','Салгах'))}</div>`).join('')}
    ${active||starting?`<div class="pc-buttons pc-options">
     ${active?`<label><input type="checkbox" data-link-auto ${auto?'checked':''}> ${t('Resume on launch and after a connection loss','Апп нээхэд болон холболт тасарсны дараа сэргээх')}</label>`:''}
     ${active?btn('revoke',t('Sign out all','Бүгдийг гаргах')):''}${btn('stop',t('Stop sharing','Хандалт зогсоох'))}</div>`:
     `<details class="pc-advanced" ${expanded?'open':''}><summary>${t('Manage saved access','Хадгалсан хандалт')}</summary><div class="pc-buttons">${btn('revoke',t('Forget all browsers','Бүх хөтчийг мартах'))}${retrying?'':btn('disable',t('Disable auto-start','Автомат эхлэлийг болиулах'))}</div></details>`}
   `;
   box.querySelectorAll('[data-link-action]').forEach(button=>{
    const choice=button.dataset.linkAction;
    if(choice===focus)button.focus({preventScroll:true});
    button.onclick=()=>{
     if(choice==='copy')return copy(url,box.querySelector('code'));
     if(choice==='start'&&!confirm(t('Start private Tailscale Serve for your own PCs? Anyone who pairs a browser has full owner access, including payroll.','Хувийн Tailscale Serve асаах уу? Холбосон хөтөч цалин зэрэг бүх мэдээлэлд эзэмшигчээр хандана.')))return;
     if(choice==='stop'&&!confirm(t('Stop sharing and disable automatic startup? Trusted browsers can reconnect when you enable it again.','Хандалт болон автомат эхлэлийг зогсоох уу? Дахин нээхэд итгэмжлэгдсэн хөтчүүд холбогдоно.')))return;
     if(choice==='revoke'&&!confirm(t('Forget all trusted browsers and sign everyone out? AI receivers are managed separately.','Итгэмжлэгдсэн бүх хөтчийг салгах уу? AI хүлээн авагчийг тусад нь удирдана.')))return;
     if(choice.startsWith('remove-')){
      const device=devices[Number(choice.slice(7))];
      if(confirm(t('Disconnect this browser?','Энэ хөтчийг салгах уу?')+' '+device.label))call('disconnect',{id:device.id});
      return;
     }
     if(choice==='disable')return call('auto',{enabled:false});
     call(choice);
    };
   });
   const autoBox=box.querySelector('[data-link-auto]');
   if(autoBox)autoBox.onchange=()=>call('auto',{enabled:autoBox.checked});
   if(checkbox)autoBox?.focus({preventScroll:true});
   if(summary)box.querySelector('.pc-advanced summary')?.focus({preventScroll:true});
  }
  function display(code,peer,info){
   const ai=!!peer;
   const name=peer==='home'?t('Home PC','Гэрийн компьютер'):t('Work PC','Ажлын компьютер');
   const title=ai?t('AI receiver','AI хүлээн авагч')+' · '+name:t('Pair a PC','Компьютер холбох');
   const panel=modal(title,`<div class="pc-sheet pc-pin stack">
    <p>${ai?t('In Oyudent Link on this PC, select AI receiver and enter this separate code.','Тухайн компьютерийн Oyudent Link дотроос AI хүлээн авагч сонгон тусдаа кодоо оруулна уу.'):
     t('Open this private address on your PC and enter the six digits in the browser.','Компьютер дээрээ энэ хувийн хаягийг нээж, хөтөчдөө зургаан оронтой код оруулна уу.')}</p>
    <div class="pc-link-address"><code>${e(info.url)}</code>${btn('copy',t('Copy address','Хаяг хуулах'))}</div>
    <code data-pc-code>${e(code)}</code>
    <small><span data-link-count></span> · ${t('Single use','Нэг удаа ашиглана')}</small>
    <p>${ai?t('This code only enables AI reviews for this PC.','Энэ кодоор зөвхөн тус компьютерийн AI шалгалтыг идэвхжүүлнэ.'):
     t('Only use your own computer. This browser gets full access to payroll and all other owner records.','Зөвхөн өөрийн компьютерт ашиглана уу. Хөтөч нь цалин болон эзэмшигчийн бүх мэдээлэлд хандана.')}</p>
    <div class="pc-buttons"><button type="button" data-pc-copy>${t('Copy code','Код хуулах')}</button>
    <button type="button" class="primary" data-pc-dismiss>${t('Done','Болсон')}</button></div>
   </div>`);
   const el=panel.querySelector('[data-pc-code]');
   panel.querySelector('[data-link-action]').onclick=()=>copy(info.url,panel.querySelector('code'));
   panel.querySelector('[data-pc-copy]').onclick=()=>copy(code,el);
   panel.querySelector('[data-pc-dismiss]').onclick=()=>{close();refresh()};
   const deadline=Date.now()+1000*(ai?300:info.expiresIn);
   activeCode={panel,peer,sessions:info.sessions};
   const tick=()=>{
    if(!panel.isConnected)return;
    const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    if(!left){close();toast(t('Code expired. Create a new one.','Кодын хугацаа дууссан. Шинэ код үүсгэнэ үү.'));return}
    panel.querySelector('[data-link-count]').textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
    setTimeout(tick,1000);
   };
   tick();
  }
  async function call(action,fields={},silent=false){
   if(!s.linkAvailable||!root.querySelector('[data-link-controls]'))return;
   if(busy){
    // A background status check must never swallow the owner's Stop action.
    if(!silent&&(action==='stop'||!pending))pending=[action,fields];
    return;
   }
   busy=true;
   const box=root.querySelector('[data-link-controls]');
   clearTimeout(timer);
   if(!silent)box.inert=true;
   const generation=++sequence;
   try{
    const {code,...info}=await api({action:'link.'+action,...fields});
    if(!box.isConnected||generation!==sequence)return;
    const changed=JSON.stringify(info)!==JSON.stringify(current);
    current=info;
    if(changed||!silent)paint();
    if(action==='revoke')toast(t('All saved browsers signed out.','Бүх хадгалсан хөтчийг гаргалаа.'));
    if(action==='auto'&&fields.enabled===false)toast(t('Automatic startup disabled.','Автомат эхлэлийг болиуллаа.'));
    if(code)display(code,fields.peer,info);
    if(activeCode?.panel.isConnected&&info.phase!=='active'){
     close();toast(t('Sharing has paused. Reconnect before requesting a new code.','Хандалт түр зогслоо. Шинэ код авахаас өмнө дахин холбогдоно уу.'));
    }else if(activeCode?.panel.isConnected&&!activeCode.peer&&!code&&(info.sessions>activeCode.sessions||!info.expiresIn)){
     close();toast(info.sessions>activeCode.sessions?t('PC connected','Компьютер холбогдлоо'):t('Create another code to continue.','Үргэлжлүүлэхийн тулд шинэ код үүсгэнэ үү.'));
    }
   }catch(err){
    if(!box.isConnected)return;
    if(!current)current={phase:'retry'};
    paint();if(!silent)toast(err.message);
   }finally{
    box.inert=false;busy=false;
    const waiting=pending;pending=null;
    if(waiting&&root.querySelector('[data-link-controls]')){
     call(...waiting);
    }else if(box.isConnected&&(['starting','active'].includes(current?.phase)||current?.reconnectIn)){
     const delay=current.phase==='starting'?2200:current.reconnectIn?Math.min(15000,current.reconnectIn*1000+500):8000;
     timer=setTimeout(()=>{if(box.isConnected)call('status',{},true)},delay);
    }
   }
  }
  return {mount(){clearTimeout(timer);paint();if(s.linkAvailable)call('status')},
   invite(peer){
    if(current?.phase!=='active'){
     root.querySelector('[data-link-controls]')?.scrollIntoView?.({behavior:'smooth'});
     toast(t('Enable private sharing on this Mac first.','Эхлээд Mac дээр хувийн хандалт асаана уу.'));return;
    }
    call('agent',{peer});
   }};
 };
})();
