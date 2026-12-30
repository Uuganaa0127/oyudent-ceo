/* The CEO reviews a private file before any HR rows are created. */
(()=>{
'use strict';
CEO.importRoster=({s,t,esc:e,api,modal,icon,csv,close,refresh,money,num,toast})=>{
 const showCompany=!s.manager;
 const box=modal(t('Import employees','Ажилтан импортлох'),`<div class="stack">
  <div class="row"><strong>${t('New employees only','Зөвхөн шинэ ажилтан')}</strong>
   <button class="small" data-csv>${icon('download')}${t('CSV template','CSV загвар')}</button></div>
  <p class="muted">${t('Replace both sample rows. Existing employees stay unchanged. No logins, payments or invitations will be created.','Жишээ хоёр мөрийг солино уу. Бүртгэлтэй ажилтны мэдээлэл хэвээр үлдэнэ. Нэвтрэх эрх, төлбөр, урилга үүсэхгүй.')}</p>
  <label>${t('Select your employee roster','Ажилтны жагсаалтаа сонгоно уу')} · XLSX, CSV, TSV · 2 MB
  <input type="file" accept=".csv,.tsv,.xlsx"></label>
  <details><summary>${t('Column guide','Баганын заавар')}</summary>
  <p>${t('Use all ten template columns. Keep the employee code as text and start date as YYYY-MM-DD. Enter whole MNT rates and regular monthly hours. Use 0 for unassigned amounts.','Загварын 10 баганыг ашиглана. Кодыг текстээр, ажилд орсон огноог YYYY-MM-DD хэлбэрээр бичнэ. Цалин, үнэлгээг бүхэл төгрөгөөр, ажлын цагийг сараар оруулна. Тодорхойгүй бол 0 оруулна.')}</p>
  ${showCompany?`<p>${t('The extra company column is optional. The original ten-column template also works.','Компанийн нэрийг нэмэлт баганад оруулж болно. Өмнөх 10 баганатай загвар мөн тохирно.')}</p>`:''}
  <p class="muted">${t('Contract','Гэрээ')} · full / part / contract / intern<br>${t('Pay mode','Цалингийн төрөл')} · monthly / hourly</p>
  </details>
  <button class="primary" data-preview>${t('Preview employees','Ажилтнуудыг шалгах')}${icon('arrow')}</button>
  <div role="alert" class="bad" style="white-space:pre-line;overflow-wrap:anywhere" hidden></div>
  <div class="stack" data-result hidden></div>
 </div>`);
 const input=box.querySelector('input'),preview=box.querySelector('[data-preview]'),result=box.querySelector('[data-result]'),error=box.querySelector('[role="alert"]');
 const template=box.querySelector('[data-csv]');
 template.onclick=()=>csv('Oyudent-employees.csv',[
  ['code','name','department','title','contract','start','mode','rate','scheduled','overtimeRate',...(showCompany?['company']:[])],
  ['EX-001',t('Sample worker A','Жишээ ажилтан А'),t('Training','Сургалт'),t('Teacher','Багш'),'full','2027-01-01','monthly',3000000,168,0,...(showCompany?['Oyudent LLC']:[])],
  ['EX-002',t('Sample worker B','Жишээ ажилтан Б'),t('Sales','Борлуулалт'),t('Assistant','Туслах'),'part','2027-01-01','hourly',18000,80,0,...(showCompany?['Centech LLC']:[])]
 ]);
 const clear=()=>{error.hidden=true;result.replaceChildren();result.hidden=true};
 const fail=err=>{error.textContent=err.message;error.hidden=false;error.scrollIntoView({block:'nearest'})};
 const busy=flag=>{input.disabled=flag;preview.disabled=flag;template.disabled=flag};
 input.onchange=clear;
 preview.onclick=async()=>{
   clear();busy(true);
   try{
     const file=await CEO.sheetFile(input.files[0]);
     const {people,review}=await api({action:'roster.preview',file});
     if(!box.isConnected)return;
     result.innerHTML=`<div class="row"><b>${t('New employees','Шинэ ажилтан')} · ${people.length}</b><span class="chip good">${t('Ready for review','Шалгахад бэлэн')}</span></div>
     <div class="tablewrap" style="max-height:38vh" tabindex="0"><table><thead><tr>
     <th>${t('Name / Code','Нэр / Код')}</th>${showCompany?'<th>'+t('Company','Компани')+'</th>':''}<th>${t('Department / Title','Хэлтэс / Албан тушаал')}</th>
     <th>${t('Start / Contract','Эхлэх / Гэрээ')}</th><th>${t('Rate / Mode','Үнэлгээ / Төрөл')}</th>
     <th>${t('Hours / OT rate','Цаг / Илүү цагийн үнэлгээ')}</th></tr></thead>
     <tbody>${people.map(p=>`<tr>
     <td><b>${e(p.name)}</b><br><small>${e(p.code)}</small></td>${showCompany?'<td>'+e(p.company||'—')+'</td>':''}<td>${e(p.dept)}<br><small>${e(p.title)}</small></td>
     <td>${e(p.start)}<br><small>${e(p.contract)}</small></td><td>${money(p.rate)}<br><small>${p.mode==='monthly'?t('Monthly','Сарын'):t('Hourly','Цагийн')}</small></td>
     <td>${num(p.scheduled)}<br><small>${money(p.overtimeRate)}</small></td></tr>`).join('')}</tbody></table></div>
     <button class="primary">${t('Add employees','Ажилтан нэмэх')} · ${people.length}</button>`;
     result.hidden=false;result.scrollIntoView({block:'nearest'});
     const submit=result.querySelector('button');
     submit.onclick=async()=>{
       busy(true);submit.disabled=true;
       try{
         const response=await api({action:'roster.import',file,review});
         if(box.isConnected){close();await refresh()}
         toast(t('Employees added','Нэмсэн ажилтан')+' · '+response.count)
       }catch(err){fail(err);submit.disabled=false}
       finally{busy(false)}
     };
   }catch(err){fail(err)}
   finally{busy(false)}
 };
};
})();
