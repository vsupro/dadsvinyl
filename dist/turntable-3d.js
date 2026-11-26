import * as THREE from './vendor/three.module.js';
import {RoomEnvironment} from './vendor/RoomEnvironment.js';

const host=document.querySelector('#deck');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const damp=(a,b,k,dt)=>b+(a-b)*Math.exp(-k*dt);
const clamp=THREE.MathUtils.clamp;
const mix=THREE.MathUtils.lerp;
const smooth=(a,b,p)=>{const t=clamp((p-a)/(b-a),0,1);return t*t*(3-2*t);};
const armState={angle:.14,target:.14,lift:-.04,liftTarget:-.04,mode:'parked',contact:false,dragging:false,lowerPending:false};
let renderer;
try{renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});}catch{document.documentElement.classList.add('no-webgl');}
if(renderer)build();
function build(){
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.setClearColor(0x000000,0);
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 const canvas=renderer.domElement;canvas.className='turntable-canvas';canvas.setAttribute('aria-label','Interactive silver turntable. Start the platter, then drag the tonearm onto the record.');canvas.setAttribute('role','img');host.append(canvas);
 const scene=new THREE.Scene();
 const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();const environment=pmrem.fromScene(room,.04);scene.environment=environment.texture;scene.environmentIntensity=1.0;room.dispose();pmrem.dispose();
 const camera=new THREE.OrthographicCamera(-4.4,4.4,3.3,-3.3,.1,50),landingCamera=camera.clone();
 const key=new THREE.DirectionalLight(0xfff5df,3.2);key.position.set(-4,9,5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-5;key.shadow.camera.right=5;key.shadow.camera.top=5;key.shadow.camera.bottom=-5;key.shadow.normalBias=.035;key.shadow.bias=-.00015;key.shadow.radius=4;scene.add(key);
 const fill=new THREE.DirectionalLight(0xc7ddff,1.6);fill.position.set(5,4,-5);scene.add(fill);scene.add(new THREE.HemisphereLight(0xffffff,0x3e3933,1.1));
 const body=new THREE.Group();scene.add(body);
 const silver=new THREE.MeshPhysicalMaterial({color:0xbcc2c5,metalness:.88,roughness:.32,clearcoat:.12});
 const chrome=new THREE.MeshPhysicalMaterial({color:0xd5d9db,metalness:1,roughness:.18});
 const dark=new THREE.MeshStandardMaterial({color:0x17191b,metalness:.42,roughness:.48});
 const rubber=new THREE.MeshStandardMaterial({color:0x181a1c,roughness:.95});
 const black=new THREE.MeshPhysicalMaterial({color:0x090a0c,metalness:.25,roughness:.3,clearcoat:.6,clearcoatRoughness:.22});
 const detail=new THREE.MeshStandardMaterial({color:0x73797e,metalness:.78,roughness:.38});
 const green=new THREE.MeshStandardMaterial({color:0x365313,emissive:0x385e04,emissiveIntensity:.15,roughness:.3});
 const boardTexture=brushedTexture();silver.map=boardTexture;
 function mesh(geometry,material,parent=body){const m=new THREE.Mesh(geometry,material);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
 function box(w,h,d,x,y,z,material=dark,parent=body){const m=mesh(new THREE.BoxGeometry(w,h,d),material,parent);m.position.set(x,y,z);return m;}
 function cylinder(radius,height,x,y,z,material=chrome,parent=body,segments=64){const m=mesh(new THREE.CylinderGeometry(radius,radius,height,segments),material,parent);m.position.set(x,y,z);return m;}
 function ring(radius,tube,x,y,z,material=chrome,parent=body){const m=mesh(new THREE.TorusGeometry(radius,tube,8,128),material,parent);m.rotation.x=-Math.PI/2;m.position.set(x,y,z);return m;}
 function roundedSlab(w,h,d,r,material,y){const s=new THREE.Shape(),x=-w/2,z=-d/2;s.moveTo(x+r,z);s.lineTo(x+w-r,z);s.quadraticCurveTo(x+w,z,x+w,z+r);s.lineTo(x+w,z+d-r);s.quadraticCurveTo(x+w,z+d,x+w-r,z+d);s.lineTo(x+r,z+d);s.quadraticCurveTo(x,z+d,x,z+d-r);s.lineTo(x,z+r);s.quadraticCurveTo(x,z,x+r,z);const g=new THREE.ExtrudeGeometry(s,{depth:h,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.035,bevelThickness:.035,curveSegments:8});const m=mesh(g,material);m.rotation.x=-Math.PI/2;m.position.y=y;return m;}
 roundedSlab(7.38,.18,5.54,.16,dark,.08);roundedSlab(7.4,.28,5.56,.15,silver,.26);
 for(const x of [-2.95,2.95])for(const z of [-2.1,2.1]){cylinder(.31,.24,x,-.02,z,rubber);cylinder(.29,.035,x,.105,z,detail);}
 const floor=mesh(new THREE.PlaneGeometry(20,16),new THREE.ShadowMaterial({opacity:.16}),scene);floor.rotation.x=-Math.PI/2;floor.position.y=-.18;floor.castShadow=false;
 // The platter and record have physical thickness and real moving parts.
 const cx=-.83,cz=.05;
 cylinder(2.17,.15,cx,.64,cz,dark);cylinder(2.11,.115,cx,.75,cz,chrome);ring(2.115,.025,cx,.81,cz,detail);
 const platter=new THREE.Group();platter.position.set(cx,.825,cz);body.add(platter);
 cylinder(2.05,.035,0,0,0,rubber,platter);
 const rimDots=new THREE.InstancedMesh(new THREE.CylinderGeometry(.012,.012,.014,6),chrome,120),rimTransform=new THREE.Object3D();platter.add(rimDots);
 for(let i=0;i<120;i++){const a=i/120*Math.PI*2;rimTransform.position.set(Math.sin(a)*2.095,-.032,Math.cos(a)*2.095);rimTransform.updateMatrix();rimDots.setMatrixAt(i,rimTransform.matrix);}
 const recordLift=new THREE.Group();recordLift.position.set(cx,.86,cz);body.add(recordLift);
 const recordFlip=new THREE.Group();recordLift.add(recordFlip);
 const recordSpin=new THREE.Group();recordSpin.name='RecordSpin';recordFlip.add(recordSpin);recordSpin.userData.action='record';
 cylinder(2.045,.035,0,0,0,black,recordSpin,128);
 const art=new THREE.TextureLoader().load('assets/record.png');art.colorSpace=THREE.SRGBColorSpace;art.offset.set(82/1900,8/1772);art.repeat.set(1756/1900,1756/1772);art.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const faceMaterial=new THREE.MeshStandardMaterial({map:art,roughness:.32,metalness:.12});
 const front=mesh(new THREE.CircleGeometry(2.045,128),faceMaterial,recordSpin);front.name='RecordSideA';front.rotation.x=-Math.PI/2;front.position.y=.019;
 const back=mesh(new THREE.CircleGeometry(2.045,128),faceMaterial,recordSpin);back.name='RecordSideB';back.rotation.x=Math.PI/2;back.rotation.z=Math.PI;back.position.y=-.019;
 const labelA=labelTexture('A'),labelB=labelTexture('B');
 const labelFront=mesh(new THREE.CircleGeometry(.675,96),new THREE.MeshStandardMaterial({map:labelA,roughness:.72,metalness:0}),recordSpin);labelFront.rotation.x=-Math.PI/2;labelFront.position.y=.021;
 const labelBack=mesh(new THREE.CircleGeometry(.675,96),new THREE.MeshStandardMaterial({map:labelB,roughness:.72,metalness:0}),recordSpin);labelBack.rotation.x=Math.PI/2;labelBack.rotation.z=Math.PI;labelBack.position.y=-.021;
 cylinder(.045,.15,cx,.945,cz,chrome);
 // Two independent pivots: horizontal sweep and vertical cueing lift.
 const pivot=new THREE.Vector3(2.12,1.145,-1.45);
 cylinder(.38,.15,pivot.x,.65,pivot.z,dark);cylinder(.34,.17,pivot.x,.79,pivot.z,chrome);ring(.31,.023,pivot.x,.89,pivot.z,detail);
 const bearing=mesh(new THREE.TorusGeometry(.28,.037,12,64),chrome);bearing.position.set(pivot.x,pivot.y,pivot.z);bearing.rotation.z=Math.PI/2;
 const armYaw=new THREE.Group();armYaw.position.copy(pivot);body.add(armYaw);armYaw.userData.action='arm';
 const armLift=new THREE.Group();armYaw.add(armLift);
 const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,-.3),new THREE.Vector3(0,0,.15),new THREE.Vector3(0,0,.8),new THREE.Vector3(-.07,0,1.7),new THREE.Vector3(-.24,0,2.35),new THREE.Vector3(-.38,0,2.68)]);
 mesh(new THREE.TubeGeometry(curve,64,.048,12,false),chrome,armLift);
 const counter=cylinder(.17,.49,0,0,-.48,detail,armLift);counter.rotation.x=Math.PI/2;const counterRim=cylinder(.174,.055,0,0,-.73,chrome,armLift);counterRim.rotation.x=Math.PI/2;
 const headshell=box(.24,.09,.54,-.38,-.015,2.84,dark,armLift);headshell.rotation.y=-.08;
 box(.15,.15,.24,-.38,-.12,2.98,new THREE.MeshStandardMaterial({color:0x2c302b,roughness:.6}),armLift);
 const stylus=mesh(new THREE.ConeGeometry(.012,.105,8),chrome,armLift);stylus.rotation.z=Math.PI;stylus.position.set(-.38,-.215,3.045);
 const fingerLift=mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-.27,.01,2.8),new THREE.Vector3(-.1,.04,2.8),new THREE.Vector3(-.05,.12,2.85)]),12,.018,6,false),chrome,armLift);
 const armPick=box(.5,.4,3.45,-.2,0,1.35,new THREE.MeshBasicMaterial({visible:false}),armLift);armPick.userData.action='arm';
 cylinder(.075,.62,2.18,.9,1.48,dark);const cradle=box(.35,.07,.14,2.18,1.24,1.48,detail);cradle.userData.action='arm';
 const cueLever=box(.08,.08,.37,2.57,.93,-1.15,dark);cueLever.rotation.y=-.45;cueLever.userData.action='cue';
 // Recessed pitch slot, mechanical buttons and status light.
 box(.48,.025,2.13,2.8,.59,1.09,dark);box(.035,.035,1.8,2.8,.62,1.09,rubber);
 const pitchHandle=box(.37,.13,.19,2.8,.66,1.09,chrome);pitchHandle.userData.action='pitch';for(const z of [1.035,1.09,1.145])box(.34,.015,.009,2.8,.735,z,detail);
 const led=cylinder(.042,.025,3.31,.6,1.09,green);
 for(let i=-4;i<=4;i++){box(.07,.008,.009,3.13,.593,1.09+i*.19,detail);if(i!==0)topText(String(-i),3.34,1.09+i*.19,.12,.13);}
 const motorButton=cylinder(.22,.055,-3.05,.61,2.13,chrome);motorButton.userData.action='start';ring(.235,.016,-3.05,.607,2.13,green);topText('START / STOP',-3.05,2.52,.64,.12);
 const power=cylinder(.235,.1,-3.04,.63,-2.05,chrome);power.userData.action='start';box(.025,.015,.15,-3.04,.7,-2.05,dark);topText('POWER',-3.04,-1.63,.44,.13);
 // Use the original website wordmark on a thin paper sticker, rather than re-typesetting it.
 const sticker=new THREE.Group();sticker.name='WebsiteLogoSticker';sticker.position.set(1.1,.607,2.36);sticker.rotation.y=-.08;body.add(sticker);
 box(1.75,.012,.65,0,0,0,new THREE.MeshStandardMaterial({color:0xe9e3db,roughness:.96,metalness:0}),sticker);
 const logoTexture=new THREE.TextureLoader().load('assets/logo.svg');logoTexture.colorSpace=THREE.SRGBColorSpace;logoTexture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const logoSticker=mesh(new THREE.PlaneGeometry(1.55,1.55*462/1400),new THREE.MeshBasicMaterial({map:logoTexture,transparent:true,depthWrite:false}),sticker);logoSticker.rotation.x=-Math.PI/2;logoSticker.position.y=.009;logoSticker.castShadow=false;

 for(const x of [-3.48,3.48])for(const z of [-2.54,2.54]){cylinder(.043,.012,x,.59,z,chrome,body,20);box(.055,.008,.008,x,.599,z,dark);}
 function topText(text,x,z,w,h){const c=document.createElement('canvas');c.width=512;c.height=96;const ctx=c.getContext('2d');ctx.fillStyle='#33383b';ctx.font='500 40px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,48);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;const m=mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}),body);m.rotation.x=-Math.PI/2;m.position.set(x,.594,z);m.castShadow=false;}
 const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),-.9),point=new THREE.Vector3();
 const cameraMotion={yaw:0,pitch:0,targetYaw:0,targetPitch:0};let drag=null,lastState=null,flipAnimation=null,inView=true;
 new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;}).observe(host);
 function getRay(e){const b=canvas.getBoundingClientRect();pointer.set((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1);raycaster.setFromCamera(pointer,camera);}
 function pick(e){getRay(e);for(const hit of raycaster.intersectObjects(body.children,true)){let obj=hit.object;while(obj&&obj!==body){if(obj.userData.action)return {action:obj.userData.action,point:hit.point};obj=obj.parent;}}return {action:'camera'};}
 function contact(value){if(armState.contact===value)return;armState.contact=value;window.recordPlayer?.setNeedle(value);canvas.setAttribute('aria-label',value?'Needle on record. Drag the tonearm to lift it.':'Needle lifted. Drag the tonearm over the grooves and release.');}
 function lift(){contact(false);armState.mode='raised';armState.liftTarget=-.15;armState.lowerPending=false;}
 function lower(){const target=armState.mode==='parked'?-.4:armState.target;lift();armState.target=target;armState.mode='lowering';armState.lowerPending=true;}
 function park(){lift();armState.target=.14;armState.mode='parked';return new Promise(resolve=>setTimeout(resolve,reduced.matches?0:650));}
 function toggleCue(){if(armState.contact||armState.mode==='lowering'){lift();}else lower();}
 const armTip=new THREE.Vector3(-.38,-.265,3.045);
 function tipPosition(){armYaw.updateMatrixWorld(true);return armLift.localToWorld(armTip.clone());}
 function projectPosition(p){return p.clone().project(camera);}
 function screenPosition(p){const v=projectPosition(p),b=canvas.getBoundingClientRect();return {x:b.left+(v.x+1)*b.width/2,y:b.top+(1-v.y)*b.height/2};}
 canvas.addEventListener('pointerdown',e=>{
  if(!lastState?.docked||lastState.flip||e.button!==0)return;
  window.recordPlayer?.unlockAudio();const hit=pick(e);drag={wasDown:armState.contact,id:e.pointerId,action:hit.action,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,time:performance.now(),moved:0,yaw:cameraMotion.targetYaw,pitch:cameraMotion.targetPitch};
  canvas.setPointerCapture(e.pointerId);canvas.classList.add('grabbing');
  if(hit.action==='arm'){lift();armState.dragging=true;}
  if(hit.action==='record')window.recordPlayer?.dragRecord('start',0,0);
 });
 canvas.addEventListener('pointermove',e=>{
  if(!lastState?.docked)return;
  if(!drag){canvas.style.cursor=['arm','record','camera'].includes(pick(e).action)?'grab':'pointer';return;}
  if(e.pointerId!==drag.id)return;const now=performance.now(),dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.moved=Math.max(drag.moved,Math.hypot(dx,dy));
  if(drag.action==='arm'){
   getRay(e);if(raycaster.ray.intersectPlane(plane,point)){const angle=Math.atan2(point.x-pivot.x,point.z-pivot.z)-Math.atan2(armTip.x,armTip.z);armState.target=clamp(angle,-.8,.24);}
  }else if(drag.action==='camera'&&!reduced.matches){cameraMotion.targetYaw=clamp(drag.yaw-dx*.003,-.32,.32);cameraMotion.targetPitch=clamp(drag.pitch+dy*.002,-.16,.14);}
  else if(drag.action==='record'){
   const center=screenPosition(new THREE.Vector3(cx,.86,cz)),a=Math.atan2(e.clientY-center.y,e.clientX-center.x),prev=Math.atan2(drag.lastY-center.y,drag.lastX-center.x),delta=THREE.MathUtils.euclideanModulo(a-prev+Math.PI,Math.PI*2)-Math.PI;window.recordPlayer?.dragRecord('move',delta*180/Math.PI,delta*180/Math.PI/Math.max(.001,(now-drag.time)/1000));
  }else if(drag.action==='pitch')window.recordPlayer?.setPitch(clamp(-dy/10,-4,4));
  drag.lastX=e.clientX;drag.lastY=e.clientY;drag.time=now;
 });
 function release(e){
  if(!drag||drag.id!==e.pointerId)return;const input=drag;drag=null;canvas.classList.remove('grabbing');
  if(input.action==='arm'){
   armState.dragging=false;
   if(e.type==='pointercancel'){park();return;}
   if(input.moved<5){if(input.wasDown)lift();else lower();}
   else{
    // Validate the stylus position at the proposed angle, rather than dropping onto the label.
    const x=pivot.x+Math.cos(armState.target)*armTip.x+Math.sin(armState.target)*armTip.z,z=pivot.z-Math.sin(armState.target)*armTip.x+Math.cos(armState.target)*armTip.z,r=Math.hypot(x-cx,z-cz);
    if(r>=.82&&r<=2.07&&armState.target<-.24){armState.mode='lowering';armState.lowerPending=true;window.recordPlayer?.seek(clamp((2.03-r)/1.18,0,1));}else park();
   }
  }else if(input.action==='record')window.recordPlayer?.dragRecord('end',0,0);
  else if(input.moved<6){if(input.action==='start')window.recordPlayer?.toggleMotor();else if(input.action==='cue')toggleCue();}
 }
 canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',release);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();document.documentElement.classList.remove('has-3d');document.documentElement.classList.add('no-webgl');window.turntable3d=null;window.recordPlayer?.setNeedle(false);window.dispatchEvent(new Event('turntable-ready'));});
 function resize(){const width=host.clientWidth,height=host.clientHeight;if(!width||!height)return;renderer.setSize(width,height,false);const halfWidth=4.35,halfHeight=halfWidth/(width/height);for(const c of [camera,landingCamera]){c.left=-halfWidth;c.right=halfWidth;c.top=halfHeight;c.bottom=-halfHeight;c.updateProjectionMatrix();}landingCamera.position.set(0,12,0);landingCamera.up.set(0,0,-1);landingCamera.lookAt(0,0,0);landingCamera.updateMatrixWorld();window.dispatchEvent(new Event('turntable-resize'));}
 function landingRect(){const b=canvas.getBoundingClientRect(),center=new THREE.Vector3(cx,.86,cz).project(landingCamera),edge=new THREE.Vector3(cx+2.045,.86,cz).project(landingCamera);return {x:b.left+(center.x+1)*b.width/2,y:b.top+(1-center.y)*b.height/2,diameter:Math.abs(edge.x-center.x)*b.width};}
 function flipRecord(onHalf){return new Promise(resolve=>{flipAnimation={from:recordFlip.rotation.z,start:performance.now(),duration:reduced.matches?1:1400,half:false,onHalf,resolve};});}
 function update(dt,s){
  lastState=s;
  if(s.progress<.9&&!armState.dragging&&(armState.contact||armState.mode!=='parked')){park();}
  if(armState.lowerPending&&!armState.dragging&&Math.abs(armState.angle-armState.target)<.025){armState.liftTarget=0;armState.lowerPending=false;}
  if(armState.mode==='parked'&&Math.abs(armState.angle-.14)<.03)armState.liftTarget=-.04;
  if(armState.contact&&s.playing&&!armState.dragging)armState.target=-.4-Math.min(s.elapsed/180,1)*.29;
  armState.angle=reduced.matches?armState.target:damp(armState.angle,armState.target,armState.dragging?20:6,dt);armState.lift=reduced.matches?armState.liftTarget:damp(armState.lift,armState.liftTarget,7,dt);
  armYaw.rotation.y=armState.angle;armLift.rotation.x=armState.lift;
  if(armState.mode==='lowering'&&Math.abs(armState.lift)<.006&&Math.abs(armState.angle-armState.target)<.02){armState.mode='playing';contact(true);}
  if(!flipAnimation)recordFlip.rotation.z=s.side?Math.PI:0;
  else{const f=flipAnimation,t=clamp((performance.now()-f.start)/f.duration,0,1),ease=t*t*(3-2*t);recordFlip.rotation.z=f.from+Math.PI*ease;recordLift.position.y=.86+Math.sin(Math.PI*t)*1.1;if(t>=.5&&!f.half){f.half=true;f.onHalf();}if(t===1){recordLift.position.y=.86;flipAnimation=null;f.resolve();}}
  // A flipped parent reverses the spin axis. Keep both visible faces clockwise.
  recordSpin.rotation.y=(s.side?1:-1)*s.angle*Math.PI/180;platter.rotation.y=-s.angle*Math.PI/180;
  recordLift.visible=s.progress>=.9;
  pitchHandle.position.z=1.09-s.pitch*.19;
  green.emissiveIntensity=s.motor?2:.12;green.color.set(s.motor?0x94d139:0x365313);
  cameraMotion.yaw=damp(cameraMotion.yaw,cameraMotion.targetYaw,5,dt);cameraMotion.pitch=damp(cameraMotion.pitch,cameraMotion.targetPitch,5,dt);
  const tilt=reduced.matches?1:smooth(.94,1,s.progress),elevation=mix(Math.PI/2,1.02+cameraMotion.pitch,tilt),yaw=cameraMotion.yaw*tilt,r=12;
  camera.position.set(Math.sin(yaw)*Math.cos(elevation)*r,Math.sin(elevation)*r,Math.cos(yaw)*Math.cos(elevation)*r);camera.up.set(0,Math.cos(elevation),-Math.sin(elevation));camera.lookAt(0,.15,0);camera.updateMatrixWorld();
  if(inView&&s.progress>.3&&!document.hidden)renderer.render(scene,camera);
 }
 window.turntable3d={update,landingRect,parkArm:park,toggleCue,lowerArm:lower,liftArm:lift,flipRecord,get state(){return {...armState};},get scene(){return scene;},get camera(){return camera;},get stylusScreen(){return screenPosition(tipPosition());},get recordScreen(){return screenPosition(new THREE.Vector3(cx,.86,cz));}};
 new ResizeObserver(resize).observe(host);resize();document.documentElement.classList.add('has-3d');window.dispatchEvent(new Event('turntable-ready'));
 // Compile while the loading/hero scene is visible, before entering the player scene.
 renderer.compileAsync(scene,camera).catch(()=>{});
}
function brushedTexture(){const c=document.createElement('canvas');c.width=512;c.height=512;const ctx=c.getContext('2d');ctx.fillStyle='#bec4c7';ctx.fillRect(0,0,512,512);let seed=17;for(let y=0;y<512;y++){seed=(seed*16807)%2147483647;const a=(seed/2147483647)*.07;ctx.fillStyle=`rgba(40,46,50,${a})`;ctx.fillRect(0,y,512,1);}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,2);return t;}
function labelTexture(side){const c=document.createElement('canvas');c.width=c.height=512;const ctx=c.getContext('2d');ctx.fillStyle=side==='A'?'#e79905':'#9b0000';ctx.fillRect(0,0,512,512);ctx.fillStyle='#e9e3db';ctx.textAlign='center';ctx.font='600 32px sans-serif';ctx.fillText('DADS VINYL',256,149);ctx.font='700 96px sans-serif';ctx.fillText(`SIDE ${side}`,256,285);ctx.font='400 21px sans-serif';ctx.fillText('33⅓ RPM · STEREO',256,366);ctx.beginPath();ctx.arc(256,256,8,0,Math.PI*2);ctx.fillStyle='#bfc3c7';ctx.fill();const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
