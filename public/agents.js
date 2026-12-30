(() => {
  'use strict';
  const savedHere=({s,t})=>s.demo?t('Temporary demo · No external delivery','Түр туршилт · Гадагш илгээгээгүй'):
    t('Saved in the CEO workspace · No external delivery','Захирлын ажлын орчинд хадгалсан · Гадагш илгээгээгүй');
  const session = {owner:'', key:'ceo', run:'', source:'', models:[], model:'', prompts:{}};
  CEO.pages.agents = ctx => {
    const {s,id,root,t,esc:e,api,go,icon,date,toast,save,modal,close,refresh}=ctx;
    if(!s.user.admin || s.manager || !s.agents?.runs)return;
    const fixed=ctx.fixed;
    const runs=s.agents.runs.filter(r=>!fixed||r.agent===fixed), posts=s.social.posts;
    const historyCount=fixed?runs.length:s.agents.total;
    const lang=t('en','mn'), $=sel=>root.querySelector(sel);
    const choices = {
      ceo:['map','61,157,215',t('CEO','Захирал'),t('Executive briefing','Удирдлагын тойм'),t('Review overdue priorities and decisions waiting for you.','Хоцорсон ажил, шийдвэр хүлээж буй хүсэлтүүдийг хянана.'),'monthly'],
      hr:['people','39,169,136',t('HR','Хүний нөөц'),t('Team readiness','Багийн бэлтгэл'),t('Find gaps in employee profiles, leave requests and monthly hours.','Ажилтны мэдээлэл, чөлөөний хүсэлт, сарын цагийн бүртгэлийг шалгана.'),'hr'],
      finance:['spend','213,148,48',t('Finance','Санхүү'),t('Budget review','Төсвийн хяналт'),t('Check open budgets, excess spending and draft payroll.','Нээлттэй төсөв, хэтрэлт болон цалингийн нооргийг шалгана.'),'budget'],
      projects:['projects','141,111,226',t('Projects','Төсөл'),t('Project progress','Төслийн явц'),t('Identify unassigned work, missed deadlines and plans without tasks.','Хариуцагчгүй болон хоцорсон ажил, хоосон төлөвлөгөөг олно.'),'projects'],
      courses:['course','58,170,195',t('Courses','Сургалт'),t('Course preparation','Сургалтын бэлтгэл'),t('Check active courses and the next 30 days of preparation.','Сургалтын бэлтгэл, ирэх 30 хоногийн ажлыг шалгана.'),'yearplan'],
      events:['calendar','222,139,108',t('Events','Арга хэмжээ'),t('Event preparation','Арга хэмжээний бэлтгэл'),t('Check active events, overdue tasks and the next 30 days.','Арга хэмжээ, хоцорсон ажил, ирэх 30 хоногийн хуваарийг шалгана.'),'events'],
      social:['social','205,99,154',t('Social','Сошиал'),t('Content review','Нийтлэлийн хяналт'),t('Check your calendar and write a caption for manual review.','Хуваарийг шалгаж, хянуулах нийтлэлийн эх бэлтгэнэ.'),'social']
    };
    if(session.owner!==s.user.id) Object.assign(session,{owner:s.user.id,key:'ceo',run:'',source:'',model:'',models:[],prompts:{}});
    const [requested,linked]=(id||'').split(':');
    if(fixed&&fixed!==session.key)Object.assign(session,{key:fixed,source:'',run:''});
    if(requested==="report")return CEO.pages.agentreports(ctx);
    if(Object.hasOwn(choices,requested)&&(!fixed||requested===fixed))Object.assign(session,{key:requested,run:'',source:posts.some(p=>p.id===linked)?linked:''});
    const stamp=r=>date(r.created)+' · '+new Date(r.created).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Ulaanbaatar'});
    const method=r=>r.model || t('Local check','Дотоод шалгалт');
    const badge=key=>`<span class="ag-badge" style="--ag-rgb:${choices[key][1]}">${icon(choices[key][0])}</span>`;
    function history(){
      const panel=modal(t('Saved reviews','Хадгалсан тайлан'),`<div class="ag-history"><small class="muted">${savedHere(ctx)}</small><small class="muted">${t('Latest reviews','Сүүлийн тайлан')} · ${runs.length} / ${historyCount}</small>
        ${runs.map((r,i)=>`<button data-row="${i}">${badge(r.agent)}<span><b>${e(r.title)}</b><small>${e(stamp(r))} · ${e(method(r))}</small></span>${icon('chevron')}</button>`).join('')}</div>`);
      panel.querySelectorAll('[data-row]').forEach(btn=>btn.onclick=()=>{
        const r=runs[+btn.dataset.row];
        Object.assign(session,{key:r.agent,run:r.id,source:r.source.id||''});close();draw();
      });
    }
    function draw(){
      const key=session.key, [glyph,color,name,title,description,route]=choices[key],social=key==='social';
      const selected=posts.find(r=>r.id===session.source);
      const ownRuns=runs.filter(r=>r.agent===key);
      // Only explicit history selections may display reviews of an older revision.
      const result=ownRuns.find(r=>r.id===session.run)||ownRuns.find(r=>!social||
        (selected?r.source.id===selected.id&&r.source.rev===selected.rev:!r.source.id));
      const stale=result?.source.id&&(!selected||result.source.id!==selected.id||result.source.rev!==selected.rev);
      const canReview=result?.caption&&!stale&&selected?.status==='draft'&&result.source.id===selected.id;
      const token=key+':'+(selected?selected.id+':'+selected.rev:'');
      const model=session.model;
      const draft=t('Caption draft','Нийтлэлийн ноорог');
      const runLabel=model?t('Ask local AI','Дотоод AI-аас асуух'):social?t('Review content','Нийтлэл хянах'):t('Run check','Шалгах');
      root.innerHTML=`<div class="ag-shell stack" style="--ag-rgb:${color}">
        <div class="row"><h1>${fixed?name+' '+t('agent','агент'):t('Agent command center','AI агентын удирдлага')}</h1>
          <div class="actions"><button class="primary" data-connect>${icon('link')}${t('Connect agents','Агент холбох')}</button><button data-history ${runs.length?'':'disabled'}>${icon('versions')}${t('History','Түүх')} · ${historyCount}</button>
            <button data-all ${fixed?'hidden':''}>${icon('list')}${t('Run all checks','Бүгдийг шалгах')}</button></div></div>
        <div class="ag-nav" ${fixed?'hidden':''}>${Object.entries(choices).map(([k,c])=>`<button data-agent="${k}" style="--ag-rgb:${c[1]}" aria-pressed="${k===key}">${badge(k)}${c[2]}</button>`).join('')}</div>
        <div class="ag-grid">
          <form class="panel ag-control">
            <div class="actions">${badge(key)}<h2>${title}</h2></div><p class="muted">${description}</p>
            <label>${t('Review method','Шалгах арга')}
              <select name="model"><option value="">${t('Built-in checks · Offline','Суурилуулсан шалгалт · Офлайн')}</option>
              ${session.models.map(m=>`<option ${m===model?'selected':''} value="${e(m)}">${m.startsWith('Apple Intelligence ·')?'':'Ollama · '}${e(m)}</option>`).join('')}</select></label>
            <button class="ghost small ag-find" type="button" data-models>${icon('ai')}${t('Find local models','Дотоод загвар хайх')}</button>
            ${social?`<label>${t('Use a planned post','Төлөвлөсөн нийтлэл')}<select name="source"><option value="">${t('New topic','Шинэ сэдэв')}</option>${posts.map(p=>`<option value="${e(p.id)}" ${selected?.id===p.id?'selected':''}>${e([p.brand,p.channel,p.title].join(' · '))}</option>`).join('')}</select></label>`:''}
            ${social||model?`<label>${social?t('Caption topic','Нийтлэлийн сэдэв'):t('Your question','Таны асуулт')}<textarea name="prompt" maxlength="1200" rows="3" placeholder="${social?t('e.g. Digital dentistry workshop','Жишээ нь дижитал шүдний сургалт'):t('What should I review first?','Юуг эхэлж хянах вэ?')}">${e(session.prompts[token]||'')}</textarea></label>`:''}
            <small class="muted">${model?t('The local model receives counts, your brief and selected post details. Review its suggestions.','Дотоод загварт тоон үзүүлэлт, асуулт, сонгосон нийтлэлийн мэдээлэл очно. Хариуг хянаарай.'):social?t('Enter a topic for a template caption. Publishing is manual.','Загвараар эх бэлтгэх бол сэдвээ оруулна уу. Нийтлэлийг гараар оруулна.'):t('Rule-based checks use your saved records. Results stay on this computer.','Дүрмийн дагуу бүртгэлийг шалгана. Үр дүн энэ компьютерт хадгалагдана.')}</small>
            <div class="actions"><button class="primary" type="submit">${runLabel}${icon('arrow')}</button>
              <button type="button" data-open>${t('Open app','Апп нээх')}</button></div>
            <small role="status" data-status></small>
          </form>
          <section class="panel ag-report" aria-live="polite">
            <div class="row"><h2>${t('Review','Тайлан')}</h2>${result?`<small class="muted">${e(stamp(result))} · ${e(method(result))}</small>`:`<span class="chip">${t('Ready','Бэлэн')}</span>`}</div>
            ${result?`<div class="ag-facts">${result.facts.map(f=>`<div><b>${e(f.value)}</b><small>${e(f.label)}</small></div>`).join('')}</div>
             ${result.prompt||result.source.title?`<small class="muted">${e(result.prompt||result.source.title)}</small>`:''}
             ${stale?`<small class="bad">${t('This post has changed or was removed. Run a new review to edit the original draft.','Энэ пост өөрчлөгдсөн эсвэл устсан байна. Эх нооргийг засахын тулд дахин хянана уу.')}</small>`:''}
             ${result.caption||result.answer?`<h3>${result.caption?draft:t('Local AI response','Дотоод AI хариу')}</h3><p class="ag-answer">${e(result.caption||result.answer)}</p>`:''}
             <h3>${t('Next steps','Дараагийн алхам')}</h3><div class="ag-steps">${result.steps.map((step,i)=>`<button data-step="${i}"><span>${i+1}</span>${e(step.text)}${icon('arrow')}</button>`).join('')}</div>
             <small class="muted">${savedHere(ctx)}</small>
             <div class="actions">
               ${canReview?`<button class="primary small" data-review-draft>${t('Review in original draft','Эх ноорогт хянах')}</button>`:''}
               ${result.caption?`<button class="${canReview?'':'primary '}small" data-plan>${t('Open as new draft','Шинэ ноорог нээх')}</button>`:''}
               <button class="small" data-export>${icon('download')}${t('Download TXT','TXT татах')}</button></div>`:
             `<div class="ag-empty"><div>${icon(glyph)}</div><h3>${t('Ready for a review','Шалгахад бэлэн')}</h3><p>${t('Run this agent to see the numbers and open each suggested action in its app.','Агентыг ажиллуулж тоон үзүүлэлтийг харна. Зөвлөмж бүрээс тухайн апп руу шилжиж болно.')}</p></div>`}
          </section>
        </div>
      </div>`;
      const form=$('.ag-control'), status=$('[data-status]');
      $('[data-connect]').onclick=()=>go('agentreports',key);
      $('[data-history]').onclick=history;
      $('[data-open]').onclick=()=>go(ctx.app==='home'?'home':route,selected?.id||'');
      root.querySelectorAll('[data-agent]').forEach(btn=>btn.onclick=()=>{
        Object.assign(session,{key:btn.dataset.agent,run:'',source:''});draw();
      });
      form.elements.model.onchange=ev=>{session.model=ev.target.value;draw()};
      if(social)form.elements.source.onchange=ev=>{session.source=ev.target.value;session.run='';draw()};
      if(form.elements.prompt)form.elements.prompt.oninput=ev=>session.prompts[token]=ev.target.value;
      async function work(action) {
        const buttons=root.querySelectorAll('button,select,textarea');
        const active=[...buttons].filter(b=>!b.disabled);
        active.forEach(b=>b.disabled=true);
        status.textContent=t('Working locally…','Шалгаж байна…');
        try {await action()}
        catch(err){status.textContent=err.message}
        finally{active.forEach(b=>b.disabled=false)}
      }
      $('[data-models]').onclick=()=>work(async()=>{
        const {models,notice}=await api({action:'agents.models'});
        if(!form.isConnected)return;
        if(!models.length)throw Error(notice||t('No installed local model found. Built-in checks are available.','Дотоод загвар олдсонгүй. Суурилуулсан шалгалтыг ашиглана уу.'));
        session.models=models;session.model=models[0];draw();
      });
      const run=async all=>{
        const body=all?{action:'agents.all',lang}:{action:model?'agents.generate':'agents.run',lang,model,agent:key,post:selected?.id||'',postRev:selected?.rev,prompt:form.elements.prompt?.value||''};
        await api(body);
        if(!form.isConnected)return;
        session.run='';
        if(all)session.source='';
        await refresh();
        toast((all?t('Seven reviews · ','Долоон тайлан · '):'')+savedHere(ctx));
      };
      form.onsubmit=ev=>{ev.preventDefault();work(()=>run(false))};
      $('[data-all]').onclick=()=>work(()=>run(true));
      if(result){
        root.querySelectorAll('[data-step]').forEach(btn=>btn.onclick=()=>{
          const step=result.steps[+btn.dataset.step];
          if(fixed==='finance'&&step.route==='monthly')go('costs');
          else go(step.route,step.id);
        });
        if(canReview)$('[data-review-draft]').onclick=()=>go('social','review-caption:'+result.id);
        if(result.caption)$('[data-plan]').onclick=()=>go('social','new-caption:'+result.id);
        $('[data-export]').onclick=()=>{
          save('Oyudent-'+key+'-'+result.date+'.txt',
            [result.title,stamp(result),method(result),savedHere(ctx),...result.facts.map(f=>f.label+' · '+f.value),result.prompt,
             result.caption||result.answer,...result.steps.map(step=>step.text)].filter(Boolean).join('\n'),'text/plain;charset=utf-8');
          toast(t('Download requested. Check your browser’s downloads. Nothing was sent.','Татах хүсэлт өглөө. Хөтчийн татсан файлыг шалгана уу. Гадагш илгээгээгүй.'));
        };
      }
    }
    draw();
  };
})();

// The handoff runs one committed check per request. A page change pauses the next step.
(()=>{
  'use strict';
  let last={};
  const titles=t=>({ceo:t('CEO','Захирал'),hr:t('HR','Хүний нөөц'),finance:t('Finance','Санхүү'),
    projects:t('Projects','Төсөл'),courses:t('Courses','Сургалт'),events:t('Events','Арга хэмжээ'),
    social:t('Social','Сошиал'),report:t('Report','Тайлан')});
  const inboxTitle=t=>t('Report inbox','Тайлангийн хайрцаг');
  const destination=({s,t})=>s.demo?
    t('Temporary demo inbox. These reports disappear when the demo server stops. Nothing is sent.','Туршилтын серверийг зогсооход эдгээр тайлан устана. Гадагш илгээхгүй.'):
    t('Reports stay in this CEO workspace on the host computer. No email or messages are sent.','Тайлан энэ компьютерийн захирлын ажлын орчинд хадгалагдана. Имэйл эсвэл зурвас илгээхгүй.');
  const noDelivery=t=>t('No external delivery','Гадагш илгээгээгүй');
  const downloads=t=>t('Downloads save a copy through your browser. They do not send the report.','Татахад хөтөч тайлангийн хуулбарыг хадгална. Тайланг гадагш илгээхгүй.');
  const stamp=(time,date)=>date(time)+' · '+new Date(time).toLocaleTimeString('en-GB',{timeZone:'Asia/Ulaanbaatar',hour12:false});
  CEO.pages.reportinbox=ctx=>{
    const {s,root,icon,esc:e,t,go,api,date,toast}=ctx;
    if(!s.user.admin||s.manager||!s.agents?.connections)return;
    const names=titles(t),count=s.agents.connectionCount??s.agents.connections.length;
    const statuses={ready:t('Paused','Түр зогссон'),complete:t('Completed','Дууссан'),failed:t('Failed','Амжилтгүй')};
    const pages=[{connections:s.agents.connections,more:count>s.agents.connections.length}];
    let index=0;
    root.innerHTML=`<div class="ag-shell ag-inbox stack">
      <div class="row"><h1>${inboxTitle(t)}</h1>
        <button class="primary" data-new-report>${icon('link')}${t('Connect agents','Агент холбох')}</button></div>
      <div class="ag-destination">${icon('lock')}<div><b>${t('CEO only','Зөвхөн захирал')}</b>
        <p>${destination(ctx)} ${downloads(t)}</p></div></div>
      <section class="panel stack"><div class="row"><h2>${t('Connected reviews','Нэгтгэсэн тайлан')}</h2>
        <small class="muted">${s.agents.reportCount} ${t('completed','дууссан')} · ${count-s.agents.reportCount} ${t('unfinished','дуусаагүй')}</small></div>
        <div data-inbox-list></div>
        <div class="row"><small class="muted">${t('Single reviews are in Command center → History.','Дан тайланг Удирдлагын төв → Түүх хэсгээс харна уу.')}</small>
          <button class="ghost small" data-center>${t('Command center','Удирдлагын төв')}${icon('arrow')}</button></div>
      </section>
      <div data-recap-index></div>
    </div>`;
    root.querySelector('[data-center]').onclick=()=>go('agents');
    root.querySelector('[data-new-report]').onclick=()=>go('agentreports');
    const results=root.querySelector('[data-inbox-list]');
    function show(){
      const page=pages[index];
      results.innerHTML=page.connections.length?`<div class="ag-inbox-items">${page.connections.map(job=>{
        const [a,b]=job.nodes;
        const summary=job.report?.insight||t('Open to review progress and resume.','Явцыг хянаж, үргэлжлүүлэхийн тулд нээнэ үү.');
        return `<button data-open-report="${job.id}">
          <span class="ag-inbox-main"><b>${names[a.agent]} → ${names[b.agent]}</b>
            <small>${e(stamp(job.updated||job.created,date))} UBT · ${job.report?.answer?t('Local AI summary included','Дотоод AI тоймтой'):t('Built-in checks','Дотоод шалгалт')}</small>
            <span>${e(summary)}</span></span>
          <span class="ag-inbox-status"><span class="chip ${job.status==='failed'?'bad':job.report?'good':''}">${statuses[job.status]}</span>
            <small>${noDelivery(t)}</small></span>${icon('chevron')}</button>`;
      }).join('')}</div>
      <div class="row ag-inbox-pager" ${!index&&!page.more?'hidden':''}>
        <button class="small" data-newer ${!index?'disabled':''}>${t('Newer','Шинэ')}</button>
        <span>${t('Page','Хуудас')} ${index+1}</span>
        <button class="small" data-older ${page.more?'':'disabled'}>${t('Older','Өмнөх')}</button>
      </div>`:`<div class="ag-empty">${icon('list')}<h3>${t('No combined reports yet','Нэгтгэсэн тайлан алга')}</h3>
         <p>${t('Choose two agents to create the first report here.','Хоёр агент сонгоод эхний тайлангаа гаргана уу.')}</p></div>`;
      results.querySelectorAll('[data-open-report]').forEach(b=>b.onclick=()=>go('agentreports',b.dataset.openReport));
      if(!page.connections.length)return;
      results.querySelector('[data-newer]').onclick=()=>{if(index>0){index--;show()}};
      results.querySelector('[data-older]').onclick=async()=>{
        results.querySelectorAll('.ag-inbox-pager button').forEach(b=>b.disabled=true);
        try{
          if(!pages[index+1])pages.push(await api({action:'agents.connections',before:page.connections[page.connections.length-1].id}));
          if(pages[index+1].connections.length)index++;else page.more=false;
        }catch(err){toast(err.message)}
        finally{if(root.isConnected)show()}
      };
    }
    show();
    CEO.recapIndex?.(ctx);
  };
  CEO.pages.agentreports=async ctx=>{
    const {s,root,id,icon,esc:e,t,go,api,date,save,toast,refresh}=ctx;
    if(!s.user.admin||s.manager||!s.agents?.connections)return;
    const names=titles(t);
    const glyphs={ceo:'map',hr:'people',finance:'spend',projects:'projects',courses:'course',events:'calendar',social:'social',report:'list'};
    const keys=Object.keys(names).filter(k=>k!=='report');
    const list=s.agents.connections.slice();
    const q=sel=>root.querySelector(sel);
    const when=time=>stamp(time,date);
    const pair=j=>j.nodes.slice(0,2).map(x=>names[x.agent]).join(' → ');
    const stateName={ready:t('Paused','Түр зогссон'),complete:t('Completed','Дууссан'),failed:t('Failed','Амжилтгүй'),
      running:t('Running','Ажиллаж байна'),next:t('Next','Дараагийнх'),waiting:t('Waiting','Хүлээж байна')};
    const descriptions={
      ceo:t('Check monthly priorities and pending decisions','Сарын ажил, шийдвэрийг шалгах'),
      hr:t('Review staffing, leave and timesheets','Хүний нөөц, чөлөө, цагийн бүртгэл хянах'),
      finance:t('Check approvals and monthly task payments','Баталсан төсөв, сарын төлбөр хянах'),
      courses:t('Review course preparation and payments','Сургалтын бэлтгэл, төлбөр хянах'),
      events:t('Review event preparation and payments','Арга хэмжээний бэлтгэл, төлбөр хянах'),
      projects:t('Check milestones and open tasks','Төсөл, нээлттэй ажил шалгах'),
      social:t('Check publishing deadlines and reviews','Постын хугацаа, хяналтыг шалгах'),
      report:t('Combine both reviews and rank actions','Хоёр тайланг нэгтгэж, ажлыг эрэмбэлэх')
    };
    if(last.owner!==s.user.id)last={owner:s.user.id};
    let more=(s.agents.connectionCount??0)>list.length, cursor=list[list.length-1]?.id;
    if(/^[a-f0-9-]{36}$/i.test(id)){
      if(!list.some(j=>j.id===id)){
        root.textContent=t('Opening saved report…','Хадгалсан тайланг нээж байна…');
        try{
          const {connection}=await api({action:'agents.connection',id});
          if(!root.isConnected)return;
          list.unshift(connection);
        }catch(err){
          if(root.isConnected){toast(err.message);go('reportinbox')}
          return;
        }
      }
      last.id=id;
    }
    let job=list.find(j=>j.id===last.id)||list[0];
    let first=keys.includes(id)?id:job?.nodes[0].agent||'courses';
    let second=keys.includes(id)?(id==='finance'?'courses':'finance'):job?.nodes[1].agent||'finance';
    let busy=false;
    const opts=(selected,skip)=>keys.filter(k=>k!==skip).map(k=>`<option value="${k}" ${k===selected?'selected':''}>${names[k]}</option>`).join('');
    const retry=t('Retry failed step','Алдаатай алхмыг давтах');
    const resume=t('Resume','Үргэлжлүүлэх');
    const labels=[t('First agent','Эхний агент'),t('Second agent','Хоёр дахь агент'),t('Report agent','Тайлангийн агент')];
    root.innerHTML=`<div class="ag-shell stack ag-connections">
      <div class="row"><h1>${labels[2]}</h1><div class="actions">
        <button data-inbox>${icon('list')}${inboxTitle(t)}</button>
        <button data-back>${icon('agents')}${t('Command center','Удирдлагын төв')}</button></div></div>
      <div class="ag-destination">${icon('lock')}<div><b>${t('Saved in','Хадгалах байршил')} · ${t('AI agents','AI агентууд')} → ${inboxTitle(t)}</b><p>${destination(ctx)}</p></div></div>
      <section class="panel stack"><div class="row"><h2>${t('Connect two agents','Хоёр агент холбох')}</h2>
        <span class="chip">${t('Built-in checks · Offline','Суурилуулсан шалгалт · Офлайн')}</span></div>
        <form class="ag-pair"><label>${labels[0]}<select name="first">${opts(first)}</select></label>
          ${icon('arrow')}<label>${labels[1]}<select name="second">${opts(second,first)}</select></label>
          ${icon('arrow')}<button class="primary" type="submit">${icon('list')}${t('Create report','Тайлан гаргах')}</button></form>
        <small class="muted">${t('The first agent saves its findings. The second compares them with its own check. The report agent combines both and suggests what to review first.','Эхний агент дүгнэлтээ хадгална. Хоёр дахь агент өөрийн шалгалттай харьцуулна. Тайлангийн агент үр дүнг нэгтгэж, юу эхэлж шалгахыг санал болгоно.')}</small>
      </section>
      <div class="row"><h2>${t('Activity','Ажлын явц')}</h2><div class="actions"><select data-saved aria-label="${t('Saved connections','Хадгалсан холболт')}"></select>
        <button class="small" data-older>${t('Older','Өмнөх')}</button></div></div>
      <div class="stack" data-live aria-live="polite"></div>
    </div>`;
    const form=q('form'),saved=q('[data-saved]'),live=q('[data-live]');
    q('[data-back]').onclick=()=>go('agents',first);
    q('[data-inbox]').onclick=()=>go('reportinbox');
    form.elements.first.onchange=()=>{
      first=form.elements.first.value;
      if(first===second)second=first==='finance'?'courses':'finance';
      form.elements.second.innerHTML=opts(second,first);
      render();
    };
    form.elements.second.onchange=()=>{second=form.elements.second.value;render()};
    const lock=value=>{
      busy=value;
      root.querySelectorAll('.ag-pair select,.ag-pair button,[data-saved],[data-older]').forEach(b=>b.disabled=value);
    };
    saved.onchange=()=>{
      job=list.find(j=>j.id===saved.value);last.id=job.id;
      first=job.nodes[0].agent;second=job.nodes[1].agent;
      form.elements.first.value=first;form.elements.second.innerHTML=opts(second,first);
      render();
    };
    q('[data-older]').onclick=async()=>{
      lock(true);
      try{
        const res=await api({action:'agents.connections',before:cursor});
        list.push(...res.connections.filter(item=>!list.some(j=>j.id===item.id)));more=res.more;
        if(res.connections.length){
          cursor=res.connections[res.connections.length-1].id;
          job=res.connections[0];last.id=job.id;
          first=job.nodes[0].agent;second=job.nodes[1].agent;
          form.elements.first.value=first;form.elements.second.innerHTML=opts(second,first);
        }
      }catch(err){toast(err.message)}
      finally{lock(false);render()}
    };
    const stepName=(n,i)=>n.status==='complete'?'complete':job?.index===i&&busy?'running':n.status==='failed'?'failed':i===(job?.index||0)+(busy?1:0)?'next':'waiting';
    function render(){
      saved.hidden=!list.length;q('[data-older]').hidden=!more;
      saved.innerHTML=list.map(j=>`<option value="${j.id}" ${j.id===job?.id?'selected':''}>${e(pair(j))} · ${e(when(j.created))} · ${busy&&job===j&&job.status!=='complete'?stateName.running:stateName[j.status]}</option>`).join('');
      const nodes=job?.nodes||[first,second,'report'].map(agent=>({agent,status:'waiting'}));
      const report=job?.report;
      live.innerHTML=`<div class="ag-track">${nodes.map((n,i)=>{
        const state=stepName(n,i);
        return `<article class="panel" data-stage="${state}"><div class="row"><b>${icon(glyphs[n.agent])}${i+1}. ${names[n.agent]}</b><small class="chip">${stateName[state]}</small></div>
          <p>${e(n.summary||descriptions[n.agent])}</p>
          ${n.completed?`<small class="muted">${e(when(n.completed))} · UBT</small>`:''}
          ${n.inputs?.length?`<small class="ag-inputs">${icon('link')}${t('Received from','Ирүүлсэн агент')} ${nodes.slice(0,i).map(x=>names[x.agent]).join(' + ')}</small>`:''}
          ${n.failed?`<small class="bad">${stateName.failed} · ${e(when(n.failed))} · ${t('Attempts','Оролдлого')} ${n.attempts}</small>`:''}
          ${n.id?`<details><summary>${t('Run ID','Дугаар')}</summary><code>${e(n.id)}</code></details>`:''}
        </article>`;
      }).join('')}</div>
      ${job&&!busy&&!report?`<div class="row panel"><p>${job.status==='failed'?t('The step failed. Earlier checks were saved. Retry or start a new report.','Энэ алхам амжилтгүй болсон. Өмнөх шалгалтууд хадгалагдсан. Дахин оролдох эсвэл шинэ тайлан гаргана уу.'):t('An unfinished report is saved on this device.','Дуусаагүй тайлан төхөөрөмж дээр хадгалагдсан.')}</p><button data-resume>${job.status==='failed'?retry:resume}</button></div>`:''}
      ${report?`<section class="panel stack ag-combined">
        <div class="row"><h2>${e(pair(job))}</h2><div class="actions"><button class="small" data-download>${icon('download')}${t('Download TXT','TXT татах')}</button><button class="small" data-json>${t('Download JSON','JSON татах')}</button></div></div>
        <div class="row"><b class="good">${inboxTitle(t)} · ${noDelivery(t)}</b><small class="muted">${downloads(t)}</small></div>
        <p class="ag-insight">${e(report.insight)}</p>
        ${report.answer?`<div class="stack"><h3>${t('Local AI summary','Дотоод AI тойм')}</h3>
           <small class="muted">${e(report.model)} · ${e(when(report.generated))} UBT</small><p class="ag-answer">${e(report.answer)}</p></div>`:
          `<div class="stack"><div class="actions" data-model-area><button class="small" data-find>${icon('ai')}${t('Find local models','Дотоод загвар хайх')}</button>
             <small class="muted">${t('Optional local AI summary. Only the figures and review titles go to the selected model on this computer. The summary stays with this report.','Дотоод AI тоймыг хүсвэл нэмж болно. Энэ компьютерийн загвар зөвхөн тоон мэдээлэл, гарчгийг авна. Тойм тайлантай хамт хадгалагдана.')}</small></div>
             <small role="status" data-ai-status hidden></small></div>`}
        <div class="ag-sources">${report.sources.map(r=>`<article><h3>${e(r.title)}</h3><dl>${r.facts.map(f=>`<div><dt>${e(f.label)}</dt><dd>${e(f.value)}</dd></div>`).join('')}</dl></article>`).join('')}</div>
        <h3>${t('Recommended actions','Санал болгож буй ажил')}</h3>
        <div class="ag-steps">${report.steps.map((step,i)=>`<button data-next="${i}"><span>${i+1} · ${names[step.agent]}</span>${e(step.text)}${icon('arrow')}</button>`).join('')}</div>
        <small class="muted">${t('This review does not approve spending, change tasks or publish posts.','Энэ шалгалтаар зардал батлахгүй, ажил өөрчлөхгүй, пост нийтлэхгүй.')}</small>
      </section>`:''}`;
      if(q('[data-resume]'))q('[data-resume]').onclick=()=>run(job);
      if(!report)return;
      if(!report.answer)q('[data-find]').onclick=async()=>{
        const msg=q('[data-ai-status]'),area=q('[data-model-area]');
        const start=async(fn,label)=>{
          lock(true);
          area.querySelectorAll('button,select').forEach(b=>b.disabled=true);
          msg.hidden=false;msg.textContent=label;
          try{await fn();msg.hidden=true}
          catch(err){msg.textContent=err.message}
          finally{
            lock(false);
            area.querySelectorAll('button,select').forEach(b=>b.disabled=false);
          }
        };
        await start(async()=>{
          const {models,notice}=await api({action:'agents.models'});
          if(!models.length)throw Error(notice||t('No local model is available.','Дотоод загвар алга.'));
          area.innerHTML=`<select aria-label="${t('Local model','Дотоод загвар')}">${models.map(m=>`<option>${e(m)}</option>`).join('')}</select>
            <button class="small">${icon('ai')}${t('Ask local AI','Дотоод AI-аас асуух')}</button>`;
          area.querySelector('button').onclick=()=>start(async()=>{
            const reply=await api({action:'agents.generate',agent:'report',id:job.id,rev:job.rev,model:area.querySelector('select').value});
            if(!root.isConnected)return;
            list[list.indexOf(job)]=reply.connection;job=reply.connection;
            render();
          },t('Writing a local summary…','Тойм бэлтгэж байна…'));
        },t('Checking this device…','Төхөөрөмжийг шалгаж байна…'));
      };
      live.querySelectorAll('[data-next]').forEach(b=>b.onclick=()=>{
        const step=report.steps[Number(b.dataset.next)];go(step.route,step.id);
      });
      const name='Oyudent-Report-'+job.id.slice(0,8);
      const download=(suffix,content,mime)=>{
        save(name+suffix,content,mime);
        toast(t('Download requested. Check your browser’s downloads. Nothing was sent.','Татах хүсэлт өглөө. Хөтчийн татсан файлыг шалгана уу. Гадагш илгээгээгүй.'));
      };
      q('[data-download]').onclick=()=>{
        const lines=['Oyudent CEO · '+pair(job),when(job.updated)+' UBT · '+job.id,inboxTitle(t)+' · '+noDelivery(t),destination(ctx),'',report.summary,report.insight];
        if(report.answer)lines.push('',t('Local AI summary','Дотоод AI тойм')+' · '+report.model+' · '+when(report.generated)+' UBT',report.answer);
        for(const r of report.sources)lines.push('',r.title+' · '+when(r.created)+' UBT',r.id,...r.facts.map(f=>f.label+' · '+f.value),r.summary);
        lines.push('',t('Recommended actions','Санал болгож буй ажил'),...report.steps.map((r,i)=>(i+1)+'. '+names[r.agent]+' · '+r.text));
        download('.txt','\ufeff'+lines.join('\r\n'),'text/plain;charset=utf-8');
      };
      q('[data-json]').onclick=()=>download('.json',JSON.stringify({...job,export:{method:'manual_download',demo:!!s.demo}},null,2),'application/json');
    }
    async function run(start){
      if(busy)return;
      lock(true);
      try{
        if(!start){
          const reply=await api({action:'agents.connect',first,second,lang:t('en','mn')});
          if(!root.isConnected)return;
          job=reply.connection;list.unshift(job);last.id=job.id;
        }
        while(root.isConnected&&job.status!=='complete'){
          render();
          const reply=await api({action:'agents.advance',id:job.id,rev:job.rev});
          list[list.indexOf(job)]=reply.connection;job=reply.connection;
          if(job.status==='failed')break;
        }
        if(root.isConnected&&job.status==='complete'){
          toast(inboxTitle(t)+' · '+noDelivery(t));
          if(!start||s.agents.connections.some(j=>j.id===job.id))await refresh();
        }
      }catch(err){
        if(root.isConnected){toast(err.message);await refresh()}
      }finally{if(root.isConnected){lock(false);render()}}
    }
    form.onsubmit=ev=>{ev.preventDefault();run()};
    render();
  };
})();

