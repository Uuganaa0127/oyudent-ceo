/* The offline worker copy can report expenses but cannot approve, void or close. */
(()=>{
'use strict';
CEO.pages.managerbudget=({s,id,root,t,esc:e,date,today,money,num,go,api,modal,close,icon,toast})=>{
 const status={pending:t('Pending','Хүлээгдэж буй'),approved:t('Approved','Баталсан'),closed:t('Closed','Хаасан'),rejected:t('Rejected','Татгалзсан')};
 const paid=b=>b.expenses.reduce((sum,x)=>x.void?sum:sum+x.amount,0);
 const lineCost=r=>{
   const scaled=(n,digits)=>{
     const [whole,fraction='']=String(n).split('.');
     return BigInt(whole+fraction.padEnd(digits,'0'));
   };
   const value=scaled(r.qty,2)*scaled(r.factor,2)*scaled(r.price,2)*scaled(r.fx,4);
   return Number((value+5000000000n)/10000000000n);
 };
 const total=b=>b.plan.lines.reduce((sum,x)=>sum+lineCost(x),0);
 const stat=(label,v)=>`<div class="kpi"><small>${label}</small><strong>${money(v)}</strong></div>`;
 const add=t('Log expense','Зардал бүртгэх'), spent=t('Spent','Зарцуулсан'), remaining=t('Remaining','Үлдэгдэл');
 const all=t('Budgets & spending','Төсөв, зарцуулалт'), requested=t('Requested','Хүссэн дүн');
 const q=x=>root.querySelector(x);
 const hideBadge=b=>`<span class="chip ${b.status==='approved'?'good':''}">${status[b.status]}</span>`;
 function index(){
   root.innerHTML=`<div class="stack bi">
   <div class="row"><h1>${all}</h1><button class="primary" data-create>${icon('plus')}${t('New budget','Шинэ төсөв')}</button></div>
   <div class="panel stack">
   <div class="row"><h2>${t('Department budgets','Хэлтсийн төсөв')}</h2>
   <label><select data-state aria-label="${t('Status','Төлөв')}"><option value="">${t('All statuses','Бүх төлөв')}</option>
   ${Object.entries(status).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label></div>
   <div class="bi-history" data-list></div>
   <small class="muted">${t('Open an approved budget to record expenses. The CEO reviews your export separately.','Зөвшөөрсөн төсөв дээр зардал бүртгэнэ. Захирал экспортолсон мэдээллийг тусад нь хянана.')}</small></div></div>`;
   q('[data-create]').onclick=()=>go('budgetimport');
   const filter=q('[data-state]');
   function show(){
     const list=s.requests.filter(b=>!filter.value||b.status===filter.value);
     q('[data-list]').innerHTML=list.map((b,i)=>`<button data-index="${i}"><span><b>${e(b.plan.title)}</b>
       <small>${e(b.plan.dept)} · ${date(b.plan.date)} · ${status[b.status]}</small></span><span><b>${money(total(b))}</b>
       <small>${spent} · ${money(paid(b))}</small></span>${icon('chevron')}</button>`).join('')||
       `<p class="muted">${t('No budgets match this view.','Энд төсөв алга.')}</p>`;
     root.querySelectorAll('[data-index]').forEach(btn=>btn.onclick=()=>details(list[+btn.dataset.index]));
   }
   filter.onchange=show;show();
 }
 function details(b){
   const p=b.plan;
   root.innerHTML=`<div class="stack bi"><div class="row"><button data-back>← ${all}</button>${hideBadge(b)}</div>
   <div class="row"><div><h1>${e(p.title)}</h1><small>${e(p.dept)} · ${date(p.date)}</small></div>
   ${b.status==='approved'?`<button class="primary" data-spend>${icon('plus')}${add}</button>`:''}</div>
   <div class="grid4">${stat(requested,total(b))}${stat(status.approved,b.approved)}${stat(spent,paid(b))}${stat(remaining,b.approved-paid(b))}</div>
   <div class="panel stack"><h2>${t('Planned costs','Төлөвлөсөн зардал')}</h2>
   <p>${e(p.purpose)}</p>${p.benefit?`<p class="muted">${e(p.benefit)}</p>`:''}
   ${p.kind!=='general'?`<p>${num(p.paid+p.free)} ${t('attendees','оролцогч')} · ${num(p.paid)} × ${money(p.fee)} = ${money(p.paid*p.fee)}</p>`:''}
   <div class="tablewrap"><table><tbody>${p.lines.map(l=>`<tr><td>${e(l.name)}</td><td>${num(l.qty)} × ${num(l.factor)} × ${num(l.price)} ${e(l.currency)}</td><td>${money(lineCost(l))}</td></tr>`).join('')}</tbody></table></div>
   ${b.decision?`<p class="hr-note">${e(b.decision)}</p>`:''}</div>
   <div class="panel stack"><h2>${t('Reported expenses','Бүртгэсэн зардал')}</h2>
   ${b.expenses.map(x=>`<div class="row"><div><b>${e(x.detail)}</b><small class="muted"> · ${date(x.date)} · ${e(x.payee)}</small></div>
     <div class="actions">${x.void?`<span class="chip">${t('Voided','Цуцалсан')}</span>`:''}
     <b>${money(x.amount)}</b>${x.receipt?`<a class="btn small" href="/api/receipt?id=${encodeURIComponent(x.id)}" target="_blank" rel="noopener">${t('Receipt','Баримт')}</a>`:''}</div></div>`).join('')||`<p class="muted">${t('No recorded spending.','Зардал бүртгээгүй.')}</p>`}</div></div>`;
   q('[data-back]').onclick=index;
   const spend=q('[data-spend]');if(spend)spend.onclick=()=>expense(b);
 }
 function expense(b){
   const box=modal(add,`<form class="stack">
     <div class="row"><b>${e(b.plan.title)}</b><span>${remaining} · ${money(b.approved-paid(b))}</span></div>
     <label>${t('Budget line','Зардлын мөр')}<select name="line">
       ${b.plan.lines.map((x,i)=>`<option value="${i}">${e(x.name)}</option>`).join('')}
       <option value="-1">${t('Unplanned','Төлөвлөөгүй')}</option></select></label>
     <div class="grid2"><label>${t('Payment date','Төлбөрийн өдөр')}<input type="date" name="date" value="${today}" required></label>
     <label>${t('Amount paid · MNT','Төлсөн дүн · ₮')}<input type="number" step="1" min="1" name="amount" required></label></div>
     <label>${t('Paid to','Төлбөр хүлээн авагч')}<input maxlength="240" name="payee" required></label>
     <label>${t('What did you buy?','Юу худалдаж авсан бэ?')}<textarea name="detail" maxlength="4000" required></textarea></label>
     <label>${t('Optional receipt','Баримт хавсаргах')} · JPG, PNG, PDF · 3 MB<input type="file" accept="image/jpeg,image/png,application/pdf"></label>
     <small>${t('Check this expense before saving. Your local copy cannot void it.','Хадгалахын өмнө шалгана уу. Менежер зардлыг цуцлах боломжгүй.')}</small>
     <small role="alert" class="bad"></small>
     <button class="primary">${t('Save for CEO review','Захиралд хянуулахаар хадгалах')}</button>
   </form>`);
   const form=box.querySelector('form'),button=box.querySelector('button'),err=box.querySelector('[role=alert]');
   const key=crypto.randomUUID();
   form.elements.amount.oninput=()=>err.textContent=+form.elements.amount.value>b.approved-paid(b)?t('This payment will exceed the approved amount.','Энэ төлбөр батлагдсан төсвөөс хэтэрнэ.'):'';
   form.onsubmit=async ev=>{
     ev.preventDefault();button.disabled=true;
     try{
       const data=Object.fromEntries(new FormData(form)),file=form.querySelector('input[type=file]').files[0];
       if(file){
         if(file.size>3*1024*1024)throw Error(t('Choose a receipt up to 3 MB.','3 МБ хүртэлх баримт сонгоно уу.'));
         data.receipt=await new Promise((resolve,reject)=>{
           const reader=new FileReader();
           reader.onload=()=>resolve(reader.result);
           reader.onerror=()=>reject(Error(t('Cannot read the receipt.','Баримт уншиж чадсангүй.')));
           reader.readAsDataURL(file);
         });
       }
       if(!box.isConnected)return;
       await api({action:'spend',id:b.id,expense:{...data,id:key,line:+data.line,amount:+data.amount}});
       close();go('budget',b.id);toast(t('Saved locally. Include it in your export.','Хадгалагдлаа. Экспортод оруулна уу.'));
     }catch(error){err.textContent=error.message;button.disabled=false}
   };
 }
 const target=s.requests.find(b=>b.id===id);
 if(target)details(target);else index();
};
})();
