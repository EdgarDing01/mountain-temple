/* =========================================================================
   20 · 生灵：雪松林 / 樱花枫树 / 飞鸟 / 风物粒子 / 钟声 / 四季切换 / 主循环
   ========================================================================= */

var CS_CHUNK = THREE.ShaderChunk.colorspace_fragment ? 'colorspace_fragment' : 'encodings_fragment';
var TONO_CHUNK = 'tonemapping_fragment';

/* ---------- 雪层着色器 ---------- */
var NOISE_GLSL = [
  'float hash13(vec3 p){ p=fract(p*0.3183099+vec3(0.11,0.17,0.13)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }',
  'float vnoise(vec3 x){',
  '  vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);',
  '  float n000=hash13(i), n100=hash13(i+vec3(1.0,0.0,0.0));',
  '  float n010=hash13(i+vec3(0.0,1.0,0.0)), n110=hash13(i+vec3(1.0,1.0,0.0));',
  '  float n001=hash13(i+vec3(0.0,0.0,1.0)), n101=hash13(i+vec3(1.0,0.0,1.0));',
  '  float n011=hash13(i+vec3(0.0,1.0,1.0)), n111=hash13(i+vec3(1.0,1.0,1.0));',
  '  return mix(mix(mix(n000,n100,f.x),mix(n010,n110,f.x),f.y),',
  '             mix(mix(n001,n101,f.x),mix(n011,n111,f.x),f.y),f.z);',
  '}'
].join('\n');

var SNOW_VS = [
  'uniform float uOffset;',
  'varying vec3 vN; varying vec3 vP;',
  NOISE_GLSL,
  'void main(){',
  '  float n = vnoise(position*0.5);',
  '  vec3 p = position + normal*(uOffset*(0.35+1.25*n));',
  '  vN = normalize(normal); vP = p;',
  '  gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0);',
  '}'
].join('\n');

var SNOW_FS = [
  'uniform vec3 uColor; uniform float uOpacity;',
  'varying vec3 vN; varying vec3 vP;',
  NOISE_GLSL,
  'void main(){',
  '  float up = clamp(vN.y, 0.0, 1.0);',
  '  float m = vnoise(vP*0.95);',
  '  float a = smoothstep(0.22,0.58,up) * smoothstep(0.46,0.72,m) * uOpacity;',
  '  if(a < 0.04) discard;',
  '  gl_FragColor = vec4(uColor, a);',
  '  #include <'+TONO_CHUNK+'>',
  '  #include <'+CS_CHUNK+'>',
  '}'
].join('\n');

var snowShellMat, snowShellMesh;

/* ---------- 树木 ---------- */
var cedarData=[], cedarFoliage=[], cedarTrunks=[], branchParts=[], cherryCanopy=[], mapleCanopy=[];
var cedarMat, cherryMat, mapleMat, branchMat;
var snowShellGeo;

function irregularCone(geo, amt, seed){
  var p=geo.attributes.position;
  for(var i=0;i<p.count;i++){
    var x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    var r=Math.hypot(x,z);
    if(r>0.0015){
      var a=Math.atan2(z,x);
      var f = 1 + amt*(Math.sin(a*3.1+seed)*0.5 + Math.sin(a*6.7+seed*2.3)*0.32 + (hash2(i*1.37, seed*7.1)-0.5)*0.8);
      f = clamp(f, 0.55, 1.5);
      p.setXYZ(i, x*f, y + (hash2(i*0.71, seed*3.3)-0.5)*amt*1.1, z*f);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function buildCedar(x,y,z,scale,seed){
  var h = rand(8.5,16.5)*scale;
  var tr = rand(0.16,0.30)*scale;
  var layers = randInt(7,10);
  var maxR = rand(2.0,3.4)*scale;
  /* 树干 */
  cedarTrunks.push({geo:new THREE.CylinderGeometry(tr*0.55, tr, h*0.98, 7),
    matrix:M(x, y+h*0.49, z, 0, rand(0,TAU), 0),
    color:new THREE.Color(0x5a4030).offsetHSL(0,0,rand(-0.06,0.06))});
  /* 枝叶层 */
  for(var i=0;i<layers;i++){
    var t=i/(layers-1);
    var ly = y + h*(0.26+0.74*t);
    var rad = maxR*Math.pow(1-t,0.82)*(0.88+0.24*rand());
    var lh = h*0.16*(1-t*0.42)+0.55*scale;
    if(!(isFinite(rad)&&isFinite(lh)&&isFinite(maxR)&&isFinite(h))){
      if(!window.__cedarLogged){ window.__cedarLogged=true;
        console.warn('[cedar] NaN params', 'maxR',maxR,'rad',rad,'lh',lh,'h',h,'t',t,'layers',layers,'scale',scale,'pow',Math.pow(1-t,0.82),'rnd',rnd());
      }
      rad = 1; lh = 1; maxR = 1;
    }
    var cone = new THREE.ConeGeometry(rad, lh, 9, 1, true);
    irregularCone(cone, 0.26+0.12*rand(), seed+i*1.7);
    var col = new THREE.Color(0x43663f).offsetHSL(rand(-0.03,0.03), rand(-0.05,0.06), rand(-0.07,0.07));
    cedarFoliage.push({geo:cone, matrix:M(x, ly+lh*0.34, z, rand(-0.05,0.05), rand(0,TAU), rand(-0.05,0.05)),
      color:col});
    /* 探出的枝 */
    if(i>1 && i<layers-1 && rnd()<0.75){
      var ba=rand(0,TAU), br=rad*rand(0.75,1.0);
      var branch = new THREE.ConeGeometry(rad*0.26, lh*1.5, 5, 1, true);
      irregularCone(branch, 0.3, seed+i*3.1);
      cedarFoliage.push({geo:branch,
        matrix:M(x+Math.cos(ba)*br*0.55, ly+lh*0.1, z+Math.sin(ba)*br*0.55, 0.55*Math.sin(ba), -ba, 0.55*Math.cos(ba)),
        color:col.clone().offsetHSL(0,0,0.03)});
    }
  }
  return {x:x,y:y,z:z,h:h,maxR:maxR,scale:scale};
}

function buildOrnamental(x,y,z,scale,type,seed){
  var h = rand(5.0,7.4)*scale;
  var tr = 0.22*scale;
  var parts=[];
  /* 主干 */
  parts.push({geo:new THREE.CylinderGeometry(tr*0.62,tr,h*0.62,7),
    matrix:M(x,y+h*0.31,z,0,0,0), color:new THREE.Color(0x4d3527)});
  /* 主枝 */
  var nb = randInt(3,5);
  var tips=[];
  for(var i=0;i<nb;i++){
    var a=i/nb*TAU + rand(-0.4,0.4);
    var bl = h*rand(0.38,0.55);
    var tilt = rand(0.6,0.95);
    var bx = x+Math.cos(a)*bl*Math.sin(tilt)*0.7;
    var bz = z+Math.sin(a)*bl*Math.sin(tilt)*0.7;
    var by = y+h*0.5+bl*Math.cos(tilt)*0.55;
    var g = new THREE.CylinderGeometry(tr*0.28, tr*0.5, bl, 6);
    var m = new THREE.Matrix4();
    var dir = new THREE.Vector3(bx-x, by-(y+h*0.45), bz-z).normalize();
    var q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0), dir);
    m.compose(new THREE.Vector3((x+bx)/2,(y+h*0.45+by)/2,(z+bz)/2), q, new THREE.Vector3(1,1,1));
    parts.push({geo:g, matrix:m, color:new THREE.Color(0x4d3527).offsetHSL(0,0,rand(-0.04,0.04))});
    tips.push({x:bx,y:by,z:bz});
    /* 次级枝 */
    for(var j=0;j<2;j++){
      var a2=a+rand(-0.9,0.9);
      var bl2=bl*rand(0.4,0.62);
      var tilt2=rand(0.3,0.8);
      var cx=bx+Math.cos(a2)*bl2*Math.sin(tilt2);
      var cz=bz+Math.sin(a2)*bl2*Math.sin(tilt2);
      var cy=by+bl2*Math.cos(tilt2);
      var g2=new THREE.CylinderGeometry(tr*0.12,tr*0.26,bl2,5);
      var m2=new THREE.Matrix4();
      var dir2=new THREE.Vector3(cx-bx,cy-by,cz-bz).normalize();
      var q2=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir2);
      m2.compose(new THREE.Vector3((bx+cx)/2,(by+cy)/2,(bz+cz)/2),q2,new THREE.Vector3(1,1,1));
      parts.push({geo:g2, matrix:m2, color:new THREE.Color(0x4d3527).offsetHSL(0,0,rand(-0.04,0.04))});
      tips.push({x:cx,y:cy,z:cz});
    }
  }
  /* 花冠 / 树冠 */
  var canopy=[];
  for(var ti=0;ti<tips.length;ti++){
    var t=tips[ti];
    var nb2 = type==='cherry' ? randInt(3,5) : randInt(2,4);
    for(var k=0;k<nb2;k++){
      var rr = (type==='cherry'? rand(0.95,1.55) : rand(0.8,1.35))*scale;
      var blob = new THREE.IcosahedronGeometry(rr, 0);
      var p2=blob.attributes.position;
      for(var q3=0;q3<p2.count;q3++){
        var vx=p2.getX(q3), vy=p2.getY(q3), vz=p2.getZ(q3);
        var f=1+ (hash2(q3*2.1+ti, k*3.7)-0.5)*0.34;
        p2.setXYZ(q3, vx*f, vy*f*0.86, vz*f);
      }
      blob.computeVertexNormals();
      var c=new THREE.Color(0xffffff).offsetHSL(rand(-0.02,0.02),0,rand(-0.08,0.08));
      canopy.push({geo:blob, matrix:M(t.x+rand(-0.6,0.6)*scale, t.y+rand(-0.2,0.5)*scale, t.z+rand(-0.6,0.6)*scale,
        rand(0,TAU),rand(0,TAU),rand(0,TAU)), color:c});
    }
  }
  branchParts=branchParts.concat(parts);
  if(type==='cherry') cherryCanopy=cherryCanopy.concat(canopy);
  else mapleCanopy=mapleCanopy.concat(canopy);
}

function buildForest(){
  var trees=[], tries=0;
  /* 默认机位朝向的观景通廊（近处不种树，保证殿堂不被遮挡） */
  var viewAng = Math.atan2(27.3, 38.6);
  function inCorridor(x,z){
    var a = Math.atan2(x,z);
    var d = Math.abs(((a-viewAng+Math.PI*3)%TAU)-Math.PI);
    return d < 0.26 && Math.hypot(x,z) < 52;
  }
  while(trees.length<118 && tries<6000){
    tries++;
    var ang=rnd()*TAU;
    var rad=7.5+Math.pow(rnd(),0.58)*82;
    var x=Math.cos(ang)*rad, z=Math.sin(ang)*rad;
    if(Math.abs(x)<15.5 && z>-9.5 && z<27.0) continue;     // 让开庭院、殿宇与正前通廊
    if(Math.abs(x)<12.5 && z<10) continue;
    if(Math.abs(x)<5.0 && z>6 && z<21) continue;           // 参道
    if(inCorridor(x,z)) continue;                          // 观景通廊
    if(Math.abs(x)<11 && z<-8 && z>-13) continue;          // 殿后留白
    var y=terrainHeight(x,z);
    if(y>27) continue;
    trees.push({x:x,z:z,y:y});
  }
  /* 额外：钟楼东侧近林（惊鸟范围近端） */
  for(var g1=0;g1<16;g1++){
    var ga=rnd()*TAU, gr=8+rnd()*22;
    var gx=BELL_POS.x+Math.cos(ga)*gr, gz=BELL_POS.z+Math.sin(ga)*gr;
    if(gz>22 && Math.abs(gx)<9) continue;
    if(Math.abs(gx)<13.5 && gz>-9 && gz<19.5) continue;
    if(inCorridor(gx,gz)) continue;
    trees.push({x:gx,z:gz,y:terrainHeight(gx,gz)});
  }
  /* 额外：殿后密林 */
  for(var i=0;i<26;i++){
    var a=rnd()*TAU, r=13+rnd()*16;
    var x2=Math.cos(a)*r, z2=-13-rnd()*17;
    trees.push({x:x2,z:z2,y:terrainHeight(x2,z2)});
  }
  var seed=1;
  for(var t=0;t<trees.length;t++){
    var tr=trees[t];
    var dist=Math.hypot(tr.x, tr.z-2);
    var sc=clamp(1.25-dist/85, 0.62, 1.22);
    var tree=buildCedar(tr.x,tr.y,tr.z, sc, seed+=1.7);
    cedarData.push(tree);
  }
  /* 樱花与红枫 */
  var orn=[];
  var otry=0;
  while(orn.length<26 && otry<2000){
    otry++;
    var aa=rnd()*TAU, rr=11+Math.pow(rnd(),0.7)*46;
    var ox=Math.cos(aa)*rr, oz=Math.sin(aa)*rr;
    if(Math.abs(ox)<13 && oz>-7 && oz<17) continue;
    if(Math.abs(ox)<4.5 && oz>6 && oz<20) continue;
    orn.push({x:ox,z:oz});
  }
  /* 庭院中的两株 */
  orn.push({x:-11.5,z:12.5}); orn.push({x:12.0,z:13.5});
  for(var oi=0;oi<orn.length;oi++){
    var o=orn[oi];
    buildOrnamental(o.x, terrainHeight(o.x,o.z), o.z, rand(0.85,1.15), (oi%3===0?'maple':'cherry'), 11+oi*2.3);
  }
}

function finalizeTrees(){
  /* 雪松叶 */
  var folGeo = mergeGeoms(cedarFoliage, true);
  cedarMat = new THREE.MeshStandardMaterial({color:0xffffff, vertexColors:true, roughness:0.92, metalness:0.0, flatShading:true});
  var folMesh = new THREE.Mesh(folGeo, cedarMat);
  folMesh.castShadow = true; folMesh.receiveShadow = true;
  scene.add(folMesh);

  var trunkGeo = mergeGeoms(cedarTrunks, true);
  var trunkMat = new THREE.MeshStandardMaterial({color:0xffffff, vertexColors:true, roughness:0.95});
  var trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
  trunkMesh.castShadow = true; trunkMesh.receiveShadow = true;
  scene.add(trunkMesh);

  /* 樱花 / 红枫 树冠 */
  cherryMat = new THREE.MeshStandardMaterial({color:0xf09ab8, vertexColors:true, roughness:0.88, flatShading:true,
    transparent:true, opacity:1});
  var chGeo = mergeGeoms(cherryCanopy, true);
  var chMesh = new THREE.Mesh(chGeo, cherryMat);
  chMesh.castShadow = true; chMesh.receiveShadow = true;
  scene.add(chMesh);

  mapleMat = new THREE.MeshStandardMaterial({color:0xc0392b, vertexColors:true, roughness:0.88, flatShading:true,
    transparent:true, opacity:1});
  var mpGeo = mergeGeoms(mapleCanopy, true);
  var mpMesh = new THREE.Mesh(mpGeo, mapleMat);
  mpMesh.castShadow = true; mpMesh.receiveShadow = true;
  scene.add(mpMesh);

  /* 树枝（含雪层几何） */
  branchMat = new THREE.MeshStandardMaterial({color:0x6b4a33, vertexColors:true, roughness:0.92});
  var brGeo = mergeGeoms(branchParts, true);
  var brMesh = new THREE.Mesh(brGeo, branchMat);
  brMesh.castShadow = true; brMesh.receiveShadow = true;
  scene.add(brMesh);

  /* 积雪外壳：叶 + 枝 */
  var shellGeo = mergeGeoms(
    cedarFoliage.map(function(it){return {geo:it.geo, matrix:it.matrix};})
      .concat(branchParts.map(function(it){return {geo:it.geo, matrix:it.matrix};})), false);
  snowShellMat = new THREE.ShaderMaterial({
    uniforms:{ uColor:{value:new THREE.Color(0xeef5fd)}, uOpacity:{value:0}, uOffset:{value:0.10} },
    vertexShader:SNOW_VS, fragmentShader:SNOW_FS,
    transparent:true, depthWrite:false, side:THREE.DoubleSide,
    polygonOffset:true, polygonOffsetFactor:-3, polygonOffsetUnits:-3
  });
  snowShellMesh = new THREE.Mesh(shellGeo, snowShellMat);
  snowShellMesh.renderOrder = 2;
  scene.add(snowShellMesh);

  cedarFoliage=[]; cedarTrunks=[]; branchParts=[]; cherryCanopy=[]; mapleCanopy=[];
}

/* ---------- 飞鸟 ---------- */
var birdMat, birdGeoBody, birdGeoWing, birds=[];

function buildBirdGeometry(){
  var body=new THREE.SphereGeometry(0.13,9,7); body.scale(1,0.88,1.65);
  var head=new THREE.SphereGeometry(0.083,8,6); head.translate(0,0.075,0.17);
  var beak=new THREE.ConeGeometry(0.028,0.09,5); beak.rotateX(Math.PI/2); beak.translate(0,0.062,0.255);
  var tail=new THREE.ConeGeometry(0.062,0.20,4); tail.rotateX(-Math.PI/2); tail.translate(0,0.015,-0.25);
  birdGeoBody = mergeGeoms([
    {geo:body,matrix:M(0,0,0)},{geo:head,matrix:M(0,0,0)},
    {geo:beak,matrix:M(0,0,0)},{geo:tail,matrix:M(0,0,0)}
  ], false);
  var w=new THREE.BufferGeometry();
  var verts=new Float32Array([0,0,0.05,  0.40,0,0.02,  0.46,0,-0.20,  0.05,0,-0.13]);
  var idxs=[0,1,2, 0,2,3];
  w.setAttribute('position', new THREE.BufferAttribute(verts,3));
  w.setIndex(idxs);
  w.computeVertexNormals();
  birdGeoWing = w;
}

function buildBirds(){
  birdMat = new THREE.MeshStandardMaterial({color:0x3a2f28, roughness:0.85, side:THREE.DoubleSide});
  buildBirdGeometry();
  /* 以钟楼为原点，按距离远近挑选栖枝雪松：近处到远处均匀铺开 */
  var cand=cedarData.filter(function(t){
    var d=Math.hypot(t.x-BELL_POS.x, t.z-BELL_POS.z);
    return d>7.5 && d<52;
  }).sort(function(a,b){
    return Math.hypot(a.x-BELL_POS.x,a.z-BELL_POS.z)-Math.hypot(b.x-BELL_POS.x,b.z-BELL_POS.z);
  });
  var chosen=[];
  var stride=Math.max(1, Math.floor(cand.length/16));
  for(var i=0;i<cand.length && chosen.length<16;i+=stride){
    var t=cand[i], ok=true;
    for(var k=0;k<chosen.length;k++){
      if(Math.hypot(chosen[k].x-t.x, chosen[k].z-t.z)<4.0){ ok=false; break; }
    }
    if(!ok) continue;
    chosen.push(t);
  }
  for(var b=0;b<chosen.length;b++){
    var tree=chosen[b];
    var per=randInt(1,2);
    for(var p=0;p<per;p++){
      var g=new THREE.Group();
      var body=new THREE.Mesh(birdGeoBody, birdMat);
      body.castShadow=false;
      g.add(body);
      var wl=new THREE.Mesh(birdGeoWing, birdMat);
      wl.position.set(-0.05,0.03,0);
      g.add(wl);
      var wr=new THREE.Mesh(birdGeoWing, birdMat);
      wr.position.set(0.05,0.03,0);
      wr.scale.x=-1;
      g.add(wr);
      var px=tree.x+rand(-0.9,0.9), pz=tree.z+rand(-0.9,0.9), py=tree.y+tree.h*rand(0.68,0.86);
      g.position.set(px,py,pz);
      g.scale.setScalar(rand(0.85,1.15));
      scene.add(g);
      birds.push({
        group:g, wl:wl, wr:wr,
        base:new THREE.Vector3(px,py,pz),
        state:0, t:0, face:rand(0,TAU),
        ang0:rand(0,TAU), spin:rand(0.9,1.9)*(rnd()<0.5?-1:1),
        r0:rand(0.4,1.4), rise:rand(1.6,2.8),
        dir:rand(0,TAU), speed:rand(5,8),
        flapPhase:rand(0,TAU), launchAt:0, alive:true
      });
    }
  }
  /* 远处背景鸟群 */
  var farGeo=new THREE.BufferGeometry();
  var fp=[], fi=[];
  for(var k2=0;k2<26;k2++){
    var fx=Math.cos(k2*0.9)*rand(60,120), fy=rand(26,46), fz=Math.sin(k2*0.9)*rand(60,120);
    fp.push(fx,fy,fz); fi.push(k2);
  }
  farGeo.setAttribute('position', new THREE.Float32BufferAttribute(fp,3));
  farPts = new THREE.Points(farGeo, new THREE.PointsMaterial({color:0x5a5158, size:0.5, sizeAttenuation:true, transparent:true, opacity:0.75}));
  scene.add(farPts);
}
var farPts;

function updateBirds(dt){
  var t=state.time;
  for(var i=0;i<birds.length;i++){
    var b=birds[i];
    if(!b.alive) continue;
    if(b.state===0){
      b.group.position.copy(b.base);
      b.group.rotation.set(0,b.face,0);
      b.group.rotation.z = Math.sin(t*1.6+b.flapPhase)*0.05;
      b.wl.rotation.z = Math.sin(t*2.2+b.flapPhase)*0.12;
      b.wr.rotation.z = -b.wl.rotation.z;
      continue;
    }
    b.t += dt;
    var tt=b.t;
    var flapFreq, flapAmp;
    var pos=b.group.position;
    var prevX=pos.x, prevZ=pos.z;
    if(tt<0.75){
      /* 惊起：垂直窜起 */
      var k=tt/0.75;
      pos.x = b.base.x + Math.sin(tt*9+b.ang0)*0.5*k;
      pos.z = b.base.z + Math.cos(tt*9+b.ang0)*0.5*k;
      pos.y = b.base.y + k*3.4;
      flapFreq=19; flapAmp=1.0;
    } else if(tt<2.9){
      /* 盘旋上升 */
      var u=tt-0.75;
      var ang=b.ang0 + b.spin*u*1.15;
      var rad=b.r0 + u*1.25;
      pos.x = b.base.x + Math.cos(ang)*rad;
      pos.z = b.base.z + Math.sin(ang)*rad;
      pos.y = b.base.y + 3.4 + u*b.rise - u*u*0.28;
      flapFreq=11; flapAmp=0.75;
    } else {
      /* 远去 */
      var u2=tt-2.9;
      var ang2=b.ang0 + b.spin*1.15*2.15 + b.dir*u2*0.42;
      var rad2=b.r0+2.15*1.25+u2*b.speed*0.55;
      pos.x = b.base.x + Math.cos(ang2)*rad2;
      pos.z = b.base.z + Math.sin(ang2)*rad2;
      pos.y = b.base.y + 3.4 + 2.15*b.rise - 2.15*2.15*0.28 + u2*1.25 - u2*u2*0.06;
      flapFreq=6.5; flapAmp=0.42;
      if(pos.y < b.base.y+1) pos.y = b.base.y+1+u2*0.8;
    }
    /* 朝向与侧倾 */
    var dx=pos.x-prevX, dz=pos.z-prevZ;
    if(Math.abs(dx)>1e-5 || Math.abs(dz)>1e-5){
      var yaw=Math.atan2(dx,dz);
      var d=Math.atan2(Math.sin(yaw-b.group.rotation.y), Math.cos(yaw-b.group.rotation.y));
      b.group.rotation.y += d*Math.min(1, dt*9);
    }
    b.group.rotation.z = -b.spin*0.45;
    b.group.rotation.x = -0.12;
    /* 振翅 */
    b.flapPhase += dt*flapFreq;
    var fl = Math.sin(b.flapPhase)*flapAmp;
    b.wl.rotation.z = fl*0.95;
    b.wr.rotation.z = -fl*0.95;
    b.wl.rotation.y = fl*0.22;
    b.wr.rotation.y = -fl*0.22;
    /* 远去后重生 */
    if(Math.hypot(pos.x-b.base.x, pos.z-b.base.z) > 62 || tt>15){
      b.state=0; b.t=0; b.group.position.copy(b.base); b.group.rotation.set(0,b.face,0);
    }
  }
  /* 远景鸟群盘旋 */
  if(farPts){
    var p=farPts.geometry.attributes.position;
    for(var k=0;k<p.count;k++){
      var bx=p.getX(k), by=p.getY(k), bz=p.getZ(k);
      var ang=state.time*0.05 + k*0.24;
      var rr=Math.hypot(bx,bz);
      p.setX(k, bx + Math.sin(ang)*2.2);
      p.setZ(k, bz + Math.cos(ang)*2.2);
      p.setY(k, by + Math.sin(state.time*0.5+k)*1.4);
    }
    p.needsUpdate=true;
  }
}

/* ---------- 粒子（雪 / 花瓣 / 枫叶） ---------- */
var particleSystems={}, PBOX=62, PHTOP=42;

var PART_VS = [
  'uniform float uTime; uniform float uSize; uniform float uFall; uniform float uSway;',
  'uniform vec3 uWind; uniform float uBox; uniform float uHTop; uniform float uOpacity; uniform float uPx;',
  'attribute vec3 aOffset; attribute float aSeed; attribute float aScale;',
  'varying float vA; varying float vSeed;',
  'void main(){',
  '  float sp = 0.55 + 0.9*aSeed;',
  '  float y = aOffset.y - mod(uTime*uFall*sp, uHTop);',
  '  float x = aOffset.x + sin(uTime*(0.45+0.5*aSeed) + aSeed*41.0)*uSway + uWind.x*uTime*0.30;',
  '  float z = aOffset.z + cos(uTime*(0.38+0.4*aSeed) + aSeed*23.0)*uSway + uWind.z*uTime*0.30;',
  '  x = mod(x + uBox, uBox*2.0) - uBox;',
  '  z = mod(z + uBox, uBox*2.0) - uBox;',
  '  vec3 p = vec3(x, y, z);',
  '  vec4 mv = modelViewMatrix*vec4(p,1.0);',
  '  gl_Position = projectionMatrix*mv;',
  '  gl_PointSize = clamp(uSize*aScale*uPx/max(-mv.z,0.1), 1.0, 64.0);',
  '  float fade = smoothstep(uBox, uBox*0.68, abs(x)) * smoothstep(uBox, uBox*0.68, abs(z));',
  '  vA = fade*uOpacity;',
  '  vSeed = aSeed;',
  '}'
].join('\n');

var PART_FS = [
  'uniform sampler2D uMap; uniform float uSpin; uniform vec3 uColor; uniform float uTime;',
  'varying float vA; varying float vSeed;',
  'void main(){',
  '  float ang = uTime*(0.5+2.4*vSeed)*uSpin + vSeed*6.2831;',
  '  float c=cos(ang), s=sin(ang);',
  '  vec2 uv = gl_PointCoord-0.5;',
  '  vec2 r = vec2(uv.x*c-uv.y*s, uv.x*s+uv.y*c)+0.5;',
  '  vec4 tx = texture2D(uMap, r);',
  '  float a = tx.a*vA;',
  '  if(a<0.02) discard;',
  '  gl_FragColor = vec4(tx.rgb*uColor, a);',
  '  #include <'+TONO_CHUNK+'>',
  '  #include <'+CS_CHUNK+'>',
  '}'
].join('\n');

function makeParticles(count, tex, cfg){
  var geo=new THREE.BufferGeometry();
  var pos=new Float32Array(count*3), seeds=new Float32Array(count), scl=new Float32Array(count);
  for(var i=0;i<count;i++){
    var a=rnd()*TAU, r=Math.sqrt(rnd())*PBOX;
    pos[i*3]=Math.cos(a)*r;
    pos[i*3+1]=rnd()*PHTOP;
    pos[i*3+2]=Math.sin(a)*r;
    seeds[i]=rnd();
    scl[i]=0.55+rnd()*0.85;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
  geo.setAttribute('aOffset', new THREE.BufferAttribute(pos.slice(),3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds,1));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scl,1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,PHTOP*0.5,0), PBOX*1.6);
  var mat=new THREE.ShaderMaterial({
    uniforms:{
      uTime:{value:0}, uSize:{value:cfg.size}, uFall:{value:cfg.fall}, uSway:{value:cfg.sway},
      uWind:{value:new THREE.Vector3(0,0,0)}, uBox:{value:PBOX}, uHTop:{value:PHTOP},
      uOpacity:{value:0}, uMap:{value:tex}, uSpin:{value:cfg.spin}, uColor:{value:new THREE.Color(cfg.color)},
      uPx:{value:900}
    },
    vertexShader:PART_VS, fragmentShader:PART_FS,
    transparent:true, depthWrite:false, depthTest:true
  });
  var pts=new THREE.Points(geo,mat);
  pts.frustumCulled=false;
  scene.add(pts);
  return {points:pts, mat:mat, cfg:cfg};
}

/* 点精灵按真实世界尺寸换算成像素 */
function updateParticleScale(){
  var h=renderer.domElement.height||window.innerHeight;
  var px=h/(2*Math.tan(camera.fov*Math.PI/360));
  for(var k in particleSystems) particleSystems[k].mat.uniforms.uPx.value=px;
}

function initParticles(){
  particleSystems.snow = makeParticles(1500, TEX.flake, {size:0.085, fall:2.4, sway:1.6, spin:0.0, color:0xffffff});
  particleSystems.petal = makeParticles(900, TEX.petal, {size:0.135, fall:1.5, sway:2.6, spin:1.0, color:0xffd7e6});
  particleSystems.leaf  = makeParticles(760, TEX.leaf,  {size:0.165, fall:2.0, sway:3.2, spin:1.4, color:0xffd9b0});
  updateParticleScale();
}

/* ---------- 钟声 ---------- */
var actx=null, masterGain=null, revNode=null, revGain=null;
function ensureAudio(){
  try{
    if(!actx){
      var AC=window.AudioContext||window.webkitAudioContext;
      if(!AC) return null;
      actx=new AC();
      masterGain=actx.createGain(); masterGain.gain.value=0.9; masterGain.connect(actx.destination);
      revNode=actx.createConvolver(); revNode.buffer=makeIR(actx,3.4,2.8);
      revGain=actx.createGain(); revGain.gain.value=0.52;
      revNode.connect(revGain); revGain.connect(masterGain);
    }
    if(actx.state==='suspended') actx.resume();
    return actx;
  }catch(e){ return null; }
}
function makeIR(ctx,dur,decay){
  var len=Math.floor(ctx.sampleRate*dur);
  var buf=ctx.createBuffer(2,len,ctx.sampleRate);
  for(var ch=0;ch<2;ch++){
    var d=buf.getChannelData(ch);
    for(var i=0;i<len;i++){
      var t=i/len;
      d[i]=(Math.random()*2-1)*Math.pow(1-t,decay)*0.42;
    }
  }
  return buf;
}
function noiseBuffer(ctx,dur){
  var len=Math.floor(ctx.sampleRate*dur);
  var buf=ctx.createBuffer(1,len,ctx.sampleRate);
  var d=buf.getChannelData(0);
  for(var i=0;i<len;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/len,2.2);
  return buf;
}

/* 敲钟：起音 + 谐波 + 由近及远的回声 */
function ringBell(){
  var ctx=ensureAudio();
  if(!ctx) return;
  var now=ctx.currentTime+0.02;
  var f0=142;

  function chain(node, wetAmt){
    node.connect(masterGain);
    if(revNode){
      var w=ctx.createGain(); w.gain.value=wetAmt===undefined?0.55:wetAmt;
      node.connect(w); w.connect(revNode);
    }
  }
  /* 撞击瞬态 */
  var nb=noiseBuffer(ctx,0.18);
  var src=ctx.createBufferSource(); src.buffer=nb;
  var bp=ctx.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=2600; bp.Q.value=0.9;
  var hp=ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=400;
  var ng=ctx.createGain();
  ng.gain.setValueAtTime(0.0001,now);
  ng.gain.exponentialRampToValueAtTime(0.42,now+0.004);
  ng.gain.exponentialRampToValueAtTime(0.0004,now+0.30);
  src.connect(bp); bp.connect(hp); hp.connect(ng); chain(ng,0.7);
  src.start(now); src.stop(now+0.4);

  /* 钟体谐波 */
  var parts=[[1.0,1.0,5.6],[2.0,0.52,4.4],[2.42,0.34,3.6],[3.01,0.26,2.9],[4.12,0.17,2.2],[5.33,0.12,1.6],[6.8,0.07,1.1]];
  for(var i=0;i<parts.length;i++){
    var o=ctx.createOscillator();
    o.type='sine';
    o.frequency.setValueAtTime(f0*parts[i][0]*(1+0.0016),now);
    o.frequency.exponentialRampToValueAtTime(f0*parts[i][0]*0.997,now+parts[i][2]);
    var g=ctx.createGain();
    var amp=0.19*parts[i][1];
    g.gain.setValueAtTime(0.0001,now);
    g.gain.exponentialRampToValueAtTime(amp,now+0.008);
    g.gain.exponentialRampToValueAtTime(0.0004,now+parts[i][2]);
    o.connect(g); chain(g,0.6);
    o.start(now); o.stop(now+parts[i][2]+0.2);
  }
  /* 由近及远的回声：延迟递增、幅度递减、音色变闷、声像外移 */
  var echo=[[0.42,0.46],[0.86,0.34],[1.46,0.24],[2.24,0.16],[3.25,0.10],[4.5,0.06]];
  for(var e=0;e<echo.length;e++){
    var d=echo[e][0], amp=echo[e][1];
    var t=now+d;
    var osc=ctx.createOscillator(); osc.type='sine'; osc.frequency.value=f0*(1-e*0.004);
    var lp=ctx.createBiquadFilter(); lp.type='lowpass';
    lp.frequency.setValueAtTime(4200*Math.pow(0.70,e),t);
    lp.Q.value=0.4;
    var pan=null;
    if(ctx.createStereoPanner){
      pan=ctx.createStereoPanner();
      pan.pan.setValueAtTime((e%2?1:-1)*(0.18+e*0.13),t);
    }
    var eg=ctx.createGain();
    eg.gain.setValueAtTime(0.0001,t);
    eg.gain.exponentialRampToValueAtTime(amp*0.55,t+0.02);
    eg.gain.exponentialRampToValueAtTime(0.0003,t+2.6-e*0.2);
    osc.connect(lp);
    if(pan){ lp.connect(eg); eg.connect(pan); chain(pan,0.85); }
    else { lp.connect(eg); chain(eg,0.85); }
    osc.start(t); osc.stop(t+2.9);
    /* 回声中的余振 */
    var o2=ctx.createOscillator(); o2.type='sine'; o2.frequency.value=f0*2.0;
    var g2=ctx.createGain();
    g2.gain.setValueAtTime(0.0001,t);
    g2.gain.exponentialRampToValueAtTime(amp*0.22,t+0.03);
    g2.gain.exponentialRampToValueAtTime(0.0003,t+1.7);
    o2.connect(g2); chain(g2,0.7);
    o2.start(t); o2.stop(t+1.9);
  }
}

/* ---------- 敲钟动作与惊鸟 ---------- */
function strikeBell(){
  state.bellTime = 0;
  state.shake = 0.055;
  ringBell();
  /* 依次惊起：近处先起，远处随后 */
  var sorted=birds.slice().sort(function(a,b){
    var da=Math.hypot(a.base.x-BELL_POS.x, a.base.z-BELL_POS.z);
    var db=Math.hypot(b.base.x-BELL_POS.x, b.base.z-BELL_POS.z);
    return da-db;
  });
  for(var i=0;i<sorted.length;i++){
    var b=sorted[i];
    var d=Math.hypot(b.base.x-BELL_POS.x, b.base.z-BELL_POS.z);
    b.launchAt = 0.30 + i*0.20 + d*0.010;
    b.state=0; b.t=0;
  }
  setBellLabel('钟声回荡 · 雪松惊鸟', true);
  window.setTimeout(function(){ setBellLabel('点击铜钟', false); }, 5200);
}
function setBellLabel(txt,pulse){
  dom.bellLabel.textContent=txt;
  if(dom.rowBell) dom.rowBell.classList.toggle('pulse', !!pulse);
}

function updateBell(dt){
  if(state.bellTime>6) return;
  state.bellTime += dt;
  var t=state.bellTime;
  /* 钟体摆动 */
  if(bellPivot){
    var amp=0.20*Math.exp(-t/1.7);
    bellPivot.rotation.z = Math.sin(t*TAU*1.35)*amp;
    bellPivot.rotation.x = Math.sin(t*TAU*1.35+0.6)*amp*0.35;
  }
  if(strikerPivot){
    var sa=0.26*Math.exp(-t/0.9);
    strikerPivot.rotation.z = -Math.sin(t*TAU*1.9)*sa;
  }
  if(state.shake>0) state.shake = Math.max(0, state.shake - dt*0.05);
  /* 鸟的起飞时刻 */
  for(var i=0;i<birds.length;i++){
    if(birds[i].state===0 && t > birds[i].launchAt && birds[i].launchAt>0){
      birds[i].state=1; birds[i].t=0;
    }
  }
}

/* ---------- 四季 ---------- */
function hexArr(h){ var c=new THREE.Color(); c.setHex(h, THREE.SRGBColorSpace); return [c.r,c.g,c.b]; }

var LOOKS={
  winter:{
    skyTop:hexArr(0x4f74a0), skyHorizon:hexArr(0xe2ecf6), fog:hexArr(0xccdae8), fogDensity:0.0046,
    sun:hexArr(0xfff2e2), sunI:2.30, sunDir:[0.52,0.50,0.44],
    hemiSky:hexArr(0xd8e8f8), hemiGround:hexArr(0x9aa8b4), hemiI:1.30, amb:0.34,
    groundTint:[0.82,0.88,0.97], snow:1.0,
    cedarTint:[0.88,0.96,0.90], cherryCol:hexArr(0xf2a3c0), mapleCol:hexArr(0xc98a72),
    canopyAlpha:0.0, branchSnow:1.0,
    weights:{winter:1, spring:0, autumn:0}
  },
  spring:{
    skyTop:hexArr(0x6c9ed6), skyHorizon:hexArr(0xf6ecec), fog:hexArr(0xe8e6e4), fogDensity:0.0036,
    sun:hexArr(0xfff6e6), sunI:2.95, sunDir:[0.36,0.74,0.48],
    hemiSky:hexArr(0xe2f0ff), hemiGround:hexArr(0x93a077), hemiI:1.18, amb:0.36,
    groundTint:[0.84,1.00,0.76], snow:0.0,
    cedarTint:[0.92,1.06,0.90], cherryCol:hexArr(0xf489b4), mapleCol:hexArr(0x8fbe6a),
    canopyAlpha:1.0, branchSnow:0.0,
    weights:{winter:0, spring:1, autumn:0}
  },
  autumn:{
    skyTop:hexArr(0x6a86b0), skyHorizon:hexArr(0xf7e5ca), fog:hexArr(0xe6d6bd), fogDensity:0.0040,
    sun:hexArr(0xffd9a4), sunI:2.75, sunDir:[0.62,0.40,0.32],
    hemiSky:hexArr(0xf3ddc0), hemiGround:hexArr(0x8d6c42), hemiI:1.08, amb:0.34,
    groundTint:[1.00,0.85,0.58], snow:0.0,
    cedarTint:[0.96,0.92,0.80], cherryCol:hexArr(0xe2582f), mapleCol:hexArr(0xd8341c),
    canopyAlpha:1.0, branchSnow:0.0,
    weights:{winter:0, spring:0, autumn:1}
  }
};
function lerpLook(a,b,t){
  var o={};
  for(var k in a){
    if(k==='weights'){ o.weights={}; for(var w in a.weights) o.weights[w]=lerp(a.weights[w],b.weights[w],t); }
    else if(Array.isArray(a[k])){ o[k]=a[k].map(function(v,i){ return lerp(v,b[k][i],t); }); }
    else o[k]=lerp(a[k],b[k],t);
  }
  return o;
}
function applyLook(L){
  skyMat.uniforms.uTop.value.setRGB(L.skyTop[0],L.skyTop[1],L.skyTop[2]);
  skyMat.uniforms.uHorizon.value.setRGB(L.skyHorizon[0],L.skyHorizon[1],L.skyHorizon[2]);
  skyMat.uniforms.uSun.value.setRGB(L.sun[0],L.sun[1],L.sun[2]);
  skyMat.uniforms.uSunDir.value.set(L.sunDir[0],L.sunDir[1],L.sunDir[2]).normalize();
  scene.fog.color.setRGB(L.fog[0],L.fog[1],L.fog[2]);
  scene.fog.density = L.fogDensity;
  sunLight.color.setRGB(L.sun[0],L.sun[1],L.sun[2]);
  sunLight.intensity = L.sunI;
  sunLight.position.set(L.sunDir[0]*70, L.sunDir[1]*70, L.sunDir[2]*70+8);
  hemiLight.color.setRGB(L.hemiSky[0],L.hemiSky[1],L.hemiSky[2]);
  hemiLight.groundColor.setRGB(L.hemiGround[0],L.hemiGround[1],L.hemiGround[2]);
  hemiLight.intensity = L.hemiI;
  ambLight.intensity = L.amb;
  groundUniforms.uTint.value.setRGB(L.groundTint[0],L.groundTint[1],L.groundTint[2]);
  groundUniforms.uSnow.value = L.snow;
  if(cedarMat) cedarMat.color.setRGB(L.cedarTint[0],L.cedarTint[1],L.cedarTint[2]);
  if(cherryMat){
    cherryMat.color.setRGB(L.cherryCol[0],L.cherryCol[1],L.cherryCol[2]);
    cherryMat.opacity=L.canopyAlpha; cherryMat.depthWrite = L.canopyAlpha>0.92;
  }
  if(mapleMat){
    mapleMat.color.setRGB(L.mapleCol[0],L.mapleCol[1],L.mapleCol[2]);
    mapleMat.opacity=L.canopyAlpha; mapleMat.depthWrite = L.canopyAlpha>0.92;
  }
  if(snowShellMat) snowShellMat.uniforms.uOpacity.value = L.branchSnow;
  if(roofSnowMesh) roofSnowMesh.visible = L.snow > 0.02;
  if(roofSnowMat) roofSnowMat.userData.cover.value = L.snow;
  var ps=particleSystems;
  if(ps.snow) ps.snow.mat.uniforms.uOpacity.value = L.weights.winter;
  if(ps.petal) ps.petal.mat.uniforms.uOpacity.value = L.weights.spring;
  if(ps.leaf) ps.leaf.mat.uniforms.uOpacity.value = L.weights.autumn;
}

function setSeason(name, instant){
  if(!LOOKS[name]) return;
  state.season=name;
  var target=LOOKS[name];
  if(instant || !state.look){
    state.lookFrom=target; state.lookTo=target; state.transT=1; state.look=target;
    applyLook(state.look);
  } else {
    state.lookFrom = state.look; state.lookTo = target; state.transT=0;
  }
  var btns=dom.seasons.querySelectorAll('button');
  for(var i=0;i<btns.length;i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-season')===name);
  var names={winter:'雪景', spring:'樱花', autumn:'秋日红枫'};
  dom.seasonLabel.textContent='当前：'+names[name];
}

function updateTransition(dt){
  if(state.transT>=1){ return; }
  state.transT = Math.min(1, state.transT + dt/state.transDur);
  var e=easeOut(state.transT);
  state.look = lerpLook(state.lookFrom, state.lookTo, e);
  applyLook(state.look);
  if(state.transT>=1) state.look = state.lookTo;
}

/* ---------- 交互 ---------- */
var raycaster=new THREE.Raycaster();
var ndc=new THREE.Vector2();
var bellHover=false;

function hitBell(cx,cy){
  ndc.x=(cx/window.innerWidth)*2-1;
  ndc.y=-(cy/window.innerHeight)*2+1;
  raycaster.setFromCamera(ndc, camera);
  var hits=raycaster.intersectObjects([bellHit, bellMesh], false);
  return hits.length>0;
}
function updateHover(cx,cy){
  var h=hitBell(cx,cy);
  if(h!==bellHover){
    bellHover=h;
    dom.canvas.classList.toggle('bell-hover', h);
    dom.tip.classList.toggle('show', h);
  }
  if(h){
    dom.tip.style.left=cx+'px';
    dom.tip.style.top=cy+'px';
  }
}

function initInteraction(){
  var btns=dom.seasons.querySelectorAll('button');
  for(var i=0;i<btns.length;i++){
    btns[i].addEventListener('click', function(e){
      setSeason(e.currentTarget.getAttribute('data-season'), false);
    });
  }
  var downX=0, downY=0;
  dom.canvas.addEventListener('pointerdown', function(e){ downX=e.clientX; downY=e.clientY; });
  dom.canvas.addEventListener('pointerup', function(e){
    var moved=Math.hypot(e.clientX-downX, e.clientY-downY);
    if(moved<6 && hitBell(e.clientX,e.clientY)) strikeBell();
  });
  dom.canvas.addEventListener('pointerleave', function(){
    bellHover=false; dom.canvas.classList.remove('bell-hover'); dom.tip.classList.remove('show');
  });
  window.addEventListener('keydown', function(e){
    if(e.key==='1') setSeason('winter',false);
    else if(e.key==='2') setSeason('spring',false);
    else if(e.key==='3') setSeason('autumn',false);
    else if(e.key===' '||e.key==='Enter'){ e.preventDefault(); strikeBell(); }
    else if(e.key==='r'||e.key==='R'){
      ctrl.azGoal=0.62; ctrl.polGoal=1.38; ctrl.distGoal=48; ctrl.targetGoal.set(0,5.4,2.5);
    }
  });
}

/* ---------- 主循环 ---------- */
function animate(){
  requestAnimationFrame(animate);
  try{
    var dt=Math.min(clock.getDelta(), 0.05);
    state.time += dt;

    updateTransition(dt);
    updateCamera(dt);
    updateBell(dt);
    updateBirds(dt);

    var wind=Math.sin(state.time*0.21)*0.6 + state.gust;
    var t=state.time;
    var ps=particleSystems;
    if(ps.snow){ ps.snow.mat.uniforms.uTime.value=t; ps.snow.mat.uniforms.uWind.value.set(wind*0.7,0,wind*0.4); }
    if(ps.petal){ ps.petal.mat.uniforms.uTime.value=t; ps.petal.mat.uniforms.uWind.value.set(wind*1.4,0,wind*0.9); }
    if(ps.leaf){ ps.leaf.mat.uniforms.uTime.value=t; ps.leaf.mat.uniforms.uWind.value.set(wind*2.1,0,wind*1.5); }
    state.gust=Math.max(0, state.gust-dt*0.06);

    renderer.render(scene, camera);
  }catch(e){
    if(!state.loopError){ state.loopError=true; console.error('[loop]', e); }
  }

  if(!state.ready){
    state.ready=true;
    dom.loading.classList.add('hidden');
    window.setTimeout(function(){ dom.loading.style.display='none'; }, 900);
  }
}
state.gust=0;

/* ---------- 启动 ---------- */
function init(){
  initRenderer();
  initScene();
  buildTextures();
  initSky();
  initTerrain();
  initDistantMountains();
  buildForest();
  finalizeTrees();
  buildTemple();
  initParticles();
  buildBirds();
  initControls();
  initInteraction();
  onResize();
  setSeason('winter', true);
  state.look=LOOKS.winter;
  applyLook(state.look);
  window.__MT={THREE:THREE, scene:scene, camera:camera, renderer:renderer, state:state, ctrl:ctrl,
    get sky(){return skyMesh;}, get ground(){return ground;}, get sun(){return sunLight;},
    get temple(){return templeGroup;}, get trees(){return cedarData;}, get birds(){return birds;},
    get audio(){return actx;}, strike:strikeBell};
  animate();
}
try{ init(); }
catch(err){ console.error(err); fatal(err); }
