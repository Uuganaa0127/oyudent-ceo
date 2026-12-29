export const categories=['teacher','staff','food','flight','hotel','materials','venue','transport','other'] as const;
export const currencies=['MNT','USD','EUR','CNY','JPY','KRW'] as const;
export type Category=typeof categories[number];
export type Line={category:Category;name:string;qty:number;factor:number;price:number;currency:typeof currencies[number];fx:number}
export type Plan={dept:string;title:string;kind:'course'|'event'|'general';date:string;purpose:string;location:string;goal:'cash'|'connections'|'both'|'operations';benefit:string;targets:number;paid:number;free:number;fee:number;days:number;overseas:boolean;lines:Line[]}
export type Expense={id:string;line:number;date:string;detail:string;payee:string;receipt:boolean;amount:number;by:string;void:string}
export type Result={paid:number;free:number;revenue:number;contacts:number;notes:string}
export type Budget={id:string;plan:Plan;created:string;by:string;status:'pending'|'approved'|'rejected'|'closed';approved:number;decision:string;reviewed:string;expenses:Expense[];result:Result|null}
export type Member={id:string;name:string;dept:string;email:string;pending?:boolean;admin?:boolean}
export type State={mode:'site'|'local'|'demo';setup:boolean;user:Member|null;members:Member[];requests:Budget[];lan?:string}
export const lineCost=(l:Line)=>{
  // Decimal input, rounding only the final amount of each line to whole tugrik.
  const scales=[100,100,100,10000], factors=[l.qty,l.factor,l.price,l.fx];
  if(factors.some(n=>!Number.isFinite(n)||n<0||n>1e13))return 0;
  let product=BigInt(1),divisor=BigInt(1);
  factors.forEach((n,i)=>{product*=BigInt(Math.round(n*scales[i]));divisor*=BigInt(scales[i])});
  return Number((product+divisor/BigInt(2))/divisor);
}
export function metrics(p:Plan,actual?:Result|null,cost?:number){
 const total=cost??p.lines.reduce((s,l)=>s+lineCost(l),0);
 const paid=actual?.paid??p.paid, free=actual?.free??p.free, count=paid+free, revenue=actual?.revenue??(paid*p.fee);
 const profit=revenue-total;
 return {total,paid,free,count,revenue,profit,margin:revenue?profit/revenue*100:null,per:count?total/count:null,
 breakEven:p.fee?Math.ceil(total/p.fee):null,feeNeeded:paid?Math.ceil(total/paid):null};
}
export const spent=(b:Budget,line?:number)=>b.expenses.reduce((s,e)=>s+(!e.void&&(line===undefined||line===e.line)?e.amount:0),0);
export const now=()=>new Date().toISOString();
export const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
export const mkLine=(category:Category,name='',qty=1,factor=1,price=0):Line=>({category,name,qty,factor,price,currency:'MNT',fx:1});
export function newPlan(dept='',kind:Plan['kind']='course'):Plan{
 return {dept,title:'',kind,date:'',purpose:'',location:'',goal:kind==='general'?'operations':'cash',benefit:'',targets:0,paid:0,free:0,fee:0,days:1,overseas:false,lines:kind==='general'?[mkLine('other')]:[mkLine('teacher'),mkLine('staff'),mkLine('food')]};
}
export function samplePlan(mn=false):Plan{
 const t=(a:string,b:string)=>mn?b:a;
 return {...newPlan(t('Training','Сургалт')),title:t('Dental CAD workshop','Шүдний CAD сургалт'),purpose:t('Teach digital crown design and meet new clinic partners.','Дижитал бүрээс загварчлах арга зааж, шинэ эмнэлгүүдтэй хамтран ажиллах.'),
 location:t('Ulaanbaatar','Улаанбаатар'),date:new Date(Date.now()+30*86400000).toISOString().slice(0,10),days:2,paid:20,fee:350000,overseas:true,goal:'both',targets:5,
 benefit:t('Arrange five scanner demos with new clinics. Follow up within 14 days.','Таван шинэ эмнэлэгт сканнер танилцуулах уулзалт товлож, 14 хоногт эргэж холбогдох.'),
 lines:[mkLine('teacher',t('Guest instructor','Зочин багш'),1,2,900000),mkLine('staff',t('Coordinator','Зохицуулагч'),8,2,25000),mkLine('staff',t('Assistant','Туслах'),8,2,20000),mkLine('food',t('Lunch for 20 + 3 staff','20 оролцогч, 3 ажилтны өдрийн хоол'),23,2,20000),mkLine('flight',t('Return airfare','Хоёр талын нислэг'),1,1,1600000),mkLine('hotel',t('Guest accommodation','Зочин багшийн байр'),1,3,200000),mkLine('materials',t('Practice kits','Дадлагын багц'),20,1,18000)]}
}
export function planIssue(p:Plan,mn=false){
 const t=(a:string,b:string)=>mn?b:a;
 const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
 if(!p.title.trim()||!p.dept.trim()||!p.date||!p.purpose.trim())return t('Add the title, department, date and purpose.','Нэр, хэлтэс, огноо, зорилгоо оруулна уу.');
 if(![p.paid,p.free,p.targets,p.fee,p.days].every(integer)||p.days<1)return t('Check days, attendance, contact target and fee.','Хугацаа, хүний тоо, зорилт болон төлбөрийг шалгана уу.');
 if(p.kind!=='general'&&!p.paid&&!p.free)return t('Enter the expected number of participants.','Оролцогчдын тоог оруулна уу.');
 if(['both','connections'].includes(p.goal)&&(!p.targets||!p.benefit.trim()))return t('Enter a contact target and a follow-up plan.','Холбоо тогтоох зорилт, дараагийн алхмаа бичнэ үү.');
 if(!p.lines.length||p.lines.length>60||p.lines.some(l=>!l.name.trim()||l.qty<=0||l.factor<=0||l.price<0||l.fx<=0||(l.currency==='MNT'&&l.fx!==1)||[l.qty,l.factor,l.price,l.fx].some((n,i)=>!Number.isFinite(n)||n>1e13||+n.toFixed(i===3?4:2)!==n)))return t('Complete every cost line. Remove unused lines.','Зардлын мөр бүрийг бөглөж, ашиглаагүй мөрөө устгана уу.');
 const m=metrics(p);
 if(!integer(m.total)||!m.total||!integer(m.revenue))return t('Check the fee and enter a positive budget.','Төлбөр болон нийт төсвөө шалгана уу.');
 return '';
}
export function reviewRecord(b:Budget,a:any,person:Member):Budget{
 const admin=person.admin, approved=b.status==='approved';
 if(!admin&&b.plan.dept!==person.dept)throw Error('Access denied');
 const comment=(s:unknown)=>typeof s==='string'&&s.trim()&&s.length<=4000;
 const amount=(n:number)=>Number.isSafeInteger(n)&&n>=0;
 const bad=()=>{throw Error('Invalid entry or the request has changed. Refresh and try again.')};
 switch(a.action){
  case 'decide':
   if(!admin||b.status!=='pending'||!['approved','rejected'].includes(a.status))return bad();
   if(a.status==='rejected'?!comment(a.decision):(!amount(a.approved)||a.approved<1||a.approved>metrics(b.plan).total))return bad();
   return {...b,status:a.status,approved:a.status==='approved'?a.approved:0,decision:comment(a.decision)?a.decision:'',reviewed:now()};
  case 'spend':{
   const e=a.expense;
   if(!approved||!amount(e.amount)||e.amount===0||!comment(e.payee)||!comment(e.detail)||!Number.isInteger(e.line)||e.line< -1||e.line>=b.plan.lines.length||!/^\d{4}-\d\d-\d\d$/.test(e.date)||e.date>today()||b.expenses.some(v=>v.id===e.id))return bad();
   return {...b,expenses:[...b.expenses,{id:e.id,line:e.line,amount:e.amount,date:e.date,payee:e.payee,detail:e.detail,receipt:!!e.receipt,by:person.name,void:''}]};
  }
  case 'void':
   if(!admin||!approved||!comment(a.reason)||!b.expenses.some(e=>e.id===a.expenseId&&!e.void))return bad();
   return {...b,expenses:b.expenses.map(e=>e.id===a.expenseId?{...e,void:a.reason}:e)};
  case 'close':{
   const {paid,free,contacts,revenue,notes}=a.result;
   if(!approved||![paid,free,contacts,revenue].every(amount)||!comment(notes))return bad();
   return {...b,status:'closed',result:{paid,free,contacts,revenue,notes}};
  }
  case 'reopen':
   if(!admin||b.status!=='closed')return bad();return {...b,status:'approved'};
  default:return bad()
 }
}
export const draftRecord=(plan:Plan,id:string,by:string):Budget=>({plan,id,by,created:now(),approved:0,decision:'',reviewed:'',status:'pending',expenses:[],result:null});
