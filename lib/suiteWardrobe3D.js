import {Box3,BoxGeometry,Group,Mesh,MeshStandardMaterial} from 'three';

// casa.glb is in centimetres. The suite doors face -Z and the corridor
// casing begins 8.7 cm beyond the +X end of the wardrobe.
export function addWardrobeReturn(model,wardrobe,plane) {
  const {min,max}=new Box3().setFromObject(wardrobe,true);
  const wall=new Group();
  wall.visible=false;
  wall.name='Suíte · pladur do roupeiro';
  const finish=new MeshStandardMaterial({
    color:'#f5f4f1',roughness:.92,clippingPlanes:[plane],
  });
  function section(name,x0,x1,y0,y1,z0,z1){
    const piece=new Mesh(new BoxGeometry(x1-x0,y1-y0,z1-z0),finish);
    piece.name=name;
    piece.position.set((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);
    wall.add(piece);
  }
  const side=max.x+7.5,ceiling=550,front=min.z-1.6,back=-630;
  section('Parede lateral',max.x,side,min.y,ceiling,front,back);
  section('Remate superior',min.x,max.x,max.y,ceiling,front,back);
  section('Rodapé',max.x,side+1,min.y,min.y+9,front-1,back);
  // Keep the new surfaces outside the group tinted by the client's choice.
  model.add(wall);
  return wall;
}
