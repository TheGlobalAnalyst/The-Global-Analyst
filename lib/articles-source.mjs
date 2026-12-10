// Clean publication source (December 2026): one `articles` table in the
// The Global Analyst Supabase project. Enabled with TGA_PUBLICATION_SOURCE=articles;
// any other value keeps the previous multi-source reader as an instant rollback.
import { createClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';

const SECTION = { news: 'News', analysis: 'Analysis', feature: 'Feature', background: 'Background' };
const DISCLOSURE = 'Produced by The Global Analyst’s AI-powered newsroom.';

export const cleanSourceEnabled = () => process.env.TGA_PUBLICATION_SOURCE === 'articles';

function client() {
  const url = process.env.TGA_SUPABASE_URL;
  const key = process.env.TGA_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('TGA_SUPABASE_URL / TGA_SUPABASE_ANON_KEY missing');
  return createClient(url, key, { auth: { persistSession: false } });
}

export function toStory(row, { listing = false } = {}) {
  const legacy = row.legacy || {};
  const words = listing ? row.body_words : String(row.body_markdown || '').split(/\s+/).length;
  return {
    canonical_key: legacy.canonical_key || row.slug,
    slug: row.slug,
    headline: row.headline,
    teaser: row.teaser,
    summary: row.teaser,
    ...(!listing && { body_markdown: row.body_markdown }),
    countries: [row.geography_label || 'Sahel'],
    topics: Array.isArray(legacy.topics) ? legacy.topics : [],
    citations: row.sources || [],
    geography_label: row.geography_label,
    lead_label: row.geography_label,
    editorial_topic_label: row.editorial_topic_label || '',
    author_role: row.author_role,
    author_role_slug: row.author_role_slug,
    reading_time_minutes: Math.max(1, Math.ceil((words || 0) / 220)),
    published_at: row.published_at,
    edition_cutoff: legacy.edition_cutoff || row.published_at,
    editorial_order: row.editorial_order || 0,
    genre: row.genre,
    placement: row.placement || null,
    edition_date: row.edition_date || null,
    website_section: SECTION[row.genre] || 'News',
    featured: row.placement === 'lead' || (row.placement == null && legacy.featured === true),
    newsletter_product: 'The Sahel Brief',
    publication_status: 'published',
    publication_approved: true,
    approved_at: row.published_at,
    verification_state: row.verification_state || 'source_reviewed',
    source: row.origin,
    ai_disclosure: listing ? DISCLOSURE : (row.ai_disclosure || DISCLOSURE),
    related_content: [],
  };
}

const order = (a, b) =>
  String(b.edition_cutoff || b.published_at).localeCompare(String(a.edition_cutoff || a.published_at)) ||
  (a.editorial_order || 0) - (b.editorial_order || 0);

async function readAll(make) {
  const rows = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await make().range(from, from + 499);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

export const cleanListings = unstable_cache(async () => {
  const rows = await readAll(() => client().from('article_listings').select('*')
    .eq('listed', true).order('published_at', { ascending: false }).order('slug'));
  return rows.map(r => toStory(r, { listing: true })).sort(order);
}, ['clean-article-listings-v2'], { revalidate: 60 });

export async function cleanArticles() {
  const rows = await readAll(() => client().from('articles').select('*')
    .eq('status', 'published').eq('listed', true).order('published_at', { ascending: false }).order('slug'));
  return rows.map(r => toStory(r)).sort(order);
}

export async function cleanArticleBySlug(slug) {
  const { data, error } = await client().from('articles').select('*').eq('slug', slug).eq('status', 'published').maybeSingle();
  if (error) throw error;
  return data ? toStory(data) : null;
}
