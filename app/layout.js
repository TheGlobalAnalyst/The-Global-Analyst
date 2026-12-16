import './globals.css';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { Analytics } from '@vercel/analytics/next';

export const metadata = {
  metadataBase: new URL('https://www.theglobalanalyst.com'),
  title: {
    default: 'The Global Analyst',
    template: '%s | The Global Analyst'
  },
  description: 'The Sahel Brief: a daily AI-powered briefing on Mali, Burkina Faso, Niger, Mauritania, Chad and Sudan, with every source linked.',
  icons: {
    icon: [
      { url: '/tga-favicon-v2.ico', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
      { url: '/tga-favicon-v2-32.png', sizes: '32x32', type: 'image/png' }
    ],
    shortcut: '/tga-favicon-v2.ico',
    apple: [{ url: '/tga-apple-icon-v2.png', sizes: '180x180', type: 'image/png' }]
  },
  openGraph: {
    title: 'The Global Analyst',
    description: 'The Sahel Brief: a daily AI-powered briefing on Mali, Burkina Faso, Niger, Mauritania, Chad and Sudan, with every source linked.',
    type: 'website',
    url: 'https://www.theglobalanalyst.com'
  }
};

export default function RootLayout({children}){
  return (
    <html lang="en">
      <body>
        <Header/>
        {children}
        <Footer/>
        <Analytics/>
      </body>
    </html>
  );
}
