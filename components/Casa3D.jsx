'use client';
import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {fixedPlasterMesh, isWhitePlaster} from '../lib/plaster.js';
import {isFixedPart} from '../lib/finishes.js';
import {splitSurfaces} from '../lib/modelSurfaces.js';
import {fixtures} from '../lib/modelFixtures.js';
import {meshPart} from '../lib/modelFinishes.js';
import {addWardrobeReturn} from '../lib/suiteWardrobe3D.js';

/* Vista 3D da moradia. Unidades do modelo: centímetros; R/C y=0, piso 1 y≈300, sótão y≈600. */
export default function Casa3D({cutY=null,focus=null,tints=null,finishes=null,detailRoom=null,fittedWardrobe=false,src='/models/casa.glb',onReady,className}) {
  const host=useRef(null),canvasRef=useRef(null),api=useRef({}),[state,setState]=useState('A carregar a moradia…'),[loaded,setLoaded]=useState(false);
  useEffect(()=>{
    const el=host.current;let disposed=false;
    const renderer=new THREE.WebGLRenderer({canvas:canvasRef.current,antialias:true,preserveDrawingBuffer:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.localClippingEnabled=true;
    const scene=new THREE.Scene();scene.background=new THREE.Color('#dfe3d9');
    scene.environment=new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(),0.04).texture;
    const sun=new THREE.DirectionalLight('#fff4e0',1.6);sun.position.set(600,1200,600);scene.add(sun);scene.add(new THREE.HemisphereLight('#ffffff','#b8b2a4',0.5));
    const camera=new THREE.PerspectiveCamera(50,1,5,60000);camera.position.set(1500,900,900);
    const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(430,250,-480);controls.enableDamping=true;controls.update();
    const plane=new THREE.Plane(new THREE.Vector3(0,-1,0),1e5);
    const resize=()=>{const w=el.clientWidth||1,h=el.clientHeight||1;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
    const ro=new ResizeObserver(resize);ro.observe(el);resize();
    let raf;const loop=()=>{raf=requestAnimationFrame(loop);controls.update();renderer.render(scene,camera);};loop();
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.load(src,gltf=>{
      if(disposed)return;const model=gltf.scene;
      if(src==='/models/casa.glb')splitSurfaces(model);
      model.traverse(o=>{if(o.isMesh){const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>{
        m.clippingPlanes=[plane];m.clipShadows=false;
        if (isWhitePlaster(m.name)) m.color.set('#f5f5f5');
      });}});
      const groups={};
      model.traverse(o=>{
        if(!o.isMesh)return;
        let tag=null;
        for(let p=o;p&&!tag;p=p.parent)if(p.userData.room)tag=p.userData;
        const key=meshPart(tag,o.name);
        if(!key || isFixedPart(key.split('/')[1],key.split('/')[0]))return;
        const materials=Array.isArray(o.material)?o.material:[o.material];
        if(materials.some(m=>fixedPlasterMesh(tag.part,m.name)))return;
        o.userData.orig=o.material;
        (groups[key]??=[]).push(o);
      });
      const wardrobe=groups['suite/wardrobe']?.[0];
      const wall=src==='/models/casa.glb' && wardrobe ? addWardrobeReturn(model,wardrobe,plane) : null;
      scene.add(model);model.updateMatrixWorld(true);api.current={THREE,scene,camera,controls,plane,model,renderer,groups,wall,tinted:{}};setState('');setLoaded(true);onReady?.(api.current);
    },e=>{},err=>setState('Não foi possível carregar o modelo 3D.'));
    api.current={scene,camera,controls,plane,renderer};
    return()=>{disposed=true;cancelAnimationFrame(raf);ro.disconnect();controls.dispose();
      for(const mat of Object.values(api.current.tinted||{}))disposeFinish(mat);
      scene.traverse(obj=>{if(obj.isMesh){obj.geometry.dispose();for(const m of [obj.userData.orig||obj.material].flat()){m.map?.dispose();m.dispose();}}});
      scene.environment?.dispose();renderer.dispose();};
  },[]);
  useEffect(()=>{if(api.current.plane)api.current.plane.constant=cutY==null?1e5:cutY;},[cutY]);
  // The R/C bathroom sits directly below the stairs. Isolate that room
  // without changing the model when viewing the complete ground floor.
  useEffect(()=>{
    if(!loaded||detailRoom!=='wc-servico')return;
    const obscuring=[];
    api.current.model.traverse(o=>{
      if(o.isMesh && o.visible && (/^Escada/.test(o.name)||o.userData.room==='hall')){
        obscuring.push(o);o.visible=false;
      }
    });
    return ()=>{for(const m of obscuring)m.visible=true;};
  },[loaded,detailRoom]);
  useEffect(()=>{if(api.current.wall)api.current.wall.visible=fittedWardrobe;},[loaded,fittedWardrobe]);
  useEffect(()=>{const a=api.current;if(!focus||!a.camera)return;a.controls.target.set(...focus.target);a.camera.position.set(...focus.position);a.controls.update();},[focus]);
  useEffect(()=>{
    const a=api.current;if(!loaded||!a.groups)return;
    const want=new Map(Object.entries(finishes||{}));
    for(const [room,parts] of Object.entries(tints||{}))for(const [part,hex] of Object.entries(parts))if(hex)want.set(room+'/'+part,{hex});
    for(const [key,meshes] of Object.entries(a.groups)){
      const choice=want.get(key),prev=a.tinted[key],signature=JSON.stringify(choice);
      if(prev?.userData.signature===signature)continue;
      if(prev){
        for(const m of meshes){m.material=m.userData.orig;if(m.userData.originalGeometry){m.geometry.dispose();m.geometry=m.userData.originalGeometry;delete m.userData.originalGeometry;}}
        disposeFinish(prev);
        delete a.tinted[key];
      }
      if(!choice||choice.shape)continue;
      const base=[meshes[0].userData.orig].flat()[0];
      const mat=new THREE.MeshStandardMaterial({roughness:choice.polished?.24:.68,metalness:Math.min(base.metalness??0,.2),
        color:choice.hex||'#ffffff',side:base.side,clippingPlanes:[a.plane]});
      mat.userData.signature=signature;
      if(choice.glass){
        mat.color.set('#aac6cb');mat.transparent=true;mat.opacity=choice.glass==='canelado'?.51:.19;
        mat.depthWrite=false;mat.side=THREE.DoubleSide;mat.roughness=.12;
      }
      if(choice.url){
        const tex=new THREE.TextureLoader().load(choice.url,t=>{
          if(choice.joint){
            const tile=document.createElement('canvas');tile.width=tile.height=512;
            const ctx=tile.getContext('2d');ctx.drawImage(t.image,0,0,512,512);
            ctx.strokeStyle='#51463c85';ctx.lineWidth=2;ctx.strokeRect(0,0,512,512);t.image=tile;
          }
        });
        tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.colorSpace=THREE.SRGBColorSpace;
        tex.anisotropy=Math.min(8,a.renderer.capabilities.getMaxAnisotropy());mat.map=tex;
      }
      a.tinted[key]=mat;
      for(const m of meshes){
        if(choice.url)projectFinish(m,choice.size);
        m.material=Array.isArray(m.userData.orig)?m.userData.orig.map(()=>mat):mat;
      }
    }
    if(src==='/models/casa.glb'&&finishes)return fixtures(a.model,a.plane,a.groups,finishes);
  },[finishes,tints,loaded]);
  return <div ref={host} className={className} style={{position:'relative',width:'100%',height:'100%'}}><canvas ref={canvasRef} style={{width:'100%',height:'100%',display:'block'}}/>{state&&<div style={{position:'absolute',inset:0,display:'grid',placeItems:'center',color:'#71786e',fontSize:13}}>{state}</div>}</div>;
}

function disposeFinish(mat){mat.map?.dispose();mat.dispose();}
// Keep texture scale in centimetres across separate boards, walls and tiles.
function projectFinish(mesh,[w,h]){
  mesh.userData.originalGeometry=mesh.geometry;
  const geo=mesh.geometry=mesh.geometry.clone(),pos=geo.attributes.position;
  if(!geo.attributes.normal)geo.computeVertexNormals();
  const uv=new THREE.BufferAttribute(new Float32Array(pos.count*2),2);
  const p=new THREE.Vector3(),n=new THREE.Vector3(),normal=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for(let i=0;i<pos.count;i++){
    p.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
    n.fromBufferAttribute(geo.attributes.normal,i).applyNormalMatrix(normal);
    const floor=Math.abs(n.y)>.65;
    uv.setXY(i,(floor||Math.abs(n.z)>Math.abs(n.x)?p.x:p.z)/w,(floor?p.z:p.y)/h);
  }
  geo.setAttribute('uv',uv);
}
