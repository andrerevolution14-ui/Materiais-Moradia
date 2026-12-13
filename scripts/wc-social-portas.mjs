// Run with node scripts/wc-social-portas.mjs from the project root.
// Bake the leaf, jamb and lintel in the camera of the WC social panorama.
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {profiles} from './door-profiles.mjs';
import {wcParts} from '../lib/wcSocial.js';

const json = name => JSON.parse(readFileSync('data/'+name+'.json'));
const products = json('products');
const ids = json('scope').roomOptions['wc-servico']['interior-door'];
const spec = json('ia-variants').wc_social['interior-door~0'];
const W=5760, H=2880, focal=H/Math.PI;
const path='public/pano/', masks=path+'masks/wc_social/';
const image = async src => {
  const {data,info} = await sharp(src).removeAlpha().raw().toBuffer({resolveWithObject:true});
  return {data, width:info.width};
};
const photo = await image(path+'hd/wc_social.webp');
const [floor,wall] = await Promise.all(['floor-wet','wall-tile'].map(part =>
  sharp(masks+'ia--'+part+'.png').extractChannel(0).raw().toBuffer()));
const mix = (a,b,t) => a+(b-a)*t;
const clamp = t => Math.max(0,Math.min(1,t));
const smooth = t => clamp(t)**2*(3-2*clamp(t));
const sample = ({data,width},x,y,k) => {
  const i=x|0, j=y|0, a=x-i, b=y-j, p=3*(i+j*width)+k, q=p+3*width;
  return mix(mix(data[p],data[p+3],a),mix(data[q],data[q+3],a),b);
};

// Traces in equirectangular pixels. Use the actual floor contact line and
// the same lever silhouette as the independent metal finishes.
const top = [[3851,701],[3875,676],[3925,629],[3975,586],[4025,550],[4075,518],
  [4125,490],[4175,465],[4225,443],[4275,424],[4325,407],[4375,392],[4425,380],
  [4475,370],[4525,360],[4575,352],[4625,346],[4675,340],[4725,337],[4775,332],
  [4825,332],[4875,332],[4925,332],[4975,333],[5025,335],[5075,337],[5125,341],
  [5175,345],[5225,350],[5275,356],[5325,364],[5375,374],[5425,381],[5463,389]];
const bottom=[];
for(let x=3851;x<=5463;x+=4) {
  let y=2450;
  while(y<H && floor[y*W+x]<128) y++;
  if(y===H) throw new Error('Missing floor at '+x);
  bottom.push([x,y-3.5]);
}
const chain = points => points.map(pair=>pair.join(' ')).join(' L');
const leaf = 'M'+chain(top)+' L'+chain([...bottom].reverse())+' Z';
const lintel='M4756 349 C4970 278 5242 249 5505 266 L5505 377 L5380 377 L4756 370Z';
const jamb='M5509 265 Q5559 261 5604 269 L5604 2677 Q5560 2687 5514 2686 L5502 2673 V393 L5509 369Z';
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'">'+
  [lintel,jamb,leaf].map(d=>'<path fill="white" d="'+d+'"/>').join('')+
  '<path fill="black" d="'+wcParts['door-handle'].path+'"/></svg>';
const alpha = await sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer();
for(let i=0;i<alpha.length;i++) if(alpha[i]) alpha[i]=Math.min(alpha[i],255-floor[i],255-wall[i]);
await sharp(alpha,{raw:{width:W,height:H,channels:1}}).toColourspace('b-w').png()
  .toFile(masks+spec.mask+'.png');

// Inverse perspective of a vertical door plane. At this short viewing
// distance linear interpolation between the four edges bends the grooves.
const yaw0=4916, tanX=x=>Math.tan((x-yaw0)/focal), start=tanX(3851), span=tanX(5463)-start;
const tanY=y=>Math.tan((y-H/2)/focal), upper=tanY(331), rise=tanY(2712)-upper;
const elevation=Float64Array.from({length:H},(_,i)=>tanY(i+.5));
const cols=Array.from({length:W},(_,x)=>{
  const slope=tanX(x+.5), j=top.findIndex(([a])=>a>x);
  const [a,b]=top[j-1]??top[0], [c,d]=top[j]??top.at(-1);
  return {u:clamp((slope-start)/span), distance:Math.hypot(slope,1),
    top:mix(b,d,clamp((x+.5-a)/(c-a)))};
});
for(const id of ids) {
  const product=products.find(p=>p.id===id);
  const src=product.image.replace('assets/','public/catalog/');
  if(id==='porta-berna-natural') {
    await sharp(src).resize(640,640,{fit:'contain',background:'#fff'}).webp({quality:94})
      .toFile(product.thumb.replace('assets/','public/catalog/'));
  }
  const {face,frame,hardware,white,tint}=profiles[id];
  const texture=face ? await image(src) : null;
  // Extend the colour beyond the mask to keep antialiased edges clean
  // when WebP is decoded at a different resolution on a phone or tablet.
  const rgb=Buffer.alloc(W*H*3);
  for(let y=232;y<2740;y++) for(let x=3820;x<5630;x++){
    const {u,distance,top:edge}=cols[x];
    const post=x>=5494;
    const head=!post && y+.5<edge && x>4740;
    let tx=0, ty=0, offset=0, weight=0;
    if(texture) {
      if(post) {
        tx=mix(frame[0],frame[2],clamp((x-5501)/104));
        ty=mix(frame[1],frame[3],clamp((elevation[y]-tanY(265))/(tanY(2686)-tanY(265))));
      } else if(head) {
        tx=mix(frame[0],frame[2],clamp((y-258)/125));
        ty=mix(frame[1],frame[3],clamp((x-4740)/765));
      } else {
        tx=mix(face[0],face[2],u);
        ty=mix(face[1],face[3],clamp((elevation[y]*distance-upper)/rise));
        const [end,a,b,shift]=hardware;
        if(tx<end+52 && ty>a-48 && ty<b+48) {
          weight=smooth((end+52-tx)/52)*smooth((ty-a+48)/48)*smooth((b+48-ty)/48);
          offset=shift;
        }
      }
    }
    const n=3*(y*W+x);
    // At steep angles a screen pixel spans multiple rows of grain.
    // Integrate across that footprint to avoid moiré near the floor.
    const footprint=!texture ? 0 : head ? 4 : post ?
      (frame[3]-frame[1])/(tanY(2686)-tanY(265))*(1+elevation[y]**2)/focal :
      (face[3]-face[1])*distance*(1+elevation[y]**2)/(rise*focal);
    const count=Math.min(8,Math.ceil(footprint));
    // Preserve the grazing light from the recessed spot and the actual
    // lever shadow. Do not copy the light fringe around the black metal.
    const handle=x<3983 && y>1963 && y<2120;
    const rim=post ? Math.exp(-(((x-5514)/2.8)**2)) : Math.exp(-(((x-5460)/2)**2));
    for(let k=0;k<3;k++){
      let light=photo.data[n+k];
      if(handle) light=Math.max(95,Math.min([216,195,173][k],light));
      const illumination=light/white;
      let albedo=248;
      if(texture){
        albedo=0;
        for(let i=0;i<count;i++) albedo+=sample(texture,tx,ty+footprint*((i+.5)/count-.5),k);
        albedo/=count;
        if(weight)albedo=mix(albedo,sample(texture,tx+offset,ty,k),weight);
        albedo*=tint[k];
      }
      const v=albedo*illumination+rim*7+Math.max(0,light-220)*.28;
      rgb[n+k]=Math.round(v>242 ? 242+13*(1-Math.exp((242-v)/13)) : v);
    }
  }
  const overlay=sharp(rgb,{raw:{width:W,height:H,channels:3}});
  const file='public'+spec.images[id];
  await overlay.clone().webp({quality:92,smartSubsample:true}).toFile(file.replace('/pano/','/pano/hd/'));
  await overlay.resize(1774,887).webp({quality:90,smartSubsample:true}).toFile(file);
}
