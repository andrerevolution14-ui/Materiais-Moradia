// The same physical door is stored under the living room and viewed from the kitchen.
export const kitchenDoorKey = 'sala/interior-door';
export const kitchenDoorRect = {left:1391, top:1201, width:341, height:648};
export const doorColors = {
  'porta-holanda-branca':'#f0eee7',
  'porta-turim-carvalho':'#dbc5ab',
  'porta-viena-cinza':'#aeaaa4',
  'porta-lisa-areia':'#d7c3a3',
  'porta-lisa-cinza-claro':'#c3c6c6',
  'porta-lisa-cinza-medio':'#85898c',
  'porta-lisa-carvalho':'#c29565',
  'porta-lisa-nogueira':'#84593c',
  'porta-lisa-antracite':'#45494c',
};
export const kitchenDoorSample = id => '/catalog/previews/cozinha-'+id+'.webp';

export function kitchenDoorLayer(id) {
  return Object.hasOwn(doorColors,id)
    ? {finish:'kitchenDoor', scene:'cozinha', part:'interior-door', product:id}
    : null;
}

// Keep the full leaf in the clear area beside (or above) the picker.
export function fitKitchenDoor(width,height) {
  const scale=Math.min(1,width/height/1.4473684);
  const tx=Math.max(.23,.48*width/height);
  return {yaw:-1.44,pitch:-.091,fov:360/Math.PI*Math.atan(tx/scale)};
}
