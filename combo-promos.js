(function(w){'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let modal=null;
const unavailable=(p,size)=>!p||!(p.sizes||[]).includes(size)||p.pricePending||['unavailable','not-available','out-of-stock'].includes(p.availability)||(p.sizeUnavailable?.standard||[]).includes(size);
function fixed(record,menu){
 return (record?.config?.items||[]).map(i=>{
  const p=menu.find(x=>x.productId===i.productId&&x.category===i.category);
  const idx=p?.sizes?.indexOf(i.size)??-1;
  return {...i,unavailable:unavailable(p,i.size)||!!(i.flavor&&(p.flavorUnavailable||[]).includes(i.flavor)),regular:Number(p?.prices?.[idx]||0)};
 });
}
function choiceGroups(record,menu){
 return (record?.config?.choiceGroups||[]).map(g=>({...g,validOptions:(g.options||[]).filter(i=>{const p=menu.find(x=>x.productId===i.productId&&x.category===i.category);return !unavailable(p,i.size)} )}));
}
function art(record){const url=String(record?.config?.imageUrl||'');return /^https:\/\/wkyyuyyfauyhpivebrdg\.supabase\.co\/storage\/v1\/object\/public\/kbr-promo-tiles\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/.test(url)?url:''}
function tiles(records,menu){
 return records.filter(x=>x.kind==='fixed_combo').map(p=>{
  const selection=fixed(p,menu),groups=choiceGroups(p,menu),blocked=selection.some(x=>x.unavailable)||groups.some(g=>g.validOptions.length<2);
  const theme=['fruit','dark','gold'].includes(p.config?.tileStyle)?p.config.tileStyle:'fruit';
  const palette=theme==='dark'?'linear-gradient(125deg,#164b37,#1c8e64)':theme==='gold'?'linear-gradient(125deg,#ffb541,#f8e795)':'linear-gradient(125deg,#f2444f,#ffb53b)';
  const image=art(p),visible=selection.concat(groups.flatMap(x=>x.validOptions)).slice(0,4);
  const pictures=image?'<img src="'+esc(image)+'" alt="Promo artwork" style="width:100%;height:100%;object-fit:cover">':visible.map(x=>{const product=menu.find(y=>y.productId===x.productId);const src=String(product?.image||'');return /^(https:\/\/|images\/)/.test(src)?'<img src="'+esc(src)+'" alt="" style="width:26%;height:119px;object-fit:contain">':'<span style="font-size:44px">'+(x.food?'🍟':'🥤')+'</span>'}).join('');
  const regular=selection.reduce((n,x)=>n+Number(x.regular)*Number(x.quantity||1),0)+groups.reduce((n,g)=>n+g.choose*Math.min(...g.validOptions.map(x=>Number(menu.find(p=>p.productId===x.productId)?.prices?.[menu.find(p=>p.productId===x.productId)?.sizes?.indexOf(x.size)]||0))),0);
  const saved=Math.max(0,regular-Number(p.config.price||0));
  return '<button class="fruit-tile" type="button" data-combo-id="'+esc(p.id)+'" '+(blocked?'disabled title="One or more products are unavailable"':'')+'>'
   +'<div class="fruit-promo-scene" style="height:154px;min-height:154px;display:flex;align-items:center;justify-content:center;background:'+palette+'">'
   +(pictures||'<span style="font-size:65px">🥤🍟</span>')+(saved?'<span class="fruit-savings-badge">SAVE FROM ₱'+saved.toFixed(2)+'</span>':'')+'</div>'
   +'<div class="fruit-tile-copy"><span class="fruit-promo-name">'+esc(p.title)+'</span><span class="fruit-promo-subtitle">'+esc(p.description)+'</span>'
   +'<span style="font-weight:850;font-size:23px">Only ₱'+Number(p.config.price).toFixed(2)+'</span>'
   +'<span class="fruit-tile-cta">'+(blocked?'Temporarily unavailable':groups.length?'Choose your drinks →':'Tap to choose combo →')+'</span></div></button>';
 }).join('');
}
function bind(root,records,menu,onAdd){
 root.querySelectorAll('[data-combo-id]').forEach(b=>b.onclick=()=>{
  const promo=records.find(p=>p.id===b.dataset.comboId&&p.kind==='fixed_combo');
  if(!promo)return;
  const selection=fixed(promo,menu),groups=choiceGroups(promo,menu);
  if(selection.some(x=>x.unavailable)||groups.some(g=>g.validOptions.length<2))return;
  let selected=groups.map(()=>[]);
  if(!modal){modal=document.createElement('div');modal.className='fruit-overlay';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');document.body.append(modal);modal.addEventListener('click',e=>{if(e.target===modal)close()})}
  function paint(){
    const ready=groups.every((g,i)=>selected[i].length===Number(g.choose));
    modal.innerHTML='<div class="fruit-panel"><div class="fruit-head"><h2>'+esc(promo.title)+'</h2><button class="fruit-close" data-close aria-label="Close">×</button></div><p>'+esc(promo.description)+'</p>'
    +selection.map(x=>'<div class="fruit-row"><span style="font-size:30px">'+(x.food?'🍽️':'🥤')+'</span><div><b>'+esc(x.quantity+' × '+x.name)+'</b><br><small>'+esc(x.size)+'</small></div></div>').join('')
    +groups.map((g,i)=>'<section style="margin:18px 0;padding:12px;border-radius:12px;background:#f9f0e3"><h3>Choose any '+g.choose+' · '+esc(g.category||'Drinks')+'</h3><p>Selected '+selected[i].length+' / '+g.choose+' · '+esc(g.size||'')+' · Repeats allowed</p>'
      +g.validOptions.map((x,k)=>{const n=selected[i].filter(v=>v===k).length;return '<div class="fruit-row"><span>🥤</span><b>'+esc(x.name)+'</b><div class="fruit-qty"><button data-minus="'+i+':'+k+'" '+(!n?'disabled':'')+'>−</button><strong>'+n+'</strong><button data-plus="'+i+':'+k+'" '+(selected[i].length>=g.choose?'disabled':'')+'>+</button></div></div>'}).join('')+'</section>').join('')
    +'<div class="fruit-foot"><strong>Combo total: ₱'+Number(promo.config.price).toFixed(2)+'</strong><button type="button" data-add '+(!ready?'disabled':'')+'>Add Complete Combo</button></div></div>';
    modal.querySelector('[data-close]').onclick=close;
    modal.querySelectorAll('[data-minus]').forEach(btn=>btn.onclick=()=>{const [i,k]=btn.dataset.minus.split(':').map(Number);const pos=selected[i].indexOf(k);if(pos>=0)selected[i].splice(pos,1);paint()});
    modal.querySelectorAll('[data-plus]').forEach(btn=>btn.onclick=()=>{const [i,k]=btn.dataset.plus.split(':').map(Number);if(selected[i].length<Number(groups[i].choose))selected[i].push(k);paint()});
    modal.querySelector('[data-add]').onclick=()=>{
      if(!ready)return;
      const selections=groups.flatMap((g,i)=>selected[i].map(k=>({groupIndex:i,productId:g.validOptions[k].productId,size:g.validOptions[k].size})));
      if(onAdd(promo,selections)!==false)close();
    };
  }
  modal.classList.add('active');paint();
 });
}
function close(){modal?.classList.remove('active')}
w.KBRComboPromo={tiles,bind,close};
})(window);