import { approvedHARows } from './ha-publications.mjs';
import { hyperagentFeed,homepageNewsroom,frozenHistoricalArticle } from './newsroom-feed.mjs';
import { approvedPythonRows } from './python-publications.mjs';
import { approvedV0Rows,publicationOrder } from './v0-publications.mjs';
import { approvedV2Rows,preferV2Editions } from './v2-publications.mjs';
import { createClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import { demoArticles } from './demo-data';
import publicationManifest from '../content/published-articles.json';
import { cleanSourceEnabled, cleanListings, cleanArticles, cleanArticleBySlug } from './articles-source.mjs';

const allowedVerification = new Set(['verified', 'corrected', 'verified_with_corrections', 'verified_corrected']);

function approvedManifestArticles() {
  const keys = new Set();
  const slugs = new Set();
  return publicationManifest.filter(article => {
    if (article.publication_status !== 'published' || article.publication_approved !== true ||
        !allowedVerification.has(article.verification_state) || !article.canonical_key ||
        !article.slug || !article.headline || !article.body_markdown ||
        !Array.isArray(article.citations) || article.citations.length < 2 ||
        article.citations.some(c => !c || typeof c.url !== 'string' || !/^https?:\/\//i.test(c.url)) ||
        !article.approved_at || !article.published_at ||
        keys.has(article.canonical_key) || slugs.has(article.slug)) return false;
    keys.add(article.canonical_key);
    slugs.add(article.slug);
    return true;
  }).sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')));
}

function supabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function pythonArticles(supabase) {
  const { data, error } = await supabase.from('python_public_articles')
    .select('article,content_sha256').eq('publication_status','published')
    .eq('publication_approved',true).eq('verification_state','source_reviewed');
  if (error) throw error;
  return approvedPythonRows(data || []);
}

async function v2Articles(supabase) {
  const { data,error } = await supabase.from('challenger_v0_articles')
    .select('slug,article,content_sha256,publication_approved,published_at')
    .eq('publication_approved',true).eq('article->>feed_visible','true').in('article->>feed_origin',['scheduled_v2','owner_approved_v2']);
  if(error)throw error;
  return approvedV2Rows(data||[]);
}

function mergeArticles(legacy,python,v0) {
  const rows=new Map();
  for(const row of [...legacy,...python,...v0])rows.set(row.canonical_key,row);
  return preferV2Editions([...rows.values()]).sort(publicationOrder);
}

export async function getPublishedArticles() {
  if (cleanSourceEnabled()) return cleanArticles();
  const supabase = supabaseClient();
  if (!supabase) {
    if (process.env.VERCEL_ENV === 'preview') throw new Error('Preview Supabase configuration missing');
    const published = approvedManifestArticles();
    return published.length ? published : demoArticles;
  }

  // The database policy exposes only approved, published newsroom objects.
  // Both Preview and Production may therefore use the same canonical public
  // feed without exposing drafts or internal newsroom records. The checked-in
  // manifest remains a safe continuity fallback when no environment is set.
  const { data, error } = await supabase
    .from('public_articles')
    .select('*')
    .eq('publication_status', 'published')
    .eq('publication_approved', true)
    .in('verification_state', [...allowedVerification])
    .order('published_at', { ascending: false });

  if (error) throw error;
  const {data:ha,error:haError}=await supabase.from('challenger_v0_articles')
    .select('slug,article,content_sha256,publication_approved,published_at')
    .eq('publication_approved',true).eq('article->>origin','tga_gateway')
    .eq('article->>visibility','public').eq('article->>feed_visible','true');
  if(haError)throw haError;
  const live=approvedHARows(ha||[]);
  // Hyperagent is the only current public newsroom. Existing legacy articles
  // remain accessible at their original URLs; no V0/V2/Python new feed intake.
  const [python,v2]=await Promise.all([pythonArticles(supabase),v2Articles(supabase)]);
  if(process.env.TGA_PUBLIC_NEWSROOM!=='hyperagent')return mergeArticles(data||[],python,v2);
  return hyperagentFeed(live,[...(data||[]),...python,...v2],
    process.env.TGA_LEGACY_PUBLIC_CUTOFF || '2026-11-04T19:45:00Z');
}

const listingFields = [
  'canonical_key', 'slug', 'headline', 'teaser', 'countries', 'topics', 'lead_label', 'geography_label',
  'editorial_topic_label', 'author_role', 'author_role_slug', 'reading_time_minutes',
  'published_at', 'edition_cutoff', 'editorial_order', 'website_section', 'genre', 'featured', 'source',
];
const toListing = article => Object.fromEntries(
  listingFields.filter(field => Object.hasOwn(article, field)).map(field => [field, article[field]])
);

async function readListingRows(query) {
  const size = 500;
  const rows = [];
  for (let offset = 0; ; offset += size) {
    const {data, error} = await query.range(offset, offset + size - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < size) return rows;
  }
}

const readCachedListings = unstable_cache(async (newsroom, cutoff) => {
  const supabase = supabaseClient();
  const [legacy, challenger, pythonRows] = await Promise.all([
    readListingRows(supabase.from('public_articles')
      .select('canonical_key,slug,headline,teaser,countries,topics,author_role,author_role_slug,reading_time_minutes,published_at,website_section,featured')
      .eq('publication_status', 'published').eq('publication_approved', true)
      .in('verification_state', [...allowedVerification]).order('published_at', {ascending:false}).order('slug')),
    readListingRows(supabase.from('tga_public_challenger_listings')
      .select('slug,content_sha256,publication_approved,published_at,article,body_present,body_words').order('slug')),
    readListingRows(supabase.from('tga_public_python_listings')
      .select('article,content_sha256,body_present').order('slug')),
  ]);
  const options = { listing: true };
  const python = approvedPythonRows(pythonRows, options);
  const v2 = approvedV2Rows(challenger, options);
  const articles = newsroom === 'hyperagent'
    ? hyperagentFeed(approvedHARows(challenger, options), [...legacy, ...python, ...v2], cutoff)
    : mergeArticles(legacy, python, v2);
  return articles.map(toListing);
}, ['public-article-listings-v2'], { revalidate: 60, tags: ['articles'] });

export async function getPublicListings() {
  if (cleanSourceEnabled()) return cleanListings();
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return (await getPublishedArticles()).map(toListing);
  }
  return readCachedListings(process.env.TGA_PUBLIC_NEWSROOM || '', process.env.TGA_LEGACY_PUBLIC_CUTOFF || '2026-11-04T19:45:00Z');
}

export async function getNewsArchive(page = 1, pageSize = 24) {
  const currentPage = Math.max(1, Number.isSafeInteger(page) ? page : 1);
  const all = (await getPublicListings()).filter(a => a.website_section === 'News');
  const start = (currentPage - 1) * pageSize;
  return {articles:all.slice(start,start+pageSize),total:all.length};
}

export async function getAnalysisArchive(page = 1, pageSize = 24) {
  const currentPage = Math.max(1, Number.isSafeInteger(page) ? page : 1);
  const all = (await getPublicListings()).filter(a => ['Analysis', 'Feature', 'Background'].includes(a.website_section));
  const start = (currentPage - 1) * pageSize;
  return {articles:all.slice(start,start+pageSize),total:all.length};
}

export async function getArticleBySlug(slug) {
  if (cleanSourceEnabled()) return cleanArticleBySlug(slug);
  const supabase = supabaseClient();
  if (!supabase) {
    const all = await getPublishedArticles();
    return all.find(a => a.slug === slug) || null;
  }
  const [legacy, python, v0] = await Promise.all([
    supabase.from('public_articles').select('*').eq('slug',slug)
      .eq('publication_status','published').eq('publication_approved',true)
      .in('verification_state',[...allowedVerification]).maybeSingle(),
    supabase.from('python_public_articles').select('article,content_sha256').eq('slug',slug)
      .eq('publication_status','published').eq('publication_approved',true)
      .eq('verification_state','source_reviewed').maybeSingle(),
    supabase.from('challenger_v0_articles').select('slug,article,content_sha256,publication_approved,published_at').eq('slug',slug)
      .eq('publication_approved',true).maybeSingle()
  ]);
  if (legacy.error) throw legacy.error;
  if (python.error) throw python.error;
  if (v0.error) throw v0.error;
  const ha=approvedHARows(v0.data?[v0.data]:[])[0];
  if(ha)return ha;
  const historic=approvedV2Rows(v0.data?[v0.data]:[])[0] || approvedV0Rows(v0.data?[v0.data]:[])[0] || approvedPythonRows(python.data ? [python.data] : [])[0] || legacy.data || null;
  return process.env.TGA_PUBLIC_NEWSROOM==='hyperagent'
    ? frozenHistoricalArticle(historic,process.env.TGA_LEGACY_PUBLIC_CUTOFF || '2026-11-04T19:45:00Z')
    : historic;
}

export async function getArticlesByAuthor(roleSlug) {
  const all = await getPublicListings();
  return all.filter(a => a.author_role_slug === roleSlug);
}

export const COUNTRIES = [
  { slug: 'mali', name: 'Mali' },
  { slug: 'burkina-faso', name: 'Burkina Faso' },
  { slug: 'niger', name: 'Niger' },
  { slug: 'chad', name: 'Chad' },
  { slug: 'mauritania', name: 'Mauritania' },
  { slug: 'sudan', name: 'Sudan' },
];
const countryPattern = name => new RegExp(`\\b${name.replace(/ /g, '\\s+')}\\b`, 'i');
export const storyInCountry = (story, name) =>
  countryPattern(name).test([story.geography_label, ...(story.countries || [])].filter(Boolean).join(' | '));

export async function getCountryArticles(slug, limit = 40) {
  const country = COUNTRIES.find(c => c.slug === slug);
  if (!country) return null;
  const all = await getPublicListings();
  return { country, stories: all.filter(a => storyInCountry(a, country.name)).slice(0, limit) };
}

export async function getHomepageData() {
  const listings = await getPublicListings();
  const all = cleanSourceEnabled() ? listings : homepageNewsroom(listings);
  const featured = all.find(a => a.featured) || all[0] || null;
  const news = all.filter(a => a.website_section === 'News' && a.slug !== featured?.slug);
  // Top stories get cards; the rest of the edition (and, on thin days, older
  // news) goes into a compact list below the newsletter band.
  let topNews = news.slice(0, 4);
  let moreNews = news.slice(4, 12);
  if (featured?.placement && featured.edition_date) {
    const edition = news.filter(a => a.edition_date === featured.edition_date);
    const top = edition.filter(a => a.placement === 'top');
    if (top.length) {
      // Always four cards: on a day with fewer top stories, the first
      // "also important" items fill the grid.
      const ranked = [...top, ...edition.filter(a => a.placement === 'also')];
      topNews = ranked.slice(0, 4);
      const rest = ranked.slice(4);
      const older = news.filter(a => a.edition_date !== featured.edition_date);
      moreNews = [...rest, ...older].slice(0, Math.max(rest.length, 6));
    }
  }
  const analysis = all.filter(a => ['Analysis','Feature','Background'].includes(a.website_section) && a.slug !== featured?.slug).slice(0, 3);
  const shown = new Set([featured, ...topNews, ...moreNews, ...analysis].filter(Boolean).map(a => a.slug));
  const countries = COUNTRIES.map(c => ({ ...c, stories: all.filter(a => storyInCountry(a, c.name) && !shown.has(a.slug)).slice(0, 3) }));
  return { featured, topNews, moreNews, analysis, countries };
}
