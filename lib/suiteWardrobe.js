// Recorte na esfera de 5760 × 2880. As medidas (L × P × A, m) identificam
// apenas a referência de catálogo. O vão da suíte é comum aos três acabamentos.
export const wardrobeRect = {left:1900, top:760, width:760, height:1330};
export const returnRect = {left:2560, top:1060, width:240, height:660};
export const returnPatch = wall => '/pano/ia/suite/roupeiros/remate-'+wall+'.webp';
export const wardrobeModels = {
  'wardrobe-classic': {name:'Classic', finish:'Branco', layout:'3 portas de correr com moldura', size:[1.496,.635,2.045]},
  'v5-wardrobe-parisot': {name:'Parisot', finish:'Carvalho', layout:'5 portas, 2 gavetas e arrumação superior', size:[1.203,.513,1.85]},
  'v5-wardrobe-nymeria': {name:'Nyméria', finish:'Cinza e espelho', layout:'3 portas de correr com espelho central', size:[1.83,.61,2.18]},
};

// O centro das portas fica mais à direita do que o centro do recorte,
// que inclui a lateral e a parede. É comum aos três modelos.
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

export function suiteWardrobeLayer(product, wall) {
  if (!Object.hasOwn(wardrobeModels,product)) return null;
  return {
    finish:'suite-wardrobe', product,
    wall:['paint-havana','paint-sloop','paint-sage'].includes(wall) ? wall : 'original',
  };
}

export function wardrobePatch({product,wall}) {
  const model = product === 'v5-wardrobe-nymeria' ? product+'-'+wall : product;
  return '/pano/ia/suite/roupeiros/embutido-'+model+'.webp';
}

export const wardrobePreview = id => '/pano/ia/suite/roupeiros/amostra-'+id+'.webp';
