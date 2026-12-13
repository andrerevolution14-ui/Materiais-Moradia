// Separate patches for each face of the bathroom opening. Its bedroom side
// crosses the panorama seam. The two sides share a single saved selection.
export const doorRects = {
  entrada: {left:1460, top:822, width:550, height:1400},
  aro: {left:0, top:420, width:1020, height:1900},
  ombreira: {left:5560, top:460, width:200, height:2100},
  banho: {left:3840, top:400, width:320, height:2300},
  puxador: {left:1660, top:1610, width:120, height:80},
  'folha-wc': {left:3890, top:520, width:184, height:2110},
  'manete-wc': {left:3860, top:1960, width:220, height:360},
  'folha-quarto': {left:0, top:676, width:784, height:1850},
  'canto-quarto': {left:5744, top:676, width:16, height:1850},
  'manete-quarto': {left:0, top:1850, width:390, height:370},
};
export const bathHandles = {
  'puxador-sara-preto': {name:'Sara',finish:'Preto mate',swatch:[33,32,31]},
  'puxador-sara-inox': {name:'Sara',finish:'Inox acetinado',swatch:[184,182,179]},
  'v5-handle-arosa-gold': {name:'Arosa',finish:'Dourado escovado',swatch:[204,163,91]},
};
export const handlePreview = id => '/catalog/previews/banho-suite-'+id+'.webp';
const anchor = (x,y) => ({yaw:(x-2880)*Math.PI/2880, pitch:(1440-y)*Math.PI/2880});
const entrance = {pieces:['entrada'], point:anchor(1668,1320), label:'Porta do corredor'};
const bathroom = {pieces:['aro','ombreira'], point:anchor(853,1440), label:'Porta da casa de banho'};
const inside = {pieces:['banho'], point:anchor(3990,1430), label:'Porta da suíte'};
const lever = {pieces:['puxador'], point:anchor(1720,1647), label:'Puxador da porta do corredor'};
const bathLever = {pieces:['manete-wc'],leaf:['folha-wc'],point:anchor(3962,2120),label:'Puxador da porta'};
const bedroomLever = {pieces:['manete-quarto'],leaf:['folha-quarto','canto-quarto'],point:anchor(146,2062),label:'Puxador da casa de banho'};
export function suiteDoor(scene,room,part) {
  if (part === 'door-handle' && scene === 'suite' && room === 'suite') return lever;
  if (part === 'door-handle' && room === 'wc-suite') {
    if (scene === 'banho_suite') return bathLever;
    if (scene === 'suite') return bedroomLever;
  }
  if (part !== 'interior-door') return null;
  if (scene === 'suite' && room === 'suite') return entrance;
  if (scene === 'suite' && room === 'wc-suite') return bathroom;
  if (scene === 'banho_suite' && room === 'wc-suite') return inside;
  return null;
}

export function doorAim(door) {
  // Fit each detail independently so the lever's closer view never carries
  // over to the bathroom frame when switching between the two controls.
  if (door !== entrance) return {fit(w,h,right) {
    const fov=door===lever ? 80 : 118;
    const tx=Math.tan(fov*Math.PI/360)*Math.min(1,w/h/1.4473684);
    // Include the spindle as well as the frame when comparing finishes.
    const {yaw,pitch}=door===inside ? anchor(3990,1770) : door.point;
    return {yaw:yaw+Math.atan(right/w*tx/Math.cos(pitch)), pitch, fov};
  }};
  // Keep the full leaf in frame, even on an ultrawide screen with a side panel.
  return {fit(w,h,right) {
    const ty=1.09, tx=ty*w/h;
    return {yaw:anchor(1720,1440).yaw+Math.min(.44,Math.atan(right*ty/h)),
      pitch:-.095, fov:360/Math.PI*Math.atan(Math.max(tx,ty*1.4473684))};
  }};
}

export const doorPatch = (piece,id) => '/pano/ia/suite/portas/'+piece+'-'+id+'.webp';
export function suiteDoorLayers(scene,selected,options) {
  const layers=[];
  for (const [room,part] of [['suite','interior-door'],['wc-suite','interior-door'],['suite','door-handle'],['wc-suite','door-handle']]) {
    const door=suiteDoor(scene,room,part);
    if (!door) continue;
    const id=selected(room,part);
    if (options[part]?.includes(id)) {
      // The photograph only has an open frame. Close it for the fittings,
      // matching the door finish without registering an unchosen product.
      if (door.leaf) {
        if (!Object.hasOwn(bathHandles,id)) continue;
        const finish=selected(room,'interior-door');
        const product=options['interior-door']?.includes(finish)?finish:'original';
        for(const piece of door.leaf) layers.push({finish:'suite-door',piece,product});
      }
      for (const piece of door.pieces) layers.push({finish:'suite-door',piece,product:id});
    }
  }
  return layers;
}
