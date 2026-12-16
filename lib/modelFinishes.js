import {extraCabinets,wetTiles,preview,marbleWalls,bathroomWallSize} from './materials.js';
import {basinModels,screenModels} from './suiteBathroom.js';
import {bathHandles} from './suiteDoors.js';

const drySizes={
  'floor-okera':[194,194],'floor-newcastle':[384,230.4],'junia-nat340':[192,192],
  'vinil-areia':[375.3,226.8],'vinil-cacau':[375.3,226.8],'vinil-fume':[375.3,226.8],
};
export function modelFinish(part,id,hex){
  if(!id||id.startsWith('original-'))return null;
  const tile=wetTiles[id];
  if(part==='floor-wet' && tile)return {url:preview(id),size:[tile.w*100,tile.h*100],polished:!!tile.source,joint:true};
  if(part==='floor-dry' && drySizes[id])return {url:'/textures/'+id+'.jpg',size:drySizes[id]};
  if(marbleWalls[id])return {url:preview(id),size:[120,120],polished:true,joint:true};
  if(part==='wall-tile' && id.startsWith('ceramica-')){
    const slab=id.endsWith('-ouro');
    return {url:'/catalog/previews/wall-tile--'+id+(slab?'-placa':'-fiada')+'-v1.webp',size:slab?[240,120]:[120,120]};
  }
  if(part==='wall-tile' && /^(urban-bege-30|certeca-)/.test(id))return {url:'/catalog/previews/wc-social-'+id+'.webp',size:[bathroomWallSize*100,bathroomWallSize*100],joint:true};
  if(part==='bath-furniture'&&extraCabinets[id]){
    const swatch=extraCabinets[id].swatch.map(v=>v.toString(16).padStart(2,'0')).join('');
    return {hex:'#'+swatch,facade:preview(id),niche:id==='movel-nicho'};
  }
  if(part==='worktop')return {url:'/catalog/previews/worktop--'+id+'.webp',size:[168,96],polished:id.includes('silestone')};
  if(part==='shower-screen'&&screenModels[id])return {glass:screenModels[id].style};
  if(part==='basin'&&basinModels[id]){
    const model=basinModels[id];
    return {shape:model.inset||model.shape||'vessel',raised:!model.inset,diameter:model.diameter??48,hex:'#'+model.swatch.map(v=>v.toString(16).padStart(2,'0')).join('')};
  }
  const rgb=bathHandles[id]?.swatch;
  if(rgb)hex='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
  return hex?{hex}:null;
}

// A few named meshes in the architectural export share a tag with an
// adjacent finish. Never recolour metalwork, accessories or the sideboard.
export function meshPart(tag,name){
  if(tag?.room==='suite'&&/WC_ombreira/.test(name))return 'wc-suite/interior-door';
  if(tag?.room==='wc-suite'&&/frente_de_gaveta/.test(name))return 'wc-suite/bath-furniture';
  if(tag?.room==='wc-servico'&&/frente_móvel/.test(name))return 'wc-servico/bath-furniture';
  if(!tag?.part)return null;
  const {room,part}=tag;
  if(room==='cozinha'&&part==='wardrobe')return 'cozinha/cabinet-front';
  if(room==='cozinha'&&part==='worktop'&&/frasco|tampa_bancada/.test(name))return null;
  if(room==='wc-comum'&&part==='shower-tray')return room+'/floor-wet';
  if(part==='interior-door' && /aparador|tacos|dobradiça|roseta|haste|espelho/.test(name))return null;
  if(part==='wall-tile' && /frasco/.test(name))return null;
  if(part==='basin' && /parede/.test(name))return room+'/wall-tile';
  if(part==='shower-screen'&&!/vidro_único|fixo_vidro/.test(name))return null;
  if(part==='floor-dry'&&/soleira/.test(name))return null;
  if(room==='cozinha'&&part==='floor-wet')return 'sala/floor-dry';
  if(part==='toilet-seat')return room+'/toilet';
  return room+'/'+part;
}
