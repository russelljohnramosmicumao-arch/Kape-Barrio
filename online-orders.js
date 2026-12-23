
const SUPABASE_URL='https://wkyyuyyfauyhpivebrdg.supabase.co';
const SUPABASE_KEY='sb_publishable_AXZtXN81wyM_W7tVZuJ-zw_ohoaj-1M';
const KBR_GOOGLE_LINK_KEY='kbr_google_link_pending_v2';
function googleLinkMessage(error){
  const code=String(error?.code||'').toLowerCase(),msg=String(error?.message||'');
  if(['identity_already_exists','identity_already_linked','email_exists','user_already_exists'].includes(code)||/already (?:linked|associated|registered|exists|in use|used)|identity.*already/i.test(msg))return 'Account already linked. This Google account is connected to a KBR account already. Please choose another Google account.';
  if(/manual linking is disabled/i.test(msg))return 'Email linking is currently unavailable. Please contact Kape Bar-Rio.';
  return 'Google account was not linked. Please try again.';
}
function rememberGoogleLink(userId){
  try{sessionStorage.setItem(KBR_GOOGLE_LINK_KEY,JSON.stringify({userId,startedAt:Date.now()}));return true;}catch{return false;}
}
function clearGoogleLink(){try{sessionStorage.removeItem(KBR_GOOGLE_LINK_KEY);}catch{}}
function readGoogleLinkReturn(){
  let pending=null;try{pending=JSON.parse(sessionStorage.getItem(KBR_GOOGLE_LINK_KEY)||'null');}catch{}
  const query=new URLSearchParams(location.search),hash=new URLSearchParams(location.hash.slice(1));
  const get=k=>query.get(k)||hash.get(k)||'';
  if(!pending?.userId||Date.now()-Number(pending.startedAt)>3600000){clearGoogleLink();pending=null;}
  return {pending,error:{code:get('error_code')||get('error'),message:get('error_description')},hasError:!!(get('error')||get('error_code')||get('error_description'))};
}
const googleLinkReturn=readGoogleLinkReturn();
const authClient=window.supabase?.createClient
  ? window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
    })
  : null;
let customerSession=null;
let customerProfile=null;
let customerOrders=[];
let activeCartTab='cart',lastCartOrdersRefresh=0,cartOrdersTimer=null,customerSnapshotPromise=null;
const KBR_GUEST_SENT_KEY='kbr_guest_sent_v2';
const KBR_CUSTOMER_ORDER_HISTORY_DAYS=30;
const KBR_ORDER_HISTORY_CUTOFF_MS=KBR_CUSTOMER_ORDER_HISTORY_DAYS*24*60*60*1000;
function isRecentCustomerOrder(order){
 const status=String(order?.status||'').toLowerCase();
 if(status!=='completed'&&status!=='cancelled')return true; // Keep unresolved orders visible.
 const when=Date.parse(order?.createdAt||'');
 return Number.isFinite(when)&&when>=Date.now()-KBR_ORDER_HISTORY_CUTOFF_MS;
}
function savedGuestCustomerOrders(){
 try{
   const orders=JSON.parse(localStorage.getItem(KBR_GUEST_SENT_KEY)||'[]');
   const recent=Array.isArray(orders)?orders.filter(isRecentCustomerOrder).slice(0,12):[];
   if(Array.isArray(orders)&&orders.length!==recent.length)
     localStorage.setItem(KBR_GUEST_SENT_KEY,JSON.stringify(recent));
   return recent;
 }catch{return [];}
}


let menu=[];
let category='Promos';
let onlinePromoRecords=null,onlinePromoRefreshing=false;
const CHRISTMAS_PROMO_ID='christmas-frappe-2026';
const FRUITY_PROMO_IDS=['fruity-trio-v1','fruity-fries-three-v1','fruity-fries-two-v1'];
const CHRISTMAS_DRINKS=['Frappe de Choco','Frappe de Taro','Matcha Frappe','Frappe Macchiato','Frappuccino','Cookies de Crema','Mekus de Berries','Mango Smoothie','Familia de Verde','Mango Strawberry Smoothie'];
const isBundle=x=>!!x?.promoId&&([...FRUITY_PROMO_IDS,CHRISTMAS_PROMO_ID].includes(x.promoId));
const promoOpen=id=>onlinePromoRecords?.some(p=>p.id===id&&p.kind==='builtin'&&p.orderingEnabled===true)===true;
const christmasVisible=()=>onlinePromoRecords?.some(p=>p.id===CHRISTMAS_PROMO_ID&&p.kind==='builtin')===true;
let cart=[];
let selected=null;
let selectedType='standard';
let selectedPayment='cash';
let selectedRedeemPoints=0;
let paymentMethods=[
 {code:'cash',label:'Cash',type:'cash',enabled:true,onlineEnabled:true,instructions:'Pay at pickup or delivery.',accountNumber:''},
 {code:'gcash',label:'GCash',type:'digital',enabled:true,onlineEnabled:true,instructions:'Send your GCash receipt to Kape Bar-Rio after paying.',accountNumber:'09672365176'}
];
let lastPaymentRefresh=0,paymentRefreshing=false;
function paymentOption(code){return paymentMethods.find(p=>p.code===code);}
function digitalPaymentFallback(){return paymentMethods.find(p=>p.type==='digital')?.code||'gcash';}
function renderPaymentChoices(){
 const host=document.querySelector('.payment-buttons');if(!host)return;
 const digital=paymentMethods.filter(p=>p.type==='digital');
 host.replaceChildren();
 if(paymentOption('cash')){
  const cash=document.createElement('button');cash.type='button';
  cash.id='cashPaymentButton';cash.className='payment-choice';cash.dataset.payment='cash';
  cash.textContent='Cash';cash.onclick=()=>setPayment('cash');host.append(cash);
 }
 if(digital.length){
  const mobile=document.createElement('button');mobile.type='button';
  mobile.id='mobilePaymentButton';mobile.className='payment-choice gcash';mobile.dataset.payment='mobile';
  mobile.textContent='Mobile Payments';mobile.onclick=()=>setPayment(digitalPaymentFallback());
  host.append(mobile);
  const choices=document.createElement('div');choices.id='mobilePaymentOptions';choices.className='mobile-payment-options';
  for(const p of digital){
   const b=document.createElement('button');b.type='button';b.className='mobile-method-choice';
   b.dataset.method=p.code;b.textContent=p.label;b.onclick=()=>setPayment(p.code);
   choices.append(b);
  }
  host.append(choices);
 }
 if(!paymentOption(selectedPayment))selectedPayment=paymentOption('cash')?'cash':digital[0]?.code||'cash';
 setPayment(selectedPayment);
}
async function loadPaymentMethods(){
 if(paymentRefreshing||Date.now()-lastPaymentRefresh<45000)return;
 paymentRefreshing=true;
 try{
  const list=await rpc('kbr_payment_methods_snapshot',{});
  if(Array.isArray(list)&&list.length){paymentMethods=list.filter(p=>p.enabled&&p.onlineEnabled);renderPaymentChoices();lastPaymentRefresh=Date.now();}
 }catch(e){console.warn('Unable to refresh shared payment methods',e);}
 finally{paymentRefreshing=false;}
}
let deliveryZones=[];
let selectedDeliveryFee=0;
let currentShopOpen=false;
let operationalShiftOpen=false;
const shopRules=window.KBRShopHoursClient;
let closedPreorderConfigured=false;
let closedPreorderService='pickup';
let lockedServiceType='';
const GUEST_CLAIM_KEY='kbrPendingGuestOrderClaim';

let selectedSweetness='Normal Sugar';

const $=id=>document.getElementById(id);
const money=v=>`₱${Number(v||0).toLocaleString('en-PH',{maximumFractionDigits:2})}`;

async function rpc(name,payload={}){
  const response=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`,{
    method:'POST',
    headers:{
      apikey:SUPABASE_KEY,
      Authorization:`Bearer ${customerSession?.access_token||SUPABASE_KEY}`,
      'Content-Type':'application/json'
    },
    body:JSON.stringify(payload)
  });
  const text=await response.text();
  let data=null;
  try{data=text?JSON.parse(text):null}catch{data=text}
  if(!response.ok)throw new Error(data?.message||data?.details||data?.hint||'Request failed.');
  return data;
}

function toast(message){
  const el=$('toast');
  // Keep auth feedback visible over the closed-shop gate and inside native modal dialogs.
  const activeDialog=document.activeElement?.closest?.('dialog[open]');
  const dialog=activeDialog||Array.from(document.querySelectorAll('dialog[open]')).pop();
  const parent=dialog||document.body;if(el.parentElement!==parent)parent.append(el);
  el.textContent=message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer=setTimeout(()=>el.classList.remove('show'),2200);
}

function esc(value=''){
  return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[ch]));
}

function attr(value=''){return esc(value)}

function categories(){
  const preferred=[
    'Promos',
    'Frappe & Smoothies',
    'Coffee Series',
    'Matcha Series',
    'Milk Tea Series',
    'Soda',
    'Floats',
    'Specials',
    'Snackies',
    'Ice Cream'
  ];
  const present=new Set(menu.map(x=>x.category).filter(Boolean));
  return [...preferred.filter(x=>x==='Promos'||present.has(x)),...([...present].filter(x=>!preferred.includes(x)).sort())];
}

function categoryLabel(name){
  if(name==='Soda')return 'Fruit Soda';
  if(name==='Ice Cream')return 'Ice Creams';
  return name;
}

function renderCategories(){
  $('categoryBar').innerHTML=categories().map(name=>`
    <button type="button" class="category-button ${name===category?'active':''}" data-category="${attr(name)}">${esc(({"Frappe & Smoothies":"Frappe &\nSmoothies","Coffee Series":"Coffee\nSeries","Matcha Series":"Matcha\nSeries","Milk Tea Series":"Milktea\nSeries","Soda":"Soda","Fruit Soda":"Soda","Floats":"Floats","Specials":"Specials","Snackies":"Snackies","Ice Cream":"Ice\nCream","Ice Creams":"Ice\nCream"})[name]||categoryLabel(name))}</button>
  `).join('');
  $('categoryBar').querySelectorAll('[data-category]').forEach(btn=>{
    btn.addEventListener('click',()=>{
      category=btn.dataset.category;
      renderCategories();
      renderMenu();
    });
  });
}

function itemVariants(item){
  if(['unavailable','not-available','out-of-stock'].includes(item.availability))return [];
  const hidden=item.sizeUnavailable||{};
  const standard=(Array.isArray(item.sizes)?item.sizes:[]).map((size,i)=>({
    type:'standard',size,price:Number(item.prices?.[i]||0)
  })).filter(x=>!(hidden.standard||[]).includes(x.size));
  const premium=(Array.isArray(item.premiumSizes)&&Array.isArray(item.premium))
    ? item.premiumSizes.map((size,i)=>({type:'premium',size,price:Number(item.premium?.[i]||0)}))
      .filter(x=>!(hidden.premium||[]).includes(x.size))
    : [];
  return [...standard,...premium].filter(x=>x.size&&Number.isFinite(x.price));
}

function minimumPrice(item){
  const vals=itemVariants(item).map(x=>x.price);
  return vals.length?Math.min(...vals):0;
}

function resolveImage(item){
  const raw=String(item.image||'').trim();
  if(!raw)return '';
  if(/^https?:\/\//i.test(raw)||raw.startsWith('data:'))return raw;
  if(raw.startsWith('./'))return raw;
  if(raw.startsWith('images/'))return raw;
  if(raw.startsWith('/'))return '.'+raw;
  return `images/${raw}`;
}

async function refreshOnlinePromos(){
 if(onlinePromoRefreshing||document.hidden)return;
 onlinePromoRefreshing=true;
 try{
  const records=await rpc('kbr_promo_live');
  if(!Array.isArray(records))throw Error('Promo catalog unavailable');
  const changed=JSON.stringify(records)!==JSON.stringify(onlinePromoRecords);
  onlinePromoRecords=records;
  if(changed){syncCartToSharedMenu();if(category==='Promos')renderMenu();}
 }catch(error){
  console.warn('Could not refresh promotion catalog:',error.message);
  onlinePromoRecords=null;
  syncCartToSharedMenu();if(category==='Promos')renderMenu();
 }finally{onlinePromoRefreshing=false;}
}
function addChristmasPromoOnline(selection,size){
 if(!promoOpen(CHRISTMAS_PROMO_ID)){toast('Christmas promo ordering is closed.');return false;}
 size=String(size);
 if(!['16','22'].includes(size)||selection?.items?.length!==2)return false;
 const picks=selection.items.map(x=>x.name),label=size+' oz w/ ice cream';
 if(picks.some(name=>!CHRISTMAS_DRINKS.includes(name)||!menu.some(p=>p.name===name&&p.category==='Frappe & Smoothies'&&!p.pricePending&&itemVariants(p).some(v=>v.type==='standard'&&v.size===label)))){toast('A selected frappe is unavailable. Refresh and try again.');return false;}
 cart.push({key:'christmas-bundle-'+crypto.randomUUID(),promoId:CHRISTMAS_PROMO_ID,productId:'',name:'Christmas Frappe Special',category:'Promos',type:'standard',size:label,sweetness:'',flavor:'',addons:{},picks,promoSize:size,friesFlavor:'',unitPrice:size==='16'?149:199,qty:1});
 saveCart();renderCart();toast('Christmas Frappe Special added · '+money(size==='16'?149:199));return true;
}
function addFruityPromoOnline(picks,offer){
 const kind=offer.kind||0,needed=kind===2?2:3;
 if(!promoOpen(FRUITY_PROMO_IDS[kind])){toast('This promotion is no longer open.');return false;}
 if(picks.length!==needed)return false;
 for(const p of picks){
  const current=menu.find(x=>x.productId===p.productId&&x.category===p.category);
  if(!current||!itemVariants(current).some(v=>v.type==='standard'&&v.size===p.size)){
   toast('A selected promo drink is unavailable. Refresh and try again.');return false;
  }
 }
 if(kind>0){
  const fries=menu.find(x=>x.name==='Fries'&&x.category==='Snackies');
  if(!fries||!itemVariants(fries).some(v=>v.type==='standard'&&v.size==='Barkada')||
    (fries.flavorUnavailable||[]).includes(offer.friesFlavor)){
   toast('Barkada Fries or its flavor is unavailable.');return false;
  }
 }
 const promoIds=['fruity-trio-v1','fruity-fries-three-v1','fruity-fries-two-v1'];
 cart.push({
  key:'fruity-bundle-'+crypto.randomUUID(),promoId:promoIds[kind],productId:'',
  name:['Fruity Trio · 3 Smoothies','3 Drinks + Barkada Fries','2 Drinks + Barkada Fries'][kind],
  category:'Promos',type:'standard',size:offer.sizeKey+' oz',sweetness:'',flavor:'',
  addons:{},picks:picks.map(p=>p.name),promoSize:offer.sizeKey,
  friesFlavor:kind>0?offer.friesFlavor:'',unitPrice:offer.price,qty:1
 });
 saveCart();renderCart();updateHeaderCartCount();
 toast('Bundle added · ₱'+offer.price);return true;
}
const FEATURED_FRAPPE_ORDER=["Mango Matcha Frappe","Mango Strawberry Smoothie","Matcha Frappe","Mango Smoothie","Mekus de Berries"];
const frappeDisplayRank=p=>{const i=FEATURED_FRAPPE_ORDER.indexOf(p.name);return i<0?FEATURED_FRAPPE_ORDER.length:i;};
function frappeBadge(p){if(p.category!=="Frappe & Smoothies")return '';if(p.name===FEATURED_FRAPPE_ORDER[0])return '<span class="best-seller-badge new-frappe-badge">New 🔥</span>';return FEATURED_FRAPPE_ORDER.slice(1,4).includes(p.name)?'<span class="best-seller-badge">Best Seller</span>':'';}
const KBR_TALL_DRINK_CATEGORIES=new Set(["Frappe & Smoothies","Coffee Series","Matcha Series","Milk Tea Series","Soda","Fruit Soda","Floats","Specials"]);
function renderMenu(){
 $('menuGrid').classList.toggle("kbr-drink-grid",KBR_TALL_DRINK_CATEGORIES.has(category));
 if(category==='Promos'){
  $('categoryTitle').textContent='🎉 Promos';
  $('emptyState').classList.add('hidden');
  const grid=$('menuGrid'),ids=FRUITY_PROMO_IDS.filter(promoOpen);
  grid.innerHTML=onlinePromoRecords===null?'<div class="empty-state" style="grid-column:1/-1">Checking current promotions…</div>':ids.length?KBRFruityPromo.tiles({menu:()=>menu,onAdd:addFruityPromoOnline,enabledIds:ids}):christmasVisible()?'':'<div class="empty-state" style="grid-column:1/-1">No promotions available right now.</div>';
  KBRSeasonalPromos.mount(grid,{menu:()=>menu,visible:christmasVisible(),orderingEnabled:()=>promoOpen(CHRISTMAS_PROMO_ID),onAdd:addChristmasPromoOnline});
  KBRFruityPromo.bind(grid);return;
 }
 const indexed=menu.map((item,index)=>({item,index}));
  const filtered=indexed
    .filter(({item})=>item.category===category)
    .sort((a,b)=>{
      if(category==='Frappe & Smoothies'){
        const rank=frappeDisplayRank(a.item)-frappeDisplayRank(b.item);if(rank)return rank;
        const aMax=Math.max(...itemVariants(a.item).map(x=>x.price),0);
        const bMax=Math.max(...itemVariants(b.item).map(x=>x.price),0);
        if(bMax!==aMax)return bMax-aMax;
        return b.index-a.index;
      }
      return a.index-b.index;
    })
    .map(x=>x.item);

  $('categoryTitle').textContent=categoryLabel(category);
  $('emptyState').classList.toggle('hidden',filtered.length>0);

  $('menuGrid').innerHTML=filtered.map(item=>`
    <article class="menu-card ${itemVariants(item).length?'':'menu-unavailable'}${KBR_TALL_DRINK_CATEGORIES.has(item.category)&&!item.food?' kbr-drink-card':''}" aria-disabled="${!itemVariants(item).length}" data-product="${attr(item.productId||item.name)}"
             tabindex="0" role="button" aria-label="Choose ${attr(item.name||'item')}">
      <div class="kbr-product-photo"><img src="${attr(resolveImage(item))}" alt="${attr(item.name)}" loading="lazy"
           onerror="this.style.visibility='hidden'">${frappeBadge(item)}${itemVariants(item).length?'':'<span class="kbr-unavailable-ribbon">NOT AVAILABLE</span>'}</div>
      <div class="menu-card-body">
        <h3>${esc(item.name||'')}</h3>${saltedChoice(item)?'<small style="display:block;font-style:italic;font-size:12px">With Salted Version</small>':''}
      </div>
    </article>
  `).join('');

  $('menuGrid').querySelectorAll('[data-product]').forEach(card=>{
    card.addEventListener('click',()=>openItem(card.dataset.product));
    card.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){
        event.preventDefault();
        openItem(card.dataset.product);
      }
    });
  });
}

function isFriesProduct(item){
  return String(item?.name||'').trim().toLowerCase()==='fries';
}

function refreshFriesFlavors(){const inputs=[...document.querySelectorAll('input[name="friesFlavor"]')];for(const input of inputs){input.disabled=(selected?.flavorUnavailable||[]).includes(input.value);input.closest('label')?.classList.toggle('hidden',input.disabled);if(input.disabled)input.checked=false;}if(!inputs.some(i=>i.checked&&!i.disabled)){const first=inputs.find(i=>!i.disabled);if(first)first.checked=true;}}
function selectedFriesFlavor(){
  return document.querySelector('input[name="friesFlavor"]:checked')?.value||'Plain';
}

let selectedCaramelVersion='';
let selectedCustomerAddons={};
function foamPlaceholderEligible(p,size){return !!p&&!p.food&&!p.paidByPoints&&!p.promoId&&!p.promoGroup&&!p.rewardPointsCost&&['Coffee Series','Matcha Series','Milk Tea Series','Frappe & Smoothies','Specials'].includes(p.category)&&! /\bhot\b/i.test(String(p.name||'')+' '+String(size||''))&&/^(12|16|22)\s*oz\b/i.test(String(size||''));}
function customerAddon(p){if(p?.food)return null;if(p?.category==='Coffee Series')return {key:'espressoShot',name:'Extra Shot',price:40};if(['Milk Tea Series','Matcha Series'].includes(p?.category))return {key:'pearl',name:'Extra Pearls',price:20};return null;}
function customerAddonFee(a,p){const opt=customerAddon(p);return opt&&a?.[opt.key]?opt.price:0;}
function customerAddonLabel(a){return a?.pearl?'Extra Pearls':a?.espressoShot?'Extra Shot':'';}
function saltedChoice(p){return /^(Caramel Macchiato|Caramel Latte)$/i.test(p?.name||'');}
function diabeticFee(size,sweet,p){if(p?.food||/ice cream|snack/i.test(p?.category||'')||!/^diabet/i.test(sweet||''))return 0;return /^22\s*oz/i.test(size||'')?11:/^(12|16)\s*oz/i.test(size||'')?6:0;}
function showSaltedVersion(p,key){const d=document.createElement('dialog');d.style.cssText='width:min(92vw,460px);border:0;border-radius:18px;padding:24px;color:#35271e';const h=document.createElement('h2');h.textContent='Choose your '+p.name;d.append(h);for(const kind of ['Salted','Regular']){const b=document.createElement('button');b.type='button';b.className='primary-button';b.style.cssText='display:block;width:100%;margin:10px 0';b.textContent=kind+' '+p.name;b.onclick=()=>{d.close();openItem(key,kind)};d.append(b)}const c=document.createElement('button');c.type='button';c.textContent='×';c.setAttribute('aria-label','Close');c.style.cssText='position:absolute;top:7px;right:12px;background:transparent;border:0;font-size:28px;cursor:pointer;color:#69432a;line-height:1';c.onclick=()=>d.close();d.append(c);d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();}
function refreshSweetnessPrices(){if(!selected)return;const size=document.querySelector('#sizeOptions input[name="itemSize"]:checked')?.value;document.querySelectorAll('.sweetness-option').forEach(btn=>{if(/^diabet/i.test(btn.dataset.sweetness||'')){btn.textContent='Diabetic (+'+money(diabeticFee(size,btn.dataset.sweetness,selected))+')';}});document.querySelectorAll('#sizeOptions [data-base-price]').forEach(el=>{el.textContent=money(Number(el.dataset.basePrice)+diabeticFee(el.dataset.size,selectedSweetness,selected));});}
function openItem(key,version=''){
  selected=menu.find(x=>(x.productId||x.name)===key);
  if(!selected)return;
  if(!itemVariants(selected).length){selected=null;toast('Not Available');return;}
  if(saltedChoice(selected)&&!version){showSaltedVersion(selected,key);return;}
  selectedCaramelVersion=version;selectedCustomerAddons={};

  $('itemImage').src=resolveImage(selected);
  $('itemImage').alt=selected.name||'';
  $('itemCategory').textContent=selected.category||'';
  $('itemName').textContent=version?version+' '+selected.name:selected.name||'';
  $('qtyInput').value=1;
  $('flavorInput').value='';
  selectedSweetness='Normal Sugar';
  document.querySelectorAll('.sweetness-option').forEach(btn=>{
    btn.classList.toggle('active',btn.dataset.sweetness==='Normal Sugar');
  });

  const hasPremium=Array.isArray(selected.premium)&&selected.premium.length>0&&Array.isArray(selected.premiumSizes)&&selected.premiumSizes.length>0;
  selectedType='standard';

  $('typeOptions').classList.toggle('hidden',!hasPremium);
  $('typeOptions').innerHTML=hasPremium?`
    <label class="option-choice">
      <span><input type="radio" name="itemType" value="standard" checked> Standard</span>
    </label>
    <label class="option-choice">
      <span><input type="radio" name="itemType" value="premium"> Premium</span>
    </label>
  `:'';

  $('typeOptions').querySelectorAll('input[name="itemType"]').forEach(input=>{
    input.addEventListener('change',()=>{
      selectedType=input.value;
      renderSizeOptions();
    });
  });

  const cat=String(selected.category||'').toLowerCase();
  const isDrink=!selected.food && !cat.includes('snack') && !cat.includes('ice cream');
  $('sweetnessField').classList.toggle('hidden',!isDrink);

  const hasFlavor=cat.includes('ice cream');
  const fries=isFriesProduct(selected);
  $('flavorField').classList.toggle('hidden',!hasFlavor);
  $('friesFlavorField')?.classList.toggle('hidden',!fries);

  if(fries)refreshFriesFlavors();

  renderSizeOptions();
  $('itemDialog').showModal();
}

function isSiomaiOrderProduct(p){return String(p?.name||'').trim().toLowerCase()==='siomai';}
function renderSiomaiQuick(variants){
 const host=$('sizeOptions');
 const variant=variants.length===1&&variants[0];
 if(!isSiomaiOrderProduct(selected)||!variant||!/^1\s*pc$/i.test(variant.size))return;
 const cents=Math.round(variant.price*100);
 if(!Number.isFinite(cents)||cents<=0)return;
 const panel=document.createElement('div');
 panel.innerHTML='<strong>Order by peso or pieces</strong><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:8px 0">'+[100,75,50,30,25,20].map(amount=>{const qty=amount*100/cents;return '<button type="button" style="background:#187943;color:white;border:0;border-radius:10px;padding:8px 3px;font-weight:800;font-size:14px;line-height:1.25;min-width:0" '+(!Number.isInteger(qty)||qty<1||qty>20?'disabled':'data-siomai-qty="'+qty+'"')+'>'+money(amount)+'<br><small style="font-size:11px">'+(Number.isInteger(qty)&&qty<=20?qty+' pcs':'Unavailable')+'</small></button>';}).join('')+'</div><small>Or enter the number of pieces below.</small>';
 host.append(panel);
 panel.querySelectorAll('[data-siomai-qty]').forEach(btn=>btn.addEventListener('click',()=>{$('qtyInput').value=btn.dataset.siomaiQty;}));
}
function renderSizeOptions(){
  if(!selected)return;
  const variants=itemVariants(selected).filter(v=>v.type===selectedType);
  const hasAny=itemVariants(selected).length>0;
  $('sizeOptions').innerHTML=variants.length?variants.map((variant,i)=>`
    <label class="option-choice">
      <span><input type="radio" name="itemSize" value="${attr(variant.size)}" ${i===0?'checked':''}> ${esc(variant.size)}</span>
      <strong data-base-price="${variant.price}" data-size="${attr(variant.size)}">${money(variant.price+diabeticFee(variant.size,selectedSweetness,selected))}</strong>
    </label>
  `).join(''):'<p class="empty-state">This size or variant is currently unavailable.</p>';
  const addButton=$('addToCartButton')||document.querySelector('#itemDialog button[type="submit"]');
  if(addButton)addButton.disabled=!variants.length||!hasAny;
  const host=$('sizeOptions'),addon=customerAddon(selected),showFoam=variants.some(v=>foamPlaceholderEligible(selected,v.size));host.style.gridTemplateColumns='';host.style.display='';host.classList.remove('kbr-foam-size-row');host.style.removeProperty('--kbr-foam-columns');
  if(addon&&variants.length){host.style.display='grid';if(!showFoam)host.style.gridTemplateColumns='repeat(3,minmax(0,1fr))';host.querySelectorAll('.option-choice').forEach(el=>{el.style.cssText='min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:13px;padding:8px 3px';});const b=document.createElement('button');b.type='button';b.className='option-choice';b.style.cssText='min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:13px;padding:8px 3px';const paint=()=>{const active=!!selectedCustomerAddons[addon.key];b.setAttribute('aria-pressed',String(active));b.style.background=active?'#dcf1e1':'#fff';b.style.borderColor=active?'#46995c':'';b.innerHTML='<strong>'+addon.name+'</strong><span>+'+money(addon.price)+'</span>';};b.onclick=()=>{selectedCustomerAddons=selectedCustomerAddons[addon.key]?{}:{[addon.key]:1};paint();};paint();host.append(b);}
  // Display-only preview: no event listener, price, or cart add-on key.
  if(showFoam){host.classList.add('kbr-foam-size-row');host.style.setProperty('--kbr-foam-columns',String(Math.min(4,variants.length+1+(addon?1:0))));const foam=document.createElement('button');foam.type='button';foam.className='option-choice kbr-foam-preview';foam.disabled=true;foam.setAttribute('aria-disabled','true');foam.innerHTML='<span class="kbr-foam-new">NEW</span><strong class="kbr-foam-name">Cream Cheese Foam</strong><small class="kbr-foam-soon">Coming soon</small>';host.insertBefore(foam,addon?host.lastElementChild:null);}
  renderSiomaiQuick(variants);
  $('sizeOptions').querySelectorAll('input[name="itemSize"]').forEach(el=>el.addEventListener('change',refreshSweetnessPrices));
  refreshSweetnessPrices();
}


function animateToCart(){
  const source=$('itemImage');
  const cartButton=$('cartButton');
  if(!source||!cartButton||!source.src)return;

  const srcRect=source.getBoundingClientRect();
  const cartRect=cartButton.getBoundingClientRect();

  const clone=document.createElement('img');
  clone.src=source.src;
  clone.className='fly-to-cart';
  clone.style.left=`${srcRect.left}px`;
  clone.style.top=`${srcRect.top}px`;
  clone.style.width=`${srcRect.width}px`;
  clone.style.height=`${srcRect.height}px`;
  clone.style.opacity='1';
  document.body.appendChild(clone);

  const targetX=cartRect.left + cartRect.width/2 - srcRect.left - srcRect.width/2;
  const targetY=cartRect.top + cartRect.height/2 - srcRect.top - srcRect.height/2;

  requestAnimationFrame(()=>{
    requestAnimationFrame(()=>{
      clone.style.transform=`translate(${targetX}px,${targetY}px) scale(.18)`;
      clone.style.width=`${srcRect.width*.55}px`;
      clone.style.height=`${srcRect.height*.55}px`;
      clone.style.opacity='.15';
    });
  });

  setTimeout(()=>{
    clone.remove();
    cartButton.classList.remove('cart-bump');
    void cartButton.offsetWidth;
    cartButton.classList.add('cart-bump');
    setTimeout(()=>cartButton.classList.remove('cart-bump'),450);
  },720);
}

function addSelected(){
  if(!selected)return;
  const sizeEl=document.querySelector('#sizeOptions input[name="itemSize"]:checked');
  if(!sizeEl)return toast('Please choose a size.');

  const size=sizeEl.value;
  const allowed=itemVariants(selected).find(v=>v.type===selectedType&&v.size===size);
  if(!allowed)return toast('This size is no longer available. Please choose an available size.');
  const price=allowed.price+diabeticFee(size,selectedSweetness,selected)+customerAddonFee(selectedCustomerAddons,selected);
  const qty=Math.max(1,Math.min(20,Number($('qtyInput').value)||1));
  const sweetness=$('sweetnessField').classList.contains('hidden')?'':selectedSweetness;
  const flavor=saltedChoice(selected)?selectedCaramelVersion||'Regular':isFriesProduct(selected)
    ? selectedFriesFlavor()
    : ($('flavorField').classList.contains('hidden')?'':$('flavorInput').value.trim());

  const key=[selected.productId||selected.name,selectedType,size,sweetness,flavor,JSON.stringify(selectedCustomerAddons)].join('|');
  const existing=cart.find(x=>x.key===key);
  if(existing)existing.qty=Math.min(20,existing.qty+qty);
  else cart.push({
    key,
    productId:selected.productId||'',
    name:selected.name,
    category:selected.category,
    type:selectedType,
    size,
    sweetness,
    flavor,
    addons:structuredClone(selectedCustomerAddons),
    unitPrice:price,
    qty
  });

  saveCart();
  renderCart();
updateHeaderCartCount();
updateHeaderPoints();
  animateToCart();
  setTimeout(()=>$('itemDialog').close(),120);
  toast('Added to cart.');
}

function saveCart(){
  localStorage.setItem('kbr_online_cart_v2',JSON.stringify(cart));
}

function loadCart(){
  try{
    const value=JSON.parse(localStorage.getItem('kbr_online_cart_v2')||'[]');
    cart=Array.isArray(value)?value:[];
  }catch{cart=[]}
}


function groupedCartItemCount(){
  // The cart already groups identical configured items into one line.
  // Count those grouped lines rather than qty, so 20× Siomai = 1 cart item.
  return Array.isArray(cart)?cart.length:0;
}

function updateHeaderCartCount(){
  if($('cartCount'))$('cartCount').textContent=String(groupedCartItemCount());
}


function rewardCartPoints(){
  return cart.reduce((sum,item)=>
    sum + (item.paidByPoints ? Number(item.rewardPointsCost||0)*Number(item.qty||0) : 0)
  ,0);
}
function spendablePointsAfterRewardCart(){
  return Math.max(0,Number(customerProfile?.points||0)-rewardCartPoints());
}
function total(){
  return cart.reduce((sum,x)=>sum+x.unitPrice*x.qty,0);
}

function renderCart(){
  updateHeaderCartCount();
  $('cartCount').textContent=String(groupedCartItemCount());
  $('cartTotal').textContent=money(total());
  updateCheckoutTotals();
  $('checkoutButton').disabled=!cart.length;

  if(!cart.length){
    $('cartItems').innerHTML='<div class="empty-state">Your cart is empty.</div>';
    return;
  }

  $('cartItems').innerHTML=cart.map((item,i)=>`
    <div class="cart-line">
      <div>
        <h4>${esc(item.name)}</h4>${item.unavailableSize?'<p style="color:#ad3030;font-weight:800">This item or promotion is unavailable. Please remove it and choose another.</p>':''}
        <p>${isBundle(item)?esc((item.picks||[]).join(' + ')+(item.friesFlavor?' + Barkada Fries ('+item.friesFlavor+')':''))+' · ':''}${esc(item.type==='premium'?'Premium · ':'')}${esc(item.size)}${item.sweetness?` · ${esc(item.sweetness)}`:''}${item.flavor?` · ${esc(item.flavor)}`:''}${customerAddonLabel(item.addons)?' · '+customerAddonLabel(item.addons):''}</p>
        <p>${item.paidByPoints
          ? `${Number(item.rewardPointsCost||0).toLocaleString('en-PH')} pts · Paid by Points`
          : `${money(item.unitPrice)} each`}</p>
      </div>
      <div class="qty-inline">
        <button type="button" data-minus="${i}">−</button>
        <strong>${isBundle(item)?'Bundle':item.qty}</strong>
        ${isBundle(item)?'':`<button type="button" data-plus="${i}">+</button>`}
      </div>
    </div>
  `).join('');

  $('cartItems').querySelectorAll('[data-minus]').forEach(btn=>btn.addEventListener('click',()=>{
    const i=Number(btn.dataset.minus);
    if(isBundle(cart[i]))cart.splice(i,1);
    else {cart[i].qty--;if(cart[i].qty<=0)cart.splice(i,1);}
    saveCart();renderCart();
  }));

  $('cartItems').querySelectorAll('[data-plus]').forEach(btn=>btn.addEventListener('click',()=>{
    const i=Number(btn.dataset.plus);
    if(isBundle(cart[i])){toast('Add another full combo from Promos.');return;}
    cart[i].qty=Math.min(20,cart[i].qty+1);
    saveCart();renderCart();
  }));
}


function visibleCartOrders(){
 const signed=!!customerSession?.user;
 let orders=customerOrders;
 if(!signed)orders=savedGuestCustomerOrders();
 return (Array.isArray(orders)?orders:[]).filter(o=>{
  const status=String(o.status||'sent').toLowerCase();
  return isRecentCustomerOrder(o)&&status!=='cancelled'&&
    (activeCartTab==='paid'?status==='completed':status!=='completed');
 });
}
function renderCartOrderTabs(){
 for(const tab of document.querySelectorAll('[data-cart-tab]')){
  const on=tab.dataset.cartTab===activeCartTab;
  tab.classList.toggle('active',on);tab.setAttribute('aria-selected',String(on));
 }
 const cartVisible=activeCartTab==='cart';
 $('cartItems').classList.toggle('hidden',!cartVisible);
 $('cartCheckoutFooter').classList.toggle('hidden',!cartVisible);
 $('customerCartOrders').classList.toggle('hidden',cartVisible);
 if(cartVisible)return;
 const signed=!!customerSession?.user;
 $('cartOrdersNotice').textContent=!signed?'Orders sent from this device are shown here. Sign in to track payment status across devices.':
 activeCartTab==='sent'?'Submitted orders awaiting confirmation and payment.':'Orders confirmed completed and paid by the shop.';
 $('refreshCartOrders').classList.toggle('hidden',!signed);
 const orders=visibleCartOrders();
 $('cartOrdersList').innerHTML=orders.length?orders.map(order=>{
  const items=(Array.isArray(order.items)?order.items:[]).map(item=>
   '<div class="cart-order-line"><strong>'+Number(item.qty||1)+'× '+esc(item.name||'Item')+'</strong><span>'+
   [item.size,item.sweetness,item.flavor].filter(Boolean).map(esc).join(' · ')+'</span></div>').join('');
  const date=order.createdAt?new Date(order.createdAt):null;
  const stamp=date&&!Number.isNaN(date.getTime())?date.toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'}):'';
  return '<article class="cart-order-card"><div class="cart-order-heading"><strong>Online #'+esc(order.orderNumber||'')+
   '</strong><strong>'+money(order.total||0)+'</strong></div><p>'+
   esc(String(order.status||'sent').replace(/_/g,' '))+' · '+esc(order.serviceType||'pickup')+
   (stamp?' · '+esc(stamp):'')+'</p>'+items+'</article>';
 }).join(''):'<p class="empty-state">'+(activeCartTab==='paid'?'No paid orders yet.':'No sent orders awaiting payment.')+'</p>';
}
function stopCartOrdersTimer(){if(cartOrdersTimer!==null){clearInterval(cartOrdersTimer);cartOrdersTimer=null;}}
async function refreshCartOrders(force=false){
 if(document.hidden||!customerSession?.user)return;
 if(!force&&Date.now()-lastCartOrdersRefresh<20000)return;
 await loadCustomerProfile();
}
function startCartOrdersTimer(){
 stopCartOrdersTimer();
 if(activeCartTab!=='sent'||!customerSession?.user||document.hidden||!$('cartDrawer').classList.contains('open'))return;
 cartOrdersTimer=setInterval(()=>{
  if(document.hidden||activeCartTab!=='sent'||!$('cartDrawer').classList.contains('open')){stopCartOrdersTimer();return;}
  refreshCartOrders();
 },60000);
}
function selectCartTab(tab){
 if(!['cart','sent','paid'].includes(tab))return;
 activeCartTab=tab;renderCartOrderTabs();startCartOrdersTimer();
 if(tab!=='cart')refreshCartOrders();
}

function openCart(){
  $('cartDrawer').classList.add('open');
  $('cartDrawer').setAttribute('aria-hidden','false');
  renderCartOrderTabs();startCartOrdersTimer();
  if(activeCartTab!=='cart')refreshCartOrders();
}
function closeCart(){
  $('cartDrawer').classList.remove('open');
  $('cartDrawer').setAttribute('aria-hidden','true');
  stopCartOrdersTimer();
}


async function loadDeliveryZones(){
  try{
    const zones=await rpc('kbr_delivery_zones_snapshot');
    deliveryZones=(Array.isArray(zones)?zones:[]).sort((a,b)=>{
      if(a.barangay==='Ungib')return -1;
      if(b.barangay==='Ungib')return 1;
      return String(a.barangay||'').localeCompare(String(b.barangay||''));
    });
    const select=$('deliveryBarangay');
    if(!select)return;

    select.innerHTML='<option value="">Select barangay</option>'+deliveryZones.map(zone=>{
      const label=zone.available
        ? `${zone.barangay} — ${Number(zone.fee||0)===0?'FREE':money(zone.fee)}`
        : `${zone.barangay} — No delivery`;
      return `<option value="${attr(zone.barangay)}" ${zone.available?'':'disabled'}>${esc(label)}</option>`;
    }).join('');
  }catch(error){
    console.warn('Could not load delivery zones',error);
  }
}

function updateDeliveryFee(){
  const service=document.querySelector('input[name="serviceType"]:checked')?.value||'pickup';
  if(service!=='delivery'){
    selectedDeliveryFee=0;
    $('deliveryFeePreview')?.classList.add('hidden');
    $('deliveryFeeRow')?.classList.add('hidden');
    if($('deliveryFeeAmount'))$('deliveryFeeAmount').textContent=money(0);
    updateCheckoutTotals();
    return;
  }
  const barangay=$('deliveryBarangay')?.value||'';
  const zone=deliveryZones.find(x=>x.barangay===barangay);
  selectedDeliveryFee=zone&&zone.available?Number(zone.fee||0):0;

  const preview=$('deliveryFeePreview');
  const row=$('deliveryFeeRow');

  if(!barangay||!zone){
    preview.classList.add('hidden');
    row.classList.add('hidden');
    selectedDeliveryFee=0;
  }else if(!zone.available){
    preview.textContent='Delivery is not available to this barangay.';
    preview.classList.remove('hidden');
    preview.classList.add('no-delivery');
    row.classList.add('hidden');
    selectedDeliveryFee=0;
  }else{
    preview.classList.remove('no-delivery');
    preview.textContent=selectedDeliveryFee===0
      ? `${zone.barangay}: FREE delivery`
      : `${zone.barangay}: Delivery fee ${money(selectedDeliveryFee)}`;
    preview.classList.remove('hidden');
    row.classList.remove('hidden');
  }

  $('deliveryFeeAmount').textContent=money(selectedDeliveryFee);
  updateCheckoutTotals();
}


function eligibleDrinkSubtotal(){
  return cart.reduce((sum,line)=>{
    const product=menu.find(item=>
      (line.productId&&item.productId===line.productId) ||
      (String(item.name||'').toLowerCase()===String(line.name||'').toLowerCase() &&
       String(item.category||'').toLowerCase()===String(line.category||'').toLowerCase())
    );
    const food=product?.food===true;
    const iceCream=String(line.category||'').toLowerCase().includes('ice cream');
    return sum+((food||iceCream)?0:Number(line.unitPrice||0)*Number(line.qty||0));
  },0);
}
function maxRedeemBlocks(){return 0;} // Rewards are free drinks only.
function clampRedeemPoints(){
  const max=maxRedeemBlocks()*1000;
  selectedRedeemPoints=Math.max(0,Math.min(max,Math.floor(selectedRedeemPoints/1000)*1000));
}
function pointsDiscount(){return Math.floor(selectedRedeemPoints/1000)*50}
function updatePointsPaymentUI(){
  const signed=!!customerSession?.user;
  const balance=Number(customerProfile?.points||0);
  const box=$('pointsPaymentBox');
  if(!box)return;
  box.classList.toggle('hidden',!signed||balance<1000||maxRedeemBlocks()<1);
  if($('pointsPaymentBalance')){
    const reserved=rewardCartPoints();
    $('pointsPaymentBalance').textContent=reserved>0
      ? `${balance.toLocaleString('en-PH')} points · ${reserved.toLocaleString('en-PH')} reserved for reward drinks`
      : `${balance.toLocaleString('en-PH')} points available`;
  }
  clampRedeemPoints();
  const discount=pointsDiscount();
  if($('pointsRedeemValue'))$('pointsRedeemValue').textContent=`₱${discount} off`;
  if($('pointsRedeemLabel'))$('pointsRedeemLabel').textContent=`${selectedRedeemPoints.toLocaleString('en-PH')} points`;
  if($('pointsMinusButton'))$('pointsMinusButton').disabled=selectedRedeemPoints<=0;
  if($('pointsPlusButton'))$('pointsPlusButton').disabled=selectedRedeemPoints>=maxRedeemBlocks()*1000;
}
function updateCheckoutTotals(){
  clampRedeemPoints();
  const subtotal=total();
  const service=document.querySelector('input[name="serviceType"]:checked')?.value||'pickup';
  const fee=service==='delivery'?selectedDeliveryFee:0;
  if(service!=='delivery'){
    selectedDeliveryFee=0;
    $('deliveryFeeRow')?.classList.add('hidden');
    $('deliveryFeePreview')?.classList.add('hidden');
    if($('deliveryFeeAmount'))$('deliveryFeeAmount').textContent=money(0);
  }
  const discount=pointsDiscount();
  const finalTotal=Math.max(0,subtotal+fee-discount);

  if($('checkoutSubtotal'))$('checkoutSubtotal').textContent=money(subtotal);
  if($('checkoutTotal'))$('checkoutTotal').textContent=money(finalTotal);
  if($('checkoutPointsDiscount'))$('checkoutPointsDiscount').textContent=`−${money(discount)}`;
  $('pointsDiscountRow')?.classList.toggle('hidden',discount<=0);
  updatePointsPaymentUI();

  const cashBtn=$('cashPaymentButton');
  if(cashBtn){
    cashBtn.disabled=finalTotal>300;
    cashBtn.title=finalTotal>300?'Orders above ₱300 require digital payment.':'';
  }

  let note=document.getElementById('paymentLimitNote');
  if(finalTotal>300){
    if(!note){
      note=document.createElement('div');
      note.id='paymentLimitNote';
      note.className='payment-limit-note';
      document.querySelector('.payment-buttons')?.insertAdjacentElement('afterend',note);
    }
    note.textContent='Orders above ₱300 require an enabled digital payment method.';
    if(paymentOption(selectedPayment)?.type==='cash')setPayment(digitalPaymentFallback());
  }else if(note){
    note.remove();
  }
}


function renderClosedHours(){
 const host=$('closedLiveHours')||document.querySelector('.closed-hours-below-button');
 const cfg=shopRules?.settings;
 if(!host)return;
 host.replaceChildren();
 if(!cfg){host.textContent='Current hours are unavailable. Please refresh.';return;}
 const dayNames=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
 const minutes=v=>{const a=String(v||'').split(':').map(Number);return a.length===2&&Number.isFinite(a[0])&&Number.isFinite(a[1])?a[0]*60+a[1]:NaN;};
 const fmt=m=>{const h=Math.floor(m/60);return (h%12||12)+':'+String(m%60).padStart(2,'0')+(h>=12?' PM':' AM');};
 const serviceHours=(d,service,day)=>{
   if(d.closed)return 'Closed';
   if(!cfg.online_enabled||!cfg[service+'_enabled'])return 'Unavailable';
   const offset=cfg.advance_enabled?(service==='pickup'?cfg.pickup_start_offset_minutes:(day>=6?cfg.weekend_delivery_start_offset_minutes:cfg.delivery_start_offset_minutes)):0;
   const cutoff=cfg.advance_enabled?Number(cfg[service+'_cutoff_minutes']):0;
   const start=minutes(d.open)+Number(offset),end=minutes(d.close)-cutoff;
   return Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&start<=end&&end<1440?fmt(start)+' – '+fmt(end):'Unavailable';
 };
 const today=manilaPseudoDate(),todayKey=localDateString(today);
 const special=(cfg.special_dates||[]).slice().sort((a,b)=>a.date.localeCompare(b.date));
 const todaySpecial=special.find(d=>d.date===todayKey);
 const table=document.createElement('table');table.className='closed-hours-table';
 const caption=document.createElement('caption');caption.textContent=todaySpecial?'Special opening hours':'Regular opening hours';table.append(caption);
 const head=document.createElement('thead'),header=document.createElement('tr');
 for(const title of [todaySpecial?'Date':'Day','Pickup','Delivery']){const th=document.createElement('th');th.scope='col';th.textContent=title;header.append(th);}
 head.append(header);table.append(head);
 const body=document.createElement('tbody');table.append(body);
 const row=(label,pickup,delivery)=>{
   const tr=document.createElement('tr'),th=document.createElement('th');th.scope='row';th.textContent=label;tr.append(th);
   for(const value of [pickup,delivery]){const td=document.createElement('td');td.textContent=value;tr.append(td);}
   body.append(tr);
 };
 if(todaySpecial){
   // Today's special date and consecutive special dates replace the ordinary schedule.
   let date=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()));
   for(let i=0;i<60;i++,date.setUTCDate(date.getUTCDate()+1)){
     const d=special.find(x=>x.date===localDateString(date));if(!d)break;
     const day=(date.getUTCDay()+6)%7+1;
     const label=['Jan','Feb','Mar','Apr','May','June','July','Aug','Sept','Oct','Nov','Dec'][date.getUTCMonth()]+' '+date.getUTCDate();
     row(label,serviceHours(d,'pickup',day),serviceHours(d,'delivery',day));
   }
 }else{
   const schedule=(cfg.schedule||[]).slice().sort((a,b)=>a.day-b.day);
   let group=null;
   const flush=()=>{if(group)row(dayNames[group.start-1]+(group.end!==group.start?'–'+dayNames[group.end-1]:''),group.pickup,group.delivery);};
   for(const d of schedule){
     const day=Number(d.day),pickup=serviceHours(d,'pickup',day),delivery=serviceHours(d,'delivery',day);
     if(group&&group.pickup===pickup&&group.delivery===delivery&&group.end+1===day)group.end=day;
     else{flush();group={start:day,end:day,pickup,delivery};}
   }
   flush();
 }
 host.append(table);
}

function refreshServiceAvailability(){
  const settings=shopRules?.settings;
  if(!settings)return;
  const available={
    pickup:shopRules.serviceEnabled('pickup'),
    delivery:shopRules.serviceEnabled('delivery')
  };
  const notice=$('serviceAvailabilityNotice');
  if(notice){
    const messages=[];
    if(!available.delivery)messages.push('Delivery is currently unavailable.');
    if(!available.pickup)messages.push('Pickup is currently unavailable.');
    if(!available.delivery&&available.pickup)messages.push('You can still order for pickup!');
    notice.textContent=messages.join(' ');
    notice.style.display=messages.length?'block':'none';
  }
  for(const service of ['pickup','delivery']){
    const radio=document.querySelector('input[name="serviceType"][value="'+service+'"]');
    if(radio){
      radio.disabled=!available[service];
      radio.closest('label')?.classList.toggle('service-locked-off',!available[service]);
    }
    const button=$(service==='pickup'?'closedPickupButton':'closedDeliveryButton');
    if(button){button.disabled=!available[service];button.title=available[service]?'':service+' is currently unavailable';}
  }
  const chosen=document.querySelector('input[name="serviceType"]:checked');
  if(chosen&&!available[chosen.value]){
    const alternative=document.querySelector('input[name="serviceType"][value="'+(available.pickup?'pickup':'delivery')+'"]');
    if(alternative&&available[alternative.value]&&!lockedServiceType){alternative.checked=true;updateServiceFields();}
  }
}
function applyServiceLock(){
  const radios=[...document.querySelectorAll('input[name="serviceType"]')];
  radios.forEach(radio=>{
    const label=radio.closest('label');
    const locked=!!lockedServiceType;
    const isSelected=!locked||radio.value===lockedServiceType;

    const unavailable=!!shopRules?.settings&&!shopRules.serviceEnabled(radio.value);
    radio.disabled=(locked&&!isSelected)||unavailable;
    label?.classList.toggle('service-locked-off',(locked&&!isSelected)||unavailable);
    label?.classList.toggle('service-locked-on',locked&&isSelected);

    if(locked&&isSelected)radio.checked=true;
  });
}

function updateServiceFields(){
  applyServiceLock();
  const service=document.querySelector('input[name="serviceType"]:checked')?.value||lockedServiceType||'pickup';
  const delivery=service==='delivery';
  $('deliveryAddressField').classList.toggle('hidden',!delivery);
  $('deliveryEta').classList.toggle('hidden',!delivery);

  if(delivery){
    $('notesLabel').textContent='Delivery notes (optional)';
    $('orderNotes').placeholder='Landmark, gate color, special instructions, etc.';
    const barangayField=$('deliveryBarangay');
    if(barangayField&&!barangayField.value&&customerProfile?.barangay&&deliveryZones.some(z=>z.available&&z.barangay===customerProfile.barangay)){
      barangayField.value=customerProfile.barangay;
    }
    if(!$('deliveryAddress').value.trim()&&customerProfile?.address)$('deliveryAddress').value=customerProfile.address;
    updateDeliveryFee();
  }else{
    $('notesLabel').textContent=currentShopOpen
      ? 'Pickup notes (optional) — include your pickup time'
      : 'Pickup notes (optional)';
    $('orderNotes').placeholder=currentShopOpen
      ? 'Example: Pick up around 3:00 PM. Add special instructions here.'
      : 'Special instructions, etc.';
    $('deliveryAddress').value='';
    if($('deliveryBarangay'))$('deliveryBarangay').value='';
    selectedDeliveryFee=0;
    $('deliveryFeePreview')?.classList.add('hidden');
    $('deliveryFeeRow')?.classList.add('hidden');
  }

  updateTimingFields();
  updateCheckoutTotals();
  setPayment(selectedPayment);
}

function setPayment(method){
  const finalTotal=Math.max(0,total()+((document.querySelector('input[name="serviceType"]:checked')?.value||'pickup')==='delivery'?selectedDeliveryFee:0)-pointsDiscount());
  const requested=paymentOption(method)||paymentOption('cash')||paymentMethods[0];
  if(!requested)return;
  if(requested.type==='cash'&&finalTotal>300){
    selectedPayment=digitalPaymentFallback();
    toast('Orders above ₱300 require digital payment.');
  }else selectedPayment=requested.code;
  const chosen=paymentOption(selectedPayment)||requested;
  document.querySelectorAll('.payment-choice').forEach(btn=>{
    btn.classList.toggle('active',btn.dataset.payment==='mobile'?chosen.type==='digital':btn.dataset.payment===selectedPayment);
    btn.disabled=btn.dataset.payment==='cash'&&finalTotal>300;
  });
  const options=$('mobilePaymentOptions');
  if(options){
   options.classList.toggle('hidden',chosen.type!=='digital');
   options.querySelectorAll('[data-method]').forEach(b=>b.classList.toggle('active',b.dataset.method===selectedPayment));
  }
  const cashField=$('cashAmountField'),digital=$('gcashDetails');
  const service=document.querySelector('input[name="serviceType"]:checked')?.value||lockedServiceType||'pickup';
  cashField?.classList.toggle('hidden',!(chosen.type==='cash'&&service==='delivery'));
  digital?.classList.toggle('hidden',chosen.type!=='digital');
  const number=$('gcashNumber');
  if(number)number.textContent=chosen.accountNumber||'Ask the shop for payment details';
  const title=digital?.querySelector('.gcash-number-label');
  if(title)title.textContent='Pay with '+chosen.label;
  const instructions=digital?.querySelector('p');
  if(instructions)instructions.textContent=chosen.instructions||'Please contact Kape Bar-Rio to confirm payment instructions.';
  let qr=$('mobilePaymentQR');
  if(!qr&&digital){qr=document.createElement('img');qr.id='mobilePaymentQR';qr.alt='Scan selected mobile payment QR';qr.className='mobile-payment-qr';digital.insertBefore(qr,digital.querySelector('.gcash-number-label'));}
  if(qr){
    const valid=typeof chosen.qrUrl==='string'&&chosen.qrUrl.startsWith(SUPABASE_URL+'/storage/v1/object/public/kbr-payment-qrs/');
    qr.hidden=!valid;
    if(valid)qr.src=chosen.qrUrl;
    else qr.removeAttribute('src');
  }
}


function getManilaNow(){
  const parts=new Intl.DateTimeFormat('en-CA',{
    timeZone:'Asia/Manila',
    year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',second:'2-digit',
    hour12:false
  }).formatToParts(new Date()).reduce((acc,p)=>{
    acc[p.type]=p.value;
    return acc;
  },{});
  return {
    year:Number(parts.year),month:Number(parts.month),day:Number(parts.day),
    hour:Number(parts.hour),minute:Number(parts.minute),second:Number(parts.second)
  };
}

function manilaPseudoDate(parts=getManilaNow()){
  return new Date(Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second||0));
}

function formatDateTimeLocal(date){
  const pad=n=>String(n).padStart(2,'0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth()+1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function openingHourFor(date){
  const day=date.getUTCDay();
  return (day===0||day===6)?15:11;
}

function earliestHourMinute(date,service){
 const window=shopRules?.timeWindow(date,service);
 if(!window)return {hour:24,minute:0};
 return {hour:Math.floor(window.earliest/60),minute:window.earliest%60};
}
function latestHourMinute(service,date=manilaPseudoDate()){
 const window=shopRules?.timeWindow(date,service);
 if(!window)return {hour:0,minute:0};
 return {hour:Math.floor(window.latest/60),minute:window.latest%60};
}

function defaultScheduledTime(){
  const service=document.querySelector('input[name="serviceType"]:checked')?.value||'pickup';
  const now=manilaPseudoDate();
  let candidate=new Date(now.getTime()+30*60000);
  candidate.setUTCSeconds(0,0);

  let rounded=Math.ceil(candidate.getUTCMinutes()/15)*15;
  if(rounded>=60){
    candidate.setUTCHours(candidate.getUTCHours()+1);
    rounded=0;
  }
  candidate.setUTCMinutes(rounded,0,0);

  for(let i=0;i<8;i++){
    const earliest=earliestHourMinute(candidate,service);
    const latest=latestHourMinute(service,candidate);

    const opening=new Date(candidate);
    opening.setUTCHours(earliest.hour,earliest.minute,0,0);

    const closing=new Date(candidate);
    closing.setUTCHours(latest.hour,latest.minute,0,0);

    if(candidate<opening)candidate=opening;
    if(candidate<=closing)return formatDateTimeLocal(candidate);

    candidate=new Date(candidate);
    candidate.setUTCDate(candidate.getUTCDate()+1);
    const nextEarliest=earliestHourMinute(candidate,service);
    candidate.setUTCHours(nextEarliest.hour,nextEarliest.minute,0,0);
  }
  return '';
}

function scheduledValueIsValid(value,service){
  if(!value)return {ok:false,message:'Please choose a date and time.'};

  const m=value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if(!m)return {ok:false,message:'Please choose a valid date and time.'};

  const selected=new Date(Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5]));
  const now=manilaPseudoDate();

  if(selected.getTime()<now.getTime()+Number(shopRules?.settings?.advance_notice_minutes??30)*60000){
    return {ok:false,message:'Please choose a time at least '+Number(shopRules?.settings?.advance_notice_minutes??30)+' minutes from now.'};
  }
  if(selected.getTime()>now.getTime()+Number(shopRules?.settings?.advance_days||7)*24*60*60000){
    return {ok:false,message:'You can schedule up to '+Number(shopRules?.settings?.advance_days||7)+' days ahead.'};
  }

  const policy=shopRules?.validateScheduled(selected,service);
  if(!policy?.ok)return {ok:false,message:policy?.message||'No available order times.'};
  return {ok:true,iso:`${value}:00+08:00`};
}

function updateTimingFields(){
  const input=$('scheduledTime');
  const section=$('orderTimingSection');
  if(!input)return;

  // Open shop: orders are immediate. No scheduled-time field.
  if(currentShopOpen){
    section?.classList.add('hidden');
    input.value='';
    input.removeAttribute('min');
    input.removeAttribute('max');
    return;
  }

  // Closed shop preorder: the time was chosen before entering the menu.
  section?.classList.remove('hidden');

  const minDate=manilaPseudoDate();
  input.min=formatDateTimeLocal(minDate);

  const maxDate=manilaPseudoDate();
  maxDate.setUTCDate(maxDate.getUTCDate()+Number(shopRules?.settings?.advance_days||7));
  input.max=formatDateTimeLocal(maxDate);

  const service=document.querySelector('input[name="serviceType"]:checked')?.value||'pickup';
  if($('scheduledTimeHelp')){
    $('scheduledTimeHelp').textContent=service==='delivery'
      ? 'Scheduled delivery time selected from Order for Later.'
      : 'Scheduled pickup time selected from Order for Later.';
  }
}

function deliveryCutoffPassed(){
  const now=getManilaNow();
  const win=shopRules?.timeWindow(manilaPseudoDate(),'delivery');
  return !win||now.hour*60+now.minute>=win.latest;
}


function localDateString(date){
  const pad=n=>String(n).padStart(2,'0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth()+1)}-${pad(date.getUTCDate())}`;
}

function closedPreorderShow(step){
  $('closedPreorderIntro')?.classList.toggle('hidden',step!=='intro');
  $('closedPreorderServiceStep')?.classList.toggle('hidden',step!=='service');
  $('closedPreorderTimeStep')?.classList.toggle('hidden',step!=='time');
}

function configureClosedPreorderDate(){
  const input=$('closedPreorderDate');
  if(!input)return;

  const now=manilaPseudoDate();
  const max=new Date(now);
  max.setUTCDate(max.getUTCDate()+Number(shopRules?.settings?.advance_days||7));

  input.min=localDateString(now);
  input.max=localDateString(max);

  if(!input.value)input.value=localDateString(now);
  populateClosedPreorderTimes();

  if(!$('closedPreorderTime').value){
    const tomorrow=new Date(now);
    tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
    input.value=localDateString(tomorrow);
    populateClosedPreorderTimes();
  }
}

function populateClosedPreorderTimes(){
  const dateInput=$('closedPreorderDate');
  const select=$('closedPreorderTime');
  if(!dateInput||!select||!dateInput.value)return;

  const m=dateInput.value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)return;

  const date=new Date(Date.UTC(+m[1],+m[2]-1,+m[3],0,0));
  const win=shopRules?.timeWindow(date,closedPreorderService);
  const now=manilaPseudoDate();
  const earliestAllowed=now.getTime()+Number(shopRules?.settings?.advance_notice_minutes??30)*60000;
  const latestAllowed=now.getTime()+Number(shopRules?.settings?.advance_days||7)*86400000;

  const options=[];
  for(let mins=win?.earliest??1; win&&mins<=win.latest; mins+=15){
    const hour=Math.floor(mins/60);
    const minute=mins%60;
    const slot=new Date(date);
    slot.setUTCHours(hour,minute,0,0);

    if(slot.getTime()<earliestAllowed||slot.getTime()>latestAllowed)continue;

    const h12=hour%12||12;
    const ampm=hour<12?'AM':'PM';
    const label=`${h12}:${String(minute).padStart(2,'0')} ${ampm}`;
    options.push(`<option value="${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}">${label}</option>`);
  }

  select.innerHTML=options.length
    ? options.join('')
    : '<option value="">No remaining times for this date</option>';

  if($('closedPreorderContinue'))$('closedPreorderContinue').disabled=!options.length;
  const fmt=mins=>{const h=Math.floor(mins/60);return (h%12||12)+':'+String(mins%60).padStart(2,'0')+(h>=12?' PM':' AM')};
  $('closedPreorderTimeHelp').textContent=win?
    'Available '+closedPreorderService+' times: '+fmt(win.earliest)+'–'+fmt(win.latest):
    'No times available for this service on this date.';
}

function startClosedPreorderService(service){
  if(!shopRules?.serviceEnabled(service))return toast(service==='delivery'?'Delivery is currently unavailable. Please select Pickup.':'Pickup is currently unavailable.');
  closedPreorderService=service;
  $('closedPreorderTimeTitle').textContent=service==='delivery'
    ? 'Choose your delivery time'
    : 'Choose your pickup time';
  closedPreorderShow('time');
  configureClosedPreorderDate();
}

function finishClosedPreorder(){
  const date=$('closedPreorderDate')?.value||'';
  const time=$('closedPreorderTime')?.value||'';
  if(!date||!time)return toast('Please choose an available date and time.');

  const value=`${date}T${time}`;
  const check=scheduledValueIsValid(value,closedPreorderService);
  if(!check.ok)return toast(check.message);

  lockedServiceType=closedPreorderService;
  const serviceRadio=document.querySelector(`input[name="serviceType"][value="${lockedServiceType}"]`);
  if(serviceRadio)serviceRadio.checked=true;
  applyServiceLock();

  if($('scheduledTime'))$('scheduledTime').value=value;

  closedPreorderConfigured=true;
  $('closedPreorderGate')?.classList.add('hidden');
  updateServiceFields();
  updateTimingFields();
  window.scrollTo({top:0,behavior:'smooth'});
}

function savePendingGuestClaim(orderId,phone,claimToken){
  try{
    localStorage.setItem(GUEST_CLAIM_KEY,JSON.stringify({
      orderId,
      phone,
      claimToken:claimToken||null,
      savedAt:Date.now()
    }));
  }catch(_){}
}

function getPendingGuestClaim(){
  try{
    const raw=localStorage.getItem(GUEST_CLAIM_KEY);
    if(!raw)return null;
    const parsed=JSON.parse(raw);
    if(!parsed?.orderId||!parsed?.phone)return null;
    if(Date.now()-Number(parsed.savedAt||0)>24*60*60*1000){
      localStorage.removeItem(GUEST_CLAIM_KEY);
      return null;
    }
    return parsed;
  }catch(_){
    return null;
  }
}

async function tryClaimPendingGuestOrder(){
  if(!customerSession?.user)return false;
  const pending=getPendingGuestClaim();
  if(!pending)return false;

  try{
    const result=await rpc('kbr_claim_guest_order',{
      p_order_id:pending.orderId,
      p_phone:pending.phone,
      ...(pending.claimToken?{p_claim_token:pending.claimToken}:{})
    });
    localStorage.removeItem(GUEST_CLAIM_KEY);
    await loadCustomerProfile();
    if(Number(result?.pointsAwardedNow||0)>0){
      toast(`Order linked. ${result.pointsAwardedNow} KBR Points added.`);
    }else{
      toast('Order linked to your KBR account. Points will be added when it is completed.');
    }
    return true;
  }catch(error){
    console.warn('Could not claim guest order',error);
    return false;
  }
}

async function placeOrder(){
  if(cart.some(x=>isBundle(x)&&!promoOpen(x.promoId))){toast('A promotion is no longer open. Please remove it from the cart.');return;}
  if(cart.some(x=>x.unavailableSize)){toast('Your cart contains a size that is no longer available. Please remove it before ordering.');return;}
  const service=document.querySelector('input[name="serviceType"]:checked')?.value||'pickup';
  if(!shopRules?.settings||!shopRules.serviceEnabled(service))return toast('This ordering channel is temporarily unavailable.');
  let requested=null;
  if(!currentShopOpen){
    const check=scheduledValueIsValid($('scheduledTime')?.value||'',service);
    if(!check.ok)return toast(check.message);
    requested=check.iso;
  }

  const customerName=$('customerName').value.trim();
  const contact=$('contactNumber').value.trim();
  const barangay=service==='delivery'?($('deliveryBarangay')?.value||''):'';
  const address=service==='delivery'?$('deliveryAddress').value.trim():'';
  const fee=service==='delivery'?selectedDeliveryFee:0;
  const payment=selectedPayment;
  if(!paymentOption(payment))return toast('Payment method changed. Please select an available method.');
  if(paymentOption(payment)?.type==='cash'&&Math.max(0,total()+fee-pointsDiscount())>300)return toast('Orders above ₱300 require digital payment.');
  let notes=$('orderNotes').value.trim();
  const cashAmount=Number($('cashAmount')?.value||0);

  if(payment==='cash'){
    if(service==='delivery'){
      if(!cashAmount||cashAmount<Math.max(0,total()+fee-pointsDiscount()))return toast('Please enter enough cash for the order total.');
      notes=[notes,`Cash tendered: ₱${cashAmount}`].filter(Boolean).join(' | ');
    }
  }else if(paymentOption(payment)?.type==='digital'){
    const method=paymentOption(payment);
    notes=[notes,method.label+' selected. Payment pending staff verification.'].filter(Boolean).join(' | ');
  }

  if(customerName.length<2)return toast('Please enter your name.');
  if(contact.replace(/\D/g,'').length<7)return toast('Please enter a valid contact number.');
  if(service==='delivery'&&!barangay)return toast('Please select your barangay.');
  if(service==='delivery'&&address.length<5)return toast('Please enter your complete delivery address.');
  if(!cart.length)return toast('Your cart is empty.');

  const submitMessage=$('checkoutSubmissionStatus');
  if(submitMessage){submitMessage.style.display='none';submitMessage.textContent='';}
  const button=$('placeOrderButton');
  button.disabled=true;
  button.textContent='Sending order…';

  try{
    const policy=await rpc('kbr_shop_order_decision',{p_service:service,p_requested:requested});
    if(!policy?.allowed)throw Error(policy?.reason||'This order service is unavailable.');
    // Keep the same request ID when a network timeout forces the customer
    // to retry. The server will return the original order, not create another.
    const requestPayload={
      p_customer_name:customerName,
      p_phone:contact,
      p_service_type:service,
      p_delivery_barangay:barangay,
      p_delivery_address:address,
      p_payment_method:payment,
      p_notes:notes,
      p_requested_pickup_at:requested,
      p_redeem_points:selectedRedeemPoints,
      p_items:cart.map(x=>isBundle(x)
        ? {promoId:x.promoId,size:x.promoSize,picks:x.picks,friesFlavor:x.friesFlavor,qty:1}
        : ({
        productId:x.productId,
        name:x.name,
        category:x.category,
        type:x.type,
        size:x.size,
        sweetness:x.sweetness,
        flavor:x.flavor,
        addons:x.addons||{},
        qty:x.qty,
        paidByPoints:x.paidByPoints===true,
        rewardPointsCost:Number(x.rewardPointsCost||0)
      }))
    };
    const requestFingerprint=JSON.stringify(requestPayload);
    let previousAttempt=null;
    try{previousAttempt=JSON.parse(sessionStorage.getItem('kbr_online_pending_submission_v1')||'null');}catch{}
    const requestId=previousAttempt?.fingerprint===requestFingerprint&&previousAttempt.id
      ? previousAttempt.id : crypto.randomUUID();
    sessionStorage.setItem('kbr_online_pending_submission_v1',JSON.stringify({id:requestId,fingerprint:requestFingerprint}));
    const result=await rpc('kbr_submit_online_order_once',{p_request_id:requestId,...requestPayload});
    sessionStorage.removeItem('kbr_online_pending_submission_v1');

    const sentItems=cart.flatMap(x=>isBundle(x)
      ? [...(x.picks||[]).map(n=>({name:n,qty:1,size:x.promoSize+' oz w/ ice cream',sweetness:'Normal',flavor:''})),
         ...(x.friesFlavor?[{name:'Fries',qty:1,size:'Barkada',flavor:x.friesFlavor}]:[])]
      : [{name:x.name,qty:x.qty,size:x.size,sweetness:x.sweetness,flavor:x.flavor}]);
    cart=[];
    saveCart();
    renderCart();
    $('checkoutDialog').close();

    $('successOrderNo').textContent=`Online #${result.orderNumber}`;
    const rewardItemPts=Number(result.rewardItemPoints||0);
    const checkoutPts=Number(result.checkoutPointsRedeemed||0);
    const redeemedText=(rewardItemPts>0||checkoutPts>0)
      ? ` You used ${Number(result.pointsRedeemed||0).toLocaleString('en-PH')} KBR Points${Number(result.rewardDiscount||0)>0?` including ₱${Number(result.rewardDiscount||0).toLocaleString('en-PH')} checkout discount`:''}.`
      : '';
    selectedRedeemPoints=0;
    const scheduledText=requested
      ? ` Scheduled for ${new Date(requested).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'})}.`
      : '';
    $('successText').textContent=result.serviceType==='delivery'
      ? `Your delivery order totaling ${money(result.total)} has been sent.${redeemedText}${scheduledText} Kape Bar-Rio will use your contact number to confirm delivery details.`
      : `Your pickup order totaling ${money(result.total)} has been sent to Kape Bar-Rio.${redeemedText}${scheduledText}`;
    const guestOrder=!customerSession?.user;
    $('guestClaimOffer')?.classList.toggle('hidden',!guestOrder);
    if(guestOrder){
      savePendingGuestClaim(result.id,contact,result.claimToken);
      try{
        const previous=JSON.parse(localStorage.getItem(KBR_GUEST_SENT_KEY)||'[]');
        const list=Array.isArray(previous)?previous:[];
        localStorage.setItem(KBR_GUEST_SENT_KEY,JSON.stringify([{
          orderNumber:result.orderNumber,status:'sent',serviceType:result.serviceType,
          total:result.total,createdAt:new Date().toISOString(),items:sentItems
        },...list.filter(o=>String(o.orderNumber)!==String(result.orderNumber))].slice(0,12)));
      }catch{}
    }
    activeCartTab='sent';renderCartOrderTabs();

    $('successDialog').showModal();

    if(customerSession?.user){
      try{
        await rpc('kbr_save_customer_checkout_details',{
          p_name:customerName,
          p_phone:contact,
          p_barangay:service==='delivery'?barangay:'',
          p_address:service==='delivery'?address:''
        });
      }catch(error){
        console.warn('Could not save customer details',error);
      }

      loadCustomerProfile();
    }
  }catch(error){
    const message=error?.message||'Could not send your order.';
    if(!navigator.onLine||/failed to fetch|networkerror|network request|timed out|load failed/i.test(message)){
      const warning='Connection interrupted. Your order may have reached the shop. Keep this cart and tap Send Order again to safely confirm the same order without duplicating it.';
      if(submitMessage){submitMessage.textContent=warning;submitMessage.style.display='block';}
      toast('Connection interrupted. Please read the message below Send Order.');
    }else{
      toast(message);
    }
  }finally{
    button.disabled=false;
    button.textContent='Send order';
  }
}



function populateProfileBarangays(){
  const select=$('profileBarangay');
  if(!select)return;
  const current=customerProfile?.barangay||'';
  select.innerHTML='<option value="">Select barangay</option>'+deliveryZones
    .filter(zone=>zone.available)
    .map(zone=>`<option value="${attr(zone.barangay)}">${esc(zone.barangay)}</option>`)
    .join('');
  if(current)select.value=current;
}

function openSavedDetails(){
  if(!customerSession?.user)return;
  $('profileName').value=customerProfile?.name||'';
  $('profilePhone').value=customerProfile?.phone||'';
  populateProfileBarangays();
  $('profileAddress').value=customerProfile?.address||'';
  $('savedDetailsDialog')?.showModal();
}

async function saveProfileDetails(){
  const name=$('profileName').value.trim();
  const phone=$('profilePhone').value.trim();
  const barangay=$('profileBarangay').value.trim();
  const address=$('profileAddress').value.trim();

  if(name.length<2)return toast('Please enter your name.');
  if(phone.replace(/\D/g,'').length<7)return toast('Please enter a valid phone number.');

  try{
    await rpc('kbr_save_customer_checkout_details',{
      p_name:name,
      p_phone:phone,
      p_barangay:barangay,
      p_address:address
    });
    await loadCustomerProfile();
    $('savedDetailsDialog')?.close();
    toast('Saved details updated.');
  }catch(error){
    toast(error.message||'Could not save your details.');
  }
}


function showAccountEntryStep(step='entry'){
  const registration=step==='register';
  $('accountEntryChoice')?.classList.toggle('hidden',registration);
  $('accountRegisterChoice')?.classList.toggle('hidden',!registration);
}

function normalizePHPhone(value){
  const digits=String(value||'').replace(/\D/g,'');
  if(/^09\d{9}$/.test(digits))return `+63${digits.slice(1)}`;
  if(/^639\d{9}$/.test(digits))return `+${digits}`;
  if(/^\+639\d{9}$/.test(String(value||'').trim()))return String(value||'').trim();
  return '';
}

async function phoneUsernameRequest(action,details){
  const response=await fetch(`${SUPABASE_URL}/functions/v1/kbr-phone-username`,{
    method:'POST',
    headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({action,...details})
  });
  const body=await response.json().catch(()=>({}));
  if(!response.ok||body.error)throw Error(body.error||'Phone account request failed.');
  if(!body.access_token||!body.refresh_token)throw Error('The server did not return a login session.');
  const {data,error}=await authClient.auth.setSession({
    access_token:body.access_token,refresh_token:body.refresh_token
  });
  if(error||!data?.session)throw error||Error('Could not start your session.');
  customerSession=data.session;
}

let initialPasswordChangeProcessing=false;
function requiresInitialPasswordChange(){
  return customerSession?.user?.app_metadata?.kbr_temporary_password===true;
}
function enforceInitialPasswordChange(){
  const required=requiresInitialPasswordChange();
  const dialog=$('changeCustomerPasswordDialog');
  if(!dialog)return;
  dialog.classList.toggle('kbr-initial-change',required);
  const closeButton=$('changeCustomerPasswordClose');
  if(closeButton)closeButton.hidden=required;
  const instruction=$('changeCustomerPasswordInstructions');
  if(instruction)instruction.textContent=required
    ?'Welcome to KBR Rewards! For your security, replace the temporary password before using your account.'
    :'Change your password here. Forgotten passwords can be reset at Kape Bar-Rio.';
  if(required&&!initialPasswordChangeProcessing&&!dialog.open){
    $('phoneAuthDialog')?.close();
    $('accountDialog')?.close();
    dialog.showModal();
  }
}
function showPhoneAuth(mode='login'){
  const register=mode==='register';
  $('phoneLoginView').classList.toggle('hidden',register);
  $('phoneRegisterView').classList.toggle('hidden',!register);
  $('phoneAuthDialog')?.showModal();
}

async function phoneLogin(){
  if(!authClient)return toast('Phone sign-in is unavailable.');
  const phone=normalizePHPhone($('phoneLoginNumber').value);
  const password=$('phoneLoginPassword').value;

  if(!phone)return toast('Please enter a valid Philippine mobile number.');
  if(!password)return toast('Please enter your password.');

  const button=$('phoneLoginButton');
  button.disabled=true;
  button.textContent='Signing in…';

  try{
    await phoneUsernameRequest('login',{phone,password});
    if(requiresInitialPasswordChange()){
      enforceInitialPasswordChange();
      return;
    }
    await loadCustomerProfile();
    await tryClaimPendingGuestOrder();
    $('phoneAuthDialog')?.close();
    $('accountDialog')?.close();
    toast('Signed in.');
  }catch(error){
    toast(error.message||'Could not sign in.');
  }finally{
    button.disabled=false;
    button.textContent='Sign in';
  }
}

async function phoneRegister(){
  if(!legalConsentAccepted())return toast('Please agree to the Terms & Conditions and Privacy Policy.');
  if(!authClient)return toast('Phone registration is unavailable.');

  const name=$('phoneRegisterName').value.trim();
  const phone=normalizePHPhone($('phoneRegisterNumber').value);
  const password=$('phoneRegisterPassword').value;
  const confirm=$('phoneRegisterConfirm').value;

  if(name.length<2)return toast('Please enter your name.');
  if(!phone)return toast('Please enter a valid Philippine mobile number.');
  if(password.length<6)return toast('Password must be at least 6 characters.');
  if(password!==confirm)return toast('Passwords do not match.');

  const button=$('phoneRegisterButton');
  button.disabled=true;
  button.textContent='Creating account…';

  try{
    await phoneUsernameRequest('register',{name,phone,password,consent:true});
    await rpc('kbr_save_customer_checkout_details',{
      p_name:name,
      p_phone:phone.replace('+63','0'),
      p_barangay:'',
      p_address:''
    }).catch(()=>{});
    await loadCustomerProfile();
    await tryClaimPendingGuestOrder();

    $('phoneAuthDialog')?.close();
    $('accountDialog')?.close();
    toast('KBR account created.');
  }catch(error){
    toast(error.message||'Could not create account.');
  }finally{
    button.disabled=false;
    button.textContent='Create KBR Account';
  }
}

function userHasGoogleIdentity(){
  const identities=customerSession?.user?.identities||[];
  return identities.some(identity=>identity.provider==='google');
}

function customerCanChangePassword(){
  const user=customerSession?.user;
  return Boolean(user&&(user.app_metadata?.kbr_phone_username===true||
    user.identities?.some(identity=>identity.provider==='phone')||user.phone));
}

async function changeCustomerPassword(event){
  event.preventDefault();
  if(initialPasswordChangeProcessing||!customerCanChangePassword()||!authClient)return;
  const current=$('changeCustomerOldPassword').value;
  const next=$('changeCustomerNewPassword').value;
  const confirmation=$('changeCustomerConfirmPassword').value;
  const status=$('changeCustomerPasswordStatus');
  const button=$('changeCustomerPasswordSubmit');
  const feedback=message=>{status.textContent=message;};
  if(!current)return feedback('Enter your current or temporary password.');
  if(next.length<8||next.length>128)return feedback('New password must be 8–128 characters.');
  if(next!==confirmation)return feedback('New passwords do not match.');
  if(current===next)return feedback('Choose a different password.');
  initialPasswordChangeProcessing=true;
  button.disabled=true;
  feedback('Saving your password…');
  try{
    const initial=requiresInitialPasswordChange();
    const user=customerSession?.user;
    if(!user)throw Error('Your session ended. Please sign in again with your phone number.');
    if(initial){
      // Recover a browser session that was not persisted even though login completed.
      let {data:sessionData}=await authClient.auth.getSession();
      if(!sessionData?.session?.access_token){
        const credentials=user.email?{email:user.email,password:current}:{phone:user.phone,password:current};
        const {data:relogin,error:reloginError}=await authClient.auth.signInWithPassword(credentials);
        if(reloginError||!relogin?.session)throw Error('Session expired. Sign in again using your temporary password.');
        customerSession=relogin.session;
        sessionData={session:relogin.session};
      }
      const response=await fetch(SUPABASE_URL+'/functions/v1/kbr-initial-password-change',{
        method:'POST',
        headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+sessionData.session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({currentPassword:current,newPassword:next})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok||!result?.ok)throw Error(result?.error||'Could not complete your password setup.');
      // A password update can invalidate the old token. Exit cleanly and request
      // a fresh login rather than using a stale session or reopening this dialog.
      customerSession=null;
      await authClient.auth.signOut({scope:'local'}).catch(()=>{});
      customerProfile=null;
      customerOrders=[];
      $('changeCustomerPasswordForm').reset();
      $('changeCustomerPasswordDialog')?.close();
      $('changeCustomerPasswordDialog')?.classList.remove('kbr-initial-change');
      $('changeCustomerPasswordClose').hidden=false;
      updateAccountUI();
      $('signInChoiceDialog')?.showModal();
      toast('Password saved! Sign in again using your NEW password.');
    }else{
      const verification=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{
        auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
      });
      const credentials=user.email?{email:user.email,password:current}:{phone:user.phone,password:current};
      const {error:verifyError}=await verification.auth.signInWithPassword(credentials);
      if(verifyError)throw Error('Current password is incorrect.');
      const {error:updateError}=await authClient.auth.updateUser({password:next});
      if(updateError)throw updateError;
      $('changeCustomerPasswordForm').reset();
      $('changeCustomerPasswordDialog')?.close();
      toast('Password changed successfully.');
    }
  }catch(error){
    feedback(error?.message||'Password change failed. Please try again.');
  }finally{
    initialPasswordChangeProcessing=false;
    button.disabled=false;
  }
}

let googleLinkInProgress=false;
async function connectGoogleAccount(){
  if(!authClient||!customerSession?.user){toast('Sign in to connect your email.');return;}
  if(customerSession.user.identities?.some(identity=>identity.provider==='google')){toast('Account already linked.');return;}
  if(googleLinkInProgress)return;
  if(!rememberGoogleLink(customerSession.user.id)){toast('Please allow browser session storage to connect Google safely.');return;}
  googleLinkInProgress=true;
  try{
    const redirectTo=new URL('online.html',window.location.href).href;
    const {error}=await authClient.auth.linkIdentity({provider:'google',options:{redirectTo,queryParams:{prompt:'select_account'}}});
    if(error)throw error;
  }catch(error){
    clearGoogleLink();
    toast(googleLinkMessage(error));
  }finally{googleLinkInProgress=false;}
}



function currentCustomerPoints(){
  const raw=Number(
    customerProfile?.points ??
    customerProfile?.points_balance ??
    customerProfile?.profile?.points ??
    customerProfile?.profile?.points_balance ??
    0
  );
  const reserved=typeof rewardCartPoints==='function'?rewardCartPoints():0;
  return Math.max(0,raw-reserved);
}

function updateHeaderPoints(){
  const points=currentCustomerPoints();
  const pill=$('pointsBalancePill');
  if(pill)pill.textContent=points.toLocaleString('en-PH');
}

const REWARD_TIERS=[1000,1500,2000,2500,3000,3500];
function renderCustomerPointsProgress(){
 const balance=Math.max(0,Math.floor(Number(customerProfile?.points||0)));
 const goal=REWARD_TIERS.find(tier=>tier>balance)||3500;
 // Progress toward the next free-drink tier, capped at the highest tier.
 const percent=goal>0?Math.min(100,balance/goal*100):0;
 const fill=$('kbrRewardProgressFill');
 const track=$('kbrRewardProgressTrack');
 const goalLabel=$('kbrRewardNextGoal');
 if(fill)fill.style.width=percent.toFixed(2)+'%';
 if(track){
  track.setAttribute('aria-valuemin','0');
  track.setAttribute('aria-valuemax',String(goal));
  track.setAttribute('aria-valuenow',String(balance));
  track.setAttribute('aria-label',balance.toLocaleString('en-PH')+' of '+goal.toLocaleString('en-PH')+' points toward the next drink milestone');
 }
 if(goalLabel)goalLabel.textContent=goal.toLocaleString('en-PH');
}
function customerShortCode(id){
 const compact=String(id||'').replace(/-/g,'').slice(0,12).toUpperCase();
 return compact.length===12?compact.match(/.{4}/g).join('-'):'';
}
let lastRenderedRewardQr='';
function renderCustomerRewardQr(){
 const holder=$('kbrCustomerQr'),status=$('kbrCustomerQrStatus');
 if(!holder||!status)return;
 const id=customerSession?.user?.id||'';
 const codeEl=$('kbrCustomerShortCode');
 if(codeEl)codeEl.textContent=customerShortCode(id)||'—';
 if(!id){holder.replaceChildren();lastRenderedRewardQr='';status.textContent='Sign in to display your QR.';return;}
 const payload='KBR-CUSTOMER:'+id.toLowerCase();
 if(payload===lastRenderedRewardQr&&holder.childElementCount)return;
 if(typeof window.QRCode!=='function'){
  status.textContent='QR image unavailable. Reconnect to load it.';
  return;
 }
 holder.replaceChildren();
 try{
  new window.QRCode(holder,{text:payload,width:224,height:224,
    colorDark:'#1d1713',colorLight:'#ffffff',
    correctLevel:window.QRCode.CorrectLevel.M});
  lastRenderedRewardQr=payload;
  status.textContent='Your personal customer code · Show this to the cashier';
 }catch(error){status.textContent='Could not create your QR. Refresh and try again.';}
}
function updateAccountUI(){
  updateHeaderPoints();
  const button=$('customerAccountButton');
  const signed=!!customerSession?.user;
  $('pointsSignInHero')?.classList.toggle('hidden',signed);
  for(const id of ['closedSignInButton','closedRegisterButton'])$(id)?.classList.toggle('hidden',signed);
  for(const id of ['closedMyAccountButton','closedRewardsButton'])$(id)?.classList.toggle('hidden',!signed);
  const closedRewards=$('closedRewardsButton');
  if(closedRewards){const points=customerProfile?.points;closedRewards.textContent=signed&&points!=null?'Redeem Points · '+Number(points).toLocaleString('en-PH')+' pts':'Redeem Points';}

  button.innerHTML='<span class="account-icon">👤</span><small>My Account</small>';
  button.classList.toggle('signed-in',signed);

  if($('headerPoints')){
    $('headerPoints').textContent=Number(customerProfile?.points||0).toLocaleString('en-PH');
  }

  $('guestAccountView').classList.toggle('hidden',signed);
  $('signedInAccountView').classList.toggle('hidden',!signed);

  if(!signed){$('kbrVirtualCardDialog')?.close();$('kbrAccountCardHost')?.replaceChildren();return;}

  const user=customerSession.user;
  if($('connectGoogleButton')){
    const linked=userHasGoogleIdentity(),btn=$('connectGoogleButton');
    btn.classList.remove('hidden');
    btn.disabled=linked;
    btn.innerHTML=linked?'✓ Account already linked':'<span class="google-mark">G</span> Connect Google Account';
  }
  $('changeCustomerPasswordOpen')?.classList.toggle('hidden',!customerCanChangePassword());
  $('customerDisplayName').textContent=
    customerProfile?.name||
    user.user_metadata?.full_name||
    user.user_metadata?.name||
    'KBR Customer';

  $('customerPoints').textContent=Number(customerProfile?.points||0).toLocaleString('en-PH');
  renderCustomerPointsProgress();
  if($('kbrVirtualCardDialog')?.open)window.KBRVirtualCard?.render($('kbrAccountCardHost'),customerProfile,customerSession?.user,()=>rpc('kbr_customer_stamp_snapshot'),connectGoogleAccount);

  const avatar=customerProfile?.avatarUrl||user.user_metadata?.avatar_url||'';
  if(avatar){
    $('customerAvatar').src=avatar;
    $('customerAvatar').classList.remove('hidden');
  }else{
    $('customerAvatar').classList.add('hidden');
  }

  const details=[];
  if(customerProfile?.name)details.push(`Name: ${customerProfile.name}`);
  if(customerProfile?.phone)details.push(`Phone: ${customerProfile.phone}`);
  if(customerProfile?.barangay)details.push(`Barangay: ${customerProfile.barangay}`);
  if(customerProfile?.address)details.push(`Location: ${customerProfile.address}`);
  $('savedCustomerDetails').textContent=details.length
    ? details.join('\n')
    : 'No saved checkout details yet.';


}

async function loadCustomerProfile(){
  if(!customerSession?.user){
    customerProfile=null;customerOrders=[];lastCartOrdersRefresh=0;
    stopCartOrdersTimer();updateAccountUI();renderCartOrderTabs();return;
  }
  if(customerSnapshotPromise)return customerSnapshotPromise;
  const userId=customerSession.user.id;
  customerSnapshotPromise=(async()=>{
    try{
      const snapshot=await rpc('kbr_customer_account_snapshot',{});
      if(customerSession?.user?.id!==userId)return;
      customerProfile=snapshot?.profile||null;
      customerOrders=Array.isArray(snapshot?.orders)?snapshot.orders.filter(isRecentCustomerOrder):[];
      lastCartOrdersRefresh=Date.now();
      // After a guest order is claimed, the server record becomes authoritative.
      try{
        const guest=savedGuestCustomerOrders();
        if(Array.isArray(guest)){
          const linked=new Set(customerOrders.map(o=>String(o.orderNumber)));
          localStorage.setItem(KBR_GUEST_SENT_KEY,JSON.stringify(guest.filter(o=>!linked.has(String(o.orderNumber)))));
        }
      }catch{}
    }catch(error){
      console.warn('Could not refresh customer orders',error);
      // Retain known status when offline rather than clearing previous orders.
    }
    updateAccountUI();updateHeaderPoints();updatePointsPaymentUI();renderCartOrderTabs();
  })().finally(()=>{customerSnapshotPromise=null;});
  return customerSnapshotPromise;
}

async function initCustomerAuth(){
  if(!authClient){
    updateAccountUI();
    return;
  }

  const {data,error}=await authClient.auth.getSession();
  customerSession=data?.session||null;
  let linkNotice='';
  const returned=googleLinkReturn;
  if(returned.pending){
    clearGoogleLink();
    // Never allow the link callback to silently switch the signed-in member.
    if(customerSession?.user&&customerSession.user.id!==returned.pending.userId){
      await authClient.auth.signOut({scope:'local'});
      customerSession=null;
      linkNotice='Account already linked or the account changed. Please sign back in to your original KBR account.';
    }else if(returned.hasError||error){
      linkNotice=googleLinkMessage(returned.hasError?returned.error:error);
    }else if(customerSession?.user){
      const {data:verified,error:verifyError}=await authClient.auth.getUser();
      const actual=verified?.user;
      if(!verifyError&&actual?.id===returned.pending.userId&&actual.identities?.some(i=>i.provider==='google')){
        customerSession={...customerSession,user:actual};
        linkNotice='Google account linked successfully.';
      }else linkNotice='Google account was not linked. Please try again.';
    }else linkNotice='Google linking did not complete. Please sign in to your original KBR account.';
    if(returned.hasError){
      const url=new URL(location.href);
      for(const key of ['error','error_code','error_description'])url.searchParams.delete(key);
      if(new URLSearchParams(url.hash.slice(1)).has('error')||new URLSearchParams(url.hash.slice(1)).has('error_code')||new URLSearchParams(url.hash.slice(1)).has('error_description'))url.hash='';
      history.replaceState(null,'',url.pathname+url.search+url.hash);
    }
  }else if(returned.hasError&&googleLinkMessage(returned.error).startsWith('Account already linked.')){
    linkNotice=googleLinkMessage(returned.error);
  }
  await loadCustomerProfile();
  if(linkNotice){
    const status=$('googleLinkStatus');
    if(status){status.textContent=linkNotice;status.hidden=false;}
    if(customerSession?.user){const dialog=$('accountDialog');if(dialog&&!dialog.open)dialog.showModal();}
    toast(linkNotice);
  }
  if(requiresInitialPasswordChange())enforceInitialPasswordChange();
  else if(customerSession?.user)await tryClaimPendingGuestOrder();

  authClient.auth.onAuthStateChange((_event,session)=>{
    customerSession=session||null;
    // Avoid calling Supabase APIs synchronously inside an auth-state callback.
    // Doing so can deadlock token refresh and leave the password dialog repeating.
    setTimeout(async()=>{
      if(initialPasswordChangeProcessing)return;
      try{
        await loadCustomerProfile();
        if(requiresInitialPasswordChange())enforceInitialPasswordChange();
        else if(customerSession?.user)await tryClaimPendingGuestOrder();
      }catch(error){console.warn('Customer session refresh failed',error);}
    },0);
  });
}

async function signInWithGoogle(){
  clearGoogleLink();
  if(!authClient){
    toast('Google sign-in is not available yet.');
    return;
  }

  const redirectTo=new URL('online.html',window.location.href).href;
  const {error}=await authClient.auth.signInWithOAuth({
    provider:'google',
    options:{redirectTo}
  });

  if(error)toast(error.message||'Could not start Google sign-in.');
}

async function signOutCustomer(){
  if(!authClient)return;
  const {error}=await authClient.auth.signOut();
  if(error){
    toast(error.message||'Could not sign out.');
    return;
  }
  customerSession=null;
  customerProfile=null;
  customerOrders=[];
  lastCartOrdersRefresh=0;
  stopCartOrdersTimer();
  activeCartTab='cart';
  updateAccountUI();
  renderCartOrderTabs();
  $('accountDialog')?.close();
}



function currentRewardTier(price,item,size){
  let points=price<=49?1000:price<=79?1500:price<=99?2000:price<=129?2500:price<=139?3000:3500;
  if(String(item.category||'').toLowerCase()==='frappe & smoothies'&&String(size).toLowerCase().startsWith('22 oz'))
    points=Math.max(points,3000);
  return points;
}
function syncCartToSharedMenu(){
  let changed=false;
  for(const entry of cart){
    if(entry.promoId===CHRISTMAS_PROMO_ID){
      const size=String(entry.promoSize||''),label=size+' oz w/ ice cream';
      const valid=promoOpen(CHRISTMAS_PROMO_ID)&&['16','22'].includes(size)&&Array.isArray(entry.picks)&&entry.picks.length===2&&entry.picks.every(n=>CHRISTMAS_DRINKS.includes(n)&&menu.some(p=>p.name===n&&p.category==='Frappe & Smoothies'&&!p.pricePending&&itemVariants(p).some(v=>v.type==='standard'&&v.size===label)));
      if(!!entry.unavailableSize===valid){entry.unavailableSize=!valid;changed=true;}
      const price=size==='16'?149:199;
      if(valid&&entry.unitPrice!==price){entry.unitPrice=price;changed=true;}
      continue;
    }
    if(entry.promoId&&entry.promoId.startsWith('fruity-')){
      let price=entry.promoSize==='16'?257:entry.promoSize==='22'?297:null;
      if(entry.promoId==='fruity-fries-three-v1'&&price!==null)price+=140;
      if(entry.promoId==='fruity-fries-two-v1'){
       const sz=entry.promoSize+' oz w/ ice cream';
       price=Array.isArray(entry.picks)&&entry.picks.length===2
        ? entry.picks.reduce((sum,name)=>{
           const p=menu.find(i=>i.name===name&&i.category==='Frappe & Smoothies');
           const v=p&&itemVariants(p).find(v=>v.type==='standard'&&v.size===sz);
           return sum+(v?.price||0);
          },0)+130 : null;
      }
      const names=['Mekus de Berries','Mango Smoothie','Mango Strawberry Smoothie'];
      const size=String(entry.promoSize||'')+' oz w/ ice cream';
      const wanted=entry.promoId==='fruity-fries-two-v1'?2:3;
      const fries=menu.find(i=>i.name==='Fries'&&i.category==='Snackies');
      const valid=promoOpen(entry.promoId)&&price!==null&&Array.isArray(entry.picks)&&entry.picks.length===wanted
        &&(entry.promoId==='fruity-trio-v1'||(fries&&itemVariants(fries).some(v=>v.type==='standard'&&v.size==='Barkada')&&
          ['Plain','Cheese','Sour Cream'].includes(entry.friesFlavor)&&!(fries.flavorUnavailable||[]).includes(entry.friesFlavor)))
        &&entry.picks.every(n=>{
        if(!names.includes(n))return false;
        const p=menu.find(i=>i.name===n&&i.category==='Frappe & Smoothies');
        return p&&itemVariants(p).some(v=>v.type==='standard'&&v.size===size);
      });
      if(!!entry.unavailableSize===valid){entry.unavailableSize=!valid;changed=true;}
      if(valid&&entry.unitPrice!==price){entry.unitPrice=price;changed=true;}
      continue;
    }
    const product=menu.find(item=>item.productId===entry.productId)
      ||menu.find(item=>item.name===entry.name&&item.category===entry.category);
    if(!product)continue;
    const variant=itemVariants(product).find(v=>v.type===(entry.type||'standard')&&v.size===entry.size);
    if(!variant||(product.flavorUnavailable||[]).includes(entry.flavor)){
      if(!entry.unavailableSize)changed=true;
      entry.unavailableSize=true;
      continue;
    }
    if(entry.unavailableSize){delete entry.unavailableSize;changed=true;}
    const newUnit=entry.paidByPoints?0:variant.price+diabeticFee(entry.size,entry.sweetness,product)+customerAddonFee(entry.addons,product);
    if(Number(entry.unitPrice)!==newUnit){entry.unitPrice=newUnit;changed=true;}
    if(entry.paidByPoints){
      const newPoints=currentRewardTier(variant.price,product,entry.size);
      if(Number(entry.rewardPointsCost)!==newPoints){entry.rewardPointsCost=newPoints;changed=true;}
    }
  }
  if(changed){saveCart();renderCart();toast('The shop updated its prices. Your cart has been refreshed.');}
}
async function loadMenu(){
  try{
    const snapshot=await rpc('kbr_online_menu_snapshot');
    menu=Array.isArray(snapshot?.items)?snapshot.items:[];
    await refreshOnlinePromos();
    syncCartToSharedMenu();
    // An already-open item dialog must also reflect newly hidden sizes.
    if(selected&&$('itemDialog')?.open){
      const latest=menu.find(p=>p.productId===selected.productId);
      if(latest&&itemVariants(latest).length){
        selected=latest;
        if(isFriesProduct(selected))refreshFriesFlavors();
        if(!itemVariants(latest).some(v=>v.type===selectedType)){
          selectedType=itemVariants(latest)[0].type;
          $('typeOptions').querySelectorAll('input[name="itemType"]').forEach(input=>{
            input.checked=input.value===selectedType;
          });
        }
        renderSizeOptions();
      }else{
        $('itemDialog').close();
        selected=null;
        toast('This product is no longer available.');
      }
    }
    const tabs=categories();
    if(!tabs.includes(category))category=tabs[0]||'Frappe & Smoothies';
    shopRules?.set(snapshot?.shopSettings);
    renderClosedHours();
    refreshServiceAvailability();
    operationalShiftOpen=!!snapshot?.shopOpen;
    const currentService=document.querySelector('input[name="serviceType"]:checked')?.value||'pickup';
    currentShopOpen=!!shopRules?.immediateAllowed(operationalShiftOpen,currentService);
    if($('shopStatus')){
      const paused=shopRules?.settings&&!shopRules.settings.online_enabled;
      $('shopStatus').textContent=paused?'Online orders are temporarily paused.':'';
      $('shopStatus').className=paused?'shop-status closed':'shop-status hidden';
    }

    const anyService=['pickup','delivery'].some(service=>shopRules?.serviceEnabled(service));
    const preorder=!!shopRules?.settings?.advance_enabled&&anyService;
    const intro=$('closedPreorderIntro');
    const heading=intro?.querySelector('h1'),note=intro?.querySelector('p');
    if(heading)heading.textContent=anyService?'Sorry, we’re closed right now.':'Online ordering is temporarily unavailable.';
    if(note)note.textContent=preorder?'You can schedule an order for a future open period.':'Online ordering is not accepting new orders right now.';
    if($('closedOrderLaterButton')){$('closedOrderLaterButton').disabled=!preorder;$('closedOrderLaterButton').hidden=!preorder;}
    if(currentShopOpen){
      closedPreorderConfigured=false;
      $('closedPreorderGate')?.classList.add('hidden');
    }else if(!closedPreorderConfigured||!preorder||!shopRules?.serviceEnabled(lockedServiceType||closedPreorderService)){
      const gate=$('closedPreorderGate');
      const wasHidden=gate?.classList.contains('hidden');
      gate?.classList.remove('hidden');
      if(wasHidden||!preorder||!shopRules?.serviceEnabled(closedPreorderService))closedPreorderShow('intro');
      else if(!$('closedPreorderTimeStep')?.classList.contains('hidden'))populateClosedPreorderTimes();
    }

    updateTimingFields();
    renderCategories();
    renderMenu();
  }catch(error){
    $('shopStatus').textContent='Unable to load live menu.';
    $('shopStatus').className='shop-status closed';
    toast(error.message||'Could not load the menu.');
  }
}

document.querySelectorAll('.sweetness-option').forEach(btn=>{
  btn.addEventListener('click',()=>{
    selectedSweetness=btn.dataset.sweetness||'Normal Sugar';
    refreshSweetnessPrices();
    document.querySelectorAll('.sweetness-option').forEach(x=>x.classList.toggle('active',x===btn));
  });
});

$('closedSignInButton')?.addEventListener('click',()=>{
  if(customerSession?.user){$('customerAccountButton')?.click();return;}
  $('welcomeSignInButton')?.click();
});
$('closedRegisterButton')?.addEventListener('click',()=>{
  if(customerSession?.user){$('customerAccountButton')?.click();return;}
  showAccountEntryStep('register');
  const dialog=$('accountDialog');if(dialog&&!dialog.open)dialog.showModal();
});
$('closedMyAccountButton')?.addEventListener('click',()=>$('customerAccountButton')?.click());
$('closedRewardsButton')?.addEventListener('click',()=>$('pointsButton')?.click());
$('closedOrderLaterButton')?.addEventListener('click',()=>closedPreorderShow('service'));
$('closedPreorderBackIntro')?.addEventListener('click',()=>closedPreorderShow('intro'));
$('closedPreorderBackService')?.addEventListener('click',()=>closedPreorderShow('service'));
$('closedPickupButton')?.addEventListener('click',()=>startClosedPreorderService('pickup'));
$('closedDeliveryButton')?.addEventListener('click',()=>startClosedPreorderService('delivery'));
$('closedPreorderDate')?.addEventListener('change',populateClosedPreorderTimes);
$('closedPreorderContinue')?.addEventListener('click',finishClosedPreorder);

$('claimCreateAccountButton')?.addEventListener('click',()=>{
  $('successDialog')?.close();
  showAccountEntryStep('register');
  $('accountDialog')?.showModal();
});
$('claimSignInButton')?.addEventListener('click',()=>{
  $('successDialog')?.close();
  $('signInChoiceDialog')?.showModal();
});

$('signInOpenButton')?.addEventListener('click',()=>{
  $('accountDialog')?.close();
  $('signInChoiceDialog')?.showModal();
});
$('signInChoiceClose')?.addEventListener('click',()=>$('signInChoiceDialog')?.close());
$('signInPhoneButton')?.addEventListener('click',()=>{
  $('signInChoiceDialog')?.close();
  showPhoneAuth('login');
});
$('signInGoogleButton')?.addEventListener('click',()=>{
  $('signInChoiceDialog')?.close();
  $('googleSignInButton')?.click();
});

$('welcomeSignInButton')?.addEventListener('click',()=>{
  $('accountDialog')?.close();
  $('signInChoiceDialog')?.showModal();
});
$('createPointsAccountButton')?.addEventListener('click',()=>showAccountEntryStep('register'));
$('backToEntryChoiceButton')?.addEventListener('click',()=>showAccountEntryStep('entry'));

$('phoneRegisterOpenButton')?.addEventListener('click',()=>showPhoneAuth('register'));
$('phoneAuthClose')?.addEventListener('click',()=>$('phoneAuthDialog')?.close());
$('showPhoneRegisterButton')?.addEventListener('click',()=>showPhoneAuth('register'));
$('showPhoneLoginButton')?.addEventListener('click',()=>showPhoneAuth('login'));
$('phoneLoginButton')?.addEventListener('click',phoneLogin);
$('phoneRegisterButton')?.addEventListener('click',phoneRegister);
$('connectGoogleButton')?.addEventListener('click',connectGoogleAccount);

$('savedDetailsButton')?.addEventListener('click',openSavedDetails);
$('saveProfileDetailsButton')?.addEventListener('click',e=>{
  e.preventDefault();
  saveProfileDetails();
});

$('pointsSignInHero')?.addEventListener('click',()=>{
  if(customerSession?.user){
    $('customerAccountButton')?.click();
    return;
  }
  showAccountEntryStep('entry');
  const dialog=$('accountDialog');
  if(dialog && typeof dialog.showModal==='function' && !dialog.open)dialog.showModal();
});

document.querySelectorAll('[data-cart-tab]').forEach(button=>{
  button.addEventListener('click',()=>selectCartTab(button.dataset.cartTab));
});
$('refreshCartOrders')?.addEventListener('click',async()=>{
  const button=$('refreshCartOrders');button.disabled=true;button.textContent='Refreshing…';
  try{await refreshCartOrders(true);}finally{button.disabled=false;button.textContent='Refresh order status';}
});
$('openCart')?.addEventListener('click',()=>{
  renderCart();
  openCart();
});

$('customerAccountButton')?.addEventListener('click',async()=>{
  try{
    if(customerSession?.user){
      await loadCustomerProfile();
    }else{
      showAccountEntryStep('entry');
      updateAccountUI();
    }

    const dialog=$('accountDialog');
    if(!dialog){
      toast('Account window is unavailable.');
      return;
    }

    if(typeof dialog.showModal==='function'){
      if(!dialog.open)dialog.showModal();
    }else{
      dialog.classList.remove('hidden');
      dialog.setAttribute('open','');
    }
  }catch(error){
    console.error('Account open failed',error);
    toast(error?.message||'Could not open account.');
  }
});

$('pointsButton')?.addEventListener('click',async()=>{
  if(!customerSession?.user){
    showAccountEntryStep('entry');
    const dialog=$('accountDialog');
    if(dialog && typeof dialog.showModal==='function' && !dialog.open)dialog.showModal();
    toast('Sign in to view and redeem KBR Points.');
    return;
  }
  await loadCustomerProfile();
  window.location.href='./rewards.html';
});

function legalConsentAccepted(){
  return !!($('registrationLegalConsent')?.checked || $('phoneRegisterLegalConsent')?.checked);
}
function syncLegalConsent(sourceId){
  const checked=$(sourceId)?.checked||false;
  if($('registrationLegalConsent'))$('registrationLegalConsent').checked=checked;
  if($('phoneRegisterLegalConsent'))$('phoneRegisterLegalConsent').checked=checked;
}
function openTerms(){ const d=$('termsDialog'); if(d&&!d.open)d.showModal(); }
function openPrivacy(){ const d=$('privacyDialog'); if(d&&!d.open)d.showModal(); }

$('registrationLegalConsent')?.addEventListener('change',()=>syncLegalConsent('registrationLegalConsent'));
$('phoneRegisterLegalConsent')?.addEventListener('change',()=>syncLegalConsent('phoneRegisterLegalConsent'));

['openTermsFromRegister','openTermsFromPhone','footerTermsButton'].forEach(id=>{
  $(id)?.addEventListener('click',openTerms);
});
['openPrivacyFromRegister','openPrivacyFromPhone','footerPrivacyButton'].forEach(id=>{
  $(id)?.addEventListener('click',openPrivacy);
});
$('termsClose')?.addEventListener('click',()=>$('termsDialog')?.close());
$('termsDone')?.addEventListener('click',()=>$('termsDialog')?.close());
$('privacyClose')?.addEventListener('click',()=>$('privacyDialog')?.close());
$('privacyDone')?.addEventListener('click',()=>$('privacyDialog')?.close());

$('kbrOpenVirtualCard')?.addEventListener('click',()=>{
 if(!customerSession?.user)return;
 window.KBRVirtualCard?.render($('kbrAccountCardHost'),customerProfile,customerSession.user,()=>rpc('kbr_customer_stamp_snapshot'),connectGoogleAccount);
 const d=$('kbrVirtualCardDialog');if(d&&!d.open)d.showModal();
});
$('kbrVirtualCardClose')?.addEventListener('click',()=>$('kbrVirtualCardDialog')?.close());
$('kbrVirtualCardDialog')?.addEventListener('close',()=>$('kbrAccountCardHost')?.replaceChildren());
$('kbrAccountRewards')?.addEventListener('click',()=>{if(customerSession?.user)location.href='./rewards.html';});
$('accountClose')?.addEventListener('click',()=>$('accountDialog')?.close());
$('continueGuestButton')?.addEventListener('click',()=>$('accountDialog')?.close());
$('googleSignInButton')?.addEventListener('click',signInWithGoogle);
$('changeCustomerPasswordOpen')?.addEventListener('click',()=>{
  if(!customerCanChangePassword())return;
  $('accountDialog')?.close();
  $('changeCustomerPasswordStatus').textContent='';
  $('changeCustomerPasswordForm').reset();
  $('changeCustomerPasswordDialog')?.showModal();
});
$('changeCustomerPasswordClose')?.addEventListener('click',()=>{
  if(requiresInitialPasswordChange())return;
  $('changeCustomerPasswordDialog')?.close();
});
$('changeCustomerPasswordDialog')?.addEventListener('cancel',event=>{
  if(requiresInitialPasswordChange())event.preventDefault();
});
$('changeCustomerPasswordForm')?.addEventListener('submit',changeCustomerPassword);
$('kbrCopyCustomerCode')?.addEventListener('click',async()=>{
 const code=customerShortCode(customerSession?.user?.id);
 if(!code)return;
 try{
  await navigator.clipboard.writeText(code);
  toast('Customer code copied.');
 }catch{
  toast('Code: '+code);
 }
});
$('customerSignOutButton')?.addEventListener('click',signOutCustomer);
$('cartButton')?.addEventListener('click',openCart);
document.querySelectorAll('[data-close-cart]').forEach(el=>el.addEventListener('click',closeCart));
$('checkoutButton')?.addEventListener('click',()=>{
  if(!cart.length)return;
  closeCart();

  if(currentShopOpen){
    lockedServiceType='';
    closedPreorderConfigured=false;
    if($('scheduledTime'))$('scheduledTime').value='';
  }

  applyServiceLock();
  updateCheckoutTotals();
  updateServiceFields();
  updateTimingFields();

  if(customerSession?.user){
    if(!$('customerName').value.trim()){
      $('customerName').value=
        customerProfile?.name||
        customerSession.user.user_metadata?.full_name||
        customerSession.user.user_metadata?.name||
        '';
    }

    if(!$('contactNumber').value.trim()&&customerProfile?.phone){
      $('contactNumber').value=customerProfile.phone;
    }

    // Delivery details are restored only by updateServiceFields when Delivery is selected.
  }

  $('checkoutDialog').showModal();
});
$('itemCloseButton')?.addEventListener('click',()=>{
  const dialog=$('itemDialog');
  if(dialog?.open)dialog.close();
});

$('checkoutCloseButton')?.addEventListener('click',()=>{
  const dialog=$('checkoutDialog');
  if(dialog?.open)dialog.close();
});

$('addToCartButton')?.addEventListener('click',e=>{e.preventDefault();addSelected()});
$('qtyMinus')?.addEventListener('click',()=>{$('qtyInput').value=Math.max(1,Number($('qtyInput').value||1)-1)});
$('qtyPlus')?.addEventListener('click',()=>{$('qtyInput').value=Math.min(20,Number($('qtyInput').value||1)+1)});
document.querySelectorAll('input[name="serviceType"]').forEach(el=>el.addEventListener('change',()=>{
  if(currentShopOpen&&$('scheduledTime'))$('scheduledTime').value='';
  updateServiceFields();
}));
$('scheduledTime')?.addEventListener('change',updateTimingFields);
$('deliveryBarangay')?.addEventListener('change',updateDeliveryFee);
$('pointsPaymentToggle')?.addEventListener('click',()=>{
  if(!customerSession?.user){$('accountDialog')?.showModal();return}
  const controls=$('pointsPaymentControls');
  if(controls?.classList.contains('hidden')){
    controls.classList.remove('hidden');
    if(selectedRedeemPoints===0&&maxRedeemBlocks()>0)selectedRedeemPoints=1000;
  }else{
    controls.classList.add('hidden');
    selectedRedeemPoints=0;
  }
  updateCheckoutTotals();
});
$('pointsMinusButton')?.addEventListener('click',()=>{selectedRedeemPoints=Math.max(0,selectedRedeemPoints-1000);updateCheckoutTotals()});
$('pointsPlusButton')?.addEventListener('click',()=>{selectedRedeemPoints=Math.min(maxRedeemBlocks()*1000,selectedRedeemPoints+1000);updateCheckoutTotals()});

$('cashPaymentButton')?.addEventListener('click',()=>setPayment('cash'));
// Mobile payment choices are populated from Manager Settings.
$('placeOrderButton')?.addEventListener('click',e=>{e.preventDefault();placeOrder()});
$('successClose')?.addEventListener('click',()=>$('successDialog')?.close());

let lastAccountResume=0;
let lastSharedMenuRefresh=0,sharedMenuRefreshing=false;
async function refreshSharedMenuIfNeeded(){
  if(document.hidden||sharedMenuRefreshing||Date.now()-lastSharedMenuRefresh<60000)return;
  sharedMenuRefreshing=true;
  try{
    await loadMenu();
    lastSharedMenuRefresh=Date.now();
  }finally{sharedMenuRefreshing=false;}
}
function resumeCustomerApp(){
  if(document.hidden)return;
  const now=Date.now();
  if(now-lastAccountResume<5000)return;
  lastAccountResume=now;
  if(customerSession?.user&&now-lastCartOrdersRefresh>60000)loadCustomerProfile();
  refreshSharedMenuIfNeeded();
  startCartOrdersTimer();
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)stopCartOrdersTimer();
  else resumeCustomerApp();
});
window.addEventListener('focus',resumeCustomerApp);
window.addEventListener('focus',refreshOnlinePromos);
setInterval(()=>{if(!document.hidden)refreshOnlinePromos();},15000);
window.addEventListener('focus',loadPaymentMethods);
setInterval(()=>{if(!document.hidden)loadPaymentMethods();},60000);

loadCart();
renderCart();
setPayment('cash');
loadPaymentMethods();
const initialCustomerAuth=initCustomerAuth().catch(error=>console.warn('Customer auth initialization failed',error));
loadDeliveryZones();
refreshSharedMenuIfNeeded();
setInterval(()=>{if(!document.hidden)refreshSharedMenuIfNeeded();},60000);

if('serviceWorker' in navigator){
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('./online-sw.js?v=tall-drinks-v1',{scope:'./online'})
      .catch(error=>console.warn('Online PWA worker registration failed',error));
  });
}


function handleOnlineHashTarget(){
  const target=window.location.hash;
  if(target==='#register'){
    initialCustomerAuth.then(()=>{
      if(customerSession?.user){$('customerAccountButton')?.click();}
      else {
        showAccountEntryStep('register');
        const dialog=$('accountDialog');if(dialog&&!dialog.open)dialog.showModal();
      }
      history.replaceState(null,'',window.location.pathname+window.location.search);
    });
  }else if(target==='#cart'){
    setTimeout(()=>{
      renderCart();
      openCart();
      history.replaceState(null,'',window.location.pathname+window.location.search);
    },250);
  }else if(target==='#account'){
    setTimeout(()=>{
      $('customerAccountButton')?.click();
      history.replaceState(null,'',window.location.pathname+window.location.search);
    },250);
  }
}
window.addEventListener('load',handleOnlineHashTarget);


function handleLegalHash(){
  if(window.location.hash==='#terms'){
    setTimeout(()=>{ openTerms(); history.replaceState(null,'',window.location.pathname+window.location.search); },250);
  }else if(window.location.hash==='#privacy'){
    setTimeout(()=>{ openPrivacy(); history.replaceState(null,'',window.location.pathname+window.location.search); },250);
  }
}
window.addEventListener('load',handleLegalHash);
