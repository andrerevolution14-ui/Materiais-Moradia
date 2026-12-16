import {wetTiles,marbleWalls,preview} from '../lib/materials.js';
import sharp from 'sharp';
import {relief} from './banho-suite-luz.mjs';
import products from '../data/products.json' with {type:'json'};

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export async function sampleTiles(id,detailMap){
  const cell=marbleWalls[id]?.cell ?? (id==='piso-carrara'?1:id==='piso-marquina'?3:null);
  if(cell!=null){
    const scan=sharp('scripts/variants/atelier/stone.png');
    const {width,height}=await scan.metadata();
    const w=Math.floor(width/2),h=Math.floor(height/2);
    const chip=await scan.extract({left:(cell%2)*w+5,top:(cell>>1)*h+5,width:w-10,height:h-10}).removeAlpha().resize(768,768).raw().toBuffer();
    const src=sharp(chip,{raw:{width:768,height:768,channels:3}});
    await src.clone().resize(480).webp({quality:95}).toFile('public'+preview(id));
    const levels=[chip];
    for(let k=1;k<=5;k++)levels.push(await src.clone().resize(768>>k).raw().toBuffer());
    return {chips:[levels],dim:768,polished:true};
  }
  const stone=wetTiles[id]?.source;
  const item=products.find(p=>p.id===(stone||id));
  const img=sharp(item.image.replace('assets/','public/catalog/'));
  const {width,height}=await img.metadata();
  const dim=512;
  const floor=!!stone||id.endsWith('60')||item.part==='floor-wet';
  const urban=id.startsWith('urban-');
  const h=stone?Math.floor(height*.45):Math.round(height*(floor?(urban?.615:.95):urban?.288:id==='certeca-compacto-parede'?.48:.98));
  const w=stone?Math.floor(width*.98):floor?h:Math.round(width*(urban?.592:.98));
  const cols=Math.max(1,Math.floor(w/h));
  const chips=[];
  const grain=detailMap ?? await relief(floor);
  const strength=stone?.05:urban?1.23:id.includes('bali')?1.08:.32;
  const gaia=id==='certeca-gaia-cinza';
  for(let i=0;i<cols;i++){
    const chip=await img.clone().extract({left:Math.round((width-w)/2+(w-h)*i/Math.max(1,cols-1)),top:Math.round((height-h)/2),width:h,height:h}).resize(dim,dim).removeAlpha().raw().toBuffer();
    const local=gaia?await sharp(chip,{raw:{width:dim,height:dim,channels:3}}).blur(2).raw().toBuffer():null;
    for(let y=0;y<dim;y++)for(let x=0;x<dim;x++){
      const k=(y*dim+x)*3;
      const detail=strength*(grain(x,y)+.45*grain(121+((x+y)>>1),285+((x-y)>>1)));
      for(let c=k;c<k+3;c++){
        const base=gaia ? .64*chip[c]+.36*local[c] : chip[c];
        chip[c]=Math.round(clamp(base+detail,0,255));
      }
    }
    const levels=[chip];
    for(let k=1;k<=5;k++)levels.push(await sharp(chip,{raw:{width:dim,height:dim,channels:3}}).resize(dim>>k,dim>>k).raw().toBuffer());
    chips.push(levels);
  }
  return {chips,polished:!!stone||item.description==='Brilhante',dim};
}
