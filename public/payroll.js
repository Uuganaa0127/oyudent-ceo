(function () {
  'use strict';
  let month = '';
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

  window.CEO.pages.payroll = function (ctx) {
    const {s, root, t, esc, money, num, today, act, toast, csv, modal, close} = ctx;
    if (!s.user?.admin || !s.payroll?.entries) {
      root.textContent = t('Only the CEO can see payroll.', 'Цалингийн мэдээллийг зөвхөн захирал харна.');
      return;
    }
    const all = s.payroll.entries;
    const current = today.slice(0, 7);
    if (!month) month = current;
    const profiles = new Map(s.hr.records.map(r=>[r.person,r]));
    const people = new Map(s.people.map(p => [p.id, p]));
    for(const r of s.hr.records)if(r.active&&!r.account) people.set(r.person,{...r,id:r.person,manual:true});
    const sheets = s.timesheets.sheets.filter(r=>r.status==='approved');
    const viaSheet = sheets.find(r=>r.id===ctx.id);
    if(viaSheet) month=viaSheet.period;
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
      monthly:t('Monthly salary', 'Сарын цалин'), hourly:t('Hourly rate', 'Цагийн хөлс'),
      scheduled:t('Scheduled hours', 'Төлөвлөгөөт цаг'), hours:t('Paid regular hours', 'Цалинтай энгийн цаг'),
      overtime:t('Overtime hours', 'Илүү цаг'), overtimeRate:t('Pay per overtime hour', 'Илүү цагийн хөлс'),
      regular:t('Regular pay', 'Үндсэн цалин'), overtimePay:t('Overtime pay', 'Илүү цагийн цалин'),
      bonus:t('Bonus', 'Урамшуулал'), tax:t('Income tax', 'ХХОАТ'), insurance:t('Employee insurance', 'Ажилтны даатгал'),
      other:t('Other deductions', 'Бусад суутгал'), notes:t('Notes', 'Тэмдэглэл'),
      gross:t('Gross pay', 'Нийт цалин'), deductions:t('Deductions', 'Нийт суутгал'),
      net:t('Net pay', 'Гарт олгох'), draft:t('Draft', 'Ноорог'), final:t('Locked', 'Баталсан'),
      status:t('Status', 'Төлөв'), back:t('Back to payroll', 'Цалингийн жагсаалт руу'),
      allocation:t('Course & event allocations', 'Сургалт, арга хэмжээнд хуваарилсан зардал')
    };
    const caution = t('Enter verified deductions in MNT. Tax and insurance are manual amounts.',
      'Баталгаажуулсан суутгалаа төгрөгөөр оруулна уу. Татвар, даатгалыг гараар оруулна.');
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
    function surface(html) {
      root.innerHTML = `<div class="stack pay-page">${html}</div>`;
      q('[data-pay-back]')?.addEventListener('click', register);
    }

    function exportMonth(rows) {
      const keys = ['month','person','dept','status','mode',t('Rate (MNT)','Тариф (₮)'), 'scheduled','hours',
        'overtime','overtimeRate','regular','overtimePay','bonus','gross','tax','insurance','other',
        'deductions','net','allocation','notes',t('Employee ID','Ажилтны дугаар')];
      const data = rows.map(r => [r.period,r.name,r.dept,label[r.status],label[r.mode],r.rate,
        r.scheduled || '',r.hours,r.overtime,r.overtimeRate,r.regular,r.overtimePay,r.bonus,r.gross,
        r.tax,r.insurance,r.other,r.deductions,r.net,
        r.allocations.map(a => `${a.title} · ${a.hours} h · ${a.cost} MNT`).join(' / '),r.notes,r.person].map(cleanCell));
      csv(`Oyudent-payroll-${month}.csv`, [keys.map(k => label[k] || k), ...data]);
    }
    function register() {
      const rows = all.filter(r => r.period === month).sort((a,b) =>
        a.dept.localeCompare(b.dept) || a.name.localeCompare(b.name));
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
        <div class="actions"><button id="pay-export"${rows.length ? '' : ' disabled'}>${t('Export CSV','CSV татах')}</button>
        <button class="primary" id="pay-new">+ ${t('Add pay entry','Цалин тооцох')}</button></div>
      </div>
      <div class="grid3">${card('gross',sum(rows,'gross'), t(`${rows.length} ${rows.length===1?"employee":"employees"} including drafts`, `Нийт ${rows.length} ажилтан, ноорог орсон`))}
      ${card('deductions',sum(rows,'deductions'),t('All employee deductions','Ажилтнуудын суутгал'))}
      ${card('net',sum(rows,'net'),`${label.final} · ${money(lockedNet)}`)}</div>
      ${waiting.length?`<section class="panel stack"><h2>${t('Approved hours ready for payroll','Цалинд оруулах баталсан цаг')}</h2>
        ${waiting.map(r=>`<div class="row"><div><b>${e(r.name)}</b> · ${num(r.hours)} ${t('regular','энгийн')} + ${num(r.overtime)} ${t('OT','илүү цаг')}</div>
        <button class="small" data-sheet-pay="${e(r.id)}">${t('Use hours','Цаг ашиглах')}</button></div>`).join('')}</section>`:''}
      <section class="panel stack">
        <div class="row"><h2>${t('Pay register','Цалингийн бүртгэл')}</h2>
        <div class="actions"><span class="chip">${label.draft} · ${drafts.length}</span>
        <span class="chip good">${label.final} · ${rows.length - drafts.length}</span></div></div>
        ${rows.length ? `<div class="tablewrap"><table>
          ${headings(['person', 'hours', 'gross','deductions','net','status',''])}
          <tbody>${rows.map(r => `<tr>
            <td><b>${e(r.name)}</b><small>${e(r.dept)}</small></td>
            <td>${num(r.hours)}${r.overtime ? `<small>+ ${num(r.overtime)} ${t('OT','илүү')}</small>` : ''}</td>
            ${paymentCells(r)}<td>${badge(r)}</td>
            <td><button type="button" class="small" data-open-pay="${e(r.id)}">${r.status === 'draft' ?
            t('Review','Хянах') : t('Payslip','Цалингийн хуудас')}</button></td></tr>`).join('')}</tbody>
        </table></div>` : `<div class="pay-empty">
          <b>${t('No pay entries for this month','Энэ сард бүртгэсэн цалин алга')}</b>
          <p>${t('Choose another month or add an employee’s salary or hours.','Өөр сар сонгох эсвэл ажилтны цалин, цагийг оруулна уу.')}</p></div>`}
        <small class="muted">${t('CEO only. Totals and CSV include drafts. Locking a payslip records approval and does not send payment.',
          'Зөвхөн захирал харна. Нийт дүн болон CSV-д ноорог орно. Цалинг батлахад мөнгө шилжүүлэхгүй.')}</small>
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
      q('#pay-quick')?.addEventListener('change', chooseMonth);
      q('#pay-export').onclick = () => exportMonth(rows);
      for(const button of root.querySelectorAll('[data-sheet-pay]'))button.onclick=()=>useSheet(waiting.find(r=>r.id===button.dataset.sheetPay));
      q('#pay-new').onclick = () => editor();
      for (const button of root.querySelectorAll('[data-open-pay]')) {
        button.onclick = () => slip(rows.find(r => r.id === button.dataset.openPay));
      }
    }

    function line(key, value, prominent = false) {
      return `<div class="pay-line${prominent ? ' pay-emph' : ''}"><span>${label[key] || key}</span><b>${value}</b></div>`;
    }
    function slip(r) {
      const draft = r.status === 'draft';
      surface(`<div class="row">${back()}<div class="actions">
        ${draft ? `<button id="pay-delete" class="danger">${t('Delete draft','Ноорог устгах')}</button>
          <button id="pay-edit">${t('Edit','Засах')}</button>` : ''}
        <button id="pay-print">${t('Print / Save PDF','Хэвлэх / PDF хадгалах')}</button>
        ${draft ? `<button id="pay-lock" class="primary">${t('Approve & lock','Баталж түгжих')}</button>` : ''}</div></div>
        <article class="panel stack pay-slip">
          <div class="row"><div><small class="muted">Oyudent · ${t('Confidential payslip','Цалингийн хуудас · Нууц')}</small>
          <h2>${e(r.name)}</h2>${e(r.dept)} · ${e(r.period)}</div>${badge(r)}</div>
          <div class="grid2"><div>${line(r.mode,money(r.rate))}
            ${r.mode === 'monthly' ? line('scheduled',num(r.scheduled)) : ''}
            ${line('hours',num(r.hours))}${line('overtime',num(r.overtime))}${line('overtimeRate',money(r.overtimeRate))}</div>
          <div>${line('regular',money(r.regular))}${line('overtimePay',money(r.overtimePay))}${line('bonus',money(r.bonus))}
          ${line('gross',money(r.gross),true)}</div></div>
          <div>${['tax','insurance','other','deductions'].map(k => line(k,money(r[k]))).join('')}${line('net',money(r.net),true)}</div>
          ${r.allocations.length ? `<div><h3>${label.allocation}</h3>
            ${r.allocations.map(a => line(e(a.title),`${num(a.hours)} ${t('h','ц')} · ${money(a.cost)}`)).join('')}
            <small class="muted">${allocationHint}</small></div>` : ''}
          ${r.timesheetId?`<small class="good">${t('Approved timesheet','Баталсан цаг')} · ${e(r.timesheetId.slice(0,8))} · v${r.timesheetRev}</small>`:''}
          ${r.notes ? `<div><b>${label.notes}</b><div class="pay-note">${e(r.notes)}</div></div>` : ''}
          <small class="muted">${label.status} · ${label[r.status]} · ${ctx.date(r.updatedAt)} · ${e(r.id.slice(0,8))}</small>
        </article>`);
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
          <p>${label.net} · ${money(r.net)}</p>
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
      const profile = profiles.get(sheet?.person);
      const seed = profile?.rate ? {mode:profile.mode,rate:profile.rate,scheduled:profile.scheduled,overtimeRate:profile.overtimeRate} : {mode:'monthly'};
      const record = {...(existing||seed)};
      if(sheet)Object.assign(record,{hours:sheet.hours,overtime:sheet.overtime,allocations:sheet.allocations,timesheetId:sheet.id});
      const linked=record.timesheetId;
      const eligible = [...people.values()].filter(p => !all.some(r => r.period === month && r.person === p.id));
      const monthly = record.mode === 'monthly';
      function field(k, caption=label[k], initial=record[k] ?? 0, required=false) {
        const hours = ['scheduled','hours','overtime'].includes(k);
        const min = required ? (hours ? 0.01 : 1) : 0;
        return `<label><span>${caption}</span><input type="number" name="${k}" value="${e(initial)}"
          step="${hours ? '0.01' : '1'}" min="${min}" max="${hours ? 744 : Number.MAX_SAFE_INTEGER}"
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
            ${existing ? `<b>${e(existing.name)} · ${e(existing.dept)}</b>` :
              `<label>${label.person}<select required name="person">
              ${eligible.length ? option('', t('Select employee','Ажилтан сонгох'),true) : ''}
              ${eligible.map(p => option(p.id,`${p.name} · ${p.dept}${p.manual ? t(' · payroll only',' · зөвхөн цалин') : ''}`)).join('')}
              ${option('manual',t('+ Add worker without an account','+ Бүртгэлгүй ажилтан нэмэх'),!eligible.length)}</select></label>
              <div id="pay-manual" class="grid2" hidden>
              <label>${t('Employee name','Ажилтны нэр')}<input name="worker" maxlength="240" required></label>
              <label>${label.dept}<input name="dept" maxlength="240" required></label>
              <small class="wide muted">${t('This worker will appear in payroll only. Accounts with a pay entry this month are omitted.',
              'Энэ ажилтан зөвхөн цалингийн бүртгэлд орно. Энэ сард цалин тооцсон ажилтнууд жагсаалтад харагдахгүй.')}</small></div>`}
            <div class="grid2">
              <label>${label.mode}<select name="mode">${option('monthly',label.monthly,monthly)}${option('hourly',label.hourly,!monthly)}</select></label>
              ${field('rate',monthly ? label.monthly : label.hourly,record.rate ?? '',true)}
              ${field('scheduled',label.scheduled,record.scheduled || '',true)}${field('hours',label.hours,record.hours ?? '')}
              ${field('overtime')}${field('overtimeRate')}${field('bonus')}
            </div>
            <small class="muted" id="pay-help"></small>
          </section>
          <section class="panel stack"><h2>${label.deductions}</h2><small class="muted">${caution}</small>
            <div class="grid3">${field('tax')}${field('insurance')}${field('other')}</div>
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
      function workerChanged() {
        if (existing) return;
        const manual = inp('person').value === 'manual';
        if(!linked){
          const p = profiles.get(inp('person').value);
          for(const k of ['rate','scheduled','overtimeRate','mode'])inp(k).value=p?.[k]||(k==='mode'?'monthly':k==='overtimeRate'?0:'');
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
          notes:inp('notes').value, allocations:[]};
        if (person === 'manual') Object.assign(values, {name:inp('worker').value,dept:inp('dept').value});
        for (const key of ['rate','scheduled','hours','overtime','overtimeRate','bonus','tax','insurance','other']) {
          values[key] = inp(key).disabled ? 0 : Number(inp(key).value);
        }
        for (const row of form.querySelectorAll('.pay-alloc')) {
          values.allocations.push({budgetId:row.querySelector('select').value,hours:Number(row.querySelector('input').value)});
        }
        return values;
      }
      function preview() {
        const v = read();
        const container = q('#pay-preview');
        const error = q('#pay-error');
        error.textContent = '';
        container.innerHTML = '';
        const shares = [...form.querySelectorAll('.pay-part')];
        for (const share of shares) share.textContent = '';
        const stop = text => { error.textContent = text; return false; };
        inp('overtimeRate').min = v.overtime > 0 ? '1' : '0';
        if ([...form.querySelectorAll('input[type=number]')].some(el => !el.disabled && el.value && !el.validity.valid))
          return stop(t('Check hours and amounts. Enter whole MNT and up to two decimal places for hours.',
            'Цаг болон дүнгээ шалгана уу. Мөнгөн дүнг бүхэл тоогоор, цагийг 2 хүртэлх орны нарийвчлалтай оруулна.'));
        const hours = cents(v.hours);
        const salary = v.mode === 'monthly';
        const divisor = salary ? cents(v.scheduled) : 100;
        if (!divisor || !v.rate || !inp('hours').value) return false;
        if (salary && hours > divisor) return stop(t('Regular hours exceed scheduled hours. Record extra time as overtime.',
          'Энгийн цаг төлөвлөгөөт цагаас их байна. Нэмэгдэл цагийг илүү цагт бүртгэнэ үү.'));
        const regular = portion(v.rate,hours,divisor);
        const extra = portion(v.overtimeRate,cents(v.overtime),100);
        const gross = regular + extra + v.bonus;
        const deductions = v.tax + v.insurance + v.other;
        if (!Number.isSafeInteger(gross)) return stop(t('Pay exceeds the supported range.', 'Дүн хэт их байна.'));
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
        container.innerHTML = `<div class="grid2"><div>
          ${line('regular',money(regular))}${line('overtimePay',money(extra))}${line('bonus',money(v.bonus))}</div>
          <div>${line('gross',money(gross))}${line('deductions',money(deductions))}${line('net',money(gross-deductions),true)}</div></div>`;
        return true;
      }
      copy.onclick = () => {
        if (!previous) return;
        for (const k of ['mode','rate','overtimeRate']) inp(k).value = previous[k];
        modeChanged();
        preview();
      };
      form.oninput = preview;
      form.onchange = event => {
        if (event.target.name === 'mode') {
          // A monthly salary would be a very different amount if reused as an hourly rate.
          inp('rate').value = '';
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
        if (!preview() || !form.reportValidity()) return;
        const save = form.querySelector('[type=submit]');
        save.disabled = true;
        try {
          await act({action:'payroll.save', id:existing?.id || newKey(), version:existing?.version || 0, ...read()});
          toast(t('Draft saved. Review it before locking.', 'Ноорог хадгалагдлаа. Батлахаас өмнө хянана уу.'));
        } catch {save.disabled = false;}
      };
    }
    register();
    if(viaSheet)useSheet(viaSheet);
    else if(people.has(ctx.id)){
      const prior=all.find(p=>p.period===month&&p.person===ctx.id);
      const approved=sheets.find(r=>r.period===month&&r.person===ctx.id);
      if(prior)slip(prior);
      else if(approved)useSheet(approved);
      else{editor();q('[name=person]').value=ctx.id;q('[name=person]').dispatchEvent(new Event('change',{bubbles:true}))}
    }
  };
})();
