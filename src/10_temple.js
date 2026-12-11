/* =========================================================================
   10 · 寺庙：台基 / 立柱 / 斗拱 / 起翘屋面 / 正脊垂脊 / 钟楼 / 庭院陈设
   ========================================================================= */

/* ---------- 材质桶 ---------- */
var B = { stone:[], wood:[], dark:[], tile:[], gold:[], plaster:[], red:[], bronze:[] };
function push(bucket, geo, matrix, color){ B[bucket].push({geo:geo, matrix:matrix, color:color}); }

/* ---------- 网格方向修正（保证朝上/朝外） ---------- */
function orientUp(geo){
  geo.computeVertexNormals();
  var n=geo.attributes.normal, sum=0;
  for(var i=0;i<n.count;i++) sum+=n.getY(i);
  if(sum<0){
    var a=geo.index.array;
    for(var i2=0;i2<a.length;i2+=3){ var t=a[i2+1]; a[i2+1]=a[i2+2]; a[i2+2]=t; }
    geo.index.needsUpdate=true;
    geo.computeVertexNormals();
  }
  return geo;
}

/* ---------- 曲面（由一环环顶点生成的片） ---------- */
function surfaceFromRings(ringList, vArr, uTotal, vTotal){
  var S=ringList.length, MS=ringList[0].length;
  var pos=[], uv=[], idx=[];
  for(var i=0;i<S;i++){
    var ring=ringList[i], rt=ring[MS-1].arc || 1;
    for(var j=0;j<MS;j++){
      var p=ring[j].p;
      pos.push(p.x,p.y,p.z);
      uv.push((ring[j].arc/rt)*uTotal, vArr[i]);
    }
  }
  for(var i=0;i<S-1;i++){
    for(var j=0;j<MS;j++){
      var j2=(j+1)%MS;
      var A=i*MS+j, Bx=i*MS+j2, C=(i+1)*MS+j, D=(i+1)*MS+j2;
      idx.push(A,C,Bx, Bx,C,D);
    }
  }
  var g=new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ---------- 屋面生成（带飞檐起翘） ---------- */
var CORNER_ANG=[Math.PI/4, 3*Math.PI/4, 5*Math.PI/4, 7*Math.PI/4];

function roofRings(o, yShift, scaleXZ, offFn){
  var S=o.rings||17, MS=o.seg||72;
  var list=[], vArr=[], hipPts=[[],[],[],[]];
  for(var i=0;i<=S;i++){
    var s=i/S;
    var ax=(o.rl+(o.a-o.rl)*s)*scaleXZ, az=o.b*Math.pow(s,0.94)*scaleXZ;
    var y=o.eaveY+(o.ridgeY-o.eaveY)*Math.pow(1-s,1.32);
    var pts=[], arc=0, prev=null;
    for(var j=0;j<MS;j++){
      var t=j/MS*TAU;
      var ct=Math.cos(t), st=Math.sin(t), n=7.0;
      var x=ax*Math.sign(ct)*Math.pow(Math.abs(ct),2/n);
      var z=az*Math.sign(st)*Math.pow(Math.abs(st),2/n);
      var best=9;
      for(var k=0;k<4;k++){ var d=Math.abs(t-CORNER_ANG[k]); d=Math.min(d,TAU-d); if(d<best) best=d; }
      var cw=Math.pow(Math.max(0,1-best/0.92),2.8);
      var up=o.upturn*cw*smoothstep(0.28,1.0,s);
      var yv=y+up+(yShift||0);
      if(offFn) yv += offFn(s,j,x,z);
      var p=new THREE.Vector3(x,yv,z);
      if(prev) arc+=p.distanceTo(prev);
      pts.push({p:p, arc:arc});
      prev=p;
      for(var k2=0;k2<4;k2++){
        var dd=Math.abs(t-CORNER_ANG[k2]); dd=Math.min(dd,TAU-dd);
        if(dd<0.035) hipPts[k2].push(p.clone());
      }
    }
    list.push(pts);
    vArr.push(s);
  }
  return {list:list, vArr:vArr, hipPts:hipPts, S:S, MS:MS};
}

function buildRoof(o){
  var tilePeriod = 0.42;
  var R = roofRings(o, 0, 1.0, null);
  var slopeLen = (o.ridgeY-o.eaveY)*1.9;
  var uTotal = 0, ring0=R.list[R.S];
  var outer=R.list[R.S];
  uTotal = outer[outer.length-1].arc;

  var vArr=[];
  for(var i=0;i<=R.S;i++) vArr.push((i/R.S)*slopeLen);

  var top = surfaceFromRings(R.list, vArr, uTotal, slopeLen);
  orientUp(top);

  // 底面（略内收、略下垂）
  var R2 = roofRings(o, -o.thick, 0.972, null);
  var under = surfaceFromRings(R2.list, vArr, uTotal, slopeLen);
  orientUp(under);

  // 檐口侧板
  var band = (function(){
    var pos=[],uv=[],idx=[];
    var MS=R.MS;
    var topRing=R.list[R.S], botRing=R2.list[R2.S];
    for(var j=0;j<MS;j++){
      var a=topRing[j].p, b=botRing[j].p;
      pos.push(a.x,a.y,a.z, b.x,b.y,b.z);
      uv.push(j/MS*uTotal, 0, j/MS*uTotal, o.thick);
    }
    for(var j=0;j<MS;j++){
      var j2=(j+1)%MS;
      idx.push(j*2, j2*2, j*2+1, j*2+1, j2*2, j2*2+1);
    }
    var g=new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  })();

  // 积雪层：沿坡面加厚，边缘更厚
  var snowR = roofRings(o, 0.055, 1.0, function(s,j,x,z){
    var base = 0.055 + 0.14*smoothstep(0.45,1.0,s);
    var n = (hash2(j*1.31+3.7, s*17.3)-0.5)*0.05;
    return base+n;
  });
  var snowV=[];
  for(var i=0;i<=snowR.S;i++) snowV.push((i/snowR.S)*slopeLen);
  var snow = surfaceFromRings(snowR.list, snowV, uTotal, slopeLen);
  orientUp(snow);

  return { top:top, under:under, band:band, snow:snow, hipPts:R.hipPts, outer:R.list[R.S], uTotal:uTotal };
}

/* ---------- 斗拱 ---------- */
function dougong(x,y,z, dirZ){
  // dirZ=1 朝 +z 方向出挑
  var d = dirZ;
  var g=[];
  g.push({geo:new THREE.BoxGeometry(0.52,0.30,0.52), matrix:M(x,y+0.15,z)});           // 栌斗
  g.push({geo:new THREE.BoxGeometry(1.75,0.16,0.20), matrix:M(x,y+0.38,z+d*0.42)}); // 出跳华拱
  g.push({geo:new THREE.BoxGeometry(0.20,0.16,1.35), matrix:M(x,y+0.38,z)});          // 泥道拱
  g.push({geo:new THREE.BoxGeometry(0.30,0.22,0.30), matrix:M(x,y+0.56,z+d*0.82)});  // 散斗
  g.push({geo:new THREE.BoxGeometry(0.30,0.22,0.30), matrix:M(x,y+0.56,z-d*0.42)});
  g.push({geo:new THREE.BoxGeometry(1.55,0.15,0.17), matrix:M(x,y+0.56,z+d*1.05)});  // 第二跳
  g.push({geo:new THREE.BoxGeometry(0.34,0.24,0.34), matrix:M(x,y+0.74,z+d*1.42)});
  g.push({geo:new THREE.BoxGeometry(0.26,0.46,0.26), matrix:M(x,y+0.30,z+d*1.25, -0.30,0,0)}); // 昂
  g.push({geo:new THREE.BoxGeometry(0.22,0.16,1.9), matrix:M(x,y+0.92,z)});           // 替木
  return g;
}

/* ---------- 窗棂 ---------- */
function latticeWindow(x,y,z,w,h,axis){
  var out=[];
  var t=0.07;
  var m;
  if(axis==='x'){
    out.push({geo:new THREE.BoxGeometry(w+0.16,0.16,0.16), matrix:M(x,y+h/2+0.08,z)});
    out.push({geo:new THREE.BoxGeometry(w+0.16,0.16,0.16), matrix:M(x,y-h/2-0.08,z)});
    out.push({geo:new THREE.BoxGeometry(0.16,h,0.16), matrix:M(x-w/2-0.08,y,z)});
    out.push({geo:new THREE.BoxGeometry(0.16,h,0.16), matrix:M(x+w/2+0.08,y,z)});
    var n=Math.max(3,Math.round(w/0.34));
    for(var i=1;i<n;i++) out.push({geo:new THREE.BoxGeometry(t,h-0.1,t), matrix:M(x-w/2+w*i/n,y,z)});
    var m2=Math.max(2,Math.round(h/0.42));
    for(var j=1;j<m2;j++) out.push({geo:new THREE.BoxGeometry(w-0.1,t,t), matrix:M(x,y-h/2+h*j/m2,z)});
  } else {
    out.push({geo:new THREE.BoxGeometry(0.16,0.16,w+0.16), matrix:M(x,y+h/2+0.08,z)});
    out.push({geo:new THREE.BoxGeometry(0.16,0.16,w+0.16), matrix:M(x,y-h/2-0.08,z)});
    out.push({geo:new THREE.BoxGeometry(0.16,h,0.16), matrix:M(x-w/2-0.08,y,z)});
    out.push({geo:new THREE.BoxGeometry(0.16,h,0.16), matrix:M(x+w/2+0.08,y,z)});
    var n3=Math.max(3,Math.round(w/0.34));
    for(var i3=1;i3<n3;i3++) out.push({geo:new THREE.BoxGeometry(t,h-0.1,t), matrix:M(x,y,z-w/2+w*i3/n3)});
    var m3=Math.max(2,Math.round(h/0.42));
    for(var j3=1;j3<m3;j3++) out.push({geo:new THREE.BoxGeometry(w-0.1,t,t), matrix:M(x,y-h/2+h*j3/m3,z)});
  }
  return out;
}

/* ---------- 铃 ---------- */
function bellGeometry(){
  var p=[];
  p.push(new THREE.Vector2(0.02,0.0));
  p.push(new THREE.Vector2(0.46,0.0));
  p.push(new THREE.Vector2(0.545,0.055));
  p.push(new THREE.Vector2(0.545,0.115));
  p.push(new THREE.Vector2(0.485,0.175));
  p.push(new THREE.Vector2(0.468,0.48));
  p.push(new THREE.Vector2(0.448,0.86));
  p.push(new THREE.Vector2(0.395,1.16));
  p.push(new THREE.Vector2(0.30,1.42));
  p.push(new THREE.Vector2(0.20,1.55));
  p.push(new THREE.Vector2(0.155,1.60));
  p.push(new THREE.Vector2(0.155,1.72));
  p.push(new THREE.Vector2(0.09,1.76));
  return new THREE.LatheGeometry(p, 44);
}

/* ---------- 主殿 ---------- */
var templeGroup, roofSnowMeshes=[], bellPivot, bellMesh, strikerPivot, strikerMesh, bellHit;

function buildMainHall(){
  var ph=1.2, pw=10.6, pd=7.2;

  /* 台基 */
  push('stone', new THREE.BoxGeometry(pw*2+0.9, 0.28, pd*2+0.9), M(0, ph-0.14, 0));
  push('stone', new THREE.BoxGeometry(pw*2+0.4, 0.26, pd*2+0.4), M(0, 0.13, 0));
  push('stone', new THREE.BoxGeometry(pw*2, ph-0.42, pd*2), M(0, (ph-0.42)/2+0.26, 0));

  /* 踏跺 */
  for(var i=0;i<4;i++){
    var w=6.6-i*0.36, h=(i+1)*0.24;
    push('stone', new THREE.BoxGeometry(w, h, 0.72), M(0, h/2, pd+0.5+i*0.66));
  }
  /* 垂带 */
  push('stone', new THREE.BoxGeometry(0.5, 1.0, 3.4), M(-3.6, 0.5, pd+1.5, -0.14,0,0));
  push('stone', new THREE.BoxGeometry(0.5, 1.0, 3.4), M( 3.6, 0.5, pd+1.5, -0.14,0,0));

  /* 栏板：望柱 + 栏板 */
  var railY = ph+0.02;
  var edge=[[-pw,-pd],[pw,-pd],[-pw,pd],[pw,pd]];
  for(var e=0;e<4;e++){
    var x0=edge[e][0], z0=edge[e][1];
    var alongX = (e<2);
    var span = alongX ? pw*2 : pd*2;
    var n = Math.round(span/2.2);
    for(var k=0;k<=n;k++){
      var t=k/n;
      var px = alongX ? lerp(x0,-pw,t) : x0;
      var pz = alongX ? z0 : lerp(z0,-pd,t);
      if(alongX && Math.abs(px)<4.2 && z0>0) continue;   // 让出踏跺
      push('stone', new THREE.BoxGeometry(0.26,1.05,0.26), M(px, railY+0.52, pz));
      push('stone', new THREE.BoxGeometry(0.34,0.13,0.34), M(px, railY+1.08, pz));
      if(k<n){
        var mx = alongX ? lerp(x0,-pw,(t+0.5/n)) : x0;
        var mz = alongX ? z0 : lerp(z0,-pd,(t+0.5/n));
        if(alongX && Math.abs(mx)<4.4 && z0>0) continue;
        var lw = alongX ? span/n : 0.14, ld = alongX ? 0.14 : span/n;
        push('stone', new THREE.BoxGeometry(lw-0.2,0.52,ld-0.0), M(mx, railY+0.56, mz));
        push('stone', new THREE.BoxGeometry(lw-0.2,0.12,ld+0.08), M(mx, railY+0.88, mz));
      }
    }
  }

  /* 立柱 */
  var colBase = ph, colTop = 5.28, xs=[-8.4,-5.6,-2.8,0,2.8,5.6,8.4], zs=[-4.6,4.6];
  var colH = colTop-colBase;
  function column(x,z){
    push('stone', new THREE.CylinderGeometry(0.46,0.50,0.22,14), M(x,colBase+0.11,z));
    push('wood',  new THREE.CylinderGeometry(0.27,0.325,colH,14), M(x,colBase+colH/2,z));
    push('dark',  new THREE.BoxGeometry(0.62,0.16,0.62), M(x,colTop-0.06,z));
  }
  var zi;
  for(zi=0;zi<zs.length;zi++) for(var xi=0;xi<xs.length;xi++) column(xs[xi],zs[zi]);
  var szs=[-4.6,-2.3,0,2.3,4.6];
  for(var si=0;si<szs.length;si++){ column(-8.4,szs[si]); column(8.4,szs[si]); }

  /* 额枋 */
  push('wood', new THREE.BoxGeometry(17.4,0.46,0.34), M(0,5.02,-4.6));
  push('wood', new THREE.BoxGeometry(17.4,0.46,0.34), M(0,5.02, 4.6));
  push('wood', new THREE.BoxGeometry(0.34,0.46,9.6), M(-8.4,5.02,0));
  push('wood', new THREE.BoxGeometry(0.34,0.46,9.6), M( 8.4,5.02,0));
  /* 阑额 */
  push('dark', new THREE.BoxGeometry(17.0,0.10,0.44), M(0,4.66,-4.6));
  push('dark', new THREE.BoxGeometry(17.0,0.10,0.44), M(0,4.66, 4.6));

  /* 斗拱 */
  var dg;
  for(zi=0;zi<zs.length;zi++){
    for(xi=0;xi<xs.length;xi++){
      dg = dougong(xs[xi], 5.28, zs[zi]+(zi===1?0.25:-0.25), zi===1?-1:1);
      for(var q=0;q<dg.length;q++) push('dark', dg[q].geo, dg[q].matrix);
    }
  }
  for(si=0;si<szs.length;si++){
    dg = dougong(-8.4-0.25, 5.28, szs[si], 1);
    for(var q2=0;q2<dg.length;q2++) push('dark', dg[q2].geo, dg[q2].matrix);
    dg = dougong( 8.4+0.25, 5.28, szs[si], -1);
    for(var q3=0;q3<dg.length;q3++) push('dark', dg[q3].geo, dg[q3].matrix);
  }

  /* 墙体 */
  push('plaster', new THREE.BoxGeometry(16.6,3.7,0.26), M(0,3.15,-4.72));
  push('plaster', new THREE.BoxGeometry(0.26,3.7,9.0), M(-8.52,3.15,0));
  push('plaster', new THREE.BoxGeometry(0.26,3.7,9.0), M( 8.52,3.15,0));
  /* 前脸：中间板门 + 两侧窗 */
  push('dark', new THREE.BoxGeometry(4.4,3.6,0.16), M(0,3.05,4.62));
  push('gold', new THREE.BoxGeometry(4.6,0.16,0.22), M(0,4.9,4.66));
  var lat = latticeWindow(-5.6,3.1,4.62,2.0,1.9,'x');
  for(var l=0;l<lat.length;l++) push('dark', lat[l].geo, lat[l].matrix);
  var lat2 = latticeWindow(5.6,3.1,4.62,2.0,1.9,'x');
  for(var l2=0;l2<lat2.length;l2++) push('dark', lat2[l2].geo, lat2[l2].matrix);
  /* 板门上的门钉 */
  for(var dn=0;dn<5;dn++) for(var dm=0;dm<4;dm++){
    push('gold', new THREE.SphereGeometry(0.075,8,6), M(-1.65+dn*0.82, 1.5+dm*0.85, 4.72));
  }
  /* 室内地板 */
  push('dark', new THREE.BoxGeometry(16.4,0.12,8.8), M(0,ph+0.02,0));

  /* 上层墙 + 窗 */
  var uy0=8.3, uy1=12.1;
  push('plaster', new THREE.BoxGeometry(13.0,uy1-uy0,0.24), M(0,(uy0+uy1)/2,-4.32));
  push('plaster', new THREE.BoxGeometry(0.24,uy1-uy0,8.7), M(-6.5,(uy0+uy1)/2,0));
  push('plaster', new THREE.BoxGeometry(0.24,uy1-uy0,8.7), M( 6.5,(uy0+uy1)/2,0));
  push('plaster', new THREE.BoxGeometry(13.0,uy1-uy0,0.24), M(0,(uy0+uy1)/2,4.32));
  var wx=[-4.6,-2.3,0,2.3,4.6];
  for(var wi=0;wi<wx.length;wi++){
    var lw1 = latticeWindow(wx[wi],10.2,4.44,1.5,2.0,'x');
    for(var a1=0;a1<lw1.length;a1++) push('dark', lw1[a1].geo, lw1[a1].matrix);
    var lw2 = latticeWindow(wx[wi],10.2,-4.44,1.5,2.0,'x');
    for(var a2=0;a2<lw2.length;a2++) push('dark', lw2[a2].geo, lw2[a2].matrix);
  }
  var wz=[-3.2,-1.1,1.1,3.2];
  for(var wj=0;wj<wz.length;wj++){
    var lw3 = latticeWindow(-6.62,10.2,wz[wj],1.4,2.0,'z');
    for(var a3=0;a3<lw3.length;a3++) push('dark', lw3[a3].geo, lw3[a3].matrix);
    var lw4 = latticeWindow(6.62,10.2,wz[wj],1.4,2.0,'z');
    for(var a4=0;a4<lw4.length;a4++) push('dark', lw4[a4].geo, lw4[a4].matrix);
  }

  /* 屋面：下檐 + 上檐 */
  var lower = buildRoof({a:11.9,b:8.5,rl:9.2,eaveY:5.35,ridgeY:8.9,upturn:1.70,thick:0.36,rings:17,seg:76});
  var upper = buildRoof({a:8.4,b:5.9,rl:6.2,eaveY:9.55,ridgeY:13.9,upturn:1.25,thick:0.32,rings:15,seg:68});

  push('tile', lower.top, M(0,0,0));
  push('tile', lower.under, M(0,0,0));
  push('dark', lower.band, M(0,0,0));
  push('tile', upper.top, M(0,0,0));
  push('tile', upper.under, M(0,0,0));
  push('dark', upper.band, M(0,0,0));
  roofSnowMeshes.push(lower.snow, upper.snow);

  /* 正脊 */
  push('tile', new THREE.BoxGeometry(15.6,0.52,0.46), M(0,9.05,0));
  push('tile', new THREE.BoxGeometry(10.6,0.46,0.42), M(0,14.05,0));
  push('gold', new THREE.BoxGeometry(0.5,1.0,0.5), M(-7.7,9.45,0));
  push('gold', new THREE.BoxGeometry(0.5,1.0,0.5), M( 7.7,9.45,0));
  push('gold', new THREE.BoxGeometry(0.44,0.9,0.44), M(-5.2,14.4,0));
  push('gold', new THREE.BoxGeometry(0.44,0.9,0.44), M( 5.2,14.4,0));
  /* 正脊上的小兽 */
  for(var bo=0;bo<5;bo++){
    push('gold', new THREE.BoxGeometry(0.2,0.26,0.22), M(-6.0+bo*1.1,9.42,0.16));
    push('gold', new THREE.BoxGeometry(0.18,0.24,0.2), M(-4.6+bo*0.9,14.37,0.16));
  }

  /* 垂脊（沿四个角线） */
  for(var roofPair=0;roofPair<2;roofPair++){
    var pts = roofPair===0 ? lower.hipPts : upper.hipPts;
    for(var h=0;h<4;h++){
      var arr = pts[h];
      if(arr.length<4) continue;
      var curve = new THREE.CatmullRomCurve3(arr);
      push('tile', new THREE.TubeGeometry(curve, 26, roofPair===0?0.17:0.14, 6, false), M(0,0,0));
    }
  }

  /* 瓦当（檐口圆瓦） */
  addEaveTiles(lower, 0.56, 0.135);
  addEaveTiles(upper, 0.52, 0.12);

  /* 檐下红灯笼 */
  var lanternX=[-7.4,-4.6,-1.6,1.6,4.6,7.4];
  for(var li=0;li<lanternX.length;li++){
    push('red', new THREE.SphereGeometry(0.30,12,10), M(lanternX[li],4.62,7.9));
    push('gold', new THREE.CylinderGeometry(0.10,0.10,0.08,8), M(lanternX[li],4.93,7.9));
    push('dark', new THREE.CylinderGeometry(0.02,0.02,0.30,6), M(lanternX[li],5.08,7.9));
  }
  /* 幡旗 */
  push('dark', new THREE.CylinderGeometry(0.07,0.09,4.6,8), M(-5.0,2.3,9.6));
  push('dark', new THREE.CylinderGeometry(0.07,0.09,4.6,8), M( 5.0,2.3,9.6));
  push('red', new THREE.BoxGeometry(0.5,2.1,0.04), M(-5.0,3.1,9.6));
  push('red', new THREE.BoxGeometry(0.5,2.1,0.04), M( 5.0,3.1,9.6));
}

function addEaveTiles(roof, spacing, r){
  var ring = roof.outer, MS=ring.length, total=ring[MS-1].arc;
  var n = Math.max(8, Math.round(total/spacing));
  for(var i=0;i<n;i++){
    var idx = Math.floor(i*MS/n);
    var p = ring[idx].p;
    var dir = new THREE.Vector3(p.x,0,p.z).normalize();
    var m = new THREE.Matrix4();
    var q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0), dir);
    m.compose(new THREE.Vector3(p.x, p.y-0.03, p.z), q, new THREE.Vector3(1,1,1));
    push('tile', new THREE.CylinderGeometry(r, r, 0.1, 10), m);
  }
}

/* ---------- 钟楼 ---------- */
var BELL_POS = new THREE.Vector3(6.4, 0, 10.8);

function buildBellPavilion(){
  var bx=BELL_POS.x, bz=BELL_POS.z;
  var postH=3.7, R=1.85;
  var pp=[[-R,-R],[R,-R],[-R,R],[R,R]];
  for(var i=0;i<4;i++){
    push('stone', new THREE.CylinderGeometry(0.36,0.40,0.2,12), M(bx+pp[i][0],0.1,bz+pp[i][1]));
    push('dark',  new THREE.CylinderGeometry(0.20,0.235,postH,12), M(bx+pp[i][0],0.2+postH/2,bz+pp[i][1]));
  }
  /* 额枋 */
  push('dark', new THREE.BoxGeometry(R*2+0.7,0.34,0.28), M(bx,3.72,bz-R));
  push('dark', new THREE.BoxGeometry(R*2+0.7,0.34,0.28), M(bx,3.72,bz+R));
  push('dark', new THREE.BoxGeometry(0.28,0.34,R*2+0.7), M(bx-R,3.72,bz));
  push('dark', new THREE.BoxGeometry(0.28,0.34,R*2+0.7), M(bx+R,3.72,bz));
  /* 斗拱 */
  var dg;
  for(i=0;i<4;i++){
    dg = dougong(bx+pp[i][0], 3.92, bz+pp[i][1], pp[i][1]>0?-1:1);
    for(var q=0;q<dg.length;q++) push('dark', dg[q].geo, dg[q].matrix);
  }
  /* 挂钟梁 */
  push('dark', new THREE.BoxGeometry(0.28,0.3,R*2+0.4), M(bx,3.45,bz));
  /* 小屋顶 */
  var r = buildRoof({a:2.95,b:2.95,rl:1.75,eaveY:4.05,ridgeY:5.55,upturn:0.85,thick:0.24,rings:13,seg:60});
  push('tile', r.top, M(bx,0,bz));
  push('tile', r.under, M(bx,0,bz));
  push('dark', r.band, M(bx,0,bz));
  roofSnowMeshes.push((function(){ var g=r.snow.clone(); g.translate(bx,0,bz); return g; })());
  push('tile', new THREE.BoxGeometry(3.8,0.42,0.38), M(bx,5.6,bz));
  push('gold', new THREE.BoxGeometry(0.36,0.8,0.36), M(bx-1.7,5.95,bz));
  push('gold', new THREE.BoxGeometry(0.36,0.8,0.36), M(bx+1.7,5.95,bz));
  for(var h=0;h<4;h++){
    if(r.hipPts[h].length>4){
      var cv = new THREE.CatmullRomCurve3(r.hipPts[h]);
      push('tile', new THREE.TubeGeometry(cv, 20, 0.12, 5, false), M(bx,0,bz));
    }
  }
  addEaveTilesAt(r, bx, bz, 0.5, 0.1);

  /* 铜钟（可点击、可摆动） */
  bellPivot = new THREE.Group();
  bellPivot.position.set(bx, 3.40, bz);
  templeGroup.add(bellPivot);
  var bg = bellGeometry();
  bellMesh = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({
    color:0x8d6a33, roughness:0.38, metalness:0.92, envMapIntensity:0.9
  }));
  bellMesh.position.y = -1.76;
  bellMesh.castShadow = true;
  bellPivot.add(bellMesh);
  var bandMesh = new THREE.Mesh(new THREE.TorusGeometry(0.50,0.045,8,32),
    new THREE.MeshStandardMaterial({color:0xa07c3c, roughness:0.3, metalness:0.95}));
  bandMesh.rotation.x = Math.PI/2; bandMesh.position.y = -1.60;
  bellPivot.add(bandMesh);
  var crown = new THREE.Mesh(new THREE.TorusGeometry(0.13,0.045,8,18),
    new THREE.MeshStandardMaterial({color:0x8d6a33, roughness:0.35, metalness:0.95}));
  crown.position.y = -0.02;
  bellPivot.add(crown);
  var yoke = new THREE.Mesh(new THREE.BoxGeometry(0.7,0.12,0.12),
    new THREE.MeshStandardMaterial({color:0x4a2a1c, roughness:0.8}));
  yoke.position.y = 0.06;
  bellPivot.add(yoke);
  /* 钟上的铭文带 */
  var me = new THREE.Mesh(new THREE.TorusGeometry(0.47,0.02,6,36),
    new THREE.MeshStandardMaterial({color:0x6b4f26, roughness:0.5, metalness:0.85}));
  me.rotation.x = Math.PI/2; me.position.y = -1.30; bellPivot.add(me);

  /* 撞木 */
  strikerPivot = new THREE.Group();
  strikerPivot.position.set(bx-0.95, 3.30, bz);
  templeGroup.add(strikerPivot);
  strikerMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.13,0.13,1.55,12),
    new THREE.MeshStandardMaterial({color:0x5a3520, roughness:0.75, map:TEX.wood}));
  strikerMesh.rotation.z = Math.PI/2;
  strikerMesh.position.set(0.55,-1.05,0);
  strikerMesh.castShadow = true;
  strikerPivot.add(strikerMesh);
  var rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018,0.018,1.5,6),
    new THREE.MeshStandardMaterial({color:0x3b2d1c, roughness:0.95}));
  rope.position.set(0,-0.75,0);
  strikerPivot.add(rope);

  bellHit = new THREE.Mesh(new THREE.SphereGeometry(0.95,10,8),
    new THREE.MeshBasicMaterial({visible:false}));
  bellHit.position.set(bx, 1.85, bz);
  templeGroup.add(bellHit);
}
function addEaveTilesAt(roof, bx, bz, spacing, r){
  var ring=roof.outer, MS=ring.length, total=ring[MS-1].arc;
  var n=Math.max(8, Math.round(total/spacing));
  for(var i=0;i<n;i++){
    var idx=Math.floor(i*MS/n), p=ring[idx].p;
    var dir=new THREE.Vector3(p.x,0,p.z).normalize();
    var m=new THREE.Matrix4();
    var q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0), dir);
    m.compose(new THREE.Vector3(bx+p.x, p.y-0.03, bz+p.z), q, new THREE.Vector3(1,1,1));
    push('tile', new THREE.CylinderGeometry(r,r,0.09,8), m);
  }
}

/* ---------- 庭院陈设 ---------- */
function stoneLantern(x,z,s){
  s=s||1;
  push('stone', new THREE.CylinderGeometry(0.42*s,0.52*s,0.26*s,10), M(x,0.13*s,z));
  push('stone', new THREE.CylinderGeometry(0.17*s,0.21*s,1.05*s,10), M(x,0.78*s,z));
  push('stone', new THREE.CylinderGeometry(0.36*s,0.30*s,0.18*s,10), M(x,1.36*s,z));
  push('stone', new THREE.BoxGeometry(0.56*s,0.56*s,0.56*s), M(x,1.72*s,z));
  push('stone', new THREE.ConeGeometry(0.56*s,0.42*s,6), M(x,2.18*s,z));
  push('stone', new THREE.SphereGeometry(0.1*s,8,6), M(x,2.44*s,z));
  /* 灯窗内的火 */
  var flame = new THREE.Mesh(new THREE.SphereGeometry(0.16*s,10,8),
    new THREE.MeshBasicMaterial({color:0xffcf7a}));
  flame.position.set(x,1.72*s,z);
  templeGroup.add(flame);
  var pl = new THREE.PointLight(0xffb257, 1.5, 8, 2);
  pl.position.set(x,1.72*s,z);
  templeGroup.add(pl);
}
function censer(x,z){
  push('bronze', new THREE.CylinderGeometry(0.52,0.46,0.46,16), M(x,0.72,z));
  push('bronze', new THREE.TorusGeometry(0.52,0.06,8,24), M(x,0.94,z,Math.PI/2,0,0));
  for(var i=0;i<3;i++){
    var a=i/3*TAU;
    push('bronze', new THREE.CylinderGeometry(0.06,0.05,0.5,6), M(x+Math.cos(a)*0.36,0.25,z+Math.sin(a)*0.36));
  }
  push('bronze', new THREE.CylinderGeometry(0.34,0.4,0.16,14), M(x,1.02,z));
  for(var s2=0;s2<5;s2++){
    push('dark', new THREE.CylinderGeometry(0.018,0.018,0.9,5), M(x+(s2-2)*0.09,1.5,z));
  }
}

function buildCourtyard(){
  /* 庭院铺地 */
  var pave = new THREE.PlaneGeometry(28, 13, 1, 1);
  pave.rotateX(-Math.PI/2);
  push('stone', pave, M(0,0.05,11.5));
  /* 台阶两侧踏道石 */
  for(var i=0;i<9;i++){
    push('stone', new THREE.BoxGeometry(1.5,0.12,1.1), M(0,0.08,7.4+i*1.15));
  }
  /* 石灯 + 香炉 */
  stoneLantern(-7.6,9.6,1.0);
  stoneLantern( 7.6,9.6,1.0);
  stoneLantern(-8.2,14.6,0.85);
  stoneLantern( 8.2,14.6,0.85);
  censer(0,10.3);

  /* 庭院边缘矮墙 */
  for(var s=0;s<2;s++){
    var sx = s===0 ? -14 : 14;
    for(var z=8;z<18.2;z+=2.0){
      push('stone', new THREE.BoxGeometry(0.5,0.9,1.85), M(sx,0.45,z));
    }
  }
  /* 山门方向的石阶 */
  for(var st=0;st<6;st++){
    push('stone', new THREE.BoxGeometry(7.0,0.14,0.9), M(0,0.07+st*0.0,18.4+st*0.9));
  }
}

/* ---------- 材质与合并 ---------- */
function materialFor(name){
  switch(name){
    case 'stone': return new THREE.MeshStandardMaterial({color:0xa7adb1, map:TEX.stone, roughness:0.94, metalness:0.02});
    case 'wood':  return new THREE.MeshStandardMaterial({color:0x9d3a2a, map:TEX.wood, roughness:0.74, metalness:0.02});
    case 'dark':  return new THREE.MeshStandardMaterial({color:0x6a3c26, map:TEX.wood, roughness:0.8, metalness:0.02});
    case 'tile':  return new THREE.MeshStandardMaterial({color:0xb9c2cc, map:TEX.tile, roughness:0.58, metalness:0.16});
    case 'gold':  return new THREE.MeshStandardMaterial({color:0xc9a227, roughness:0.34, metalness:0.88});
    case 'plaster': return new THREE.MeshStandardMaterial({color:0xe6dcc6, map:TEX.plaster, roughness:0.95});
    case 'red':   return new THREE.MeshStandardMaterial({color:0xc0272d, roughness:0.72, emissive:0x2a0405, emissiveIntensity:0.5});
    case 'bronze': return new THREE.MeshStandardMaterial({color:0x6f5a34, roughness:0.55, metalness:0.7});
  }
  return new THREE.MeshStandardMaterial({color:0x999999});
}

function buildTemple(){
  templeGroup = new THREE.Group();
  scene.add(templeGroup);
  buildMainHall();
  buildBellPavilion();
  buildCourtyard();

  var names=['stone','wood','dark','tile','gold','plaster','red','bronze'];
  for(var i=0;i<names.length;i++){
    var nm=names[i];
    if(!B[nm].length) continue;
    var geo = mergeGeoms(B[nm], false);
    var mesh = new THREE.Mesh(geo, materialFor(nm));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    templeGroup.add(mesh);
    B[nm]=[];
  }

  /* 屋面积雪：斑块状，露出部分瓦面，并参与受光与阴影 */
  var snowGeo = mergeGeoms(roofSnowMeshes.map(function(g){ return {geo:g, matrix:M(0,0,0)}; }), false);
  roofSnowMat = new THREE.MeshStandardMaterial({
    color:0xf4f9ff, roughness:0.88, metalness:0.0,
    transparent:true, depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2
  });
  roofSnowMat.userData.cover={value:1};
  roofSnowMat.onBeforeCompile=function(sh){
    sh.uniforms.uCover=roofSnowMat.userData.cover;
    sh.vertexShader=sh.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vSP;\nvarying vec3 vSN;')
      .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nvSN = normalize(mat3(modelMatrix)*objectNormal);')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvSP = (modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader=sh.fragmentShader
      .replace('#include <common>','#include <common>\nuniform float uCover;\nvarying vec3 vSP;\nvarying vec3 vSN;\n'+NOISE_GLSL)
      .replace('#include <alphamap_fragment>',
        '#include <alphamap_fragment>\n'+
        'float snA = vnoise(vSP*0.48);\n'+
        'float snB = vnoise(vSP*1.30);\n'+
        'float cover = uCover*smoothstep(0.38,0.58,snA*0.74+snB*0.26);\n'+
        'diffuseColor.a *= cover;\n'+
        'if(diffuseColor.a < 0.025) discard;');
  };
  roofSnowMat.customProgramCacheKey=function(){ return 'roofsnow-v2'; };
  var roofSnow = new THREE.Mesh(snowGeo, roofSnowMat);
  roofSnow.castShadow = false;
  roofSnow.receiveShadow = true;
  roofSnow.renderOrder = 3;
  roofSnow.visible = false;
  templeGroup.add(roofSnow);
  roofSnowMesh = roofSnow;
  roofSnowMeshes=[];
}
var roofSnowMesh, roofSnowMat;
