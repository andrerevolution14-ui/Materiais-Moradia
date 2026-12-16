// Recorte na esfera de 5760 × 2880. As medidas (L × P × A, m) identificam
// apenas as referências de catálogo. A montagem é escolhida à parte.
export const originalWardrobe='original-suite-wardrobe';
export const flushWardrobe='wardrobe-raso';
export const wardrobeRect = {left:1900, top:760, width:760, height:1330};
export const wardrobeModels = {
  'wardrobe-classic': {name:'Classic', finish:'Branco', layout:'3 portas de correr com moldura', size:[1.496,.635,2.045]},
  'v5-wardrobe-parisot': {name:'Parisot', finish:'Carvalho', layout:'5 portas, 2 gavetas e arrumação superior', size:[1.203,.513,1.85]},
  'v5-wardrobe-nymeria': {name:'Nyméria', finish:'Cinza e espelho', layout:'3 portas de correr com espelho central', size:[1.83,.61,2.18]},
  [flushWardrobe]: {name:'Lacado mate', finish:'Marfim', layout:'4 portas lisas com puxadores integrados'},
};

// Ponto sobre a frente nas duas montagens.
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

// A single saved value keeps the front and installation together. Preserve
// the meaning of older selections, including the bespoke flush lacquer.
export function wardrobeChoice(model, fitted) {
  if(model===flushWardrobe)return fitted ? model : model+'#livre';
  return fitted ? model+'#embutido' : model;
}

export function wardrobeModel(id) {
  if(typeof id!=='string')return null;
  const model=id.split('#')[0];
  if(model!==originalWardrobe && !Object.hasOwn(wardrobeModels,model))return null;
  return id===wardrobeChoice(model,true) || id===wardrobeChoice(model,false) ? model : null;
}

export function builtInWardrobe(id) {
  const model=wardrobeModel(id);
  return !!model && id===wardrobeChoice(model,true);
}

export function suiteWardrobeLayer(id) {
  const product=wardrobeModel(id);
  if(!product || id===originalWardrobe)return null;
  return {finish:'suite-wardrobe',product,fitted:builtInWardrobe(id)};
}

const root='/pano/ia/suite/roupeiros/';
export function wardrobePatch({product,fitted}) {
  if(!fitted)return root+'livre-'+product+'.webp';
  const model = product === 'v5-wardrobe-nymeria' ? product+'-original' : product;
  return root+'embutido-'+model+'.webp';
}

export function wardrobePreview(model, fitted=false) {
  if(!fitted)return root+'amostra-livre-'+model+'.webp';
  return model===flushWardrobe ? '/catalog/previews/wardrobe-raso.webp' : root+'amostra-'+model+'.webp';
}

export function wardrobeDescription(id) {
  const model=wardrobeModel(id);
  if(!model)return '';
  const name=model===originalWardrobe ? 'Madeira com portas de abrir' : wardrobeModels[model].name;
  return name+' · '+(builtInWardrobe(id)?'Embutido':'Sem embutir');
}
