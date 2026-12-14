import sharp from 'sharp';

export async function plasterMask(scene,referenceWidth) {
  const {data,info}=await sharp('public/pano/plaster/'+scene+'.png').extractChannel(0).raw().toBuffer({resolveWithObject:true});
  const scale=info.width/referenceWidth;
  return (x,y)=>data[Math.floor(y*scale)*info.width+Math.floor(x*scale)];
}
