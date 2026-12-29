/* One random file key per download. Use the built-in Web Crypto implementation. */
(()=>{
 'use strict';
 const magic=new TextEncoder().encode('OYUDENT-FILE-1\n');
 const msg=(en,mn)=>document.documentElement.lang==='mn'?mn:en;
 const maxSize=23*1024*1024;
 function cryptoAPI(){
   if(!globalThis.crypto?.subtle)throw Error(msg('Open the app on the host computer or use HTTPS to exchange files.',
     'Файл дамжуулахдаа үндсэн компьютер дээр ажиллуулах эсвэл HTTPS ашиглана уу.'));
   return globalThis.crypto;
 }
 const alphabet=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 const algorithm=iv=>({name:'AES-GCM',iv,additionalData:magic,tagLength:128});
 CEO.pack=async({save},packet)=>{
   const engine=cryptoAPI(), secret=engine.getRandomValues(new Uint8Array(32)), iv=engine.getRandomValues(new Uint8Array(12));
   const key=await engine.subtle.importKey('raw',secret,'AES-GCM',false,['encrypt']);
   const message=new TextEncoder().encode(JSON.stringify(packet));
   if(message.length+128>maxSize)throw Error(msg('File too large. Choose a smaller department.','Файл хэт том. Жижиг хэлтэс сонгоно уу.'));
   const sealed=await engine.subtle.encrypt(algorithm(iv),key,message);
   const file=new Blob([magic,iv,sealed],{type:'application/octet-stream'});
   const filename='Oyudent-'+(packet.type==='starter'?'team':'return')+'-'+new Date().toISOString().slice(0,19).replaceAll(':','')+'.oyudent';
   save(filename,file,file.type);
   return {filename,code:alphabet(secret)};
 };
 CEO.unpack=async(file,code)=>{
   const engine=cryptoAPI();
   if(!file||file.size>maxSize||file.size<magic.length+29)
     throw Error(msg('Choose an original .oyudent file, up to 23 MB.','23 МБ хүртэлх .oyudent файл сонгоно уу.'));
   try{
     const bytes=new Uint8Array(await file.arrayBuffer());
     if(!magic.every((b,i)=>b===bytes[i])||!/^[A-Za-z0-9_-]{43}$/.test(code))throw Error();
     const raw=Uint8Array.from(atob(code.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0));
     if(alphabet(raw)!==code)throw Error();
     const key=await engine.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
     const start=magic.length, iv=bytes.slice(start,start+12);
     const clear=await engine.subtle.decrypt(algorithm(iv),key,bytes.subarray(start+12));
     const packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(clear));
     if(packet?.format!=='oyudent-team/1'||!['starter','return'].includes(packet.type))throw Error();
     return packet;
   }catch{
     throw Error(msg('Unable to open this file. Check the code and choose the matching file.','Файл нээгдсэнгүй. Код болон файлаа шалгана уу.'));
   }
 };
})();
