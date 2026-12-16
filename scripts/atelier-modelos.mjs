// Register the AI studio plates in each camera. Retain the photographed
// drawer reveal, linen and contact light inside the oak niche.
import sharp from 'sharp';
import {extraCabinets,preview} from '../lib/materials.js';
const images=new Map();
export async function plate(name){
  if(!images.has(name))images.set(name,sharp('scripts/variants/atelier/'+name+'.png').removeAlpha().raw().toBuffer({resolveWithObject:true}));
  return images.get(name);
}
const clamp=t=>Math.max(0,Math.min(1,t));
const mix=(a,b,t)=>a+(b-a)*t;
export function sample({data,info},x,y){
  const i=3*((y|0)*info.width+(x|0)),tx=x%1,ty=y%1;
  return [0,1,2].map(k=>{
    const j=i+k,h=j+3*info.width;
    return mix(mix(data[j],data[j+3],tx),mix(data[h],data[h+3],tx),ty);
  });
}
const cabinet={
  suite:{x:[129,1061],split:.606,top:[591,621,650,676,699,720,742,761,778,795,810],bottom:[875,922,960,993,1024,1052,1077,1097,1116,1132,1145]},
  social:{x:[105,993],split:.575,top:[491,533,569,601,629,654,677,699,720,740,761],bottom:[812,874,925,969,1008,1042,1071,1099,1124,1146,1165]},
  principal:{x:[145,1096],split:.645,top:[643,643,642,639,636,631,624,616,606,592,578],bottom:[1065,1065,1063,1059,1052,1044,1034,1022,1008,994,969]},
};
const slats=await plate('banho');
for(const [name,frame] of Object.entries(cabinet))frame.source=await plate('real-'+name);
export function facade(model,u,v,side,room='social'){
  u=clamp(u);v=clamp(v);
  if(model==='ripado')return side?[98,58,39]:sample(slats,44+u*680,622+v*295);
  if(side)return [217,218,219].map(c=>c+8*v);
  const {source,x,split,top,bottom}=cabinet[room];
  const i=Math.min(9,Math.floor(10*u)),curve=nodes=>mix(nodes[i],nodes[i+1],u*10-i);
  const rgb=sample(source,mix(...x,u),mix(curve(top),curve(bottom),v));
  const white=u<split||Math.max(...rgb)-Math.min(...rgb)<21;
  return white?rgb.map(c=>Math.min(253,mix(c,rgb[1],.86)*1.055)):rgb;
}
export async function samples(){
  for(const id of Object.keys(extraCabinets)){
    const width=690,height=300,out=Buffer.alloc(width*height*3);
    for(let i=0;i<width*height;i++){
      const rgb=facade(id.slice(6),i%width/width,(i/width|0)/height,false,'principal');
      for(let k=0;k<3;k++)out[i*3+k]=Math.round(rgb[k]);
    }
    await sharp(out,{raw:{width,height,channels:3}}).webp({quality:97}).toFile('public'+preview(id));
  }
}
