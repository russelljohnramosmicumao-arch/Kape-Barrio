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
function open(kind){
 let m=document.getElementById('kbrSpecialPromoModal');
 if(!m){m=document.createElement('div');m.id='kbrSpecialPromoModal';m.className='kbr-special-overlay';m.setAttribute('role','presentation');document.body.appendChild(m);m.addEventListener('click',e=>{if(e.target===m)close()});}
 const christmas=kind==='christmas';
 m.innerHTML='<section class="kbr-special-dialog" role="dialog" aria-modal="true" aria-label="'+(christmas?'Christmas Frappe Day':'KBR Rewards Welcome Voucher')+'"><button class="kbr-special-close" type="button" aria-label="Close">×</button>'+
 (christmas?'<h2>🎄 Choose your size</h2><div class="kbr-christmas-sizes"><button type="button" class="kbr-christmas-size" data-kbr-xmas-size="16" aria-pressed="false"><strong>SAVE UP TO ₱109</strong><span>2 × 16 oz</span><small>With ice cream</small></button><button type="button" class="kbr-christmas-size" data-kbr-xmas-size="22" aria-pressed="false"><strong>SAVE UP TO ₱99</strong><span>2 × 22 oz</span><small>With ice cream</small></button></div><p id="kbrXmasSelection" aria-live="polite">Choose a size to preview your offer.</p><p class="kbr-special-fine">December 24–25 only. Checkout is not yet activated.</p>':
 '<h2>🎁 KBR Rewards Welcome BOGO</h2><p>Register as a new KBR Rewards member to qualify for a one-time <strong>Buy 1, Get 1 FREE</strong> voucher on a future visit.</p><p>Buy any eligible drink, get the <strong>exact same drink, size, and included options</strong> free. Voucher validation and redemption must be activated before this offer can be claimed.</p><a href="rewards.html">Open KBR Rewards</a><p class="kbr-special-fine">Registration alone does not yet create a redeemable voucher.</p>')+'</section>';
 m.querySelector('.kbr-special-close').onclick=close;
 if(christmas)m.querySelectorAll('[data-kbr-xmas-size]').forEach(btn=>btn.onclick=()=>{m.querySelectorAll('[data-kbr-xmas-size]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));m.querySelector('#kbrXmasSelection').textContent='Selected: 2 × '+btn.dataset.kbrXmasSize+' oz with ice cream. Flavor selection and checkout will be available when the promotion is activated.';});m.classList.add('active');m.querySelector('.kbr-special-close').focus();
}
function close(){document.getElementById('kbrSpecialPromoModal')?.classList.remove('active')}
function mount(root){
 style();if(!root||!root.isConnected)return;
 const grid=document.createElement('div');grid.className='kbr-special-tiles';grid.innerHTML=
 '<button class="kbr-special-btn christmas" type="button" data-kbr-seasonal="christmas" aria-label="Christmas frappes: save up to 109 pesos, buy two now"><img src="images/christmas-frappe-promo-tile.png" alt="Save up to ₱109 — Buy 2 now"></button>'+
 '<button class="kbr-special-btn welcome" type="button" data-kbr-seasonal="welcome"><span class="kbr-special-label">🎁 New members</span><span class="kbr-special-name">Welcome Buy 1, Get 1 FREE</span><span class="kbr-special-price">ANY DRINK · SAME DRINK & SIZE</span><span class="kbr-special-note">Join KBR Rewards · One-time welcome voucher · Next visit</span><span class="kbr-special-action">View Welcome Reward →</span></button>';
 root.prepend(grid);
 grid.querySelectorAll('[data-kbr-seasonal]').forEach(btn=>btn.addEventListener('click',()=>open(btn.dataset.kbrSeasonal)));
}
w.KBRSeasonalPromos={mount,open,close};
})(window);