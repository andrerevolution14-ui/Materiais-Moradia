/* Rebuild the kitchen's three continuous floor finishes.
   node scripts/kitchen-floor.mjs
   Original panoramas, furniture and prior variants remain available. */
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import sharp from 'sharp';

// The aligned lounge photograph and the floor matte are authored together at the
// native panorama resolution. All finishes sample light from this exact base.
const panorama = 'public/pano/hd/cozinha-natural-v5.webp';
const previous = JSON.parse(readFileSync('data/ia-variants.json','utf8')).cozinha['sala/floor-dry'];
await sharp('public/pano/hd/cozinha-natural-v4.webp')
  .composite([{input: 'public/pano/details/cozinha-lounge-aligned-v5.webp', left: 0, top: 1410}])
  .webp({quality: 96, effort: 5}).toFile(panorama);
await sharp(panorama).resize(1774,887).webp({quality: 90, effort: 5}).toFile('public/pano/cozinha-natural-v5.webp');
execFileSync(process.execPath, ['scripts/texture-render.mjs', 'cozinha', 'sala/floor-dry', 'floor',
  'junia-nat340', 'floor-newcastle', 'floor-okera'], {
  stdio: 'inherit',
  env: {...process.env, MASK: 'ia--sala--floor-dry',
    MASKHD: 'public/pano/details/cozinha-floor-mask-v5.png',
    // Lighting comes from the same restored photograph as the furniture,
    // including the contact shadows outside the new leg silhouettes.
    BASEHD: panorama,
    SUFFIX: '-natural-v5', ANGLE: '65', SIG: '3', FLOOR_ALBEDO: '0.36',
    FLOOR_LIGHT: '1.07,1,0.92', FLOOR_CONTACT: '1', QUALITY: '94', LAYER: '1'},
});

const path = 'data/ia-variants.json';
const variants = JSON.parse(readFileSync(path, 'utf8'));
const floor = variants.cozinha['sala/floor-dry'];
floor.images = {...previous.images,...floor.images};
// The unselected view needs the same repair, without recording a customer choice.
floor.none = floor.images['junia-nat340'];
writeFileSync(path, JSON.stringify(variants, null, 1) + '\n');
