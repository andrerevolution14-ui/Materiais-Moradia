import {byId,roomCatalog} from '../lib/catalog.server.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {atelierUrl,vinylFloors} from '../lib/atelier.js';

const read=name=>JSON.parse(readFileSync('data/'+name+'.json'));
const scope=read('scope'), rooms=read('room-products'), products=read('products');
const variants=read('ia-variants');
const hd=path=>'public'+path.replace('/pano/','/pano/hd/');

test('vinyl is available in all dry views including the shared kitchen floor',async()=>{
  for(const id of vinylFloors){
    const product=byId.get(id);
    assert.equal(product.part,'floor-dry');
    assert.ok(scope.options['floor-dry'].includes(id));
    assert.ok((product.ref||product.brand==='Simulação') && product.format && product.price===null);
    assert.equal((await sharp(product.thumb.replace('assets/','public/catalog/')).metadata()).width,480);
    for(const room of ['sala','suite','sotao'])assert.ok(roomCatalog(room).some(g=>g.products.includes(id)));
    for(const scene of ['cozinha','suite']){
      const layer=variants[scene][scene==='cozinha'?'sala/floor-dry':'floor-dry'];
      assert.equal((await sharp('public/pano/masks/'+scene+'/'+layer.mask+'.png').metadata()).width,5760);
      const file=layer.images[id];
      for(const [path,size] of [['public'+file,1774],[hd(file),5760]]){
        const {width,height}=await sharp(path).metadata();
        assert.deepEqual([width,height],[size,size/2],path);
      }
    }
    for(const scene of ['sala_jantar','sala_jantar_posicao2','sotao_chegada','sotao_bilhar']){
      const file=atelierUrl({scene,part:'floor-dry',product:id});
      assert.equal((await sharp('public'+file).metadata()).format,'webp');
    }
  }
});

test('both bathroom floors offer only ceramics in the catalogue and panoramas',()=>{
  const ceramic=['urban-bege-60','certeca-compacto-pavimento','certeca-gaia-cinza'];
  assert.deepEqual(scope.options['floor-wet'],ceramic);
  assert.ok(products.every(p=>!p.id.startsWith('vinil-') || p.part==='floor-dry'));
  for(const [room,scene] of [['wc-servico','wc_social'],['wc-suite','banho_suite']]){
    assert.ok(rooms[room].every(id=>!id.startsWith('vinil-')));
    assert.ok(ceramic.every(id=>rooms[room].includes(id)));
    assert.deepEqual(scope.roomOptions[room]?.['floor-wet'] ?? scope.options['floor-wet'],ceramic);
    assert.deepEqual(Object.keys(variants[scene]['floor-wet'].images),[...ceramic,'piso-carrara','piso-marquina']);
  }
});
