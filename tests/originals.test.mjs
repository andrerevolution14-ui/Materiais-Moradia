import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {defaultAllowed, viewFor, validateSelection} from '../lib/catalog.server.js';
import {renderSelection, restoreDrafts, selected, withDraft} from '../lib/visit.js';
import {originalOption} from '../lib/originals.js';
import {diningBaseFloor} from '../lib/dining.js';
import layers from '../data/ia-variants.json' with {type:'json'};

const session = {slug:'test', allowed:defaultAllowed(), selections:{}};
const {rooms} = viewFor(session);
const find = (room, part) => rooms.find(r=>r.id===room).groups.find(g=>g.part===part);

test('one selectable original per visible finish, with no automatic confirmations',async()=>{
  const admin = viewFor(session,{admin:true});
  const catalogueOnly = new Set(['suite/skirting','suite/wardrobe-handle',
    'wc-servico/bath-fitting','wc-suite/bath-fitting','wc-comum/bath-fitting']);
  for (const room of rooms) {
    assert.deepEqual(room.selection,{});
    for (const {part,products,originalId} of room.groups) {
      const key = room.id+'/'+part;
      if (catalogueOnly.has(key)) {
        assert.equal(originalId,undefined,key);
        continue;
      }
      assert.ok(originalId,key);
      const originals = products.filter(p=>p.id===originalId);
      assert.equal(originals.length,1,key);
      assert.equal(validateSelection(session,room.id,part,originalId),true,key);
      assert.ok(admin.rooms.find(r=>r.id===room.id).groups.find(g=>g.part===part)
        .products.some(p=>p.id===originalId));
      const {sample}=originals[0];
      if (sample) {
        const {width,height}=await sharp('public'+sample.src).metadata();
        if (key==='suite/wardrobe') {
          assert.deepEqual([width,height],[288,288]);
          assert.ok(!sample.width,'use the original oak preview without a panorama crop');
          continue;
        }
        assert.deepEqual([width,height],[1774,887]);
        assert.ok(sample.x>=sample.width/2 && sample.x+sample.width/2<=width,key);
        assert.ok(sample.y>=sample.width*.3125 && sample.y+sample.width*.3125<=height,key);
      }
    }
  }
});

test('known original products use the reference already rendered in each view',()=>{
  assert.equal(find('sala','floor-dry').originalId,diningBaseFloor);
  for(const [room,part,layer] of [
    ['sala','floor-dry',layers.cozinha['sala/floor-dry']],
    ['cozinha','handle',layers.cozinha.handle]
  ]) assert.equal(layer.images[find(room,part).originalId],layer.none);
});

test('original survives draft and save, renders the initial view and preserves neighbouring choices',()=>{
  for (const room of rooms) for (const {part,originalId,products} of room.groups) {
    if (!originalId) continue;
    const alt = products.find(p=>p.id!==originalId).id;
    const before = {...room,selection:{[part]:alt,other:'keep'}};
    const pending = restoreDrafts([before],JSON.parse(JSON.stringify(withDraft({},before,part,originalId))));
    assert.equal(selected(before,part,pending),originalId);
    assert.equal(renderSelection(before,part,pending),null);
    assert.equal(renderSelection(before,'other',pending),'keep');
    assert.equal(renderSelection(before,part,{}),alt);
    const saved = {...before,selection:{[part]:originalId}};
    assert.equal(selected(saved,part,{}),originalId);
    assert.equal(renderSelection(saved,part,{}),null);
    assert.deepEqual(restoreDrafts([saved],pending),{});
    assert.equal(selected(saved,part,withDraft({},saved,part,null)),null);
  }
});

test('an original cannot be saved for another room, a hidden category or a different part',()=>{
  const id = originalOption('wc-suite','basin').id;
  assert.equal(validateSelection(session,'wc-servico','basin',id),false);
  assert.equal(validateSelection(session,'wc-suite','toilet',id),false);
  assert.equal(validateSelection(session,'cozinha','wall-paint','original-cozinha-wall-paint'),false);
  const restricted = {...session,allowed:{}};
  assert.equal(validateSelection(restricted,'cozinha','sink','original-cozinha-sink'),false);
  assert.equal(validateSelection(session,'cozinha','wall-tile','urban-branco-30'),false);
});
