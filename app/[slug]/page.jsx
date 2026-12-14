import {notFound} from 'next/navigation';
import {headers} from 'next/headers';
import SessionApp from '../../components/SessionApp';
import {SLUG,RESERVED} from '../../lib/server/http';
import {isAdmin} from '../../lib/server/auth';
import {isShown} from '../../lib/scenes';
export const metadata={title:'Domaine XXV — A sua seleção de materiais',robots:{index:false,follow:false}};
export default async function Page({params,searchParams}) {
  const {slug}=await params;
  if(!SLUG.test(slug)||RESERVED.has(slug))notFound();
  // Only the consultant's “Abrir vista” action opens a specific request.
  const {pedido}=await searchParams;
  const requestScene=isShown(pedido) && isAdmin({headers:await headers()}) ? pedido : null;
  return <SessionApp key={slug} slug={slug} requestScene={requestScene}/>;
}
