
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
const authClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{
  auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
});

let session=null;
const $=id=>document.getElementById(id);

function esc(value=''){
  return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[ch]));
}
function attr(value=''){return esc(value)}

function resolveImage(raw=''){
  raw=String(raw||'').trim();
  if(!raw)return '';
  if(/^https?:\/\//i.test(raw)||raw.startsWith('data:'))return raw;
  if(raw.startsWith('./')||raw.startsWith('images/'))return raw;
  if(raw.startsWith('/'))return '.'+raw;
  return `images/${raw}`;
}

async function rpc(name,args={}){
  const response=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`,{
    method:'POST',
    headers:{
      apikey:SUPABASE_KEY,
      Authorization:`Bearer ${session?.access_token||SUPABASE_KEY}`,
      'Content-Type':'application/json'
    },
    body:JSON.stringify(args)
  });
  const text=await response.text();
  let data=null;
  try{data=text?JSON.parse(text):null}catch{data=text}
  if(!response.ok)throw new Error(data?.message||data?.details||'Request failed.');
  return data;
}

function toast(message){
  const el=$('toast');
  el.textContent=message;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t=setTimeout(()=>el.classList.remove('show'),2200);
}


let googleLinkInProgress=false;
async function connectGoogleAccount(){
  if(!authClient||!session?.user){toast('Sign in to connect your email.');return;}
  if(session.user.identities?.some(identity=>identity.provider==='google')){toast('Account already linked.');return;}
  if(googleLinkInProgress)return;
  if(!rememberGoogleLink(session.user.id)){toast('Please allow browser session storage to connect Google safely.');return;}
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


const CATEGORY_ORDER=['Frappe & Smoothies','Coffee Series','Matcha Series','Milk Tea Series','Soda','Floats','Snackies','Ice Cream'];
const REWARD_TIERS={
  bronze:{label:'Bronze',emoji:'🥉',min:1000,max:1500},
  silver:{label:'Silver',emoji:'🥈',min:2000,max:2500},
  gold:{label:'Gold',emoji:'🥇',min:3000,max:3500}
};
const REWARD_MILESTONES=[1000,1500,2000,2500,3000,3500];
let rewardCategory='';
let rewardTier='all';
let rewardsSnapshot=null;

function categoryLabel(name){
  if(name==='Soda')return 'Fruit Soda';
  if(name==='Ice Cream')return 'Ice Creams';
  return name;
}
function tierForPoints(points){
  const value=Number(points||0);
  if(value<=1500)return 'bronze';
  if(value<=2500)return 'silver';
  return 'gold';
}
function rewardsForSelectedTier(items){
  return rewardTier==='all'?items:items.filter(item=>tierForPoints(item.pointCost)===rewardTier);
}
function rewardCategories(items){
  const present=new Set(items.map(x=>x.category).filter(Boolean));
  const ordered=CATEGORY_ORDER.filter(x=>present.has(x));
  return [...ordered,...[...present].filter(x=>!ordered.includes(x))];
}
function renderRewardTiers(){
  const available=availableRewardPoints();
  const options=[{id:'all',label:'All Tiers',emoji:'🎁'},...Object.entries(REWARD_TIERS).map(([id,tier])=>({
    id,label:tier.label,emoji:tier.emoji,required:tier.min
  }))];
  $('rewardTierBar').innerHTML=options.map(tier=>{
    const status=tier.required&&available<tier.required?' · Locked':'';
    return `<button type="button" class="reward-tier-button ${rewardTier===tier.id?'active':''}" data-tier="${tier.id}" aria-pressed="${rewardTier===tier.id}">${tier.emoji} ${tier.label}${status}</button>`;
  }).join('');
  $('rewardTierBar').querySelectorAll('[data-tier]').forEach(button=>{
    button.addEventListener('click',()=>{
      rewardTier=button.dataset.tier;
      rewardCategory='';
      renderRewardBrowser();
    });
  });
}
function renderRewardCategories(items){
  const cats=rewardCategories(items);
  if(!cats.includes(rewardCategory))rewardCategory=cats[0]||'';
  $('rewardCategoryBar').innerHTML=cats.map(cat=>`
    <button class="reward-category-button ${cat===rewardCategory?'active':''}" data-reward-category="${attr(cat)}" type="button" aria-pressed="${cat===rewardCategory}">${esc(categoryLabel(cat))}</button>
  `).join('');
  $('rewardCategoryBar').querySelectorAll('[data-reward-category]').forEach(btn=>{
    btn.addEventListener('click',()=>{
      rewardCategory=btn.dataset.rewardCategory;
      renderRewardBrowser();
    });
  });
}
function renderRewardProgress(){
  const available=availableRewardPoints();
  const next=REWARD_MILESTONES.find(goal=>goal>available);
  const goal=next||3500;
  const pct=next?Math.min(100,available/goal*100):100;
  const fill=$('rewardProgressFill');
  if(fill)fill.style.width=pct.toFixed(2)+'%';
  const track=$('rewardProgressTrack');
  if(track){
    track.setAttribute('aria-valuemax',String(goal));
    track.setAttribute('aria-valuenow',String(Math.min(available,goal)));
    track.setAttribute('aria-label',available.toLocaleString('en-PH')+' of '+goal.toLocaleString('en-PH')+' points');
  }
  $('rewardProgressGoal').textContent=goal.toLocaleString('en-PH')+' points 🎁';
  const label=tierForPoints(goal);
  const tier=REWARD_TIERS[label];
  $('rewardProgressMessage').textContent=next
    ? 'Only '+(next-available).toLocaleString('en-PH')+' more points to unlock more '+tier.label+' rewards!'
    : 'All reward levels available! Choose your FREE drink.';
  $('rewardProgressIcon').textContent=next?tier.emoji:'🎁';
}
function renderRewardBrowser(){
  const items=Array.isArray(rewardsSnapshot?.eligible)?rewardsSnapshot.eligible:[];
  renderRewardTiers();
  const selected=rewardsForSelectedTier(items).filter(item=>!$('kbrAffordableOnly')?.checked||(Number(item.pointCost)>0&&Number(item.pointCost)<=availableRewardPoints()));
  renderRewardCategories(selected);
  renderRewardItems(selected);
}
function rewardsGroupedCartCount(){
  return rewardCart().length;
}


function availableRewardPoints(){
  const raw=Number(rewardsSnapshot?.points||0);
  const reserved=rewardPointsReserved();
  return Math.max(0,raw-reserved);
}

function updateRewardsHeader(){
  const raw=Number(rewardsSnapshot?.points||0);
  const reserved=rewardPointsReserved();
  const available=Math.max(0,raw-reserved);
  const count=rewardsGroupedCartCount();

  if($('rewardsHeaderPoints'))$('rewardsHeaderPoints').textContent=available.toLocaleString('en-PH');
  if($('pointsBalance'))$('pointsBalance').textContent=available.toLocaleString('en-PH');
  if($('rewardsCartCount'))$('rewardsCartCount').textContent=String(count);
  renderRewardProgress();
}
function animateRewardToCart(card,onArrive){
  const img=card?.querySelector('img');
  const cartButton=$('rewardsCartButton');
  if(!img||!cartButton||!img.src){
    onArrive?.();
    return;
  }

  const src=img.getBoundingClientRect();
  const dst=cartButton.getBoundingClientRect();

  const flyer=document.createElement('img');
  flyer.src=img.src;
  flyer.className='reward-fly-to-cart';
  Object.assign(flyer.style,{
    left:`${src.left}px`,
    top:`${src.top}px`,
    width:`${src.width}px`,
    height:`${src.height}px`,
    transform:'translate3d(0,0,0) scale(1)',
    opacity:'1'
  });
  document.body.appendChild(flyer);

  const x=(dst.left+dst.width/2)-(src.left+src.width/2);
  const y=(dst.top+dst.height/2)-(src.top+src.height/2);

  requestAnimationFrame(()=>{
    requestAnimationFrame(()=>{
      flyer.style.transform=`translate3d(${x}px,${y}px,0) scale(.12)`;
      flyer.style.opacity='.18';
    });
  });

  let finished=false;
  const finish=()=>{
    if(finished)return;
    finished=true;
    flyer.remove();

    cartButton.classList.remove('rewards-cart-bump');
    void cartButton.offsetWidth;
    cartButton.classList.add('rewards-cart-bump');

    onArrive?.();
  };

  flyer.addEventListener('transitionend',finish,{once:true});
  setTimeout(finish,800);
}

function rewardCart(){
  try{
    const value=JSON.parse(localStorage.getItem('kbr_online_cart_v2')||'[]');
    return Array.isArray(value)?value:[];
  }catch{return []}
}
function rewardPointsReserved(cart=rewardCart()){
  const safeCart=Array.isArray(cart)?cart:[];
  return safeCart.reduce((sum,item)=>
    sum + (item?.paidByPoints ? Number(item.rewardPointsCost||0)*Number(item.qty||0) : 0)
  ,0);
}

function addRewardToCart(item,card){
  const cart=rewardCart();
  const pointCost=Number(item.pointCost||0);
  const available=availableRewardPoints();

  if(pointCost<=0)return toast('Reward price is unavailable.');
  if(pointCost>available)return toast('You do not have enough available KBR Points.');

  // Prevent double taps while the drink is flying.
  if(card?.dataset.flying==='1')return;
  if(card)card.dataset.flying='1';

  animateRewardToCart(card,()=>{
    const latestCart=rewardCart();
    const latestAvailable=Math.max(
      0,
      Number(rewardsSnapshot?.points||0)-rewardPointsReserved(latestCart)
    );

    if(pointCost>latestAvailable){
      if(card)card.dataset.flying='';
      toast('You do not have enough available KBR Points.');
      updateRewardsHeader();
      return;
    }

    const key=`reward|${item.productId}|${item.type||'standard'}|${item.size}`;
    const existing=latestCart.find(x=>x.key===key && x.paidByPoints===true);

    if(existing){
      existing.qty=Math.min(20,Number(existing.qty||1)+1);
    }else{
      latestCart.push({
        key,
        productId:item.productId||'',
        name:item.name,
        category:item.category,
        type:item.type||'standard',
        size:item.size,
        sweetness:'Normal Sugar',
        flavor:'',
        unitPrice:0,
        rewardOriginalPrice:Number(item.price||0),
        rewardPointsCost:pointCost,
        paidByPoints:true,
        qty:1
      });
    }

    localStorage.setItem('kbr_online_cart_v2',JSON.stringify(latestCart));
    if(card)card.dataset.flying='';

    updateRewardsHeader();
    renderRewardBrowser();
    toast(`${item.name} ${item.size} added for ${pointCost.toLocaleString('en-PH')} points.`);
  });
}

function renderRewardItems(items){
  const available=availableRewardPoints();
  const filtered=items
    .filter(item=>item.category===rewardCategory && Number(item.pointCost||0)>0)
    .sort((a,b)=>Number(b.pointCost||0)-Number(a.pointCost||0)||a.name.localeCompare(b.name)||String(b.size).localeCompare(String(a.size)));
  const tierText=rewardTier==='all'?'All Reward Tiers':REWARD_TIERS[rewardTier].emoji+' '+REWARD_TIERS[rewardTier].label+' Rewards';
  $('rewardCategoryTitle').textContent=tierText+(rewardCategory?' · '+categoryLabel(rewardCategory):'');
  $('rewardResultsInfo').textContent=filtered.length+' drink options';
  $('rewardEmpty').textContent=$('kbrAffordableOnly')?.checked?'No affordable drinks in this selection yet. Try another tier or turn off the filter.':'No drinks match this tier and category yet.';
  $('rewardEmpty').classList.toggle('hidden',filtered.length>0);

  $('rewardGrid').innerHTML=filtered.map((item,index)=>{
    const pointCost=Number(item.pointCost||0);
    const locked=pointCost>available;
    const badge=tierForPoints(pointCost);
    return `
    <article class="reward-card ${locked?'locked':''}" data-reward-index="${index}" ${locked?'':'role="button" tabindex="0"'} aria-label="${attr(item.name+', '+item.size+', '+pointCost+' points'+(locked?', locked':''))}">
      <img src="${attr(resolveImage(item.image))}" alt="${attr(item.name)}" loading="lazy" onerror="this.style.visibility='hidden'">
      <div class="reward-card-body">
        <h3>${esc(item.name)}</h3>
        <div class="reward-meta">${esc(item.size)}${item.type==='premium'?' · Premium':''}</div>
        <span class="reward-tier-badge ${badge}">${REWARD_TIERS[badge].emoji} ${REWARD_TIERS[badge].label}</span>
        <div class="reward-point-price">${pointCost.toLocaleString('en-PH')} pts</div>
        <span class="reward-tap-hint">${locked?'🔒 '+(pointCost-available).toLocaleString('en-PH')+' more pts':'Tap to add to cart'}</span>
      </div>
    </article>`;
  }).join('');
  $('rewardGrid').querySelectorAll('[data-reward-index]').forEach(card=>{
    const item=filtered[Number(card.dataset.rewardIndex)];
    if(Number(item.pointCost||0)>available)return;
    card.addEventListener('click',()=>addRewardToCart(item,card));
    card.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' '){
        e.preventDefault();
        addRewardToCart(item,card);
      }
    });
  });
}
function renderRewards(snapshot){
  rewardsSnapshot=snapshot||{};
  updateRewardsHeader();
  renderRewardBrowser();
}

async function loadRewards(){
  try{
    const {data,error}=await authClient.auth.getSession();
    if(error)throw error;

    session=data?.session||null;

    if(!session?.user){
      window.location.href='./online.html';
      return;
    }

    if(session.user?.app_metadata?.kbr_temporary_password===true){
      window.location.href='./online.html#account';
      return;
    }
    const userId=session.user.id;
    const [snapshot,account]=await Promise.all([rpc('kbr_customer_rewards_snapshot',{}),rpc('kbr_customer_account_snapshot',{})]);
    if(session?.user?.id!==userId)return;
    renderRewards(snapshot);
    window.KBRVirtualCard?.render($('kbrRewardsCardHost'),account?.profile,session.user,()=>rpc('kbr_customer_stamp_snapshot'),connectGoogleAccount);
    await loadPointsHistory(true);
  }catch(error){
    console.error('Rewards load failed',error);
    $('kbrRewardsCardHost').textContent='Could not load your rewards card. Please reconnect and try again.';
    const empty=$('rewardEmpty');
    if(empty){
      empty.textContent='Could not load your rewards. Please return to Online Ordering and try again.';
      empty.classList.remove('hidden');
    }
    toast(error?.message||'Could not load rewards.');
  }
}


let historyRows=[],historyLoading=false,historyComplete=false,historyOwner='';
function historyLabel(row){
 const kind=String(row.transaction_type||'').toLowerCase(),reason=String(row.description||'').toLowerCase();
 if(kind==='earn')return 'Points earned';if(kind==='redeem')return 'Points redeemed';
 if(reason.includes('cancel'))return Number(row.points)>0?'Cancellation · points refunded':'Cancellation · earned points reversed';
 return 'Points adjustment';
}
function renderPointsHistory(){
 const host=$('kbrHistoryList');host.replaceChildren();
 if(!historyRows.length)host.textContent='No points transactions yet.';
 for(const row of historyRows){
  const box=document.createElement('article');box.className='kbr-history-row';
  const left=document.createElement('div'),label=document.createElement('strong'),description=document.createElement('p'),when=document.createElement('small');
  label.textContent=historyLabel(row);description.textContent=row.description||'No additional details recorded.';
  const date=new Date(row.created_at);
  when.textContent=Number.isFinite(date.getTime())?date.toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}):'Date unavailable';
  left.append(label,description,when);
  const pts=Number(row.points||0),amount=document.createElement('span');amount.className='kbr-history-change '+(pts>0?'kbr-history-plus':pts<0?'kbr-history-minus':'');
  amount.textContent=(pts>0?'+':'')+pts.toLocaleString('en-PH')+' pts';box.append(left,amount);host.append(box);
 }
 $('kbrHistoryMore').classList.toggle('kbr-card-hidden',historyComplete);
}
async function loadPointsHistory(reset=false){
 const uid=session?.user?.id;if(!uid||historyLoading)return;
 if(historyOwner!==uid){historyOwner=uid;historyRows=[];historyComplete=false;$('kbrHistoryList').textContent='Loading your points history…';}
 if(reset&&historyRows.length>25)return;
 const offset=reset?0:historyRows.length;historyLoading=true;const more=$('kbrHistoryMore');more.disabled=true;
 try{
  const {data,error}=await authClient.from('kbr_loyalty_transactions').select('id,transaction_type,points,description,created_at').eq('user_id',uid).order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+24);
  if(error)throw error;if(session?.user?.id!==uid)return;
  historyRows=reset?data:[...historyRows,...data.filter(x=>!historyRows.some(y=>y.id===x.id))];
  historyComplete=data.length<25;renderPointsHistory();
 }catch(error){if(session?.user?.id===uid&&!historyRows.length)$('kbrHistoryList').textContent='Could not load points history. Please reconnect and retry.';console.warn('Points history unavailable',error);}
 finally{historyLoading=false;more.disabled=false;}
}
$('kbrHistoryMore')?.addEventListener('click',()=>loadPointsHistory(false));
function showRewardsPanel(name,scroll=true){
 const redeem=$('kbrRedeemPanel'),history=$('kbrHistoryPanel');
 const showRedeem=name==='redeem',showHistory=name==='history';
 redeem?.classList.toggle('kbr-card-hidden',!showRedeem);history?.classList.toggle('kbr-card-hidden',!showHistory);
 $('kbrUsePoints')?.setAttribute('aria-expanded',String(showRedeem));$('kbrShowHistory')?.setAttribute('aria-expanded',String(showHistory));
 if(scroll&&name)(showRedeem?redeem:history)?.scrollIntoView({behavior:'smooth',block:'start'});
}
$('kbrUsePoints')?.addEventListener('click',()=>showRewardsPanel($('kbrRedeemPanel').classList.contains('kbr-card-hidden')?'redeem':''));
$('kbrShowHistory')?.addEventListener('click',()=>{const open=$('kbrHistoryPanel').classList.contains('kbr-card-hidden');showRewardsPanel(open?'history':'');if(open)loadPointsHistory(true);});
if(location.hash==='#redeem'||location.hash==='#history')showRewardsPanel(location.hash.slice(1),false);
$('kbrAffordableOnly')?.addEventListener('change',()=>{rewardCategory='';renderRewardBrowser();});
$('rewardsCartButton')?.addEventListener('click',()=>{
  window.location.href='./online.html#cart';
});
$('rewardsPointsButton')?.addEventListener('click',()=>{
  window.scrollTo({top:0,behavior:'smooth'});
});
$('rewardsAccountButton')?.addEventListener('click',()=>{
  window.location.href='./online.html#account';
});

$('backButton')?.addEventListener('click',()=>window.location.href='./online.html');
let lastRewardRefresh=0,rewardsRefreshing=false;
async function refreshRewardsWhenVisible(){
  if(document.hidden||rewardsRefreshing||Date.now()-lastRewardRefresh<60000)return;
  rewardsRefreshing=true;
  try{await loadRewards();lastRewardRefresh=Date.now();}
  finally{rewardsRefreshing=false;}
}
window.addEventListener('DOMContentLoaded',refreshRewardsWhenVisible);
window.addEventListener('focus',refreshRewardsWhenVisible);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshRewardsWhenVisible();});
setInterval(()=>{if(!document.hidden)refreshRewardsWhenVisible();},60000);
