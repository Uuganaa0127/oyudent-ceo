/* A saved schedule belongs to exactly one payroll month. Earlier browser plans
   are offered for confirmation. Do not copy them to a different month. */
(()=>{
 'use strict';
 const key=(s,period)=>['oyudent-workdays',s.user.id,period].join(':');
 const maxDays=period=>new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).getUTCDate();
 function get(s,period){
  const saved=s.payroll.schedules?.[period];
  if(saved)return saved;
  try{
   const old=JSON.parse(localStorage.getItem(key(s,period)));
   if(old&&Number.isInteger(old.workdays)&&old.workdays>0&&old.workdays<=maxDays(period)&&
      Number.isFinite(old.hoursPerDay)&&old.hoursPerDay>0&&old.hoursPerDay<=24)
    return {...old,rev:0};
  }catch{}
  return {workdays:0,hoursPerDay:8,rev:0};
 }
 function markup({s,t},period){
  const plan=get(s,period);
  return `<form class="panel stack pay-calendar" id="pay-calendar">
   <div class="row"><h2>${t('Monthly work schedule','Сарын ажлын хуваарь')} · ${period}</h2><b data-calendar-total></b></div>
   <div class="pay-plan-row">
    <label>${t('Working days this month','Сарын ажлын өдөр')}<input type="number" name="days" min="1" max="${maxDays(period)}" step="1" inputmode="numeric" value="${plan.workdays||''}" placeholder="22" required></label>
    <label>${t('Hours per day','Өдрийн ажлын цаг')}<input type="number" name="daily" min="0.01" max="24" step="0.01" value="${plan.hoursPerDay}" required></label>
    <button type="submit" class="primary">${t('Set for this month','Энэ сард тохируулах')}</button>
   </div>
   <small class="muted" data-calendar-hint role="status"></small>
  </form>`;
 }
 function bind(ctx,period,onChange=()=>{}){
  const {s,t,root,num,api,toast}=ctx;
  const form=root.querySelector('#pay-calendar'),note=form.querySelector('[data-calendar-hint]');
  const fields=form.elements;
  let plan=get(s,period),busy=false;
  function current(){
   return !busy&&plan.rev&&+fields.days.value===plan.workdays&&+fields.daily.value===plan.hoursPerDay?plan:null;
  }
  function paint(){
   const hours=fields.days.value*Math.round(fields.daily.value*100)/100;
   form.querySelector('[data-calendar-total]').textContent=hours&&form.checkValidity()?
    num(hours)+' '+t('scheduled hours','төлөвлөгөөт цаг'):'';
   note.textContent=current()?t('Saved for Attendance and Payroll. Existing payslips stay unchanged.','Ирц, цалинд хадгаллаа. Өмнөх цалин өөрчлөгдөхгүй.'):
    t('Enter and save each month separately before calculating pay from attendance.','Ирцээс цалин бодохын өмнө сар бүрийн ажлын өдрийг оруулж хадгална уу.');
  }
  form.oninput=()=>{paint();onChange(current())};
  form.onsubmit=async ev=>{
   ev.preventDefault();
   if(busy||!form.reportValidity())return;
   const workdays=+fields.days.value,hoursPerDay=+fields.daily.value;
   busy=true;form.inert=true;
   try{
    if(s.payroll.schedules){
     plan=await api({action:'payroll.schedule',period,workdays,hoursPerDay,rev:plan.rev});
     s.payroll.schedules[period]=plan;
     try{localStorage.removeItem(key(s,period))}catch{}
    }else{
     localStorage.setItem(key(s,period),JSON.stringify({workdays,hoursPerDay}));
     plan={workdays,hoursPerDay,rev:0};
    }
    busy=false;
    if(!form.isConnected)return;
    paint();
    if(!plan.rev)note.textContent=t('Saved in this browser. Restart Live to calculate attendance payroll.','Хөтөч дээр хадгаллаа. Ирцээс цалин бодохын тулд Live-г дахин эхлүүлнэ үү.');
    onChange(current());
   }catch(err){note.textContent=err.message;toast(err.message)}
   finally{busy=false;form.inert=false}
  };
  paint();
  return current;
 }
 CEO.paySchedule={get,markup,bind};
})();
