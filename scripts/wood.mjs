import sharp from 'sharp';
import {readFileSync} from 'node:fs';
const mix=(a,b,t)=>a+(b-a)*t;

// Wrap both axes of the floor atlas, including the bilinear taps at each edge.
export async function wood(id) {
  const path='public/textures/'+id;
  const {w,h}=JSON.parse(readFileSync(path+'.json','utf8')),levels=[];
  for(const density of [680,340,170,85,42]) {
    const width=Math.round(w*density),height=Math.round(h*density);
    levels.push({width,height,data:await sharp(path+'.jpg').resize(width,height,{fit:'fill'}).removeAlpha().raw().toBuffer()});
  }
  return (x,y,level,k)=>{
    const {width,height,data}=levels[level];
    const u=((x/w)%1+1)%1*width,v=((y/h)%1+1)%1*height;
    const a=Math.floor(u),b=Math.floor(v),i=(b*width+a)*3+k;
    const dx=a===width-1?3-3*width:3,dy=b===height-1?(1-height)*width*3:width*3;
    return mix(mix(data[i],data[i+dx],u-a),mix(data[i+dy],data[i+dy+dx],u-a),v-b);
  };
}
