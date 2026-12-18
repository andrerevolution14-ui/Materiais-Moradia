'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo } from 'react';
import Casa3D from '../../components/Casa3D';
import { modelView } from '../../lib/modelView';

function View() {
  const query = useSearchParams();
  const { cutY, focus } = useMemo(() => modelView(query), [query]);
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Casa3D cutY={cutY} focus={focus} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="center">A preparar o modelo 3D…</div>}>
      <View />
    </Suspense>
  );
}
