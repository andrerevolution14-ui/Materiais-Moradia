// Build the current wall finishes and previous selections from a single registered lighting reference.
// Run from the project root: node scripts/kitchen-grout.mjs
import {readFileSync, writeFileSync} from 'node:fs';
import sharp from 'sharp';
import {projectNiche, cleanTapMask, saveLayer} from './kitchen-tile-reveal.mjs';

const manifest = 'data/ia-variants.json';
const content = readFileSync(manifest, 'utf8');
const kitchen = JSON.parse(content).cozinha;
const original = JSON.stringify(kitchen,null,1).replaceAll('\n','\n ');
const wall = kitchen['wall-tile'];
const width = 2112, height = 744;
const source = await sharp('scripts/variants/cozinha-ceramica/referencia.png')
  .removeAlpha().raw().toBuffer();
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
};
const joints=[289,610,1001,1462,1942];
function reflection(x,y) {
  // Diffuse daylight from the glazed doors reflected in the gloss finish.
  const u=x-.043*y, v=y+.075*x;
  const band=(a,b)=>smooth((u-a)/12)*smooth((b-u)/14);
  return (band(1055,1158)+.94*band(1175,1319)+.32*band(1737,1817))*
    smooth((v-268)/25)*smooth((564-v)/22)+.42*gaussian((u-1250)/310)*gaussian((v-318)/167);
}

async function render(id) {
  const {cells=1,mean,contrast,tint,gloss,single,reflect=.43}=finishes[id];
  const sourcePath=single
    ? 'public/catalog/media/'+single
    : 'public/textures/'+id+'.jpg';
  const {data:atlas,info}=await sharp(sourcePath).extractChannel(1).raw().toBuffer({resolveWithObject:true});
  // Each supplier sample is a single tile. Use distinct square areas per
  // face, preserving the proportions of the veins and a margin at the edge.
  const span=info.height-60;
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
    const top=x<289 ? 138+(x-117)*36/172 : x>1942 ? 154-(x-1942)*.84 :
      154+20*((1942-x)/1653)**1.65;
    const rear=x>=289 && x<=1942;
    const grout=Math.min(...joints.slice(1,-1).map(j=>Math.abs(x-j)));
    for(let y=Math.floor(top)-2;y<=682;y++) {
      const p=index(x,y), i=p*3;
      let object=objects[p]/255;
      if (x>=171 && x<=444 && y>=295 && y<=471) {
        const [r,g,b]=[source[i],source[i+1],source[i+2]];
        object=Math.max(object,smooth((g-r*.87+4)/12)*smooth((g-b-12)/17),smooth((g-b-.31*r-7)/14),smooth((77-g)/25));
      }
      const d=y-top, exposure=smooth((d+1)/4)*(1-object);
      const ty=single
        ? 20+(column%2 ? span-Math.floor(clamp(d/452)*span) : Math.floor(clamp(d/452)*span))
        : (column+1)*cell/2+6+Math.floor(clamp(d/445)*(cell/2-13));
      const texture=(atlas[ty*info.width+tx]-mean)*contrast;
      const seam=rear ? -12*gaussian(grout/1.05)+5*gaussian((grout-1.6)/.73) : 0;
      const spec=gloss && rear ? reflection(x,y) : 0;
      const tone=(1-(single ? .80 : .64)*Math.exp(-Math.max(0,d)/49))*exposure;
      const green=surface(x,y,1);
      const shade=clamp(green/177,1);
      for(let c=0;c<3;c++){
        const s=surface(x,y,c);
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
wall.images={};
for (const id of ids) {
  const image=await render(id);
  const {rgb,mask}=projectNiche(image);
  const name='wall-tile--'+id+'-fiada-v1';
  await saveLayer(rgb,id===ids[0] ? mask : null,wall.mask,name);
  wall.images[id]='/pano/ia/cozinha/'+name+'.webp';
  await sharp(image,{raw:{width,height,channels:3}})
    .extract({left:905,top:170,width:414,height:263})
    .resize(360).webp({quality:95}).toFile('public/catalog/previews/'+name+'.webp');
}
kitchen['kitchen-tap--orig'].mask=await cleanTapMask();
if (!content.includes(original)) throw new Error('Check kitchen manifest indentation');
writeFileSync(manifest,content.replace(original,JSON.stringify(kitchen,null,1).replaceAll('\n','\n ')));
