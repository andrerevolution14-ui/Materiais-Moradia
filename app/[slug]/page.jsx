import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import SessionApp from '../../components/SessionApp';
import { sessionSlug } from '../../lib/sessionAddress';
import { isAdmin } from '../../lib/server/auth';
import { isShown, SHOWN, panoUrl } from '../../lib/scenes';
export const metadata = {
  title: 'Domaine XXV — A sua seleção de materiais',
  robots: { index: false, follow: false },
};
export default async function Page({ params, searchParams }) {
  const { slug: address } = await params;
  const slug = sessionSlug(address);
  if (!slug) notFound();
  // Only the consultant's “Abrir vista” action opens a specific request.
  const { pedido } = await searchParams;
  if (address !== slug)
    redirect('/' + slug + (isShown(pedido) ? '?pedido=' + encodeURIComponent(pedido) : ''));
  const requestScene = isShown(pedido) && isAdmin({ headers: await headers() }) ? pedido : null;
  const src = panoUrl(requestScene ?? SHOWN[0].id).replace('/pano/', '/pano/hd/');
  return (
    <>
      <link
        rel="preload"
        as="image"
        type="image/webp"
        href={src}
        crossOrigin="anonymous"
        fetchPriority="high"
      />
      <SessionApp key={slug} slug={slug} requestScene={requestScene} />
    </>
  );
}
