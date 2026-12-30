/* Owner history. Compare only records delivered by the authorized history API. */
(() => {
  'use strict';
  CEO.pages.versions = ({s,id,root,t,esc:e,num,api,modal,close,toast,go,icon}) => {
    if (!s.user.admin) return;
    const kinds = {
      bank:t('Bank expenses','Банкны зарлага'), travel:t('Overseas agreements','Гадаад сургалтын гэрээ'), recap:t('Course and event reports','Сургалт, арга хэмжээний тайлан'), coursebudget:t('Course and event budgets','Сургалт, арга хэмжээний төсөв'), social:t('Social posts','Сошиал пост'), monthly:t('Monthly tasks','Сарын ажлууд'), staffwork:t('Staff planner','Ажилтны төлөвлөгөө'), employee:t('Employees','Ажилтан'), leave:t('Leave','Чөлөө'), hours:t('Timesheets','Цагийн бүртгэл'),
      payroll:t('Payroll','Цалин'), budget:t('Budgets','Төсөв'), project:t('Project activity','Төслийн үйл явц'),
      goal:t('Goals','Зорилго')
    };
    const actions = {
      attendanceSave:t('Attendance payroll','Ирцээс цалин бодсон'),
      pay:t('Payment updated','Төлөлт шинэчилсэн'),
      toggle:t('Status updated','Төлөв шинэчилсэн'), copy:t('Copied','Хуулсан'), remove:t('Removed','Устгасан'), apply:t('Manager import','Менежерийн импорт'), import:t('Imported','Импортолсон'), baseline:t('Starting copy','Анхны хуулбар'), restore:t('Restored','Сэргээсэн'),
      submit:t('Submitted','Илгээсэн'), review:t('Reviewed','Хянасан'), decide:t('Decision','Шийдвэр'),
      decision:t('Decision','Шийдвэр'), finalize:t('Locked','Баталгаажсан'), save:t('Saved','Хадгалсан'),
      request:t('Requested','Хүсэлт гаргасан'), approve:t('Approved','Зөвшөөрсөн'), return:t('Returned','Буцаасан'),
      close:t('Closed','Хаасан'), reopen:t('Reopened','Дахин нээсэн'), delete:t('Deleted','Устгасан'),
      spend:t('Expense recorded','Зардал бүртгэсэн'), void:t('Expense voided','Зардал цуцалсан'),
      progress:t('Progress updated','Явц шинэчилсэн'), goal:t('Goal saved','Зорилго хадгалсан')
    };
    const fields = {
      secondPayment:'Хоёр дахь тогтмол олголт',secondDue:'Хоёр дахь олголт',separateDue:'Тусад нь олгох үлдэгдэл',
      taxEnabled:'Татвар, шимтгэл суутгах',taxMode:'Суутгах арга',taxBase:'Баталгаажсан суурь',
      employerInsurance:'Ажил олгогчийн шимтгэл',employeeWithheld:'Ажилтны ХХОАТ ба шимтгэл',
      taxCredit:'ХХОАТ-ын хөнгөлөлт',taxableIncome:'Татвар ногдох орлого',insurance:'Ажилтны НДШ',
      mealMode:'Хоолны мөнгө бодох арга',mealDays:'Хоолны мөнгө бодсон өдөр',mealRate:'Өдрийн хоолны мөнгө',
      meals:'Хоолны мөнгө',workdays:'Сарын ажлын өдөр',paidDays:'Цалинтай өдөр',hoursPerDay:'Өдрийн ажлын цаг',
      salaryAdvance:'Урьдчилгаа цалин',taskAdvance:'Сарын ажлаас тооцсон урьдчилгаа',advance:'Урьдчилгаа',paidDate:'Төлсөн огноо',
      name:'Нэр',dept:'Хэлтэс',code:'Ажилтны код',title:'Гарчиг',contract:'Гэрээний төрөл',start:'Эхлэх',
      end:'Дуусах',rate:'Үндсэн хөлс',mode:'Цалингийн төрөл',scheduled:'Хуваарийн цаг',overtimeRate:'Илүү цагийн хөлс',
      active:'Идэвхтэй',hours:'Үндсэн цаг',overtime:'Илүү цаг',notes:'Тэмдэглэл',note:'Тэмдэглэл',period:'Сар',
      rows:'Мөр',date:'Огноо',person:'Ажилтан',status:'Төлөв',decision:'Шийдвэр',gross:'Нийт цалин',
      net:'Гарт олгох',bonus:'Урамшуулал',tax:'Татвар',deductions:'Суутгал',plan:'Төлөвлөгөө',lines:'Зардал',
      expenses:'Зарцуулалт',amount:'Дүн',price:'Үнэ',currency:'Валют',qty:'Тоо хэмжээ',target:'Зорилт',
      current:'Одоогийн үзүүлэлт',baseline:'Эхний утга',owner:'Хариуцагч',due:'Хугацаа',approved:'Батлагдсан',
      reviewed:'Хянасан',created:'Үүсгэсэн',reason:'Шалтгаан',budgetId:'Төсөв',updated:'Шинэчилсэн',
      kind:'Төрөл',purpose:'Зорилго',benefit:'Үр өгөөж',category:'Ангилал',by:'Бүртгэсэн',history:'Түүх'
    };
    const labels = {dept:'Department',mode:'Pay basis',qty:'Quantity',rev:'Revision',scheduled:'Scheduled hours'};
    const human = key => key.replace(/([A-Z])/g,' $1').replace(/_/g,' ').replace(/^./,a=>a.toUpperCase());
    const label = key => t(labels[key] || human(key),fields[key] || human(key));
    const action = value => actions[value.split('.').pop()] || t('Updated','Шинэчилсэн');
    const clock = new Intl.DateTimeFormat(t('en-GB','mn-MN'),{
      year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Ulaanbaatar'
    });
    const stamp = value => e(clock.format(new Date(value)));
    const info = s.versions, release = info.releases.find(r=>r.version===s.version);
    let item = id || '', kind = item ? 'employee' : '', cursors = [0], sequence = 0;
    const get = sel => root.querySelector(sel);
    const section = (name, title, content) =>
      '<div class="vh-note"><b>'+e(name)+'</b><div><strong>'+title+'</strong><p class="muted">'+content+'</p></div></div>';
    root.innerHTML = `<section class="vh stack">
      <div class="row">
        <div><div class="eyebrow">${t('CEO only · Local records','Зөвхөн захирал · Дотоод бүртгэл')}</div>
          <h1>${t('Version history','Хувилбарын түүх')}</h1></div>
        <div class="actions"><span class="chip good">Oyudent CEO v${e(s.version)}</span>
          <span class="chip">${num(info.count)} ${t(info.count===1?'saved version':'saved versions','хадгалсан хувилбар')}</span></div>
      </div>
      <details class="panel vh-releases">
        <summary>${t('Release notes','Шинэчлэлүүд')} <small class="muted">${release?t('First run','Анх ажиллуулсан')+' · '+stamp(release.started):''}</small></summary>
        <div class="stack">
          ${section('3.0.0', t('Command and approvals','Удирдлага ба шийдвэр'),
            t('Open the daily briefing from Command. Review budgets, proposals, employee leave, timesheets, corrections and social posts in the approval inbox.',
              'Удирдлага хэсгээс өдрийн тойм нээнэ. Шийдвэрлэх хүсэлт хэсэгт төсөв, санал, чөлөө, цагийн бүртгэл, засвар болон сошиал постыг хянана.'))}
          ${section('2.9.1', t('Live backups and reconnect','Нөөц хуулбар ба дахин холболт'),
            t('The Live host keeps 14 daily backups. Make a manual backup or restore a verified copy from your account menu. Private sharing can retry after connection loss.',
              'Live сангийн сүүлийн 14 өдрийн хуулбарыг хадгална. Өөрийн цэсээр гар аргаар хуулбарлах эсвэл сэргээх боломжтой. Сүлжээ тасарвал дахин холбогдохыг тохируулна.'))}
          ${section('2.9.0',t('Sync status and safer edits','Шинэчлэл ба засварын хамгаалалт'),
            t('Check the latest sync from your initials. If another computer saved first, copy your draft and compare it with the current record before saving.',
              'Нэрийн товчлол дээр дарж сүүлд хэзээ шинэчилснийг харна уу. Өөр компьютер дээр түрүүлж хадгалсан бол засвараа хуулж, шинэ бүртгэлтэй харьцуулна уу.'))}
          ${section('2.8.0',t('Your trusted computers','Итгэмжлэгдсэн компьютерууд'),
            t('Remember a private PC for seven days, disconnect one browser, or choose to resume private sharing when the Mac app opens.',
              'Хувийн компьютерийг долоо хоног сануулах, нэг хөтөч салгах эсвэл Mac апп нээхэд хандалт сэргээх боломжтой.'))}
          ${section('2.7.0',t('Desktop setup and live sync','Компьютер дээр суулгах ба шууд шинэчлэх'),
            t('Open Pair PCs on your Mac and enter a six-digit code on Windows. Live changes appear automatically when you’re finished editing.',
              'Mac дээр Компьютер холбох хэсгийг нээж Windows дээр зургаан оронтой кодоо оруулна уу. Засвар дуусахад Live өөрчлөлт автоматаар харагдана.'))}
          ${section('2.6.9', 'Oyudent Link',
            t('Open the Mac’s Live workspace from two authorized PCs. Use AI agents → Computers for desktop profiles and AI tasks sent to one PC.',
              'Зөвшөөрөлтэй хоёр компьютерээс Mac-ийн Live орчинд нэвтэрнэ. AI агентууд → Компьютерууд хэсэгт алсын холболтын файл үүсгэх эсвэл сонгосон компьютерт AI даалгавар илгээнэ.'))}
          ${section('2.6.8',t('Command map and floating Apps button','Удирдлагын зураглал ба Аппууд товч'),
            t('Link a private task to a map topic in Command. Open Apps to browse or search for a function. On phones, tap Menu for the selected app’s tools. Use the bell for notifications and your initials for settings.',
              'Удирдлага хэсэгт хувийн ажлаа зураглалын сэдэвтэй холбож болно. Аппууд товчоор хэрэгтэй үйлдлээ сонгох эсвэл хайна. Утсан дээр Цэс товчийг дарж сонгосон аппын үйлдлүүдийг харна. Хонхны дүрсээр мэдэгдлээ, нэрийнхээ эхний үсэг дээр дарж тохиргоогоо нээнэ.'))}
          ${section('2.6.7',t('Command and personal tasks','Удирдлага ба хувийн ажил'),
            t('Start with your own tasks and notifications. Choose an app at the top to see its menu on the left. Find team tasks and the calendar in Planning.',
              'Эхний хуудсанд хувийн ажил, мэдэгдлээ харна. Дээд хэсгээс апп сонгоход зүүн талд цэс нь гарна. Багийн ажил, хуанлийг Төлөвлөлтөөс харна.'))}
          ${section('2.6.6',t('Employee PINs and client entries','Ажилтны ПИН болон харилцагч'),
            t('Set a reusable four-digit PIN in Worker access. Enter and compare clients on timesheet entries and see them in Excel attendance.',
              'Ажилтны хандалт хэсэгт 4 оронтой ПИН тохируулна. Цагийн бүртгэлд харилцагч оруулж, засварыг харьцуулж, Excel-д харна.'))}
          ${section('2.6.5',t('Salary Excel','Цалингийн Excel'),
            t('Download a month or one payslip. Select a name in the summary to see the pay breakdown, attendance and signature lines.',
              'Сарын цалин эсвэл нэг ажилтны хуудсыг татна. Нэгтгэл дэх нэр дээр дарж цалингийн задаргаа, ирц, гарын үсгийн хэсгийг харна.'))}
          ${section('2.6.4',t('Worker timesheets','Ажилтны цагийн бүртгэл'),
            t('Enter other-branch days as a count. Invite employees on office Wi-Fi and compare correction requests before approval. Salary inputs now group thousands.','Өөр салбарт ажилласан өдрийг тоогоор оруулна. Дотоод сүлжээгээр ажилтны хүсэлтийг хүлээн авч, батлахаас өмнө харьцуулна. Мөнгөн дүн мянгатын тусгаарлагчтай боллоо.'))}
          ${section('2.6.3',t('Salary menu and month-end payments','Цалингийн цэс ба сарын эцсийн олголт'),
            t('Review employees, attendance, advances and tax under Salary. Set a second payment and see the remaining balance on the payslip and in exports.','Цалин цэсэнд ажилтан, ирц, урьдчилгаа, татварыг шалгана. Хоёр дахь олголтоо тохируулаад үлдэгдлийг цалингийн хуудас болон тайлангаас харна.'))}
          ${section('2.6.2',t('Payroll from attendance','Ирцээс цалин бодох'),
            t('Set workdays once per month. Review earnings, meals, tax, insurance and paid advances for all matched employees before saving drafts.', 'Сарын ажлын өдрийг нэг удаа тохируулна. Хоол, ХХОАТ, НДШ, олгосон урьдчилгааг ажилтан тус бүрээр шалгаад цалингийн ноорог хадгална.'))}
          ${section('2.6.1',t('Mid-month salary advances','Урьдчилгаа цалин'),
            t('Schedule a fixed advance per employee under Monthly to-do. Recording a payment updates the matching payroll draft.','Сарын ажлууд хэсэгт ажилтан бүрийн тогтмол урьдчилгааг товлоно. Төлөлт бүртгэхэд тухайн сарын цалингийн ноорог шинэчлэгдэнэ.'))}
          ${section('2.6.0',t('Monthly comparisons and bank expenses','Сарын харьцуулалт ба банкны зарлага'),
            t('Compare tasks and pay across months. Review bank slips and explore expenses on the map. Try the new dark theme.','Сар бүрийн ажил, цалингаа харьцуулж, банкны баримтыг шалган, зарлагыг зураглалаар харна. Шинэ бараан загварыг туршаарай.'))}
          ${section('2.6.0',t('Overseas courses, events and reports','Гадаад сургалт, арга хэмжээ, тайлан'),
            t('Draft teacher and staff agreements, plan events and review saved reports in your local inbox.','Багш, ажилтны гэрээ бэлтгэж, арга хэмжээ төлөвлөж, хадгалсан тайлангаа нэг дор хянана.'))}
          ${section('2.5.1',t('Course budgets, repeated tasks and reports','Сургалтын төсөв, давтагдах ажил, тайлан'),
            t('Track costs and payments by month. Keep projects and courses separate. Connect two agents and review their combined report.','Зардал, төлбөрийг сараар хянаж, төсөл, сургалтыг тусад нь удирдана. Хоёр агентыг холбож нэгдсэн тайлан гаргана.'))}
          ${section('2.5.0',t('Department menus and reviews','Хэлтсийн цэс ба хяналт'),
            t('Plan courses for the year, assign checklists, schedule social posts and run offline reviews.','Жилийн сургалт, сошиал нийтлэл төлөвлөж, ажил хуваарилж, дотоод хяналт хийнэ.'))}
          ${section('2.4.0',t('Personal workspace','Хувийн ажлын орчин'),
            t('Reopen saved work on this computer without a password.','Энэ компьютерт хадгалсан ажлаа нууц үггүй нээнэ.'))}
          ${section('2.3.0',t('Manager files and staff planning','Менежерийн файл, ажилтны төлөвлөгөө'),
            t('Plan shifts and training. Compare a manager’s offline work with your current records before importing.','Ээлж, сургалт төлөвлөж, менежерийн файлын өөрчлөлтийг импортлохын өмнө шалгана.'))}
          ${section('2.2.0',t('Employees and version history','Ажилтан ба хувилбарын түүх'),
            t('Manage employees and leave, upload timesheets and budgets, and compare saved versions.','Ажилтан, чөлөөг удирдаж, цагийн бүртгэл болон төсөв оруулж, хувилбаруудыг харьцуулна.'))}
          ${section('2.1.0',t('Command map and surveys','Удирдлагын зураглал ба судалгаа'),
            t('Explore connected records, review proposals and run local surveys by QR code.','Бүртгэлүүдийг холбож, төслийн санал хянаж, QR кодоор судалгаа авна.'))}
          ${section('2.0.0',t('CEO workspace','Удирдлагын орчин'),
            t('Added payroll, strategy, customer feedback and local AI reports.','Цалин, стратеги, хэрэглэгчийн санал болон дотоод AI тайлан нэмэгдсэн.'))}
          <div class="row"><p class="muted">${t('Back up the database before upgrading.','Шинэчлэхээс өмнө өгөгдлийн сангаа нөөцөлнө үү.')}</p>
          <a href="https://github.com/Uuganaa0127/oyudent-ceo" target="_blank" rel="noopener noreferrer" class="btn small">${t('Open GitHub','GitHub нээх')}${icon('arrow')}</a></div>
        </div>
      </details>
      <div class="row">
        <div class="actions"><select aria-label="${t('Record type','Бүртгэлийн төрөл')}" class="vh-kind">
          <option value="">${t('All record types','Бүх бүртгэл')}</option>
          ${Object.entries(kinds).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}
        </select><button class="small" data-clear hidden>${icon('close')}${t('Clear record filter','Бүртгэлийн шүүлт цуцлах')}</button></div>
        <small class="muted">${t('Newest first · Ulaanbaatar time','Шинээс нь · Улаанбаатарын цагаар')}</small>
      </div>
      <div class="vh-split">
        <div class="panel vh-left"><div class="vh-list" aria-label="${t('Saved versions','Хадгалсан хувилбарууд')}"></div>
          <div class="row vh-pager"></div></div>
        <article class="panel vh-detail stack" aria-live="polite"></article>
      </div>
    </section>`;
    const list=get('.vh-list'), detail=get('.vh-detail'), pager=get('.vh-pager');
    const loading = '<p class="muted vh-msg">'+t('Loading…','Ачаалж байна…')+'</p>';
    function filter(k='', record=''){
      kind=k; item=record; cursors=[0]; load();
    }
    get('.vh-kind').onchange=ev=>filter(ev.target.value);
    get('[data-clear]').onclick=()=>filter();
    async function load() {
      const token=++sequence, page=cursors.length;
      get('.vh-kind').value=kind; get('[data-clear]').hidden=!item;
      list.innerHTML=loading; pager.innerHTML=''; detail.innerHTML='';
      try {
        const {entries,more}=await api({action:'versions.list',kind,item,before:cursors[page-1]});
        if (!root.isConnected || token!==sequence) return;
        list.innerHTML=entries.map((r,i)=>`<button class="vh-event" data-index="${i}">
          <span class="row"><small>${kinds[r.kind]} · #${r.seq}</small><small>${e(action(r.action))}</small></span>
          <strong>${e(r.title)}${r.period?' · '+e(r.period):''}</strong>
          <small class="muted">${stamp(r.at)} · ${e(r.author || t('System','Систем'))}</small>
        </button>`).join('') || '<p class="vh-msg">'+t('No versions here yet.','Хувилбар хараахан алга.')+'</p>';
        list.scrollTop=0;
        list.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>inspect(entries[i],b,true));
        pager.innerHTML=`<button class="small" ${page===1?'disabled':''}>${t('Newer','Шинэ')}</button>
          <small>${t('Page','Хуудас')} ${page}</small>
          <button class="small" ${!more?'disabled':''}>${t('Older','Хуучин')}</button>`;
        pager.firstElementChild.onclick=()=>{cursors.pop();load()};
        pager.lastElementChild.onclick=()=>{cursors.push(entries[entries.length-1].seq);load()};
        if (entries.length) inspect(entries[0],list.firstElementChild,false);
        else detail.textContent=t('Changes will appear after a supported record is saved.','Бүртгэл хадгалсны дараа өөрчлөлт харагдана.');
      } catch(err) {
        if(token===sequence) list.textContent=err.message;
      }
    }
    function flatten(value, keys=[], result=new Map()){
      if(value !== null && typeof value==='object'){
        const entries=Object.entries(value);
        if(entries.length){
          for(const [k,v] of entries) flatten(v,[...keys,k],result);
          return result;
        }
        value=Array.isArray(value)?'[]':'{}';
      }
      if(keys.length) result.set(keys.join('.'),value);
      return result;
    }
    function display(value){
      if(value===undefined) return '<span class="muted">—</span>';
      if(value===null||value==='') return '<span class="muted">'+t('Empty','Хоосон')+'</span>';
      if(typeof value==='boolean')return value?t('Yes','Тийм'):t('No','Үгүй');
      if(typeof value==='number')return num(value);
      return e(value);
    }
    function compare(left,right,headingA,headingB,settings=false){
      const a=flatten(left),b=flatten(right);
      const keys=[...new Set([...a.keys(),...b.keys()])].filter(k=>a.get(k)!==b.get(k));
      const rows=keys.filter(k=>!settings||['title','code','mode','contract','start','end','rate','overtimeRate','scheduled','notes'].includes(k));
      if(!rows.length) return '<p class="muted">'+t('No differences.','Өөрчлөлт байхгүй.')+'</p>';
      return `<div class="vh-diff">
        <div class="vh-head"><strong>${headingA}</strong><strong>${headingB}</strong></div>
        ${rows.map(key=>`<div class="vh-pair">
          <b>${e(key.split('.').map(p=>/^\d+$/.test(p)?'#'+(+p+1):label(p)).join(' › '))}</b>
          <span>${display(a.get(key))}</span><span>${display(b.get(key))}</span>
        </div>`).join('')}</div>`;
    }
    function confirmRestore({selected,latest}){
      const box=modal(t('Restore employee settings?','Ажилтны тохиргоог сэргээх үү?'),`
        <div class="stack">
          <h3>${e(latest.data.name)} · #${selected.seq}</h3>
          <p>${t('This saves a new version with the previous employment and pay settings. Name, department, account access and active status stay unchanged. Existing payslips and timesheets are unaffected.',
          'Өмнөх хөдөлмөрийн гэрээ болон цалингийн тохиргоог шинэ хувилбар болгон хадгална. Нэр, хэлтэс, нэвтрэх эрх, идэвхтэй эсэх, өмнөх цалин болон цагийн бүртгэл өөрчлөгдөхгүй.')}</p>
          ${compare(latest.data,selected.data,t('Current','Одоогийн'),t('After restore','Сэргээсний дараа'),true)}
          <div role="alert" class="bad" hidden></div>
          <div class="actions"><button data-restore class="primary">${t('Confirm restore','Сэргээхийг батлах')}</button>
          <button data-cancel>${t('Cancel','Цуцлах')}</button></div>
        </div>`);
      box.querySelector('[data-cancel]').onclick=close;
      const confirm=box.querySelector('[data-restore]');
      confirm.onclick=async()=>{
        confirm.disabled=true;
        try{
          await api({action:'versions.restore',seq:selected.seq,latest:latest.seq});
          if(!root.isConnected)return;
          go('versions',selected.item);
          toast(t('Employee settings restored as a new version.','Тохиргоог шинэ хувилбараар сэргээлээ.'));
        }catch(err){
          const error=box.querySelector('[role=alert]');
          error.hidden=false;error.textContent=err.message;confirm.disabled=false;
        }
      };
    }
    async function inspect(entry,button,userClick){
      const token=++sequence;
      list.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
      detail.innerHTML=loading;
      try{
        const data=await api({action:'versions.detail',seq:entry.seq});
        if(!root.isConnected || token!==sequence)return;
        const {selected,previous,latest,canRestore}=data,older=selected.seq!==latest.seq;
        const buttons=[
          ...(previous?[['previous',t('Previous','Өмнөх')]]:[]),
          ...(older?[['current',t('Current','Одоогийн')]]:[]),
          ['fields',t('Saved values','Хадгалсан утга')]
        ];
        detail.innerHTML=`<div class="stack vh-summary">
          <div class="row"><span class="chip">${kinds[entry.kind]} · #${selected.seq}</span>
            ${item?'':'<button class="ghost small" data-scope>'+t('Only this record','Зөвхөн энэ бүртгэл')+'</button>'}</div>
          <h2>${e(entry.title)}${entry.period?' · '+e(entry.period):''}</h2>
          <div class="muted">${e(action(selected.action))} · ${e(entry.author||t('System','Систем'))} · ${stamp(selected.at)}</div>
          ${selected.action==='baseline'?'<p class="muted">'+t('Initial copy when tracking began. Earlier edits are unavailable.','Түүх хөтөлж эхлэх үеийн хуулбар. Өмнөх өөрчлөлтүүд хадгалагдаагүй.')+'</p>':''}
          ${canRestore?'<button class="small" data-revert>'+icon('refresh')+t('Review restore','Сэргээх өөрчлөлт харах')+'</button>':''}
        </div>
        <div class="actions vh-tabs">${buttons.map(([k,v])=>'<button class="small" data-vmode="'+k+'">'+v+'</button>').join('')}</div>
        <div data-output></div>`;
        if(!item) detail.querySelector('[data-scope]').onclick=()=>filter(entry.kind,entry.item);
        if(canRestore) detail.querySelector('[data-revert]').onclick=()=>confirmRestore(data);
        const tabs=detail.querySelectorAll('[data-vmode]');
        function show(mode){
          tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.vmode===mode)));
          const slot=detail.querySelector('[data-output]');
          const selectedName=t('Selected','Сонгосон')+' #'+selected.seq;
          if(mode==='previous')slot.innerHTML=compare(previous.data,selected.data,t('Previous','Өмнөх')+' #'+previous.seq,selectedName);
          else if(mode==='current')slot.innerHTML=compare(selected.data,latest.data,selectedName,t('Current','Одоогийн')+' #'+latest.seq);
          else slot.innerHTML=selected.data?'<dl class="vh-values">'+[...flatten(selected.data)].map(([k,v])=>
            '<div><dt>'+e(k.split('.').map(p=>/^\d+$/.test(p)?'#'+(+p+1):label(p)).join(' › '))+'</dt><dd>'+display(v)+'</dd></div>').join('')+'</dl>':
            '<p class="muted">'+t('This record was deleted.','Бүртгэл устсан.')+'</p>';
        }
        tabs.forEach(b=>b.onclick=()=>show(b.dataset.vmode));
        show(buttons[0][0]);
        if(userClick && matchMedia('(max-width: 790px)').matches)detail.scrollIntoView({block:'start'});
      } catch(err){if(token===sequence)detail.textContent=err.message}
    }
    load();
  };
})();
