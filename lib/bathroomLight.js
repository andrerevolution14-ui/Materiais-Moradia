import {wcParts} from './wcSocial.js';

// White china picks up a stronger tungsten cast in the original suite than
// in the other rooms. Correct only the ceramic, keeping the original light
// and protecting the counter, metal fittings, tiles and their shadows.
const pieces={
  banho_suite:[
    [2756,1858,224,205,'M2757 1925 Q2757 1910 2771 1905 C2823 1890 2923 1862 2963 1859 L2963 1901 L2977 1912 L2974 2029 Q2913 2052 2870 2057 Q2814 2061 2785 2025 Q2760 1996 2758 1965Z'],
    [2960,1720,800,400,'M2964 1810 Q3107 1768 3222 1724 Q3446 1772 3755 1795 L3749 1920 L3706 2119 C3452 2104 3196 2026 2962 1900Z'],
  ],
  wc_social:['toilet','basin'].map(id=>[...wcParts[id].rect,wcParts[id].path]),
  wc_f2:[
    [2750,1810,270,218,'M2756 1848 L2848 1823 L2854 1823 L2867 1828 L2894 1821 C2912 1836 3008 1862 3013 1885 C3005 1973 2993 1975 2930 2013 C2893 2021 2799 1981 2782 1961 Q2758 1927 2756 1848Z'],
    [2268,1710,320,149,'M2270 1753 C2271 1733 2354 1719 2462 1716 C2532 1713 2586 1728 2582 1745 C2571 1801 2528 1829 2462 1838 C2346 1858 2296 1831 2270 1753Z'],
  ],
};

export function neutralPorcelain(data){
  for(let i=0;i<data.length;i+=4){
    const r=data[i],g=data[i+1],b=data[i+2];
    const y=.25*r+.65*g+.10*b;
    const weight=.94*Math.max(0,Math.min(1,(y-63)/70,(95-(r-b))/30));
    for(let k=i;k<i+3;k++)data[k]+=weight*(y-data[k]);
  }
}
export function balanceBathroom(ctx,scene){
  if(!pieces[scene])return;
  const sx=ctx.canvas.width/5760,sy=ctx.canvas.height/2880;
  const region=document.createElement('canvas');
  for(const [x,y,w,h,outline] of pieces[scene]){
    const left=Math.floor(x*sx),top=Math.floor(y*sy);
    region.width=Math.ceil(w*sx)+1;
    region.height=Math.ceil(h*sy)+1;
    const pixels=ctx.getImageData(left,top,region.width,region.height);
    neutralPorcelain(pixels.data);
    region.getContext('2d').putImageData(pixels,0,0);
    ctx.save();
    ctx.scale(sx,sy);
    ctx.clip(new Path2D(outline));
    ctx.resetTransform();
    ctx.drawImage(region,left,top);
    ctx.restore();
  }
  region.width=region.height=1;
}
