/* Existing customer QR identity; stamp earning remains disabled pending POS integration. */
(function(w){
 'use strict';
 const make=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;};
 const code=id=>String(id||'').replace(/-/g,'').slice(0,12).toUpperCase().match(/.{4}/g)?.join('-')||'—';
 function render(host,profile,user){
  if(!host)return;host.replaceChildren();
  if(!user?.id){host.textContent='Sign in to view your rewards card.';return;}
  const card=make('section','kbr-virtual-card');
  const brand=make('div','kbr-card-brand','KAPE’ BAR-RIO'),h=make('h2','kbr-card-title','My KBR Rewards Card'),desc=make('p','kbr-card-subtitle','9 paid drinks • 10th drink free');
  card.append(brand,h,desc);
  const slots=make('div','kbr-stamp-grid');
  for(let i=1;i<=10;i++){
   const slot=make('div','kbr-stamp-slot'+(i===10?' kbr-stamp-gift':''));
   slot.append(make('span','kbr-stamp-symbol',i===10?'🎁':'☕'),make('span','kbr-stamp-index',i===10?'FREE':i===5?'5 • 10%':String(i)));
   slot.setAttribute('aria-label',i===10?'10th drink free':i===5?'Fifth stamp, 10 percent discount':'Stamp '+i);slots.append(slot);
  }
  card.append(slots,make('p','kbr-card-status','Stamp collection coming soon. Your existing points and QR are active.'));
  const identity=make('div','kbr-card-identity'),qrButton=make('button','kbr-card-qr-button');qrButton.type='button';qrButton.setAttribute('aria-label','Enlarge customer QR code');qrButton.setAttribute('aria-expanded','false');
  const qr=make('div','kbr-card-qr');qrButton.append(qr,make('small','','Tap QR to enlarge'));
  if(typeof w.QRCode==='function'){try{new w.QRCode(qr,{text:'KBR-CUSTOMER:'+user.id.toLowerCase(),width:224,height:224,colorDark:'#1d1713',colorLight:'#ffffff',correctLevel:w.QRCode.CorrectLevel.M});}catch{qr.textContent='QR unavailable';}}else qr.textContent='QR unavailable';
  qrButton.onclick=()=>{const large=qrButton.classList.toggle('kbr-qr-expanded');qrButton.setAttribute('aria-expanded',String(large));qrButton.lastElementChild.textContent=large?'Tap to shrink':'Tap QR to enlarge';};
  const info=make('div','kbr-card-details');
  info.append(make('strong','kbr-card-member',profile?.name||user.user_metadata?.full_name||'KBR Member'),make('small','','Phone number'),make('b','',profile?.phone||'Not registered'),make('small','','Membership ID / customer code'),make('b','kbr-card-id',code(user.id)));
  const copy=make('button','kbr-card-copy','Copy ID');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(code(user.id));copy.textContent='Copied';}catch{copy.textContent='ID: '+code(user.id);}};info.append(copy);identity.append(qrButton,info);card.append(identity);host.append(card);
 }
 w.KBRVirtualCard={render};
})(window);