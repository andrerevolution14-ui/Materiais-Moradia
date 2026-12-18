'use client';
import {useEffect, useRef, useState} from 'react';
import {panoramaLens,project} from '../lib/panoramaLens';
export {project};

/* Visualizador 360° equiretangular em WebGL.
   Convenção (igual à visita): yaw 0 = centro da imagem, positivo para a direita; pitch positivo para cima; ângulos em radianos.
   `source` é uma imagem ou um canvas (a composição com os materiais); `version` força o reenvio da textura quando o canvas muda. */
const VS = `attribute vec2 p;varying vec2 s;void main(){s=p;gl_Position=vec4(p,0.,1.);}`;
/* Amostragem bicúbica (Catmull-Rom, 9 leituras) em vez da bilinear, e um ligeiro reforço de nitidez:
   os panoramas têm pouca resolução para 360°, por isso cada píxel é ampliado e a bilinear deixa tudo desfocado. */
const FS = `precision highp float;varying vec2 s;uniform sampler2D t;uniform float yaw,pitch,tx,ty,shift;uniform vec3 balance;uniform vec2 ts;
vec3 samplePano(vec2 uv){return texture2D(t,vec2(fract(uv.x),clamp(uv.y,.5/ts.y,1.-.5/ts.y))).rgb;}
vec3 cr(vec2 uv){vec2 sp=uv*ts,t1=floor(sp-.5)+.5,f=sp-t1;
vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2;
vec2 p0=(t1-1.)/ts,p3=(t1+2.)/ts,p12=(t1+w2/w12)/ts;
vec3 r=samplePano(vec2(p0.x,p0.y))*w0.x*w0.y+samplePano(vec2(p12.x,p0.y))*w12.x*w0.y+samplePano(vec2(p3.x,p0.y))*w3.x*w0.y
+samplePano(vec2(p0.x,p12.y))*w0.x*w12.y+samplePano(vec2(p12.x,p12.y))*w12.x*w12.y+samplePano(vec2(p3.x,p12.y))*w3.x*w12.y
+samplePano(vec2(p0.x,p3.y))*w0.x*w3.y+samplePano(vec2(p12.x,p3.y))*w12.x*w3.y+samplePano(vec2(p3.x,p3.y))*w3.x*w3.y;return r;}
void main(){vec3 r=vec3(s.x*tx,s.y*ty+shift,1.);float cp=cos(pitch),sp=sin(pitch),cy=cos(yaw),sy=sin(yaw);
float l=cp*r.y+sp*r.z,h=-sp*r.y+cp*r.z,c=cy*r.x+sy*h,f=-sy*r.x+cy*h;float n=length(vec3(c,l,f));
vec2 uv=vec2(fract(.5+atan(c,f)/6.2831853),.5-asin(clamp(l/n,-1.,1.))/3.1415927);
vec3 a=cr(uv);vec2 d=1./ts;vec3 b=(samplePano(uv+vec2(d.x,0.))+samplePano(uv-vec2(d.x,0.))+samplePano(uv+vec2(0.,d.y))+samplePano(uv-vec2(0.,d.y)))*.25;
vec3 rgb=clamp((a+clamp((a-b)*.12,vec3(-.018),vec3(.018)))*balance,0.,1.);
float lo=min(min(rgb.r,rgb.g),rgb.b),hi=max(max(rgb.r,rgb.g),rgb.b);
float white=smoothstep(.43,.82,lo)*(1.-smoothstep(.10,.285,hi-lo));
gl_FragColor=vec4(mix(rgb,vec3(dot(rgb,vec3(.25,.65,.1))),white),1.);}`;
/* Zoom máximo (campo de visão mínimo, em graus): 80 com os panoramas pequenos (1774×887), que abaixo disso ficam desfocados;
   quem usa as versões HD passa minFov mais baixo. */
const MIN_FOV = 80;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export default function Pano({source, version = 0, onPaint, view: initial, target, locked = false, minFov = MIN_FOV, insetPanel = false, hotspots = [], onHotspot, labelFor, points = [], onPoint, className, children, exportName}) {
  const ready = !!source;
  const uploaded=useRef(null), onPaintRef=useRef(onPaint);
  onPaintRef.current=onPaint;
  const [exporting,setExporting] = useState(false), [exportError,setExportError] = useState(false);
  const [photo,setPhoto] = useState(null), preview = useRef(null);
  useEffect(() => {
    if (!photo) return;
    preview.current.showModal();
    return () => URL.revokeObjectURL(photo.url);
  }, [photo]);
  const host = useRef(null), canvas = useRef(null), gl = useRef(null), view = useRef({yaw: 0, pitch: 0, fov: 100}), raf = useRef(0), anim = useRef(0), minF = useRef(minFov), lock = useRef(locked);
  const maxF = useRef(118);
  minF.current = minFov; lock.current = locked;
  const [, tick] = useState(0), [size, setSize] = useState([1, 1]), [contextVersion, setContextVersion] = useState(0), [renderError, setRenderError] = useState('');
  const redraw = () => { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(() => { draw(); tick(n => n + 1); }); };

  function draw() {
    const g = gl.current, c = canvas.current; if (!g || !c) return;
    const w = c.width, h = c.height, v = view.current;
    const lens = panoramaLens(v,w,h);
    g.viewport(0, 0, w, h); g.uniform1f(g.u.yaw, v.yaw); g.uniform1f(g.u.pitch,lens.pitch);
    g.uniform1f(g.u.tx,lens.tx); g.uniform1f(g.u.ty,lens.ty); g.uniform1f(g.u.shift,lens.shift);
    g.uniform3fv(g.u.balance,v.balance || [1,1,1]);
    g.drawArrays(g.TRIANGLES, 0, 6);
    if(uploaded.current!==null && !g.isContextLost()){
      onPaintRef.current?.(uploaded.current);
      uploaded.current=null;
    }
  }

  useEffect(() => {
    const c = canvas.current, g = c.getContext('webgl', {antialias: false, alpha: false, preserveDrawingBuffer: false});
    if (!g) { setRenderError('Não foi possível iniciar a vista 360° neste navegador.'); return; }
    let pr, b, tex, ro;
    const shaders = [];
    const lost = e => { e.preventDefault(); setRenderError('A recuperar a vista 360°…'); cancelAnimationFrame(raf.current); cancelAnimationFrame(anim.current); };
    const restored = () => setContextVersion(v => v + 1);
    c.addEventListener('webglcontextlost', lost); c.addEventListener('webglcontextrestored', restored);
    try {
      const sh = (type, src) => {
        const shader = g.createShader(type); shaders.push(shader); g.shaderSource(shader, src); g.compileShader(shader);
        if (!g.getShaderParameter(shader, g.COMPILE_STATUS)) throw new Error('Não foi possível preparar a vista 360°.');
        return shader;
      };
      pr = g.createProgram(); g.attachShader(pr, sh(g.VERTEX_SHADER, VS)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(pr);
      if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw new Error('Não foi possível preparar a vista 360°.');
      g.useProgram(pr);
      b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), g.STATIC_DRAW);
      const a = g.getAttribLocation(pr, 'p'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
      g.u = Object.fromEntries(['yaw', 'pitch', 'tx', 'ty', 'ts', 'shift', 'balance'].map(k => [k, g.getUniformLocation(pr, k)]));
      tex = g.createTexture(); g.bindTexture(g.TEXTURE_2D, tex);
      [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]].forEach(([k, v]) => g.texParameteri(g.TEXTURE_2D, k, v));
      // A valid 1×1 texture prevents incomplete-texture errors before the image arrives.
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([18, 18, 18, 255])); g.uniform2f(g.u.ts, 1, 1);
      gl.current = g; setRenderError('');
      const max = g.getParameter(g.MAX_RENDERBUFFER_SIZE);
      const resize = () => {
        const r = host.current.getBoundingClientRect();
        const d = Math.min(devicePixelRatio || 1, Math.sqrt(8388608 / Math.max(1,r.width*r.height)), max / Math.max(r.width, r.height, 1));
        c.width = Math.max(1, r.width * d | 0); c.height = Math.max(1, r.height * d | 0); setSize([r.width, r.height]); redraw();
      };
      ro = new ResizeObserver(resize); ro.observe(host.current); resize();
    } catch { setRenderError('Não foi possível apresentar a vista 360°. Atualize a página ou use outro navegador.'); }
    return () => {
      ro?.disconnect(); cancelAnimationFrame(raf.current); cancelAnimationFrame(anim.current); gl.current = null;
      c.removeEventListener('webglcontextlost', lost); c.removeEventListener('webglcontextrestored', restored);
      if (tex) g.deleteTexture(tex); if (b) g.deleteBuffer(b); if (pr) g.deleteProgram(pr); shaders.forEach(s => g.deleteShader(s));
    };
  }, [contextVersion]);

  useEffect(() => {
    const g = gl.current; if (!g || g.isContextLost()) return;
    // Keep the previous frame behind the loading veil until the new room is ready.
    uploaded.current=null;
    if (!source) return;
    try {
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source);
      if (g.getError() !== g.NO_ERROR) throw new Error('A imagem excede a memória disponível. Volte a abrir a vista.');
      g.uniform2f(g.u.ts, source.width || source.naturalWidth, source.height || source.naturalHeight); uploaded.current=version; setRenderError(''); redraw();
    } catch { setRenderError('Não foi possível apresentar a vista 360°. Atualize a página ou use outro navegador.'); }
  }, [source, version, contextVersion]);
  useEffect(() => { if (initial && ready) { maxF.current=118; view.current = {...initial}; redraw(); } }, [initial,ready]);

  /* Normalmente a câmara só roda. Elementos que ocupam toda a altura
     podem definir fit para enquadrar o conjunto no espaço disponível. */
  useEffect(() => {
    const c = canvas.current; if (!target || !c || !ready) return;
    const r = host.current.getBoundingClientRect(), W = r.width || 1, H = r.height || 1;
    const drawer = host.current.parentElement?.querySelector('.drawer')?.getBoundingClientRect();
    const inset = drawer && drawer.left < r.right && drawer.top < r.bottom
      ? (drawer.width < W * .7 ? {right: r.right - drawer.left} : {bottom: r.bottom - drawer.top}) : {};
    const ri = inset.right || 0;
    const top = host.current.parentElement?.querySelector('.topbar')?.getBoundingClientRect();
    const ti = top ? Math.max(0, top.bottom - r.top) + 12 : 0;
    const bi = (inset.bottom || 0) + 68;
    const k = Math.min(1, W / H / 1.4473684);
    const fov = view.current.fov, tx = Math.tan(fov * Math.PI / 360) * k, ty = tx * H / W;
    // Ao editar o chão com o painel inferior, manter a zona entre as peças à vista.
    const minPitch = target.part === 'floor-wet' && inset.bottom ? -1.5 : -1.3;
    const pitchOffset = Math.atan((bi - ti) / H * ty);
    const to = target.fit ? target.fit(W,H,ri) : {yaw: target.yaw + Math.atan(ri / W * tx), pitch: clamp(target.pitch - pitchOffset, minPitch, 1.3), fov};
    // On wide screens allow the user to zoom back out to the fitted view.
    maxF.current = Math.max(118, to.fov);
    const from = {...view.current}, dy = wrap(to.yaw - from.yaw), t0 = performance.now(), D = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 700;
    const step = now => {
      const e = Math.min(1, (now - t0) / D), s = e < 0.5 ? 4 * e * e * e : 1 - (-2 * e + 2) ** 3 / 2;
      view.current = {...from, yaw: wrap(from.yaw + dy * s), pitch: from.pitch + (to.pitch - from.pitch) * s, fov: from.fov + (to.fov - from.fov) * s};
      draw(); tick(n => n + 1);
      if (e < 1) anim.current = requestAnimationFrame(step);
    };
    cancelAnimationFrame(anim.current); anim.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(anim.current);
  }, [target, ready, size[0], size[1]]);

  /* Arrastar para olhar, roda e pinça para aproximar, setas no teclado. */
  useEffect(() => {
    const el = canvas.current, pts = new Map(); let last = null, pinch = null;
    const look = (dx, dy) => { if (lock.current) return; const v = view.current, k = v.fov / 100 * 0.005; v.yaw = wrap(v.yaw - dx * k); v.pitch = clamp(v.pitch + dy * k, Math.min(-1.3,v.pitch), 1.3); redraw(); };
    const zoom = f => { if (lock.current) return; const v = view.current; v.fov = clamp(v.fov * f, minF.current, maxF.current); redraw(); };
    const down = e => { cancelAnimationFrame(anim.current); el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = [e.clientX, e.clientY]; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } };
    const move = e => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; }
      look(e.clientX - last[0], e.clientY - last[1]); last = [e.clientX, e.clientY];
    };
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; const p = [...pts.values()][0]; last = p || null; };
    const wheel = e => { e.preventDefault(); cancelAnimationFrame(anim.current); zoom(Math.exp(e.deltaY * 0.001)); };
    const key = e => { cancelAnimationFrame(anim.current); const m = {ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30]}[e.key]; if (m) { e.preventDefault(); look(...m); } else if (e.key === '+' || e.key === '=') zoom(0.9); else if (e.key === '-') zoom(1.1); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', wheel, {passive: false}); el.addEventListener('keydown', key);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('wheel', wheel); el.removeEventListener('keydown', key); };
  }, []);

  const [w, h] = size;
  const changeZoom = factor => { cancelAnimationFrame(anim.current); view.current.fov = clamp(view.current.fov * factor, minF.current, maxF.current); redraw(); };
  const reset = () => { cancelAnimationFrame(anim.current); maxF.current=118; view.current = {...initial}; redraw(); };
  function downloadView() {
    if (!gl.current || !ready || !exportName || exporting) return;
    setExporting(true); setExportError(false);
    // Draw and copy in the same frame. The WebGL context can discard its
    // back buffer after presentation and never needs to retain extra copies.
    try {
      draw();
      canvas.current.toBlob(blob => {
        setExporting(false);
        if (!blob) { setExportError(true); return; }
        setPhoto({url:URL.createObjectURL(blob), name:exportName+'.jpg'});
      },'image/jpeg',.96);
    } catch { setExportError(true); setExporting(false); }
  }
  return <div ref={host} className={'pano ' + (className || '')}>
    <canvas ref={canvas} tabIndex={0} aria-label="Vista 360°: arraste para olhar em redor" data-panorama-width={source?.width || source?.naturalWidth || 0}/>
    {renderError && <div className="pano-error" role="alert">{renderError}</div>}
    {exportName && !renderError && <button className="download-view" disabled={exporting} onClick={downloadView}>
      {exportError ? 'Tentar novamente' : exporting ? 'A preparar…' : 'Guardar imagem'}
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
    </button>}
    {photo && <dialog ref={preview} className="view-photo" aria-label="Imagem da visita"
      onClose={()=>setPhoto(null)} onKeyDown={e=>e.stopPropagation()}>
      <img src={photo.url} alt="Enquadramento da divisão sem controlos"/>
      <div>
        <button onClick={()=>preview.current.close()}>Voltar à visita</button>
        <a className="btn" href={photo.url} download={photo.name}>Descarregar JPG</a>
      </div>
    </dialog>}
    <div className={'pano-controls' + (insetPanel ? ' panel-open' : '')} role="group" aria-label="Controlos da vista">
      <button onClick={reset} aria-label="Voltar à vista geral">Vista geral</button>
      <span className="control-divider"/>
      <button onClick={() => changeZoom(1.12)} disabled={view.current.fov >= maxF.current-.1} aria-label="Afastar">−</button>
      <button onClick={() => changeZoom(1 / 1.12)} disabled={view.current.fov <= minFov + .1} aria-label="Aproximar">+</button>
    </div>
    <div className="hotspots">{hotspots.map(s => { const p = project(view.current, w, h, s.yaw, s.pitch); return p && <button key={s.target} className="hotspot" style={{left: p.x, top: p.y}} onClick={() => onHotspot?.(s.target)} aria-label={labelFor?.(s.target) || 'Ir'}><i/><span>{labelFor?.(s.target)}</span></button>; })}</div>
    <div className="hotspots">{points.map(s => { const p = project(view.current, w, h, s.yaw, s.pitch); return p && <button key={s.key} data-part={s.key} className={'matpoint' + (s.active ? ' on' : '')} style={{left: p.x, top: p.y}} onClick={() => onPoint?.(s.key)} aria-label={s.label}><i style={{background: s.color || undefined}}/><span>{s.label}</span></button>; })}</div>
    {children}
  </div>;
}
