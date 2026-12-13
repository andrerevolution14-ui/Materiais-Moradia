import {surfaceProducts} from './atelier.js';

// Each crop is in HD pixels, followed by the point in the 1774 × 887 panorama.
export const diningViews = {
  sala_jantar: {
    other:'sala_jantar_posicao2', compare:'Ver da entrada',
    parts:{
      'wall-paint':[0,290,5760,2320,1139,427],
      'floor-dry':[0,1660,5760,1220,950,674],
      skirting:[0,1740,5760,870,1264,640],
      window:[3080,860,1220,1110,962,439]
    }
  },
  sala_jantar_posicao2: {
    other:'sala_jantar', compare:'Ver do aparador',
    parts:{
      'wall-paint':[0,320,5760,2270,1003,397],
      'floor-dry':[0,1520,5760,1360,1269,757],
      skirting:[0,1640,5760,960,396,675],
      window:[1980,1000,3460,1020,730,467.8]
    }
  }
};
export const diningLabels = {
  'floor-dry':'Pavimento', 'wall-paint':'Paredes', skirting:'Rodapés', window:'Caixilharia das janelas'
};
// A subtle daylight balance counters the original orange cast on the
// whites. Apply it to the whole composition, including the selected finishes.
export function diningCamera(view) {
  return {...view,verticalCorrection:.76,balance:[.989,1.029,1.102]};
}
export const diningBaseFloor='junia-nat340';

export function diningRect(scene,part) {
  const [left,top,width,height]=diningViews[scene].parts[part];
  return {left,top,width,height};
}
export function diningLayers(scene,selected) {
  return Object.keys(diningViews[scene].parts).flatMap(part=>{
    const product=selected(part) || (part==='floor-dry' ? diningBaseFloor : null);
    return surfaceProducts[part].includes(product) ? [{finish:'dining',scene,part,product}] : [];
  });
}
export function diningPoint(scene,part) {
  const [,,,,x,y]=diningViews[scene].parts[part];
  return {yaw:(x-887)*Math.PI/887,pitch:(443.5-y)*Math.PI/887};
}
export function diningAim(scene,part) {
  const point=diningPoint(scene,part);
  return {fit(w,h,right=0) {
    // Look slightly above the skirting so the adjoining wall and floor are both visible.
    const pitch=point.pitch+(part==='skirting' ? .09 : 0);
    const fov=part==='window'?90:part==='skirting'?98:118;
    const tx=Math.tan(fov*Math.PI/360)*Math.min(1,w/h/1.4473684);
    return {yaw:point.yaw+Math.atan(right/w*tx/Math.cos(pitch)),pitch,fov};
  }};
}
