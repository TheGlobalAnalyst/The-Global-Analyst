// Share image for LinkedIn, X and messengers: logo, "The Sahel Brief",
// the article's label and headline on a white card with the red rule.
import { ImageResponse } from 'next/og';

export const OG_SIZE = { width: 1200, height: 630 };
const LOGO = 'https://www.theglobalanalyst.com/logo.png';

async function logoData() {
  try {
    const r = await fetch(LOGO, { cache: 'force-cache' });
    if (!r.ok) return null;
    const b64 = Buffer.from(await r.arrayBuffer()).toString('base64');
    return `data:image/png;base64,${b64}`;
  } catch { return null; }
}

export async function ogCard({ kicker = '', title = 'The Sahel Brief', subtitle = '' } = {}) {
  const logo = await logoData();
  const size = title.length > 90 ? 52 : title.length > 60 ? 62 : 72;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#ffffff', fontFamily: 'serif' }}>
        <div style={{ height: 14, background: '#d90000', display: 'flex' }} />
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '48px 72px 52px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
            {logo && <img src={logo} width={84} height={84} />}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 40, fontWeight: 700, color: '#121212' }}>The Sahel Brief</div>
              <div style={{ fontSize: 20, color: '#686868', letterSpacing: 3, textTransform: 'uppercase', fontFamily: 'sans-serif' }}>The Global Analyst</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1 }}>
            {kicker && <div style={{ fontSize: 24, fontWeight: 700, color: '#d90000', letterSpacing: 3, textTransform: 'uppercase', fontFamily: 'sans-serif', marginBottom: 18 }}>{kicker}</div>}
            <div style={{ fontSize: size, fontWeight: 700, color: '#121212', lineHeight: 1.08, letterSpacing: -1 }}>{title}</div>
            {subtitle && <div style={{ fontSize: 28, color: '#333333', marginTop: 20 }}>{subtitle}</div>}
          </div>
          <div style={{ fontSize: 22, color: '#686868', fontFamily: 'sans-serif' }}>theglobalanalyst.com</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
