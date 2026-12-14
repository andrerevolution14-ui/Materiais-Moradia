// Recorte na esfera de 5760 × 2880. As medidas (L × P × A, m) identificam
// apenas as referências de catálogo. O modelo à face é feito à medida.
import {surfaceProducts} from './atelier.js';

export const flushWardrobe='wardrobe-raso';
export const wardrobeRect = {left:1900, top:760, width:760, height:1330};
export const exposedFloorRect = {left:1962, top:1680, width:630, height:396};
export const wardrobeModels = {
  'wardrobe-classic': {name:'Classic', finish:'Branco', layout:'3 portas de correr com moldura', size:[1.496,.635,2.045]},
  'v5-wardrobe-parisot': {name:'Parisot', finish:'Carvalho', layout:'5 portas, 2 gavetas e arrumação superior', size:[1.203,.513,1.85]},
  'v5-wardrobe-nymeria': {name:'Nyméria', finish:'Cinza e espelho', layout:'3 portas de correr com espelho central', size:[1.83,.61,2.18]},
  [flushWardrobe]: {name:'100% embutido', finish:'Lacado mate', layout:'4 portas à face da parede, com puxadores integrados'},
};

// O centro das portas fica mais à direita do que o centro do recorte,
// que inclui a lateral e a parede. É comum aos quatro modelos.
export const wardrobePoint = {yaw:-.594, pitch:-.06};
// Keep the full-height unit in frame even with a narrow strip to the
// left of the drawer. Limit the turn on wide screens to avoid stretching
// the near corner of the cabinet. This runs on opening or resizing only.
export function fitWardrobe(width, height, right) {
  const aspect=width/height;
  const vertical=Math.max(.967,.45*height/Math.max(1,width-right));
  const fov=360/Math.PI*Math.atan(vertical*Math.max(1.4473684,aspect));
  const turn=Math.min(.403,.9*Math.atan(vertical*right/height));
  return {yaw:-.67+turn, pitch:.024, fov};
}
export const wardrobeAim = {fit:fitWardrobe};

export function suiteWardrobeLayer(product, floor) {
  if (!Object.hasOwn(wardrobeModels,product)) return null;
  if (product===flushWardrobe && surfaceProducts['floor-dry'].includes(floor) && floor!=='junia-nat340')
    return {finish:'suite-wardrobe',product,floor};
  return {finish:'suite-wardrobe', product};
}

export function wardrobePatch({product}) {
  const model = product === 'v5-wardrobe-nymeria' ? product+'-original' : product;
  return '/pano/ia/suite/roupeiros/embutido-'+model+'.webp';
}

export const exposedFloorPatch = floor => '/pano/ia/suite/roupeiros/raso-chao-'+floor+'.webp';
export const wardrobePreview = id => id===flushWardrobe
  ? '/catalog/previews/wardrobe-raso.webp'
  : '/pano/ia/suite/roupeiros/amostra-'+id+'.webp';
