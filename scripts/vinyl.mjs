// node scripts/vinyl.mjs [textures|rooms|dining|attic]
// Reassemble seamless material maps from the flat product scans distributed
// in the Quick-Step catalogue. Keep dimensions in metres for every projection.
import sharp from 'sharp';
import {writeFileSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {vinylFloors} from '../lib/atelier.js';

const steps=process.argv.slice(2);
const run=step=>!steps.length||steps.includes(step);
const records=JSON.parse(readFileSync('data/products.json'));
const variants=JSON.parse(readFileSync('data/ia-variants.json'));
const mod=(n,d)=>(n%d+d)%d;
const byte=n=>Math.max(0,Math.min(255,Math.round(n)));

// One unbroken section per plank, with tongue and bevel excluded.
const planks={
  'vinil-areia':[[129,345,186,675],[322,5,186,938],[516,4,185,512],
    [516,525,185,495],[710,250,184,770],[3,4,117,755],[903,4,117,720]],
  'vinil-cacau':[[144,184,204,836],[358,4,205,843],[573,381,205,640],
    [789,77,204,943],[4,2,129,644],[574,4,201,368]]
};
const offsets=[0,.57,.23,.81,.39,.01,.46,.88,.36,.78,.21,.65];
function board(id,x,y){
  const j=Math.floor(y),r=mod(j,offsets.length),a=x+offsets[r],i=mod(Math.floor(a),3);
  const patches=planks[id],pick=mod(5*i+3*r+Math.floor(r/3),patches.length);
  const [left,top,w,h]=patches[pick];
  let u=mod(a,1),v=y-j;
  if((i+j)&1)u=1-u;
  if((i+2*j)%3===0)v=1-v;
  return [left+v*w,top+u*h,Math.min(Math.min(u,1-u)*6.62,v,1-v),i+13*j];
}

// In diagonal coordinates, a Ciro plank occupies five cells. Advancing
// five cells switches the grain by 90 degrees. Both atlas edges meet at a
// full repeat so there is no square seam inside the herringbone pattern.
const diagonals=[[0,-1,4,4.7],[0,0,3,4.7],[0,1,2,4.7],[1,1,-2.16,3.32],
  [1,2,-3.15,4.1],[1,3,-4.15,4.1],[1,4,-4.71,3.65],[0,2,2.77,3]];
function herringbone(x,y){
  const a=x+y,b=x-y,i=Math.floor(a),j=Math.floor(b);
  const k=mod(i+j-3,10),across=k<5,row=across?j:i;
  const along=across?a-i+k:b-j+k-5;
  const n=mod(Math.floor((i+j-3)/10),3),m=mod(row-n*5,12);
  const [flip,line,start,len]=diagonals[(n*5+m*3+(across?0:4))%diagonals.length];
  const u=(m&1)?1-along/5:along/5;
  const v=across?b-j:a-i;
  const long=start+.04+u*(len-.08);
  const short=line+.035+.93*v;
  const A=156+203*(flip?short:long), B=100+203*(flip?long:short);
  return [(A+B)/2,(A-B)/2,Math.min(along,5-along,v,1-v),n*23+m+(across?0:45)];
}

async function makeTexture(id){
  const ref=records.find(p=>p.id===id).ref.toLowerCase();
  const scan='scripts/variants/vinil/'+ref+'.jpg';
  const src=await sharp(scan).removeAlpha().raw().toBuffer();
  const herring=id==='vinil-espinha';
  const width=herring?2700:3000,height=herring?2160:1812;
  const size=herring?{w:.126*Math.SQRT2*15,h:.126*Math.SQRT2*12}:{w:1.251*3,h:.189*12};
  const buf=Buffer.alloc(width*height*3);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const [u,v,edge,seed]=herring?herringbone((x+.5)/180,(y+.5)/180):board(id,(x+.5)/1000,(y+.5)/151);
    const a=Math.floor(u),b=Math.floor(v),dx=u-a,dy=v-b;
    if(a<0||b<0||a>1022||b>1022)throw Error('Scan bounds: '+[id,u,v]);
    const q=(b*1024+a)*3;
    const dist=edge*(herring?126:189);
    const tone=1+.022*Math.sin(7.7*seed)-.27*Math.max(0,1-dist/1.26);
    for(let k=0;k<3;k++){
      const p=q+k;
      const c=(1-dy)*((1-dx)*src[p]+dx*src[p+3])+dy*((1-dx)*src[p+3072]+dx*src[p+3075]);
      buf[(y*width+x)*3+k]=byte(c*tone);
    }
  }
  const base='public/textures/'+id;
  await sharp(buf,{raw:{width,height,channels:3}}).jpeg({quality:94,chromaSubsampling:'4:4:4'}).toFile(base+'.jpg');
  writeFileSync(base+'.json',JSON.stringify(size)+'\n');
  await sharp(scan).resize(480,360).webp({quality:91}).toFile('public/catalog/previews/'+id+'.webp');
}

const call=(script,args,env={})=>execFileSync(process.execPath,['scripts/'+script+'.mjs',...args],{stdio:'inherit',env:{...process.env,...env}});
if(run('textures')) for(const id of vinylFloors)await makeTexture(id);
if(run('rooms')) for(const scene of ['cozinha','suite']){
  const kitchen=scene==='cozinha',key=kitchen?'sala/floor-dry':'floor-dry';
  const spec=variants[scene][key];
  for(const id of vinylFloors)call('texture-render',[scene,key,'floor',id],{
    ASSET:spec.images[id], MASK:spec.mask, MASKHD:'public/pano/masks/'+scene+'/'+spec.mask+'.png',
    BASEHD:'public/pano/hd/'+(kitchen?'cozinha-natural-v5':'suite')+'.webp',
    ANGLE:kitchen?'65':'90', SIG:'3', FLOOR_ALBEDO:kitchen?'0.36':'0.345',
    FLOOR_LIGHT:'1.07,1,0.92',FLOOR_CONTACT:'1',LAYER:'1',QUALITY:'93'
  });
}
if(run('dining'))call('sala-jantar',['floor-dry'],{VINYL_ONLY:'1'});
if(run('attic'))for(const scene of ['chegada','bilhar'])call('sotao',[scene,'floor-dry'],{VINYL_ONLY:'1'});
