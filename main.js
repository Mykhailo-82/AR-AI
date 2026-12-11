// ========== GLOBAL STATE ==========
const state = { classes:[], layers:[], model:null, stopFlag:false, inferStream:null, inferInterval:null };
let cameraOverlayStream = null, activePhotoClassId = null;

// ── Прогрес-бар навігації ──────────────────────────────────────────────────
function buildStageNav() {
  const nav = document.getElementById('stageNav');
  nav.innerHTML = '';
  for (let i = 1; i <= 4; i++) {
    const step = document.createElement('div');
    step.className = 'stage-step';
    step.setAttribute('data-stage', i);
    step.onclick = () => goStage(i);
    const circle = document.createElement('div');
    circle.className = 'step-circle';
    circle.textContent = i;
    step.appendChild(circle);
    nav.appendChild(step);
  }
}
buildStageNav();

// ── Splash screen ────────────────────────────────────────────────────────────
document.getElementById('splashStartBtn').addEventListener('click', async () => {
  try { await document.documentElement.requestFullscreen(); } catch(e) {}
  const splash = document.getElementById('splash');
  splash.classList.add('hiding');
  setTimeout(() => { splash.style.display = 'none'; }, 400);
});

// ── Fullscreen button ────────────────────────────────────────────────────────
const fsBtn = document.getElementById('fsBtn');
fsBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => toast('<i class="fas fa-exclamation-triangle"></i> Повний екран не дозволено'));
  } else {
    document.exitFullscreen();
  }
});
document.addEventListener('fullscreenchange', () => {
  fsBtn.innerHTML = document.fullscreenElement ? '<i class="fas fa-compress"></i>' : '<i class="fas fa-expand"></i>';
});

let toastTimer = null;
function toast(msg, dur = 2200) {
  const t = document.getElementById('toast');
  if (toastTimer) clearTimeout(toastTimer);
  t.innerHTML = msg;
  t.classList.add('show');
  toastTimer = setTimeout(() => {
    t.classList.remove('show');
    t.innerHTML = '';
    toastTimer = null;
  }, dur);
}
function h2(n){ return Math.round(n); }

function goStage(n){
  document.querySelectorAll('.stage').forEach((s,i)=>s.classList.toggle('active',i+1===n));
  document.querySelectorAll('.stage-step').forEach((step, idx) => {
    step.classList.remove('active','done');
    if (idx+1 < n) step.classList.add('done');
    if (idx+1 === n) step.classList.add('active');
  });
  if(n===2) onEnterAR();
  if(n===3) initStage3();
  if(n===4) initStage4();
}

// ========== Вихід з XR та перехід ==========
async function exitXRAndGoStage(n) {
  if (arSession) {
    try { await arSession.end(); } catch (e) {}
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  if (wasFullscreenBeforeXR) {
    try {
      await document.documentElement.requestFullscreen();
    } catch (e) {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  goStage(n);
}

// ========== STAGE 1 ==========
function addClass(){
  state.classes.push({id:Date.now(), name:'Клас '+(state.classes.length+1), samples:[]});
  renderClasses();
}
function renderClasses(){
  const list=document.getElementById('classList'); list.innerHTML='';
  state.classes.forEach(cls=>{
    const card=document.createElement('div'); card.className='class-card';
    const head=document.createElement('div'); head.className='class-card-head';
    const inp=document.createElement('input'); inp.className='class-name-input'; inp.value=cls.name;
    inp.onchange=()=>{ cls.name=inp.value; };
    const delBtn=document.createElement('button'); delBtn.className='icon-btn danger';
    delBtn.innerHTML = '<i class="fas fa-times"></i>';
    delBtn.onclick=()=>{ state.classes=state.classes.filter(c=>c.id!==cls.id); renderClasses(); };
    head.append(inp, delBtn);
    const row=document.createElement('div'); row.style.cssText='display:flex;align-items:center;gap:9px;margin-bottom:8px;flex-wrap:wrap;';
    const cnt=document.createElement('span'); cnt.className='sample-count'; cnt.id='cnt'+cls.id;
    cnt.textContent=cls.samples.length+' зразків';
    const addBtn=document.createElement('button'); addBtn.className='add-photo-btn';
    addBtn.innerHTML='<i class="fas fa-camera"></i> Додати фото';
    addBtn.onclick=()=>openCameraOverlay(cls.id);
    row.append(cnt, addBtn);
    const grid=document.createElement('div'); grid.className='samples-grid'; grid.id='grid'+cls.id;
    renderGrid(cls, grid);
    card.append(head, row, grid);
    list.appendChild(card);
  });
  updateTotal();
}
function renderGrid(cls, gridEl){
  const grid = gridEl || document.getElementById('grid'+cls.id);
  if(!grid) return;
  grid.innerHTML='';
  cls.samples.forEach((url, idx)=>{
    const item=document.createElement('div'); item.className='sample-item';
    const img=document.createElement('img'); img.src=url; img.className='sample-thumb';
    const del=document.createElement('button'); del.className='sample-del';
    del.innerHTML = '<i class="fas fa-times"></i>';
    del.onclick=()=>{ cls.samples.splice(idx,1); renderGrid(cls); updateCnt(cls); updateTotal(); };
    item.append(img, del); grid.appendChild(item);
  });
}
function updateCnt(cls){
  const el=document.getElementById('cnt'+cls.id); if(el) el.textContent=cls.samples.length+' зразків';
}
function updateTotal(){
  const total=state.classes.reduce((a,c)=>a+c.samples.length,0);
  document.getElementById('totalSamples').textContent=`Зразків: ${total} (${state.classes.length} класів)`;
}

async function openCameraOverlay(classId){
  activePhotoClassId=classId;
  const cls=state.classes.find(c=>c.id===classId);
  document.getElementById('camOverlayTitle').textContent=cls?cls.name:'Фото';
  try{
    cameraOverlayStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280},height:{ideal:1280}}});
    document.getElementById('camOverlayVideo').srcObject=cameraOverlayStream;
  }catch(e){ toast('<i class="fas fa-times-circle"></i> Камера: '+e.message); return; }
  document.getElementById('cameraOverlay').classList.add('open');
}
function closeCameraOverlay(){
  document.getElementById('cameraOverlay').classList.remove('open');
  if(cameraOverlayStream){ cameraOverlayStream.getTracks().forEach(t=>t.stop()); cameraOverlayStream=null; }
  activePhotoClassId=null;
}
function takePhoto(){
  const cls=state.classes.find(c=>c.id===activePhotoClassId); if(!cls) return;
  const video=document.getElementById('camOverlayVideo');
  if(!video||!video.videoWidth){ toast('<i class="fas fa-exclamation-circle"></i> Камера не готова'); return; }
  const canvas=document.getElementById('camSnapCanvas');
  const ctx=canvas.getContext('2d');
  const vw=video.videoWidth, vh=video.videoHeight;
  const side=Math.min(vw,vh);
  const sx=(vw-side)/2, sy=(vh-side)/2;
  ctx.drawImage(video, sx,sy,side,side, 0,0,256,256);
  cls.samples.push(canvas.toDataURL('image/jpeg',.88));
  renderGrid(cls); updateCnt(cls); updateTotal();
  const overlay=document.getElementById('cameraOverlay');
  overlay.style.background='rgba(255,255,255,.25)';
  setTimeout(()=>{ overlay.style.background='#000'; },120);
}

addClass();

// ========== STAGE 2 — 3D / WebXR ==========
const LAYER_META = {
  Input:      { icon: '\uf04b', faIcon: 'fa-play',          color: 0x4dffb4, label: 'Input',      sub: '256×256×3' },
  Conv2D:     { icon: '\uf00a', faIcon: 'fa-th',            color: 0x7c6aff, label: 'Conv2D',     sub: 'Згортка' },
  MaxPool:    { icon: '\uf063', faIcon: 'fa-arrow-down',    color: 0xff6a9e, label: 'MaxPool2D',  sub: 'Пулінг' },
  Flatten:    { icon: '\uf337', faIcon: 'fa-arrows-alt-h',  color: 0xffcc4d, label: 'Flatten',    sub: 'Розгорнути' },
  Dense:      { icon: '\uf111', faIcon: 'fa-circle',        color: 0x6affd4, label: 'Dense',      sub: "Повнозв'язний" },
  Activation: { icon: '\uf83e', faIcon: 'fa-wave-square',   color: 0xff9e6a, label: 'Activation', sub: 'Функція' },
  Output:     { icon: '\uf0c8', faIcon: 'fa-square',        color: 0xff6a9e, label: 'Output',     sub: 'Класифікація' }
};

let arRenderer=null, arScene=null, arCamera=null;
let arSession=null, arRefSpace=null, arHitTestSource=null;
let arSceneGroup=null, arReticleGroup=null;
let arCards=[], selectedCardIdx=null, editingCardIdx=null, xrMode=null, arPlaced=false;
let longPressTimer=null, longPressIdx=-1;
let wasFullscreenBeforeXR = false;

const CARD_W=0.18, CARD_H=0.11, CARD_GAP=0.045, COLS=3;

function onEnterAR(){
  if(!arRenderer) initThreeScene();
  updateHUD();
  document.getElementById('arStartScreen').style.display='flex';
  document.getElementById('arHUD').classList.remove('visible');
  document.getElementById('arToolbar').classList.remove('visible');
  document.getElementById('arPlaceHint').classList.remove('visible');
  closeCardActionPanel();
  if(arSession){ arSession.end().catch(()=>{}); arSession=null; }
  xrMode=null; arPlaced=false;
  arRenderer.setAnimationLoop(null);
  requestAnimationFrame(()=>{ arRenderer.render(arScene, arCamera); });
}

function initThreeScene(){
  const canvas=document.getElementById('arCanvas');
  const stage2=document.getElementById('stage2');
  const w=stage2.clientWidth||window.innerWidth;
  const h=stage2.clientHeight||(window.innerHeight-53);

  arRenderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
  arRenderer.setPixelRatio(window.devicePixelRatio);
  arRenderer.setSize(w,h);
  arRenderer.xr.enabled=true;
  arRenderer.setClearColor(0x000000,0);

  arScene=new THREE.Scene();
  arCamera=new THREE.PerspectiveCamera(70,w/h,0.01,100);

  arSceneGroup=new THREE.Group(); arScene.add(arSceneGroup);

  arScene.add(new THREE.AmbientLight(0xffffff,0.8));
  const dir=new THREE.DirectionalLight(0xffffff,0.5); dir.position.set(1,2,1); arScene.add(dir);
  arScene.add(new THREE.PointLight(0x7c6aff,0.4,3));

  const rGeo=new THREE.RingGeometry(0.04,0.055,32);
  rGeo.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI/2));
  arReticleGroup=new THREE.Group();
  arReticleGroup.add(new THREE.Mesh(rGeo,new THREE.MeshBasicMaterial({color:0x6affd4,side:THREE.DoubleSide})));
  const dGeo=new THREE.CircleGeometry(0.012,16);
  dGeo.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI/2));
  arReticleGroup.add(new THREE.Mesh(dGeo,new THREE.MeshBasicMaterial({color:0x6affd4})));
  arReticleGroup.visible=false; arScene.add(arReticleGroup);

  const grid=new THREE.GridHelper(4,24,0x7c6aff,0x2a2a3f);
  grid.position.y=-0.01; grid.name='fallbackGrid'; grid.visible=false; arScene.add(grid);

  canvas.addEventListener('click',onCanvasClick);
  canvas.addEventListener('touchstart',onCanvasTouchStart,{passive:false});
  canvas.addEventListener('touchend',onCanvasTouchEnd,{passive:false});
  canvas.addEventListener('mousedown',onCanvasMouseDown);
  canvas.addEventListener('mouseup',onCanvasMouseUp);

  window.addEventListener('resize',()=>{
    if(!arRenderer) return;
    const ww=stage2.clientWidth||window.innerWidth;
    const hh=stage2.clientHeight||(window.innerHeight-53);
    arRenderer.setSize(ww,hh); arCamera.aspect=ww/hh; arCamera.updateProjectionMatrix();
  });
}

function onCanvasTouchStart(e){
  if(xrMode==='ar'&&!arPlaced){ e.preventDefault(); return; }
  const t=e.touches[0];
  const rect=arRenderer.domElement.getBoundingClientRect();
  const x=((t.clientX-rect.left)/rect.width)*2-1;
  const y=-((t.clientY-rect.top)/rect.height)*2+1;
  const idx=getCardAt(x,y);
  longPressIdx=idx;
  if(idx>=0){
    longPressTimer=setTimeout(()=>{
      if(longPressIdx===idx) showCardActionPanel(idx, t.clientX, t.clientY);
    },500);
  }
}
function onCanvasTouchEnd(e){
  e.preventDefault();
  clearTimeout(longPressTimer);
  if(xrMode==='ar'&&!arPlaced){ placeARScene(); return; }
  if(e.changedTouches.length===0) return;
  const t=e.changedTouches[0];
  const rect=arRenderer.domElement.getBoundingClientRect();
  const x=((t.clientX-rect.left)/rect.width)*2-1;
  const y=-((t.clientY-rect.top)/rect.height)*2+1;
  const idx=getCardAt(x,y);
  if(idx>=0 && idx===longPressIdx) openARPopup(idx);
}
function onCanvasMouseDown(e){
  const rect=arRenderer.domElement.getBoundingClientRect();
  const x=((e.clientX-rect.left)/rect.width)*2-1;
  const y=-((e.clientY-rect.top)/rect.height)*2+1;
  const idx=getCardAt(x,y);
  longPressIdx=idx;
  if(idx>=0){
    longPressTimer=setTimeout(()=>{
      if(longPressIdx===idx) showCardActionPanel(idx, e.clientX, e.clientY);
    },500);
  }
}
function onCanvasMouseUp(e){ clearTimeout(longPressTimer); }
function onCanvasClick(e){
  e.preventDefault();
  if(xrMode==='ar'&&!arPlaced){ placeARScene(); return; }
}

function getCardAt(nx, ny){
  if(!arCards.length) return -1;
  const raycaster=new THREE.Raycaster();
  raycaster.setFromCamera({x:nx,y:ny},arCamera);
  const hits=raycaster.intersectObjects(arCards.map(c=>c.plane));
  if(hits.length>0) return hits[0].object.userData.cardIndex;
  return -1;
}

function showCardActionPanel(idx, clientX, clientY){
  const card=arCards[idx]; if(!card||card.fixed) return;
  selectedCardIdx=idx;
  const panel=document.getElementById('cardActionPanel');
  document.getElementById('cardActionTitle').textContent=card.type;
  const layerIdx=getLayerIdxForCard(idx);
  document.getElementById('cardMoveLeftBtn').disabled=(layerIdx<=0);
  document.getElementById('cardMoveRightBtn').disabled=(layerIdx>=state.layers.length-1);
  const stage2=document.getElementById('stage2');
  const r=stage2.getBoundingClientRect();
  let px=clientX-r.left+12, py=clientY-r.top-20;
  px=Math.min(px,r.width-180); py=Math.min(py,r.height-220); py=Math.max(py,10);
  panel.style.left=px+'px'; panel.style.top=py+'px';
  panel.classList.add('open');
}
function closeCardActionPanel(){ document.getElementById('cardActionPanel').classList.remove('open'); selectedCardIdx=null; }
function getLayerIdxForCard(cardIdx){ return cardIdx-1; }
function moveCardLeft(){
  const li=getLayerIdxForCard(selectedCardIdx); if(li<=0) return;
  [state.layers[li-1],state.layers[li]]=[state.layers[li],state.layers[li-1]];
  closeCardActionPanel(); buildARCards(); toast('<i class="fas fa-arrow-left"></i> Переміщено');
}
function moveCardRight(){
  const li=getLayerIdxForCard(selectedCardIdx); if(li>=state.layers.length-1) return;
  [state.layers[li],state.layers[li+1]]=[state.layers[li+1],state.layers[li]];
  closeCardActionPanel(); buildARCards(); toast('<i class="fas fa-arrow-right"></i> Переміщено');
}
function deleteSelectedCard(){
  const li=getLayerIdxForCard(selectedCardIdx); if(li<0||li>=state.layers.length) return;
  state.layers.splice(li,1); closeCardActionPanel(); buildARCards(); toast('<i class="fas fa-trash-alt"></i> Видалено');
}

async function startARMode(){
  if(!navigator.xr){ toast('<i class="fas fa-exclamation-triangle"></i> WebXR не підтримується'); return; }
  const ok=await navigator.xr.isSessionSupported('immersive-ar').catch(()=>false);
  if(!ok){ toast('<i class="fas fa-exclamation-triangle"></i> AR не підтримується. Спробуйте 3D перегляд.'); return; }
  
  wasFullscreenBeforeXR = !!document.fullscreenElement;
  
  try{
    arSession=await navigator.xr.requestSession('immersive-ar',{
      requiredFeatures:['local','hit-test'],
      optionalFeatures:['dom-overlay','local-floor'],
      domOverlay:{root:document.getElementById('stage2')}
    });
  }catch(e){ wasFullscreenBeforeXR = false; toast('<i class="fas fa-times-circle"></i> Помилка AR: '+e.message); return; }

  arRenderer.xr.setReferenceSpaceType('local');
  await arRenderer.xr.setSession(arSession);
  arRefSpace=await arSession.requestReferenceSpace('local').catch(()=>null);
  const viewerSpace=await arSession.requestReferenceSpace('viewer');
  arHitTestSource=await arSession.requestHitTestSource({space:viewerSpace}).catch(()=>null);

  xrMode='ar'; arPlaced=false;
  arSceneGroup.visible=false; arReticleGroup.visible=true;
  arScene.background=null; arRenderer.setClearColor(0x000000,0);
  arScene.getObjectByName('fallbackGrid').visible=false;
  arSession.addEventListener('end', onARSessionEnd);

  document.getElementById('arStartScreen').style.display='none';
  document.getElementById('arHUD').classList.add('visible');
  document.getElementById('arToolbar').classList.add('visible');
  document.getElementById('arPlaceHint').classList.add('visible');
  document.querySelector('#arPlaceHint .hint-text').textContent='Скануємо поверхню…';

  if(arCards.length===0) buildARCards();
  arRenderer.setAnimationLoop(arRenderLoopAR);
}

function onARSessionEnd(){
  arSession=null; xrMode=null;
  if(arHitTestSource){ arHitTestSource.cancel(); arHitTestSource=null; }
  arReticleGroup.visible=false; arSceneGroup.visible=false;
  arPlaced=false;
  document.getElementById('arStartScreen').style.display='flex';
  document.getElementById('arHUD').classList.remove('visible');
  document.getElementById('arToolbar').classList.remove('visible');
  document.getElementById('arPlaceHint').classList.remove('visible');
  arRenderer.setAnimationLoop(null);

  // Завжди виходимо з повноекранного режиму (XR міг його залишити)
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(()=>{});
  }

  // Оновлюємо іконку
  setTimeout(() => {
    document.getElementById('fsBtn').innerHTML = document.fullscreenElement ? '<i class="fas fa-compress"></i>' : '<i class="fas fa-expand"></i>';
  }, 350);

  requestAnimationFrame(()=>{ arRenderer.render(arScene, arCamera); });
}

function arRenderLoopAR(timestamp,frame){
  if(!frame) return;
  if(arHitTestSource){
    const hits=frame.getHitTestResults(arHitTestSource);
    if(hits.length>0){
      const pose=hits[0].getPose(arRefSpace);
      if(pose){
        arReticleGroup.visible=!arPlaced;
        arReticleGroup.matrix.fromArray(pose.transform.matrix);
        arReticleGroup.matrix.decompose(arReticleGroup.position,arReticleGroup.quaternion,arReticleGroup.scale);
        if(!arPlaced) document.querySelector('#arPlaceHint .hint-text').textContent='Торкніться, щоб розмістити';
      }
    } else { if(!arPlaced) arReticleGroup.visible=false; }
  }
  arRenderer.render(arScene,arCamera);
}
function placeARScene(){
  if(!arPlaced&&arReticleGroup.position.lengthSq()>0){
    arSceneGroup.position.copy(arReticleGroup.position);
    arSceneGroup.rotation.set(0,0,0);
    arSceneGroup.visible=true; arPlaced=true; arReticleGroup.visible=false;
    document.getElementById('arPlaceHint').classList.remove('visible');
    toast('<i class="fas fa-check"></i> Схему розміщено');
  }
}
function resetARPlacement(){
  if(xrMode==='ar'){
    arPlaced=false; arSceneGroup.visible=false; arReticleGroup.visible=true;
    document.getElementById('arPlaceHint').classList.add('visible');
    document.querySelector('#arPlaceHint .hint-text').textContent='Скануємо поверхню…';
    toast('<i class="fas fa-map-pin"></i> Оберіть нове місце');
  }
}

async function startVRMode(){
  if(!navigator.xr){ toast('<i class="fas fa-exclamation-triangle"></i> WebXR не підтримується'); return; }
  const ok=await navigator.xr.isSessionSupported('immersive-vr').catch(()=>false);
  if(!ok){ toast('<i class="fas fa-exclamation-triangle"></i> VR не підтримується. Спробуйте 3D перегляд.'); return; }
  
  wasFullscreenBeforeXR = !!document.fullscreenElement;
  
  try{
    arSession=await navigator.xr.requestSession('immersive-vr',{
      optionalFeatures:['local-floor','bounded-floor','dom-overlay'],
      domOverlay:{root:document.getElementById('stage2')}
    });
  }catch(e){ wasFullscreenBeforeXR = false; toast('<i class="fas fa-times-circle"></i> Помилка VR: '+e.message); return; }
  arRenderer.xr.setReferenceSpaceType('local-floor');
  await arRenderer.xr.setSession(arSession);
  xrMode='vr'; arPlaced=true;
  arScene.background=new THREE.Color(0x050510); arRenderer.setClearColor(0x050510,1);
  arScene.getObjectByName('fallbackGrid').visible=true;
  arSceneGroup.position.set(0,0.1,-1.2); arSceneGroup.visible=true; arReticleGroup.visible=false;
  arSession.addEventListener('end', onARSessionEnd);
  document.getElementById('arStartScreen').style.display='none';
  document.getElementById('arHUD').classList.add('visible');
  document.getElementById('arToolbar').classList.add('visible');
  document.getElementById('arPlaceHint').classList.remove('visible');
  if(arCards.length===0) buildARCards();
  arRenderer.setAnimationLoop(()=>arRenderer.render(arScene,arCamera));
}

function start3DFallback(){
  if(arSession){ arSession.end().catch(()=>{}); arSession=null; }
  xrMode='fallback'; arPlaced=true;
  arScene.background=new THREE.Color(0x050510); arRenderer.setClearColor(0x050510,1);
  arScene.getObjectByName('fallbackGrid').visible=true;
  arCamera.position.set(0,0.4,2.0);
  arSceneGroup.position.set(0,0,0); arSceneGroup.visible=true; arReticleGroup.visible=false;
  document.getElementById('arStartScreen').style.display='none';
  document.getElementById('arHUD').classList.add('visible');
  document.getElementById('arToolbar').classList.add('visible');
  document.getElementById('arPlaceHint').classList.remove('visible');
  if(arCards.length===0) buildARCards();
  setupFallbackControls();
  arRenderer.setAnimationLoop(()=>arRenderer.render(arScene,arCamera));
}

function getCardPosition(index, total){
  const col=index%COLS;
  const row=Math.floor(index/COLS);
  const totalRows=Math.ceil(total/COLS);
  const rowCount=Math.min(COLS, total-row*COLS);
  const rowOffset=(COLS-rowCount)*(CARD_W+CARD_GAP)/2;
  const x=rowOffset + col*(CARD_W+CARD_GAP) - ((COLS-1)*(CARD_W+CARD_GAP))/2;
  const y=(totalRows-1-row)*(CARD_H+CARD_GAP) + 0.08;
  return {x, y, z:0};
}

function buildARCards(){
  arCards.forEach(c=>arSceneGroup.remove(c.group)); arCards=[];
  const chain=[
    {type:'Input',params:{},fixed:true},
    ...state.layers.map(l=>({type:l.type,params:{...l.params},fixed:false,id:l.id})),
    {type:'Output',params:{},fixed:true}
  ];
  chain.forEach((item,i)=>{
    const pos=getCardPosition(i,chain.length);
    const card=createCard(item.type,item.params,i,chain.length,item.fixed,pos);
    arSceneGroup.add(card.group);
    arCards.push({...card,type:item.type,params:item.params,index:i,fixed:item.fixed,layerId:item.id});
  });
  drawARConnections();
  updateHUD();
}

function createCard(type,params,index,total,fixed,pos){
  const meta=LAYER_META[type]; const group=new THREE.Group();
  group.position.set(pos.x, pos.y, pos.z);
  const geo=new THREE.PlaneGeometry(CARD_W,CARD_H);
  const mat=new THREE.MeshStandardMaterial({color:fixed?0x0d1a12:0x0d0d1a,transparent:true,opacity:0.93,side:THREE.DoubleSide});
  const plane=new THREE.Mesh(geo,mat); group.add(plane);
  const edges=new THREE.EdgesGeometry(geo);
  const borderMat=new THREE.LineBasicMaterial({color:meta.color,transparent:true,opacity:0.75});
  const border=new THREE.LineSegments(edges,borderMat); border.position.z=0.001; group.add(border);
  const tex=makeCardTexture(type,params,meta);
  const labelGeo=new THREE.PlaneGeometry(CARD_W*0.9,CARD_H*0.88);
  const labelMat=new THREE.MeshBasicMaterial({map:tex,transparent:true,side:THREE.DoubleSide});
  const labelMesh=new THREE.Mesh(labelGeo,labelMat); labelMesh.position.z=0.002; group.add(labelMesh);
  plane.userData={cardIndex:index,isCard:true};
  return{group,plane,border,labelMesh,labelMat,tex};
}

function makeCardTexture(type, params, meta) {
  const size = 256;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = Math.round(size * 0.6);
  const ctx = cvs.getContext('2d');
  const ch = cvs.height;
  ctx.clearRect(0, 0, cvs.width, cvs.height);

  ctx.font = `900 ${h2(ch * 0.28)}px "Font Awesome 6 Free"`;
  ctx.fillStyle = '#' + meta.color.toString(16).padStart(6, '0');
  ctx.textAlign = 'center';
  ctx.fillText(meta.icon, size / 2, ch * 0.38);

  ctx.font = `bold ${h2(ch * 0.19)}px 'Space Grotesk', sans-serif`;
  ctx.fillStyle = '#e8e8f0';
  ctx.fillText(meta.label, size / 2, ch * 0.6);

  ctx.font = `${h2(ch * 0.14)}px 'JetBrains Mono', monospace`;
  ctx.fillStyle = 'rgba(136, 136, 170, 0.9)';
  ctx.fillText(getParamStr(type, params), size / 2, ch * 0.82);

  const tex = new THREE.CanvasTexture(cvs);
  tex.needsUpdate = true;
  return tex;
}

function getParamStr(type,params){
  if(type==='Conv2D') return `${params.filters||32}f k${params.kernelSize||3} ${params.activation||'relu'}`;
  if(type==='MaxPool') return `pool ${params.poolSize||2}×${params.poolSize||2}`;
  if(type==='Dense') return `${params.units||64} ${params.activation||'relu'}`;
  if(type==='Activation') return params.activation||'relu';
  if(type==='Input') return '256×256×3';
  if(type==='Output') return `${state.classes.length} cls softmax`;
  return '';
}

function drawARConnections(){
  arSceneGroup.children.filter(c=>c.userData&&c.userData.isConnector).forEach(c=>arSceneGroup.remove(c));
  for(let i=0;i<arCards.length-1;i++){
    const a=arCards[i],b=arCards[i+1]; if(!a||!b) continue;
    const posA=a.group.position.clone(); const posB=b.group.position.clone();
    const sameRow=Math.floor(i/COLS)===Math.floor((i+1)/COLS);
    if(sameRow){ posA.x+=CARD_W/2; posB.x-=CARD_W/2; }
    else{ posA.y-=CARD_H/2; posB.y+=CARD_H/2; }
    const geo=new THREE.BufferGeometry().setFromPoints([posA,posB]);
    const mat=new THREE.LineBasicMaterial({color:0x7c6aff,opacity:0.45,transparent:true});
    const line=new THREE.Line(geo,mat); line.userData={isConnector:true}; arSceneGroup.add(line);
  }
}

function openARPopup(idx){
  if(idx===undefined||idx===null) return;
  editingCardIdx=idx;
  const card=arCards[idx]; if(!card||card.fixed){ closeCardActionPanel(); return; }
  const meta=LAYER_META[card.type];
  document.getElementById('arPopupIcon').innerHTML = `<i class="fas ${meta.faIcon}"></i>`;
  document.getElementById('arPopupTitle').textContent=card.type;
  const body=document.getElementById('arPopupBody'); body.innerHTML='';
  const p=card.params;
  if(card.type==='Conv2D'){
    body.innerHTML=`<div class="field"><label>Фільтри</label><input type="number" id="pFilters" value="${p.filters||32}" min="1" max="512"></div><div class="field"><label>Kernel size</label><input type="number" id="pKernel" value="${p.kernelSize||3}" min="1" max="7"></div><div class="field"><label>Padding</label><select id="pPadding"><option value="same" ${(p.padding||'same')==='same'?'selected':''}>same</option><option value="valid" ${p.padding==='valid'?'selected':''}>valid</option></select></div><div class="field"><label>Activation</label><select id="pAct">${actOpts(p.activation)}</select></div>`;
  } else if(card.type==='MaxPool'){
    body.innerHTML=`<div class="field"><label>Pool size</label><input type="number" id="pPool" value="${p.poolSize||2}" min="1" max="4"></div>`;
  } else if(card.type==='Dense'){
    body.innerHTML=`<div class="field"><label>Units</label><input type="number" id="pUnits" value="${p.units||64}" min="1" max="2048"></div><div class="field"><label>Activation</label><select id="pAct">${actOpts(p.activation)}</select></div>`;
  } else if(card.type==='Activation'){
    body.innerHTML=`<div class="field"><label>Функція</label><select id="pActOnly">${actOpts(p.activation)}</select></div>`;
  } else if(card.type==='Flatten'){
    body.innerHTML='<p style="font-size:.8rem;color:var(--text2)">Flatten не має параметрів.</p>';
  }
  closeCardActionPanel();
  document.getElementById('arPopup').classList.add('open');
}
function actOpts(cur='relu'){
  return ['relu','sigmoid','tanh','softmax','elu','selu'].map(a=>`<option value="${a}" ${a===cur?'selected':''}>${a}</option>`).join('');
}
function saveARLayerConfig(){
  if(editingCardIdx===null){ closeARPopup(); return; }
  const card=arCards[editingCardIdx]; const p=card.params;
  if(card.type==='Conv2D'){ p.filters=+document.getElementById('pFilters').value; p.kernelSize=+document.getElementById('pKernel').value; p.padding=document.getElementById('pPadding').value; p.activation=document.getElementById('pAct').value; }
  else if(card.type==='MaxPool'){ p.poolSize=+document.getElementById('pPool').value; }
  else if(card.type==='Dense'){ p.units=+document.getElementById('pUnits').value; p.activation=document.getElementById('pAct').value; }
  else if(card.type==='Activation'){ p.activation=document.getElementById('pActOnly').value; }
  syncARToState();
  card.tex.dispose();
  const newTex=makeCardTexture(card.type,p,LAYER_META[card.type]);
  card.labelMat.map=newTex; card.labelMat.needsUpdate=true; card.tex=newTex;
  closeARPopup(); toast('<i class="fas fa-check"></i> Збережено');
}
function closeARPopup(){ document.getElementById('arPopup').classList.remove('open'); editingCardIdx=null; }
function addARLayer(type){
  const l={id:Date.now(),type,params:{}};
  if(type==='Conv2D') l.params={filters:32,kernelSize:3,activation:'relu',padding:'same'};
  else if(type==='MaxPool') l.params={poolSize:2};
  else if(type==='Dense') l.params={units:64,activation:'relu'};
  else if(type==='Activation') l.params={activation:'relu'};
  state.layers.push(l); buildARCards(); toast('<i class="fas fa-plus"></i> '+type+' додано');
}
function undoARLayer(){ if(!state.layers.length){ toast('<i class="fas fa-exclamation-triangle"></i> Нічого скасовувати'); return; } state.layers.pop(); buildARCards(); }
function clearARLayers(){ state.layers=[]; buildARCards(); }
function syncARToState(){ state.layers=arCards.filter(c=>!c.fixed).map((c,i)=>({id:c.layerId||Date.now()+i,type:c.type,params:{...c.params}})); }
function updateHUD(){
  const chain=['Input',...state.layers.map(l=>l.type),'Output'];
  document.getElementById('hudChain').innerHTML=chain.map((t,i)=>{
    const fixed=(t==='Input'||t==='Output');
    return `${i>0?'<span class="hud-arrow"><i class="fas fa-arrow-right"></i></span>':''}<span class="hud-chip ${fixed?'fixed':''}">${t}</span>`;
  }).join('');
}

let fallOrbit={active:false,lastX:0,lastY:0};
function setupFallbackControls(){
  const cvs=document.getElementById('arCanvas');
  const start=e=>{ fallOrbit.active=true; const p=e.touches?e.touches[0]:e; fallOrbit.lastX=p.clientX; fallOrbit.lastY=p.clientY; };
  const move=e=>{
    if(!fallOrbit.active) return;
    const p=e.touches?e.touches[0]:e;
    const dx=p.clientX-fallOrbit.lastX; const dy=p.clientY-fallOrbit.lastY;
    fallOrbit.lastX=p.clientX; fallOrbit.lastY=p.clientY;
    arSceneGroup.rotation.y+=dx*0.006;
    arSceneGroup.rotation.x=Math.max(-0.8,Math.min(0.8,arSceneGroup.rotation.x+dy*0.006));
  };
  const end=()=>{ fallOrbit.active=false; };
  cvs.addEventListener('mousedown',start); cvs.addEventListener('mousemove',move); cvs.addEventListener('mouseup',end);
  cvs.addEventListener('touchstart',start,{passive:true}); cvs.addEventListener('touchmove',move,{passive:true}); cvs.addEventListener('touchend',end);
}

document.getElementById('arModeBtn').addEventListener('click',startARMode);
document.getElementById('vrModeBtn').addEventListener('click',startVRMode);
document.getElementById('fallbackModeBtn').addEventListener('click',start3DFallback);

// ========== STAGE 3 ==========
function initStage3(){}
function log(msg,type=''){
  const box=document.getElementById('trainLog');
  const d=document.createElement('div');
  d.className='log-entry '+type;
  d.innerHTML = msg; // тепер msg може містити HTML-іконки
  box.appendChild(d);
  box.scrollTop=box.scrollHeight;
}
async function loadImage(url){ return new Promise((res,rej)=>{ const img=new Image(); img.onload=()=>res(img); img.onerror=rej; img.src=url; }); }
async function buildDataset(){
  const xs=[],ys=[],n=state.classes.length;
  for(let ci=0;ci<n;ci++){
    for(const url of state.classes[ci].samples){
      const img=await loadImage(url);
      const t=tf.tidy(()=>tf.browser.fromPixels(img,3).resizeBilinear([64,64]).toFloat().div(255));
      xs.push(t); ys.push(ci);
    }
  }
  const xStack=tf.stack(xs); xs.forEach(t=>t.dispose());
  const yTensor=tf.oneHot(tf.tensor1d(ys,'int32'),n);
  return{xStack,yTensor,n:xs.length};
}
function buildModel(){
  const n=state.classes.length; const model=tf.sequential(); let first=true;
  for(const layer of state.layers){
    let l;
    if(layer.type==='Conv2D'){ const cfg={filters:layer.params.filters||32,kernelSize:layer.params.kernelSize||3,activation:layer.params.activation||'relu',padding:layer.params.padding||'same'}; if(first){cfg.inputShape=[64,64,3];first=false;} l=tf.layers.conv2d(cfg); }
    else if(layer.type==='MaxPool'){ if(first){log('<i class="fas fa-exclamation-triangle"></i> MaxPool не може бути першим','err');return null;} l=tf.layers.maxPooling2d({poolSize:[layer.params.poolSize||2,layer.params.poolSize||2]}); }
    else if(layer.type==='Flatten'){ if(first){log('<i class="fas fa-exclamation-triangle"></i> Flatten не може бути першим','err');return null;} l=tf.layers.flatten(); }
    else if(layer.type==='Dense'){ const cfg={units:layer.params.units||64,activation:layer.params.activation||'relu'}; if(first){cfg.inputShape=[64*64*3];first=false;} l=tf.layers.dense(cfg); }
    else if(layer.type==='Activation'){ if(first){log('<i class="fas fa-exclamation-triangle"></i> Activation не може бути першим','err');return null;} l=tf.layers.activation({activation:layer.params.activation||'relu'}); }
    else continue;
    model.add(l);
  }
  try{ model.add(tf.layers.flatten()); }catch(e){}
  model.add(tf.layers.dense({units:n,activation:'softmax'}));
  return model;
}
async function startTraining(){
  if(state.classes.length<2){ toast('<i class="fas fa-exclamation-triangle"></i> Потрібно мінімум 2 класи'); return; }
  if(state.classes.reduce((a,c)=>a+c.samples.length,0)<4){ toast('<i class="fas fa-exclamation-triangle"></i> Потрібно більше зразків'); return; }
  document.getElementById('trainBtn').disabled=true;
  document.getElementById('stopBtn').disabled=false;
  document.getElementById('goInferBtn').disabled=true;
  document.getElementById('trainLog').innerHTML=''; state.stopFlag=false;
  log('<i class="fas fa-spinner fa-pulse"></i> Збираємо дані...','info');
  const ds=await buildDataset().catch(e=>{log('<i class="fas fa-times-circle"></i> Помилка: '+e,'err');return null;}); if(!ds) return;
  log(`<i class="fas fa-check"></i> Датасет: ${ds.n} зразків, ${state.classes.length} класів`,'ok');
  const model=buildModel(); if(!model){log('<i class="fas fa-times-circle"></i> Помилка моделі','err');document.getElementById('trainBtn').disabled=false;return;}
  const lr=parseFloat(document.getElementById('cfgLR').value)||0.001;
  const opt=document.getElementById('cfgOpt').value;
  const optimizer=opt==='adam'?tf.train.adam(lr):opt==='sgd'?tf.train.sgd(lr):tf.train.rmsprop(lr);
  model.compile({optimizer,loss:'categoricalCrossentropy',metrics:['accuracy']});
  log('<i class="fas fa-check"></i> Модель скомпільована','ok');
  const epochs=parseInt(document.getElementById('cfgEpochs').value)||20;
  const batch=parseInt(document.getElementById('cfgBatch').value)||16;
  await model.fit(ds.xStack,ds.yTensor,{
    epochs,batchSize:batch,shuffle:true,validationSplit:Math.min(0.2,4/ds.n),
    callbacks:{onEpochEnd:async(epoch,logs)=>{
      if(state.stopFlag){model.stopTraining=true;return;}
      const pct=((epoch+1)/epochs*100).toFixed(0);
      document.getElementById('trainProgress').style.width=pct+'%';
      document.getElementById('epochLabel').textContent=`${epoch+1}/${epochs}`;
      document.getElementById('lossLabel').textContent=logs.loss.toFixed(4);
      document.getElementById('accLabel').textContent=((logs.acc||logs.accuracy||0)*100).toFixed(1)+'%';
      log(`<i class="fas fa-chart-line"></i> Epoch ${epoch+1}: loss=${logs.loss.toFixed(4)} acc=${((logs.acc||logs.accuracy||0)*100).toFixed(1)}%`);
      await tf.nextFrame();
    }}
  });
  if(state.model) state.model.dispose(); state.model=model;
  ds.xStack.dispose(); ds.yTensor.dispose();
  log('<i class="fas fa-check-circle"></i> Навчання завершено!','ok');
  document.getElementById('trainBtn').disabled=false;
  document.getElementById('stopBtn').disabled=true;
  document.getElementById('goInferBtn').disabled=false;
  toast('<i class="fas fa-trophy"></i> Модель навчена! Перейдіть до тесту');
}
function stopTraining(){ state.stopFlag=true; document.getElementById('stopBtn').disabled=true; log('<i class="fas fa-stop"></i> Зупинено','err'); }

// ========== STAGE 4 ==========
async function initStage4(){
  buildBars();
  if(!state.model){ document.getElementById('predLabel').textContent='Навчіть модель спочатку'; return; }
  if(state.inferStream){
    document.getElementById('inferCamStatus').innerHTML = '<i class="fas fa-video"></i> Камера активна';
    return;
  }
  try{
    state.inferStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280},height:{ideal:1280}}});
    document.getElementById('inferVideo').srcObject=state.inferStream;
    document.getElementById('inferCamStatus').innerHTML = '<i class="fas fa-video"></i> Камера активна';
    clearInterval(state.inferInterval);
    state.inferInterval=setInterval(runInfer,300);
  }catch(e){
    toast('<i class="fas fa-times-circle"></i> Камера: '+e.message);
    document.getElementById('inferCamStatus').innerHTML = '<i class="fas fa-video-slash"></i> Помилка камери';
  }
}
function buildBars(){
  const wrap=document.getElementById('barsWrap'); wrap.innerHTML='';
  state.classes.forEach(cls=>{
    const row=document.createElement('div'); row.className='prob-row';
    row.innerHTML=`<div class="prob-name">${cls.name}</div><div class="prob-bar-wrap"><div class="prob-bar-fill" id="bar_${cls.id}" style="width:0%"></div></div><div class="prob-pct" id="pct_${cls.id}">0%</div>`;
    wrap.appendChild(row);
  });
}
async function runInfer(){
  if(!state.model) return;
  const video=document.getElementById('inferVideo'); const canvas=document.getElementById('inferCanvas');
  if(!video.videoWidth) return;
  const vw=video.videoWidth,vh=video.videoHeight; const side=Math.min(vw,vh);
  const ctx=canvas.getContext('2d'); ctx.drawImage(video,(vw-side)/2,(vh-side)/2,side,side,0,0,256,256);
  const pred=tf.tidy(()=>state.model.predict(tf.browser.fromPixels(canvas,3).resizeBilinear([64,64]).toFloat().div(255).expandDims(0)));
  const probs=await pred.data(); pred.dispose();
  let mi=0,mv=0; probs.forEach((p,i)=>{ if(p>mv){mv=p;mi=i;} });
  document.getElementById('predLabel').textContent=state.classes[mi]?.name||'?';
  document.getElementById('predConf').textContent=(mv*100).toFixed(1)+'% впевненість';
  state.classes.forEach((cls,i)=>{
    const bar=document.getElementById('bar_'+cls.id); const pct=document.getElementById('pct_'+cls.id);
    if(bar){ bar.style.width=(probs[i]*100).toFixed(1)+'%'; bar.style.background=i===mi?'var(--accent3)':'var(--accent)'; }
    if(pct) pct.textContent=(probs[i]*100).toFixed(1)+'%';
  });
}