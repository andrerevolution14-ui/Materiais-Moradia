// Coordinates are measured on the original equirectangular panoramas (1640 × 820).
// The rects crop empty space from the HD layers, including the ones spanning the seam.
const views = {
  sotao_bilhar: {
    'wall-paint': [0,540,5760,1720,445,401],
    'floor-dry': [0,1500,5760,1380,1255,563],
    skirting: [0,1470,5760,800,1442,587],
    'interior-door': [2040,1220,1730,560,615,391],
    'door-handle': [2160,1460,1500,110,1017,430],
    window: [2120,1010,1550,260,660,330]
  },
  sotao_chegada: {
    'wall-paint': [0,170,5760,2540,252,385],
    'floor-dry': [0,1480,5760,1400,714,553],
    skirting: [0,1450,5760,1280,260,715],
    'interior-door': [2230,1150,1280,500,659,354],
    'door-handle': [2240,1350,1260,100,977,399],
    window: [2300,1020,1150,200,695,324]
  }
};
export const atticProducts = {
  'wall-paint':['paint-sloop','paint-havana','paint-sage'],
  'floor-dry':['junia-nat340','floor-newcastle','floor-okera'],
  skirting:['rodape-faus-branco','rodape-dimoldura-carvalho','v5-skirting-jointec'],
  'interior-door':['porta-holanda-branca','porta-turim-carvalho','porta-viena-cinza'],
  'door-handle':['puxador-sara-preto','puxador-sara-inox','v5-handle-arosa-gold'],
  window:['window-anicolor-aji']
};
export const atticPaint = {'paint-sloop':[64,104,141],'paint-havana':[237,213,192],'paint-sage':[178,194,177]};
export const atticLabels = {
  'floor-dry':'Pavimento e degraus', 'wall-paint':'Paredes', skirting:'Rodapés',
  'interior-door':'Portas interiores', 'door-handle':'Puxadores das portas', window:'Caixilharia das janelas'
};
export function atticRect(scene,part) {
  const [left,top,width,height] = views[scene][part];
  return {left,top,width,height};
}
export function atticLayers(scene,selected) {
  const door=selected('interior-door');
  return Object.keys(views[scene]).flatMap(part=>{
    const product=selected(part) || (part==='door-handle' && atticProducts['interior-door'].includes(door) ? 'puxador-sara-preto' : null);
    return atticProducts[part].includes(product) ? [{finish:'attic',scene,part,product}] : [];
  });
}
export const atticUrl = ({scene,part,product}) => '/pano/ia/'+scene+'/atelier/'+part+'--'+product+'.webp';
export function atticPoint(scene,part) {
  const [,,,,x,y]=views[scene][part];
  return {yaw:(x-820)*Math.PI/820,pitch:(410-y)*Math.PI/820};
}
export function atticAim(scene,part) {
  const {yaw,pitch}=atticPoint(scene,part);
  return {fit(w,h,right) {
    const fov = part==='door-handle'?80 : part==='interior-door'||part==='window'?92:118;
    const tx=Math.tan(fov*Math.PI/360)*Math.min(1,w/h/1.4473684);
    return {yaw:yaw+Math.atan(right/w*tx/Math.cos(pitch)),pitch,fov};
  }};
}
