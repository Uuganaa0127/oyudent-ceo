(function () {
  'use strict';
  const additions=['meals','delivery','cleaning','training'];
  function newKey() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    return Array.from(bytes, (x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') +
      x.toString(16).padStart(2, '0')).join('');
  }

  // Mirror the server's hundredths-of-an-hour calculation and exact half-up MNT rounding.
  function portion(rate, hours, divisor) {
    return Number((2n * BigInt(rate) * BigInt(hours) + BigInt(divisor)) / (2n * BigInt(divisor)));
  }
  const cents = value => Math.round(value * 100);
  const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
  const cleanCell = value => typeof value === 'string' && /^\s*[=+\-@]/.test(value) ? "'" + value : value;

  CEO.pages.salaryreports = ctx=>CEO.pages.payroll({...ctx,salaryReports:true});
  window.CEO.pages.payroll = function (ctx) {
    const {s, root, t, esc, money, num, today, act, toast, csv, modal, close} = ctx;
    if (!s.user?.admin || !s.payroll?.entries) {
      root.textContent = t('Only the CEO can see payroll.', 'Цалингийн мэдээллийг зөвхөн захирал харна.');
      return;
    }
    const all = s.payroll.entries;
    const current = today.slice(0, 7);
    let month = CEO.salaryMonth || current;
    const {paymentLabels,paymentLines,breakdown,split,excelName,downloadExcel}=CEO.salary;
    const payments=paymentLabels(t);
    const viaEntry=all.find(r=>r.id===ctx.id);
    if(viaEntry)month=viaEntry.period;
    const profiles = new Map(s.hr.records.map(r=>[r.person,r]));
    const people = new Map(s.people.filter(p=>!s.personal||!p.admin||profiles.has(p.id)).map(p => [p.id, p]));
    for(const r of s.hr.records)if(r.active&&!r.account) people.set(r.person,{...r,id:r.person,manual:true});
    function employeeLabel(person, name, dept) {
      const profile=profiles.get(person);
      return [name,profile?.code,profile?.company,dept].filter(Boolean).join(' · ');
    }
    const sheets = s.timesheets.sheets.filter(r=>r.status==='approved');
    const viaSheet = sheets.find(r=>r.id===ctx.id);
    // Keep payment links specific to one employee and one calendar month.
    const advanceTasks = [...(s.monthly?.items||[]), ...(s.monthly?.upcoming||[])]
      .filter(task => task.salaryAdvance === true);
    const viaAdvance = advanceTasks.find(task => task.id === ctx.id);
    const advanceFor = (person, period) => advanceTasks.find(task =>
      task.person === person && task.period === period);
    if(viaSheet) month=viaSheet.period;
    if(viaAdvance) month=viaAdvance.period;
    if(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(ctx.id)) month=ctx.id;
    CEO.salaryMonth=month;
    for (const row of all) {
      if (row.manual && !people.has(row.person) && !profiles.has(row.person)) people.set(row.person,
        {id:row.person, name:row.name, dept:row.dept, manual:true});
    }
    const courses = s.requests.filter(b => ['approved', 'closed'].includes(b.status) &&
      ['course', 'event'].includes(b.plan.kind));
    const q = selector => root.querySelector(selector);
    const e = v => esc(String(v ?? ''));
    const option = (value, label, selected) =>
      `<option value="${e(value)}"${selected ? ' selected' : ''}>${e(label)}</option>`;
    const label = {
      person:t('Employee', 'Ажилтан'), dept:t('Department', 'Хэлтэс'),
      month:t('Pay month', 'Цалингийн сар'), mode:t('Pay basis', 'Цалингийн төрөл'),
      monthly:t('Monthly base salary', 'Сарын үндсэн цалин'), hourly:t('Hourly rate', 'Цагийн хөлс'),
      scheduled:t('Scheduled hours', 'Төлөвлөгөөт цаг'), hours:t('Paid regular hours', 'Цалинтай энгийн цаг'),
      overtime:t('Overtime hours', 'Илүү цаг'), overtimeRate:t('Pay per overtime hour', 'Илүү цагийн хөлс'),
      workdays:t('Working days this month','Сарын ажлын өдөр'),advance:t('Advance paid','Урьдчилгаа'),
      otherBranchDays:t('Other branch days · ₮0','Өөр салбарт ажилласан өдөр · ₮0'),
      hoursPerDay:t('Hours per day','Өдрийн ажлын цаг'),paidDays:t('Paid days worked','Цалинтай ажилласан өдөр'),
      taskAdvance:t('Mid-month advance paid','Олгосон урьдчилгаа цалин'),
      advancePlan:t('Mid-month advances','Урьдчилгаа цалин'),
      planned:t('Planned','Төлөвлөсөн'),paid:t('Paid','Олгосон'),
      balance:t('Month-end pay','Сарын эцэст олгох'),
      todo:t('Advances','Урьдчилгаа'),secondPayment:payments.fixed,secondDue:payments.second,separateDue:payments.separate,
      delivery:t('Delivery','Хүргэлт'), cleaning:t('Cleaning','Цэвэрлэгээ'),meals:t('Meals','Хоолны мөнгө'),
      training:t('Training allowance','Сургалтын нэмэгдэл'),company:t('Company','Компани'),
      mealDays:t('Meal days','Хоол тооцох өдөр'),mealRate:t('Meals per day','Өдрийн хоолны мөнгө'),
      mealMode:t('Meal allowance','Хоолны мөнгө'),daily:t('Per day worked','Ажилласан өдрөөр'),
      lump:t('Monthly amount','Сарын дүн'),taxMode:t('Tax & insurance','ХХОАТ, НДШ'),
      auto:t('Calculate automatically','Автоматаар тооцох'),manual:t('Manual amounts','Гараар оруулах'),
      none:t('No withholding','Суутгалгүй'),taxBase:t('Fixed monthly salary for tax','Татвар тооцох сарын тогтмол цалин'),
      assessmentBase:t('Salary used for tax','Татвар тооцсон цалин'),insuranceBase:t('Insurance base','НДШ тооцох суурь'),
      taxBeforeCredit:t('Tax before credit','Хөнгөлөхийн өмнөх ХХОАТ'),taxCredit:t('Tax credit','ХХОАТ-ын хөнгөлөлт'),
      taxableIncome:t('Taxable income','Татвар ногдох орлого'),employeeWithheld:t('Employee tax + insurance','Ажилтны ХХОАТ + НДШ'),
      employerRateBps:t('Employer rate','Ажил олгогчийн хувь'),employerInsurance:t('Employer contribution','Ажил олгогчийн НДШ'),
      regular:t('Regular pay', 'Үндсэн цалин'), overtimePay:t('Overtime pay', 'Илүү цагийн цалин'),
      bonus:t('Bonus', 'Урамшуулал'), tax:t('Income tax', 'ХХОАТ'), insurance:t('Employee insurance', 'Ажилтны даатгал'),
      other:t('Other deductions', 'Бусад суутгал'), notes:t('Notes', 'Тэмдэглэл'),
      gross:t('Gross pay', 'Нийт цалин'), deductions:t('Deductions', 'Нийт суутгал'),
      net:t('Net pay', 'Гарт олгох'), draft:t('Draft', 'Ноорог'), final:t('Locked', 'Баталсан'),
      status:t('Status', 'Төлөв'), back:t('Back to payroll', 'Цалингийн жагсаалт руу'),
      allocation:t('Course & event allocations', 'Сургалт, арга хэмжээнд хуваарилсан зардал')
    };
    const {rates,withholding}=CEO.payPolicy;
    const method=r=>label[r.taxMode||'manual'];
    const maxDays=()=>new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate();
    const monthPlan=()=>CEO.paySchedule.get(s,month);
    const mealText=r=>r.mealMode==='daily'?num(r.mealDays)+' × '+money(r.mealRate):label.lump;
    const employeeTotal=r=>r.tax+r.insurance;
    const allocationHint = t('Assign part of regular pay to approved courses or events. These private amounts are already included in payroll. They never post to shared budgets.',
      'Үндсэн цалингийн хэсгийг баталсан сургалт, арга хэмжээнд хуваарилна. Энэ дүн цалинд багтсан тул төсөвт дахин бичигдэхгүй. Зөвхөн захирал харна.');
    const badge = row => `<span class="chip ${row.status === 'final' ? 'good' : ''}">${label[row.status]}</span>`;
    const card = (key, amount, hint) => `<div class="kpi"><small>${label[key]}</small>
      <strong>${money(amount)}</strong>${hint ? `<small>${hint}</small>` : ''}</div>`;
    const headings = keys => `<thead><tr>${keys.map(k => `<th>${label[k] || k}</th>`).join('')}</tr></thead>`;
    const paymentCells = r => ['gross','deductions','net'].map(k =>
      `<td class="pay-value">${k === 'net' ? `<b>${money(r[k])}</b>` : money(r[k])}</td>`).join('');
    const totals = rows => ({gross:sum(rows,'gross'), deductions:sum(rows,'deductions'), net:sum(rows,'net')});
    const back = () => `<button type="button" class="ghost small" data-pay-back>← ${label.back}</button>`;
    const taskLink = task => `<button type="button" class="small" data-pay-task="${e(task?.id||month)}">${ctx.icon('monthly')}${label.todo}</button>`;
    function advanceDetail(task) {
      const paid = task.paid || 0;
      const status = paid ? t('The paid amount is deducted once. To correct it, edit the payment in Advances.',
        'Олгосон дүнг нэг удаа суутгана. Засах бол Урьдчилгаа хэсгээс төлөлтөө өөрчилнө үү.') :
        t('No payment recorded. The planned amount will be deducted only after you record payment in Advances.',
          'Төлөлт бүртгээгүй. Урьдчилгаа хэсэгт төлөлт бүртгэсний дараа олгосон дүнг суутгана.');
      return `<div class="pay-advance">
        <div class="row"><b>${label.advancePlan}</b>${taskLink(task)}</div>
        <div class="grid2">${line(label.planned,money(task.cost))}${line(label.paid,money(paid))}</div>
        <small>${task.paidDate ? label.paid+' · '+ctx.date(task.paidDate) : t('Due','Төлөх өдөр')+' · '+ctx.date(task.due)} · ${status}</small>
      </div>`;
    }
    function surface(html) {
      root.innerHTML = `<div class="stack pay-page">${html}</div>`;
      q('[data-pay-back]')?.addEventListener('click', register);
      q('.pay-page').addEventListener('click', event => {
        const button = event.target.closest('[data-pay-task]');
        if (!button) return;
        if (q('#pay-form')?.dataset.changed && !confirm(t(
          'Leave this page and discard unsaved pay changes?',
          'Хадгалаагүй өөрчлөлтөө орхиод урьдчилгаа руу шилжих үү?'))) return;
        ctx.go('salaryadvances',button.dataset.payTask);
      });
    }

    function exportMonth(rows) {
      const keys = ['month','person','dept','status','mode',t('Rate (MNT)','Тариф (₮)'), 'scheduled','hours',
        'overtime','overtimeRate','regular','overtimePay','bonus',...additions,'gross','tax','insurance','advance','other',
        'deductions','net','allocation','notes','company','workdays',t('Employee ID','Ажилтны дугаар'),t('Advance source','Урьдчилгааны эх үүсвэр'),
        'mealMode','mealDays','mealRate','taxMode','assessmentBase','insuranceBase','taxableIncome','taxBeforeCredit','taxCredit','employeeWithheld',
        label.employerRateBps+' (%)','employerInsurance','hoursPerDay','paidDays',t('Days worked','Ажилласан өдөр'),t('Other branch days','Өөр салбарт ажилласан өдөр'),'secondPayment','secondDue','separateDue'];
      const data = rows.map(r => [r.period,r.name,r.dept,label[r.status],label[r.mode],r.rate,
        r.scheduled || '',r.hours,r.overtime,r.overtimeRate,r.regular,r.overtimePay,r.bonus,...additions.map(k=>r[k]||0),r.gross,
        r.tax,r.insurance,r.advance||0,r.other,r.deductions,r.net,
        r.allocations.map(a => `${a.title} · ${a.hours} h · ${a.cost} MNT`).join(' / '),r.notes,r.company||'',r.workdays||'',r.person,
        r.taskAdvance ? label.todo : r.advance ? t('Manual','Гараар') : '',
        r.mealMode==='daily'?label.daily:label.lump,r.mealDays??'',r.mealRate??'',method(r),r.assessmentBase??'',
        r.insuranceBase??'',r.taxableIncome??'',r.taxBeforeCredit??'',r.taxCredit??'',employeeTotal(r),
        r.employerRateBps?r.employerRateBps/100:'',r.employerInsurance??'',r.hoursPerDay??'',r.paidDays??'',r.workedDays??'',r.otherBranchDays??'',
        r.secondPayment||0,split(r).secondDue,split(r).separateDue].map(cleanCell));
      csv(`Oyudent-payroll-${month}.csv`, [keys.map(k => label[k] || k), ...data]);
    }
    function excelDialog(rows) {
      const box=modal(t('Monthly salary workbook','Сарын цалингийн Excel файл'),`<form class="stack">
        <p>${t('Each payslip has space for signatures. With two or more employees, select a name in the monthly summary to open their payslip.',
        'Цалингийн хуудас бүр гарын үсэг зурах хэсэгтэй. Хоёр ба түүнээс олон ажилтны цалинг татсан бол сарын нэгтгэл дэх нэр дээр дарж тухайн ажилтны хуудсыг нээнэ.')}</p>
        <label>${label.person}<select name="employee">
         ${option('',t('All employees','Бүх ажилтан'),true)}
         ${rows.map(r=>option(r.person,[r.name,r.company,r.dept,r.code].filter(Boolean).join(' · '),false)).join('')}
        </select></label>
        <label>${label.status}<select name="status">${option('all',t('All entries, including drafts','Ноорог болон баталсан цалин'),true)}
        ${option('final',t('Locked only','Зөвхөн баталсан'),false)}</select></label>
        <div class="pay-emph" data-balance></div>
        <div class="row"><small data-excel-name></small>
        <button class="primary" type="submit">${ctx.icon('download')}${t('Download Excel','Excel татах')}</button></div>
      </form>`);
      const form=box.querySelector('form'),btn=form.querySelector('[type=submit]');
      const filters=()=>Object.fromEntries(new FormData(form));
      const update=()=>{
        const {employee,status}=filters();
        const shown=rows.filter(r=>(!employee||r.person===employee)&&(status==='all'||r.status===status));
        btn.disabled=!shown.length;
        form.querySelector('[data-excel-name]').textContent=shown.length?excelName(month,employee?shown[0]:null,status):'';
        form.querySelector('[data-balance]').textContent=shown.length
          ? t(`${shown.length} ${shown.length===1?'payslip':'payslips'} · Net pay ${money(sum(shown,'net'))}`,`${shown.length} ажилтан · Гарт олгох ${money(sum(shown,'net'))}`)
          : t('No matching entries.','Тохирох цалин алга.');
      };
      form.onchange=update;update();
      form.onsubmit=async event=>{
        event.preventDefault();
        const {employee,status}=filters();
        await downloadExcel(ctx,btn,month,employee?rows.find(r=>r.person===employee):null,status);
        update();
      };
    }
    function exportButtons(rows){
      const off=rows.length?'':' disabled',options=t('Excel options','Excel тохиргоо');
      return `<div class="pay-excel-group">
        <button id="pay-excel-month"${off} title="${t('All payslips, including drafts','Ноорог болон баталсан бүх цалин')} · ${month}">${ctx.icon('download')}${t('Monthly Excel','Сарын Excel')}</button>
        <button id="pay-excel"${off} aria-label="${options}" title="${options}" aria-haspopup="dialog">${ctx.icon('chevron')}</button>
       </div><button id="pay-export"${off}>${t('Export CSV','CSV татах')}</button>`;
    }
    function individualExcel(r){
      const title=t('Excel payslip','Цалингийн хуудас Excel')+' · '+e(r.name)+' · '+e(r.period);
      return `<div class="pay-person-actions">${badge(r)}<button type="button" class="small ghost" data-excel-entry="${e(r.id)}" title="${title}" aria-label="${title}">${ctx.icon('download')}Excel</button></div>`;
    }
    function bindExports(rows){
      q('#pay-excel-month').onclick=ev=>downloadExcel(ctx,ev.currentTarget,month,null);
      q('#pay-excel').onclick=()=>excelDialog(rows);
      q('#pay-export').onclick=()=>exportMonth(rows);
      for(const button of root.querySelectorAll('[data-excel-entry]')){
        button.onclick=()=>downloadExcel(ctx,button,month,rows.find(r=>r.id===button.dataset.excelEntry));
      }
    }
    function report(rows){
      const drafts=rows.filter(r=>r.status==='draft');
      const amount=key=>rows.reduce((n,r)=>n+(r[key]||0),0);
      const fixed=rows.reduce((n,r)=>n+split(r).secondDue,0);
      const extras=amount('overtimePay')+amount('bonus')+amount('delivery')+amount('training')+amount('cleaning');
      const paidByEmployer=amount('employerInsurance');
      const anySplit=rows.some(r=>r.secondPayment);
      const payDetails=rows.map(r=>{
        const {secondDue,separateDue}=split(r);
        return `<tr><td><button class="ghost small" data-open-pay="${e(r.id)}">${e(r.name)} ${ctx.icon('arrow')}</button>
         <small>${e([r.company,r.code,r.dept].filter(Boolean).join(' · '))}</small>${individualExcel(r)}</td>
         <td class="pay-value">${num(r.hours)}${r.overtime?' + '+num(r.overtime)+' '+t('OT','илүү'):''}
          <small>${r.workedDays!=null?r.workedDays+' '+t('days worked','ажилласан өдөр'):r.paidDays!=null?r.paidDays+' '+label.paidDays:''}</small></td>
         <td class="pay-value">${money(r.gross)}<small>${label.meals} ${money(r.meals||0)}</small></td>
         <td class="pay-value">${money(employeeTotal(r))}<small>${r.taxMode==='auto'?label.assessmentBase+' '+money(r.assessmentBase):method(r)}</small></td>
         <td class="pay-value">${money(r.advance||0)}${r.other?`<small>${label.other} ${money(r.other)}</small>`:''}</td>
         ${anySplit?`<td class="pay-value">${money(secondDue)}${secondDue<r.secondPayment?`<small>${label.planned} ${money(r.secondPayment)}</small>`:''}</td>
         <td class="pay-value">${money(separateDue)}</td>`:''}
         <td class="pay-value"><b>${money(r.net)}</b></td></tr>`;
      }).join('');
      surface(`<div class="stack" data-salary-reports>
       <header class="row"><div><h2>${t('Monthly salary report','Сарын цалингийн тайлан')}</h2>
        <p class="muted">${label.draft} · ${drafts.length} &nbsp; ${label.final} · ${rows.length-drafts.length}</p></div>
        <div class="actions"><label>${label.month}<input id="pay-month" type="month" min="1000-01" max="9999-12" value="${month}"></label>${exportButtons(rows)}</div>
       </header>
       ${rows.length?`<div class="grid3">
        ${card('gross',amount('gross'),t('All entries, including drafts','Ноорог болон баталсан цалин'))}
        ${card('employeeWithheld',amount('tax')+amount('insurance'),label.tax+' + '+label.insurance)}
        ${card('balance',amount('net'),label.final+' · '+money(amount('net')-sum(drafts,'net')))}</div>
        <div class="grid2">
         <section class="panel"><h3>${t('Earnings & contributions','Орлого ба шимтгэл')}</h3>
          ${line('regular',money(amount('regular')))}${line('meals',money(amount('meals')))}
          ${line(t('Overtime, bonuses & allowances','Илүү цаг, урамшуулал, нэмэгдэл'),money(extras))}
          ${line('gross',money(amount('gross')),true)}
          <div class="salary-employer">${line('employerInsurance',money(paidByEmployer))}
           <small class="muted">${t('Separate employer cost for automatic entries.','Автоматаар бодсон цалингийн ажил олгогчийн зардал.')}</small></div>
         </section>
         <section class="panel"><h3>${t('Deductions & payments','Суутгал ба олголт')}</h3>
          ${line('insurance',money(amount('insurance')))}${line(t('Income tax after credit','Суутгах ХХОАТ'),money(amount('tax')))}
          ${line('advance',money(amount('advance')))}${line('other',money(amount('other')))}
          ${line('balance',money(amount('net')),true)}
          ${anySplit?paymentLines(ctx,{net:amount('net'),secondPayment:fixed||0}):''}
         </section></div>
        <section class="panel stack"><div class="row"><h3>${t('Employee payments','Ажилтны олголт')}</h3>
         <small class="muted">${t('Select an employee to review the payslip.','Ажилтны нэр дээр дарж цалингийн хуудсыг харна.')}</small></div>
         <div class="tablewrap"><table class="pay-register">
          ${headings(['person','hours','gross','employeeWithheld','advance',...(anySplit?['secondDue','separateDue']:[]),'balance'])}
          <tbody>${payDetails}</tbody></table></div>
         ${anySplit?`<small class="muted">${t('For one payment, the entire amount appears in the separate balance.','Нэг удаа олгох цалинг тусад нь олгох үлдэгдэлд бүтнээр харуулна.')}</small>`:''}
        </section>`:
        `<section class="panel pay-empty"><h3>${t('No saved payslips this month','Энэ сарын цалингийн хуудас алга')}</h3>
        <p>${t('Choose another month or prepare the first payroll draft.','Өөр сар сонгох эсвэл цалингийн ноорог үүсгэнэ үү.')}</p>
        <button class="primary" data-start-pay>${t('Open payroll','Цалин бодох')} ${ctx.icon('arrow')}</button></section>`}
       </div>`);
      bindExports(rows);
      q('#pay-month').onchange=ev=>{
        if(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(ev.target.value))month=ev.target.value;
        register();
      };
      q('[data-start-pay]')?.addEventListener('click',()=>ctx.go('payroll',month));
      for(const b of root.querySelectorAll('[data-open-pay]'))b.onclick=()=>ctx.go('payroll',b.dataset.openPay);
    }
    function register() {
      CEO.salaryMonth=month;
      const rows = all.filter(r => r.period === month).sort((a,b) =>
        a.dept.localeCompare(b.dept) || a.name.localeCompare(b.name));
      if(ctx.salaryReports)return report(rows);
      const advances = advanceTasks.filter(task=>task.period===month);
      const drafts = rows.filter(r => r.status === 'draft');
      const departments = [...new Set(rows.map(r => r.dept))];
      const groups = new Map();
      for (const r of rows) for (const a of r.allocations) {
        if (!groups.has(a.budgetId)) groups.set(a.budgetId, {title:a.title,hours:0,cost:0,names:[]});
        const group = groups.get(a.budgetId);
        group.hours += cents(a.hours);
        group.cost += a.cost;
        group.names.push(r.name);
      }
      const periods = [...new Set([month, current, ...all.map(r => r.period)])].sort().reverse();
      const waiting = sheets.filter(r=>r.period===month && people.has(r.person) && !rows.some(p=>p.person===r.person && (p.timesheetId||p.status==='final')));
      const lockedNet = sum(rows,'net') - sum(drafts,'net');
      surface(`<div class="row">
        <div class="actions"><label>${label.month}<input id="pay-month" type="month" min="1000-01" max="9999-12" value="${month}"></label>
        ${periods.length > 1 ? `<label>${t('Saved months','Бүртгэлтэй сар')}<select id="pay-quick">${periods.map(m =>
          option(m,m,m === month)).join('')}</select></label>` : ''}</div>
        <div class="actions"><button id="pay-add-employee">+ ${t('Add employee','Ажилтан нэмэх')}</button>${exportButtons(rows)}
        <button id="pay-new">+ ${t('Add pay entry','Цалин тооцох')}</button>
        <button class="primary" id="pay-attendance">${ctx.icon('budgetimport')}${t('Import attendance','Ирц оруулах')}</button></div>
      </div>
      ${CEO.paySchedule.markup(ctx,month)}
      <div class="grid3">${card('gross',sum(rows,'gross'), t(`${rows.length} ${rows.length===1?"employee":"employees"} including drafts`, `Нийт ${rows.length} ажилтан, ноорог орсон`))}
      ${card('deductions',sum(rows,'deductions'),t('All employee deductions','Ажилтнуудын суутгал'))}
      ${card('net',sum(rows,'net'),`${label.final} · ${money(lockedNet)}`)}</div>
      ${rows.length?`<section class="panel pay-breakdown">
        <div class="row"><h2>${t('Meals & withholding','Хоолны мөнгө, суутгал')}</h2><small class="muted">${t('Includes drafts','Ноорог орсон')}</small></div>
        <div class="grid2"><div>${line('meals',money(rows.reduce((n,r)=>n+(r.meals||0),0)))}
        ${line('employerInsurance',money(rows.reduce((n,r)=>n+(r.employerInsurance||0),0)))}
        <small class="muted">${t('Employer estimates cover automatic entries only.','Ажил олгогчийн НДШ-д зөвхөн автомат тооцоо багтсан.')}</small></div>
        <div>${line('insurance',money(sum(rows,'insurance')))}${line('tax',money(sum(rows,'tax')))}
        ${line('employeeWithheld',money(sum(rows,'tax')+sum(rows,'insurance')),true)}</div></div></section>`:''}
      <section class="panel row">
        <div><h2>${label.advancePlan}</h2>
        ${advances.length ? `<div class="actions">${label.planned} · ${money(sum(advances,'cost'))} <b>${label.paid} · ${money(sum(advances,'paid'))}</b></div>` : ''}
        <small class="muted">${t('Set a fixed amount and payday in Advances. Record the amount paid to deduct it once.',
        'Урьдчилгаа хэсэгт тогтмол дүн, олгох өдрийг тохируулна. Олгосон дүнг бүртгэхэд цалингаас нэг удаа суутгана.')}</small></div>
        ${taskLink()}
      </section>
      ${waiting.length?`<section class="panel stack"><h2>${t('Approved hours ready for payroll','Цалинд оруулах баталсан цаг')}</h2>
        ${waiting.map(r=>`<div class="row"><div><b>${e(employeeLabel(r.person,r.name,r.dept))}</b> · ${num(r.hours)} ${t('regular','энгийн')} + ${num(r.overtime)} ${t('OT','илүү цаг')}</div>
        <button class="small" data-sheet-pay="${e(r.id)}">${t('Use hours','Цаг ашиглах')}</button></div>`).join('')}</section>`:''}
      <section class="panel stack">
        <div class="row"><h2>${t('Pay register','Цалингийн бүртгэл')}</h2>
        <div class="actions"><span class="chip">${label.draft} · ${drafts.length}</span>
        <span class="chip good">${label.final} · ${rows.length - drafts.length}</span></div></div>
        ${rows.length ? `<div class="tablewrap"><table class="pay-register">
          ${headings(['person', t('Base salary / rate','Үндсэн цалин / тариф'),'gross','assessmentBase','tax','advance','balance',''])}
          <tbody>${rows.map(r => {
            const task=advanceFor(r.person,r.period);
            return `<tr>
            <td><b>${e(r.name)}</b><small>${e([r.code,r.company,r.dept].filter(Boolean).join(" · "))}</small>${individualExcel(r)}</td>
            <td class="pay-value">${money(r.rate)}${r.mode==='hourly'?t(' / h',' / ц'):''}
             <small>${num(r.hours)}${r.scheduled?' / '+num(r.scheduled):''} ${t('h','ц')}${r.overtime ? ' + '+num(r.overtime)+' '+t('OT','илүү') : ''}</small>
             ${r.otherBranchDays?`<small>${t('Worked','Ажилласан')} ${num(r.workedDays)} · ${t('Other branch','Өөр салбар')} ${num(r.otherBranchDays)} · ₮0</small>`:''}</td>
            <td class="pay-value">${money(r.gross)}<small>${label.meals} ${money(r.meals||0)}</small></td>
            <td class="pay-value">${r.taxMode==='auto'?money(r.assessmentBase):'—'}
             <small>${r.taxMode==='auto'?(r.taxBase?t('Fixed','Тогтмол'):label.gross):method(r)}</small></td>
            <td class="pay-value">${money(r.tax)}<small>${t('Insurance','НДШ')} ${money(r.insurance)}</small></td>
            <td class="pay-value">${money(r.advance||0)}${task?`<small>${label.planned} ${money(task.cost)}</small>`:''}</td>
            <td class="pay-value"><b>${money(r.net)}</b>${r.secondPayment?
              `<small>${payments.second} ${money(split(r).secondDue)}</small><small>${payments.separate} ${money(split(r).separateDue)}</small>`:
              `<small>${label.deductions} ${money(r.deductions)}</small>`}</td>
            <td><button type="button" class="small" data-open-pay="${e(r.id)}">${r.status === 'draft' ?
            t('Review','Хянах') : t('Payslip','Цалингийн хуудас')}</button></td></tr>`}).join('')}</tbody>
        </table></div>` : `<div class="pay-empty">
          <b>${t('No pay entries for this month','Энэ сард бүртгэсэн цалин алга')}</b>
          <p>${t('Set this month’s workdays, then import attendance to calculate pay for the team.','Энэ сарын ажлын өдрөө тохируулаад ирцийн файлаа оруулж, ажилтнуудын цалинг тооцоолно уу.')}</p></div>`}
        <small class="muted">${t('CEO only. Totals, Monthly Excel and CSV include drafts. Locking a payslip records approval and does not send payment.',
          'Зөвхөн захирал харна. Нийт дүн, сарын Excel болон CSV-д ноорог орно. Цалинг батлахад мөнгө шилжүүлэхгүй.')}</small>
      </section>
      ${rows.length ? `<section class="panel stack"><h2>${t('By department','Хэлтсээр')}</h2>
        <div class="tablewrap"><table>${headings(['dept',t('People','Ажилтан'),'gross','deductions','net'])}
        <tbody>${departments.map(dept => {
          const subset = rows.filter(r => r.dept === dept);
          return `<tr><td>${e(dept)}</td><td>${subset.length}</td>${paymentCells(totals(subset))}</tr>`;
        }).join('')}</tbody></table></div></section>` : ''}
      ${groups.size ? `<section class="panel stack"><h2>${label.allocation}</h2>
        <div class="tablewrap"><table>${headings([t('Course or event','Сургалт, арга хэмжээ'),'person','hours',t('Included in pay','Цалинд багтсан дүн')])}
        <tbody>${[...groups.values()].map(a => `<tr><td>${e(a.title)}</td><td>${e(a.names.join(', '))}</td>
          <td>${num(a.hours / 100)}</td><td class="pay-value">${money(a.cost)}</td></tr>`).join('')}</tbody></table></div>
        <small class="muted">${allocationHint}</small></section>` : ''}`);
      function chooseMonth(event) {
        if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(event.target.value)) {
          month = event.target.value;
          register();
        }
      }
      q('#pay-month').onchange = chooseMonth;
      CEO.paySchedule.bind(ctx,month);
      q('#pay-quick')?.addEventListener('change', chooseMonth);
      q('#pay-add-employee').onclick = () => CEO.pages.hr({...ctx,inlineDept:ctx.s.user.dept,payMonth:month});
      q('#pay-attendance').onclick = () => ctx.go('attendance',month);
      bindExports(rows);
      for(const button of root.querySelectorAll('[data-sheet-pay]'))button.onclick=()=>useSheet(waiting.find(r=>r.id===button.dataset.sheetPay));
      q('#pay-new').onclick = () => editor();
      for (const button of root.querySelectorAll('[data-open-pay]')) {
        button.onclick = () => slip(rows.find(r => r.id === button.dataset.openPay));
      }
    }

    function line(key, value, prominent = false) {
      return `<div class="pay-line${prominent ? ' pay-emph' : ''}"><span>${label[key] || key}</span><b>${value}</b></div>`;
    }
    function deductionDetail(r) {
      return `<div class="pay-breakdown"><div class="row"><h3>${label.taxMode}</h3><span class="chip">${method(r)}</span></div>
        ${r.taxMode==='auto'?breakdown(ctx,r):
         line('insurance',money(r.insurance))+line('tax',money(r.tax))+line('employeeWithheld',money(employeeTotal(r)),true)}</div>`;
    }
    function slip(r) {
      const draft = r.status === 'draft';
      const task = advanceFor(r.person,r.period);
      surface(`<div class="row">${back()}<div class="actions">
        ${draft ? `<button id="pay-delete" class="danger">${t('Delete draft','Ноорог устгах')}</button>
          <button id="pay-edit">${t('Edit','Засах')}</button>` : ''}
        <button id="slip-excel">${ctx.icon('download')}${t('Excel payslip','Цалин Excel')}</button><button id="pay-print">${t('Print / Save PDF','Хэвлэх / PDF хадгалах')}</button>
        ${draft ? `<button id="pay-lock" class="primary">${t('Approve & lock','Баталж түгжих')}</button>` : ''}</div></div>
        <article class="panel stack pay-slip">
          <div class="row"><div><small class="muted">${e(r.company||'Oyudent')} · ${t('Confidential payslip','Цалингийн хуудас · Нууц')}</small>
          <h2>${e(r.name)}</h2>${e(r.dept)} · ${e(r.period)}</div>${badge(r)}</div>
          <div class="grid2"><div>${line(r.mode,money(r.rate))}
            ${r.mode === 'monthly' ? line('scheduled',r.hoursPerDay?num(r.workdays)+' × '+num(r.hoursPerDay)+' = '+num(r.scheduled):num(r.scheduled)) : ''}
            ${r.paidDays!=null?line('paidDays',num(r.paidDays)):''}
            ${r.workedDays!=null?line(t('Days worked','Ажилласан өдөр'),num(r.workedDays)):''}
            ${r.otherBranchDays?line(t('Other branch · ₮0','Өөр салбар · ₮0'),num(r.otherBranchDays)):''}
            ${line('hours',num(r.hours))}${line('overtime',num(r.overtime))}${line('overtimeRate',money(r.overtimeRate))}</div>
          <div>${line('regular',money(r.regular))}${line('overtimePay',money(r.overtimePay))}${line('bonus',money(r.bonus))}${additions.filter(k=>r[k]).map(k=>line(k,money(r[k]))).join('')}
          ${line('gross',money(r.gross),true)}</div></div>
          ${r.mealMode==='daily'?line(label.meals+' · '+mealText(r),money(r.meals)):''}
          ${deductionDetail(r)}
          <div>${['advance','other','deductions'].map(k =>
            line(k==='advance'&&r.taskAdvance?'taskAdvance':k,money(r[k]||0))).join('')}${line(r.taskAdvance?'balance':'net',money(r.net),true)}${paymentLines(ctx,r)}</div>
          ${task ? `<div class="row"><small>${label.todo} · ${label.planned} ${money(task.cost)} · ${label.paid} ${money(r.taskAdvance||0)}${task.paidDate?' · '+ctx.date(task.paidDate):''}</small>${taskLink(task)}</div>` : ''}
          ${r.allocations.length ? `<div><h3>${label.allocation}</h3>
            ${r.allocations.map(a => line(e(a.title),`${num(a.hours)} ${t('h','ц')} · ${money(a.cost)}`)).join('')}
            <small class="muted">${allocationHint}</small></div>` : ''}
          ${r.timesheetId?`<small class="good">${t('Approved timesheet','Баталсан цаг')} · ${e(r.timesheetId.slice(0,8))} · v${r.timesheetRev}</small>`:''}
          ${r.notes ? `<div><b>${label.notes}</b><div class="pay-note">${e(r.notes)}</div></div>` : ''}
          <small class="muted">${label.status} · ${label[r.status]} · ${ctx.date(r.updatedAt)} · ${e(r.id.slice(0,8))}</small>
        </article>`);
      q('#slip-excel').onclick=event=>downloadExcel(ctx,event.currentTarget,r.period,r);
      q('#pay-print').onclick = () => {
        const printable = q('.pay-slip').cloneNode(true);
        printable.id = 'pay-print-only';
        document.body.append(printable);
        document.body.classList.add('pay-printing');
        try { window.print(); } finally {
          printable.remove();
          document.body.classList.remove('pay-printing');
        }
      };
      if (!draft) return;
      q('#pay-edit').onclick = () => editor(r);
      function confirmAction(lock) {
        const actionTitle = lock ? t('Approve & lock','Баталж түгжих') : t('Delete draft','Ноорог устгах');
        const content = modal(actionTitle, `<p><b>${e(r.name)} · ${r.period}</b></p>
          ${lock&&task?`<p>${label.taskAdvance} · ${money(r.taskAdvance||0)} / ${money(task.cost)}</p>` : ''}
          ${lock&&task&&task.paid<task.cost?`<p class="bad">${t(
            'The planned advance is not fully paid. After locking, you cannot record further advances for this employee and month.',
            'Төлөвлөсөн урьдчилгааг бүрэн олгоогүй байна. Цалин баталсны дараа энэ ажилтанд тухайн сард нэмж урьдчилгаа бүртгэх боломжгүй.')}</p>` : ''}
          <p>${r.taskAdvance?label.balance:label.net} · ${money(r.net)}</p>
          <p>${lock ? t('This payslip will become permanent. Verify the hours and deductions first. No payment will be sent.',
          'Баталсны дараа өөрчлөх боломжгүй. Цаг, суутгалаа шалгана уу. Мөнгө шилжүүлэхгүй.') :
          t('This will remove the draft for this employee and month.', 'Энэ ажилтны тухайн сарын нооргийг устгана.')}</p>
          <div class="actions"><button type="button" data-cancel>${t('Cancel','Болих')}</button>
          <button type="button" data-confirm class="${lock ? 'primary' : 'danger'}">${actionTitle}</button></div>`);
        content.querySelector('[data-cancel]').onclick = close;
        const button = content.querySelector('[data-confirm]');
        button.onclick = async () => {
          button.disabled = true;
          try {
            await act({action:lock ? 'payroll.finalize' : 'payroll.delete', id:r.id, version:r.version});
            close();
            toast(lock ? t('Payslip locked','Цалин батлагдлаа') : t('Draft deleted','Ноорог устлаа'));
          } catch { button.disabled = false; }
        };
      }
      q('#pay-delete').onclick = () => confirmAction(false);
      q('#pay-lock').onclick = () => confirmAction(true);
    }

    async function useSheet(sheet) {
      const existing = all.find(r=>r.person===sheet.person && r.period===sheet.period);
      if(existing?.status==='final'||existing?.timesheetId) return slip(existing);
      if(!existing&&!people.has(sheet.person))return toast(t('Employee is inactive.','Ажилтан идэвхгүй байна.'));
      try{
        const {versions}=await ctx.api({action:'timesheets.history',id:sheet.id});
        if(!root.isConnected)return;
        const grouped=new Map();
        for(const row of versions[0].rows)if(row.hours && courses.some(c=>c.id===row.budgetId))
          grouped.set(row.budgetId,(grouped.get(row.budgetId)||0)+cents(row.hours));
        const allocations=[...grouped].map(([budgetId,h])=>({budgetId,hours:h/100}));
        if(existing&&!confirm(t('Replace draft hours and course allocations with the approved timesheet? Review before saving.','Ноорог дахь цаг, хуваарилалтыг баталсан цагаар солих уу?')))return slip(existing);
        month=sheet.period;
        editor(existing,{...sheet,allocations});
      }catch(err){toast(err.message)}
    }
    function editor(existing,sheet) {
      const profile = profiles.get(sheet?.person||existing?.person);
      const seed = profile?.rate ? {mode:profile.mode,rate:profile.rate,scheduled:profile.scheduled,overtimeRate:profile.overtimeRate} : {mode:'monthly'};
      const record = {...(existing||seed)};
      if(sheet)Object.assign(record,{hours:sheet.hours,overtime:sheet.overtime,allocations:sheet.allocations,timesheetId:sheet.id});
      const linked=record.timesheetId;
      const sourceSheet=sheet??sheets.find(r=>r.id===linked);
      const approvedDays=sourceSheet?.mealDays??sourceSheet?.days;
      const elsewhere=!!sourceSheet?.days&&sourceSheet.otherBranchDays===sourceSheet.days;
      const tiers=rates(month);
      const plan=existing?{workdays:record.workdays,hoursPerDay:record.hoursPerDay||8}:monthPlan();
      const eligible = [...people.values()].filter(p => !all.some(r => r.period === month && r.person === p.id));
      const monthly = record.mode === 'monthly';
      function field(k, caption=label[k], initial=record[k] ?? 0, required=false) {
        const hours = ['scheduled','hours','overtime','hoursPerDay'].includes(k);
        const maxDays=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate();
        const min = elsewhere&&k==='rate'?0:required ? (hours ? 0.01 : 1) : 0;
        if(['rate','overtimeRate','mealRate','bonus',...additions,'advance','other','tax','insurance','taxBase','secondPayment'].includes(k)){
          return `<label><span>${caption}</span><input ${CEO.mnt.attrs} name="${k}" value="${e(CEO.mnt.format(initial))}"
            min="${min}" ${k==='taxBase'?'placeholder="'+label.gross+'"':'required'}></label>`;
        }
        return `<label><span>${caption}</span><input type="number" name="${k}" value="${e(initial)}"
          step="${hours ? '0.01' : '1'}" min="${min}" max="${['workdays','paidDays','mealDays','otherBranchDays'].includes(k)?maxDays:k==='hoursPerDay'?24:hours ? 744 : Number.MAX_SAFE_INTEGER}"
          inputmode="${hours ? 'decimal' : 'numeric'}" required></label>`;
      }
      function allocRow(a = {}) {
        return `<div class="pay-alloc">
          <label>${t('Course or event','Сургалт, арга хэмжээ')}
            <select name="course" required>${option('', t('Choose a budget','Төсөв сонгох'), !a.budgetId)}
            ${courses.map(b => option(b.id, `${b.plan.title} · ${b.plan.dept} · ${b.plan.date}`, b.id === a.budgetId)).join('')}</select></label>
          ${field('hours',t('Hours','Цаг'),a.hours ?? '',true).replace('name="hours"','name="allocation"')}
          <b class="pay-part"></b><button type="button" class="small" data-remove-pay>${t('Remove','Хасах')}</button>
        </div>`;
      }
      surface(`<div class="row">${back()}<span class="chip">${month} · MNT</span></div>
        <form class="stack" id="pay-form">
          <section class="panel stack">
            <div class="row"><h2>${existing ? t('Edit draft','Ноорог засах') : t('New pay entry','Цалин тооцох')}</h2>
            <button type="button" class="small" id="pay-copy" hidden>${t('Use previous rates','Өмнөх тариф ашиглах')}</button></div>
            ${linked?`<div class="hr-note">${t('Approved hours linked. Check rates, course allocations and deductions.','Цагийн бүртгэл холбогдсон. Тариф, хуваарилалт болон суутгалыг шалгана уу.')}</div>`:''}
            ${existing ? `<b>${e([existing.name,existing.code,existing.company,existing.dept].filter(Boolean).join(" · "))}</b>` :
              `<label>${label.person}<select required name="person">
              ${eligible.length ? option('', t('Select employee','Ажилтан сонгох'),true) : ''}
              ${eligible.map(p => option(p.id,employeeLabel(p.id,p.name,p.dept))).join('')}
              ${option('manual',t('+ Enter name and department','+ Нэр, хэлтэс оруулах'),!eligible.length)}</select></label>
              <div id="pay-manual" class="grid2" hidden>
              <label>${t('Employee name','Ажилтны нэр')}<input name="worker" maxlength="240" required></label>
              <label>${label.dept}<input name="dept" maxlength="240" required></label>
              <small class="wide muted">${t('Saving adds this person to Employees. Use Add employee to enter a company and employee code first.',
              'Хадгалахад ажилтны жагсаалтад нэмэгдэнэ. Компани болон кодыг эхэлж оруулах бол Ажилтан нэмэх товчийг дарна уу.')}</small></div>`}
            <div class="grid2">
              <label>${label.mode}<select name="mode">${option('monthly',label.monthly,monthly)}${option('hourly',label.hourly,!monthly)}</select></label>
              ${field('rate',monthly ? label.monthly : label.hourly,record.rate ?? '',true)}
              <div class="wide pay-schedule stack" data-schedule>
                <label class="pay-check"><input type="checkbox" name="useDays" ${(existing?record.hoursPerDay:plan.workdays)?'checked':''}>
                ${t('Calculate monthly salary from working days','Сарын цалинг ажлын өдрөөр бодох')}</label>
                <div class="grid2" data-day-fields>
                 ${field('workdays',label.workdays,plan.workdays||'',true)}
                 ${field('hoursPerDay',label.hoursPerDay,plan.hoursPerDay,true)}
                 ${linked?'':`<label class="pay-check"><input type="checkbox" name="byDays" ${record.paidDays!=null?'checked':''}>
                 ${t('Enter days worked instead of hours','Ажилласан өдрөөр оруулах')}</label>
                 ${field('paidDays',label.paidDays,record.paidDays??'')}
                 ${s.timesheets.branchCounts?field('otherBranchDays'):''}`}
                 <small class="muted wide" data-day-hint></small>
                </div>
              </div>
              ${field('scheduled',label.scheduled,record.scheduled || '',true)}${field('hours',label.hours,record.hours ?? '')}
              ${field('overtime')}${field('overtimeRate')}${field('bonus')}
            </div>
            <small class="muted" id="pay-help"></small>
          </section>
          <section class="panel stack"><h2>${t('Meals & other earnings','Хоолны мөнгө, нэмэгдэл хөлс')}</h2>
            <div class="grid2">
             <label>${label.mealMode}<select name="mealMode">${option('daily',label.daily)}${option('manual',label.lump)}</select></label>
             ${field('meals')}${field('mealRate',label.mealRate,10000)}${field('mealDays',label.mealDays,approvedDays??0)}
            </div>
            <small class="muted" data-meal-hint></small>
            <div class="grid3">${additions.slice(1).map(k=>field(k)).join('')}</div>
          </section>
          <section class="panel stack">
            <h2>${label.taxMode}</h2>${CEO.payPolicy.notice(s,t)}
            <div class="grid2">
             <label>${t('Withholding method','Суутгах арга')}<select name="taxMode">
              ${tiers.length?option('auto',label.auto):''}${option('manual',label.manual)}${option('none',label.none)}
             </select></label>
             ${field('taxBase')}
             <label>${label.employerRateBps}<select name="employerRateBps">${tiers.map(bps=>option(bps,bps/100+'%')).join('')}</select></label>
             ${field('tax')}${field('insurance')}
            </div>
            <small class="muted" data-method-hint></small>
            <div data-tax-info aria-live="polite"></div>
          </section>
          <section class="panel stack"><h2>${t('Advances & month-end payments','Урьдчилгаа ба сарын эцсийн олголт')}</h2>
            <div id="pay-task-info" aria-live="polite" hidden></div>
            <div class="grid2">${field('advance')}${field('other')}</div>
            ${s.payroll.paySplit?`<div class="pay-second">${field('secondPayment')}
              <small class="muted">${t('Paid from the month-end total. The rest is shown separately. Enter 0 for one payment.','Сарын эцсийн цалингаас энэ дүнг олгож, үлдэгдлийг тусад нь харуулна. Нэг олголт бол 0 оруулна.')}</small></div>`:''}
            ${s.payroll.paySplit&&existing&&profile&&profile.secondPayment!==existing.secondPayment?
              `<div><button type="button" class="small" data-use-plan>${t('Use employee setting','Ажилтны тохиргоог ашиглах')} · ${money(profile.secondPayment||0)}</button></div>`:''}
            <label>${label.notes}<textarea name="notes" rows="2" maxlength="2000">${e(record.notes)}</textarea></label>
          </section>
          <section class="panel stack">
            <div class="row"><h2>${label.allocation}</h2>
              ${courses.length ? `<button type="button" class="small" id="add-allocation">+ ${t('Assign hours','Цаг хуваарилах')}</button>` : ''}
            </div><small class="muted">${allocationHint}</small>
            <div class="stack" id="pay-assignments">${(record.allocations||[]).map(allocRow).join('')}</div>
          </section>
          <section class="panel stack pay-review">
            <div id="pay-preview" aria-live="polite"></div>
            <div class="row"><p id="pay-error" class="bad" role="alert"></p>
            <button class="primary" type="submit">${t('Save draft','Ноорог хадгалах')}</button></div>
          </section>
        </form>`);
      const form = q('#pay-form');
      const inp = name => form.elements.namedItem(name);
      if(sheet&&!existing){inp('person').value=sheet.person;inp('person').disabled=true}
      if(linked){inp('hours').readOnly=true;inp('overtime').readOnly=true}
      const copy = q('#pay-copy');
      let previous = null;
      let taskAdvance = 0;

      // Keep manual amounts available when the reviewer switches methods.
      let manualMeals=0,manualTax=0,manualInsurance=0;
      function applyDefaults(person){
        const p=profiles.get(person);
        const tax=existing?(existing.taxMode||'manual'):
          p?.taxEnabled===false?'none':p?.taxEnabled||person==='manual'?'auto':'manual';
        inp('taxMode').value=elsewhere?'none':tax==='auto'&&!tiers.length?'manual':tax;
        inp('taxMode').disabled=elsewhere;
        if(inp('secondPayment'))CEO.mnt.set(inp('secondPayment'),(existing?existing.secondPayment:p?.secondPayment)||0);
        CEO.mnt.set(inp('taxBase'),(existing?existing.taxBase:p?.taxBase)||'');
        inp('employerRateBps').value=String(existing?.employerRateBps||tiers[0]||'');
        inp('mealMode').value=existing?(existing.mealMode||'manual'):p?.mealRate!=null||person==='manual'?'daily':'manual';
        CEO.mnt.set(inp('mealRate'),existing?.mealRate??p?.mealRate??10000);
        inp('mealDays').value=approvedDays??existing?.mealDays??0;
        manualMeals=existing?.mealMode==='daily'?0:existing?.meals||0;
        manualTax=existing?.taxMode==='auto'?0:existing?.tax||0;
        manualInsurance=existing?.taxMode==='auto'?0:existing?.insurance||0;
        CEO.mnt.set(inp('meals'),manualMeals);
        CEO.mnt.set(inp('tax'),manualTax);
        CEO.mnt.set(inp('insurance'),manualInsurance);
      }
      function syncInputs(){
        const show=(name,on)=>{
          const input=inp(name);
          if(input)input.disabled=input.closest('label').hidden=!on;
        };
        const monthly=inp('mode').value==='monthly';
        const schedule=monthly&&inp('useDays').checked;
        const byDays=schedule&&!!inp('byDays')?.checked;
        q('[data-schedule]').hidden=!monthly;
        q('[data-day-fields]').hidden=!schedule;
        show('workdays',schedule);show('hoursPerDay',schedule);show('paidDays',byDays);
        show('otherBranchDays',byDays);
        const days=+inp('workdays').value;
        const hours=cents(+inp('hoursPerDay').value);
        inp('scheduled').readOnly=schedule;
        inp('hours').readOnly=!!linked||byDays;
        if(schedule){
          inp('scheduled').value=days&&hours?days*hours/100:'';
          if(inp('paidDays'))inp('paidDays').max=days||maxDays();
          if(byDays&&inp('otherBranchDays'))inp('otherBranchDays').max=Math.max(0,maxDays()-Number(inp('paidDays').value));
          if(byDays)inp('hours').value=inp('paidDays').value!==''&&hours?+inp('paidDays').value*hours/100:'';
          q('[data-day-hint]').textContent=days&&hours>0?
            `${days} × ${num(hours/100)} = ${num(days*hours/100)} ${t('scheduled hours','төлөвлөгөөт цаг')}`+
            (inp('rate').value?' · '+money(Math.round(CEO.mnt.read(inp('rate'))/days))+t(' per day',' / өдөр'):''):
            t('Enter the workdays for this month.','Сарын ажлын өдрийн тоог оруулна уу.');
          if(byDays&&inp('otherBranchDays')){
            const local=Number(inp('paidDays').value),branches=Number(inp('otherBranchDays').value);
            q('[data-day-hint]').textContent+=' · '+t(`${local+branches} days worked. Only ${local} count for local pay and meals.`,
              `Нийт ${local+branches} өдөр ажилласан. Энд ${local} өдрийн цалин, хоолны мөнгө бодно.`);
          }
        }
        const daily=inp('mealMode').value==='daily';
        show('mealRate',daily);show('mealDays',daily);
        inp('mealDays').readOnly=!!linked||byDays;
        if(linked)inp('mealDays').value=approvedDays??'';
        else if(byDays)inp('mealDays').value=inp('paidDays').value;
        inp('meals').readOnly=daily;
        if(daily){
          const mealTotal=+inp('mealDays').value*CEO.mnt.read(inp('mealRate'));
          CEO.mnt.set(inp('meals'),Number.isFinite(mealTotal)?mealTotal:'');
        }
        q('[data-meal-hint]').textContent=daily?
          `${inp('mealDays').value||0} × ${money(CEO.mnt.read(inp('mealRate')))} = ${money(CEO.mnt.read(inp('meals')))} · `+
          (linked?t('Meal days on the approved timesheet','Баталсан бүртгэл дэх хоол тооцох өдөр'):
            byDays?t('Uses paid days worked','Цалинтай ажилласан өдрөөр'):
            t('Enter actual days worked, including partial days.','Бодитоор ажилласан өдрийн тоог оруулна уу.')):
          t('Enter one total for the month.','Нэг сарын нийт дүнг оруулна уу.');
        const mode=inp('taxMode').value,auto=mode==='auto';
        show('taxBase',auto);show('employerRateBps',auto);show('tax',mode==='manual');show('insurance',mode==='manual');
        q('[data-method-hint]').textContent=auto?
          t('Leave the tax salary blank to use gross pay including meals. A verified fixed amount stays the same when hours or meals change. Check the estimate before locking.',
            'Хоосон үлдээвэл хоолны мөнгө орсон нийт цалингаас тооцно. Баталгаажуулсан тогтмол дүн нь ажилласан цаг, хоолны мөнгөнөөс хамаарч өөрчлөгдөхгүй. Батлахаасаа өмнө шалгана уу.')+
          (month.startsWith('2027')?t(' The first ₮792,000 of monthly taxable income is excluded.',' Сарын татвар ногдох орлогын эхний ₮792,000-д татвар тооцохгүй.'):''):
          mode==='none'?t('No income tax or employee insurance will be deducted. Verify eligibility before locking.','ХХОАТ, НДШ суутгахгүй. Батлахаас өмнө үндэслэлийг шалгана уу.'):
          tiers.length?t('Enter verified employee deductions in MNT.','Баталгаажуулсан суутгалыг төгрөгөөр оруулна уу.'):
          t('Automatic estimates cover 2026 and 2027. Enter verified deductions for this year.','2026, 2027 оныг автоматаар тооцно. Энэ жилийн баталгаажуулсан суутгалыг оруулна уу.');
        q('[data-tax-info]').innerHTML='';
      }
      function workerChanged() {
        const person = existing?.person || inp('person').value;
        applyDefaults(person);
        const task = advanceFor(person,month);
        const info = q('#pay-task-info');
        const advance = inp('advance');
        taskAdvance = task?.paid || 0;
        info.hidden = !task;
        info.innerHTML = task ? advanceDetail(task) : '';
        advance.readOnly = taskAdvance > 0;
        CEO.mnt.set(advance,taskAdvance || (existing && !existing.taskAdvance ? existing.advance || 0 : 0));
        advance.closest('label').querySelector('span').textContent = taskAdvance ? label.taskAdvance :
          task ? t('Manual advance only','Зөвхөн гараар оруулах урьдчилгаа') : label.advance;
        if (existing) return;
        const manual = inp('person').value === 'manual';
        if(!linked){
          const p = profiles.get(inp('person').value);
          for(const k of ['rate','scheduled','overtimeRate','mode'])CEO.mnt.set(inp(k),p?.[k]||(k==='mode'?'monthly':k==='overtimeRate'?0:''));
          modeChanged();
        }
        q('#pay-manual').hidden = !manual;
        inp('worker').disabled = inp('dept').disabled = !manual;
        previous = all.find(r => r.person === inp('person').value && r.period < month);
        copy.hidden = !previous;
        if (previous) copy.textContent = t(`Use rates from ${previous.period}`,`${previous.period} сарын тариф ашиглах`);
      }
      function modeChanged() {
        const salary = inp('mode').value === 'monthly';
        inp('scheduled').closest('label').hidden = inp('scheduled').disabled = !salary;
        inp('rate').closest('label').querySelector('span').textContent = salary ? label.monthly : label.hourly;
        q('#pay-help').textContent = (salary ?
          t('Regular pay = salary × paid regular hours ÷ scheduled hours. ', 'Үндсэн цалин = сарын цалин × цалинтай энгийн цаг ÷ төлөвлөгөөт цаг. ') :
          t('Regular pay = hourly rate × paid regular hours. ', 'Үндсэн цалин = цагийн хөлс × цалинтай энгийн цаг. ')) +
          t('Add overtime separately at the full hourly amount you choose. Each pay component rounds to the nearest MNT.',
            'Илүү цагийн бүрэн тарифыг тусад нь оруулна. Дүн бүрийг нэг төгрөг хүртэл тоймлоно.');
      }
      function read() {
        const person = existing ? existing.person : inp('person').value;
        const values = {timesheetId:linked||'',person: person === 'manual' ? '' : person, period:month, mode:inp('mode').value,
          notes:inp('notes').value, allocations:[], taskAdvance};
        if (person === 'manual') Object.assign(values, {name:inp('worker').value,dept:inp('dept').value});
        if(inp('secondPayment'))values.secondPayment=CEO.mnt.read(inp('secondPayment'));
        values.taxMode=inp('taxMode').value;
        values.mealMode=inp('mealMode').value;
        if(!inp('hoursPerDay').disabled)values.hoursPerDay=Number(inp('hoursPerDay').value);
        if(inp('paidDays')&&!inp('paidDays').disabled){
          values.paidDays=Number(inp('paidDays').value);
          if(inp('otherBranchDays'))values.otherBranchDays=Number(inp('otherBranchDays').value);
        }
        for (const key of ['rate','scheduled','hours','overtime','overtimeRate','bonus','tax','insurance','other','advance','workdays','mealDays','mealRate','taxBase','employerRateBps',...additions]) {
          values[key] = inp(key).disabled ? 0 : CEO.mnt.read(inp(key));
        }
        if(existing&&!existing.hoursPerDay&&inp('workdays').disabled)values.workdays=existing.workdays||0;
        for (const row of form.querySelectorAll('.pay-alloc')) {
          values.allocations.push({budgetId:row.querySelector('select').value,hours:Number(row.querySelector('input').value)});
        }
        return values;
      }
      function preview() {
        syncInputs();
        const v = read();
        const branchOnly=elsewhere||(v.otherBranchDays>0&&v.paidDays===0);
        inp('rate').min=branchOnly?'0':'1';
        inp('rate').required=!branchOnly;
        CEO.mnt.validate(inp('rate'));
        const container = q('#pay-preview');
        const error = q('#pay-error');
        error.textContent = '';
        container.innerHTML = '';
        const shares = [...form.querySelectorAll('.pay-part')];
        for (const share of shares) share.textContent = '';
        const stop = text => { error.textContent = text; return false; };
        inp('overtimeRate').min = v.overtime > 0 ? '1' : '0';
        CEO.mnt.validate(inp('overtimeRate'));
        if ([...form.querySelectorAll('input[type=number],input[data-mnt]')].some(el => !el.disabled && el.value && !el.validity.valid))
          return stop(t('Check hours and amounts. Enter whole MNT and up to two decimal places for hours.',
            'Цаг болон дүнгээ шалгана уу. Мөнгөн дүнг бүхэл тоогоор, цагийг 2 хүртэлх орны нарийвчлалтай оруулна.'));
        const hours = cents(v.hours);
        const salary = v.mode === 'monthly';
        const divisor = salary ? cents(v.scheduled) : 100;
        if (!divisor || (!v.rate&&!branchOnly) || !inp('hours').value) return false;
        if (salary && hours > divisor && !(v.timesheetId&&v.hoursPerDay)) return stop(t('Regular hours exceed scheduled hours. Record extra time as overtime.',
          'Энгийн цаг төлөвлөгөөт цагаас их байна. Нэмэгдэл цагийг илүү цагт бүртгэнэ үү.'));
        const regular = portion(v.rate,hours,divisor);
        const extra = portion(v.overtimeRate,cents(v.overtime),100);
        const gross = regular + extra + v.bonus + additions.reduce((sum,k)=>sum+v[k],0);
        if(branchOnly)v.taxMode='none';
        if (branchOnly && gross) return stop(t('Other branch only. Remove local pay and allowances.', 'Бүх өдөр өөр салбарт ажилласан тул цалин, нэмэгдэл оруулахгүй.'));
        if (!Number.isSafeInteger(gross)) return stop(t('Pay exceeds the supported range.', 'Дүн хэт их байна.'));
        if([...form.querySelectorAll('input[type=number],input[data-mnt]')].some(n=>!n.disabled&&!n.validity.valid))return false;
        Object.assign(v,withholding(v,gross));
        q('[data-tax-info]').innerHTML=deductionDetail(v);
        const deductions = v.tax + v.insurance + v.other + v.advance;
        if (deductions > gross) return stop(t('Deductions exceed gross pay.', 'Суутгал нийт цалингаас их байна.'));
        let used = 0, cost = 0;
        const seen = new Set();
        for (const [i,a] of v.allocations.entries()) {
          if (a.budgetId && seen.has(a.budgetId)) return stop(t('Combine repeated allocations for one course.', 'Нэг сургалтын цагийг нэгтгэнэ үү.'));
          seen.add(a.budgetId);
          used += cents(a.hours);
          if (used > hours) return stop(t('Assigned hours exceed paid regular hours.', 'Хуваарилсан цаг энгийн цагаас их байна.'));
          const subtotal = hours ? portion(regular,used,hours) : 0;
          shares[i].textContent = money(subtotal - cost);
          cost = subtotal;
        }
        container.innerHTML = `${v.otherBranchDays?line(label.otherBranchDays,num(v.otherBranchDays)):''}<div class="grid2"><div>
          ${line('regular',money(regular))}${line('overtimePay',money(extra))}${line('bonus',money(v.bonus))}${additions.filter(k=>v[k]).map(k=>line(k,money(v[k]))).join('')}</div>
          <div>${line('gross',money(gross))}${line('employeeWithheld',money(v.employeeWithheld))}
          ${line(v.taskAdvance?'taskAdvance':'advance',money(v.advance))}${line('other',money(v.other))}
          ${line('deductions',money(deductions))}${line(v.advance?'balance':'net',money(gross-deductions),true)}</div></div>${paymentLines(ctx,{...v,net:gross-deductions})}`;
        return v;
      }
      q('[data-use-plan]')?.addEventListener('click',()=>{
        CEO.mnt.set(inp('secondPayment'),profile.secondPayment||0);
        form.dataset.changed='1';
        preview();
      });
      copy.onclick = () => {
        if (!previous) return;
        for (const k of ['mode','rate','overtimeRate']) CEO.mnt.set(inp(k),previous[k]);
        modeChanged();
        preview();
      };
      form.oninput = event => {
        form.dataset.changed='1';
        if(event.target.tagName==='SELECT')return;
        if(event.target.name==='meals')manualMeals=event.target.value;
        if(event.target.name==='insurance')manualInsurance=event.target.value;
        if(event.target.name==='tax')manualTax=event.target.value;
        preview();
      };
      form.onchange = event => {
        if(event.target.name==='mealMode'&&event.target.value==='manual')CEO.mnt.set(inp('meals'),manualMeals);
        if(event.target.name==='taxMode'&&event.target.value==='manual'){
          CEO.mnt.set(inp('tax'),manualTax);CEO.mnt.set(inp('insurance'),manualInsurance);
        }
        if (event.target.name === 'mode') {
          // A monthly salary would be a very different amount if reused as an hourly rate.
          CEO.mnt.set(inp('rate'),'');
          modeChanged();
        }
        if (event.target.name === 'person') workerChanged();
        preview();
      };
      const add = q('#add-allocation');
      const assignments = q('#pay-assignments');
      if (add) {
        const limit = () => { add.disabled = assignments.children.length >= Math.min(courses.length,60); };
        add.onclick = () => {
          assignments.insertAdjacentHTML('beforeend',allocRow());
          limit();
          preview();
        };
        assignments.onclick = event => {
          if (!event.target.closest('[data-remove-pay]')) return;
          event.target.closest('.pay-alloc').remove();
          limit();
          preview();
        };
        limit();
      }
      workerChanged();
      modeChanged();
      preview();
      form.onsubmit = async event => {
        event.preventDefault();
        const values=preview();
        if (!values || !form.reportValidity()) return;
        const save = form.querySelector('[type=submit]');
        save.disabled = true;
        try {
          await act({action:'payroll.save', id:existing?.id || newKey(), version:existing?.version || 0, ...values});
          toast(t('Draft saved. Review it before locking.', 'Ноорог хадгалагдлаа. Батлахаас өмнө хянана уу.'));
        } catch {save.disabled = false;}
      };
    }
    register();
    const selectedPerson = viaAdvance?.person || ctx.id;
    if(viaEntry)slip(viaEntry);
    else if(viaSheet)useSheet(viaSheet);
    else if(people.has(selectedPerson)||viaAdvance){
      const prior=all.find(p=>p.period===month&&p.person===selectedPerson);
      const approved=sheets.find(r=>r.period===month&&r.person===selectedPerson);
      if(prior)slip(prior);
      else if(approved)useSheet(approved);
      else if(people.has(selectedPerson)){editor();q('[name=person]').value=selectedPerson;q('[name=person]').dispatchEvent(new Event('change',{bubbles:true}))}
      else toast(t('Employee is inactive.','Ажилтан идэвхгүй байна.'));
    }
  };
})();
