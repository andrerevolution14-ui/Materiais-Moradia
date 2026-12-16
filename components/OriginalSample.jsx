// Use the original photograph at the same coordinates as the 360° scene.
// Keep the full panorama out of the layout, even before the image loads.
export default function OriginalSample({sample}) {
  const {src, x, y, width} = sample;
  if (!width) return <img className="original-sample" src={src} alt=""/>;
  const height = width * .625;
  return <svg className="original-sample" aria-hidden="true" focusable="false"
    viewBox={[x-width/2, y-height/2, width, height].join(' ')} preserveAspectRatio="xMidYMid slice">
    <image href={src} width="1774" height="887"/>
  </svg>;
}
