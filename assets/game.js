(function(){
'use strict';
const $=id=>document.getElementById(id);
// Phones and tablets get touch controls and a compact layout. ?mobile=1 / ?mobile=0 in the address forces it either way.
const QS=new URLSearchParams(location.search),MOBILE=QS.get('mobile')==='1'||(QS.get('mobile')!=='0'&&'ontouchstart' in window&&!!window.matchMedia&&matchMedia('(pointer:coarse)').matches);
if(MOBILE)document.body.classList.add('mobile');
const rand=Math.random,PI=Math.PI,TAU=PI*2;
const gauss=()=>(rand()+rand()+rand()-1.5)*1.15;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);

/* ================= WEAPONS ================= */
const W={
  pistol:{name:'کلت P9',short:'P9',slot:2,dmg:27,rate:.14,auto:false,mag:12,reserve:48,reload:1.5,spread:.008,recoil:.016,price:0,pellets:1,ads:.55,fov:64},
  smg:{name:'مسلسل Vex',short:'Vex',slot:1,dmg:19,rate:.068,auto:true,mag:32,reserve:96,reload:1.9,spread:.018,recoil:.009,price:1300,pellets:1,ads:.6,fov:62},
  shotgun:{name:'شات‌گان Brute',short:'Brute',slot:1,dmg:15,rate:.8,auto:false,mag:6,reserve:24,reload:2.6,spread:.055,recoil:.05,price:1800,pellets:9,ads:.8,fov:66},
  rifle:{name:'تفنگ AR-K',short:'AR-K',slot:1,dmg:31,rate:.098,auto:true,mag:30,reserve:90,reload:2.3,spread:.008,recoil:.014,price:2800,pellets:1,ads:.4,fov:54},
  sniper:{name:'تک‌تیرانداز Lynx',short:'Lynx',slot:1,dmg:110,rate:1.2,auto:false,mag:5,reserve:20,reload:3,spread:.05,recoil:.05,price:4500,pellets:1,ads:.015,fov:17,zoom:true},
  knife:{name:'چاقو',short:'چاقو',slot:3,melee:true,dmg:38,rate:.45,auto:true,mag:1,reserve:0,reload:0,spread:0,recoil:0,price:0,pellets:1,ads:1,fov:78}
};

/* ================= RENDERER ================= */
const canvas=$('c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
const BASE_DPR=Math.min(window.devicePixelRatio||1,1.5);
renderer.setPixelRatio(BASE_DPR);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;renderer.autoClear=false;
const scene=new THREE.Scene();
const FOG=new THREE.Color(.86,.6,.4);
scene.fog=new THREE.Fog(FOG,40,240);
const BASEFOV=78;
const camera=new THREE.PerspectiveCamera(BASEFOV,1,.06,600);camera.rotation.order='YXZ';
const vmScene=new THREE.Scene(),vmCam=new THREE.PerspectiveCamera(52,1,.01,10);
const SUN=new THREE.Vector3(.64,.46,.40).normalize();
scene.add(new THREE.HemisphereLight(0xa9c8ff,0x7a5a3c,.62));
const sun=new THREE.DirectionalLight(0xffd0a0,1.3);sun.position.copy(SUN).multiplyScalar(120);sun.castShadow=true;
{const sz=MOBILE?1024:2048;sun.shadow.mapSize.set(sz,sz);}{const s=sun.shadow.camera;s.left=-64;s.right=64;s.top=52;s.bottom=-52;s.near=20;s.far=260;}
sun.shadow.bias=-.0005;sun.shadow.normalBias=.04;scene.add(sun);
const mLight=new THREE.PointLight(0xffb060,0,16,2),xLight=new THREE.PointLight(0xff8030,0,36,2);scene.add(mLight,xLight);
const vmHemi=new THREE.HemisphereLight(0xbcd0ff,0x6a5038,.8),vmSun=new THREE.DirectionalLight(0xffd9b0,1.3);vmSun.position.set(1.2,1.6,1);vmScene.add(vmHemi,vmSun);
let undK=0;   // 0 above ground .. 1 underground: dims the lights on your own gun so it matches the tunnel
const vmLight=new THREE.PointLight(0xffb060,0,3,2);vmScene.add(vmLight);
function resize(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=vmCam.aspect=w/h;camera.updateProjectionMatrix();vmCam.updateProjectionMatrix();}
addEventListener('resize',resize);resize();

/* sky dome */
const cloudTex=(()=>{   // tiling fractal noise, 8 base cells across, same five octaves the sky shader used to compute live
  const S=256,P=8,img=new Uint8Array(S*S*4),hash=(i,j)=>{let h=Math.imul(i,374761393)+Math.imul(j,668265263)|0;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;};
  const vn=(x,y,per)=>{const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf),i0=((xi%per)+per)%per,i1=(i0+1)%per,j0=((yi%per)+per)%per,j1=(j0+1)%per,
    a=hash(i0,j0),b=hash(i1,j0),c=hash(i0,j1),d=hash(i1,j1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;};
  for(let py=0;py<S;py++)for(let px=0;px<S;px++){const x=px/S*P,y=py/S*P;let n=0,a=.5,f=1;for(let o=0;o<5;o++){n+=a*vn(x*f,y*f,P*f);f*=2;a*=.5;}
    const k=(py*S+px)*4;img[k]=img[k+1]=img[k+2]=Math.round(n*255);img[k+3]=255;}
  const t=new THREE.DataTexture(img,S,S,THREE.RGBAFormat);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;})();
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
  uniforms:{sunDir:{value:SUN},time:{value:0},hor:{value:new THREE.Vector3(FOG.r,FOG.g,FOG.b)},cloudTex:{value:cloudTex}},
  vertexShader:'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec3 vD;uniform vec3 sunDir,hor;uniform float time;uniform sampler2D cloudTex;
  void main(){vec3 d=normalize(vD);float h=max(d.y,0.);
    vec3 top=vec3(.045,.17,.52);vec3 c=mix(hor,top,pow(h,.42));
    float s=max(dot(d,sunDir),0.);c+=vec3(1.,.55,.22)*pow(s,6.)*.45;c+=vec3(1.,.9,.7)*pow(s,900.)*7.;
    vec2 uv=d.xz/(d.y+.14)*.9+vec2(time*.005,0.);float n=texture2D(cloudTex,uv*(1.3/8.)).r;float cl=smoothstep(.56,.86,n)*smoothstep(0.,.22,d.y);
    vec3 cc=mix(vec3(.82,.62,.55),vec3(1.,.66,.38),pow(s,2.));c=mix(c,cc,cl*.8);
    if(d.y<0.)c=mix(hor,hor*.55,min(1.,-d.y*5.));
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`});
const sky=new THREE.Mesh(new THREE.SphereGeometry(450,24,16),skyMat);sky.frustumCulled=false;scene.add(sky);

/* ================= TEXTURES ================= */
function mkTex(s,draw){const c=document.createElement('canvas');c.width=c.height=s;draw(c.getContext('2d'),s);const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.encoding=THREE.sRGBEncoding;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;}
function grain(g,s,amt){const d=g.getImageData(0,0,s,s),a=d.data;for(let i=0;i<a.length;i+=4){const n=(rand()-.5)*amt;a[i]+=n;a[i+1]+=n;a[i+2]+=n;}g.putImageData(d,0,0);}
function blot(g,s,n,rgb,r0,r1,al){for(let i=0;i<n;i++){const x=rand()*s,y=rand()*s,r=r0+rand()*(r1-r0),a=al*(.4+rand()*.6);
  for(let ox=-s;ox<=s;ox+=s)for(let oy=-s;oy<=s;oy+=s){const cx=x+ox,cy=y+oy;if(cx+r<0||cx-r>s||cy+r<0||cy-r>s)continue;
    const gr=g.createRadialGradient(cx,cy,0,cx,cy,r);gr.addColorStop(0,'rgba('+rgb+','+a+')');gr.addColorStop(1,'rgba('+rgb+',0)');g.fillStyle=gr;g.fillRect(cx-r,cy-r,r*2,r*2);}}}
function rrect(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();}
const T={};
T.plaster=mkTex(512,(g,s)=>{g.fillStyle='#c8ab82';g.fillRect(0,0,s,s);blot(g,s,16,'95,62,34',40,130,.28);blot(g,s,12,'255,238,205',30,100,.22);
  g.strokeStyle='rgba(70,45,25,.17)';g.lineWidth=2;for(let r=0;r<8;r++){const y=r*64;g.beginPath();g.moveTo(0,y+1);g.lineTo(s,y+1);g.stroke();
    for(let c=0;c<4;c++){const x=c*128+(r%2?64:0);g.beginPath();g.moveTo(x+1,y);g.lineTo(x+1,y+64);g.stroke();}}
  g.strokeStyle='rgba(60,40,25,.1)';for(let i=0;i<26;i++){const x=rand()*s,y=rand()*s*.5;g.lineWidth=1+rand()*3;g.beginPath();g.moveTo(x,y);g.lineTo(x+rand()*8-4,y+60+rand()*200);g.stroke();}
  grain(g,s,20);});
T.brick=mkTex(512,(g,s)=>{g.fillStyle='#7d7166';g.fillRect(0,0,s,s);for(let r=0;r<16;r++)for(let c=-1;c<8;c++){const x=c*64+(r%2?32:0),y=r*32;
    g.fillStyle='hsl('+(12+rand()*10)+','+(38+rand()*14)+'%,'+(30+rand()*13)+'%)';g.fillRect(x+2,y+2,60,28);}
  blot(g,s,10,'30,20,15',30,90,.25);grain(g,s,24);});
T.concrete=mkTex(512,(g,s)=>{g.fillStyle='#8a8882';g.fillRect(0,0,s,s);blot(g,s,18,'60,58,54',30,120,.25);blot(g,s,10,'225,222,214',30,90,.2);
  g.strokeStyle='rgba(40,40,40,.35)';g.lineWidth=3;for(let i=0;i<=2;i++){g.beginPath();g.moveTo(i*256,0);g.lineTo(i*256,s);g.moveTo(0,i*256);g.lineTo(s,i*256);g.stroke();}
  g.fillStyle='rgba(30,30,30,.5)';for(let a=0;a<2;a++)for(let b=0;b<2;b++)for(const q of [[40,40],[216,40],[40,216],[216,216]]){g.beginPath();g.arc(a*256+q[0],b*256+q[1],5,0,TAU);g.fill();}
  grain(g,s,22);});
T.metal=mkTex(512,(g,s)=>{g.fillStyle='#d9d9d6';g.fillRect(0,0,s,s);for(let x=0;x<s;x+=64){const gr=g.createLinearGradient(x,0,x+64,0);
    gr.addColorStop(0,'rgba(0,0,0,.36)');gr.addColorStop(.18,'rgba(0,0,0,0)');gr.addColorStop(.5,'rgba(255,255,255,.2)');gr.addColorStop(.82,'rgba(0,0,0,0)');gr.addColorStop(1,'rgba(0,0,0,.36)');g.fillStyle=gr;g.fillRect(x,0,64,s);}
  blot(g,s,14,'120,62,28',10,60,.45);g.strokeStyle='rgba(255,255,255,.25)';g.lineWidth=1;for(let i=0;i<40;i++){const x=rand()*s,y=rand()*s;g.beginPath();g.moveTo(x,y);g.lineTo(x+rand()*40-20,y+rand()*14-7);g.stroke();}
  g.fillStyle='rgba(0,0,0,.3)';g.fillRect(0,0,s,10);g.fillRect(0,s-10,s,10);grain(g,s,16);});
T.wood=mkTex(256,(g,s)=>{g.fillStyle='#8b6337';g.fillRect(0,0,s,s);for(let i=0;i<6;i++){g.fillStyle='rgba('+(40+rand()*30|0)+','+(22+rand()*14|0)+',8,'+(.1+rand()*.25)+')';g.fillRect(0,i*s/6,s,s/6-2);}
  g.strokeStyle='#5a3d1e';g.lineWidth=20;g.strokeRect(10,10,s-20,s-20);g.lineWidth=16;g.beginPath();g.moveTo(14,14);g.lineTo(s-14,s-14);g.stroke();
  g.strokeStyle='rgba(255,220,160,.18)';g.lineWidth=2;g.strokeRect(21,21,s-42,s-42);g.fillStyle='#2a2a2a';for(const q of [[10,10],[s-10,10],[10,s-10],[s-10,s-10]]){g.beginPath();g.arc(q[0],q[1],4,0,TAU);g.fill();}grain(g,s,20);});
T.sand=mkTex(256,(g,s)=>{g.fillStyle='#5f5236';g.fillRect(0,0,s,s);for(let r=0;r<4;r++)for(let c=-1;c<3;c++){const x=c*128+(r%2?64:0),y=r*64;const gr=g.createLinearGradient(0,y,0,y+64);
    gr.addColorStop(0,'#c2aa78');gr.addColorStop(.6,'#a78f60');gr.addColorStop(1,'#7a6742');g.fillStyle=gr;rrect(g,x+3,y+3,122,58,20);g.fill();}grain(g,s,28);});
T.floor=mkTex(512,(g,s)=>{g.fillStyle='#8a7c66';g.fillRect(0,0,s,s);for(let a=0;a<4;a++)for(let b=0;b<4;b++){g.fillStyle=rand()<.5?'rgba(0,0,0,'+rand()*.08+')':'rgba(255,240,210,'+rand()*.08+')';g.fillRect(a*128+2,b*128+2,124,124);}
  g.strokeStyle='rgba(40,30,20,.42)';g.lineWidth=3;for(let i=0;i<=4;i++){g.beginPath();g.moveTo(i*128,0);g.lineTo(i*128,s);g.moveTo(0,i*128);g.lineTo(s,i*128);g.stroke();}
  blot(g,s,20,'50,40,28',20,110,.22);blot(g,s,12,'230,215,180',20,80,.16);
  g.strokeStyle='rgba(30,22,15,.35)';g.lineWidth=1.5;for(let i=0;i<7;i++){let x=rand()*s,y=rand()*s;g.beginPath();g.moveTo(x,y);for(let k=0;k<6;k++){x+=rand()*40-20;y+=rand()*40-20;g.lineTo(x,y);}g.stroke();}
  grain(g,s,24);});
T.bldg=mkTex(256,(g,s)=>{g.fillStyle='#b39a7a';g.fillRect(0,0,s,s);for(let r=0;r<8;r++)for(let c=0;c<8;c++){g.fillStyle=rand()<.2?'#ffd58a':'#3d3a3a';g.fillRect(c*32+8,r*32+7,16,18);}grain(g,s,14);});
const M={};
function wmat(k,rough,bump,metal){M[k]=new THREE.MeshStandardMaterial({map:T[k],vertexColors:true,roughness:rough,metalness:metal||0});if(bump){M[k].bumpMap=T[k];M[k].bumpScale=bump;}}
wmat('plaster',.95,.03);wmat('brick',.9,.05);wmat('concrete',.9,.025);wmat('metal',.55,.04,.3);wmat('wood',.85,.03);wmat('sand',1,.06);wmat('bldg',1,0);
M.dark=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.7,metalness:.2,color:0x666666});
M.lampf=new THREE.MeshBasicMaterial({color:0xfff0c8,vertexColors:true});   // tunnel light fittings (unlit, always bright)
const UVS={plaster:4,brick:3,concrete:4,metal:2.6,sand:2,bldg:16,dark:4,wood:1.2};

/* ================= MAP ================= */
const MX=44,MZ=32,boxes=[],barrels=[],flags=[];
// Underground level: a passage under each side of the middle (linking the north and south lanes) and one across the centre
// joining them. Inside these footprints the ground is at y=-UD instead of 0; a 0.3 m slab is the ceiling (and the street above).
const UD=3,UNDER=[[-13.5,-18.6,-10.5,18.6],[10.5,-18.6,13.5,18.6],[-10.6,-1.5,10.6,1.5]],
  OPENINGS=[[-13.5,-18.6,-10.5,-13],[-13.5,13,-10.5,18.6],[10.5,13,13.5,18.6],[10.5,-18.6,13.5,-13]];   // stairwells: holes in the street
function inUnder(x,z){for(let i=0;i<3;i++){const r=UNDER[i];if(x>r[0]&&x<r[2]&&z>r[1]&&z<r[3])return true;}return false;}
function groundAt(x,z){return inUnder(x,z)?-UD:0;}
const batches={};
function vis(x0,y0,z0,x1,y1,z1,mat,tint,fit,notop){
  const bt=batches[mat]||(batches[mat]={p:[],n:[],u:[],c:[],i:[]}),s=UVS[mat]||2,w=x1-x0,h=y1-y0,d=z1-z0;
  const r=tint?tint[0]:1,g=tint?tint[1]:1,b=tint?tint[2]:1,rp=l=>Math.max(1,Math.round(l/fit));
  function q(ox,oy,oz,ux,uy,uz,vx,vy,vz,nx,ny,nz,ua,ub,va,vb,lu,lv){
    const k=bt.p.length/3;if(fit){ua=0;ub=rp(lu);va=0;vb=rp(lv);}
    bt.p.push(ox,oy,oz,ox+ux,oy+uy,oz+uz,ox+ux+vx,oy+uy+vy,oz+uz+vz,ox+vx,oy+vy,oz+vz);
    for(let i=0;i<4;i++){bt.n.push(nx,ny,nz);bt.c.push(r,g,b);}
    bt.u.push(ua,va,ub,va,ub,vb,ua,vb);bt.i.push(k,k+1,k+2,k,k+2,k+3);
  }
  q(x1,y0,z1,0,0,-d,0,h,0,1,0,0,-z1/s,-z0/s,y0/s,y1/s,d,h);
  q(x0,y0,z0,0,0,d,0,h,0,-1,0,0,z0/s,z1/s,y0/s,y1/s,d,h);
  if(!notop)q(x0,y1,z1,w,0,0,0,0,-d,0,1,0,x0/s,x1/s,-z1/s,-z0/s,w,d);
  if(y0>.01||(y0<-.01&&y0>-UD+.01))q(x0,y0,z0,w,0,0,0,0,d,0,-1,0,x0/s,x1/s,z0/s,z1/s,w,d);
  q(x0,y0,z1,w,0,0,0,h,0,0,0,1,x0/s,x1/s,y0/s,y1/s,w,h);
  q(x1,y0,z0,-w,0,0,0,h,0,0,0,-1,-x1/s,-x0/s,y0/s,y1/s,w,h);
}
const MATK={plaster:'stone',brick:'stone',concrete:'stone',metal:'metal',dark:'metal',wood:'wood',sand:'sand'};   // what a surface is made of: drives bullet marks and sounds
function col(x0,y0,z0,x1,y1,z1,mat){const b={x0,y0,z0,x1,y1,z1,off:false,barrel:null,mat:mat||'metal'};boxes.push(b);return b;}
function bx(x0,z0,x1,z1,y0,y1,mat,o){o=o||{};
  for(let s=1;s>=(o.single?1:-1);s-=2){
    const a=s>0?x0:-x1,b=s>0?x1:-x0,c=s>0?z0:-z1,d=s>0?z1:-z0;
    if(!o.novis)vis(a,y0,c,b,y1,d,mat,s>0?o.tint:(o.tint2||o.tint),o.fit,o.notop);
    if(!o.nocol)col(a,y0,c,b,y1,d,MATK[mat]);
    if(o.cap)vis(a-.1,y1,c-.1,b+.1,y1+.16,d+.1,'concrete',[.74,.7,.66]);
  }}
function stairs(x,z,axis,sgn,width,n,rise,run,mat){const sh=rise/n,hw=width/2;
  for(let k=0;k<n;k++){const a=k*run*sgn,b=(k+1)*run*sgn,h=(k+1)*sh;
    if(axis==='x')bx(Math.min(x+a,x+b),z-hw,Math.max(x+a,x+b),z+hw,0,h,mat);else bx(x-hw,Math.min(z+a,z+b),x+hw,Math.max(z+a,z+b),0,h,mat);}}
// Ladders. (x,z) is the middle of the ladder on the face it is fixed to, (nx,nz) points away from that face, y0 is the foot and y1 the
// ledge it reaches. gap = how far the wall stands back from the face (a ladder hung from an overhanging roof gets brackets back to the wall).
// The ladder is only drawn (no collision); LADDERS holds the space a climber occupies: 1 m out from the face, half a metre either side.
const LADDERS=[];
function ladder(x,z,nx,nz,y0,y1,gap){
  const o={nocol:1,tint:[1.12,.86,.14]},hw=.27;
  const seg=(a0,a1,l0,l1,ya,yb)=>{   // a = distance out from the face, l = sideways along it
    if(nx){const p=x+nx*a0,q=x+nx*a1;bx(Math.min(p,q),z+l0,Math.max(p,q),z+l1,ya,yb,'metal',o);}
    else{const p=z+nz*a0,q=z+nz*a1;bx(x+l0,Math.min(p,q),x+l1,Math.max(p,q),ya,yb,'metal',o);}};
  seg(.05,.14,-hw-.045,-hw+.045,y0,y1+1);seg(.05,.14,hw-.045,hw+.045,y0,y1+1);                                  // rails, standing a metre proud of the ledge as handholds
  for(let y=y0+.3;y<y1+.02;y+=.3)seg(.07,.125,-hw,hw,y-.028,y+.028);                                             // rungs
  if(gap)for(let y=y0+.8;y<y1;y+=1.2){seg(-gap,.06,-hw-.02,-hw+.02,y-.02,y+.02);seg(-gap,.06,hw-.02,hw+.02,y-.02,y+.02);}
  for(const m of [1,-1]){const fx=x*m,fz=z*m,ax=nx*m,az=nz*m;
    LADDERS.push({fx,fz,nx:ax,nz:az,y0,y1,x0:ax?Math.min(fx-ax*.02,fx+ax):fx-.5,x1:ax?Math.max(fx-ax*.02,fx+ax):fx+.5,
      z0:az?Math.min(fz-az*.02,fz+az):fz-.5,z1:az?Math.max(fz-az*.02,fz+az):fz+.5});}
}
const sm=(c,r,m)=>new THREE.MeshStandardMaterial({color:new THREE.Color(c).convertSRGBToLinear(),roughness:r==null?.8:r,metalness:m||.05});
function glowTex(a,b){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),gr=g.createRadialGradient(32,32,0,32,32,32);
  gr.addColorStop(0,a);gr.addColorStop(.35,b);gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);}
const fireTex=glowTex('rgba(255,250,220,1)','rgba(255,150,40,.7)');
const rubber=sm(0x16161a,.9),barrelSide=(()=>{const t=mkTex(256,(g,s)=>{g.fillStyle='#b3261c';g.fillRect(0,0,s,s);g.fillStyle='#e9c21c';g.fillRect(0,96,s,56);
    g.fillStyle='#111';for(let x=-60;x<s;x+=44){g.beginPath();g.moveTo(x,152);g.lineTo(x+22,152);g.lineTo(x+62,96);g.lineTo(x+40,96);g.fill();}
    g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,40,s,5);g.fillRect(0,206,s,5);blot(g,s,8,'40,20,10',10,50,.4);grain(g,s,18);});
  return new THREE.MeshStandardMaterial({map:t,roughness:.5,metalness:.35});})(),barrelTop=sm(0x5a1612,.5,.3);
const barrelGeo=new THREE.CylinderGeometry(.34,.34,1.08,14);
function barrel(x,z){for(const s of [1,-1]){const b=col(x*s-.34,0,z*s-.34,x*s+.34,1.08,z*s+.34),m=new THREE.Mesh(barrelGeo,[barrelSide,barrelTop,barrelTop]);
  m.position.set(x*s,.54,z*s);m.rotation.y=rand()*TAU;m.castShadow=m.receiveShadow=true;scene.add(m);const o={i:barrels.length,x:x*s,z:z*s,box:b,mesh:m,hp:40,alive:true,fuse:-1,by:null};b.barrel=o;barrels.push(o);}}
function wheel(x,z){for(const s of [1,-1]){const m=new THREE.Mesh(new THREE.CylinderGeometry(.46,.46,.3,14),rubber);m.rotation.x=PI/2;m.position.set(x*s,.46,z*s);m.castShadow=true;scene.add(m);}}
function truck(x,z){const ol=[.42,.5,.3],ol2=[.36,.44,.27];
  bx(x-2.6,z-1.1,x+.9,z+1.1,0,1.5,null,{novis:1});bx(x+1,z-1.1,x+2.6,z+1.1,0,2.25,null,{novis:1});
  bx(x-2.6,z-.95,x+2.6,z+.95,.4,.72,'dark',{nocol:1,tint:[.3,.3,.3]});
  bx(x-2.6,z-1.1,x+.9,z+1.1,.72,1.5,'metal',{nocol:1,tint:ol});
  bx(x+1,z-1.1,x+2.6,z+1.1,.72,2.25,'dark',{nocol:1,tint:ol2});
  bx(x+2.56,z-.9,x+2.64,z+.9,1.5,2.1,'dark',{nocol:1,tint:[.12,.18,.24]});
  bx(x+1.3,z-1.14,x+2.3,z-1.06,1.5,2.1,'dark',{nocol:1,tint:[.12,.18,.24]});bx(x+1.3,z+1.06,x+2.3,z+1.14,1.5,2.1,'dark',{nocol:1,tint:[.12,.18,.24]});
  bx(x+2.6,z-1,x+2.75,z+1,.5,.8,'dark',{nocol:1,tint:[.2,.2,.2]});
  wheel(x-1.8,z-1.02);wheel(x-1.8,z+1.02);wheel(x+1.75,z-1.02);wheel(x+1.75,z+1.02);}
const lampMat=new THREE.MeshBasicMaterial({color:0xffe6b0}),poleMat=sm(0x33363a,.5,.4);
function lamp(x,z,dx,dz){for(const s of [1,-1]){const X=x*s,Z=z*s;col(X-.09,0,Z-.09,X+.09,4.6,Z+.09);
  const p=new THREE.Mesh(new THREE.CylinderGeometry(.07,.09,4.6,8),poleMat);p.position.set(X,2.3,Z);p.castShadow=true;scene.add(p);
  const a=new THREE.Mesh(new THREE.BoxGeometry(Math.abs(dx)*1.1+.08,.07,Math.abs(dz)*1.1+.08),poleMat);a.position.set(X+dx*s*.5,4.58,Z+dz*s*.5);scene.add(a);
  const h=new THREE.Mesh(new THREE.BoxGeometry(.34,.1,.34),lampMat);h.position.set(X+dx*s,4.5,Z+dz*s);scene.add(h);
  const g=new THREE.Sprite(new THREE.SpriteMaterial({map:fireTex,color:0xffc070,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false}));g.position.copy(h.position);g.scale.setScalar(2.6);scene.add(g);}}
function flag(x,z,colr){col(x-.08,0,z-.08,x+.08,6,z+.08);const p=new THREE.Mesh(new THREE.CylinderGeometry(.05,.06,6,8),poleMat);p.position.set(x,3,z);p.castShadow=true;scene.add(p);
  const f=new THREE.Mesh(new THREE.PlaneGeometry(2.4,1.4,10,1),new THREE.MeshStandardMaterial({color:new THREE.Color(colr).convertSRGBToLinear(),side:THREE.DoubleSide,roughness:.9}));f.position.set(x,5.2,z+1.25);f.rotation.y=PI/2;f.castShadow=true;scene.add(f);flags.push(f);}

const PAINT={value:null};   // street paint texture, filled in by paintGround()
function groundGeo(x0,z0,x1,z1,holes,uv){   // flat floor at y=0 over a rectangle with rectangular holes cut out
  const xs=[x0,x1],zs=[z0,z1];for(const h of holes){xs.push(h[0],h[2]);zs.push(h[1],h[3]);}
  const ux=[...new Set(xs)].filter(v=>v>=x0&&v<=x1).sort((a,b)=>a-b),uz=[...new Set(zs)].filter(v=>v>=z0&&v<=z1).sort((a,b)=>a-b),P=[],N=[],U=[],I=[];
  for(let i=0;i+1<ux.length;i++)for(let j=0;j+1<uz.length;j++){const a=ux[i],b=ux[i+1],c=uz[j],d=uz[j+1],cx=(a+b)/2,cz=(c+d)/2;
    if(holes.some(h=>cx>h[0]&&cx<h[2]&&cz>h[1]&&cz<h[3]))continue;
    const k=P.length/3;P.push(a,0,c,a,0,d,b,0,d,b,0,c);for(let n=0;n<4;n++)N.push(0,1,0);
    if(uv)for(const q of [[a,c],[a,d],[b,d],[b,c]])U.push(...uv(q[0],q[1]));
    I.push(k,k+1,k+2,k,k+2,k+3);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));
  if(uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));g.setIndex(I);return g;}
function buildMap(){
  const P='plaster',C='concrete',BR='brick',ME='metal',WD='wood',SB='sand';
  const cTeal=[.35,.62,.66],cOr=[.88,.5,.24],cYel=[.86,.72,.3],cRed=[.72,.3,.25],cGrn=[.42,.56,.36],cBlu=[.3,.46,.78];
  // perimeter
  bx(-MX-1,-MZ-1,MX+1,-MZ,0,8,P,{cap:1});
  bx(-MX-1,-MZ,-MX,MZ,0,8,P,{cap:1});
  for(let x=-40;x<=40;x+=8)bx(x-.4,-MZ,x+.4,-MZ+.5,0,8,P);
  for(let z=-28;z<=0;z+=8)bx(-MX,z-.4,-MX+.5,z+.4,0,8,P);
  for(let z=4;z<=28;z+=8)bx(-MX,z-.4,-MX+.5,z+.4,0,8,P);
  // rampart (walkway above the spawn gate)
  bx(-30,-12,-29,-3,0,2.8,P);bx(-30,3,-29,12,0,2.8,P);
  bx(-33,-12,-29,12,2.8,3.1,C);
  for(const s of [[-12,-9.5],[-7.5,-4.5],[-2,2],[4.5,7.5],[9.5,12]])bx(-29.3,s[0],-29,s[1],3.1,4.1,P);
  bx(-33,11.7,-29.3,12,3.1,4.1,P);
  for(const z of [-11.75,-5.75,5.75,11.75])bx(-33,z-.25,-32.5,z+.25,0,2.8,C);
  stairs(-31.7,-18.4,'z',1,2.6,16,3.1,.4,C);
  ladder(-29,8.5,1,0,0,3.1);                                   // up the outside of the rampart, through a crenel at the far end from the stairs
  // central bridge
  bx(-3,-19,3,19,2.8,3.1,C,{single:1});
  for(const s of [[-16.4,-9],[-7.8,-.6],[.6,5.9],[7.1,19]])bx(-3,s[0],-2.75,s[1],3.1,4.0,C);
  bx(-3,-19,3,-18.75,3.1,4.0,C);
  for(const z of [-13,-6.5,6.5,13])bx(-3,z-.3,-2.4,z+.3,0,2.8,C);
  ladder(-3,6.5,-1,0,0,3.1);                                   // up a bridge pillar, half-way along
  stairs(-9.4,-17.7,'x',1,2.6,16,3.1,.4,C);
  // lane dividers
  bx(-24,-11.5,-18,-10.5,0,5,P,{cap:1});bx(-18,-11.5,-15,-10.5,0,1.1,P);bx(-18,-11.5,-15,-10.5,2.4,5,P,{cap:1});bx(-15,-11.5,-8,-10.5,0,5,P,{cap:1});
  bx(-24,10.5,-8,11.5,0,5,P,{cap:1});
  // house with roof terrace (north lane, blue side / mirrored for red)
  bx(-22,-27,-21.6,-20,0,3.2,BR);bx(-22,-27,-14,-26.6,0,3.2,BR);
  bx(-14.4,-27,-14,-24.5,0,3.2,BR);bx(-14.4,-22.5,-14,-20,0,3.2,BR);bx(-14.4,-24.5,-14,-22.5,2.3,3.2,BR);
  bx(-22,-20.4,-20,-20,0,3.2,BR);bx(-20,-20.4,-17.5,-20,0,1,BR);bx(-20,-20.4,-17.5,-20,2.4,3.2,BR);bx(-17.5,-20.4,-16.5,-20,0,3.2,BR);bx(-16.5,-20.4,-14.4,-20,2.3,3.2,BR);
  bx(-22.4,-27.4,-13.6,-19.6,3.2,3.5,C);
  bx(-22.4,-27.4,-13.6,-27.15,3.5,4.3,BR);bx(-13.85,-27.15,-13.6,-22.1,3.5,4.3,BR);bx(-13.85,-20.9,-13.6,-19.85,3.5,4.3,BR);
  ladder(-13.6,-21.5,1,0,0,3.5,.4);                            // house roof from the side facing the middle (the stairs are on the far side)
  for(const s of [[-22.4,-19.6],[-18.2,-15.8],[-14.6,-13.6]])bx(s[0],-19.85,s[1],-19.6,3.5,4.3,BR);
  bx(-22.4,-24.3,-22.15,-19.85,3.5,4.3,BR);
  stairs(-23.6,-19.5,'z',-1,2.4,18,3.5,.4,C);
  bx(-24.8,-27.4,-22.4,-26.7,0,3.5,C);
  bx(-21.4,-26.4,-20.2,-25.2,0,1,WD,{fit:1.2});
  // container yard (south lane, blue side)
  bx(-23,15.5,-17,18,0,2.6,ME,{tint:cYel,tint2:cOr});
  bx(-23,18.2,-17,20.7,0,2.6,ME,{tint:cTeal,tint2:cGrn});
  bx(-23,18.2,-17,20.7,2.6,5.2,ME,{tint:cRed,tint2:cBlu});
  bx(-12,21,-9.5,27,0,2.6,ME,{tint:cGrn,tint2:cRed});
  bx(-29,25.5,-23,28,0,2.6,ME,{tint:cOr,tint2:cTeal});
  ladder(-17,19.5,1,0,0,5.2);ladder(-12,24.5,-1,0,0,2.6);      // top of the container stack, and the lone container by the middle
  bx(-25.4,16,-24.2,17.2,0,1,WD,{fit:1.2});bx(-24.2,16,-23,17.2,0,1.9,WD,{fit:1});
  // mid cover
  bx(-15,-3.5,-14.2,3.5,0,1.1,SB);bx(-15,-4.3,-12.6,-3.5,0,1.1,SB);bx(-15,3.5,-12.6,4.3,0,1.1,SB);
  bx(-8.5,-7,-8,-3,0,1,C);bx(-8.5,3,-8,7,0,1,C);
  bx(-1.2,-3.4,1.2,3.4,0,2.8,C,{single:1});
  bx(-2.4,-4.6,-1.2,-3.4,0,1.2,WD,{fit:1.2});
  truck(-21,6.6);
  // lane cover
  bx(-.6,-29,.6,-23,0,2.4,P,{cap:1});
  bx(-9,-25.2,-7.8,-24,0,1.2,WD,{fit:1.2});bx(-9,-24,-7.8,-22.8,0,1.2,WD,{fit:1.2});bx(-9,-24.6,-7.8,-23.4,1.2,2.4,WD,{fit:1.2});
  bx(-28,-23,-26.8,-21.8,0,1.2,WD,{fit:1.2});
  bx(-6,24,-4.8,25.2,0,1.2,WD,{fit:1.2});bx(-6,25.2,-4.8,26.4,0,1.2,WD,{fit:1.2});
  bx(-15.8,-17,-14.6,-15.8,0,1.2,WD,{fit:1.2});
  // ---- underground ----
  const UT=[.42,.41,.4],UT2=[.52,.5,.48],PT=[.7,.68,.64];
  bx(-13.5,-18.6,-10.5,18.6,-UD-.2,-UD,C,{nocol:1,tint:UT});bx(-10.5,-1.5,10.5,1.5,-UD-.2,-UD,C,{nocol:1,tint:UT,single:1});       // floors (the floor itself is the ground at y=-UD)
  bx(-13.5,-13,-10.5,13,-.3,0,C,{tint:UT2,notop:1});bx(-10.5,-1.5,10.5,1.5,-.3,0,C,{tint:UT2,notop:1,single:1});                   // ceiling slab = the street above
  bx(-13.9,-19,-13.5,19,-UD,0,BR,{tint:UT,notop:1});                                                                                // walls
  bx(-10.5,-19,-10.1,-1.5,-UD,0,BR,{tint:UT,notop:1});bx(-10.5,1.5,-10.1,19,-UD,0,BR,{tint:UT,notop:1});
  bx(-13.5,-19,-10.5,-18.6,-UD,0,BR,{tint:UT,notop:1});bx(-13.5,18.6,-10.5,19,-UD,0,BR,{tint:UT,notop:1});
  bx(-10.1,-1.9,10.1,-1.5,-UD,0,BR,{tint:UT,notop:1,single:1});bx(-10.1,1.5,10.1,1.9,-UD,0,BR,{tint:UT,notop:1,single:1});
  for(const st of [[-13,-1],[13,1]])for(let j=1;j<=14;j++){const za=st[0]+st[1]*(j-1)*.4,zb=st[0]+st[1]*j*.4;                     // stairs: 14 steps of 0.2 m
    bx(-13.5,Math.min(za,zb),-10.5,Math.max(za,zb),-UD,-UD+j*UD/15,C,{tint:UT2});}
  for(const z of [[-18.6,-13],[13,18.6]]){bx(-13.7,z[0],-13.5,z[1],0,1.05,C,{tint:PT});bx(-10.5,z[0],-10.3,z[1],0,1.05,C,{tint:PT});}   // parapets round the stairwells
  bx(-13.7,-13,-10.3,-12.8,0,1.05,C,{tint:PT});bx(-13.7,12.8,-10.3,13,0,1.05,C,{tint:PT});
  for(const z of [-9,-4,4,9])bx(-12.3,z-.12,-11.7,z+.12,-.42,-.3,'lampf',{nocol:1});for(const x of [-6,0,6])bx(x-.3,-.12,x+.3,.12,-.42,-.3,'lampf',{nocol:1,single:1});
  bx(-13.4,-12.6,-13.2,12.6,-.75,-.55,ME,{nocol:1,tint:[.35,.38,.4]});bx(-13.4,-12.6,-13.2,12.6,-1.05,-.85,ME,{nocol:1,tint:[.5,.34,.26]});   // pipes
  bx(-9.8,-1.42,9.8,-1.27,-.72,-.57,ME,{nocol:1,tint:[.35,.38,.4],single:1});
  bx(-13.5,5,-12.5,6,-UD,-UD+1,WD,{fit:1});                                                                                         // a crate to hide behind
  // spawn dressing
  bx(-42.6,-9,-41.4,-7.2,0,.8,ME,{tint:cGrn,tint2:cGrn});bx(-42.6,7.2,-41.4,9,0,.8,ME,{tint:cGrn,tint2:cGrn});
  bx(-42.4,-15,-41.2,-13.8,0,1.2,WD,{fit:1.2});bx(-36,20,-34.8,21.2,0,1.2,WD,{fit:1.2});
  barrel(-15.4,-13.6);barrel(-6.5,8.4);barrel(-26.5,13.2);barrel(-35.5,-23);barrel(-4.6,-26);barrel(-17.6,8.9);barrel(-10.5,-2);barrel(-20,24);
  lamp(-26.5,-10.9,0,1.2);lamp(-8.6,-12.3,0,-1.2);lamp(-8.6,12.3,0,1.2);lamp(-34,14,1.2,0);
  flag(-42.5,0,0x2f6fc4);flag(42.5,0,0xc8402f);
  // skyline
  let seed=11;const sr=()=>(seed=(seed*16807)%2147483647)/2147483647;
  for(let i=0;i<38;i++){const a=i/38*TAU+sr()*.1,r=74+sr()*46,x=Math.cos(a)*r*1.3,z=Math.sin(a)*r,w=10+sr()*14,d=10+sr()*14,h=11+sr()*28,t=.7+sr()*.3;
    vis(x-w/2,-1,z-d/2,x+w/2,h,z+d/2,'bldg',[t,t*.95,t*.88]);}
  // batches → meshes
  for(const k in batches){const b=batches[k],g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(b.n,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(b.u,2));g.setAttribute('color',new THREE.Float32BufferAttribute(b.c,3));g.setIndex(b.i);
    const m=new THREE.Mesh(g,M[k]);m.castShadow=k!=='bldg'&&k!=='lampf';m.receiveShadow=k!=='bldg'&&k!=='lampf';scene.add(m);}
  // ground
  const floorMat=new THREE.MeshStandardMaterial({map:T.floor,roughness:.96,bumpMap:T.floor,bumpScale:.03});
  floorMat.customProgramCacheKey=()=>'floor+paint';
  floorMat.onBeforeCompile=sh=>{sh.uniforms.paintMap=PAINT;   // paint texture spans the whole map; its coordinates come from the world position
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vPaintUv;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvPaintUv=vec2((position.x+'+(MX+1)+'.)/'+(MX*2+2)+'.,('+(MZ+1)+'.-position.z)/'+(MZ*2+2)+'.);');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D paintMap;varying vec2 vPaintUv;')
      .replace('#include <map_fragment>','#include <map_fragment>\n{vec4 pc=sRGBToLinear(texture2D(paintMap,vPaintUv));diffuseColor.rgb=mix(diffuseColor.rgb,pc.rgb,pc.a);}');};
  const fl=new THREE.Mesh(groundGeo(-MX-1,-MZ-1,MX+1,MZ+1,OPENINGS,(x,z)=>[(x+MX+1)/4,(MZ+1-z)/4]),floorMat);
  fl.receiveShadow=true;scene.add(fl);
  const out=new THREE.Mesh(groundGeo(-600,-600,600,600,[[-MX-1,-MZ-1,MX+1,MZ+1]]),new THREE.MeshStandardMaterial({color:0x8f7a5c,roughness:1}));out.position.y=-.04;scene.add(out);
  // warm pools of light on the tunnel floor under each fitting: one additive mesh, no real lights (those would cost on every surface)
  const pools=[];for(const z of [-9,-4,4,9])pools.push([-12,z],[12,-z]);for(const x of [-6,0,6])pools.push([x,0]);
  const pp=[],pu=[],pi=[];
  pools.forEach((p,i)=>{for(const q of [[-1,-1],[-1,1],[1,1],[1,-1]]){pp.push(p[0]+q[0]*2.3,-UD+.015,p[1]+q[1]*2.3);pu.push(q[0]*.5+.5,q[1]*.5+.5);}const k=i*4;pi.push(k,k+1,k+2,k,k+2,k+3);});
  const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.Float32BufferAttribute(pp,3));pg.setAttribute('uv',new THREE.Float32BufferAttribute(pu,2));pg.setIndex(pi);
  scene.add(new THREE.Mesh(pg,new THREE.MeshBasicMaterial({map:glowTex('rgba(255,214,150,.42)','rgba(255,170,90,.14)'),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide})));
}
function paintGround(){
  const Wp=2048,Hp=Math.round(Wp*(MZ*2+2)/(MX*2+2)),c=document.createElement('canvas');c.width=Wp;c.height=Hp;
  const g=c.getContext('2d'),k=Wp/(MX*2+2),X=x=>(x+MX+1)*k,Z=z=>(z+MZ+1)*k,zone=(x0,z0,x1,z1,cl)=>{g.fillStyle=cl;g.fillRect(X(x0),Z(z0),(x1-x0)*k,(z1-z0)*k);};
  zone(-44,-32,-33,32,'rgba(60,130,255,.13)');zone(33,-32,44,32,'rgba(255,80,60,.13)');
  zone(-29,-9.6,29,9.6,'rgba(22,22,28,.3)');
  g.strokeStyle='rgba(240,200,90,.55)';g.lineWidth=.22*k;g.setLineDash([2*k,2.5*k]);g.beginPath();g.moveTo(X(-28),Z(0));g.lineTo(X(28),Z(0));g.stroke();g.setLineDash([]);
  g.strokeStyle='rgba(235,235,225,.3)';g.lineWidth=.14*k;for(const z of [-9.2,9.2]){g.beginPath();g.moveTo(X(-29),Z(z));g.lineTo(X(29),Z(z));g.stroke();}
  g.lineWidth=.3*k;g.strokeStyle='rgba(80,150,255,.6)';g.beginPath();g.moveTo(X(-33.6),Z(-32));g.lineTo(X(-33.6),Z(32));g.stroke();
  g.strokeStyle='rgba(255,90,70,.6)';g.beginPath();g.moveTo(X(33.6),Z(-32));g.lineTo(X(33.6),Z(32));g.stroke();
  for(let i=0;i<70;i++){const x=rand()*Wp,y=rand()*Hp,r=(.4+rand()*1.8)*k,gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,'rgba(20,14,8,'+(.1+rand()*.25)+')');gr.addColorStop(1,'rgba(20,14,8,0)');g.fillStyle=gr;g.fillRect(x-r,y-r,r*2,r*2);}
  for(const o of OPENINGS){const top=o[1]<0?o[1]:o[3],z0=o[1]<0?top-.7:top,x0=X(o[0]),w=(o[2]-o[0])*k,h=.7*k;   // yellow/black band where each stairwell starts
    g.save();g.beginPath();g.rect(x0,Z(z0),w,h);g.clip();g.fillStyle='rgba(225,180,30,.85)';g.fillRect(x0,Z(z0),w,h);g.fillStyle='rgba(18,18,18,.85)';
    for(let sx=x0-h;sx<x0+w;sx+=.5*k){g.beginPath();g.moveTo(sx,Z(z0));g.lineTo(sx+.25*k,Z(z0));g.lineTo(sx+.25*k+h,Z(z0)+h);g.lineTo(sx+h,Z(z0)+h);g.fill();}g.restore();}
  g.shadowColor='rgba(0,0,0,.7)';g.shadowBlur=.9*k;g.fillStyle='rgba(0,0,0,.5)';
  for(const b of boxes){if(b.y0>.05||b.y1<.05||b.x1-b.x0>60||b.z1-b.z0>50)continue;g.fillRect(X(b.x0),Z(b.z0),(b.x1-b.x0)*k,(b.z1-b.z0)*k);}
  g.shadowBlur=1.8*k;g.shadowColor='rgba(0,0,0,.4)';g.fillStyle='rgba(0,0,0,.18)';
  for(const b of boxes){if(b.y0>=2&&b.y0<3.6&&(b.x1-b.x0)*(b.z1-b.z0)>10)g.fillRect(X(b.x0),Z(b.z0),(b.x1-b.x0)*k,(b.z1-b.z0)*k);}
  g.shadowBlur=0;
  const t=new THREE.CanvasTexture(c);t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());PAINT.value=t;
}

/* ================= BILLBOARD ================= */
// A sponsor board spanning two opposite corners of the map (one near each team's base), facing the middle.
// Everything on it comes from config.js next to index.html: text, address, logo file and colours.
function buildBillboards(){
  const B=(window.GAME_CONFIG||{}).billboard;if(!B||B.enabled===false)return;
  const C=Object.assign({text:'',website:'',logo:'',background:'#1D458C',textColor:'#FFFFFF',accentColor:'#19ADE5',logoPlate:'#FFFFFF'},B);
  const Wd=9.2,Hd=4.3,cv=document.createElement('canvas');cv.width=1280;cv.height=Math.round(1280*Hd/Wd);
  const g=cv.getContext('2d'),tex=new THREE.CanvasTexture(cv);tex.encoding=THREE.sRGBEncoding;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  let logo=null;
  const fit=(txt,weight,maxW,maxPx,minPx)=>{let px=Math.floor(maxPx);for(;px>minPx;px-=2){g.font=weight+' '+px+'px Vazirmatn,Tahoma,sans-serif';if(g.measureText(txt).width<=maxW)break;}return px;};
  function draw(){
    const W=cv.width,H=cv.height,strip=26;
    g.fillStyle=C.background;g.fillRect(0,0,W,H);
    const gr=g.createLinearGradient(0,0,0,H);gr.addColorStop(0,'rgba(255,255,255,.10)');gr.addColorStop(.5,'rgba(255,255,255,0)');gr.addColorStop(1,'rgba(0,0,0,.18)');g.fillStyle=gr;g.fillRect(0,0,W,H);   // slight sheen so the flat colour reads as a surface
    g.fillStyle=C.accentColor;g.fillRect(0,H-strip,W,strip);
    g.strokeStyle='rgba(255,255,255,.22)';g.lineWidth=6;g.strokeRect(16,16,W-32,H-strip-32);
    let y=50;
    if(logo){const k=Math.min(W*.36/logo.width,H*.3/logo.height),lw=logo.width*k,lh=logo.height*k,pad=C.logoPlate?22:0,x=(W-lw)/2;
      if(C.logoPlate){g.fillStyle=C.logoPlate;rrect(g,x-pad,y,lw+pad*2,lh+pad*2,18);g.fill();}
      g.drawImage(logo,x,y+pad,lw,lh);y+=lh+pad*2+14;}
    const rest=H-strip-16-y;                      // room left for the text and the address
    g.textAlign='center';g.textBaseline='middle';g.direction='rtl';
    const tp=fit(C.text,'800',W-150,Math.min(122,rest*(C.website?.52:.7)),28);g.font='800 '+tp+'px Vazirmatn,Tahoma,sans-serif';g.fillStyle=C.textColor;
    g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=10;g.shadowOffsetY=3;g.fillText(C.text,W/2,y+rest*(C.website?.36:.5));g.shadowColor='transparent';g.shadowBlur=0;g.shadowOffsetY=0;
    if(C.website){g.direction='ltr';const wp=fit(C.website,'600',W-300,Math.min(66,rest*.3),20);g.font='600 '+wp+'px Vazirmatn,"Segoe UI",sans-serif';g.fillStyle=C.accentColor;g.fillText(C.website,W/2,y+rest*.8);}
    tex.needsUpdate=true;
  }
  draw();
  try{document.fonts.load('800 100px Vazirmatn').then(draw,()=>{});}catch(e){}        // redraw once the Persian font is in
  if(C.logo){const im=new Image();im.onload=()=>{
      // A browser refuses to put a "tainted" picture into the 3D scene (this happens when index.html is opened straight
      // from disk instead of through the server). Test on a scratch canvas first and simply leave the logo out in that case.
      try{const t=document.createElement('canvas');t.width=t.height=2;const tg=t.getContext('2d');tg.drawImage(im,0,0,2,2);tg.getImageData(0,0,1,1);logo=im;draw();}catch(e){}};
    im.src=C.logo;}
  const frameM=new THREE.MeshStandardMaterial({color:0x1a1d22,roughness:.6,metalness:.3}),faceM=new THREE.MeshBasicMaterial({map:tex,toneMapped:false}),lampM=new THREE.MeshBasicMaterial({color:0xfff2d0});
  for(const sgn of [1,-1]){const grp=new THREE.Group();grp.position.set(-40.6*sgn,3.4+Hd/2,-28.6*sgn);grp.rotation.y=sgn>0?PI/4:PI/4+PI;   // across the corner, facing the middle of the map
    const back=new THREE.Mesh(new THREE.BoxGeometry(Wd+.3,Hd+.3,.24),frameM);back.castShadow=true;grp.add(back);
    const face=new THREE.Mesh(new THREE.PlaneGeometry(Wd,Hd),faceM);face.position.z=.13;grp.add(face);
    for(const lx of [-3,0,3]){const arm=new THREE.Mesh(new THREE.BoxGeometry(.1,.1,.95),frameM);arm.position.set(lx,Hd/2+.2,.5);grp.add(arm);
      const head=new THREE.Mesh(new THREE.BoxGeometry(.5,.12,.22),lampM);head.position.set(lx,Hd/2+.12,.95);grp.add(head);}
    scene.add(grp);}
}

/* ================= COLLISION & RAYS ================= */
const RAD=.4,STEP=.5;let ovB=null;
const NOHIT=-1e9;   // overlapTop result when nothing overlaps
function overlapTop(x,y,z,hg){let top=NOHIT;for(let i=0;i<boxes.length;i++){const b=boxes[i];if(b.off)continue;
  if(x+RAD>b.x0&&x-RAD<b.x1&&z+RAD>b.z0&&z-RAD<b.z1&&y<b.y1-.001&&y+hg>b.y0+.001){if(b.y1>top)top=b.y1;ovB=b;}}return top;}
function tryMove(e,dx,dz,hg){
  e.x+=dx;e.z+=dz;const top=overlapTop(e.x,e.y,e.z,hg);if(top===NOHIT)return;
  if(e.onGround&&top>e.y&&top-e.y<=STEP){const oy=e.y;e.y=top;if(overlapTop(e.x,e.y,e.z,hg)===NOHIT){if(e.isPlayer)e.stepLag+=top-oy;return;}e.y=oy;}
  e.x-=dx;e.z-=dz;
}
function moveEnt(e,dx,dy,dz){
  const hg=e.crouch?1.3:1.8,was=e.onGround,vy0=e.vy;
  if(dx)tryMove(e,dx,0,hg);if(dz)tryMove(e,0,dz,hg);
  e.y+=dy;e.onGround=false;const gl=groundAt(e.x,e.z);
  if(e.y<=gl){e.y=gl;e.vy=0;e.onGround=true;}
  else{const top=overlapTop(e.x,e.y,e.z,hg);if(top!==NOHIT){if(dy<=0){e.y=top;e.vy=0;e.onGround=true;}else{e.y=ovB.y0-hg-.002;e.vy=0;}}}
  if(was&&!e.onGround&&vy0<=0){const oy=e.y;e.y=Math.max(gl,oy-STEP);const top=overlapTop(e.x,e.y,e.z,hg);
    if(top!==NOHIT){if(top<=oy+.001){e.y=top;e.vy=0;e.onGround=true;}else e.y=oy;}else if(e.y===gl){e.vy=0;e.onGround=true;}else e.y=oy;
    if(e.onGround&&e.isPlayer)e.stepLag-=oy-e.y;}
  if(!was&&e.onGround)e.landV=vy0;
}
function ladderAt(e){for(let i=0;i<LADDERS.length;i++){const L=LADDERS[i];if(e.x>L.x0&&e.x<L.x1&&e.z>L.z0&&e.z<L.z1&&e.y>L.y0-.05&&e.y<L.y1+.05)return L;}return null;}
// One frame on a ladder. cl: 1 climb, -1 come down, 0 hang on; k scales the speed. Holds the climber on the line of the rungs and just
// clear of the wall, stops at the level of the ledge and, if still climbing there, walks them onto it.
function ladderMove(e,L,cl,dt,k){
  const d=(e.x-L.fx)*L.nx+(e.z-L.fz)*L.nz,lat=(e.x-L.fx)*L.nz-(e.z-L.fz)*L.nx;
  let vy=cl>0?3.5*k:cl<0?-4.2*k:0;if(vy>0&&e.y+vy*dt>L.y1+.03)vy=Math.max(0,(L.y1+.03-e.y)/dt);
  const vn=cl>0&&e.y>L.y1-.002?-3.2:clamp((.46-d)*12,-4,4),vl=clamp(-lat*8,-3,3),vx=L.nx*vn+L.nz*vl,vz=L.nz*vn-L.nx*vl;
  e.vy=vy;if(e.isPlayer){e.vx=vx;e.vz=vz;}
  moveEnt(e,vx*dt,vy*dt,vz*dt);
}
function rayAABB(ox,oy,oz,dx,dy,dz,x0,y0,z0,x1,y1,z1){
  let t0=0,t1=Infinity,a,b,s;
  if(Math.abs(dx)<1e-9){if(ox<x0||ox>x1)return Infinity;}else{a=(x0-ox)/dx;b=(x1-ox)/dx;if(a>b){s=a;a=b;b=s;}if(a>t0)t0=a;if(b<t1)t1=b;if(t0>t1)return Infinity;}
  if(Math.abs(dy)<1e-9){if(oy<y0||oy>y1)return Infinity;}else{a=(y0-oy)/dy;b=(y1-oy)/dy;if(a>b){s=a;a=b;b=s;}if(a>t0)t0=a;if(b<t1)t1=b;if(t0>t1)return Infinity;}
  if(Math.abs(dz)<1e-9){if(oz<z0||oz>z1)return Infinity;}else{a=(z0-oz)/dz;b=(z1-oz)/dz;if(a>b){s=a;a=b;b=s;}if(a>t0)t0=a;if(b<t1)t1=b;if(t0>t1)return Infinity;}
  return t0;
}
let rayB=null;
const UFLOOR={x0:-1e9,y0:-1e9,z0:-1e9,x1:1e9,y1:-UD,z1:1e9,mat:'stone',off:false,barrel:null};   // stands in for the tunnel floor in hit results
function rayWorld(ox,oy,oz,dx,dy,dz,max){
  let t=max;rayB=null;
  if(dy<0){let g=-oy/dy;if(g>=0&&g<t&&!inUnder(ox+dx*g,oz+dz*g))t=g;
    g=(-UD-oy)/dy;if(g>=0&&g<t&&inUnder(ox+dx*g,oz+dz*g)){t=g;rayB=UFLOOR;}}
  for(let i=0;i<boxes.length;i++){const b=boxes[i];if(b.off)continue;const r=rayAABB(ox,oy,oz,dx,dy,dz,b.x0,b.y0,b.z0,b.x1,b.y1,b.z1);if(r<t){t=r;rayB=b;}}
  return t;
}
function los(ax,ay,az,bx_,by,bz){let dx=bx_-ax,dy=by-ay,dz=bz-az;const d=Math.hypot(dx,dy,dz);if(d<.01)return true;dx/=d;dy/=d;dz/=d;return rayWorld(ax,ay,az,dx,dy,dz,d)>=d-.01;}
let rcHead=false;
function rayChar(c,ox,oy,oz,dx,dy,dz){
  const top=c.crouch?1.0:1.45,hy=c.y+(c.crouch?1.17:1.62);let t=-1;rcHead=false;
  const tb=rayAABB(ox,oy,oz,dx,dy,dz,c.x-.3,c.y,c.z-.3,c.x+.3,c.y+top,c.z+.3);if(tb<Infinity)t=tb;
  const lx=ox-c.x,ly=oy-hy,lz=oz-c.z,B=lx*dx+ly*dy+lz*dz,Cq=lx*lx+ly*ly+lz*lz-.055,disc=B*B-Cq;
  if(disc>=0){const th=-B-Math.sqrt(disc);if(th>0&&(t<0||th<=t+.3)){t=th;rcHead=true;}}
  return t;
}
function ptIn(x,y,z,r){for(let i=0;i<boxes.length;i++){const b=boxes[i];if(!b.off&&x+r>b.x0&&x-r<b.x1&&y+r>b.y0&&y-r<b.y1&&z+r>b.z0&&z-r<b.z1)return true;}return false;}

/* ================= NAVIGATION (up to three walkable layers: tunnel, street, upper floors) ================= */
const GW=MX*2,GH=MZ*2,NC=GW*GH,NL=3,NONE=-99,nh=new Float32Array(NC*NL).fill(NONE),bfsQ=new Int32Array(NC*NL),SLOPE=.75;
const NX=[1,-1,0,0,1,1,-1,-1],NZ=[0,0,1,-1,1,-1,1,-1];
const ladLink=new Int32Array(NC*NL).fill(-1),ladIx=new Int8Array(NC*NL),pendN=new Int32Array(16),pendD=new Int32Array(16),LADCOST=5;   // a ladder counts as 5 m of walking
const cellI=x=>clamp(Math.floor(x+MX),0,GW-1),cellJ=z=>clamp(Math.floor(z+MZ),0,GH-1);
function okAt(c,h,tol){for(let l=0;l<NL;l++){const v=nh[c+l*NC];if(v!==NONE&&Math.abs(v-h)<=tol)return true;}return false;}
function bfs(dist,goal){
  dist.fill(-1);if(goal<0)return;let h=0,t=0,pn=0;bfsQ[t++]=goal;dist[goal]=0;
  for(;;){
    if(h>=t){if(!pn)break;let m=0;for(let i=1;i<pn;i++)if(pendD[i]<pendD[m])m=i;                                 // nothing left to walk to: take the nearest waiting ladder
      const n=pendN[m],dn=pendD[m];pn--;pendN[m]=pendN[pn];pendD[m]=pendD[pn];if(dist[n]<0){dist[n]=dn;bfsQ[t++]=n;}continue;}
    const a=bfsQ[h++],c=a%NC,ci=c%GW,cj=(c-ci)/GW,ha=nh[a],da=dist[a],d=da+1;
    for(let i=pn-1;i>=0;i--)if(pendD[i]<=da){const n=pendN[i],dn=pendD[i];pn--;pendN[i]=pendN[pn];pendD[i]=pendD[pn];if(dist[n]<0){dist[n]=dn;bfsQ[t++]=n;}}   // a ladder's far end joins the queue once walking has got as far as its cost
    const lk=ladLink[a];if(lk>=0&&dist[lk]<0&&pn<16){pendN[pn]=lk;pendD[pn]=da+LADCOST;pn++;}
    for(let k=0;k<8;k++){const i=ci+NX[k],j=cj+NZ[k];if(i<0||j<0||i>=GW||j>=GH)continue;const nc=i+j*GW;
      if(k>=4&&!(okAt(ci+NX[k]+cj*GW,ha,SLOPE)&&okAt(ci+(cj+NZ[k])*GW,ha,SLOPE)))continue;
      for(let lb=0;lb<NL;lb++){const n=nc+lb*NC,hn=nh[n];if(hn===NONE||dist[n]>=0||Math.abs(hn-ha)>SLOPE)continue;dist[n]=d;bfsQ[t++]=n;}}}
}
function goalNode(x,y,z){const ci=cellI(x),cj=cellJ(z);let best=-1,bd=1e9;
  for(let a=-6;a<=6;a++)for(let b=-6;b<=6;b++){const i=ci+a,j=cj+b;if(i<0||j<0||i>=GW||j>=GH)continue;
    for(let l=0;l<NL;l++){const n=i+j*GW+l*NC,h=nh[n];if(h===NONE)continue;const d=a*a+b*b+(h-y)*(h-y)*4;if(d<bd){bd=d;best=n;}}}
  return best;}
function buildNav(){
  const cand=[],near=[];
  for(let j=0;j<GH;j++)for(let i=0;i<GW;i++){
    const x=-MX+i+.5,z=-MZ+j+.5,c=i+j*GW;cand.length=0;near.length=0;cand.push(groundAt(x,z));
    for(const b of boxes){if(x+.55>b.x0&&x-.55<b.x1&&z+.55>b.z0&&z-.55<b.z1){near.push(b);if(!b.barrel&&x>=b.x0&&x<=b.x1&&z>=b.z0&&z<=b.z1)cand.push(b.y1);}}
    cand.sort((a,b)=>a-b);let l=0,last=-1e9;
    for(const y of cand){if(l>=NL)break;if(y-last<1.9)continue;let ok=true;for(const b of near){if(b.y1>y+.45&&b.y0<y+1.75){ok=false;break;}}
      if(ok){nh[c+l*NC]=y;l++;last=y;}}
  }
  const nodeAt=(x,z,y)=>{const c=cellI(x)+cellJ(z)*GW;for(let l=0;l<NL;l++)if(nh[c+l*NC]!==NONE&&Math.abs(nh[c+l*NC]-y)<.3)return c+l*NC;return -1;};
  for(let i=0;i<LADDERS.length;i++){const L=LADDERS[i];let nb=-1,nt=-1;                                          // join the nearest walkable cell at the foot of each ladder to the one at its head
    for(let k=.5;k<3&&nb<0;k++)nb=nodeAt(L.fx+L.nx*k,L.fz+L.nz*k,L.y0);
    for(let k=.5;k<3&&nt<0;k++)nt=nodeAt(L.fx-L.nx*k,L.fz-L.nz*k,L.y1);
    if(nb>=0&&nt>=0){ladLink[nb]=nt;ladLink[nt]=nb;ladIx[nb]=ladIx[nt]=i;}}
  const d=new Int16Array(NC*NL);bfs(d,goalNode(-39,0,0));for(let n=0;n<NC*NL;n++)if(d[n]<0)nh[n]=NONE;
}
const navOut={x:0,z:0};
function ladAim(b,o){   // get onto the line of the ladder first, then walk to its foot (going up) or off the ledge above it (going down)
  const L=b.ladGo,lat=Math.abs((b.x-L.fx)*L.nz-(b.z-L.fz)*L.nx),k=lat>.15?(b.ladUp?1.1:-.7):(b.ladUp?.4:.9),dx=L.fx+L.nx*k-b.x,dz=L.fz+L.nz*k-b.z,l=Math.hypot(dx,dz);
  if(l<.05){o.x=0;o.z=0;}else{o.x=dx/l;o.z=dz/l;}}
function navDir(b,o){
  if(b.ladGoT>0){const L=b.ladGo;if(Math.hypot(b.x-L.fx,b.z-L.fz)<3.2&&(b.ladUp?b.y<L.y0+.7:b.y>L.y1-.7)){ladAim(b,o);return;}b.ladGoT=0;}   // on the way to a ladder: the cells against its wall are off the grid
  const ci=cellI(b.x),cj=cellJ(b.z),c=ci+cj*GW,D=b.dist;let cur=32767,cn=-1;
  for(let l=0;l<NL;l++){const n=c+l*NC;if(nh[n]!==NONE&&Math.abs(nh[n]-b.y)<1.1&&D[n]>=0&&D[n]<cur){cur=D[n];cn=n;}}
  let best=cur,bi=-1,bj=-1;
  for(let k=0;k<8;k++){const i=ci+NX[k],j=cj+NZ[k];if(i<0||j<0||i>=GW||j>=GH)continue;const nc=i+j*GW;
    if(k>=4&&cur<32767&&!(okAt(ci+NX[k]+cj*GW,b.y,1.1)&&okAt(ci+(cj+NZ[k])*GW,b.y,1.1)))continue;
    for(let l=0;l<NL;l++){const n=nc+l*NC,h=nh[n];if(h===NONE||Math.abs(h-b.y)>1.1)continue;const v=D[n];if(v<0||v>=best)continue;best=v;bi=i;bj=j;}}
  if(cn>=0){const lk=ladLink[cn];if(lk>=0&&D[lk]>=0&&D[lk]<best&&D[lk]+LADCOST<=cur){b.ladGo=LADDERS[ladIx[cn]];b.ladUp=nh[lk]>nh[cn];b.ladGoT=1;ladAim(b,o);return;}}   // the way on from here is the ladder
  let tx,tz;if(bi<0){tx=b.gx;tz=b.gz;}else{tx=-MX+bi+.5;tz=-MZ+bj+.5;}
  const dx=tx-b.x,dz=tz-b.z,l=Math.hypot(dx,dz);if(l<.08){o.x=0;o.z=0;}else{o.x=dx/l;o.z=dz/l;}
}

/* ================= EFFECTS ================= */
function cTex(s,draw){const c=document.createElement('canvas');c.width=c.height=s;draw(c.getContext('2d'),s);return new THREE.CanvasTexture(c);}
const smokeTex=cTex(64,g=>{for(let i=0;i<14;i++){const x=20+rand()*24,y=20+rand()*24,r=10+rand()*12,gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,'rgba(255,255,255,.35)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);}});
const holeTex=cTex(32,g=>{const gr=g.createRadialGradient(16,16,0,16,16,16);gr.addColorStop(0,'rgba(8,6,5,1)');gr.addColorStop(.3,'rgba(18,14,10,.95)');gr.addColorStop(.55,'rgba(70,58,46,.5)');gr.addColorStop(1,'rgba(70,58,46,0)');g.fillStyle=gr;g.fillRect(0,0,32,32);});
const scorchTex=cTex(128,g=>{for(let i=0;i<40;i++){const a=rand()*TAU,d=rand()*34,x=64+Math.cos(a)*d,y=64+Math.sin(a)*d,r=10+rand()*22,gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,'rgba(5,4,3,.5)');gr.addColorStop(1,'rgba(5,4,3,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);}});
const flareTex=cTex(64,g=>{const gr=g.createRadialGradient(32,32,0,32,32,30);gr.addColorStop(0,'rgba(255,255,235,1)');gr.addColorStop(.25,'rgba(255,200,90,.85)');gr.addColorStop(1,'rgba(255,120,20,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);
  g.strokeStyle='rgba(255,230,150,.9)';g.lineWidth=3;for(let i=0;i<6;i++){const a=i/6*TAU+.3;g.beginPath();g.moveTo(32,32);g.lineTo(32+Math.cos(a)*31,32+Math.sin(a)*31);g.stroke();}});
const flareMat=new THREE.MeshBasicMaterial({map:flareTex,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false});
// ---- batched particles: each family below is ONE draw call, no matter how many are alive ----
// Camera-facing quads (smoke, fire, blood drops). The output is premultiplied, so "additive" is just alpha 0 and smoke and fire share a call.
function makeBillboards(cap,texA,texB){
  const g=new THREE.InstancedBufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3));g.setIndex([0,1,2,0,2,3]);
  const off=new Float32Array(cap*3),par=new Float32Array(cap*4),col=new Float32Array(cap*3);      // par: size, rotation, alpha, additive 0/1
  const aOff=new THREE.InstancedBufferAttribute(off,3),aPar=new THREE.InstancedBufferAttribute(par,4),aCol=new THREE.InstancedBufferAttribute(col,3);
  for(const a of [aOff,aPar,aCol])a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aOff',aOff);g.setAttribute('aPar',aPar);g.setAttribute('aCol',aCol);g.instanceCount=cap;
  const m=new THREE.Mesh(g,new THREE.ShaderMaterial({uniforms:{mapA:{value:texA},mapB:{value:texB||texA},fogCol:{value:FOG},fogNear:{value:scene.fog.near},fogFar:{value:scene.fog.far}},
    transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    vertexShader:`attribute vec3 aOff;attribute vec4 aPar;attribute vec3 aCol;uniform float fogNear,fogFar;varying vec2 vUv;varying vec3 vCol;varying vec3 vP;
      void main(){float c=cos(aPar.y),s=sin(aPar.y);vec4 mv=viewMatrix*vec4(aOff,1.);mv.xy+=vec2(position.x*c-position.y*s,position.x*s+position.y*c)*aPar.x;
        gl_Position=projectionMatrix*mv;vUv=position.xy+.5;vCol=aCol;vP=vec3(aPar.z,aPar.w,smoothstep(fogNear,fogFar,-mv.z));}`,
    fragmentShader:`uniform sampler2D mapA,mapB;uniform vec3 fogCol;varying vec2 vUv;varying vec3 vCol;varying vec3 vP;
      void main(){vec4 t=mix(texture2D(mapA,vUv),texture2D(mapB,vUv),vP.y);float a=t.a*vP.x*(1.-vP.z*vP.y);if(a<.004)discard;
        gl_FragColor=vec4(mix(vCol*t.rgb,fogCol,vP.z*(1.-vP.y)),1.);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        gl_FragColor=vec4(gl_FragColor.rgb*a,a*(1.-vP.y));}`}));
  m.frustumCulled=false;m.renderOrder=4;scene.add(m);
  return {off,par,col,dirty:false,flush(){aOff.needsUpdate=aPar.needsUpdate=aCol.needsUpdate=true;this.dirty=false;}};
}
// tracers: one LineSegments buffer; fading is done through vertex colours (additive, so darker = fainter)
const TR_N=48,trPos=new Float32Array(TR_N*6),trCol=new Float32Array(TR_N*6),trT=new Float32Array(TR_N),trGeo=new THREE.BufferGeometry();
trGeo.setAttribute('position',new THREE.BufferAttribute(trPos,3).setUsage(THREE.DynamicDrawUsage));trGeo.setAttribute('color',new THREE.BufferAttribute(trCol,3).setUsage(THREE.DynamicDrawUsage));
{const l=new THREE.LineSegments(trGeo,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,fog:false}));l.frustumCulled=false;scene.add(l);}
let trI=0,trLive=false;
let recTr=null;   // set by the death-replay recorder, which logs every tracer as it is drawn
function tracer(ax,ay,az,bx_,by,bz,noRec){if(recTr&&!noRec&&recTr(ax,ay,az,bx_,by,bz))return;const i=trI++%TR_N,j=i*6;
  trPos[j]=ax;trPos[j+1]=ay;trPos[j+2]=az;trPos[j+3]=bx_;trPos[j+4]=by;trPos[j+5]=bz;trT[i]=.1;trLive=true;trGeo.attributes.position.needsUpdate=true;}
// debris chips: one InstancedMesh with a colour per instance. kinds: 0 stone chips, 1 blood, 2 sparks, 3 wood splinters, 4 dirt
const PART_N=200,PCOL=[0xcdb994,0x9e1010,0xffd870,0x9a7040,0x6b5c48].map(h=>new THREE.Color(h)),parts=[],partM=(()=>{
  const g=new THREE.BoxGeometry(.045,.045,.045);g.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3));
  const m=new THREE.InstancedMesh(g,new THREE.MeshBasicMaterial({vertexColors:true}),PART_N),z=new THREE.Matrix4().makeScale(0,0,0);
  for(let i=0;i<PART_N;i++){m.setMatrixAt(i,z);m.setColorAt(i,PCOL[0]);parts.push({t:0,x:0,y:0,z:0,vx:0,vy:0,vz:0});}
  m.frustumCulled=false;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(m);return m;})();
let pI=0,partLive=false;
function burst(x,y,z,kind,n,pow){pow=pow||1;for(let c=0;c<n;c++){const i=pI++%PART_N,p=parts[i];partM.setColorAt(i,PCOL[kind]);p.x=x;p.y=y;p.z=z;p.t=.3+rand()*.35;
  p.vx=(rand()-.5)*4.5*pow;p.vy=(rand()*3.6+.4)*pow;p.vz=(rand()-.5)*4.5*pow;}partM.instanceColor.needsUpdate=true;partLive=true;}
// smoke / dust / fire puffs
const PUFF_N=170,pf=makeBillboards(PUFF_N,smokeTex,fireTex),puffs=[],PC=new THREE.Color();for(let i=0;i<PUFF_N;i++)puffs.push({t:0,life:1,vx:0,vy:0,vz:0,s0:1,s1:2,a:1,rs:0,dr:0,soft:false,rot:0});
let sI=0;
// o: life, s0→s1 size, a opacity, col, v*, fire (additive), rs spin, dr drag, soft (fade in as well as out: for lingering smoke)
function puff(x,y,z,o){const i=sI++%PUFF_N,p=puffs[i],j=i*3,k=i*4;pf.off[j]=x;pf.off[j+1]=y;pf.off[j+2]=z;p.t=p.life=o.life;p.vx=o.vx||0;p.vy=o.vy||0;p.vz=o.vz||0;p.s0=o.s0;p.s1=o.s1;p.a=o.a;p.rs=o.rs||0;p.dr=o.dr||0;p.soft=!!o.soft;p.rot=rand()*TAU;
  PC.setHex(o.col||0xffffff);pf.col[j]=PC.r;pf.col[j+1]=PC.g;pf.col[j+2]=PC.b;pf.par[k]=o.s0;pf.par[k+1]=p.rot;pf.par[k+2]=o.soft?0:o.a;pf.par[k+3]=o.fire?1:0;pf.dirty=true;}
function updFx(dt){               // advance tracers, debris and puffs; upload each buffer once
  if(trLive){trLive=false;for(let i=0;i<TR_N;i++){if(trT[i]<=0)continue;trT[i]-=dt;const f=Math.max(0,trT[i]/.1)*.9,j=i*6;
    trCol[j]=trCol[j+3]=f;trCol[j+1]=trCol[j+4]=f*.91;trCol[j+2]=trCol[j+5]=f*.66;if(trT[i]>0)trLive=true;}trGeo.attributes.color.needsUpdate=true;}
  if(partLive){partLive=false;const a=partM.instanceMatrix.array;for(let i=0;i<PART_N;i++){const p=parts[i];if(p.t<=0)continue;p.t-=dt;p.vy-=12*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
    const o=i*16,s=p.t>0&&p.y>=0?1:0;if(!s)p.t=0;else partLive=true;a[o]=a[o+5]=a[o+10]=s;a[o+12]=p.x;a[o+13]=p.y;a[o+14]=p.z;}partM.instanceMatrix.needsUpdate=true;}
  let any=pf.dirty;for(let i=0;i<PUFF_N;i++){const p=puffs[i];if(p.t<=0)continue;any=true;p.t-=dt;const j=i*3,k=i*4;if(p.t<=0){pf.par[k]=0;continue;}
    const q=1-p.t/p.life;if(p.dr){const f=Math.max(0,1-p.dr*dt);p.vx*=f;p.vy*=f;p.vz*=f;}
    pf.off[j]+=p.vx*dt;pf.off[j+1]+=p.vy*dt;pf.off[j+2]+=p.vz*dt;p.rot+=p.rs*dt;
    pf.par[k]=lerp(p.s0,p.s1,Math.sqrt(q));pf.par[k+1]=p.rot;pf.par[k+2]=p.soft?p.a*Math.min(1,q*9)*Math.pow(1-q,1.3):p.a*(1-q)*(1-q);}
  if(any)pf.flush();
}
// grenade smoke: a dust ring racing along the ground, then a column that keeps billowing, rises and drifts downwind
const smokeEm=[];
function smokeCloud(x,y,z){smokeEm.push({x,y,z,t:2.6,acc:0});
  for(let i=0;i<10;i++){const a=i/10*TAU+rand()*.4;puff(x,y+.25,z,{life:1.5+rand()*.6,s0:.8,s1:3.2,a:.4,col:0xa89a84,vx:Math.cos(a)*3.2,vz:Math.sin(a)*3.2,vy:.25,dr:2.2,rs:(rand()-.5)*1.2,soft:1});}}
function updSmoke(dt){for(let i=smokeEm.length-1;i>=0;i--){const e=smokeEm[i];e.t-=dt;e.acc+=dt;const age=2.6-e.t;
  while(e.acc>.1){e.acc-=.1;const r=(.3+age*.5)*rand(),a=rand()*TAU,g=70+rand()*40|0;
    puff(e.x+Math.cos(a)*r,e.y+.4+rand()*.8+age*.5,e.z+Math.sin(a)*r,{life:3.4+rand()*2,s0:1.1+rand()*.5,s1:4.4+rand()*2,a:.52,col:(g<<16)|(g<<8)|g,
      vx:.45+(rand()-.5)*.9,vy:.9+rand()*1.1,vz:.2+(rand()-.5)*.9,dr:.55,rs:(rand()-.5)*.9,soft:1});}
  if(e.t<=0)smokeEm.splice(i,1);}}
// scorch marks and blade scratches: a small pool of single quads
const decals=[];{const g=new THREE.PlaneGeometry(1,1);for(let i=0;i<30;i++){const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:holeTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));m.visible=false;m.renderOrder=2;scene.add(m);decals.push(m);}}
let dI=0;const ZAX=new THREE.Vector3(0,0,1),NV=new THREE.Vector3();
function addDecal(x,y,z,nx,ny,nz,size,scorch){const m=decals[dI++%decals.length];NV.set(nx,ny,nz);m.quaternion.setFromUnitVectors(ZAX,NV);m.rotateZ(rand()*TAU);
  m.position.set(x+nx*.012,y+ny*.012,z+nz*.012);m.scale.setScalar(size);m.material.map=scorch?scorchTex:holeTex;m.visible=true;}
// Bullet holes look different per surface and stay for the whole match: one instanced mesh per surface type,
// so thousands of them cost four draw calls.
function holeTexOf(kind){return cTex(64,g=>{const C=32,rg=(r1,stops)=>{const gr=g.createRadialGradient(C,C,0,C,C,r1);for(const s of stops)gr.addColorStop(s[0],s[1]);g.fillStyle=gr;g.fillRect(0,0,64,64);};
  if(kind===0){      // stone / plaster: pale chipped crater, dark core, hairline cracks
    rg(30,[[0,'rgba(215,200,170,0)'],[.3,'rgba(215,200,170,.85)'],[.7,'rgba(190,172,140,.55)'],[1,'rgba(190,172,140,0)']]);
    g.strokeStyle='rgba(40,30,20,.6)';g.lineWidth=1;for(let i=0;i<5;i++){const a=rand()*TAU,l=16+rand()*12;g.beginPath();g.moveTo(C+Math.cos(a)*6,C+Math.sin(a)*6);g.lineTo(C+Math.cos(a+.2)*l,C+Math.sin(a+.2)*l);g.stroke();}
    rg(11,[[0,'rgba(10,8,6,1)'],[.6,'rgba(25,18,12,.95)'],[1,'rgba(25,18,12,0)']]);
  }else if(kind===1){ // metal: clean punch, bright bare-metal rim, dent shadow
    rg(30,[[0,'rgba(0,0,0,0)'],[.45,'rgba(0,0,0,.35)'],[1,'rgba(0,0,0,0)']]);
    rg(17,[[0,'rgba(0,0,0,0)'],[.5,'rgba(0,0,0,0)'],[.62,'rgba(235,238,242,.95)'],[.9,'rgba(150,155,160,.6)'],[1,'rgba(150,155,160,0)']]);
    rg(10,[[0,'rgba(0,0,0,1)'],[.8,'rgba(8,8,10,1)'],[1,'rgba(8,8,10,0)']]);
  }else if(kind===2){ // wood: ragged hole with pale splinters along the grain
    g.strokeStyle='rgba(225,195,140,.9)';g.lineCap='round';for(let i=0;i<14;i++){const x=C+(rand()-.5)*16,l=8+rand()*18,up=rand()<.5?-1:1;g.lineWidth=1+rand()*2;g.beginPath();g.moveTo(x,C+up*3);g.lineTo(x+(rand()-.5)*5,C+up*l);g.stroke();}
    rg(10,[[0,'rgba(12,8,4,1)'],[.7,'rgba(35,22,10,.95)'],[1,'rgba(35,22,10,0)']]);
  }else{             // ground: shallow crater with a kicked-up dust halo
    rg(31,[[0,'rgba(0,0,0,0)'],[.35,'rgba(205,190,160,.5)'],[.8,'rgba(205,190,160,.2)'],[1,'rgba(205,190,160,0)']]);
    rg(14,[[0,'rgba(20,15,10,.95)'],[.55,'rgba(45,35,25,.8)'],[1,'rgba(45,35,25,0)']]);}
});}
const HOLE_CAP=500,HK={stone:0,metal:1,wood:2,ground:3,sand:3},HSZ=[[.15,.1],[.07,.04],[.12,.07],[.2,.1]],HD=new THREE.Object3D();
const holes=[0,1,2,3].map(k=>{const m=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:holeTexOf(k),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),HOLE_CAP);
  m.count=0;m.frustumCulled=false;m.renderOrder=2;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(m);return {m,n:0};});
function addHole(mat,x,y,z,nx,ny,nz){const k=HK[mat]===undefined?0:HK[mat],h=holes[k],off=.011+rand()*.006;NV.set(nx,ny,nz);HD.quaternion.setFromUnitVectors(ZAX,NV);HD.rotateZ(rand()*TAU);
  HD.position.set(x+nx*off,y+ny*off,z+nz*off);HD.scale.setScalar(HSZ[k][0]+rand()*HSZ[k][1]);HD.updateMatrix();h.m.setMatrixAt(h.n%HOLE_CAP,HD.matrix);h.n++;h.m.count=Math.min(HOLE_CAP,h.n);h.m.instanceMatrix.needsUpdate=true;}
// Spent casings: thrown out of the gun, bounce off whatever they hit (with a sound that depends on the surface) and stay where they land.
const CAS_CAP=[70,24],cases=[[],[]],casN=[0,0],casM=[new THREE.InstancedMesh(new THREE.CylinderGeometry(.009,.009,.03,6),sm(0xc9a04a,.35,.7),CAS_CAP[0]),
  new THREE.InstancedMesh(new THREE.CylinderGeometry(.013,.013,.058,8),sm(0xa32a20,.55,.1),CAS_CAP[1])];   // 0: brass, 1: shotgun shell
for(const m of casM){m.count=0;m.frustumCulled=false;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(m);}
function ejectCasing(kind,x,y,z,vx,vy,vz,delay){
  const i=casN[kind]++%CAS_CAP[kind],c=cases[kind][i]||(cases[kind][i]={});
  c.x=x;c.y=y;c.z=z;c.vx=vx;c.vy=vy;c.vz=vz;c.rx=rand()*TAU;c.ry=rand()*TAU;c.rz=rand()*TAU;c.sx=(rand()-.5)*40;c.sz=(rand()-.5)*40;c.delay=delay||0;c.age=0;c.on=true;
  HD.position.set(x,y,z);HD.rotation.set(c.rx,c.ry,c.rz);HD.scale.setScalar(c.delay?0:1);HD.updateMatrix();casM[kind].setMatrixAt(i,HD.matrix);casM[kind].count=Math.min(CAS_CAP[kind],casN[kind]);casM[kind].instanceMatrix.needsUpdate=true;
}
function updCases(dt){
  for(let k=0;k<2;k++){const list=cases[k],m=casM[k];let dirty=false;
    for(let i=0;i<list.length;i++){const c=list[i];if(!c||!c.on)continue;if(c.delay>0){c.delay-=dt;if(c.delay>0)continue;}
      c.age+=dt;const px=c.x,py=c.y,pz=c.z;c.vy-=16*dt;c.x+=c.vx*dt;c.y+=c.vy*dt;c.z+=c.vz*dt;c.rx+=c.sx*dt;c.rz+=c.sz*dt;
      let dx=c.x-px,dy=c.y-py,dz=c.z-pz;const L=Math.hypot(dx,dy,dz);
      if(L>1e-5){dx/=L;dy/=L;dz/=L;const t=rayWorld(px,py,pz,dx,dy,dz,L+.012);
        if(t<L+.012){const hb=rayB,q=Math.max(0,t-.012);hitNormal(hb,px+dx*t,py+dy*t,pz+dz*t,HN);c.x=px+dx*q;c.y=py+dy*q;c.z=pz+dz*q;
          const vn=c.vx*HN.x+c.vy*HN.y+c.vz*HN.z;
          if(vn<0){c.vx-=1.45*vn*HN.x;c.vy-=1.45*vn*HN.y;c.vz-=1.45*vn*HN.z;c.vx*=.72;c.vz*=.72;c.sx*=.6;c.sz*=.6;   // bounce: lose energy, keep some spin
            if(-vn>1)sCaseHit(k,hb?hb.mat:'stone',c.x,c.y,c.z,-vn);
            if(HN.y>.5&&-vn<1.3&&Math.hypot(c.vx,c.vz)<1.2){c.on=false;c.rx=PI/2;c.rz=0;}}}}                         // too slow to bounce again: lie flat
      if(c.age>6)c.on=false;
      HD.position.set(c.x,c.y,c.z);HD.rotation.set(c.rx,c.ry,c.rz);HD.scale.setScalar(1);HD.updateMatrix();m.setMatrixAt(i,HD.matrix);dirty=true;}
    if(dirty)m.instanceMatrix.needsUpdate=true;}
}
function clearMarks(){for(const h of holes){h.n=0;h.m.count=0;}for(const d of decals)d.visible=false;for(let k=0;k<2;k++){casN[k]=0;casM[k].count=0;cases[k].length=0;}smokeEm.length=0;}
function hitNormal(b,x,y,z,o){if(!b){o.set(0,1,0);return;}const e=.003;
  if(Math.abs(x-b.x0)<e)o.set(-1,0,0);else if(Math.abs(x-b.x1)<e)o.set(1,0,0);else if(Math.abs(y-b.y1)<e)o.set(0,1,0);else if(Math.abs(y-b.y0)<e)o.set(0,-1,0);else if(Math.abs(z-b.z0)<e)o.set(0,0,-1);else o.set(0,0,1);}
const dust=new THREE.Points((()=>{const g=new THREE.BufferGeometry(),a=new Float32Array(900);for(let i=0;i<900;i++)a[i]=(rand()-.5)*30;g.setAttribute('position',new THREE.BufferAttribute(a,3));return g;})(),
  new THREE.PointsMaterial({color:0xffe2b0,size:.05,transparent:true,opacity:.5,depthWrite:false}));dust.frustumCulled=false;scene.add(dust);

/* ================= BLOOD ================= */
// Pure eye-candy, driven by events every client already sees (shots, hits, deaths), so none of it needs networking.
function drawBlood(g,S,kind,c0,c1){   // kind 0: splat, 1: wall splat that runs down, 2: pool
  const k=S/128,C=S/2,blob=(x,y,r,a)=>{const gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,'rgba('+c0+','+a+')');gr.addColorStop(.72,'rgba('+c1+','+a*.92+')');gr.addColorStop(1,'rgba('+c1+',0)');g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();};
  if(kind===2){for(let i=0;i<18;i++){const a=rand()*TAU,d=rand()*22*k;blob(C+Math.cos(a)*d,C+Math.sin(a)*d,(20+rand()*16)*k,.95);}return;}
  for(let i=0;i<9;i++){const a=rand()*TAU,d=rand()*13*k;blob(C+Math.cos(a)*d,C+Math.sin(a)*d,(9+rand()*13)*k,.96);}
  g.lineCap='round';
  for(let i=0;i<15;i++){const a=rand()*TAU,d0=(12+rand()*8)*k,d1=(28+rand()*27)*k;g.strokeStyle='rgba('+c1+',.85)';g.lineWidth=(1.2+rand()*2.8)*k;
    g.beginPath();g.moveTo(C+Math.cos(a)*d0,C+Math.sin(a)*d0);g.lineTo(C+Math.cos(a)*d1,C+Math.sin(a)*d1);g.stroke();blob(C+Math.cos(a)*(d1+3*k),C+Math.sin(a)*(d1+3*k),(1.5+rand()*4)*k,.9);}
  if(kind===1)for(let i=0;i<5;i++){const x=C+(rand()-.5)*40*k,len=(22+rand()*36)*k,w=(2+rand()*3)*k,gr=g.createLinearGradient(0,C,0,C+len);
    gr.addColorStop(0,'rgba('+c1+',.9)');gr.addColorStop(1,'rgba('+c1+',.15)');g.fillStyle=gr;g.fillRect(x-w/2,C,w,len);blob(x,C+len,w*.9,.85);}
}
// Blood decals: one InstancedMesh per texture variant (3 splats, 2 wall splats, 2 pools) = at most 7 draw calls for all of them.
const BCAP=34,bVar=[[],[],[]];
for(const kind of [0,0,0,1,1,2,2]){const m=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:cTex(128,g=>drawBlood(g,128,kind,'62,2,2','104,6,6')),transparent:true,opacity:.95,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}),BCAP);
  m.count=0;m.frustumCulled=false;m.renderOrder=3;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(m);bVar[kind].push({m,n:0,rec:[],live:false});}
const BN=new THREE.Vector3();
function bloodWrite(v,i,d,sx,sy,y){HD.position.set(d.px,y,d.pz);HD.quaternion.set(d.qx,d.qy,d.qz,d.qw);HD.scale.set(sx,sy,1);HD.updateMatrix();v.m.setMatrixAt(i,HD.matrix);}
function bloodDecal(x,y,z,nx,ny,nz,size,kind,delay,grow){
  const vs=bVar[kind],v=vs[rand()*vs.length|0],i=v.n++%BCAP,d=v.rec[i]||(v.rec[i]={}),off=.014+rand()*.008;
  NV.set(nx,ny,nz);HD.quaternion.setFromUnitVectors(ZAX,NV);if(kind!==1)HD.rotateZ(rand()*TAU);const q=HD.quaternion;d.qx=q.x;d.qy=q.y;d.qz=q.z;d.qw=q.w;
  d.px=x+nx*off;d.py=y+ny*off;d.pz=z+nz*off;d.on=true;d.age=0;d.delay=delay||0;d.size=Math.max(.15,size);d.kind=kind;d.grow=grow||.14;
  bloodWrite(v,i,d,0,0,d.py);v.m.count=Math.min(BCAP,v.n);v.m.instanceMatrix.needsUpdate=true;v.live=true;
}
// Blood drops: one billboard batch; each drop is traced against the world every frame and splats where it lands.
const DROP_N=120,dp=makeBillboards(DROP_N,cTex(32,g=>{const gr=g.createRadialGradient(16,16,0,16,16,15);gr.addColorStop(0,'rgba(125,6,6,1)');gr.addColorStop(.6,'rgba(96,4,4,.95)');gr.addColorStop(1,'rgba(96,4,4,0)');g.fillStyle=gr;g.fillRect(0,0,32,32);})),drops=[];
for(let i=0;i<DROP_N;i++){drops.push({t:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,splat:false});dp.col[i*3]=dp.col[i*3+1]=dp.col[i*3+2]=1;dp.par[i*4+2]=1;}
let drI=0,dropLive=false;
function bloodSpray(x,y,z,dx,dy,dz,n,pow){   // droplets thrown mostly along (dx,dy,dz)
  for(let c=0;c<n;c++){const i=drI++%DROP_N,d=drops[i],sp=(1.2+rand()*4.2)*pow*(rand()<.28?-.45:1);
    d.x=x;d.y=y;d.z=z;d.vx=dx*sp+(rand()-.5)*2.4*pow;d.vy=dy*sp+rand()*2.8*pow+.3;d.vz=dz*sp+(rand()-.5)*2.4*pow;d.t=.5+rand()*1;d.splat=rand()<.6;dp.par[i*4]=.035+rand()*.06;const j=i*3;dp.off[j]=x;dp.off[j+1]=y;dp.off[j+2]=z;}
  dropLive=true;
}
function bloodHit(x,y,z,dx,dy,dz,head){      // a bullet or blade hit a body at (x,y,z) travelling along (dx,dy,dz)
  bloodSpray(x,y,z,dx,dy,dz,head?18:10,head?1.5:1);burst(x,y,z,1,head?8:4);
  puff(x,y,z,{life:head?.55:.32,s0:.2,s1:head?1.4:.75,a:.55,col:0x7a0c0c,vx:dx*.8,vy:.3,vz:dz*.8});
  const t=rayWorld(x+dx*.35,y+dy*.35,z+dz*.35,dx,dy,dz,3.4);   // through-and-through: splatter the wall or floor just behind
  if(t>.02&&t<3.4&&!(rayB&&rayB.barrel)){const q=t+.35,hx=x+dx*q,hy=y+dy*q,hz=z+dz*q;hitNormal(rayB,hx,hy,hz,BN);
    bloodDecal(hx,hy,hz,BN.x,BN.y,BN.z,(head?1:.65)*(1.15-t*.18)+rand()*.3,BN.y>.5?0:1);}
  const sp=spat(x,y,z);if(sp.d<22)sNoise(sp.vol*.35,.07,head?900:500,{type:'bandpass',q:.8,pan:sp.pan});
}
let deathCam=0,deathRoll=1;
function bloodDeath(v,head,boom,dx,dz){      // v just died, pushed along (dx,dz)
  const cy=v.y+(head?1.6:1.15);
  bloodSpray(v.x,cy,v.z,dx,.25,dz,boom?30:head?22:12,boom?1.8:1.2);
  puff(v.x,cy,v.z,{life:.6,s0:.3,s1:boom?2.2:1.3,a:.5,col:0x7a0c0c,vy:.5});
  const fall=v.fall||1,fx=-Math.sin(v.yaw),fz=-Math.cos(v.yaw),ex=v.x+dx*(v.dThrow||0),ez=v.z+dz*(v.dThrow||0);   // where the body ends up
  v.floorY=v.y+.6-rayWorld(ex,v.y+.6,ez,0,-1,0,40);
  const px=ex-fx*.9*fall,pz=ez-fz*.9*fall,py=v.floorY+1-rayWorld(px,v.floorY+1,pz,0,-1,0,40);
  bloodDecal(px,py,pz,0,1,0,1.2+rand()*.6,2,.9,7);        // pool spreading under the torso once the body is down
  v.bleedT=1.6;v.bleedA=0;
}
const goreEl=$('gore'),goreImg=[1,0,1].map(kind=>{const c=document.createElement('canvas');c.width=c.height=256;drawBlood(c.getContext('2d'),256,kind,'120,0,0','165,8,8');return c.toDataURL();});
function screenBlood(n,big){                 // splatter on the player's own screen
  for(let i=0;i<n;i++){const el=document.createElement('i'),s=(big?330:180)+rand()*(big?260:190),side=rand()*4|0;let x=rand()*100,y=rand()*100;
    if(side===0)x=rand()*17;else if(side===1)x=83+rand()*17;else if(side===2)y=rand()*18;else y=82+rand()*18;
    el.style.cssText='left:'+x.toFixed(1)+'%;top:'+y.toFixed(1)+'%;width:'+(s|0)+'px;height:'+(s|0)+'px;background-image:url('+goreImg[rand()*goreImg.length|0]+');animation-duration:'+(big?4.2:2.8)+'s';
    goreEl.appendChild(el);setTimeout(()=>el.remove(),big?4300:2900);}
  while(goreEl.children.length>10)goreEl.firstChild.remove();
}
function clearBlood(){for(const vs of bVar)for(const v of vs){v.n=0;v.m.count=0;v.live=false;for(const d of v.rec)if(d)d.on=false;}
  for(let i=0;i<DROP_N;i++){drops[i].t=0;dp.par[i*4]=0;}dp.flush();dropLive=false;goreEl.textContent='';deathCam=0;}
function updBlood(dt){
  for(const vs of bVar)for(const v of vs){if(!v.live)continue;v.live=false;
    for(let i=0;i<v.rec.length;i++){const d=v.rec[i];if(!d||!d.on)continue;v.live=true;if(d.delay>0){d.delay-=dt;if(d.delay>0)continue;}
      d.age+=dt;const k=Math.min(1,d.age/d.grow),s=d.size*(.22+.78*(1-(1-k)*(1-k)));
      if(d.kind===1){const run=Math.min(1,d.age/3.5),sy=s*(1+run*.45);bloodWrite(v,i,d,s,sy,d.py-(sy-s)*.5);if(k>=1&&run>=1)d.on=false;}   // wall blood slowly runs down
      else{bloodWrite(v,i,d,s,s,d.py);if(k>=1)d.on=false;}}
    v.m.instanceMatrix.needsUpdate=true;}
  if(dropLive){dropLive=false;for(let i=0;i<DROP_N;i++){const d=drops[i];if(d.t<=0)continue;d.t-=dt;const px=d.x,py=d.y,pz=d.z;d.vy-=14*dt;d.x+=d.vx*dt;d.y+=d.vy*dt;d.z+=d.vz*dt;
      let dx=d.x-px,dy=d.y-py,dz=d.z-pz;const L=Math.hypot(dx,dy,dz);
      if(L>1e-5){dx/=L;dy/=L;dz/=L;const t=rayWorld(px,py,pz,dx,dy,dz,L);
        if(t<L){if(d.splat&&!(rayB&&rayB.barrel)){const hx=px+dx*t,hy=py+dy*t,hz=pz+dz*t;hitNormal(rayB,hx,hy,hz,BN);bloodDecal(hx,hy,hz,BN.x,BN.y,BN.z,.1+rand()*.24,BN.y>.5?0:1);}d.t=0;}}
      const j=i*3;if(d.t<=0)dp.par[i*4]=0;else{dropLive=true;dp.off[j]=d.x;dp.off[j+1]=d.y;dp.off[j+2]=d.z;}}
    dp.flush();}
}

/* ================= AUDIO ================= */
// Everything is synthesised with WebAudio (no sample files): layered noise and tone bursts shaped like the real sounds.
let AC=null,master=null,verb=null,nbuf=null,drive=null,sCollect=null,reloadNodes=[],shotTok=14,impTok=6;
function initAudio(){if(AC)return;try{
  AC=new (window.AudioContext||window.webkitAudioContext)();const SR=AC.sampleRate;
  const comp=AC.createDynamicsCompressor();comp.threshold.value=-14;comp.ratio.value=5;comp.attack.value=.002;comp.release.value=.18;comp.connect(AC.destination);
  master=AC.createGain();master.gain.value=.9;master.connect(comp);
  nbuf=AC.createBuffer(1,SR*2,SR);const d=nbuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=rand()*2-1;
  // outdoor tail: a diffuse decay plus a few hard slap-backs off the surrounding walls
  const len=Math.floor(SR*2.4),ir=AC.createBuffer(2,len,SR);
  for(let c=0;c<2;c++){const x=ir.getChannelData(c);for(let i=0;i<len;i++)x[i]=(rand()*2-1)*Math.pow(1-i/len,3.4)*.7;
    for(const tap of [.07,.13,.21,.34,.52]){const i0=Math.floor((tap+(c?.011:0))*SR),a=.9*Math.pow(1-tap/.7,1.5);for(let i=0;i<220;i++)x[i0+i]+=(rand()*2-1)*a*(1-i/220);}}
  verb=AC.createConvolver();verb.buffer=ir;const vf=AC.createBiquadFilter();vf.type='lowpass';vf.frequency.value=3200;const vg=AC.createGain();vg.gain.value=.4;verb.connect(vf);vf.connect(vg);vg.connect(master);
  // shared saturation stage: gives gunshots their bite and glues overlapping shots together
  const sh=AC.createWaveShaper(),cv=new Float32Array(1024);for(let i=0;i<1024;i++)cv[i]=Math.tanh((i/512-1)*3.2);sh.curve=cv;
  drive=AC.createGain();drive.gain.value=1.6;const dg=AC.createGain();dg.gain.value=.55;drive.connect(sh);sh.connect(dg);dg.connect(master);
  const a=AC.createBufferSource();a.buffer=nbuf;a.loop=true;const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=300;const g=AC.createGain();g.gain.value=.05;a.connect(f);f.connect(g);g.connect(master);a.start();
}catch(e){AC=null;}}
function sOut(node,o){let n=node;if(o.pan&&AC.createStereoPanner){const p=AC.createStereoPanner();p.pan.value=clamp(o.pan,-1,1);n.connect(p);n=p;}
  n.connect(o.drive?drive:master);if(o.rev){const s=AC.createGain();s.gain.value=o.rev;n.connect(s);s.connect(verb);}}
// o: {at: delay s, pan, rev: reverb send, type/q/f1: filter shape and sweep target, drive: saturate}
function sNoise(vol,dur,freq,o){if(!AC||vol<.008)return;o=o||{};const t=AC.currentTime+(o.at||0),s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();
  s.buffer=nbuf;s.loop=true;f.type=o.type||'lowpass';f.frequency.setValueAtTime(Math.max(30,freq),t);if(o.f1)f.frequency.exponentialRampToValueAtTime(Math.max(30,o.f1),t+dur);f.Q.value=o.q||.7;
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0008,t+dur);s.connect(f);f.connect(g);sOut(g,o);s.start(t,rand()*1.5);s.stop(t+dur+.03);if(sCollect)sCollect.push(s);}
function sTone(f0,f1,dur,vol,o){if(!AC||vol<.008)return;o=o||{};const t=AC.currentTime+(o.at||0),os=AC.createOscillator(),g=AC.createGain();os.type=o.type||'sine';
  os.frequency.setValueAtTime(f0,t);if(f1!==f0)os.frequency.exponentialRampToValueAtTime(f1,t+dur);g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0008,t+dur);
  os.connect(g);sOut(g,o);os.start(t);os.stop(t+dur+.03);if(sCollect)sCollect.push(os);}
function sPing(f,dur,vol,o){o=o||{};sTone(f,f,dur,vol,o);sTone(f*2.76,f*2.76,dur*.7,vol*.5,o);if(f<3300)sTone(f*5.4,f*5.4,dur*.45,vol*.25,o);}   // struck metal: inharmonic partials
function sClack(at,vol,pan,f){f=f||3000;sNoise(vol,.022,f,{type:'bandpass',q:3,at,pan});sNoise(vol*.7,.035,f*.28,{type:'bandpass',q:1.5,at,pan});sPing(f*1.3,.045,vol*.22,{at,pan});}   // sharp mechanical click
function sScrape(at,dur,vol,f0,f1,pan){sNoise(vol,dur,f0,{type:'bandpass',q:2,f1,at,pan});}                                                                            // metal sliding on metal
function sThunk(at,vol,pan){sNoise(vol,.06,420,{type:'lowpass',at,pan});sTone(160,90,.06,vol*.8,{at,pan});sClack(at+.012,vol*.5,pan,2200);}                           // something heavy seating
function sClick(at,f,vol){sClack(at,vol||.09,0,2000+f*3);}
function spat(x,y,z){const cp=camera.position,dx=x-cp.x,dy=y-cp.y,dz=z-cp.z,d=Math.hypot(dx,dy,dz),cy=camera.rotation.y;
  return {vol:1/(1+d*d*.006),pan:d>.5?(dx*Math.cos(cy)-dz*Math.sin(cy))/d*.85:0,d};}
// per weapon: crack cutoff, body cutoff, body length, thump pitch, thump length, tail amount, loudness, delay to the action cycling
const GUN={pistol:{hp:1800,bf:1700,bd:.12,tf:170,td:.09,rev:.5,g:.85,act:.06},smg:{hp:2400,bf:2300,bd:.085,tf:200,td:.06,rev:.4,g:.7,act:.035},
  rifle:{hp:1500,bf:1400,bd:.15,tf:140,td:.12,rev:.65,g:1,act:.05},shotgun:{hp:700,bf:800,bd:.26,tf:95,td:.22,rev:.85,g:1.15,act:0},sniper:{hp:900,bf:1000,bd:.3,tf:80,td:.28,rev:1,g:1.25,act:0}};
function sShot(key,vol,pan,d){            // d: distance to the shooter (0 = own gun). Far shots arrive late, duller and with more tail.
  const s=GUN[key];if(!AC||!s||vol<.01)return;d=d||0;const far=clamp(d/60,0,1),v=vol*s.g,at=d/340,bf=lerp(s.bf,s.bf*.35,far);
  sNoise(v*.55*(1-far*.8),.018,s.hp,{type:'highpass',pan,at});                                         // crack
  sNoise(v*.9,s.bd,bf,{f1:bf*.22,pan,at,rev:s.rev*(.6+far),drive:1});                                  // body
  sNoise(v*.4,s.bd*.7,s.bf*1.6,{type:'bandpass',q:.6,f1:s.bf*.5,pan,at});
  sTone(s.tf,38,s.td,v*.8,{pan,at});                                                                   // thump
  sNoise(v*.16,s.bd*1.6,s.bf*.5,{f1:200,pan:-pan*.5,at:at+.11+far*.08,rev:.5});                        // slap-back echo
  if(s.act&&d<12){sClack(at+s.act,v*.12,pan,3200);sClack(at+s.act+.035,v*.09,pan,2400);}               // bolt cycling
}
function sCancelReload(){for(const n of reloadNodes){try{n.stop();}catch(e){}}reloadNodes=[];}
function sPump(at){sScrape(at,.07,.13,900,600);sClack(at+.06,.17,0,1700);sScrape(at+.17,.06,.13,650,1000);sClack(at+.22,.18,0,2100);}
function sBolt(at){sClack(at,.13,0,2600);sScrape(at+.1,.13,.11,1400,700);sClack(at+.25,.13,0,1900);sScrape(at+.4,.12,.11,700,1500);sClack(at+.54,.15,0,2300);}
function sReload(key,R){                  // R: reload time. Scheduled sounds are collected so switching weapons can cancel them.
  sCancelReload();if(!AC)return;sCollect=reloadNodes=[];
  if(key==='shotgun'){for(let i=0;i<4;i++){const t=.3+i*.42;sScrape(t,.07,.1,900,1500);sThunk(t+.08,.13);}sPump(R-.55);}                 // shells in one by one, then pump
  else if(key==='sniper'){sBolt(.18);sScrape(.95,.12,.09,1600,900);sThunk(1.55,.16);sScrape(R-.72,.14,.11,700,1500);sClack(R-.56,.15,0,2100);sClack(R-.4,.13,0,3000);}
  else{const light=key==='pistol';
    sClack(R*.07,.12,0,3400);sScrape(R*.1,.13,.1,1900,800);                 // mag release, mag sliding out
    sThunk(R*.52,light?.13:.17);sClack(R*.55,.12,0,2800);                   // fresh mag seats
    if(light){sClack(R*.82,.16,0,2500);sPing(1900,.05,.03,{at:R*.82});}     // slide snaps forward
    else{sScrape(R*.78,.07,.12,1200,700);sClack(R*.8,.15,0,1900);sClack(R*.88,.17,0,2500);}}   // charging handle back, then forward
  sCollect=null;
}
function sDry(){sClack(0,.12,0,3600);sPing(2600,.03,.02);}
function sDraw(){sNoise(.1,.16,900,{f1:300});sClack(.07,.07,0,2400);sClack(.16,.09,0,3000);}
function sStep(vol,pan){sNoise(vol*1.1,.055,170+rand()*60,{pan});sNoise(vol*.5,.04,1500+rand()*900,{type:'bandpass',q:.9,pan,at:.012});}             // heel thump + grit
function sImpact(mat,x,y,z){              // bullet striking a surface; the sound depends on what it hit
  if(impTok<1)return;const sp=spat(x,y,z);if(sp.d>32)return;impTok--;const v=sp.vol*.5,pan=sp.pan,at=sp.d/340;
  if(mat==='metal'){sPing(1300+rand()*1500,.14,v*.3,{pan,at});sNoise(v*.5,.03,4500,{type:'highpass',pan,at});if(rand()<.35)sTone(3200+rand()*1200,900,.28,v*.12,{pan,at:at+.02});}
  else if(mat==='wood'){sNoise(v*.8,.05,500,{pan,at});sNoise(v*.4,.04,950,{type:'bandpass',q:2,pan,at});}
  else if(mat==='sand')sNoise(v*.7,.09,380,{pan,at});
  else{sNoise(v*.7,.035,2600,{type:'highpass',pan,at});sNoise(v*.6,.09,700,{f1:200,pan,at});if(rand()<.2)sTone(2600+rand()*1500,800,.3,v*.1,{pan,at:at+.02});}
}
function sCaseHit(kind,mat,x,y,z,v){       // a casing bouncing: brass rings on metal, ticks on stone, thuds on wood; shotgun shells are hollow plastic
  if(impTok<.5)return;const sp=spat(x,y,z);if(sp.d>14)return;impTok-=.5;const vol=sp.vol*clamp(v/5,.15,1)*.09,pan=sp.pan;
  if(kind){sNoise(vol*2.2,.045,mat==='metal'?900:600,{type:'bandpass',q:1.2,pan});sTone(280,200,.05,vol*1.2,{pan});return;}
  const f=3300+rand()*1900;
  if(mat==='metal')sPing(f*.9,.16,vol,{pan});
  else if(mat==='wood'){sPing(f*.7,.03,vol*.6,{pan});sNoise(vol*1.5,.03,800,{type:'bandpass',q:2,pan});}
  else if(mat==='sand')sNoise(vol*1.6,.03,1800,{type:'bandpass',q:1.5,pan});
  else sPing(f,.07,vol,{pan});
}
function sExplosion(sp){const v=sp.vol*1.3+.05,pan=sp.pan,at=sp.d/340;
  sNoise(v*.7,.03,3000,{type:'highpass',pan,at});sNoise(v,1.3,1100,{f1:60,pan,at,rev:.9,drive:1});sTone(85,24,.8,v*1.1,{pan,at});sNoise(v*.5,2.2,300,{f1:50,pan,at:at+.05,rev:.6});
  for(let i=0;i<7;i++)sNoise(v*.12,.04,1500+rand()*2500,{type:'bandpass',q:2,pan:pan+(rand()-.5)*.6,at:at+.25+rand()*1.1});}   // debris raining down

/* ================= SOLDIER MODELS ================= */
// Each rigid body part is ONE merged, vertex-coloured mesh and every soldier shares the same material and (per team) the
// same geometry: 12 draw calls per soldier instead of 31, which matters with ten of them on screen plus their shadows.
const soldierMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,metalness:.05}),soldierGeo=[null,null],flashGeo=new THREE.PlaneGeometry(.5,.5);
function mergeBoxes(list){      // list of [w,h,d, x,y,z, colour]
  const P=[],N=[],C=[],col=new THREE.Color();
  for(const b of list){const g=new THREE.BoxGeometry(b[0],b[1],b[2]).toNonIndexed(),p=g.attributes.position,n=g.attributes.normal;col.set(b[6]).convertSRGBToLinear();
    for(let i=0;i<p.count;i++){P.push(p.getX(i)+b[3],p.getY(i)+b[4],p.getZ(i)+b[5]);N.push(n.getX(i),n.getY(i),n.getZ(i));C.push(col.r,col.g,col.b);}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));return g;
}
function soldierParts(team){
  if(soldierGeo[team])return soldierGeo[team];
  const U=[0x2d4f86,0x9a4a32][team],D=[0x1c3156,0x5e2618][team],H=[0x2f6fc4,0xc8402f][team],SK=0xc99872,GN=0x17191c;   // uniform, dark trim, helmet, skin, gun metal
  return soldierGeo[team]={
    hips:mergeBoxes([[.36,.16,.22,0,0,0,D]]),
    thigh:mergeBoxes([[.16,.46,.18,0,-.23,0,U]]),
    shin:mergeBoxes([[.14,.42,.16,0,-.2,0,U],[.15,.1,.27,0,-.39,-.045,0x241c16],[.15,.1,.05,0,-.02,-.09,D]]),                                                  // shin, boot, knee pad
    spine:mergeBoxes([[.4,.5,.22,0,.27,0,U],[.44,.36,.27,0,.3,0,0x272b30],[.1,.11,.06,-.13,.2,-.16,D],[.1,.11,.06,0,.2,-.16,D],[.1,.11,.06,.13,.2,-.16,D],[.3,.34,.13,0,.3,.19,D]],),   // torso, vest, pouches, backpack
    head:mergeBoxes([[.13,.08,.13,0,0,0,SK],[.2,.22,.21,0,.14,0,SK],[.25,.13,.26,0,.24,.005,H],[.25,.05,.1,0,.17,.08,H],[.2,.055,.03,0,.15,-.105,0x0c0d0f]]),      // neck, head, helmet, brim, goggles
    arm:mergeBoxes([[.12,.3,.13,0,-.14,0,U]]),
    fore:mergeBoxes([[.1,.27,.11,0,-.12,0,U],[.09,.09,.1,0,-.28,0,0x1c1c1c]]),                                                                               // forearm, glove
    gun:mergeBoxes([[.05,.09,.46,0,0,0,GN],[.026,.026,.3,0,.015,-.36,GN],[.04,.14,.07,0,-.1,-.05,GN],[.04,.07,.2,0,-.01,.3,GN]]),
    knife:mergeBoxes([[.018,.04,.26,0,0,0,0xc4c8d0]])};
}
function grp(x,y,z,par){const g=new THREE.Group();g.position.set(x,y,z);par.add(g);return g;}
function part(geo,par,x,y,z){const m=new THREE.Mesh(geo,soldierMat);m.castShadow=true;if(x!==undefined)m.position.set(x,y,z);par.add(m);return m;}
function makeSoldier(team){
  const G=soldierParts(team),root=new THREE.Group();root.rotation.order='YXZ';
  const hips=grp(0,.9,0,root);part(G.hips,hips);
  const leg=sx=>{const th=grp(sx*.1,-.02,0,hips);part(G.thigh,th);const sh=grp(0,-.46,0,th);part(G.shin,sh);return [th,sh];};
  const L=leg(-1),R=leg(1),spine=grp(0,.06,0,hips);part(G.spine,spine);
  const head=grp(0,.56,0,spine);part(G.head,head);
  const arm=(sx,rx,rz,fx)=>{const a=grp(sx*.25,.46,0,spine);part(G.arm,a);const f=grp(0,-.28,0,a);part(G.fore,f);a.rotation.set(rx,0,rz);f.rotation.x=fx;return a;};
  const aR=arm(1,.95,-.2,.75),aL=arm(-1,1.2,.55,.3);
  const gun=grp(.09,.3,-.36,spine);part(G.gun,gun);
  const flash=new THREE.Group();flash.position.set(0,.015,-.6);for(const r of [0,PI/2]){const p=new THREE.Mesh(flashGeo,flareMat);p.rotation.z=r;if(r)p.rotation.y=PI/2;flash.add(p);}flash.visible=false;gun.add(flash);
  const knife=part(G.knife,spine,.2,.3,-.5);knife.visible=false;
  scene.add(root);return {root,hips,spine,head,thL:L[0],shL:L[1],thR:R[0],shR:R[1],aL,aR,gun,flash,knife};
}

/* ================= STATE ================= */
const DIFFS={easy:{sig:1.55,react:1.5,dmg:.5},normal:{sig:1,react:1,dmg:.75},hard:{sig:.72,react:.7,dmg:1}};
let DIFF=DIFFS.normal;
// The observer («ناظر»): opening the game at /watch (or the older /admin) joins as someone who only watches. The server never puts them in a team,
// never makes them host and relays nothing they send; here they get a camera of their own (see SPECTATOR) instead of a soldier.
const SPEC=/^\/(watch|admin)\/?$/i.test(location.pathname);
// The observer's password, when the server wants one: taken from ?key= in the address, else from what was typed into the box on
// the page earlier in this tab (kept in sessionStorage, so a reload does not ask again; closing the tab forgets it).
let specKey='';
if(SPEC){specKey=new URLSearchParams(location.search).get('key')||'';if(!specKey)try{specKey=sessionStorage.getItem('zs_wkey')||'';}catch(e){}}
const NAMES=[['آرش','کاوه','سام','بابک','رستم'],['گرگ','عقاب','شاهین','ببر','افعی']];
const ents=[],entById=new Map();
const player={id:'me',isPlayer:true,isBot:false,inRound:false,team:0,name:'شما',x:0,y:0,z:0,vx:0,vy:0,vz:0,yaw:0,pitch:0,hp:100,armor:0,alive:false,crouch:false,onGround:true,coyote:0,stepLag:0,landV:0,jumpLock:false,stepD:0,
  inv:{1:null,2:null},slot:2,last:2,nextShot:0,reloadT:0,switchT:0,bloom:0,money:800,kills:0,deaths:0,spotT:0,eye:1.6,nades:0,streak:0};
function nameTag(name,team){const c=document.createElement('canvas');c.width=256;c.height=64;const g=c.getContext('2d');g.font='bold 34px Vazirmatn,Tahoma,"Segoe UI",sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.lineWidth=6;g.strokeStyle='rgba(0,0,0,.75)';g.strokeText(name,128,32);g.fillStyle=team?'#ff9a88':'#9ccfff';g.fillText(name,128,32);
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false,fog:false}));s.scale.set(1.5,.375,1);s.position.y=2.15;return s;}
// Every non-local soldier (bot or remote human). Bots carry AI state on every client so any client can take over as host.
function mkEnt(r){
  const e={id:r.id,isPlayer:false,isBot:!!r.bot,team:r.team,name:r.name,x:0,y:0,z:0,vy:0,yaw:0,hp:100,armor:0,alive:true,crouch:false,onGround:true,landV:0,
    M:makeSoldier(r.team),dist:r.bot?new Int16Array(NC*NL):null,gx:0,gy:0,gz:0,goalT:0,target:null,headOnly:false,react:0,think:rand()*.2,strafe:0,strafeT:0,wkey:'pistol',ammo:12,reloadT:0,nextShot:0,
    burst:3,pause:0,skill:.04,stuck:0,walk:0,deathT:0,fall:1,moving:false,spotT:0,kills:0,deaths:0,pitchT:0,pitchV:0,crV:0,kick:0,flashT:0,nade:0,chaseT:0,role:0,holdT:0,lx:0,ly:0,lz:0,stepD:0,
    aim:!r.bot,tx:0,ty:0,tz:0,tyaw:0,tp:0,tag:null};
  if(!r.bot||SPEC){e.tag=nameTag(r.name,r.team);e.M.root.add(e.tag);}   // the watcher gets a name over every head, bots included
  return e;
}
function ent(id){return id===player.id?player:(entById.get(id)||null);}
function owns(e){return e===player||(e.isBot&&isHost());}
function applyRoster(list){
  const keep=new Set();ents.length=0;player.inRound=false;
  for(const r of list){r.name=clean(r.name);   // the names come from the host's page: nothing in them may be read as markup
    if(r.id===player.id){player.team=r.team;player.name=r.name;player.inRound=true;ents.push(player);continue;}
    keep.add(r.id);let e=entById.get(r.id);
    if(e&&(e.team!==r.team||e.isBot!==!!r.bot||e.name!==r.name)){scene.remove(e.M.root);e=null;}
    if(!e){e=mkEnt(r);entById.set(r.id,e);}
    ents.push(e);
  }
  for(const [id,e] of entById)if(!keep.has(id)){scene.remove(e.M.root);entById.delete(id);}
  for(const e of ents)if(e.tag)e.tag.visible=SPEC||(player.inRound&&e.team===player.team);
}
let state='menu',stateT=0,roundT=0,elapsed=0,score=[0,0],roundNo=0,time=0,locked=false,matchOver=false,slowT=0;
let buyOpen=false,boardOpen=false,trigger=false,mouseDown=false,aimHeld=false,adsT=0,vmKick=0,flashT=0,hurt=0,specT=null,shake=0,camDip=0,bob=0,roll=0,strafeIn=0;
let mdx=0,mdy=0,swayX=0,swayY=0,pumpT=0,nadeT=0,nadeCd=0,msgT=0;
const keys={};
const POI=[[-39,0,0],[39,0,0],[0,0,-25],[0,0,25],[-18,0,-23.5],[18,0,23.5],[-12,0,-21],[12,0,21],
  [-12,-UD,-7],[12,-UD,7],[-12,-UD,7],[12,-UD,-7],[0,-UD,0],[0,0,0],[-20,0,0],[20,0,0],[-12,0,22],[12,0,-22],[-27,0,-11],[27,0,11],
  [0,3.1,0],[0,3.1,-12],[0,3.1,12],[-31.5,3.1,0],[31.5,3.1,0],[-31.5,3.1,-8],[31.5,3.1,8],[-18,3.5,-23.5],[18,3.5,23.5]];
function give(key){const w=W[key];player.inv[w.slot]={key,ammo:w.mag,reserve:w.reserve};}
function curItem(){return player.inv[player.slot];}
function alive(t){let n=0;for(const e of ents)if(e.alive&&e.team===t)n++;return n;}
function total(t){let n=0;for(const e of ents)if(e.team===t)n++;return n;}

/* ================= HUD helpers ================= */
const H={};['hp','ap','hpb','apb','mn','ammo','res','wname','sb','sr','pb','pr','timer','rnd','msg','sub','feed','cross','hitm','hurt','scope','buy','ov','board','pop','dmg','warn','slots','lowhp','bm','otext','diffs','resume','specn'].forEach(i=>H[i]=$(i));
function set(el,v){if(el._v!==v){el._v=v;el.textContent=v;}}
function say(a,b,dur){H.msg.textContent=a||'';H.sub.textContent=b||'';msgT=dur||0;}
function pop(t,c){const d=document.createElement('div');d.textContent=t;d.style.color=c||'#fff';d.style.left=(rand()*60-30)+'px';H.pop.appendChild(d);setTimeout(()=>d.remove(),1100);}
const dmgs=[];
function dmgDir(sx,sz){const el=document.createElement('i');H.dmg.appendChild(el);dmgs.push({el,sx,sz,t:1.3});if(dmgs.length>4){const o=dmgs.shift();o.el.remove();}}
function hitMark(head,killed){const h=H.hitm;h.style.color=killed?'#ff4a3a':head?'#ffd24a':'#fff';h.style.transition='none';h.style.opacity=1;h.style.transform='scale('+(killed?1.5:1)+')';
  void h.offsetWidth;h.style.transition='opacity .25s';h.style.opacity=0;sTone(head?1700:1000,head?1700:1000,.05,.1,{type:'square'});}
// Persian letters join to the next letter even across a tag boundary, so a name set right against a label ("شاهین" + "بات") was drawn
// with its last letter in the joining form (شاهینـ). A zero-width non-joiner (&zwnj; / \u200c) between the two keeps each word whole.
function feed(a,v,head,cause,self){const d=document.createElement('div'),wn=cause==='nade'?'نارنجک':cause==='barrel'?'بشکه':cause||'';
  if(a===player||v===player)d.className='me';
  d.innerHTML=self?'<span class="'+(v.team?'tr':'tb')+'">'+v.name+'</span><em>✹ '+wn+'</em>':'<span class="'+(a.team?'tr':'tb')+'">'+a.name+'</span>&zwnj;<em>'+wn+(head?' ☠':' ➤')+'</em><span class="'+(v.team?'tr':'tb')+'">'+v.name+'</span>';
  H.feed.appendChild(d);if(H.feed.children.length>6)H.feed.firstChild.remove();setTimeout(()=>d.remove(),6000);}
function closeBuy(){buyOpen=false;H.buy.style.display='none';}
// Scoreboard (hold Tab): everyone in the match ranked by kills, refreshed live while it is open.
// Once the match is decided the same table becomes the final ranking: the winning team on top, a gold / silver / bronze star by
// the first three and a crown on the best player. It opens by itself when the match ends and stays until it is clicked;
// in the menu afterwards Tab brings it back.
let boardFinal=false,matchWon=false;   // matchWon: the last match was played to the end (not abandoned)
function renderBoard(){
  const fin=(matchOver&&matchWon)||(state==='end'&&matchDecided()),w=score[0]>score[1]?0:score[1]>score[0]?1:-1;
  let h=(fin?'<h2 class="'+(w<0?'':w?'tr':'tb')+'">'+(w<0?'بازی مساوی شد':'🏆 '+(w?'تیم قرمز':'تیم آبی')+' برنده شد')+'</h2>':'')+
    '<h3><span class="tb">آبی '+score[0]+'</span> : <span class="tr">'+score[1]+' قرمز</span></h3><table><tr><th>#</th><th>بازیکن</th><th>کشته</th><th>هدشات</th><th>مرگ</th></tr>';
  ents.slice().sort((a,b)=>b.kills-a.kills||a.deaths-b.deaths).forEach((e,i)=>{
    const md=fin&&i<3&&e.kills>0?i+1:0;   // place on the podium: 1 gold, 2 silver, 3 bronze (nobody gets one for zero kills)
    h+='<tr class="'+(e.team?'tr':'tb')+(e.alive||fin?'':' dead')+(e.isPlayer?' me':'')+(md?' r'+md:'')+'"><td>'+(i+1)+'</td><td>'+(md===1?'<i class="crown">👑</i>':'')+(md?'<i class="star">★</i>':'')+'<span>'+e.name+'</span>'+(md===1?'&zwnj;<small>بهترین بازیکن</small>':'')+
      '</td><td>'+e.kills+'</td><td>'+(e.hs||0)+'</td><td>'+e.deaths+'</td></tr>';});
  h+='</table>'+(boardFinal?'<p>'+(MOBILE?'برای بستن لمس کن':'برای بستن کلیک کن · با Tab دوباره باز می‌شود')+'</p>':'');if(H.board._v!==h){H.board._v=h;H.board.innerHTML=h;}
}
function showBoard(v){if(boardFinal&&!v)return;boardOpen=v;H.board.style.display=v?'block':'none';if(v)renderBoard();}   // the final ranking is only put away by showFinal(false)
function showFinal(v,fanfare){boardFinal=v;H.board.classList.toggle('final',v);showBoard(v);
  if(v&&fanfare){sTone(523,523,.16,.11,{type:'triangle'});sTone(659,659,.16,.11,{type:'triangle',at:.15});sTone(784,784,.16,.11,{type:'triangle',at:.3});sTone(1047,1047,.5,.12,{type:'triangle',at:.45});}}

/* ================= VIEW MODEL ================= */
const vmRoot=new THREE.Group();vmScene.add(vmRoot);
const vmM={dark:sm(0x33373d,.45,.4),grey:sm(0x5a606a,.5,.35),wood:sm(0x7a5230,.7),tan:sm(0x8a7350,.8),glove:sm(0x26282c,.9),sleeve:sm(0x2d4f86,.9),brass:sm(0xc9a04a,.4,.6),lens:sm(0x1a3550,.2,.6),steel:sm(0xc8ccd4,.25,.7)};
let vp={};
const vmFlash=new THREE.Group();for(const r of [0,PI/2]){const p=new THREE.Mesh(new THREE.PlaneGeometry(.26,.26),flareMat);p.rotation.z=r*.5;if(r)p.rotation.y=PI/2;vmFlash.add(p);}
{const p=new THREE.Mesh(new THREE.PlaneGeometry(.22,.22),flareMat);vmFlash.add(p);}
function vb(w,h,d,m,x,y,z,rx,par){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);if(rx)o.rotation.x=rx;(par||vmRoot).add(o);return o;}
function vc(r,len,m,x,y,z){const o=new THREE.Mesh(new THREE.CylinderGeometry(r,r,len,12),m);o.rotation.x=PI/2;o.position.set(x,y,z);vmRoot.add(o);return o;}
function vArm(x,y,z,ry,rx){const g=new THREE.Group();g.position.set(x,y,z);g.rotation.order='YXZ';g.rotation.set(rx,ry,0);vmRoot.add(g);vb(.072,.066,.11,vmM.glove,0,0,.02,0,g);vb(.066,.066,.4,vmM.sleeve,0,-.004,.27,0,g);vb(.07,.07,.03,vmM.glove,0,-.002,.085,0,g);return g;}
function buildVM(){
  while(vmRoot.children.length)vmRoot.remove(vmRoot.children[0]);
  const it=curItem();if(!it)return;const k=it.key,D=vmM.dark,G=vmM.grey;vp={key:k,mag:null,pump:null,slide:null};
  if(k==='pistol'){
    vp.slide=vb(.034,.04,.2,D,0,.02,-.11);vb(.03,.028,.16,G,0,-.012,-.1);vb(.032,.105,.048,D,0,-.07,-.03,-.2);vb(.006,.01,.006,D,0,.045,-.2);vb(.02,.01,.006,D,0,.045,-.02);
    vp.mag=vb(.026,.09,.036,G,0,-.075,-.03,-.2);vp.mz=-.23;vp.sy=.05;vArm(.005,-.085,-.02,.2,.5);vArm(-.02,-.1,-.03,-.55,.42);
  }else if(k==='smg'){
    vb(.048,.07,.3,D,0,0,-.15);vc(.02,.2,G,0,.005,-.4);vc(.011,.08,D,0,.005,-.53);vb(.03,.03,.03,D,0,.05,-.05);vb(.01,.035,.01,D,0,.045,-.3);
    vp.mag=vb(.03,.2,.04,G,0,-.13,-.17);vb(.034,.1,.045,D,0,-.08,-.03,-.25);vb(.03,.08,.035,D,0,-.07,-.33);vb(.03,.03,.2,G,0,.01,.1);vb(.03,.08,.03,G,0,-.02,.2);
    vp.mz=-.58;vp.sy=.066;vArm(.005,-.09,-.02,.25,.5);vArm(0,-.085,-.33,-.5,.38);
  }else if(k==='rifle'){
    vb(.05,.075,.34,D,0,0,-.17);vb(.052,.055,.3,vmM.tan,0,-.005,-.49);vc(.011,.26,D,0,.005,-.77);vc(.017,.06,D,0,.005,-.9);
    vb(.01,.045,.012,D,0,.05,-.62);vb(.024,.02,.03,D,0,.052,-.07);vb(.02,.012,.3,G,0,.043,-.2);
    vp.mag=vb(.036,.17,.065,G,0,-.115,-.2,.22);vb(.036,.1,.045,D,0,-.08,-.03,-.25);vb(.042,.065,.17,vmM.tan,0,-.014,.09);
    vp.mz=-.95;vp.sy=.066;vArm(.005,-.09,-.02,.25,.5);vArm(0,-.05,-.48,-.5,.36);
  }else if(k==='shotgun'){
    vb(.05,.07,.3,D,0,0,-.15);vc(.014,.62,G,0,.014,-.6);vc(.012,.5,D,0,-.02,-.54);vp.pump=vb(.05,.045,.2,vmM.wood,0,-.022,-.5);
    vb(.045,.075,.19,vmM.wood,0,-.02,.1,.08);vb(.036,.09,.045,vmM.wood,0,-.07,-.01,-.3);vb(.008,.012,.008,vmM.brass,0,.036,-.9);
    vp.mz=-.94;vp.sy=.04;vArm(.005,-.085,-.01,.25,.5);vp.armL=vArm(0,-.06,-.5,-.5,.36);
  }else if(k==='knife'){
    vb(.005,.044,.2,vmM.steel,0,.012,-.17);vb(.005,.028,.06,vmM.steel,0,.004,-.295);vb(.009,.01,.19,G,0,.036,-.165);   // blade, tip, spine
    vb(.034,.072,.016,D,0,.006,-.062);vb(.027,.036,.125,vmM.glove,0,-.002,.008);vb(.03,.04,.02,D,0,-.002,.075);       // guard, handle, pommel
    vp.mz=-.33;vp.sy=.03;vArm(0,-.012,.03,.35,.5);
  }else{
    vb(.05,.07,.4,D,0,0,-.2);vc(.011,.62,D,0,.008,-.7);vc(.02,.08,D,0,.008,-1.02);vb(.055,.06,.36,vmM.wood,0,-.012,-.4);
    vc(.026,.3,D,0,.078,-.2);vc(.032,.04,D,0,.078,-.37);vc(.03,.03,D,0,.078,-.04);vc(.024,.004,vmM.lens,0,.078,-.392);vb(.016,.03,.02,D,0,.045,-.28);vb(.016,.03,.02,D,0,.045,-.12);
    vp.mag=vb(.034,.07,.08,G,0,-.07,-.22);vb(.045,.08,.3,vmM.wood,0,-.02,.15,.06);vb(.036,.09,.045,vmM.wood,0,-.07,-.02,-.3);vb(.01,.01,.06,G,.04,.02,-.08);
    vp.mz=-1.07;vp.sy=.1;vArm(.005,-.085,-.02,.25,.5);vArm(0,-.055,-.42,-.5,.36);
  }
  if(vp.mag)vp.magY=vp.mag.position.y;if(vp.pump)vp.pumpZ=vp.pump.position.z;if(vp.slide)vp.slideZ=vp.slide.position.z;
  vmFlash.position.set(0,.008,vp.mz);vmFlash.visible=false;vmRoot.add(vmFlash);
}
const CV=new THREE.Vector3();
function playerCasing(kind,delay){   // out of the local player's ejection port: to the right, a little up and back
  const p=player,q=camera.quaternion,cp=camera.position;CV.set(1,0,0).applyQuaternion(q);const rx=CV.x,ry=CV.y,rz=CV.z;CV.set(0,0,-1).applyQuaternion(q);const fx=CV.x,fy=CV.y,fz=CV.z,s=2+rand(),b=(rand()-.6)*.8;
  ejectCasing(kind,cp.x+rx*.17+fx*.42,cp.y-.09+ry*.17+fy*.42,cp.z+rz*.17+fz*.42,rx*s+fx*b+p.vx,1.5+rand()*.9+ry*2,rz*s+fz*b+p.vz,delay);
}
function entCasing(e,kind,delay){const rx=Math.cos(e.yaw),rz=-Math.sin(e.yaw),fx=-Math.sin(e.yaw),fz=-Math.cos(e.yaw),s=2+rand(),b=(rand()-.6)*.8;
  ejectCasing(kind,e.x+rx*.22+fx*.35,e.y+(e.crouch?.95:1.3),e.z+rz*.22+fz*.35,rx*s+fx*b,1.5+rand()*.9,rz*s+fz*b,delay);}

/* ================= COMBAT ================= */
// Ownership rule for networking: each client simulates and applies damage only to what it owns
// (its own player; the host also owns the bots). Everything else is a visual copy fed by messages.
const HN=new THREE.Vector3(),V=new THREE.Vector3();
const r2=v=>Math.round(v*100)/100,r3=v=>Math.round(v*1000)/1000;
function impactFx(hb,ex,ey,ez){     // a bullet hits the world: the mark, the debris and the sound all depend on the surface
  const mat=hb?hb.mat:'ground';hitNormal(hb,ex,ey,ez,HN);const nx=HN.x,ny=HN.y,nz=HN.z,px=ex+nx*.1,py=ey+ny*.1,pz=ez+nz*.1;
  addHole(mat,ex,ey,ez,nx,ny,nz);
  if(mat==='metal'){burst(ex,ey,ez,2,7,1.3);puff(px,py,pz,{life:.22,s0:.1,s1:.45,a:.35,col:0xd8d8d8,vx:nx*.4,vy:ny*.4,vz:nz*.4});}                                   // sparks
  else if(mat==='wood'){burst(ex,ey,ez,3,7,.9);puff(px,py,pz,{life:.4,s0:.12,s1:.6,a:.4,col:0xb89468,vx:nx*.5,vy:ny*.5+.2,vz:nz*.5});}                               // splinters
  else if(mat==='sand'){burst(ex,ey,ez,4,4,.6);puff(px,py,pz,{life:.8,s0:.2,s1:1.1,a:.5,col:0xc2aa78,vx:nx*.7,vy:ny*.7+.2,vz:nz*.7,dr:2});}                          // sand pouring out
  else if(mat==='ground'){burst(ex,ey,ez,4,6,1.1);puff(px,py,pz,{life:.75,s0:.18,s1:1.2,a:.5,col:0x9a8a70,vy:1.1,dr:1.5});}                                          // dirt kicked straight up
  else{burst(ex,ey,ez,0,5);if(rand()<.3)burst(ex,ey,ez,2,2);puff(px,py,pz,{life:.5,s0:.15,s1:.9,a:.45,col:0xcbb89a,vx:nx*.6,vy:ny*.6+.3,vz:nz*.6});}                 // stone chips and dust
  sImpact(mat,ex,ey,ez);
}
function barrelHit(br,d,by){br.hp-=d;if(br.hp<=0&&br.alive&&br.fuse<0){br.fuse=.02;br.by=by;}}
function castShot(e,ox,oy,oz,dx,dy,dz,w,mx,my,mz,showTr,ends){
  let t=rayWorld(ox,oy,oz,dx,dy,dz,300);const hb=rayB;let hit=null,head=false;
  for(const c of ents){if(!c.alive||c===e||c.team===e.team)continue;const r=rayChar(c,ox,oy,oz,dx,dy,dz);if(r>=0&&r<t){t=r;hit=c;head=rcHead;}}
  const ex=ox+dx*t,ey=oy+dy*t,ez=oz+dz*t;
  if(ends)ends.push(r2(ex),r2(ey),r2(ez));
  if(showTr)tracer(mx,my,mz,ex,ey,ez);
  if(hit){bloodHit(ex,ey,ez,dx,dy,dz,head);let d=w.dmg*(head?2.6:1);if(w.pellets>1)d*=clamp(1.25-t/20,.25,1);else if(t>40&&!w.zoom)d*=.8;if(e.isBot&&!hit.isBot)d*=DIFF.dmg;damage(hit,e,d,head,w.short);}
  else if(t<300){
    if(hb&&hb.barrel){burst(ex,ey,ez,2,5);if(isHost())barrelHit(hb.barrel,w.dmg,e);else gsend('bhit',{i:hb.barrel.i,d:w.dmg,o:e.id});}
    else impactFx(hb,ex,ey,ez);
  }
}
function shotFx(e,key,mx,my,mz){
  if(e)e.spotT=2.5;mLight.position.set(mx,my,mz);
  if(e===player){mLight.intensity=3.2;sShot(key,.95,0,0);}
  else{const sp=spat(mx,my,mz);mLight.intensity=Math.max(mLight.intensity,sp.d<30?2.4:0);
    if(shotTok>=1){shotTok--;sShot(key,sp.vol*1.1,sp.pan,sp.d);}                 // token bucket: ten players spraying at once must not swamp the audio engine
    if(e){e.kick=1;e.flashT=.06;if(sp.d<26)entCasing(e,key==='shotgun'?1:0,key==='shotgun'?.3:key==='sniper'?.6:0);}}
}
function fireWeapon(e,key,ox,oy,oz,yaw,pitch,spread,mx,my,mz){
  const w=W[key],ends=net.on?[]:null;
  for(let i=0;i<w.pellets;i++){const ya=yaw+gauss()*spread,pa=pitch+gauss()*spread,cp=Math.cos(pa);
    castShot(e,ox,oy,oz,-Math.sin(ya)*cp,Math.sin(pa),-Math.cos(ya)*cp,w,mx,my,mz,i===0||rand()<.4,ends);}
  shotFx(e,key,mx,my,mz);
  if(ends)gsend('shot',{o:e.id,w:key,m:[r2(mx),r2(my),r2(mz)],e:ends});
}
function onShot(m){            // someone else's shot: tracers, impacts, sound
  const e=ent(m.o),o=m.m,E=m.e;if(!W[m.w]||!o||!E)return;
  for(let i=0;i+2<E.length;i+=3){const ex=E[i],ey=E[i+1],ez=E[i+2];if(i===0||rand()<.4)tracer(o[0],o[1],o[2],ex,ey,ez);
    let dx=ex-o[0],dy=ey-o[1],dz=ez-o[2];const d=Math.hypot(dx,dy,dz);if(d<.05||d>290)continue;dx/=d;dy/=d;dz/=d;
    const t=rayWorld(o[0],o[1],o[2],dx,dy,dz,d+.4);
    if(t>=d+.35)bloodHit(ex,ey,ez,dx,dy,dz,false);
    else if(t>d-.6){if(rayB&&rayB.barrel)burst(ex,ey,ez,2,5);else impactFx(rayB,o[0]+dx*t,o[1]+dy*t,o[2]+dz*t);}
  }
  shotFx(e,m.w,o[0],o[1],o[2]);
}
const STREAK={2:'دو کشته!',3:'سه کشته!!',4:'چهار کشته!!!',5:'تیم دشمن نابود شد!'};
function damage(v,a,d,head,cause,sx,sz){
  if(state!=='live'||!v.alive)return;a=a||v;v.flinch=1;v.flSide=rand()<.5?-1:1;
  if(!owns(v)){if(a===player)hitMark(head,false);gsend('hit',{to:v.id,o:a.id,d:r2(d),h:head?1:0,c:cause});return;}
  if(v.armor>0){const ab=Math.min(v.armor,d*.4);v.armor-=ab;d-=ab*.95;}
  v.hp-=d;
  if(v===player){hurt=Math.min(1,hurt+d/70+.2);shake=Math.max(shake,.3);dmgDir(sx!==undefined?sx:a.x,sz!==undefined?sz:a.z);sNoise(.3,.09,420,{type:'bandpass'});screenBlood(d>45?2:1,false);}
  if(a===player&&v!==player&&v.hp>0)hitMark(head,false);
  if(v.isBot&&!v.target&&a.alive&&a.team!==v.team){v.target=a;v.chaseT=0;v.react=(.15+rand()*.25)*DIFF.react;v.headOnly=false;}
  if(v.hp<=0)die(v,a,head,cause,sx,sz);
}
function die(v,a,head,cause,sx,sz){gsend('died',{v:v.id,a:a.id,h:head?1:0,c:cause,x:sx==null?null:r2(sx),z:sz==null?null:r2(sz)});onDied(v,a,head,cause,sx,sz);}
function onDied(v,a,head,cause,sx,sz){   // runs on every client for every death; (sx,sz) = where the blast was, if any
  if(!v.alive)return;
  v.hp=0;v.alive=false;v.deaths++;const self=a===v||a.team===v.team;
  if(!self){a.kills++;if(head)a.hs=(a.hs||0)+1;
    if(a===player){const prize=head?500:300;player.money=Math.min(16000,player.money+prize);player.streak++;pop('+$'+prize,'#ffc94d');if(head)pop('هدشات!','#ff5a45');hitMark(head,true);   // a headshot pays more
    const k=player.streak,s=k>=teamSize&&teamSize>1?STREAK[5]:STREAK[k]||(k>4?k+' کشته!!!':'');if(s)say(s,'',1.8);sTone(880,1320,.14,.16,{type:'triangle'});}}
  const boom=cause==='nade'||cause==='barrel',ox=sx!=null?sx:a.x,oz=sz!=null?sz:a.z;let dx=v.x-ox,dz=v.z-oz;const L=Math.hypot(dx,dz);   // push direction
  if(L>.05){dx/=L;dz/=L;}else{const r=rand()*TAU;dx=Math.cos(r);dz=Math.sin(r);}
  v.dThrow=0;
  if(v===player){player.inv[1]=null;player.slot=2;player.armor=0;player.nades=0;adsT=0;closeBuy();shake=1;deathCam=1.5;deathRoll=rand()<.5?-1:1;screenBlood(4,true);sCancelReload();
    rpPend={killer:self?null:a,t:time};}      // queue the death replay: it starts once the death cam has played
  else{v.deathT=.001;v.target=null;v.crouch=false;if(v.tag)v.tag.visible=false;const fx=-Math.sin(v.yaw),fz=-Math.cos(v.yaw);v.fall=(-dx*fx-dz*fz)>=0?1:-1;
    // how the body goes down: 0 topple, 1 crumple (mostly headshots), 2 thrown by a blast
    v.dStyle=boom?2:(head&&rand()<.6)?1:0;v.dTwist=(rand()-.5)*.9;v.dRoll=(rand()-.5)*.5;v.dSide=rand()<.5?-1:1;v.dLeg=.2+rand()*.6;v.dx0=v.x;v.dz0=v.z;v.dDx=dx;v.dDz=dz;
    if(boom)v.dThrow=clamp(rayWorld(v.x,v.y+.9,v.z,dx,0,dz,3.4)-.7,0,2.6);}
  bloodDeath(v,head,boom,dx,dz);
  feed(a,v,head,cause,self);
  if(isHost()&&state==='live'){const a0=alive(0),a1=alive(1);if(!a0)endRound(1);else if(!a1)endRound(0);}
}
function explode(x,y,z,owner,power,radius,cause){
  const sp=spat(x,y,z);sExplosion(sp);
  shake=Math.max(shake,clamp(1.5-sp.d/16,0,1.3));xLight.position.set(x,y+.7,z);xLight.intensity=10;
  for(let i=0;i<10;i++)puff(x+(rand()-.5)*1.4,y+.3+rand()*1.2,z+(rand()-.5)*1.4,{fire:1,life:.3+rand()*.25,s0:1,s1:3.4,a:.95,vy:1.5+rand()*2,col:0xffb060});
  smokeCloud(x,y,z);
  burst(x,y+.3,z,2,22,2.6);burst(x,y+.3,z,0,14,2);
  {const t=rayWorld(x,y+.1,z,0,-1,0,1.4);if(t<1.4)addDecal(x,y+.106-t,z,0,1,0,3+rand(),true);}   // scorch on whatever floor is below
  for(const e of ents){if(!e.alive||!owns(e))continue;if(owner&&e.team===owner.team&&e!==owner)continue;
    const ey=e.y+.9,d=Math.hypot(e.x-x,ey-y,e.z-z);if(d>radius)continue;
    if(d>1.6&&!los(x,y+.25,z,e.x,ey,e.z)&&!los(x,y+.25,z,e.x,e.y+1.5,e.z))continue;
    let dm=power*(1-d/radius);if(e===owner)dm*=.6;damage(e,owner||e,dm,false,cause,x,z);}
  if(isHost())for(const br of barrels){if(br.alive&&br.fuse<0&&Math.hypot(br.x-x,br.z-z)<radius*.6&&y<3){br.fuse=.12+rand()*.2;br.by=owner;}}
}
function barrelBoom(br,by){if(!br||!br.alive)return;br.alive=false;br.fuse=-1;br.box.off=true;br.mesh.visible=false;explode(br.x,.6,br.z,by,115,7,'barrel');}
const nades=[],nadePool=[],nadeGeo=new THREE.SphereGeometry(.075,10,8),nadeMat=sm(0x2e3d22,.6,.2);let nadeSeq=0;
{const m=new THREE.Mesh(nadeGeo,nadeMat);m.visible=false;m.castShadow=true;scene.add(m);}   // never drawn: only here so its shader is compiled in advance
function precompile(){try{renderer.compile(scene,camera);renderer.compile(vmScene,vmCam);}catch(e){}}
// auth=true: this client simulates the real grenade and announces the explosion; false: visual copy of someone else's.
function throwNade(owner,x,y,z,vx,vy,vz,nid,auth){
  if(auth===undefined){auth=true;nid=player.id+'_'+(nadeSeq++);gsend('nade',{o:owner?owner.id:null,n:nid,p:[r2(x),r2(y),r2(z)],v:[r2(vx),r2(vy),r2(vz)]});}
  const m=nadePool.pop()||new THREE.Mesh(nadeGeo,nadeMat);m.castShadow=true;m.position.set(x,y,z);scene.add(m);nades.push({m,owner,nid,auth,x,y,z,vx,vy,vz,fuse:1.9});
  const sp=spat(x,y,z);sNoise(sp.vol*.25,.18,1500,{type:'bandpass',pan:sp.pan,f1:500});
}
function dropNade(i){const n=nades[i];scene.remove(n.m);nadePool.push(n.m);nades.splice(i,1);return n;}
function onBoom(m){for(let i=0;i<nades.length;i++)if(nades[i].nid===m.n){dropNade(i);break;}explode(m.x,m.y,m.z,ent(m.o),125,8.5,'nade');}
function updNades(dt){
  let warn=false;
  for(let i=nades.length-1;i>=0;i--){const n=nades[i];n.fuse-=dt;
    const sp=Math.hypot(n.vx,n.vy,n.vz),steps=Math.max(1,Math.ceil(sp*dt/.08)),h=dt/steps;
    for(let s=0;s<steps;s++){n.vy-=20*h;
      const nx=n.x+n.vx*h;if(ptIn(nx,n.y,n.z,.08)){n.vx*=-.42;n.vz*=.8;}else n.x=nx;
      const nz=n.z+n.vz*h;if(ptIn(n.x,n.y,nz,.08)){n.vz*=-.42;n.vx*=.8;}else n.z=nz;
      const ny=n.y+n.vy*h;if(ny<groundAt(n.x,n.z)+.08||ptIn(n.x,ny,n.z,.08)){if(Math.abs(n.vy)>2.5){const q=spat(n.x,n.y,n.z);sPing(850+rand()*300,.08,q.vol*.2,{pan:q.pan});sNoise(q.vol*.2,.04,500,{pan:q.pan});}
        n.vy*=-.38;n.vx*=.72;n.vz*=.72;if(Math.abs(n.vy)<.6)n.vy=0;}else n.y=ny;}
    n.m.position.set(n.x,n.y,n.z);n.m.rotation.x+=dt*sp*2;n.m.rotation.z+=dt*sp;
    n.tr=(n.tr||0)-dt;if(n.tr<=0){n.tr=sp>1.5?.045:.16;puff(n.x,n.y+.03,n.z,{life:.8+rand()*.5,s0:.1,s1:.55+rand()*.35,a:.3,col:0xc8c8c8,vy:.35,rs:(rand()-.5)*2,dr:1,soft:1});}   // fuse smoke trailing behind it
    if(player.alive&&(!n.owner||n.owner.team!==player.team||n.owner===player)&&Math.hypot(n.x-player.x,n.z-player.z)<8)warn=true;
    if(n.fuse<=0){
      if(n.auth){dropNade(i);gsend('boom',{n:n.nid,x:r2(n.x),y:r2(n.y+.1),z:r2(n.z),o:n.owner?n.owner.id:null});explode(n.x,n.y+.1,n.z,n.owner,125,8.5,'nade');}
      else if(n.fuse<-1.5)dropNade(i);
    }}
  H.warn.style.display=warn?'block':'none';
}
let knifeT=0,knifeDur=.3,knifeHeavy=false;
function knife(heavy){        // left click: quick slash; right click: slow heavy stab; from behind either one is lethal
  const p=player;if(p.switchT>0||time<p.nextShot)return;
  p.nextShot=time+(heavy?1:.45);knifeDur=knifeT=heavy?.5:.32;knifeHeavy=heavy;
  sNoise(.22,.16,heavy?950:1500,{type:'bandpass',q:.9,f1:400});
  const cp=camera.position,c=Math.cos(p.pitch),dx=-Math.sin(p.yaw)*c,dy=Math.sin(p.pitch),dz=-Math.cos(p.yaw)*c,R=heavy?2.1:2.4;
  let best=null,bt=R;
  for(const e of ents){if(!e.alive||e===p||e.team===p.team)continue;
    const t=rayAABB(cp.x,cp.y,cp.z,dx,dy,dz,e.x-.55,e.y,e.z-.55,e.x+.55,e.y+(e.crouch?1.45:1.95),e.z+.55);if(t<bt){bt=t;best=e;}}
  const tw=rayWorld(cp.x,cp.y,cp.z,dx,dy,dz,R),hb=rayB;let hp=null;
  if(best&&bt<=tw){
    const back=dx*-Math.sin(best.yaw)+dz*-Math.cos(best.yaw)>.4,d=back?(heavy?220:95):(heavy?70:38),q=bt+.15,hx=cp.x+dx*q,hy=cp.y+dy*q,hz=cp.z+dz*q;
    bloodHit(hx,hy,hz,dx,dy,dz,false);hp=[r2(hx),r2(hy),r2(hz),r3(dx),r3(dy),r3(dz)];sNoise(.4,.1,360,{type:'bandpass',q:1});shake=Math.max(shake,.3);
    if(back)pop('از پشت!','#ffc94d');
    damage(best,p,d,false,'چاقو');
  }else if(tw<R){const ex=cp.x+dx*tw,ey=cp.y+dy*tw,ez=cp.z+dz*tw;       // blade hits a wall
    if(hb&&hb.barrel)burst(ex,ey,ez,2,4);else{hitNormal(hb,ex,ey,ez,HN);addDecal(ex,ey,ez,HN.x,HN.y,HN.z,.09,false);burst(ex,ey,ez,2,5);}
    sTone(1900,900,.08,.12,{type:'triangle'});sNoise(.15,.05,5000,{type:'highpass'});shake=Math.max(shake,.15);}
  gsend('knife',{o:p.id,h:hp});
}
function playerFire(){
  const p=player,it=curItem(),w=W[it.key];
  if(w.melee){knife(false);return;}
  if(p.reloadT>0||p.switchT>0||time<p.nextShot)return;
  if(it.ammo<=0){sDry();p.nextShot=time+.25;reload();return;}
  it.ammo--;p.nextShot=time+w.rate;
  const a=ease(adsT);let sp=w.spread*lerp(1,w.ads,a);if(w.pellets===1){sp+=p.bloom+Math.hypot(p.vx,p.vz)*.0045*(1-a*.4);if(!p.onGround)sp+=.05;if(p.crouch)sp*=.6;}
  V.set(lerp(.13,0,a),lerp(-.12,-.04,a),-.85).applyQuaternion(camera.quaternion).add(camera.position);
  fireWeapon(p,it.key,camera.position.x,camera.position.y,camera.position.z,p.yaw,p.pitch,sp,V.x,V.y,V.z);
  p.bloom=Math.min(.045,p.bloom+w.recoil*.3);const rk=p.crouch?.75:1;p.pitch=Math.min(1.5,p.pitch+w.recoil*(.7+rand()*.5)*rk);p.yaw+=(rand()-.5)*w.recoil*.7*rk;
  vmKick=1;flashT=.05;shake=Math.max(shake,w.recoil*5);
  if(w.pellets>1){pumpT=.5;sPump(.26);playerCasing(1,.34);}       // shotgun: the shell comes out when the pump is racked
  else if(w.zoom){sBolt(.4);playerCasing(0,.62);}                  // sniper: when the bolt is pulled
  else playerCasing(0,0);
  if(it.ammo===0&&it.reserve>0)reload();
}
function reload(){const p=player,it=curItem(),w=W[it.key];if(!p.alive||p.reloadT>0||it.ammo>=w.mag||it.reserve<=0)return;p.reloadT=w.reload;
  sReload(it.key,w.reload);}
function switchTo(s){const p=player;if(!p.alive||s===p.slot||!p.inv[s])return;p.last=p.slot;p.slot=s;p.reloadT=0;p.switchT=.4;adsT=0;pumpT=0;buildVM();sCancelReload();sDraw();}
function playerNade(){const p=player;if(!p.alive||p.nades<=0||nadeCd>0||state!=='live')return;p.nades--;nadeCd=.9;nadeT=.5;
  const cp=Math.cos(p.pitch),dx=-Math.sin(p.yaw)*cp,dy=Math.sin(p.pitch),dz=-Math.cos(p.yaw)*cp;
  throwNade(p,p.x+dx*.5,p.y+p.eye+dy*.5,p.z+dz*.5,dx*17+p.vx*.5,dy*17+3.2,dz*17+p.vz*.5);}
function buy(n){
  const p=player,can=p.alive&&(state==='freeze'||(state==='live'&&elapsed<20));if(!can){say('','زمان خرید تمام شده',1.5);return;}
  const pay=c=>{if(p.money<c){sTone(170,120,.14,.12,{type:'square'});return false;}p.money-=c;sTone(900,1400,.1,.12);return true;};
  if(n<=4){const key=['smg','shotgun','rifle','sniper'][n-1];if(p.inv[1]&&p.inv[1].key===key)return;if(pay(W[key].price)){give(key);p.slot=1;p.last=2;p.reloadT=0;adsT=0;p.switchT=.4;buildVM();}}
  else if(n===5){if(p.armor<100&&pay(700))p.armor=100;}
  else if(n===6){if(p.nades<2&&pay(300))p.nades++;}
  else if(n===7){if(pay(200))for(const s of [1,2]){const it=p.inv[s];if(it){it.ammo=W[it.key].mag;it.reserve=W[it.key].reserve;}}}
}

/* ================= NETWORK ================= */
// The server only relays. One client is the "host": it runs the bots and the round flow.
// Every client simulates its own player and reports hits; the owner of the victim applies the damage.
// room: which of the server's rooms we are in (-1: none yet, still looking at the list of them, which is kept in rooms)
const net={on:false,ws:null,id:'me',hostId:'me',players:[],allowBots:true,settings:{bots:true,diff:'normal'},phase:'lobby',inGame:false,addrs:[],room:-1,rooms:[]};
let intro=H.otext.textContent;   // the line under the title, as the page opened with it
function isHost(){return !net.on||net.id===net.hostId;}
function gsend(k,o){if(!net.on||!net.ws||net.ws.readyState!==1)return;o.t='g';o.k=k;net.ws.send(JSON.stringify(o));}
function ssend(o){if(net.on&&net.ws&&net.ws.readyState===1)net.ws.send(JSON.stringify(o));}
function clean(s){return String(s||'').replace(/[<>&"'`]/g,'').trim().slice(0,14);}
function myName(){let n='';try{n=localStorage.getItem('zs_name')||'';}catch(e){}return clean(n);}
function connect(){
  let ws;try{ws=new WebSocket('ws://'+location.host);}catch(e){refreshOv();return;}
  net.ws=ws;
  ws.onopen=()=>{net.on=true;ws.send(JSON.stringify(SPEC?{t:'hello',name:myName(),spec:1,key:specKey}:{t:'hello',name:myName()}));refreshOv();};
  ws.onmessage=ev=>{let m;try{m=JSON.parse(ev.data);}catch(e){return;}if(m)onNet(m);};
  ws.onclose=()=>{const was=net.on;net.on=false;net.ws=null;net.inGame=false;net.synced=false;net.hostId=net.id;
    if(was){state='menu';matchOver=false;H.otext.textContent=net.denied?(specKey?'رمز ناظر درست نیست — دوباره وارد کن':'برای تماشای بازی، رمز ناظر را وارد کن'):'ارتباط با سرور قطع شد — صفحه را دوباره باز کن (یا تک‌نفره بازی کن)';if(document.pointerLockElement)document.exitPointerLock();locked=false;}
    if(net.denied){document.body.classList.add('needkey');const k=$('wkey');k.value='';try{k.focus();}catch(e){}}   // the server wants the observer's password: show the box
    refreshOv();};
}
function onNet(m){
  if(m.t==='welcome'){net.id=m.id;player.id=m.id;
    const g=m.game||{};net.allowBots=g.allowBots!==false;if(g.rounds>0)matchRounds=g.rounds|0;if(g.roundSeconds>0)roundSecs=g.roundSeconds|0;if(g.startMoney>=0)startMoney=g.startMoney|0;if(g.teamSize>0)teamSize=g.teamSize|0;
    document.querySelector('#ov .tag').textContent='TACTICAL · '+teamSize+' v '+teamSize;   // the server's own settings (its .env file)
    if(!SPEC)H.otext.textContent=intro='تیم آبی در برابر تیم قرمز — هر مسابقه '+String(matchRounds).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d])+' راند است؛ تیمی که راند بیشتری ببرد برنده است.';
    return;}
  if(m.t==='denied'){net.denied=true;return;}
  if(m.t==='rooms'){            // the list of rooms and who is in each: the server sends it for as long as we are in none of them
    if(net.room>=0){            // ...so we have just walked out of one: whatever was going on in there is over for us
      if(net.inGame)matchEnd(true);if(boardFinal)showFinal(false);applyRoster([]);matchOver=false;H.otext.textContent=intro;}
    net.room=-1;net.rooms=m.rooms||[];net.addrs=m.addrs||[];net.players=[];net.hostId=null;net.phase='lobby';net.synced=false;
    refreshOv();return;}
  if(m.t==='snapreq'){if(isHost()&&net.inGame&&state!=='menu'&&curRound)ssend({t:'snapto',to:m.id,s:snapshot()});return;}
  if(m.t==='lobby'){
    const prev=net.synced?net.phase:m.phase,wasHost=isHost();net.synced=true;   // the first lobby message is a snapshot, not a transition
    net.room=m.room|0;net.players=m.players||[];for(const p of net.players)p.name=clean(p.name);net.hostId=m.host;net.settings=m.settings||net.settings;net.phase=m.phase;net.addrs=m.addrs||[];
    DIFF=DIFFS[net.settings.diff]||DIFFS.normal;
    if(isHost()){
      if(m.phase==='game'&&!net.inGame){if(prev==='lobby')startMatch();else ssend({t:'phase',phase:'lobby'});}   // start, or abort a match whose host vanished
      else if(!wasHost&&net.inGame)for(const e of ents)if(e.isBot){e.goalT=0;e.target=null;e.holdT=0;e.vy=0;}    // took over as host: adopt the bots
    }
    if(m.phase==='lobby'&&net.inGame)matchEnd(true);
    snapAsk();
    refreshOv();return;
  }
  if(m.t==='left'){const e=entById.get(m.id);if(e&&e.alive&&net.inGame&&(state==='live'||state==='freeze')&&isHost())die(e,e,false,'خروج');return;}   // also in the freeze before a round: a soldier nobody steers must not stay alive in it
  if(m.t==='g')onGame(m);
}
function onGame(m){
  if(m.k==='round'){if(!net.inGame){net.inGame=true;matchOver=false;}beginRound(m);refreshOv();return;}
  if(m.k==='snap'){if(SPEC&&m.f===net.hostId){applySnap(m.s);refreshOv();}return;}
  if(!net.inGame)return;
  switch(m.k){
    case 's':{const e=entById.get(m.f);if(e&&!e.isBot){e.tx=m.x;e.ty=m.y;e.tz=m.z;e.tyaw=m.a;e.tp=m.p;e.crouch=!!m.c;if(W[m.g])e.wkey=m.g;}break;}
    case 'b':if(!isHost())for(const r of m.l){const e=entById.get(r[0]);if(!e||!e.isBot)continue;e.tx=r[1];e.ty=r[2];e.tz=r[3];e.tyaw=r[4];e.tp=r[5];e.crouch=!!(r[6]&1);e.aim=!!(r[6]&2);}break;
    case 'shot':onShot(m);break;
    case 'hit':{const v=ent(m.to);if(v){if(owns(v))damage(v,ent(m.o),+m.d||0,!!m.h,clean(m.c));else{v.flinch=1;v.flSide=rand()<.5?-1:1;}}break;}
    case 'died':{const v=ent(m.v);if(v)onDied(v,ent(m.a)||v,!!m.h,clean(m.c),m.x==null?undefined:+m.x,m.z==null?undefined:+m.z);break;}
    case 'knife':{const e=ent(m.o);if(e){e.kick=1;const sp=spat(e.x,e.y+1.3,e.z);sNoise(sp.vol*.3,.16,1300,{type:'bandpass',q:.9,f1:400,pan:sp.pan});}
      const h=m.h;if(h&&h.length===6)bloodHit(+h[0],+h[1],+h[2],+h[3],+h[4],+h[5],false);break;}
    case 'nade':throwNade(ent(m.o),m.p[0],m.p[1],m.p[2],m.v[0],m.v[1],m.v[2],m.n,false);break;
    case 'boom':onBoom(m);break;
    case 'bhit':if(isHost()&&barrels[m.i])barrelHit(barrels[m.i],+m.d||0,ent(m.o));break;
    case 'bx':barrelBoom(barrels[m.i],ent(m.o));break;
    case 'live':goLive();break;
    case 'rend':score=[m.sc[0],m.sc[1]];if(state==='live'||state==='freeze')finishRound(m.w);break;
    case 'over':matchEnd(false);break;
    case 'sync':if(!isHost()&&state==='live')roundT=m.rt;break;
  }
}
let lastS=0,lastB=0,lastY=0;
function netTick(){
  if(!net.on||!net.inGame)return;const now=performance.now(),p=player;
  // 30 position updates a second, ~100 bytes each: with ten players every client receives well under 50 KB/s
  if(p.inRound&&p.alive&&now-lastS>33){lastS=now;gsend('s',{x:r2(p.x),y:r2(p.y),z:r2(p.z),a:r3(p.yaw),p:r3(p.pitch),c:p.crouch?1:0,g:curItem().key});}
  if(isHost()){
    if(now-lastB>66){lastB=now;const l=[];for(const e of ents)if(e.isBot&&e.alive)l.push([e.id,r2(e.x),r2(e.y),r2(e.z),r3(e.yaw),r3(e.pitchT),(e.crouch?1:0)|(e.target?2:0)]);if(l.length)gsend('b',{l});}
    if(now-lastY>2500){lastY=now;gsend('sync',{rt:r2(roundT)});}
  }
}
function puppet(e,dt){          // remote soldier: ease toward the last reported state
  const k=Math.min(1,dt*20),ox=e.x,oz=e.z;
  if(Math.abs(e.tx-e.x)+Math.abs(e.tz-e.z)>8){e.x=e.tx;e.y=e.ty;e.z=e.tz;}
  else{e.x+=(e.tx-e.x)*k;e.y+=(e.ty-e.y)*k;e.z+=(e.tz-e.z)*k;}
  e.yaw+=(((e.tyaw-e.yaw+PI)%TAU+TAU)%TAU-PI)*k;e.pitchT=e.tp;
  const mv=Math.hypot(e.x-ox,e.z-oz);e.moving=mv>dt*1.2;
  if(e.moving){e.walk+=dt*11;e.stepD+=mv;if(e.stepD>2.3){e.stepD=0;const sp=spat(e.x,e.y,e.z);if(sp.d<16)sStep(sp.vol*.22,sp.pan);}}
}

/* ================= ROUND FLOW ================= */
function buildRoster(){         // host only: humans keep their chosen team, bots fill the rest
  const list=[],cnt=[0,0],hum=net.on?net.players.filter(p=>p.team===0||p.team===1):[{id:player.id,name:player.name,team:0}];
  for(const p of hum){if(cnt[p.team]>=teamSize)continue;list.push({id:p.id,team:p.team,name:p.name,slot:cnt[p.team]++});}
  const fill=!net.on||net.settings.bots;
  for(let t=0;t<2;t++){if(!fill&&cnt[t]>0)continue;let bi=0;
    while(cnt[t]<teamSize){const r=rand();list.push({id:'b'+t+bi,team:t,name:NAMES[t][bi]||NAMES[t][bi%5]+' '+(1+(bi/5|0)),bot:1,slot:cnt[t]++,
      w:roundNo<2?'pistol':roundNo<3?(r<.6?'smg':'pistol'):(r<.3?'smg':r<.45?'shotgun':r<.9?'rifle':'sniper'),ar:roundNo<2?0:roundNo<3?50:100,nd:roundNo>2&&rand()<.5?1:0});
      bi++;if(!fill)break;}}
  return list;
}
function startRound(){roundNo++;const m={n:roundNo,of:matchRounds,r:buildRoster(),sc:[score[0],score[1]]};gsend('round',m);beginRound(m);}
function beginRound(m){
  curRound=m;matchWon=false;if(boardFinal)showFinal(false);roundNo=m.n;score=[m.sc[0],m.sc[1]];const p=player;
  if(m.n===1){p.money=startMoney;p.inv={1:null,2:null};p.slot=2;p.last=2;p.armor=0;p.kills=0;p.deaths=0;p.hs=0;p.nades=0;H.feed.innerHTML='';clearMarks();}
  applyRoster(m.r);
  if(m.n===1)for(const e of ents){e.kills=0;e.deaths=0;e.hs=0;}
  for(let i=nades.length-1;i>=0;i--)dropNade(i);
  clearBlood();recReset();smokeEm.length=0;
  for(const b of barrels){b.alive=true;b.hp=40;b.fuse=-1;b.box.off=false;b.mesh.visible=true;}
  for(const r of m.r){const e=ent(r.id);if(!e)continue;
    e.x=e.team?39:-39;e.z=(r.slot-(teamSize-1)/2)*3;e.y=0;e.vy=0;e.yaw=e.team?PI/2:-PI/2;e.hp=100;e.alive=true;e.spotT=0;e.crouch=false;e.onGround=true;e.lad=null;e.ladGoT=0;e.ladT=0;
    if(e===p){p.vx=p.vz=0;p.pitch=0;p.reloadT=0;p.bloom=0;p.streak=0;p.stepLag=0;if(!p.inv[2])give('pistol');if(!p.inv[3])give('knife');if(!p.inv[p.slot])p.slot=2;
      for(const s of [1,2]){const it=p.inv[s];if(it){const w=W[it.key];it.ammo=w.mag;it.reserve=w.reserve;}}
      adsT=0;vmM.sleeve.color.set(p.team?0x9a4a32:0x2d4f86).convertSRGBToLinear();buildVM();}
    else{e.tx=e.x;e.ty=0;e.tz=e.z;e.tyaw=e.yaw;e.tp=0;e.target=null;e.goalT=0;e.reloadT=0;e.deathT=0;e.pause=0;e.pitchV=0;e.pitchT=0;e.crV=0;e.kick=0;e.flashT=0;e.holdT=0;e.moving=false;e.aim=!e.isBot;
      if(e.isBot){e.wkey=W[r.w]?r.w:'pistol';e.ammo=W[e.wkey].mag;e.armor=r.ar||0;e.nade=r.nd||0;e.role=rand()<.3?1:rand()<.3?3:0;e.skill=.036+rand()*.026;}
      const M_=e.M;M_.root.rotation.set(0,e.yaw,0);M_.root.position.set(e.x,0,e.z);M_.root.visible=true;M_.flash.visible=false;M_.aL.rotation.z=.55;M_.aR.rotation.z=-.2;M_.head.rotation.set(0,0,0);
      e.flinch=0;e.bleedT=0;e.floorY=undefined;e.hid=false;
      if(e.tag)e.tag.visible=SPEC||(p.inRound&&e.team===p.team);}
  }
  if(!p.inRound){p.alive=false;if(!p.inv[2])give('pistol');p.slot=p.inv[p.slot]?p.slot:2;}
  state='freeze';stateT=4;roundT=roundSecs;elapsed=0;if(!SPEC)specT=null;slowT=0;hurt=0;H.msg.style.color='#fff';aimE=null;
  precompile();   // soldiers, name tags and their muzzle flashes now exist: compile them during the freeze, not on their first shot
  say('راند '+roundNo,SPEC?'حالت ناظر':p.inRound?(MOBILE?'🛒 = فروشگاه':'B = فروشگاه'):'تماشاچی — یک تیم انتخاب کن تا از راند بعد بازی کنی');sTone(440,660,.25,.12,{type:'triangle'});sTone(660,880,.3,.1,{type:'triangle',at:.2});
}
function goLive(){if(state!=='freeze')return;state='live';say('شروع!','',1);}
// A watcher (the /watch page) who arrives in the middle of a match does not wait for the next round: it asks the host, through the
// server, for a snapshot of the round in progress — who is in it, who is still alive and where, the score, the clocks — and joins at once.
let curRound=null;   // the 'round' message of the round being played (every client keeps it, so a new host can answer too)
function snapAsk(){if(SPEC&&net.on&&net.phase==='game'&&!net.inGame)ssend({t:'snap'});}
function snapshot(){            // host
  return {n:roundNo,of:matchRounds,sc:[score[0],score[1]],r:curRound.r,st:state,sT:r2(stateT),rt:r2(roundT),el:r2(elapsed),
    e:ents.map(e=>[e.id,e.alive?1:0,r2(e.x),r2(e.y),r2(e.z),r3(e.yaw),e.kills,e.deaths,e.hs||0,e.isPlayer?curItem().key:e.wkey]),
    b:barrels.map(b=>b.alive?1:0)};
}
function applySnap(s){          // watcher
  if(net.inGame||!s||!Array.isArray(s.r)||!Array.isArray(s.sc)||!Array.isArray(s.e))return;
  net.inGame=true;matchOver=false;beginRound({n:+s.n||1,of:s.of,r:s.r,sc:[+s.sc[0]||0,+s.sc[1]||0]});   // everyone at their spawn, as at the start of the round...
  for(const a of s.e){const e=entById.get(a[0]);if(!e)continue;                                         // ...then moved to where they really are
    e.x=e.tx=+a[2]||0;e.y=e.ty=+a[3]||0;e.z=e.tz=+a[4]||0;e.yaw=e.tyaw=+a[5]||0;e.kills=a[6]|0;e.deaths=a[7]|0;e.hs=a[8]|0;if(W[a[9]])e.wkey=a[9];
    if(!a[1]){e.alive=false;e.hp=0;e.hid=true;if(e.tag)e.tag.visible=false;}}                           // already dead: not drawn until the next round
  if(Array.isArray(s.b))barrels.forEach((b,i)=>{if(!s.b[i]){b.alive=false;b.fuse=-1;b.box.off=true;b.mesh.visible=false;}});
  state=s.st==='live'||s.st==='end'?s.st:'freeze';stateT=+s.sT||0;roundT=+s.rt||0;elapsed=+s.el||0;
  if(state==='end')say('','');else if(state==='live')say('راند '+roundNo,'حالت ناظر',2.5);   // the round banner is normally cleared by the start of the round, which this watcher missed
}
function endRound(win){         // host only
  if(state!=='live')return;if(win>=0)score[win]++;gsend('rend',{w:win,sc:[score[0],score[1]]});finishRound(win);
}
function finishRound(win){
  state='end';stateT=4.5;closeBuy();slowT=1.1;const p=player,mine=SPEC?win>=0:win===p.team;
  if(p.inRound)p.money=Math.min(16000,p.money+(mine?3000:1900));
  say(win<0?'تساوی':win===0?'تیم آبی راند را برد':'تیم قرمز راند را برد',p.inRound?(mine?'+$3000':'+$1900'):'');H.msg.style.color=win===0?'#4da3ff':win===1?'#ff5a45':'#fff';
  if(mine){sTone(523,523,.2,.13,{type:'triangle',at:.3});sTone(659,659,.2,.13,{type:'triangle',at:.5});sTone(784,784,.4,.13,{type:'triangle',at:.7});}
  else{sTone(392,392,.25,.13,{type:'triangle',at:.3});sTone(311,311,.5,.13,{type:'triangle',at:.55});}
}
let matchT0=0;
// rounds in a match (it ends sooner once the team behind can no longer catch up), seconds in a round, money at the start of a
// match, players in a team. These are the values for playing alone; a server says its own (from its .env file) when it welcomes us.
let matchRounds=9,roundSecs=115,startMoney=800,teamSize=5;
function newMatch(){score=[0,0];roundNo=0;matchOver=false;matchT0=performance.now();startRound();}
function matchDecided(){return roundNo>=matchRounds||Math.abs(score[0]-score[1])>matchRounds-roundNo;}   // all rounds played, or the trailing team can no longer catch up
function startMatch(){net.inGame=true;newMatch();refreshOv();}
function matchEnd(aborted){
  const p=player,res=Math.sign(score[p.team]-score[1-p.team]);matchOver=true;state='menu';closeBuy();showBoard(false);say('','');
  H.otext.textContent=aborted?'بازی متوقف شد (میزبان خارج شد)':(SPEC?(score[0]>score[1]?'تیم آبی برنده شد — ':score[1]>score[0]?'تیم قرمز برنده شد — ':'مساوی — '):res>0?'پیروزی! ':res<0?'شکست! ':'مساوی! ')+'آبی '+score[0]+' : '+score[1]+' قرمز';
  if(net.on){const host=isHost();net.inGame=false;
    if(host&&!aborted){   // the host reports the final result; the server writes it to results/ so it can be read later, even with the server off
      ssend({t:'result',score:[score[0],score[1]],rounds:roundNo,of:matchRounds,dur:Math.round((performance.now()-matchT0)/1000),players:ents.map(e=>({n:e.name,t:e.team,b:e.isBot?1:0,k:e.kills,h:e.hs||0,d:e.deaths}))});
      ssend({t:'phase',phase:'lobby'});}}
  if(document.pointerLockElement)document.exitPointerLock();
  mobLock(false);
  matchWon=!aborted;if(matchWon)showFinal(true,true);   // the final ranking, over the menu
}

/* ================= INPUT ================= */
const ov=H.ov,L={};['off','lobby','nm','rooms','inroom','rname','lb','lr','lnone','hostbox','startBtn','lstat','botsBtn'].forEach(i=>L[i]=$(i));
function refreshOv(){
  ov.style.display=locked?'none':'flex';document.body.classList.toggle('playing',locked);
  if(net.on){L.off.style.display='none';L.lobby.style.display='block';ov.style.cursor='default';renderLobby();}
  else{L.off.style.display='block';L.lobby.style.display='none';ov.style.cursor='pointer';const menu=state==='menu';H.diffs.style.display=menu&&net.allowBots?'flex':'none';H.resume.style.display=menu?'none':'block';$('offnote').textContent=net.allowBots?'بازی تک‌نفره با بات‌ها — برای بازی شبکه‌ای فایل start-server.bat را اجرا کن':'بات‌ها در تنظیمات سرور غیرفعال هستند.';}
}
function renderLobby(){
  if(!net.on)return;
  const hall=net.room<0,adr=net.addrs.length?'آدرس برای بقیه: '+net.addrs[0]+'\n'+(SPEC?'':'آدرس ناظر (فقط تماشا): '+net.addrs[0]+'/watch\n'):'';
  L.rooms.style.display=hall?'flex':'none';L.inroom.style.display=hall?'none':'block';
  if(hall){             // in no room yet: a card for each of them, with who is in it and a way in
    const mk=(tag,cls,txt)=>{const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;};
    L.rooms.textContent='';
    net.rooms.forEach((r,i)=>{
      const all=r.players||[],ps=all.filter(p=>!p.spec).sort((a,b)=>(a.team&3)-(b.team&3)),full=!SPEC&&ps.length>=2*teamSize,live=r.phase==='game';   // blue first, then red, then whoever has no team yet (-1&3 is 3). A room holds two full teams; watchers are not counted
      const d=mk('div','room'+(live?' live':''),''),ul=mk('ul','',''),b=mk('button','',full?'اتاق پر است':SPEC?'▶ تماشای این اتاق':'▶ ورود به این اتاق');
      for(const p of ps)ul.appendChild(mk('li',p.team===0?'tb':p.team===1?'tr':'',clean(p.name)));
      if(!ps.length)ul.appendChild(mk('li','none','هنوز کسی نیست'));
      b.dataset.act='room';b.dataset.v=i;b.disabled=full;
      d.append(mk('h3','','اتاق '+(i+1)),mk('div','rst',(live?'بازی در جریان':'در لابی')+' · '+ps.length+' از '+2*teamSize+' بازیکن'+(all.length>ps.length?' · 👁 '+(all.length-ps.length):'')),ul,b);
      L.rooms.appendChild(d);});
    L.lstat.textContent=adr;if(document.activeElement!==L.nm&&!L.nm.value)L.nm.value=myName();
    return;}
  L.hostbox.style.display=net.allowBots?'':'none';
  L.rname.textContent='اتاق '+(net.room+1);
  const me=net.players.find(p=>p.id===net.id),host=isHost(),ul=[L.lb,L.lr],cnt=[0,0],none=[],specs=[],hp=net.players.find(p=>p.id===net.hostId),hn=hp?'★ '+hp.name:'★';   // hn: the host by name, for whoever is waiting for them
  ul[0].textContent='';ul[1].textContent='';
  for(const p of net.players){if(p.spec){specs.push(p.name);continue;}if(p.team!==0&&p.team!==1){none.push((p.id===net.hostId?'★ ':'')+p.name);continue;}
    const li=document.createElement('li');li.textContent=(p.id===net.hostId?'★ ':'')+p.name;if(p.id===net.id)li.className='me';ul[p.team].appendChild(li);cnt[p.team]++;}
  if(net.settings.bots)for(let t=0;t<2;t++)for(let i=cnt[t];i<teamSize;i++){const li=document.createElement('li');li.className='bot';li.textContent='بات';ul[t].appendChild(li);}
  L.lnone.textContent=(none.length?'هنوز تیم انتخاب نکرده: '+none.join('، '):'')+(none.length&&specs.length?'   ·   ':'')+(specs.length?'👁 در حال تماشا: '+specs.join('، '):'');   // everyone can see who is watching
  for(const b of L.lobby.querySelectorAll('button[data-act=team]')){const v=+b.dataset.v,mine=!!me&&me.team===v;b.className=mine?'on':'';b.disabled=!mine&&cnt[v]>=teamSize;b.textContent=mine?'✓ در این تیم هستی':cnt[v]>=teamSize?'تیم پر است':'پیوستن';}
  for(const b of L.hostbox.querySelectorAll('button')){b.disabled=!host;if(b.dataset.act==='diff')b.className=net.settings.diff===b.dataset.v?'on':'';}
  L.botsBtn.textContent=net.settings.bots?'روشن':'خاموش';L.botsBtn.className=net.settings.bots?'on':'';
  const sb=L.startBtn;
  if(SPEC){sb.disabled=!net.inGame;sb.textContent=net.inGame?(MOBILE?'▶ تماشای بازی':'▶ تماشای بازی (کلیک کن)'):net.phase==='game'?'بازی در جریان است — در حال گرفتن تصویر…':'منتظر شروع بازی توسط میزبان ('+hn+')…';}
  else if(net.inGame){sb.disabled=false;sb.textContent=MOBILE?'▶ ورود به بازی':'▶ ورود به بازی (کلیک کن)';}
  else if(net.phase==='game'){sb.disabled=true;sb.textContent='بازی در جریان است — از راند بعد وارد می‌شوی';}
  else if(host){sb.disabled=false;sb.textContent='▶ شروع بازی';}
  else{sb.disabled=true;sb.textContent='منتظر میزبان ('+hn+') برای شروع…';}
  L.lstat.textContent=adr+net.players.length+' نفر در این اتاق';   // one line each (#lstat keeps the line breaks)
  if(document.activeElement!==L.nm&&me)L.nm.value=me.name;
}
L.nm.addEventListener('change',()=>{const n=clean(L.nm.value);if(!n)return;try{localStorage.setItem('zs_name',n);}catch(e){}ssend({t:'name',name:n});});
L.nm.addEventListener('keydown',e=>{if(e.key==='Enter')L.nm.blur();});
function lockPtr(){
  if(MOBILE){mobLock(true);   // no pointer lock on phones: go fullscreen + landscape where the browser allows it
    try{const el=document.documentElement;if(el.requestFullscreen&&!document.fullscreenElement)el.requestFullscreen({navigationUI:'hide'}).then(()=>{try{screen.orientation.lock('landscape').catch(()=>{});}catch(e){}}).catch(()=>{});}catch(e){}
    return;}
  try{const r=canvas.requestPointerLock();if(r&&r.catch)r.catch(()=>{});}catch(e){}}
ov.addEventListener('click',e=>{
  initAudio();if(AC&&AC.state==='suspended')AC.resume();
  const b=e.target.closest?e.target.closest('button'):null;
  if(net.on){
    if(!b||b.disabled)return;const act=b.dataset.act,v=b.dataset.v;
    if(act==='team')ssend({t:'team',team:+v});
    else if(act==='room')ssend({t:'room',room:+v});   // into that room, or (-1) back out to the list of them
    else if(act==='bots'){if(isHost())ssend({t:'set',bots:!net.settings.bots});}
    else if(act==='diff'){if(isHost())ssend({t:'set',diff:v});}
    else if(act==='start'){if(net.inGame)lockPtr();else if(isHost()&&net.phase==='lobby'){ssend({t:'phase',phase:'game'});lockPtr();}}
    return;
  }
  if(state==='menu'){if(!net.allowBots||!b||!b.dataset.d)return;DIFF=DIFFS[b.dataset.d];newMatch();}
  lockPtr();
});
document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===canvas;
  if(!locked){for(const k in keys)keys[k]=false;mouseDown=false;aimHeld=false;showBoard(false);if(!net.on&&state!=='menu')H.otext.textContent='بازی متوقف شد';}
  refreshOv();});
document.addEventListener('mousemove',e=>{if(SPEC){if(locked&&specFree){fc.yaw-=e.movementX*.0022;fc.pitch=clamp(fc.pitch-e.movementY*.0022,-1.5,1.5);}return;}if(!locked||!player.alive)return;const w=W[curItem().key],s=.0022*lerp(1,w.fov/BASEFOV,adsT);
  player.yaw-=e.movementX*s;player.pitch=clamp(player.pitch-e.movementY*s,-1.5,1.5);mdx+=e.movementX;mdy+=e.movementY;});
document.addEventListener('mousedown',e=>{if(!locked)return;if(SPEC){if(e.button===0)specNext(1);else if(e.button===2)specNext(-1);return;}if(e.button===0){mouseDown=true;trigger=true;}if(e.button===2)aimHeld=true;});
document.addEventListener('mouseup',e=>{if(e.button===0)mouseDown=false;if(e.button===2)aimHeld=false;});
document.addEventListener('contextmenu',e=>{if(locked)e.preventDefault();});
document.addEventListener('wheel',e=>{if(!locked)return;if(SPEC){specNext(e.deltaY>0?1:-1);return;}let s=player.slot;const step=e.deltaY>0?1:2;for(let i=0;i<3;i++){s=(s-1+step)%3+1;if(player.inv[s]){switchTo(s);break;}}});
document.addEventListener('keydown',e=>{
  if(!locked){   // in the menu after a match: Tab brings the final ranking back, Tab or Esc puts it away
    if(!e.repeat&&(boardFinal?e.code==='Tab'||e.code==='Escape':e.code==='Tab'&&matchOver&&matchWon)){e.preventDefault();showFinal(!boardFinal);}
    return;}
  if(e.code==='Space'||e.code==='Tab')e.preventDefault();if(e.repeat)return;keys[e.code]=true;
  if(SPEC){if(e.code==='Tab')showBoard(true);else if(e.code==='ArrowRight')specNext(1);else if(e.code==='ArrowLeft')specNext(-1);else if(e.code==='KeyV'){spec3=!spec3;specFree=false;specCut=true;}else if(e.code==='KeyF')specFreeToggle();return;}
  if(rp&&e.code==='Space'){replayEnd();return;}
  const d=e.code.indexOf('Digit')===0?+e.code[5]:0;
  if(e.code==='Tab')showBoard(true);
  else if(e.code==='KeyB'&&player.alive){buyOpen=!buyOpen;H.buy.style.display=buyOpen?'block':'none';}
  else if(buyOpen&&d>=1&&d<=7)buy(d);
  else if(d>=1&&d<=3)switchTo(d);
  else if(e.code==='KeyQ')switchTo(player.last);
  else if(e.code==='KeyR')reload();
  else if(e.code==='KeyG')playerNade();
});
document.addEventListener('keyup',e=>{keys[e.code]=false;if(e.code==='Tab')showBoard(false);});
H.board.addEventListener('click',()=>{if(boardFinal)showFinal(false);});

/* ================= TOUCH CONTROLS (phones and tablets) ================= */
// Left part of the screen: a joystick that appears under the thumb. Anywhere else: drag to look. Round buttons for the rest.
// The thumb holding the fire button can keep dragging to aim.
const stick={on:false,id:-1,ox:0,oy:0,x:0,y:0},tBuyEl=MOBILE?document.querySelector('#touch [data-b=buy]'):null;
function mobLock(v){   // phones have no pointer lock: "locked" just means the touch controls are live
  locked=v;
  if(!v){for(const k in keys)keys[k]=false;mouseDown=false;aimHeld=false;stick.on=false;stick.x=stick.y=0;showBoard(false);closeBuy();if(!net.on&&state!=='menu')H.otext.textContent='بازی متوقف شد';
    if(MOBILE){$('tstick').style.display='none';for(const el of document.querySelectorAll('#touch .on'))el.classList.remove('on');}}
  refreshOv();
}
if(MOBILE){
  const T=$('touch'),SK=$('tstick'),KN=SK.firstElementChild,R=48,looks=new Map(),btns=new Map();   // touch id → last position / button name
  const setBtn=(n,on)=>{const el=T.querySelector('[data-b='+n+']');if(el)el.classList.toggle('on',on);};
  const press=n=>{const p=player;
    if(n==='fire'){mouseDown=true;trigger=true;}
    else if(n==='aim'){if(W[curItem().key].melee){aimHeld=true;setTimeout(()=>{aimHeld=false;},160);}else{aimHeld=!aimHeld;setBtn('aim',aimHeld);}}   // knife: one heavy stab; guns: toggle aiming
    else if(n==='jump')keys.Space=true;
    else if(n==='crouch'){keys.KeyC=!keys.KeyC;setBtn('crouch',!!keys.KeyC);}
    else if(n==='reload')reload();
    else if(n==='nade')playerNade();
    else if(n==='swap'){let sl=p.slot;for(let i=0;i<3;i++){sl=sl%3+1;if(p.inv[sl]){switchTo(sl);break;}}aimHeld=false;setBtn('aim',false);}
    else if(n==='buy'){if(p.alive){buyOpen=!buyOpen;H.buy.style.display=buyOpen?'block':'none';}}
    else if(n==='pause')mobLock(false);
  };
  const release=n=>{if(n==='fire')mouseDown=false;else if(n==='jump')keys.Space=false;};
  T.addEventListener('touchstart',e=>{e.preventDefault();if(rp){replayEnd();return;}
    if(SPEC){const t=e.changedTouches[0];if(t&&t.target.closest&&t.target.closest('[data-b=pause]'))mobLock(false);else specNext(1);return;}   // watcher: a tap moves on to the next player
    for(const t of e.changedTouches){const b=t.target.closest?t.target.closest('[data-b]'):null;
      if(b){const n=b.dataset.b;btns.set(t.identifier,n);press(n);if(n==='fire')looks.set(t.identifier,[t.clientX,t.clientY]);continue;}
      if(!stick.on&&t.clientX<innerWidth*.42&&t.clientY>innerHeight*.22){stick.on=true;stick.id=t.identifier;stick.ox=t.clientX;stick.oy=t.clientY;stick.x=stick.y=0;
        SK.style.display='block';SK.style.left=t.clientX+'px';SK.style.top=t.clientY+'px';KN.style.transform='translate(-50%,-50%)';}
      else looks.set(t.identifier,[t.clientX,t.clientY]);}
  },{passive:false});
  T.addEventListener('touchmove',e=>{e.preventDefault();
    for(const t of e.changedTouches){
      if(stick.on&&t.identifier===stick.id){let dx=t.clientX-stick.ox,dy=t.clientY-stick.oy;const l=Math.hypot(dx,dy);if(l>R){dx*=R/l;dy*=R/l;}stick.x=dx/R;stick.y=dy/R;
        KN.style.transform='translate(calc(-50% + '+dx.toFixed(0)+'px),calc(-50% + '+dy.toFixed(0)+'px))';continue;}
      const q=looks.get(t.identifier);if(!q)continue;const dx=t.clientX-q[0],dy=t.clientY-q[1];q[0]=t.clientX;q[1]=t.clientY;
      if(player.alive){const k=.0046*lerp(1,W[curItem().key].fov/BASEFOV,adsT);player.yaw-=dx*k;player.pitch=clamp(player.pitch-dy*k,-1.5,1.5);mdx+=dx;mdy+=dy;}}
  },{passive:false});
  const end=e=>{e.preventDefault();for(const t of e.changedTouches){
    if(stick.on&&t.identifier===stick.id){stick.on=false;stick.x=stick.y=0;SK.style.display='none';}
    looks.delete(t.identifier);const n=btns.get(t.identifier);if(n){release(n);btns.delete(t.identifier);}}};
  T.addEventListener('touchend',end,{passive:false});T.addEventListener('touchcancel',end,{passive:false});
  // tappable HUD: weapon slots, shop rows, scoreboard
  H.slots.addEventListener('click',e=>{const el=e.target.closest('[data-s]');if(!el||!locked)return;if(el.dataset.s==='g')playerNade();else switchTo(+el.dataset.s);});
  H.buy.addEventListener('click',e=>{const r=e.target.closest('div[data-p]');if(!r){closeBuy();return;}buy([...H.buy.querySelectorAll('div[data-p]')].indexOf(r)+1);});
  $('top').addEventListener('click',()=>{if(locked)showBoard(!boardOpen);});
  H.board.addEventListener('click',()=>showBoard(false));
  H.resume.textContent='▶ برای ادامه لمس کن';
}

/* ================= PLAYER ================= */
function playerUpdate(dt){
  const p=player;if(!p.alive)return;
  const live=state!=='freeze',w=W[curItem().key];
  let f=0,s=0;if(live){if(keys.KeyW)f++;if(keys.KeyS)f--;if(keys.KeyD)s++;if(keys.KeyA)s--;if(stick.on&&Math.hypot(stick.x,stick.y)>.15){f=-stick.y;s=stick.x;}}strafeIn=s;
  if(keys.KeyC)p.crouch=true;else if(p.crouch&&overlapTop(p.x,p.y,p.z,1.8)===NOHIT)p.crouch=false;
  const aiming=aimHeld&&!w.melee&&p.reloadT<=0&&p.switchT<=0;adsT=clamp(adsT+(aiming?dt*7:-dt*8),0,1);
  let sp=p.crouch?2.7:(keys.ShiftLeft||keys.ShiftRight)?3.2:6.3;if(adsT>.5)sp*=w.zoom?.45:.7;if(w.melee)sp*=1.12;   // lighter on your feet with the knife out
  const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);let wx=-sn*f+cs*s,wz=-cs*f-sn*s;const l=Math.hypot(wx,wz),mag=stick.on?Math.min(1,l):1;if(l>0){wx=wx/l*sp*mag;wz=wz/l*sp*mag;}
  // Ladders: push towards the wall to climb, away from it to come down, let go of the keys to hang on, jump to let go.
  // From the ground you have to walk straight at the ladder to get on, so brushing past one does nothing.
  if(p.ladT>0)p.ladT-=dt;
  let L=p.ladT>0?null:ladderAt(p),into=0;const quiet=keys.ShiftLeft||keys.ShiftRight;
  if(L){into=l>0?-(wx*L.nx+wz*L.nz)/sp:0;if(p.onGround&&(keys.Space||into<.5||p.y>L.y1-.3))L=null;}
  if(L&&keys.Space&&live&&!p.jumpLock){p.vy=5;p.vx=L.nx*4;p.vz=L.nz*4;p.ladT=.45;p.jumpLock=true;L=null;sStep(.12,0);}
  if(L){const y0=p.y;ladderMove(p,L,into>.25?1:into<-.25?-1:0,dt,quiet?.55:1);p.coyote=0;
    p.ladD=(p.ladD||0)+Math.abs(p.y-y0);if(p.ladD>.55){p.ladD=0;if(!quiet){sStep(.1,0);sPing(760+rand()*260,.07,.03);}}}     // boots on the rungs
  else{
    const k=Math.min(1,dt*(p.onGround?13:2.5));p.vx+=(wx-p.vx)*k;p.vz+=(wz-p.vz)*k;
    if(p.onGround)p.coyote=.1;else p.coyote-=dt;
    if(keys.Space&&p.coyote>0&&live&&!p.jumpLock){p.vy=7.3;p.coyote=0;p.jumpLock=true;sStep(.12,0);}
    p.vy-=22*dt;moveEnt(p,p.vx*dt,p.vy*dt,p.vz*dt);
  }
  if(!keys.Space)p.jumpLock=false;
  const v2=Math.hypot(p.vx,p.vz);
  if(p.landV<-5){camDip=Math.min(.3,-p.landV*.018);sStep(.3,0);}p.landV=0;
  if(p.onGround){bob+=dt*v2*1.15;p.stepD+=v2*dt;if(p.stepD>2.2){p.stepD=0;if(v2>3.6)sStep(.13,0);}}
  p.eye+=((p.crouch?1.1:1.6)-p.eye)*Math.min(1,dt*14);
  p.bloom=Math.max(0,p.bloom-dt*.09);
  if(p.switchT>0)p.switchT-=dt;if(pumpT>0)pumpT-=dt;if(nadeT>0)nadeT-=dt;if(nadeCd>0)nadeCd-=dt;if(knifeT>0)knifeT-=dt;
  if(p.reloadT>0){p.reloadT-=dt;if(p.reloadT<=0){const it=curItem(),ww=W[it.key],n=Math.min(ww.mag-it.ammo,it.reserve);it.ammo+=n;it.reserve-=n;}}
  if(state==='live'&&!buyOpen){if(w.melee&&aimHeld)knife(true);else if(w.auto?mouseDown:trigger)playerFire();}
  trigger=false;
}

/* ================= BOTS ================= */
function turn(a,b,m){const d=((b-a+PI)%TAU+TAU)%TAU-PI;return Math.abs(d)<=m?b:a+Math.sign(d)*m;}
function angDiff(a,b){return Math.abs(((b-a+PI)%TAU+TAU)%TAU-PI);}
function nearestEnemy(b){let best=null,bd=1e9;for(const c of ents){if(!c.alive||c.team===b.team)continue;const d=Math.hypot(c.x-b.x,c.z-b.z);if(d<bd){bd=d;best=c;}}return best;}
function setGoal(b,x,y,z,t){b.ladGoT=0;const n=goalNode(x,y,z);if(n<0){b.goalT=1;return;}const c=n%NC,ci=c%GW;b.gx=-MX+ci+.5;b.gz=-MZ+(c-ci)/GW+.5;b.gy=nh[n];b.goalT=t;bfs(b.dist,n);}
const HIGH=[[-31.5,3.1,0],[-31.5,3.1,-8],[0,3.1,-12],[0,3.1,0],[-18,3.5,-23.5],[-20,5.2,19.5]];
function pickGoal(b){
  if(b.role===1){const p=HIGH[rand()*HIGH.length|0],s=b.team?-1:1;b.role=2;setGoal(b,p[0]*s,p[1],p[2]*s,30);return;}
  if(b.role>=3&&b.role<=5){const s=b.team?-1:1,w=[[-12,-UD,0],[12,-UD,0],[12,0,rand()<.5?21:-21]][b.role-3];b.role++;setGoal(b,w[0]*s,w[1],w[2]*s,30);return;}   // tunnel flank: own side down, under the middle, up on the enemy side
  if(elapsed>40||rand()<.35){const e=nearestEnemy(b);if(e){setGoal(b,e.x,e.y,e.z,4+rand()*4);return;}}
  const p=POI[rand()*POI.length|0];setGoal(b,p[0],p[1],p[2],24);
}
function botNade(b){const dx=b.lx-b.x,dz=b.lz-b.z,d=Math.hypot(dx,dz),dy=b.ly-(b.y+1.5),th=.7,den=2*Math.cos(th)*Math.cos(th)*(d*Math.tan(th)-dy);if(den<=0)return;
  const v=Math.min(24,Math.sqrt(20*d*d/den))*(.94+rand()*.1),ya=Math.atan2(-dx,-dz)+gauss()*.05,ch=Math.cos(th)*v;b.nade--;
  throwNade(b,b.x-Math.sin(ya)*.5,b.y+1.5,b.z-Math.cos(ya)*.5,-Math.sin(ya)*ch,Math.sin(th)*v,-Math.cos(ya)*ch);}
function botSee(b){
  const fx=-Math.sin(b.yaw),fz=-Math.cos(b.yaw),ey=b.y+(b.crouch?1.05:1.55);let best=null,bd=1e9,bh=false;
  for(const c of ents){if(!c.alive||c.team===b.team)continue;const dx=c.x-b.x,dz=c.z-b.z,d=Math.hypot(dx,dz);if(d>(W[b.wkey].zoom?95:62)||d>=bd)continue;
    if(c!==b.target&&d>6&&(dx*fx+dz*fz)/d<.25&&!(c.spotT>1.5&&d<50))continue;
    const cy=c.y+(c.crouch?.7:1.1),hy=c.y+(c.crouch?1.17:1.62);
    if(los(b.x,ey,b.z,c.x,cy,c.z)){best=c;bd=d;bh=false;}else if(los(b.x,ey,b.z,c.x,hy,c.z)){best=c;bd=d;bh=true;}}
  if(best){if(b.target!==best){b.target=best;b.chaseT=0;b.react=(.26+rand()*.4)*DIFF.react*(W[b.wkey].zoom?1.6:1);if(bd>12&&b.y<1&&rand()<.3)b.crouch=true;}
    b.headOnly=bh;best.spotT=Math.max(best.spotT,1);b.lx=best.x;b.ly=best.y;b.lz=best.z;}
  else if(b.target){b.target=null;b.crouch=false;const d=Math.hypot(b.lx-b.x,b.lz-b.z);if(b.nade>0&&d>9&&d<30&&rand()<.45)botNade(b);setGoal(b,b.lx,b.ly,b.lz,6);}
}
function botUpdate(b,dt){
  if(b.target&&!b.target.alive){b.target=null;b.crouch=false;}
  b.think-=dt;if(b.think<=0){b.think=.1+rand()*.08;botSee(b);}
  if(b.pause>0)b.pause-=dt;
  const w=W[b.wkey],spd=5;let mx=0,mz=0;
  if(b.target){
    const t=b.target,dx=t.x-b.x,dz=t.z-b.z,d=Math.hypot(dx,dz)||.01,want=Math.atan2(-dx,-dz);
    b.yaw=turn(b.yaw,want,dt*7.5);
    const ey=b.y+(b.crouch?1.05:1.55);let ty=t.y+(t.crouch?.75:1.1);if(b.headOnly)ty=t.y+(t.crouch?1.17:1.6);
    b.pitchT=Math.atan2(ty-ey,d);
    b.strafeT-=dt;if(b.strafeT<=0){b.strafe=(rand()*3|0)-1;b.strafeT=.4+rand()*.8;}
    const far=w.pellets>1?9:w.zoom?55:26;
    if(d>far||(b.headOnly&&d>10&&Math.abs(t.y-b.y)>1.5)){b.crouch=false;b.chaseT-=dt;if(b.chaseT<=0){b.chaseT=1.5;setGoal(b,t.x,t.y,t.z,6);}
      navDir(b,navOut);mx=navOut.x*.85;mz=navOut.z*.85;}
    else if(!b.crouch){const k=b.y>1.5?.22:.55,fx=-Math.sin(b.yaw),fz=-Math.cos(b.yaw);mx=Math.cos(b.yaw)*b.strafe*k;mz=-Math.sin(b.yaw)*b.strafe*k;
      if(d<4){mx-=fx*.6;mz-=fz*.6;}}
    b.react-=dt;
    if(b.react<=0&&b.reloadT<=0&&b.ammo>0&&b.pause<=0&&time>=b.nextShot&&angDiff(b.yaw,want)<.2){
      b.nextShot=time+w.rate*(w.auto?1.3:1)+(w.auto?0:.25+rand()*.2);b.ammo--;if(w.auto&&--b.burst<=0){b.burst=2+(rand()*5|0);b.pause=.25+rand()*.5;}
      if(!b.headOnly&&rand()<.12)ty+=.5;
      const sg=b.skill*DIFF.sig*(b.moving?1.5:1)*(b.crouch?.75:1)*(w.zoom?.45:1)+(w.pellets>1?w.spread:0);
      fireWeapon(b,b.wkey,b.x,ey,b.z,want,Math.atan2(ty-ey,d),sg,b.x-Math.sin(b.yaw)*.75,ey-.22,b.z-Math.cos(b.yaw)*.75);
      b.kick=1;b.flashT=.06;
    }
  }else{
    b.pitchT=0;
    if(b.holdT>0){b.holdT-=dt;b.yaw=turn(b.yaw,(b.team?PI/2:-PI/2)+Math.sin(time*.7+b.skill*90)*.8,dt*1.6);}
    else{b.goalT-=dt;
      if(b.goalT<=0||(Math.hypot(b.gx-b.x,b.gz-b.z)<1.6&&Math.abs(b.gy-b.y)<1.2)){if(b.role===2&&b.goalT>0){b.role=0;b.holdT=5+rand()*7;}else pickGoal(b);}
      navDir(b,navOut);mx=navOut.x;mz=navOut.z;
      if(mx||mz)b.yaw=turn(b.yaw,Math.atan2(-mx,-mz),dt*6.5);}
  }
  if(b.reloadT>0){b.reloadT-=dt;if(b.reloadT<=0)b.ammo=w.mag;}
  else if(b.ammo<=0||(!b.target&&b.ammo<w.mag*.4))b.reloadT=w.reload;
  const ox=b.x,oz=b.z;
  if(b.ladGoT>0){b.ladGoT-=dt;const L=b.ladGo;                                                                    // reached the ladder it was making for: get on
    if(!b.lad&&ladderAt(b)===L&&(b.ladUp?b.y<L.y1-.5&&(b.x-L.fx)*L.nx+(b.z-L.fz)*L.nz<.8:!b.onGround)){b.lad=L;b.ladDir=b.ladUp?1:-1;b.ladClk=0;b.ladGoT=0;}}
  if(b.lad){const L=b.lad,y0=b.y;b.ladClk+=dt;ladderMove(b,L,b.ladDir,dt,.9);b.stepD+=Math.abs(b.y-y0)*4;
    if(b.ladClk>6||(b.ladDir>0?(b.x-L.fx)*L.nx+(b.z-L.fz)*L.nz<-.25:b.onGround))b.lad=null;}
  else{b.vy-=22*dt;moveEnt(b,mx*spd*dt,b.vy*dt,mz*spd*dt);}
  b.landV=0;
  const mv=Math.hypot(b.x-ox,b.z-oz);b.moving=mv>spd*dt*.3||!!b.lad;
  if(!b.target&&b.holdT<=0&&!b.lad&&mv<spd*dt*.2){b.stuck+=dt;if(b.stuck>.7){b.stuck=0;const p=POI[rand()*POI.length|0];setGoal(b,p[0],p[1],p[2],15);}}else b.stuck=0;
  if(b.moving){b.walk+=dt*11;b.stepD+=mv;if(b.stepD>2.3){b.stepD=0;const sp=spat(b.x,b.y,b.z);if(sp.d<16)sStep(sp.vol*.22,sp.pan);}}
}
function botVisual(b,dt){
  const m=b.M;
  if(b.alive){
    m.root.position.set(b.x,b.y,b.z);m.root.rotation.set(0,b.yaw,0);
    b.pitchV+=(b.pitchT-b.pitchV)*Math.min(1,dt*10);b.crV+=((b.crouch?1:0)-b.crV)*Math.min(1,dt*9);b.kick=Math.max(0,b.kick-dt*9);
    const mv=b.moving?1:0,s=Math.sin(b.walk)*mv,c=Math.cos(b.walk)*mv,cr=b.crV,aim=b.aim?1:0;
    m.hips.position.y=.9-cr*.32+Math.abs(c)*.025;
    m.thL.rotation.x=s*.75+cr*1.1;m.thR.rotation.x=-s*.75+cr*1.1;
    m.shL.rotation.x=-(Math.max(0,-c)*.95*mv+cr*1.9);m.shR.rotation.x=-(Math.max(0,c)*.95*mv+cr*1.9);
    const fl=b.flinch||0,kn=b.wkey==='knife';if(fl>0)b.flinch=Math.max(0,fl-dt*6);   // flinch: jerk back when hit
    m.spine.rotation.x=clamp(b.pitchV,-.7,.8)+b.kick*.05-(aim?0:.06*mv)+fl*.24;m.spine.rotation.y=aim?0:s*.06;m.spine.rotation.z=fl*.16*(b.flSide||1);m.head.rotation.set(-fl*.3,0,0);
    m.gun.visible=!kn;m.knife.visible=kn;
    m.gun.rotation.x=aim?b.kick*.08:-.38;m.gun.position.y=aim?.3:.2;
    m.aR.rotation.x=kn?.9+b.kick*.7:aim?1.05:.75;m.aL.rotation.x=kn?.5:aim?1.25:.95;
    if(b.flashT>0){b.flashT-=dt;m.flash.visible=true;m.flash.rotation.z=rand()*TAU;m.flash.scale.setScalar(.7+rand()*.6);}else m.flash.visible=false;
  }else if(b.deathT>0){
    if(b.floorY!==undefined&&b.y>b.floorY)b.y=Math.max(b.floorY,b.y-dt*9);            // killed in the air: drop to the floor
    if(b.deathT<1){
      b.deathT=Math.min(1,b.deathT+dt*(b.dStyle===2?1.7:2.4));const t=b.deathT,e=1-(1-t)*(1-t),bn=t>.8?Math.sin((t-.8)/.2*PI)*.05:0;let lift=e*.14;
      if(b.dStyle===2){b.x=b.dx0+b.dDx*b.dThrow*e;b.z=b.dz0+b.dDz*b.dThrow*e;lift+=Math.sin(t*PI)*.9;}   // thrown by a blast
      if(b.dStyle===1){   // crumple: knees give way, then tip over sideways
        m.hips.position.y=.9-e*.38;m.thL.rotation.x=e;m.thR.rotation.x=e*.8;m.shL.rotation.x=-e*1.7;m.shR.rotation.x=-e*1.5;
        m.root.rotation.set(b.fall*e*.25,b.yaw+b.dTwist*e,b.dSide*(e*(PI/2-.1)-bn));m.spine.rotation.x=e*.5;
      }else{              // topple backward/forward, limbs splayed
        m.root.rotation.set(b.fall*(e*(PI/2-.06)-bn),b.yaw+b.dTwist*e,b.dRoll*e);m.spine.rotation.x=-b.fall*e*.2;
        m.thL.rotation.x=b.dLeg*e;m.thR.rotation.x=-b.dLeg*e*.6;m.shL.rotation.x=-e*.5*b.dLeg;m.shR.rotation.x=-e*.2;
      }
      m.root.position.set(b.x,b.y+lift,b.z);m.aL.rotation.z=.55+e*(.6+b.dLeg);m.aR.rotation.z=-.2-e*(1.4-b.dLeg);m.head.rotation.z=b.dRoll*e*1.5;m.flash.visible=false;m.gun.rotation.x=-.6*e;
    }else m.root.position.y=b.y+.14;
    if(b.bleedT>0){b.bleedT-=dt;b.bleedA+=dt;if(b.bleedA>.11){b.bleedA=0;bloodSpray(m.root.position.x,b.y+.4,m.root.position.z,0,1,0,1,.45);}}   // still bleeding for a moment
  }
}

/* ================= HUD ================= */
const RS=2,radC=$('radar'),rc=radC.getContext('2d'),radBg=document.createElement('canvas');
radBg.width=radC.width=(MX*2+2)*RS;radBg.height=radC.height=(MZ*2+2)*RS;
const RX=x=>(x+MX+1)*RS,RZ=z=>(z+MZ+1)*RS;
function buildRadar(){const g=radBg.getContext('2d');g.fillStyle='rgba(10,14,20,.6)';g.fillRect(0,0,radBg.width,radBg.height);
  g.fillStyle='rgba(255,170,60,.13)';g.strokeStyle='rgba(255,170,60,.55)';g.lineWidth=1;g.setLineDash([3,2]);   // tunnels: dashed amber, stairwells solid
  for(const r of UNDER){g.fillRect(RX(r[0]),RZ(r[1]),(r[2]-r[0])*RS,(r[3]-r[1])*RS);g.strokeRect(RX(r[0])+.5,RZ(r[1])+.5,(r[2]-r[0])*RS-1,(r[3]-r[1])*RS-1);}
  g.setLineDash([]);g.fillStyle='rgba(255,170,60,.45)';for(const o of OPENINGS)g.fillRect(RX(o[0]),RZ(o[1]),(o[2]-o[0])*RS,(o[3]-o[1])*RS);
  g.fillStyle='rgba(205,200,190,.75)';for(const b of boxes){if(b.barrel)continue;if(b.y0<1.2&&b.y1>1.3)g.fillRect(RX(b.x0),RZ(b.z0),Math.max(1.5,(b.x1-b.x0)*RS),Math.max(1.5,(b.z1-b.z0)*RS));}
  for(const b of boxes){if(b.y0>=2&&b.y1-b.y0<.6&&(b.x1-b.x0)*(b.z1-b.z0)>10){g.fillStyle='rgba(120,190,255,.22)';g.fillRect(RX(b.x0),RZ(b.z0),(b.x1-b.x0)*RS,(b.z1-b.z0)*RS);
    g.strokeStyle='rgba(120,190,255,.65)';g.lineWidth=1;g.strokeRect(RX(b.x0)+.5,RZ(b.z0)+.5,(b.x1-b.x0)*RS-1,(b.z1-b.z0)*RS-1);}}
  g.fillStyle='rgba(255,214,90,.95)';for(const L of LADDERS)g.fillRect(RX(L.fx+L.nx*.5)-1.5,RZ(L.fz+L.nz*.5)-1.5,3,3);}   // ladders: yellow dots
function radar(){
  rc.clearRect(0,0,radC.width,radC.height);rc.drawImage(radBg,0,0);
  for(const b of barrels)if(b.alive){rc.fillStyle='#ffb020';rc.fillRect(RX(b.x)-1.5,RZ(b.z)-1.5,3,3);}
  for(const e of ents){if(!e.alive||e.isPlayer||(!SPEC&&e.team!==player.team))continue;rc.fillStyle=e.team?'#ff5a45':'#4da3ff';rc.beginPath();rc.arc(RX(e.x),RZ(e.z),3.2,0,7);rc.fill();}
  for(const n of nades){if(!n.owner||(!SPEC&&n.owner.team!==player.team))continue;rc.fillStyle='#fff';rc.fillRect(RX(n.x)-1,RZ(n.z)-1,2,2);}
  const v=specT||(SPEC?fc:player),px=RX(v.x),pz=RZ(v.z),fx=-Math.sin(v.yaw),fz=-Math.cos(v.yaw);
  rc.fillStyle='rgba(255,255,255,.12)';rc.beginPath();rc.moveTo(px,pz);rc.arc(px,pz,34,Math.atan2(fz,fx)-.6,Math.atan2(fz,fx)+.6);rc.fill();
  rc.fillStyle='#fff';rc.beginPath();rc.moveTo(px+fx*8,pz+fz*8);rc.lineTo(px-fz*4-fx*4,pz+fx*4-fz*4);rc.lineTo(px+fz*4-fx*4,pz-fx*4-fz*4);rc.fill();
}
// Name label over whoever the crosshair is on (bot or human, friend or enemy), hidden when a wall is in the way.
let aimE=null,aimT=0;const AD=new THREE.Vector3(),AP=new THREE.Vector3(),aimEl=$('aimn');
function aimName(dt){
  if(rp){if(aimEl._on){aimEl._on=false;aimEl.style.display='none';}return;}
  const cp=camera.position;camera.updateMatrixWorld();camera.matrixWorldInverse.copy(camera.matrixWorld).invert();camera.getWorldDirection(AD);
  let best=null,bt=140;
  for(const e of ents){if(!e.alive||e===player||e===specT)continue;
    const t=rayAABB(cp.x,cp.y,cp.z,AD.x,AD.y,AD.z,e.x-.5,e.y,e.z-.5,e.x+.5,e.y+(e.crouch?1.45:1.95),e.z+.5);if(t<bt){bt=t;best=e;}}
  if(best&&rayWorld(cp.x,cp.y,cp.z,AD.x,AD.y,AD.z,bt)<bt-.05)best=null;
  if(best){aimE=best;aimT=.4;}   // linger briefly so it doesn't flicker, but never through a wall
  else if(aimE){aimT-=dt;if(aimT<=0||!aimE.alive||!los(cp.x,cp.y,cp.z,aimE.x,aimE.y+(aimE.crouch?1.1:1.5),aimE.z))aimE=null;}
  let show=!!aimE&&!(aimE.tag&&aimE.tag.visible);
  if(show){AP.set(aimE.x,aimE.y+(aimE.crouch?1.55:2.08),aimE.z).project(camera);if(AP.z>1||AP.z<-1)show=false;}
  if(show){
    if(aimEl._e!==aimE){aimEl._e=aimE;aimEl.textContent=aimE.name+'\u200c';if(aimE.isBot){const s=document.createElement('small');s.textContent='بات';aimEl.appendChild(s);}aimEl.style.color=aimE.team?'#ff9a88':'#9ccfff';}
    aimEl.style.left=((AP.x*.5+.5)*innerWidth).toFixed(1)+'px';aimEl.style.top=((-AP.y*.5+.5)*innerHeight).toFixed(1)+'px';
  }
  if(aimEl._on!==show){aimEl._on=show;aimEl.style.display=show?'block':'none';}
}
function pips(el,n,tot){let h='';for(let i=0;i<tot;i++)h+='<i'+(i<n?'':' class="d"')+'></i>';if(el._v!==h){el._v=h;el.innerHTML=h;}}
const crossI=H.cross.getElementsByTagName('i');
function hud(dt){
  const p=player,it=curItem(),w=W[it.key];
  set(H.hp,Math.ceil(p.hp));set(H.ap,Math.ceil(p.armor));set(H.mn,p.money);set(H.bm,p.money);H.hpb.style.width=p.hp+'%';H.apb.style.width=p.armor+'%';
  set(H.ammo,w.melee?'—':p.reloadT>0?'--':it.ammo);set(H.res,w.melee?'':it.reserve);set(H.wname,w.name);
  set(H.sb,score[0]);set(H.sr,score[1]);pips(H.pb,alive(0),total(0));pips(H.pr,alive(1),total(1));set(H.rnd,'راند '+roundNo+' از '+matchRounds);
  const t=Math.max(0,Math.ceil(state==='freeze'?stateT:roundT));set(H.timer,(t/60|0)+':'+String(t%60).padStart(2,'0'));
  let sl='';if(p.inv[1])sl+='<span data-s="1"'+(p.slot===1?' class="on"':'')+'><b>1</b>'+W[p.inv[1].key].short+'</span>';
  sl+='<span data-s="2"'+(p.slot===2?' class="on"':'')+'><b>2</b>'+W[p.inv[2].key].short+'</span>';
  if(p.inv[3])sl+='<span data-s="3"'+(p.slot===3?' class="on"':'')+'><b>3</b>'+W[p.inv[3].key].short+'</span>';
  sl+='<span data-s="g"'+(p.nades?' class="on"':'')+'><b>G</b>◉ ×'+p.nades+'</span>';
  if(H.slots._v!==sl){H.slots._v=sl;H.slots.innerHTML=sl;}
  const scoped=w.zoom&&adsT>.8&&p.alive,showC=p.alive&&adsT<.5;
  H.cross.style.display=showC?'block':'none';H.scope.style.display=scoped?'block':'none';
  if(showC){let sp=w.spread+(w.pellets>1?0:p.bloom+Math.hypot(p.vx,p.vz)*.0045+(p.onGround?0:.05));if(p.crouch)sp*=.6;const g=4+sp*430,L=8;
    crossI[0].style.cssText='left:'+(-g-L)+'px;top:-1px;width:'+L+'px;height:2px';crossI[1].style.cssText='left:'+g+'px;top:-1px;width:'+L+'px;height:2px';
    crossI[2].style.cssText='left:-1px;top:'+(-g-L)+'px;width:2px;height:'+L+'px';crossI[3].style.cssText='left:-1px;top:'+g+'px;width:2px;height:'+L+'px';}
  H.hurt.style.opacity=hurt;const low=p.alive&&p.hp<35;if(H.lowhp._on!==low){H.lowhp._on=low;H.lowhp.className='hud'+(low?' on':'');}
  for(let i=dmgs.length-1;i>=0;i--){const d=dmgs[i];d.t-=dt;if(d.t<=0){d.el.remove();dmgs.splice(i,1);continue;}
    const vx=d.sx-p.x,vz=d.sz-p.z,a=Math.atan2(vx*Math.cos(p.yaw)-vz*Math.sin(p.yaw),-vx*Math.sin(p.yaw)-vz*Math.cos(p.yaw));d.el.style.transform='rotate('+a+'rad)';d.el.style.opacity=Math.min(1,d.t*1.6);}
  if(buyOpen){const rows=H.buy.querySelectorAll('div[data-p]');for(const r of rows){const no=+r.dataset.p>p.money;if(r._no!==no){r._no=no;r.className=no?'no':'';}}}
  if(msgT>0){msgT-=dt;if(msgT<=0)say('','');}
  aimName(dt);if(boardOpen)renderBoard();
  if(SPEC){const t=specFree?'دوربین آزاد':specT?specT.name+(specT.isBot?' (بات)':''):'—';if(H.specn._v!==t){set(H.specn,t);H.specn.style.color=specFree||!specT?'#fff':specT.team?'#ff9a88':'#9ccfff';}}
  if(tBuyEl){const can=p.alive&&(state==='freeze'||(state==='live'&&elapsed<20));if(tBuyEl._on!==can){tBuyEl._on=can;tBuyEl.style.display=can?'flex':'none';}}   // shop button only while buying is allowed
  radar();
}

/* ================= DEATH REPLAY ================= */
// The last few seconds of everyone's movement (and every tracer) are kept in a ring buffer. When the local player dies,
// that stretch is played back from the killer's eyes on stand-in soldiers, while the real match carries on underneath.
const RN=150,RE=12,RF=6,recBuf=new Float32Array(RN*RE*RF),recT=new Float64Array(RN),recCnt=new Uint8Array(RN),recShots=[],ghosts=[[],[]],rplEl=$('rpl');
let recI=0,recAcc=0,rp=null,rpPend=null;
recTr=(ax,ay,az,bx_,by,bz)=>{if(rp)return true;recShots.push({t:time,ax,ay,az,bx:bx_,by,bz});if(recShots.length>200)recShots.splice(0,60);return false;};   // live tracers are held back during a replay
function recFrame(dt){            // 20 snapshots a second
  recAcc+=dt;if(recAcc<.05)return;recAcc=0;
  const f=recI%RN,n=Math.min(RE,ents.length);recT[f]=time;recCnt[f]=n;
  for(let i=0;i<n;i++){const e=ents[i],o=(f*RE+i)*RF;recBuf[o]=e.x;recBuf[o+1]=e.y;recBuf[o+2]=e.z;recBuf[o+3]=e.yaw;recBuf[o+4]=e===player?e.pitch:e.pitchV;recBuf[o+5]=(e.alive?1:0)|(e.crouch?2:0);}
  recI++;
}
function recReset(){recI=0;recAcc=0;recShots.length=0;rpPend=null;replayEnd();}
function replayStart(){
  const q=rpPend;rpPend=null;const vi=ents.indexOf(player);if(!q||vi<0||vi>=RE||recI<30)return;
  const ki=ents.indexOf(q.killer);
  rp={t:q.t-3.4,t1:q.t+.8,tDeath:q.t,ki:ki>=0&&ki!==vi&&ki<RE?ki:-1,vi,shot:0,bled:false};
  while(rp.shot<recShots.length&&recShots[rp.shot].t<rp.t)rp.shot++;
  rplEl.textContent='⏪ بازپخش'+(rp.ki>=0?' — از دید '+q.killer.name:'')+(MOBILE?'   (لمس = رد کردن)':'   (Space = رد کردن)');rplEl.style.display='block';document.body.classList.add('replay');
}
function replayEnd(){if(!rp)return;rp=null;rplEl.style.display='none';document.body.classList.remove('replay');for(const t of ghosts)for(const g of t)g.M.root.visible=false;}
function poseGhost(g,x,y,z,yaw,pitch,cr,alive,dt,fall){
  const m=g.M,mv=Math.hypot(x-g.lx,z-g.lz)>dt*1.2?1:0;g.lx=x;g.lz=z;if(mv)g.walk+=dt*11;const s=Math.sin(g.walk)*mv,c=Math.cos(g.walk)*mv;
  m.root.visible=true;m.flash.visible=false;m.head.rotation.set(0,0,0);
  if(alive){m.root.position.set(x,y,z);m.root.rotation.set(0,yaw,0);m.hips.position.y=.9-cr*.32+Math.abs(c)*.025;m.thL.rotation.x=s*.75+cr*1.1;m.thR.rotation.x=-s*.75+cr*1.1;
    m.shL.rotation.x=-(Math.max(0,-c)*.95+cr*1.9);m.shR.rotation.x=-(Math.max(0,c)*.95+cr*1.9);m.spine.rotation.set(clamp(pitch,-.7,.8),0,0);
    m.gun.rotation.x=0;m.gun.position.y=.3;m.aR.rotation.x=1.05;m.aL.rotation.x=1.25;m.aL.rotation.z=.55;m.aR.rotation.z=-.2;}
  else{m.root.position.set(x,y+fall*.14,z);m.root.rotation.set(fall*(PI/2-.06),yaw,0);m.spine.rotation.set(-fall*.2,0,0);m.aL.rotation.z=.55+fall*1.1;m.aR.rotation.z=-.2-fall*1.1;m.gun.rotation.x=-.6*fall;}
}
function replayView(dt){          // returns false when the replay is over
  rp.t+=dt*.9;if(rp.t>=rp.t1){replayEnd();return false;}
  const newest=recI-1,oldest=Math.max(0,recI-RN);let f1=oldest;for(let i=newest;i>=oldest;i--)if(recT[i%RN]<=rp.t){f1=i;break;}
  const a=f1%RN,b=Math.min(newest,f1+1)%RN,span=recT[b]-recT[a],k=span>1e-4?clamp((rp.t-recT[a])/span,0,1):0,n=Math.min(recCnt[a],recCnt[b],ents.length),gi=[0,0];
  let vx=player.x,vy=player.y,vz=player.z;
  for(let i=0;i<n;i++){const e=ents[i];if(e.M)e.M.root.visible=false;                 // the live soldiers are hidden; stand-ins act out the recording
    const o=(a*RE+i)*RF,o2=(b*RE+i)*RF,x=lerp(recBuf[o],recBuf[o2],k),y=lerp(recBuf[o+1],recBuf[o2+1],k),z=lerp(recBuf[o+2],recBuf[o2+2],k),
      yaw=recBuf[o+3]+(((recBuf[o2+3]-recBuf[o+3]+PI)%TAU+TAU)%TAU-PI)*k,pitch=lerp(recBuf[o+4],recBuf[o2+4],k),fl=recBuf[o+5],cr=fl&2?1:0;
    if(i===rp.vi){vx=x;vy=y;vz=z;}
    if(i===rp.ki){camera.position.set(x,y+(cr?1.1:1.6),z);camera.rotation.set(pitch,yaw,0);continue;}   // we are looking through the killer's eyes
    const t=e.team?1:0,j=gi[t]++,g=ghosts[t][j]||(ghosts[t][j]={M:makeSoldier(t),lx:x,lz:z,walk:0});
    poseGhost(g,x,y,z,yaw,pitch,cr,fl&1,dt,i===rp.vi?clamp((rp.t-rp.tDeath)/.4,0,1):1);
  }
  for(let t=0;t<2;t++)for(let j=gi[t];j<ghosts[t].length;j++)ghosts[t][j].M.root.visible=false;
  if(rp.ki<0){const an=rp.t*.5;camera.position.set(vx+Math.sin(an)*3.2,vy+2.3,vz+Math.cos(an)*3.2);camera.lookAt(vx,vy+1,vz);}   // no killer to look through: circle the victim
  while(rp.shot<recShots.length&&recShots[rp.shot].t<=rp.t){const s=recShots[rp.shot++];tracer(s.ax,s.ay,s.az,s.bx,s.by,s.bz,true);}
  if(!rp.bled&&rp.t>=rp.tDeath){rp.bled=true;bloodSpray(vx,vy+1.2,vz,0,.3,0,14,1.2);}
  return true;
}

/* ================= SPECTATOR (the observer, at /watch) ================= */
// The watcher's camera. By default it trails one player from behind the shoulder; V switches to that player's own eyes and
// F to a free-flying camera (W A S D + mouse, Space/C up and down, Shift fast). Click, the arrow keys or the wheel change player.
let specFree=false,spec3=true,specCut=true,specHold=0;const fc={x:0,y:16,z:0,yaw:0,pitch:-.6};
function specNext(d){const l=ents.filter(e=>e.alive&&!e.isPlayer);if(!l.length)return;const i=l.indexOf(specT);specT=l[i<0?0:(i+d+l.length)%l.length];specFree=false;specCut=true;}
function specFreeToggle(){specFree=!specFree;specCut=true;if(specFree){const c=camera;fc.x=c.position.x;fc.y=c.position.y;fc.z=c.position.z;fc.yaw=c.rotation.y;fc.pitch=clamp(c.rotation.x,-1.5,1.5);}}
function specView(dt){
  if(specFree){
    const sp=(keys.ShiftLeft||keys.ShiftRight?28:11)*dt,sn=Math.sin(fc.yaw),cs=Math.cos(fc.yaw),cp=Math.cos(fc.pitch);
    const f=(keys.KeyW?1:0)-(keys.KeyS?1:0),s=(keys.KeyD?1:0)-(keys.KeyA?1:0),u=(keys.Space||keys.KeyE?1:0)-(keys.KeyC||keys.KeyQ?1:0);
    fc.x=clamp(fc.x+(-sn*cp*f+cs*s)*sp,-MX-12,MX+12);fc.z=clamp(fc.z+(-cs*cp*f-sn*s)*sp,-MZ-12,MZ+12);fc.y=clamp(fc.y+(Math.sin(fc.pitch)*f+u)*sp,-UD+.4,45);
    camera.position.set(fc.x,fc.y,fc.z);camera.rotation.set(fc.pitch,fc.yaw,0);return;}
  if(specT&&ents.indexOf(specT)<0)specT=null;                                        // left the match
  if(spec3&&specT&&!specT.alive&&specHold>0){specHold-=dt;return;}                   // just killed: hold the shot on them for a moment
  if(!specT||!specT.alive){const t=specT?specT.team:0;specT=null;specCut=true;        // then move to someone else, from the same team if anyone is left
    for(const e of ents)if(e.alive&&!e.isPlayer&&e.team===t){specT=e;break;}
    if(!specT)for(const e of ents)if(e.alive&&!e.isPlayer){specT=e;break;}}
  const e=specT;if(!e){camera.position.y=Math.min(camera.position.y+dt*3,14);camera.rotation.x=Math.max(camera.rotation.x-dt,-1.2);return;}
  specHold=1.3;const ey=e.y+(e.crouch?1.1:1.6);
  if(!spec3){camera.position.set(e.x,ey,e.z);camera.rotation.set(e.pitchV,e.yaw,0);e.M.root.visible=false;return;}
  // behind and a little above the shoulder, pulled in when a wall is in the way
  const il=1/Math.hypot(1,.32),dx=Math.sin(e.yaw)*il,dy=.32*il,dz=Math.cos(e.yaw)*il,oy=ey+.2,d=clamp(rayWorld(e.x,oy,e.z,dx,dy,dz,3.9)-.35,.5,3.5);
  const tx=e.x+dx*d,ty=oy+dy*d,tz=e.z+dz*d,c=camera.position,k=specCut||Math.abs(tx-c.x)+Math.abs(tz-c.z)>10?1:Math.min(1,dt*16);specCut=false;
  c.set(lerp(c.x,tx,k),lerp(c.y,ty,k),lerp(c.z,tz,k));camera.rotation.set(clamp(e.pitchV*.6-.16,-1.1,1.1),e.yaw,0);
}

/* ================= MAIN LOOP ================= */
function update(dt){
  time+=dt;const host=isHost();
  if(state==='freeze'){stateT-=dt;if(stateT<=0&&host){gsend('live',{});goLive();}}
  else if(state==='live'){roundT-=dt;elapsed+=dt;if(elapsed>20&&buyOpen)closeBuy();
    if(host&&roundT<=0){const a=alive(0),b=alive(1);endRound(a>b?0:b>a?1:-1);}}
  else if(state==='end'){stateT-=dt;if(stateT<=0&&host){
    if(matchDecided()){gsend('over',{});matchEnd(false);return;}
    startRound();}}
  playerUpdate(dt);
  for(const e of ents){if(e.spotT>0)e.spotT-=dt;if(e.isPlayer)continue;
    if(e.isBot&&host){if(e.alive&&state!=='freeze'){botUpdate(e,dt);e.aim=!!e.target;}}
    else if(e.alive)puppet(e,dt);
    botVisual(e,dt);}
  updNades(dt);updBlood(dt);updCases(dt);updSmoke(dt);recFrame(dt);
  shotTok=Math.min(14,shotTok+dt*28);impTok=Math.min(6,impTok+dt*20);
  if(host)for(const b of barrels)if(b.alive&&b.fuse>=0){b.fuse-=dt;if(b.fuse<0){gsend('bx',{i:b.i,o:b.by?b.by.id:null});barrelBoom(b,b.by);}}
  updFx(dt);
  mLight.intensity*=Math.exp(-dt*45);xLight.intensity*=Math.exp(-dt*7);
  hurt=Math.max(0,hurt-dt*1.1);shake=Math.max(0,shake-dt*2.6);camDip*=Math.exp(-dt*9);
  netTick();
}
function view(dt){
  const p=player,w=W[curItem().key];
  for(const e of ents)if(e.M)e.M.root.visible=!e.hid;
  if(p.alive){specT=null;p.stepLag*=Math.exp(-dt*13);
    undK=lerp(undK,p.y<-1.4?1:0,Math.min(1,dt*4));vmHemi.intensity=.8*(1-.55*undK);vmSun.intensity=1.3*(1-.7*undK);
    const v2=Math.hypot(p.vx,p.vz),bf=p.onGround?Math.min(v2,6.3)/6.3:0,a=ease(adsT),sh=shake*.03;
    camera.position.set(p.x,p.y+p.eye-p.stepLag-camDip+Math.sin(bob*2)*.026*bf*(1-a*.7),p.z);
    roll=lerp(roll,-strafeIn*.013,Math.min(1,dt*8));
    camera.rotation.set(p.pitch+(rand()-.5)*sh,p.yaw+(rand()-.5)*sh,roll+(rand()-.5)*sh*.6);
    const tf=lerp(BASEFOV,w.fov,a);if(Math.abs(camera.fov-tf)>.01){camera.fov=tf;camera.updateProjectionMatrix();}
    // view model
    const scoped=w.zoom&&adsT>.8;vmRoot.visible=!scoped;
    swayX=lerp(swayX,clamp(-mdx*.0007,-.03,.03),Math.min(1,dt*10));swayY=lerp(swayY,clamp(mdy*.0007,-.03,.03),Math.min(1,dt*10));mdx=mdy=0;
    vmKick=Math.max(0,vmKick-dt*(w.zoom||w.pellets>1?5:11));
    let px=lerp(.14,0,a),py=lerp(-.15,-(vp.sy||.05)-.003,a),pz=lerp(-.32,-.36,a),rx=vmKick*.075,ry=swayX*-1.6,rz=swayX*-1.2;const bs=1-a*.85;
    px+=Math.cos(bob)*.008*bf*bs+swayX*bs;py+=-Math.abs(Math.sin(bob))*.009*bf*bs+swayY*bs-(p.onGround?0:.012);pz+=vmKick*(w.zoom||w.pellets>1?.07:.04);py+=vmKick*.006;
    if(p.switchT>0){const k=p.switchT/.4;py-=k*.3;rx-=k*.8;}
    if(p.reloadT>0){const r=1-p.reloadT/w.reload,k=Math.min(1,r*5)*Math.min(1,(1-r)*6);py-=k*.05;rx+=k*.42;rz+=k*.4;
      if(vp.mag)vp.mag.position.y=vp.magY-Math.sin(clamp((r-.15)/.5,0,1)*PI)*.22;}
    else if(vp.mag)vp.mag.position.y=vp.magY;
    if(vp.pump)vp.pump.position.z=vp.pumpZ+Math.sin(clamp(1-pumpT/.5,0,1)*PI)*(pumpT>0?.09:0);
    if(vp.slide)vp.slide.position.z=vp.slideZ+vmKick*.045;
    if(nadeT>0){const k=Math.sin(nadeT/.5*PI);py-=k*.28;rx-=k*.5;}
    if(w.melee){px+=.04;py+=.01;rx+=.36;ry-=.35;rz-=.25;                 // knife held up, blade angled in
      if(knifeT>0){const k=clamp(1-knifeT/knifeDur,0,1),env=Math.sin(k*PI);
        if(knifeHeavy){pz-=env*.3;px-=env*.08;py+=env*.03;rx-=env*.45;ry+=env*.3;}                              // stab: thrust forward
        else{px+=env*lerp(.14,-.34,k);py-=env*.03;pz-=env*.12;rz+=env*lerp(.6,-1.2,k);ry+=env*lerp(.35,-.8,k);}}}   // slash: sweep right to left
    vmRoot.position.set(px,py,pz);vmRoot.rotation.set(rx,ry,rz);
    if(flashT>0){flashT-=dt;vmFlash.visible=true;vmFlash.rotation.z=rand()*TAU;vmFlash.scale.setScalar(.8+rand()*.7);vmLight.intensity=2.5;vmLight.position.set(px,py,pz+vp.mz);}
    else{vmFlash.visible=false;vmLight.intensity=0;}
  }else{
    vmRoot.visible=false;if(Math.abs(camera.fov-BASEFOV)>.01){camera.fov=BASEFOV;camera.updateProjectionMatrix();}
    if(SPEC){specView(dt);return;}
    if(deathCam>0){deathCam-=dt;const k=ease(clamp(1-deathCam/1.5,0,1));specT=null;   // death cam: slump to the ground before spectating
      camera.position.set(p.x,p.y+lerp(p.eye,.3,k),p.z);camera.rotation.set(lerp(p.pitch,.3,k),p.yaw,k*1.1*deathRoll);return;}
    if(rpPend)replayStart();
    if(rp&&replayView(dt))return;
    if(!specT||!specT.alive){specT=null;for(const e of ents)if(e.alive&&e!==p&&e.team===p.team){specT=e;break;}
      if(!specT)for(const e of ents)if(e.alive&&e!==p){specT=e;break;}}
    if(specT){camera.position.set(specT.x,specT.y+(specT.crouch?1.1:1.6),specT.z);camera.rotation.set(specT.pitchV,specT.yaw,0);specT.M.root.visible=false;if(state==='live'&&p.inRound)H.sub.textContent='کشته شدی — تماشای '+specT.name;}
    else{camera.position.y=Math.min(camera.position.y+dt*3,10);camera.rotation.x=Math.max(camera.rotation.x-dt,-1.2);}
  }
}
let lastT=performance.now(),fxT=0;
function inGame(){return state!=='menu'&&(!net.on||net.inGame);}
// A network game never pauses (other players keep going); an offline game pauses when the mouse is released.
function simStep(){const now=performance.now(),rdt=Math.min(.05,(now-lastT)/1000);lastT=now;let ts=1;if(slowT>0){slowT-=rdt;if(!net.on)ts=.3;}
  if(inGame()&&(net.on||locked))update(rdt*ts);return rdt;}
// Quality governor: when frames take too long on this machine it gives up render resolution and shadow refresh rate
// (never anything that affects gameplay) until play is smooth, and carefully tries to step back up later.
// Levels: [render scale, redraw the sun's shadows every Nth frame]. The cheap-to-see change (shadow refresh) goes first.
const QL=[[1,1],[1,2],[.9,2],[.8,3],[.7,3]];
let qLevel=0,qEma=16.7,qBad=0,qGood=0,qTick=0,qHold=0,qBack=30000,qUpAt=-1e9,lastFrameT=0;
function setQuality(l){qLevel=clamp(l,0,QL.length-1);const sc=Math.max(.5,BASE_DPR*QL[qLevel][0]);if(Math.abs(renderer.getPixelRatio()-sc)>.001){renderer.setPixelRatio(sc);resize();}
  renderer.shadowMap.autoUpdate=QL[qLevel][1]===1;qEma=16.7;qBad=qGood=0;}
function govern(ft){            // ft: real milliseconds since the previous frame
  if(ft>120||!locked)return;    // hidden tab, pause or a one-off hitch is not a measurement
  qEma+=(ft-qEma)*.06;const now=performance.now();
  if(qEma>18){qGood=0;qBad+=ft;if(qBad>1000&&qLevel<QL.length-1){   // more than ~7% of frames missing a 60 Hz refresh for a second: step down
      if(now-qUpAt<30000)qBack=Math.min(qBack*2,300000);           // the last step up did not hold: wait longer before trying again
      setQuality(qLevel+1);qHold=now+qBack;}}
  else{qBad=0;if(qEma<16.9&&qLevel>0&&now>qHold){qGood+=ft;if(qGood>15000){setQuality(qLevel-1);qUpAt=now;qHold=now+15000;}}else qGood=0;}
}
function frame(now){
  requestAnimationFrame(frame);
  govern(now-lastFrameT);lastFrameT=now;const se=QL[qLevel][1];if(se>1)renderer.shadowMap.needsUpdate=(++qTick%se)===0;   // lower levels redraw the sun's shadows every 2nd/3rd frame
  const rdt=simStep(),run=inGame()&&(net.on||locked);fxT+=rdt;
  if(inGame()||matchOver){view(run?rdt:0);hud(run?rdt:0);}
  else{const a=now*.00006;camera.position.set(Math.cos(a)*40,17,Math.sin(a)*34);camera.lookAt(0,2,0);vmRoot.visible=false;}
  skyMat.uniforms.time.value=fxT;sky.position.copy(camera.position);dust.position.set(Math.round(camera.position.x/15)*15,7,Math.round(camera.position.z/15)*15);dust.rotation.y=fxT*.01;
  for(const f of flags){const p=f.geometry.attributes.position;for(let i=0;i<p.count;i++){const x=1.2-p.getX(i);p.setZ(i,Math.sin(x*2.4-fxT*4)*.13*x/2.4);}p.needsUpdate=true;}
  renderer.clear();renderer.render(scene,camera);
  if(vmRoot.visible){renderer.clearDepth();renderer.render(vmScene,vmCam);}
}
// Browsers stop animation frames in hidden/occluded tabs. A worker timer keeps ticking there, so whenever frames have
// stalled it steps the simulation instead: a host who alt-tabs doesn't freeze the bots and the round for everyone.
try{const wk=new Worker(URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},33)'],{type:'application/javascript'})));wk.onmessage=()=>{if(net.on&&performance.now()-lastT>28)simStep();};}catch(e){}

/* ================= INIT ================= */
buildMap();buildBillboards();buildNav();paintGround();buildRadar();
give('pistol');buildVM();vmRoot.visible=false;precompile();
if(MOBILE)setQuality(1);
H.cross.style.display='none';
try{document.fonts.load('700 34px Vazirmatn');}catch(e){}   // name tags are drawn on a canvas: make sure the font is loaded before the first round
if(SPEC){document.body.classList.add('spec');setInterval(snapAsk,3000);   // keeps asking while a match is on and we are not in it yet
  const specTxt='حالت ناظر — فقط بازی بقیه را تماشا می‌کنی و در هیچ تیمی نیستی.',K=$('wkey');H.otext.textContent=intro=specTxt;
  const tryKey=()=>{const k=K.value.trim();if(!k||net.ws)return;specKey=k;try{sessionStorage.setItem('zs_wkey',k);}catch(e){}        // password typed into the box: connect again with it
    try{const q=new URLSearchParams(location.search);if(q.has('key')){q.delete('key');const r=q.toString();history.replaceState(null,'',location.pathname+(r?'?'+r:''));}}catch(e){}   // a wrong ?key= in the address must not come back on reload
    net.denied=false;document.body.classList.remove('needkey');H.otext.textContent=specTxt;connect();};
  $('wkeyBtn').addEventListener('click',tryKey);K.addEventListener('keydown',e=>{if(e.key==='Enter')tryKey();});
  if(MOBILE){$('spech').textContent='لمس صفحه: بازیکن بعدی · ☰ : لابی';$('shelp').textContent='لمس صفحه: بازیکن بعدی · ☰ : برگشت به لابی · لمس نوار امتیاز بالا: جدول امتیاز';}}
refreshOv();
requestAnimationFrame(frame);
if(location.protocol.indexOf('http')===0)connect();

// (for looking inside while testing: only when the address says ?dev. It is no lock: what keeps play fair is on the server.)
if(QS.has('dev'))window.__game={ents,player,net,boxes,barrels,nh,NC,GW,W,goalNode,LADDERS,ladderAt,ladLink,keys,SPEC,specNext,specFreeToggle,fc,get specT(){return specT;},snapshot,showFinal,get boardFinal(){return boardFinal;},get specMode(){return specFree?'free':spec3?'third':'first';},setSpec3(x){spec3=x;specFree=false;specCut=true;},refreshOv,
  get state(){return state;},get score(){return score;},get roundNo(){return roundNo;},get locked(){return locked;},
  step(n,dt){for(let i=0;i<n;i++)update(dt||.033);},
  start(d){DIFF=DIFFS[d||'normal'];newMatch();locked=true;ov.style.display='none';},
  setPaused(v){locked=!v;},give(k){give(k);player.slot=W[k].slot;buildVM();},
  ads(v){aimHeld=v;},fire(){trigger=true;mouseDown=true;},stopFire(){mouseDown=false;},nade(){player.nades=2;playerNade();},
  boom(x,y,z){explode(x,y,z,null,0,6,'nade');},setGoal,navDir,moveEnt,overlapTop,botUpdate,ssend,gsend,ent,
  // Real cost of one frame in ms (simulation + HUD + render, waiting for the GPU to finish), independent of browser frame throttling.
  // gpu=true also waits for the GPU to finish each frame; gpu=false times only the JavaScript side (simulation, HUD, submitting draw calls).
  bench(n,sim,gpu){const gl=renderer.getContext();let calls=0,tris=0,tSim=0;const t0=performance.now();
    for(let i=0;i<n;i++){const a=performance.now();if(sim)update(.016);view(.016);hud(.016);tSim+=performance.now()-a;renderer.clear();renderer.render(scene,camera);calls=renderer.info.render.calls;tris=renderer.info.render.triangles;
      if(vmRoot.visible){renderer.clearDepth();renderer.render(vmScene,vmCam);}if(gpu)gl.finish();}
    return {ms:+((performance.now()-t0)/n).toFixed(2),simHudMs:+(tSim/n).toFixed(2),calls,tris};},
  // one frame split into its parts, each waited for on the GPU (diagnostics only)
  parts(){const gl=renderer.getContext(),T=()=>performance.now(),r={};let t=T();update(.016);r.update=T()-t;t=T();view(.016);r.view=T()-t;t=T();hud(.016);r.hud=T()-t;
    t=T();renderer.clear();renderer.render(scene,camera);gl.finish();r.world=T()-t;t=T();if(vmRoot.visible){renderer.clearDepth();renderer.render(vmScene,vmCam);gl.finish();}r.gun=T()-t;for(const k in r)r[k]=+r[k].toFixed(1);return r;},
  stats(){return {holes:holes.map(h=>h.m.count),casings:casM.map(m=>m.count),smoke:puffs.filter(p=>p.t>0).length,blood:bVar.reduce((n,vs)=>n+vs.reduce((m,v)=>m+v.m.count,0),0),drops:drops.filter(d=>d.t>0).length,replay:!!rp};},
  fx:{impactFx,bloodHit,smokeCloud,playerCasing,explode},get quality(){return qLevel;},setQuality,govern,
  forceScore(a,b){score=[a,b];},groundAt,inUnder,UD,get matchRounds(){return matchRounds;},renderer,scene,camera,MOBILE,stick,get aim(){return aimHeld;},get firing(){return mouseDown;}};
})();
