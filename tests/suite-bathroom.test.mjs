import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {wetTiles,extraBowls} from '../lib/materials.js';
import sharp from 'sharp';
import {geometry,matte} from '../scripts/banho-suite-outline.mjs';
import {basinModels, bathroomLayers, bathroomParts, bathroomPatch, bathroomPoint, bathroomRect, showerModels, screenPreview} from '../lib/suiteBathroom.js';

const read = file => JSON.parse(readFileSync('data/'+file+'.json'));
const scope = read('scope');
const room = scope.roomOptions['wc-suite'];
const ceramics = read('ia-variants').banho_suite;
const layers = choices => bathroomLayers(part => choices[part],scope.options);

test('WC da suíte · frentes alinhadas, canto contínuo e tampo protegido', async () => {
  const part='bath-furniture',rect=bathroomRect(part);
  const {left,top,width,height}=rect;
  const sink=await matte(...geometry.basin,rect);
  const original=await matte(...geometry[part],rect);
  const seams={'movel-key-branco':[.181],'movel-play-carvalho':[1/3,2/3],'movel-avoreli-verde':[.5]};
  const index=(x,y)=>(y-top)*width+x-left;
  // Every straight reveal lies in a plane through the camera. Sample the
  // projected line throughout its length, including near the right cheek.
  const f=2880/Math.PI;
  const slope=y=>Math.tan((y-1440)/f);
  const line=(x,t)=>{
    const a=slope(1909)*(1-t)+slope(2161)*t;
    const b=slope(2119)*(1-t)+slope(2376)*t;
    const z=(a*Math.sin((3701.2-x)/f)+b*Math.sin((x-2973)/f))/Math.sin(728.2/f);
    return Math.floor(1440+Math.atan(z)*f);
  };
  let shape;
  for(const id of scope.options[part]){
    const pixels=await sharp('public'+bathroomPatch(part,id)).raw().toBuffer();
    const alpha=Buffer.alloc(width*height);
    for(let i=0;i<alpha.length;i++){
      alpha[i]=pixels[4*i+3];
      if(sink[i]+alpha[i]>255)assert.fail(id+' sobre o lavatório');
      if(original[i]===255 && alpha[i]<250)assert.fail(id+' deixa a frente antiga visível');
    }
    if(shape)assert.ok(shape.equals(alpha),id+' mudou o contorno');
    shape=alpha;
    for(const [x,y] of [[3040,2310],[3460,2378],[3735,2315],[3755,2070]])
      assert.equal(alpha[index(x,y)],0,id+' fora do móvel');
    for(let x=3680;x<3701;x++)assert.equal(alpha[index(x,2371)],255,id+' degrau na lateral');
    const green=(x,y)=>pixels[4*index(x,y)+1];
    for(const t of seams[id])for(let x=3000;x<=3680;x+=17){
      const y=line(x+.5,t);
      const joint=Math.min(green(x,y),green(x,y+1),green(x,y+2));
      assert.ok(joint<.72*green(x,y-5),id+' junta desalinhada em '+x);
    }
  }
});

test('WC da suíte · fotografia inicial, escolhas independentes e tampo da sanita', () => {
  assert.deepEqual(layers({}),[]);
  assert.deepEqual(layers({toilet:'produto-inexistente'}),[]);
  assert.deepEqual(layers({toilet:'wc-91427289'}).map(l=>l.product),['wc-91427289','wc-82282378']);
  const custom = layers({toilet:'wc-91427289','toilet-seat':'tampo-nexo','bath-furniture':'movel-play-carvalho',basin:'v5-89049184'});
  assert.deepEqual(custom.map(l=>l.product),['wc-91427289','tampo-nexo','movel-play-carvalho','original','preto','v5-89049184']);
  assert.ok(custom.every(l=>l.finish==='suite-bath'));
});

test('WC da suíte · as cubas usam a parede escolhida e respeitam a torneira e o móvel ao desmarcar', () => {
  const walls=Object.keys(ceramics['wall-tile'].images);
  const options={...scope.options,'wall-tile':walls,basin:[...Object.keys(extraBowls),...scope.options.basin]};
  assert.deepEqual(Object.keys(basinModels).sort(),[...options.basin].sort());
  for(const wall of [null,...walls])for(const tap of [null,...options['basin-tap']]){
    const vanity='movel-avoreli-verde';
    const current={'wall-tile':wall,'basin-tap':tap,'bath-furniture':vanity};
    const draw=basin=>bathroomLayers(k=>k==='basin'?basin:current[k],options).map(l=>[l.part,l.product]);
    for(const id of options.basin){
      assert.deepEqual(draw(id),[
        ['bath-furniture',vanity],['basin-back',wall||'original'],
        ...(basinModels[id].inset
          ? [['basin',id],['basin-deck-tap',tap||'torneira-hao-preta']]
          : extraBowls[id] ? [['basin-deck-tap',tap==='torneira-hao'?tap:'torneira-hao-preta'],['basin',id]]
          : [['basin-mixer',!tap||tap==='torneira-hao-preta'?'preto':'cromado'],['basin',id]]),
      ]);
    }
    assert.deepEqual(draw(null),[['bath-furniture',vanity],...(tap?[['basin-tap',tap]]:[])]);
    assert.deepEqual(draw('inexistente'),draw(null));
  }
});

test('WC da suíte · as duas Studio ampliadas coincidem no aro e assentam no tampo inteiro',async()=>{
  async function sample(part,id){
    const {left,top,width,height}=bathroomRect(part);
    const {data,info}=await sharp('public'+bathroomPatch(part,id)).extractChannel(3).raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height],[width,height]);
    return (x,y)=>data[(y-top)*width+x-left];
  }
  for(const wall of ['original',...Object.keys(ceramics['wall-tile'].images)]){
    const a=await sample('basin-back',wall);
    for(const [x,y] of [[3368,1716],[3397,1729],[3433,1714],[3485,1655],[3525,1635]])
      assert.ok(a(x,y)>245,wall+' deixa a torneira antiga visível em '+x+','+y);
    assert.equal(a(3318,1695),0);
  }
  for(const finish of ['preto','cromado']){
    const a=await sample('basin-mixer',finish);
    assert.equal(a(...bathroomParts['basin-tap'].point),255);
    assert.equal(a(3453,1728),255);
  }
  for(const [id,m] of Object.entries(basinModels)){
    const a=await sample('basin',id);
    const thumb=await sharp('public'+screenPreview(id)).metadata();
    assert.deepEqual([thumb.width,thumb.height],[460,400]);
    assert.equal(a(3350,2115),0);
    assert.equal(a(...bathroomParts['basin-tap'].point),0);
    for(let y=1820;y<=1940;y++)for(let x=3190;x<3600;x++){
      if(a(x,y)<253)assert.fail(id+' falha na bancada em '+x+','+y);
    }
    if(m.inset){
      assert.equal(m.diameter,undefined);
      assert.equal(a(3375,1715),0,id+' sem aro saliente');
      continue;
    }
    if(m.shape){
      assert.equal(a(3360,1780),255,id+' aro');
      assert.equal(a(3360,1695),0,id+' espaço para a torneira');
      continue;
    }
    const studio=id!=='lavatorio-sanitana';
    assert.equal(m.diameter,studio?37:45);
    // At this height the larger Studio rim is above the marble and clear of the soap bottle.
    for(let x=3298;x<3478;x++)assert.equal(a(x,1715),studio?255:0,id+' aro em '+x);
    for(const x of [3280,3490])assert.equal(a(x,1715),0);
  }
});

test('WC da suíte · cada ponto incide na área opaca de todas as opções da peça', async () => {
  for (const [part,{point:[x,y]}] of Object.entries(bathroomParts)) {
    const {width,height,left,top} = bathroomRect(part);
    const {yaw,pitch} = bathroomPoint(part);
    assert.equal(Math.round(2880+2880*yaw/Math.PI),x);
    assert.equal(Math.round(1440-2880*pitch/Math.PI),y);
    for (const product of scope.options[part]) {
      const {info,data} = await sharp('public'+bathroomPatch(part,product)).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
      assert.deepEqual([info.width,info.height],[width,height],product);
      assert.ok(data[(y-top)*width+x-left]>245,product);
      assert.equal(data[0],0,product);
    }
  }
});

test('WC da suíte · a cerâmica reveste o fundo e o reflexo sem invadir a janela e as peças', async () => {
  const mask = part => sharp('public/pano/masks/banho_suite/ia--'+part+'.png').extractChannel(0).raw().toBuffer();
  const wall = await mask('wall-tile'), floor = await mask('floor-wet');
  const check = (pts,w,f) => {
    for (const [x,y] of pts) {
      const p = 5760*y+x;
      assert.deepEqual([wall[p],floor[p]],[w,f],x+','+y);
    }
  };
  check([[3000,1400],[2550,1390],[3400,1420],[0,1432],[5759,1432]],255,0);
  // Along the wall from the corner to the window, from ceiling to floor.
  for (let y=280;y<2690;y++) {
    const start=y*5760+550, end=y*5760+1230;
    assert.ok(wall.subarray(start,end).every(a=>a===255),'falha na parede na linha '+y);
    assert.ok(floor.subarray(start,end).every(a=>a===0),'sobreposição do chão na linha '+y);
  }
  check([[780,200],[1300,1300]],0,0);
  check([[780,2760]],0,255);
  check([[2870,2350],[2400,2175],[4300,2860]],0,255);
  const {'shower-tray':tray,...fixed}=bathroomParts;
  check([tray.point,[2300,1910],[2430,1975],[2618,1940],[2710,1942]],0,255);
  check([[1590,1480],[3610,1390],[3010,1620],[3990,1430],[2600,1930],...Object.values(fixed).map(item=>item.point)],0,0);
});

test('WC da suíte · a parede acompanha a janela refletida e termina na moldura', async () => {
  const img=await sharp('public/pano/masks/banho_suite/ia--wall-tile.png').extractChannel(0).raw().toBuffer();
  const wall=(x,y)=>img[5760*y+x];
  for(const [x,y] of [[3530,1390],[3600,1249],[3545,1654],[3600,1640],[3700,1661]])
    assert.equal(wall(x,y),255,'cerâmica em falta no reflexo '+x+','+y);
  for(const [x,y] of [[3547,1420],[3680,1500],[3642,1602],[3746,1660],[3521,1648]])
    assert.equal(wall(x,y),0,'a cerâmica invadiu o vidro, o caixilho ou a torneira');
  // Traverse the reflected sill, thin black frame and real wall at three points.
  for(const [x,y] of [[3550,1676],[3600,1680],[3710,1685]]){
    assert.deepEqual([wall(x,y-12),wall(x,y),wall(x,y+12)],[255,0,255]);
  }
});

test('WC da suíte · substituição integral das ligações antigas, atrás da grelha ou do vidro', async () => {
  const part='shower-tap',rect=bathroomRect(part);
  const wall=await sharp('public/pano/masks/banho_suite/ia--wall-tile.png').extract(rect).extractChannel(0).raw().toBuffer();
  const p=(x,y)=>(y-rect.top)*rect.width+x-rect.left;
  for(const id of ['original',...Object.keys(ceramics['wall-tile'].images)])for(const clear of [false,true]){
    const alpha=await sharp('public'+bathroomPatch('shower-wall',id,clear)).extractChannel('alpha').raw().toBuffer();
    for(const [x,y] of [[2575,1224],[2504,1547],[2504,1550],[2504,1555],[2576,1582],[2576,1586],[2577,1610],[2510,1645],[2568,1720],[2546,1752]]){
      assert.equal(alpha[p(x,y)],255,id+' peça antiga visível '+x+','+y);
      assert.equal(wall[p(x,y)],0,id+' sobreposição da parede '+x+','+y);
    }
    assert.deepEqual([wall[p(2607,1213)],alpha[p(2607,1213)]],[0,clear?255:0]);
    for(const [x,y] of [[2540,1810],[2679,1560],[2440,1599],[2650,1370]])assert.equal(alpha[p(x,y)],0);
  }
});

test('WC da suíte · três colunas completas e reversíveis com flexível ligado à misturadora',async()=>{
  const part='shower-tap',rect=bathroomRect(part);
  assert.deepEqual(Object.keys(showerModels).sort(),[...scope.options[part]].sort());
  assert.deepEqual(layers({[part]:'inexistente'}),[]);
  for(const id of scope.options[part]){
    assert.deepEqual(layers({[part]:id}).map(l=>l.part),['shower-wall',part]);
    const preview=await sharp('public'+screenPreview(id)).metadata();
    assert.deepEqual([preview.width,preview.height],[460,400]);
    const alpha=await sharp('public'+bathroomPatch(part,id,true)).extractChannel('alpha').raw().toBuffer();
    const p=(x,y)=>(y-rect.top)*rect.width+x-rect.left;
    for(let y=1229;y<1572;y++)assert.ok(alpha[p(2542,y)]>220,id+' tubo interrompido em '+y);
    // Walk the opaque silhouette from the valve. Include the handset,
    // the arm, the disc and the return of the hose, never the shadow.
    const queue=[p(2542,1569)],seen=new Set(queue);
    for(const i of queue)for(const j of [i-1,i+1,i-rect.width,i+rect.width]){
      if(alpha[j]>150&&!seen.has(j)){seen.add(j);queue.push(j);}
    }
    assert.ok(queue.some(i=>i%rect.width+rect.left>2615 && Math.floor(i/rect.width)+rect.top<1250),id+' cabeça solta');
    assert.ok(queue.some(i=>Math.floor(i/rect.width)+rect.top>=1717),id+' flexível desligado');
    assert.ok(seen.has(p(2560,1350)),id+' chuveiro de mão solto');
    // The handhelds are mounted at different heights. Check the entire
    // silhouette for isolated pieces, including fittings and hose ends.
    for(let i=0;i<alpha.length;i++){
      if(alpha[i]>150&&!seen.has(i))assert.fail(id+' fragmento solto em '+i);
    }
    for(let y=1600;y<=1690;y++){
      const crosses=(lo,hi)=>alpha.subarray(p(lo,y),p(hi,y)).some(a=>a>150);
      assert.ok(crosses(2528,2549),id+' ligação ao comando');
      assert.ok(crosses(2562,2615),id+' ligação ao chuveiro de mão');
    }
  }
});

test('WC da suíte · a sombra deixa ver o revestimento e termina dentro do recorte',async()=>{
  const rect=bathroomRect('shower-tap');
  for(const id of scope.options['shower-tap']){
    const alpha=await sharp('public'+bathroomPatch('shower-tap',id,true)).extractChannel('alpha').raw().toBuffer();
    const at=(x,y)=>alpha[(y-rect.top)*rect.width+x-rect.left];
    for(const [x,y] of [[2597,1280],[2564,1591]]){
      assert.ok(at(x,y)>15&&at(x,y)<125,id+' sombra da cabeça ou do comando');
    }
    assert.ok(at(2556,1642)<15,id+' interior do flexível');
    const {width,height}=rect;
    for(let i=0;i<height;i++)assert.equal(alpha[i*width]+alpha[(i+1)*width-1],0,id);
    for(let x=0;x<width;x++)assert.equal(alpha[x]+alpha[(height-1)*width+x],0,id);
  }
});

test('WC da suíte · juntas à escala e sombras ao trocar de cerâmica', async () => {
  const f=2880/Math.PI, near=.1259;
  for(const part of ['floor-wet','wall-tile']){
    const flat=part==='floor-wet';
    for(const id of room[part] || scope.options[part]){
      const path='public'+ceramics[part].images[id].replace('/pano/','/pano/hd/');
      const g=await sharp(path).extractChannel(1).raw().toBuffer();
      // Average along a projected joint to distinguish it from local grain.
      const start=flat?2320:2440;
      for(const line of flat?(wetTiles[id].h===.9?[1,2,3]:[1,2]):[1,2]){
        let edge=0,field=0;
        for(let x=start;x<start+46;x++){
          const cos=Math.cos((x+.5-2880)/f+.547);
          const slope=flat ? 1.5*cos/(wetTiles[id].h*line-near) : (1.5-1.2*line)*cos/2.97;
          const p=5760*Math.floor(1440+f*Math.atan(slope))+x;
          edge+=g[p];
          field+=(g[p-4*5760]+g[p+4*5760])/2;
        }
        assert.ok(edge<field*.97,id+' perdeu a junta '+line);
      }
      function light(x,y){
        let total=0;
        for(let j=y-6;j<=y+6;j++)for(let i=x-6;i<=x+6;i++)total+=g[j*5760+i];
        return total/169;
      }
      if(flat){
        const middle=light(2820,2320);
        assert.ok(light(2885,2077)<.62*middle,id+' perdeu a sombra da sanita');
        assert.ok(light(3160,2290)<.68*middle,id+' perdeu a sombra do móvel');
      }else{
        assert.ok(light(2528,1200)>1.3*light(2490,1660),id+' perdeu a luz do duche');
        assert.ok(light(1968,1500)<.94*light(2060,1500),id+' perdeu o vão da janela');
      }
    }
  }
});

test('WC da suíte · cerâmicas do catálogo disponíveis em pré-visualização e em HD', async () => {
  assert.deepEqual(room['wall-tile'],scope.roomOptions['wc-servico']['wall-tile']);
  for (const part of ['floor-wet','wall-tile']) {
    for (const id of room[part] || scope.options[part]) {
      const path = 'public'+ceramics[part].images[id];
      for (const [file,width] of [[path,1774],[path.replace('/pano/','/pano/hd/'),5760]]) {
        const img = await sharp(file).metadata();
        assert.deepEqual([img.width,img.height],[width,width/2],file);
        if (part==='wall-tile') {
          const scale=width/5760;
          const band=await sharp(file).extract({
            left:Math.round(550*scale),top:Math.round(300*scale),
            width:Math.round(640*scale),height:Math.round(2370*scale)
          }).resize(32,96,{fit:'fill'}).greyscale().raw().toBuffer();
          assert.ok(band.every(value=>value>30),'falta a textura da parede em '+file);
        }
      }
      if(part==='wall-tile') await sharp('public/catalog/previews/wc-social-'+id+'.webp').metadata();
    }
  }
});
