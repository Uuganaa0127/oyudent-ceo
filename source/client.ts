import {State,Member,Budget,draftRecord,newPlan,reviewRecord,samplePlan,today,mkLine,planIssue} from './model';
export const uuid=()=>{const b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;return Array.from(b,(v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('')};
export const demoMode=()=>typeof document!=='undefined'&&document.body.dataset.mode==='demo';
const manager:Member={id:'demo',name:'Budget manager',email:'',admin:true,dept:'Management'};
let demo:State,files:Record<string,string>={};
function seed():State{
 const first=draftRecord(samplePlan(),uuid(),'Training team');
 const second=draftRecord({...newPlan('Sales','event'),goal:'connections',title:'Partner clinic open day',location:'Oyudent showroom',paid:0,free:30,targets:10,benefit:'Book product demos with ten new clinics.',purpose:'Introduce our digital workflow to partner clinics.',date:today(),lines:[mkLine('food','Refreshments',30,1,22000),mkLine('materials','Sample packs',30,1,25000),mkLine('venue','Room preparation',1,1,450000)]},uuid(),'Sales team');
 const third=draftRecord({...newPlan('Warehouse','general'),title:'Shelf label replacement',purpose:'Identify 120 bins by location code.',date:today(),lines:[mkLine('materials','Adhesive label sheets',12,1,5000),mkLine('materials','Clear label holders',120,1,1500)]},uuid(),'Warehouse lead');
 const fourth=draftRecord({...newPlan('Training','event'),title:'Digital impressions seminar',purpose:'Demonstrate digital scanning to clinics.',date:today(),paid:12,free:3,fee:120000,goal:'both',benefit:'Schedule follow-up consultations.',targets:4,lines:[mkLine('teacher','Guest lecturer',1,1,600000),mkLine('food','Lunch',15,1,20000)]},uuid(),'Training team');
 function paid(b:Budget,approved:number,items:[string,number,string][],closed=false):Budget{
  return {...b,approved,status:closed?'closed':'approved',reviewed:b.created,expenses:items.map(([detail,amount,payee],line)=>({id:uuid(),line,date:today(),amount,detail,payee,by:b.by,receipt:false,void:''})),result:closed?{paid:11,free:3,revenue:1320000,contacts:5,notes:'Five clinics booked follow-ups. Two requested training proposals.'}:null}
 }
 return {mode:'demo',user:manager,setup:false,members:['Training','Sales','Warehouse'].map(dept=>({dept,name:dept+' team',email:dept.toLowerCase()+'@example.com',id:uuid()})),requests:[first,paid(second,1860000,[['Coffee and snacks',610000,'Example café'],['Samples for attendees',710000,'Demo supplies']]),third,paid(fourth,900000,[['Instructor fee',600000,'Guest lecturer'],['Lunch for 14 people',280000,'Example café']],true)]}
}
export function demoAction(a:any){
 if(!demo)demo=seed();
 let u=demo.user!;
 if(a.action==='reset'){demo=seed();files={};return {}}
 if(a.action==='role'){demo.user=demo.members.find(m=>m.id===a.id)||manager;return {}}
 if(a.action==='state')return {...demo,requests:demo.requests.filter(b=>u.admin||b.plan.dept===u.dept)};
 if(a.action==='submit'){
   if(planIssue(a.plan))throw Error(planIssue(a.plan));demo.requests.unshift(draftRecord(a.plan,a.id,u.name));
 }else if(a.action==='invite'){if(demo.members.some(m=>m.email===a.email))throw Error('Already added');demo.members.push({name:a.email,email:a.email,dept:a.dept,id:uuid()});return {code:'DEMO ONLY'}}
 else if(a.action==='remove'){demo.members=demo.members.filter(m=>m.id!==a.id)}
 else{const i=demo.requests.findIndex(b=>b.id===a.id);demo.requests[i]=reviewRecord(demo.requests[i],a,u);if(a.expense?.receipt)files[a.expense.id]=a.expense.receipt}
 return {ok:true}
}
export const receiptUrl=(id:string)=>demoMode()?files[id]:'/api/receipt?id='+encodeURIComponent(id);
export async function request(a:any):Promise<any>{
 if(demoMode())return demoAction(a);
 const get=a.action==='state';
 const response=await fetch(get?'/api/state':'/api/action',get?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(a)});
 if(!(response.headers.get('content-type')||'').includes('json'))throw Error('Connection lost. Sign in again.');
 const result:any=await response.json();if(!response.ok||result.error)throw Error(result.error||'Try again');return result;
}
export function download(rows:(string|number)[][],file:string){
 const csv=rows.map(row=>row.map(x=>'"'+(typeof x==='string'&&/^[\s]*[=+@-]/.test(x)?"'":"")+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));a.download=file+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
