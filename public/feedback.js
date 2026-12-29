(function () {
  'use strict';
  let scope = '', status = '', topic = '', page = 0;
  const perPage = 8;
  const mean = rows => rows.length ? (rows.reduce((n, r) => n + r.score, 0) / rows.length).toFixed(1) : '—';
  const nps = rows => rows.length ? Math.round(100 * rows.reduce((n, r) =>
    n + (r.score >= 9 ? 1 : r.score <= 6 ? -1 : 0), 0) / rows.length) : null;
  const signed = value => value === null ? '—' : (value > 0 ? '+' : '') + value;

  window.CEO.pages.feedback = function feedback(ctx) {
    const {s,root,t,esc:e,num,date,today,act,modal,close,toast,csv} = ctx;
    if (!s.user?.admin || !s.feedback?.campaigns) { root.replaceChildren(); return; }
    const {campaigns, responses} = s.feedback;
    const topics = {
      course:t('Course or event','Сургалт, арга хэмжээ'), product:t('Product','Бүтээгдэхүүн'),
      service:t('Service','Үйлчилгээ'), value:t('Value for money','Үнэ, чанарын харьцаа'),
      other:t('General / other','Ерөнхий / бусад')
    };
    const statuses = {new:t('New','Шинэ'), reviewing:t('In review','Шалгаж буй'), resolved:t('Resolved','Шийдвэрлэсэн')};
    const sources = {link:t('Survey link','Холбоос'),manual:t('Manual entry','Гараар'),csv:'CSV'};
    const options = (values, selected) => Object.entries(values).map(([key, name]) =>
      `<option value="${e(key)}" ${key === selected ? 'selected' : ''}>${e(name)}</option>`).join('');
    const surveys = Object.fromEntries(campaigns.map(c => [c.id, c.title]));
    const budgets = Object.fromEntries(s.requests.map(b => [b.id, b.plan.title]));
    const groups = Object.fromEntries(Object.entries(budgets)
      .filter(([id])=>campaigns.filter(c=>c.budget_id===id).length>1)
      .map(([id,title])=>['course:'+id,t('All linked surveys','Бүх холбоотой судалгаа')+' · '+title]));
    if (CEO.feedbackBudget) {
      scope = groups['course:'+CEO.feedbackBudget] ? 'course:'+CEO.feedbackBudget : campaigns.find(c=>c.budget_id===CEO.feedbackBudget)?.id || '';
      CEO.feedbackBudget = null;
      status='';topic='';page=0;
    }
    if (!surveys[scope]&&!groups[scope]) scope = '';
    const current = campaigns.find(c => c.id === scope);
    const linked = groups[scope] ? campaigns.filter(c=>c.budget_id===scope.slice(7)).map(c=>c.id) : [scope];
    const subset = scope ? responses.filter(r => linked.includes(r.campaign_id)) : responses;
    const filtered = subset.filter(r => (!status || r.status === status) && (!topic || topic === r.topic));
    const pending = subset.filter(r => r.status !== 'resolved').length;
    const promoters = subset.filter(r => r.score >= 9).length;
    const detractors = subset.filter(r => r.score < 7).length;
    const pages = Math.ceil(filtered.length / perPage);
    page = Math.max(0, Math.min(page, pages - 1));
    const visible = filtered.slice(page * perPage, (page + 1) * perPage);
    const months = Array.from({length:6}, (_, i) => {
      const d = new Date(today + 'T00:00:00Z');
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + i - 5);
      const key = d.toISOString().slice(0,7);
      return {key, label: t(d.toLocaleString('en-GB', {month:'short', timeZone:'UTC'}), (d.getUTCMonth()+1) + '-р сар'),
        rows:subset.filter(r => r.date.startsWith(key))};
    });
    const maximum = Math.max(1, ...months.map(m => m.rows.length));
    const topicData = Object.entries(topics).map(([k, name]) => ({
      k, name, rows: subset.filter(r => r.topic === k)
    })).sort((a,b) => b.rows.length - a.rows.length);
    const labels = {
      create:t('New survey','Судалгаа үүсгэх'),
      links:t('Survey links','Судалгааны холбоос'),
      record:t('Add response','Хариулт нэмэх'),
      upload:t('Import CSV','CSV оруулах'),
      template:t('Download template','Загвар татах'),
      review:t('Review response','Хариулт шалгах'),
      survey:t('Survey','Судалгаа'),
      date:t('Date','Огноо'),
      score:t('Score','Оноо'),
      comment:t('Comment','Санал хүсэлт'),
      note:t('Private follow-up note','Авсан арга хэмжээний дотоод тэмдэглэл'),
      noComment:t('No comment','Тайлбаргүй'),
      privacy:t('Leave out names, contact details and patient information.','Нэр, холбоо барих болон өвчтөний мэдээлэл бүү оруулна уу.'),
      all:t('All surveys','Бүх судалгаа'),
      status:t('Status','Төлөв'),
      topic:t('Topic','Сэдэв')
    };
    const campaignField = `<label>${labels.survey}<select name="id" required>${options(surveys, linked[0])}</select></label>`;
    const q = sel => (root.isConnected ? root : document.querySelector('#content')).querySelector(sel);
    const redraw = () => feedback(ctx);
    const selectScope = id => { scope = id; status = ''; topic = ''; page = 0; redraw(); };
    function form(title, content, button, submit) {
      const box = modal(title, `<form class="stack ovf-form">${content}
        <div role="alert" class="bad" hidden></div>
        <div class="actions"><button class="primary" type="submit">${button}</button></div></form>`);
      const el = box.querySelector('form'), error = el.querySelector('[role="alert"]');
      el.onsubmit = async ev => {
        ev.preventDefault();
        const btn = el.querySelector('button[type=submit]');
        btn.disabled = true;
        error.hidden = true;
        try {
          const data = Object.fromEntries(new FormData(el));
          const result = await submit(data);
          close();
          if (result?.message) toast(result.message);
          if (result?.scope) {
            // Reuse the freshly rendered page and its current state after an action.
            const select = q('[data-ovf-scope]');
            if (select) {
              select.value = result.scope;
              select.dispatchEvent(new Event('change'));
              if (result.share) q('[data-ovf-links]')?.click();
            }
          }
        } catch (err) {
          error.hidden = false;
          error.textContent = err.message || String(err);
        } finally {
          btn.disabled = false;
        }
      };
      return box;
    }
    function create() {
      form(labels.create, `<label>${t('Public survey title','Олон нийтэд харагдах гарчиг')}
          <input required maxlength="120" name="title" placeholder="${t('e.g. Hands-on training','Жишээ нь Дадлага сургалт')}"></label>
        <label>${t('Link to a budget (private)','Төсөвтэй холбох (дотоод)')}
          <select name="budget_id">${options({'':t('General survey or product','Ерөнхий судалгаа эсвэл бүтээгдэхүүн'),...budgets}, '')}</select></label>
        <div class="muted">${t('Anyone with the link can see the title and submit a 0–10 recommendation score, a topic and an optional comment.',
          'Холбоос авсан хүн гарчгийг харж, бусдад санал болгох магадлалаа 0–10 оноогоор үнэлж, сэдэв сонгон санал хүсэлтээ илгээнэ.')}</div>`,
        t('Create survey','Судалгаа үүсгэх'), async data => {
          const result = await act({action:'feedback.create', ...data});
          return {scope:result.id, share:true};
        });
    }
    function links() {
      const box = modal(labels.links, `<div class="stack ovf-form">${campaignField}<div class="stack" data-link></div></div>`);
      const choice = box.querySelector('select'), pane = box.querySelector('[data-link]');
      const show = () => {
        const c = campaigns.find(c => c.id === choice.value);
        const base = s.surveyUrls?.[0] || s.lan || location.origin;
        const url = new URL('/survey.html', base);
        url.hash = c.token || '';
        const local = ['127.0.0.1','[::1]','localhost'].includes(url.hostname);
        pane.innerHTML = `${c.budget_id ? `<div class="muted">${t('Linked budget','Холбосон төсөв')} · ${e(budgets[c.budget_id])}</div>` : ''}
          ${c.token ? `<label>${t('Customer link','Хэрэглэгчийн холбоос')}<input readonly value="${e(url.href)}"></label>
            <div class="actions"><button data-copy class="primary">${t('Copy link','Холбоос хуулах')}</button>
              <a href="${e(url.href)}" target="_blank" rel="noopener noreferrer">${t('Open survey','Судалгааг нээх')} ↗</a></div>
            <div class="muted">${local
              ? t('Only this computer can open this address. Start the office LAN version to share on your network.',
                  'Зөвхөн энэ компьютер дээр нээнэ. Сүлжээнд хуваалцахын тулд Office LAN хувилбарыг ажиллуулна уу.')
              : t('Customers need access to this server while it is running. Anyone with this link can respond without signing in.',
                  'Сервер ажиллаж, хэрэглэгч түүнд холбогдох боломжтой байх шаардлагатай. Холбоос авсан хүн нэвтрэхгүйгээр хариулна.')}</div>`
          : `<div class="muted">${t('The old link is permanently disabled. All responses are retained.',
                                     'Өмнөх холбоос хүчингүй болсон. Хариултууд хадгалагдсан.')}</div>`}
          <div class="actions"><button data-toggle class="${c.token?'danger':'primary'}">${c.token
            ? t('Disable link','Холбоосыг хүчингүй болгох') : t('Create new link','Шинэ холбоос үүсгэх')}</button></div>`;
        if (c.token) pane.querySelector('[data-copy]').onclick = async () => {
          const input = pane.querySelector('input');
          input.select();
          try {
            await navigator.clipboard.writeText(url.href);
            toast(t('Link copied','Холбоос хууллаа'));
          } catch {
            toast(t('Select Copy to copy the highlighted link.','Сонгосон холбоосыг хуулна уу.'));
          }
        };
        const toggle = pane.querySelector('[data-toggle]');
        toggle.onclick = async () => {
          if (c.token && !confirm(t('Permanently disable this link? Existing responses will remain.',
              'Холбоосыг бүрмөсөн хүчингүй болгох уу? Өмнөх хариултууд хадгалагдана.'))) return;
          toggle.disabled = true;
          try {
            await act({action:'feedback.link',id:c.id,active:!c.token});
            close();
            toast(c.token ? t('Link disabled','Холбоос хүчингүй боллоо') : t('New link is ready','Шинэ холбоос бэлэн боллоо'));
            const select = q('[data-ovf-scope]');
            if (select) {
              select.value = c.id;
              select.dispatchEvent(new Event('change'));
              if (!c.token) q('[data-ovf-links]')?.click();
            }
          } catch { toggle.disabled = false; }
        };
      };
      choice.onchange = show;
      show();
    }
    function record() {
      form(labels.record, `${campaignField}<div class="grid2">
        <label>${labels.date}<input name="date" type="date" required value="${today}" max="${today}"></label>
        <label>${labels.score} · 0–10<input required type="number" name="score" min="0" max="10" step="1"></label></div>
        <label>${labels.topic}<select name="topic">${options(topics,'other')}</select></label>
        <label>${labels.comment}<textarea rows="4" maxlength="1200" name="comment"></textarea></label>
        <div class="muted">${labels.privacy}</div>`, labels.record, async data => {
          await act({action:'feedback.record',...data,score:Number(data.score)});
          return {scope:data.id, message:t('Response saved','Хариултыг хадгаллаа')};
        });
    }
    function upload() {
      const box = form(labels.upload, `${campaignField}
        <div class="muted">${t('Use the UTF-8 template with up to 500 responses. Dates use YYYY-MM-DD and scores range from 0 to 10.',
          'UTF-8 загварт 500 хүртэлх хариулт оруулна уу. Огноо YYYY-MM-DD, оноо 0-ээс 10 хүртэл байна.')}
          ${labels.privacy}</div>
        <div class="ovf-example"><code>date,score,topic,comment<br>2025-04-01,9,service,${t('Friendly team','Найрсаг хамт олон')}</code></div>
        <div class="muted">${labels.topic} · course, product, service, value, other</div>
        <div class="actions"><button type="button" data-template>${labels.template}</button></div>
        <label>${t('Choose a CSV file','CSV файл сонгох')}<input type="file" name="file" required accept=".csv,text/csv"></label>
        <div class="muted">${t('Send only new rows. Repeating an identical batch is ignored, but overlapping files can double count responses.',
          'Зөвхөн шинэ мөрүүдийг оруулна уу. Яг ижил багцыг алгасна. Өөр файлд давхардсан хариултууд дахин тоологдоно.')}</div>`, labels.upload,
        async data => {
          if (data.file.size > 1000000) throw Error(t('File exceeds 1 MB.','Файл 1 МБ-аас хэтэрсэн байна.'));
          const content = new TextDecoder('utf-8', {fatal:true}).decode(await data.file.arrayBuffer());
          const result = await act({action:'feedback.import',id:data.id,csv:content});
          return {scope:data.id, message:`${t('Imported','Оруулсан')} ${result.inserted} · ${t('Skipped','Алгассан')} ${result.skipped}`};
        });
      box.querySelector('[data-template]').onclick = () => csv('feedback-template.csv', [['date','score','topic','comment']]);
    }
    function review(r) {
      form(labels.review, `<div><strong>${e(surveys[r.campaign_id])} · ${r.score}/10</strong>
        <div class="muted">${date(r.date)} · ${topics[r.topic]} · ${sources[r.source]}</div></div>
        <div class="ovf-comment">${e(r.comment || labels.noComment)}</div>
        <label>${labels.status}<select name="status">${options(statuses,r.status)}</select></label>
        <label>${labels.note}<textarea rows="4" maxlength="1200" name="note">${e(r.note)}</textarea></label>
        <div class="muted">${labels.privacy}</div>`, t('Save review','Хадгалах'), async data => {
          await act({action:'feedback.update',id:r.id,...data});
          return {message:t('Review saved','Хадгаллаа')};
        });
    }
    const stat = (name, value, hint) => `<div class="kpi"><small>${name}</small><strong>${value}</strong><small>${hint}</small></div>`;
    if (!campaigns.length) {
      root.innerHTML = `<section class="panel stack ovf-start">
        <h2>${t('Collect customer feedback','Хэрэглэгчийн санал хүсэлт цуглуулах')}</h2>
        <p class="muted">${t('Create a survey for a course, event, product or service. Share a link, enter responses or import a CSV file. Only the CEO can review responses.',
          'Сургалт, арга хэмжээ, бүтээгдэхүүн эсвэл үйлчилгээнд зориулан судалгаа үүсгэнэ үү. Холбоос түгээх, хариултыг гараар эсвэл CSV файлаас оруулах боломжтой. Зөвхөн захирал хариултыг харна.')}</p>
        <div class="actions"><button class="primary" data-create>+ ${labels.create}</button></div>
        </section>`;
      q('[data-create]').onclick = create;
      return;
    }
    root.innerHTML = `<div class="stack ovf-work">
      <div class="row"><select data-ovf-scope aria-label="${labels.survey}">${options({'':labels.all,...groups,...surveys},scope)}</select>
        <div class="actions"><button data-ovf-links>${labels.links}</button><button data-create class="primary">+ ${labels.create}</button></div></div>
      ${current ? `<div class="actions"><span class="chip ${current.token?'good':''}">${current.token
        ? t('Link active','Идэвхтэй холбоос') : t('Link disabled','Хаалттай холбоос')}</span>
        <span class="muted">${current.budget_id ? t('Budget','Төсөв')+' · '+e(budgets[current.budget_id]) : t('General survey','Ерөнхий судалгаа')}</span></div>` : ''}
      <div class="grid4">
        ${stat(t('Responses','Хариулт'),num(subset.length),t('All time','Бүх хугацаа'))}
        ${stat(t('Net Promoter Score','Санал болгох индекс'),signed(nps(subset)),`${num(promoters)} ${t('promoters','дэмжигч')} · ${num(detractors)} ${t('detractors','шүүмжлэгч')}`)}
        ${stat(t('Average score','Дундаж оноо'),mean(subset),t('Out of 10','10 онооноос'))}
        ${stat(t('Needs follow-up','Хүлээгдэж буй'),num(pending),`${num(subset.length-pending)} ${t('resolved','шийдвэрлэсэн')}`)}
      </div>
      <div class="grid2">
        <section class="panel"><div class="row"><h2>${t('Monthly feedback','Сарын хариулт')}</h2><span class="muted">NPS</span></div>
          <div class="ovf-metrics">${months.map(m => `<div title="${m.key}"><span>${m.label}</span>
            <i><b style="width:${100*m.rows.length/maximum}%"></b></i><span>${num(m.rows.length)}</span>
            <strong>${signed(nps(m.rows))}</strong></div>`).join('')}</div>
          <small class="muted">${t('NPS equals the percentage scoring 9–10 minus the percentage scoring 0–6.',
            'NPS нь 9–10 оноо өгсөн хүмүүсийн хувиас 0–6 оноо өгсөн хүмүүсийн хувийг хассан дүн.')}</small>
        </section>
        <section class="panel"><div class="row"><h2>${t('Feedback by topic','Сэдвээр')}</h2><span class="muted">${t('Avg. / 10','Дундаж / 10')}</span></div>
          <div class="ovf-metrics ovf-topics">${topicData.map(d => `<div><span>${d.name}</span>
            <i><b style="width:${100*d.rows.length/(subset.length||1)}%"></b></i>
            <span>${num(d.rows.length)}</span><strong>${mean(d.rows)}</strong></div>`).join('')}</div>
          <small class="muted">${t('Each bar shows the share of all responses.','Нийт хариултад эзлэх хувийг харуулав.')}</small>
        </section>
      </div>
      <section class="panel stack">
        <div class="row"><h2>${t('Response inbox','Ирсэн санал хүсэлт')} · ${num(filtered.length)}</h2>
          <div class="actions">
            <button class="small" data-upload>${labels.upload}</button>
            <button class="small" data-export ${filtered.length ? '' : 'disabled'}>${t('Export CSV','CSV татах')}</button>
            <button class="small" data-record>+ ${labels.record}</button>
          </div></div>
        <div class="actions">
          <select data-filter aria-label="${labels.status}">${options({'':t('All statuses','Бүх төлөв'),...statuses},status)}</select>
          <select data-topic aria-label="${labels.topic}">${options({'':t('All topics','Бүх сэдэв'),...topics},topic)}</select>
        </div>
        <div>${visible.map((r,i) => `<div class="ovf-entry">
          <strong class="ovf-score ${r.score>=9?'ovf-high':r.score<7?'ovf-low':''}">${r.score}<small>/10</small></strong>
          <div><div class="ovf-meta muted">${date(r.date)} · ${e(surveys[r.campaign_id])} · ${topics[r.topic]}</div>
            <div class="ovf-comment">${e(r.comment || labels.noComment)}</div></div>
          <div class="actions"><span class="chip ${r.status==='resolved'?'good':''}">${statuses[r.status]}</span>
            <button class="small" data-review="${i}">${t('Review','Шалгах')}</button></div>
        </div>`).join('') || `<div class="muted">${t('No responses for this selection.','Энэ сонголтод хариулт байхгүй.')}</div>`}</div>
        ${pages > 1 ? `<div class="actions"><button data-prev ${page?'':'disabled'}>← ${t('Previous','Өмнөх')}</button>
          <span>${page+1} / ${pages}</span><button data-next ${page+1<pages?'':'disabled'}>${t('Next','Дараах')} →</button></div>` : ''}
      </section></div>`;
    q('[data-create]').onclick = create;
    q('[data-ovf-scope]').onchange = ev => selectScope(ev.target.value);
    q('[data-ovf-links]').onclick = links;
    q('[data-record]').onclick = record;
    q('[data-upload]').onclick = upload;
    q('[data-filter]').onchange = ev => { status = ev.target.value; page = 0; redraw(); };
    q('[data-topic]').onchange = ev => { topic = ev.target.value; page = 0; redraw(); };
    q('[data-export]').onclick = () => csv(`feedback-${today}.csv`,
      [['date','score','topic','comment','survey','budget','status','private_note','source'],
        ...filtered.map(r => [r.date,r.score,r.topic,r.comment,surveys[r.campaign_id],
          budgets[campaigns.find(c => c.id === r.campaign_id)?.budget_id] || '',r.status,r.note,r.source])]);
    root.querySelectorAll('[data-review]').forEach(btn => { btn.onclick = () => review(visible[Number(btn.dataset.review)]); });
    if (pages > 1) {
      q('[data-next]').onclick = () => { page++; redraw(); };
      q('[data-prev]').onclick = () => { page--; redraw(); };
    }
  };
})();
