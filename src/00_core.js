/* =========================================================================
   00 · 核心：常量 / 工具 / 纹理 / 渲染器 / 相机 / 控制器 / 天空 / 地形
   ========================================================================= */
(function(){
'use strict';

var THREE = window.THREE;

/* ---------- 基础工具 ---------- */
var TAU = Math.PI * 2;
function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
function lerp(a,b,t){ return a+(b-a)*t; }
function smoothstep(e0,e1,x){ var t=clamp((x-e0)/(e1-e0),0,1); return t*t*(3-2*t); }
function easeOut(t){ return 1-Math.pow(1-clamp(t,0,1),3); }

function mulberry32(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; var t=Math.imul(a^a>>>15,1|a);
  t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
var rnd = mulberry32(20261210);
function rand(a,b){
  if(a===undefined) return rnd();
  if(b===undefined){ b=a; a=0; }
  return a+(b-a)*rnd();
}
function randInt(a,b){ return Math.floor(a+(b-a+1)*rnd()); }
function pick(arr){ return arr[Math.floor(rnd()*arr.length)]; }

function hash2(x,y){ var n=Math.sin(x*127.1+y*311.7)*43758.5453; return n-Math.floor(n); }
function noise2(x,y){
  var xi=Math.floor(x), yi=Math.floor(y), xf=x-xi, yf=y-yi;
  var u=xf*xf*(3-2*xf), v=yf*yf*(3-2*yf);
  var a=hash2(xi,yi), b=hash2(xi+1,yi), c=hash2(xi,yi+1), d=hash2(xi+1,yi+1);
  return lerp(lerp(a,b,u), lerp(c,d,u), v);
}
function fbm(x,y,oct){ oct=oct||4; var v=0,amp=.5,f=1; for(var i=0;i<oct;i++){ v+=amp*noise2(x*f,y*f); f*=2; amp*=.5; } return v; }

/* ---------- 颜色工具 ---------- */
var _c1=new THREE.Color(), _c2=new THREE.Color();
function lerpColor(out, a, b, t){
  _c1.set(a); _c2.set(b); out.copy(_c1).lerp(_c2, t); return out;
}
function colorToArr(c){ return [c.r,c.g,c.b]; }

/* ---------- 全局状态 ---------- */
var state = {
  season: 'winter',
  look: null,            // 当前插值后的视觉参数
  lookFrom: null,
  lookTo: null,
  transT: 1,
  transDur: 1.15,
  bellSwing: 0,
  bellTime: 999,
  shake: 0,
  hovered: false,
  ready: false,
  time: 0
};

/* ---------- DOM ---------- */
var dom = {
  canvas: document.getElementById('scene'),
  loading: document.getElementById('loading'),
  fatal: document.getElementById('fatal'),
  fatalMsg: document.getElementById('fatal-msg'),
  seasons: document.getElementById('seasons'),
  seasonLabel: document.getElementById('season-label'),
  bellLabel: document.getElementById('bell-label'),
  rowBell: document.getElementById('row-bell'),
  tip: document.getElementById('tip')
};

function fatal(err){
  try{
    dom.fatalMsg.textContent = (err && (err.stack||err.message)) ? (err.stack||err.message) : String(err);
  }catch(e){ dom.fatalMsg.textContent = String(err); }
  dom.loading.classList.add('hidden');
  dom.fatal.classList.remove('hidden');
}

/* ---------- 渲染器 / 场景 / 相机 ---------- */
var renderer, scene, camera, clock;
var sunLight, hemiLight, ambLight, skyMesh, skyMat, ground, groundMat, groundUniforms;

function initRenderer(){
  renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas, antialias:true, alpha:false,
    powerPreference:'high-performance', stencil:false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x0b1018, 1);
}

function initScene(){
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc7d8e8, 0.0062);

  camera = new THREE.PerspectiveCamera(43, window.innerWidth/window.innerHeight, 0.1, 700);
  camera.position.set(27, 14.5, 45);

  hemiLight = new THREE.HemisphereLight(0xd3e4f5, 0x7d8a93, 1.15);
  scene.add(hemiLight);

  ambLight = new THREE.AmbientLight(0xbcc8d6, 0.34);
  scene.add(ambLight);

  sunLight = new THREE.DirectionalLight(0xfff1dd, 2.5);
  sunLight.position.set(34, 40, 26);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048,2048);
  var sc = sunLight.shadow.camera;
  sc.left=-46; sc.right=46; sc.top=46; sc.bottom=-46; sc.near=1; sc.far=160;
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);
  sunLight.target.position.set(0,4,3);

  clock = new THREE.Clock();
}

/* ---------- 天空穹顶 ---------- */
var SKY_VS = [
  'varying vec3 vDir;',
  'void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
].join('\n');

var SKY_FS = [
  'uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec3 uSunDir;',
  'varying vec3 vDir;',
  'void main(){',
  '  vec3 d = normalize(vDir);',
  '  float h = pow(clamp(d.y*0.5+0.5, 0.0, 1.0), 0.9);',
  '  vec3 col = mix(uHorizon, uTop, smoothstep(0.47, 0.88, h));',
  '  float sd = max(dot(d, normalize(uSunDir)), 0.0);',
  '  col += uSun * pow(sd, 1400.0) * 3.2;',
  '  col += uSun * pow(sd, 9.0) * 0.20;',
  '  col += uSun * pow(sd, 2.2) * 0.06;',
  '  gl_FragColor = vec4(col, 1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}'
].join('\n');

function initSky(){
  skyMat = new THREE.ShaderMaterial({
    uniforms:{
      uTop:{value:new THREE.Color(0x6d8db4)},
      uHorizon:{value:new THREE.Color(0xe4eef7)},
      uSun:{value:new THREE.Color(0xfff3e0)},
      uSunDir:{value:new THREE.Vector3(0.5,0.55,0.45).normalize()}
    },
    vertexShader:SKY_VS, fragmentShader:SKY_FS,
    side:THREE.BackSide, depthWrite:false, fog:false
  });
  skyMesh = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -1000;
  scene.add(skyMesh);
}

/* ---------- 地形 ---------- */
function terrainHeight(x,z){
  var d = Math.sqrt(x*x + z*z);
  var flat = smoothstep(19, 52, d);
  var h = (fbm(x*0.0125+13.1, z*0.0125+7.3, 5) - 0.48) * 52;
  h += (fbm(x*0.035+2.7, z*0.035+9.1, 3) - 0.5) * 5.5;
  h += (fbm(x*0.11, z*0.11, 2) - 0.5) * 1.1;
  return h * flat;
}

var groundTex;
function initTerrain(){
  var SEG = 190, SIZE = 320;
  var geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI/2);
  var pos = geo.attributes.position;
  var colors = new Float32Array(pos.count*3);
  var rock = new THREE.Color(0x6e6f70), grass = new THREE.Color(0x6f7c52), dirt = new THREE.Color(0x8a7c63), snowc = new THREE.Color(0xdfe8f2);
  for(var i=0;i<pos.count;i++){
    var x = pos.getX(i), z = pos.getZ(i);
    var y = terrainHeight(x,z);
    pos.setY(i,y);
    var slope = Math.min(1, Math.abs(terrainHeight(x+1.2,z)-terrainHeight(x-1.2,z))/2.2 * 0.6
                     + Math.abs(terrainHeight(x,z+1.2)-terrainHeight(x,z-1.2))/2.2 * 0.6);
    var c = new THREE.Color();
    var d = Math.sqrt(x*x+z*z);
    if(d < 30 && z > 2 && z < 18) c.copy(dirt).lerp(rock, slope*0.5);
    else c.copy(grass).lerp(rock, smoothstep(0.25,0.75,slope));
    c.lerp(snowc, smoothstep(26, 44, y)*0.75);
    var n = 0.88 + 0.24*noise2(x*0.8, z*0.8);
    colors[i*3]=c.r*n; colors[i*3+1]=c.g*n; colors[i*3+2]=c.b*n;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors,3));
  geo.computeVertexNormals();

  groundTex = canvasTexture(256,256,function(ctx,w,h){
    ctx.fillStyle='#8d8d8d'; ctx.fillRect(0,0,w,h);
    for(var i=0;i<2600;i++){
      var x=rnd()*w, y=rnd()*h, r=1+rnd()*4;
      var v=Math.floor(120+rnd()*110);
      ctx.fillStyle='rgba('+v+','+v+','+v+',0.30)';
      ctx.beginPath(); ctx.arc(x,y,r,0,TAU); ctx.fill();
    }
  },[60,60]);

  groundUniforms = {
    uTint:{value:new THREE.Color(0x8ea3bd)},
    uSnow:{value:1.0}
  };
  groundMat = new THREE.MeshStandardMaterial({
    color:0xffffff, vertexColors:true, map:groundTex, roughness:0.96, metalness:0.0
  });
  groundMat.onBeforeCompile = function(sh){
    sh.uniforms.uTint = groundUniforms.uTint;
    sh.uniforms.uSnow = groundUniforms.uSnow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;')
      .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nvWN = normalize(mat3(modelMatrix)*objectNormal);')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvWP = (modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>','#include <common>\nuniform vec3 uTint;\nuniform float uSnow;\nvarying vec3 vWP;\nvarying vec3 vWN;')
      .replace('#include <color_fragment>',
        '#include <color_fragment>\n' +
        'float gSlope = 1.0 - clamp(vWN.y, 0.0, 1.0);\n' +
        'float gSnow = uSnow * smoothstep(0.22, 0.66, 1.0 - gSlope);\n' +
        'gSnow *= 0.80 + 0.20*sin(vWP.x*1.31)*sin(vWP.z*1.17);\n' +
        'diffuseColor.rgb = mix(diffuseColor.rgb*uTint, vec3(0.94,0.965,1.0), clamp(gSnow,0.0,1.0));');
  };
  groundMat.customProgramCacheKey = function(){ return 'ground-season-v1'; };

  ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);
}

/* ---------- 远山剪影 ---------- */
function initDistantMountains(){
  var group = new THREE.Group();
  for(var i=0;i<9;i++){
    var ang = (i/9)*TAU + rand(-0.15,0.15);
    var rad = rand(195,285);
    var hgt = rand(26,52), w = rand(80,150);
    var c = new THREE.ConeGeometry(w, hgt, 9, 3);
    (function(gg){ var pp=gg.attributes.position;
      for(var k=0;k<pp.count;k++){
        var vx=pp.getX(k), vy=pp.getY(k), vz=pp.getZ(k);
        var f=1+(hash2(k*1.7,i*3.3)-0.5)*0.5;
        pp.setXYZ(k, vx*f, vy+(hash2(k*0.9,i*2.1)-0.5)*hgt*0.10, vz*f);
      }
      gg.computeVertexNormals(); })(c);
    var m = new THREE.Mesh(c, new THREE.MeshStandardMaterial({
      color:new THREE.Color().setHSL(0.60, 0.10, rand(0.42,0.60)), roughness:1.0, flatShading:true
    }));
    m.position.set(Math.cos(ang)*rad, hgt*0.5-12, Math.sin(ang)*rad);
    m.rotation.y = rand(0,TAU);
    m.castShadow = false; m.receiveShadow = false;
    group.add(m);
    // 雪顶
    var cap = new THREE.Mesh(new THREE.ConeGeometry(w*0.30, hgt*0.30, 8, 1),
      new THREE.MeshStandardMaterial({color:0xe6eef7, roughness:1.0, flatShading:true}));
    cap.position.set(m.position.x, hgt*0.5-14 + hgt*0.36, m.position.z);
    cap.rotation.y = m.rotation.y;
    group.add(cap);
  }
  scene.add(group);
}

/* ---------- 纹理工具 ---------- */
function makeCanvas(w,h){ var c=document.createElement('canvas'); c.width=w; c.height=h; return c; }
function canvasTexture(w,h,draw,repeat,srgb){
  var c = makeCanvas(w,h), ctx = c.getContext('2d');
  draw(ctx,w,h);
  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if(srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if(repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  return t;
}

var TEX = {};
function buildTextures(){
  // 木纹
  TEX.wood = canvasTexture(256,256,function(ctx,w,h){
    ctx.fillStyle='#8a5a3c'; ctx.fillRect(0,0,w,h);
    for(var i=0;i<190;i++){
      var y=rnd()*h, amp=rnd()*4+0.6, ph=rnd()*TAU, th=rnd()*2.6+0.3;
      ctx.strokeStyle='rgba('+(40+rnd()*70|0)+','+(22+rnd()*40|0)+','+(12+rnd()*26|0)+','+(0.10+rnd()*0.28)+')';
      ctx.lineWidth=th; ctx.beginPath();
      for(var x=0;x<=w;x+=4){ ctx.lineTo(x, y+Math.sin(x*0.045+ph)*amp+Math.sin(x*0.011+ph*2)*amp*1.6); }
      ctx.stroke();
    }
    for(var k=0;k<5;k++){
      var kx=rnd()*w, ky=rnd()*h;
      var g=ctx.createRadialGradient(kx,ky,0,kx,ky,10+rnd()*14);
      g.addColorStop(0,'rgba(48,26,14,.65)'); g.addColorStop(1,'rgba(48,26,14,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(kx,ky,24,0,TAU); ctx.fill();
    }
  },[2,2]);

  // 屋面瓦（u 方向为环向，v 方向为坡向；竖条即筒瓦）
  TEX.tile = canvasTexture(64,64,function(ctx,w,h){
    ctx.fillStyle='#39414c'; ctx.fillRect(0,0,w,h);
    var g=ctx.createLinearGradient(0,0,w,0);
    g.addColorStop(0,'#2c333d'); g.addColorStop(.34,'#525c68'); g.addColorStop(.5,'#5d6874');
    g.addColorStop(.68,'#454e59'); g.addColorStop(1,'#2c333d');
    ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
    for(var y=0;y<h;y+=16){
      ctx.fillStyle='rgba(12,16,22,.35)'; ctx.fillRect(0,y,w,2);
      ctx.fillStyle='rgba(150,164,180,.13)'; ctx.fillRect(0,y+2,w,1.5);
    }
    for(var i=0;i<500;i++){
      var v=rnd()<0.5?'rgba(255,255,255,.045)':'rgba(0,0,0,.12)';
      ctx.fillStyle=v; ctx.fillRect(rnd()*w,rnd()*h,1.5,1.5);
    }
  },[1,1]);

  // 石材
  TEX.stone = canvasTexture(256,256,function(ctx,w,h){
    ctx.fillStyle='#9aa0a4'; ctx.fillRect(0,0,w,h);
    for(var i=0;i<1800;i++){
      var x=rnd()*w,y=rnd()*h,r=1+rnd()*7,v=130+rnd()*90|0;
      ctx.fillStyle='rgba('+v+','+v+','+(v-4)+','+(0.05+rnd()*0.22)+')';
      ctx.beginPath(); ctx.arc(x,y,r,0,TAU); ctx.fill();
    }
    ctx.strokeStyle='rgba(60,64,68,.28)'; ctx.lineWidth=2;
    for(var k=0;k<=4;k++){ var p=k*w/4; ctx.beginPath(); ctx.moveTo(p,0); ctx.lineTo(p,h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0,p); ctx.lineTo(w,p); ctx.stroke(); }
  },[3,3]);

  // 灰泥墙
  TEX.plaster = canvasTexture(256,256,function(ctx,w,h){
    ctx.fillStyle='#ded3bd'; ctx.fillRect(0,0,w,h);
    for(var i=0;i<2200;i++){
      var v=rnd()<0.5?255:150, a=rnd()*0.16;
      ctx.fillStyle='rgba('+v+','+(v-8)+','+(v-24)+','+a+')';
      ctx.fillRect(rnd()*w,rnd()*h,2+rnd()*4,2+rnd()*4);
    }
  },[2,2]);

  // 雪花 / 花瓣 / 枫叶 sprite
  TEX.flake = canvasTexture(64,64,function(ctx,w,h){
    var g=ctx.createRadialGradient(32,32,0,32,32,30);
    g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(.35,'rgba(255,255,255,.85)');
    g.addColorStop(.7,'rgba(240,248,255,.28)'); g.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='rgba(255,255,255,.55)'; ctx.lineWidth=1.6;
    for(var i=0;i<6;i++){
      var a=i*TAU/6;
      ctx.beginPath(); ctx.moveTo(32,32);
      ctx.lineTo(32+Math.cos(a)*22, 32+Math.sin(a)*22); ctx.stroke();
    }
  },null);
  TEX.petal = canvasTexture(64,64,function(ctx,w,h){
    ctx.translate(32,32);
    var g=ctx.createLinearGradient(-18,-14,18,14);
    g.addColorStop(0,'#fff0f5'); g.addColorStop(.55,'#f7b9d0'); g.addColorStop(1,'#e289b3');
    ctx.fillStyle=g;
    ctx.beginPath(); ctx.moveTo(0,-22);
    ctx.bezierCurveTo(16,-16,18,8,0,22);
    ctx.bezierCurveTo(-18,8,-16,-16,0,-22); ctx.fill();
    ctx.strokeStyle='rgba(200,110,150,.5)'; ctx.lineWidth=1.4;
    ctx.beginPath(); ctx.moveTo(0,-20); ctx.lineTo(0,20); ctx.stroke();
  },null);
  TEX.leaf = canvasTexture(64,64,function(ctx,w,h){
    ctx.translate(32,32);
    var g=ctx.createLinearGradient(-20,-20,20,20);
    g.addColorStop(0,'#ffd071'); g.addColorStop(.45,'#e8632c'); g.addColorStop(1,'#a52517');
    ctx.fillStyle=g;
    ctx.beginPath();
    for(var i=0;i<5;i++){
      var a=-Math.PI/2 + i*TAU/5;
      var ax=Math.cos(a)*22, ay=Math.sin(a)*22;
      ctx.lineTo(ax*0.55, ay*0.55);
      var b=a+TAU/10;
      ctx.quadraticCurveTo(Math.cos(b)*13, Math.sin(b)*13, Math.cos(a)*22, Math.sin(a)*22);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle='rgba(120,40,20,.6)'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.moveTo(0,22); ctx.lineTo(0,-20); ctx.stroke();
  },null);
}

/* ---------- 几何合并 ---------- */
function mergeGeoms(items, useColor){
  var pos=[],nor=[],uv=[],col=[],idx=[],off=0;
  var v=new THREE.Vector3(), n=new THREE.Vector3(), nm=new THREE.Matrix3();
  for(var i=0;i<items.length;i++){
    var it=items[i], g=it.geo, m=it.matrix;
    if(!g) continue;
    if(!g.attributes.normal) g.computeVertexNormals();
    nm.getNormalMatrix(m);
    var P=g.attributes.position, N=g.attributes.normal, U=g.attributes.uv;
    var c = it.color || null;
    for(var k=0;k<P.count;k++){
      var ox=P.getX(k), oy=P.getY(k), oz=P.getZ(k);
      v.fromBufferAttribute(P,k).applyMatrix4(m);
      if(!(isFinite(v.x)&&isFinite(v.y)&&isFinite(v.z))){
        if(!window.__nanLogged){ window.__nanLogged=true;
          console.warn('[merge] NaN item#'+i, it.geo && it.geo.type,
            'src=', ox, oy, oz, 'mat=', m.elements.join(','));
        }
        v.set(0,0,0);
      }
      pos.push(v.x,v.y,v.z);
      n.fromBufferAttribute(N,k).applyMatrix3(nm).normalize();
      nor.push(n.x,n.y,n.z);
      if(U) uv.push(U.getX(k), U.getY(k)); else uv.push(0,0);
      if(useColor){
        if(c){ col.push(c.r,c.g,c.b); }
        else { col.push(1,1,1); }
      }
    }
    if(g.index){ var gi=g.index.array; for(var j=0;j<gi.length;j++) idx.push(gi[j]+off); }
    else { for(var j2=0;j2<P.count;j2++) idx.push(j2+off); }
    off += P.count;
  }
  var out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor,3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  if(useColor) out.setAttribute('color', new THREE.Float32BufferAttribute(col,3));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

function M(x,y,z,rx,ry,rz,sx,sy,sz){
  var m=new THREE.Matrix4();
  var e=new THREE.Euler(rx||0, ry||0, rz||0, 'YXZ');
  m.compose(new THREE.Vector3(x,y,z), new THREE.Quaternion().setFromEuler(e),
            new THREE.Vector3(sx===undefined?1:sx, sy===undefined?1:sy, sz===undefined?1:sz));
  return m;
}

/* ---------- 控制器（自写轨道控制，带阻尼） ---------- */
var ctrl = {
  target: new THREE.Vector3(0, 5.4, 2.5),
  targetGoal: new THREE.Vector3(0, 5.4, 2.5),
  az: 0.62, azGoal: 0.62,
  pol: 1.38, polGoal: 1.38,
  dist: 48, distGoal: 48,
  minDist: 9, maxDist: 96,
  dragging:false, panning:false, lastX:0, lastY:0,
  pointers:{}, pinchDist:0
};

function initControls(){
  var c = dom.canvas;
  c.addEventListener('contextmenu', function(e){ e.preventDefault(); });

  c.addEventListener('pointerdown', function(e){
    c.setPointerCapture && c.setPointerCapture(e.pointerId);
    ctrl.pointers[e.pointerId] = {x:e.clientX, y:e.clientY};
    var n = Object.keys(ctrl.pointers).length;
    if(n===1){
      ctrl.dragging = true; ctrl.panning = (e.button===2 || e.shiftKey);
      ctrl.lastX = e.clientX; ctrl.lastY = e.clientY;
      c.classList.add('grabbing');
    } else if(n===2){
      var p = Object.keys(ctrl.pointers).map(function(k){return ctrl.pointers[k];});
      ctrl.pinchDist = Math.hypot(p[0].x-p[1].x, p[0].y-p[1].y);
      ctrl.dragging = false;
    }
  });

  window.addEventListener('pointermove', function(e){
    if(ctrl.pointers[e.pointerId]) ctrl.pointers[e.pointerId] = {x:e.clientX, y:e.clientY};

    if(ctrl.dragging){
      var dx = e.clientX-ctrl.lastX, dy = e.clientY-ctrl.lastY;
      ctrl.lastX = e.clientX; ctrl.lastY = e.clientY;
      if(ctrl.panning){
        var scale = ctrl.dist*0.0016;
        var right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        var up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        ctrl.targetGoal.addScaledVector(right, -dx*scale).addScaledVector(up, dy*scale);
        ctrl.targetGoal.y = clamp(ctrl.targetGoal.y, 0.5, 40);
      } else {
        ctrl.azGoal -= dx*0.0052;
        ctrl.polGoal = clamp(ctrl.polGoal - dy*0.0042, 0.22, 1.50);
      }
      return;
    }
    // 双指缩放
    var ids = Object.keys(ctrl.pointers);
    if(ids.length===2){
      var p = ids.map(function(k){return ctrl.pointers[k];});
      var d = Math.hypot(p[0].x-p[1].x, p[0].y-p[1].y);
      if(ctrl.pinchDist>0){
        ctrl.distGoal = clamp(ctrl.distGoal * (ctrl.pinchDist/d), ctrl.minDist, ctrl.maxDist);
      }
      ctrl.pinchDist = d;
      return;
    }
    updateHover(e.clientX, e.clientY);
  });

  window.addEventListener('pointerup', function(e){
    delete ctrl.pointers[e.pointerId];
    if(Object.keys(ctrl.pointers).length===0){ ctrl.dragging=false; ctrl.panning=false; c.classList.remove('grabbing'); }
    ctrl.pinchDist = 0;
  });
  window.addEventListener('pointercancel', function(e){
    delete ctrl.pointers[e.pointerId];
    if(Object.keys(ctrl.pointers).length===0){ ctrl.dragging=false; ctrl.panning=false; c.classList.remove('grabbing'); }
  });

  c.addEventListener('wheel', function(e){
    e.preventDefault();
    var f = Math.pow(1.0016, e.deltaY);
    ctrl.distGoal = clamp(ctrl.distGoal*f, ctrl.minDist, ctrl.maxDist);
  }, {passive:false});
}

function updateCamera(dt){
  var k = 1 - Math.pow(0.0016, dt);
  ctrl.az += (ctrl.azGoal-ctrl.az)*k;
  ctrl.pol += (ctrl.polGoal-ctrl.pol)*k;
  ctrl.dist += (ctrl.distGoal-ctrl.dist)*k;
  ctrl.target.lerp(ctrl.targetGoal, k);

  var sp = Math.sin(ctrl.pol), cp = Math.cos(ctrl.pol);
  var px = ctrl.target.x + ctrl.dist*sp*Math.sin(ctrl.az);
  var py = ctrl.target.y + ctrl.dist*cp;
  var pz = ctrl.target.z + ctrl.dist*sp*Math.cos(ctrl.az);
  camera.position.set(px,py,pz);

  // 余波：极轻微的镜头晃动
  if(state.shake > 0.0005){
    var s = state.shake;
    camera.position.x += Math.sin(state.time*23.1)*s;
    camera.position.y += Math.sin(state.time*19.7+1.3)*s*0.8;
  }
  camera.lookAt(ctrl.target);
}

/* ---------- 尺寸 ---------- */
function onResize(){
  var w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w/h;
  camera.updateProjectionMatrix();
  renderer.setSize(w,h,false);
  if(typeof updateParticleScale==='function') updateParticleScale();
}
window.addEventListener('resize', onResize);

})();
