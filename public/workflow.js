/* Business workflow. The server validates every transition and every department link. */
(() => {
  'use strict';
  const selected = {};
  const uuid = (rows, id) => rows.find(r => r.id === id);
  const rev = x => x ? {id:x.id, rev:x.rev} : {};
  for (const route of ['proposals','projects','meetings','agreements']) {
    CEO.pages[route] = ctx => render(route,ctx);
  }

  function render(route,ctx) {
    const {s,root,t,esc:e,money,num,date,today,act,api,save,modal,close,toast,go,icon,csv}=ctx;
    const w=s.workflow, me=s.user.id, ceo=s.user.admin;
    const {proposals,projects,tasks,meetings,agreements,reviewers}=w;
    const mine=(...ids)=>ceo||ids.includes(me);
    const user=id=>uuid(s.people,id);
    const who=id=>e(user(id)?.name||t('Inactive user','Идэвхгүй ажилтан'));
    const personList=(dept,includeCEO=true)=>s.people.filter(p=>p.admin?includeCEO:p.dept===dept);
    const myProjects=projects.filter(p=>mine(p.owner));
    const myDepts=ceo?[...new Set([...s.people.map(p=>p.dept),...s.requests.map(b=>b.plan.dept),...proposals.map(p=>p.dept)])]:[s.user.dept];
    const title={
      proposals:t('Business proposals','Бизнес санал'), projects:t('Projects','Төслүүд'),
      meetings:t('Meetings','Уулзалт'), agreements:t('Agreement drafts','Гэрээний төсөл')
    };
    const captions={
      proposals:t('Review expected returns and risks. Budget decisions stay separate.','Хүлээгдэж буй өгөөж болон эрсдэлийг хянана. Төсвийг тусад нь батална.'),
      projects:t('Approved proposals become projects with owners, milestones and outcomes.','Баталсан санал бүр хариуцагч, ажил, үр дүн бүхий төсөл болно.'),
      meetings:t('Keep minutes and turn decisions into assigned tasks.','Уулзалтын тэмдэглэл хөтөлж, шийдвэр бүрд ажил хуваарилна.'),
      agreements:t('Generate unsigned documents for review from approved projects.','Баталсан төслөөс гарын үсэг зураагүй гэрээний төсөл үүсгэнэ.')
    };
    const create={
      proposals:t('New proposal','Шинэ санал'),projects:t('New proposal','Шинэ санал'),
      meetings:t('New meeting','Шинэ уулзалт'),agreements:t('New draft','Шинэ төсөл')
    };
    const labels={
      department:t('Department review','Хэлтэс хянах'),ceo:t('CEO review','Захирал хянах'),
      revision:t('Changes requested','Засвар шаардсан'),approved:t('Approved','Баталсан'),rejected:t('Rejected','Татгалзсан'),
      active:t('Active','Хэрэгжиж буй'),completed:t('Completed','Дууссан'),draft:t('Draft','Ноорог'),
      submitted:t('Submitted','Илгээсэн'),resubmitted:t('Resubmitted','Дахин илгээсэн'),routed:t('Reviewer changed','Хянагч өөрчлөгдсөн'),
      forward:t('Forwarded to CEO','Захиралд илгээсэн'),meeting:t('Minutes','Тэмдэглэл')
    };
    const actions={
      approved:t('Approve proposal','Санал батлах'),rejected:t('Reject','Татгалзах'),
      forward:t('Send to CEO','Захиралд илгээх'),revision:t('Request changes','Засвар хүсэх')
    };
    const due=t('Due date','Дуусах огноо'), ownerText=t('Owner','Хариуцагч'), deptText=t('Department','Хэлтэс');
    const departmentNote=t('This record is shared with the department and the CEO.','Бүртгэл нь тухайн хэлтэс болон захиралд харагдана.');
    const projectText=t('Project','Төсөл'),edit=t('Edit','Засах'),termText=t('Terms and responsibilities','Нөхцөл ба үүрэг');
    const scopeText=t('Scope and deliverables','Ажлын хүрээ, үр дүн'),reviewDate=t('Review date','Хянах огноо');
    const record=(k,id)=>uuid(w[k],id);
    const btn=(action,text,cls='small',id='',key='')=>
      `<button type="button" class="${cls}" data-wfa="${action}" data-wfid="${e(id)}" data-wfk="${key}">${text}</button>`;
    const link=(key,id,text)=>btn('link',e(text)+icon('arrow'),'small ghost',id,key);
    const pair=(k,v)=>`<div><small class="muted">${k}</small><b>${v}</b></div>`;
    const section=(k,v)=>v?`<section class="wf-note"><h3>${k}</h3><p>${e(v)}</p></section>`:'';
    const day=(v,done=false)=>`<span class="${!done&&v<today?'bad':''}">${date(v)}</span>`;
    const chip=key=>`<span class="chip ${['approved','completed'].includes(key)?'good':['revision','rejected'].includes(key)?'bad':''}">${labels[key]}</span>`;
    const options=(pairs,value='')=>pairs.map(([k,v])=>`<option value="${e(k)}"${k===value?' selected':''}>${e(v)}</option>`).join('');
    const choices=(rows,key='title')=>rows.map(row=>[row.id,row[key]]);
    const optNone=[['',t('None','Байхгүй')]];
    const personOptions=(dept,id,admin=true)=>options(choices(personList(dept,admin),'name'),id);
    const departmentSelect=(dept=s.user.dept)=>select('dept',deptText,options(myDepts.map(d=>[d,d]),dept));
    const input=(name,label,value='',type='text',required=true,extra='')=>
      `<label>${label}<input name="${name}" type="${type}" value="${e(value)}" ${required?'required':''} ${type==='text'?'maxlength="240"':type==='number'?'min="0" max="9007199254740991" step="1"':''} ${extra}></label>`;
    const select=(name,label,opts,required=true)=>`<label>${label}<select name="${name}" ${required?'required':''}>${opts}</select></label>`;
    const note=(name,label,value='',max=2000,required=true)=>`<label>${label}<textarea name="${name}" maxlength="${max}" ${required?'required':''}>${e(value)}</textarea></label>`;
    const message=(txt)=>`<p class="muted">${txt}</p>`;
    const addTaskText=t('Add task','Ажил нэмэх');
    function form(heading,html,action,base={},confirm=t('Save','Хадгалах'),after=null) {
      const box=modal(heading,`<form class="wf-form stack">${html}
        <div class="actions"><button type="submit" class="primary">${confirm}</button>
        <button type="button" data-cancel>${t('Cancel','Цуцлах')}</button></div></form>`);
      const node=box.querySelector('form');
      node.querySelector('[data-cancel]').onclick=close;
      node.onsubmit=async event=>{
        event.preventDefault();
        const submit=node.querySelector('[type=submit]');
        if(submit.disabled)return;
        const values=Object.fromEntries(new FormData(node));
        for(const name of ['cost','income','contacts','value','rev'])if(name in values)values[name]=Number(values[name]);
        submit.disabled=true;
        try{
          const res=await act({action:'workflow.'+action,...values,...base});
          close();
          if(after)after(res);
          toast(t('Saved','Хадгалсан'));
        }catch{submit.disabled=false}
      };
      return node;
    }
    function proposalForm(x){
      const d=x?.dept||s.user.dept;
      const fixed=x?input('dept',deptText,d,'text',true,'readonly'):departmentSelect(d);
      const box=form(x?t('Revise proposal','Санал засах'):create.proposals,
        `${message(departmentNote)}${input('title',t('Proposal title','Саналын нэр'),x?.title)}
        <div class="grid2">${fixed}${select('owner',t('Project owner','Төслийн хариуцагч'),'')}
        ${select('goal',t('Company goal','Байгууллагын зорилго'),options([...optNone,...choices(s.strategy.goals)],x?.goal),false)}
        ${input('due',due,x?.due,'date')}</div>
        ${note('summary',t('What should we do and why?','Юу хийх, ямар үндэслэлтэй вэ?'),x?.summary,4000)}
        ${note('benefit',t('Expected benefit and how to measure it','Хүлээгдэж буй үр ашиг, хэмжих арга'),x?.benefit)}
        ${note('risks',t('Risks and mitigation (optional)','Эрсдэл ба бууруулах арга (заавал биш)'),x?.risks,2000,false)}
        ${select('budget',t('Link a department budget','Хэлтсийн төсөв холбох'),'',false)}
        <small class="muted" data-wf-budget></small>
        <div class="grid3">${input('cost',t('Estimated cost · ₮','Зардал · ₮'),x?.cost??0,'number')}
        ${input('income',t('Expected revenue · ₮','Орлого · ₮'),x?.income??0,'number')}
        ${input('contacts',t('New contacts','Шинэ харилцагч'),x?.contacts??0,'number')}</div>
        ${x?note('changes',t('What changed?','Юу өөрчлөгдсөн бэ?'),'',1200):''}
        <div class="wf-hint" data-wf-to></div>`,'proposal',rev(x),t('Submit for review','Хянуулах'),res=>go('proposals',res.id));
      const el=box.elements;
      function update(){
        const dept=el.namedItem('dept').value;
        el.namedItem('owner').innerHTML=personOptions(dept,x?.owner||me);
        el.namedItem('budget').innerHTML=options([...optNone,...s.requests.filter(b=>b.plan.dept===dept)
          .map(b=>[b.id,b.plan.title+' · '+labels[b.status]])],x?.budget);
        const reviewer=user(reviewers.find(r=>r.dept===dept)?.reviewer);
        const name=reviewer&&reviewer.id!==(x?.author||me)?reviewer.name+' → CEO':'CEO';
        box.querySelector('[data-wf-to]').textContent=t('Review path','Хянах дараалал')+' · '+name;
        costMode();
      }
      function costMode(){
        const linked=!!el.namedItem('budget').value;
        el.namedItem('cost').disabled=linked;
        el.namedItem('cost').closest('label').hidden=linked;
        box.querySelector('[data-wf-budget]').textContent=linked?t('Uses the requested budget total. The budget requires a separate decision.','Хүссэн төсвийн дүнг ашиглана. Төсвийг тусад нь батална.'):'';
      }
      el.namedItem('dept').onchange=update;
      el.namedItem('budget').onchange=costMode;update();
    }
    function delegateForm(){
      const box=form(t('Department reviewers','Хэлтсийн хянагч'),
        `${message(t('Choose a first reviewer. The CEO makes the final decision. Own proposals go directly to the CEO. Changing a reviewer reroutes proposals still waiting for department review.',
        'Эхний хянагчийг сонгоно. Захирал эцсийн шийдвэр гаргана. Хянагчийн өөрийн санал захиралд шууд очно. Хянагч өөрчлөхөд хэлтсийн хяналтад буй саналууд шилжинэ.'))}
        ${departmentSelect(myDepts.find(d=>personList(d,false).length)||s.user.dept)}
        ${select('reviewer',t('First reviewer','Эхний хянагч'),'',false)}<input type="hidden" name="rev">`,'reviewer');
      const set=()=>{
        const d=box.elements.namedItem('dept').value;
        const r=reviewers.find(o=>o.dept===d);
        box.elements.namedItem('reviewer').innerHTML=options([['',t('Directly to CEO','Захиралд шууд')],...choices(personList(d,false),'name')],r?.reviewer);
        box.elements.namedItem('rev').value=r?.rev||0;
      };
      box.elements.namedItem('dept').onchange=set;set();
    }
    function decisionForm(x,decision){
      const required=['rejected','revision'].includes(decision);
      form(actions[decision],`<h3>${e(x.title)}</h3>
       ${decision==='approved'?message(t('Creates a project. No budget is approved and no money is transferred.','Төсөл үүснэ. Төсөв батлахгүй, мөнгө шилжүүлэхгүй.')):''}
       ${note('note',required?t('Reason and feedback','Шалтгаан, санал'):t('Comments (optional)','Тайлбар (заавал биш)'),'',2000,required)}`,
       'decision',{...rev(x),decision},actions[decision]);
    }
    function projectForm(x,mode){
      const completed=mode==='finish';
      const heading=completed?t('Complete project','Төсөл дуусгах'):mode==='reopen'?t('Reopen project','Төсөл дахин нээх'):t('Update project','Төсөл шинэчлэх');
      form(heading,`<h3>${e(x.title)}</h3>
        ${ceo?select('owner',ownerText,personOptions(x.dept,x.owner)):''}
        ${input('due',due,x.due,'date')}
        ${note('outcome',completed?t('Results and next steps','Үр дүн ба дараагийн алхам'):t('Progress notes','Явцын тэмдэглэл'),x.outcome,3000,completed)}`,
        'project',{...rev(x),status:completed?'completed':'active'},heading);
    }
    function taskForm(project,meeting,task){
      const item=meeting||project;
      form(task?edit:addTaskText,`<h3>${e(item.title)}</h3>
        ${input('title',t('Task','Ажил'),task?.title)}
        ${select('owner',ownerText,personOptions(item.dept,task?.owner||project?.owner||me))}
        ${input('due',due,task?.due||project?.due||today,'date')}`,
        'task',{...rev(task),project:project?.id||'',meeting:meeting?.id||''});
    }
    function meetingForm(x,project){
      const box=form(x?edit:create.meetings,`
       ${message(departmentNote)}
       ${x?message(e(x.dept)):select('project',projectText,options([...optNone,...projects.map(p=>[p.id,p.title+' · '+p.dept])],project?.id),false)+departmentSelect()}
       ${input('title',t('Meeting title','Уулзалтын нэр'),x?.title)}
       ${input('date',t('Meeting date','Огноо'),x?.date||today,'date')}
       ${note('attendees',t('Attendees (optional)','Оролцогчид (заавал биш)'),x?.attendees,1200,false)}
       ${note('minutes',t('Meeting minutes','Уулзалтын тэмдэглэл'),x?.minutes,6000)}
       ${note('decisions',t('Decisions (optional)','Шийдвэр (заавал биш)'),x?.decisions,4000,false)}
       ${message(t('Save the minutes, then add tasks with deadlines.','Тэмдэглэлээ хадгалаад хугацаатай ажил нэмнэ үү.'))}`,
       'meeting',rev(x),t('Save minutes','Тэмдэглэл хадгалах'),res=>go('meetings',res.id));
      if(!x){
        const p=box.elements.namedItem('project'),d=box.elements.namedItem('dept');
        p.onchange=()=>{d.disabled=!!p.value;if(p.value)d.value=uuid(projects,p.value).dept};
        p.onchange();
      }
    }
    function agreementForm(x,project){
      const p=x?uuid(projects,x.project):project||myProjects[0];
      if(!p)return toast(t('First approve a project that you manage.','Эхлээд өөрийн хариуцах төслийг батлуулна уу.'));
      const proposal=uuid(proposals,p.proposal);
      const box=form(x?edit:create.agreements,`
       ${message(departmentNote)}
       ${x?message(e(p.title)):select('project',projectText,options(choices(myProjects),p.id))}
       ${input('title',t('Draft title','Төслийн гарчиг'),x?.title||p.title)}
       <div class="grid2">${input('company',t('Your company','Байгууллага'),x?.company||'Oyudent LLC')}
       ${input('party',t('Other party','Нөгөө тал'),x?.party)}
       ${input('value',t('Proposed value · ₮','Санал болгох дүн · ₮'),x?.value??0,'number')}
       ${input('due',reviewDate,x?.due||p.due,'date')}</div>
       ${note('scope',scopeText,x?.scope||proposal?.summary,5000)}
       ${note('terms',termText,x?.terms,4000)}
       ${message(t('Review this draft before any signature. No agreement is signed or sent by this app.','Гарын үсэг зурахаас өмнө нягтална уу. Программ гарын үсэг зурахгүй, гэрээ илгээхгүй.'))}`,
       'agreement',rev(x),t('Save draft','Ноорог хадгалах'),res=>go('agreements',res.id));
      if(!x){
        let prev=p;
        box.elements.namedItem('project').onchange=ev=>{
          const next=uuid(projects,ev.target.value);
          const old=uuid(proposals,prev.proposal),proposal=uuid(proposals,next.proposal);
          for(const [k,a,b] of [['title',prev.title,next.title],['scope',old?.summary,proposal?.summary],['due',prev.due,next.due]]){
            const input=box.elements.namedItem(k);if(input.value===a)input.value=b||'';
          }
          prev=next;
        };
      }
    }
    const counts=(a,f)=>a.filter(f).length;
    const myDecision=p=>(p.status==='ceo'&&ceo)||(p.status==='department'&&p.reviewer===me)||(p.status==='revision'&&mine(p.author));
    const activeTasks=tasks.filter(x=>!x.done);
    const metrics={
      proposals:[
        [t('Your queue','Таны хүлээгдэж буй'),counts(proposals,myDecision)],
        [labels.department,counts(proposals,x=>x.status==='department')],
        [labels.ceo,counts(proposals,x=>x.status==='ceo')],
        [labels.approved,counts(proposals,x=>x.status==='approved')]],
      projects:[
        [labels.active,counts(projects,x=>x.status==='active')],
        [t('Open tasks','Нээлттэй ажил'),counts(activeTasks,x=>x.project)],
        [t('Overdue tasks','Хоцорсон ажил'),counts(activeTasks,x=>x.project&&x.due<today)],
        [labels.completed,counts(projects,x=>x.status==='completed')]],
      meetings:[
        [title.meetings,meetings.length],
        [t('Assigned actions','Хуваарилсан ажил'),counts(tasks,x=>x.meeting)],
        [t('Still open','Хийгдээгүй'),counts(activeTasks,x=>x.meeting)],
        [t('Overdue','Хоцорсон'),counts(activeTasks,x=>x.meeting&&x.due<today)]],
      agreements:[
        [title.agreements,agreements.length],
        [t('Projects covered','Холбоотой төсөл'),new Set(agreements.map(a=>a.project)).size],
        [t('Review today','Өнөөдөр хянах'),counts(agreements,x=>x.due===today)],
        [t('Review overdue','Хяналт хоцорсон'),counts(agreements,x=>x.due<today)]]
    };
    function proposalView(p) {
      const b=uuid(s.requests,p.budget),g=uuid(s.strategy.goals,p.goal);
      const owner=user(p.owner);
      const pending=p.status==='department'&&p.reviewer===me?['forward','revision']:p.status==='ceo'&&ceo?['approved','revision','rejected']:[];
      if(!owner&&pending.includes('approved'))pending.shift();
      const profit=p.income-p.cost;
      const cost=p.cost?((profit/p.cost)*100).toFixed(1)+'%':'—';
      return `
      <div class="wf-rail">${['submitted',...(p.reviewer?['department']:[]),'ceo',...(['rejected','revision'].includes(p.status)?[p.status]:['approved'])].map(k=>`<span class="${k===p.status?'wf-cur':''}">${labels[k]}</span>`).join(icon('chevron'))}</div>
      <div class="wf-facts">${pair(t('Proposed by','Санал гаргасан'),who(p.author))}${pair(ownerText,who(p.owner))}${pair(due,day(p.due,['approved','rejected'].includes(p.status)))}
      ${p.reviewer?pair(t('Reviewer','Хянагч'),who(p.reviewer)):''}</div>
      <div class="wf-facts wf-finance">${pair(t('Estimated cost','Зардал'),money(p.cost))}${pair(t('Revenue','Орлого'),money(p.income))}
      ${pair(t('Net benefit','Цэвэр ашиг'),'<span class="'+(profit>=0?'good':'bad')+'">'+money(profit)+'</span>')}
      ${pair(t('Return on cost','Зардлын өгөөж'),cost)}${pair(t('Contacts','Харилцагч'),num(p.contacts))}</div>
      ${section(t('Proposal','Санал'),p.summary)}
      ${section(t('Business benefit','Үр ашиг'),p.benefit)}
      ${section(t('Risks','Эрсдэл'),p.risks)}
      ${g?'<div class="actions"><span class="muted">'+t('Goal','Зорилго')+'</span>'+link('strategy',g.id,g.title)+'</div>':''}
      ${b?`<div class="wf-hint"><span>${t('Budget','Төсөв')} · ${labels[b.status]||e(b.status)}</span> ${link('budget',b.id,b.plan.title)}</div>`:message(t('No budget linked. This proposal does not authorize spending.','Төсөв холбоогүй. Санал нь зарцуулах зөвшөөрөл биш.'))}
      ${!owner&&p.status==='ceo'?message(t('The project owner is inactive. Request changes to assign a new owner.','Хариуцагч идэвхгүй байна. Засвар хүсэж шинэ хариуцагч сонгоно уу.')):''}
      <div class="actions">${pending.map(k=>btn('decision',actions[k],k==='approved'||k==='forward'?'primary':k==='rejected'?'danger':'',p.id,k)).join('')}
      ${p.status==='revision'&&mine(p.author)?btn('revise',t('Revise and resubmit','Засаж дахин илгээх'),'primary',p.id):''}
      ${p.project?link('projects',p.project,t('Open project','Төсөл нээх')):''}</div>
      <section class="wf-notes"><h3>${t('Decision history','Шийдвэрийн түүх')}</h3>
      ${p.history.slice().reverse().map(r=>`<div><b>${labels[r.action]}</b> · ${e(r.by)} · ${date(r.at)}${r.note?'<p>'+e(r.note)+'</p>':''}</div>`).join('')}</section>`;
    }
    function taskList(list,project,meeting){
      const allowed=(!project||project.status==='active');
      const add=mine(project?.owner,meeting?.author)&&allowed;
      return `<section class="wf-tasks"><div class="row"><h3>${t('Tasks','Ажил')} · ${counts(list,x=>x.done)}/${list.length}</h3>
      ${add?btn('addtask',icon('plus')+addTaskText,'small'):''}</div>
      ${list.length?list.slice().sort((a,b)=>a.done-b.done||a.due.localeCompare(b.due)).map(x=>{
        const m=uuid(meetings,x.meeting);
        const editor=mine(project?.owner,m?.author);
        const can=allowed&&(editor||x.owner===me);
        return `<div class="wf-task ${x.done?'wf-done':''}">
          ${can?btn('toggle',x.done?icon('check')+t('Done','Дууссан'):t('Finish','Дуусгах'),'small',x.id):chip(x.done?'completed':'active')}
          <div><b>${e(x.title)}</b><small>${who(x.owner)} · ${day(x.due,x.done)}</small></div>
          ${editor&&!x.done&&allowed?btn('editTask',edit,'small ghost',x.id):''}
        </div>`;
      }).join(''):message(t('No tasks yet.','Одоогоор ажил алга.'))}</section>`;
    }
    function projectView(p){
      const prop=uuid(proposals,p.proposal),b=uuid(s.requests,prop?.budget);
      const mineNow=mine(p.owner),active=p.status==='active';
      const related=items=>items.filter(x=>x.project===p.id);
      const relatedTasks=related(tasks);
      return `<div class="wf-facts">${pair(ownerText,who(p.owner))}${pair(due,day(p.due,!active))}${pair(t('Task progress','Ажлын явц'),p.progress+'%')}</div>
       <div class="wf-progress"><div style="width:${p.progress}%"></div></div>
       ${section(t('Project brief','Төслийн товч'),prop?.summary)}
       <div class="actions">${link('proposals',p.proposal,t('Original proposal','Анхны санал'))}
        ${b?link('budget',b.id,t('Budget','Төсөв')+' · '+(labels[b.status]||b.status)):''}</div>
       ${section(active?t('Progress notes','Явцын тэмдэглэл'):t('Outcome','Үр дүн'),p.outcome)}
       ${taskList(relatedTasks,p,null)}
       <div class="actions">${mineNow&&active?btn('project',t('Update project','Төсөл шинэчлэх'),'small',p.id,'edit')+
        (relatedTasks.every(x=>x.done)?btn('project',t('Complete project','Төсөл дуусгах'),'small primary',p.id,'finish'):''):''}
       ${ceo&&!active?btn('project',t('Reopen project','Төсөл дахин нээх'),'small',p.id,'reopen'):''}</div>
       <div class="stack wf-links">${[['meetings',meetings],['agreements',agreements]].map(([k,items])=>`<section><div class="row"><h3>${title[k]}</h3>
       ${k==='meetings'||mineNow?btn('linked',icon('plus')+create[k],'small',p.id,k):''}</div>
       ${related(items).map(x=>link(k,x.id,x.title)).join('')}</section>`).join('')}</div>`;
    }
    function meetingView(x){
      const p=uuid(projects,x.project);
      return `<div class="wf-facts">${pair(t('Date','Огноо'),date(x.date))}${pair(t('Recorded by','Бүртгэсэн'),who(x.author))}
      ${p?pair(projectText,link('projects',p.id,p.title)):''}</div>
      ${section(t('Attendees','Оролцогчид'),x.attendees)}${section(labels.meeting,x.minutes)}
      ${section(t('Decisions','Шийдвэр'),x.decisions)}
      ${taskList(tasks.filter(a=>a.meeting===x.id),p,x)}
      <div class="actions">${mine(x.author)?btn('editmeeting',edit):''}${btn('print',t('Print / PDF','Хэвлэх / PDF'))}</div>`;
    }
    function agreementView(x){
      const p=uuid(projects,x.project);
      return `<div class="wf-hint">${t('Discussion draft only · Unsigned · No payment authorized','Хэлэлцэх төсөл · Гарын үсэг зураагүй · Төлбөр зөвшөөрөөгүй')}</div>
      <div class="wf-facts">${pair(projectText,link('projects',p.id,p.title))}${pair(reviewDate,day(x.due))}${pair(t('Revision','Хувилбар'),x.rev)}</div>
      ${section(t('Parties','Талууд'),x.company+'   /   '+x.party)}
      ${section(scopeText,x.scope)}
      ${section(t('Proposed value','Санал болгох дүн'),money(x.value))}
      ${section(termText,x.terms)}
      <div class="actions">${mine(p.owner)?btn('editagreement',edit):''}
       ${btn('docx',icon('download')+t('Export Word draft','Word төсөл татах'),'primary')}${btn('print',t('Print / PDF','Хэвлэх / PDF'))}</div>`;
    }
    const views={proposals:proposalView,projects:projectView,meetings:meetingView,agreements:agreementView};
    const rows=w[route].slice();
    if(route==='proposals')rows.sort((a,b)=>Number(myDecision(b))-Number(myDecision(a)));
    if(route==='projects')rows.sort((a,b)=>a.status.localeCompare(b.status)||a.due.localeCompare(b.due));
    if(route==='meetings')rows.sort((a,b)=>b.date.localeCompare(a.date));
    if(route==='agreements')rows.sort((a,b)=>a.due.localeCompare(b.due));
    const requested=ctx.id;
    const canCreate=route!=='agreements'||myProjects.length;
    root.innerHTML=`<div class="stack wf-main">
      <div class="row"><div><h1>${title[route]}</h1>${message(captions[route])}</div>
        <div class="actions">${route==='proposals'&&ceo?btn('delegate',t('Reviewers','Хянагчид'),''):''}
        ${route==='projects'||route==='meetings'?btn('csv',icon('download')+t('Tasks CSV','Ажил CSV'),''):''}
        ${canCreate?btn('create',icon('plus')+create[route],'primary'):''}</div></div>
      <div class="grid4 wf-metrics">${metrics[route].map(([label,v])=>`<div class="kpi"><small>${label}</small><strong>${v}</strong></div>`).join('')}</div>
      <div class="wf-layout">
        <section class="panel wf-catalog">
          <input type="search" aria-label="${t('Search records','Хайх')}" placeholder="${t('Search title or department','Нэр, хэлтсээр хайх')}">
          ${route==='proposals'?`<select aria-label="${t('Status','Төлөв')}">${options([['',t('All proposals','Бүх санал')],['mine',t('Your queue','Таны хүлээгдэж буй')],...['department','ceo','revision','approved','rejected'].map(k=>[k,labels[k]])])}</select>`:''}
          <div class="wf-list"></div></section>
        <div class="wf-pane"></div>
      </div></div>`;
    const find=selector=>root.querySelector(selector),pane=find('.wf-pane'),list=find('.wf-list');
    let current;
    const search=find('input[type=search]'),filter=find('select');
    function choose(id) {
      const q=search.value.trim().toLowerCase(),f=filter?.value;
      const filtered=rows.filter(x=>(!f||(f==='mine'?myDecision(x):x.status===f))&&
        [x.title,x.dept,x.party].some(value=>value?.toLowerCase().includes(q)));
      current=uuid(filtered,id)||filtered[0];
      list.innerHTML=filtered.map(x=>`<button type="button" data-wfa="select" data-wfid="${x.id}" aria-pressed="${x.id===current?.id}">
        <small>${e(x.dept)} · ${date(x.date||x.due)}</small><b>${e(x.title)}</b>
        <span class="actions">${chip(x.status||'meeting')}${route==='proposals'&&myDecision(x)?'<small class="good">● '+t('Your turn','Таны ээлж')+'</small>':''}
         ${route==='projects'?'<small>'+x.progress+'%</small>':''}</span></button>`).join('')||
         message(t('No matching records.','Тохирох бүртгэл алга.'));
      if(!current){
        pane.innerHTML=`<div class="panel wf-empty"><h2>${title[route]}</h2><p>${rows.length?t('Try another filter.','Шүүлтүүрийг өөрчилнө үү.'):
         route==='projects'?t('Approve a proposal to start tracking a project.','Санал батлахад төсөл үүснэ.'):
         route==='agreements'?t('The CEO or project owner can prepare a draft for an approved project.','Батлагдсан төслийн хариуцагч эсвэл захирал гэрээний төсөл үүсгэнэ.'):
         t('Use the button above to create the first entry.','Дээрх товчоор эхний бүртгэлээ үүсгэнэ үү.')}</p>
         ${!rows.length&&['agreements','projects'].includes(route)?link('proposals','',title.proposals):''}</div>`;return;
      }
      selected[route]=current.id;
      pane.innerHTML=`<article class="panel stack wf-detail"><div class="row"><div><small class="muted">${e(current.dept)} · #${current.id.slice(0,8).toUpperCase()}</small>
       <h2>${e(current.title)}</h2></div>${chip(current.status||'meeting')}</div>
       ${views[route](current)}</article>`;
    }
    choose(requested||selected[route]);
    search.oninput=()=>choose(selected[route]);
    if(filter)filter.onchange=()=>choose(selected[route]);
    function createNew(){
      if(route==='projects')go('proposals','new');
      else if(route==='proposals')proposalForm();
      else if(route==='meetings')meetingForm();
      else agreementForm();
    }
    if(requested==='new'&&route!=='projects')createNew();
    function printRecord(){
      const article=pane.querySelector('article').cloneNode(true);
      article.id='wf-print';
      for(const button of article.querySelectorAll('button')){
        if(button.dataset.wfa==='link')button.replaceWith(document.createTextNode(button.textContent));
        else button.remove();
      }
      document.body.append(article);document.body.classList.add('wf-printing');
      try{ window.print() }finally{article.remove();document.body.classList.remove('wf-printing')}
    }
    root.querySelector('.wf-main').onclick=async event=>{
      const button=event.target.closest('[data-wfa]');
      if(!button)return;
      const {wfa:a,wfid:id,wfk:k}=button.dataset;
      if(a==='select'){
        choose(id);
        if(window.matchMedia('(max-width: 800px)').matches)pane.scrollIntoView({block:'start'});
      }
      if(a==='create')createNew();
      if(a==='link')go(k,id);
      if(a==='delegate')delegateForm();
      if(a==='decision')decisionForm(current,k);
      if(a==='revise')proposalForm(current);
      if(a==='project')projectForm(current,k);
      if(a==='editmeeting')meetingForm(current);
      if(a==='editagreement')agreementForm(current);
      if(a==='print')printRecord();
      if(a==='linked'){
        if(k==='meetings')meetingForm(null,current);
        else agreementForm(null,current);
      }
      if(a==='addtask')route==='meetings'?taskForm(record('projects',current.project),current):taskForm(current,null);
      if(a==='editTask'){
        const task=record('tasks',id);taskForm(record('projects',task.project),record('meetings',task.meeting),task);
      }
      if(a==='toggle'){
        button.disabled=true;
        try{await act({action:'workflow.toggle',...rev(record('tasks',id))})}catch{button.disabled=false}
      }
      if(a==='docx'){
        button.disabled=true;
        const draft=current;
        try{
          const result=await api({action:'workflow.docx',...rev(draft),lang:t('en','mn')});
          save('Draft-'+draft.id.slice(0,8)+'-v'+draft.rev+'.docx',Uint8Array.from(atob(result.document),ch=>ch.charCodeAt(0)),
             'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        }catch(err){toast(err.message)}finally{button.disabled=false}
      }
      if(a==='csv'){
        const entries=tasks.filter(x=>route==='meetings'?x.meeting:x.project);
        csv('Oyudent-'+route+'-tasks-'+today,[[deptText,projectText,title.meetings,t('Task','Ажил'),ownerText,due,t('Done','Дууссан')],
          ...entries.map(x=>[x.dept,uuid(projects,x.project)?.title||'',uuid(meetings,x.meeting)?.title||'',x.title,user(x.owner)?.name||'',x.due,x.completed])]);
      }
    };
  }
})();
