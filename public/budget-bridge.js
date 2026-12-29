(() => {
 const query=new URLSearchParams(location.search);
 window.bootSection=['requests','spend','teams'].includes(query.get('section')) ? query.get('section') : 'requests';
 window.bootID=query.get('id')||'';
 if (window.parent===window) return location.replace('/#'+(bootSection==='requests'?'budget':bootSection));
 document.documentElement.classList.add('embedded');
 document.documentElement.classList.toggle('night',parent.document.documentElement.classList.contains('night'));
 const start=query.get('new');
 const watch=new MutationObserver(()=>{
   if(document.querySelector('form input[type=password]')) return parent.location.reload();
   if(start){
     const target=document.querySelector(start==='course'?'.banner button.dark':'.headline button.primary');
     if(target){watch.disconnect();target.click();}
   }
 });
 watch.observe(document.body,{childList:true,subtree:true});
})();
