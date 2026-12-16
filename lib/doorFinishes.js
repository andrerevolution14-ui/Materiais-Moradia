import {woodDoors} from './materials.js';
import {doorColors} from './kitchenDoor.js';

// The two registered sources share a silhouette. Only the timber retains grain.
export const neutralDoor = 'porta-viena-cinza';
export const doorPalette = Object.keys(doorColors);
const channels = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const neutral = channels(doorColors[neutralDoor]);
export const doorGains = Object.fromEntries(doorPalette.map(id =>
  [id,channels(doorColors[id]).map((v,i)=>v / neutral[i])]));

// Keep the lighting and grain of each view. Roll off the highlights when
// a pale finish is brighter than the source, without clipping the sun.
export function toneDoor(value,gain) {
  const v = value * gain;
  return gain <= 1 || v <= 224 ? v : 255 - 31 * Math.exp((224-v)/31);
}

export const whiteDoor='porta-holanda-branca';
export const doorBase=id=>doorPalette.includes(id)&&!woodDoors.includes(id)?whiteDoor:neutralDoor;
export function tintDoorPixels(pixels, color,source=neutralDoor) {
  if(source===whiteDoor && doorBase(color)===whiteDoor){
    const target=channels(doorColors[color]);
    for(let i=0;i<pixels.length;i+=4){
      if(!pixels[i+3])continue;
      const l=.23*pixels[i]+.67*pixels[i+1]+.1*pixels[i+2];
      const spec=Math.max(0,l-226)*.48;
      for(let k=0;k<3;k++)pixels[i+k]=Math.min(255,l*target[k]/231+spec);
    }
    return;
  }
  const gains = doorGains[color];
  if (!gains || color === neutralDoor) return;
  const lut = gains.map(g => Uint8ClampedArray.from({length:256},(_,i)=>toneDoor(i,g)));
  for (let i=0;i<pixels.length;i+=4) {
    if (!pixels[i+3]) continue;
    for (let c=0;c<3;c++) pixels[i+c]=lut[c][pixels[i+c]];
  }
}

export function doorSurface(layer) {
  if (!Object.hasOwn(doorColors,layer.product)) return layer;
  return {...layer,product:doorBase(layer.product),color:layer.product};
}
