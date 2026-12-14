// Surveyed on the same sphere as suite-portas.mjs. Shared edges prevent
// light halos when changing only one of two neighbouring materials.
import sharp from 'sharp';
export const W=5760,H=2880,root='public/pano';
export async function matte(paths,exclude=[],rect={left:0,top:0,width:W,height:H}){
  const {width,height,left,top}=rect;
  const fill=(d,color)=>'<path fill-rule="evenodd" fill="'+color+'" d="'+d+'"/>';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+[left,top,width,height].join(' ')+'">'+
    '<rect x="'+left+'" y="'+top+'" width="'+width+'" height="'+height+'" fill="black"/>'+
    paths.map(d=>fill(d,'white')).join('')+exclude.map(d=>fill(d,'black')).join('')+'</svg>';
  return sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer();
}
const roof='M0 124 C200 134 464 188 568 265 Q765 234 997 240 C1335 241 1566 293 1754 375 C1936 460 2048 584 2110 738 C2195 902 2227 965 2288 1122 Q2534 1126 2768 1152 C3070 960 3290 902 3440 876 Q3678 823 3897 824 Q3962 489 4110 339 C4260 188 4484 146 4690 130 C5090 89 5450 96 5760 123';
// The long straight edges are curved on the sphere. Project them from
// the measured room instead of tracing the original tray as a floor edge.
const f=H/Math.PI,eye=1.5;
const angle=x=>(x-H)/f+.547;
const yaw=(x,z)=>H+f*(Math.atan2(x,z)-.547);
const west=.2825,near=west/Math.tan(angle(568)),rear=2.938;
const east=rear*Math.tan(angle(2768)),front=2.076;
// Same alcove and eye position for the tiled floor and the raised tray.
export const showerSpace={eye,angle,west,east,front,rear,panel:2.112};
export function floorGap(x,z){
  return Math.max(0,Math.min(x+west,rear-z,east-x,z+near));
}
const corner=yaw(-west,rear),entrance=yaw(-west,front);
const row=distance=>H/2+f*Math.atan(eye/distance);
export const trayFront=x=>row(front/Math.cos(angle(x)));
const backRow=x=>row(rear/Math.cos(angle(x)));
const leftRow=x=>row(-west/Math.sin(angle(x)));
const rightRow=x=>row(east/Math.sin(angle(x)));
const nearRow=x=>row(-near/Math.cos(angle(x)));
function run(from,to,at){
  const n=Math.ceil(Math.abs(to-from)/6);
  return Array.from({length:n+1},(_,i)=>{
    const x=from+(to-from)*i/n;
    return x.toFixed(3)+' '+at(x).toFixed(3);
  }).join(' L');
}
const perimeter=run(entrance,corner,leftRow)+' L'+run(corner,2768,backRow)+' L'+run(2768,2880,rightRow);
const lower='M'+run(0,568,nearRow)+' L'+run(568,entrance,leftRow)+' L'+perimeter+
  ' L3200 2120 L3729 2223 L3897 2226 L3912 2250 L4064 2236 V2612 L4099 2645 L'+run(4100,W,nearRow);
const mirrorTop='M3218 1048 Q3470 977 3741 964 L3741 1124 Q3465 1135 3218 1182Z';
const mirror='M3213 1045 Q3450 977 3751 957 L3753 1689 Q3480 1683 3213 1640Z';
// The mirror includes the returns and sill of the opposite window.
// Cut only its metal frame and glazing out of the reflection.
const reflected='M3218 1182 Q3480 1134 3741 1124 L3742 1683.4 Q3580 1678 3417 1665.7 L3286 1648 L3288 1633 L3293 1627 L3269 1631 L3270 1645 L3242 1642 L3246 1629 L3237 1625 V1264 L3218 1259Z M3219 1271 L3225 1272 V1628 H3219Z';
const reflectedWindow='M3539 1260 Q3640 1250 3744 1245 V1630.8 Q3639 1623.5 3539 1615Z';
const spots='M3134 560 a64 36 0 1 0 128 0 a64 36 0 1 0 -128 0 M2497 893 a26 15 0 1 0 52 0 a26 15 0 1 0 -52 0 M2570 1093 a16 9 0 1 0 32 0 a16 9 0 1 0 -32 0 M3279 1115 a18 11 0 1 0 36 0 a18 11 0 1 0 -36 0 M3590 1021 a21 12 0 1 0 42 0 a21 12 0 1 0 -42 0';
const glassWindow='M1250 579 C1520 619 1796 771 1960 925 V1931 Q1664 2198 1250 2277Z';
const jamb='M3897 1014 L3898 988 Q3920 891 3962 748 Q4011 608 4099 471 V2646 L4063 2612 V2236 L3914 2251 L3897 2242Z';
const flush='M2984 1590 L3056 1603 V1675 L2984 1654Z';
const soap='M3220 1746 L3222 1687 Q3223 1672 3237 1668 L3230 1638 L3243 1629 L3241 1665 Q3259 1671 3258 1686 L3257 1748 Q3242 1757 3220 1746Z';
const bottles='M2668 1593 V1552 Q2668 1543 2675 1537 V1529 L2683 1527 L2684 1536 Q2690 1540 2690 1557 L2690 1594Z M2706 1590 V1553 Q2706 1543 2712 1537 L2713 1528 L2720 1526 L2721 1536 Q2726 1540 2726 1552 L2726 1590Z';
const paneL='M2260 1151 L2270 1147 L2426 1212 L2426 1891 L2276 2000 H2259Z';
const paneR='M2599 1158 Q2600 1150 2609 1152 Q2743 1166 2892 1191 L2893 1876 L2604 1995 Q2599 1996 2599 1990Z';
// Paths use strips to preserve the view through the glass.
const screen='M2260 1151 L2270 1147 L2426 1212 L2426 1891 L2276 2000 H2259Z '+
  'M2276 1164 L2412 1217 V1382 L2276 1369Z M2276 1377 L2412 1389 V1562 L2276 1598Z '+
  'M2276 1608 L2413 1569 V1731 L2276 1805Z M2276 1817 L2413 1741 V1883 L2276 1982Z '+
  'M2599 1158 Q2600 1150 2609 1152 Q2743 1166 2892 1191 L2893 1940 L2759 1969 L2604 1995 Q2599 1996 2599 1990Z '+
  'M2615 1167 Q2740 1178 2879 1199 V1378 L2615 1369Z M2615 1378 L2879 1385 V1576 L2615 1597Z '+
  'M2615 1605 L2879 1583 V1764 L2615 1801Z M2615 1811 L2879 1772 V1931 L2758 1955 L2615 1979Z '+
  'M3217 1259 L3238 1264 L3237 1627 L3225 1636 L3226 1270 L3217 1268Z';
// Keep overlapping subpaths separate. An even-odd compound path erases
// the hose at the two couplings and cuts the bracket out of the head.
const rainHead='M2550.9 1212 Q2570 1196 2601 1197.8 C2633 1197.3 2642.2 1199 2641.4 1211 Q2638.5 1224 2599 1223.2 C2576 1224 2564 1225 2550.9 1212Z';
const bracket='M2564.8 1231.6 C2566 1218 2586 1218 2587.4 1231.4 C2587.4 1243 2564 1243.8 2564.8 1231.6Z';
const handset='M2500 1467 Q2505 1463.8 2510.4 1465 Q2511.5 1475 2508.5 1498 L2508 1529 Q2512 1538 2505.4 1549.4 H2502 Q2494 1539 2498.6 1530 L2501.4 1529 L2501 1498 Q2499 1488 2500 1467Z';
const hose='M2502.5 1546 C2503 1612 2508.4 1678 2528.7 1740 '+
  'C2534.4 1761.5 2557.4 1759.3 2565.2 1740 C2570.8 1724.5 2575.3 1694 2578.8 1660 '+
  'C2580.7 1634 2579.5 1602 2578.6 1580 L2575 1580 '+
  'C2576.2 1608 2576.4 1636 2574.6 1659.7 C2571.3 1691.5 2567 1724.2 2561.4 1738.4 '+
  'C2554.5 1755.4 2537.6 1756.6 2532.4 1739 C2512.4 1676 2506.6 1612 2505.9 1546Z';
const mixer='M2558.5 1570 C2558.5 1561 2567 1553.5 2576 1553.5 C2584 1553.5 2590 1561.5 2590 1569 C2590 1588.5 2558.5 1588 2558.5 1570Z';
const shower=[rainHead,bracket,handset,hose,mixer];
const drain='M2373 1888 Q2520 1886 2698 1861 L2700 1866 Q2529 1888 2374 1892Z';
const tray='M'+perimeter+' L'+run(2880,entrance,trayFront)+'Z';
const rim='M2757 1925 Q2757 1910 2771 1905 C2823 1890 2923 1862 2963 1859 L2965 1904 L2980 1916 L2977 1955 Q2894 1987 2851 1994 Q2795 1999 2758 1940Z';
const bowl='M2757 1925 Q2757 1910 2771 1905 C2823 1890 2923 1862 2963 1859 L2980 1916 L2977 2029 Q2913 2052 2870 2057 Q2814 2061 2785 2025 Q2760 1996 2758 1965Z';
const vanity='M2977 1917 L2977 1903 C3205 2026 3445 2093 3700 2110 L3749 1920 L3749 2137 Q3737 2220 3704 2359 L3691 2359 V2371 C3410 2355 3160 2275 2974 2156Z';
const basin='M2964 1810 Q3107 1768 3222 1724 Q3446 1772 3755 1795 L3749 1920 L3706 2119 C3452 2104 3196 2026 2962 1900Z';
// The rear of the spout meets its reflection on the bottom mirror rail.
// Protect the narrow neck between them when compositing a wall finish.
const tapNeck='M3455 1660 L3462 1654 L3464 1674 L3458 1679Z';
const tap='M3431 1788 L3432 1712 L3397 1730 L3367 1724 V1708 L3429 1681 L3422 1664 L3456 1657 L3461 1678 L3464 1787 Q3455 1798 3431 1788Z M3459.5 1651 L3490 1636 L3494 1632.8 Q3513 1633.6 3531.6 1631.3 C3525 1652.7 3517 1657.7 3488.5 1669.3 L3460.5 1670Z';

export const suiteCeiling=[[roof+' V0 H0Z',mirrorTop],[spots]];
export const geometry={
  'shower-tray':[[tray],[bowl,screen]],
  'shower-tap':[shower,[screen]],
  'shower-screen':[[screen],[bowl,basin]],
  toilet:[[bowl],[basin,vanity,rim]],
  'toilet-seat':[[rim],[basin,vanity]],
  'bath-furniture':[[vanity],[basin]],
  basin:[[basin],[tap,soap]],
  'basin-tap':[[tap],[]],
};
export const glass=[paneL,paneR];
export const walkIn={roof,openTray:tray,screen,bowl,basin,rainHead,bracket,handset,hose,mixer};

// The original linear drain remains visible only on the tiled floor.
// A selected tray has its own waste and covers the full channel.
export function gridOcclusion(rect){
  return matte([screen,drain],[],rect);
}
export function drainCoverage(x,y,luma){
  return y>1850 && y<1900 && x>=2370 && x<=2704
    ? Math.max(0,Math.min(1,(95-luma)/75)) : 0;
}
export async function outlines(open=false){
  const removed=open?[]:[screen,bottles];
  const occlusion=[...shower,bowl,basin,vanity,soap,flush,tap,jamb];
  // Generate tile coordinates through the whole shower. Cut out the
  // original frame and drain only at the final compositing step.
  const floor=await matte([lower+' V2880 H0Z'],occlusion);
  // The full return from the rear corner to the window is tiled.
  const wall=await matte([roof+' V2880 H0Z'],[lower+' V2880 H0Z',glassWindow,mirror,tapNeck,...removed,...occlusion]);
  const mirrorFace=open?reflected.replace(/L3237 1625.*$/, 'L3218 1637Z'):reflected;
  const reflection=await matte([mirrorFace],[reflectedWindow,...removed,tap,tapNeck]);
  for(let i=0;i<wall.length;i++)wall[i]=Math.min(255-floor[i],wall[i]+reflection[i]);
  return {floor,wall,reflection};
}
