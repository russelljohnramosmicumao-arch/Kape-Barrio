'use strict';
(()=>{
  // No background polling or camera use. Scanner is opened per selected order.
  let camera=null,busy=false,selectedOrderNo='',scanLocked=false,paymentReminder=null,mode='menu',pendingCustomer=null;
  function el(tag,attrs={},children=[]){
    const node=document.createElement(tag);
    for(const [key,val] of Object.entries(attrs)){
      if(key==='text')node.textContent=val;
      else node.setAttribute(key,val);
    }
    children.forEach(child=>node.append(child));
    return node;
  }
  document.head.append(el('style',{text:`
    #kbrQrOverlay{position:fixed;inset:0;z-index:10000;background:rgba(25,15,10,.76);display:none;align-items:center;justify-content:center;padding:14px}
    #kbrQrOverlay.open{display:flex}
    .kbr-qr-sheet{width:min(520px,100%);background:#fffaf5;color:#38281e;border-radius:18px;padding:20px;max-height:94dvh;overflow:auto}
    .kbr-qr-head{display:flex;align-items:center;justify-content:space-between;gap:15px;margin-bottom:10px}
    .kbr-qr-head h2{font-size:1.2rem;margin:0}
    .kbr-qr-close{font-size:1.6rem;background:transparent;border:0;cursor:pointer}
    .kbr-qr-sheet button.kbr-qr-btn{background:#65432d;color:#fff;border:0;border-radius:11px;padding:13px;font-size:.95rem;font-weight:800;width:100%;margin:6px 0;cursor:pointer}
    .kbr-qr-sheet button.kbr-qr-btn:disabled{opacity:.55;cursor:wait}
    .kbr-qr-sheet button.kbr-qr-alt{background:#eee0d4;color:#543923}
    .kbr-qr-sheet label{display:block;font-size:.86rem;font-weight:800;margin:12px 0 5px}
    .kbr-qr-sheet input{box-sizing:border-box;display:block;width:100%;padding:12px;border:1px solid #d8c6b3;border-radius:10px;font-size:1rem;letter-spacing:1px;text-transform:uppercase}
    .kbr-qr-sheet input:focus{outline:2px solid #3478be;outline-offset:1px}
    .kbr-qr-selected-order{display:block;font-size:1.45rem;color:#245a32;margin:8px 0 14px}
    #kbrQrVideo{margin-top:6px;overflow:hidden;border-radius:12px}
    #kbrQrMessage{font-size:.86rem;line-height:1.45;margin:12px 0 0;min-height:20px}
    .kbr-qr-manual{padding:12px;border:1px solid #e5d3c3;border-radius:12px;background:#fff}
    .kbr-phone-keypad{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0}
    .kbr-qr-sheet .kbr-phone-key{padding:8px 5px;border:1px solid #dcc7b5;border-radius:11px;background:#fff9f1;font-size:1.18rem;font-weight:850;color:#49301f;min-height:42px}
    .kbr-qr-sheet .kbr-phone-key:active{background:#e4d2c0}
    .kbr-qr-sheet .kbr-phone-key.kbr-phone-delete{color:#8d4028}
    .kbr-qr-sheet input.kbr-phone-input{text-transform:none;letter-spacing:1.5px;font-size:1.12rem;font-weight:800;text-align:center}
    .kbr-phone-confirm{border:1px solid #9ccea7;background:#eff9f0;padding:12px;border-radius:12px;margin:10px 0;font-size:.9rem}
    .kbr-phone-confirm strong{display:block;font-size:1.05rem;margin:4px 0}
    .kbr-qr-sheet button.kbr-qr-btn.kbr-confirm-button{background:#267449}
    .kbr-qr-register{border:1px solid #c6b49d;border-radius:12px;padding:12px;background:#fffaf0;margin:12px 0}
    .kbr-qr-register label.kbr-register-consent{display:flex;gap:9px;align-items:flex-start;font-weight:500;font-size:.76rem;line-height:1.4}
    .kbr-qr-register input[type=checkbox]{width:auto;display:inline;margin:2px 0}
    .kbr-qr-sheet button.kbr-register-open{background:#267449}
    .kbr-qr-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .kbr-qr-actions button{margin:0!important;min-height:66px}
    .kbr-qr-actions .kbr-qr-later{grid-column:1/-1;min-height:48px}
    .kbr-membership-keys{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin:6px 0}
    .kbr-qr-sheet [hidden]{display:none!important}
    .kbr-temp-password{display:block;font-size:1.45rem;letter-spacing:1px;background:#fff2d1;border:1px solid #e5c98f;border-radius:10px;padding:12px;margin:12px 0;overflow-wrap:anywhere}
  `}));

  const overlay=el('div',{id:'kbrQrOverlay',role:'dialog','aria-modal':'true','aria-label':'KBR rewards'});
  const sheet=el('div',{class:'kbr-qr-sheet'});
  const title=el('h2',{text:'KBR Points Reminder'});
  const closeButton=el('button',{type:'button',class:'kbr-qr-close','aria-label':'Close',text:'×'});
  const header=el('div',{class:'kbr-qr-head'},[title,closeButton]);
  const receipt=el('strong',{class:'kbr-qr-selected-order'});
  const reminder=el('p',{text:'Link the customer to earn rewards.',style:'font-weight:800;color:#267449'});
  const button=(text,extra='')=>el('button',{type:'button',class:'kbr-qr-btn '+extra,text});
  const phoneButton=button('Type Customer No.');
  const scanButton=button('Scan the QR Code');
  const laterButton=button('Register Later — Proceed to Payment','kbr-qr-alt kbr-qr-later');
  const actions=el('div',{class:'kbr-qr-actions'},[phoneButton,scanButton,laterButton]);
  const backButton=button('← Back to options','kbr-qr-alt');
  const phoneInput=el('input',{id:'kbrRewardsPhone',class:'kbr-phone-input',type:'text',inputmode:'text',maxlength:'14',placeholder:'Phone or membership ID',autocomplete:'off',spellcheck:'false'});
  const phoneKeyboard=el('div',{class:'kbr-phone-keypad'});
  const letters=el('div',{class:'kbr-membership-keys'});
  const phoneFindButton=button('Find Customer');
  const phonePanel=el('div',{class:'kbr-qr-manual'},[el('label',{for:'kbrRewardsPhone',text:'Phone number / Membership ID'}),phoneInput,phoneKeyboard,letters,phoneFindButton]);
  const video=el('div',{id:'kbrQrVideo'});
  const restartButton=button('Scan Again');
  const scanPanel=el('div',{},[video,restartButton]);
  const confirm=el('div',{class:'kbr-phone-confirm'});
  const confirmButton=button('Link the order','kbr-confirm-button');
  const confirmPanel=el('div',{},[confirm,confirmButton]);
  const registerName=el('input',{id:'kbrRegisterCustomerName',type:'text',maxlength:'80',placeholder:'Name or nickname',autocomplete:'off'});
  const registerConsent=el('input',{id:'kbrRegisterConsent',type:'checkbox'});
  const registerSubmit=button('Register & Link the order');
  const registerPhone=el('strong',{});
  const registerForm=el('div',{class:'kbr-qr-register'},[
    el('p',{text:'New customer — register for rewards'}),registerPhone,
    el('label',{for:'kbrRegisterCustomerName',text:'Name or nickname'}),registerName,
    el('label',{class:'kbr-register-consent'},[registerConsent,el('span',{text:'Customer agrees to KBR Rewards Terms & Conditions and Privacy Policy.'})]),registerSubmit
  ]);
  const status=el('p',{id:'kbrQrMessage',role:'status'});
  sheet.append(header,receipt,reminder,actions,backButton,phonePanel,scanPanel,confirmPanel,registerForm,status);
  overlay.append(sheet);document.body.append(overlay);
  const phoneValid=v=>/^(09\d{9}|(?:\+?63)9\d{9})$/.test(v);
  const membershipValid=v=>/^[0-9a-f]{4}(?:-?[0-9a-f]{4}){2}$/i.test(v);
  const qrValid=v=>/^KBR-CUSTOMER:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  function setBusy(value){
    busy=value;
    for(const b of sheet.querySelectorAll('button,input'))b.disabled=value;
  }
  function show(next,message=''){
    mode=next;actions.hidden=next!=='menu';reminder.hidden=next!=='menu';
    laterButton.hidden=!paymentReminder;backButton.hidden=next==='menu';
    phonePanel.hidden=next!=='manual';scanPanel.hidden=next!=='scan';
    confirmPanel.hidden=next!=='confirm';registerForm.hidden=next!=='register';
    status.textContent=message;status.hidden=!message;
  }
  function tell(message){status.hidden=false;status.textContent=message;}
  function resetEntry(){pendingCustomer=null;phoneInput.value='';registerName.value='';registerConsent.checked=false;registerPhone.textContent='';}
  function keyPress(key){
    if(busy)return;
    if(key==='Clear')phoneInput.value='';
    else if(key==='⌫')phoneInput.value=phoneInput.value.slice(0,-1);
    else if(phoneInput.value.length<14)phoneInput.value+=key;
    pendingCustomer=null;
  }
  for(const key of ['1','2','3','4','5','6','7','8','9','Clear','0','⌫','A','B','C','D','E','F']){
    const node=el('button',{type:'button',class:'kbr-phone-key',text:key});
    node.onclick=()=>keyPress(key);
    (/^[A-F]$/.test(key)?letters:phoneKeyboard).append(node);
  }
  phoneInput.addEventListener('input',()=>{phoneInput.value=phoneInput.value.toUpperCase().replace(/[^0-9A-F+\-]/g,'').slice(0,14);pendingCustomer=null;});
  phoneInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();phoneFindButton.click();}});
  async function stopCamera(){
    const active=camera;camera=null;
    if(active){try{await active.stop();}catch{}try{await active.clear();}catch{}}
    if(!camera){video.replaceChildren();restartButton.hidden=false;}
  }
  function close(){
    if(busy)return;
    paymentReminder=null;pendingCustomer=null;scanLocked=true;
    overlay.classList.remove('open');show('menu');stopCamera();resetEntry();
  }
  function continuePayment(){
    const callback=paymentReminder;close();if(callback)callback();
  }
  function openForOrder(orderNo,onPayment=null){
    if(busy)return;
    const value=String(orderNo||'').replace(/\D/g,'');
    if(!/^\d{1,12}$/.test(value)){alert('Select a valid order to scan rewards.');return;}
    stopCamera();selectedOrderNo=value;scanLocked=false;resetEntry();
    paymentReminder=typeof onPayment==='function'?onPayment:null;
    title.textContent=paymentReminder?'KBR Points Reminder':'KBR Rewards';
    receipt.textContent='Order #'+value.slice(-3).padStart(3,'0');
    show('menu');overlay.classList.add('open');
  }
  closeButton.onclick=close;
  overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&overlay.classList.contains('open'))close();});
  laterButton.onclick=()=>{if(!busy)continuePayment();};
  backButton.onclick=async()=>{
    if(busy)return;
    setBusy(true);await stopCamera();pendingCustomer=null;show('menu');setBusy(false);
  };
  phoneButton.onclick=()=>{if(!busy){pendingCustomer=null;show('manual');}};
  function loadScanner(){
    if(window.Html5Qrcode)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const script=el('script',{src:'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js'});
      script.onload=()=>window.Html5Qrcode?resolve():reject(Error('Camera scanner unavailable.'));
      script.onerror=()=>reject(Error('Could not load scanner. Use Type Customer No. instead.'));
      document.head.append(script);
    });
  }
  async function findCustomer(value,source){
    if(busy)return;
    const isPhone=source==='manual'&&phoneValid(value);
    if(!isPhone&&!membershipValid(value)&&!qrValid(value)){tell('Enter a valid Philippine mobile number or 12-character membership ID.');return;}
    if(!window.KBRCloud){tell('Sign in to the Barista App first.');return;}
    setBusy(true);pendingCustomer=null;tell('Finding customer…');
    try{
      const customer=await window.KBRCloud.rpc(isPhone?'kbr_lookup_customer_by_phone':'kbr_lookup_customer_by_code',isPhone?{p_phone:value}:{p_code:value});
      if(!customer?.customerCode)throw Error('Could not verify this customer account.');
      pendingCustomer={code:customer.customerCode,orderNo:selectedOrderNo,source};
      confirm.replaceChildren(el('span',{text:'Customer found'}),el('strong',{text:customer.customerName||'Customer'}),el('span',{text:customer.maskedPhone||''}));
      show('confirm','Confirm the customer, then link the order.');
    }catch(error){
      const message=error?.message||'Customer not found. Please try again.';
      if(isPhone&&message.includes('No KBR Rewards account found')){
        registerPhone.textContent=value;registerName.value='';registerConsent.checked=false;
        show('register','Enter the customer’s name or nickname.');
      }else tell(message);
    }finally{setBusy(false);}
  }
  phoneFindButton.onclick=()=>findCustomer(phoneInput.value.trim(),'manual');
  async function startScan(){
    if(busy)return;
    show('scan','Opening camera…');setBusy(true);scanLocked=false;restartButton.hidden=true;
    try{
      await stopCamera();restartButton.hidden=true;await loadScanner();
      const scanner=new window.Html5Qrcode('kbrQrVideo');camera=scanner;
      await scanner.start({facingMode:'environment'},{fps:8,qrbox:(w,h)=>{const size=Math.floor(Math.min(w,h,240)*.85);return {width:size,height:size};}},async value=>{
        if(busy||scanLocked||mode!=='scan'||!overlay.classList.contains('open'))return;
        if(!qrValid(value)){tell('Not a KBR customer QR. Try again or enter the customer number.');return;}
        scanLocked=true;setBusy(true);await stopCamera();setBusy(false);
        await findCustomer(value,'scan');scanLocked=false;
      },()=>{});
      tell('Point the camera at the customer’s KBR rewards QR.');
    }catch(error){await stopCamera();tell(error?.message||'Camera unavailable. Go back and type the customer number.');}
    finally{setBusy(false);}
  }
  scanButton.onclick=startScan;restartButton.onclick=startScan;
  async function linkOrder(code,{proceed=true}={}){
    if(busy)return false;
    const value=String(code||'').trim();
    if(!qrValid(value)&&!membershipValid(value)){tell('Invalid customer code. Find the customer again.');return false;}
    setBusy(true);tell('Linking customer to order…');
    try{
      const result=await window.KBRCloud.rpc('kbr_link_customer_qr_to_order',{p_order_number:Number(selectedOrderNo),p_qr:value});
      if(!['linked','credited','already-credited'].includes(result?.status))throw Error('Order link not confirmed.');
      const name=String(result.customerName||'').trim();if(name)window.KBRRewardOrderNames?.note(selectedOrderNo,name);
      setBusy(false);
      if(proceed)continuePayment();
      return true;
    }catch(error){tell(error?.message||'Could not link the order. Please try again.');return false;}
    finally{setBusy(false);}
  }
  confirmButton.onclick=()=>{if(pendingCustomer?.orderNo===selectedOrderNo)linkOrder(pendingCustomer.code);};
  const tempDialog=el('div',{id:'kbrTempPasswordOverlay',role:'dialog','aria-modal':'true','aria-label':'New KBR temporary password'});
  tempDialog.style.cssText='display:none;position:fixed;inset:0;z-index:11000;background:rgba(25,15,10,.8);align-items:center;justify-content:center;padding:14px';
  const tempSheet=el('div',{class:'kbr-qr-sheet'});
  tempDialog.append(tempSheet);document.body.append(tempDialog);
  function showTempPassword(name,password,linked){
    tempSheet.replaceChildren(el('h2',{text:'Customer registered'}),el('p',{text:name+' has a new KBR Rewards account.'}),el('p',{text:'Give this temporary password directly to the customer and ask them to change it at first login.'}),el('strong',{class:'kbr-temp-password',text:password}),el('p',{text:linked?'Order linked successfully.':'Account created. Find the customer again to link the order.'}));
    const done=button('Done — I gave the password to the customer');
    done.onclick=()=>{tempDialog.style.display='none';tempSheet.replaceChildren();setBusy(false);if(linked)continuePayment();else show('manual','Account created. Find Customer again to link the order.');};
    tempSheet.append(done);setBusy(true);tempDialog.style.display='flex';
  }
  registerSubmit.onclick=async()=>{
    if(busy)return;
    const name=registerName.value.trim(),phone=phoneInput.value.trim();
    if(!phoneValid(phone)){tell('Enter a valid mobile number.');return;}
    if(name.length<2){tell('Enter the customer name or nickname.');return;}
    if(!registerConsent.checked){tell('Customer must agree to the Terms and Privacy Policy.');return;}
    const staff=window.KBRCloud?.session?.();
    if(!staff?.access_token){tell('Staff login required. Please sign in again.');return;}
    setBusy(true);tell('Creating KBR Rewards account…');
    let created;
    try{
      const response=await fetch('https://wkyyuyyfauyhpivebrdg.supabase.co/functions/v1/kbr-staff-customer-registration',{
        method:'POST',headers:{apikey:window.KBRCloud.config.key,Authorization:'Bearer '+staff.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({action:'register',name,phone,consent:true})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok||!data.ok)throw Error(data.error||'Registration failed.');
      created=data;
    }catch(error){tell(error?.message||'Could not register customer.');}
    finally{setBusy(false);}
    if(!created)return;
    const linked=await linkOrder(created.customerCode,{proceed:false});
    showTempPassword(created.customerName,created.temporaryPassword,linked);
  };
  show('menu');
  // Keep linked customer names visible in Barista order headers, including after refresh.
  const linkedNames=new Map();
  let lastNamesFetch=0;
  let loadingNames=false;
  function getLinkedName(orderNo){
    const key=String(orderNo||'').replace(/\D/g,'');
    return linkedNames.get(key)||'';
  }
  function updateOrderHeaders(){
    if(typeof window.renderBaristaOrders==='function')window.renderBaristaOrders();
  }
  function noteLinkedName(orderNo,name){
    const key=String(orderNo||'').replace(/\D/g,'');
    const label=String(name||'').trim();
    if(!key||!label)return;
    linkedNames.set(key,label);
    updateOrderHeaders();
  }
  async function refreshLinkedNames(force=false){
    if(loadingNames||!window.KBRCloud?.rpc)return;
    if(!force&&Date.now()-lastNamesFetch<90000)return;
    loadingNames=true;
    lastNamesFetch=Date.now();
    try{
      const rows=await window.KBRCloud.rpc('kbr_recent_linked_order_customers',{});
      if(Array.isArray(rows)){
        linkedNames.clear();
        for(const row of rows){
          const key=String(row.orderNumber||'').replace(/\D/g,'');
          if(key&&row.customerName)linkedNames.set(key,String(row.customerName));
        }
        updateOrderHeaders();
      }
    }catch(error){
      console.warn('Could not load linked customer names',error?.message||error);
    }finally{loadingNames=false;}
  }
  const historyNames=new Map(),historyFetchedAt=new Map();
  let historyLoading=false;
  function getHistoryName(id){return historyNames.get(String(id||'').toLowerCase())||'';}
  async function refreshHistoryNames(orderIds){
    if(historyLoading||!window.KBRCloud?.rpc)return;
    const now=Date.now(),ids=[...new Set((orderIds||[]).map(id=>String(id||'').toLowerCase()).filter(id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)))].filter(id=>now-(historyFetchedAt.get(id)||0)>90000);
    if(!ids.length)return;
    historyLoading=true;
    try{
      for(let i=0;i<ids.length;i+=100){
        const batch=ids.slice(i,i+100);
        batch.forEach(id=>historyFetchedAt.set(id,now));
        const rows=await window.KBRCloud.rpc('kbr_history_linked_order_customers',{p_order_ids:batch});
        if(Array.isArray(rows)){
          batch.forEach(id=>historyNames.delete(id));
          for(const r of rows)if(r.orderId&&r.customerName)historyNames.set(String(r.orderId).toLowerCase(),String(r.customerName));
        }
      }
    }catch(error){console.warn('Could not load history customer names',error?.message||error);}
    finally{historyLoading=false;if(typeof window.renderHistory==='function')window.renderHistory();}
  }
  window.KBRRewardOrderNames={
    get:getLinkedName,
    note:noteLinkedName,
    refresh:refreshLinkedNames,
    getHistory:getHistoryName,
    refreshHistory:refreshHistoryNames
  };
  window.KBRRewardsScanner={openForOrder,close,remind:openForOrder};
})();
