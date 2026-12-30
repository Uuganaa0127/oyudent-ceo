/* Shared direction, staff directory and weekly forecasts. */
(() => {
  'use strict';
  const pages = window.CEO.pages;
  const find = (items, id) => items.find(item => item.id === id);
  const chosen = value => value ? ' selected' : '';
  const active = value => value ? ' primary' : ' ghost';
  const mark = value => value ? ' checked' : '';
  const initials = name => name.split(/\s+/).slice(0, 2).map(v => v[0]).join('').toUpperCase();
  const addDays = (iso, days) => {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  function tools(c) {
    const {s, t, esc: e, modal, close, act, toast} = c;
    const st = s.strategy;
    const people = s.people.map(p => ({...p, ...find(st.profiles, p.id)}));
    const me = s.user.id;
    const admin = s.user.admin;
    const person = id => find(people, id);
    const who = id => person(id)?.name || t('Inactive account', 'Идэвхгүй бүртгэл');
    const peopleOptions = (id, list = people) => list.map(p =>
      `<option value="${p.id}"${chosen(p.id === id)}>${e(p.name)} · ${e(p.dept)}</option>`).join('');
    const goalOptions = id => st.goals.map(g =>
      `<option value="${g.id}"${chosen(id === g.id)}>${e(g.title)}</option>`).join('');
    const avatar = p => `<span class="st-avatar" aria-hidden="true">${e(initials(p.name))}</span>`;
    const text = (label, name, value = '', limit = 240, required = true) =>
      `<label>${label}<input name="${name}" maxlength="${limit}" value="${e(value)}"${required ? ' required' : ''}></label>`;
    const note = (label, name, value = '', limit = 1200, required = false, rows = 3) =>
      `<label>${label}<textarea rows="${rows}" name="${name}" maxlength="${limit}"${required ? ' required' : ''}>${e(value)}</textarea></label>`;
    const metric = (label, name, value = '') =>
      `<label>${label}<input type="number" step="0.0001" name="${name}" value="${e(value)}" required></label>`;
    const deadline = value => `<label>${t('Due date', 'Дуусах огноо')}<input name="due" type="date" required value="${e(value)}"></label>`;
    const edit = (title, html, payload, button = t('Save', 'Хадгалах')) => {
      const box = modal(title, `<form class="stack st-form">${html}
        <div class="actions st-form-footer"><button type="button" class="ghost" data-discard>${t('Cancel', 'Цуцлах')}</button>
          <button type="submit" class="primary">${button}</button></div></form>`);
      const form = box.querySelector('form.st-form');
      form.querySelector('[data-discard]').onclick = () => close();
      form.onsubmit = async event => {
        event.preventDefault();
        const submit = form.querySelector('[type=submit]');
        if (submit.disabled) return;
        const data = new FormData(form);
        submit.disabled = true;
        try {
          await act(payload(Object.fromEntries(data), data));
          close();
          toast(t('Changes saved', 'Хадгалагдлаа'));
        } catch (_) {
          submit.disabled = false;
        }
      };
      return form;
    };
    return {st, people, me, admin, person, who, peopleOptions, goalOptions, avatar, text, note, metric, deadline, edit};
  }

  let mineOnly = false;
  pages.strategy = c => {
    const {root, t, date, today, num, money, esc: e, s, act, go} = c;
    const {st, people, me, admin, who, peopleOptions, goalOptions, text, note, metric, deadline, edit} = tools(c);
    const canAssign = people.filter(p => admin || p.id === me || p.manager === me);
    if(c.id)mineOnly=false;
    const goals = st.goals;
    const goalById = id => find(goals, id);
    const priorities = st.priorities.filter(p => !mineOnly || p.owner === me)
      .sort((a, b) => Number(a.done) - Number(b.done) || a.due.localeCompare(b.due));
    function showGoal(g) {
      const linked = g.budgets.map(id => find(s.requests, id)).filter(Boolean);
      const tasks = st.priorities.filter(p => p.goal === g.id);
      return `<article class="panel st-goal" data-focusgoal="${g.id}">
        <div class="row"><span class="chip">${e(who(g.owner))}</span>
          <span class="${g.due < today && g.progress < 100 ? 'bad' : 'muted'}">${t('Due', 'Хугацаа')} ${e(date(g.due))}</span></div>
        <h3>${e(g.title)}</h3>
        <div class="row"><span><strong class="st-value">${e(num(g.current))}</strong> <span class="muted">/ ${e(num(g.target))} ${e(g.unit)}</span></span>
          <strong class="st-ink">${g.progress}%</strong></div>
        <progress max="100" value="${g.progress}" aria-label="${e(g.title)}"></progress>
        <div class="row muted"><span>${t('Start', 'Эхлэл')} ${e(num(g.baseline))}</span>
          <span>${tasks.filter(p => p.done).length}/${tasks.length} ${t('priorities done', 'ажил дууссан')}</span></div>
        ${linked.length ? `<div class="st-links"><strong>${t('Linked budgets', 'Холбогдсон төсөв')}</strong>
          ${linked.map(b => `<button class="st-link" data-budget="${b.id}"><span>${e(b.plan.title)} ↗</span>
            <small>${b.approved ? e(money(b.approved)) + ' ' + t('approved', 'батлагдсан') : b.status === 'rejected' ? t('Rejected', 'Татгалзсан') : t('Pending', 'Хүлээгдэж буй')}</small></button>`).join('')}</div>` : ''}
        <div class="actions st-bottom">
          <button class="small" data-priority="${g.id}">+ ${t('Priority', 'Ажил')}</button>
          ${g.owner === me || admin ? `<button class="small" data-progress="${g.id}">${t('Update progress', 'Явц шинэчлэх')}</button>` : ''}
          ${admin ? `<button class="small ghost" data-editgoal="${g.id}">${t('Edit', 'Засах')}</button>` : ''}
        </div></article>`;
    }
    function showPriority(p) {
      const allowed = admin || canAssign.some(owner => owner.id === p.owner);
      return `<div class="st-task">
        <div><strong class="${p.done ? 'muted' : ''}">${e(p.title)}</strong>
          <div class="muted">${e(who(p.owner))} · ${e(goalById(p.goal)?.title || '')}</div></div>
        <div class="actions">
          <span class="${p.due < today && !p.done ? 'bad' : 'muted'}">${e(date(p.due))}</span>
          ${allowed ? `<button class="small" data-toggle="${p.id}">${p.done ? t('Reopen', 'Дахин нээх') : t('Mark done', 'Дуусгах')}</button>
            <button class="small ghost" data-editpriority="${p.id}">${t('Edit', 'Засах')}</button>` : ''}
          ${p.done ? `<span class="chip good">${t('Done', 'Дууссан')}</span>` : ''}
        </div></div>`;
    }
    root.innerHTML = `<div class="stack st-wrap">
      <section class="panel st-vision">
        <div class="row"><strong class="st-eyebrow">${t('Company vision', 'Компанийн алсын хараа')}</strong>
          ${admin ? `<button class="small" data-vision>${st.vision ? t('Edit vision', 'Засах') : t('Set vision', 'Алсын хараа оруулах')}</button>` : ''}</div>
        ${st.vision ? `<p class="st-statement">${e(st.vision)}</p>
          <small class="muted">${t('Updated', 'Шинэчилсэн')} ${e(date(st.updated))}</small>` :
          `<p class="muted">${t('The CEO can share a vision for every team here.', 'Захирал энд компанийн алсын харааг баг бүртэй хуваалцана.')}</p>`}
      </section>
      <div class="row"><h2>${t('Company goals', 'Компанийн зорилтууд')}</h2>
        <div class="actions"><button data-weekly>${t('Weekly forecasts', 'Долоо хоногийн таамаг')}</button>
          ${admin ? `<button class="primary" data-addgoal>+ ${t('New goal', 'Шинэ зорилт')}</button>` : ''}</div></div>
      ${goals.length ? `<div class="grid2">${goals.map(showGoal).join('')}</div>` :
        `<div class="panel muted">${t('The CEO can add a measurable goal, assign an owner and connect budget requests.', 'Захирал хэмжигдэхүйц зорилт нэмж, хариуцагч оноож, төсвийн хүсэлттэй холбож болно.')}</div>`}
      <section class="panel">
        <div class="row"><h2>${t('Individual priorities', 'Хувь хүний тэргүүлэх ажил')}</h2>
          <div class="actions"><button data-filter="all" class="small${active(!mineOnly)}">${t('Everyone', 'Бүгд')}</button>
            <button data-filter="me" class="small${active(mineOnly)}">${t('Mine', 'Миний ажил')}</button>
            ${goals.length ? `<button class="small" data-priority="">+ ${t('Priority', 'Ажил')}</button>` : ''}</div></div>
        ${priorities.map(showPriority).join('') ||
          `<p class="muted">${t('Choose a company goal to add a personal priority.', 'Хувийн ажил нэмэхийн тулд компанийн зорилт сонгоно уу.')}</p>`}
      </section>
    </div>`;

    function editGoal(g = {}) {
      const html = text(t('Goal', 'Зорилт'), 'title', g.title) +
        `<div class="grid2"><label>${t('Accountable owner', 'Хариуцагч')}<select name="owner" required>${peopleOptions(g.owner || me)}</select></label>
          ${deadline(g.due || '')}</div>
        ${text(t('Unit of measure', 'Хэмжих нэгж'), 'unit', g.unit, 40)}
        <div class="grid3">${metric(t('Starting value', 'Эхний утга'), 'baseline', g.baseline ?? 0)}
          ${metric(t('Current value', 'Одоогийн утга'), 'current', g.current ?? 0)}
          ${metric(t('Target', 'Зорилтот утга'), 'target', g.target)}</div>
        ${s.requests.length ? `<fieldset class="st-picklist"><legend>${t('Link budget requests', 'Төсвийн хүсэлт холбох')}</legend>
            ${s.requests.map(b => `<label><input type="checkbox" name="budgets" value="${b.id}"${mark(g.budgets?.includes(b.id))}>
              <span>${e(b.plan.title)} · ${e(b.plan.dept)}</span></label>`).join('')}</fieldset>` : ''}
        <small class="muted">${t('All staff can see the goal. Budget access stays with the CEO and requesting department.',
          'Бүх ажилтан зорилтыг харна. Төсвийг захирал болон хүсэлт гаргасан хэлтэс харна.')}</small>`;
      edit(g.id ? t('Edit goal', 'Зорилт засах') : t('New goal', 'Шинэ зорилт'), html, (d, data) => ({
        action: 'strategy.goal', id: g.id, rev: g.rev, ...d, baseline: +d.baseline, target: +d.target,
        current: +d.current, budgets: data.getAll('budgets')
      }));
    }
    function editPriority(p = {}) {
      edit(p.id ? t('Edit priority', 'Ажил засах') : t('New priority', 'Шинэ ажил'),
        text(t('What will be delivered?', 'Ямар ажил гүйцэтгэх вэ?'), 'title', p.title) +
        `<label>${t('Company goal', 'Компанийн зорилт')}<select required name="goal">${goalOptions(p.goal)}</select></label>
        <div class="grid2"><label>${t('Assigned to', 'Хариуцагч')}<select required name="owner">${peopleOptions(p.owner || me, canAssign)}</select></label>
        ${deadline(p.due || '')}</div>
        <small class="muted">${t('Every team member can see this priority.', 'Энэ ажлыг бүх ажилтан харна.')}</small>`,
      d => ({action: 'strategy.priority', id: p.id, rev: p.rev, done: !!p.done, ...d}));
    }
    if(c.id && goalById(c.id)){
      const card=root.querySelector('[data-focusgoal="'+c.id+'"]');
      if(card){card.style.outline='2px solid var(--teal)';card.scrollIntoView({block:'center'})}
      c.id='';
    }
    root.querySelector('.st-wrap').onclick = async event => {
      const el = event.target.closest('button');
      if (!el) return;
      const a = el.dataset;
      if ('vision' in a) edit(t('Company vision', 'Компанийн алсын хараа'),
        note(t('What are we building together?', 'Бид хамтдаа юунд хүрэх вэ?'), 'vision', st.vision, 4000, true, 7),
        d => ({action: 'strategy.vision', updated: st.updated, ...d}), t('Publish to all staff', 'Бүх ажилтанд нийтлэх'));
      if ('addgoal' in a) editGoal();
      if (a.editgoal) editGoal(goalById(a.editgoal));
      if (a.budget) go('budget', a.budget);
      if ('weekly' in a) go('weekly');
      if (a.progress) {
        const g = goalById(a.progress);
        edit(t('Update progress', 'Явц шинэчлэх'), `<strong>${e(g.title)}</strong>` +
          metric(t('Current value', 'Одоогийн утга') + ' · ' + e(g.unit), 'current', g.current),
          d => ({action: 'strategy.progress', id: g.id, rev: g.rev, current: +d.current}));
      }
      if ('priority' in a) editPriority({goal: a.priority});
      if (a.editpriority) editPriority(find(st.priorities, a.editpriority));
      if (a.toggle) {
        const p = find(st.priorities, a.toggle);
        el.disabled = true;
        try { await act({action: 'strategy.priority', ...p, done: !p.done}); }
        catch (_) { el.disabled = false; }
      }
      if (a.filter) { mineOnly = a.filter === 'me'; pages.strategy(c); }
    };
  };

  pages.weekly = c => {
    const {root, t, date, num, esc: e, csv, go} = c;
    const {st, me, admin, people, goalOptions, note, metric, edit} = tools(c);
    const weeks = [...new Set([st.week, ...st.checkins.map(r => r.week)])].sort().reverse();
    const range = monday => e(date(monday)) + ' – ' + e(date(addDays(monday, 6)));
    const own = st.checkins.find(r => r.week === st.week && r.owner === me);
    const participants = admin ? people : people.filter(p => p.id === me);
    const myTasks = st.priorities.filter(p => !p.done && p.owner === me);
    const metricWithUnit = (number, unit) => e(num(number)) + ' ' + e(unit);
    function checkIn() {
      const r = own || {};
      const html = `<div class="row"><strong>${range(st.week)}</strong><span class="chip">${t('Ulaanbaatar time', 'Улаанбаатарын цаг')}</span></div>
        ${myTasks.length ? `<aside class="st-hint"><strong>${t('Open priorities', 'Хийх ажил')}</strong>
          <ul>${myTasks.map(p => `<li>${e(p.title)}</li>`).join('')}</ul></aside>` : ''}
        ${note(t('What will you deliver by Sunday?', 'Ням гараг гэхэд ямар үр дүнд хүрэх вэ?'), 'focus', r.focus, 1200, true)}
        ${st.goals.length ? `<label>${t('Related company goal', 'Холбогдох зорилт')}<select name="goal">
          <option value="">${t('No goal selected', 'Зорилт сонгоогүй')}</option>${goalOptions(r.goal)}</select></label>
          <div data-forecast hidden></div>` : ''}
        <label>${t('Confidence in this outcome (%)', 'Үр дүндээ итгэлтэй байдал (%)')}
          <input type="number" name="confidence" min="0" max="100" step="1" required value="${r.confidence ?? ''}"></label>
        ${note(t('Blockers or support needed (optional)', 'Саад бэрхшээл, дэмжлэг (заавал биш)'), 'blocker', r.blocker)}
        <small class="muted">${t('Only you and the CEO can see your forecast. You can revise it until the end of Sunday.',
          'Таны таамгийг зөвхөн та болон захирал харна. Ням гараг дуустал засах боломжтой.')}</small>`;
      const form = edit(own ? t('Edit my forecast', 'Таамгаа засах') : t('My weekly forecast', 'Миний долоо хоногийн таамаг'),
        html, d => ({action: 'strategy.checkin', rev: r.rev, week: st.week, ...d,
          confidence: +d.confidence, forecast: d.goal ? +d.forecast : null}),
        own ? t('Update forecast', 'Таамаг шинэчлэх') : t('Submit forecast', 'Таамаг илгээх'));
      const select = form.elements.namedItem('goal');
      if (!select) return;
      const slot = form.querySelector('[data-forecast]');
      select.onchange = () => {
        const g = find(st.goals, select.value);
        slot.hidden = !g;
        slot.innerHTML = g ? metric(t('Predicted goal value by Sunday', 'Ням гарагт хүрэх утга') + ' · ' + e(g.unit),
          'forecast', g.id === r.goal ? r.forecast : '') +
          `<small class="muted">${t('Current value', 'Одоогийн утга')} ${metricWithUnit(g.current, g.unit)} · ${t('Target', 'Зорилт')} ${metricWithUnit(g.target, g.unit)}</small>` : '';
      };
      select.onchange();
    }

    function showWeek(week) {
      const rows = st.checkins.filter(r => r.week === week);
      const current = st.week === week;
      const missing = participants.filter(p => !rows.some(r => r.owner === p.id));
      const mean = rows.length ? Math.round(rows.reduce((sum, r) => sum + r.confidence, 0) / rows.length) + '%' : '—';
      const stat = (title, value) => `<div class="kpi"><small>${title}</small><strong>${value}</strong></div>`;
      const record = r => {
        const x = r.snapshot;
        return `<article class="st-record">
          <div class="row"><div class="actions"><strong>${e(x.name)}</strong><span class="muted">${e(x.dept)}</span></div>
            <span class="chip">${t('Confidence', 'Итгэлтэй байдал')} ${r.confidence}%</span></div>
          <p class="st-copy">${e(r.focus)}</p>
          ${r.goal ? `<div class="st-hint"><strong>${e(x.title)}</strong><div class="st-snapshot">
            <span>${t('At submission', 'Илгээх үед')} ${metricWithUnit(x.current, x.unit)}</span>
            <strong>${t('Forecast', 'Таамаг')} ${metricWithUnit(r.forecast, x.unit)}</strong>
            <span>${t('Target', 'Зорилт')} ${metricWithUnit(x.target, x.unit)}</span></div></div>` : ''}
          ${r.blocker ? `<div class="st-blocker"><strong>${t('Needs attention', 'Анхаарах')}</strong><div class="st-copy">${e(r.blocker)}</div></div>` : ''}
        </article>`;
      };
      root.innerHTML = `<div class="stack st-wrap">
        <div class="row"><label class="st-week">${t('Week', 'Долоо хоног')}
          <select data-week>${weeks.map(w => `<option value="${w}"${chosen(w === week)}>${range(w)}${w === st.week ? ' · ' + t('This week', 'Энэ долоо хоног') : ''}</option>`).join('')}</select></label>
          <div class="actions">
            ${rows.length ? `<button data-download>${t('Export CSV', 'CSV татах')}</button>` : ''}
            ${current ? `<button class="primary" data-checkin>${own ? t('Edit my forecast', 'Таамгаа засах') : t('Submit my forecast', 'Таамгаа илгээх')}</button>` :
              `<button data-current>${t('This week', 'Энэ долоо хоног')}</button>`}
          </div></div>
        <div class="grid3">
          ${stat(t('Forecasts submitted', 'Ирсэн таамаг'), current ? (participants.length - missing.length) + ' / ' + participants.length : rows.length)}
          ${stat(t('Average confidence', 'Дундаж итгэлтэй байдал'), mean)}
          ${stat(t('Flagged blockers', 'Саад бэрхшээл'), rows.filter(r => r.blocker).length)}
        </div>
        ${current && admin && missing.length ? `<section class="panel"><div class="row">
          <h3>${t('Awaiting forecasts', 'Таамаг хүлээж байна')} · ${missing.length}</h3>
          <button data-people class="small ghost">${t('View people', 'Ажилтнууд харах')} ↗</button></div>
          <div class="actions st-waiting">${missing.map(p => `<span class="chip">${e(p.name)} · ${e(p.dept)}</span>`).join('')}</div>
        </section>` : ''}
        <section class="panel">
          <h2>${admin ? t('Team forecasts', 'Багийн таамаг') : t('My forecast', 'Миний таамаг')}</h2>
          ${rows.map(record).join('') || `<p class="muted">${t('No forecast has been submitted for this week.', 'Энэ долоо хоногт таамаг ирээгүй байна.')}</p>`}
        </section>
        <small class="muted">${t('Weeks run Monday through Sunday in Ulaanbaatar. Goal values reflect the last submission that week.',
           'Улаанбаатарын цагаар Даваагаас Ням гараг хүртэл тооцно. Зорилтын утга нь тухайн долоо хоногийн сүүлийн илгээлтийн үеийнх.')}</small>
      </div>`;
      root.querySelector('[data-week]').onchange = event => showWeek(event.target.value);
      const on = (key, handler) => {
        const button = root.querySelector('[data-' + key + ']');
        if (button) button.onclick = handler;
      };
      on('checkin', checkIn);
      on('current', () => showWeek(st.week));
      on('people', () => go('people'));
      on('download', () => csv('forecasts-' + week + '.csv', [
        ['week', 'person', 'department', 'expected_result', 'goal', 'unit', 'at_submission', 'forecast',
          'target', 'confidence_pct', 'blockers', 'submitted_utc'],
        ...rows.map(r => [week, r.snapshot.name, r.snapshot.dept, r.focus, r.snapshot.title || '', r.snapshot.unit || '',
          r.snapshot.current ?? '', r.forecast ?? '', r.snapshot.target ?? '', r.confidence, r.blocker, r.updated])
      ]));
    }
    showWeek(st.week);
  };

  // In local mode the HR register is the organization, independent of login accounts.
  function localDirectory({root, s, esc: e, go, today, t, icon}) {
    const normalize = text => text.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
    const staff = s.hr.records.filter(p => p.active).sort((a,b) => a.name.localeCompare(b.name));
    const pending = new Map();
    for (const item of s.monthly.items) {
      if (item.person && !item.salaryAdvance && !item.done && item.period === today.slice(0,7))
        pending.set(item.person, (pending.get(item.person) || 0) + 1);
    }
    function groups(rows, field) {
      const map = new Map();
      for (const row of rows) {
        const key = normalize(row[field] || '');
        if (!map.has(key)) map.set(key, {name: row[field], members: []});
        map.get(key).members.push(row);
      }
      return [...map.values()].sort((a,b) => (a.name || '').localeCompare(b.name || ''));
    }
    const row = p => `<div class="st-employee" data-person="${e(p.person)}">
      <button class="ghost" data-view="hr" aria-label="${t('Employee profile','Ажилтны мэдээлэл')} · ${e(p.name)}">
        <span class="st-avatar">${e(initials(p.name))}</span><span>${e(p.name)}
        <small class="muted">${e([p.title,p.code].filter(Boolean).join(' · '))}</small></span></button>
      <div class="actions"><button class="small" data-view="monthly">${t('Monthly tasks','Сарын ажлууд')}
        ${pending.has(p.person) ? `<span class="chip" title="${t('Open this month','Энэ сард дуусаагүй')}">${pending.get(p.person)}</span>` : ''}</button>
        <button class="small" data-view="payroll">${t('Payroll','Цалин')}</button></div></div>`;
    root.innerHTML = `<div class="stack st-wrap st-local">
      <div class="row"><div><h1>${t('People & org chart','Ажилтнууд, бүтэц')}</h1>
        <p class="muted">${t('Active employees','Идэвхтэй ажилтан')} · ${staff.length}</p></div>
        <button class="primary" data-view="hr">${icon('plus')}${t('Add employee','Ажилтан нэмэх')}</button></div>
      <input type="search" ${staff.length?'':'hidden'} aria-label="${t('Search people','Ажилтан хайх')}"
        placeholder="${t('Search by name, code, company or department','Нэр, код, компани эсвэл хэлтсээр хайх')}">
      <div class="stack" data-groups></div></div>`;
    const search = root.querySelector('input');
    function draw() {
      const q = normalize(search.value);
      const matches = staff.filter(p => normalize([p.company,p.dept,p.name,p.title,p.code].join(' ')).includes(q));
      root.querySelector('[data-groups]').innerHTML = groups(matches, 'company').map(company =>
        `<section class="panel"><div class="actions">${icon('people')}
          <h2>${e(company.name || t('No company assigned','Компани сонгоогүй'))}</h2>
          <span class="chip good">${company.members.length}</span></div>
          ${groups(company.members, 'dept').map(team =>
            `<details open><summary>${e(team.name || t('No department','Хэлтэсгүй'))} · ${team.members.length}</summary>
              ${team.members.map(row).join('')}</details>`).join('')}</section>`).join('') ||
        `<p class="panel muted">${staff.length ? t('No matching employees.','Ажилтан олдсонгүй.') :
          t('Add an employee to see their company and department here.','Ажилтан нэмэхэд түүний компани, хэлтэс энд харагдана.')}</p>`;
    }
    search.oninput = draw;
    root.querySelector('.st-local').onclick = ev => {
      const button = ev.target.closest('[data-view]');
      if (button) go(button.dataset.view, button.closest('[data-person]')?.dataset.person || 'new');
    };
    draw();
  }

  const directory = {user: '', selected: '', chart: true, query: '', collapsed: new Set()};
  pages.people = c => {
    if (c.s.personal) return localDirectory(c);
    const {root, t, esc: e, date, go} = c;
    const {st, me, admin, people, person, peopleOptions, avatar, text, note, edit} = tools(c);
    if (directory.user !== me) {
      Object.assign(directory, {user: me, selected: me, chart: true, query: '', collapsed: new Set()});
    }
    if(c.id&&person(c.id)){Object.assign(directory,{selected:c.id,query:'',collapsed:new Set()});c.id=''}
    if (!person(directory.selected)) directory.selected = me;
    const reports = new Map(people.map(p => [p.id, []]));
    for (const p of people) reports.get(p.manager)?.push(p);
    function update(p) {
      const below = new Set([p.id]);
      for (const id of below) for (const child of reports.get(id) || []) below.add(child.id);
      const eligible = people.filter(q => !below.has(q.id));
      edit(t('Edit profile', 'Танилцуулга засах'), `<strong>${e(p.name)} · ${e(p.dept)}</strong>
        <div class="grid2">${text(t('Job title', 'Албан тушаал'), 'title', p.title, 120, false)}
          ${text(t('Work location', 'Ажлын байршил'), 'location', p.location, 120, false)}</div>
        ${admin && !p.admin ? `<label>${t('Reports to', 'Шууд удирдлага')}<select name="manager" required>${peopleOptions(p.manager, eligible)}</select></label>` : ''}
        ${note(t('Role and responsibilities', 'Ажил үүрэг, хариуцлага'), 'bio', p.bio, 1000)}
        ${note(t('Current focus', 'Одоо төвлөрч буй ажил'), 'focus', p.focus, 500, false, 2)}
        ${note(t('Skills and expertise', 'Ур чадвар, мэргэшил'), 'skills', p.skills, 500, false, 2)}
        <small class="muted">${t('Your company can see these details. Use professional information only.',
          'Эдгээр мэдээллийг бүх ажилтан харна. Зөвхөн ажилтай холбоотой мэдээлэл оруулна уу.')}</small>`,
        d => ({action: 'strategy.profile', id: p.id, rev: p.rev, ...d}));
    }
    function personButton(p) {
      return `<button class="st-person" data-person="${p.id}" aria-pressed="${p.id === directory.selected}">
        ${avatar(p)}<span><strong>${e(p.name)}</strong>
          <small>${p.title ? e(p.title) + ' · ' : ''}${e(p.dept)}</small></span></button>`;
    }
    function chart() {
      const seen = new Set();
      const branch = p => {
        if (seen.has(p.id)) return '';
        seen.add(p.id);
        const children = reports.get(p.id);
        const open = !directory.collapsed.has(p.id);
        return `<li><div class="st-node">${personButton(p)}
          ${children.length ? `<button class="small st-fold" data-fold="${p.id}" aria-expanded="${open}" aria-label="${open ? t('Collapse team', 'Багийг хураах') : t('Expand team', 'Багийг дэлгэх')} · ${e(p.name)}">${children.length} ${open ? '−' : '+'}</button>` : ''}
          </div>${children.length && open ? `<ul>${children.map(branch).join('')}</ul>` : ''}</li>`;
      };
      return `<ul class="st-tree">${people.filter(p => !p.manager).map(branch).join('')}</ul>`;
    }
    function profile(p) {
      const manager = person(p.manager);
      const goals = st.goals.filter(g => g.owner === p.id);
      const tasks = st.priorities.filter(r => r.owner === p.id && !r.done);
      const detail = (heading, value) => value ? `<section><h4>${heading}</h4><div class="st-copy">${e(value)}</div></section>` : '';
      const colleague = q => `<button class="small ghost" data-person="${q.id}">${e(q.name)} ↗</button>`;
      return `<div class="st-profile">
        <div class="row"><div class="actions">${avatar(p)}<div><h2>${e(p.name)}</h2>
          <span class="muted">${p.title ? e(p.title) + ' · ' : ''}${e(p.dept)}</span></div></div>
          ${admin || p.id === me ? `<button data-editprofile class="small">${t('Edit profile', 'Танилцуулга засах')}</button>` : ''}</div>
        ${detail(t('Work location', 'Ажлын байршил'), p.location)}
        ${manager ? `<section><h4>${t('Reports to', 'Шууд удирдлага')}</h4>${colleague(manager)}</section>` : ''}
        ${reports.get(p.id).length ? `<section><h4>${t('Direct reports', 'Шууд харьяалах ажилтнууд')}</h4><div class="actions">${reports.get(p.id).map(colleague).join('')}</div></section>` : ''}
        ${detail(t('Role and responsibilities', 'Ажил үүрэг, хариуцлага'), p.bio)}
        ${detail(t('Current focus', 'Одоо төвлөрч буй ажил'), p.focus)}
        ${detail(t('Skills and expertise', 'Ур чадвар, мэргэшил'), p.skills)}
        ${goals.length || tasks.length ? `<section><h4>${t('Goals and open priorities', 'Зорилт ба хийх ажил')}</h4>
            ${goals.map(g => `<div class="st-profile-item"><strong>${e(g.title)}</strong><span class="chip">${g.progress}%</span></div>`).join('')}
            ${tasks.map(r => `<div class="st-profile-item"><span>${e(r.title)}</span><small class="muted">${e(date(r.due))}</small></div>`).join('')}
            <button class="small ghost" data-strategy>${t('View strategy', 'Стратеги харах')} ↗</button>
          </section>` : ''}
      </div>`;
    }
    root.innerHTML = `<div class="stack st-wrap">
      <div class="row"><div class="actions">
        <button data-tab="chart" class="${active(directory.chart)}">${t('Org chart', 'Бүтцийн зураг')}</button>
        <button data-tab="list" class="${active(!directory.chart)}">${t('Directory', 'Жагсаалт')}</button>
        <span class="muted">${people.length} ${t('active', 'идэвхтэй')}</span></div>
        ${admin ? `<button class="primary" data-invite>+ ${t('Invite people', 'Ажилтан урих')}</button>` : ''}</div>
      <div class="st-directory">
        <section class="panel"><input data-search type="search" value="${e(directory.query)}" placeholder="${t('Search name, department or skills', 'Нэр, хэлтэс, ур чадвараар хайх')}" aria-label="${t('Search people', 'Ажилтан хайх')}">
          <div data-staff></div></section>
        <aside class="panel" data-profile></aside>
      </div></div>`;
    const roster = root.querySelector('[data-staff]');
    const card = root.querySelector('[data-profile]');
    const search = root.querySelector('[data-search]');
    function draw() {
      const q = directory.query.trim().toLowerCase();
      const matching = people.filter(p => [p.name, p.title, p.dept, p.focus, p.location, p.skills].join(' ').toLowerCase().includes(q));
      roster.innerHTML = directory.chart && !q ? chart() : (matching.map(personButton).join('') ||
        `<p class="muted">${t('No matching people', 'Ажилтан олдсонгүй')}</p>`);
      card.innerHTML = profile(person(directory.selected));
    }
    draw();
    search.oninput = () => { directory.query = search.value; draw(); };
    root.querySelector('.st-wrap').onclick = event => {
      const target = event.target.closest('button');
      if (!target) return;
      const a = target.dataset;
      if ('invite' in a) go('teams');
      if ('strategy' in a) go('strategy');
      if ('editprofile' in a) update(person(directory.selected));
      if (a.tab) {
        directory.chart = a.tab === 'chart';
        directory.query = '';
        pages.people(c);
      }
      if (a.fold) {
        const folded = directory.collapsed;
        if (folded.has(a.fold)) folded.delete(a.fold);
        else folded.add(a.fold);
        draw();
      }
      if (a.person) {
        directory.selected = a.person;
        let current = person(a.person);
        const path = new Set();
        while (current?.manager && !path.has(current.id)) {
          path.add(current.id);
          directory.collapsed.delete(current.manager);
          current = person(current.manager);
        }
        draw();
        if (card.getBoundingClientRect().top < 0 || card.getBoundingClientRect().top > window.innerHeight - 160) {
          card.scrollIntoView({block: 'start'});
        }
      }
    };
  };
})();
