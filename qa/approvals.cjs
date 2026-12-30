/* Real decision handlers and a temporary demo database, with an employee correction.
   Run from the application directory with node qa/approvals.cjs. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process'),readline=require('node:readline');
const {JSDOM,VirtualConsole}=require('jsdom');
const fixture=String.raw`
import sys, json
import sample_data, server, test_server, time_requests, timesheets
app=test_server.AppTests()
app.setUp()
try:
    app.srv.lan=False
    app.srv.lan_url=''
    with server.database(app.srv.db_file,write=True) as db:
        cookie=""
        app.srv.demo_token=sample_data.populate(db)
        sheet=json.loads(db.execute("SELECT data FROM timesheet WHERE json_extract(data,'$.status')='submitted'").fetchone()[0])
        # A separate period leaves all finalized sample payslips intact.
        member=dict(id=sheet["person"],admin=False,name=sheet["name"])
        meta=timesheets.operate(db,member,dict(action="timesheets.submit",person=member["id"],
            period="2018-11",rev=0,rows=[dict(date="2018-11-01",hours=8,overtime=0)]))
        sheet=timesheets._load(db,meta["id"])
        sheet["rows"][0]["hours"]=6
        time_requests.operate(db,dict(id=sheet["person"],admin=False),
            dict(action="time_requests.submit",sheetId=sheet["id"],rev=sheet["rev"],rows=sheet["rows"],reason="Update original"))
    for line in sys.stdin:
        body=json.loads(line)
        result=app.send(cookie=cookie,data=body)
        if result.cookie: cookie=result.cookie
        print(json.dumps(dict(status=result.status,body=result.body)),flush=True)
finally:
    app.doCleanups()
`;
const server=cp.spawn('python3',['-B','-c',fixture],{stdio:['pipe','pipe','inherit']});
const callbacks=[];
server.on('exit',code=>{if(code!==0||callbacks.length)process.exitCode=1});
readline.createInterface({input:server.stdout}).on('line',line=>callbacks.shift()(JSON.parse(line)));
const issues=[],actions=[],notes=[],links=[];
const vc=new VirtualConsole();vc.on('jsdomError',err=>issues.push(String(err)));
const dom=new JSDOM('<main></main><dialog></dialog>',{runScripts:'outside-only',virtualConsole:vc});
const w=dom.window,d=w.document,q=x=>d.querySelector(x),root=q('main'),dialog=q('dialog');
w.CEO={pages:{}};
for(const file of ['dashboard.js','money-inputs.js','time-changes.js','approvals.js']){
 w.eval(fs.readFileSync('public/'+file,'utf8')+'\n//# sourceURL='+file);
}
const t=(english,mongolian)=>mn?mongolian:english;
const api=async payload=>{
 if(payload)actions.push(payload);
 if(conflict&&payload)throw Error('Another computer saved changes.');
 const res=await new Promise(resolve=>{callbacks.push(resolve);server.stdin.write(JSON.stringify(payload||null)+'\n')});
 assert.equal(res.status,200,JSON.stringify(res.body.error));
 return res.body;
};
const close=()=>{dialog.open=false;dialog.replaceChildren()};
function modal(title,content){close();dialog.innerHTML='<section>'+content+'</section>';dialog.open=true;return dialog.firstChild}
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num=x=>new Intl.NumberFormat('en-US').format(x);
let state,mn=false,conflict=false;
const render=(id='')=>w.CEO.pages.approvals({s:state,id,t,esc,num,money:x=>'₮'+num(x),api,icon:()=>'',root,modal,close,
 date:v=>v?.slice(0,10)||'',today:'2026-12-30',refresh,go:(...args)=>links.push(args),toast:v=>notes.push(v)});
async function refresh(){state=await api();render()}
const all=()=>w.CEO.approvalItems(state,t);
const click=async selector=>{
 const el=q(selector);assert(el,'Missing '+selector+' '+notes.join(' '));el.click();
 do{await new Promise(r=>setTimeout(r,3))}while(callbacks.length);
};
const enter=(selector,value)=>{
 const el=q(selector);el.value=value;el.dispatchEvent(new w.Event('input',{bubbles:true}));
};
const choose=key=>click('[data-ap-kind="'+key+'"]');
const select=status=>click('[data-ap-decision="'+status+'"]');
const confirm=()=>click('[data-ap-confirm]');
(async()=>{
 try{
  await refresh();
  const start=all(),count=start.length;
  assert.equal(count,8);assert.equal(root.querySelectorAll('[data-ap-item]').length,count);
  const change=start.find(r=>r.kind==='change');
  assert(change&&!start.some(r=>r.kind==='sheet'&&r.id===change.target));
  assert(!start.some(r=>r.kind==='proposal'&&state.workflow.proposals.find(p=>p.id===r.id).status!=='ceo'));
  assert.equal(w.CEO.approvalItems({...state,manager:true},t).length,0);
  assert.equal(w.CEO.approvalItems({...state,user:{admin:false}},t).length,0);
  enter('[data-ap-search]','no-matching-items');assert(q('[data-ap-detail]').hidden);
  await click('[data-ap-clear]');assert(!q('[data-ap-detail]').hidden);
  render(change.key);await click('[data-ap-compare]');assert(q('.tc-diff'),notes.join(' '));
  enter('dialog textarea','Please review the original entries.');await click('[data-reject]');
  const sheet=all().find(r=>r.kind==='sheet'&&r.id===change.target);assert.equal(sheet.id,change.target);
  await choose('sheet');await click('[data-ap-item="'+sheet.key+'"]');await click('[data-ap-open]');assert.deepEqual(links.pop(),['timesheets',sheet.id]);
  await choose('budget');await click('[data-ap-open]');
  assert.deepEqual(links.pop(),['budget',all().find(r=>r.kind==='budget').id]);
  await select('approved');const amount=q('dialog [name=amount]');
  assert.match(amount.value,/,/);
  const before=actions.length;
  enter('dialog [name=amount]','0');await confirm();assert.equal(actions.length,before);
  enter('dialog [name=amount]','1,250');conflict=true;await confirm();
  assert(dialog.open);assert.equal(q('dialog [name=amount]').value,'1,250');
  assert.match(notes.at(-1),/Another computer/);
  conflict=false;await confirm();
  assert.equal(actions.at(-1).action,'decide');assert.equal(actions.at(-1).approved,1250);
  assert.equal(state.requests.find(r=>r.id===actions.at(-1).id).approved,1250);
  await choose('leave');await click('[data-ap-open]');assert.deepEqual(links.pop(),['hr','leave']);
  await select('rejected');await click('[data-ap-cancel]');assert(!dialog.open);
  await select('rejected');assert(q('dialog textarea').required);
  enter('dialog textarea','Review with HR.');await confirm();
  assert.equal(state.hr.leave[0].status,'rejected');
  const projects=state.workflow.projects.length;
  await choose('proposal');await select('approved');await confirm();
  assert.equal(state.workflow.projects.length,projects+1);
  await choose('social');await select('approved');await confirm();
  assert.equal(state.social.posts[0].status,'approved');
  // A stale link must never open a decision dialog for a different request.
  render(change.key);assert(!dialog.open);assert.match(q('[role=status]').textContent,/no longer pending/);
  const budget=all().find(r=>r.kind==='budget');
  state.requests.find(r=>r.id===budget.id).plan.title='<b id="injected">Invalid</b>';
  mn=true;render(budget.key);assert(!q('#injected'));assert.match(root.textContent,/Шийдвэрлэх хүсэлт/);
  assert.equal(all().length,count-4);
  assert.deepEqual(issues,[]);assert(!notes.find(x=>x.includes('error')||x.includes('assert')));
  state={user:state.user};render();assert(q('[data-ap-home]'));
  console.log('Approval inbox PASS — exact filters, roles, corrections, hours, budget, leave, proposal, social, Mongolian and empty queue');
 }finally{server.stdin.end();w.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

