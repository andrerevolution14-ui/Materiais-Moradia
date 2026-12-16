/* WC social. Coordenadas medidas sobre o panorama de 5760 × 2880.
   O móvel e a sanita têm volumes próprios, com recortes locais que
   acompanham a resolução usada pelo visualizador. */
import {extraCabinets} from './materials.js';
import {basinModels} from './suiteBathroom.js';
const W = 5760, H = W / 2;
// Reta da parede na projeção do pavimento (1600 px, 115°). A mesma função
// posiciona o remate do mármore e a primeira fiada na máscara do pavimento.
const focal = 800 / Math.tan(115*Math.PI/360);
export function wallY(x) {
  const yaw = (x/W-.5)*Math.PI*2;
  const dx = (799.5-696)*12 - (799.5-620)*5;
  const dz = -focal * (12*Math.sin(yaw) + 5*Math.cos(yaw));
  return H - H/Math.PI * Math.atan2(dx, dz);
}

// Desvio vertical medido no mármore original, em pixels HD. A fotografia
// tem um salto na costura 360°. Corrigir só o lado que acaba antes do chão.
const wallOffsets = [[0,20],[170,14],[400,8],[720,5],[900,0],[1250,0],
  [1600,5],[1970,7],[2270,13],[2350,11],[2399,0]];
export function alignWcWall(ctx, width, height) {
  const sx=width/W, sy=height/H, top=Math.floor(2470*sy);
  const area=ctx.getImageData(0,top,Math.ceil(2399*sx),Math.ceil(2840*sy)-top);
  const {data, width:stride}=area;
  let segment=1;
  for (let x=0;x<stride;x++) {
    const u=(x+.5)/sx;
    if (u>=2399) break;
    while (u>wallOffsets[segment][0]) segment++;
    const [a,p]=wallOffsets[segment-1], [b,q]=wallOffsets[segment];
    const shift=(p+(q-p)*(u-a)/(b-a))*sy;
    if (!shift) continue;
    const bottom=wallY(u)*sy-top;
    // Percorrer de baixo para cima mantém todas as amostras de origem intactas.
    for (let y=Math.ceil(bottom); y>bottom-52*sy; y--) {
      const t=Math.min(1,(y-bottom+52*sy)/(50*sy));
      const source=y-shift*t*t*(3-2*t);
      const row=Math.floor(source), fraction=source-row;
      const dst=4*(y*stride+x), src=4*(row*stride+x);
      for (let k=0;k<3;k++) {
        data[dst+k]=data[src+k]*(1-fraction)+data[src+4*stride+k]*fraction;
      }
    }
  }
  ctx.putImageData(area,0,top);
}
const basin = 'M3177 1894 C3176 1867 3205 1850 3240 1843 Q3290 1832 3330 1832 C3408 1830 3537 1858 3600 1887 Q3673 1920 3668 1956 C3664 1979 3643 2026 3620 2049 Q3583 2086 3540 2092 Q3498 2102 3460 2101 C3385 2097 3292 2064 3251 2030 Q3226 2011 3195 1950 Q3178 1913 3177 1894Z';
const drain = 'M3375 2002 C3377 1981 3427 1980 3431 2002 Q3432 2013 3422 2014 L3378 2006Z';
// Limite do móvel original, usado também no recorte das paredes.
const vanity = 'M3027 2021 Q3033 2016 3036 2011 C3210 2125 3418 2209 3620 2253 L3640 2256 L3641 2238 Q3748 2087 3791 1971 L3789 2234 Q3789 2252 3749 2319 Q3697 2413 3640 2491 L3620 2496 Q3428 2464 3230 2368 Q3130 2316 3027 2240Z';
// O chão e a louça partilham a mesma aresta, inclusive quando se muda a cor da peça.
const lid = 'M2567 2040 Q2562 2010 2603 2000 L2756 1982 L2769 1989 Q2796 1985 2820 2010 L2901 2100 Q2909 2109 2916 2118';
const wcRim = 'C2923 2127 2925 2134 2925 2144';
export const wcUnderside = wcRim +
  ' C2925 2182 2923 2197 2911 2214 C2909 2217 2910 2232 2907 2241' +
  ' C2903 2254 2889 2269 2872 2277 L2860 2288 Q2843 2302 2811 2324' +
  ' C2795 2335 2775 2340 2728 2341 C2672 2341 2656 2327 2640 2297 Q2614 2285 2594 2269';
const roll = 'C2629 2226 2619 2186 2612 2163 Q2604 2139 2583 2134';
const pan = lid + ' ' + wcUnderside + ' Q2621 2262 2625 2240 ' + roll + ' L2567 2131 Q2561 2077 2567 2040Z';
const seat = lid + ' ' + wcRim + ' C2925 2203 2822 2233 2717 2238 Q2662 2239 2626 2225 ' + roll + 'Z';
const tap = 'M3393 1827 L3393 1794 Q3393 1782 3402 1778 L3489 1735 A31.5 30.5 0 1 1 3501 1756 L3421 1797 L3420 1824 Q3420 1831 3413 1830Z M3641 1751 A33 31 0 1 1 3669 1782 L3669 1816 Q3665 1824 3661 1817 L3661 1780 Q3641 1770 3641 1751Z';
const lever = 'M3849 2018 Q3850 2015 3855 2013 L3883 2002 Q3881 1974 3906 1974 C3941 1972 3964 2056 3918 2046 L3972 2085 Q3982 2095 3965 2105 Q3956 2111 3947 2105 L3909 2078 Q3883 2082 3883 2059 L3852 2032Z';
export const ceilingOutline = 'M0 0 H5760 V172 Q5680 201 5600 270 Q5200 240 4800 332 C4360 349 4040 461 3850 694 C3566 781 3298 1006 3060 1320 Q2745 1303 2480 1300 C2458 925 2410 533 2348 399 Q2300 227 2200 185 C1940 58 1540 57 1080 54 Q363 58 0 172Z';
const reflection = 'M3134 1240 C3346 980 3606 785 3850 711 V1026 Q3616 1156 3377 1363 Q3257 1344 3134 1334Z';
const spots = 'M2996 928 a30 24 -25 1 0 60 0 a30 24 -25 1 0 -60 0Z M3862 379 a65 35 0 1 0 130 0 a65 35 0 1 0 -130 0Z M3461 1129 a15 9 -29 1 0 30 0 a15 9 -29 1 0 -30 0Z';
export const wcCeiling = {path:ceilingOutline+' '+reflection, exclude:spots};

// A luz refletida junto à porta ficou cortada na montagem do panorama. Sobre
// o estuque mate, difundir apenas essa mancha entre os dois focos. Os limites
// estão na projeção original, antes da correção de cor e do recorte do teto.
function diffuseBounce({data,width,height},sx,sy,top) {
  const left=Math.round(2820*sx), right=Math.round(3830*sx);
  for(let row=0;row<height;row++){
    const y=(top+row+.5)/sy;
    if(y<=100 || y>=780) continue;
    const fade=clamp((y-100)/135)*clamp((780-y)/195);
    const axis=3510+.56*(y-420);
    const falloff=Math.exp(-(((y-420)/235)**2));
    for(let col=left;col<right;col++){
      const x=(col+.5)/sx;
      const coverage=fade*clamp((x-2820)/330)*clamp((3830-x)/115);
      const blend=coverage*coverage*(3-2*coverage);
      const light=falloff*Math.exp(-(((x-axis)/350)**2));
      const ambient=154+21*light-20*clamp((y-370)/230)*clamp((x-3500)/300);
      const i=4*(row*width+col);
      data[i]+=blend*(ambient+19+11*light-data[i]);
      data[i+1]+=blend*(ambient-data[i+1]);
      data[i+2]+=blend*(ambient-19-14*light-data[i+2]);
    }
  }
}

// Usar a luminância da fotografia como mapa de luz do estuque. A curva
// comprime apenas os realces. A luz direta conserva o tom quente dos LED.
export function shadeCeiling(block,sx,sy,top) {
  diffuseBounce(block,sx,sy,top);
  const pixels=block.data;
  for (let i=0;i<pixels.length;i+=4) {
    const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
    const l=.25*r+.65*g+.10*b;
    const highlight=Math.max(0,l-160);
    // O branco difuso sobe de 160 para 210. A emissão dos focos fica em 255.
    const value=highlight ? 210+1.25*highlight/(1+highlight*(1.25/45-1/95)) : 10+1.25*l;
    const warm=.21+.42*clamp((r-b-55)/48);
    pixels[i]=value+warm*(r-l);
    pixels[i+1]=value+warm*(g-l);
    pixels[i+2]=value+warm*(b-l);
  }
}

// Lê só a faixa superior, por blocos, para limitar o uso de memória no iPad.
// A sombra de contacto segue os limites do teto, sem contornar os focos.
export function drawWhiteCeiling(ctx,w,h) {
  const sx=w/W, sy=h/H, bottom=Math.ceil(1370*sy);
  const strip=document.createElement('canvas');
  strip.width=w;
  strip.height=Math.min(192,bottom);
  const t=strip.getContext('2d');
  ctx.save();
  ctx.scale(sx,sy);
  ctx.clip(new Path2D(wcCeiling.path+' '+spots),'evenodd');
  ctx.save();
  ctx.resetTransform();
  for(let y=0;y<bottom;y+=strip.height){
    const rows=Math.min(strip.height,bottom-y);
    const block=ctx.getImageData(0,y,w,rows);
    shadeCeiling(block,sx,sy,y);
    t.putImageData(block,0,0);
    ctx.drawImage(strip,0,0,w,rows,0,y,w,rows);
  }
  strip.width=strip.height=1;
  ctx.restore();
  // Evitar uma sombra falsa na costura dos 360° e no zénite.
  const bounds = new Path2D('M-100 -100 H5860 V1460 H-100Z '+wcCeiling.path);
  bounds.rect(-100,-100,W+200,100);
  bounds.rect(-100,0,100,172);
  bounds.rect(W,0,100,172);
  ctx.fillStyle='#594230';
  ctx.shadowColor='rgba(58,38,19,.38)';
  ctx.shadowBlur=22*sx;
  ctx.fill(bounds,'evenodd');
  ctx.restore();
}

const baseWhite = [245,245,246];
const black = [40,39,39];
export const wcParts = {
  'bath-furniture': {label:'Móvel', point:[3310,2310], rect:[3008,1900,800,610], path:vanity,
    colors:{...Object.fromEntries(Object.entries(extraCabinets).map(([id,m])=>[id,m.swatch])), 'movel-key-branco':[238,238,238], 'movel-play-carvalho':[172,142,113], 'movel-avoreli-verde':[157,169,157]}},
  basin: {label:'Lavatório', point:[3460,1940], rect:[3168,1820,515,295], path:basin, exclude:drain,
    colors:{...Object.fromEntries(Object.entries(basinModels).map(([id,m])=>[id,m.swatch])),
      'lavatorio-sanitana':baseWhite, 'v5-89049184':black, 'v5-89049188':[191,168,139]}},
  'basin-tap': {label:'Torneira', point:[3520,1734], rect:[3380,1688,345,155], path:tap,
    colors:{'torneira-hao':[198,201,204], 'torneira-hao-preta':[30,29,28], 'torneira-bauedge-cromada':[209,212,214]}},
  toilet: {label:'Sanita', point:[2755,2130], rect:[2550,1970,390,382], path:pan,
    colors:{'wc-91427289':[35,34,32], 'wc-91427286':baseWhite, 'wc-91427291':[243,243,243]}},
  'toilet-seat': {label:'Tampo', point:[2755,2130], rect:[2550,1970,390,302], path:seat, menuOnly:true,
    colors:{'tampo-nexo':baseWhite, 'wc-82282378':[34,33,33], 'wc-82264231':[245,244,242]}},
  'door-handle': {label:'Puxador', point:[3908,2046], rect:[3836,1960,154,165], path:lever,
    colors:{'puxador-sara-preto':[26,25,24], 'puxador-sara-inox':[182,183,181], 'v5-handle-arosa-gold':[205,163,90]}},
};

// O centro calculado sobre uma parede de 360° ficava atrás da câmara.
const anchors = {'wall-tile':[2875,1740], 'floor-wet':[2985,2480], 'interior-door':[4160,1900]};
export function wcAnchor(part) {
  const pos = wcParts[part]?.point || anchors[part];
  if (!pos) return null;
  return {yaw:(pos[0]/W-.5)*Math.PI*2, pitch:(.5-pos[1]/H)*Math.PI};
}
export function wcLayers(selected) {
  const layers = [];
  for (const [part, spec] of Object.entries(wcParts)) {
    const product = selected(part);
    if (Object.hasOwn(spec.colors,product)) layers.push({finish:part,product});
  }
  return layers;
}

// The low deck exposes the tiled wall behind the original raised bowl.
// The wall-mounted spout is kept independent of both surfaces.
export const wcBasinRect={left:3000,top:1810,width:810,height:470};
export const wcBasinPatch=id=>'/pano/ia/wc_social/lavatorio/'+id+'.webp';
export function wcBasinPatches(layers){
  const id=layers.find(l=>l.finish==='basin')?.product;
  if(!Object.hasOwn(basinModels,id))return [];
  const prefix='/pano/ia/wc_social/wall-tile--';
  const wall=layers.find(l=>l.variant?.startsWith(prefix))?.variant;
  return [wcBasinPatch(wall ? wall.slice(prefix.length,-5) : 'original'),wcBasinPatch(id)];
}

export const vanityModels = {
  ...extraCabinets,
  'movel-key-branco': {name:'Key', layout:'2 portas'},
  'movel-play-carvalho': {name:'Play', layout:'3 gavetas'},
  'movel-avoreli-verde': {name:'Avoreli', layout:'2 gavetas'},
};
export const vanityPreview = id => '/catalog/previews/wc-social-'+id+'-suspenso.webp';
export const vanityRect = {left:2980, top:1880, width:860, height:710};
export function vanityPatch(layers) {
  const id = layers.find(layer => layer.finish === 'bath-furniture')?.product;
  return Object.hasOwn(vanityModels,id) ? '/pano/ia/wc_social/movel/'+id+'.webp' : null;
}

// A sanita pode ser mais curta ou estreita do que a original. Primeiro repor
// a zona que fica à vista com os materiais em uso, depois desenhar a peça.
export const toiletRect = {left:2500,top:1930,width:484,height:486};
export function toiletPatches(layers) {
  const choice=part=>layers.find(layer=>layer.finish===part)?.product;
  const model=choice('toilet'), seat=choice('toilet-seat');
  if (!Object.hasOwn(wcParts.toilet.colors,model)) return [];
  const tile=(part,fallback)=>{
    const prefix='/pano/ia/wc_social/'+part+'--';
    const path=layers.find(l=>l.variant?.startsWith(prefix))?.variant;
    return part+'-'+(path ? path.slice(prefix.length,-5) : fallback);
  };
  const variant=Object.hasOwn(wcParts['toilet-seat'].colors,seat) ? model+'-'+seat : model;
  return [tile('wall-tile','original'),tile('floor-wet','urban-bege-60'),variant]
    .map(name=>'/pano/ia/wc_social/sanita/'+name+'.webp');
}

// A luz quente incide mais no topo e no rebordo. Preservar brilhos de louça e
// oclusão sob o tampo em vez de sobrepor uma cor uniforme sobre o panorama.
const clamp = x => Math.max(0, Math.min(1,x));
export function shadeFinish(pixels,part,product) {
  const rgb = wcParts[part].colors[product];
  const metal = part==='basin-tap'||part==='door-handle';
  const dark = rgb[0]<60;
  for (let i=0;i<pixels.length;i+=4) {
    const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
    const l=.25*r+.65*g+.10*b;
    let value, specular=0, warmth=0;
    if (metal) {
      // Reflexos da luz do espelho sobre o metal escovado.
      value=dark ? .29+l/38 : .18+1.00*(1-Math.exp(-l/31));
      specular=clamp((l-38)/68)*(dark?57:55);
      warmth=.11;
    } else {
      const t=l/(part==='basin'?244:231);
      value=dark ? .21+.75*t*t : t;
      specular=dark ? 19*(clamp((l-201)/53)**2) : 0;
      warmth=dark ? .11 : .64;
    }
    for(let k=0;k<3;k++){
      const channel=pixels[i+k];
      const c=value*rgb[k]+specular+warmth*(channel-l);
      pixels[i+k]=c;
    }
  }
}

// Regiões locais, sem uma nova textura 5760 × 2880 por opção. A mesma rotina
// é usada na pré-visualização e em HD, incluindo no Safari sem Canvas.filter.
export function drawFinish(g,base,layer,w,h) {
  const {finish:part, product}=layer;
  const {rect:[x,y,rw,rh],path,exclude}=wcParts[part];
  const sx=w/W,sy=h/H,left=Math.floor(x*sx),up=Math.floor(y*sy);
  const c=document.createElement('canvas');
  c.width=Math.ceil((x+rw)*sx)-left;
  c.height=Math.ceil((y+rh)*sy)-up;
  const t=c.getContext('2d',{willReadFrequently:true});
  t.drawImage(base, -left,-up,w,h);
  const image=t.getImageData(0,0,c.width,c.height);
  shadeFinish(image.data,part,product);
  t.putImageData(image,0,0);
  t.setTransform(sx,0,0,sy,-left,-up);
  t.globalCompositeOperation='destination-in';
  t.fill(new Path2D(path));
  if(exclude){
    t.globalCompositeOperation='destination-out';
    t.fill(new Path2D(exclude));
  }
  g.drawImage(c,left,up);
  c.width=c.height=1;
}
