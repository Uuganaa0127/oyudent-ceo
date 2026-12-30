/* Run with node qa/worker-code.cjs and the existing jsdom test setup.
   Both views use fake employees and in-memory responses. No server is needed. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
const address='http://worker.invalid:8741/',pin='0042',employee='OD-002';
const employeeLink=address+'#id='+encodeURIComponent(employee);
const invalidPins=['','2','042','00420','00A2','00-2','００４２','٠٠٤٢'];
const errors=[],consoleEvents=new VirtualConsole();
consoleEvents.on('jsdomError',err=>errors.push(err));
async function settle(){
 await new Promise(resolve=>setImmediate(resolve));
 if(errors.length)throw errors[0];
}
function view(html,url){
 const {window:w}=new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:consoleEvents});
 const q=selector=>{
  const el=w.document.querySelector(selector);
  assert(el,'Missing '+selector);
  return el;
 };
 async function click(selector){
  const el=q(selector);
  assert(!el.disabled,'Disabled '+selector);
  el.click();
  await settle();
 }
 function fill(selector,value){
  const input=q(selector);
  input.value=value;
  input.dispatchEvent(new w.Event('input',{bubbles:true}));
  input.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(input.value,value);
 }
 return {w,q,click,fill};
}
function pinField(el){
 assert.equal(el.type,'password');
 assert.equal(el.maxLength,4);
 assert.equal(el.inputMode,'numeric');
 assert.equal(el.value,'');
}
async function setPin(){
 const {w,q,click,fill}=view('<main data-change-inbox></main><dialog></dialog>','http://owner.invalid/');
 try{
  const qr=[],copied=[],calls=[],notices=[];
  w.CEO={qr:url=>{qr.push(url);return '<svg></svg>'}};
  w.navigator.clipboard={writeText:async url=>copied.push(url)};
  w.eval(read('time-changes.js'));
  w.eval(read('request-inbox.js'));
  const records=['first','second'].map((person,i)=>({person,code:i?employee:'OD-001',name:'Test '+person,active:true,rev:1}));
  w.CEO.requestInbox({
   root:w.document,s:{user:{id:'manager',admin:true},workerAccess:true,hr:{records},time_requests:{items:[]}},
   t:en=>en,esc:String,icon:()=>'',refresh:()=>{},toast:msg=>notices.push(msg),
   modal:(_,html)=>{const dialog=q('dialog');dialog.innerHTML=html;dialog.open=true;return dialog},
   api:async request=>{
    calls.push(JSON.parse(JSON.stringify(request)));
    const status={url:address,connected:[],configured:[],pinDigits:4};
    if(request.action==='workers.stop')return {...status,url:'',addresses:['192.168.1.100']};
    if(request.action==='workers.setPin'&&request.person==='first')return {...status,url:'',addresses:['192.168.1.100'],configured:['first','second']};
    if(request.action==='workers.status')return status;
    if(request.action==='workers.setPin')return {...status,configured:[request.person]};
    throw Error('Unexpected owner action '+request.action);
   }
  });
  await click('[data-share-workers]');
  assert.equal(q('[data-url]').value,address);
  fill('[data-worker]','second');
  pinField(q('#worker-pin'));
  for(const bad of invalidPins){
   q('#worker-pin').value=bad;
   q('[data-save-pin]').click();
   await settle();
   assert.equal(calls.length,1,'Invalid PIN sent by manager '+JSON.stringify(bad));
  }
  fill('#worker-pin',pin);
  await click('[data-save-pin]');
  assert.deepEqual(calls,[{action:'workers.status'},{action:'workers.setPin',person:'second',pin}]);
  assert.equal(q('[data-url]').value,address);
  assert(!q('dialog').innerHTML.includes(pin),'Never echo a saved PIN');
  assert(![...w.document.querySelectorAll('input')].some(el=>el.value.includes(pin)));
  await click('[data-copy-code]');
  assert.deepEqual(copied,[employeeLink]);
  assert(qr.includes(employeeLink),'QR should prefill the employee code only');
  assert(!qr.concat(copied,notices).some(item=>String(item).includes(pin)),'PIN must stay private');
  fill('[data-worker]','first');
  assert(!q('dialog').innerHTML.includes(employeeLink),'Remove the previous link when switching employees');
  await click('[data-stop-sharing]');
  fill('[data-address]','127.0.0.1');
  fill('#worker-pin',pin);
  await click('[data-save-pin]');
  assert.equal(q('[data-address]').value,'127.0.0.1','Preserve local test mode after saving a PIN');
  return copied[0];
 }finally{w.close()}
}
async function signIn(url,fromQR){
 const {w,q,click,fill}=view(read('worker.html'),url);
 try{
  const posts=[];
  w.fetch=async(path,options={})=>{
   if(path==='/me'&&!options.body)return {ok:false,status:401,json:async()=>({error:'Sign in'})};
   const body=JSON.parse(options.body);
   posts.push([path,options.method,body]);
   if(body.pin!==pin)return {ok:false,status:401,json:async()=>({error:'Incorrect PIN'})};
   return {ok:true,status:200,json:async()=>({name:'Test second',sheets:[],requests:[],clientField:true})};
  };
  for(const node of w.document.querySelectorAll('script[src]'))w.eval(read(node.getAttribute('src')));
  await settle();
  assert.equal(w.location.href,address,'The fragment must be cleared from the address bar');
  pinField(q('#code'));
  assert.equal(q('#employee').value,fromQR?employee:'');
  if(!fromQR){
   fill('#code',pin);
   q('.login button').click();
   await settle();
   assert.equal(posts.length,0,'The worker must provide an employee code');
   fill('#employee',employee);
   for(const bad of invalidPins){
    q('#code').value=bad;
    q('.login button').click();
    await settle();
    assert.equal(posts.length,0,'Invalid code submitted '+JSON.stringify(bad));
   }
  }
  fill('#code',pin);
  const lang=w.document.documentElement.lang;
  await click('#language');
  assert.notEqual(w.document.documentElement.lang,lang);
  assert.equal(q('#employee').value,employee);
  assert.equal(q('#code').value,pin);
  await click('#language');
  assert.equal(w.document.documentElement.lang,lang);
  assert.equal(q('#employee').value,employee);
  assert.equal(q('#code').value,pin);
  assert.deepEqual(posts,[]);
  if(!fromQR){
   fill('#code','1111');
   await click('.login button');
   assert.deepEqual(posts.shift(),['/worker','POST',{action:'enter',employee,pin:'1111'}]);
   pinField(q('#code'));
   assert.equal(q('#employee').value,employee);
   fill('#code',pin);
  }
  await click('.login button');
  assert.deepEqual(posts,[['/worker','POST',{action:'enter',employee,pin}]]);
  assert.equal(q('h1').textContent,'Test second');
  assert(!q('#worker').innerHTML.includes(pin));
  assert.equal(w.location.href,address);
 }finally{w.close()}
}
(async()=>{
 const link=await setPin();
 await signIn(address,false);
 await signIn(address+'#ABCDEFGHJKLM',false);
 await signIn(link,true);
 console.log('Employee PIN setup, PIN-free QR and links, numeric validation and worker sign-in passed.');
})().catch(err=>{console.error(err);process.exitCode=1});
