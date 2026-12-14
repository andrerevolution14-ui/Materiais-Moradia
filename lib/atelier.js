export const vinylFloors = ['vinil-areia','vinil-espinha','vinil-cacau'];
export const surfaceProducts = {
  'floor-dry':['junia-nat340','floor-newcastle','floor-okera',...vinylFloors],
  skirting:['rodape-faus-branco','rodape-dimoldura-carvalho','v5-skirting-jointec'],
  window:['window-anicolor-aji']
};
export const atelierUrl = ({scene,part,product}) => '/pano/ia/'+scene+'/atelier/'+part+'--'+product+'.webp';
