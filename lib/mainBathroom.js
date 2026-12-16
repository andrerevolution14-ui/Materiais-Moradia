// The principal bathroom has its own camera and fixtures. Only the catalogue
// and the source materials are shared with the en suite.
import {screens,wetTiles,wallIds} from './materials.js';
import scope from '../data/scope.json' with {type:'json'};
import {vanityModels} from './wcSocial.js';
import {bathroomParts,basinModels} from './suiteBathroom.js';
import {doorPalette,doorBase} from './doorFinishes.js';

const points={
  'floor-wet':[3020,2126],
  'wall-tile':[2696,1667],
  'bath-furniture':[2500,2000],
  basin:[2510,1776],
  toilet:[2889,1880],
  'toilet-seat':[2889,1842],
  'shower-tray':[3275,1939],
  'shower-screen':[3260,1350],
  'shower-tap':[3030,1536],
  'interior-door':[5520,1410],
  'door-handle':[5690,2520],
};
export function mainBathPoint(part) {
  const pos=points[part];
  return pos && {yaw:(pos[0]-2880)*Math.PI/2880,pitch:(1440-pos[1])*Math.PI/2880};
}

export function mainBathGroups(room){
  return room.groups.map(g=>{
    const spec=bathroomParts[g.part];
    const anchor=mainBathPoint(g.part);
    const label=g.part==='door-handle' ? 'Puxador da porta' : spec?.label || g.label;
    return {key:g.part,rid:room.id,g,label,anchor,
      finish:anchor && {menuOnly:spec?.menuOnly,colors:spec?.colors}};
  });
}

// Fixed glass is mounted on the left, with the opening on the right.
// The mirror, door crossing the seam, and lever all follow the same choice.
const areas={
  'floor-wet':[0,1824,5760,1056],
  // The return above the open door crosses the equirectangular seam.
  'wall-tile':[0,176,5760,2476],
  'bath-furniture':[2150,1810,580,350],
  'basin-back':[2250,1696,352,97],
  basin:[2150,1680,580,240],
  toilet:[2740,1800,290,240],
  'toilet-seat':[2740,1800,290,156],
  'shower-tray':[2920,1800,900,260],
  'shower-clean':[2840,1060,422,728],
  'shower-tap':[2800,1060,492,770],
  'shower-screen':[2920,1010,900,1040],
  'door-left':[0,290,1250,2460],
  'door-right':[5150,195,610,2610],
  'door-mirror':[2080,1270,85,330],
  'handle-left':[0,2365,260,226],
  'handle-right':[5468,2450,292,150],
  'handle-mirror':[2095,1532,60,44],
};
export function mainBathRect(scene,part) {
  if(scene!=='wc_f2')throw new Error('Vista incompatível com a casa de banho principal.');
  const [left,top,width,height]=areas[part];
  return {left,top,width,height};
}
export function mainBathLayers(selected){
  const layers=[];
  const choice=part=>{
    const id=selected(part);
    const options=part==='basin'?Object.keys(basinModels):part==='bath-furniture'?Object.keys(vanityModels):part==='wall-tile'?wallIds:part==='floor-wet'?Object.keys(wetTiles):part==='shower-screen'?[...Object.keys(screens),...scope.options[part]]:part==='interior-door'?doorPalette:scope.roomOptions['wc-comum'][part] ?? scope.options[part];
    return options?.includes(id) ? id : null;
  };
  function add(part,product,color){
    if(product) layers.push({finish:'mainBath',scene:'wc_f2',part,product,...(color?{color}:{})});
  }
  const wall=choice('wall-tile'),bowl=choice('basin'),column=choice('shower-tap');
  const floor=choice('floor-wet'),tray=choice('shower-tray'),screen=choice('shower-screen');
  // With the level entry the floor continues behind the glass. An optional
  // raised tray covers only the shower area and never replaces the floor.
  add('floor-wet',floor);
  add('wall-tile',wall);
  if(column) add('shower-clean',wall?'ceiling':'original');
  add('shower-tap',column || (wall && 'original'));
  add('shower-tray',tray);
  add('shower-screen',screen || ((floor || wall || tray) && 'original'));
  add('toilet',choice('toilet'));
  add('toilet-seat',choice('toilet-seat'));
  add('bath-furniture',choice('bath-furniture'));
  if(bowl && !wall) add('basin-back','original');
  add('basin',bowl || (wall && 'original'));
  const leaf=choice('interior-door'),lever=choice('door-handle');
  for(const side of ['left','right','mirror']){
    if(leaf) add('door-'+side,doorBase(leaf),leaf);
    add('handle-'+side,lever);
  }
  return layers;
}
