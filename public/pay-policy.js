/* Standard monthly resident estimate, in whole MNT. payroll.py repeats it on
   the server when saving and never uses an advance to reduce taxable pay. */
(()=>{
 'use strict';
 const rates=period=>({'2026':[1250,1350,1450],'2027':[1240,1330,1430]})[period.slice(0,4)]||[];
 const portion=(amount,bps)=>Number((BigInt(amount)*BigInt(bps)+5000n)/10000n);
 function withholding(v,gross){
  if(v.taxMode==='none')return {insurance:0,tax:0,employeeWithheld:0};
  if(v.taxMode!=='auto')return {insurance:v.insurance,tax:v.tax,employeeWithheld:v.insurance+v.tax};
  const period=v.period,tiers=rates(period);
  if(!tiers.length||!tiers.includes(v.employerRateBps))throw Error('Check payroll year and insurance tier.');
  const old=period.startsWith('2026'),base=v.taxBase||gross;
  const insuranceBase=Math.min(base,old?7920000:10000000);
  const insurance=portion(insuranceBase,1150),income=base-insurance;
  const first=Math.max(0,Math.min(income,10000000)-(old?0:792000));
  const next=Math.max(0,Math.min(income,15000000)-10000000);
  const rest=Math.max(0,income-15000000);
  const before=Number((10n*BigInt(first)+15n*BigInt(next)+20n*BigInt(rest)+50n)/100n);
  const credit=old&&income<=3000000?Math.min(before,20000-Math.max(0,Math.ceil(income/500000)-1)*2000):0;
  return {assessmentBase:base,insuranceBase,insurance,taxableIncome:income,taxBeforeCredit:before,
   taxCredit:credit,tax:before-credit,employeeWithheld:insurance+before-credit,
   employerInsurance:portion(base,v.employerRateBps)};
 }
 // The previously launched local Live process accepts monetary amounts but
 // does not persist the new input fields. Keep only those inputs, scoped to
 // this local workspace, until the updated service handles the next save.
 const key=(s,kind,id)=>['oyudent-pay-v1',s.user.id,kind,id].join(':');
 const allowed=s=>s?.live&&s.personal&&s.user?.admin&&!s.manager;
 const whole=n=>Number.isSafeInteger(n)&&n>=0;
 function saved(s,body,res){
  if(!allowed(s)||!body||!['hr.save','payroll.save','payroll.delete'].includes(body.action))return;
  const hr=body.action==='hr.save';
  const k=key(s,hr?'hr':'pay',res.id||body.id);
  if(s.payroll.payRules||body.action==='payroll.delete'){
   try{localStorage.removeItem(k)}catch{}
   return;
  }
  const {taxEnabled,taxBase,mealRate,taxMode,mealMode,mealDays,employerRateBps,hoursPerDay,paidDays}=body;
  try{
   const data=hr?{rev:res.rev,taxEnabled,taxBase,mealRate}:{taxMode,taxBase,employerRateBps,mealMode,mealRate,mealDays,hoursPerDay,paidDays};
   localStorage.setItem(k,JSON.stringify(data));
  }catch{ return false }
 }
 function restore(s){
  if(!allowed(s))return;
  function read(kind,id){
   try{return JSON.parse(localStorage.getItem(key(s,kind,id)))}catch{return null}
  }
  for(const p of s.hr.records){
   if(p.taxEnabled!==undefined||p.mealRate!==undefined)continue;
   const h=read('hr',p.person);
   if(!h||h.rev!==p.rev)continue;
   if(typeof h.taxEnabled==='boolean'&&whole(h.taxBase))Object.assign(p,{taxEnabled:h.taxEnabled,taxBase:h.taxBase});
   if(whole(h.mealRate))p.mealRate=h.mealRate;
  }
  for(const r of s.payroll.entries){
   if(r.taxMode)continue;
   const w=read('pay',r.id);
   if(!w)continue;
   if(typeof w.hoursPerDay==='number'&&w.hoursPerDay>0&&w.hoursPerDay<=24&&
      Math.round(w.hoursPerDay*100)*r.workdays===Math.round(r.scheduled*100)){
    r.hoursPerDay=w.hoursPerDay;
    if(whole(w.paidDays)&&!r.timesheetId&&Math.round(w.hoursPerDay*100)*w.paidDays===Math.round(r.hours*100))r.paidDays=w.paidDays;
   }
   if(w.mealMode==='daily'&&whole(w.mealRate)&&whole(w.mealDays)&&w.mealDays<=31&&w.mealRate*w.mealDays===r.meals)
    Object.assign(r,{mealMode:'daily',mealRate:w.mealRate,mealDays:w.mealDays});
   if(w.taxMode==='auto'&&whole(w.taxBase)&&rates(r.period).includes(w.employerRateBps)){
    const inputs={period:r.period,taxMode:'auto',taxBase:w.taxBase,employerRateBps:w.employerRateBps};
    const info=withholding(inputs,r.gross);
    if(info.insurance===r.insurance&&info.tax===r.tax)Object.assign(r,inputs,info);
   }else if(w.taxMode==='none'&&!r.insurance&&!r.tax)r.taxMode='none';
  }
 }
 function notice(s,t){
  return allowed(s)&&!s.payroll.payRules?
    `<small class="muted">${t('This running version keeps new settings in this browser. Restart Live for database storage of new settings. Pay amounts still save locally.',
    'Шинэ тохиргоог одоогоор энэ хөтөч дээр хадгална. Тохиргоог санд хадгалахын тулд Live-г дахин эхлүүлнэ үү. Цалингийн дүн санд хадгалагдана.')}</small>`:'';
 }
 CEO.payPolicy={withholding,rates,saved,restore,notice};
})();

