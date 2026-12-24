(function(w){'use strict';
const STYLE_ID='kbr-seasonal-promos-style';
function style(){
 if(document.getElementById(STYLE_ID))return;
 const st=document.createElement('style');st.id=STYLE_ID;
 st.textContent=`.kbr-special-tiles{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:4px 0 18px}.kbr-special-btn{position:relative;min-height:184px;border:2px solid #dfccac;border-radius:21px;padding:18px;text-align:left;font:inherit;color:#fff;cursor:pointer;box-shadow:0 7px 17px #533b2330;display:flex;flex-direction:column;align-items:flex-start;gap:7px;transition:transform .16s,box-shadow .16s}.kbr-special-btn:focus-visible{outline:4px solid #dca73c;outline-offset:3px}.kbr-special-btn:active{transform:scale(.985)}.kbr-special-btn.christmas{background:radial-gradient(circle at 85% 12%,#d74747 0,transparent 42%),linear-gradient(135deg,#174d37,#126143)}.kbr-special-btn.welcome{background:radial-gradient(circle at 86% 17%,#eea953 0,transparent 43%),linear-gradient(135deg,#733d1d,#a96c30)}.kbr-special-btn .kbr-special-label{font-weight:850;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#fff0ca}.kbr-special-btn .kbr-special-name{font-weight:900;font-size:clamp(20px,2.7vw,28px);line-height:1.1}.kbr-special-btn .kbr-special-price{font-size:19px;font-weight:850;color:#ffdf87}.kbr-special-btn .kbr-special-note{font-size:12px;opacity:.93;line-height:1.4}.kbr-special-btn .kbr-special-action{margin-top:auto;background:#ffefcb;color:#50311d;border-radius:50px;padding:8px 13px;font-size:12px;font-weight:850}.kbr-special-overlay{position:fixed;inset:0;background:#221b17ad;z-index:99999;display:none;align-items:center;justify-content:center;padding:20px}.kbr-special-overlay.active{display:flex}.kbr-special-dialog{width:min(440px,100%);background:#fffaf3;color:#493321;border-radius:23px;box-shadow:0 14px 48px #0005;padding:24px;display:flex;flex-direction:column;gap:12px}.kbr-special-dialog h2{margin:0;color:#214a32;font-size:23px}.kbr-special-dialog p{margin:0;line-height:1.55}.kbr-special-dialog .kbr-special-close{align-self:flex-end;border:0;background:#a12728;color:#fff;border-radius:50%;width:39px;height:39px;font-size:23px;cursor:pointer}.kbr-special-dialog a{display:block;text-decoration:none;text-align:center;padding:13px 16px;background:#1d674a;color:#fff;border-radius:12px;font-weight:800}.kbr-special-fine{font-size:12px;color:#765e4a}@media(max-width:650px){.kbr-special-tiles{grid-template-columns:1fr}.kbr-special-btn{min-height:168px}}`;
 st.textContent += `
.kbr-special-tiles{align-items:start}
.kbr-special-btn.christmas{padding:0;min-height:0;max-width:340px;width:100%;overflow:hidden;border:0;background:#fff4eb;border-radius:16px;box-shadow:0 4px 12px #533b2325;justify-self:start}
.kbr-special-btn.christmas img{width:100%;height:auto;aspect-ratio:4/3;display:block;object-fit:contain}
.kbr-christmas-sizes{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:10px 0}
.kbr-christmas-size{background:#fff1ed;border:2px solid #e9aba6;border-radius:16px;padding:18px 8px;min-height:118px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:8px;color:#4e2724;font:inherit}
.kbr-christmas-size strong{color:#bf1c2b;font-size:24px;line-height:1.1;font-weight:900}
.kbr-christmas-size span{font-weight:800;font-size:20px}.kbr-christmas-size small{font-size:13px}
.kbr-christmas-size[aria-pressed="true"]{border-color:#b71d2c;box-shadow:0 0 0 2px #b71d2c;background:#ffdfd9}
.kbr-christmas-size:focus-visible{outline:3px solid #723f38;outline-offset:3px}
@media(max-width:650px){.kbr-special-btn.christmas{max-width:300px;justify-self:center}.kbr-christmas-size strong{font-size:20px}}`;
 document.head.appendChild(st);
}

const OFFER={16:{price:149,max:109},22:{price:199,max:99}};
const NAMES=['Frappe de Choco','Frappe de Taro','Matcha Frappe','Frappe Macchiato','Frappuccino','Cookies de Crema','Mekus de Berries','Mango Smoothie','Familia de Verde','Mango Strawberry Smoothie'];
const SHOW_WELCOME=false;
const testMode=new URLSearchParams(w.location.search).get('christmas-test')==='1';
const PROMO_ID='christmas-frappe-2026';
let menuProvider=()=>[], orderProvider=()=>false, addToCart=()=>false, state=null;
const canProceed=()=>testMode||orderProvider();
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'₱'+Number(n).toLocaleString('en-PH',{maximumFractionDigits:2});
function additionalStyle(){
 if(document.getElementById('kbr-xmas-test-styles'))return;const st=document.createElement('style');st.id='kbr-xmas-test-styles';
 st.textContent=`.kbr-special-dialog{max-height:92vh;overflow:auto}.kbr-special-dialog.xmas-test{width:min(600px,100%)}.kbr-xmas-test-tag{background:#fff0bd;color:#624500;font-weight:800;font-size:12px;border-radius:8px;padding:8px 11px}.kbr-xmas-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.kbr-xmas-product{border:1px solid #e8d3c9;border-radius:12px;padding:10px;display:flex;align-items:center;flex-direction:column;gap:8px;text-align:center;background:white}.kbr-xmas-product img{width:100%;height:90px;object-fit:contain}.kbr-xmas-product b{font-size:14px;line-height:1.2;min-height:34px}.kbr-xmas-qty{display:flex;gap:10px;align-items:center}.kbr-xmas-qty button,.kbr-xmas-back{color:#66372e;background:#fff4e8;border:1px solid #d7a798;border-radius:10px;min-width:36px;min-height:36px;font:inherit;cursor:pointer}.kbr-xmas-qty button:disabled,.kbr-xmas-next:disabled{opacity:.45;cursor:not-allowed}.kbr-xmas-next{background:#bc1b2c;color:#fff;font:inherit;font-weight:850;border:0;border-radius:12px;padding:13px;cursor:pointer}.kbr-xmas-nav{display:flex;gap:10px;justify-content:space-between;align-items:center;position:sticky;bottom:0;background:#fffaf3;padding:10px 0}.kbr-xmas-total{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #e4c5b9;padding:12px 0;font-size:21px}.kbr-xmas-payment{display:flex;flex-wrap:wrap;gap:8px}.kbr-xmas-payment button{flex:1;border:1px solid #dfb2a3;background:#fff4ed;color:#66372e;border-radius:10px;padding:12px 8px;font-weight:750}.kbr-xmas-payment button[aria-pressed=true]{border:2px solid #be2432;background:#ffe0da}.kbr-xmas-row{display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #ecd9ce;padding:8px 0}.kbr-xmas-row img{width:50px;height:65px;object-fit:contain}.kbr-xmas-row span{flex:1}.kbr-xmas-row strong{text-align:right}.kbr-special-tiles{grid-template-columns:minmax(0,340px)}@media(min-width:651px){.kbr-xmas-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}`;
 document.head.appendChild(st);
}
function promoImage(p){
 const raw=String(p.image||'').trim();
 // The shared menu now uses absolute KBR image URLs as well as older relative paths.
 try{
  if(raw&&(/^(?:\.\/)?images\//.test(raw)||raw.startsWith('/images/')||/^https:\/\//i.test(raw))){
   const url=new URL(raw,'https://kape-barrio.pages.dev/');
   if(url.origin==='https://kape-barrio.pages.dev'&&url.pathname.startsWith('/images/'))return url.href;
  }
 }catch(_){}
 return p.name==='Mango Strawberry Smoothie'?'images/mango-strawberry-smoothie-v2.png':'';
}
function variant(p,size){
 const s=size+' oz w/ ice cream',i=(p?.sizes||[]).indexOf(s),price=Number(p?.prices?.[i]);
 if(!p||p.category!=='Frappe & Smoothies'||i<0||p.pricePending||['unavailable','not-available','out-of-stock'].includes(p.availability)||(p.sizeUnavailable?.standard||[]).includes(s)||!Number.isFinite(price)||price<=0)return null;
 return {id:p.productId||p.name,name:p.name,size:s,regular:price,image:promoImage(p)};
}
function options(size){const menu=menuProvider()||[];return NAMES.map(n=>variant(menu.find(p=>p.name===n&&p.category==='Frappe & Smoothies'),size)).filter(Boolean)}
function modal(){
 let m=document.getElementById('kbrSpecialPromoModal');
 if(!m){m=document.createElement('div');m.id='kbrSpecialPromoModal';m.className='kbr-special-overlay';m.setAttribute('role','presentation');document.body.appendChild(m);m.addEventListener('click',e=>{if(e.target===m)close()});}
 return m;
}
function shell(title,body){
 const m=modal();
 m.innerHTML='<section class="kbr-special-dialog'+(testMode?' xmas-test':'')+'" role="dialog" aria-modal="true" aria-label="Christmas Frappe Special"><button class="kbr-special-close" type="button" aria-label="Close">×</button>'+(testMode?'<div class="kbr-xmas-test-tag">TEST CHECKOUT · No real order or payment</div>':'')+'<h2>'+esc(title)+'</h2>'+body+'</section>';
 m.querySelector('.kbr-special-close').onclick=close;m.classList.add('active');return m;
}
function sizes(){
 const m=shell('🎄 Choose your size','<div class="kbr-christmas-sizes">'+Object.keys(OFFER).map(s=>'<button type="button" class="kbr-christmas-size" data-size="'+s+'"><strong>SAVE UP TO '+money(OFFER[s].max)+'</strong><span>2 × '+s+' oz</span><small>With ice cream</small></button>').join('')+'</div><p id="kbrXmasSelection" aria-live="polite">'+(testMode?'Choose a size to begin the test order.':orderProvider()?'Choose a size to select your two drinks.':'Coming soon · December 24–25. Ordering is not yet open.')+'</p>');
 m.querySelectorAll('[data-size]').forEach(btn=>btn.onclick=()=>{const size=btn.dataset.size;if(!OFFER[size])return;if(canProceed()){state={size,picks:[],payment:''};flavors()}else{m.querySelectorAll('[data-size]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));m.querySelector('#kbrXmasSelection').textContent='Selected: 2 × '+size+' oz with ice cream. Available December 24–25.';}});
}
function flavors(){
 if(!canProceed()||!state){sizes();return;}
 const opts=options(state.size);state.picks=state.picks.filter(id=>opts.some(p=>p.id===id));
 const count=state.picks.length;
 const m=shell('Choose any 2 frappes','<p><strong>'+state.size+' oz with ice cream</strong> · Selected '+count+' / 2</p><p>You may choose the same flavor twice.</p>'+(opts.length?'<div class="kbr-xmas-grid">'+opts.map((p,k)=>{const n=state.picks.filter(id=>id===p.id).length;return '<div class="kbr-xmas-product">'+(p.image?'<img src="'+esc(p.image)+'" alt="">':'')+'<b>'+esc(p.name)+'</b><div class="kbr-xmas-qty"><button type="button" data-minus="'+k+'" aria-label="Remove '+esc(p.name)+'"'+(!n?' disabled':'')+'>−</button><strong>'+n+'</strong><button type="button" data-plus="'+k+'" aria-label="Add '+esc(p.name)+'"'+(count>=2?' disabled':'')+'>+</button></div></div>'}).join('')+'</div>':'<p>No eligible flavors currently available. Refresh the menu and try again.</p>')+'<div class="kbr-xmas-nav"><button type="button" class="kbr-xmas-back" data-back>Change size</button><button type="button" class="kbr-xmas-next" data-review'+(count!==2?' disabled':'')+'>Review order</button></div>');
 m.querySelector('[data-back]').onclick=sizes;
 m.querySelectorAll('[data-plus]').forEach(b=>b.onclick=()=>{const p=opts[Number(b.dataset.plus)];if(p&&state.picks.length<2){state.picks.push(p.id);flavors()}});
 m.querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>{const p=opts[Number(b.dataset.minus)],i=state.picks.indexOf(p?.id);if(i>=0){state.picks.splice(i,1);flavors()}});
 m.querySelector('[data-review]').onclick=()=>{if(state.picks.length===2)review()};
}
function snapshot(){
 if(!canProceed()||!state||state.picks.length!==2)return null;
 const opts=options(state.size),items=state.picks.map(id=>opts.find(p=>p.id===id));if(items.some(p=>!p))return null;
 return {items,price:OFFER[state.size].price,savings:Math.max(0,items.reduce((n,p)=>n+p.regular,0)-OFFER[state.size].price)};
}
function review(){
 const v=snapshot();if(!v){flavors();return;}
 const m=shell('Review your order',v.items.map(p=>'<div class="kbr-xmas-row">'+(p.image?'<img src="'+esc(p.image)+'" alt="">':'')+'<span><b>'+esc(p.name)+'</b><br><small>'+esc(p.size)+'</small></span></div>').join('')+'<p><b>You save '+money(v.savings)+'</b> on your selected flavors.</p><div class="kbr-xmas-total"><b>Promo total</b><strong>'+money(v.price)+'</strong></div><div class="kbr-xmas-nav"><button type="button" class="kbr-xmas-back" data-back>Change drinks</button><button type="button" class="kbr-xmas-next" data-checkout>'+(testMode?'Checkout':'Add to Cart')+'</button></div>');
 m.querySelector('[data-back]').onclick=flavors;m.querySelector('[data-checkout]').onclick=()=>{if(testMode){payment();return;}const current=snapshot();if(!current){sizes();return;}if(addToCart(current,state.size)!==false)close();};
}
function payment(){
 const v=snapshot();if(!v){flavors();return;}
 const m=shell('Choose payment method','<p>2 × '+esc(state.size)+' oz with ice cream</p><div class="kbr-xmas-total"><b>Amount due</b><strong>'+money(v.price)+'</strong></div><div class="kbr-xmas-payment">'+['Cash','GCash','Pay Later'].map(p=>'<button type="button" data-payment="'+p+'" aria-pressed="'+String(state.payment===p)+'">'+p+'</button>').join('')+'</div><p class="kbr-special-fine">This is a simulation. No money, phone number, or payment details are collected.</p><div class="kbr-xmas-nav"><button class="kbr-xmas-back" type="button" data-back>Back</button><button type="button" class="kbr-xmas-next" data-complete'+(!state.payment?' disabled':'')+'>Complete test order</button></div>');
 m.querySelector('[data-back]').onclick=review;m.querySelectorAll('[data-payment]').forEach(b=>b.onclick=()=>{state.payment=b.dataset.payment;payment()});m.querySelector('[data-complete]').onclick=()=>{if(state.payment&&snapshot())complete()};
}
function complete(){
 const v=snapshot();if(!v){flavors();return;}
 const m=shell('✓ Test order completed','<p>2 × '+esc(state.size)+' oz · '+money(v.price)+' · '+esc(state.payment)+'</p><p>Nothing was sent to the barista app, inventory, sales or payment systems.</p><button type="button" class="kbr-xmas-next" data-done>Done</button>');
 m.querySelector('[data-done]').onclick=close;
}
function open(kind){if(kind==='christmas'){style();additionalStyle();state=null;sizes()}else if(SHOW_WELCOME&&kind==='welcome'){style();const m=shell('🎁 KBR Rewards Welcome BOGO','<p>Register as a new KBR Rewards member to qualify for a one-time <strong>Buy 1, Get 1 FREE</strong> voucher on a future visit.</p><p>Buy any eligible drink, get the <strong>exact same drink, size, and included options</strong> free. Voucher validation and redemption must be activated before this offer can be claimed.</p><a href="rewards.html">Open KBR Rewards</a><p class="kbr-special-fine">Registration alone does not yet create a redeemable voucher.</p>');}}
function close(){document.getElementById('kbrSpecialPromoModal')?.classList.remove('active');state=null}
function mount(root,config={}){
 style();additionalStyle();if(!root||!root.isConnected)return;if(typeof config.menu==='function')menuProvider=config.menu;if(typeof config.orderingEnabled==='function')orderProvider=config.orderingEnabled;if(typeof config.onAdd==='function')addToCart=config.onAdd;
 root.querySelector('.kbr-special-tiles')?.remove();if(!testMode&&!config.visible&&!SHOW_WELCOME)return;
 const grid=document.createElement('div');grid.className='kbr-special-tiles';grid.innerHTML=(testMode||config.visible)?'<button class="kbr-special-btn christmas" type="button" data-kbr-seasonal="christmas" aria-label="Christmas frappes: save up to 109 pesos, buy two now"><img src="images/christmas-frappe-promo-tile.png" alt="Save up to ₱109 — Buy 2 now">'+(!testMode&&!orderProvider()?'<span style="display:block;width:100%;background:#7c3f35;color:white;text-align:center;padding:8px;font-weight:800">COMING SOON · DEC 24–25</span>':'')+(testMode?'<span style="display:block;width:100%;background:#fff0bd;color:#624500;text-align:center;padding:8px;font-weight:800">TEST CHECKOUT</span>':'')+'</button>':'';
 if(SHOW_WELCOME)grid.innerHTML+='<button class="kbr-special-btn welcome" type="button" data-kbr-seasonal="welcome"><span class="kbr-special-label">🎁 New members</span><span class="kbr-special-name">Welcome Buy 1, Get 1 FREE</span><span class="kbr-special-price">ANY DRINK · SAME DRINK & SIZE</span><span class="kbr-special-note">Join KBR Rewards · One-time welcome voucher · Next visit</span><span class="kbr-special-action">View Welcome Reward →</span></button>';
 root.prepend(grid);grid.querySelectorAll('[data-kbr-seasonal]').forEach(btn=>btn.onclick=()=>open(btn.dataset.kbrSeasonal));
}
w.KBRSeasonalPromos={mount,open,close};
})(window);
