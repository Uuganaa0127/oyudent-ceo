/* Used by both the local preview and the public page. No requests from the preview. */
(()=>{
 'use strict';
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function render(root,spec,language,onSend,previous=[]){
   const mn=language==='mn',t=(en,mon)=>mn?mon:en,e=escape;
   const {title,intro,questions,language:contentLang}=spec;
   const field=(q,i)=>{
     const name='reply'+i;
     const check=q.type==='multiple',rating=q.type==='rating',nps=q.type==='nps',scale=rating||nps;
     const choices=scale?Array.from({length:rating?5:11},(_,k)=>k+(rating?1:0)):q.options;
     const type=check?'checkbox':'radio';
     const value=previous[i];
     let content;
     if(q.type==='text'){
       content=`<textarea name="${name}" maxlength="1200" rows="3" aria-labelledby="prompt${i}" ${q.required?'required':''}>${e(value)}</textarea>`;
     }else{
       const options=choices.map((label,k)=>{
         const val=scale?label:k,selected=check?value?.includes(val):value===val;
         return `<label><input type="${type}" name="${name}" value="${val}" ${selected?'checked':''} ${!check&&q.required?'required':''}><span lang="${contentLang}">${e(label)}</span></label>`;
       }).join('');
       content=`${check?'<p class="os-help">'+t('Choose all that apply.','Тохирох бүх хариултыг сонгоно уу.')+'</p>':''}
         ${scale?`<p class="os-help">${rating?t('1 = Very low · 5 = Excellent','1 = Маш муу · 5 = Маш сайн'):t('0 = Not at all likely · 10 = Extremely likely','0 = Огт санал болгохгүй · 10 = Заавал санал болгоно')}</p>`:''}
         <div class="${scale?'os-scale':'os-choices'} ${nps?'os-nps':''}">${options}</div>
         ${!check&&!q.required?'<button type="button" class="os-reset" data-clear="'+name+'">'+t('Clear selection','Сонголтоо цэвэрлэх')+'</button>':''}`;
     }
     return `<fieldset aria-describedby="hint${i}"><legend id="prompt${i}"><span lang="${contentLang}">${i+1}. ${e(q.prompt)}</span>
       <small>${q.required?t('Required','Заавал'):t('Optional','Сонголтоор')}</small></legend>
       ${content}<div class="os-error" id="hint${i}" hidden>${t('Please answer this question.','Энэ асуултад хариулна уу.')}</div></fieldset>`;
   };
   root.innerHTML=`<form class="os-form" novalidate>
     <div class="os-cover"><small>${questions.length} ${t('questions','асуулт')} · ~${Math.max(1,Math.ceil(questions.length/4))} ${t('min','мин')}</small>
       <h1 lang="${contentLang}">${e(title)}</h1>${intro?`<p lang="${contentLang}">${e(intro)}</p>`:''}
       <p class="os-help">${t('Leave out names, contact details, and medical or other sensitive information.','Нэр, холбоо барих мэдээлэл, эрүүл мэндийн болон бусад нууц мэдээлэл бүү оруулна уу.')}</p>
       <progress aria-label="${t('Questions answered','Хариулсан асуулт')}" max="${questions.length}" value="0"></progress>
       <span class="os-help" data-progress></span></div>
     ${questions.map(field).join('')}
     <div class="os-error" role="alert" hidden></div>
     <button type="submit" class="os-send">${onSend?t('Submit survey','Хариултаа илгээх'):t('Test answers · No data saved','Шалгах · Хадгалахгүй')}</button>
     <div role="status"></div>
   </form>`;
   const form=root.querySelector('form'),fields=Array.from(form.querySelectorAll('fieldset'));
   const error=form.querySelector('[role=alert]'),status=form.querySelector('[role=status]'),send=form.querySelector('[type=submit]');
   function values(){
     const data=new FormData(form);
     return questions.map((q,i)=>{
       const name='reply'+i;
       if(q.type==='multiple'){const list=data.getAll(name).map(Number);return list.length?list:null}
       if(q.type==='text')return data.get(name)?.trim()||null;
       return data.has(name)?Number(data.get(name)):null;
     });
   }
   function update(){
     status.textContent='';
     const answers=values(),completed=answers.filter(a=>a!==null).length;
     form.querySelector('progress').value=completed;
     form.querySelector('[data-progress]').textContent=completed+' / '+questions.length+' '+t('answered','хариулсан');
     answers.forEach((a,i)=>{if(a!==null)fields[i].querySelector('.os-error').hidden=true});
   }
   form.oninput=update;
   form.querySelectorAll('[data-clear]').forEach(b=>b.onclick=()=>{
     form.querySelectorAll('[name="'+b.dataset.clear+'"]').forEach(n=>n.checked=false);update();
   });
   update();
   form.onsubmit=async ev=>{
     ev.preventDefault();
     if(send.disabled)return;
     const answers=values();error.hidden=true;
     const index=questions.findIndex((q,i)=>q.required&&answers[i]===null);
     if(index!==-1){
       fields[index].querySelector('.os-error').hidden=false;
       fields[index].querySelector('input,textarea').focus();
       fields[index].scrollIntoView({block:'center'});return;
     }
     if(!onSend){status.textContent=t('Answers look valid. Nothing was sent.','Хариулт бүрэн байна. Мэдээлэл илгээгээгүй.');return}
     send.disabled=true;fields.forEach(f=>f.disabled=true);
     status.textContent=t('Sending…','Илгээж байна…');
     try{await onSend(answers)}
     catch(err){
       error.textContent=err.message;error.hidden=false;status.textContent='';
       send.disabled=false;fields.forEach(f=>f.disabled=false);
     }
   };
   return values;
 }
 window.OyudentSurvey={render};
 if(!document.body.hasAttribute('data-survey-page'))return;
 const token=location.hash.slice(1),root=document.getElementById('response'),lang=document.getElementById('language');
 let language=navigator.language?.startsWith('en')?'en':'mn',spec,current;
 const t=(en,mn)=>language==='en'?en:mn;
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const nonce=Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('');
 async function request(action,fields={}){
   try{
     const response=await fetch('/api/action',{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'same-origin',
       headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action,...fields})});
     const data=await response.json();
     if(!response.ok)throw {reason:data.error};
     return data;
   }catch(err){
     throw Error(err.reason||t('Reconnect to the same Wi-Fi and try again.','Ижил Wi-Fi сүлжээнд холбогдож дахин оролдоно уу.'));
   }
 }
 async function submit(answers){
   lang.disabled=true;
   try{
     await request('respond.submit',{answers,nonce});
     lang.hidden=true;
     root.innerHTML=`<div class="os-cover" role="status" tabindex="-1"><h1>${t('Thank you!','Баярлалаа!')}</h1><p>${t('Your response was recorded. You can close this page.','Хариултыг бүртгэлээ. Хуудсыг хааж болно.')}</p></div>`;
     root.firstElementChild.focus();
   }finally{lang.disabled=false}
 }
 function draw(){
   document.documentElement.lang=language;
   lang.textContent=t('Монгол','English');lang.hidden=false;
   current=render(root,spec,language,submit,current?current():[]);
 }
 lang.onclick=()=>{language=t('mn','en');draw()};
 async function load(){
   root.textContent=t('Opening survey…','Судалгааг нээж байна…');
   try{
     spec=await request('respond.info');language=spec.language;
     document.title=spec.title+' · Oyudent';draw();
   }catch(err){
     root.innerHTML='<div class="os-cover"><p role="alert">'+escape(err.message)+'</p><button type="button">'+t('Try again','Дахин оролдох')+'</button></div>';
     root.querySelector('button').onclick=load;
   }
 }
 window.addEventListener('hashchange',()=>location.reload());
 load();
})();
