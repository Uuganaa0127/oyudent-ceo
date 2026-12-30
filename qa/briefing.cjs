/* Isolate the daily totals across a year boundary using the same browser modules. */
const fs=require('fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const {window:w}=new JSDOM('<main></main>',{runScripts:'outside-only'});
w.CEO={pages:{}};
for(const file of ['assignments.js','approvals.js','briefing.js'])w.eval(fs.readFileSync('public/'+file,'utf8'));
const daily=w.CEO.dailyModel,ctx={today:'2027-01-01',t:en=>en};
const monthly=(id,fields={})=>({id,person:'',title:id,period:'2027-01',due:'2027-01-01',cost:500000,paid:0,done:false,...fields});
const s=ctx.s={user:{admin:true,id:'owner'},people:[],hr:{records:[]},
 workflow:{meetings:[{id:'meeting',date:'2027-01-01',title:'First meeting'}],projects:[
  {id:'ev',title:'Class',courseDate:'2027-01-08',isEvent:true},{id:'past',title:'Old',courseDate:'2026-12-28'},
  {id:'skip',title:'Later',courseDate:'2027-01-09'}],tasks:[
  {id:'old',due:'2026-12-25',done:false,title:'<img src=x onerror=alert(1)>'},
  {id:'done',due:'2026-12-30',done:true,completed:'2026-12-31T15:59:59.999Z',title:'Complete'},
  {id:'today',due:'2026-12-30',done:true,completed:'2026-12-31T16:00:00.000Z',title:'New day'}]},
 todos:[{id:'mine',title:'My task',due:'2027-01-01'}],
 monthly:{items:[
  monthly('partial',{paid:300000,done:true}),monthly('advance',{paid:0,salaryAdvance:true,cost:1250000,person:'second'}),
  monthly('closed',{salaryAdvance:true,person:'first'}),monthly('paid',{paid:500000}),
  monthly('prior',{paid:120000,period:'2026-12',due:'2026-12-28'})],upcoming:[]},
 bank:{items:[{date:'2026-12-31',amount:8900},{date:'2026-12-31',void:true,amount:88888}]},
 payroll:{entries:[{period:'2027-01',status:'final',person:'first',net:445000},{period:'2027-01',status:'draft',person:'second',net:91000}]}};
const m=daily(ctx);
assert.equal(m.yesterday,'2026-12-31');assert.equal(m.prior,'2026-12');
assert.equal(m.completed.length,1);assert.equal(m.completed[0].id,'done');
assert.equal(m.yesterdayPaid,8900n);assert.equal(m.amount,1450000n);
assert.equal(m.now.net,445000n);assert.equal(m.then.net,null);assert.equal(m.now.paid,800000n);
assert.equal(m.late.length,2);assert.equal(m.due.length,2);assert.equal(m.next.length,2);
assert.equal(m.next[1].route,'eventwork');assert.equal(m.now.count,2);
assert.equal(daily({...ctx,s:{...s,manager:true}}),null);
assert.equal(daily({...ctx,s:{...s,user:{admin:false}}}),null);
const root=w.document.querySelector('main');
const pages=[];
const draw=id=>w.CEO.pages.briefing({...ctx,id,root,go:(page,target)=>pages.push([page,target]),date:d=>d,esc:v=>String(v).replaceAll('<','&lt;').replaceAll('>','&gt;'),icon:key=>'',num:String});
draw('summary');assert(!root.querySelector('img'));root.querySelector('.bf-focus').click();assert.equal(pages[0][0],'meetings');
draw('payments');assert.match(root.textContent,/₮1,450,000/);assert.match(root.textContent,/₮200,000/);
root.querySelector('[data-bf-page=salaryadvances]').click();assert.equal(pages.at(-1)[1],'advance');
draw('compare');assert.match(root.textContent,/₮445,000/);assert.match(root.textContent,/₮8,900/);
ctx.t=(en,mn)=>mn;draw('summary');assert.match(root.textContent,/Өдрийн тойм/);
w.close();
console.log('Briefing PASS — year rollover, deadlines, partial costs, locked advances, final pay, expense voids and safe rendering');
