import * as THREE from 'three';

// The source GLB joins unrelated objects by material. Split the measured
// surfaces once per load, keeping the original transform, normals and finish.
function detach(mesh,match,room,part,name,adjust){
  const geo=mesh.geometry,positions=geo.attributes.position;
  const points=Array.from({length:positions.count},(_,i)=>
    new THREE.Vector3().fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld));
  const mask=points.map(match),take=[],keep=[];
  for(let i=0;i<geo.index.count;i+=3){
    const tri=[0,1,2].map(k=>geo.index.getX(i+k));
    (tri.every(j=>mask[j])?take:keep).push(...tri);
  }
  if(!take.length)return;
  const piece=geo.clone();
  piece.setIndex(take);
  geo.setIndex(keep);
  if(adjust){
    const inverse=mesh.matrixWorld.clone().invert();
    const xyz=new THREE.Float32BufferAttribute(new Float32Array(positions.count*3),3);
    points.forEach((v,i)=>{
      if(mask[i])adjust(v);
      v.applyMatrix4(inverse);
      xyz.setXYZ(i,v.x,v.y,v.z);
    });
    piece.setAttribute('position',xyz);
  }
  const object=new THREE.Mesh(piece,mesh.material);
  object.name=name;
  object.userData={room,part};
  // It must remain visible when a replacement cabinet hides the parent
  // front, so the two pieces must be siblings.
  object.position.copy(mesh.position);
  object.quaternion.copy(mesh.quaternion);
  object.scale.copy(mesh.scale);
  mesh.parent.add(object);
}
function stair({x,y,z}){
  // The railing is joined to the boards in the export. Its posts must
  // retain the original finish at every elevation.
  if(x<24.8||x>332||z< -610.1||z> -381.9)return false;
  // Include vertical riser faces. They share their rounded seam with
  // the top boards, but have no vertices in the handrail volumes.
  if(y>=300.3&&y<=600.2){
    const flight=Math.ceil((y-300.25)*.06);
    const edge=flight<=9?330-(flight-1)*27:85.7+(flight-10)*27;
    if((flight<=9?z>=-491.1:z<=-500.9)&&x>=edge-.1&&x<=edge+1.4)return true;
  }
  if(x<=87.1 && y>=449.9 && y<=452.2)return true;
  const step=Math.floor((y-299.9)*.06);
  if(step<1||step>18||y>302.25+step*100/6)return false;
  if(step<=9)return z>=-491.1 && x>=330-27*step-.1 && x<=330-27*step+29.1;
  return z<=-500.9 && x>=85+(step-10)*27 && x<=114.1+(step-10)*27;
}
export function splitSurfaces(model){
  model.updateMatrixWorld(true);
  const meshes=[];
  model.traverse(o=>{if(o.isMesh&&o.geometry.index)meshes.push(o);});
  for(const mesh of meshes){
    if(mesh.name==='Escada_RC__ripa_vertical_28'){
      detach(mesh,stair,'sotao','floor-dry','Degraus_sótão',v=>{
        // Top board originally ended at 601.81. Its base is at 600.
        if(v.y>599.9)v.y=Math.min(600.5,600+Math.max(0,v.y-600)*.5/1.80);
      });
    }
    const room=mesh.userData.room;
    if(room==='wc-suite'&&mesh.name.includes('tampo_fundo'))
      detach(mesh,v=>v.x<649.1&&v.y<397,'wc-suite','basin','Bloco_suíte');
    if(room==='wc-suite'&&mesh.name.includes('puxador_gaveta'))
      detach(mesh,v=>v.x>595&&v.x<612&&v.y<381&&v.z< -796,'wc-suite','bath-furniture','Puxadores_móvel');
    if(room==='wc-servico'&&mesh.name.includes('móvel_suspenso_600'))
      detach(mesh,v=>v.y>=77.85,room,'basin','Bloco_social');
    if(room==='wc-comum'&&mesh.name.includes('porta_lisa_sem_puxador'))
      detach(mesh,v=>v.y>=377.95,room,'basin','Bloco_principal');
  }
  model.updateMatrixWorld(true);
}
