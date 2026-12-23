'use strict';
(()=>{
 window.KBR_ORDER_SYNC_VERSION='v135-sql-speed-fix';
 const cloud=KBRCloud,ui=KBRSyncUI,queueKey='kbr_order_write_v1',draftKey='kbr_order_draft_v1';
 let role='',ready=false,busy=false,polling=false,connecting=false,menuRevision=0,lastFinalized=null;const remote=new Map();
 let rosterNames=[],claimDay='',claimedNames=null,claimRequest=null;
 let stockMenuSignature='';let lastMenuCheck=0,lastClaimsPoll=0,lastDeferredPoll=0;
 const MENU_POLL_MS=60000,CLAIMS_POLL_MS=180000,DEFERRED_POLL_MS=90000;
 // Coordinate event-triggered reads across tabs; a WebSocket message (not a timer) triggers refresh.
 // This lease never guards writes, so saving orders still works in any tab.

 function shopDay(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
window.KBRBaristaDrinks={available:()=>claimDay===shopDay()&&claimedNames!==null?rosterNames.filter(name=>!claimedNames.has(name)):null};
 async function refreshBaristaClaims(){
  if(claimRequest)return claimRequest;
  claimRequest=(async()=>{try{
   const day=shopDay(),[rows,roster]=await Promise.all([cloud.request('/rest/v1/kbr_barista_drinks?day=eq.'+day+'&select=person'),cloud.request('/rest/v1/kbr_baristas?active=eq.true&has_passcode=eq.true&duty_day=eq.'+day+'&select=name&order=name')]);rosterNames=roster.map(p=>p.name);
   claimDay=day;claimedNames=new Set(rows.map(row=>row.person));
  }catch(e){claimDay='';claimedNames=null;}finally{
   claimRequest=null;
   if(selectedBaristaPayment==='barista-drink'&&baristaDrawer.classList.contains('open'))renderBaristaPaymentPanel();
  }})();return claimRequest;
 }
 function snapshot(){return structuredClone({pending:pendingOrders,served:servedUnpaidOrders,paid:unservedPaidOrders,history,cart});}
 function restore(s){pendingOrders=s.pending;servedUnpaidOrders=s.served;unservedPaidOrders=s.paid;history=s.history;cart=s.cart;persist();renderOrder();saveOpenOrderBuckets();localStorage.setItem('kbr_history',JSON.stringify(history));renderBaristaOrders();renderHistory();render();}
 function all(s){return [...s.pending,...s.served,...s.paid];}
 function clean(row){return {...structuredClone(row.data),_cloudId:row.id,_cloudRevision:row.revision};}
 function applyRow(row){
  remote.set(row.id,row);
  const no=String(row.data?.no??'');
  removeOpenOrderFromBuckets(no);
  history=history.filter(r=>r._cloudId ? r._cloudId!==row.id : String(r.no)!==no);

  if(row.status==='completed'||row.status==='cancelled'){
   if(String(activePendingOrderNo||'')===no){
    activePendingOrderNo='';
    baristaDetailOpenNo='';
   }
   if(String(localStorage.getItem('kbr_append_to_pending_order')||'')===no){
    try{clearAppendTarget();}catch{}
   }
   localStorage.removeItem('kbr_pending_order');
   localStorage.removeItem('kbr_append_to_pending_order_snapshot');
  }

  if((row.status==='completed'||(row.status==='cancelled'&&row.receipt?.cancelled))&&row.receipt){
   history.unshift({...row.receipt,no:row.data.no,_cloudId:row.id});
  }else if(row.status==='open'){
   const order=clean(row);
   normalizeOpenOrder(order);ensurePendingUnits(order);ensureUnitServedFlags(order);
   if(isOrderFullyServed(order)&&!order.paid)servedUnpaidOrders.unshift(order);
   else if(order.paid)unservedPaidOrders.unshift(order);
   else pendingOrders.unshift(order);
  }

  if(!activePendingOrderNo){
   activePendingOrderNo=pendingOrders[0]?.no||servedUnpaidOrders[0]?.no||unservedPaidOrders[0]?.no||'';
  }
  saveOpenOrderBuckets();
  localStorage.setItem('kbr_history',JSON.stringify(history));
 }
 async function loadOrders(){const rows=await cloud.rows('/rest/v1/kbr_orders?select=*&order=order_number.desc');pendingOrders=[];servedUnpaidOrders=[];unservedPaidOrders=[];const backup=cloud.read('kbr_before_cloud_v1',{});history=structuredClone(backup.history||[]);remote.clear();rows.reverse().forEach(applyRow);}
 function display(){updatePendingOrdersTab();if(baristaDrawer.classList.contains('open')){if(baristaView==='history')renderHistory();else if(baristaView==='pay-later')KBRDeferred.render();else if(baristaView==='kitchen')renderKitchenAlerts();else renderBaristaOrders();}render();}
 function showPending(){const q=cloud.read(queueKey),draft=cloud.read(draftKey);if(q)ui.screen('Change waiting to sync','Keep this device open. Retry the saved change before making another edit.',[['Retry saved change',()=>retryUpdate()],['Sign in again',()=>location.href='sync-login.html']]);else if(draft)ui.screen('Order awaiting confirmation','The connection stopped before confirmation. Retry this same order to check whether it was received. Its ID is reused to prevent duplicates.',[['Retry order',()=>retryDraft()],['Sign in again',()=>location.href='sync-login.html']]);}
 async function poll(){if(!ready||busy||polling||cloud.read(queueKey)||cloud.read(draftKey)||document.hidden)return;polling=true;try{
  let changedUI=false;
  // Read only in response to live database changes or explicit reconnect/focus events.
  const checkMenu=Date.now()-lastMenuCheck>=MENU_POLL_MS;
  const [menus,rows]=await Promise.all([checkMenu?cloud.rpc('kbr_staff_stock_menu_snapshot',{}):Promise.resolve(null),cloud.rows('/rest/v1/kbr_orders?select=id,revision,status&status=eq.open&order=order_number.desc')]);
  if(checkMenu){lastMenuCheck=Date.now();if(menus&&JSON.stringify(menus.items)!==stockMenuSignature){ui.applyMenu(menus);menuRevision=menus.revision;stockMenuSignature=JSON.stringify(menus.items);refreshManagedMenu();changedUI=true;}}
  const ids=new Set(rows.map(r=>r.id));for(const row of rows){if(remote.get(row.id)?.revision!==row.revision){const changed=await cloud.request('/rest/v1/kbr_orders?id=eq.'+encodeURIComponent(row.id)+'&select=*');if(changed[0]){applyRow(changed[0]);changedUI=true;}}}
  // Fetch individual tombstones so cancelled or completed orders never resurrect.
  for(const [id,row] of [...remote])if(row.status==='open'&&!ids.has(id)){const changed=await cloud.request('/rest/v1/kbr_orders?id=eq.'+encodeURIComponent(id)+'&select=*');if(changed[0]){applyRow(changed[0]);changedUI=true;}}
  if(Date.now()-lastClaimsPoll>=CLAIMS_POLL_MS){
    await refreshBaristaClaims();lastClaimsPoll=Date.now();
  }
  // Debt lists refresh on entry, after explicit payments, and at most once
  // every 90s while visible—not on every 10s order-status check.
  if(baristaView==='pay-later'&&baristaDrawer.classList.contains('open')&&Date.now()-lastDeferredPoll>=DEFERRED_POLL_MS){
    await KBRDeferred.refresh();
    lastDeferredPoll=Date.now();
  }
  if(changedUI)display();cloud.status('Connected · order updates on changes');
 }catch(e){cloud.status('Offline or disconnected · orders cannot be sent',true);}finally{polling=false;}}
 // Supabase Realtime Phoenix protocol (v1 JSON) signals changes without scheduled order reads.
 let liveSocket=null,liveHeartbeat=null,liveRetry=null,liveDebounce=null,liveDelay=2000,liveSequence=0,liveJoinRef=null,liveToken='';
 function liveSend(topic,event,payload={},joinRef=null){if(!liveSocket||liveSocket.readyState!==WebSocket.OPEN)return;liveSocket.send(JSON.stringify({topic,event,payload,ref:String(++liveSequence),join_ref:joinRef}));}
 function stopLive(){
  clearInterval(liveHeartbeat);clearTimeout(liveRetry);clearTimeout(liveDebounce);
  liveHeartbeat=liveRetry=liveDebounce=null;
  const previous=liveSocket;liveSocket=null;liveJoinRef=null;
  if(previous){previous.onclose=null;previous.onerror=null;previous.onmessage=null;previous.close();}
 }
 function liveRefresh(table){
  if(table==='kbr_menu')lastMenuCheck=0;
  if(table==='kbr_barista_drinks')lastClaimsPoll=0;
  if(document.hidden||!ready)return;
  clearTimeout(liveDebounce);
  liveDebounce=setTimeout(()=>{liveDebounce=null;poll();},350);
 }
 function startLive(){
  if(!ready||document.hidden||!navigator.onLine||liveSocket||typeof WebSocket==='undefined')return;
  const session=cloud.session(),config=cloud.config;
  if(!session?.access_token||!config?.url||!config.key)return;
  const url=config.url.replace(/^http/,'ws')+'/realtime/v1/websocket?apikey='+encodeURIComponent(config.key)+'&vsn=1.0.0';
  const socket=new WebSocket(url);liveSocket=socket;
  const channel='realtime:kbr-order-events';
  socket.onopen=()=>{
   if(liveSocket!==socket)return;
   liveDelay=2000;liveToken=cloud.session()?.access_token||session.access_token;liveJoinRef=String(++liveSequence);
   socket.send(JSON.stringify({topic:channel,event:'phx_join',payload:{config:{
    private:false,broadcast:{ack:false,self:false},presence:{enabled:false,key:''},
    postgres_changes:['kbr_orders','kbr_menu','kbr_barista_drinks'].map(table=>({event:'*',schema:'public',table}))
   },access_token:liveToken},ref:liveJoinRef,join_ref:liveJoinRef}));
   liveHeartbeat=setInterval(()=>{
    if(liveSocket!==socket||socket.readyState!==WebSocket.OPEN)return;
    liveSend('phoenix','heartbeat',{});
    if(!document.hidden&&Date.now()-lastMenuCheck>=MENU_POLL_MS)poll();
    const token=cloud.session()?.access_token;
    if(token&&token!==liveToken){liveToken=token;liveSend(channel,'access_token',{access_token:token},liveJoinRef);}
   },25000);
  };
  socket.onmessage=event=>{
   if(liveSocket!==socket)return;
   let message;try{message=JSON.parse(event.data);}catch{return;}
   if(message.event==='postgres_changes'){liveRefresh(message.payload?.data?.table);return;}
   if(message.event==='phx_reply'&&message.ref===liveJoinRef){
    if(message.payload?.status==='ok'){liveRefresh('kbr_orders');cloud.status('Connected · live order notifications');}
    else socket.close();
   }
   if(message.event==='phx_error'||message.event==='phx_close')socket.close();
  };
  socket.onerror=()=>socket.close();
  socket.onclose=()=>{
   if(liveSocket!==socket)return;
   clearInterval(liveHeartbeat);liveHeartbeat=null;liveSocket=null;liveJoinRef=null;
   if(document.hidden||!navigator.onLine)return;
   cloud.status('Live updates disconnected · reconnecting');
   clearTimeout(liveRetry);
   liveRetry=setTimeout(()=>{liveRetry=null;startLive();},liveDelay);
   liveDelay=Math.min(liveDelay*2,30000);
  };
 }
 async function flushUpdate(operation){
  let row;
  try{
   row=await cloud.rpc(operation.rpcName||'kbr_update_order',operation.args);
  }catch(e){
   const rejected=(!!operation.rpcName&&e.status===400&&e.code==='P0001')||e.status===400&&e.code==='P0001'&&/Authorize this complimentary payment first|already has a free drink today|Order items changed|One drink only|not on duty today/.test(e.message);
   if(!rejected)throw e;
   localStorage.removeItem(queueKey);await loadOrders();display();
   ui.screen('Payment was not saved',e.message+' Choose the payment option again.',[['Review order',()=>ui.close()]]);
   return false;
  }

  if(row.conflict && operation.rpcName==='kbr_complete_paid_order' && operation.args?.p_id){
   try{
    cloud.status('Refreshing order before completing…');
    const latestRows=await cloud.request('/rest/v1/kbr_orders?id=eq.'+encodeURIComponent(operation.args.p_id)+'&select=*');
    const latest=latestRows?.[0];

    if(latest){
     if(latest.status==='completed'){
      applyRow(latest);
      localStorage.removeItem(queueKey);
      await refreshBaristaClaims();
      selectedBaristaPayment='';
      display();ui.close();
      if(window.KBRDeferred)await KBRDeferred.refresh();
      cloud.status('Connected · order already completed');
      return true;
     }

     if(latest.status==='open'){
      const retryArgs={
       ...operation.args,
       p_expected_revision:latest.revision,
       p_operation:cloud.uuid()
      };
      const retryOperation={...operation,args:retryArgs,_completionRetry:true};
      localStorage.setItem(queueKey,JSON.stringify(retryOperation));
      row=await cloud.rpc('kbr_complete_paid_order',retryArgs);

      if(!row.conflict){
       applyRow(row);
       if(operation.cartAfter){cart=operation.cartAfter;persist();renderOrder();}
       localStorage.removeItem(queueKey);
       await refreshBaristaClaims();
       selectedBaristaPayment='';
       display();ui.close();
       if(window.KBRDeferred)await KBRDeferred.refresh();
       cloud.status('Connected · order completed');
       return true;
      }
     }
    }
   }catch(retryError){
    console.warn('Completion retry failed',retryError);
   }
  }

  if(row.conflict){
   localStorage.setItem('kbr_last_conflicting_change',JSON.stringify(operation));
   localStorage.removeItem(queueKey);
   await loadOrders();display();
   ui.screen('Order was not completed','Another device changed this order. The latest shared order has been loaded. Press Done again after reviewing it.',[['Review order',()=>ui.close()]]);
   return false;
  }

  if(operation.rpcName==='kbr_collect_customer_payment'&&row?.ok){
   localStorage.removeItem(queueKey);
   await loadOrders();
   display();ui.close();
   if(window.KBRDeferred)await KBRDeferred.refresh();
   cloud.status('Connected · customer payment recorded');
   return true;
  }
  applyRow(row);
  if(operation.cartAfter){cart=operation.cartAfter;persist();renderOrder();}
  localStorage.removeItem(queueKey);
  await refreshBaristaClaims();
  selectedBaristaPayment='';
  display();ui.close();
  if(window.KBRDeferred)await KBRDeferred.refresh();
  cloud.status('Connected · change saved');
  return true;
 }
 async function retryUpdate(){if(busy)return;const op=cloud.read(queueKey);if(!op)return;busy=true;ui.screen('Retrying saved change…','Please wait.');try{await flushUpdate(op);}catch(e){ui.screen('Change still waiting to sync',e.message,[['Retry',()=>retryUpdate()],['Sign in again',()=>location.href='sync-login.html']]);}finally{busy=false;}}
 async function mutate(fn,args){if(!ready||busy||polling||cloud.read(queueKey)||cloud.read(draftKey)){if(cloud.read(queueKey)||cloud.read(draftKey))showPending();else showActionToast('Connecting or saving… please try again in a moment.');return;}
  if(!['owner','operator'].includes(role)){alert('This account is read only.');return;}
  busy=true;const before=snapshot();try{
   lastFinalized=null;ui.screen('Saving order…','Please wait for confirmation.');await fn(...args);const after=snapshot();const affected=[];
   for(const order of all(before)){
    const next=all(after).find(o=>o._cloudId===order._cloudId);const receipt=after.history.find(r=>String(r.no)===String(order.no));
    if(!next||JSON.stringify(cloud.strip(next))!==JSON.stringify(cloud.strip(order))){if(!order._cloudId)throw new Error('This is a local pre-sync order. Download the backup and complete it in the previous version.');affected.push({order,next,receipt});}
   }
   if(!affected.length){ui.close();return;}if(affected.length!==1)throw new Error('Only one order can be edited at a time.');
   const {order,next,receipt}=affected[0],base=remote.get(order._cloudId);if(!base)throw new Error('Refresh this order first.');
   const completionData=cloud.strip(next||(lastFinalized?.no===order.no?lastFinalized:order));
   const isCompleting=!next&&!!receipt;
   const op=isCompleting
    ? {rpcName:'kbr_complete_paid_order',cartAfter:after.cart,args:{p_id:order._cloudId,p_expected_revision:base.revision,p_operation:cloud.uuid(),p_data:completionData}}
    : {cartAfter:after.cart,args:{p_id:order._cloudId,p_expected_revision:base.revision,p_operation:cloud.uuid(),p_data:completionData,p_status:next?'open':'cancelled',p_receipt:null}};
   localStorage.setItem(queueKey,JSON.stringify(op));ui.screen('Saving order…','Please wait for confirmation.');await flushUpdate(op);
  }catch(e){restore(before);if(cloud.read(queueKey)){cloud.status('Change waiting to sync',true);ui.screen('Change waiting to sync',e.message,[['Retry saved change',()=>retryUpdate()],['Sign in again',()=>location.href='sync-login.html']]);}else{ui.close();alert(e.message);}}finally{busy=false;}
 }
 function units(items,id){return items.flatMap((x,index)=>Array.from({length:x.qty},(_,n)=>({uid:id+'-'+index+'-'+n,sourceIndex:index,productId:x.productId||null,name:x.name,category:x.category,type:x.type,size:x.size,serviceType:x.serviceType,flavor:x.flavor||'',sweetness:x.sweetness||'',addons:structuredClone(x.addons||{}),originalPrice:Number(x.price)-unitAddonTotal(x),price:Number(x.price)-unitAddonTotal(x),discountPercent:0,food:!!x.food,served:false})));}
 function completeDraft(row){applyRow(row);const order=row.data;currentReceipt={no:order.no,date:order.date,time:order.time,serviceType:order.serviceType,note:order.note||'',total:order.items.reduce((s,x)=>s+x.qty*x.price,0),items:structuredClone(order.items),payment:''};cart=[];persist();localStorage.removeItem(draftKey);render();renderOrder();closeOrder();ui.close();showOrderSentMessage(currentReceipt);cloud.status('Connected · order received');}
 async function retryDraft(){if(busy)return;const draft=cloud.read(draftKey);if(!draft)return;busy=true;ui.screen('Confirming order…','Checking the same order ID; it will not be sent twice.');try{completeDraft(await cloud.rpc('kbr_create_order',draft));}catch(e){draftError(e);}finally{busy=false;}}
 function draftError(e){cloud.status('Order awaiting confirmation',true);const rejected=e.status>=400&&e.status<500&&e.status!==401&&e.status!==403;if(rejected){localStorage.removeItem(draftKey);ui.screen('Order was not accepted',e.message+' Your cart has been kept.',[['Return to cart',()=>{ui.close();poll();}]]);}else ui.screen('Order awaiting confirmation',e.message,[['Retry order',()=>retryDraft()],['Sign in again',()=>location.href='sync-login.html']]);}
 const originalFinalize=finalizeOpenOrder;finalizeOpenOrder=order=>{lastFinalized=structuredClone(order);return originalFinalize(order);};
 const originalMakeReceipt=makeReceipt;
 makeReceipt=async()=>{
  if(!ready||busy||polling){showActionToast('Connecting or saving… please try again in a moment.');return;}if(cloud.read(queueKey)||cloud.read(draftKey)){showPending();return;}
  if(!cart.length){alert('Add at least one item.');return;}if(!['owner','operator'].includes(role)){alert('This account cannot send orders.');return;}
  if(localStorage.getItem('kbr_append_to_pending_order')){if(!findOpenOrder(localStorage.getItem('kbr_append_to_pending_order'))){clearAppendTarget();alert('The order is no longer open. Return to the order list.');return;}await mutate(originalMakeReceipt,[]);return;}
  const id=cloud.uuid(),now=new Date(),mode=customerServiceType||'dine-in';const items=structuredClone(cart).map(x=>({...x,serviceType:mode}));
  const data={date:now.toLocaleDateString('en-PH',{year:'numeric',month:'short',day:'numeric',timeZone:'Asia/Manila'}),time:now.toLocaleTimeString('en-PH',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Manila'}),serviceType:mode,items,units:units(items,id),note:'',baristaDone:false,paid:false,paymentMethod:'',cashReceived:0,change:0};
  try{localStorage.setItem(draftKey,JSON.stringify({p_id:id,p_data:data}));}catch(e){alert('Could not save the order for retry. Free some storage first.');return;}
  await retryDraft();
 };
 const handlers={
  markKitchenDone,
  savePendingOrderNote,
  toggleUnitServed,
  toggleItemGroupServed,
  toggleSiomaiGroupServed,
  toggleDisplayGroupServed,
  setOrderServiceType,
  cancelPendingTransaction,
  removeBaristaUnit,
  baristaAddon,
  baristaDiscount,
  completePendingPayment
 };
 for(const [name,fn] of Object.entries(handlers))window[name]=(...args)=>mutate(fn,args);
 // Ask at payment method selection, not final confirmation.
 const originalSelectPayment=window.selectBaristaPayment;
 const rewardsDismissed=new Set();
 let rewardsLookupPending=false;
 window.selectBaristaPayment=async method=>{
  const order=getCurrentBaristaOrder();
  if(!order||order.paid)return;
  const id=order._cloudId,no=String(order.no);
  const proceed=()=>{
   const current=getCurrentBaristaOrder();
   if(!current||current.paid||current._cloudId!==id){showActionToast('Select the original order again.');return;}
   originalSelectPayment(method);
  };
  const validMethod=['cash','mobile','pay-later','split','gcash'].includes(method)||baristaPaymentInfo(method)?.type==='digital';
  if(!validMethod||order.nonSale||order.onlineOrder||order.source==='online'||rewardsDismissed.has(id)||window.KBRRewardOrderNames?.get(no)){proceed();return;}
  ensurePendingUnits(order);
  const eligible=(order.units||[]).some(u=>!u.cancelled&&!u.food&&!u.paidByPoints&&!/ice cream|snack/i.test(u.category||'')&&orderUnitTotal(u)>0);
  if(!eligible){proceed();return;}
  if(rewardsLookupPending)return;
  if(!window.KBRRewardsScanner?.remind){showActionToast('Rewards update not loaded. Refresh the app.');return;}
  rewardsLookupPending=true;
  try{
   await window.KBRRewardOrderNames?.refresh(true);
   if(window.KBRRewardOrderNames?.get(no)){proceed();return;}
   if(getCurrentBaristaOrder()?._cloudId!==id)return;
   window.KBRRewardsScanner.remind(no,()=>{
    rewardsDismissed.add(id);
    proceed();
   });
  }finally{rewardsLookupPending=false;}
 };
 window.authorizeCompPayment=async(kind,person='',drinkCode='')=>{
  if(!ready||busy||polling||cloud.read(queueKey)||cloud.read(draftKey)){showActionToast('Connecting or saving… please try again.');return;}
  const order=getCurrentBaristaOrder();if(!order?._cloudId)return;
  const pinInput=document.getElementById('ownerChargePin');const pin=kind==='kuya-john'?String(pinInput?.value||''):drinkCode;if(pinInput)pinInput.value='';
  busy=true;let authorization;
  try{ui.screen('Authorizing payment…','Please wait.');authorization=await cloud.rpc('kbr_authorize_comp_payment',{p_order:order._cloudId,p_expected_revision:order._cloudRevision,p_kind:kind,p_person:person,p_pin:pin});if(authorization.error)throw Error(authorization.error);ui.close();}
  catch(e){ui.screen('Payment not authorized',e.message,[['Back to payment',()=>ui.close()]]);return;}finally{busy=false;}
  await mutate(handlers.completePendingPayment,[kind,authorization]);
 };
 window.chooseBaristaDrink=person=>{ui.screen('Barista Drink — '+person,'Enter this barista’s own drink passcode.',[['Back',()=>ui.close()]]);const form=document.createElement('form');form.innerHTML='<label>Drink passcode<input name="code" type="password" inputmode="numeric" pattern="[0-9]{4,10}" maxlength="10" autocomplete="off" required></label><button type="submit">Redeem drink</button>';document.querySelector('#cloudScreen .cloud-box').append(form);form.onsubmit=e=>{e.preventDefault();const code=form.elements.code.value;form.elements.code.value='';window.authorizeCompPayment('barista-drink',person,code);};};
 window.savePaymentArrangement=async(rpcName,args)=>{
  if(!['kbr_arrange_payment','kbr_collect_payment','kbr_collect_customer_payment'].includes(rpcName))return;
  if(!ready||busy||polling||cloud.read(queueKey)||cloud.read(draftKey)){showActionToast('Connecting or saving… please try again.');return;}
  busy=true;const op={rpcName,args};
  try{localStorage.setItem(queueKey,JSON.stringify(op));ui.screen('Saving payment…','Please wait for confirmation.');await flushUpdate(op);}
  catch(e){ui.screen('Payment waiting to sync',e.message+' Retry this saved payment; do not record it again.',[['Retry saved payment',()=>retryUpdate()]]);}
  finally{busy=false;}
 };
 // Employee Pay Later has an approval PIN. Never write that PIN into the offline queue/localStorage.
 window.saveEmployeePayLater=async(args)=>{
  if(!ready||busy||polling||cloud.read(queueKey)||cloud.read(draftKey)){showActionToast('Connecting or saving… please try again.');return;}
  busy=true;
  try{
   ui.screen('Saving employee Pay Later…','Verifying approval and linking this order to Cash Advance.');
   const row=await cloud.rpc('kbr_arrange_employee_pay_later',args);
   if(row?.error){ui.screen('Employee Pay Later not approved',row.error,[['Review payment',()=>ui.close()]]);return;}
   if(row?.conflict){await loadOrders();display();ui.screen('Order changed','The latest shared order is loaded. Review it before retrying.',[['Review order',()=>ui.close()]]);return;}
   if(!row?.id)throw Error('Payment confirmation not available.');
   applyRow(row);await refreshBaristaClaims();selectedBaristaPayment='';display();ui.close();
   if(window.KBRDeferred)await KBRDeferred.refresh();cloud.status('Connected · employee Pay Later linked');
  }catch(e){try{await loadOrders();display();if(window.KBRDeferred)await KBRDeferred.refresh();}catch{}ui.screen('Employee Pay Later not confirmed',e.message+' Review the latest order and Pay Later before entering the approval again.',[['Review order',()=>ui.close()]]);}
  finally{busy=false;args.p_pin='';}
 };
 window.cancelCompletedTransaction=id=>{
  if(!ready||busy||polling||cloud.read(queueKey)||cloud.read(draftKey)){showActionToast('Connecting or saving… please try again.');return;}
  const row=remote.get(id);if(!row||row.status!=='completed')return;
  ui.screen('Cancel completed transaction','Owner, Manager, Assistant Manager, or Head Barista approval required. This restores deducted inventory and releases any barista drink allowance.',[['Keep transaction',()=>ui.close()]]);
  const box=document.querySelector('#cloudScreen .cloud-box'),form=document.createElement('form');
  form.innerHTML='<label>Reason for cancellation<textarea name="reason" required minlength="3" maxlength="500" placeholder="Example: test transaction"></textarea></label><label>Manager PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,10}" minlength="4" maxlength="10" autocomplete="off" required></label><button type="submit">Approve cancellation</button>';
  box.append(form);
  form.onsubmit=async event=>{
   event.preventDefault();if(busy)return;const pin=form.elements.pin.value,reason=form.elements.reason.value;form.elements.pin.value='';busy=true;
   try{
    ui.screen('Cancelling transaction…','Please wait for confirmation.');
    const result=await cloud.rpc('kbr_cancel_completed_transaction',{p_order:id,p_expected_revision:row.revision,p_pin:pin,p_reason:reason});
    if(result.error)throw Error(result.error);
    if(result.conflict){await loadOrders();display();throw Error('Transaction changed on another device. Review it and try again.');}
    applyRow(result);await refreshBaristaClaims();display();ui.close();showActionToast('Transaction cancelled. Barista allowance released and recorded stock deductions restored.');
   }catch(e){ui.screen('Cancellation not confirmed',e.message+' Review the history before trying again. Repeating an approved cancellation will not return stock twice.',[['Review history',()=>{ui.close();poll();}]]);}finally{busy=false;}
  };
 };
 clearHistory=()=>alert('Shared sales history is retained in the database. Export CSV to keep a separate copy.');
 async function start(){
  if(ready||connecting||!cloud.requireLogin())return;
  connecting=true;
  // The locally cached menu already renders in index.html. Keep it usable
  // while the server initializes; checkout remains guarded by ready=false.
  cloud.status('Connecting in background · browse and add items');
  try{
   ui.rememberBackup();
   role=await cloud.role();
   if(['owner','operator'].includes(role))await cloud.rpc('kbr_barista_duty',{p_on:true});
   await ui.menuReady(role);const menuRow=await cloud.rpc('kbr_staff_stock_menu_snapshot',{});stockMenuSignature=JSON.stringify(menuRow.items);
   const cachedMenu=JSON.stringify(MenuStore.load());
   ui.applyMenu(menuRow);
   menuRevision=menuRow.revision;
   // Avoid closing the product selector when startup finishes mid-order.
   if(JSON.stringify(MenuStore.load())!==cachedMenu){
    const refreshWhenIdle=()=>{
     if(selector.classList.contains('open')){setTimeout(refreshWhenIdle,350);return;}
     refreshManagedMenu();
    };
    refreshWhenIdle();
   }
   await Promise.all([loadOrders(),refreshBaristaClaims()]);
   ready=true;
   display();
   startLive();
   cloud.status('Connected · waiting for order changes');
   showPending();
   if(['owner','operator'].includes(role)&&!cloud.read(queueKey)&&!cloud.read(draftKey)){
    const openShifts=await cloud.request('/rest/v1/kbr_shifts?status=eq.open&select=id');
    if(!openShifts.length)location.href='shift-records.html?open=1';
   }
   const managerLink=document.getElementById('managerLink');
   if(managerLink)managerLink.hidden=role!=='owner';
   document.getElementById('kbr-shift-records-action')?.remove();
  }catch(e){
   // Keep the cart and cached menu in place on a failed connection.
   cloud.status('Offline / reconnecting · checkout unavailable',true);
   console.warn('KBR startup synchronization failed:',e);
  }finally{connecting=false;}
 }
 window.addEventListener('online',()=>{
  if(!ready){start();return;}
  if(cloud.read(queueKey))retryUpdate();
  else if(cloud.read(draftKey))retryDraft();
  else{startLive();poll();}
 });
 window.addEventListener('focus',()=>{if(!ready)start();else{startLive();poll();}});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){stopLive();}
  else if(ready){startLive();poll();}
  else start();
 });
 window.addEventListener('pagehide',()=>{stopLive();});
 // Manual refresh also works when a live connection is unavailable.
 document.addEventListener('click',event=>{
  if(!ready||document.hidden)return;
  const button=event.target.closest?.('[data-refresh-orders],#baristaRefreshOrders,#refreshBaristaOrders');
  if(button){startLive();poll();}
 });
 start();
})();
