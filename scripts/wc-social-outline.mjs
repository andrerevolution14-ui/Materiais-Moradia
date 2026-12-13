// Silhueta do pavimento no sistema equiretangular original, em coordenadas HD.
// Executar com node scripts/wc-social-outline.mjs depois de gerar as texturas.
import sharp from 'sharp';
import {wcUnderside,wallY} from '../lib/wcSocial.js';

const width = 5760, height = width / 2;
const start = 2048;

// A junta longitudinal passa por (696,620) e (771,800) na projeção do chão.
// A interseção exata do raio com essa reta evita um triângulo na união 0°/360°.
function wallSegment(from, to) {
  const vertices = [];
  for (let x=from; x>to; x-=4) vertices.push(x,wallY(x).toFixed(3));
  vertices.push(to,wallY(to).toFixed(3));
  return 'L'+vertices.join(' ');
}

// Rebordo do rolo, da parede lateral e da parede de fundo.
const roll = 'C2577 2277 2534 2278 2509 2266 Q2490 2259 2484 2245 L2479 2245';
const side = 'C2469 2263 2466 2289 2460 2316 Q2451 2374 2426 2459 Q2412 2502 2399 2529';
const back = 'L3027 2091 Q2972 2104 2916 2118';
// Parte inferior do móvel e cerâmica visível até à porta aberta.
const vanity = 'L3852 2340 L3748 2325 Q3700 2411 3640 2491 L3620 2496' +
  ' C3464 2468 3330 2427 3198 2352 Q3109 2303 3027 2240';
// Um único caminho fechado, com as duas extremidades à mesma altura.
const contour = [
  'M5760 '+height, wallSegment(5760,5630),
  'L5608 2691 L5510 2687 L5455 2685 L5433 2685 L5410 2689',
  'Q5312 2701 5160 2708 Q5045 2715 4900 2714',
  'C4825 2715 4715 2714 4600 2705 C4474 2696 4330 2679 4200 2646',
  'C4120 2624 4048 2603 3950 2550 Q3885 2514 3852 2485',
  vanity, back, wcUnderside, roll, side, wallSegment(2399,0), 'V2880 Z'
].join(' ');
// Superamostragem apenas na faixa que contém a silhueta.
const scale = 3, h = height-start;
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+(width*scale)+'" height="'+(h*scale)+'" viewBox="0 '+start+' '+width+' '+h+'"><path fill="white" d="'+contour+'"/></svg>';
const raw = await sharp(Buffer.from(svg)).extractChannel('alpha').raw().toBuffer();
await sharp(raw,{raw:{width:width*scale,height:h*scale,channels:1}})
  .resize(width,h,{kernel:'cubic'}).extend({top:start,bottom:0,left:0,right:0,background:'#000'})
  .toColourspace('b-w').png().toFile('public/pano/masks/wc_social/ia--floor-wet.png');
