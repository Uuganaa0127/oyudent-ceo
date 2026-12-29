/* Manual handoff between independent local workspaces. Keep untrusted imports in memory. */
(() => {
'use strict';
CEO.pages.exchange = ctx => {
  const {s, root, t, esc:e, money, num, today, go, api, refresh, toast, modal, close, save, icon}=ctx;
  const manager=!!s.manager;
  const info=s.exchange;
  const q=(selector,node=root)=>node.querySelector(selector);
  const clock=new Intl.DateTimeFormat(t('en-GB','mn-MN'),{
    timeZone:'Asia/Ulaanbaatar',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'
  });
  const stamp=x=>x&&Number.isFinite(Date.parse(x))?e(clock.format(new Date(x))):'—';
  const cancel=t('Cancel','Цуцлах');
  const all=t('All departments','Бүх хэлтэс');
  const kinds={
    employee:t('Employee','Ажилтан'),timesheet:t('Timesheet','Цагийн бүртгэл'),
    leave:t('Leave','Чөлөө'),budget:t('Budget','Төсөв'),expense:t('Expense','Зарцуулалт')
  };
  const labels={
    type:['Type','Төрөл'],breakMinutes:['Break (minutes)','Завсарлага (минут)'],
    updated:['Updated','Шинэчилсэн'],rev:['Version','Хувилбар'],created:['Created','Үүсгэсэн'],
    kind:['Type','Төрөл'],name:['Name','Нэр'],dept:['Department','Хэлтэс'],person:['Employee','Ажилтан'],
    period:['Month','Сар'],date:['Date','Огноо'],hours:['Regular hours','Үндсэн цаг'],overtime:['Overtime','Илүү цаг'],
    days:['Days','Өдөр'],code:['Employee code','Ажилтны код'],title:['Title','Гарчиг'],mode:['Pay basis','Цалингийн төрөл'],
    rate:['Base rate','Үндсэн хөлс'],overtimeRate:['Overtime rate','Илүү цагийн тариф'],
    scheduled:['Scheduled hours','Төлөвлөгөөт цаг'],start:['Start','Эхлэх'],end:['End','Дуусах'],contract:['Contract','Гэрээ'],
    active:['Active','Идэвхтэй'],status:['Status','Төлөв'],note:['Note','Тэмдэглэл'],notes:['Notes','Тэмдэглэл'],
    purpose:['Purpose','Зорилго'],location:['Location','Байршил'],plan:['Plan','Төлөвлөгөө'],goal:['Benefit','Үр дүн'],
    benefit:['Expected outcome','Хүлээгдэж буй үр дүн'],targets:['Contact target','Шинэ харилцагчдын тоо'],
    paid:['Paying attendees','Төлбөртэй оролцогчид'],free:['Free seats','Үнэгүй суудал'],fee:['Fee','Төлбөр'],
    overseas:['Overseas','Гадаадад'],lines:['Expense','Зардал'],rows:['Work entry','Ажилласан цаг'],
    qty:['Quantity','Тоо'],factor:['Factor','Үржүүлэгч'],price:['Unit price','Нэгж үнэ'],fx:['Exchange rate','Ханш'],
    currency:['Currency','Валют'],category:['Category','Ангилал'],total:['Total','Нийт'],amount:['Amount','Дүн'],
    budgetId:['Budget ID','Төсвийн дугаар'],budgetTitle:['Budget','Төсөв'],detail:['Purpose','Зориулалт'],
    payee:['Payee','Төлбөр хүлээн авагч'],receipt:['Receipt','Баримт'],line:['Expense line','Зардлын мөр']
  };
  function label(key) {
    if(/^\d+$/.test(key))return '#'+(Number(key)+1);
    if(Object.prototype.hasOwnProperty.call(labels,key))return t(...labels[key]);
    return key.replace(/([A-Z])/g,' $1').replace(/_/g,' ').replace(/^./,l=>l.toUpperCase());
  }
  const kindName=k=>Object.prototype.hasOwnProperty.call(kinds,k)?kinds[k]:label(String(k));
  const metric=(name,value)=>`<div><small>${e(name)}</small><b>${e(value)}</b></div>`;
  const heading=(name,title,tag,blue=false)=>`<div class="xf-step"><i class="${blue?'xf-blue':''}">${icon(name)}</i>
    <div><div class="eyebrow">${e(tag)}</div><h2>${e(title)}</h2></div></div>`;
  function notice(node,text){
    node.hidden=!text;node.textContent=text||'';
  }
  async function guard(button,work,err){
    button.disabled=true;
    if(err)notice(err,'');
    try{await work()}catch(ex){
      if(root.isConnected){
        if(err?.isConnected)notice(err,ex.message);else toast(ex.message);
      }
    }finally{button.disabled=false}
  }
  function confirm(title,body,caption,run){
    const box=modal(title,`<div class="xf-dialog stack">${body}<div class="xf-warn" role="alert" hidden></div>
      <div class="actions"><button class="primary" data-ok>${e(caption)}</button><button data-cancel>${cancel}</button></div></div>`);
    const ok=q('[data-ok]',box);
    q('[data-cancel]',box).onclick=close;
    ok.onclick=()=>guard(ok,async()=>{
      const result=await run();
      if(box.isConnected)close();
      if(root.isConnected){await refresh();if(result)toast(result)}
    },q('[role=alert]',box));
  }
  function flatten(data, keys=[], result=new Map()){
    if(data && typeof data==='object'){
      const pairs=Object.entries(data);
      if(pairs.length){
        for(const [key,value] of pairs) flatten(value,[...keys,key],result);
        return result;
      }
      data=Array.isArray(data)?'[]':'{}';
    }
    if(keys.length)result.set(keys.join('.'),data);
    return result;
  }
  function display(value, key){
    if(value===undefined||value===null||value==='')return '—';
    if(typeof value==='boolean')return value?t('Yes','Тийм'):t('No','Үгүй');
    if(typeof value==='number')return ['rate','overtimeRate','amount','total','fee'].includes(key)?money(value):num(value);
    if(/^data:.*;base64,/i.test(value))return t('Attached file','Хавсралт');
    return e(value);
  }
  function compare(a,b){
    const left=flatten(a), right=flatten(b);
    const keys=[...new Set([...left.keys(),...right.keys()])].filter(k=>left.get(k)!==right.get(k));
    if(!keys.length)return '<p class="muted">'+t('No field differences.','Талбарын зөрүү алга.')+'</p>';
    return `<div class="xf-diff"><div><b>${t('Field','Талбар')}</b><b>${t('Current','Одоо')}</b><b>${t('Incoming','Файлаас')}</b></div>
      ${keys.map(k=>{
        const parts=k.split('.'),key=parts[parts.length-1];
        return `<div><span>${e(parts.map(label).join(' › '))}</span><span>${display(left.get(k),key)}</span><span>${display(right.get(k),key)}</span></div>`;
      }).join('')}</div>`;
  }
  Object.assign(kinds,{hours:kinds.timesheet,staffwork:t('Staff planner','Ажлын төлөвлөгөө')});
  const meta=team=>e(team.manager)+' · '+e(team.dept||all);
  const rates=team=>team.pay?t('Includes pay rates','Цалингийн тарифтай'):t('Pay rates excluded','Цалингийн тарифгүй');
  const counts=data=>Object.entries(data||{}).map(([k,v])=>e(kindName(k))+' '+num(v)).join(' · ');
  const privacy=t('Share the encrypted file and its code separately. Keep both private. Nothing is sent automatically.',
    'Шифрлэсэн файл болон кодыг тусад нь дамжуулж, нууцална уу. Автоматаар илгээхгүй.');
  const teamExpiry=team=>t('Expires','Дуусах хугацаа')+' · '+stamp(team.expires);
  const expired=team=>Date.parse(team.expires)<=Date.now();
  const clear=t('Clear workspace','Ажлын орчинг цэвэрлэх');
  const history=t('Import history','Импортын түүх');
  const scope=t('Department','Хэлтэс');
  const submit=t('Review changes','Өөрчлөлт хянах');
  const intro=manager?t('Manager workspace','Менежерийн ажлын орчин'):t('Manager files','Менежерийн файлууд');
  const source=manager?t('Manager','Менежер'):t('CEO','Захирал');
  const receiver=manager?t('CEO','Захирал'):t('Manager','Менежер');
  const title=`<header class="row"><div><div class="eyebrow">${t('Offline transfer','Офлайн дамжуулалт')}</div><h1>${intro}</h1></div>
    <div class="xf-flow">${source}${icon('arrow')}${icon('lock')}.oyudent ${icon('arrow')}${receiver}</div></header>`;
  const warning='<div class="xf-warn" role="alert" hidden></div>';
  const caution=`<div class="xf-privacy">${icon('lock')}<span>${privacy}</span></div>`;
  function issueForm(){
    return `<form class="panel xf-box" data-issue>
      ${heading('download',t('Create team file','Багийн файл үүсгэх'),t('CEO → Manager','Захирал → Менежер'))}
      <p class="muted">${t('Choose which records the manager can work on. Each file is valid for 90 days.','Менежерт өгөх бүртгэлээ сонгоно уу. Файл 90 хоног хүчинтэй.')}</p>
      <label>${t('Manager name','Менежерийн нэр')}<input name="manager" autocomplete="off" maxlength="100" required placeholder="${t('Enter full name','Овог нэр')}"></label>
      <label>${scope}<select required name="scope"><option disabled selected value="">${t('Select access','Хамрах хүрээ сонгох')}</option>
      ${info.departments.map((dept,i)=>`<option value="${i}">${e(dept)}</option>`).join('')}
      <option value="new">${t('+ New department','+ Шинэ хэлтэс')}</option><option value="all">${all}</option></select></label>
      <label data-new-dept hidden>${t('New department name','Шинэ хэлтсийн нэр')}<input name="newDept" autocomplete="off" maxlength="240" disabled></label>
      <label class="xf-rowcheck"><input type="checkbox" name="pay">${t('Include pay rates','Цалингийн тариф оруулах')}</label>
      <small class="muted">${t('Payslips and private CEO notes stay on your computer.','Цалингийн хуудас болон захирлын хувийн тэмдэглэл таны компьютерт үлдэнэ.')}</small>
      ${warning}<button type="submit" class="primary">${icon('download')}${t('Prepare team file','Багийн файл бэлтгэх')}</button>
    </form>`;
  }
  function receiveForm(){
    return `<form class="panel xf-box" data-receive>
      ${heading('budgetimport',manager?t('Open team file','Багийн файл нээх'):t('Review manager file','Менежерийн файл шалгах'),manager?t('From your CEO','Захирлаас'):t('Manager → CEO','Менежер → Захирал'),true)}
      <p class="muted">${manager?t('Use the team file and separate code supplied by your CEO.','Захирлаас авсан багийн файл болон кодоо ашиглана уу.'):t('Compare the return file with your current records before importing.','Импортлохын өмнө ирсэн файлыг одоогийн бүртгэлтэй харьцуулна.')}</p>
      <label class="xf-picker">${icon('budgetimport')}<b data-file-name>${t('Choose file or drop it here','Файл сонгох эсвэл энд чирэх')}</b>
        <small class="muted">.oyudent</small><input type="file" accept=".oyudent" aria-label="${t('Encrypted file','Шифрлэсэн файл')}"></label>
      <label>${t('File code','Файлын код')}<input type="password" name="code" autocomplete="off" spellcheck="false" autocapitalize="off" maxlength="256" required placeholder="${t('Paste the code','Кодоо оруулна уу')}"></label>
      ${warning}<button type="submit">${manager?t('Review team file','Багийн файл шалгах'):submit}${icon('arrow')}</button>
    </form>`;
  }
  async function download(packet){
    const {code,filename}=await CEO.pack(ctx,packet);
    if(!root.isConnected)return;
    const box=modal(t('Save the file code','Файлын кодоо хадгалаарай'),`
      <div class="xf-dialog stack"><div class="row"><b>${e(filename)}</b><span class="chip good">${t('Encrypted','Шифрлэсэн')}</span></div>
      <p>${manager?t('Give this file to your CEO. They need the code to review your changes.','Файлаа захиралд өгнө үү. Өөрчлөлтийг шалгахад энэ код хэрэгтэй.'):t('The manager opens this file in the Manager app using the code below.','Менежер энэ файлыг Менежер програмаас доорх кодоор нээнэ.')}</p>
      <label>${t('File code · save before closing','Файлын код · хаахаас өмнө хадгална уу')}
      <input readonly data-code spellcheck="false" autocomplete="off" value="${e(code)}"></label>
      ${caution}
      <div class="actions"><button data-copy>${t('Copy code','Код хуулах')}</button><button data-done class="primary">${t('Done','Дуусгах')}</button></div></div>`);
    const codeField=q('[data-code]',box);
    codeField.onclick=()=>codeField.select();
    q('[data-copy]',box).onclick=async()=>{
      codeField.select();
      try{await navigator.clipboard.writeText(code);toast(t('Code copied','Код хуулагдлаа'))}
      catch{toast(t('Code selected. Press Ctrl+C or ⌘C.','Код сонгогдлоо. Ctrl+C эсвэл ⌘C дарна уу.'))}
    };
    q('[data-done]',box).onclick=close;
    await refresh();
  }
  function issue(form){
    const scopeSelect=form.elements.scope,newDept=form.elements.newDept;
    scopeSelect.onchange=()=>{
      const adding=scopeSelect.value==='new';
      q('[data-new-dept]',form).hidden=newDept.disabled=!adding;
      newDept.required=adding;
      if(adding)newDept.focus();
    };
    form.onsubmit=ev=>{
      ev.preventDefault();
      const selected=form.elements.scope.value;
      const dept=selected==='all'?'':selected==='new'?newDept.value.trim():info.departments[+selected];
      if(selected!=='all'&&!dept)return notice(q('[role=alert]',form),t('Choose or enter a department.','Хэлтсээ сонгох эсвэл нэрийг оруулна уу.'));
      if(selected==='new'&&info.departments.some(d=>d.toLocaleLowerCase()===dept.toLocaleLowerCase())){
        return notice(q('[role=alert]',form),t('Choose this existing department from the list.','Энэ хэлтэс бүртгэлтэй байна. Жагсаалтаас сонгоно уу.'));
      }
      const name=form.elements.manager.value.trim(),pay=form.elements.pay.checked;
      if(!name)return notice(q('[role=alert]',form),t('Enter a manager name.','Менежерийн нэрээ оруулна уу.'));
      const team={manager:name,dept,pay};
      const box=modal(t('Confirm team access','Хандах эрхийг батлах'),`
        <div class="xf-dialog stack"><h3>${meta(team)}</h3>
        <p>${t('This gives the manager a local copy of the selected employee and operational records.','Сонгосон ажилтны мэдээлэл болон ажлын бүртгэлийн хуулбарыг менежерт өгнө.')}</p>
        <div class="${pay||!dept?'xf-warn':'muted'}">${e(dept||all)} · ${rates(team)}</div>
        ${caution}${warning}<div class="actions"><button data-download class="primary">${icon('download')}${t('Download team file','Багийн файл татах')}</button>
        <button data-cancel>${cancel}</button></div></div>`);
      q('[data-cancel]',box).onclick=close;
      let packet;
      const b=q('[data-download]',box);
      b.onclick=()=>guard(b,async()=>{
        if(!packet)packet=(await api({action:'exchange.issue',...team})).packet;
        await download(packet);
      },q('[role=alert]',box));
    };
  }
  function receive(form){
    let file,busy=false;
    const input=q('input[type=file]',form),drop=q('.xf-picker',form),b=q('button[type=submit]',form);
    const caption=q('[data-file-name]',form),initial=caption.textContent,err=q('[role=alert]',form);
    const code=form.elements.code;
    function choose(files){
      if(busy)return;
      file=files.length===1?files[0]:null;caption.textContent=file?.name||initial;
      notice(err,file?'':t('Choose one file.','Нэг файл сонгоно уу.'));
    }
    input.onchange=()=>{choose(input.files);input.value=''};
    drop.ondragover=ev=>{ev.preventDefault();drop.classList.add('xf-drag')};
    drop.ondragleave=()=>drop.classList.remove('xf-drag');
    drop.ondrop=ev=>{ev.preventDefault();drop.classList.remove('xf-drag');choose(ev.dataTransfer.files)};
    form.onsubmit=ev=>{
      ev.preventDefault();if(busy)return;
      if(!file){notice(err,t('Select an .oyudent file.','.oyudent файл сонгоно уу.'));return}
      guard(b,async()=>{
        busy=true;input.disabled=code.disabled=true;
        try{
          const packet=await CEO.unpack(file,code.value.trim());
          if(!root.isConnected)return;
          if(!manager&&packet?.type!=='return')throw Error(t('Choose a return file exported by the manager.','Менежерийн экспортолсон файлыг сонгоно уу.'));
          code.value='';
          if(manager)accept(packet);
          else{
            const result=await api({action:'exchange.preview',packet});
            if(root.isConnected)review(result,packet);
          }
        }finally{busy=false;input.disabled=code.disabled=false}
      },err);
    };
  }
  function accept(packet){
    const team=packet?.team;
    if(packet?.type!=='starter'||!team?.manager)throw Error(t('Choose a team file from the CEO.','Захирлын багийн файлыг сонгоно уу.'));
    confirm(t('Load team file?','Багийн файл нээх үү?'),`
      <h3>${meta(team)}</h3><p>${rates(team)} · ${teamExpiry(team)}</p>
      <p>${t('This loads a local working copy. Export your work when finished and give the new file to the CEO.','Энэ компьютерт ажлын хуулбарыг нээнэ. Ажлаа дуусгаад файлаа экспортлон захиралд өгнө үү.')}</p>`,
      t('Load team file','Багийн файл нээх'),async()=>{
        await api({action:'exchange.accept',packet});
        return t('Team file loaded','Багийн файл нээгдлээ');
      });
  }
  function managerHome(){
    const team=info.team;
    const links=[['hr',t('Employees & leave','Ажилтан ба чөлөө')],['timesheets',t('Timesheets','Цагийн бүртгэл')],
      ['staffwork',t('Staff planner','Ажлын төлөвлөгөө')],['budgetimport',t('Upload budget','Төсөв оруулах')],['budget',t('Budgets & spending','Төсөв, зарцуулалт')]];
    if(!team)return `<div class="grid2">${receiveForm()}
      <section class="panel xf-box">${heading('list',t('How it works','Хэрхэн ажиллах вэ?'),t('Manager','Менежер'))}
        <p>1. ${t('Open the team file for your department.','Хэлтсийнхээ багийн файлыг нээнэ.')}</p>
        <p>2. ${t('Update employees, working hours, leave, staff work and budgets on this computer.','Энэ компьютер дээр ажилтан, цаг, чөлөө, ажил болон төсвийн бүртгэлийг шинэчилнэ.')}</p>
        <p>3. ${t('Export the records and give the file to your CEO for review.','Бүртгэлээ экспортолж, захиралд хянуулахаар өгнө.')}</p>
        ${caution}
      </section></div>`;
    return `<section class="panel stack">
      <div class="row">${heading('people',team.manager,team.dept||all)}
        <span class="chip ${expired(team)?'bad':'good'}">${teamExpiry(team)}</span></div>
      <p class="muted">${rates(team)} · ${t('Loaded from the CEO file dated','Захирлын файлын огноо')} ${stamp(team.created)}</p>
      <div class="xf-metrics">${Object.entries(info.counts).map(([k,n])=>metric(kindName(k),num(n))).join('')}</div>
      <div class="xf-links">${links.map(([route,name])=>`<button data-route-xf="${route}"><i>${icon(route)}</i>${name}${icon('arrow')}</button>`).join('')}</div>
      </section>
      <section class="panel stack">
        <div class="row">${heading('download',t('Export all team records','Багийн бүх бүртгэлийг экспортлох'),t('Manager → CEO','Менежер → Захирал'))}
        <span class="chip good">${t('Changes since setup','Анхны файлаас хойших өөрчлөлт')} · ${num(info.pending)}</span></div>
        <p>${t('The encrypted file includes the full team records in your scope. Your CEO can compare and select the changes.','Шифрлэсэн файлд таны хариуцсан багийн бүх бүртгэл орно. Захирал өөрчлөлтийг харьцуулан сонгож оруулна.')}</p>
        ${caution}${warning}
        <div class="row"><small class="muted">${info.lastExport?t('Last export','Сүүлийн экспорт')+' · '+stamp(info.lastExport):t('No export yet','Экспорт хийгээгүй')}</small>
        <button class="primary" data-export>${icon('download')}${t('Export all data','Бүх мэдээллийг экспортлох')}</button></div>
      </section>
      <details class="panel"><summary>${t('Start with a new team file','Шинэ багийн файлаар эхлэх')}</summary><div class="stack">
        <p>${t('Export your latest work and confirm the CEO has applied your changes before clearing this workspace.','Ажлынхаа сүүлийн хувилбарыг экспортолж, захирал өөрчлөлтийг оруулсан эсэхийг шалгасны дараа энэ ажлын орчинг цэвэрлэнэ үү.')}</p>
        <div><button class="danger" data-reset>${clear}</button></div>
      </div></details>`;
  }
  function managerActions(){
    const team=info.team;
    root.querySelectorAll('[data-route-xf]').forEach(b=>b.onclick=()=>go(b.dataset.routeXf));
    const b=q('[data-export]');
    b.onclick=()=>guard(b,async()=>{
      const {packet}=await api({action:'exchange.export'});
      await download(packet);
    },q('[role=alert]'));
    q('[data-reset]').onclick=()=>{
      const box=modal(clear,`<form class="xf-dialog stack">
        <div class="xf-warn">${t('This removes the working copy and its records from the manager workspace. Confirm that the CEO has received and applied your latest changes first.','Менежерийн ажлын хуулбар болон бүртгэлийг устгана. Эхлээд захирал сүүлийн өөрчлөлтийг хүлээн авч оруулсныг баталгаажуулна уу.')}</div>
        <label>${t('Type the manager name to confirm','Батлахын тулд менежерийн нэрийг бичнэ үү')} · ${e(team.manager)}<input name="check" required autocomplete="off"></label>
        ${warning}<div class="actions"><button type="submit" class="danger" disabled>${clear}</button><button type="button">${cancel}</button></div></form>`);
      const form=q('form',box),ok=q('[type=submit]',form);
      q('[type=button]',form).onclick=close;
      const input=form.elements.check;
      input.oninput=()=>{ok.disabled=input.value!==team.manager};
      form.onsubmit=ev=>{
        ev.preventDefault();if(input.value!==team.manager)return;
        guard(ok,async()=>{
          await api({action:'exchange.reset',id:team.id,confirm:input.value});
          if(box.isConnected)close();if(root.isConnected)await refresh();
        },q('[role=alert]',form));
      };
    };
  }
  function tracker(){
    const issued=info.issued,imports=info.history;
    return `<section class="panel stack"><div class="row"><h2>${history} · ${num(imports.length)}</h2>
      <button class="small ghost" data-versions>${icon('versions')}${t('Version history','Хувилбарын түүх')}</button></div>
      ${imports.map(batch=>`<details><summary>${meta(batch)} · ${stamp(batch.created)} · ${t('Applied','Оруулсан')} ${num(batch.total)}</summary>
        <p class="muted">${counts(batch.counts)}</p><ul>${batch.labels.map(a=>'<li>'+e(a)+'</li>').join('')}</ul></details>`).join('')||
        '<p class="muted">'+t('Applied imports will appear here.','Импортолсон бүртгэлүүд энд харагдана.')+'</p>'}
      </section>
      <section class="panel"><div class="row"><h2>${t('Issued team files','Үүсгэсэн багийн файлууд')} · ${num(issued.length)}</h2>
      <small class="muted">${t('Times shown in Ulaanbaatar','Улаанбаатарын цагаар')}</small></div>
      <div class="xf-history">${issued.map((team,i)=>`<div>${icon('lock')}<div><b>${meta(team)}</b>
      <small>${rates(team)} · ${stamp(team.created)} · ${teamExpiry(team)}</small></div>
      ${team.revoked||expired(team)?`<span class="chip">${team.revoked?t('Revoked','Цуцалсан'):t('Expired','Хугацаа дууссан')}</span>`:
        `<button class="small" data-revoke="${i}">${t('Revoke','Цуцлах')}</button>`}</div>`).join('')||
      '<p class="muted">'+t('No team files issued.','Багийн файл үүсгээгүй.')+'</p>'}</div></section>`;
  }
  function trackActions(){
    q('[data-versions]').onclick=()=>go('versions');
    root.querySelectorAll('[data-revoke]').forEach(b=>b.onclick=()=>{
      const team=info.issued[Number(b.dataset.revoke)];
      confirm(t('Revoke team file?','Багийн файлыг цуцлах уу?'),`<h3>${meta(team)}</h3><p>${stamp(team.created)} · ${rates(team)}</p>
        <p>${t('This blocks future imports from this team file. Existing copies on other devices and changes already imported remain in place.','Энэ багийн файлаас дахин импортлох боломжгүй болно. Бусад төхөөрөмж дээрх хуулбар болон өмнө оруулсан мэдээлэл хэвээр үлдэнэ.')}</p>`,
        t('Revoke file','Файлыг цуцлах'),async()=>{
          await api({action:'exchange.revoke',id:team.id});
          return t('Team file revoked','Багийн файлыг цуцаллаа');
        });
    });
  }
  function home(){
    root.innerHTML=`<div class="xf stack">${title}
      ${manager?managerHome():`<div class="grid2">${issueForm()}${receiveForm()}</div>${caution}${tracker()}`}</div>`;
    if(manager&&info.team)managerActions();
    else receive(q('[data-receive]'));
    if(!manager){issue(q('[data-issue]'));trackActions()}
  }
  function review(result,packet){
    const {team,changes,missing,created}=result;
    const modes={
      new:t('New','Шинэ'),changed:t('Changed','Өөрчлөгдсөн'),conflict:t('Conflicts','Зөрчилтэй'),
      same:t('Unchanged','Өөрчлөлтгүй'),applied:t('Already imported','Өмнө оруулсан')
    };
    const byId=new Map(changes.map(r=>[r.id,r]));
    const selected=new Set();
    const eligible=r=>r&&(r.mode==='new'||r.mode==='changed');
    function canApply(r){
      return eligible(r)&&r.needs.every(key=>{
        const parent=byId.get(key);
        return parent&&parent.mode!=='conflict';
      });
    }
    function choose(r,add){
      if(!canApply(r))return;
      if(add&&!selected.has(r.id)){
        selected.add(r.id);
        for(const key of r.needs)choose(byId.get(key),true);
      }else if(!add&&selected.delete(r.id)){
        for(const child of changes)if(child.needs.includes(r.id))choose(child,false);
      }
    }
    const total=mode=>changes.filter(r=>r.mode===mode).length;
    const options=[...new Set(changes.map(r=>r.kind))];
    const ready=changes.filter(canApply).length;
    const tabs={review:t('For review','Хянах'),...modes,all:t('All','Бүгд')};
    let mode=ready||total('conflict')?'review':'all',page=0;
    const explanation=t('Conflicts are blocked. Review them separately or issue a fresh team file.','Зөрчилтэй бүртгэлийг оруулахгүй. Тусад нь шалгах эсвэл шинэ багийн файл үүсгэнэ үү.');
    const action=t('Apply selected','Сонгосныг оруулах');
    const statuses=t('New budgets, leave and timesheets require separate approval. Selected expenses post immediately to approved budgets.',
      'Шинэ төсөв, чөлөө, цагийн бүртгэлийг тусад нь батална. Сонгосон зарлага батлагдсан төсөвт шууд бүртгэгдэнэ.');
    root.innerHTML=`<div class="xf stack">
      <div class="row"><button class="ghost small" data-close>${icon('left')}${intro}</button><span class="chip">${t('Preview only','Урьдчилан харах')}</span></div>
      <section class="panel stack">
        <div class="row"><div><div class="eyebrow">${submit}</div><h1>${meta(team)}</h1><small class="muted">${t('Exported','Экспортолсон')} · ${stamp(created)} · ${rates(team)}</small></div></div>
        <div class="xf-metrics">${Object.entries(modes).map(([k,v])=>metric(v,num(total(k)))).join('')}</div>
        ${total('conflict')?`<p class="xf-warn">${explanation}</p>`:''}
        ${missing.length?`<details><summary>${t('Missing from file · kept unchanged','Файлд байхгүй · хэвээр үлдэнэ')} · ${num(missing.length)}</summary>
          <ul>${missing.map(r=>`<li>${e(kindName(r.kind))} · ${e(r.title)} · ${e(r.dept)}</li>`).join('')}</ul></details>`:''}
        <p class="muted">${t('Open a record to see each field. Select the changes to apply. Required employee records are selected together.','Бүртгэлээ нээж талбар бүрийг харьцуулна уу. Оруулах өөрчлөлтөө сонгоход шаардлагатай ажилтны бүртгэл хамт сонгогдоно.')}</p>
      </section>
      <section class="panel stack xf-review">
        <div class="actions xf-tabs">${Object.entries(tabs).filter(([k])=>k==='all'||k==='review'||total(k)>0).map(([key,name])=>`<button class="small" data-tab="${key}">${name}</button>`).join('')}</div>
        <div class="xf-filter"><input type="search" placeholder="${t('Search name or department','Нэр эсвэл хэлтэс хайх')}" aria-label="${t('Search changes','Өөрчлөлт хайх')}">
        <select aria-label="${t('Record type','Бүртгэлийн төрөл')}"><option value="">${t('All types','Бүх төрөл')}</option>${options.map(k=>`<option value="${e(k)}">${e(kindName(k))}</option>`).join('')}</select></div>
        <div class="row"><small class="muted" data-filtered></small><div class="actions">
          <button class="small" data-select>${t('Select eligible matches','Боломжтой бүх мөрийг сонгох')}</button>
          <button class="small" data-clear>${t('Clear selection','Сонголт цэвэрлэх')}</button>
        </div></div><div class="xf-list"></div><div class="row" data-pages></div>
        <p class="muted">${statuses}</p>
      </section>
      <div class="row xf-submit"><div data-summary role="status"></div><button data-apply class="primary">${action}${icon('arrow')}</button></div>
    </div>`;
    const list=q('.xf-list'),pager=q('[data-pages]'),apply=q('[data-apply]'),pick=q('[data-select]'),clearSelection=q('[data-clear]');
    const search=q('input[type=search]'),kind=q('select');
    // Match whole-MNT rounding per validated expense line. Keep plans separate from actual spending.
    const planned=new Map();
    for(const r of changes)if(r.kind==='budget'&&canApply(r)){
      const scaled=(n,digits)=>{
        const [whole,fraction='']=String(n).split('.');
        return BigInt(whole+fraction.padEnd(digits,'0'));
      };
      const cost=line=>{
        const amount=scaled(line.qty,2)*scaled(line.factor,2)*scaled(line.price,2)*scaled(line.fx,4);
        return (amount+5000000000n)/10000000000n;
      };
      planned.set(r.id,r.after.plan.lines.reduce((sum,line)=>sum+cost(line),0n));
    }
    const mnt=amount=>'₮'+amount.toLocaleString('en-US');
    function summary(){
      const rows=changes.filter(r=>selected.has(r.id)),byKind={};
      let expense=0n, budget=0n;
      for(const r of rows){
        byKind[r.kind]=(byKind[r.kind]||0)+1;
        if(r.kind==='expense')expense+=BigInt(r.after.amount);
        if(planned.has(r.id))budget+=planned.get(r.id);
      }
      return `<b>${t('Selected','Сонгосон')} · ${num(rows.length)}${budget?' · '+t('Requested','Төсөв')+' '+mnt(budget):''}${expense?' · '+t('Spending','Зарлага')+' '+mnt(expense):''}</b>
        <div><small class="muted">${counts(byKind)}</small></div>`;
    }
    function update(){
      list.querySelectorAll('input[type=checkbox]').forEach(el=>el.checked=selected.has(el.value));
      q('[data-summary]').innerHTML=summary();
      apply.disabled=clearSelection.disabled=!selected.size;
    }
    function draw(){
      const needle=search.value.trim().toLocaleLowerCase();
      const matching=changes.filter(r=>(mode==='all'||(mode==='review'?eligible(r)||r.mode==='conflict':r.mode===mode))&&
        (!kind.value||r.kind===kind.value)&&[r.title,r.dept,r.reason].join(' ').toLocaleLowerCase().includes(needle));
      const pageSize=40,pages=Math.ceil(matching.length/pageSize),visible=matching.slice(page*pageSize,(page+1)*pageSize);
      q('[data-filtered]').textContent=num(matching.length)+' / '+num(changes.length);
      root.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===mode)));
      pick.disabled=!matching.some(canApply);
      pick.onclick=()=>{matching.forEach(r=>choose(r,true));update()};
      list.innerHTML=visible.map(r=>{
        const tint={new:'good',changed:'xf-chip',conflict:'xf-conflict'}[r.mode]||'';
        const dependency=r.needs.map(key=>byId.get(key)?.title).filter(Boolean).join(', ');
        return `<article class="xf-entry">
          <input type="checkbox" value="${e(r.id)}" aria-label="${e(r.title)}" ${canApply(r)?'':'disabled'}>
          <div><details><summary><span><b>${e(r.title)}</b><small>${e(kindName(r.kind))} · ${e(r.dept)}${planned.has(r.id)?' · '+mnt(planned.get(r.id)):''}</small></span>
          <span class="chip ${tint}">${e(modes[r.mode])}</span>${icon('chevron')}</summary><div data-fields></div></details>
          ${dependency?`<small>${t('Requires','Хамааралтай')} · ${e(dependency)}</small>`:''}
          ${r.kept?`<small>${t('Only the CEO copy changed. The current record will be kept.','Зөвхөн захирлын мэдээлэл өөрчлөгдсөн. Одоогийн бүртгэлийг хэвээр үлдээнэ.')}</small>`:''}
          ${r.reason?`<p class="xf-reason">${e(r.reason)}</p>`:''}
          </div>
        </article>`;
      }).join('')||`<p class="muted" style="padding:16px">${t('No matching records.','Бүртгэл олдсонгүй.')}</p>`;
      list.querySelectorAll('.xf-entry').forEach((el,i)=>{
        const r=visible[i],input=q('input',el),details=q('details',el),slot=q('[data-fields]',el);
        input.onchange=()=>{choose(r,input.checked);update()};
        details.ontoggle=()=>{
          if(!details.open||slot.childElementCount)return;
          slot.innerHTML=compare(r.before,r.after);
          const attachment=r.attachment;
          if(typeof attachment!=='string'||r.kind!=='expense')return;
          const prefix=/^data:(image\/png|image\/jpeg|application\/pdf);base64,/.exec(attachment);
          if(!prefix)return;
          const mime=prefix[1],ext={'image/png':'png','image/jpeg':'jpg','application/pdf':'pdf'}[mime];
          const fileButton=document.createElement('button');
          fileButton.type='button';fileButton.className='small xf-receipt';
          fileButton.innerHTML=icon('download')+t('Download receipt','Баримт татах')+' · '+ext.toUpperCase();
          fileButton.onclick=()=>{
            try{
              const bytes=atob(attachment.slice(prefix[0].length));
              save('Receipt-'+r.id.replace(/[^0-9a-z-]/gi,'-')+'.'+ext,Uint8Array.from(bytes,c=>c.charCodeAt(0)),mime);
            }catch{toast(t('Receipt unavailable.','Баримтыг татах боломжгүй.'))}
          };
          slot.append(fileButton);
        };
      });
      pager.hidden=pages<2;
      pager.innerHTML=`<button class="small" data-prev ${page?'':'disabled'}>${t('Previous','Өмнөх')}</button>
        <small>${page+1} / ${pages}</small><button class="small" data-next ${page+1<pages?'':'disabled'}>${t('Next','Дараах')}</button>`;
      const turn=step=>{page+=step;draw();q('.xf-review').scrollIntoView({block:'start'})};
      q('[data-prev]',pager).onclick=()=>turn(-1);q('[data-next]',pager).onclick=()=>turn(1);
      update();
    }
    root.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{mode=b.dataset.tab;page=0;draw()});
    search.oninput=kind.onchange=()=>{page=0;draw()};
    clearSelection.onclick=()=>{selected.clear();update()};
    q('[data-close]').onclick=()=>{home();window.scrollTo(0,0)};
    apply.onclick=()=>{
      const ids=[...selected];
      if(!ids.length)return;
      confirm(t('Apply these changes?','Өөрчлөлтийг оруулах уу?'),`<h3>${meta(team)}</h3><div>${summary()}</div>
        <div class="xf-warn">${statuses}</div>
        <ul>${changes.filter(r=>selected.has(r.id)).map(r=>`<li>${e(kindName(r.kind))} · ${e(r.title)}</li>`).join('')}</ul>
        <small class="muted">${t('Unselected and missing records stay unchanged.','Сонгоогүй болон файлд байхгүй бүртгэл хэвээр үлдэнэ.')}</small>`,
        action+' · '+num(ids.length),async()=>{
          const applied=await api({action:'exchange.apply',packet,review:result.review,selected:ids});
          window.scrollTo(0,0);
          return t('Changes applied','Өөрчлөлт орууллаа')+' · '+num(applied.total);
        });
    };
    draw();window.scrollTo(0,0);
  }
  home();
};
})();
