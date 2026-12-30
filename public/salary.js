/* Salary views use the same whole-MNT policy as payroll. Calculator edits never save a record. */
(()=>{
 'use strict';
 const {withholding,rates}=CEO.payPolicy;
 function split(r){
  const secondPayment=r.secondPayment||0,secondDue=Math.min(secondPayment,r.net);
  return {secondPayment,secondDue,separateDue:r.net-secondDue};
 }
 function paymentLabels(t){
  return {
   fixed:t('Fixed second payment','Хоёр дахь тогтмол олголт'),
   second:t('Second payment','Хоёр дахь олголт'),
   separate:t('Separate balance','Тусад нь олгох үлдэгдэл'),
   total:t('Total due at month end','Сарын эцэст нийт олгох')
  };
 }
 function paymentLines({t,money},r){
  const {secondPayment,secondDue,separateDue}=split(r),label=paymentLabels(t);
  if(!secondPayment)return '';
  return `<div class="salary-split">
   <div><small>${label.second}</small><b data-second-due>${money(secondDue)}</b></div>
   <div><small>${label.separate}</small><b data-separate-due>${money(separateDue)}</b></div>
   ${secondDue<secondPayment?`<small class="salary-limit">${t('Planned','Төлөвлөсөн')} ${money(secondPayment)} · ${t('Limited to the remaining pay.','Олгох цалингийн үлдэгдлээр хязгаарлав.')}</small>`:''}
  </div>`;
 }
 function breakdown({t,money,num},r){
  const item=(key,value,flag='')=>`<div class="pay-line"><span>${key}</span><b ${flag}>${value}</b></div>`;
  const credit=r.taxCredit?'−'+money(r.taxCredit):money(0);
  const rate=r.taxableIncome>10000000?t('Progressive rates','Шаталсан хувь'):'10%';
  return `<div class="salary-tax-detail">
   ${item(t('Salary for tax','Татвар тооцох цалин'),money(r.assessmentBase))}
   ${r.insuranceBase!==r.assessmentBase?item(t('Employee insurance base','Ажилтны НДШ тооцох суурь'),money(r.insuranceBase)):''}
   ${item(t('Employee insurance · 11.5%','Ажилтны НДШ · 11.5%'),money(r.insurance))}
   ${item(t('Income after insurance','НДШ хассан орлого'),money(r.taxableIncome))}
   ${r.period.startsWith('2027')?item(t('Excluded income','Чөлөөлсөн орлого'),money(Math.min(792000,r.taxableIncome))):''}
   ${item(t('Income tax before credit','Хөнгөлөлтийн өмнөх ХХОАТ')+' · '+rate,money(r.taxBeforeCredit))}
   ${item(t('Tax credit','ХХОАТ-ын хөнгөлөлт'),credit)}
   ${item(t('Income tax after credit','Суутгах ХХОАТ'),money(r.tax))}
   <div class="pay-line pay-emph"><span>${t('Employee deductions','Ажилтны нийт суутгал')}</span><b data-tax-total>${money(r.tax+r.insurance)}</b></div>
   <div class="salary-employer">${item(t('Employer insurance','Ажил олгогчийн НДШ')+' · '+num(r.employerRateBps/100)+'%',money(r.employerInsurance),'data-employer-cost')}
    <small class="muted">${t('Paid separately by the employer.','Ажил олгогч тусад нь төлнө.')}</small>
   </div>
  </div>`;
 }
 // Only an explicit null selects the whole month. A missing employee must
 // never silently turn an individual payslip download into a team workbook.
 function excelName(period,entry,status='all'){
  const name=entry?Array.from(entry.name.replace(/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').trim()).slice(0,65).join(''):'';
  return 'Tsalin '+period.replace('-','.')+(name?' - '+name:'')+(status==='final'?' - Final':'')+'.xlsx';
 }
 async function downloadExcel(ctx,button,period,entry,status='all'){
  const {s,t,toast}=ctx;
  if(!s.user?.admin||s.manager||!s.payroll?.entries)return;
  if(entry!==null&&(!entry?.person||entry.period!==period))return toast(t('Select a payslip.','Цалингийн хуудас сонгоно уу.'));
  button.disabled=true;
  button.setAttribute('aria-busy','true');
  try{
   const params=new URLSearchParams({period,employee:entry===null?'':entry.person,status});
   const res=await fetch('/api/payroll.xlsx?'+params,{cache:'no-store'});
   if(!res.ok)throw Error((await res.json()).error);
   const bytes=await res.blob();
   ctx.save(excelName(period,entry,status),bytes,bytes.type);
  }catch(err){toast(err.message)}
  finally{button.disabled=false;button.removeAttribute('aria-busy')}
 }
 CEO.salary={split,paymentLabels,paymentLines,breakdown,excelName,downloadExcel};
 CEO.pages.salarytax=ctx=>{
  const {root,s,t,icon,esc:e,money,num,go,today}=ctx;
  if(!s.user?.admin||s.manager||!s.payroll?.entries)return;
  const q=selector=>root.querySelector(selector),labels=paymentLabels(t);
  const period=CEO.salaryMonth||today.slice(0,7);
  const example={gross:3000000,taxBase:2500000,advance:1250000,secondPayment:755255,other:0};
  const field=(name,title,id='',hint='')=>`<label>${title}<input ${id?'id="'+id+'"':''} name="${name}" ${CEO.mnt.attrs} min="0" required>${hint?`<small class="muted">${hint}</small>`:''}</label>`;
  const personLabel=t('Employee or example','Ажилтан эсвэл жишээ');
  const staff=s.hr.records.filter(r=>r.active&&!r.admin).sort((a,b)=>a.name.localeCompare(b.name));
  root.innerHTML=`<div class="pay-page stack salary-calc">
    <header class="row"><div><h2>${t('Tax & month-end pay','Татвар ба сарын эцсийн цалин')}</h2>
     <p class="muted">${t('Try an amount here. Changes only affect this preview.','Энд дүнг өөрчилж туршина. Тооцоог хадгалахгүй.')}</p></div>
     <div class="actions"><input id="salary-tax-month" type="month" aria-label="${t('Pay month','Цалингийн сар')}" value="${e(period)}">
      <button data-staff>${icon('people')}${t('Pay settings','Цалингийн тохиргоо')}</button></div>
    </header>
    <section class="panel salary-result" data-calc-result aria-live="polite"></section>
    <div class="salary-columns">
     <section class="panel stack salary-inputs">
      <div class="row"><h3>${t('Monthly amounts','Сарын дүн')} · ₮</h3><button class="ghost small" data-reset>${icon('refresh')}${t('Reset','Сэргээх')}</button></div>
      <label>${personLabel}<select name="employee"><option value="">${t('Example · full month','Жишээ · бүтэн сар')}</option>
       ${staff.map(p=>`<option value="${e(p.person)}">${e([p.name,p.code,p.company].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>
      <div class="grid2">${field('gross',t('Earned gross incl. meals','Хоол багтсан нийт цалин'))}
       ${field('taxBase',t('Salary for tax','Татвар тооцох цалин'),'salary-tax-base',t('0 uses gross pay','0 бол нийт цалингаас бодно'))}</div>
      <div class="grid2">${field('advance',t('Mid-month advance paid','Олгосон урьдчилгаа'))}${field('secondPayment',labels.fixed)}</div>
      <div class="grid2">${field('other',t('Other deductions','Бусад суутгал'))}
       <label>${t('Employer rate','Ажил олгогчийн хувь')}<select name="rate"></select></label></div>
      <div class="salary-source"><small data-source class="muted"></small><button class="small" data-slip hidden>${t('Review payslip','Цалингийн хуудас')} ${icon('arrow')}</button></div>
     </section>
     <section class="panel stack"><h3>${t('Tax & insurance','ХХОАТ, НДШ')}</h3><div data-calc-breakdown aria-live="polite"></div></section>
    </div>
   </div>`;
  const input=name=>q('[name="'+name+'"]'),month=q('#salary-tax-month'),area=q('[data-calc-breakdown]'),result=q('[data-calc-result]');
  function calculate(){
   const showError=message=>`<p class="bad" role="alert">${message}</p>`;
   area.innerHTML=''; result.innerHTML='';result.hidden=true;
   if(!rates(month.value).length){
    area.innerHTML=showError(t('Choose a month in 2026 or 2027 for automatic estimates.','Автомат тооцоонд 2026 эсвэл 2027 оны сар сонгоно уу.'));return;
   }
   if(Object.keys(example).some(k=>!input(k).checkValidity())){
    area.innerHTML=showError(t('Enter whole, non-negative amounts in ₮.','Дүнг бүхэл, сөрөг бус төгрөгөөр оруулна уу.'));return;
   }
   const r=Object.fromEntries(Object.keys(example).map(k=>[k,CEO.mnt.read(input(k))]));
   Object.assign(r,{taxMode:'auto',period:month.value,employerRateBps:Number(input('rate').value)});
   Object.assign(r,withholding(r,r.gross));
   area.innerHTML=breakdown(ctx,r);
   r.net=r.gross-r.employeeWithheld-r.advance-r.other;
   result.hidden=false;
   if(r.net<0){
    result.innerHTML=showError(t('The advance and deductions exceed earnings. Check the amounts.','Урьдчилгаа ба суутгал нь орлогоос хэтэрсэн байна. Дүнг шалгана уу.'));return;
   }
   result.innerHTML=`<div class="salary-total"><small>${labels.total}</small><strong data-month-end>${money(r.net)}</strong>
    <small>${money(r.gross)} − ${money(r.employeeWithheld)} − ${money(r.advance)}${r.other?' − '+money(r.other):''}</small></div>${paymentLines(ctx,r)}`;
  }
  function loadAmounts(){
   const p=staff.find(p=>p.person===input('employee').value);
   const slip=p&&s.payroll.entries.find(r=>r.period===month.value&&r.person===p.person);
   const paid=p&&(s.monthly?.items||[]).find(r=>r.salaryAdvance&&r.person===p.person&&r.period===month.value)?.paid;
   const values=slip||(p?{gross:p.mode==='monthly'?p.rate:0,taxBase:p.taxBase,advance:paid,secondPayment:p.secondPayment}:example);
   for(const name of Object.keys(example))CEO.mnt.set(input(name),values[name]||0);
   const rate=input('rate');
   rate.innerHTML=rates(month.value).map(b=>`<option value="${b}">${b/100}%</option>`).join('');
   if(slip&&rates(month.value).includes(slip.employerRateBps))rate.value=slip.employerRateBps;
   const source=!p?t('Example only. Use Payroll for actual hours and meal amounts.','Жишээ тооцоо. Цалин бодох хэсэгт ажилласан цаг, хоолны дүнг оруулна уу.'):
    slip?[t('From payslip','Цалингийн хуудас'),slip.workedDays!=null?num(slip.workedDays)+' '+t('days worked','ажилласан өдөр'):'',
      num(slip.hours)+(slip.scheduled?' / '+num(slip.scheduled):'')+' '+t('regular hours','энгийн цаг'),
      slip.overtime?num(slip.overtime)+' '+t('OT hours','илүү цаг'):'',t('Meals','Хоол')+' '+money(slip.meals||0)].filter(Boolean).join(' · ')+'.':
    t('No payslip this month. Check earned gross, including meals and extras.','Энэ сард цалин бодоогүй. Хоол, нэмэгдэл орсон нийт орлогыг шалгана уу.');
   q('[data-slip]').hidden=!slip;
   q('[data-slip]').onclick=slip?()=>go('payroll',slip.id):null;
   q('[data-source]').textContent=source+(p&&(slip?slip.taxMode!=='auto':!p.taxEnabled)?
    t(' This is a what-if estimate with automatic tax enabled.',' Энд татварыг автоматаар суутгахаар жишээлэн бодлоо.'):'');
   calculate();
  }
  q('[data-staff]').onclick=()=>go('salaryemployees',input('employee').value);
  q('[data-reset]').onclick=loadAmounts;
  input('employee').onchange=loadAmounts;
  month.onchange=()=>{
   if(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month.value))CEO.salaryMonth=month.value;
   else month.value=CEO.salaryMonth||period;
   loadAmounts();
  };
  q('.salary-inputs').oninput=ev=>{if(ev.target!==input('employee'))calculate()};
  input('rate').onchange=calculate;
  loadAmounts();
 };
})();
