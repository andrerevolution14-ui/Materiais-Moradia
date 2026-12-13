export const surfaceProducts = {
  'wall-paint':['paint-sloop','paint-havana','paint-sage'],
  'floor-dry':['junia-nat340','floor-newcastle','floor-okera'],
  skirting:['rodape-faus-branco','rodape-dimoldura-carvalho','v5-skirting-jointec'],
  window:['window-anicolor-aji']
};
export const surfacePaint = {'paint-sloop':[64,104,141],'paint-havana':[237,213,192],'paint-sage':[178,194,177]};
export const atelierUrl = ({scene,part,product}) => '/pano/ia/'+scene+'/atelier/'+part+'--'+product+'.webp';
