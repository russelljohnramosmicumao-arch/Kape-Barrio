'use strict';
window.KBRDeferred=(()=>{
let accounts=[],entries=[],employeeLinks=[],orderDetails=new Map(),loading=false,visibleCustomerGroups=[];
const pendingSettlement=a=>Number(a.balance)>0&&employeeLinks.some(l=>l.order_id===a.order_id&&l.pending_settlement===true);const expandedCustomers=new Set();
function money(n){return peso(Number(n)||0);}
function cashPad(id,amounts){return `<div class="barista-cash-layout" style="grid-template-columns:1fr 1fr"><div class="cash-pane"><div class="cash-quick-title">Quick cash</div><div class="cash-quick-buttons">${amounts.map(n=>`<button type="button" onclick="KBRDeferred.cashQuick('${id}',${n})">₱${n}</button>`).join('')}</div><p class="muted">Quick cash fills the amount applied, up to the bill balance.</p></div><div class="cash-pane"><div class="cash-quick-title">Cash keypad</div><div class="cash-keypad">${[1,2,3,4,5,6,7,8,9].map(n=>`<button type="button" onclick="KBRDeferred.cashKey('${id}','${n}')">${n}</button>`).join('')}<button type="button" class="cash-key-action" onclick="KBRDeferred.cashKey('${id}','clear')">Clear</button><button type="button" onclick="KBRDeferred.cashKey('${id}','0')">0</button><button type="button" onclick="KBRDeferred.cashKey('${id}','back')" aria-label="Delete last digit">⌫</button><button type="button" onclick="KBRDeferred.cashKey('${id}','.')">.</button></div></div></div>`;}
function cashQuick(id,amount){const input=document.getElementById(id);if(!input)return;input.value=String(Math.min(amount,input.max!==''&&Number.isFinite(Number(input.max))?Number(input.max):amount));input.form?.oninput?.({target:input});}
function cashKey(id,key){const input=document.getElementById(id);if(!input)return;let value=String(input.value||'');if(key==='clear')value='0';else if(key==='back')value=value.slice(0,-1)||'0';else if(key==='.')value=value.includes('.')?value:(value||'0')+'.';else if(/^\d$/.test(key)){if(value.includes('.')&&value.split('.')[1].length>=2)return;value=(value+key).replace(/^0+(?=\d)/,'');}else return;if(value.length>12)return;input.value=value;input.form?.oninput?.({target:input});}
function panel(){const order=getCurrentBaristaOrder(),total=pendingOrderTotal(order),host=document.getElementById('baristaPaymentPanel');if(!order||!host)return;
 const later=selectedBaristaPayment==='pay-later',cash=Math.min(Number(cashReceived)||0,total);
 host.innerHTML=`<form id="arrangementForm" class="barista-pay-panel"><b>${later?'Pay Later / Utang':'Cash + GCash split payment'}</b><p>Total: ${money(total)}</p>${later?'<div id="employeePayLaterMode" hidden style="margin:10px 0"><label><input type="checkbox" name="employeeMode"> Employee Pay Later (link directly to CA)</label><small>For employees only. Requires authorized approval PIN.</small></div><label id="regularCustomerLabel">Customer name<input name="customer" required minlength="2" maxlength="100" autocomplete="off" placeholder="Who will pay this bill?"></label><div id="employeePayLaterFields" hidden><label>Select employee<select name="employee" disabled><option value="">Select actual employee</option></select></label><label>Manager / Head Barista approval PIN<input name="employeePin" disabled type="password" inputmode="numeric" pattern="[0-9]{4,10}" maxlength="10" autocomplete="off"></label><p id="employeePayLaterStatus" role="status"></p></div>':''}<label>Cash paid now<input id="arrangementCash" name="cash" type="text" readonly inputmode="decimal" pattern="[0-9]+([.][0-9]{0,2})?" max="${total}" value="${cash}" required></label>${cashPad('arrangementCash',later?[5,10,15,20]:[50,100,500])}${later?'':`<label>GCash paid now<input name="gcash" type="number" min="0" max="${total}" step="0.01" value="${Math.round((total-cash)*100)/100}" required></label>`}<p id="arrangementBalance"></p><p class="muted">${later?'Enter zero if nothing was paid. The remaining amount stays on this customer’s bill.':'The rest is filled as GCash when you change cash. Confirm the GCash transfer before saving.'}</p><button id="arrangementSubmit" type="submit" class="barista-close-pay">${later?'Confirm Pay Later':'Confirm split payment'}</button></form>`;
 const form=document.getElementById('arrangementForm'),employeeMode=()=>later&&form.elements.employeeMode?.checked===true,update=e=>{const cash=Number(form.elements.cash.value);if(!later&&e?.target===form.elements.cash)form.elements.gcash.value=String(Math.max(0,Math.round((total-cash)*100)/100));const gcash=later?0:Number(form.elements.gcash.value),debt=Math.round((total-cash-gcash)*100)/100;document.getElementById('arrangementBalance').textContent='Remaining: '+money(debt);document.getElementById('arrangementSubmit').disabled=!Number.isFinite(cash)||cash<0||cash>total||!Number.isFinite(gcash)||gcash<0||debt<0||(!later&&Math.abs(debt)>0.001)||(employeeMode()&&(!form.elements.employee.value||!form.elements.employeePin.value.match(/^[0-9]{4,10}$/)||debt<=0));};form.oninput=update;update();
 if(later&&typeof window.saveEmployeePayLater==='function'){
  KBRCloud.rpc('kbr_ca_settlement_capabilities',{}).then(cap=>{if(cap?.employeePayLater&&form.isConnected)form.querySelector('#employeePayLaterMode').hidden=false;}).catch(()=>{});
  let rosterLoaded=false;
  form.elements.employeeMode.onchange=async()=>{
   const active=employeeMode();form.querySelector('#regularCustomerLabel').hidden=active;form.elements.customer.disabled=active;form.elements.customer.required=!active;
   form.querySelector('#employeePayLaterFields').hidden=!active;form.elements.employee.disabled=!active;form.elements.employee.required=active;form.elements.employeePin.disabled=!active;form.elements.employeePin.required=active;form.elements.employeePin.value='';
   update();
   if(active&&!rosterLoaded){const status=form.querySelector('#employeePayLaterStatus');status.textContent='Loading employee list…';try{const roster=await KBRCloud.rpc('kbr_employee_pay_later_roster',{});if(!Array.isArray(roster)||!roster.length)throw Error('No active employees found');form.elements.employee.innerHTML='<option value="">Select actual employee</option>'+roster.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.name)+' · '+escapeHtml(x.position||'Barista')+'</option>').join('');rosterLoaded=true;status.textContent='';}catch(err){status.textContent=err.message||'Could not load employee list';}update();}
  };
 }

 form.onsubmit=async e=>{e.preventDefault();const cash=Number(form.elements.cash.value),gcash=later?0:Number(form.elements.gcash.value);if(!Number.isFinite(cash)||cash<0||cash>total){alert('Cash applied must be between zero and the bill total.');return;}if(!later&&Math.abs(cash+gcash-total)>0.001){alert('Cash and GCash must equal the bill total. Use Pay Later for an unpaid balance.');return;}if(employeeMode()){if(!form.elements.employee.value||cash>=total){alert('Select an employee and leave a positive unpaid balance.');return;}const pin=form.elements.employeePin.value;form.elements.employeePin.value='';update();await window.saveEmployeePayLater({p_order:order._cloudId,p_revision:order._cloudRevision,p_cash:cash,p_barista:form.elements.employee.value,p_pin:pin,p_operation:KBRCloud.uuid()});return;}await window.savePaymentArrangement('kbr_arrange_payment',{p_order:order._cloudId,p_revision:order._cloudRevision,p_cash:cash,p_gcash:gcash,p_customer:form.elements.customer?.value||'',p_operation:KBRCloud.uuid()});};
}
const PAY_LATER_HISTORY_DAYS=30;
async function refresh(){
 if(loading)return;loading=true;
 try{
  // Preserve outstanding debts regardless of age. Download settled accounts only
  // for 30 days after their last update, and retrieve entries for visible bills only.
  const cutoff=new Date(Date.now()-PAY_LATER_HISTORY_DAYS*86400000).toISOString();
  const query='/rest/v1/kbr_payment_accounts?select=*&cancelled=eq.false&or=(balance.gt.0,updated_at.gte.'+encodeURIComponent(cutoff)+')&order=created_at.desc';
  const nextAccounts=await KBRCloud.rows(query);
  const ids=nextAccounts.map(a=>a.order_id).filter(Boolean);
  const nextEntries=ids.length?await KBRCloud.rows('/rest/v1/kbr_payment_entries?select=*&order_id=in.('+ids.join(',')+')&order=recorded_at.asc'):[];
  const nextLinks=await KBRCloud.rpc('kbr_employee_pay_later_links_snapshot',{});
  // Get the original order contents for every Pay Later bill, including completed
  // orders that may no longer be present in the active Barista lists.
  const details=new Map();
  for(let start=0;start<ids.length;start+=80){
   const batch=ids.slice(start,start+80);
   const orders=await KBRCloud.rows('/rest/v1/kbr_orders?select=id,data,receipt&id=in.('+batch.join(',')+')');
   for(const row of orders){
    const order=row.data||{},receipt=row.receipt||{};
    details.set(row.id,{
     ...order,
     items:Array.isArray(order.items)&&order.items.length?order.items:Array.isArray(receipt.items)?receipt.items:[],
     no:order.no??receipt.no??''
    });
   }
  }
  accounts=nextAccounts;entries=nextEntries;employeeLinks=Array.isArray(nextLinks)?nextLinks:[];orderDetails=details;
  render();
 }catch(e){
  const host=document.getElementById('baristaPayLaterView');
  if(host&&baristaView==='pay-later')host.innerHTML='<p>Could not load Pay Later bills. Check your connection and try again.</p><button onclick="KBRDeferred.refresh()">Retry</button>';
 }finally{loading=false;}
}
function dateTime(value){const date=new Date(value);return Number.isNaN(date.getTime())?'Date not recorded':date.toLocaleString('en-PH',{timeZone:'Asia/Manila'});}
function billOrder(a){return orderDetails.get(a.order_id)||[...pendingOrders,...servedUnpaidOrders,...unservedPaidOrders].find(o=>o._cloudId===a.order_id)||history.find(r=>r._cloudId===a.order_id);}
function orderLines(order){
 const items=Array.isArray(order?.items)?order.items:[];
 const grouped=new Map();
 // Keep differently priced, discounted, customized, or flavored items on separate lines.
 // The view is grouped only; no order, receipt, or payment amount is changed.
 for(const item of items){
  const x=item||{};
  const qty=Number(x.qty);
  const amount=Number.isFinite(qty)&&qty>0?qty:1;
  const details={
   name:x.name||'',size:x.size||'',flavor:x.flavor||'',sweetness:x.sweetness||'',
   price:x.price??null,originalPrice:x.originalPrice??null,
   discountPercent:x.discountPercent??null,discountAmount:x.discountAmount??null,
   discountedPrice:x.discountedPrice??null,addons:x.addons??null,
   notes:x.notes??x.note??'',paidByPoints:!!x.paidByPoints,
   type:x.type||'',serviceType:x.serviceType||''
  };
  const key=JSON.stringify(details);
  if(!grouped.has(key))grouped.set(key,{...details,qty:0});
  grouped.get(key).qty+=amount;
 }
 return [...grouped.values()].map(x=>{
  const quantity=Number.isInteger(x.qty)?x.qty:String(Math.round(x.qty*100)/100);
  const modifiers=[x.size,x.flavor,x.sweetness].filter(Boolean);
  const label=quantity+'× '+escapeHtml(x.name||'Item')+(modifiers.length?' · '+modifiers.map(escapeHtml).join(' · '):'');
  return label;
 }).join('<br>')||'Order details not available';
}
function billDetails(a){const order=billOrder(a),payments=entries.filter(e=>e.order_id===a.order_id).sort((x,y)=>new Date(x.recorded_at)-new Date(y.recorded_at)),paid=Number(a.balance)===0;
 return `<section class="barista-order-card" style="margin:12px 0 0"><b>Order #${escapeHtml(String(order?.no||''))}</b><p>Ordered: ${escapeHtml(order?.date&&order?.time?order.date+' · '+order.time:dateTime(a.created_at))}<br>Pay Later recorded: ${escapeHtml(dateTime(a.created_at))}</p><div>${orderLines(order)}</div><p>Bill: ${money(a.total)} · Cash paid: ${money(a.cash_paid)} · GCash paid: ${money(a.gcash_paid)}${Number(a.ca_paid)>0?` · CA settlement: ${money(a.ca_paid)}`:''}<br><b>${paid?'Fully paid':'Remaining: '+money(a.balance)}</b></p><b>Payments</b>${payments.map(e=>`<div class="history-thumb-item" style="font-size:14px;margin-top:8px"><span>${escapeHtml(dateTime(e.recorded_at))} · ${e.method==='cash'?'Cash':'GCash'}</span><span>${money(e.amount)}</span></div>`).join('')||(Number(a.ca_paid)>0?'<p>Settled amount through linked Cash Advance: '+money(a.ca_paid)+'</p>':'<p>No payments yet.</p>')}${paid?`<p><b>Fully paid on:</b> ${escapeHtml((Number(a.ca_paid)>0?'via linked Cash Advance (see Manager audit)':dateTime(payments.at(-1)?.recorded_at||a.created_at)))}</p>`:''}</section>`;
}
function customerTransactions(group){
 // Show only bills that still have an outstanding balance. Keep payments
 // against partially paid bills, but hide fully settled bills and their history.
 const unpaidBills=group.bills.filter(a=>Number(a.balance)>0);
 const ids=new Set(unpaidBills.map(a=>a.order_id));
 const historyRows=unpaidBills.map(a=>{
  const order=billOrder(a);
  return {date:a.created_at,kind:'order',label:'Ordered'+(order?.no?' · #'+order.no:''),details:orderLines(order),amount:Number(a.total)||0};
 }).concat(entries.filter(e=>ids.has(e.order_id)).map(e=>({
  date:e.recorded_at,kind:'payment',label:'Payment · '+(e.method==='gcash'?'GCash':'Cash'),amount:-(Number(e.amount)||0)
 })));
 historyRows.sort((a,b)=>new Date(b.date)-new Date(a.date));
 return '<div style="margin-top:14px;border-top:1px solid #e4d6c9;padding-top:12px">'
  +'<b style="display:block;margin-bottom:9px">Unpaid Transactions</b>'
  +(!historyRows.length?'<p style="color:#806d5b">All orders are fully paid. No active transactions.</p>':'<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;text-align:left;font-size:14px">'
  +'<thead><tr><th style="padding:8px 5px;border-bottom:1px solid #ddd0c1">Date</th><th style="padding:8px 5px;border-bottom:1px solid #ddd0c1">Transaction</th><th style="padding:8px 5px;border-bottom:1px solid #ddd0c1;text-align:right">Total</th></tr></thead><tbody>'
  +historyRows.map(x=>'<tr><td style="padding:9px 5px;border-bottom:1px solid #eee6dc;white-space:nowrap">'+escapeHtml(dateTime(x.date))+'</td>'
  +'<td style="padding:9px 5px;border-bottom:1px solid #eee6dc"><b>'+escapeHtml(x.label)+'</b>'
  +(x.kind==='order'?'<div style="margin-top:5px;font-size:12px;line-height:1.5;color:#725d4b">'+x.details+'</div>':'')+'</td>'
  +'<td style="padding:9px 5px;border-bottom:1px solid #eee6dc;text-align:right;white-space:nowrap;color:'+(x.kind==='payment'?'#21804b':'#b42318')+';font-weight:700">'
  +(x.kind==='order'?'−':'')+money(Math.abs(x.amount))+'</td></tr>').join('')
  +'</tbody></table></div>')+'</div>';
}
function toggleCustomer(index){
 const group=visibleCustomerGroups[Number(index)];if(!group)return;
 if(expandedCustomers.has(group.key))expandedCustomers.delete(group.key);else expandedCustomers.add(group.key);
 render();
}
function render(){
 const host=document.getElementById('baristaPayLaterView');if(!host)return;
 const ordinary=accounts.filter(a=>!a.cancelled&&a.customer_name),pending=ordinary.filter(pendingSettlement),active=ordinary.filter(a=>!pendingSettlement(a)),balance=active.reduce((sum,a)=>sum+Math.max(0,Number(a.balance)||0),0),groups=new Map();
 for(const a of active){
  const key=a.customer_name.trim().replace(/\s+/g,' ').toLowerCase();
  if(!groups.has(key))groups.set(key,{key,name:a.customer_name.trim(),bills:[],balance:0});
  const group=groups.get(key);group.bills.push(a);group.balance+=Math.max(0,Number(a.balance)||0);
 }
 host.innerHTML='<h3>Pay Later / Utang</h3><p>Total available for collection: <b>'+money(balance)+'</b></p>'+(pending.length?'<p class="muted">'+pending.length+' employee-linked '+(pending.length===1?'bill is':'bills are')+' pending settlement and hidden from collection. Unpaid balances return here if the settlement changes.</p>':'')
  +'<p class="muted" style="font-size:12px">Tap a customer tile to see all orders and payments in date order. Payments are applied to the oldest unpaid bills first.</p>'
  +'<label><input id="showSettledBills" type="checkbox" '+(window.kbrShowSettled?'checked':'')+'> Show fully paid customers</label>'
  +'<button class="secondary" onclick="KBRDeferred.refresh()">Refresh</button><div id="deferredBills" class="history-thumb-grid" style="align-items:start"></div>';
 const toggle=document.getElementById('showSettledBills');
 toggle.onchange=()=>{window.kbrShowSettled=toggle.checked;render();};
 visibleCustomerGroups=[...groups.values()].filter(g=>g.balance>0||window.kbrShowSettled);
 document.getElementById('deferredBills').innerHTML=visibleCustomerGroups.length?visibleCustomerGroups.map((g,i)=>{
  const open=expandedCustomers.has(g.key),outstanding=g.bills.filter(a=>Number(a.balance)>0);
  const caSettled=g.bills.reduce((sum,a)=>sum+Math.max(0,Number(a.ca_paid)||0),0);
  const linked=outstanding.map(a=>employeeLinks.find(l=>l.order_id===a.order_id)).filter(Boolean);
  const alreadyLinked=linked.length===outstanding.length&&linked.length>0&&linked.every(l=>l.barista_id===linked[0].barista_id);
  return '<section class="history-thumb" style="padding:16px;grid-column:'+(open?'1 / -1':'auto')+';cursor:pointer" data-customer-index="'+i+'" tabindex="0" aria-label="'+escapeHtml(g.name)+' Pay Later transactions, '+(open?'collapse':'expand')+'">'
   +'<div class="history-thumb-head"><b>'+escapeHtml(g.name)+'</b><span class="history-thumb-total">'+money(g.balance)+'</span></div>'
   +'<div class="history-thumb-meta">'+outstanding.length+' unpaid '+(outstanding.length===1?'order':'orders')+' · Tap to '+(open?'hide':'view')+' transactions '+(open?'▴':'▾')+'</div>'
   +(g.balance>0?'<button type="button" onclick="KBRDeferred.collectCustomer('+i+')" style="width:100%;margin-top:12px;background:#286a45;color:#fff;border:0;border-radius:12px;padding:13px;font-weight:800">Record Payment · Partial / Pay All</button>':'<p><b>Fully paid</b></p>')
   +(outstanding.length?'<div style="margin-top:9px">'+(alreadyLinked?'<div style="color:#24643b;font-weight:800">✓ Linked to '+escapeHtml(linked[0].employee_name)+' · Approved by '+escapeHtml(linked[0].approved_by)+'</div>':'<button type="button" class="secondary" onclick="KBRDeferred.linkCustomer('+i+')" style="width:100%">🔗 Link to Barista'+(linked.length?' · Finish remaining links':'')+'</button>')+'</div>':'')
   +(caSettled>0?'<p style="color:#24643b;font-weight:700">Settled through Cash Advance: '+money(caSettled)+'</p>':'')
   +(open?customerTransactions(g):'')
   +'</section>';
 }).join(''):'<p>No outstanding Pay Later bills.</p>';
 host.querySelectorAll('[data-customer-index]').forEach(el=>{
  el.onclick=event=>{if(event.target.closest('button,a,input,select,textarea,label'))return;toggleCustomer(el.dataset.customerIndex)};
  el.onkeydown=event=>{
   if((event.key==='Enter'||event.key===' ')&&event.target===el){event.preventDefault();toggleCustomer(el.dataset.customerIndex);}
  };
 });
}
function collectCustomer(index){
 const group=visibleCustomerGroups[Number(index)];if(!group||!Number.isFinite(group.balance)||group.balance<=0)return;
 const unpaid=[...group.bills].filter(a=>Number(a.balance)>0).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
 const due=Math.round(unpaid.reduce((sum,a)=>sum+Number(a.balance),0)*100)/100;
 if(!unpaid.length||due<=0)return;
 KBRSyncUI.screen('Customer payment',group.name+' · Total outstanding '+money(due),[['Back',()=>KBRSyncUI.close()]]);
 const box=document.querySelector('#cloudScreen .cloud-box');box.classList.add('wide-payment');
 const form=document.createElement('form');
 form.innerHTML='<div style="padding:14px;border:1px solid #dfc7ae;border-radius:14px;margin:8px 0"><b>'+escapeHtml(group.name)+'</b><p style="margin:6px 0">'+unpaid.length+' unpaid orders · <strong>Outstanding '+money(due)+'</strong></p><small>One payment will be applied to the oldest unpaid orders first.</small></div>'
  +'<div style="display:flex;gap:8px;margin:10px 0;flex-wrap:wrap"><button type="button" class="secondary" data-payment-mode="partial">Partial Payment</button><button type="button" class="secondary" data-payment-mode="full">Pay All · '+money(due)+'</button></div>'
  +'<label>Payment amount<input id="deferredGroupAmount" name="amount" type="text" readonly inputmode="none" pattern="[0-9]+([.][0-9]{0,2})?" max="'+due+'" value="" required></label>'
  +cashPad('deferredGroupAmount',[20,50,100,200,500])
  +'<label>Payment method<select name="method"><option value="cash">Cash</option><option value="gcash">GCash</option></select></label>'
  +'<p id="deferredGroupAfter" style="font-weight:800">Remaining after payment: '+money(due)+'</p><button type="submit" style="width:100%">Confirm Customer Payment</button>';
 box.append(form);
 const input=form.elements.amount,output=form.querySelector('#deferredGroupAfter'),submit=form.querySelector('[type=submit]');
 const update=()=>{const value=Number(input.value),valid=input.value!==''&&Number.isFinite(value)&&value>0&&value<=due;
  output.textContent='Remaining after payment: '+money(Math.max(0,due-(Number.isFinite(value)?value:0)));
  submit.disabled=!valid;
 };
 form.oninput=update;
 form.querySelector('[data-payment-mode="partial"]').onclick=()=>{input.value='';input.focus();update()};
 form.querySelector('[data-payment-mode="full"]').onclick=()=>{input.value=String(due);update()};
 update();
 const op=KBRCloud.uuid();
 form.onsubmit=async event=>{
  event.preventDefault();
  const amount=Number(input.value);
  if(!Number.isFinite(amount)||amount<=0||amount>due||Math.round(amount*100)!==amount*100){alert('Enter a valid amount up to '+money(due));return;}
  submit.disabled=true;
  await window.savePaymentArrangement('kbr_collect_customer_payment',{p_order_ids:unpaid.map(a=>a.order_id),p_amount:amount,p_method:form.elements.method.value,p_operation:op});
 };
}
async function linkCustomer(index){
 const group=visibleCustomerGroups[Number(index)];if(!group||group.balance<=0)return;
 const unpaid=group.bills.filter(a=>Number(a.balance)>0);
 if(!unpaid.length)return;
 KBRSyncUI.screen('Link Pay Later to Barista',group.name+' · '+money(group.balance)+' · PIN approval required',[['Back',()=>KBRSyncUI.close()]]);
 const host=document.querySelector('#cloudScreen .cloud-box');
 const form=document.createElement('form');
 form.innerHTML='<p><b>Customer: '+escapeHtml(group.name)+'</b></p><p>Link '+unpaid.length+' unpaid orders to one employee. This shows their actual unpaid Pay Later balance in Cash Advance, but does not create a second debt or deduct salary.</p>'
  +'<div id="linkBaristaChoices" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:9px;margin:12px 0">Loading employee list…</div>'
  +'<label>Manager / Head Barista approval PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,10}" minlength="4" maxlength="10" required autocomplete="off" placeholder="Enter approver PIN"></label>'
  +'<p id="linkBaristaStatus" role="status"></p><button type="submit" disabled id="linkBaristaSubmit">Approve & Link Pay Later</button>';
 host.append(form);
 const options=form.querySelector('#linkBaristaChoices'),btn=form.querySelector('#linkBaristaSubmit'),status=form.querySelector('#linkBaristaStatus');
 let selected='';
 try{
  const roster=await KBRCloud.rpc('kbr_employee_pay_later_roster',{});
  if(!Array.isArray(roster)||!roster.length)throw Error('No active employees found');
  options.innerHTML=roster.map((x,i)=>'<button type="button" data-employee="'+escapeHtml(x.id)+'" style="min-height:80px;border-radius:12px;background:#f3ede4;color:#593c28;border:2px solid #d8c7b4"><b>'+escapeHtml(x.name)+'</b><br><small>'+escapeHtml(x.position||'Barista')+'</small></button>').join('');
  options.querySelectorAll('[data-employee]').forEach(b=>b.onclick=()=>{selected=b.dataset.employee;options.querySelectorAll('[data-employee]').forEach(x=>{x.style.borderColor=x===b?'#267048':'#d8c7b4';x.style.background=x===b?'#dcf2e2':'#f3ede4'});btn.disabled=false;status.textContent='Selected: '+b.textContent.trim()});
 }catch(e){options.textContent='Could not load baristas: '+e.message;return;}
 const operation=KBRCloud.uuid();
 form.onsubmit=async e=>{
  e.preventDefault();if(!selected||btn.disabled)return;
  if(!confirm('Link '+unpaid.length+' outstanding Pay Later orders for '+group.name+' to this employee?'))return;
  btn.disabled=true;status.textContent='Verifying approval PIN and saving link…';
  const pin=form.elements.pin.value;
  form.elements.pin.value='';
  try{
   const result=await KBRCloud.rpc('kbr_link_pay_later_employee',{p_order_ids:unpaid.map(a=>a.order_id),p_barista:selected,p_pin:pin,p_operation:operation});
   if(!result?.ok)throw Error(result?.error||'Link was not approved');
   KBRSyncUI.close();await refresh();
  }catch(err){status.textContent=err.message||'Link could not be saved';btn.disabled=false;}
 };
}
function collect(id){const a=accounts.find(a=>a.order_id===id);if(!a||Number(a.balance)<=0||pendingSettlement(a))return;KBRSyncUI.screen('Record payment',a.customer_name+' · Remaining '+money(a.balance),[['Back',()=>KBRSyncUI.close()]]);const form=document.createElement('form');document.querySelector('#cloudScreen .cloud-box').classList.add('wide-payment');form.innerHTML=`<label>Amount paid<input id="deferredCollectionCash" name="amount" type="text" readonly inputmode="decimal" pattern="[0-9]+([.][0-9]{0,2})?" max="${a.balance}" required></label>${cashPad('deferredCollectionCash',[5,10,15,20])}<label>Payment method<select name="method"><option value="cash">Cash</option><option value="gcash">GCash</option></select></label><button type="submit">Save payment received</button>`;document.querySelector('#cloudScreen .cloud-box').append(form);form.onsubmit=async e=>{e.preventDefault();if(!Number.isFinite(Number(form.elements.amount.value))||Number(form.elements.amount.value)<=0||Number(form.elements.amount.value)>Number(a.balance)){alert('Enter a positive amount up to the remaining balance.');return;}await window.savePaymentArrangement('kbr_collect_payment',{p_order:id,p_amount:Number(form.elements.amount.value),p_method:form.elements.method.value,p_operation:KBRCloud.uuid()});};}
// A salary/attendance change may not generate an order event, so refresh while this tab is visible.
setInterval(()=>{if(typeof baristaView!=='undefined'&&baristaView==='pay-later'&&!document.hidden)refresh();},60000);
return {panel,refresh,render,collect,collectCustomer,linkCustomer,toggleCustomer,cashQuick,cashKey};})();
