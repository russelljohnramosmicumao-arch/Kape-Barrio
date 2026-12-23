/* Customer identity and server-verified stamp collection. */
(function(w){
 'use strict';
 const make=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;};
 const code=id=>String(id||'').replace(/-/g,'').slice(0,12).toUpperCase().match(/.{4}/g)?.join('-')||'—';
 function drawQr(target,user,size){
  if(typeof w.QRCode==='function'){try{new w.QRCode(target,{text:'KBR-CUSTOMER:'+user.id.toLowerCase(),width:size,height:size,colorDark:'#1d1713',colorLight:'#ffffff',correctLevel:w.QRCode.CorrectLevel.M});return;}catch{}}
  target.textContent='QR unavailable';
 }
 function render(host,profile,user,loadStamps,connectEmail){
  if(!host)return;
  if(user?.id&&host.dataset.cardOwner===user.id&&host.querySelector('.kbr-card-qr-dialog[open]'))return;
  host.replaceChildren();host.dataset.cardOwner=user?.id||'';
  if(!user?.id){host.textContent='Sign in to view your rewards card.';return;}
  const loading=make('p','kbr-card-status','Checking card access…');host.append(loading);
  const isCurrent=()=>host.contains(loading)&&host.dataset.cardOwner===user.id;
  const failed=()=>{if(isCurrent())loading.textContent='Unable to check card access. Please reopen your card to try again.';};
  if(typeof loadStamps!=='function'){failed();return;}
  Promise.resolve().then(loadStamps).then(snapshot=>{
   if(!isCurrent())return;
   if(snapshot?.mode==='email_required'){
    const locked=make('section','kbr-virtual-card kbr-card-locked');
    locked.append(make('div','kbr-card-brand','KAPE’ BAR-RIO'),make('h2','kbr-card-title','My KBR Rewards Card'));
    const preview=make('div','kbr-stamp-grid kbr-locked-preview');preview.setAttribute('aria-hidden','true');
    for(let i=1;i<=10;i++){
     const slot=make('div','kbr-stamp-slot'+(i===10?' kbr-stamp-gift':''));
     slot.append(make('span','kbr-stamp-symbol',i===10?'🎁':'🥤'),make('span','kbr-stamp-index',i===10?'FREE':String(i)));preview.append(slot);
    }
    const area=make('div','kbr-locked-area'),overlay=make('div','kbr-locked-overlay');
    overlay.append(make('strong','','Connect your email to start collecting stamps'));
    const button=make('button','kbr-connect-email','Connect Email');button.type='button';
    button.onclick=()=>{if(typeof connectEmail==='function')connectEmail();else location.href='./online.html#account';};
    overlay.append(button,make('small','','Connect your Google account to unlock your card.'));
    area.append(preview,overlay);locked.append(area);
    host.replaceChildren(locked);return;
   }
   if(!['closed','test','live'].includes(snapshot?.mode)){failed();return;}
   renderUnlocked(host,profile,user,snapshot);
  }).catch(failed);
 }
 function renderUnlocked(host,profile,user,snapshot){
  if(!host)return;
  if(user?.id&&host.dataset.cardOwner===user.id&&host.querySelector('.kbr-card-qr-dialog[open]'))return;
  host.replaceChildren();host.dataset.cardOwner=user?.id||'';
  if(!user?.id){host.textContent='Sign in to view your rewards card.';return;}
  const card=make('section','kbr-virtual-card');
  const brand=make('div','kbr-card-brand','KAPE’ BAR-RIO'),heading=make('h2','kbr-card-title','My KBR Rewards Card');
  card.append(brand,heading);
  const identity=make('div','kbr-card-identity');
  const info=make('div','kbr-card-details');
  const detail=(label,value)=>{const line=make('div','kbr-card-detail-row');line.append(make('b','kbr-card-detail-label',label),make('strong','kbr-card-detail-value',value));info.append(line);return line;};
  detail('Name:',profile?.name||user.user_metadata?.full_name||'KBR Member');
  detail('Phone #:',profile?.phone||'Not registered');
  const idLine=make('div','kbr-card-detail-row'),idLabel=make('b','kbr-card-detail-label','ID #:');
  const copy=make('button','kbr-card-id-copy',code(user.id));copy.type='button';copy.title='Copy membership ID';copy.setAttribute('aria-label','Copy membership ID '+code(user.id));
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(code(user.id));copy.textContent='Copied!';setTimeout(()=>{copy.textContent=code(user.id);},1200);}catch{copy.textContent=code(user.id);}};
  idLine.append(idLabel,copy);info.append(idLine);
  const qrButton=make('button','kbr-card-qr-button');qrButton.type='button';qrButton.setAttribute('aria-label','Enlarge customer QR code');qrButton.setAttribute('aria-haspopup','dialog');
  const qr=make('div','kbr-card-qr');qrButton.append(qr,make('small','','Tap to enlarge'));drawQr(qr,user,224);
  const qrDialog=make('dialog','kbr-card-qr-dialog');qrDialog.setAttribute('aria-label','Your customer QR code');
  const dismiss=make('button','kbr-card-close','×');dismiss.type='button';dismiss.setAttribute('aria-label','Close enlarged QR code');
  const largeQr=make('div','kbr-card-qr-large'),largeLabel=make('p','kbr-card-qr-label',code(user.id));
  qrDialog.append(dismiss,largeQr,largeLabel);
  dismiss.onclick=()=>qrDialog.close();
  qrButton.onclick=()=>{if(!largeQr.hasChildNodes())drawQr(largeQr,user,288);if(!qrDialog.open)qrDialog.showModal();};
  identity.append(info,qrButton);card.append(identity);
  const slots=make('div','kbr-stamp-grid');
  for(let i=1;i<=10;i++){
   const slot=make('div','kbr-stamp-slot'+(i===10?' kbr-stamp-gift':''));
   if(i===10)slot.append(make('span','kbr-stamp-symbol','🎁'));
   else{
    const cup=make('img','kbr-stamp-cup');cup.src='images/mango-strawberry-smoothie-v2.png';cup.alt='';cup.onerror=()=>cup.replaceWith(make('span','kbr-stamp-symbol','🥤'));slot.append(cup);
   }
   slot.append(make('span','kbr-stamp-index',i===10?'FREE':i===5?'5 · 10%':String(i)));
   slot.setAttribute('aria-label',i===10?'10th drink free':i===5?'Fifth stamp, 10 percent discount':'Stamp '+i);slots.append(slot);
  }
  const status=make('p','kbr-card-status','Checking stamp collection…');
  status.setAttribute('aria-live','polite');
  card.append(slots,status);
  const update=s=>{
   if(!host.contains(card)||host.dataset.cardOwner!==user.id)return;
   if(!s||!['closed','test','live'].includes(s.mode)){status.textContent='Unable to check stamps. Please reopen your card to try again.';return;}
   const n=Math.max(0,Math.min(9,Number(s.stamps)||0)),full=Math.max(0,Number(s.fullCards)||0);
   const visible=n|| (full>0?9:0);
   Array.from(slots.children).forEach((slot,i)=>{slot.classList.toggle('kbr-stamp-earned',i<visible);slot.classList.toggle('kbr-stamp-ready',i===9&&visible===9);if(i<visible)slot.setAttribute('aria-label','Collected stamp '+(i+1));});
   if(s.mode==='closed'){status.textContent='Stamp collection starts on January 1, 2027.';return;}
   const prefix=s.mode==='test'?'Stamp collection starts on January 1, 2027. Your private test mode is active. Test stamps reset at launch. ':'';
   status.textContent=prefix+visible+'/9 stamps collected'+(full?' · '+full+' completed card'+(full===1?'':'s')+' (free-drink redemption pending)':'')+'.';
  };
  update(snapshot);
  const terms=make('footer','kbr-card-terms');terms.append(make('strong','','9 paid drinks, 10th drink is free.'),make('span','','Card expires in 6 months.'));card.append(terms,qrDialog);
  host.append(card);
 }
 w.KBRVirtualCard={render};
})(window);
