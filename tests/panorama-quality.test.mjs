import test from 'node:test';
import assert from 'node:assert/strict';
import {BudgetCache, panoramaWidth, maskThreshold} from '../lib/panoQuality.js';

test('retains the recently used texture and bounds decoded memory', () => {
  const cache = new BudgetCache(100, 4);
  cache.set('base', 'base', 40); cache.set('old finish', 'old', 40);
  assert.equal(cache.get('base'), 'base');
  cache.set('new finish', 'new', 40);
  assert.equal(cache.get('old finish'), undefined);
  assert.equal(cache.get('base'), 'base');
  assert.equal(cache.get('new finish'), 'new');
  assert.ok(cache.bytes <= 100);
  cache.set('oversized', 'huge', 200);
  assert.ok(cache.bytes <= 100);
});

test('4K devices retain detailed panoramas rather than falling back to 1774px', () => {
  assert.equal(panoramaWidth(4096), 4096);
  assert.equal(panoramaWidth(16384, true), 4096);
  assert.equal(panoramaWidth(16384), 5760);
  assert.equal(panoramaWidth(2048), 2048);
  assert.equal(panoramaWidth(1024), 0);
});

test('thin hardware is selectable without selecting an empty mask', () => {
  const thin = Uint8ClampedArray.from([0,0,0,255,63,63,63,255,18,18,18,255]);
  assert.equal(maskThreshold(thin), 31.5);
  assert.ok(63 >= maskThreshold(thin));
  assert.ok(0 < maskThreshold(new Uint8ClampedArray(16)));
});

// Browser-independent compositor regression: capture canvas operations and delay image loads.
const sizes = new Map(), waiting = new Map(), failures = new Set(), attempts = new Map();
class FakeImage {
  set src(url) {
    this.url = url; attempts.set(url, (attempts.get(url) || 0) + 1);
    const finish = () => {
      if (failures.has(url)) { this.onerror(); return; }
      [this.naturalWidth, this.naturalHeight] = sizes.get(url) || [1774,887]; this.onload();
    };
    if (waiting.has(url)) waiting.set(url, finish); else queueMicrotask(finish);
  }
}
class FakeCanvas {
  constructor() { this.width = 0; this.height = 0; this.operations = []; }
  getContext() {
    return {
      drawImage: (...args) => this.operations.push(args),
      clearRect: () => {}, fillRect: () => {}, putImageData: () => {},
      getImageData: () => ({data: new Uint8ClampedArray(this.width * this.height * 4).fill(255)}),
    }; // Deliberately no Canvas.filter, as on older Safari.
  }
}
globalThis.Image = FakeImage;
globalThis.document = {createElement: () => new FakeCanvas()};
const {composeHD, loadImage} = await import('../lib/panoCompose.js');

test('HD photographic finishes work without Canvas.filter and fit the GPU limit', async () => {
  sizes.set('/pano/hd/base.webp', [5760,2880]); sizes.set('/pano/hd/finish.webp', [5760,2880]);
  const output = new FakeCanvas();
  const result = await composeHD('/pano/base.webp', [{mask:'/mask.png',variant:'/pano/finish.webp'}], output, () => true, 4096);
  assert.equal(result, output);
  assert.equal(output.width, 4096); assert.equal(output.height, 2048);
  assert.equal(output.operations.length, 1, 'only a complete composition is published');
});

test('a canceled slow selection cannot overwrite the current frame', async () => {
  const slow = '/pano/hd/slow.webp'; waiting.set(slow, null);
  const output = new FakeCanvas(); output.width = 99; output.height = 49;
  let live = true;
  const job = composeHD('/pano/base.webp', [{mask:'/mask.png',variant:'/pano/slow.webp'}], output, () => live);
  while (!waiting.get(slow)) await new Promise(resolve => setImmediate(resolve));
  live = false; waiting.get(slow)();
  assert.equal(await job, null);
  assert.equal(output.width, 99); assert.equal(output.operations.length, 0);
});

test('missing finish leaves the last frame intact and can be retried', async () => {
  const hd = '/pano/hd/retry.webp', sd = '/pano/retry.webp'; failures.add(hd); failures.add(sd);
  const output = new FakeCanvas(); output.width = 99;
  await assert.rejects(composeHD('/pano/base.webp', [{mask:'/mask.png',variant:sd}], output), /acabamento/);
  assert.equal(output.width, 99); assert.equal(output.operations.length, 0);
  failures.delete(hd); failures.delete(sd);
  assert.ok(await loadImage(hd)); assert.equal(attempts.get(hd), 2);
});
