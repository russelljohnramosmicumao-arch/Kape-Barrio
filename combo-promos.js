(function(w){'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
let modal=null;
function options(record,menu){
 const items=record?.config?.items||[];
 return items.flatMap(i=>{
  const p=menu.find(x=>x.productId===i.productId&&x.category===i.category);
  const ix=p?.sizes?.indexOf(i.size)??-1;
  const unavailable=!p||ix<0||p.pricePending||['unavailable','not-available','out-of-stock'].includes(p.availability)||(p.sizeUnavailable?.standard||[]).includes(i.size)||(i.flavor&&(p.flavorUnavailable||[]).includes(i.flavor));
  return [{...i,unavailable,regular:Number(p?.prices?.[ix]||0)}];
 });
}
function tiles(records,menu,onAdd){
 const combos=records.filter(x=>x.kind==='fixed_combo');
 return combos.map(p=>{
  const selection=options(p,menu),unavailable=selection.some(x=>x.unavailable);
  const theme=['fruit','dark','gold'].includes(p.config?.tileStyle)?p.config.tileStyle:'fruit';
  const palette=theme==='dark'?'linear-gradient(125deg,#164b37,#1c8e64)':theme==='gold'?'linear-gradient(125deg,#ffb541,#f8e795)':'linear-gradient(125deg,#f2444f,#ffb53b)';
  const pictures=selection.slice(0,4).map(x=>{const product=menu.find(y=>y.productId===x.productId);const image=String(product?.image||'');return image&&(/^(https:\/\/|images\/)/.test(image))?'<img src="'+esc(image)+'" alt="" style="width:26%;height:119px;object-fit:contain;filter:drop-shadow(0 5px 5px #5329144f)">':'<span style="font-size:46px">'+(x.food?'🍟':'🥤')+'</span>';}).join('');
  const regular=selection.reduce((n,x)=>n+Number(x.regular)*Number(x.quantity||1),0);
  const saved=Math.max(0,regular-Number(p.config.price||0));
  return '<button class="fruit-tile" type="button" data-combo-id="'+esc(p.id)+'" '+(unavailable?'disabled title="An included product is unavailable"':'')+'>'
  +'<div class="fruit-promo-scene" style="height:154px;min-height:154px;display:flex;align-items:center;justify-content:center;background:'+palette+'">'+(pictures||'<span style="font-size:65px">🥤🍟</span>')+(saved?'<span class="fruit-savings-badge">SAVE ₱'+saved.toFixed(2)+'</span>':'')+'</div>'
  +'<div class="fruit-tile-copy"><span class="fruit-promo-name">'+esc(p.title)+'</span><span class="fruit-promo-subtitle">'+esc(p.description)+'</span>'
  +'<span style="font-weight:850;font-size:23px">₱'+Number(p.config.price).toFixed(2)+'</span>'
  +'<span class="fruit-tile-cta">'+(unavailable?'Temporarily unavailable':'Tap to choose combo →')+'</span></div></button>';
 }).join('');
}
function bind(root,records,menu,onAdd){
 root.querySelectorAll('[data-combo-id]').forEach(b=>b.onclick=()=>{
  const p=records.find(x=>x.id===b.dataset.comboId);
  if(!p)return;
  const selection=options(p,menu);
  if(selection.some(x=>x.unavailable))return;
  if(!modal){modal=document.createElement('div');modal.className='fruit-overlay';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');document.body.append(modal);modal.addEventListener('click',e=>{if(e.target===modal)close()});}
  modal.innerHTML='<div class="fruit-panel"><div class="fruit-head"><h2>'+esc(p.title)+'</h2><button type="button" class="fruit-close" data-close aria-label="Close">×</button></div>'
   +'<p>'+esc(p.description)+'</p><div>'+selection.map(x=>'<div class="fruit-row"><span style="font-size:30px">'+(x.food?'🍽️':'🥤')+'</span><div><strong>'+esc(x.quantity+' × '+x.name)+'</strong><br><small>'+esc(x.size+(x.flavor?' · '+x.flavor:''))+'</small></div></div>').join('')+'</div>'
   +'<div class="fruit-foot"><strong>Total: ₱'+Number(p.config.price).toFixed(2)+'</strong><button type="button" data-add>Add complete combo</button></div></div>';
  modal.querySelector('[data-close]').onclick=close;
  modal.querySelector('[data-add]').onclick=()=>{if(onAdd(p)!==false)close()};
  modal.classList.add('active');
 });
}
function close(){modal?.classList.remove('active')}
w.KBRComboPromo={tiles,bind,close};
})(window);