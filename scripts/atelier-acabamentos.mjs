// Bake finishes once, keeping the registered silhouettes, seams and illumination.
import {copyFileSync} from 'node:fs';
import sharp from 'sharp';
import {wetTiles, lacquer, preview} from '../lib/materials.js';
import {toiletRect} from '../lib/wcSocial.js';
import ia from '../data/ia-variants.json' with {type:'json'};
import {sampleTiles} from './bathroom-tiles.mjs';
sharp.cache(false);
const save=(img,path)=>img.webp({quality:94,smartSubsample:true,alphaQuality:100}).toFile('public'+path);
const hd=path=>path.replace('/pano/','/pano/hd/');
const byte=n=>Math.max(0,Math.min(255,Math.round(n)));
const raw=(data,width,height,channels=3)=>sharp(data,{raw:{width,height,channels}});
async function panos(img,path){
  await save(img.clone().resize(1774),path);
  await save(img,hd(path));
}
async function cabinets(){
  const source=await sharp('public/pano/hd/ia/cozinha/cabinet-front--kitchen-79941204-liso-v2-modulos.webp').removeAlpha().raw().toBuffer();
  const mask=await sharp('public/pano/masks/cozinha/ia--cabinet-front.png').erode(10).extractChannel(0).raw().toBuffer();
  for(const [id,[,hex]] of Object.entries(lacquer)){
    if(process.argv.includes('--white') && id!=='kitchen-79941204')continue;
    const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
    const data=Buffer.alloc(source.length),swatch=Buffer.alloc(300*220*3);
    for(let i=0;i<mask.length;i++)if(mask[i]){
      const p=3*i,l=.21*source[p]+.72*source[p+1]+.07*source[p+2];
      const light=l/213,glint=Math.max(0,l-221);
      for(let k=0;k<3;k++){
        const v=rgb[k]*light+glint*.56;
        data[p+k]=byte(v>237?255-18*Math.exp((237-v)/18):v);
      }
    }
    for(let i=0;i<swatch.length;i++)swatch[i]=byte(rgb[i%3]*(1.035-.085*i/swatch.length));
    await save(raw(swatch,300,220),preview(id));
    await panos(raw(data,5760,2880),ia.cozinha['cabinet-front'].images[id]);
  }
}
async function smoked(){
  const key='vinil-areia';
  copyFileSync('public/textures/vinil-areia.json','public/textures/vinil-fume.json');
  await sharp('public/textures/'+key+'.jpg').modulate({saturation:.28,brightness:.72}).jpeg({quality:93}).toFile('public/textures/vinil-fume.jpg');
  const sources=['/catalog/previews/','/pano/ia/suite/roupeiros/raso-chao-',...['sala_jantar','sala_jantar_posicao2','sotao_bilhar'].map(scene=>'/pano/ia/'+scene+'/atelier/floor-dry--')].map(p=>p+key+'.webp');
  sources.push(hd(ia.cozinha['sala/floor-dry'].images[key]),hd(ia.suite['floor-dry'].images[key]));
  for(const path of sources){
    const {data,info:{width,height,channels:n}}=await sharp('public'+path).raw().toBuffer({resolveWithObject:true});
    for(let i=0;i<data.length;i+=n){
      const l=.26*data[i]+.65*data[i+1]+.09*data[i+2];
      const v=l*(.56+.21*l/255);
      data[i]=byte(v*1.065);data[i+1]=byte(v*.976);data[i+2]=byte(v*.91);
    }
    const url=path.replace(key,'vinil-fume'),img=raw(data,width,height,n);
    if(url.includes('/hd/'))await panos(img,url.replace('/hd/','/'));
    else await save(img,url.replace('/previews/vinil','/previews/atelier-vinil'));
  }
}
async function social(){
  const paths=ia.wc_social['floor-wet'].images;
  const mask=await sharp('public/pano/masks/wc_social/ia--floor-wet.png').erode(10).extractChannel(0).raw().toBuffer();
  const light=await sharp('scripts/variants/atelier/light.webp').greyscale().blur(7).raw().toBuffer();
  const patch=id=>'/pano/ia/wc_social/sanita/floor-wet-'+id+'.webp';
  const toilet=await sharp('scripts/variants/atelier/under.webp').ensureAlpha().raw().toBuffer();
  const f=2880/Math.PI;
  for(const [id,{w,h}] of Object.entries(wetTiles)){

    const {chips,polished,dim}=await sampleTiles(id);
    const out=Buffer.alloc(light.length*3),cut=Buffer.from(toilet);
    function paint(dest,p,x,y,l){
      const yaw=(x+.5-2880)/f+Math.atan2(5,12),d=1.5/Math.tan((y+.5-1440)/f);
      const co=Math.cos(yaw),si=Math.sin(yaw),u=(.73481947-d*co)/w,v=(d*si+.07799375)/h;
      const i=Math.floor(u),j=Math.floor(v),seed=Math.abs(i*17+j*31+i*j*7+8192);
      const dx=d/f,dy=(1.5+d*d/1.5)/f;
      const du=Math.hypot(dx*si,dy*co),dv=Math.hypot(dx*co,dy*si);
      const lod=Math.max(0,Math.min(5,Math.round(Math.log2(dim*Math.max(du/w,dv/h)))));
      const tile=chips[(seed>>2)%chips.length][lod],size=dim>>lod;
      const s=(seed&1?1-u+i:u-i)*(size-1),t=(seed&2?1-v+j:v-j)*(size-1);
      const q=3*(Math.min(size-2,t|0)*size+Math.min(size-2,s|0)),a=s%1,b=t%1;
      const joint=(z,g,px)=>Math.max(0,Math.min(1,.0022/px,.5+(.0011-Math.abs(z-Math.round(z))*g)/px));
      const seam=Math.max(joint(u,w,du),joint(v,h,dv));
      for(let c=0;c<3;c++){
        const k=q+c,r=k+3*size;
        const col=(tile[k]*(1-a)+tile[k+3]*a)*(1-b)+(tile[r]*(1-a)+tile[r+3]*a)*b;
        const value=(col*(1-.35*seam)+seam*(id==='piso-marquina'?55:20))*l/213*[1,1,1.004][c]+(polished?Math.max(0,l-178)*.34:0);
        dest[p+c]=byte(value>235?255-20*Math.exp((235-value)/20):value);
      }
    }
    for(let p=0;p<light.length;p++)if(mask[p])paint(out,p*3,p%5760,Math.floor(p/5760),light[p]);
    const {width,height,left,top}=toiletRect;
    for(let i=0;i<width*height;i++)if(cut[i*4+3])paint(cut,i*4,left+i%width,top+Math.floor(i/width),toilet[i*4+1]);
    await panos(raw(out,5760,2880),paths[id]);
    await save(raw(cut,width,height,4),patch(id));
  }
}
for(const fn of [social,smoked,cabinets])if(process.argv.length===2||process.argv.includes(fn.name)){console.log(fn.name);await fn()}
