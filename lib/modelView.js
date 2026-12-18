// The site contains one approved GLB. The optional camera parameters are
// expressed in centimetres, using the same coordinate system as lib/views.
function point(value) {
  if (!value || value.length > 80) return null;
  const parts = value.split(',');
  if (parts.length !== 3 || parts.some((part) => !part.trim())) return null;
  const numbers = parts.map(Number);
  return numbers.every((x) => Number.isFinite(x) && Math.abs(x) <= 30000) ? numbers : null;
}

export function modelView(params) {
  const raw = params.get('cut')?.trim();
  const height = raw ? Number(raw) : NaN;
  const cutY = Number.isFinite(height) && height >= 0 && height <= 2000 ? height : null;
  const position = point(params.get('cam'));
  const target = point(params.get('look') ?? '430,250,-480');
  const focus =
    position && target && position.some((n, i) => n !== target[i]) ? { position, target } : null;
  return { cutY, focus };
}
