/* Shared by the worker-only page, signed-in staff and the CEO comparison. */
(()=>{
 'use strict';
 const api=window.OyuChanges={};
 const q=(node,sel)=>node.querySelector(sel);
 const fields=['days','otherBranchDays','hours','overtime','mealDays'];
 const captions=t=>[t('Days worked','Ажилласан өдөр'),t('Branch days','Салбарын өдөр'),t('Regular hours','Үндсэн цаг'),t('Overtime','Илүү цаг'),t('Meal days','Хоолны өдөр')];
 api.labels=t=>({pending:t('Awaiting review','Хүлээгдэж буй'),approved:t('Approved','Баталсан'),rejected:t('Rejected','Татгалзсан')});
 function describe(x,{esc:e,t,num},showClient=false){
  if(!x)return '—';
  const main=x.otherBranch?t('Other branch','Өөр салбар'):
   [x.clockIn?x.clockIn+' – '+x.clockOut+' · '+num(x.breakMinutes)+t(' min break',' мин завсарлага'):x.workFromHome?t('Home','Гэрээс'):t('On site','Ажлын байранд'),
    num(x.hours)+t(' h',' ц'),x.overtime?'+'+num(x.overtime)+' '+t('OT','илүү'):'',
    x.includeMeal===false?t('No meal','Хоолгүй'):''].filter(Boolean).join(' · ');
  const note=[x.branchName,x.budgetTitle,x.note].filter(Boolean).join(' · ');
  const client=x.client||showClient?`<small class="tc-client">${t('Client','Харилцагч')} · <strong>${e(x.client||'—')}</strong></small>`:'';
  return `<b>${e(main)}</b>${client}${note?`<small>${e(note)}</small>`:''}`;
 }
 function byDay(sheet){
  const days=new Map();
  for(const row of sheet.rows){
   if(!days.has(row.date))days.set(row.date,[]);
   days.get(row.date).push(row);
  }
  return days;
 }
 function signature(rows){
  return JSON.stringify(rows.map(r=>[r.hours,r.overtime,r.clockIn,r.clockOut,r.breakMinutes,r.budgetId||'',r.note||'',
    !!r.workFromHome,!!r.otherBranch,r.branchName||'',r.includeMeal!==false,r.client||'']));
 }
 function compare(ctx,original,proposed){
  const {t,esc:e,num}=ctx,keys=captions(t);
  const pair=(old,newer)=>`<div class="tc-pair"><span>${old}</span><span>${newer}</span></div>`;
  const old=byDay(original),next=byDay(proposed),dates=[...new Set([...old.keys(),...next.keys()])].sort();
  const changed=dates.filter(date=>signature(old.get(date)||[])!==signature(next.get(date)||[]));
  const show=(map,date)=>{
   const showClient=[old,next].some(group=>group.get(date)?.some(r=>r.client));
   return (map.get(date)||[]).map(r=>`<div>${describe(r,ctx,showClient)}</div>`).join('')||'—';
  };
  return `<div class="tc-diff">
   <div class="tc-pair tc-head"><span>${t('Original','Эх бүртгэл')}</span><span>${t('Requested','Хүсэлт')}</span></div>
   ${fields.map((key,i)=>`<div class="tc-metric ${(original[key]||0)!==(proposed[key]||0)?'tc-changed':''}"><small>${keys[i]}</small>${pair(num(original[key]||0),num(proposed[key]||0))}</div>`).join('')}
   ${changed.length?`<h3>${t('Changed dates','Өөрчилсөн өдөр')} · ${changed.length}</h3>`:''}
   ${changed.map(d=>`<div class="tc-date"><small>${e(d)}</small>${pair(show(old,d),show(next,d))}</div>`).join('')}
  </div>`;
 }
 api.compare=compare;
 api.review=async(ctx,id,owner)=>{
  const {api:call,t,esc:e,money,modal,close,refresh,toast}=ctx;
  const r=await call({action:'time_requests.detail',id});
  const decision=owner&&r.status==='pending', old=r.currentPay, next=r.proposedPay;
  const keys=[['gross',t('Gross pay','Нийт цалин')],['meals',t('Meals included','Хоолны мөнгө')],['insurance',t('Insurance','НДШ')],['tax',t('Income tax','ХХОАТ')],['advance',t('Advance','Урьдчилгаа')],['net',t('Month-end pay','Сарын эцсийн цалин')]];
  if(old?.secondPayment)keys.push(['secondDue',t('Second payment','Хоёр дахь олголт')],['separateDue',t('Separate balance','Тусад нь олгох')]);
  const pay=old&&next&&!r.warning?`<section><h3>${t('Draft payroll','Цалингийн ноорог')}</h3>
    <div class="tc-diff">${keys.map(([key,label])=>`<div class="tc-metric ${old[key]!==next[key]?'tc-changed':''}"><small>${label}</small><div class="tc-pair"><span>${money(old[key]||0)}</span><span>${money(next[key]||0)}</span></div></div>`).join('')}</div></section>`:'';
  const box=modal((owner?r.name+' · ':'')+r.period+' · '+api.labels(t)[r.status],`<div class="stack tc-review">
   <div class="tc-reason"><small>${t('Reason for change','Өөрчлөх шалтгаан')} · v${r.rev}</small><p>${e(r.reason)}</p></div>
   ${compare(ctx,r.original,r.proposed)}${pay}
   ${r.blocker||r.warning?`<div class="privacy">${e(r.blocker||r.warning)}</div>`:''}
   ${r.response?`<div class="tc-reason"><small>${t('Owner response','Захирлын хариу')}</small><p>${e(r.response)}</p></div>`:''}
   ${decision?`<p class="muted">${r.blocker?t('This request cannot be approved.','Энэ хүсэлтийг батлах боломжгүй.'):
     pay?t('Approval replaces the timesheet and recalculates the linked draft as shown.','Батлахад цагийн бүртгэл шинэчлэгдэж, холбогдсон ноорог дээрх дүнгээр дахин бодогдоно.'):
      t('Approval saves the requested changes to the timesheet.','Батлахад хүсэлтэд тусгасан өөрчлөлтийг цагийн бүртгэлд хадгална.')}</p>
    <label>${t('Reply to worker · required to reject','Ажилтанд өгөх хариу · татгалзвал заавал бичнэ')}<textarea rows="2" maxlength="500"></textarea></label>
    <div class="row"><button data-reject class="danger">${t('Reject','Татгалзах')}</button>
     <button data-approve class="primary" ${r.blocker?'disabled':''}>${pay?t('Approve & update draft','Баталж ноорог шинэчлэх'):t('Approve changes','Өөрчлөлт батлах')}</button></div>`:''}
   </div>`);
  if(!decision)return;
  async function decide(kind){
   const reply=q(box,'textarea'),response=reply.value.trim();
   if(kind==='reject'&&!response){reply.focus();return toast(t('Tell the employee why.','Татгалзах шалтгаанаа бичнэ үү.'))}
   box.inert=true;
   try{
    await call({action:'time_requests.'+kind,id,proof:r.proof,response});
    close();await refresh();toast(kind==='approve'?t('Timesheet updated.','Цагийн бүртгэл шинэчлэгдлээ.'):t('Request rejected.','Хүсэлтээс татгалзлаа.'));
   }catch(err){toast(err.message)}finally{box.inert=false}
  }
  q(box,'[data-approve]').onclick=()=>decide('approve');
  q(box,'[data-reject]').onclick=()=>decide('reject');
 };
 api.edit=(ctx,sheet,cancel,readOnly=false)=>{
  const {root,t,esc:e,num,modal,close,api:call,toast,refresh}=ctx;
  const rows=sheet.rows.map(r=>({...r}));
  const withClient=sheet.clientField||ctx.s?.timesheets?.clientField;
  const dated=()=>rows.filter(r=>r.otherBranch).length;
  const label=captions(t);
  const month=sheet.period, last=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate();
  root.innerHTML=`<div class="stack tc-editor">
   <div class="row"><div><h2>${e(month)} · ${t('My timesheet','Миний цагийн бүртгэл')}</h2>
   <small class="muted">${readOnly?t('View only','Зөвхөн харах'):t('Changes require approval.','Засварыг захирал батална.')}</small></div>
   <button data-cancel-edit>${t('Back','Буцах')}</button></div>
   <section class="panel stack">
    <div class="row"><label>${t('Total days at another branch','Өөр салбарт ажилласан нийт өдөр')}
     <input type="number" data-branch-total min="0" max="${last}" step="1" value="${sheet.otherBranchDays||dated()}" required ${readOnly?'disabled':''}></label>
     <small class="muted" data-dated></small></div>
    <div data-summary></div><div data-work-log></div>
    ${readOnly?'':`<button data-add-line>+ ${t('Add an entry','Бүртгэл нэмэх')}</button>
    ${withClient?`<small class="muted">${t('Add a separate entry for each client. Times on the same date must not overlap.','Харилцагч бүрийг тусдаа мөрөөр оруулна. Нэг өдрийн цагууд давхцахгүй байна.')}</small>`:''}`}
   </section>
   ${readOnly?'':`<section class="panel stack">
    <label>${t('What changed and why?','Юуг, яагаад зассан бэ?')}<textarea data-reason rows="3" maxlength="500" required></textarea></label>
    <button class="primary" data-compare>${t('Compare changes','Өөрчлөлт харьцуулах')}</button>
   </section>`}
   </div>`;
  const input=q(root,'[data-branch-total]'), log=q(root,'[data-work-log]');
  let dirty=false;
  function render(){
   input.min=dated();
   q(root,'[data-dated]').textContent=t('Days only. No local hours or meals.','Зөвхөн өдөр. Энд цаг, хоол тооцохгүй.')+
    (dated()?' '+t('Includes dated entries','Огноотой бүртгэл орсон')+' · '+dated():'');
   const totals=[new Set(rows.filter(x=>!x.otherBranch).map(r=>r.date)).size+Number(input.value), Number(input.value),
    ...['hours','overtime'].map(k=>rows.reduce((sum,r)=>sum+Math.round(100*r[k]),0)/100)];
   q(root,'[data-summary]').innerHTML=`<div class="tc-stats">${totals.map((v,i)=>`<div><small>${label[i]}</small><b>${num(v)}</b></div>`).join('')}</div>`;
   log.innerHTML=rows.map((r,i)=>`<div class="tc-entry"><time>${e(r.date)}</time><div>${describe(r,ctx)}</div>
    ${readOnly?'':`<button class="small" data-edit-row="${i}">${t('Edit','Засах')}</button>`}</div>`).join('');
  }
  function rowEditor(i){
   const r=rows[i]||{},type=r.otherBranch?'branch':r.clockIn?'clock':r.workFromHome?'home':'hours';
   const options=[['clock',t('Clock times','Ирсэн, явсан цаг')],['hours',label[2]],['home',t('Work from home','Гэрээс ажилласан')]];
   if(type==='branch')options.push(['branch',label[1]]);
   const field=(k,title,attr,v)=>`<label>${title}<input name="${k}" ${attr} value="${e(v??'')}" required></label>`;
   const attr='type="number" step="0.01" min="0" max="24"';
   const box=modal(rows[i]?t('Edit entry','Бүртгэл засах'):t('Add entry','Бүртгэл нэмэх'),`<form class="stack tc-day">
     ${field('date',t('Date','Огноо'),`type="date" min="${month}-01" max="${month}-${last}"`,r.date)}
     <label>${t('Work type','Ажлын төрөл')}<select name="mode">${options.map(([key,txt])=>`<option value="${key}" ${key===type?'selected':''}>${txt}</option>`).join('')}</select></label>
     <div class="grid2" data-type="clock">${field('clockIn',t('Clock in','Ирсэн цаг'),'type="time"',r.clockIn)}${field('clockOut',t('Clock out','Явсан цаг'),'type="time"',r.clockOut)}
      ${field('breakMinutes',t('Break in minutes','Завсарлага минутаар'),'type="number" min="0" max="1439" step="1"',r.breakMinutes??30)}</div>
     <div data-type="home hours">${field('hours',label[2],attr,r.hours??8)}</div>
     <div data-type="clock home hours">${field('overtime',label[3],attr,r.overtime||0)}</div>
     <label data-type="home" class="tc-meal"><input type="checkbox" name="meal" ${r.includeMeal===false?'':'checked'}>${t('Include meal','Хоол тооцох')}</label>
     ${withClient?`<label>${t('Client','Харилцагч')}<input name="client" maxlength="120" autocomplete="off" placeholder="${t('Optional','Заавал биш')}" value="${e(r.client||'')}"></label>`:''}
     <label>${t('Work details','Ажлын тайлбар')}<input name="note" maxlength="500" value="${e(r.note||'')}"></label>
     <div class="row">${rows[i]?`<button type="button" class="danger" data-delete-row>${t('Remove entry','Бүртгэл хасах')}</button>`:''}
     <button class="primary" type="submit">${t('Apply to request','Хүсэлтэд оруулах')}</button></div></form>`);
   const form=q(box,'form'),f=form.elements;
   function mode(){
    for(const group of form.querySelectorAll('[data-type]')){
     group.hidden=!group.dataset.type.split(' ').includes(f.mode.value);
     group.querySelectorAll('input').forEach(n=>n.disabled=group.hidden);
    }
   }
   function replace(next){
    const prior=dated();
    if(!next)rows.splice(i,1);else rows[i]=next;
    input.value=Math.max(dated(),Number(input.value)+dated()-prior);
    rows.sort((a,b)=>a.date.localeCompare(b.date));
    dirty=true;close();render();
   }
   f.mode.onchange=mode;mode();
   if(rows[i])q(box,'[data-delete-row]').onclick=()=>replace(null);
   form.onsubmit=event=>{
    event.preventDefault();
    const value={date:f.date.value,note:f.note.value,budgetId:r.budgetId||'',budgetTitle:r.budgetTitle||'',hours:0,overtime:0};
    const client=withClient?f.client.value.trim():r.client;
    if(client)value.client=client;
    if(f.mode.value==='branch')Object.assign(value,{otherBranch:true,branchName:r.branchName||'',includeMeal:false});
    else{
     value.overtime=+f.overtime.value;
     if(f.mode.value==='clock'){
      Object.assign(value,{clockIn:f.clockIn.value,clockOut:f.clockOut.value,breakMinutes:+f.breakMinutes.value});
      const minutes=(f.clockOut.valueAsNumber-f.clockIn.valueAsNumber)/60000-value.breakMinutes;
      value.hours=(Math.round(minutes*100/60)-Math.round(value.overtime*100))/100;
     }else value.hours=+f.hours.value;
     if(f.mode.value==='home')Object.assign(value,{workFromHome:true,includeMeal:f.meal.checked});
     if(value.hours<0||value.hours+value.overtime<=0||value.hours+value.overtime>24)return toast(t('Check hours, breaks and overtime.','Цаг, завсарлага, илүү цагаа шалгана уу.'));
    }
    replace(value);
   };
  }
  q(root,'[data-cancel-edit]').onclick=()=>{if(!dirty||confirm(t('Discard changes?','Засварыг орхих уу?')))cancel()};
  if(!readOnly){
   input.oninput=()=>{dirty=true;render()};
   q(root,'[data-reason]').oninput=()=>{dirty=true};
   q(root,'[data-add-line]').onclick=()=>rowEditor(rows.length);
   log.onclick=ev=>{const btn=ev.target.closest('[data-edit-row]');if(btn)rowEditor(+btn.dataset.editRow)};
   q(root,'[data-compare]').onclick=async ev=>{
    if(!input.reportValidity())return;
    const reason=q(root,'[data-reason]');
    if(!reason.value.trim()){reason.focus();return toast(t('Enter a reason for the change.','Засварын шалтгаанаа бичнэ үү.'))}
    const req={sheetId:sheet.id,rev:sheet.rev,otherBranchDays:Number(input.value),reason:reason.value.trim(),rows};
    const btn=ev.currentTarget;btn.disabled=true;
    try{
     const next=await call({...req,action:'time_requests.preview'});
     if(!btn.isConnected)return;
     const panel=modal(t('Compare changes','Өөрчлөлт харьцуулах'),`<div class="stack"><b>${e(month)}</b>
     <p>${e(req.reason)}</p>${compare(ctx,sheet,next)}
     <div class="row"><button data-return>${t('Back','Буцах')}</button><button class="primary" data-send-request>${t('Send request','Хүсэлт илгээх')}</button></div></div>`);
     q(panel,'[data-return]').onclick=close;
     q(panel,'[data-send-request]').onclick=async event=>{
      const send=event.currentTarget;send.disabled=true;
      try{
       await call({...req,rows:next.rows,action:'time_requests.submit'});
       dirty=false;close();await refresh();toast(t('Request sent for review.','Хүсэлтийг илгээлээ.'));
      }catch(err){toast(err.message)}finally{send.disabled=false}
     };
    }catch(err){toast(err.message)}finally{btn.disabled=false}
   };
  }
  render();
 };
})();
