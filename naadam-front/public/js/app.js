// NAADAM frontend — simulated sport events are explicitly marked as DEMO.
import {validRacePacket, filterHorses, RACE_PACKS, packForRank, raceGroup} from './racing.js';
import {RaceDashboard} from './race-dashboard.js';
import {RaceReplay} from './race-replay.js';
import {ArcheryDemo} from './archery.js';
import {initFieldViews} from './field-view.js';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const pages=['home','wrestling','racing','archery','live'];
let currentPage='home', racePaused=false, age='Азарга', sse=null, soundOn=false, audioCtx=null;
let racers=[], selectedRacer=null, selectedPack=null, lastDataTime=Date.now(), racePacket=null, pendingRace=null, finishAnnounced=null;
const dashboard = new RaceDashboard($('#race-dashboard'));
const raceRows=new Map();
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const raceText=(mn,en)=>document.documentElement.dataset.lang==='en'?en:mn;
const replay = new RaceReplay((packet, paused) => {
  racePaused = paused;
  $('#race-pause').hidden = true;
  $('#racing-viewer').classList.add('is-replaying');
  raceStatus();
  applyRace(packet);
}, () => {
  racePaused = false;
  $('#racing-viewer').classList.remove('is-replaying');
  $('#race-pause').hidden = false;
  updatePauseButton();
  raceStatus();
  if (pendingRace) applyRace(pendingRace);
  else { racePacket=null; racers=[]; renderRace(); }
});
function raceStatus(){
  const status=$('#race-stream-state');
  const state=replay.archive?'replay':sse?.readyState===EventSource.OPEN?'connected':'connecting';
  status.dataset.state=state;
  status.textContent=state==='replay'?raceText('Дахин үзэж байна','Replay'):
    state==='connected'?raceText('Шууд байрлал · 1 сек','Live positions · 1s'):raceText('Холбогдож байна…','Connecting…');
}
$('#race-replay-toggle').onclick=()=>replay.panel.hidden ? replay.open(age) : replay.close();
window.addEventListener('naadam:page',event=>{if(event.detail.page!=='racing')replay.close();});
function fmt(n,d=1){return Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d})}
function sound(freq=440,dur=.1){if(!soundOn)return;try{audioCtx ||=new(window.AudioContext||window.webkitAudioContext)();const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type='sine';o.frequency.setValueAtTime(freq,audioCtx.currentTime);g.gain.setValueAtTime(.06,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+dur);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+dur)}catch{}}
function go(page){if(!pages.includes(page))page='home';currentPage=page;$$('.page').forEach(e=>{e.classList.toggle('active',e.id==='page-'+page)});$$('[data-route]').forEach(a=>{a.classList.toggle('active',a.dataset.route===page)});$('#mobile-nav').hidden=true;$('#menu-toggle').setAttribute('aria-expanded','false');window.scrollTo({top:0,behavior:reducedMotion?'instant':'smooth'});if(page==='racing'||page==='live')renderRace();syncArchery();emit('page',{page});sound(490,.08)}
function emit(name,detail){(window.naadamLast||={})[name]=detail;window.dispatchEvent(new CustomEvent('naadam:'+name,{detail}))}
function onHash(){go((location.hash||'#home').slice(1))}
window.addEventListener('hashchange',onHash);
$$('[data-route]').forEach(a=>a.addEventListener('click',()=>{if(location.hash.slice(1)===a.dataset.route)go(a.dataset.route)}));
$$('[data-go]').forEach(b=>b.addEventListener('click',()=>{location.hash=b.dataset.go;if(currentPage===b.dataset.go)go(b.dataset.go)}));
$('#menu-toggle').addEventListener('click',()=>{const menu=$('#mobile-nav');menu.hidden=!menu.hidden;$('#menu-toggle').setAttribute('aria-expanded',String(!menu.hidden))});
$('#sound-toggle').addEventListener('click',()=>{soundOn=!soundOn;$('#sound-toggle').setAttribute('aria-pressed',String(soundOn));if(soundOn)sound(660,.12)});


function renderRace(){
  const sorted=racers, query=$('#race-search').value, mode=$('#race-list-mode');
  const focusedRow=document.activeElement?.closest('#leaderboard .leader-row');
  const chosen=sorted.find(h=>h.id===selectedRacer);
  const listPack=chosen ? packForRank(chosen.rank) : selectedPack;
  const inPack=listPack!=null && mode.value==='pack' && !query.trim();
  mode.options[0].textContent=inPack ? RACE_PACKS[listPack].label : raceText('Эхний 5','Top 5');
  const limit=mode.value==='pack' ? (inPack ? sorted.length : 5) : Number(mode.value);
  const filtered=filterHorses(inPack ? raceGroup(sorted,listPack) : sorted,query,limit), host=$('#leaderboard');
  $('#racer-count').textContent=filtered.items.length+' / '+(racePacket?.total??100);
  $('#race-search-count').textContent=query?raceText(filtered.total+' морь олдлоо',filtered.total+' horses found'):inPack?raceText('Дагаж буй багц · байраар шинэчлэгдэнэ','Following pack · updated by rank'):raceText('100 морь · нэр, дугаараар хайх','100 horses · search by name or bib');
  if(!filtered.items.length){host.replaceChildren();const p=document.createElement('p');p.className='race-empty';p.textContent=sorted.length?raceText('Тохирох морь олдсонгүй.','No horses match.'):raceText('100 морины мэдээллийг татаж байна…','Loading 100 horses…');host.append(p);}
  const visible=new Set(filtered.items.map(h=>h.id));
  if(filtered.items.length)for(const child of [...host.children])if(!child.dataset.racer||!visible.has(Number(child.dataset.racer)))child.remove();
  filtered.items.forEach((h,index)=>{
    let row=raceRows.get(h.id);
    if(!row){row=document.createElement('button');row.type='button';row.dataset.racer=h.id;row.onclick=()=>selectRacer(h.id);raceRows.set(h.id,row);}
    row.className='leader-row'+(h.id===selectedRacer?' selected':'')+(h.rank<=3?' podium-rank':'');
    row.setAttribute('aria-pressed',String(h.id===selectedRacer));
    row.innerHTML='<span class="leader-rank">'+String(h.rank).padStart(2,'0')+'</span><span class="horse-dot" style="--horse-color:'+h.color+'">'+h.bib+'</span><span class="leader-name"><b>'+esc(raceText(h.name,h.en))+'</b><small>'+esc(h.origin.split(',')[0])+' · '+esc(h.rider)+'</small></span><span class="leader-value">'+(h.finishedAt!==null?'✓':fmt(h.speed))+'<small>'+(h.finishedAt!==null?raceText('Барианд','Finished'):raceText('км/ц','km/h'))+'</small></span>';
    if(host.children[index]!==row)host.insertBefore(row,host.children[index]??null);
  });
  if(focusedRow?.isConnected&&document.activeElement!==focusedRow)focusedRow.focus({preventScroll:true});
  const leader=sorted[0], distance=racePacket?.distance??18000;
  const max=leader?.progress??0, finished=racePacket?.finishedCount??0;
  $('#race-distance').textContent=Math.round(max/100*distance).toLocaleString('en-US')+' / '+distance.toLocaleString('en-US')+' м';
  $('#track-fill').style.width=max+'%';
  $('#top-speed').textContent=fmt(Math.max(0,...sorted.map(h=>h.speed)))+' '+raceText('км/ц','km/h');
  $('#last-update').textContent=sorted.length?new Date(lastDataTime).toLocaleTimeString('en-GB',{hour12:false}):'—';
  $('#race-phase').textContent=racePacket?.replay && finished===100 ? raceText('Давталт дууслаа','Replay complete') :
    racePaused?raceText('Дүрслэл түр зогссон','View paused'):racePacket?.status==='finished'?raceText('100 морь барианд · шинэ уралдаан '+racePacket.restartsIn+' сек','100 finished · next race in '+racePacket.restartsIn+'s'):raceText(finished+' / 100 морь барианд',finished+' / 100 finished');
  $('#race-finished-count').textContent=finished+' / 100';
  $('#race-leader-name').textContent=leader?raceText(leader.name,leader.en):'—';
  $('#race-selected').hidden=!chosen;
  if(chosen){
    $('#race-selected').style.setProperty('--selected-color',chosen.color);
    $('#race-selected-name').textContent='#'+chosen.bib+' · '+raceText(chosen.name,chosen.en);
    $('#race-selected-origin').textContent=chosen.origin;
    $('#race-selected-rank').textContent=chosen.rank+' / 100';
    $('#race-selected-speed').textContent=fmt(chosen.speed)+' '+raceText('км/ц','km/h');
    $('#race-selected-distance').textContent=(chosen.progress/100*distance/1000).toFixed(2)+' / '+distance/1000+' '+raceText('км','km');
    $('#race-selected-trainer').textContent=chosen.trainer;$('#race-selected-rider').textContent=chosen.rider;
  }
  const detail={...racePacket,sorted,paused:racePaused,selected:selectedRacer,pack:selectedPack};
  dashboard.update(detail);emit('race',detail);
  if(racePacket&&!racePacket.replay&&finished>=3&&finishAnnounced!==racePacket.runId){finishAnnounced=racePacket.runId;emit('race-finish',{podium:sorted.filter(h=>h.finishedAt!==null).slice(0,3)});}
}
function selectRacer(id){
  if(!racers.some(h=>h.id===id))return;
  selectedRacer=id;selectedPack=null;
  renderRace();sound(520,.055);
}
function selectPack(index){
  if(index!=null && (!Number.isInteger(index)||!RACE_PACKS[index]||!racers.length))return;
  selectedPack=index;selectedRacer=null;
  if(index!=null)$('#race-search').value='';
  $('#race-list-mode').value=index==null?'10':'pack';
  renderRace();sound(520,.055);
}
function applyRace(packet){
  if(packet.runId!==racePacket?.runId||packet.replay!==racePacket?.replay)$('.lv-podium')?.remove();
  racePacket=packet;racers=packet.horses;lastDataTime=Date.parse(packet.generatedAt);renderRace();
}
function connectRace(){
  sse?.close();
  const stream=sse=new EventSource('/api/racing/events?age='+encodeURIComponent(age));
  raceStatus();
  stream.onmessage=event=>{
    if(sse!==stream)return;
    let packet;try{packet=JSON.parse(event.data);}catch{return;}
    if(!validRacePacket(packet)||packet.age!==age)return;
    raceStatus();
    $('#stream-status').textContent='DEMO · SSE STREAM';
    pendingRace=packet;if(!replay.archive&&!racePaused)applyRace(packet);
  };
  stream.onerror=()=>{if(sse===stream)raceStatus();};
}
function ageChange(newAge){
  replay.close();
  age=newAge;racePacket=null;pendingRace=null;racers=[];finishAnnounced=null;raceRows.clear();selectedRacer=null;selectedPack=null;
  if($('#race-list-mode').value==='pack')$('#race-list-mode').value='10';
  $('.lv-podium')?.remove();
  racePaused=false;updatePauseButton();
  $$('.age-tab').forEach(button=>{button.classList.toggle('active',button.dataset.age===age);button.setAttribute('aria-pressed',String(button.dataset.age===age));});
  renderRace();connectRace();sound(600,.09);
}
$$('.age-tab').forEach(button=>button.addEventListener('click',()=>ageChange(button.dataset.age)));
$('#race-search').addEventListener('input',renderRace);
$('#race-list-mode').addEventListener('change',event=>{
  if(event.target.value==='pack' && !$('#race-search').value.trim())selectPack(0);
  else renderRace();
});
function updatePauseButton(){
  $('#race-pause').setAttribute('aria-pressed',String(racePaused));
  $('#race-pause').setAttribute('aria-label',racePaused?raceText('Үргэлжлүүлэх','Resume'):raceText('Түр зогсоох','Pause view'));
  $('#race-pause').innerHTML=racePaused?'▶ <span>'+raceText('Үргэлжлүүлэх','Resume')+'</span>':'Ⅱ <span>'+raceText('Түр зогсоох','Pause view')+'</span>';
}
$('#race-pause').addEventListener('click',()=>{
  if(replay.archive)return;
  racePaused=!racePaused;updatePauseButton();
  if(!racePaused&&pendingRace)applyRace(pendingRace);else renderRace();
});
new MutationObserver(renderRace).observe(document.documentElement,{attributes:true,attributeFilter:['data-lang']});
connectRace();

// Archery scores and automatic shots come from the shared backend demo.
const archeryDemo=new ArcheryDemo($('#page-archery'),emit);
function syncArchery(){archeryDemo.sync(!$('#splash')&&(currentPage==='archery'||currentPage==='live'&&window.naadamLiveTab==='archery'));}
window.addEventListener('naadam:entered',syncArchery,{once:true});
onHash();
window.naadamApp={selectRacer,selectPack,archery:archeryDemo,get page(){return currentPage}};
initFieldViews();
// Sticky header: доош гүйлгэсэн үед "scrolled" класс нэмж header-ийг нарийсгана.
{const bar=$('.topbar');const onScroll=()=>bar.classList.toggle('scrolled',window.scrollY>24);window.addEventListener('scroll',onScroll,{passive:true});onScroll()}
