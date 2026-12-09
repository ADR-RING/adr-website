import {RingScene} from './ring-renderer.js';

document.documentElement.classList.add('js-ready');
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const scenes=[...document.querySelectorAll('.model-stage')].map(stage=>new RingScene(stage,{reduceMotion:reducedMotion.matches}));
for(const scene of scenes)scene.init().catch(error=>{console.warn('Ring preview:',error.message);scene.fallback();});

const revealObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){e.target.classList.add('visible');revealObserver.unobserve(e.target);}},{threshold:.12});
document.querySelectorAll('.reveal').forEach(el=>revealObserver.observe(el));

const story=document.querySelector('.ring-journey');
const journeyScene=scenes.find(s=>s.kind==='journey');
const panels=[...document.querySelectorAll('[data-journey-panel]')];
const chapterNames=['The finishes','ADR 1','Made for you','Explore inside','Together','Connected','The companion app'];
const chapterStops=[.4,1.4,2.4,4.5,7.9,8.8,10];
let activeChapter=-1,scrollDirty=true;
function updateStory(){
 const sticky=story.querySelector('.journey-sticky'),top=innerWidth<=600?62:70;
 const progress=Math.max(0,Math.min(1,(top-story.getBoundingClientRect().top)/Math.max(1,story.offsetHeight-sticky.offsetHeight)));
 journeyScene.journeyTarget=progress;journeyScene.dirty=true;
 const q=progress*11;const chapter=q<1?0:q<2?1:q<3?2:q<7?3:q<8?4:q<9?5:6;
 document.querySelector('.part-access').hidden=!(q>=3.8&&q<6.7);
 if(chapter!==activeChapter){activeChapter=chapter;story.dataset.chapter=String(chapter);panels.forEach((panel,i)=>{panel.classList.toggle('active',i===chapter);panel.setAttribute('aria-hidden',String(i!==chapter));});document.querySelector('#journey-position').textContent=chapterNames[chapter];document.querySelector('#journey-prev').disabled=chapter===0;document.querySelector('#journey-next').disabled=chapter===6;}
 document.querySelector('.finish-carousel-controls').hidden=chapter!==0;
 document.querySelector('.journey-stage canvas').tabIndex=chapter===0?0:-1;
 document.querySelector('.journey-track span').style.transform=`scaleX(${progress})`;scrollDirty=false;
}
function goChapter(index){const top=innerWidth<=600?62:70;const travel=story.offsetHeight-story.querySelector('.journey-sticky').offsetHeight;scrollTo({top:scrollY+story.getBoundingClientRect().top-top+travel*(chapterStops[Math.max(0,Math.min(6,index))]/11),behavior:reducedMotion.matches?'instant':'smooth'});}
addEventListener('scroll',()=>{scrollDirty=true;},{passive:true});addEventListener('resize',()=>{scrollDirty=true;});
document.querySelector('#journey-prev').addEventListener('click',()=>goChapter(activeChapter-1));document.querySelector('#journey-next').addEventListener('click',()=>goChapter(activeChapter+1));

let lastTime=0;
function frame(time){const dt=Math.min((time-lastTime)/1000,.05);lastTime=time;if(scrollDirty)updateStory();if(!document.hidden)for(const scene of scenes)scene.render(time/1000,dt);requestAnimationFrame(frame);}
requestAnimationFrame(frame);
reducedMotion.addEventListener('change',()=>{for(const scene of scenes){scene.reduced=reducedMotion.matches;scene.dirty=true;}});

const motionButton=document.querySelector('.motion-control');
motionButton.addEventListener('click',()=>{const paused=motionButton.getAttribute('aria-pressed')!=='true';motionButton.setAttribute('aria-pressed',String(paused));motionButton.setAttribute('aria-label',paused?'Resume ring animation':'Pause ring animation');motionButton.classList.toggle('is-paused',paused);for(const scene of scenes){scene.paused=paused;scene.dirty=true;}});

const finishes={sterling:{name:'Sterling',description:'A timeless silver tone. Understated by nature.'},aurum:{name:'Aurum',description:'A warm golden tone. A quiet touch of distinction.'},rose:{name:'Rosé',description:'A soft rose tone. Warmth in the smallest detail.'},phantom:{name:'Phantom',description:'A deep graphite tone. Quietly confident.'}};
const finishKeys=Object.keys(finishes);let selectedFinish='sterling';
function chooseFinish(key){
 if(!finishes[key])return;selectedFinish=key;
 for(const scene of scenes)scene.setFinish(key);
 document.querySelectorAll('[data-finish]').forEach(button=>{const selected=button.dataset.finish===key;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));});
 document.querySelector('#carousel-finish-name').textContent=`ADR ${finishes[key].name}`;
 document.querySelector('.finish-name').textContent=`ADR ${finishes[key].name}`;
 document.querySelector('.finish-description').textContent=finishes[key].description;
 document.querySelector('#wait-finish').value=finishes[key].name;
 try{sessionStorage.setItem('adr-selected-finish',key);}catch{}
}
function cycleFinish(direction){chooseFinish(finishKeys[(finishKeys.indexOf(selectedFinish)+direction+4)%4]);}
journeyScene.onFinishSelect=index=>chooseFinish(finishKeys[index]);
document.querySelectorAll('[data-finish]').forEach(button=>button.addEventListener('click',()=>chooseFinish(button.dataset.finish)));
document.querySelector('#finish-prev').addEventListener('click',()=>cycleFinish(-1));
document.querySelector('#finish-next').addEventListener('click',()=>cycleFinish(1));
document.querySelector('#explore-finish').addEventListener('click',()=>goChapter(1));
try{const remembered=sessionStorage.getItem('adr-selected-finish');if(finishes[remembered])chooseFinish(remembered);}catch{}



let previousFocus;
document.querySelectorAll('[data-open]').forEach(button=>button.addEventListener('click',()=>{previousFocus=button;const dialog=document.getElementById(button.dataset.open);dialog.showModal();document.body.style.overflow='hidden';}));
document.querySelectorAll('dialog').forEach(dialog=>{
 dialog.querySelector('.dialog-close').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
 dialog.addEventListener('close',()=>{document.body.style.overflow='';previousFocus?.focus();});
});
document.querySelectorAll('form').forEach(form=>form.addEventListener('submit',event=>{
 event.preventDefault();if(!form.reportValidity())return;
 const data=Object.fromEntries(new FormData(form));
 const result=form.querySelector('.form-result');
 try{sessionStorage.setItem(`adr-preview-${form.dataset.kind}`,JSON.stringify({...data,createdAt:new Date().toISOString()}));result.textContent='Saved for this preview session. Nothing has been sent to ADR.';}catch{result.textContent='Preview complete. Browser storage is unavailable, so no details were saved or sent.';}
}));
document.querySelector('#year').textContent=new Date().getFullYear();

const partInfo={battery:['Curved battery','A curved rechargeable cell is proposed to power the ring. Cell capacity and haptic power requirements still need to be matched.'],touch:['Touch sensing','A copper electrode behind the recessed circle detects the intended touch gesture. Metal isolation and sensitivity remain in development.'],haptic:['Haptic feedback','A miniature vibration motor would provide a discreet tactile response. Its driver controls the feedback pattern.'],rotation:['Rotation sensing','Hall sensors and a magnetic track are proposed to measure movement of the outer band.'],magnets:['Magnetic track','Targets on the fixed core would let the Hall sensors detect relative rotation.'],flex:['Flexible circuit','The curved polyimide circuit connects the sensors, controller and power components. Routing shown is illustrative.'],control:['Bluetooth control','The miniature controller is intended to manage the ring and communicate with your paired phone. RF design remains to be validated.']};
const tooltip=document.querySelector('.part-tooltip');
journeyScene.onPartHover=(key,point)=>{journeyScene.hoveredPart=key||'';journeyScene.dirty=true;document.querySelectorAll('[data-part]').forEach(b=>{const active=!!key&&(b.dataset.part===key||(key==='magnets'&&b.dataset.part==='rotation'));b.classList.toggle('is-highlighted',active);b.setAttribute('aria-pressed',String(active));});tooltip.hidden=!key;if(!key)return;tooltip.querySelector('strong').textContent=partInfo[key][0];tooltip.querySelector('p').textContent=partInfo[key][1];const w=journeyScene.stage.clientWidth,h=journeyScene.stage.clientHeight;tooltip.style.left=`${Math.max(12,Math.min(w-286,(point?.x??w*.6)+16))}px`;tooltip.style.top=`${Math.max(16,Math.min(h-210,(point?.y??h*.55)-100))}px`;};
document.querySelectorAll('[data-part]').forEach(b=>{
 const show=()=>{journeyScene.pendingPick=null;journeyScene.onPartHover(b.dataset.part);};
 b.addEventListener('pointerenter',show);b.addEventListener('focus',show);b.addEventListener('click',show);
 b.addEventListener('pointerleave',()=>{if(document.activeElement!==b)journeyScene.onPartHover('');});
 b.addEventListener('blur',()=>{if(!b.matches(':hover'))journeyScene.onPartHover('');});
});
addEventListener('keydown',e=>{if(e.key==='Escape')journeyScene.onPartHover('');});

// Hover holds the chosen finish; idle cycling resumes after a short pause.
const finishScene=scenes.find(scene=>scene.kind==='finish');
let finishCycleTime=0,finishHover=false,finishResumeAt=0;
const lowerSwatches=document.querySelector('.swatches');
function holdFinish(key){chooseFinish(key);finishCycleTime=0;finishResumeAt=performance.now()+6500;}
lowerSwatches.querySelectorAll('[data-finish]').forEach(button=>{
 button.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse'){finishHover=true;holdFinish(button.dataset.finish);}});
 button.addEventListener('focus',()=>holdFinish(button.dataset.finish));
 button.addEventListener('click',()=>holdFinish(button.dataset.finish));
});
lowerSwatches.addEventListener('pointerleave',()=>{finishHover=false;finishResumeAt=performance.now()+3000;});
let finishCycleLast=performance.now();
function cyclePreview(now){const elapsed=Math.min((now-finishCycleLast)/1000,.1);finishCycleLast=now;
 if(finishScene?.visible&&!document.hidden&&!finishHover&&!lowerSwatches.matches(':focus-within')&&!finishScene.paused&&!reducedMotion.matches&&now>finishResumeAt){finishCycleTime+=elapsed;if(finishCycleTime>=5){finishCycleTime=0;cycleFinish(1);}}
 requestAnimationFrame(cyclePreview);
}
requestAnimationFrame(cyclePreview);
