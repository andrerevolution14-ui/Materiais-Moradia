import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SHOWN} from '../lib/scenes.js';
import scope from '../data/scope.json' with {type:'json'};
import {sessionPath, selected, restoreDrafts, withDraft, visitIndex} from '../lib/visit.js';

const part = 'interior-door';
const room = {id:'wc-suite',selection:{[part]:'oak'},groups:[{part,products:[{id:'oak'},{id:'white'}]}]};
const key = 'wc-suite/interior-door';

test('the kitchen opens the tour, followed by every other view in presentation order',()=>{
  assert.deepEqual(SHOWN.map(view=>view.id),['cozinha',...scope.scenes.filter(id=>id!=='cozinha')]);
});

test('pasted links discard previous rooms and never navigate to another origin',()=>{
  assert.equal(sessionPath('  https://example.org/Moradia-X/?a=2#banho_suite  '),'/moradia-x');
  assert.equal(sessionPath('Casa-1#wc_social'),'/casa-1');
  assert.equal(sessionPath('/Casa-1?pedido=wc_social#suite'),'/casa-1');
  assert.equal(sessionPath('Casa-1'),'/casa-1');
  assert.equal(sessionPath('//example.org/a#//x'),'/a');
  assert.equal(sessionPath(' '),null);
  assert.equal(sessionPath('javascript:alert(1)'),null);
  assert.equal(sessionPath('admin'),null);
  assert.equal(sessionPath('abc-'),null);
});

test('same draft follows a shared door and reselecting the original clears it',()=>{
  const drafts=withDraft({},room,part,'white');
  assert.equal(selected(room,part,drafts),'white');
  assert.equal(room.selection[part],'oak');
  assert.deepEqual(withDraft(drafts,room,part,'oak'),{});
  assert.deepEqual(restoreDrafts([room],JSON.parse(JSON.stringify(drafts))),drafts);
});

test('explicit removals survive reload and do not resurrect the saved finish',()=>{
  const pending = withDraft({},room,part,null);
  assert.equal(selected(room,part,restoreDrafts([room],pending)),null);
  assert.deepEqual(restoreDrafts([{...room,selection:{}}],pending),{});
  assert.deepEqual(withDraft({}, {...room,selection:{}},part,null),{});
});

test('ignore malformed, superseded or unavailable drafts',()=>{
  for (const raw of [null, 1, {}, {[key]:{id:'white'}}, {[key]:{id:'unknown',before:'oak'}},
    {[key]:{id:'white',before:'black'}}, {[key]:{id:'oak',before:'oak'}}, {other:{id:'white',before:'oak'}}])
    assert.deepEqual(restoreDrafts([room],raw),{});
});

test('a shared finish has one editable summary row with a direct route to its owner',()=>{
  const views=[{id:'suite',room:'suite'},{id:'bath',room:room.id}];
  const door={rid:room.id,g:{part},key};
  const onlyBedroom={rid:'suite',g:{part:'wardrobe'},key:'wardrobe'};
  const index=visitIndex(views,{suite:[door,onlyBedroom],bath:[door]});
  assert.equal(index.size,2);
  assert.equal(index.get(key).view.id,'bath');
  assert.equal(index.get('suite/wardrobe').view.id,'suite');
});
