// Called by the tga-publish function after an edition is published, corrected
// or withdrawn, so cached pages, share images and the sitemap refresh at once
// instead of waiting for their revalidate timers.
// Auth: "Authorization: Bearer <REVALIDATE_SECRET>". The same secret must be
// set in Vercel (project env) and in Supabase (edge function secret).
import { timingSafeEqual } from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';

export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

function authorised(request) {
  const secret = process.env.REVALIDATE_SECRET || '';
  const header = request.headers.get('authorization') || '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!secret || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request) {
  if (!process.env.REVALIDATE_SECRET) {
    return Response.json({ error: 'revalidate_not_configured' }, { status: 503, headers: noStore });
  }
  if (!authorised(request)) {
    return Response.json({ error: 'unauthorised' }, { status: 401, headers: noStore });
  }
  // The site is small, so refresh everything: listings data, every page,
  // every share image and the sitemap. Each page re-renders on its next visit.
  revalidateTag('articles');
  revalidatePath('/', 'layout');
  revalidatePath('/sitemap.xml');
  return Response.json({ revalidated: true, at: new Date().toISOString() }, { headers: noStore });
}
