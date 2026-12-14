import sharp from 'sharp';

// The 360° source is an equirectangular image, not a flat elevation. These
// surveyed contours follow the existing cabinets, two returns and worktop.
export const crop={left:2500,top:1320,width:1050,height:370};
const hd={width:5760,height:2880};
const cabinet=[[57,67],[86,67],[154,65.4],[260,62.3],[400,59.4],[570,56],[730,54.2],[890,53.6],[961,53.4],[994,48]];
// The black marble in the original panorama fixes the depth. Use the same
// light strip, two inner corners and counter line irrespective of finish.
const led=[[58,82],[73,79.7],[136,80],[190,79],[260,76.4],[340,75.6],[445,73],[563,70.7],[700,68.4],[830,68],[964,67.5],[994,65]];
const counter=[[57,269],[71,263],[95,257.6],[136,249.6],[176,251],[250,258],[303,261],[432,271.5],[550,280],[650,286],[748,291.5],[824,293.3],[964,295],[994,336]];
const columns=[[57,118],[136,289],[212,441],[256,513],[290,587],[303,610],[333,672],[425,857],[498,1001],[727,1462],[844,1698],[884,1778],[889,1791],[934,1877],[964,1942],[994,1999]];
// Registration points in the source render, independent of the new LED.
const lip=[[118,138],[421,129],[920,118],[1116,113],[1463,110],[1855,107],[1999,105]];
export const tileTop=x=>x<289 ? 138+(x-117)*36/172 : x>1942 ? 154-(x-1942)*.84 :
  154+20*((1942-x)/1653)**1.65;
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
export const counterY=x=>at(counter,x);
const clamp=v=>Math.min(1,Math.max(0,v));
const mix=(a,b,t)=>a+(b-a)*t;
function sample(image,x,y,c,channels=3){
  const u=Math.floor(x),v=Math.floor(y),i=channels*(v*2112+u)+c, j=i+channels*2112;
  return mix(mix(image[i],image[i+channels],x-u),mix(image[j],image[j+channels],x-u),y-v);
}

const bell=t=>Math.exp(-t*t);
const smooth=t=>clamp(t)**2*(3-2*clamp(t));

// Model the front edge reflecting the LED, its triangular pool of light
// on the left return and soft occlusion where each plane turns away.
function reveal(x,d,h) {
  const left=x<136, right=x>=964;
  const corner=Math.min(Math.abs(x-136),Math.abs(x-964));
  const rim=71-h*.012;
  const edge=x-rim;
  const light=left ? smooth((d-(136-x)*.47+3)/6)*bell((136-x)/54)*bell(d/58) : 0;
  let shade=1-.16*bell(corner/3)-.08*bell(corner/19);
  if(left) shade*=.78+.12*smooth((x-70)/66)+.22*light;
  if(right) shade*=.74+.12*bell((x-966)/7);
  if(edge<0) shade*=.76+.15*bell(edge/4);
  const glint=(.32*bell(edge/1.35)+.14*bell(edge/4))*(.56+.44*bell((h-167)/50))
    +.08*bell((x-966)/1.45);
  const glow=.32*light+glint;
  return {shade,glow};
}

export function projectNiche(image,panorama,objects) {
  const mask=Buffer.alloc(crop.width*crop.height),rgb=Buffer.alloc(3*mask.length);
  for(let x=53;x<999;x++){
    const sx=at(columns,x),front=at(cabinet,x),bottom=counterY(x);
    const strip=at(led,x);
    const top=tileTop(sx)+7,base=at(sill,sx);
    const foot=feet.find(f=>sx>=f[0][0] && sx<=f.at(-1)[0]);
    const edge=foot ? Math.max(at(foot,sx),base) : base;
    const origin=at(lip,sx);
    const align=smooth((x-210)/86)*smooth((955-x)/60);
    // Keep the mapping monotone right below the light. The first 25 px
    // absorb the difference in overhang between the two cameras.
    const join=25;
    const depth=bottom-strip;
    const anchor=mix(top+(base-top)*join/depth,
      origin+(base-origin)*(strip+join-front)/(bottom-front),align);
    const drop=foot && sx<352 ? .43 : .5;
    const end=bottom+(edge-base)*drop;
    const side=clamp(x-57.25)*clamp(994-x);
    for(let y=Math.floor(front)-5;y<=Math.ceil(end)+6;y++){
      const p=y*crop.width+x;
      const d=y-strip,h=bottom-y;
      // Keep the slabs' original vein scale and the chopping board in place.
      // Blend into the surveyed edges only in the overhang and base zones.
      const sy=y>bottom ? base+(y-bottom)/drop : d<join ? mix(top,anchor,clamp(d/join)) :
        mix(anchor,base,(d-join)/(depth-join));
      // Soft contact darkening below the objects is composited over each
      // worktop. Bleed wall colour outside the matte for filtered previews.
      const distance=y-end;
      const wall=clamp(.65-distance);
      const shadow=foot && edge>base+1 ? .4*Math.exp(-Math.max(0,distance)/1.45) : 0;
      const a=wall+(1-wall)*shadow;
      mask[p]=Math.round(255*side*clamp(y-front+1.12)*a);
      const v=Math.min(edge-.8,sy);
      const surface=1-sample(objects,sx,v,0,1)/255;
      const {shade,glow}=reveal(x,d,h);
      const contact=1-.24*bell(h/1.25)-.08*bell(h/5);
      const coverage=smooth((d-2.6)/5);
      for(let c=0;c<3;c++){
        let value=0;
        for(const dx of [-.5,.5])for(const dy of [-.5,.5])value+=sample(image,sx+dx,v+dy,c)*.25;
        const lit=mix(value*shade*contact,[255,224,174][c],glow);
        // The narrow underside must stay in shadow even below light cabinet
        // doors. Only the original emitter itself is visible above the tile.
        const lamp=panorama[3*p+c];
        const underside=mix([104,75,56][c]*(1+.26*bell((d+7)/3)),lamp,smooth((d+12)/9));
        value=mix(underside,mix(value,lit,surface),coverage);
        if(shadow) value=mix(22,value,wall/a);
        rgb[3*p+c]=Math.min(255,Math.round(value));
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
