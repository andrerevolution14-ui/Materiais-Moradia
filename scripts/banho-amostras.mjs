import sharp from 'sharp';
import {bathroomLayers,bathroomPatch,bathroomRect,screenPreview} from '../lib/suiteBathroom.js';
import {extraBowls,preview} from '../lib/materials.js';

// The option card is a crop of the actual rendered assembly. Reuse the
// existing light, wall restoration and tap order from the 360° compositor.
export async function basinCards(ids){
  const area={left:2950,top:1500,width:828,height:648};
  const source=await sharp('public/pano/hd/banho_suite.webp').extract(area).png().toBuffer();
  for(const id of ids){
    const layers=bathroomLayers(p=>p==='basin'?id:null,{basin:ids});
    const overlays=layers.map(({part,product})=>{
      const {left,top}=bathroomRect(part);
      return {input:'public'+bathroomPatch(part,product),left:left-area.left,top:top-area.top};
    });
    const combined=await sharp(source).composite(overlays).png().toBuffer();
    const card=sharp(combined).extract({left:109,top:58,width:621,height:540});
    if(extraBowls[id])await card.clone().webp({quality:95}).toFile('public'+preview(id));
    await card.resize(460,400).webp({quality:95}).toFile('public'+screenPreview(id));
  }
}
