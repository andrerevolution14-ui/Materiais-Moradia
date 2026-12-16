// Coordinates are measured along each projected panel. Paint into its native
// alpha buffer, before masking foreground porcelain and the vanity.
export function glassDetail(style,over,u,v,head,foot,width){
  if(u<0||u>1||head<0||foot<0)return;
  const bell=x=>Math.exp(-x*x);
  const dark=[47,54,51], light=[255,251,242];
  if(style==='canelado'){
    const a=2*Math.PI*37*u;
    const gain=.5+.5*Math.cos(a);
    over([188,196,186],.24+.17*gain);
    over(dark,.23*bell((Math.cos(a)+.72)/.28));
    over(light,(.16+.19*(1-v))*bell((Math.sin(a)-.9)/.24));
    over(light,.12*bell((u-.34)/.17));
  }
  if(style!=='correr')return;
  // Separation of the two leaves, including a slightly darker overlap.
  if(u>.46&&u<.54)over([69,94,89],.135);
  for(const z of [.46,.54]){
    const d=(u-z)*width;
    over(dark,.84*bell(d/1.5));
    over(light,.68*bell((d-1.6)/.75));
  }
  const metal=(d,w)=>{
    if(Math.abs(d)>w+1)return;
    const k=d/w;
    const l=118+70*Math.cos(4*k)+60*bell((k+.48)/.15)-60*bell((k-.45)/.26)+18*Math.cos(14*u+9*v);
    over([l,l+2,l+1],Math.min(1,w+1-Math.abs(d)));
  };
  metal(head-8,7);
  metal(foot-3,2);
  metal(u*width-4,4);
  metal((1-u)*width-4,4);
  const x=(u-.133)*width,y=(v-.52)*(head+foot),cy=Math.max(0,Math.abs(y)-59);
  for(const end of [-48,48]){
    const r=Math.hypot(x-4,y-end);
    if(r<10)over(r>7?dark:light,Math.min(1,10-r)*.89);
  }
  if(cy<5.4){
    over(dark,.25*bell((x+4)/6));
    metal(x,Math.sqrt(30-cy*cy)||0);
  }
}
