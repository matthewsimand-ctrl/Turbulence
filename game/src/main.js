import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

const host=document.querySelector('#game');
const scene=new THREE.Scene(); scene.background=new THREE.Color('#0b1720'); scene.fog=new THREE.Fog('#0b1720',15,34);
const camera=new THREE.PerspectiveCamera(74,innerWidth/innerHeight,.1,80); camera.position.set(0,1.66,5.4);
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'}); renderer.setPixelRatio(Math.min(devicePixelRatio,1.6)); renderer.setSize(innerWidth,innerHeight); renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap; renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.1; host.appendChild(renderer.domElement);
const controls=new PointerLockControls(camera,renderer.domElement); scene.add(camera);
const clock=new THREE.Timer(); clock.connect(document);
const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2(0,0), keys=new Set();
const world=new THREE.Group(); scene.add(world);
const interactables=[], physicalButtons=[];
let target=null, terminalActive=false, checkedIn=false, gatePrompted=false, attempts=0, typedSeat='', retryAt=0, retrySecondsShown=0;

function material(color,roughness=.55,metalness=0,emissive=null,intensity=0){return new THREE.MeshStandardMaterial({color,roughness,metalness,...(emissive?{emissive,emissiveIntensity:intensity}:{})})}
const M={wall:material('#172a34',.78,.22),wall2:material('#243b43',.75,.18),floor:material('#111c22',.72,.2),navy:material('#0a1720',.4,.4),blue:material('#123642',.3,.25,'#06212a',.22),gold:material('#a97d43',.32,.72),pale:material('#e0c27d',.3,.55),cyan:material('#47d1c8',.25,.15,'#22c4bb',1.15),amber:material('#e6a146',.32,.18,'#c66b25',.65),red:material('#ac4b3e',.34,.1,'#671f19',.3),white:material('#dbe5dd',.5,.05),gray:material('#4c5c5e',.65,.1),bag:material('#63331e',.4,.08),black:material('#030a0e',.19,.24),glass:material('#143944',.2,.2,'#0b3944',.5)};
function box(name,size,pos,mat){const m=new THREE.Mesh(new THREE.BoxGeometry(...size),mat);m.name=name;m.position.set(...pos);m.castShadow=true;m.receiveShadow=true;world.add(m);return m}
function canvasTexture(draw,w=1024,h=512){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');draw(g,w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t}
function screenTexture(title,lines=[],opts={}){return canvasTexture((g,w,h)=>{g.fillStyle=opts.bg||'#06131a';g.fillRect(0,0,w,h);g.strokeStyle=opts.border||'#49646a';g.lineWidth=5;g.strokeRect(12,12,w-24,h-24);g.fillStyle=opts.accent||'#d4ab63';g.font=`600 ${opts.titleSize||42}px monospace`;g.fillText(title.toUpperCase(),38,72);g.fillStyle='#273e44';g.fillRect(38,92,w-76,3);let y=148;for(const line of lines){g.fillStyle=line.color||'#d0dfdc';g.font=`${line.bold?'600':'400'} ${line.size||30}px monospace`;const parts=String(line.text).split('\n');for(const p of parts){g.fillText(p,42,y);y+=line.step||48}}},1024,512)}
function planeScreen(name,pos,size,texture,kind,rot=[0,0,0]){const m=new THREE.Mesh(new THREE.PlaneGeometry(...size),new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,toneMapped:false}));m.name=name;m.position.set(...pos);m.rotation.set(...rot);m.userData.kind=kind;world.add(m);interactables.push(m);return m}
function addTexturedCube(name,size,pos,mat,kind,facePos,faceSize,texture){box(name,size,pos,mat);return planeScreen(`${name} face`,facePos,faceSize,texture,kind)}
function addButton(label,pos,kind='key'){const base=new THREE.Mesh(new THREE.BoxGeometry(.30,.17,.08),label==='ENTER'?M.amber:M.wall2);base.position.set(...pos);base.name=`Terminal key ${label}`;base.userData.kind=kind;base.userData.value=label;base.castShadow=true;world.add(base);const tex=screenTexture(label,[],{bg:'#1a2d34',border:'#789197',accent:label==='ENTER'?'#ffe0a3':'#e4e8dd',titleSize:43});const front=new THREE.Mesh(new THREE.PlaneGeometry(.24,.11),new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide,toneMapped:false}));front.position.set(pos[0],pos[1],pos[2]+.046);front.userData.kind=kind;front.userData.value=label;front.name=`${label} key face`;world.add(front);physicalButtons.push(base,front);return base}
function cubeLabel(name,text,pos,size,materialColor=M.white){const tex=canvasTexture((g,w,h)=>{g.clearRect(0,0,w,h);g.fillStyle=materialColor===M.cyan?'#57e2d8':'#e1d5b5';g.font='600 68px monospace';g.textAlign='center';g.textBaseline='middle';g.fillText(text.toUpperCase(),w/2,h/2)},768,180);return planeScreen(name,pos,size,tex,'label')}
function makeWorld(){
  // Compact gate lounge, open toward the player's entry side.
  box('Cabin floor',[10,.22,14],[0,-.11,-.25],M.floor);
  box('Cabin port wall',[.28,4.1,13.7],[-4.95,2.05,-.25],M.wall);
  box('Cabin starboard wall',[.28,4.1,13.7],[4.95,2.05,-.25],M.wall);
  box('Gate bulkhead',[10,4.1,.28],[0,2.05,-6.95],M.wall);
  box('Port wall brass rail',[.08,.08,13.2],[-4.76,3.38,-.25],M.gold);
  box('Starboard wall brass rail',[.08,.08,13.2],[4.76,3.38,-.25],M.gold);
  for(const z of [-5.8,-3.2,-.6,2.0,4.6])box('Overhead aircraft rib',[9.5,.12,.20],[0,3.94,z],M.gold);
  // Gate sign and the exact aircraft seat map.
  box('Gate sign housing',[4.8,.78,.20],[0,3.36,-6.72],M.navy,.05);
  planeScreen('Gate sign',[0,3.36,-6.605],[4.45,.52],screenTexture('GATE 03 / FLIGHT DECK',[{text:'BOARDING PASS REQUIRED',color:'#56d9d1',size:28}],{titleSize:48}), 'sign');
  box('Seat map housing',[5.6,2.25,.20],[-1.5,2.24,-6.72],M.navy,.06);
  const mapTexture=canvasTexture((g,w,h)=>{
    g.fillStyle='#06131a';g.fillRect(0,0,w,h);g.strokeStyle='#547178';g.lineWidth=5;g.strokeRect(12,12,w-24,h-24);
    g.fillStyle='#e4c77f';g.font='600 35px monospace';g.fillText('FLIGHT EV-312  /  AIRCRAFT 03',36,54);
    g.fillStyle='#59d8cf';g.font='24px monospace';g.fillText('ECONOMY · TEAL = OPEN',36,92);
    g.fillStyle='#bfd0cc';g.font='22px monospace';g.fillText('ROW',38,142);g.fillText('A     B       C     D',170,142);
    const rowY={20:195,21:270,22:345};
    for(const [row,y] of Object.entries(rowY)){
      g.fillStyle='#dce5df';g.font='26px monospace';g.fillText(row,56,y+10);
      const xs={A:175,B:280,C:515,D:620};
      for(const seat of ['A','B','C','D']){const open=(row==='20'&&seat==='A')||(row==='22'&&seat==='A');g.fillStyle=open?'#42c8bf':'#38484a';g.fillRect(xs[seat],y-23,70,38);g.fillStyle=open?'#071b1f':'#9aaba6';g.font='22px monospace';g.fillText(`${row}${seat}`,xs[seat]+7,y+5)}
    }
    g.fillStyle='#d2a05d';g.font='600 23px monospace';g.fillText('LAVATORY / AFT ↓',735,347);
    g.fillStyle='#81949a';g.font='20px monospace';g.fillText('A = PORT WINDOW · D = STARBOARD WINDOW',36,422);
  },1024,512);
  const map=planeScreen('Aircraft 03 seat map',[-1.5,2.24,-6.595],[5.30,2.05],mapTexture,'map');map.userData.kind='map';
  box('Wayfinding seat-map plaque',[2.15,.55,.14],[3.55,2.53,-6.72],M.blue,.04);
  planeScreen('Wayfinding seat map label',[3.55,2.53,-6.63],[1.85,.36],screenTexture('← SEAT MAP',[],{titleSize:39}),'label');
  // Desk reads as a staffed airport check-in counter.
  box('Check-in counter body',[5.65,1.02,1.03],[0,.56,-1.23],M.blue,.12);
  box('Check-in counter brass fascia',[5.36,.66,.055],[0,.62,-.685],M.gold,.035);
  box('Check-in counter inset',[5.15,.50,.035],[0,.62,-.647],M.navy,.02);
  planeScreen('Check-in lettering',[0,.66,-.625],[2.55,.30],screenTexture('CHECK-IN',[],{titleSize:64}),'label');
  box('Counter worktop',[6.0,.15,1.22],[0,1.15,-1.23],M.pale,.06);
  box('Counter cyan trim',[5.0,.045,.035],[0,.35,-.62],M.cyan);
  // Physical terminal screen + tactile seat keypad; terminal text changes in world space.
  box('Terminal monitor bezel',[1.72,.86,.17],[0,1.76,-1.0],M.gold,.05);
  const terminalScreen=planeScreen('Check-in terminal screen',[0,1.76,-.905],[1.48,.62],screenTexture('SEAT NUMBER?',[{text:'EV-312 · ECONOMY',color:'#58d6ce',size:27},{text:'ENTER SEAT TO CHECK IN',size:24}]),'terminal');
  terminalScreen.userData.dynamic=true; scene.userData.terminalScreen=terminalScreen; scene.userData.terminalTexture=terminalScreen.material.map;
  // Two banks of tactile keys are sized for mouse hits while staying part of the counter.
  const keyValues=['1','2','3','4','5','6','7','8','9','A','0','CLEAR'];
  keyValues.forEach((label,i)=>{const col=i%3,row=Math.floor(i/3);addButton(label,[-.48+col*.48,1.17-row*.20,-.57])});
  addButton('ENTER',[1.02,.86,-.57],'enter');
  // Ticket is a physical card the passenger can raise in front of the camera with T.
  const ticketGroup=new THREE.Group();ticketGroup.visible=false;camera.add(ticketGroup);
  const ticketBase=new THREE.Mesh(new THREE.BoxGeometry(.98,.60,.025),M.pale);ticketBase.position.set(0,-.05,-.82);ticketGroup.add(ticketBase);
  const ticketTex=screenTexture('EV-312 BOARDING TICKET',[{text:'PASSENGER  M. VALE',size:23},{text:'CABIN  ECONOMY',color:'#59d8cf',size:28},{text:'SEAT  ______',color:'#f1d58d',size:34},{text:'T  POCKET TICKET',size:20}],{bg:'#f0ead7',border:'#bc9d64',accent:'#3a5154',titleSize:28});
  const ticketFace=new THREE.Mesh(new THREE.PlaneGeometry(.92,.54),new THREE.MeshBasicMaterial({map:ticketTex,side:THREE.DoubleSide,toneMapped:false}));ticketFace.position.set(0,-.05,-.803);ticketGroup.add(ticketFace);scene.userData.ticketGroup=ticketGroup;
  // Bag drop and the window-seat baggage sticker.
  box('Bag-drop scale base',[1.5,.36,1.36],[3.45,.20,-1.72],M.navy,.09);
  box('Bag-drop scale plate',[1.65,.11,1.50],[3.45,.44,-1.72],M.gold,.06);
  box('Passenger suitcase',[.84,1.13,.58],[3.40,1.06,-1.75],M.bag,.12);
  box('Suitcase center seam',[.04,.86,.035],[3.40,1.03,-1.445],M.gold);
  box('Suitcase handle',[.38,.10,.10],[3.40,1.70,-1.75],M.navy,.03);
  const bagTag=planeScreen('Luggage window-seat sticker',[3.40,1.27,-1.432],[.54,.25],screenTexture('WINDOW SEAT',[],{bg:'#eee5cb',border:'#c5a55c',accent:'#4a4030',titleSize:39}),'bag');bagTag.userData.kind='bag';
  // Phone screen is a readable in-world message; E records it as a found clue.
  box('Passenger phone body',[.46,.75,.085],[-1.65,1.43,-1.48],M.gold,.045);
  box('Passenger phone glass',[.40,.66,.025],[-1.65,1.43,-1.425],M.black,.03);
  const phone=planeScreen('Passenger phone message',[-1.65,1.43,-1.408],[.36,.60],screenTexture('MESSAGE',[{text:'M. VALE',color:'#58d6ce',size:22},{text:'Please keep me',size:21},{text:'far from the',size:21},{text:'lavatories.',color:'#f1d58d',size:21}],{titleSize:34}),'phone'); phone.userData.kind='phone';
  // A printed aircraft wayfinding display, queue lane and boarding gate reader.
  for(const x of [-4.05,-3.12]){
    const post=new THREE.Mesh(new THREE.CylinderGeometry(.055,.11,.82,16),M.gold);post.position.set(x,.41,.20);world.add(post);
    const base=new THREE.Mesh(new THREE.CylinderGeometry(.18,.18,.09,24),M.gold);base.position.set(x,.045,.20);world.add(base);
  }
  for(const y of [-.28,.45]){const rope=box('Queue stanchion rail',[.94,.045,.045],[-3.585,.72,y],M.navy);}
  for(const z of [1.1,2.1,3.1])box('Queue floor marker',[1.3,.018,.05],[-3.62,.02,z],M.amber);
  box('Boarding gate arch left',[.18,3.12,.22],[-1.75,1.56,-6.70],M.gold);
  box('Boarding gate arch right',[.18,3.12,.22],[1.75,1.56,-6.70],M.gold);
  box('Boarding gate arch header',[3.65,.20,.24],[0,3.18,-6.70],M.gold);
  const gateScreen=planeScreen('Boarding gate display',[0,2.83,-6.565],[2.7,.46],screenTexture('SEAT NUMBER REQUIRED',[{text:'CHECK IN AT GATE 03',color:'#e2bd79',size:26}],{titleSize:33}),'gate');gateScreen.userData.dynamic=true;scene.userData.gateScreen=gateScreen;
  box('Gate reader pedestal',[.62,1.15,.58],[2.35,.575,-5.95],M.navy,.09);
  box('Gate reader top',[.74,.12,.68],[2.35,1.19,-5.95],M.gold,.04);
  const reader=planeScreen('Boarding pass reader screen',[2.35,1.32,-5.59],[.48,.24],screenTexture('SCAN PASS',[],{titleSize:32}),'gate');reader.userData.dynamic=true;scene.userData.readerScreen=reader;
  const barrier=box('Boarding gate barrier',[.18,1.1,1.30],[0,.58,-6.1],M.red);scene.userData.barrier=barrier;
}
makeWorld();
// Lighting: warm counter, cool aircraft cabin, bright map and terminal.
scene.add(new THREE.HemisphereLight('#b9d7dd','#10171b',1.45));
const key=new THREE.DirectionalLight('#f2d9ad',2.25);key.position.set(-3.5,7,4);key.castShadow=true;key.shadow.mapSize.set(1024,1024);scene.add(key);
const mapLight=new THREE.PointLight('#4bd4cd',1.15,7,2);mapLight.position.set(-1.5,2.8,-5.7);scene.add(mapLight);
const terminalLight=new THREE.PointLight('#57d8d1',1.0,4,2);terminalLight.position.set(0,2.1,-.4);scene.add(terminalLight);

const startScreen=document.querySelector('#startScreen');
function refreshScreen(mesh,title,lines,accent='#d4ab63'){if(!mesh)return;mesh.material.map=screenTexture(title,lines,{accent,titleSize:38});mesh.material.map.needsUpdate=true}
function renderTerminal(title='SEAT NUMBER?',lines=[]){refreshScreen(scene.userData.terminalScreen,title,[{text:`FLIGHT EV-312 · ECONOMY`,color:'#58d6ce',size:24},...lines]);}
function setTerminalText(title,lines=[]){refreshScreen(scene.userData.terminalScreen,title,lines);}
function updateGateScreen(){const title=checkedIn?'BOARDING PASS ACCEPTED':gatePrompted?"WHAT'S YOUR SEAT?":'SEAT NUMBER REQUIRED';const lines=checkedIn?[{text:'M. VALE · ECONOMY · 20A',color:'#58d6ce',size:25},{text:'WELCOME ABOARD',size:24}]:[{text:gatePrompted?'YOUR TICKET IS BLANK':'CHECK IN AT GATE 03',color:'#e3bd7b',size:25}];refreshScreen(scene.userData.gateScreen,title,lines,checkedIn?'#56ddd3':'#d4ab63');refreshScreen(scene.userData.readerScreen,checkedIn?'PASS OK':'SCAN PASS',[{text:checkedIn?'20A · ECONOMY':'NOT CHECKED IN',color:checkedIn?'#58d8d0':'#e4ae72',size:20}],checkedIn?'#56ddd3':'#d4ab63');}
function openTerminal(){terminalActive=true;controls.unlock();renderer.domElement.style.cursor='default';if(performance.now()<retryAt){const remaining=Math.max(1,Math.ceil((retryAt-performance.now())/1000));retrySecondsShown=remaining;setTerminalText('SEAT NOT VERIFIED',[{text:`RETRY IN ${remaining} SECONDS`,color:'#e4b86e',size:22}]);return}setTerminalText('SEAT NUMBER?',[{text:'EV-312 · ECONOMY',color:'#58d6ce',size:24},{text:typedSeat||'__ _',color:'#f0d180',size:38},{text:'ENTER SEAT NUMBER',size:19}]);}
function closeTerminal(){terminalActive=false;typedSeat='';if(checkedIn)setTerminalText('CHECK-IN COMPLETE',[{text:'BOARDING PASS PRINTED',color:'#58d6ce',size:22},{text:'SEAT 20A · ECONOMY',size:24}]);else setTerminalText('SEAT NUMBER?',[{text:'EV-312 · ECONOMY',color:'#58d6ce',size:24},{text:'SCAN TICKET TO CHECK IN',size:20}]);}
function enterDigit(k){if(!terminalActive||checkedIn||performance.now()<retryAt)return;if(k==='CLEAR'){typedSeat='';}else if(k==='ENTER'){submitSeat()}else if(typedSeat.length<3){typedSeat+=k.toUpperCase()}setTerminalText('SEAT NUMBER?',[{text:'EV-312 · ECONOMY',color:'#58d6ce',size:24},{text:typedSeat||'__ _',color:'#f0d180',size:38},{text:'ENTER SEAT NUMBER',size:19}]);}
function submitSeat(){if(!terminalActive||checkedIn||performance.now()<retryAt)return;if(typedSeat.replace(/\s/g,'').toUpperCase()==='20A'){checkedIn=true;terminalActive=false;typedSeat='';controls.unlock();setTerminalText('CHECK-IN COMPLETE',[{text:'BOARDING PASS PRINTED',color:'#58d6ce',size:22},{text:'SEAT 20A · ECONOMY',size:26}]);scene.userData.barrier.material=M.cyan;updateGateScreen();showToastWorld('Boarding gate released');return}attempts++;typedSeat='';retryAt=performance.now()+3500;retrySecondsShown=4;setTerminalText('SEAT NOT VERIFIED',[{text:'PLEASE WAIT BEFORE RETRYING',color:'#e4b86e',size:20},{text:'THE DESK WILL BE READY SHORTLY',size:18}]);}
function showToastWorld(message){scene.userData.lastWorldMessage=message;}
function interact(obj){if(!obj)return;const kind=obj.userData.kind;
  if(kind==='bag'||kind==='phone'||kind==='map'){return}
  if(kind==='terminal'){openTerminal();return}
  if(kind==='gate'){gatePrompted=true;updateGateScreen();if(checkedIn){scene.userData.barrier.rotation.y=THREE.MathUtils.damp(scene.userData.barrier.rotation.y,1.2,5,.05)}return}
}
function updatePointer(e){const r=renderer.domElement.getBoundingClientRect();pointer.x=((e.clientX-r.left)/r.width)*2-1;pointer.y=-((e.clientY-r.top)/r.height)*2+1}
function rayTarget(usePointer=terminalActive){if(usePointer)raycaster.setFromCamera(pointer,camera);else raycaster.setFromCamera(new THREE.Vector2(0,0),camera);const objects=terminalActive?physicalButtons:interactables;const hits=raycaster.intersectObjects(objects,false);return hits.find(hit=>hit.distance<3.5)?.object||null}
renderer.domElement.addEventListener('mousemove',updatePointer);
renderer.domElement.addEventListener('click',()=>{if(terminalActive){const hit=rayTarget(true);if(hit){if(hit.userData.kind==='enter')submitSeat();else if(hit.userData.kind==='key')enterDigit(hit.userData.value)}return}if(!controls.isLocked&&!startScreen.hidden){controls.lock();return}if(controls.isLocked&&target)interact(target);else if(!controls.isLocked&&startScreen.hidden)controls.lock()});
function setHintTarget(){if(terminalActive)return;target=rayTarget(false);}
const startButton=document.querySelector('#startButton');startButton.addEventListener('click',()=>controls.lock());
controls.addEventListener('lock',()=>{startScreen.hidden=true;renderer.domElement.style.cursor='none'});
controls.addEventListener('unlock',()=>{renderer.domElement.style.cursor='default'});
addEventListener('keydown',e=>{
  if(terminalActive){if(e.key==='Escape'){closeTerminal();return}if(e.key==='Enter'){submitSeat();return}if(e.key==='Backspace'){typedSeat=typedSeat.slice(0,-1);setTerminalText('SEAT NUMBER?',[{text:'EV-312 · ECONOMY',color:'#58d6ce',size:24},{text:typedSeat||'__ _',color:'#f0d180',size:38}]);return}if(/^[0-9a-d]$/i.test(e.key)){enterDigit(e.key);return}if(e.key.toLowerCase()==='c'){enterDigit('CLEAR');return}}
  if(e.key.toLowerCase()==='t'&&!terminalActive){const ticket=scene.userData.ticketGroup;ticket.visible=!ticket.visible;return}
  if(e.key==='Escape'&&ticketIsShown()){scene.userData.ticketGroup.visible=false;return}
  if(e.key.toLowerCase()==='e'&&!terminalActive&&target){interact(target);return}
  keys.add(e.code);
});
function ticketIsShown(){return scene.userData.ticketGroup?.visible||false}
addEventListener('keyup',e=>keys.delete(e.code));
function resolveBounds(){camera.position.x=THREE.MathUtils.clamp(camera.position.x,-4.35,4.35);camera.position.y=1.66;camera.position.z=THREE.MathUtils.clamp(camera.position.z,-6.15,5.3)}
function tick(){requestAnimationFrame(tick);clock.update();const dt=Math.min(clock.getDelta(),.04);if(terminalActive&&retryAt>0){const remaining=Math.ceil((retryAt-performance.now())/1000);if(remaining<=0){retryAt=0;retrySecondsShown=0;setTerminalText('SEAT NUMBER?',[{text:'EV-312 · ECONOMY',color:'#58d6ce',size:24},{text:'__ _',color:'#f0d180',size:38},{text:'ENTER SEAT NUMBER',size:19}])}else if(remaining!==retrySecondsShown){retrySecondsShown=remaining;setTerminalText('SEAT NOT VERIFIED',[{text:`RETRY IN ${remaining} SECONDS`,color:'#e4b86e',size:22}])}}if(controls.isLocked&&!terminalActive){const s=3.5*dt;if(keys.has('KeyW')||keys.has('ArrowUp'))controls.moveForward(s);if(keys.has('KeyS')||keys.has('ArrowDown'))controls.moveForward(-s);if(keys.has('KeyA')||keys.has('ArrowLeft'))controls.moveRight(-s);if(keys.has('KeyD')||keys.has('ArrowRight'))controls.moveRight(s);resolveBounds()}if(controls.isLocked&&!terminalActive)setHintTarget();else if(!terminalActive)target=null;
  const gate=scene.userData.barrier;if(checkedIn)gate.position.x=THREE.MathUtils.damp(gate.position.x,2.2,2.4,dt);
  renderer.render(scene,camera)}
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});
tick();
