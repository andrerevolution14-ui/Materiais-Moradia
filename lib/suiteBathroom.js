import {extraBowls,screens} from './materials.js';
// The old grid is part of the original photo. The selected clear panel
// needs a continuous wall behind it, then the tray, fittings and glass.
export const screenModels={
  ...screens,
  // Legacy render IDs remain readable for local source regeneration.
  'wc-94150926':{name:'Aqua',finish:'Cromado',height:195,swatch:[173,179,184]},
  'wc-89849399':{name:'Lis',finish:'Dourado',height:200,swatch:[197,151,77]},
};
export const showerModels={
  'duche-essential':{name:'Essential',control:'Monocomando',height:'73–110 cm',swatch:[185,186,184]},
  'wc-97142910':{name:'Envol II',control:'Monocomando',height:'95–115 cm',swatch:[192,151,87]},
  'wc-91795226':{name:'Icone',control:'Termostática',height:'85–123 cm',swatch:[41,39,37]},
};
export const basinModels={
  ...extraBowls,
  'lavatorio-sanitana':{name:'Urban Red',diameter:45,swatch:[245,245,245]},
  'v5-89049184':{name:'Studio',diameter:37,enlarged:true,swatch:[38,36,35]},
  'v5-89049188':{name:'Studio',diameter:37,enlarged:true,swatch:[188,158,128]},
  'v5-83856274':{name:'Charm',inset:'Oval',swatch:[245,245,245]},
  'v5-92575881':{name:'Easy',inset:'Retangular',swatch:[245,245,245]},
  'v5-96182247':{name:'Mia',inset:'Sob tampo',under:true,swatch:[245,245,245]},
};
export const isInsetBasin=id=>!!basinModels[id]?.inset;
export const lowBasinTap='torneira-bauedge-cromada';

// Coordinates on the 5760 × 2880 equirectangular source. Smaller devices use
// the same cutouts, resampled by drawPatch. No extra panorama per combination.
export const bathroomParts={
  'shower-tray': {label:'Base de duche',point:[2560,1940],rect:[2240,1810,660,224]},
  'shower-tap': {label:'Conjunto de duche',point:[2574,1569],rect:[2410,1140,320,680],
    colors:Object.fromEntries(Object.entries(showerModels).map(([id,m])=>[id,m.swatch]))},
  'shower-screen': {label:'Resguardo',point:[2885,1375],rect:[2220,1080,1040,980],
    colors:Object.fromEntries(Object.entries(screenModels).map(([id,m])=>[id,m.swatch]))},
  toilet: {label:'Sanita',point:[2864,2022],rect:[2740,1840,270,245]},
  'toilet-seat': {label:'Tampo',point:[2864,1934],rect:[2740,1840,270,176],menuOnly:true},
  'bath-furniture': {label:'Móvel',point:[3324,2214],rect:[2950,1880,822,510]},
  basin: {label:'Lavatório',point:[3350,1908],rect:[2950,1550,828,585],
    colors:Object.fromEntries(Object.entries(basinModels).map(([id,m])=>[id,m.swatch]))},
  'basin-tap': {label:'Torneira do lavatório',point:[3450,1678],rect:[3340,1600,212,213]},
};
const ceramic={'wall-tile':[3076,1390],'floor-wet':[2825,2220]};
export function bathroomPoint(part){
  const pos=bathroomParts[part]?.point || ceramic[part];
  return pos && {yaw:(pos[0]-2880)*Math.PI/2880,pitch:(1440-pos[1])*Math.PI/2880};
}
export function bathroomLayers(selected,options){
  const layers=[];
  const panel=selected('shower-screen');
  const clear=options['shower-screen']?.includes(panel) && !!screenModels[panel];
  const tile=selected('wall-tile');
  const wall=options['wall-tile']?.includes(tile)?tile:'original';
  const bowl=selected('basin');
  const hasBasin=options.basin?.includes(bowl)&&Object.hasOwn(basinModels,bowl);
  if(clear){
    const floor=selected('floor-wet');
    layers.push({finish:'suite-bath',part:'shower-back',product:wall});
    // The clean background removes the original rails, including the
    // floor visible through them. Restore that same tile grid under the tray.
    if(options['floor-wet']?.includes(floor)){
      layers.push({finish:'suite-bath',part:'shower-floor',product:floor});
    }
  }
  for(const part of Object.keys(bathroomParts)){
    if(hasBasin&&part==='basin-tap')continue;
    // A black pan includes a matching lid unless an independent seat was picked.
    const product=selected(part) || (part==='toilet-seat' && selected('toilet')==='wc-91427289' ? 'wc-82282378' : null);
    if(!options[part]?.includes(product))continue;
    if(part==='basin'&&hasBasin){
      const tap=selected('basin-tap');
      layers.push({finish:'suite-bath',part:'basin-back',product:wall});
      // Only a raised vessel hides the base of its mixer. An inset bowl
      // needs the complete fitting, drawn over the selected deck.
      if(isInsetBasin(bowl)){
        layers.push({finish:'suite-bath',part,product});
        layers.push({finish:'suite-bath',part:'basin-deck-tap',product:options['basin-tap']?.includes(tap)?tap:'torneira-hao-preta'});
        continue;
      }
      if(extraBowls[bowl]){
        layers.push({finish:'suite-bath',part:'basin-deck-tap',product:tap==='torneira-hao'?'torneira-hao':'torneira-hao-preta'});
        layers.push({finish:'suite-bath',part,product});
        continue;
      }
      const chrome=tap==='torneira-hao'||tap===lowBasinTap;
      layers.push({finish:'suite-bath',part:'basin-mixer',product:chrome?'cromado':'preto'});
    }
    const behind=clear && (part==='shower-tray'||part==='shower-tap');
    if(part==='shower-tap'){
      // Remove only the built-in fittings. The ceramic and the replacement
      // column are independent, both behind the selected enclosure.
      layers.push({finish:'suite-bath',part:'shower-wall',product:wall,...(behind?{behind:true}:{})});
    }
    layers.push({finish:'suite-bath',part,product,...(behind?{behind:true}:{})});
  }
  return layers;
}
export function bathroomPatch(part,id,behind=false){
  const model=part==='shower-screen'?'vidro--':part==='shower-tap'?'coluna--':
    part==='basin'?(isInsetBasin(id)?'embutir--':'pousar--'):'';
  return '/pano/ia/banho_suite/pecas/'+part+'--'+model+(behind?'aberto--':'')+id+'.webp';
}
export const screenPreview=id=>'/catalog/previews/banho-suite-'+id+'.webp';
export function bathroomRect(part){
  if(part==='basin-back')return {left:3180,top:1570,width:400,height:224};
  if(part==='basin-mixer')return {left:3330,top:1540,width:240,height:256};
  if(part==='basin-deck-tap')return {left:3310,top:1540,width:272,height:304};
  const area=part==='shower-back'?'shower-screen':part==='shower-floor'?'shower-tray':part==='shower-wall'?'shower-tap':part;
  const [left,top,width,height]=bathroomParts[area].rect;
  return {left,top,width,height};
}
