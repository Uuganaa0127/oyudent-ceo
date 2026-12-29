'use client';
import {useEffect, useState, useRef, createContext, useContext, Fragment} from 'react';
import type {ReactNode, FormEvent, CSSProperties} from 'react';
import {BarChart3,ClipboardList, Users, Globe2, Plus, CircleDollarSign, ChevronDown, ListFilter, Layers, Wallet, CalendarDays, Clock3, Check, CheckCheck, X, FileSpreadsheet, Search, Coins, Trash2, Pencil, Copy, Printer, LogOut, ArrowUpRight, ReceiptText, BadgeCheck, WalletCards, RotateCcw, BriefcaseBusiness, Plane, Hotel, GraduationCap, Utensils, UserRound, Package, MapPin, CarFront, FileText, Calculator, Send, Banknote, Contact, CheckCircle2, ChartPie, FolderOpen, Info, Download, UserPlus, AlertCircle, CircleX, ChevronLeft, Table2, RefreshCcw} from 'lucide-react';
import {draftRecord,lineCost,newPlan,samplePlan,planIssue,mkLine,categories,currencies,spent,metrics,today,type State,type Budget,type Plan,type Line,type Result,type Category,type Member} from './model';
import {uuid,request,download,receiptUrl} from './client';
const Lang=createContext(false);
const useT=()=>{const mn=useContext(Lang);return (a:string,b:string)=>mn?b:a};
type T=ReturnType<typeof useT>;
const cash=(v:number|null)=>v==null?'—':(v<0?'−':'')+'₮'+Math.round(Math.abs(v)).toLocaleString('en-US');
const pct=(v:number|null)=>v===null?'—':v.toFixed(1)+'%';
const day=(v:string)=>v?new Date(v.slice(0,10)+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'—';
const catName=(t:T)=>({teacher:t('Teacher fee','Багшийн хөлс'),staff:t('Staff time','Ажлын цаг'),food:t('Food','Хоол'),flight:t('Flights','Нислэг'),hotel:t('Hotel','Зочид буудал'),materials:t('Materials','Материал'),venue:t('Venue','Танхим'),transport:t('Transport','Унаа'),other:t('Other','Бусад')});
const goalName=(t:T)=>({cash:t('Cash profit','Мөнгөн ашиг'),connections:t('Connections','Харилцаа холбоо'),both:t('Cash & connections','Ашиг ба холбоо'),operations:t('Operations','Үйл ажиллагаа')});
const kinds=(t:T)=>({course:t('Course','Сургалт'),event:t('Event','Арга хэмжээ'),general:t('General','Бусад')});
const statusName=(t:T)=>({pending:t('Pending','Хүлээгдэж буй'),approved:t('Approved','Баталсан'),rejected:t('Rejected','Татгалзсан'),closed:t('Closed','Хаасан')});
const categoryIcon={teacher:GraduationCap,staff:UserRound,food:Utensils,flight:Plane,hotel:Hotel,materials:Package,venue:MapPin,transport:CarFront,other:Layers};
const factors=(t:T,c:Category)=>({
 teacher:[t('Teachers','Багш'),t('Days','Өдөр'),t('Fee / day','Өдрийн хөлс')],
 staff:[t('Hours / day','Цаг / өдөр'),t('Days','Өдөр'),t('Pay / hour','Цагийн хөлс')],
 food:[t('People','Хүн'),t('Meals each','Хоол / хүн'),t('Per meal','Хоолны үнэ')],
 flight:[t('Travelers','Зорчигч'),t('Tickets each','Тасалбар / хүн'),t('Per ticket','Тасалбарын үнэ')],
 hotel:[t('Rooms','Өрөө'),t('Nights','Хоног'),t('Per night','Хоногийн үнэ')],
 materials:[t('Units','Тоо'),t('Sets','Багц'),t('Unit cost','Нэгж үнэ')],
 venue:[t('Rooms','Танхим'),t('Days','Өдөр'),t('Daily rate','Өдрийн үнэ')],
 transport:[t('Vehicles','Машин'),t('Trips','Аялал'),t('Per trip','Нэг удаа')],
 other:[t('Quantity','Тоо'),t('Times','Удаа'),t('Unit cost','Нэгж үнэ')]
})[c];
const onPlan=(b:Budget)=>['approved','closed'].includes(b.status);

const plain=(s:string)=>s.toLowerCase().trim();
const authInit:State={mode:'local',setup:false,user:null,members:[],requests:[]};
type Execute=(a:any,done?:(result:any)=>void)=>void;
function Logo(){return <span className="logo"><span><BarChart3 strokeWidth={3}/></span>Oyudent<span className="brandext">Budget</span></span>}
function Field({label,children,wide=false}:{label:string;children:ReactNode;wide?:boolean}){return <label className={wide?'field wide':'field'}><span>{label}</span>{children}</label>}
function Sel({value,on,options,label,disabled=false}:{value:string;on:(v:string)=>void;options:Record<string,string>;label:string;disabled?:boolean}){return <span className="selectbox"><select aria-label={label} disabled={disabled} value={value} onChange={e=>on(e.target.value)}>{Object.entries(options).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select><ChevronDown size={15}/></span>}
function N({v,on,min=0,step=1,label,max=1000000000000}:{v:number;on:(v:number)=>void;min?:number;step?:number;label:string;max?:number}){
 return <input type="number" required aria-label={label} inputMode={step===1?'numeric':'decimal'} min={min} max={max} step={step} placeholder="0" value={Number.isFinite(v)?v:''} onFocus={e=>e.target.select()} onChange={e=>on(e.target.value===''?NaN:e.target.valueAsNumber)} onBlur={()=>{if(!Number.isFinite(v)&&min===0)on(0)}}/>
}
function Stat({label,value,hint,kind=''}:{label:string;value:ReactNode;hint?:ReactNode;kind?:string}){return <div className={'stat '+kind}><span>{label}</span><strong>{value}</strong>{hint&&<small>{hint}</small>}</div>}
function Badge({status}:{status:Budget['status']}){const t=useT();const Icon={pending:Clock3,approved:CheckCircle2,rejected:CircleX,closed:CheckCheck}[status];return <span className={'badge '+status}><Icon size={15}/>{statusName(t)[status]}</span>}
function Auth({s,act}:{s:State;act:Execute}){
 const t=useT(),[tab,setTab]=useState(s.setup?'setup':'login');
 const name=tab==='setup'?t('Set up your workspace','Ажлын орчин үүсгэх'):tab==='join'?t('Join a department','Хэлтэст нэгдэх'):t('Welcome back','Тавтай морил');
 if(s.mode==='site')return <section className="card auth"><h2>{t('Department access required','Хандах эрх шаардлагатай')}</h2><p>{t('Ask the budget manager to add your sign-in email under Departments.','Төсвийн эрхлэгчид бүртгэлийн имэйлээ өгнө үү.')}</p><a href="/signout-with-chatgpt?return_to=/" target="_top">{t('Switch account','Бүртгэл солих')}</a></section>;
 return <form className="card auth" onSubmit={e=>{e.preventDefault();act({action:tab,...Object.fromEntries(new FormData(e.currentTarget))})}}>
 <img className="authart" alt="" src="course.svg"/><h1>{name}</h1>
 {s.setup?<p>{t('Create the manager account on this computer. You can invite departments after signing in.','Энэ компьютер дээр удирдлагын бүртгэл үүсгээд хэлтсүүдээ урина уу.')}</p>:<div className="tabs">{['login','join'].map((x,i)=><button type="button" className={tab===x?'active':''} key={x} onClick={()=>setTab(x)}>{i?t('Use invite code','Урилгын код'):t('Sign in','Нэвтрэх')}</button>)}</div>}
 {tab!=='login'&&<Field label={t('Full name','Нэр')}><input required name="name" maxLength={120}/></Field>}
 <Field label={t('Email','Имэйл')}><input required type="email" name="email" autoComplete="email"/></Field>
 {tab==='join'&&<Field label={t('Invitation code','Урилгын код')}><input name="code" required/></Field>}
 <Field label={t('Password','Нууц үг')}><input required name="password" type="password" minLength={10} autoComplete={tab==='login'?'current-password':'new-password'} placeholder={t('At least 10 characters','10-аас доошгүй тэмдэгт')}/></Field>
 <button className="primary">{tab==='setup'?t('Create manager account','Удирдлагын бүртгэл үүсгэх'):tab==='join'?t('Join team','Нэгдэх'):t('Sign in','Нэвтрэх')}</button></form>
}
function Summary({plan:p,actual,cost}:{plan:Plan;actual?:Result|null;cost?:number}){
 const t=useT(),m=metrics(p,actual,cost),event=p.kind!=='general';
 const [seats,whatIf]=useState<number|null>(null);
 const scenario=metrics({...p,paid:seats??p.paid});
 const lossPerContact=m.profit<0&&p.targets>0?Math.ceil(-m.profit/p.targets):0;
 return <div className="summary">
 <div className="total"><span>{actual?t('Actual spending','Бодит зардал'):t('Total requested','Нийт хүссэн төсөв')}</span><strong>{cash(m.total)}</strong></div>
 {event&&<><div className="pair"><Stat label={t('Attendees','Оролцогчид')} value={m.count} hint={m.paid+t(' paying',' төлбөртэй')}/><Stat label={t('Per attendee','Нэг хүнд')} value={cash(m.per)}/></div>
 <div className="metric"><span>{actual?t('Cash collected','Орсон орлого'):t('Ticket revenue','Төлбөрийн орлого')}</span><b>{cash(m.revenue)}</b></div>
 <div className={'metric emph '+(m.profit<0?'loss':'gain')}><span>{m.profit<0?t('Loss','Алдагдал'):t('Profit','Ашиг')}</span><b>{cash(m.profit)}</b></div>
 <div className="metric"><span>{t('Profit margin','Ашгийн хувь')}</span><b>{pct(m.margin)}</b></div>
 {!actual&&<><div className="metric"><span>{t('Break-even seats','Зардлаа нөхөх суудал')}</span><b>{m.breakEven===null?t('No fee','Үнэгүй'):m.breakEven}</b></div>
 <div className="metric"><span>{t('Break-even fee','Зардал нөхөх үнэ')}</span><b>{cash(m.feeNeeded)}</b></div>
 <p className="fine">{t('Break-even assumes the total cost stays fixed. Profit includes only the expenses you enter.','Нийт зардал тогтмол гэж тооцов. Ашигт зөвхөн оруулсан зардлуудыг тооцно.')}</p>
 {p.fee>0&&<details className="whatif"><summary>{t('Test a different attendance','Оролцогчдын тоог өөрчилж үзэх')}</summary><Field label={t('What if this many people pay?','Ийм тооны хүн төлбөр төлбөл?')}><input type="number" value={seats??p.paid} onChange={e=>whatIf(Math.max(0,Math.min(1000000,Math.floor(+e.target.value))))}/></Field>
 <div className="metric"><span>{t('Profit','Ашиг')}</span><b className={scenario.profit<0?'loss':'gain'}>{cash(scenario.profit)}</b></div>
 <div className="metric"><span>{t('Margin','Ашгийн хувь')}</span><b>{pct(scenario.margin)}</b></div>
 <small>{t('Uses the same budget. Your request stays unchanged.','Төсвийн дүн тогтмол. Хүсэлт өөрчлөгдөхгүй.')}</small></details>}</>}
 </>}
 <div className="purpose"><strong><Contact size={18}/>{goalName(t)[p.goal]}</strong>
 {(p.targets>0||actual?.contacts)?<p>{actual?actual.contacts+' / ':''}{p.targets} {t('target contacts','зорилтот харилцагч')}</p>:null}
 {lossPerContact>0&&<p>{t('Net cost per target contact','Нэг зорилтот харилцагчид ногдох цэвэр зардал')} <b>{cash(lossPerContact)}</b></p>}
 {(actual?.notes||p.benefit)&&<p>{actual?.notes||p.benefit}</p>}
 </div></div>
}
function Editor({initial,s,act,cancel,example}:{initial:Plan;s:State;act:Execute;cancel:()=>void;example:boolean}){
 const mn=useContext(Lang),t=useT(),[p,setP]=useState(initial),[issue,warn]=useState(''),[id]=useState(uuid);
 const change=(a:Partial<Plan>)=>{setP(old=>({...old,...a}));warn('')};
 const edit=(i:number,a:Partial<Line>)=>change({lines:p.lines.map((l,j)=>j===i?{...l,...a}:l)});
 const event=p.kind!=='general',network=['both','connections'].includes(p.goal),depts=[...new Set([...s.members.map(m=>m.dept),...s.requests.map(r=>r.plan.dept)])];
 const fresh=(c:Category)=>mkLine(c,'',c==='food'||c==='materials'?Math.max(1,p.paid+p.free):c==='staff'?8:1,['teacher','staff','food','venue'].includes(c)?p.days:c==='hotel'?p.days+1:1);
 function submit(e:FormEvent){
  e.preventDefault();const problem=planIssue(p,mn);if(problem){warn(problem);return}
  act({action:'submit',id,plan:p},cancel)
 }
 const numberField=(key:'paid'|'free'|'fee'|'days'|'targets',label:string)=><Field label={label}><N v={p[key]} on={v=>change({[key]:v,...(key==='days'&&Number.isInteger(v)&&v>0?{lines:p.lines.map(l=>['teacher','staff','food','venue'].includes(l.category)&&l.factor===p.days?{...l,factor:v}:l)}:{})})} label={label} min={key==='days'||key==='targets'?1:0}/></Field>;
 return <form onSubmit={submit}>
 <div className="headline"><div><button className="link back" type="button" onClick={cancel}><ChevronLeft size={17}/>{t('Requests','Хүсэлт')}</button><h1>{t('New budget request','Шинэ төсвийн хүсэлт')}</h1></div>
 <div className="tabs">{Object.entries(kinds(t)).map(([k,v])=><button key={k} type="button" className={p.kind===k?'active':''} onClick={()=>{
 const kind=k as Plan['kind'];if((k==='general')!==!event&&p.lines.every(l=>!l.name&&!l.price)){change({...newPlan(p.dept,kind),title:p.title,location:p.location,date:p.date,purpose:p.purpose});return}
 change({kind,...(kind==='general'?{paid:0,free:0,fee:0,goal:'operations',targets:0}:!event?{goal:'cash'}:{})})}}>{v}</button>)}</div></div>
 {example&&<div className="alert"><Info size={18}/>{t('Example figures. Replace them with your estimates before submitting.','Жишээ дүнг илгээхээс өмнө өөрийн тооцоогоор солино уу.')}</div>}
 <div className="split"><div className="stack">
 <section className="card"><h2>{event?t('Event details','Арга хэмжээний мэдээлэл'):t('Request details','Хүсэлтийн мэдээлэл')}</h2>
 <div className="grid2">
 <Field label={t('Title','Нэр')}><input required value={p.title} maxLength={200} placeholder={t('What are you planning?','Юу төлөвлөж байна вэ?')} onChange={e=>change({title:e.target.value})}/></Field>
 <Field label={t('Department','Хэлтэс')}><input required list="teams" readOnly={!s.user?.admin} maxLength={90} value={p.dept} onChange={e=>change({dept:e.target.value})} placeholder={t('Select or type a team','Хэлтэс сонгох')}/><datalist id="teams">{depts.map(d=><option value={d} key={d}/>)}</datalist></Field>
 <Field label={event?t('Start date','Эхлэх огноо'):t('Funds needed by','Санхүүжилт авах огноо')}><input type="date" required value={p.date} onChange={e=>change({date:e.target.value})}/></Field>
 <Field label={t('Location','Байршил')}><input value={p.location} maxLength={200} onChange={e=>change({location:e.target.value})}/></Field>
 <Field wide label={t('Purpose and expected outcome','Зорилго, хүлээгдэж буй үр дүн')}><textarea required rows={2} maxLength={3500} value={p.purpose} onChange={e=>change({purpose:e.target.value})}/></Field>
 </div>
 {event&&<><h3>{t('Attendance & fees','Оролцогчид ба төлбөр')}</h3>
 <div className="grid4">{numberField('paid',t('Paying attendees','Төлбөртэй хүн'))}{numberField('free',t('Free seats','Үнэгүй суудал'))}{numberField('fee',t('Fee per person (₮)','Нэг хүний үнэ (₮)'))}{numberField('days',t('Event days','Хоног'))}</div></>}
 <h3>{t('Why approve this?','Яагаад батлах вэ?')}</h3>
 <div className="grid2"><Field label={t('Main benefit','Гол өгөөж')}><Sel label="Benefit" options={goalName(t)} value={p.goal} on={x=>change({goal:x as Plan['goal'],targets:['cash','operations'].includes(x)?0:p.targets})}/></Field>
 {network&&numberField('targets',t('Target new contacts','Шинэ харилцагчдын тоо'))}
 <Field wide label={network?t('Which partners and what follow-up?','Ямар түнштэй, хэрхэн эргэж холбогдох вэ?'):t('Expected benefit','Хүлээгдэж буй өгөөж')}><textarea maxLength={3500} required={network} value={p.benefit} rows={2} onChange={e=>change({benefit:e.target.value})} placeholder={t('Describe a measurable result and who will follow up.','Үр дүн, хариуцах хүнээ оруулна уу.')}/></Field></div></section>
 <section className="card costs"><div className="row"><h2>{t('Cost breakdown','Зардлын задаргаа')}</h2>
 <label className="toggle"><input type="checkbox" checked={p.overseas} onChange={e=>{const on=e.target.checked;change({overseas:on,lines:on?[...p.lines,...(['flight','hotel'] as Category[]).filter(c=>!p.lines.some(l=>l.category===c)).map(fresh)]:p.lines.filter(l=>!['flight','hotel'].includes(l.category)||l.name||l.price)})}}/>{t('Overseas travel','Гадаад аялал')}</label></div>
 <p>{t('Use one line per person or purchase. Check meal counts and days for each line.','Хүн, худалдан авалт бүрийг тусад нь бичнэ. Хоолны тоо, хоногийг мөр бүрд шалгана уу.')}</p>
 {p.lines.map((l,i)=>{const [q,f,r]=factors(t,l.category),Icon=categoryIcon[l.category];return <div className="costrow" key={i}>
 <div className="costhead"><Icon size={19}/><Sel label="Category" options={catName(t)} value={l.category} on={v=>edit(i,{...fresh(v as Category),name:l.name,price:l.price,currency:l.currency,fx:l.fx})}/>
 <input aria-label={t('Name and use','Нэр, зориулалт')} maxLength={230} required value={l.name} onChange={e=>edit(i,{name:e.target.value})} placeholder={l.category==='staff'?t('Person and role','Хүн, албан тушаал'):t('Item and intended use','Нэр, зориулалт')}/>
 <button type="button" className="icon danger" title={t('Remove line','Мөр устгах')} onClick={()=>change({lines:p.lines.filter((_,j)=>j!==i)})}><Trash2 size={17}/></button></div>
 <div className="costmath"><Field label={q}><N label={q} v={l.qty} on={v=>edit(i,{qty:v})} min={.01} step={.01}/></Field><Field label={f}><N label={f} v={l.factor} on={v=>edit(i,{factor:v})} min={.01} step={.01}/></Field><Field label={r}><N label={r} v={l.price} on={v=>edit(i,{price:v})} step={.01}/></Field>
 <Field label={t('Currency','Валют')}><Sel label="Currency" options={Object.fromEntries(currencies.map(c=>[c,c]))} value={l.currency} on={v=>edit(i,{currency:v as Line['currency'],fx:v==='MNT'?1:0})}/></Field>
 <div className="subtotal">{cash(lineCost(l))}</div></div>
 {l.currency!=='MNT'&&<div className="fx"><Field label={'1 '+l.currency+' = ? MNT'}><N label="MNT rate" min={.0001} v={l.fx} step={.0001} on={fx=>edit(i,{fx})}/></Field><small>{t('Enter the rate from your quote.','Үнийн саналын ханшийг оруулна уу.')}</small></div>}
 {l.category==='food'&&<button type="button" className="link mini" onClick={()=>edit(i,{qty:p.paid+p.free+p.lines.filter(l=>l.category==='staff').length+p.lines.filter(l=>l.category==='teacher').reduce((s,l)=>s+l.qty,0),factor:p.days})}>{t('Use attendees + teachers + staff, one meal daily','Оролцогч, багш, ажилтныг оруулах, өдөрт нэг хоол')}</button>}
 </div>})}
 <div className="actions wrap">{categories.map(c=><button disabled={p.lines.length>=60} type="button" className="small" key={c} onClick={()=>change({lines:[...p.lines,fresh(c)]})}><Plus size={15}/>{catName(t)[c]}</button>)}</div>
 </section></div>
 <aside className="card sticky"><Summary plan={p}/>{issue&&<div className="notice">{issue}</div>}<button className="primary full" onClick={()=>{const err=planIssue(p,mn);warn(err)}}><Send size={17}/>{t('Submit request','Хүсэлт илгээх')}</button><button type="button" className="bare full" onClick={cancel}>{t('Cancel','Цуцлах')}</button></aside></div>
 </form>
}

function Detail({b,s,act,back,copy}:{b:Budget;s:State;act:Execute;back:()=>void;copy:()=>void}){
 const t=useT(),p=b.plan,m=metrics(p),event=p.kind!=='general',cost=spent(b),admin=s.user?.admin,active=b.status==='approved',closed=b.status==='closed',remaining=b.approved-cost;
 const [panel,show]=useState(''),[approved,setApproved]=useState(m.total),[note,setNote]=useState(''),[problem,error]=useState(''),[upload,load]=useState(false),[eid,setId]=useState(uuid);
 const [amount,amt]=useState(0),[result,outcome]=useState<Result>(b.result||{paid:p.paid,free:p.free,contacts:0,revenue:0,notes:''});
 const r=b.result,actual=metrics(p,r,cost);
 const popup=(a:string)=>{error('');show(a)};
 function save(a:any){act({...a,id:b.id},()=>{show('');setId(uuid());amt(0)})}
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();error('');const form=new FormData(e.currentTarget);
  if(panel==='expense'){
   const file=form.get('file') as File;let receipt:string|undefined;
   if(file?.size){
    if(file.size>3*1024*1024||!['image/jpeg','image/png','application/pdf'].includes(file.type))return error(t('Choose a JPG, PNG or PDF up to 3 MB.','3 МБ хүртэл JPG, PNG эсвэл PDF сонгоно уу.'));
    load(true);try{receipt=await new Promise<string>((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result as string);reader.onerror=no;reader.readAsDataURL(file)})}catch{return error('File error')}finally{load(false)}
   }
   save({action:'spend',expense:{id:eid,amount,line:Number(form.get('line')),date:form.get('date'),detail:form.get('detail'),payee:form.get('payee'),...(receipt?{receipt}:{})}});
  }else if(panel==='close')save({action:'close',result});
  else if(panel.startsWith('void'))save({action:'void',expenseId:panel.slice(4),reason:form.get('reason')});
  else if(panel==='reopen')save({action:'reopen'});
  else save({action:'decide',approved:panel==='approved'?approved:0,status:panel,decision:note});
 }
 const title=panel==='expense'?t('Record an expense','Зардал бүртгэх'):panel==='close'?t('Report actual results','Бодит үр дүнг тайлагнах'):panel==='reopen'?t('Reopen budget','Төсвийг дахин нээх'):panel.startsWith('void')?t('Void expense','Зардлыг хүчингүй болгох'):panel==='approved'?t('Approve request','Хүсэлт батлах'):t('Reject request','Хүсэлтээс татгалзах');
 return <>
 <div className="headline"><div><button className="link back" onClick={back}><ChevronLeft size={16}/>{t('Requests','Хүсэлт')}</button><h1>{p.title}</h1><div className="meta">{p.dept} &nbsp; / &nbsp; {b.by} &nbsp; / &nbsp; {day(p.date)} &nbsp; {p.location}</div></div>
 <div className="actions noPrint"><button title={t('Print or save PDF','Хэвлэх')} onClick={()=>window.print()}><Printer size={17}/> PDF</button><button onClick={copy}><Copy size={16}/>{t('Duplicate','Хуулбарлах')}</button></div></div>
 <div className="split"><div className="stack">
 <section className="card"><div className="row"><h2>{kinds(t)[p.kind]}{p.overseas?' / '+t('Overseas travel','Гадаад аялал'):''}</h2><Badge status={b.status}/></div><p className="bodycopy">{p.purpose}</p>
 {event&&<div className="grid4 pale"><Stat label={t('Paying','Төлбөртэй')} value={p.paid}/><Stat label={t('Free seats','Үнэгүй')} value={p.free}/><Stat label={t('Fee / person','Нэг хүний үнэ')} value={cash(p.fee)}/><Stat label={t('Days','Өдөр')} value={p.days}/></div>}
 {b.reviewed&&<p className="fine">{t('Reviewed','Хянасан')} {day(b.reviewed)}{b.decision?' — '+b.decision:''}</p>}
 </section>
 {onPlan(b)&&<section className="card"><div className="row"><h2>{t('Spending','Зарцуулалт')}</h2>{active&&<button className="primary small" onClick={()=>popup('expense')}><Plus size={17}/>{t('Add expense','Зардал нэмэх')}</button>}</div>
 <div className="grid3 figures"><Stat label={t('Approved','Баталсан')} value={cash(b.approved)}/><Stat label={t('Spent','Зарцуулсан')} value={cash(cost)}/><Stat label={remaining>=0?t('Remaining','Үлдэгдэл'):t('Over budget','Хэтэрсэн')} value={cash(Math.abs(remaining))} kind={remaining<0?'loss':'gain'}/></div>
 <div className="bar"><i style={{width:Math.min(cost/b.approved*100,100)+'%',background:remaining<0?'#c94035':undefined}}/></div>
 {b.expenses.length===0&&<p>{t('No expenses recorded yet. Add payments as they happen.','Зардал бүртгэгдээгүй байна.')}</p>}
 {b.expenses.map(e=><div key={e.id} className={'entry '+(e.void?'voided':'')}><ReceiptText size={20}/><div className="grow"><strong>{e.detail}</strong><small>{e.payee} / {day(e.date)} / {e.by}</small>
 <small>{p.lines[e.line]?.name||t('Unplanned','Төлөвлөөгүй')}{e.void?' — '+t('Voided','Хүчингүй')+' · '+e.void:''}</small></div><b>{cash(e.amount)}</b>
 {e.receipt&&<a href={receiptUrl(e.id)} download={s.mode==='demo'?'receipt.'+(receiptUrl(e.id).includes('pdf')?'pdf':receiptUrl(e.id).includes('png')?'png':'jpg'):undefined} className="link"><Download size={16}/>{t('Receipt','Баримт')}</a>}
 {admin&&!e.void&&active&&<button className="icon danger" title={t('Void expense','Хүчингүй болгох')} onClick={()=>popup('void'+e.id)}><CircleX size={17}/></button>}</div>)}
 {active&&<button className="topgap" onClick={()=>popup('close')}><CheckCheck size={17}/>{t('Finish & report results','Дуусгаж тайлагнах')}</button>}
 </section>}
 {closed&&r&&<section className="card"><div className="row"><h2>{t('Actual results','Бодит үр дүн')}</h2>{admin&&<button className="small" onClick={()=>popup('reopen')}><RotateCcw size={15}/>{t('Reopen','Дахин нээх')}</button>}</div>
 {event&&<div className="grid4 figures"><Stat label={t('Attended','Оролцсон')} value={actual.count+' / '+m.count} hint={r.paid+t(' paying',' төлбөртэй')}/><Stat label={t('Collected','Хураасан')} value={cash(r.revenue)}/><Stat label={t('Net profit','Ашиг')} value={cash(actual.profit)} kind={actual.profit<0?'loss':'gain'} hint={t('Plan ','Төлөвлөгөө ')+cash(m.profit)}/><Stat label={t('Margin','Ашгийн хувь')} value={pct(actual.margin)} hint={t('Plan ','Төлөвлөгөө ')+pct(m.margin)}/></div>}
 <p className="bodycopy"><b>{t('New contacts','Шинэ харилцагч')} {r.contacts} / {p.targets}</b></p><p>{r.notes}</p></section>}
 <section className="card linecard"><h2>{t('Planned vs. actual costs','Төлөвлөсөн ба бодит зардал')}</h2>
 {p.lines.map((l,i)=>{const Icon=categoryIcon[l.category];const [q,f,rate]=factors(t,l.category),v=spent(b,i);return <div key={i} className="entry"><span className="typeicon"><Icon size={19}/></span><div className="grow"><strong>{l.name}</strong><small>{catName(t)[l.category]} · {l.qty} {q.toLowerCase()} × {l.factor} {f.toLowerCase()} × {l.currency==='MNT'?cash(l.price):l.price+' '+l.currency+' @ '+l.fx+' ₮'}</small></div><div className="amount"><strong>{cash(lineCost(l))}</strong>{onPlan(b)&&<small className={v>lineCost(l)?'loss':''}>{t('Spent ','Бодит ')}{cash(v)}</small>}</div></div>})}
 {spent(b,-1)>0&&<div className="row loss"><b>{t('Unplanned expenses','Төлөвлөөгүй зардал')}</b><b>{cash(spent(b,-1))}</b></div>}</section></div>
 <aside className="card sticky"><Summary plan={p}/>{b.status==='pending'&&admin&&<div className="actions review"><button className="reject" onClick={()=>popup('rejected')}><X size={18}/>{t('Reject','Татгалзах')}</button><button className="primary" onClick={()=>popup('approved')}><Check size={18}/>{t('Approve','Батлах')}</button></div>}
 {b.status==='pending'&&!admin&&<p>{t('Waiting for manager review.','Удирдлагын шийдвэр хүлээж байна.')}</p>}
 <small className="ref">#{b.id.slice(0,8).toUpperCase()} &nbsp; {t('Submitted','Илгээсэн')} {day(b.created)}</small></aside></div>
 {panel&&<div className="overlay" onKeyDown={e=>{if(e.key==='Escape')popup('')}}><form role="dialog" aria-modal="true" className="card dialog" onSubmit={submit}><div className="row"><h2>{title}</h2><button type="button" className="icon" onClick={()=>popup('')}><X size={20}/></button></div>
 {panel==='expense'?<>
 <Field label={t('Planned item','Төлөвлөсөн зардал')}><select required name="line" defaultValue=""><option value="" disabled>{t('Select item','Зардал сонгох')}</option>{p.lines.map((l,i)=><option value={i} key={i}>{l.name}</option>)}<option value="-1">{t('Unplanned expense','Төлөвлөөгүй зардал')}</option></select></Field>
 <div className="grid2"><Field label={t('Amount paid (₮)','Төлсөн дүн (₮)')}><N label="MNT" min={1} v={amount} on={amt}/></Field><Field label={t('Date paid','Төлсөн огноо')}><input name="date" type="date" required max={today()} defaultValue={today()}/></Field></div>
 <Field label={t('Paid to','Хүлээн авагч')}><input name="payee" required maxLength={200}/></Field><Field label={t('What did this pay for?','Юунд зарцуулсан бэ?')}><textarea name="detail" rows={2} required maxLength={1000}/></Field>
 <Field label={t('Receipt (optional, JPG / PNG / PDF up to 3 MB)','Баримт (заавал биш, JPG / PNG / PDF 3 МБ хүртэл)')}><input name="file" type="file" accept="image/png,image/jpeg,application/pdf"/></Field>
 {amount>remaining&&<div className="notice">{t('This will put the budget over by ','Хэтрэх дүн ')}{cash(amount-remaining)}</div>}</>:panel==='close'?<>
 <p>{t('Check that every expense is recorded before closing. The manager can reopen this budget.','Хаахаасаа өмнө бүх зардлаа бүртгэсэн эсэхийг шалгана уу.')}</p>
 <div className="grid2">{([...(event?['paid','free','revenue']:[]),'contacts'] as ('paid'|'free'|'revenue'|'contacts')[]).map(k=>{const label={paid:t('Paid attendees','Төлбөртэй'),free:t('Free attendees','Үнэгүй'),revenue:t('Cash collected (₮)','Орсон орлого (₮)'),contacts:t('New contacts','Шинэ харилцагч')}[k];return <Field key={k} label={label}><N label={label} v={result[k]} on={n=>outcome({...result,[k]:n})}/></Field>})}</div>
 {event&&<div className="alert">{t('Profit after recorded costs','Бүртгэсэн зардлын дараах ашиг')} {cash(result.revenue-cost)} ({pct(metrics(p,result,cost).margin)})</div>}
 <Field label={t('Results, partnerships and next steps','Үр дүн, хамтын ажиллагаа, дараагийн алхам')}><textarea required rows={3} maxLength={3500} value={result.notes} onChange={e=>outcome({...result,notes:e.target.value})}/></Field></>:panel==='reopen'?<p>{t('Allow edits to the expense report and results?','Зардал, үр дүнг засварлах уу?')}</p>:panel.startsWith('void')?<Field label={t('Reason for correction','Засварын шалтгаан')}><input name="reason" maxLength={200} required/></Field>:<>
 <p>{p.title} · {cash(m.total)}</p>
 {panel==='approved'&&<Field label={t('Approved amount (₮)','Батлах дүн (₮)')}><N v={approved} on={setApproved} label="MNT" min={1} max={m.total}/></Field>}
 <Field label={panel==='approved'?t('Conditions or comments','Нөхцөл, тайлбар'):t('Reason for rejection','Татгалзах шалтгаан')}><textarea maxLength={3500} rows={3} required={panel==='rejected'} value={note} onChange={e=>setNote(e.target.value)}/></Field></>}
 {problem&&<div className="notice">{problem}</div>}
 <button disabled={upload} className={'full '+(panel==='rejected'||panel.startsWith('void')?'reject':'primary')}>{title}</button>
 </form></div>}</>
}

function Teams({s,act}:{s:State;act:Execute}){
 const t=useT(),[code,setCode]=useState(''),[dept,team]=useState(''),[email,mail]=useState(''),[remove,ask]=useState('');
 const groups=[...new Set([...s.members.map(x=>x.dept),...s.requests.map(x=>x.plan.dept)])].sort();
 return <><div className="headline"><h1>{t('Departments','Хэлтсүүд')}</h1></div><div className="split">
 <div className="stack"><section className="card"><h2>{t('Department access','Хэлтсийн эрх')}</h2><p>{t('Staff can see their department’s requests and record expenses. Only you can approve or reject.','Ажилтнууд өөрийн хэлтсийн хүсэлтийг харж, зардлаа бүртгэнэ. Зөвхөн та батлах эсвэл татгалзах эрхтэй.')}</p>
 {!groups.length&&<p className="pale">{t('Add your first department member using their email and team name.','Эхний ажилтны имэйл, хэлтсийн нэрийг оруулна уу.')}</p>}
 {groups.map(d=>{const list=s.requests.filter(b=>b.plan.dept===d&&onPlan(b));return <Fragment key={d}><div className="row dept"><b>{d}</b><span>{t('Spent ','Зарцуулсан ')}{cash(list.reduce((n,b)=>n+spent(b),0))} / {cash(list.reduce((n,b)=>n+b.approved,0))}</span></div>
 {s.members.filter(x=>x.dept===d).map(x=><div className="entry" key={x.id}><UserRound size={19}/><div className="grow"><strong>{x.name||x.email}</strong><small>{x.pending?t('Waiting to join','Нэгдэхийг хүлээж байна'):x.email}</small></div>{remove===x.id?<><button className="small reject" onClick={()=>act({action:'remove',id:x.id},()=>{ask('');setCode('')})}>{t('Revoke access','Эрх цуцлах')}</button><button className="icon" onClick={()=>ask('')}><X/></button></>:<button className="icon danger" title={t('Revoke access','Эрх цуцлах')} onClick={()=>ask(x.id)}><Trash2 size={16}/></button>}</div>)}</Fragment>})}</section></div>
 <aside className="stack"><form className="card stack" onSubmit={e=>{e.preventDefault();act({action:'invite',email:email.trim(),dept:dept.trim()},res=>{setCode(res.code||'');mail('')})}}><h2>{t('Add a team member','Ажилтан нэмэх')}</h2>
 <Field label={t('Department','Хэлтэс')}><input list="teams" required value={dept} maxLength={90} onChange={e=>team(e.target.value)} placeholder={t('Select or type a team','Хэлтсийн нэр')}/><datalist id="teams">{groups.map(g=><option value={g} key={g}/>)}</datalist></Field>
 <Field label={t('Work email','Ажлын имэйл')}><input type="email" required value={email} onChange={e=>mail(e.target.value)}/></Field><button className="primary"><UserPlus size={17}/>{s.mode==='site'?t('Add member','Нэмэх'):t('Create invite code','Урилгын код үүсгэх')}</button>
 {code&&<div className="pale"><small>{t('Single-use code, expires in 7 days','Нэг удаагийн код, 7 хоног хүчинтэй')}</small><strong className="code">{code}</strong><p>{t('Save this code now. Share it privately with this person. No email was sent.','Кодыг одоо хадгалж ажилтанд хувиар илгээнэ үү. Имэйл илгээгээгүй.')}</p></div>}
 <small>{s.mode==='site'?t('Also add this email as a viewer in the site sharing settings.','Энэ имэйлийг сайтын хандалтын тохиргоонд үзэгчээр нэмнэ үү.'):s.mode==='demo'?t('Invitations are simulated in this demo.','Туршилтын урилга.'):s.lan?t('Staff address','Ажилтны хаяг')+' '+s.lan:t('Only this computer is connected. See the setup guide for office access.','Одоогоор зөвхөн энэ компьютерээс хандана. Дотоод сүлжээний зааврыг харна уу.')}</small></form></aside></div></>
}
function Dashboard({s,report,open,create,teams}:{s:State;report:boolean;open:(b:Budget)=>void;create:(p:Plan,demo?:boolean)=>void;teams:()=>void}){
 const t=useT(),mn=useContext(Lang),[filter,set]=useState('all'),[dept,team]=useState(''),[search,find]=useState('');
 const all=s.requests.filter(b=>(!dept||b.plan.dept===dept)&&(!report||onPlan(b))&&plain([b.plan.title,b.by,b.plan.dept,b.plan.purpose,b.plan.location,...b.expenses.flatMap(e=>[e.detail,e.payee])].join(' ')).includes(plain(search)));
 const filtered=all.filter(b=>filter==='all'||(filter==='over'?spent(b)>b.approved:b.status===filter));
 const active=all.filter(onPlan),total=active.reduce((n,b)=>n+b.approved,0),actual=active.reduce((n,b)=>n+spent(b),0),waiting=all.filter(b=>b.status==='pending'),left=total-actual;
 const finished=active.filter(b=>b.status==='closed'&&b.plan.kind!=='general'&&b.result);
 const profit=finished.reduce((n,b)=>n+b.result!.revenue-spent(b),0);
 const groups=[...new Set([...s.members.map(m=>m.dept),...s.requests.map(b=>b.plan.dept)])].sort();
 const deptDefault=s.user?.admin?'':s.user!.dept;
 const tabs:Record<string,string>=report?{all:t('All budgets','Бүх төсөв'),approved:t('Open','Нээлттэй'),closed:t('Closed','Хаасан'),over:t('Over budget','Хэтэрсэн')}:{all:t('All requests','Бүх хүсэлт'),...statusName(t)};
 const cards=[
 report?{label:t('Event profit','Арга хэмжээний ашиг'),value:cash(profit),icon:ChartPie,color:'purple',hint:t('Completed courses & events','Дууссан сургалт, арга хэмжээ')}:
 {label:t('Pending review','Шийдвэр хүлээж буй'),value:waiting.length,icon:Clock3,color:'yellow',hint:cash(waiting.reduce((n,b)=>n+metrics(b.plan).total,0))+t(' requested',' хүссэн')},
 {label:t('Approved budget','Баталсан төсөв'),value:cash(total),icon:BadgeCheck,color:'green',hint:active.length+t(' funded requests',' баталсан хүсэлт')},
 {label:t('Actual spending','Бодит зардал'),value:cash(actual),icon:Wallet,color:'blue',hint:(total?(actual/total*100).toFixed(1):0)+t('% of approved','% зарцуулсан')},
 {label:t('Remaining budget','Үлдсэн төсөв'),value:cash(left),icon:Coins,color:'purple',hint:active.filter(b=>spent(b)>b.approved).length+t(' over budget',' төсөв хэтэрсэн')}
 ];
 function exportCsv(){
  const header=['Reference','Title','Department','Requested by','Event date','Status','Requested MNT','Approved MNT','Spent MNT','Remaining MNT','Expected attendees','Paid seats','Fee MNT','Projected revenue','Projected profit','Margin %','Benefit','Contact target','Follow-up','Actual attendance','Revenue received','Actual profit','Actual margin %','New contacts','Outcomes','Decision'];
  const data=filtered.map(b=>{const p=b.plan,m=metrics(p),r=b.status==='closed'?b.result:null,x=metrics(p,r,spent(b)),event=p.kind!=='general';return [b.id,p.title,p.dept,b.by,p.date,b.status,m.total,b.approved,spent(b),onPlan(b)?b.approved-spent(b):'',...event?[m.count,p.paid,p.fee,m.revenue,m.profit,pct(m.margin)]:['','','','','',''],goalName(t)[p.goal],p.targets,p.benefit,...r&&event?[x.count,x.revenue,x.profit,pct(x.margin)]:['','','',''],r?.contacts??'',r?.notes||'',b.decision]});
  const ledger=filtered.flatMap(b=>b.expenses.map(e=>[b.id,b.plan.title,b.plan.dept,e.date,e.by,e.payee,b.plan.lines[e.line]?.name||'Unplanned',e.detail,e.amount,e.receipt?'Yes':'No',e.void||'']));
  download([header,...data,[],['Reference','Title','Department','Date paid','Recorded by','Payee','Planned item','Actual use','Amount MNT','Receipt','Void reason'],...ledger],'Oyudent-'+today());
 }
 return <>
 <div className="headline"><h1>{report?t('Spending & results','Зарцуулалт ба үр дүн'):t('Budget requests','Төсвийн хүсэлт')}</h1>
 <div className="actions">{report?<button onClick={exportCsv}><Download size={17}/>{t('Export CSV','CSV татах')}</button>:<button className="primary" onClick={()=>create(newPlan(deptDefault,'general'))}><Plus size={20}/>{t('New request','Шинэ хүсэлт')}</button>}</div></div>
 <div className="cards">{cards.map(({label,value,icon:Icon,color,hint},i)=><div className="kpi" key={i}><div><span className={'chip '+color}><Icon size={18}/></span>{label}</div><strong className={i===3&&left<0?'loss':''}>{value}</strong><small>{hint}</small></div>)}</div>
 {!report&&<div className="banner"><div><h2>{t('Course & event calculator','Сургалт, арга хэмжээний тооцоолуур')}</h2><p>{t('Plan attendance, fees and costs to see profit, margin and break-even seats.','Оролцогч, төлбөр, зардлаас ашиг, ашгийн хувь, зардал нөхөх суудлаа тооцоорой.')}</p><div className="actions">
 <button className="dark" onClick={()=>create(newPlan(deptDefault))}><Calculator size={17}/>{t('Plan a course','Сургалт төлөвлөх')}</button>
 <button className="bare" onClick={()=>{const p=samplePlan(mn);if(deptDefault)p.dept=deptDefault;create(p,true)}}>{t('Try an example','Жишээ үзэх')}</button></div></div><img src="course.svg" alt=""/></div>}
 <section className="card tablecard"><div className="toolbar">
 <div className="search"><Search size={17}/><input type="search" aria-label="Search" value={search} onChange={e=>find(e.target.value)} placeholder={t('Search requests','Хүсэлт хайх')}/></div>
 {s.user?.admin&&<Sel label="Department" value={dept} on={team} options={{'':t('All departments','Бүх хэлтэс'),...Object.fromEntries(groups.map(g=>[g,g]))}}/>}
 <div className="filters">{Object.entries(tabs).map(([k,v])=><button key={k} className={k===filter?'chosen':''} onClick={()=>set(k)}>{v}{k==='pending'&&waiting.length>0&&<em>{waiting.length}</em>}</button>)}</div></div>
 <div className="scrolltable"><table><thead><tr>{(report?[t('Budget','Төсөв'),t('Department','Хэлтэс'),t('Approved','Баталсан'),t('Spent','Зарцуулсан'),t('Balance','Үлдэгдэл'),t('Status','Төлөв')]:[t('Request','Хүсэлт'),t('Department','Хэлтэс'),t('Date needed','Огноо'),t('Requested','Хүссэн дүн'),t('Benefit','Өгөөж'),t('Status','Төлөв')]).map((v,i)=><th key={i}>{v}</th>)}</tr></thead><tbody>
 {filtered.map(b=>{const p=b.plan,m=metrics(p),Ic={course:GraduationCap,event:CalendarDays,general:BriefcaseBusiness}[p.kind];return <tr key={b.id} onClick={()=>open(b)}>
 <td><button className="requestTitle"><span className={'typeicon '+p.kind}><Ic size={19}/></span><span><strong>{p.title}</strong><small>{b.by}{p.kind!=='general'?' · '+m.count+t(' attendees',' хүн'):''}</small></span></button></td><td>{p.dept}</td>
 {report?<><td>{cash(b.approved)}</td><td>{cash(spent(b))}</td><td className={spent(b)>b.approved?'loss':''}>{cash(b.approved-spent(b))}</td></>:<><td>{day(p.date)}</td><td><b>{cash(m.total)}</b></td><td>{goalName(t)[p.goal]}{p.kind!=='general'&&<small className={m.profit<0?'loss':'gain'}>{pct(m.margin)}{m.margin!==null?t(' margin',' ашиг'):''}</small>}</td></>}
 <td><Badge status={b.status}/></td></tr>})}</tbody></table></div>
 {filtered.length===0&&<div className="empty"><FolderOpen/><h3>{all.length||search||dept?t('No matching requests','Тохирох хүсэлт алга'):report?t('No approved budgets yet','Баталсан төсөв алга'):t('No requests yet','Одоогоор хүсэлт алга')}</h3>
 {s.user?.admin&&!s.requests.length&&!report?<button className="link" onClick={teams}><UserPlus size={16}/>{t('Invite your first department','Эхний хэлтсээ урих')}</button>:<p>{t('Requests will appear here as they are submitted and reviewed.','Хүсэлт илгээж, хянасны дараа энд харагдана.')}</p>}</div>}
 </section>
 {report&&<section className="card topgap"><div className="row"><h2>{t('Expense ledger','Зардлын бүртгэл')}</h2><ReceiptText size={20}/></div>
 {!filtered.some(b=>b.expenses.length)&&<p>{t('Open an approved budget to add its first expense.','Баталсан төсвөө нээж зардал оруулна уу.')}</p>}
 {filtered.flatMap(b=>b.expenses.map(e=><button key={e.id} className={'entry wideentry '+(e.void?'voided':'')} onClick={()=>open(b)}><div className="grow"><strong>{e.detail}</strong><small>{b.plan.dept} · {b.plan.title} · {e.payee} · {day(e.date)}{e.void?' / '+t('Voided','Хүчингүй'):''}</small></div>{e.receipt&&<ReceiptText size={16}/>}<b>{cash(e.amount)}</b></button>))}</section>}
 </>
}
export default function App(){
 const [mn,language]=useState(false);
 useEffect(()=>{try{language(localStorage.getItem('oyudent-lang')==='mn')}catch{}},[]);
 return <Lang.Provider value={mn}><Root mn={mn} toggle={()=>{language(!mn);try{localStorage.setItem('oyudent-lang',mn?'en':'mn')}catch{}}}/></Lang.Provider>
}
function Root({mn,toggle}:{mn:boolean;toggle:()=>void}){
 const t=useT(),[s,state]=useState<State>(authInit),[ready,loaded]=useState(false),[tab,nav]=useState((window as any).bootSection||'requests'),[id,select]=useState((window as any).bootID||''),[draft,edit]=useState<Plan|null>(null),[example,setExample]=useState(false),[msg,err]=useState(''),[busy,wait]=useState(false),[menu,more]=useState(false);
 const guard=useRef(false),seq=useRef(0);
 const admin=!!s.user?.admin,demo=s.mode==='demo',current=s.requests.find(x=>x.id===id);
 const go=(to:string,selected='',p:Plan|null=null,isDemo=false)=>{nav(to);select(selected);edit(p);setExample(isDemo);more(false);err('');window.scrollTo(0,0)};
 async function refresh(){const n=++seq.current;const next=await request({action:'state'});if(n===seq.current){state(next);loaded(true);if(parent!==window)parent.postMessage({pending:next.requests.filter((b:Budget)=>b.status==='pending').length,userID:next.user?.id},location.origin)}}
 useEffect(()=>{
  const poll=()=>{if(!guard.current&&!document.hidden)refresh().catch(()=>err('Cannot reach server. / Серверт холбогдсонгүй.'))};
  refresh().catch(()=>err('Cannot reach server. / Серверт холбогдсонгүй.'));const timer=setInterval(poll,20000);window.addEventListener('focus',poll);
  return ()=>{clearInterval(timer);window.removeEventListener('focus',poll)}
 },[]);
 const act:Execute=async(a,done)=>{
  if(guard.current)return;guard.current=true;wait(true);err('');
  try{const response=await request(a);await refresh();done?.(response);if(['setup','login','join','logout','reset','role'].includes(a.action))go('requests')}catch(e){err((e as Error).message)}finally{guard.current=false;wait(false)}
 };
 const pages=[['requests',t('Requests','Хүсэлт'),ClipboardList],['spend',t('Spending','Зарцуулалт'),WalletCards],...(admin?[['teams',t('Departments','Хэлтсүүд'),Users]]:[]) ] as [string,string,typeof Users][];
 return <><header><div className="shell top"><button className="bare" onClick={()=>go('requests')}><Logo/></button>
 {s.user&&<nav>{pages.map(([key,title,Icon])=><button key={key} className={tab===key?'selected':''} onClick={()=>go(key)}><Icon size={18}/>{title}</button>)}</nav>}
 <div className="right"><button className="bare lang" onClick={toggle}><Globe2 size={17}/>{mn?'EN':'MN'}</button>
 {s.user&&<button className="avatar" title={s.user.name} onClick={()=>more(!menu)}>{s.user.name.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase()}</button>}
 {menu&&s.user&&<div className="popup card"><strong>{s.user.name}</strong><small>{admin?t('Manager','Удирдлага'):s.user.dept}</small>
 <button className="bare" onClick={()=>{more(false);refresh().catch(e=>err(e.message))}}><RefreshCcw size={16}/>{t('Refresh','Шинэчлэх')}</button>
 {demo?<button className="bare" onClick={()=>act({action:'reset'})}><RotateCcw size={16}/>{t('Reset demo','Жишээг сэргээх')}</button>:s.mode==='site'?<a href="/signout-with-chatgpt?return_to=/" target="_top">Sign out</a>:<button className="bare" onClick={()=>act({action:'logout'})}><LogOut size={16}/>{t('Sign out','Гарах')}</button>}</div>}</div></div></header>
 {demo&&<div className="demobar"><div className="shell row"><span>{t('Interactive demo · Sample data resets on reload','Туршилт · Дахин нээхэд жишээ өгөгдөл сэргэнэ')}</span><Sel label="Demo role" on={id=>act({action:'role',id})} value={s.user!.id} options={{demo:t('Manager view','Удирдлага'),...Object.fromEntries(s.members.map(m=>[m.id,m.dept+' / '+m.name]))}}/></div></div>}
 {msg&&<div className="errorToast" role="alert">{msg}<button className="icon" onClick={()=>err('')}><X size={15}/></button></div>}
 {busy&&<div className="busy"/>}
 <main className="shell">{!ready?<div className="empty">{msg?<button onClick={()=>location.reload()}>Retry</button>:<div className="spinner"/>}</div>:!s.user?<Auth key={String(s.setup)} s={s} act={act}/>:draft?<Editor s={s} initial={draft} example={example} act={act} cancel={()=>go('requests')}/>:current?<Detail key={id} b={current} s={s} act={act} back={()=>go(tab)} copy={()=>go('requests','',{...current.plan,date:''})}/>:tab==='teams'&&admin?<Teams s={s} act={act}/>:<Dashboard key={tab} s={s} report={tab==='spend'} open={b=>go(tab,b.id)} create={(p,d)=>go('requests','',p,d)} teams={()=>go('teams')}/>}</main></>
}

