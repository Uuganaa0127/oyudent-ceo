// Browser-only tests with two independent views of one disposable Live workspace.
// The linked browser flag models an already authenticated session. Link auth has
// separate tests. All routes below use the in-process HTTP fixture, never a port.
const assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process');
const {JSDOM,VirtualConsole}=require('jsdom');
const {createInterface}=require('node:readline');
const wire=cp.spawn('python3',['-B',__dirname+'/wire.py','devices'],{stdio:['pipe','pipe','inherit']});
const responses=[],failures=[],windows=[];
createInterface({input:wire.stdout}).on('line',line=>responses.shift()(JSON.parse(line)));
const request=(path,data,revision)=>new Promise(resolve=>{
 responses.push(resolve);wire.stdin.write(JSON.stringify({path,data,revision})+'\n');
});
const read=file=>fs.readFileSync('public/'+file,'utf8');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check){
 for(let i=0;i<200;i++){if(check())return;await wait(10)}
 throw Error('Timed out: '+check);
}
function latch(){let release;const promise=new Promise(resolve=>release=resolve);return {promise,release}}
async function browser(link){
 const vc=new VirtualConsole(),ticks=new Map(),calls=[];
 for(const kind of ['error','jsdomError'])vc.on(kind,err=>{failures.push(err);console.error(err)});
 const {window:w}=new JSDOM(read('index.html'),{
  url:'http://127.0.0.1:8732/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 windows.push(w);
 const d=w.document,q=sel=>d.querySelector(sel),click=sel=>{assert(q(sel),'Missing '+sel);q(sel).click()};
 const page={w,q,click,calls,posts:[],tick:()=>ticks.get(5000)(),offline:false,expired:false};
 w.setInterval=(fn,ms)=>ticks.set(ms,fn);
 w.fetch=async(path,options={})=>{
   calls.push(path);
   if(page.offline)throw Error('Simulated disconnect');
   if(page.expired)return {status:401,ok:false};
   const body=options.body&&JSON.parse(options.body),revision=options.headers?.['X-Oyudent-Revision'];
   const result=await request(path,body,revision);
   if(body)page.posts.push({body,revision,result});
   if(path==='/api/state'&&link)result.body.link=true;
   if(page.hold===path){
     page.hold='';page.started.release();await page.finish.promise;
   }
   return {ok:result.status===200,status:result.status,json:async()=>result.body,
     headers:{get:key=>key.toLowerCase()==='content-type'?'application/json':result.revision}};
 };
 page.pause=path=>{page.hold=path;page.started=latch();page.finish=latch()};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 w.matchMedia=()=>({matches:false});w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.ResizeObserver=class{observe(){}disconnect(){}};
 w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.confirm=()=>false;
 for(const script of d.querySelectorAll('script[src]'))w.eval(read(script.getAttribute('src'))+'\n//# sourceURL='+script.getAttribute('src'));
 await until(()=>q('#sync-status'));
 page.route=async name=>{
   const old=q('#content');w.history.pushState(null,'','#'+name);w.dispatchEvent(new w.PopStateEvent('popstate'));
   await until(()=>q('#content')!==old);
 };
 page.add=async title=>{
   const input=q('.cmd-create [name=title]');
   input.value=title;click('[data-add-todo]');await until(()=>!input.value);input.blur();
 };
 return page;
}
async function run(){
 const mac=await browser(false),pc=await browser(true);
 const {q,w,click,tick,calls}=pc;
 const input='.cmd-create [name=title]';
 const contains=label=>q('.cmd-tasks').textContent.includes(label);
 const change=async label=>{
   const result=await request('/api/action',{action:'todos.save',title:label,due:''});
   assert.equal(result.status,200,JSON.stringify(result.body));
 };
 await tick();
 assert.deepEqual(calls,['/api/state','/api/revision']);
 assert.match(q('#sync-details').textContent,/Synced · Last checked \d\d:\d\d:\d\d UBT/);
 click('[data-node=delivery]');click('[data-cmd=in]');click('[data-filter=done]');
 const zoom=q('#nm-zoom').textContent;
 await mac.add('From Mac');await tick();
 assert.equal(mac.posts.at(-1).revision,mac.posts.at(-1).result.revision.split('/')[0]);
 assert(q('[data-focus=delivery]'));assert.equal(q('#nm-zoom').textContent,zoom);
 assert(q('[data-filter=done][aria-pressed=true]'));click('[data-filter=open]');
 assert(contains('From Mac'));
 await pc.add('From PC');await mac.tick();
 assert(mac.q('.cmd-tasks').textContent.includes('From PC'));
 const home=q('#content');await tick();assert.equal(q('#content'),home,'Own save should not refresh');
 await change('During draft');
 q(input).value='Draft to protect';await tick();assert(q('#link-update'));
 click('#link-update');assert.equal(q(input).value,'Draft to protect');
 q(input).value='';q(input).focus();await tick();assert(!contains('During draft'));
 q(input).blur();click('#app-list');await tick();assert(q('#modal').open);assert.equal(q('#content'),home);
 click('#modal [aria-label=Close]');await tick();
 assert(contains('During draft'));assert(!q('#link-update'));
 await change('Incoming');pc.pause('/api/state');const polling=tick();await pc.started.promise;
 q(input).value='Typed while loading';pc.finish.release();await polling;
 assert.equal(q(input).value,'Typed while loading');assert(!contains('Incoming'));
 q(input).value='';pc.pause('/api/state');const overlap=tick();await pc.started.promise;
 q(input).value='Not yet saved';click('[data-add-todo]');
 await until(()=>q('#toast').textContent.includes('Another computer saved changes'));
 assert.equal(pc.posts.at(-1).result.status,409);
 pc.finish.release();await overlap;
 assert.equal(q(input).value,'Not yet saved');assert(!contains('Incoming'));
 assert(!(await request('/api/state')).body.todos.some(x=>x.title==='Not yet saved'));
 q(input).value='';await tick();assert(contains('Incoming'));
 await pc.add('Just saved');const ownRev=pc.posts.at(-1).result.revision.split('/')[1];
 await pc.add('Saved again');assert.equal(pc.posts.at(-1).revision,ownRev);
 await change('Navigation');pc.pause('/api/state');const stale=tick();await pc.started.promise;
 await pc.route('attendance');const attendance=q('#content');pc.finish.release();await stale;
 assert.equal(q('#content'),attendance);
 await change('Upload');await tick();assert.equal(q('#content'),attendance);assert(q('#link-update'));
 click('#link-update');assert.equal(q('#content'),attendance);
 await pc.route('budget');const frame=q('iframe');assert(frame);
 await change('Frame');await tick();assert.equal(q('iframe'),frame);
 const sub=frame.contentWindow;
 sub.document.open();sub.document.write(read('budget.html'));sub.document.close();
 sub.fetch=w.fetch;sub.scrollTo=()=>{};
 sub.eval(read('budget-bridge.js'));sub.eval(read('app.js'));
 await until(()=>sub.budgetSync.live&&sub.document.querySelector('.headline'));
 await change('Budget list');const visible=sub.budgetSync.revision;
 await tick();assert.equal(q('iframe'),frame);assert(sub.budgetSync.revision>visible);
 await until(()=>sub.document.querySelector('.banner button.bare'));
 sub.document.querySelector('.banner button.bare').click();
 await until(()=>sub.document.querySelector('form .primary.full'));
 const draft=sub.document.querySelector('form'),revision=sub.budgetSync.revision;
 await change('Budget form');await tick();assert.equal(sub.budgetSync.revision,revision);
 draft.querySelector('.primary.full').click();
 await until(()=>pc.posts.at(-1).body.action==='submit');
 assert.equal(pc.posts.at(-1).revision,String(revision));assert.equal(pc.posts.at(-1).result.status,409);
 assert.equal(sub.document.querySelector('form'),draft);
 await pc.route('computers');await until(()=>q('[data-pc-refresh]'));const devices=q('#content');
 assert.equal(pc.posts.find(x=>x.body.action==='computers.status').revision,undefined);
 await change('Pairing');await tick();assert.equal(q('#content'),devices);
 await pc.route('payroll');const workdays=q('#pay-calendar [name=days]');workdays.value='19';
 await change('Schedule');await tick();assert.equal(q('#pay-calendar [name=days]'),workdays);
 assert.equal(workdays.value,'19');workdays.value='';await tick();assert(!workdays.isConnected);
 await pc.route('home');
 pc.offline=true;await tick();assert.equal(q('#sync-status').dataset.state,'retry');
 await change('Recovered');pc.offline=false;w.dispatchEvent(new w.Event('online'));
 await until(()=>contains('Recovered'));assert(!q('#link-update'));
 const hidden=flag=>Object.defineProperty(w.document,'hidden',{configurable:true,value:flag});
 hidden(true);const n=calls.length;await change('Wake');await tick();assert.equal(calls.length,n);
 hidden(false);w.document.dispatchEvent(new w.Event('visibilitychange'));await until(()=>contains('Wake'));
 const todo=q('.cmd-task').dataset.todo;click('.cmd-task [data-edit]');
 const edited=q('.cmd-edit [name=title]');edited.value='Keep this local edit';
 const other=await request('/api/action',{action:'todos.save',id:todo,rev:1,title:'Newer on Mac',due:''});
 assert.equal(other.status,200);await tick();
 click('.cmd-edit [type=submit]');await until(()=>!q('.cmd-edit')?.inert);
 assert(q('#modal').open);assert.equal(edited.value,'Keep this local edit');
 click('#modal [aria-label=Close]');await tick();assert(contains('Newer on Mac'));
 for(const title of ['First','Second'])assert.equal((await request('/api/action',{action:'workflow.start',title})).status,200);
 await pc.route('projects');
 click('[data-wfa=select][aria-pressed=false]');
 const selected=q('[data-wfa=select][aria-pressed=true]').dataset.wfid;
 await change('Selected project');await tick();
 assert.equal(q('[data-wfa=select][aria-pressed=true]').dataset.wfid,selected);
 assert(!q('#link-update'));
 for(const page of ['map','overview','assignments','monthly','salaryadvances','timesheets','hr','salaryemployees',
    'strategy','weekly','people','reviews','reportinbox','feedback','social','eventresults','course','travel']){
   await pc.route(page);const before=q('#content');
   await change('Change while on '+page);const k=calls.length;await tick();
   assert(!before.isConnected,'Expected to follow on '+page);
   assert.deepEqual(calls.slice(k),['/api/revision','/api/state'],'Background GETs only on '+page);
 }
 await pc.route('home');
 const now=w.Date.now,shownDay=q('.cmd-heading time').getAttribute('datetime');
 w.Date.now=()=>now()+86400000;
 q(input).value='Keep at midnight';await tick();
 assert.equal(q(input).value,'Keep at midnight');
 assert.equal(q('.cmd-heading time').getAttribute('datetime'),shownDay);
 q(input).value='';await tick();
 assert.notEqual(q('.cmd-heading time').getAttribute('datetime'),shownDay);
 w.Date.now=now;
 assert.deepEqual(failures,[]);
 pc.expired=true;await tick();assert(!q('#content'),'Expired Link must remove records');
 console.log('Live browser sync PASS — Mac and PC, edits, races, protected views, retry, wake and expiry');
}
run().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>{
 for(const w of windows)w.close();wire.stdin.end();
});
