// The same physical door is stored under the living room and viewed from the kitchen.
export const kitchenDoorKey = 'sala/interior-door';
export const kitchenLeverKey = 'sala/door-handle';
export const kitchenDoorRect = {left:1391, top:1201, width:341, height:648};
export const kitchenLever = {
  label:'Puxador da porta da sala',
  point:{yaw:(1391+252-2880)*Math.PI/2880,pitch:(1440-1201-355)*Math.PI/2880},
};

// Isolate the existing lever in the registered door crop. The wood, the
// latch and the shadow below the lever stay independent of the metal.
export function tintKitchenLever(ctx,swatch) {
  const img = ctx.getImageData(232,345,47,18), px = img.data;
  for (let y=0;y<18;y++) for (let x=0;x<47;x++) {
    const u=x+232.5,v=y+345.5;
    const disk=Math.hypot(u-270.5,v-354.2)-7.15;
    const bar=Math.max(234-u,u-271,Math.abs(v-354.6-.042*(u-234))-2.3);
    const alpha=Math.max(0,Math.min(1,.5-Math.min(disk,bar)));
    if (!alpha) continue;
    const i=4*(y*47+x),light=px[i+1];
    for(let k=0;k<3;k++){
      const shade=swatch[k]*(.32+.67*Math.min(1,light/60)) + Math.max(0,light-60)*.67;
      px[i+k]+=alpha*(shade-px[i+k]);
    }
  }
  ctx.putImageData(img,232,345);
}
export const doorColors = {
  'porta-holanda-branca':'#f2f2f2',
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
export function fitKitchenLever(width,height) {
  const scale=Math.min(1,width/height/1.4473684);
  return {...kitchenLever.point,fov:360/Math.PI*Math.atan(Math.max(.12,.225*width/height)/scale)};
}
