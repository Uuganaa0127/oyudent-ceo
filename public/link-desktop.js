/* Generate a credential-free connection profile for an explicit local user action. */
(()=>{
 'use strict';
 CEO.desktopProfile=({s,t,esc:e,modal,close,save,icon,toast},peer)=>{
  const mac=peer.id==='mac',host=peer.address,octets=String(host).split('.');
  if(!s.live||!s.user?.admin||!['home','work','mac'].includes(peer.id)||
     octets.length!==4||!octets.every(x=>Number.isInteger(+x)&&+x>=0&&+x<256&&String(+x)===x)||
     octets[0]!=='100'||+octets[1]<64||+octets[1]>127){
   toast(t('Check the private desktop address.','Хувийн IP хаягийг шалгана уу.'));return;
  }
  const name=mac?'Mac':peer.id==='home'?t('Home PC','Гэрийн компьютер'):t('Work PC','Ажлын компьютер');
  const client=mac?'TigerVNC Viewer':'Windows App / Remote Desktop';
  const file='Oyudent-'+peer.id+(mac?'.tigervnc':'.rdp');
  const lines=mac?['TigerVNC Configuration file Version 1.0','ServerName='+host+'::5900',
   'SendClipboard=0','AcceptClipboard=0']:['full address:s:'+host,'prompt for credentials:i:1',
   'authentication level:i:1','enablecredsspsupport:i:1','redirectclipboard:i:0',
   'redirectprinters:i:0','redirectcomports:i:0','drivestoredirect:s:','redirectsmartcards:i:0'];
  const target=modal(t('Remote desktop','Алсын удирдлага')+' · '+name,
    `<div class="stack"><strong>${client}</strong>
     <code dir="ltr">${e(host)}</code>
     <p>${mac?t('Open the profile in TigerVNC Viewer on your PC. Mac Screen Sharing must already allow VNC access. If needed, enter this address in the viewer.','Компьютер дээрээ TigerVNC Viewer-ээр нээнэ. Mac дээр VNC холболтыг зөвшөөрсөн байх ёстой. Шаардлагатай бол дээрх хаягийг оруулна уу.'):
     t('Open the profile in Windows App on Mac or Remote Desktop on Windows. The target PC must support and allow Remote Desktop. You can also add this address manually.','Mac дээр Windows App, Windows дээр Remote Desktop ашиглана. Зорилтот компьютер Remote Desktop холболтыг дэмжиж, зөвшөөрсөн байх ёстой. Хаягийг гараар оруулж болно.')}</p>
     <small>${t('Check the destination before signing in. The file contains no password.','Нэвтрэхээс өмнө хаягийг шалгана уу. Файлд нууц үг агуулаагүй.')}</small>
     <button type="button" class="primary" data-link-profile>${icon('download')}${file}</button></div>`);
  target.querySelector('[data-link-profile]').onclick=()=>{
   save(file,lines.join('\r\n')+'\r\n','application/octet-stream');close();
  };
 };
})();
