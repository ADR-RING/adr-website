// Dependency-free WebGL renderer. Geometry is the user's original two-part STL assembly.
const VERTEX = `
attribute vec3 aPosition;
attribute vec3 aNormal;
uniform mat4 uProjection;
uniform mat4 uModel;
uniform float uCamera;
varying vec3 vPosition;
varying vec3 vNormal;
varying vec3 vLocal;
void main(){
 vec4 p=uModel*vec4(aPosition,1.0);
 vPosition=p.xyz;
 vNormal=normalize(mat3(uModel)*aNormal);
 vLocal=aPosition;
 p.z-=uCamera;
 gl_Position=uProjection*p;
}`;
const FRAGMENT = `
precision highp float;
varying vec3 vPosition;
varying vec3 vNormal;
varying vec3 vLocal;
uniform vec3 uColor;
uniform float uCamera;
uniform float uDark;
uniform float uTime;
uniform float uMetalness;
uniform float uAlpha;
uniform float uTouch;
uniform float uHighlight;
const float PI=3.14159265;
// Analytic studio environment: large diffusion panels, vertical strip lights,
// a dark ceiling flag and a soft ground bounce. No external texture requests.
vec3 environment(vec3 r){
 float phi=atan(r.z,r.x);
 float strips=pow(abs(sin(phi*1.65+.2)),9.0);
 float broad=smoothstep(-.6,.55,r.y);
 vec3 env=mix(vec3(.19,.20,.23),vec3(.82,.85,.9),broad);
 env*=.35+.65*strips;
 float panel=pow(max(0.0,dot(r,normalize(vec3(-.8,.9,1.3)))),16.0);
 float side=pow(max(0.0,dot(r,normalize(vec3(1.0,.35,.7)))),30.0);
 float rim=pow(max(0.0,dot(r,normalize(vec3(.2,-.1,-1.0)))),24.0);
 env+=vec3(2.7)*panel+vec3(1.8)*side+vec3(1.5,1.6,1.8)*rim;
 env+=vec3(.11)*(1.0-smoothstep(-.9,.1,r.y));
 return env;
}
void main(){
 vec3 n=normalize(vNormal);
 if(!gl_FrontFacing)n=-n;
 vec3 v=normalize(vec3(0.0,0.0,uCamera)-vPosition);
 vec3 r=reflect(-v,n);
 float ndv=max(dot(n,v),0.0);
 vec3 base=uColor;
 vec3 fresnel=base+(vec3(1.0)-base)*pow(1.0-ndv,5.0);
 vec3 light=environment(r);
 float diffuse=.15+.14*max(dot(n,normalize(vec3(-1.5,2.0,3.0))),0.0);
 vec3 metallic=light*fresnel+base*diffuse;
 float lambert=.34+.66*max(dot(n,normalize(vec3(-1.5,2.0,3.0))),0.0);
 vec3 matte=base*lambert+light*.025;
 vec3 color=mix(matte,metallic,uMetalness);
 // Fine, restrained machining sheen; no displacement of the source geometry.
 float brush=sin(vPosition.z*650.0)*.008;
 color+=brush;
 color=mix(color,color*.55+vec3(.018),uDark);
 color=vec3(1.0)-exp(-color*1.25);
 color=pow(max(color,vec3(0.0)),vec3(1.0/2.2));
 // Recess centre and face normal measured from the source STL, not screen pixels.
 vec3 buttonNormal=vec3(.382683432,-.923879533,0.0);
 vec3 centre=buttonNormal*(12.865283/14.25);
 vec3 delta=vLocal-centre;
 float plane=abs(dot(delta,buttonNormal));
 float radius=length(delta-dot(delta,buttonNormal)*buttonNormal);
 float rim=(1.0-smoothstep(.007,.018,abs(radius-.200)))*(1.0-smoothstep(.018,.032,plane));
 float fill=(1.0-smoothstep(.17,.205,radius))*(1.0-smoothstep(.012,.030,plane));
 float pulse=.65+.35*sin(uTime*2.8);
 color=mix(color,vec3(.47,.83,.70),uTouch*(rim*.80+fill*.16)*pulse);
 color=mix(color,vec3(.72,.48,1.0),uHighlight*(.16+.62*pow(1.0-ndv,2.0)));
 color+=uHighlight*vec3(.08,.035,.12);
 gl_FragColor=vec4(color,uAlpha);
}`;

const identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
function multiply(a,b){const r=new Float32Array(16);for(let c=0;c<4;c++)for(let row=0;row<4;row++)for(let k=0;k<4;k++)r[c*4+row]+=a[k*4+row]*b[c*4+k];return r;}
function rotation(x,y,z){
 const cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
 return multiply(multiply(new Float32Array([cz,sz,0,0,-sz,cz,0,0,0,0,1,0,0,0,0,1]),new Float32Array([cy,0,-sy,0,0,1,0,0,sy,0,cy,0,0,0,0,1])),new Float32Array([1,0,0,0,0,cx,sx,0,0,-sx,cx,0,0,0,0,1]));
}
function perspective(aspect){const f=1/Math.tan(32*Math.PI/360),n=.1,far=30;return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+n)/(n-far),-1,0,0,2*far*n/(n-far),0]);}
function shader(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
let sharedGeometry;
function loadGeometry(){return sharedGeometry??=Promise.all([1,2].map(async i=>{const response=await fetch(`assets/ring-part-${i}.bin`);if(!response.ok)throw new Error('CAD mesh could not be loaded');return new Float32Array(await response.arrayBuffer());}));}
let sharedElectronics;
function loadElectronics(){return sharedElectronics??=Promise.all([fetch('assets/electronics.json').then(r=>{if(!r.ok)throw new Error('Electronics metadata unavailable');return r.json();}),fetch('assets/electronics.bin').then(r=>{if(!r.ok)throw new Error('Electronics meshes unavailable');return r.arrayBuffer();})]);}
export class RingScene{
 constructor(stage,{reduceMotion=false}={}){
  this.stage=stage;this.canvas=stage.querySelector('canvas');this.kind=stage.dataset.scene;this.reduced=reduceMotion;
  this.visible=false;this.ready=false;this.dirty=true;this.dragX=0;this.dragY=0;this.spin=0;this.explode=0;this.color=[.78,.8,.84];this.targetColor=[...this.color];this.dark=0;this.targetDark=0;this.designProgress=0;this.paused=false;this.elapsed=0;this.time=0;
  this.hardwareExpansion=1;this.currentExpansion=1;this.selectedPart='all';
  this.finishIndex=0;this.carouselAngle=0;this.carouselTarget=0;this.carouselHits=[];
 }
 async init(){
  const gl=this.canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:'low-power'});if(!gl)throw new Error('WebGL unavailable');this.gl=gl;
  const program=gl.createProgram();gl.attachShader(program,shader(gl,gl.VERTEX_SHADER,VERTEX));gl.attachShader(program,shader(gl,gl.FRAGMENT_SHADER,FRAGMENT));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));this.program=program;gl.useProgram(program);
  this.uniforms=Object.fromEntries(['uProjection','uModel','uCamera','uColor','uDark','uTime','uMetalness','uAlpha','uTouch','uHighlight'].map(n=>[n,gl.getUniformLocation(program,n)]));this.position=gl.getAttribLocation(program,'aPosition');this.normal=gl.getAttribLocation(program,'aNormal');
  this.meshes=(await loadGeometry()).map(data=>{const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);return {buffer,count:data.length/6};});
  if(this.kind==='electronics'||this.kind==='journey'){
   const [metadata,bytes]=await loadElectronics();this.hardware=metadata.map(item=>{const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(bytes,item.offset,item.bytes/4),gl.STATIC_DRAW);return {...item,buffer,vertices:new Float32Array(bytes,item.offset,item.bytes/4)};});
  }
  gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
  this.resizeObserver=new ResizeObserver(()=>{this.resize();this.dirty=true;});this.resizeObserver.observe(this.stage);
  this.visibilityObserver=new IntersectionObserver(entries=>{this.visible=entries[0].isIntersecting;this.dirty=true;},{rootMargin:'80px'});this.visibilityObserver.observe(this.stage);
  this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.ready=false;this.fallback();});
  this.interactions();this.resize();this.ready=true;this.stage.dataset.loaded='true';
 }
 resize(){const {width,height}=this.stage.getBoundingClientRect();const dpr=Math.min(devicePixelRatio||1,1.75);this.canvas.width=Math.round(width*dpr);this.canvas.height=Math.round(height*dpr);this.gl.viewport(0,0,this.canvas.width,this.canvas.height);this.aspect=width/height;}
 interactions(){
  if(this.kind==='journey'){
   let drag=null;
   const location=e=>{const r=this.canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
   this.canvas.addEventListener('pointerdown',e=>{
    const q=(this.journeyTarget||0)*11;
    if(q>=3.8&&q<6.7){this.pendingPick=location(e);this.dirty=true;return;}
    if(q>=1)return;drag={x:e.clientX,y:e.clientY,last:e.clientX,time:e.timeStamp,angle:this.carouselAngle,moved:false};this.draggingCarousel=true;
   });
   this.canvas.addEventListener('pointermove',e=>{
    if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.abs(dy)>Math.abs(dx)+8){drag=null;this.draggingCarousel=false;this.onFinishSelect?.(((Math.round(this.carouselAngle)%4)+4)%4);return;}if(Math.abs(dx)>4)drag.moved=true;
     this.carouselAngle=drag.angle-dx/(this.stage.clientWidth*.27);this.carouselTarget=this.carouselAngle;this.carouselVelocity=0;this.dirty=true;return;}
    const q=(this.journeyTarget||0)*11;if(e.pointerType!=='touch'&&q>=3.8&&q<6.7){this.pendingPick=location(e);this.dirty=true;}
   });
   const release=e=>{if(!drag)return;const moved=drag.moved;drag=null;this.draggingCarousel=false;
    if(moved){const index=((Math.round(this.carouselAngle)%4)+4)%4;this.onFinishSelect?.(index);return;}
    const pos=location(e);const hits=this.carouselHits.filter(h=>Math.hypot(pos.x-h.x,pos.y-h.y)<h.radius).sort((a,b)=>a.depth-b.depth);if(hits[0])this.onFinishSelect?.(hits[0].index);
   };
   this.canvas.addEventListener('pointerup',release);this.canvas.addEventListener('pointerleave',e=>{release(e);this.pendingPick=null;this.onPartHover?.('');});
   let wheelTotal=0,wheelTime=0;
   this.canvas.addEventListener('wheel',e=>{if((this.journeyTarget||0)*11>=1||Math.abs(e.deltaX)<=Math.abs(e.deltaY))return;e.preventDefault();if(e.timeStamp-wheelTime>250)wheelTotal=0;wheelTotal+=e.deltaX;if(Math.abs(wheelTotal)>55&&e.timeStamp-wheelTime>450){this.onFinishSelect?.((this.finishIndex+(wheelTotal>0?1:3))%4);wheelTotal=0;wheelTime=e.timeStamp;}},{passive:false});
   this.canvas.addEventListener('pointercancel',()=>{drag=null;this.draggingCarousel=false;this.onFinishSelect?.(((Math.round(this.carouselAngle)%4)+4)%4);});
   this.canvas.addEventListener('keydown',e=>{if((this.journeyTarget||0)*11>=1)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();this.onFinishSelect?.((this.finishIndex+(e.key==='ArrowRight'?1:3))%4);}});
   return;
  }
  if(this.kind==='design')return;
  let pointer=null,lastX=0,lastY=0;
  this.canvas.addEventListener('pointerdown',e=>{pointer=e.pointerId;lastX=e.clientX;lastY=e.clientY;this.canvas.setPointerCapture(e.pointerId);});
  this.canvas.addEventListener('pointermove',e=>{if(pointer!==e.pointerId)return;this.dragY+=(e.clientX-lastX)*.009;this.dragX+=(e.clientY-lastY)*.004;this.dragX=Math.max(-1,Math.min(1,this.dragX));lastX=e.clientX;lastY=e.clientY;this.dirty=true;});
  const release=()=>{pointer=null;};this.canvas.addEventListener('pointerup',release);this.canvas.addEventListener('pointercancel',release);
  this.canvas.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key)){e.preventDefault();if(e.key==='ArrowLeft')this.dragY-=.15;if(e.key==='ArrowRight')this.dragY+=.15;if(e.key==='ArrowUp')this.dragX-=.1;if(e.key==='ArrowDown')this.dragX+=.1;if(e.key==='Home')this.dragX=this.dragY=0;this.dirty=true;}});
 }
 setFinish(key){const finishes={sterling:{c:[.78,.8,.84],d:0},aurum:{c:[.92,.67,.31],d:0},rose:{c:[.88,.49,.37],d:0},phantom:{c:[.13,.14,.17],d:.6}};this.targetColor=finishes[key].c;this.targetDark=finishes[key].d;this.finishIndex=Object.keys(finishes).indexOf(key);let delta=this.finishIndex-this.carouselAngle;delta=((delta+2)%4+4)%4-2;this.carouselTarget=this.carouselAngle+delta;this.dirty=true;}
 fallback(){this.canvas.hidden=true;this.stage.querySelector('.model-fallback').hidden=false;this.stage.dataset.loaded='fallback';}
 draw(mesh,model,color,metalness=1,alpha=1,touch=0,highlight=0){
  const gl=this.gl;gl.uniformMatrix4fv(this.uniforms.uModel,false,model);gl.uniform3fv(this.uniforms.uColor,color);gl.uniform1f(this.uniforms.uMetalness,metalness);gl.uniform1f(this.uniforms.uAlpha,alpha);gl.uniform1f(this.uniforms.uTouch,touch);gl.uniform1f(this.uniforms.uHighlight,highlight);gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);gl.enableVertexAttribArray(this.position);gl.vertexAttribPointer(this.position,3,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(this.normal);gl.vertexAttribPointer(this.normal,3,gl.FLOAT,false,24,12);gl.drawArrays(gl.TRIANGLES,0,mesh.count);
 }
 project(point,model,camera){
  const p=[0,0,0];for(let row=0;row<3;row++)p[row]=model[row]*point[0]+model[4+row]*point[1]+model[8+row]*point[2]+model[12+row];
  const f=1/Math.tan(32*Math.PI/360),depth=camera-p[2];
  return {x:(.5+.5*f*p[0]/(this.aspect*depth))*this.stage.clientWidth,y:(.5-.5*f*p[1]/depth)*this.stage.clientHeight,depth,p};
 }
 hardwareTransform(part,group,expansion){
  const offsets={battery:[.85,.8,.45],haptic:[1.1,-.35,.35],touch:[.25,-1.25,.4],rotation:[-.9,.6,.3],magnets:[0,0,-.55],control:[-.8,-.8,.5],flex:[0,0,0]};
  const local=identity(),v=offsets[part]||[0,0,0];for(let j=0;j<3;j++)local[12+j]=v[j]*expansion;
  return multiply(group,local);
 }
 pickPart(point,camera){
  const f=1/Math.tan(32*Math.PI/360),worldO=[0,0,camera],worldD=[(2*point.x/this.stage.clientWidth-1)*this.aspect/f,(1-2*point.y/this.stage.clientHeight)/f,-1];let nearest=Infinity,part='';
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  for(const {mesh,model:m} of this.pickMeshes){
   const scale2=m[0]*m[0]+m[1]*m[1]+m[2]*m[2];const inverse=v=>[dot([m[0],m[1],m[2]],v)/scale2,dot([m[4],m[5],m[6]],v)/scale2,dot([m[8],m[9],m[10]],v)/scale2];
   const o=inverse(worldO.map((v,i)=>v-m[12+i])),d=inverse(worldD),v=mesh.vertices;
   for(let i=0;i<v.length;i+=18){const a=[v[i],v[i+1],v[i+2]],e1=[v[i+6]-a[0],v[i+7]-a[1],v[i+8]-a[2]],e2=[v[i+12]-a[0],v[i+13]-a[1],v[i+14]-a[2]],h=cross(d,e2),det=dot(e1,h);if(Math.abs(det)<1e-9)continue;const inv=1/det,s=o.map((x,j)=>x-a[j]),u=inv*dot(s,h);if(u<0||u>1)continue;const q=cross(s,e1),w=inv*dot(d,q);if(w<0||u+w>1)continue;const t=inv*dot(e2,q);if(t>0&&t<nearest){nearest=t;part=mesh.part;}}
  }return part;
 }
 renderJourney(dt,animate){
  const smooth=(a,b,v)=>{const u=Math.max(0,Math.min(1,(v-a)/(b-a)));return u*u*(3-2*u);};
  const target=this.journeyTarget||0;
  this.journeyProgress??=target;
  this.journeyProgress+=(target-this.journeyProgress)*(this.reduced?1:Math.min(1,dt*12));
  const q=this.journeyProgress*11,t=this.elapsed,mobile=this.stage.clientWidth<=600;
  const gather=smooth(1.0,1.85,q),handoff=smooth(1.55,2.55,q);
  const open=smooth(2.85,3.8,q)*(1-smooth(6.7,7.7,q));
  const focus=smooth(3.3,4.35,q);
  const camera=mobile?6.5:6.1;
  const gl=this.gl;gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);
  gl.uniformMatrix4fv(this.uniforms.uProjection,false,perspective(this.aspect));gl.uniform1f(this.uniforms.uCamera,camera);gl.uniform1f(this.uniforms.uTime,t);gl.uniform1f(this.uniforms.uDark,0);
  const tint=smooth(2.8,3.7,q)*(1-smooth(7.1,8.1,q));
  const rgb=[247,247,249].map((v,i)=>Math.round(v+([18,20,22][i]-v)*tint));
  this.stage.closest('.journey-sticky').style.background=`rgb(${rgb.join(',')})`;
  this.stage.closest('.ring-journey').style.setProperty('--journey-ink',tint>.55?'#f5f5f7':'#1d1d1f');
  this.stage.closest('.ring-journey').style.setProperty('--journey-muted',tint>.55?'#a4adb1':'#85858b');
  const makeModel=(x,y,z,scale,rx,ry,rz)=>{const m=rotation(rx,ry,rz);for(let c=0;c<3;c++)for(let row=0;row<3;row++)m[c*4+row]*=scale;m[12]=x;m[13]=y;m[14]=z;return m;};
  if(!this.draggingCarousel){
   if(this.reduced){this.carouselAngle=this.carouselTarget;this.carouselVelocity=0;}
   else{const omega=7,displacement=this.carouselAngle-this.carouselTarget,v=this.carouselVelocity||0,e=Math.exp(-omega*dt),j=v+omega*displacement;this.carouselAngle=this.carouselTarget+(displacement+j*dt)*e;this.carouselVelocity=(v-omega*j*dt)*e;}
  }
  this.carouselHits=[];
  const colors=[[.78,.8,.84],[.92,.67,.31],[.88,.49,.37],[.13,.14,.17]];
  const selected=this.hoveredPart||'all';this.pickMeshes=[];
  if(!(q>=3.8&&q<6.7)&&this.hoveredPart)this.onPartHover?.('');
  const dock=smooth(8.05,9.55,q),phone=this.stage.closest('.journey-sticky').querySelector('.journey-phone');
  if(phone){phone.style.opacity=smooth(7.9,8.6,q);phone.setAttribute('aria-hidden',String(q<8.6));}
  // One persistent primary assembly: position, scale and orientation all interpolate.
  // A single centred product, with a small turn as its finish blends.
  const phase=((this.carouselAngle%4)+4)%4,from=Math.floor(phase),mix=smooth(0,1,phase-from),to=(from+1)%4;
  const shellColor=colors[from].map((value,i)=>value+(colors[to][i]-value)*mix);
  const shellDark=(from===3?.6:0)*(1-mix)+(to===3?.6:0)*mix;
  const arrival=this.reduced?1:smooth(0,1.3,t);
  let x=(mobile?0:this.aspect*.64)*handoff;
  let y=-.07*(1-gather)+(mobile?-.65:-.38)*gather+(mobile?0:.38)*handoff;
  let scale=((mobile?.65:(this.stage.clientHeight<710?.72:.84))*(1-gather)+(mobile?.82:1)*gather)*(1-open*(mobile?.52:.46))*Math.max(.005,arrival);
  if(mobile)y+=open*.35;
  let rx=.65*(1-focus)-.94*focus;
  let ry=-.30+(animate?Math.sin(t*.19)*.06:0)+Math.sin(this.carouselAngle*Math.PI*2)*.42*(1-gather);
  let rz=-.32*(1-focus)+.12*focus+(1-arrival)*.16;
  this.showcaseSpin??=0;
  if(animate&&q<1.55)this.showcaseSpin+=dt*.12;
  const spin=Math.atan2(Math.sin(this.showcaseSpin),Math.cos(this.showcaseSpin));
  ry+=spin*(1-handoff);
  // Fit the opening ring between the real text and controls at any viewport size.
  if(handoff<1){
   const sticky=this.stage.closest('.journey-sticky'),bounds=this.stage.getBoundingClientRect();
   const panel=sticky.querySelector(`[data-journey-panel="${q<1?0:1}"]`);
   const controls=sticky.querySelector('.finish-carousel-controls');
   const upper=panel.getBoundingClientRect().bottom-bounds.top+18;
   if(!controls.hidden)this.openingControlsTop=controls.getBoundingClientRect().top-bounds.top;
   const lower=(q<1?(this.openingControlsTop??this.stage.clientHeight-150):this.stage.clientHeight-70)-16;
   const room=Math.max(50,lower-upper),centre=(upper+lower)/2,f=1/Math.tan(32*Math.PI/360);
   const fitScale=Math.min(scale,room*camera/(f*this.stage.clientHeight)*.78);
   const fitY=(1-centre/this.stage.clientHeight*2)*camera/f;
   y=fitY*(1-handoff)+y*handoff;scale=fitScale*(1-handoff)+scale*handoff;
  }

  if(dock>0&&phone){
   const dest=phone.querySelector('#phone-ring-dock').getBoundingClientRect(),bounds=this.stage.getBoundingClientRect(),f=1/Math.tan(32*Math.PI/360);
   const px=dest.left+dest.width/2-bounds.left,py=dest.top+dest.height/2-bounds.top;
   const tx=(px/this.stage.clientWidth*2-1)*this.aspect*camera/f,ty=(1-py/this.stage.clientHeight*2)*camera/f,ts=dest.width*.38*2*camera/(f*this.stage.clientHeight);
   x+=(tx-x)*dock;y+=(ty-y)*dock;scale+=(ts-scale)*dock;rx+=(.35-rx)*dock;ry*=1-dock;rz*=1-dock;
  }
  const main=makeModel(x,y-(1-arrival)*.2,0,scale,rx,ry,rz);
  gl.uniform1f(this.uniforms.uDark,0);
  if(main){
   if(open>.001){
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    this.partEmphasis??={};
    for(const mesh of this.hardware){
     const emphasized=selected==='all'||selected===mesh.part||(selected==='rotation'&&mesh.part==='magnets');
     const desired=emphasized?1:.28;
     this.partEmphasis[mesh.part]??=desired;
     // Part emphasis eases as the narrative changes.
     const weight=this.partEmphasis[mesh.part]+(desired-this.partEmphasis[mesh.part])*(this.reduced?1:Math.min(1,dt*6));this.partEmphasis[mesh.part]=weight;
     const model=this.hardwareTransform(mesh.part,main,open);
     this.partGlow??={};const glowTarget=selected!=='all'&&emphasized?1:0;const glow=(this.partGlow[mesh.part]||0)+(glowTarget-(this.partGlow[mesh.part]||0))*(this.reduced?1:Math.min(1,dt*9));this.partGlow[mesh.part]=glow;
     this.draw(mesh,model,mesh.color.map(v=>v*weight),mesh.metalness,open,0,glow);this.pickMeshes.push({mesh,model});
    }
    gl.disable(gl.BLEND);
   }
   const alpha=1-open*.985;
   gl.uniform1f(this.uniforms.uDark,shellDark);
   if(open>.001){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.enable(gl.CULL_FACE);}
   for(let i=0;i<2;i++){
    const local=identity();local[14]=(i===1?1.45:-.85)*open;
    this.draw(this.meshes[i],multiply(main,local),shellColor,1,alpha,selected==='touch'&&i===1?1:0);
   }
   gl.depthMask(true);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);
  }
  let picked=false;
  if(this.pendingPick&&q>=3.8&&q<6.7){picked=true;const point=this.pendingPick;this.pendingPick=null;this.onPartHover?.(this.pickPart(point,camera),point);}
  const emphasizing=Object.entries(this.partEmphasis||{}).some(([part,value])=>Math.abs(value-((!this.hoveredPart||this.hoveredPart===part||(this.hoveredPart==='rotation'&&part==='magnets'))?1:.28))>.002);
  this.dirty=picked||emphasizing||Math.abs(target-this.journeyProgress)>.00001||Math.abs(this.carouselTarget-this.carouselAngle)>.0001;
 }
 render(now,dt){
  if(!this.ready||!this.visible)return;
  const animate=!this.reduced&&!this.paused;
  if(!animate&&!this.dirty)return;
  if(animate)this.elapsed+=dt;
  if(this.kind==='journey'){this.renderJourney(dt,animate);return;}
  const t=this.elapsed;
  const ease=this.reduced?1:1-Math.exp(-dt*7);
  let changing=false;this.color=this.color.map((v,i)=>{if(Math.abs(v-this.targetColor[i])>.001)changing=true;return v+(this.targetColor[i]-v)*ease;});this.dark+=(this.targetDark-this.dark)*ease;
  let x=.72,y=-.42,z=-.4,scale=1,camera=4.7,explode=0,outerSpin=0;
  if(this.kind==='hero'){
   x=.68+(animate?Math.sin(t*.22)*.09:0);y=-.35+(animate?Math.sin(t*.18)*.2:0);z=-.43;outerSpin=t*.065;camera=this.aspect<1.3?5.0:4.4;
  }else if(this.kind==='finish'){
   x=.55;y=-.35+t*.12;z=-.34;outerSpin=t*.045;camera=this.aspect<1.4?4.8:4.55;
  }else if(this.kind==='electronics'){
   x=-.67;y=.28+(animate?Math.sin(t*.13)*.08:0);z=.28;camera=this.aspect<1.2?7.0:5.9;
  }else{
   const p=Math.max(0,Math.min(1,this.designProgress));
   const separation=p<.28?0:p<.48?(p-.28)/.2:p<.65?1:p<.85?1-(p-.65)/.2:0;
   explode=Math.max(0,Math.min(1,separation))*1.25;
   const touchTransition=Math.max(0,Math.min(1,(p-.68)/.20));const s=touchTransition*touchTransition*(3-2*touchTransition);
   x=(.65+p*.25)*(1-s)-.95*s;y=(-.52-p*.75)*(1-s)-.20*s;z=(-.35+p*.42)*(1-s)+.10*s;camera=this.aspect<1.2?5.25:4.8;
   // End the rotation at a known front-facing orientation of the actual recess.
   outerSpin=(t*.16+p*2.0)*(1-s)-Math.PI/8*s;
  }
  this.explode+=(explode-this.explode)*(this.reduced?1:Math.min(1,dt*9));if(Math.abs(this.explode-explode)>.001)changing=true;
  x+=this.dragX;y+=this.dragY;
  const gl=this.gl;gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);
  gl.uniformMatrix4fv(this.uniforms.uProjection,false,perspective(this.aspect));gl.uniform1f(this.uniforms.uCamera,camera);gl.uniform3fv(this.uniforms.uColor,this.color);gl.uniform1f(this.uniforms.uDark,this.dark);gl.uniform1f(this.uniforms.uTime,t);
  const group=rotation(x,y,z);
  if(this.kind==='electronics'){
   this.currentExpansion+=(this.hardwareExpansion-this.currentExpansion)*(this.reduced?1:Math.min(1,dt*7));if(Math.abs(this.currentExpansion-this.hardwareExpansion)>.001)changing=true;
   gl.uniform1f(this.uniforms.uDark,0);
   for(const mesh of this.hardware){const selected=this.selectedPart==='all'||mesh.part===this.selectedPart||(this.selectedPart==='rotation'&&mesh.part==='magnets');const col=mesh.color.map(v=>v*(selected?1:.28));this.draw(mesh,this.hardwareTransform(mesh.part,group,this.currentExpansion),col,mesh.metalness);}
   // Translucent, displaced source shells: a visual packaging study, not hollowed CAD.
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.enable(gl.CULL_FACE);
   for(let i=0;i<2;i++){const local=identity();local[14]=(i===1?1.45:-.85)*this.currentExpansion;this.draw(this.meshes[i],multiply(group,local),[.65,.72,.78],1,this.selectedPart==='all'?.16:.09);}
   gl.disable(gl.CULL_FACE);gl.depthMask(true);gl.disable(gl.BLEND);
   const annotation=this.stage.querySelector('.hardware-annotation');
   if(annotation){
    const anchors={battery:[-1.5,11.6,5],touch:[4.67,-11.28,5],haptic:[10.5,-4.44,5],rotation:[-10.5,-.1,5],flex:[-2,-10.2,8],control:[-9.2,-5.1,5]};
    const point=anchors[this.selectedPart];annotation.hidden=!point;
    if(point){const pos=this.project([point[0]/14.25,point[1]/14.25,(point[2]-5)/14.25],this.hardwareTransform(this.selectedPart,group,this.currentExpansion),camera);annotation.style.left=`${Math.max(10,Math.min(this.stage.clientWidth-150,pos.x))}px`;annotation.style.top=`${Math.max(10,Math.min(this.stage.clientHeight-40,pos.y))}px`;}
   }
   this.dirty=changing;return;
  }
  for(let i=0;i<this.meshes.length;i++){
   const m=this.meshes[i];let local=identity();local[14]=i===1?this.explode*.65:-this.explode*.35;
   if(i===1)local=multiply(local,rotation(0,0,outerSpin));
   let model=multiply(group,local);model[13]+=(animate?Math.sin(t*.65)*.025:0);
   const touch=this.kind==='design'&&this.designProgress>=.75&&i===1?1:0;
   this.draw(m,model,this.color,1,1,touch);
   if(i===1&&this.kind==='design'){
    const marker=this.stage.querySelector('.touch-indicator');
    if(marker){const normal=[.382683432,-.923879533,0],centre=normal.map(v=>v*12.865283/14.25);const pos=this.project(centre,model,camera);const wn=normal.map((_,row)=>model[row]*normal[0]+model[4+row]*normal[1]);const facing=wn[0]*(-pos.p[0])+wn[1]*(-pos.p[1])+wn[2]*(camera-pos.p[2]);marker.hidden=!(touch&&facing>0);marker.style.left=`${pos.x}px`;marker.style.top=`${pos.y}px`;}
   }
  }
  this.dirty=changing;
 }
}
