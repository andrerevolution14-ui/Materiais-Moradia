// Build the current wall finishes and previous selections from a single registered lighting reference.
// Run from the project root: node scripts/kitchen-grout.mjs
import {readFileSync, writeFileSync} from 'node:fs';
import sharp from 'sharp';
import {crop, projectNiche, tileTop, cleanTapMask, saveLayer} from './kitchen-tile-reveal.mjs';

const manifest = 'data/ia-variants.json';
const content = readFileSync(manifest, 'utf8');
const kitchen = JSON.parse(content).cozinha;
const original = JSON.stringify(kitchen,null,1).replaceAll('\n','\n ');
const wall = kitchen['wall-tile'];
const width = 2112, height = 744;
const source = await sharp('scripts/variants/cozinha-ceramica/referencia.png')
  .removeAlpha().raw().toBuffer();
const panorama = await sharp('public/pano/hd/cozinha-natural-v5-modulos.webp')
  .extract(crop).removeAlpha().raw().toBuffer();
if (source.length !== width*height*3) throw new Error('Unexpected kitchen reference dimensions');

const clamp = (x, max=1) => Math.min(max, Math.max(0, x));
const smooth = x => { const t=clamp(x); return t*t*(3-2*t); };
const mix = (a,b,t) => a+(b-a)*t;
const byte = x => Math.round(clamp(x,255));
const index = (x,y) => y*width+x;
const gaussian = x => Math.exp(-x*x);

// Leave the same foreground and the same contact shadows in every finish.
// The leaves use a colour matte so even the narrow gaps receive the ceramic.
const silhouettes = `<svg width="2112" height="744" xmlns="http://www.w3.org/2000/svg">
<g fill="white">
 <path d="M239 444Q239 433 293 434Q348 434 348 443V505Q348 545 317 545H268Q239 544 239 501Z"/>
 <path d="M513 449Q513 443 542 443V429C542 412 528 411 528 388C528 351 567 352 567 388C567 411 553 412 553 429V443Q587 443 587 449L586 537Q586 552 551 552Q514 552 514 536Z"/>
 <path fill-rule="evenodd" d="M672 527L682 372Q683 356 700 358L736 359Q753 360 751 341L747 300Q745 287 757 289H794Q807 289 805 302L798 345Q796 360 811 360L850 362Q866 362 865 378L856 541Q855 557 839 555L688 543Q672 542 672 527ZM764 311a6 7 0 1 0 12 0a6 7 0 1 0-12 0"/>
 <path d="M1703 418Q1737 409 1771 418V433L1754 437V456C1754 466 1773 466 1773 483L1776 610Q1776 621 1740 621Q1702 621 1701 609L1702 486C1702 468 1721 466 1721 457V437L1703 433Z"/>
 <path d="M1818 378H1849L1847 397Q1861 397 1852 405V434C1852 446 1876 443 1876 474L1877 601Q1877 622 1835 623Q1790 623 1790 604L1791 472C1791 443 1816 445 1816 434V405Q1807 397 1820 397Z"/>
</g></svg>`;
const objects = await sharp(Buffer.from(silhouettes)).blur(.85).extractChannel(3).raw().toBuffer();
// Keep the same leaf cutout for the surface pigment and the light on the return.
for (let y=295;y<=471;y++) for (let x=171;x<=444;x++) {
  const p=index(x,y),i=p*3;
  const [r,g,b]=[source[i],source[i+1],source[i+2]];
  const leaf=Math.max(smooth((g-r*.87+4)/12)*smooth((g-b-12)/17),smooth((g-b-.31*r-7)/14),smooth((77-g)/25));
  objects[p]=Math.max(objects[p],byte(255*leaf));
}

// The mixer is a separate selectable layer. Continue the same stone and
// vertical joint behind its spout, sampling unobstructed parts of this face.
function surface(x,y,c) {
  const at=(i,j)=>source[3*index(i,j)+c];
  let v=at(x,y);
  if (x<1310 || x>1655 || y<270) return v;
  const arm=smooth((y-272)/20)*smooth((410-y)/20)*smooth((x-1310)/28)*smooth((1655-x)/38);
  const post=smooth((y-358)/30)*smooth((x-1530)/29)*smooth((1643-x)/31);
  // Copy the joint from below the spout and preserve its highlight.
  const seam=smooth((9-Math.abs(x-1462))/5);
  const donor=mix(at(x-308,Math.min(y,539))-3,at(x,435+(y%72)),seam);
  v=mix(v,donor,arm);
  return mix(v,at(x-306,Math.min(y,542))-6,post);
}

const finishes = {
  'urban-bege-30': {cells:4, mean:214, contrast:.67, tint:[-1,2,6]},
  'certeca-onix-verde': {mean:120, contrast:.94, tint:[-82,-50,-32], gloss:true, reflect:.105, single:'certeca-onix-verde-55ON40.jpg'},
  'certeca-bali-grafite': {mean:163, contrast:.78, tint:[-77,-47,-9], single:'certeca-bali-grafite-50BI24.jpg'}, // saved sessions
  'urban-branco-30': {cells:4, mean:247, contrast:1.04, tint:[10,29,53]}, // saved sessions
  'certeca-compacto-parede': {cells:5, mean:242, contrast:.54, tint:[13,35,58], gloss:true},
  'certeca-bali-azul': {mean:133, contrast:.85, pigment:[124,141,162], single:'certeca-bali-azul-50BI30.jpg'},
  // Concept glazes use mineral relief from the existing ungrooved samples.
  // Pigments are daylight RGB. Keep the warm LED falloff and object shadows.
  'ceramica-salvia': {mean:163, contrast:.57, pigment:[145,168,139], single:'certeca-bali-grafite-50BI24.jpg'},
  'ceramica-petroleo': {mean:120, contrast:.67, pigment:[35,95,108], gloss:true, reflect:.23, single:'certeca-onix-verde-55ON40.jpg'},
  'ceramica-rosa': {mean:163, contrast:.43, pigment:[221,165,161], single:'certeca-bali-grafite-50BI24.jpg'}, // saved sessions
  'ceramica-terracota': {mean:133, contrast:.84, pigment:[182,90,61], single:'certeca-bali-azul-50BI30.jpg'}, // saved sessions
  'ceramica-branco-ouro': {slab:'light'},
  'ceramica-negro-ouro': {slab:'dark'},
  'ceramica-carvao': {mean:163, contrast:.6, pigment:[58,59,63], single:'certeca-bali-grafite-50BI24.jpg'},
};
const joints=[289,1001,1942];
const backJoints=joints.slice(1,-1);
function reflection(x,y) {
  // Diffuse daylight from the glazed doors reflected in the gloss finish.
  const u=x-.043*y, v=y+.075*x;
  const band=(a,b)=>smooth((u-a)/12)*smooth((b-u)/14);
  return (band(1055,1158)+.94*band(1175,1319)+.32*band(1737,1817))*
    smooth((v-268)/25)*smooth((564-v)/22)+.42*gaussian((u-1250)/310)*gaussian((v-318)/167);
}

// A slab spans the full recess. Remove the three baked grout shadows
// from the light map and retain the actual returns and contact shadows.
function slabLight(x,y) {
  for(const seam of [610,1001,1462]) {
    if(Math.abs(x-seam)<7) return mix(surface(seam-7,y,1),surface(seam+7,y,1),(x-seam+7)/14);
  }
  return surface(x,y,1);
}

async function slabMaterial(kind) {
  if(kind==='dark') {
    // Sample the original black/gold stone in panorama coordinates. The
    // clear centre of the wall supplies stone behind the old accessories.
    const at=(x,y,c)=>panorama[3*(Math.round(y)*crop.width+Math.round(x))+c];
    return (x,d,light,spec)=>{
      const u=(x-289)/1653;
      const X=141+820*u;
      const Y=Math.min(290,85-7*u+(.44+.036*u)*d);
      const hidden=Math.max(
        smooth((155-X)/14),smooth((X-938)/15),
        smooth((Y-100)/39)*smooth((451-X)/20),
        smooth((Y-155)/25)*smooth((X-819)/24)
      );
      const cleanX= X<460 ? 473+(X-55)*.74 : 681+(X-819)*.75;
      const cleanY= 84+Math.min(170,(x<289 || x>1942 ? .31 : .397)*d);
      const shadow=clamp(light/182,1.04);
      return [0,1,2].map(c=>{
        // Interpolate across the narrow joint in the original photograph.
        const base=Math.abs(X-265)<3 ? mix(at(262,Y,c),at(268,Y,c),(X-262)/6) : at(X,Y,c);
        const stone=mix(base,at(cleanX,cleanY,c),hidden);
        const glow=[96,59,32][c]*Math.exp(-d/14);
        return (stone+glow+spec*4)*shadow;
      });
    };
  }
  // Use one field from the kitchen's Calacatta slab, without the white
  // catalogue margins. Follow the mineral grain for the gold pigment.
  const slab=JSON.parse(readFileSync('data/products.json')).find(p=>p.id==='kitchen-silestone-calacatta');
  const marble=await sharp(slab.image.replace('assets/','public/catalog/'))
    .extract({left:22,top:735,width:2156,height:578}).resize(1884,560,{fit:'fill'}).removeAlpha().raw().toBuffer();
  return (x,d,light,spec)=>{
    const i=3*(Math.min(559,Math.round(d))*1884+x-117);
    const g=marble[i+1], b=marble[i+2];
    const depth=clamp((238-g)/29);
    const gold=clamp(.89*depth+clamp((g-b)/19)*smooth(depth*3));
    const sun=Math.exp(-d/48);
    const ambient=clamp((light-49*sun)/182,1.06);
    return [231,221,207].map((tone,c)=>{
      const vein=[20,64,127][c]*gold+depth*39;
      const diffuse=(tone-vein)*ambient+sun*[40,27,9][c];
      return mix(diffuse,255,spec*.35);
    });
  };
}

async function render(id) {
  const {cells=1,mean,contrast,tint,pigment,gloss,single,reflect=.43}=finishes[id];
  const slab=finishes[id].slab && await slabMaterial(finishes[id].slab);
  const sourcePath=single
    ? 'public/catalog/media/'+single
    : 'public/textures/'+id+'.jpg';
  const {data:atlas,info}=slab ? {} : await sharp(sourcePath).extractChannel(1).raw().toBuffer({resolveWithObject:true});
  // Each supplier sample is a single tile. Use distinct square areas per
  // face, preserving the proportions of the veins and a margin at the edge.
  const span=single ? info.height-60 : 0;
  const cell=1400/cells, tile=Buffer.from(source);
  for (let x=117;x<2000;x++) {
    // One uninterrupted face per column. Take the texture strictly inside
    // an atlas cell so its baked grout never creates extra rows or columns.
    const column=joints.filter(j=>x>=j).length;
    const a=joints[column-1]??117, b=joints[column]??2000;
    const u=(x-a)/Math.max(b-a,180);
    const tx=single
      ? (column*301%(info.width-span-28)) + Math.floor((column%3 ? u : 1-u)*(span+2))
      : column%cells*cell+7+Math.floor(u*(cell-14));
    const top=tileTop(x);
    const rear=x>=289 && x<=1942;
    const grout=Math.min(...backJoints.map(j=>Math.abs(x-j)));
    for(let y=Math.floor(top)-2;y<=682;y++) {
      const p=index(x,y), i=p*3;
      const object=objects[p]/255;
      const d=y-top, exposure=smooth((d+1)/4)*(1-object);
      if(slab) {
        if(exposure>0) {
          const color=slab(x,Math.max(d,0),slabLight(x,y),rear ? reflection(x,y) : 0);
          for(let c=0;c<3;c++)tile[i+c]=byte(mix(source[i+c],color[c],exposure));
        }
        continue;
      }
      const ty=single
        ? 20+(column%2 ? span-Math.floor(clamp(d/452)*span) : Math.floor(clamp(d/452)*span))
        : (column+1)*cell/2+6+Math.floor(clamp(d/445)*(cell/2-13));
      const texture=(atlas[ty*info.width+tx]-mean)*contrast;
      const seam=rear ? -21*gaussian(grout/1.05)+6*gaussian((grout-1.6)/.73) : 0;
      const spec=gloss && rear ? reflection(x,y) : 0;
      const tone=(1-(single ? .80 : .64)*Math.exp(-Math.max(0,d)/49))*exposure;
      const green=slabLight(x,y);
      const shade=clamp(green/177,1);
      const led=Math.exp(-Math.max(0,d)/38);
      for(let c=0;c<3;c++){
        const s=surface(x,y,c)+green-surface(x,y,1);
        if(pigment) {
          const light=green/181;
          const diffuse=pigment[c]*[1.055,1,.936][c]*light;
          const sheen=led*[96,64,32][c]+reflect*spec*(253-diffuse);
          const lit=diffuse+(sheen+texture+seam)*shade;
          tile[i+c]=byte(mix(s,lit,exposure));
          continue;
        }
        const base=s+tint[c]*tone*shade;
        const relief=texture+seam+(gloss ? .16*(green-s) : 0);
        const lit=base+relief*exposure*shade;
        tile[i+c]=byte(mix(lit, [255,254,249][c],reflect*spec*tone*shade));
      }
    }
  }
  return tile;
}

wall.mask='ia--wall-tile-fiada-v1';
delete wall.masks;
const ids=Object.keys(finishes);
const slabsOnly=process.argv.includes('--slabs');
wall.images={};
for (const id of ids) {
  const name='wall-tile--'+id+(finishes[id].slab ? '-placa-v1' : '-fiada-v1');
  wall.images[id]='/pano/ia/cozinha/'+name+'.webp';
  if(slabsOnly && !finishes[id].slab)continue;
  const image=await render(id);
  const {rgb,mask}=projectNiche(image,panorama,objects);
  await saveLayer(rgb,id===ids[0] ? mask : null,wall.mask,name);
  const sample=finishes[id].slab ? {left:1068,top:180,width:618,height:254} : {left:905,top:170,width:414,height:263};
  await sharp(image,{raw:{width,height,channels:3}})
    .extract(sample)
    .resize(360).webp({quality:95}).toFile('public/catalog/previews/'+name+'.webp');
}
if(!slabsOnly) kitchen['kitchen-tap--orig'].mask=await cleanTapMask();
if (!content.includes(original)) throw new Error('Check kitchen manifest indentation');
writeFileSync(manifest,content.replace(original,JSON.stringify(kitchen,null,1).replaceAll('\n','\n ')));
