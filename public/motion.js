// One clock for the number and the fill; no CSS countdown that can restart or drift.
export function clockValue(deadline, duration, now = Date.now()) {
  const ms = Math.max(0, Math.min(duration, deadline - now));
  return { seconds: Math.ceil(ms / 1000), fraction: duration > 0 ? ms / duration : 0 };
}

export function mountClock(root, deadline, duration) {
  const number = root.querySelector('.timer-number');
  const fill = root.querySelector('.timer-fill');
  let frame = 0, last = -1;
  function tick() {
    const {seconds, fraction} = clockValue(deadline, duration);
    fill.style.transform = 'scaleX(' + fraction + ')';
    if (seconds !== last) {
      number.textContent = seconds + 's';
      root.classList.toggle('urgent', seconds <= 3);
      root.classList.toggle('syncing', seconds === 0);
      root.title = seconds === 0 ? 'Attesa del cambio turno dal server' : '';
      last = seconds;
    }
    if (fraction > 0) frame = requestAnimationFrame(tick);
  }
  tick();
  return () => cancelAnimationFrame(frame);
}

const rect = el => el?.getBoundingClientRect();
const center = r => ({left:r.left+(r.width-1)/2,top:r.top+(r.height-1)/2,width:1,height:1});
const at = (r,w,h) => ({left:r.left+(r.width-w)/2,top:r.top+(r.height-h)/2,width:w,height:h});
const reduced = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate;
const ease = 'cubic-bezier(.22,.72,.26,1)';
const ghosts = new Set();
let pending = null;

function visual(card, backing) {
  const el = document.createElement('div');
  el.className = 'scopa-motion-card playing-card ' + (card ? 'napoletana' : 'back');
  el.setAttribute('aria-hidden', 'true');
  if (card) el.style.backgroundPosition = ((card.v-1)/9*100)+'% '+([0,1,3,2][card.s]/3*100)+'%';
  else {
    el.textContent = '✦';
    if (backing) el.style.backgroundImage = backing;
  }
  document.body.append(el);
  ghosts.add(el);
  return el;
}
function remove(el) {
  if (!el) return;
  el.getAnimations().forEach(a=>a.cancel());
  el.remove(); ghosts.delete(el);
}
function position(el, r) {
  Object.assign(el.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',transform:'none'});
}
function fly(el, from, to, {duration=250, delay=0, angle=0, hold=false}={}) {
  position(el,from);
  const x = to.left-from.left+(to.width-from.width)/2, y = to.top-from.top+(to.height-from.height)/2;
  const sx=to.width/from.width, sy=to.height/from.height;
  const a=el.animate([
    {transform:'translate3d(0,0,0) scale(1)'},
    {transform:`translate3d(${x*.58}px,${y*.58-6}px,0) scale(${1+(sx-1)*.52},${1+(sy-1)*.52}) rotate(${angle}deg)`,offset:.56},
    {transform:`translate3d(${x}px,${y}px,0) scale(${sx},${sy})`}
  ],{duration,delay,easing:ease,fill:'both'});
  if (!hold) a.onfinish=()=>remove(el);
  return a;
}
function redirect(el, to, options) {
  const from=rect(el); el.getAnimations().forEach(a=>a.cancel());
  return fly(el,from,to,options);
}
function hide(el, ms) {
  if (!el) return;
  const marker=Symbol();
  el._scopaMotionHide=marker;
  el.classList.add('scopa-motion-hidden');
  setTimeout(()=>{if(el._scopaMotionHide===marker){el.classList.remove('scopa-motion-hidden');delete el._scopaMotionHide}},ms);
}
function revealPending() {
  if (!pending) return;
  pending.source?.classList.remove('scopa-motion-hidden');
  remove(pending.el);
  pending=null;
}
function cardFromId(id){const [s,v]=id.split('-').map(Number);return {id,s,v}}
function snapshot(board,room) {
  const table=new Map(), seats=new Map(), cards=new Map();
  for(const el of board.querySelectorAll('.tablecards > .playing-card')) {
    if(el.dataset.cardId) {const entry={el,r:rect(el)};table.set(el.dataset.cardId,entry);cards.set('t:'+el.dataset.cardId,entry)}
  }
  for(const seat of board.querySelectorAll('[data-motion-seat]')){
    const i=Number(seat.dataset.motionSeat), mine=i===room.me;
    const hand=[...seat.querySelectorAll((mine?'.hand':'.tinycards')+' > .playing-card')].map((el,j)=>{
      const entry={el,r:rect(el),id:el.dataset.cardId};
      cards.set('h:'+i+':'+(entry.id||j),entry);
      return entry;
    });
    seats.set(i,{hand,pile:rect(seat.querySelector('.captured-visual')),r:rect(seat)});
  }
  return {room,table,seats,cards,deck:rect(board.querySelector('.scopa-stock-card')),center:rect(board.querySelector('.tablecards')),backing: getComputedStyle(board.querySelector('.scopa-stock-card')||board).backgroundImage};
}
function settle(el, ms, ghost, anim) {
  hide(el,ms);
  anim.onfinish=()=>{el?.classList.remove('scopa-motion-hidden');remove(ghost)};
}
function slideExisting(prev,next) {
  for(const [key,entry] of next.cards){
    const old=prev.cards.get(key);
    if(!old||old.el!==entry.el||entry.el.classList.contains('scopa-motion-hidden'))continue;
    const dx=old.r.left-entry.r.left,dy=old.r.top-entry.r.top;
    if(Math.abs(dx)+Math.abs(dy)<2)continue;
    // Individual translate leaves hover/selection transforms untouched.
    entry.el.animate([{translate:dx+'px '+dy+'px'},{translate:'0px 0px'}],{duration:225,easing:ease});
  }
}
function deal(next, initial, wait=0) {
  if(!next.deck)return;
  const stock=center(next.deck);
  const targets=[];
  if(initial) for(const [id,entry] of next.table)targets.push({entry,card:cardFromId(id)});
  const seats=[...next.seats.entries()];
  const count=Math.max(0,...seats.map(([,s])=>s.hand.length));
  for(let j=0;j<count;j++)for(const [i,s] of seats)if(s.hand[j])targets.push({entry:s.hand[j],card:i===next.room.me?cardFromId(s.hand[j].id):null});
  targets.forEach(({entry,card},i)=>{
    const delay=wait+Math.min(i*32,300), duration=300;
    const el=visual(card,next.backing),from=at(stock,Math.min(entry.r.width,36),Math.min(entry.r.height,61));
    settle(entry.el,delay+duration,el,fly(el,from,entry.r,{duration,delay,angle:i%2?4:-4,hold:true}));
  });
}
function move(prev,next,m) {
  const seat=prev.seats.get(m.player), destSeat=next.seats.get(m.player);
  if(!seat||!next.center)return;
  const source=(m.player===next.room.me?seat.hand.find(x=>x.id===m.card.id):seat.hand.at(-1))?.r||seat.r;
  const dest=next.table.get(m.card.id);
  const captures=m.capture||[];
  const tableSize=next.table.values().next().value?.r||prev.table.values().next().value?.r||{width:82,height:141};
  const middle=at(center(next.center),tableSize.width,tableSize.height);
  const isPending=pending&&pending.card===m.card.id&&m.player===next.room.me&&pending.code===next.room.code;
  let el,from;
  if(isPending){el=pending.el;from=rect(el);el.getAnimations().forEach(a=>a.cancel());pending=null}
  else {if(pending)revealPending();el=visual(m.card);from=source}
  if(!captures.length&&dest){
    const duration=isPending?180:280;
    settle(dest.el,duration,el,fly(el,from,dest.r,{duration,angle:3,hold:true}));
    return duration;
  }
  if(!destSeat?.pile){remove(el);return 0}
  const land=isPending?140:255, gather=265, rest=65, total=land+rest+gather;
  const pile=at(center(destSeat.pile),Math.min(destSeat.pile.width,40),Math.min(destSeat.pile.height,68));
  const landing=fly(el,from,middle,{duration:land,angle:3,hold:true});
  // Taken cards remain visible until the played card arrives, then sweep to the actual pile.
  for(const [i,id] of captures.entries()){
    const entry=prev.table.get(id);if(!entry)continue;
    const taken=visual(cardFromId(id));
    // Keep on the original spot during the landing phase.
    fly(taken,entry.r,pile,{duration:gather,delay:land+rest+Math.min(i*18,75),angle:i%2?5:-5});
  }
  landing.onfinish=()=>{
    if(!el.isConnected)return;
    redirect(el,pile,{duration:gather,delay:rest,angle:-4});
  };
  return total+Math.min(captures.length*18,75);
}
export function localFlight(card,room) {
  if(reduced())return ()=>{};
  revealPending();
  const board=document.querySelector('.felt'), source=board?.querySelector('.hand .playing-card[data-card-id="'+card+'"]'), target=board?.querySelector('.tablecards');
  if(!source||!target)return ()=>{};
  const from=rect(source), middle=at(center(rect(target)),from.width,from.height);
  const el=visual(cardFromId(card));
  source.classList.add('scopa-motion-hidden');
  fly(el,from,middle,{duration:245,angle:3,hold:true});
  const item={card,code:room.code,el,source};
  pending=item;
  return ()=>{if(pending===item)revealPending()};
}
export function syncMotion(board,room,previous) {
  if(!board||!board.querySelector('.tablecards'))return null;
  const next=snapshot(board,room);
  const prev=previous;
  if(reduced()){revealPending();return next}
  const same=prev&&prev.room.code===room.code&&prev.room.match===room.match;
  const newDeal=!same||prev.room.dealSerial!==room.dealSerial;
  const newMove=same&&room.lastMove&&room.lastMove.serial!==prev.room.lastMove?.serial;
  // Do not replay old actions when a spectator joins or several moves were missed.
  const fresh=newMove&&((room.serverNow||Date.now())-(room.lastMove.at||0)<2500);
  let wait=0;
  if(fresh){wait=move(prev,next,room.lastMove)||0;slideExisting(prev,next)}
  if(newDeal){
    if(same||(!room.lastMove&&room.deadline-room.serverNow>8000))deal(next,!same||!room.lastMove,Math.min(wait,560));
  }
  if(same&&!fresh&&!newDeal&&prev.room.revision!==room.revision) {
    // Non-game updates (chat, friends) must never replay card effects.
  }
  return next;
}
export function clearMotion(){revealPending();for(const el of ghosts)remove(el)}
