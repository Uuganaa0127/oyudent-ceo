/* Whole MNT only. The visible value is grouped. Data sent to the API is always numeric.
   Money fields opt in, so dates, hours, identifiers and account numbers stay untouched. */
(()=>{
 'use strict';
 const digits=/^\d+$/,grouped=/^\d{1,3}(?:,\d{3})+$/;
 const decimal=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
 const attrs='type="text" inputmode="numeric" data-mnt autocomplete="off" spellcheck="false"';
 function parse(value){
  if(value==null||value==='')return 0;
  const text=String(value);
  if(!digits.test(text)&&!grouped.test(text))return NaN;
  const amount=Number(text.replaceAll(',',''));
  return Number.isSafeInteger(amount)?amount:NaN;
 }
 function format(value){
  if(value==null||value==='')return '';
  const n=parse(value);
  return Number.isNaN(n)?String(value):decimal.format(n);
 }
 const read=field=>field.hasAttribute('data-mnt')?parse(field.value):Number(field.value);
 function validate(field){
  const amount=read(field),min=Number(field.min||0),max=Number(field.max||Number.MAX_SAFE_INTEGER);
  const mn=document.documentElement.lang==='mn';
  let message='';
  if(field.value!==''){
   if(!Number.isSafeInteger(amount))message=mn?'Төгрөгийн дүнг бүхэл тоогоор зөв оруулна уу.':'Enter whole MNT, for example 1,250,000.';
   else if(amount<min)message=(mn?'Хамгийн бага дүн ₮':'Minimum amount ₮')+format(min);
   else if(amount>max)message=(mn?'Хамгийн их дүн ₮':'Maximum amount ₮')+format(max);
  }
  field.setCustomValidity(message);
 }
 function set(field,value){
  if(!field.hasAttribute('data-mnt')){field.value=value;return}
  field.value=format(value);
  validate(field);
 }
 // Grouping separators are visual only. Editing through one should remove a digit.
 const edited=new WeakSet();
 document.addEventListener('beforeinput',event=>{
  const field=event.target;
  if(!field.matches?.('input[data-mnt]'))return;
  edited.delete(field);
  if(!Number.isSafeInteger(read(field)))return;
  const kind=event.inputType;
  if(kind?.startsWith('delete')||kind==='insertText'&&digits.test(event.data))edited.add(field);
  const pos=field.selectionStart;
  if(pos!==field.selectionEnd)return;
  if(kind==='deleteContentBackward'&&field.value[pos-1]===',')field.setSelectionRange(pos-2,pos);
  if(kind==='deleteContentForward'&&field.value[pos]===',')field.setSelectionRange(pos,pos+2);
 },true);
 function group(event){
  const field=event.target;
  if(!field.matches?.('input[data-mnt]')||event.isComposing)return;
  const pos=field.selectionStart;
  let value=field.value;
  // Only remove commas produced by a prior valid edit. For a paste validate grouping
  // first so, for example, a decimal comma cannot silently inflate a transfer.
  if(edited.has(field))value=value.replaceAll(',','');
  edited.delete(field);
  if(event.inputType==='insertFromPaste'||event.inputType==='insertFromDrop'){
   value=value.trim().replace(/^₮\s*/,'').replace(/\s*₮$/,'').replace(/\.0{1,2}$/,'');
   if(/^\d{1,3}(?:[\s\u00a0]\d{3})+$/.test(value))value=value.replace(/\s/g,'');
  }
  const next=format(value);
  if(field.value!==next){
   const right=field.value.slice(pos).replace(/\D/g,'').length;
   field.value=next;
   let caret=next.length,left=right;
   while(caret>0&&left>0)if(next[--caret]!==',')left--;
   field.setSelectionRange(caret,caret);
  }
  validate(field);
 }
 document.addEventListener('input',group,true);
 document.addEventListener('change',group,true);
 CEO.mnt={attrs,parse,format,read,set,validate};
})();
