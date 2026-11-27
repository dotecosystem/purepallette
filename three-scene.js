/* Subtle Three.js hero scene: floating water-like glass orbs and a soft halo.
   If the browser is offline or WebGL is unavailable, the CSS hero image remains visible. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const canvas=document.querySelector('#hero-canvas');
if(canvas){
 try{
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.7));
  renderer.setSize(canvas.clientWidth||window.innerWidth,canvas.clientHeight||650,false);
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(42,(canvas.clientWidth||window.innerWidth)/(canvas.clientHeight||650),.1,100);
  camera.position.set(0,0,12);
  scene.add(new THREE.AmbientLight(0xffffff,1.4));
  const key=new THREE.PointLight(0xd7c17b,22,30);key.position.set(3,4,7);scene.add(key);
  const group=new THREE.Group();scene.add(group);
  const sphereGeo=new THREE.SphereGeometry(1,32,24);
  const colors=[0xb5d9c4,0xd8c28b,0x8cb8a0,0xffffff];
  for(let i=0;i<18;i++){
   const material=new THREE.MeshPhysicalMaterial({color:colors[i%colors.length],metalness:.08,roughness:.12,transmission:.72,thickness:.8,transparent:true,opacity:.42,clearcoat:1});
   const mesh=new THREE.Mesh(sphereGeo,material);
   const scale=.09+Math.random()*.25;mesh.scale.setScalar(scale);
   mesh.position.set((Math.random()-.5)*12,(Math.random()-.5)*6,(Math.random()-.5)*3);
   mesh.userData={speed:.25+Math.random()*.45,offset:Math.random()*Math.PI*2,baseY:mesh.position.y};
   group.add(mesh);
  }
  const ring=new THREE.Mesh(new THREE.TorusGeometry(2.8,.008,8,120),new THREE.MeshBasicMaterial({color:0xd7c17b,transparent:true,opacity:.38}));
  ring.position.set(3.3,.1,-1.2);ring.rotation.x=.55;group.add(ring);
  let pointerX=0,pointerY=0;
  window.addEventListener('pointermove',e=>{pointerX=(e.clientX/window.innerWidth-.5)*.35;pointerY=(e.clientY/window.innerHeight-.5)*.2;},{passive:true});
  const clock=new THREE.Clock();
  function resize(){const w=canvas.clientWidth||window.innerWidth,h=canvas.clientHeight||650;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  window.addEventListener('resize',resize);
  renderer.setAnimationLoop(()=>{const t=clock.getElapsedTime();group.rotation.y+=(pointerX-group.rotation.y)*.018;group.rotation.x+=(pointerY-group.rotation.x)*.018;group.children.forEach(m=>{if(m.userData.speed){m.position.y=m.userData.baseY+Math.sin(t*m.userData.speed+m.userData.offset)*.22;m.rotation.x=t*.08;m.rotation.y=t*.12;}});ring.rotation.z=Math.sin(t*.18)*.08;renderer.render(scene,camera);});
 }catch(e){console.warn('Three.js visual unavailable; CSS hero fallback is active.',e);}
}