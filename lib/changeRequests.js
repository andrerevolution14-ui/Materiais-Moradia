// The session and room are always resolved separately from the free text.
export const requestLimit = 2000;
export const requestExamples = {
  cozinha: 'Gostava de ter uma ilha na cozinha, com espaço para dois bancos.',
  sala: 'Queria uma tomada no chão junto ao sofá.',
  'wc-servico': 'Gostava de colocar um espelho com iluminação por cima do lavatório.',
  suite: 'Queria prateleiras ajustáveis no interior do roupeiro.',
  'wc-comum': 'Gostava de acrescentar um toalheiro junto ao duche.',
  'wc-suite': 'Gostava de ter um nicho na parede do duche.',
  sotao: 'Queria separar a zona de trabalho com uma divisória de vidro.'
};

export function publicRequest({id,room,scene,text,status,createdAt}) {
  return {id,room,scene:scene??null,text,status,createdAt};
}

export function requestInput(input, views) {
  const {room,scene=null,id,text}=input;
  if(typeof room!=='string'||!views.some(v=>v.room===room && (scene===null || v.id===scene))) {
    return {error:'Escolha uma divisão disponível nesta visita.'};
  }
  const clean=typeof text==='string'?text.trim():'';
  if(clean.length<5 || clean.length>requestLimit || clean.includes('\0')) {
    return {error:'Descreva o pedido em 5 a 2000 caracteres.'};
  }
  if(id!==undefined && (typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id))) {
    return {error:'Identificador do pedido inválido.'};
  }
  return {room,scene,text:clean,id};
}

export function sameRequest(a,b) {
  return a && a.room===b.room && (a.scene??null)===b.scene && a.text===b.text;
}

export function requestLocation(r,rooms,views) {
  const scene=views.find(v=>v.id===r.scene && v.room===r.room);
  const title=rooms.find(room=>room.id===r.room)?.title;
  if(!scene)return title||'Geral';
  return views.some(v=>v.room===scene.room && v.id!==scene.id) && title
    ? title+' · '+scene.title : scene.title;
}
