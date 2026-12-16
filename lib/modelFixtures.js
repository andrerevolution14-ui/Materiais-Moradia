import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Centres, rim elevations and clearances measured in casa.glb (centimetres).
const basins={
  'wc-servico':[238,81,-584,48,33],
  'wc-comum':[602,381,-691,52,36],
  'wc-suite':[602,397,-774,54,31],
};

// Countertop centre, width, depth and underside. The continuous fascia
// and the top are faces of one extruded slab, including the cut edge.
const slabs={
  'wc-servico':[238,-584.9,60.8,45.8,77.9],
  'wc-comum':[602,-693.65,81.2,52.5,378],
  'wc-suite':[604,-771.35,90,55.3,381],
};
function makeBowl(parent,plane,room,choice){
  const [x,y,z,w,d]=basins[room],[sx,sz,sw,sd,base]=slabs[room];
  const raised=choice.raised, oval=choice.shape==='vessel'||choice.shape==='Oval';
  const width=raised?choice.diameter:w,depth=raised?Math.min(d+2,width):d;
  const height=raised?13:choice.shape==='Sob tampo'?-.2:.3;
  const drop=raised?0:Math.min(11,y-base-.55);
  const steps=96;
  const coord=v=>Math.sign(v)*Math.pow(Math.abs(v),oval?1:.34);
  const loop=Array.from({length:steps},(_,i)=>{
    const a=2*Math.PI*i/steps;
    return [coord(Math.cos(a))*width*.5,coord(Math.sin(a))*depth*.5];
  });
  const outline=new THREE.Shape();
  outline.moveTo(-sw/2,-sd/2);outline.lineTo(sw/2,-sd/2);
  outline.lineTo(sw/2,sd/2);outline.lineTo(-sw/2,sd/2);outline.closePath();
  if(!raised){
    const hole=new THREE.Path(loop.map(([dx,dz])=>new THREE.Vector2(x+dx-sx,sz-z-dz)));
    hole.closePath();outline.holes.push(hole);
  }
  const deck=new THREE.Mesh(new THREE.ExtrudeGeometry(outline,{
    depth:y-base-.12,bevelSegments:3,bevelThickness:.06,bevelSize:.06,steps:1,
  }),new THREE.MeshStandardMaterial({color:'#f1f2f3',roughness:.29,clippingPlanes:[plane]}));
  deck.name='Tampo contínuo';
  deck.rotation.x=-Math.PI/2;deck.position.set(sx,base+.06,sz);
  parent.add(deck);

  // Separate profiles for a glazed vessel and the two types of recess.
  const rings=raised?[[.75,0,.42],[.86,.8,.69],[.95,2,.81],[.99,4,.93],
    [1,height-.3,.98],[.99,height,1],[.95,height,1],[.94,height-.3,.9],
    [.91,5,.75],[.79,3,.74],[.51,1.9,.8],[.09,1,.85]]:
    [[1.008,0,1],[.992,height,.99],[.961,height-.15,.83],[.89,-drop*.66,.63],
      [.76,-drop*.87,.7],[.52,-drop*.94,.75],[.075,-drop,.81]];
  const positions=[],indices=[],colors=[],color=new THREE.Color(choice.hex);
  for(const [j,[radius,altitude,l]] of rings.entries())for(let i=0;i<steps;i++){
    const [dx,dz]=loop[i];
    positions.push(dx*radius,altitude,dz*radius);
    colors.push(color.r*l,color.g*l,color.b*l);
    const k=j*steps+i,q=j*steps+(i+1)%steps;
    if(j)indices.push(k,q,k-steps,q,q-steps,k-steps);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.21,clippingPlanes:[plane]});
  const bowl=new THREE.Mesh(geo,mat);
  bowl.name='Cuba';bowl.position.set(x,y,z);parent.add(bowl);
  const drain=new THREE.Mesh(new THREE.CylinderGeometry(2.35,2.4,.32,48),
    new THREE.MeshStandardMaterial({color:'#929599',roughness:.22,metalness:.8,clippingPlanes:[plane]}));
  drain.position.set(x,y+(raised?1:-drop)+.05,z);parent.add(drain);
}

// A recessed shelf with its own side walls remains open from oblique views.
function openVanity(parent,plane,room,hide,groups){
  const [sx,sz,sw,sd,base]=slabs[room];
  const suite=room==='wc-suite';
  const h=base-(room==='wc-servico'?32:327),w=sw-1.6,d=sd-1.6;
  const group=new THREE.Group();
  group.position.set(sx,base-h/2,sz);group.rotation.y=suite?Math.PI:0;
  parent.add(group);
  for(const mesh of groups[room+'/bath-furniture']||[])hide(mesh);
  const white='#e8eaeb',oak='#b88453',divide=w*.104;
  function box(x,y,z,a,b,c,color,curve=.1){
    const obj=new THREE.Mesh(new RoundedBoxGeometry(a,b,c,2,curve),
      new THREE.MeshStandardMaterial({color,roughness:curve>1?.94:.48,clippingPlanes:[plane]}));
    obj.position.set(x,y,z);group.add(obj);
  }
  box(0,0,-d/2+.6,w,h,1.2,'#644128');
  for(const sign of [-1,1]){
    box(sign*(w/2-.65),0,0,1.3,h,d,white);
    box(0,sign*(h/2-.65),0,w-2.6,1.3,d,white);
  }
  box(divide,0,0,1.4,h-2.6,d,oak);
  const drawerW=w*.604-2.3;
  box(divide-.7-drawerW/2,0,-.8,drawerW,h-2.7,d-2,'#959493');
  box(divide-.7-drawerW/2,-1,d/2-.68,drawerW-.24,h-5,1.55,white,.24);
  const span=w*.396-2,center=divide+.7+span/2;
  for(const sign of [-1,1]){
    box(center,sign*(h/2-1.9),0,span,1.2,d,oak);
    box(center+sign*(span/2-.56),0,0,1.12,h-5,d,oak);
  }
  for(const i of [0,1])box(center,-h/2+2.5+h*.205*(i+.5),d*.1,span-4-i,h*.205,d*.64,'#eeeae5',3);
  group.name='Móvel de gaveta e nicho';
}

function glassParts(parent,plane,room,style){
  const suite=room==='wc-suite';
  const [x,y,z,h,len]=suite?[755,307,-897,206,151]:[754,302,-720,243,120];
  const steel=new THREE.MeshStandardMaterial({color:'#a7abab',metalness:.78,roughness:.29,clippingPlanes:[plane]});
  function bar(a,b,c,dx,dy,dz){
    const part=new THREE.Mesh(new THREE.BoxGeometry(dx,dy,dz),steel);
    part.position.set(a,b,c);parent.add(part);
  }
  if(style==='correr'){
    // The exported main bath has a partial walk-in screen. The sliding
    // version instead spans the two surveyed wall faces.
    const from=suite?-898:-720,span=suite?154:211,height=195;
    const pane=new THREE.MeshStandardMaterial({color:'#c6d9db',transparent:true,opacity:.18,
      roughness:.09,depthWrite:false,clippingPlanes:[plane]});
    for(const i of [0,1]){
      const glass=new THREE.Mesh(new THREE.BoxGeometry(.8,height,span*.54),pane);
      glass.position.set(x+i*1.6,y+height/2,from+span*(.27+i*.46));parent.add(glass);
      bar(x+i*1.6,y+height/2,from+span*(.54-i*.08),1.2,height,.85);
      bar(x,y+height/2,from+i*span,2.8,height,2.2);
    }
    bar(x,y+height-2,from+span/2,4,4,span);
    bar(x,y+.6,from+span/2,3,1.2,span);
    const grip=from+span*.133;
    bar(x-4,y+99,grip,2,34,2);
    for(const dy of [-13,13])bar(x-2,y+99+dy,grip,4,1.8,1.8);
  }else if(style==='canelado'){
    const glass=new THREE.MeshStandardMaterial({color:'#c4d2d3',roughness:.28,transparent:true,opacity:.37,depthWrite:false,clippingPlanes:[plane]});
    const cylinder=new THREE.CylinderGeometry(.66,.66,h,8);
    for(let i=1;i<37;i++){
      const rib=new THREE.Mesh(cylinder,glass);
      rib.position.set(x-1,y+h/2,z+len*i/37);parent.add(rib);
    }
  }else bar(x,y+h/2,z,3,h,3);
}

export function fixtures(model,plane,groups,finishes){
  const added=new THREE.Group(),hidden=[];
  const hide=m=>{if(m.visible){hidden.push(m);m.visible=false;}};
  // Isolate only the leaves embedded in joined meshes. Unrelated geometry
  // (the cue stand and the other hall doors) retains the exported material.
  function block(x,y,z,w,h,d,finish,rotation=0){
    const material=new THREE.MeshStandardMaterial({color:finish.hex,roughness:.56,clippingPlanes:[plane]});
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
    mesh.position.set(x,y,z);mesh.rotation.y=rotation;added.add(mesh);
  }
  const loft=finishes['sotao/interior-door'],main=finishes['wc-comum/interior-door'];
  if(loft)for(const z of [-245,-755])block(442.5,694,z,87,184.4,6.6,loft);
  if(main)block(520.5,405,-525.5,75.8,206.4,4.7,main,.208);
  const escutcheon=finishes['wc-servico/door-handle'];
  if(escutcheon){
    block(286.4,101,-572,3,7,6,escutcheon,.52);
    block(288.9,101,-566,2.4,2.1,13,escutcheon,.52);
  }
  if(finishes['wc-suite/shower-screen'])model.traverse(m=>{
    if(m.isMesh && /painel_fixo_travessa|puxador_porta_duche/.test(m.name))hide(m);
  });
  model.add(added);
  for(const room of Object.keys(basins)){
    const key=room+'/basin', choice=finishes[key];
    if(choice?.shape){
      for(const m of groups[key]||[])hide(m);
      makeBowl(added,plane,room,choice);
    }
    const panel=finishes[room+'/shower-screen'];
    if(panel?.glass==='correr'){
      for(const m of groups[room+'/shower-screen']||[])hide(m);
      if(room==='wc-comum')model.traverse(m=>{
        if(m.isMesh && /aresta_frontal_vidro|fixação_à_parede_do_vidro/.test(m.name))hide(m);
      });
    }
    const front=finishes[room+'/bath-furniture']?.facade;
    if(finishes[room+'/bath-furniture']?.niche){
      openVanity(added,plane,room,hide,groups);
    }else if(front){
      const [x,y,z,w,h]={
        'wc-servico':[238,53.5,-561.5,59,42],
        'wc-comum':[602,354,-666.5,82,53],
        'wc-suite':[604,354,-799,86,52],
      }[room];
      const map=new THREE.TextureLoader().load(front);
      map.colorSpace=THREE.SRGBColorSpace;
      const panel=new THREE.Mesh(new THREE.BoxGeometry(w,h,.6),
        new THREE.MeshStandardMaterial({map,roughness:.48,clippingPlanes:[plane]}));
      panel.position.set(x,y,z);
      if(room==='wc-suite')panel.rotation.y=Math.PI;
      added.add(panel);
    }
    if(panel?.glass)glassParts(added,plane,room,panel.glass);
  }
  return ()=>{
    added.removeFromParent();
    for(const mesh of hidden)mesh.visible=true;
    added.traverse(obj=>{if(obj.isMesh){obj.geometry.dispose();obj.material.map?.dispose();obj.material.dispose();}});
  };
}
