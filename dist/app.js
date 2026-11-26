'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const damp=(value,target,response,dt)=>target+(value-target)*Math.exp(-response*dt);
const recordArt=$$('.record-art'), backLabel=$('.back-label'), deckLabel=$('#deck-label'), platter=$('.deck-platter'), clock=$('#time');
const albums = ['Blue Notes','Moamoo','After Hours','Colour in Motion'];
const state = { motor:false, needle:false, playing:false, side:0, album:0, rpm:33.333, pitch:0, volume:.55, angle:0, targetAngle:0, velocity:0, drag:false, flip:false, flipAngle:0, sound:true, elapsed:0 };
let audio, master, source, sourceGain, sourceRevision=0, last=performance.now(), audioStart=0, offset=0, toastTimer, rafId, dragState=null;
const buffers = new Map();
function toast(text){ $('#toast').textContent=text; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),2400); }
function rate(){return state.rpm/33.333*(1+state.pitch/100);}
function loopDuration(){return 16*60/(state.side ? 88 : 80);}
const loopWorker=new Worker('loop-worker.js');
const loopJobs=new Map();
loopWorker.onmessage=({data})=>{
 const job=loopJobs.get(data.key);if(!job)return;
 const buffer=new AudioBuffer({numberOfChannels:2,length:data.length,sampleRate:data.sampleRate});
 buffer.copyToChannel(new Float32Array(data.left),0);buffer.copyToChannel(new Float32Array(data.right),1);
 loopJobs.delete(data.key);job.resolve(buffer);
};
loopWorker.onerror=()=>{for(const [key,job] of loopJobs){job.reject(new Error('Audio could not load.'));buffers.delete(key);}loopJobs.clear();};
function makeBuffer(){
 const key=`${state.album}-${state.side}`;if(buffers.has(key))return buffers.get(key);
 const pending=new Promise((resolve,reject)=>{loopJobs.set(key,{resolve,reject});loopWorker.postMessage({key,album:state.album,side:state.side});});
 buffers.set(key,pending);return pending;
}
async function initAudio(){
 if(!audio){const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw new Error('Audio is unavailable in this browser.');audio=new Audio();master=audio.createGain();master.gain.value=state.sound?state.volume:0;master.connect(audio.destination);}
 if(audio.state==='suspended')await audio.resume();
}
function tactileSound(kind){
 if(!audio||!master||!state.sound)return;
 const duration=kind==='needle'?.055:.025,length=Math.floor(audio.sampleRate*duration),buffer=audio.createBuffer(1,length,audio.sampleRate),data=buffer.getChannelData(0);let seed=41;
 for(let i=0;i<length;i++){seed=seed*16807%2147483647;data[i]=(seed/2147483647*2-1)*Math.exp(-i/(length*.13));}
 const sound=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();sound.buffer=buffer;filter.frequency.value=kind==='needle'?1800:1100;gain.gain.value=kind==='needle'?.065:.045;sound.connect(filter);filter.connect(gain);gain.connect(master);sound.onended=()=>{sound.disconnect();filter.disconnect();gain.disconnect();};sound.start();
}
function stopSource(){
 sourceRevision++;
 if(!source)return;
 const old=source,fade=sourceGain;
 offset=(offset+(audio.currentTime-audioStart)*old.playbackRate.value)%old.buffer.duration;
 fade.gain.cancelScheduledValues(audio.currentTime);fade.gain.setTargetAtTime(0,audio.currentTime,.025);
 old.stop(audio.currentTime+.16);old.onended=()=>{old.disconnect();fade.disconnect();};source=null;sourceGain=null;
}
async function startSource(){
 if(!audio)return;stopSource();const revision=sourceRevision;
 let buffer;try{buffer=await makeBuffer();}catch{if(revision===sourceRevision){state.playing=false;update();toast('Tap play to try again.');}return;}
 if(revision!==sourceRevision||!state.playing)return;
 source=audio.createBufferSource();source.buffer=buffer;source.loop=true;source.playbackRate.value=rate();
 sourceGain=audio.createGain();sourceGain.gain.value=0;source.connect(sourceGain);sourceGain.connect(master);
 audioStart=audio.currentTime;offset%=buffer.duration;source.start(0,offset);sourceGain.gain.setTargetAtTime(1,audio.currentTime,.04);
}
function updateRate(){
 if(!source)return;
 offset=(offset+(audio.currentTime-audioStart)*source.playbackRate.value)%source.buffer.duration;audioStart=audio.currentTime;
 source.playbackRate.setTargetAtTime(rate(),audio.currentTime,.12);
}
function update(){
 document.body.classList.toggle('is-playing',state.playing);
 const physical=!!window.turntable3d;$('#play').setAttribute('aria-pressed',String(physical?state.motor:state.playing));$('#play-text').textContent=physical?(state.motor?'STOP':'START'):(state.playing?'STOP':'PLAY');$('#play-icon').textContent=(physical?state.motor:state.playing)?'■':'▶';$('#cue').textContent=state.needle?'LIFT ARM':'LOWER ARM';$('#cue').setAttribute('aria-pressed',String(state.needle));
 const side=state.side?'B':'A'; $('#track-title').innerHTML=`${albums[state.album]} <span>— Side ${side}</span>`;$('#deck-side').textContent=side;$('#deck-album').textContent=albums[state.album].toUpperCase();$('#side-badge').textContent=side;
 $('#sound').setAttribute('aria-pressed',String(state.sound&&state.playing));$('#sound').textContent=(window.turntable3d?state.sound:state.sound&&state.playing)?'SOUND ON':'SOUND OFF';
 $('#deck-label').style.background=state.side?'#9b0000':'#f2efff';$('#deck-label').style.color=state.side?'#e9e3db':'#343039';
 $('#record-hit').setAttribute('aria-label',`${state.playing?'Stop':'Play'} vinyl record. Drag to spin, double-click to flip.`);$('#deck-hit').setAttribute('aria-label',`${state.playing?'Stop':'Play'} vinyl. Drag the platter to spin.`);
}
async function togglePlay(){
 if(state.flip)return;
 if(window.turntable3d){await toggleMotor();return;}
 if(state.playing){state.playing=false;stopSource();}
 else{try{state.playing=true;update();await initAudio();if(state.playing)await startSource();}catch(err){toast('Sound could not start. Tap play to try again.');state.playing=false;}}
 update();
}
async function flip(){
 if(state.flip||!journey.docked)return;
 if(window.turntable3d){await flipPhysicalRecord();return;}state.flip=true;const resume=state.playing;state.playing=false;stopSource();update();$('#flip').disabled=true;
 const from=state.flipAngle;state.flipAngle+=180;const duration=reduced.matches?1:1200,flipper=$('#flipper');
 const animation=flipper.animate([
  {transform:`translate3d(0,0,0) rotateY(${from}deg)`},
  {transform:`translate3d(0,-8%,0) rotateY(${from+90}deg)`,offset:.5},
  {transform:`translate3d(0,0,0) rotateY(${state.flipAngle}deg)`}
 ],{duration,easing:'cubic-bezier(.45,0,.2,1)',fill:'forwards'});
 deckLabel.animate([{scale:'1'},{scale:'.03',offset:.5},{scale:'1'}],{duration,easing:'cubic-bezier(.45,0,.2,1)'});
 await new Promise(r=>setTimeout(r,duration*.5));state.side=1-state.side;offset=0;state.elapsed=0;update();
 await animation.finished;flipper.style.transform=`translate3d(0,0,0) rotateY(${state.flipAngle}deg)`;animation.cancel();state.flip=false;$('#flip').disabled=false;
 if(resume){try{await initAudio();state.playing=true;await startSource();}catch{state.playing=false;toast('Tap play to resume sound.');}update();}
}
$('#play').addEventListener('click',togglePlay);$('#hardware-start').addEventListener('click',togglePlay);$('#flip').addEventListener('click',flip);
function toggleSound(){state.sound=!state.sound;if(master)master.gain.setTargetAtTime(state.sound?state.volume:0,audio.currentTime,.05);update();}
$('#sound').addEventListener('click',async()=>{if(window.turntable3d){toggleSound();return;}if(!state.playing){state.sound=true;await togglePlay();}else toggleSound();});$('#hardware-power').addEventListener('click',toggleSound);
$('#volume').addEventListener('input',e=>{state.volume=+e.target.value;if(master)master.gain.setTargetAtTime(state.sound?state.volume:0,audio.currentTime,.03);});
$('#speed').addEventListener('click',()=>{state.rpm=state.rpm===45?33.333:45;$('#speed').innerHTML=`${state.rpm===45?'45':'33⅓'} <small>RPM</small>`;$('#speed').setAttribute('aria-label',`Change speed to ${state.rpm===45?'33 and a third':'45'} RPM`);updateRate();update();});
$('#pitch').addEventListener('input',e=>{state.pitch=+e.target.value;e.target.setAttribute('aria-valuetext',`${state.pitch>0?'+':''}${state.pitch}% pitch`);updateRate();});
$('#theme').addEventListener('click',()=>{const night=document.body.classList.toggle('night');$('#theme').setAttribute('aria-pressed',String(night));$('#theme').setAttribute('aria-label',`Switch to ${night?'day':'night'} mode`);try{localStorage.setItem('dads-vinyl-night',String(night));}catch{}});
try{if(localStorage.getItem('dads-vinyl-night')==='true')$('#theme').click();}catch{}
function angleAt(e,el){const b=el.getBoundingClientRect();return Math.atan2(e.clientY-b.top-b.height/2,e.clientX-b.left-b.width/2)*180/Math.PI;}
for(const el of [$('#record-hit'),$('#deck-hit')]){
 let clickTimer;
 el.addEventListener('click',e=>{if(e.detail===0)togglePlay();});
 el.addEventListener('pointerdown',e=>{if(state.flip||e.button!==0)return;dragState={id:e.pointerId,el,start:angleAt(e,el),last:angleAt(e,el),moved:0,prev:performance.now(),speed:0};state.targetAngle=state.angle;state.drag=true;el.setPointerCapture(e.pointerId);});
 el.addEventListener('pointermove',e=>{if(!dragState||dragState.el!==el||dragState.id!==e.pointerId)return;const a=angleAt(e,el), d=((a-dragState.last+540)%360)-180,now=performance.now();dragState.moved+=Math.abs(d);dragState.speed=damp(dragState.speed,d/Math.max(1,now-dragState.prev)*1000,18,(now-dragState.prev)/1000);dragState.prev=now;dragState.last=a;state.targetAngle+=d;if(source&&dragState.moved>4)source.playbackRate.setTargetAtTime(Math.min(3,Math.max(.1,Math.abs(dragState.speed)/200)),audio.currentTime,.025);});
 const release=e=>{if(!dragState||dragState.el!==el||dragState.id!==e.pointerId)return;const moved=dragState.moved;state.velocity=performance.now()-dragState.prev>100?0:Math.max(-600,Math.min(600,dragState.speed));state.drag=false;dragState=null;if(source)source.playbackRate.setTargetAtTime(rate(),audio.currentTime,.12);if(moved<5&&e.type==='pointerup'){if(clickTimer){clearTimeout(clickTimer);clickTimer=null;flip();}else clickTimer=setTimeout(()=>{clickTimer=null;togglePlay();},230);}};
 el.addEventListener('pointerup',release);el.addEventListener('pointercancel',release);el.addEventListener('lostpointercapture',release);
}
document.addEventListener('keydown',e=>{if(e.target.matches('input,textarea,select,button,a')||$('#info-dialog').open||e.ctrlKey||e.metaKey||e.altKey)return;if(e.code==='Space'){e.preventDefault();togglePlay();}else if(e.code==='KeyF')flip();else if(e.code==='KeyM')toggleSound();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(state.playing||state.motor)){state.motor=false;state.playing=false;stopSource();update();}});
let shownSecond=-1;
function frame(now){const dt=Math.min((now-last)/1000,.05);last=now;
 drawJourney(dt);
 drawHomepageMotion(dt);
 drawWheel(dt,now);
 if(state.drag){state.angle=reduced.matches?state.targetAngle:damp(state.angle,state.targetAngle,34,dt);}
 else{const spinning=window.turntable3d?state.motor:state.playing;const target=spinning?state.rpm*6*(1+state.pitch/100):0;state.velocity=damp(state.velocity,target,state.playing?2.4:1.6,dt);if(!reduced.matches)state.angle+=state.velocity*dt;}
 const rotate=`rotate(${state.angle}deg)`;recordArt.forEach(img=>img.style.transform=rotate);backLabel.style.transform=`rotate(${state.angle-12}deg)`;deckLabel.style.transform=rotate;platter.style.transform=rotate;
 if(state.playing){state.elapsed+=dt*rate();const sec=Math.floor(state.elapsed);if(sec!==shownSecond){shownSecond=sec;clock.textContent=`${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;}}
 window.turntable3d?.update(dt,{...state,progress:journey.progress,docked:journey.docked});
 rafId=requestAnimationFrame(frame);
}
const events=[0,1,2,3].map((id)=>({id,date:'Mon 16 Nov',month:'November',time:'18:00',type:'Listening session',title:'Super-Sonic Jazz Festival · Instore Rush Hour',subtitle:'Exclusive Listening Session at Murmur / murmur'}));
function renderEvents(sort='date'){
 const list=$('#event-list');list.replaceChildren();if(sort!=='date'){const h=document.createElement('h3');h.className='month-heading';h.textContent=sort==='month'?'November':'Listening sessions';list.append(h);}
 events.forEach(ev=>{const row=document.createElement('div');row.className='event-row';row.innerHTML=`<time>${ev.date}</time><span><strong>${ev.title}</strong><small>${ev.subtitle}</small></span><span>${ev.time}</span>`;list.append(row);});
}
$$('[data-sort]').forEach(b=>b.addEventListener('click',()=>{$$('[data-sort]').forEach(a=>a.setAttribute('aria-pressed',String(a===b)));renderEvents(b.dataset.sort);}));renderEvents();
const dialog=$('#info-dialog');$('#find-us').addEventListener('click',()=>dialog.showModal());$('#contact-link').addEventListener('click',e=>{e.preventDefault();dialog.showModal();});$('#close-dialog').addEventListener('click',()=>dialog.close());$('#dialog-listen').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();}});$('#back-top').addEventListener('click',()=>scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'}));
let loaded=0;const imgs=$$('img').filter(im=>im.loading!=='lazy');const imageReady=imgs.map(im=>im.complete?Promise.resolve():new Promise(r=>{im.addEventListener('load',r,{once:true});im.addEventListener('error',r,{once:true});})).map(p=>p.then(()=>{loaded++;$('#load-percent').textContent=String(Math.round(loaded/imgs.length*100)).padStart(2,'0');}));
let introStarted=false;
async function revealIntro(){
 if(introStarted)return;introStarted=true;$('#load-percent').textContent='100';$('.loader').classList.add('done');
 if(reduced.matches){document.body.classList.remove('intro-loading');document.body.classList.add('intro-logo','intro-ready');wheel.ready=true;return;}
 await new Promise(r=>setTimeout(r,450));document.body.classList.add('intro-logo');
 await new Promise(r=>setTimeout(r,1250));document.body.classList.remove('intro-loading');document.body.classList.add('intro-ready');wheel.ready=true;wheel.target=wheel.angle+wheel.step;makeBuffer().catch(()=>{});
}
Promise.all([Promise.all(imageReady),document.fonts.ready,new Promise(r=>setTimeout(r,reduced.matches?0:1200))]).then(revealIntro);setTimeout(revealIntro,5000);
update();

const rail=$('#collection');
const originalSleeves=[...rail.children];
for(let copy=1;copy<4;copy++)for(const sleeve of originalSleeves){const clone=sleeve.cloneNode(true);clone.setAttribute('aria-pressed','false');rail.append(clone);}
const sleeves=[...rail.children];
const sleeveMotion=sleeves.map(()=>({amount:0,start:0,active:false,hover:false,focus:false,sway:0,visible:null}));
const wheel={angle:33.75,target:33.75,step:22.5,ready:false,dragging:false,hover:false,focus:false,pauseUntil:0,velocity:0,width:innerWidth,lastInput:0,autoSpeed:0,springVelocity:0};
let wheelPointer=null, suppressSleeveClick=false;
function selectSleeve(el,index){
 if(state.flip)return;
 stopSource();state.album=+el.dataset.album;offset=0;state.elapsed=0;if(state.playing)startSource();
 sleeves.forEach(a=>a.setAttribute('aria-pressed',String(+a.dataset.album===state.album)));
 const delta=((index*wheel.step-wheel.angle+540)%360)-180;wheel.target=wheel.angle+delta;wheel.pauseUntil=performance.now()+6500;update();
}
sleeves.forEach((el,index)=>{
 el.querySelector('img').draggable=false;
 const motion=sleeveMotion[index];
 el.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')motion.hover=true;});
 el.addEventListener('pointerleave',()=>{motion.hover=false;});
 el.addEventListener('focus',()=>{motion.focus=el.matches(':focus-visible');});
 el.addEventListener('blur',()=>{motion.focus=false;});
 el.addEventListener('click',e=>{if(suppressSleeveClick){e.preventDefault();return;}selectSleeve(el,index);});
 el.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const next=(index+(e.key==='ArrowRight'?1:-1)+sleeves.length)%sleeves.length;selectSleeve(sleeves[next],next);sleeves[next].focus({preventScroll:true});});
});
function drawWheel(dt,now){
 if(wheel.ready&&!reduced.matches&&!document.hidden){
  const auto=now>wheel.pauseUntil&&!wheel.hover&&!wheel.focus&&!wheel.dragging;
  wheel.autoSpeed=damp(wheel.autoSpeed,auto?2.8:0,3.5,dt);
  if(wheel.dragging){wheel.angle=damp(wheel.angle,wheel.target,28,dt);}
  else{
   wheel.target+=wheel.autoSpeed*dt;
   const omega=8,delta=wheel.angle-wheel.target,term=wheel.springVelocity+omega*delta,decay=Math.exp(-omega*dt);
   wheel.angle=wheel.target+(delta+term*dt)*decay;wheel.springVelocity=(wheel.springVelocity-omega*term*dt)*decay;
  }
 }else if(reduced.matches){wheel.angle=wheel.target;}
 const w=wheel.width,mobile=w<=700;
 sleeves.forEach((el,index)=>{
  const degrees=((index*wheel.step-wheel.angle+540)%360)-180,theta=degrees*Math.PI/180;
  const motion=sleeveMotion[index],visible=Math.abs(degrees)<78;
  if(motion.visible!==visible){el.style.visibility=visible?'visible':'hidden';el.setAttribute('aria-hidden',String(!visible));el.tabIndex=visible?0:-1;motion.visible=visible;}
  const active=visible&&(motion.hover||motion.focus)&&!wheel.dragging;
  if(active&&!motion.active)motion.start=now;motion.active=active;
  motion.amount=reduced.matches?Number(active):damp(motion.amount,Number(active),8,dt);
  const swayTarget=active&&!reduced.matches?Math.sin((now-motion.start)/2800*Math.PI*2)*4:0;
  motion.sway=reduced.matches?0:damp(motion.sway,swayTarget,9,dt);
  if(!visible)return;
  const x=w*(.5+Math.sin(theta)*.70),y=w*((mobile?.37:.225)+(1-Math.cos(theta))*.28-Math.sin(theta)*.065);
  const lift=1+.25*motion.amount;
  el.style.zIndex=motion.amount>.02?'200':String(Math.round(100+Math.cos(theta)*50));
  el.style.transform=`translate3d(${x}px,${y}px,0) translate(-50%,-50%) perspective(${w}px) rotateX(8deg) rotateY(${-18+motion.sway*1.25}deg) rotateZ(${-9+motion.sway}deg) scale(${lift})`;
 });
}
function sizeSleeves(){wheel.width=innerWidth;const size=335/1440*wheel.width*(wheel.width<=700?1.45:1);sleeves.forEach(el=>{el.style.width=`${size}px`;el.style.left='0';el.style.top='0';});}
rail.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')wheel.hover=true;});
rail.addEventListener('pointerleave',()=>{wheel.hover=false;});
rail.addEventListener('focusin',e=>{wheel.focus=e.target.matches(':focus-visible');});
rail.addEventListener('focusout',e=>{if(!rail.contains(e.relatedTarget))wheel.focus=false;});
rail.addEventListener('pointerdown',e=>{if(e.button!==0||!wheel.ready)return;wheel.velocity=0;wheelPointer={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,time:performance.now(),start:wheel.angle,moved:false};suppressSleeveClick=false;});
rail.addEventListener('pointermove',e=>{
 if(!wheelPointer||e.pointerId!==wheelPointer.id)return;
 const dx=e.clientX-wheelPointer.x,dy=e.clientY-wheelPointer.y;
 if(!wheelPointer.moved){if(Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>8){wheelPointer=null;return;}if(Math.abs(dx)<6)return;wheelPointer.moved=true;wheel.dragging=true;rail.setPointerCapture(e.pointerId);rail.classList.add('dragging');}
 const now=performance.now();wheel.velocity=damp(wheel.velocity,-(e.clientX-wheelPointer.lastX)/wheel.width*95/Math.max(.001,(now-wheelPointer.time)/1000),18,(now-wheelPointer.time)/1000);wheelPointer.lastX=e.clientX;wheelPointer.time=now;
 wheel.target=wheelPointer.start-dx/wheel.width*95;wheel.pauseUntil=now+6500;
});
function releaseWheel(e){
 if(!wheelPointer||e.pointerId!==wheelPointer.id)return;
 if(wheelPointer.moved){suppressSleeveClick=true;const velocity=performance.now()-wheelPointer.time>100?0:wheel.velocity;wheel.springVelocity=velocity;wheel.target=Math.round((wheel.target+Math.max(-14,Math.min(14,velocity*.18)))/wheel.step)*wheel.step;wheel.pauseUntil=performance.now()+6500;setTimeout(()=>{suppressSleeveClick=false;},0);}
 wheelPointer=null;wheel.dragging=false;rail.classList.remove('dragging');
}
rail.addEventListener('pointerup',releaseWheel);rail.addEventListener('pointercancel',releaseWheel);rail.addEventListener('lostpointercapture',releaseWheel);
rail.addEventListener('wheel',e=>{
 if(!wheel.ready||(!e.shiftKey&&Math.abs(e.deltaX)<Math.abs(e.deltaY)))return;
 e.preventDefault();wheel.target+=(e.deltaX||e.deltaY)*.045;wheel.pauseUntil=performance.now()+6500;
},{passive:false});
addEventListener('resize',sizeSleeves);
sizeSleeves();
drawWheel(0,performance.now());


const story=$('.scroll-story'),stage=$('.story-stage'),hero=$('.hero'),player=$('.listening-room'),deck=$('#deck'),flyingRecord=$('#floating-record'),journeyTilt=$('.journey-tilt'),tonearm=$('.story-tonearm'),recordHit=$('#record-hit');
const clamp01=n=>Math.max(0,Math.min(1,n));
const mix=(a,b,t)=>a+(b-a)*t;
const smoothRange=(a,b,t)=>{const x=clamp01((t-a)/(b-a));return x*x*(3-2*x);};
const journey={progress:0,target:0,top:0,travel:1,width:innerWidth,height:innerHeight,base:1,endX:0,endY:0,endScale:1,baseSide:0,docked:false,dirty:true};
function measureJourney(){
 // Measure the resting player once; animation frames only write transforms.
 const previous=player.style.translate;player.style.translate='none';
 const box=deck.getBoundingClientRect(),stageBox=stage.getBoundingClientRect(),width=stage.clientWidth,height=stage.clientHeight;
 journey.width=width;journey.height=height;journey.top=story.getBoundingClientRect().top+scrollY;journey.travel=story.offsetHeight-height;
 journey.base=Math.min(width*(width<=700?.34:.25),height*.36);
 flyingRecord.style.setProperty('--record-base',`${journey.base}px`);flyingRecord.style.width=`${journey.base}px`;flyingRecord.style.height=`${journey.base*546/585}px`;
 const landing=window.turntable3d?.landingRect();
 const diameter=landing?landing.diameter:box.width*416/740;
 journey.endScale=diameter/(journey.base*(1756/1900));
 journey.endX=landing?landing.x-stageBox.left:box.left-stageBox.left+box.width*286.5/740;
 journey.endY=landing?landing.y-stageBox.top:box.top-stageBox.top+box.height*283/556;
 tonearm.style.left=`${box.left-stageBox.left}px`;tonearm.style.top=`${box.top-stageBox.top}px`;tonearm.style.width=`${box.width}px`;tonearm.style.height=`${box.height}px`;
 player.style.translate=previous;
 journey.target=clamp01((scrollY-journey.top)/journey.travel);journey.dirty=true;
}
function drawJourney(dt){
 const p=reduced.matches?journey.target:damp(journey.progress,journey.target,10,dt);journey.progress=Math.abs(p-journey.target)<.0001?journey.target:p;
 const w=journey.width,h=journey.height,t=journey.progress;
 const emerge=smoothRange(.015,.36,t),land=smoothRange(.36,.92,t),turn=smoothRange(.28,.78,t);
 const startX=w*.51,startY=w*(w<=700?.37:.225),midX=w*.53,midY=h*.55;
 let x=mix(startX,midX,emerge),y=mix(startY,midY,emerge),scale=mix(.72,1.12,emerge);
 x=mix(x,journey.endX,land);y=mix(y,journey.endY,land);scale=mix(scale,journey.endScale,land);
 if(reduced.matches){x=journey.endX;y=journey.endY;scale=journey.endScale;}
 const reveal=reduced.matches?smoothRange(.75,.95,t):smoothRange(.005,.09,t);
 const heroOut=smoothRange(.18,.58,t),playerIn=smoothRange(.4,.77,t),playerRise=(1-smoothRange(.36,.82,t))*h*.22;
 hero.style.transform=reduced.matches?'none':`translate3d(0,${-t*h*.9}px,0)`;hero.style.opacity=String(1-heroOut);hero.inert=t>.55;
 player.style.opacity=String(playerIn);player.style.translate=`0 ${reduced.matches?0:playerRise}px`;
 flyingRecord.style.opacity=String(reveal*(window.turntable3d?1-smoothRange(.9,.95,t):1));
 // The source PNG has a small transparent margin. Align the visible disc, not its canvas.
 const localX=journey.base*(960/1900),localY=journey.base*546/585*.5;
 flyingRecord.style.transform=`translate3d(${x-localX*scale}px,${y-localY*scale}px,0) scale(${scale})`;
 journeyTilt.style.transform=`rotateY(${reduced.matches?(turn>=.5?180:0):180*turn}deg) rotateZ(${reduced.matches?0:mix(-12,0,land)*(1-emerge*.35)}deg)`;
 tonearm.style.opacity=String(smoothRange(.85,.95,t));
 const docked=t>=.92;
 if(journey.docked!==docked||journey.dirty){journey.docked=docked;player.inert=!docked;recordHit.disabled=!docked;recordHit.tabIndex=docked?0:-1;flyingRecord.classList.toggle('docked',docked&&!window.turntable3d);journey.dirty=false;}
 const baseSide=turn>=.5?1:0;
 if(baseSide!==journey.baseSide&&!state.flip){journey.baseSide=baseSide;state.side=baseSide^(Math.round(state.flipAngle/180)%2);offset=0;state.elapsed=0;if(state.playing)startSource();update();}
}
addEventListener('scroll',()=>{journey.target=clamp01((scrollY-journey.top)/journey.travel);},{passive:true});
addEventListener('resize',measureJourney);new ResizeObserver(measureJourney).observe(deck);
measureJourney();drawJourney(0);

$$('a[href="#listening-room"]').forEach(link=>link.addEventListener('click',e=>{e.preventDefault();scrollTo({top:journey.top+journey.travel,behavior:reduced.matches?'instant':'smooth'});}));
$$('a[href="#home"],a[href="#collection"]').forEach(link=>link.addEventListener('click',e=>{e.preventDefault();scrollTo({top:journey.top,behavior:reduced.matches?'instant':'smooth'});}));


async function syncNeedleAudio(){
 const should=state.motor&&state.needle&&journey.docked&&!state.flip;
 if(should===state.playing){update();return;}
 if(should){try{await initAudio();state.playing=true;await startSource();}catch{state.playing=false;toast('Tap Start to enable sound.');}}
 else{state.playing=false;stopSource();}update();
}
async function toggleMotor(){if(!journey.docked||state.flip)return;await initAudio();tactileSound('switch');state.motor=!state.motor;await syncNeedleAudio();update();}
async function flipPhysicalRecord(){
 state.flip=true;const resume=state.motor;state.motor=false;state.playing=false;stopSource();$('#flip').disabled=true;$('#cue').disabled=true;update();
 await window.turntable3d.parkArm();
 await window.turntable3d.flipRecord(()=>{state.flipAngle+=180;state.side=1-state.side;offset=0;state.elapsed=0;update();});
 state.flip=false;state.motor=resume;$('#flip').disabled=false;$('#cue').disabled=false;update();
}
$('#cue').addEventListener('click',()=>{initAudio().catch(()=>{});window.turntable3d?.toggleCue();});
window.recordPlayer={
 unlockAudio:()=>initAudio().catch(()=>{}),
 setNeedle:value=>{if(value!==state.needle)tactileSound(value?'needle':'switch');state.needle=value;syncNeedleAudio();},
 toggleMotor,
 seek:amount=>{const resume=state.playing;stopSource();offset=amount*loopDuration();state.elapsed=amount*180;if(resume)startSource();},
 setPitch:value=>{state.pitch=value;$('#pitch').value=String(value);updateRate();},
 dragRecord:(phase,delta,speed)=>{
  if(phase==='start'){state.drag=true;state.targetAngle=state.angle;}
  else if(phase==='move'){state.targetAngle+=delta;state.velocity=Math.max(-600,Math.min(600,speed));if(source)source.playbackRate.setTargetAtTime(Math.max(.1,Math.min(3,Math.abs(speed)/200)),audio.currentTime,.035);}
  else{state.drag=false;updateRate();}
 }
};
addEventListener('turntable-ready',()=>{measureJourney();journey.dirty=true;update();});
addEventListener('turntable-resize',measureJourney);


// Scroll-driven lower-page motion: stable text layout and independently drifting photos.
const aboutSection=$('#about'),aboutCopy=$('.about-copy'),photoLayers=[$('.shop-one'),$('.shop-two')];
const typedCharacters=[];
for(const paragraph of aboutCopy.children){
 const content=paragraph.textContent,accessible=document.createElement('span'),visual=document.createElement('span');accessible.className='sr-only';accessible.textContent=content;visual.setAttribute('aria-hidden','true');visual.className='typed-copy';
 for(const char of content){const span=document.createElement('span');span.className='typed-character';span.textContent=char;visual.append(span);typedCharacters.push(span);}
 paragraph.replaceChildren(accessible,visual);
}
const homepageMotion={top:0,height:1,start:0,end:1,viewport:innerHeight,scroll:scrollY,typed:0};
function measureHomepageMotion(){
 const rect=aboutSection.getBoundingClientRect();homepageMotion.top=rect.top+scrollY;homepageMotion.height=rect.height;homepageMotion.viewport=innerHeight;
 homepageMotion.start=homepageMotion.top-innerHeight*.6;homepageMotion.end=Math.max(homepageMotion.start+240,homepageMotion.top+rect.height-innerHeight*.65);
}
function drawHomepageMotion(dt){
 const m=homepageMotion;m.scroll=reduced.matches?scrollY:damp(m.scroll,scrollY,12,dt);
 const progress=clamp01((m.scroll-m.start)/(m.end-m.start));
 const count=reduced.matches?typedCharacters.length:Math.floor(progress*typedCharacters.length);
 if(count!==m.typed){for(let i=Math.min(count,m.typed);i<Math.max(count,m.typed);i++)typedCharacters[i].style.opacity=i<count?'1':'0';m.typed=count;}
 const through=clamp01((m.scroll-(m.top-m.viewport))/(m.height+m.viewport));const distance=innerWidth<=700?34:76;
 photoLayers.forEach((layer,index)=>{const y=reduced.matches?0:(through*2-1)*distance*(index===0?-1:1);layer.style.transform=`translate3d(0,${y}px,0)`;});
}
addEventListener('resize',measureHomepageMotion);new ResizeObserver(measureHomepageMotion).observe(aboutSection);
reduced.addEventListener('change',()=>{measureHomepageMotion();drawHomepageMotion(0);});
measureHomepageMotion();drawHomepageMotion(0);rafId=requestAnimationFrame(frame);
