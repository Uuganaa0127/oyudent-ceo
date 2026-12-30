(() => {
 const query=new URLSearchParams(location.search);
 window.bootSection=['requests','spend','teams'].includes(query.get('section')) ? query.get('section') : 'requests';
 window.bootID=query.get('id')||'';
 if (window.parent===window) return location.replace('/#'+(bootSection==='requests'?'budget':bootSection));
 document.documentElement.classList.add('embedded');
 document.documentElement.classList.toggle('night',parent.document.documentElement.classList.contains('night'));
 // Live uses the shell's revision poll. Keep the embedded editor mounted and
 // pass through the revision of the data it actually displayed on submission.
 window.budgetSync={
   headers(state){
     const headers={'Content-Type':'application/json'};
     if(state?.live&&state.user?.admin&&Number.isSafeInteger(state.workspaceRev))
       headers['X-Oyudent-Revision']=String(state.workspaceRev);
     return headers;
   },
   observe(state){
     this.live=state.live&&state.user?.admin&&Number.isSafeInteger(state.workspaceRev);
     this.revision=this.live?state.workspaceRev:null;
   },
   bind(update){this.update=update},
   ready(){
     return this.live&&this.update&&!document.hidden&&window.frameElement?.isConnected&&
       !document.activeElement?.matches('input,select,textarea,[contenteditable]')&&
       !document.querySelector('form,textarea,.overlay,.dialog,.popup,.busy,.link.back,input[type=file],[contenteditable]')&&
       !window.getSelection()?.toString();
   },
   apply(state){
     if(!this.ready()||state.workspaceRev<this.revision||!this.update(state))return false;
     this.observe(state);return true;
   }
 };
 const start=query.get('new');
 const watch=new MutationObserver(()=>{
   if(!window.document?.body || !window.frameElement?.isConnected){watch.disconnect();return}
   if(document.querySelector('form input[type=password]')) return parent.location.reload();
   if(start){
     const target=document.querySelector(start==='course'?'.banner button.dark':'.headline button.primary');
     if(target){watch.disconnect();target.click();}
   }
 });
 watch.observe(document.body,{childList:true,subtree:true});
})();
