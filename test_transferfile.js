/* Optional Node check of the browser's file writer and reader with fictional content. */
'use strict';
const assert=require('node:assert/strict');
if(!globalThis.crypto?.subtle)globalThis.crypto=require('node:crypto').webcrypto;
globalThis.document={documentElement:{lang:'en'}};
globalThis.CEO={};
require('./public/transferfile.js');
(async()=>{
 let file;
 const ctx={save:(name,b,type)=>{file=new Blob([b],{type});assert.ok(name.endsWith('.oyudent'))}};
 for(const type of ['starter','return']){
   const packet={format:'oyudent-team/1',type,payload:'Нууц жишээ, private example',team:{id:'id'}};
   const a=await CEO.pack(ctx,packet);
   const original=file;
   assert.ok(!(await original.text()).includes('private example'));
   const b=await CEO.pack(ctx,packet);
   assert.notEqual(a.code,b.code);
   assert.deepEqual(await CEO.unpack(original,a.code),packet);
   await assert.rejects(CEO.unpack(original,b.code));
   await assert.rejects(CEO.unpack(original.slice(0,-1),a.code));
 }
 console.log('Both offline transfer formats passed.');
})().catch(err=>{console.error(err);process.exitCode=1});
