// Display formats in metres are shared by the sample card, renderer and 3D view.
export const wetTiles={
  'urban-bege-60':{w:.9,h:.9,hex:'#ded1be'},
  'certeca-compacto-pavimento':{w:1.2,h:1.2,hex:'#efefeb'},
  'certeca-gaia-cinza':{w:.9,h:.9,hex:'#aaa7a2'},
  'piso-carrara':{w:1.2,h:1.2,hex:'#e5e6e5',name:'Carrara pérola',source:'kitchen-silestone-calacatta'},
  'piso-marquina':{w:.9,h:.9,hex:'#313133',name:'Marquina negro',source:'kitchen-silestone-marquina'},
};
export const marbleWalls={
  'parede-statuario':{name:'Statuario',cell:0},
  'parede-carrara':{name:'Carrara Bianco',cell:1},
  'parede-bosco':{name:'Fior di Bosco',cell:2},
  'parede-marquina':{name:'Nero Marquina',cell:3},
};
export const bathroomWallSize=1.2;
export const wallIds=[...Object.keys(marbleWalls),'urban-bege-30','certeca-compacto-parede','certeca-bali-grafite','certeca-onix-verde','certeca-bali-azul'];
export const extraBowls={
  'cuba-oval':{name:'Elipse',shape:'Oval',swatch:[242,243,245]},
  'cuba-retangular':{name:'Linha',shape:'Retangular',swatch:[243,244,246]},
};
export const extraCabinets={
  'movel-ripado':{name:'Nogueira canelada',layout:'2 gavetas sem puxador',swatch:[107,66,47]},
  'movel-nicho':{name:'Branco e carvalho',layout:'1 gaveta e nicho aberto',swatch:[224,225,225]},
};
export const formatTile=id=>[wetTiles[id].w,wetTiles[id].h].map(n=>Number((n*100).toFixed(1)).toLocaleString('pt-PT')).join(' × ')+' cm';
export const lacquer={
  'kitchen-79941204':['Branco mate','#f4f4f4'],
  'lacado-linho':['Linho','#d9ccb5'],
  'lacado-caxemira':['Caxemira','#a5978d'],
  'lacado-salvia':['Sálvia','#909d85'],
  'lacado-oceano':['Azul petróleo','#345661'],
  'lacado-naval':['Azul noite','#303d52'],
  'lacado-grafite':['Grafite','#414346'],
};
export const woodDoors=['porta-turim-carvalho','porta-viena-cinza','porta-lisa-carvalho','porta-lisa-nogueira'];
export const sharedParts={
  'floor-dry':'Pavimento de madeira ou vinílico','floor-wet':'Pavimento cerâmico',
  'interior-door':'Portas interiores','door-handle':'Puxadores das portas',
  'wall-tile':'Revestimento das paredes',skirting:'Rodapés','bath-furniture':'Móvel de casa de banho',
  basin:'Lavatório',toilet:'Sanita','shower-screen':'Resguardo',
};
export function matchingRooms(rooms,owner,part,id){
  if(!Object.hasOwn(sharedParts,part)||!id)return [];
  return rooms.filter(r=>r.id!==owner && r.groups.some(g=>g.part===part&&g.products.some(p=>p.id===id&&!p.sample&&p.allowed!==false)));
}
export const screens={
  'resguardo-aqua':{name:'Painel fixo',detail:'Vidro transparente com perfil preto e entrada lateral.',finish:'Preto',height:195,style:'fixo',swatch:[39,38,35]},
  'vidro-correr':{name:'Porta de correr',detail:'De parede a parede, com folha móvel e puxador à esquerda.',finish:'Cromado',height:195,style:'correr',swatch:[173,179,184]},
  'vidro-canelado':{name:'Vidro canelado',detail:'Painel fixo com relevo vertical e luz difusa para maior privacidade.',finish:'Cromado',height:195,style:'canelado',swatch:[175,186,184]},
};
export const cabinetIds=[...Object.keys(lacquer),'kitchen-84269162','kitchen-88491382'];
export const preview=id=>'/catalog/previews/atelier-'+id+'.webp';
export const additions=[
  ...Object.entries(marbleWalls).map(([id,v])=>[id,'wall-tile',v.name,'Polido','120 × 120 cm']),
  ...Object.entries(extraBowls).map(([id,v])=>[id,'basin',v.name+' · de pousar',v.shape,'De pousar']),
  ...Object.entries(extraCabinets).map(([id,v])=>[id,'bath-furniture',v.name,v.layout,'Suspenso']),
  ...Object.entries(lacquer).slice(1).map(([id,[name]])=>[id,'cabinet-front',name,'Lacado mate','']),
  ...Object.entries(wetTiles).filter(([,v])=>v.source).map(([id,v])=>[id,'floor-wet',v.name,'Efeito mármore polido',formatTile(id)]),
  ...Object.entries(screens).slice(1).map(([id,v])=>[id,'shower-screen',v.name,v.detail,'195 cm de altura']),
  ['vinil-fume','floor-dry','Carvalho fumado','Régua larga em carvalho de tom frio','125,1 × 18,9 cm'],
].map(([id,part,title,description,format])=>({id,part,title,description,format,brand:'Simulação',ref:'',price:null,limit:null,available:true,
  color:part==='basin'?'Branco':part==='cabinet-front'?title:part==='floor-dry'?'Fumado':undefined,
  thumb:'assets/previews/atelier-'+id+'.webp',image:'assets/previews/atelier-'+id+'.webp',
  notes:'Simulação visual. Referência e disponibilidade a validar com o fornecedor.'}));
