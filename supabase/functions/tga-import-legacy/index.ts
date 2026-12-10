// One-off import of every publicly readable article from the old TGA DEV
// project into the clean `articles` table. It reads the old project only
// through its public (anon) key, so it can copy nothing that is not already
// public, and it maps rows with the website's own mappers, so the imported set
// matches what the live site shows today. It refuses to run twice unless
// called with {"force": true}. Delete this function after the import.
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { approvedHARows } from './lib/ha-publications.mjs';
import { approvedV0Rows } from './lib/v0-publications.mjs';
import { approvedV2Rows } from './lib/v2-publications.mjs';
import { approvedPythonRows } from './lib/python-publications.mjs';
import { placement } from './integration/gateway/editorial.mjs';

const OLD_URL = 'https://yugoifzlhfubxefawqqs.supabase.co';
const OLD_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl1Z29pZnpsaGZ1YnhlZmF3cXFzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAzMjE3MzQsImV4cCI6MjEwNTg5NzczNH0.CzaKXIpjh8TPApXnXEtNB1tyXRefTbrt9iPMOXSy4eY';
const CUTOFF = Date.parse('2026-11-04T20:14:31.901Z');
const VERIFIED = ['verified', 'corrected', 'verified_with_corrections', 'verified_corrected'];
const GENRES = ['news', 'analysis', 'feature', 'background'];

async function readAll(query: any) {
  const rows: any[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await query().range(from, from + 499);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);
const genreOf = (a: any) => {
  const g = String(a.genre || a.website_section || 'news').toLowerCase();
  return GENRES.includes(g) ? g : 'news';
};
const geo = (a: any) => a.lead_label || a.geography_label ||
  (Array.isArray(a.countries) ? a.countries.find((c: string) => c && c !== 'Sahel') : null) || 'Sahel';

Deno.serve(async (req) => {
  try {
    const body = await req.json().catch(() => ({}));
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { count } = await db.from('articles').select('slug', { count: 'exact', head: true }).neq('origin', 'claude');
    if ((count || 0) > 0 && body.force !== true) return Response.json({ status: 'already_imported', rows: count }, { status: 409 });

    const old = createClient(OLD_URL, OLD_ANON, { auth: { persistSession: false } });
    const challenger = await readAll(() => old.from('challenger_v0_articles')
      .select('slug,article,content_sha256,publication_approved,published_at').eq('publication_approved', true).order('slug'));
    const legacy = await readAll(() => old.from('public_articles').select('*')
      .eq('publication_status', 'published').eq('publication_approved', true).in('verification_state', VERIFIED).order('slug'));
    const python = await readAll(() => old.from('python_public_articles').select('article,content_sha256')
      .eq('publication_status', 'published').eq('publication_approved', true).eq('verification_state', 'source_reviewed').order('slug'));

    const raw = new Map(challenger.map((r: any) => [r.slug, r.article]));
    const before = (a: any) => Date.parse(a.published_at) < CUTOFF;
    const sets: [string, any[], boolean][] = [
      ['hyperagent', approvedHARows(challenger), true],
      ['v2', approvedV2Rows(challenger).filter(before), true],
      ['python', approvedPythonRows(python).filter(before), true],
      ['legacy', legacy.filter(before), true],
      ['v0', approvedV0Rows(challenger).filter(before), false],
    ];

    const rows = new Map<string, any>();
    const editions = new Map<string, any>();
    for (const [origin, list, listed] of sets) {
      for (const a of list) {
        if (rows.has(a.slug)) continue; // the website prefers the first source in this order
        const ha = origin === 'hyperagent' ? raw.get(a.slug) : null;
        const edition = ha ? day(ha.window_end || a.published_at) : null;
        if (edition && !editions.has(edition)) editions.set(edition, {
          edition_date: edition, status: 'published', published_at: a.published_at,
          window_start: ha?.window_start || null, window_end: ha?.window_end || null,
        });
        const { body_markdown, headline, teaser, ...rest } = a;
        rows.set(a.slug, {
          slug: a.slug, edition_date: edition,
          placement: ha ? placement(ha.editorial_role) : null,
          genre: genreOf(a), editorial_order: Number.isInteger(a.editorial_order) ? a.editorial_order : 0,
          headline, teaser: teaser || '', body_markdown,
          geography_label: geo(a), editorial_topic_label: a.editorial_topic_label || null,
          author_role_slug: a.author_role_slug || 'general-analyst', author_role: a.author_role || 'The Global Analyst',
          sources: Array.isArray(a.citations) ? a.citations : [],
          status: 'published', listed, published_at: a.published_at, origin,
          ai_disclosure: a.ai_disclosure || 'Produced by The Global Analyst’s AI-powered newsroom.',
          verification_state: a.verification_state || 'source_reviewed',
          legacy: { canonical_key: rest.canonical_key ?? null, content_sha256: rest.content_sha256 ?? null,
            website_section: rest.website_section ?? null, topics: rest.topics ?? null, countries: rest.countries ?? null,
            edition_cutoff: rest.edition_cutoff ?? null, featured: rest.featured ?? null },
        });
      }
    }

    const ed = [...editions.values()];
    for (let i = 0; i < ed.length; i += 200) {
      const { error } = await db.from('editions').upsert(ed.slice(i, i + 200), { onConflict: 'edition_date' });
      if (error) throw new Error('editions: ' + error.message);
    }
    const all = [...rows.values()];
    for (let i = 0; i < all.length; i += 100) {
      const { error } = await db.from('articles').upsert(all.slice(i, i + 100), { onConflict: 'slug' });
      if (error) throw new Error('articles: ' + error.message);
    }
    const counts = Object.fromEntries(sets.map(([o, l]) => [o, l.length]));
    await db.from('publish_log').insert({ action: 'import_legacy', outcome: { counts, imported: all.length, editions: ed.length } });
    return Response.json({ status: 'imported', imported: all.length, editions: ed.length, counts });
  } catch (e) {
    return Response.json({ status: 'error', error: String((e as Error).message || e) }, { status: 500 });
  }
});
