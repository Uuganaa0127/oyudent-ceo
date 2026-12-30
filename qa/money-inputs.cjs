'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs');
const {JSDOM}=require('jsdom');
const {window:w}=new JSDOM('<form><label>Amount <input data-mnt name="amount" min="1" required></label><input name="other"></form>',{runScripts:'outside-only'});
w.CEO={};
w.eval(fs.readFileSync('public/money-inputs.js','utf8'));
const mnt=w.CEO.mnt, form=w.document.forms[0], {amount,other}=form.elements;
function edit(text,inputType='insertText',field=amount){
 const detail={inputType,data:text,bubbles:true};
 field.dispatchEvent(new w.InputEvent('beforeinput',detail));
 if(field.selectionStart===field.selectionEnd&&inputType==='deleteContentBackward'){
  field.setSelectionRange(field.selectionStart-1,field.selectionStart);
 }
 field.setRangeText(text,field.selectionStart,field.selectionEnd,'end');
 field.dispatchEvent(new w.InputEvent('input',detail));
}
function paste(text){amount.select();edit(text,'insertFromPaste')}
for(const digit of '1250000')edit(digit);
assert.equal(amount.value,'1,250,000');
assert.equal(mnt.read(amount),1250000);
assert.equal(amount.selectionStart,9);
amount.setSelectionRange(2,2);
edit('','deleteContentBackward');
assert.equal(amount.value,'250,000');
assert.equal(amount.selectionStart,0);
edit('3');
assert.equal(amount.value,'3,250,000');
assert.equal(amount.selectionStart,2); // after automatically inserted comma
amount.setSelectionRange(2,5);edit('100');
assert.equal(amount.value,'3,100,000');
assert.equal(amount.selectionStart,5);
paste('₮755,255.00');
assert.equal(amount.value,'755,255');
assert.equal(mnt.read(amount),755255);
assert(form.checkValidity());
paste(' 1 250 000 ₮ ');
assert.equal(amount.value,'1,250,000');
for(const invalid of ['1,25','1,000.50','1234,500','01.0-','2e5','+1234','-1000','9007199254740992']){
 paste(invalid);
 assert(!form.checkValidity(),invalid);
 assert(Number.isNaN(mnt.read(amount)));
}
paste('0');assert(!form.checkValidity());
amount.max='500000';
paste('500000');assert(form.checkValidity());
paste('500001');assert(!form.checkValidity());
mnt.set(amount,400000);
assert.equal(amount.value,'400,000');
assert(form.checkValidity());
mnt.set(amount,'');assert(!form.checkValidity());
amount.required=false;assert(form.checkValidity());
edit('00123456789','insertFromPaste',other);
assert.equal(other.value,'00123456789');
w.close();
console.log('Whole MNT typing, paste, validation, caret and untouched account numbers passed.');
