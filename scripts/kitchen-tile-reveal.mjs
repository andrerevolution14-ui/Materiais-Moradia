import sharp from 'sharp';

// The 360° source is an equirectangular image, not a flat elevation. These
// surveyed contours follow the existing cabinets, two returns and worktop.
export const crop={left:2500,top:1320,width:1050,height:370};
const hd={width:5760,height:2880};
const cabinet=[[57,67],[86,67],[154,65.4],[260,62.3],[400,59.4],[570,56],[730,54.2],[890,53.6],[961,53.4],[994,48]];
const counter=[[57,269],[107,265.6],[151,261.85],[216,263],[251,264.15],[303,266.4],[432,274.4],[550,281],[650,286.7],[748,289],[824,291.5],[963,293.8],[994,336]];
const columns=[[57,118],[151,289],[303,610],[498,1001],[727,1462],[844,1698],[884,1778],[889,1791],[934,1877],[963,1942],[994,1999]];
const lip=[[118,138],[421,129],[920,118],[1116,113],[1463,110],[1855,107],[1999,105]];
const sill=[[118,551],[289,521],[481,532],[660,540],[890,553],[1010,558],[1200,563],[1440,570],[1520,574],[1600,586],[1783,590],[1942,593],[1999,677]];

// Keep the visible feet of the accessories over any independent worktop.
// All coordinates here are in the 2112 × 744 reference.
const feet=[
  [[239,502],[241,515],[245,527],[251,535],[260,541],[272,544],[297,545],[321,543],[333,539],[341,530],[346,518],[348,503]],
  [[513,531],[515,541],[519,548],[529,551],[551,552],[571,551],[582,547],[586,538]],
  [[672,526],[674,536],[680,542],[693,544],[838,555],[849,554],[855,547],[857,529]],
  [[1701,605],[1703,612],[1709,617],[1725,620],[1747,621],[1768,618],[1776,613],[1776.5,592]],
  [[1790,602],[1793,613],[1801,618],[1812,621],[1838,623],[1862,620],[1872,616],[1877,604]]
];
function at(points,x) {
  const i=points.findIndex(([end])=>end>=x);
  if(i<=0) return points[i===0 ? 0 : points.length-1][1];
  const [a,y]=points[i-1],[b,z]=points[i];
  return y+(z-y)*(x-a)/(b-a);
}
const clamp=v=>Math.min(1,Math.max(0,v));
const mix=(a,b,t)=>a+(b-a)*t;
function sample(image,x,y,c){
  const u=Math.floor(x),v=Math.floor(y),i=3*(v*2112+u)+c, j=i+3*2112;
  return mix(mix(image[i],image[i+3],x-u),mix(image[j],image[j+3],x-u),y-v);
}

export function projectNiche(image) {
  const mask=Buffer.alloc(crop.width*crop.height),rgb=Buffer.alloc(3*mask.length);
  for(let x=53;x<999;x++){
    const sx=at(columns,x),front=at(cabinet,x),bottom=at(counter,x);
    const top=at(lip,sx),base=at(sill,sx);
    const foot=feet.find(f=>sx>=f[0][0] && sx<=f.at(-1)[0]);
    const edge=foot ? Math.max(at(foot,sx),base) : base;
    const axis=(base-top)/(bottom-front);
    const drop=foot && sx<352 ? .28 : .5;
    const end=bottom+(edge-base)*drop;
    const side=clamp(x-57.25)*clamp(994-x);
    for(let y=Math.floor(front)-5;y<=Math.ceil(end)+6;y++){
      const p=y*crop.width+x;
      const sy=y>bottom ? base+(y-bottom)/drop : top+axis*(y-front);
      // Soft contact darkening below the objects is composited over each
      // worktop. Bleed wall colour outside the matte for filtered previews.
      const distance=y-end;
      const wall=clamp(.65-distance);
      const shadow=foot && edge>base+1 ? .4*Math.exp(-Math.max(0,distance)/1.45) : 0;
      const a=wall+(1-wall)*shadow;
      mask[p]=Math.round(255*side*clamp(y-front+1.12)*a);
      const v=Math.min(edge-.8,Math.max(top,sy));
      for(let c=0;c<3;c++){
        let value=0;
        for(const dx of [-.5,.5])for(const dy of [-.5,.5])value+=sample(image,sx+dx,v+dy,c)*.25;
        if(shadow) value=mix(22,value,wall/a);
        rgb[3*p+c]=Math.round(value);
      }
    }
  }
  return {rgb,mask};
}

export async function saveMask(mask,name){
  await sharp(mask,{raw:{width:crop.width,height:crop.height,channels:1}})
    .extend({left:crop.left,top:crop.top,right:hd.width-crop.left-crop.width,
      bottom:hd.height-crop.top-crop.height,background:'#000'})
    .greyscale().png().toFile('public/pano/masks/cozinha/'+name+'.png');
}
export async function saveLayer(rgb,mask,maskName,name){
  const file='ia/cozinha/'+name+'.webp';
  // Save the mask separately so the viewer can also locate the material.
  if (mask) await saveMask(mask,maskName);
  await sharp(rgb,{raw:{width:crop.width,height:crop.height,channels:3}})
    .extend({left:crop.left,top:crop.top,right:hd.width-crop.left-crop.width,
      bottom:hd.height-crop.top-crop.height,background:'#000'})
    .webp({lossless:true,effort:4}).toFile('public/pano/hd/'+file);
  await sharp('public/pano/hd/'+file).resize(1774,887)
    .webp({lossless:true,effort:4}).toFile('public/pano/'+file);
}

// The old brass tap matte included isolated fragments of dark marble which
// appeared as black dots against pale ceramic. Keep the fixture independent.
export async function cleanTapMask(){
  const name='ia--kitchen-tap--orig-fiada-v1';
  const mask=await sharp('public/pano/masks/cozinha/ia--kitchen-tap--orig.png')
    .extract(crop).extractChannel(0).raw().toBuffer();
  for(let y=0;y<crop.height;y++)for(let x=0;x<crop.width;x++){
    const p=y*crop.width+x;
    if(y<175 || (y<245 && x>790) || (x>=789 && y>179 && y<=189)) mask[p]=0;
    if(x>=781 && x<=787 && y>=177 && y<=187) mask[p]=255;
    if(y>=180 && y<191 && x===788) mask[p]=Math.round(255*clamp((y-186)/4));
  }
  await saveMask(mask,name);
  return name;
}
