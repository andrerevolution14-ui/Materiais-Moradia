import {isPaintPart} from './plaster.js';

// Remove these controls without modifying previously saved orders.
const fixed=new Set(['sink','kitchen-tap','basin-tap','appliance','window','bath-fitting',
  'toilet-seat','shower-tray','shower-tap','wardrobe-handle']);
export const isFixedPart=(part,roomId)=>isPaintPart(part)||fixed.has(part)||
  (part==='floor-wet' && roomId!==undefined && !['wc-comum','wc-suite','wc-servico'].includes(roomId))||
  (part==='door-handle' && roomId==='wc-suite');
