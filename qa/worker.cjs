/* Run from the application directory with node qa/worker.cjs. The fixture feeds
   actual local HTTP handlers in memory, with no live workspace or open sockets. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),cp=require('node:child_process'),readline=require('node:readline');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=file=>fs.readFileSync('public/'+file,'utf8');
const fixture=String.raw`
import sys, json
from pathlib import Path
import server, test_worker_access
case = test_worker_access.WorkerAccessTests()
try:
    case.setUp()
    case.app.srv.lan = False
    case.app.srv.personal = case.app.srv.live = True
    case.app.srv.lan_url = ""
    case.owner = ""
    case.use_database(server.initialize(Path(case.app.directory.name) / "live", personal=True))
    person = case.employee()
    def owner(action, **data):
        return case.app.act(case.owner, action, **data).body
    for month in ("2026-01", "2026-02"):
        plan = dict(period=month, workdays=2, hoursPerDay=8)
        owner("payroll.schedule", rev=0, **plan)
        item = dict(person=person, rows=[
            dict(date=month+"-02", clockIn="08:30", clockOut="17:00", breakMinutes=30),
            dict(date=month+"-03", hours=8)])
        preview, = owner("payroll.attendancePreview", items=[item], **plan)["items"]
        item["proof"] = preview["proof"]
        saved, = owner("payroll.attendanceSave", items=[item], **plan)["items"]
        if month == "2026-01":
            owner("payroll.finalize", id=saved["entry"]["id"], version=1)
    info = case.start()
    print(json.dumps(dict(**case.configure(person), url=info["url"])))
    cookie = ""
    for line in sys.stdin:
        message = json.loads(line)
        if "owner" in message:
            payload = message["owner"]
            assert payload["action"] in ("time_requests.detail","time_requests.reject","time_requests.approve")
            print(json.dumps(owner(**payload)))
        else:
            expected = message["expected"]
            reply = case.send(cookie=cookie, expected=expected, path=message["path"], **message["payload"])
            if reply.cookie:
                cookie = reply.cookie
            print(json.dumps(reply.body))
finally:
    case.doCleanups()
`;
const app=cp.spawn('python3',['-u','-B','-c',fixture],{stdio:['pipe','pipe','inherit']});
const responses=readline.createInterface({input:app.stdout})[Symbol.asyncIterator]();
const exit=new Promise(resolve=>app.once('exit',resolve));
async function wire(data){
 if(data)app.stdin.write(JSON.stringify(data)+'\n');
 const result=await responses.next();
 assert(!result.done,'Unexpected fixture exit');
 return JSON.parse(result.value);
}
const wait=()=>new Promise(done=>setImmediate(done));
const errors=[];
const vc=new VirtualConsole();
vc.on('jsdomError',err=>errors.push(err));
async function run(){
 const {employee,pin,url}=await wire();
 const worker=new JSDOM(read('worker.html'),{url:url+'#id='+encodeURIComponent(employee),runScripts:'outside-only',virtualConsole:vc});
 const ceo=new JSDOM('<dialog></dialog>',{runScripts:'outside-only',virtualConsole:vc});
 try{
  const w=worker.window,d=w.document,owner=ceo.window,box=owner.document.querySelector('dialog');
  const q=selector=>d.querySelector(selector),need=selector=>{const el=q(selector);assert(el,'Missing '+selector);return el};
  const trace=[];
  let active=0,loggedIn=false,sent;
  async function send(data){
   active++;
   try{return await wire(data)}catch(err){errors.push(err);throw err}finally{active--}
  }
  async function settle(){
   do{await wait()}while(active);
   if(errors.length)throw errors[0];
  }
  async function click(target){
   const el=typeof target==='string'?need(target):target;
   assert(el&&!el.disabled,'Not clickable '+target);
   el.click();await settle();
  }
  function fill(selector,value){
   const el=need(selector);el.value=value;assert.equal(el.value,value);
   for(const kind of ['input','change'])el.dispatchEvent(new w.Event(kind,{bubbles:true}));
  }
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.confirm=()=>true;
  w.fetch=async(path,options={})=>{
   assert.equal(path,options.body?'/worker':'/me');
   const payload=JSON.parse(options.body||'{}');
   trace.push(payload.action||'me');
   const expected=!loggedIn&&payload.action!=='enter'?401:200;
   const body=await send({path,payload,expected});
   assert.doesNotMatch(JSON.stringify(body),/CEO only|0011223344|currentPay|proposedPay|secondPayment|proof|taxBase/);
   if(payload.action==='enter')loggedIn=true;
   if(payload.action==='exit')loggedIn=false;
   if(payload.action==='time_requests.submit')sent=body.id;
   return {ok:expected===200,status:expected,json:async()=>body};
  };
  for(const node of d.querySelectorAll('script[src]'))w.eval(read(node.getAttribute('src')));
  await settle();
  assert.equal(w.location.hash,'');
  assert.equal(need('#employee').value,employee);assert.equal(need('#code').value,'');fill('#code',pin);
  await click('#language');assert.equal(d.documentElement.lang,'mn');
  await click('#language');assert.equal(need('#code').value,pin);
  await click('.login .primary');
  assert.deepEqual(trace,['enter']);
  assert.equal(need('h1').textContent,'Person A');
  assert.equal(need('[data-sheet="1"]').textContent,'View');
  await click('[data-sheet="1"]');
  assert.match(need('.tc-editor').textContent,/View only/);
  assert(need('[data-branch-total]').disabled);
  assert(!q('[data-edit-row],[data-compare],[data-add-line]'));
  await click('[data-cancel-edit]');
  await click('[data-sheet="0"]');
  fill('[data-branch-total]','3');
  assert.deepEqual([...d.querySelectorAll('[data-summary] b')].map(n=>n.textContent),['5','3','16','0']);
  await click('[data-edit-row="0"]');
  assert.equal(need('.tc-day [name=client]').maxLength,120);
  assert.equal(need('.tc-day [name=client]').required,false);
  fill('.tc-day [name=client]','Clinic A');
  fill('[name=clockOut]','18:00');
  fill('[name=note]','Stayed for inventory');
  await click('.tc-day [type=submit]');
  assert.equal(need('[data-branch-total]').value,'3');
  await click('[data-compare]');
  assert.match(need('#notification').textContent,/reason/);
  assert(!trace.includes('time_requests.preview'));
  fill('[data-reason]','Missing hour & 3 branch days');
  await click('[data-compare]');
  assert(!sent);
  const compare=node=>{
   const diff=node.querySelector('.tc-diff');
   assert.match(diff.textContent,/OriginalRequested/);
   assert.equal(diff.querySelectorAll('.tc-date').length,1);
   const metric=[...diff.querySelectorAll('.tc-changed')].map(el=>[...el.querySelectorAll('span')].map(n=>n.textContent));
   assert.deepEqual(metric,[['2','5'],['0','3'],['16','17']]);
   assert.deepEqual([...diff.querySelectorAll('.tc-client strong')].map(el=>el.textContent),['—','Clinic A']);
   assert.match(diff.querySelector('.tc-date').textContent,/17:00.*18:00.*Stayed for inventory/s);
  };
  compare(d);
  await click('[data-return]');
  assert.equal(need('[data-reason]').value,'Missing hour & 3 branch days');
  await click('[data-compare]');
  await click('[data-send-request]');
  assert(sent);assert.match(need('#worker').textContent,/Awaiting review/);
  assert.match(need('#worker').textContent,/2 days · 16 regular hours · 0 branch days/);
  await click('[data-sheet="0"]');assert(!q('[data-compare]'));
  await click('[data-cancel-edit]');
  await click('[data-request="0"]');compare(d);
  assert(!q('[data-reject],[data-approve]'));
  await click('#modal [aria-label=Close]');
  // Use the separate CEO review component against the real owner endpoint.
  owner.eval(read('time-changes.js'));
  const ctx={api:payload=>send({owner:payload}),t:x=>x,num:String,money:v=>'₮'+v.toLocaleString('en-US'),
   esc:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;'),
   modal:(_,html)=>{box.innerHTML=html;box.open=true;return box},
   close:()=>box.close(),refresh:async()=>{},toast:msg=>{box.dataset.status=msg}};
  box.close=()=>{box.open=false};
  await owner.OyuChanges.review(ctx,sent,true);
  compare(box);
  assert.match(box.textContent,/Draft payroll/);
  assert.match(box.textContent,/₮3,020,000.*₮3,207,500/s);
  await click(box.querySelector('[data-reject]'));assert(box.open);
  box.querySelector('textarea').value='Please confirm the last clock scan.';
  await click(box.querySelector('[data-reject]'));assert(!box.open);
  await click('#reload');
  assert.match(need('#worker').textContent,/Rejected.*Please confirm the last clock scan/s);
  await click('[data-request="0"]');assert.match(need('#modal').textContent,/Owner response/);
  await click('#modal [aria-label=Close]');
  await click('[data-sheet="0"]');
  assert.equal(need('[data-branch-total]').value,'0');
  assert(!q('.tc-entry .tc-client'),'Rejected client edit must not appear on the sheet');
  fill('[data-branch-total]','2');
  fill('[data-reason]','Only the branch days were missing');
  await click('[data-compare]');assert(!q('.tc-date'));
  await click('[data-send-request]');
  await owner.OyuChanges.review(ctx,sent,true);
  assert.equal(box.querySelectorAll('.tc-changed').length,2);
  await click(box.querySelector('[data-approve]'));assert(!box.open);
  await click('#reload');
  assert.match(need('#worker').textContent,/4 days · 16 regular hours · 2 branch days/);
  // Only change a client. The name must be visible in both comparisons and
  // remain text, without changing pay, hours, dates or the branch total.
  const company='Өргөө "Lab" & <West>';
  await click('[data-sheet="0"]');
  await click('[data-edit-row="0"]');
  fill('.tc-day [name=client]',company);
  await click('.tc-day [type=submit]');
  assert.equal(need('.tc-entry .tc-client strong').textContent,company);
  fill('[data-reason]','Assign the right client');
  await click('[data-compare]');
  const compareClient=node=>{
   assert.equal(node.querySelectorAll('.tc-date').length,1);
   assert(!node.querySelector('.tc-changed,.tc-date west'));
   assert.deepEqual([...node.querySelectorAll('.tc-date .tc-client strong')].map(el=>el.textContent),['—',company]);
  };
  compareClient(d);
  await click('[data-send-request]');
  await owner.OyuChanges.review(ctx,sent,true);
  compareClient(box);
  await click(box.querySelector('[data-approve]'));
  await click('#reload');
  await click('[data-sheet="0"]');
  await click('[data-edit-row="0"]');
  assert.equal(need('.tc-day [name=client]').value,company);
  await click('#modal [aria-label=Close]');
  await click('[data-cancel-edit]');
  await click('#exit');
  assert.equal(need('#code').value,'');
  assert(need('#exit').hidden);
  assert(!q('.sheet,.tc-editor'));
  assert.equal(trace.filter(k=>k==='time_requests.submit').length,3);
  assert.equal(trace.at(-1),'exit');
  console.log('Worker sign-in, locked sheet, clock, branch and client edits, owner comparison, rejection, count-only and client-only approval and sign-out passed.');
 }finally{worker.window.close();ceo.window.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1}).finally(async()=>{app.stdin.end();if(await exit!==0)process.exitCode=1});
