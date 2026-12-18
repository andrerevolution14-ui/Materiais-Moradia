import { connection } from 'next/server';
import './globals.css';
import './visit.css';

const title = 'Domaine XXV — Escolha de materiais';
const description =
  'Percorra a moradia em 360° e escolha os acabamentos de cada divisão em Oliveirinha, Aveiro.';
const share = '/domaine-xxv-materiais.jpg';
const base = process.env.SITE_URL || 'https://materiais-moradia-liart.vercel.app';

export const metadata = {
  metadataBase: new URL(base),
  applicationName: 'Materiais',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Materiais', statusBarStyle: 'black-translucent' },
  other: { 'mobile-web-app-capable': 'yes', 'apple-mobile-web-app-capable': 'yes' },
  title,
  description,
  referrer: 'no-referrer',
  icons: {
    icon: [
      { url: '/favicon.ico?v=2', sizes: '16x16 32x32 48x48 64x64' },
      { url: '/icon.svg?v=2', type: 'image/svg+xml', sizes: 'any' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png?v=2', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    locale: 'pt_PT',
    siteName: 'Domaine XXV',
    title,
    description,
    images: [
      {
        url: share,
        width: 1200,
        height: 630,
        alt: 'Amostras de mármore, carvalho, latão e pedra escura',
      },
    ],
  },
  twitter: { card: 'summary_large_image', title, description, images: [share] },
};
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#201e1c',
};
export default async function RootLayout({ children }) {
  // The CSP authorises the scripts of this particular HTML response.
  await connection();
  return (
    <html lang="pt-PT">
      <body>{children}</body>
    </html>
  );
}
