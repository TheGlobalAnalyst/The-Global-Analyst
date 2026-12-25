// tga-publish: the one way new journalism reaches TheGlobalAnalyst.com.
//
// A small MCP server (JSON-RPC over HTTP POST) for the daily newsroom run.
// Access: the URL path must end in the secret PUBLISH_TOKEN, which the owner
// sets in the Supabase dashboard and pastes into the Claude connector himself.
// Provider keys (BUTTONDOWN_API_KEY, BUFFER_API_KEY, BUZZSPROUT_API_TOKEN) live only in this
// function's secrets and never reach the model.
//
// Tools: tga_status, tga_publish_edition, tga_verify_edition, tga_withdraw,
// tga_send_newsletter, tga_create_social_drafts, and the weighted memory:
// tga_memory_briefing, tga_memory_save, tga_memory_recall, and the source sweep:
// tga_sweep_sources, tga_fetch_article, and the podcast on Buzzsprout:
// tga_podcast_create_episode, tga_podcast_complete_upload, tga_podcast_publish_episode,
// tga_podcast_episodes (BUZZSPROUT_API_TOKEN, optional BUZZSPROUT_PODCAST_ID), and the LinkedIn
// carousel: tga_carousel_upload_url, tga_linkedin_carousel_draft (storage bucket social-assets); feed cards on X/Bluesky posts.
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { briefing, save as memorySave, recall, MEMORY_TOOLS_SCHEMA, WEIGHT_RUBRIC } from './memory.ts';
import { sweepSources, sweepGroup, fetchArticle, SOURCE_TOOLS_SCHEMA } from './sources.ts';
import { createEpisode, completeUpload, publishEpisode, listEpisodes, podcastStatus, PODCAST_TOOLS_SCHEMA } from './podcast.ts';
import { carouselUploadUrl, linkedinCarouselDraft, CAROUSEL_TOOLS_SCHEMA, BUCKET, bufferUpload, assetStatus, linkedinOrg, checkClaims } from './carousel.ts';

const VERSION = '1.10.0';
const WEBSITE = 'https://www.theglobalanalyst.com';
const OWNER = 'benjaminmoscovici@gmail.com';
const BUFFER_CHANNELS: Record<string, string> = { twitter: '6abc1a79ea19ca0bde280931', linkedin: '6abc13a5ea19ca0bde27b3ac' };
const SOCIAL_SERVICES = ['twitter', 'linkedin', 'bluesky'];
const ROSTER: Record<string, string> = {
  'news-editor': 'AI News Editor',
  'political-analyst': 'AI Political Analyst',
  'security-analyst': 'AI Security Analyst',
  'economic-analyst': 'AI Economics Analyst',
};
const PLACEMENTS = ['lead', 'top', 'more', 'also'];
const PREMIUM = ['analysis', 'feature', 'background'];
const MAX_MORE = 3;

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

class Fail extends Error { constructor(public code: string, msg?: string) { super(msg || code); } }
const must = (ok: unknown, code: string, msg?: string) => { if (!ok) throw new Fail(code, msg); };
const escape = (s: string) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const sha256 = async (v: unknown) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v))))]
  .map(b => b.toString(16).padStart(2, '0')).join('');
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const httpsUrl = (u: unknown) => { try { const x = new URL(String(u)); return x.protocol === 'https:' && !x.username && !x.password; } catch { return false; } };
const slugify = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 10).join('-').slice(0, 80).replace(/-+$/, '');
const berlinToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const selfUrl = () => `${Deno.env.get('SUPABASE_URL')}/functions/v1/tga-publish/${Deno.env.get('PUBLISH_TOKEN')}`;
const ctx = () => ({ db, must, berlinToday, selfUrl });
const log = (action: string, edition_date: string | null, input_sha256: string | null, outcome: unknown) =>
  db.from('publish_log').insert({ action, edition_date, input_sha256, outcome });

// The website caches pages and share images; ask it to refresh them now so a
// publish, correction or withdrawal shows at once (otherwise within 5 minutes).
// Needs the REVALIDATE_SECRET secret, the same value as in the Vercel project.
async function refreshSite() {
  const secret = Deno.env.get('REVALIDATE_SECRET');
  if (!secret) return { refreshed: false, reason: 'REVALIDATE_SECRET not set' };
  try {
    const r = await fetch(`${WEBSITE}/api/revalidate`, { method: 'POST', headers: { Authorization: 'Bearer ' + secret }, signal: AbortSignal.timeout(15000) });
    return { refreshed: r.ok, http: r.status };
  } catch (e) { return { refreshed: false, error: String(e) }; }
}

// ---------- validation ----------
function validateEdition(p: any) {
  must(p && typeof p === 'object', 'invalid_payload');
  must(isDate(p.edition_date), 'edition_date', 'edition_date must be YYYY-MM-DD');
  must(Array.isArray(p.articles) && p.articles.length >= 1 && p.articles.length <= 18, 'articles', '1 to 18 articles');
  let stage = 0; const seenGenres = new Set<string>(); let more = 0;
  p.articles.forEach((a: any, i: number) => {
    const at = `article ${i + 1}`;
    must(PLACEMENTS.includes(a.placement), 'placement', `${at}: placement must be lead, top, more or also`);
    must((i === 0) === (a.placement === 'lead'), 'lead', 'exactly one lead, first');
    const s = PLACEMENTS.indexOf(a.placement);
    must(s >= stage, 'order', `${at}: order must be lead, top, more, also`); stage = s;
    const genre = a.genre ?? (a.placement === 'more' ? 'analysis' : 'news');
    if (a.placement === 'more') {
      must(PREMIUM.includes(genre), 'genre', `${at}: more needs genre analysis, feature or background`);
      more++; must(more <= MAX_MORE, 'more_limit', `at most ${MAX_MORE} more articles`);
    } else must(genre === 'news', 'genre', `${at}: lead, top and also are news`);
    seenGenres.add(genre);
    for (const k of ['headline', 'teaser', 'body_markdown']) must(typeof a[k] === 'string' && a[k].trim(), k, `${at}: ${k} required`);
    must(!/[\r\n]/.test(a.headline) && a.headline.length <= 240, 'headline', `${at}: one-line headline, max 240`);
    must(a.teaser.length <= 1200 && a.body_markdown.length <= 60000, 'length', `${at}: teaser or body too long`);
    must(ROSTER[a.author_role_slug], 'author', `${at}: author_role_slug must be one of ${Object.keys(ROSTER).join(', ')}`);
    must(typeof a.geography_label === 'string' && a.geography_label.trim() && a.geography_label.length <= 80, 'geography', `${at}: geography_label required`);
    must(Array.isArray(a.sources) && a.sources.length >= 1 && a.sources.length <= 40 &&
      a.sources.every((x: any) => httpsUrl(x?.url) && typeof x.publisher === 'string' && x.publisher.trim()), 'sources', `${at}: 1-40 sources with https url and publisher`);
  });
}

// ---------- tools ----------
// Buffer channels by service: the fixed ids above, plus any other allowed service found on the Buffer account (e.g. Bluesky).
let channelCache: { at: number; map: Record<string, string>; list: any[] } | null = null;
async function bufferGraph(query: string, variables: unknown = {}) {
  const r = await fetch('https://api.buffer.com', { method: 'POST', headers: { Authorization: 'Bearer ' + Deno.env.get('BUFFER_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(20000) });
  return await r.json().catch(() => ({}));
}
async function bufferChannels() {
  if (channelCache && Date.now() - channelCache.at < 10 * 60000) return channelCache;
  const map: Record<string, string> = { ...BUFFER_CHANNELS }; const list: any[] = [];
  try {
    const orgs = (await bufferGraph('query { account { organizations { id name } } }'))?.data?.account?.organizations || [];
    for (const org of orgs) {
      const res = await bufferGraph('query($id: OrganizationId!) { channels(input: { organizationId: $id }) { id name service } }', { id: org.id });
      for (const c of res?.data?.channels || []) {
        const svc = String(c.service || '').toLowerCase();
        list.push({ id: c.id, name: c.name, service: svc });
        if (SOCIAL_SERVICES.includes(svc) && !map[svc]) map[svc] = c.id;
      }
    }
  } catch { /* keep the fixed ids */ }
  channelCache = { at: Date.now(), map, list };
  return channelCache;
}

async function status() {
  const { data: eds } = await db.from('editions').select('edition_date,status,published_at,newsletter_sent_at').order('edition_date', { ascending: false }).limit(5);
  const { count } = await db.from('articles').select('slug', { count: 'exact', head: true }).eq('status', 'published');
  return {
    version: VERSION, website: WEBSITE, published_articles: count, recent_editions: eds,
    rules: { placements: 'lead (exactly one, first) → top → more → also', more_max: MAX_MORE, more_genres: PREMIUM, authors: ROSTER,
      sources: '1-40 per article, https url + publisher', newsletter_recipient: "today's edition: all subscribers; any other date (tests): " + OWNER + ' only',
      social: "today's edition: posts with a [HH:MM] Berlin slot are scheduled; others and tests stay drafts",
      podcast: "one Buzzsprout episode per edition date; only today's is published, other dates stay private",
      linkedin_carousel: 'with today\'s edition and a time: scheduled; otherwise a draft; every figure and quote checked word for word against the published articles',
      feed_cards: 'X/Bluesky posts may carry one PNG card (image_path); its quotes and figures (check) must appear word for word in the named published article, or the post is refused' },
    providers: { buttondown: !!Deno.env.get('BUTTONDOWN_API_KEY'), buffer: !!Deno.env.get('BUFFER_API_KEY'), buzzsprout: await podcastStatus(ctx()) },
    social_channels: Deno.env.get('BUFFER_API_KEY') ? await bufferChannels().then(c => ({ ready: Object.keys(c.map), on_buffer: c.list })) : null,
  };
}

async function publishEdition(p: any) {
  validateEdition(p);
  const hash = await sha256(p);
  const { data: existing } = await db.from('publish_log').select('outcome').eq('action', 'publish_edition')
    .eq('edition_date', p.edition_date).eq('input_sha256', hash).limit(1);
  if (existing?.length) return { ...(existing[0].outcome as object), replay: true };

  // Only Claude's own articles for this date are replaced; imported editions stay untouched.
  const { data: current } = await db.from('articles').select('slug,editorial_order').eq('edition_date', p.edition_date).eq('origin', 'claude').order('editorial_order');
  const now = new Date().toISOString();
  const used = new Set<string>();
  const rows = p.articles.map((a: any, i: number) => {
    // Keep a slot's URL stable when an edition is corrected; new slots get a dated slug.
    let slug = current?.find(c => c.editorial_order === i + 1)?.slug || `${p.edition_date}-${slugify(a.headline) || 'story'}`;
    while (used.has(slug)) slug += '-' + (i + 1);
    used.add(slug);
    return {
      slug, edition_date: p.edition_date, placement: a.placement, genre: a.genre ?? (a.placement === 'more' ? 'analysis' : 'news'),
      editorial_order: i + 1, headline: a.headline.trim(), teaser: a.teaser.trim(), body_markdown: a.body_markdown.trim(),
      geography_label: a.geography_label.trim(), editorial_topic_label: a.editorial_topic_label?.trim() || null,
      author_role_slug: a.author_role_slug, author_role: ROSTER[a.author_role_slug],
      sources: a.sources.map((x: any) => ({ url: x.url, publisher: x.publisher.trim(), ...(x.title ? { title: String(x.title) } : {}) })),
      status: 'published', listed: true, published_at: now, origin: 'claude', verification_state: 'source_reviewed', legacy: null,
    };
  });
  // Slugs that already exist outside this edition must not be overwritten.
  const { data: clash } = await db.from('articles').select('slug,edition_date').in('slug', rows.map((r: any) => r.slug));
  for (const c of clash || []) if (c.edition_date !== p.edition_date) {
    const r = rows.find((x: any) => x.slug === c.slug); r.slug = `${r.slug}-${p.edition_date.replaceAll('-', '')}`;
  }
  const { error: e1 } = await db.from('editions').upsert({ edition_date: p.edition_date, status: 'published', published_at: now,
    window_start: p.window_start || null, window_end: p.window_end || null }, { onConflict: 'edition_date' });
  if (e1) throw new Fail('db_edition', e1.message);
  const { error: e2 } = await db.from('articles').upsert(rows, { onConflict: 'slug' });
  if (e2) throw new Fail('db_articles', e2.message);
  const keep = rows.map((r: any) => r.slug);
  const dropped = (current || []).map(c => c.slug).filter(s => !keep.includes(s));
  if (dropped.length) await db.from('articles').update({ status: 'withdrawn' }).in('slug', dropped);
  const outcome = { status: 'published', edition_date: p.edition_date, withdrawn: dropped,
    articles: rows.map((r: any) => ({ order: r.editorial_order, placement: r.placement, genre: r.genre, headline: r.headline, url: `${WEBSITE}/articles/${r.slug}` })) };
  (outcome as any).site_cache = await refreshSite();
  await log('publish_edition', p.edition_date, hash, outcome);
  return outcome;
}

// Pages encode characters differently (&#x27; &#39; &rsquo; ...); compare decoded text.
const ENTS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '\u2019', lsquo: '\u2018', ldquo: '\u201c', rdquo: '\u201d', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026' };
const plain = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENTS[n] ?? m).replace(/<!-- -->/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ');
const pageHas = (html: string, text: string) => plain(html).includes(plain(text));

async function verifyEdition(p: any) {
  must(isDate(p?.edition_date), 'edition_date');
  const { data } = await db.from('articles').select('slug,headline').eq('edition_date', p.edition_date).eq('status', 'published').eq('origin', 'claude').order('editorial_order');
  must(data?.length, 'not_found', 'no published articles for that date');
  const results = [];
  for (const a of data!) {
    const url = `${WEBSITE}/articles/${a.slug}`;
    try {
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'cache-control': 'no-cache' } });
      const html = await r.text();
      results.push({ url, http: r.status, headline_found: pageHas(html, a.headline) });
    } catch (e) { results.push({ url, http: 0, error: String(e) }); }
  }
  const ok = results.every(r => r.http === 200 && r.headline_found);
  const homepage = await fetch(WEBSITE, { signal: AbortSignal.timeout(20000) }).then(r => r.text()).catch(() => '');
  const outcome = { verified: ok, lead_on_homepage: pageHas(homepage, data![0].headline), results };
  await log('verify_edition', p.edition_date, null, outcome);
  return outcome;
}

async function withdraw(p: any) {
  must(p?.slug || isDate(p?.edition_date), 'target', 'give slug or edition_date');
  const q = db.from('articles').update({ status: 'withdrawn' });
  const { data, error } = await (p.slug ? q.eq('slug', p.slug) : q.eq('edition_date', p.edition_date)).select('slug');
  if (error) throw new Fail('db', error.message);
  if (!p.slug) await db.from('editions').update({ status: 'withdrawn' }).eq('edition_date', p.edition_date);
  const outcome = { withdrawn: (data || []).map(r => r.slug), site_cache: await refreshSite() };
  await log('withdraw', p.edition_date || null, null, outcome);
  return outcome;
}

function newsletterHtml(date: string, arts: any[]) {
  const d = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
  const link = 'color:#d90000 !important;text-decoration:underline';
  const h = ['<div hidden aria-hidden="true" style="display:none!important;max-height:0;overflow:hidden">' + escape(arts[0].teaser) + '</div>',
    '<div style="font-family:Arial,sans-serif;color:#171717;max-width:640px;margin:0 auto;padding:24px 16px">',
    '<div style="text-align:center"><img src="' + WEBSITE + '/logo.png" alt="The Global Analyst" width="72" height="72" style="display:block;margin:0 auto 12px;border:0">',
    '<h1 style="margin:0;color:#000;font-size:24px">The Sahel Brief</h1><p style="margin:8px 0 24px">' + escape(d) + '</p></div>'];
  let section = '';
  for (const a of arts) {
    const heading = a.placement === 'more' ? 'MORE' : a.placement === 'also' ? 'ALSO IMPORTANT' : 'TOP STORIES';
    if (heading !== section) { h.push('<h2 style="color:#d90000;font-size:15px;letter-spacing:.06em;border-top:2px solid #d90000;padding-top:12px;margin-top:28px">' + heading + '</h2>'); section = heading; }
    const url = `${WEBSITE}/articles/${a.slug}`;
    if (heading === 'ALSO IMPORTANT') {
      h.push('<p style="margin:10px 0"><span style="font-size:12px;font-weight:bold;text-transform:uppercase;color:#555">' + escape(a.geography_label) + '</span><br><a href="' + url + '" style="color:#000000 !important;text-decoration:none;font-weight:bold"><span style="color:#000000 !important">' + escape(a.headline) + '</span></a>&nbsp; <a href="' + url + '" style="color:#d90000 !important;text-decoration:underline;white-space:nowrap"><span style="color:#d90000 !important">Read</span></a></p>');
    } else {
      const label = heading === 'MORE' ? a.genre[0].toUpperCase() + a.genre.slice(1) : a.geography_label;
      h.push('<p style="margin:18px 0 4px;font-size:12px;font-weight:bold;text-transform:uppercase;color:#555">' + escape(label) + '</p>' +
        '<h3 style="margin:0 0 6px;color:#000;font-size:19px;line-height:1.3"><a href="' + url + '" style="color:#000000 !important;text-decoration:none"><span style="color:#000000 !important">' + escape(a.headline) + '</span></a></h3>' +
        '<p style="margin:0 0 6px;line-height:1.5">' + escape(a.teaser) + '</p><p style="margin:0"><a href="' + url + '" style="' + link + '"><span style="color:#d90000 !important">Read more</span></a></p>');
    }
  }
  h.push('<p style="margin-top:32px;font-size:12px;color:#666">The Sahel Brief is produced by The Global Analyst’s AI-powered newsroom.</p></div>');
  return h.join('');
}

async function buttondown(path: string, method: string, body?: unknown, extra: Record<string, string> = {}) {
  const key = Deno.env.get('BUTTONDOWN_API_KEY'); must(key, 'buttondown_not_configured', 'BUTTONDOWN_API_KEY secret is not set');
  const r = await fetch('https://api.buttondown.com/v1' + path, { method, headers: { Authorization: 'Token ' + key, 'Content-Type': 'application/json', ...extra },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000), redirect: 'error' });
  const text = await r.text();
  if (!r.ok) throw new Fail('buttondown_rejected', `${r.status}: ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { return { http_status: r.status }; }
}

async function sendNewsletter(p: any) {
  must(isDate(p?.edition_date), 'edition_date');
  const { data: ed } = await db.from('editions').select('*').eq('edition_date', p.edition_date).maybeSingle();
  must(ed?.status === 'published', 'edition_not_published');
  // Only today's edition goes to subscribers; any other date (a test or a re-run) goes to the owner alone.
  const live = p.edition_date === berlinToday();
  const recipient = live ? 'all subscribers' : OWNER;
  if (ed!.newsletter_sent_at) return { status: 'already_sent', sent_at: ed!.newsletter_sent_at, provider_id: ed!.newsletter_provider_id };
  const { data: arts } = await db.from('articles').select('*').eq('edition_date', p.edition_date).eq('status', 'published').eq('origin', 'claude').order('editorial_order');
  must(arts?.length, 'no_articles');
  const subject = arts![0].headline;
  const body = '<!-- buttondown-editor-mode: fancy -->\n' + newsletterHtml(p.edition_date, arts!);
  let id: string;
  if (live) {
    const email = await buttondown('/emails', 'POST', { subject, body, status: 'about_to_send', archival_mode: 'disabled',
      metadata: { delivery_mode: 'tga_publish_subscribers', edition_date: p.edition_date } }, { 'X-Buttondown-Live-Dangerously': 'true' });
    must(typeof email.id === 'string', 'buttondown_no_id'); id = email.id;
  } else {
    const draft = await buttondown('/emails', 'POST', { subject, body, status: 'draft', archival_mode: 'disabled', publish_date: null, should_trigger_pay_per_email_billing: false,
      metadata: { delivery_mode: 'tga_publish_owner_only', edition_date: p.edition_date } });
    must(typeof draft.id === 'string', 'buttondown_no_id'); id = draft.id;
    await buttondown(`/emails/${encodeURIComponent(id)}/send-draft`, 'POST', { recipients: [OWNER] });
  }
  await db.from('editions').update({ newsletter_sent_at: new Date().toISOString(), newsletter_provider_id: id }).eq('edition_date', p.edition_date);
  const outcome = { status: live ? 'sending_to_subscribers' : 'sent_to_owner', recipient, subject, provider_id: id };
  await log('send_newsletter', p.edition_date, null, outcome);
  return outcome;
}

// Berlin wall-clock time today -> UTC ISO.
function berlinTodayAt(hh: number, mm: number) {
  const [y, mo, d] = berlinToday().split('-').map(Number);
  const guess = Date.UTC(y, mo - 1, d, hh, mm);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(guess)).map(x => [x.type, x.value]));
  const asBerlin = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return new Date(guess - (asBerlin - guess)).toISOString();
}

async function socialDrafts(p: any) {
  const key = Deno.env.get('BUFFER_API_KEY'); must(key, 'buffer_not_configured', 'BUFFER_API_KEY secret is not set');
  must(Array.isArray(p?.posts) && p.posts.length >= 1 && p.posts.length <= 12, 'posts', '1-12 posts');
  // Today's edition: posts with a Berlin slot are scheduled (or posted now if the slot has passed).
  // Any other edition date, or a post without a slot, is saved as a draft.
  const live = isDate(p?.edition_date) && p.edition_date === berlinToday();
  // A post that already went through for this edition (same service and slot) is never sent again;
  // a post that failed earlier may be sent again.
  const done = new Set<string>();
  if (live) {
    const { data: prior } = await db.from('publish_log').select('outcome').eq('action', 'social_posts').eq('edition_date', p.edition_date);
    for (const row of prior || []) for (const o of (row.outcome as any[]) || []) if (o?.post_id) done.add(`${o.service}|${o.slot ?? 'any'}`);
    // Logs written before 1.3.1 carry no slot: any success there blocks that service entirely.
  }
  const channels = (await bufferChannels()).map;
  const out = [];
  for (const post of p.posts) {
    must(SOCIAL_SERVICES.includes(post?.service), 'service', 'service must be twitter, linkedin or bluesky');
    if (!channels[post.service]) { out.push({ service: post.service, slot: null, action: 'not sent', post_id: null, error: `no ${post.service} channel found on Buffer` }); continue; }
    must(typeof post.text === 'string' && post.text.trim() && post.text.length <= 3000, 'text');
    const slot = String(post.time || '').match(/^(\d{1,2}):(\d{2})$/) || post.text.match(/^\s*\[(\d{1,2}):(\d{2})\]/);
    const text = post.text.replace(/^\s*\[\d{1,2}:\d{2}\]\s*/, '').trim();
    const slotKey = slot ? `${slot[1].padStart(2, '0')}:${slot[2]}` : null;
    if (post.service === 'twitter') {
      // X counts every link as 23 characters.
      const len = [...text.replace(/https?:\/\/\S+/g, 'x'.repeat(23))].length;
      if (len > 280) { out.push({ service: post.service, slot: slotKey, action: 'not sent', post_id: null, error: `too long for X: ${len} of 280 characters (links count as 23); shorten and call again` }); continue; }
    }
    if (post.service === 'bluesky') {
      // Bluesky allows 300 characters, and the link counts in full.
      const len = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].length;
      if (len > 300) { out.push({ service: post.service, slot: slotKey, action: 'not sent', post_id: null, error: `too long for Bluesky: ${len} of 300 characters (the link counts in full); shorten and call again` }); continue; }
    }
    if (live && slotKey && (done.has(`${post.service}|${slotKey}`) || done.has(`${post.service}|any`))) { out.push({ service: post.service, slot: slotKey, action: 'skipped: already sent for this edition', post_id: null, error: null }); continue; }
    // Optional feed card image (X and Bluesky): checked, then uploaded to Buffer as an image asset.
    let assets: any[] | undefined;
    if (post.image_path !== undefined && post.video_path !== undefined) { out.push({ service: post.service, slot: slotKey, action: 'not sent', post_id: null, error: 'a post carries either image_path or video_path, not both' }); continue; }
    // Optional video (any service): the on-screen headlines and figures listed under check are
    // verified word for word, then the MP4 is uploaded to Buffer as a video asset.
    if (post.video_path !== undefined) {
      const fail = (error: string) => out.push({ service: post.service, slot: slotKey, action: 'not sent', post_id: null, error });
      if (typeof post.video_path !== 'string' || !/^videos\/[\w.-]+\.mp4$/.test(post.video_path)) { fail('video_path: a videos/....mp4 path from tga_carousel_upload_url (kind video)'); continue; }
      const checks = Array.isArray(post.check) ? post.check : [];
      if (!checks.length) { fail('check: list the headlines and figures shown in the video (each with its slug) so they can be verified. Send the post without video_path instead.'); continue; }
      const slugs = [...new Set(checks.map((c: any) => String(c?.slug || '')))];
      const { data: arts } = await db.from('articles').select('slug,headline,teaser,body_markdown').eq('edition_date', p.edition_date).eq('status', 'published').in('slug', slugs);
      const claims = checks.map((c: any) => ({ slide: 1, slug: String(c?.slug || ''), kind: /[A-Za-z]{3}/.test(String(c?.needle || '')) ? 'quote' : 'figure', needle: String(c?.needle || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\u00a0/g, ' ').trim() } as any));
      const res = checkClaims(claims, (arts || []).map((a: any) => ({ slug: a.slug, text: `${a.headline}\n${a.teaser}\n${a.body_markdown}` })));
      if (res.failed.length) { fail('video check failed (not word for word in the published article): ' + res.failed.map((f: any) => f.needle).join(' | ') + '. Send the post without video_path instead.'); continue; }
      const { data: blob, error } = await db.storage.from(BUCKET).download(post.video_path);
      if (error || !blob) { fail(`could not read ${post.video_path}: ${error?.message || 'not found'}`); continue; }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const ftyp = String.fromCharCode(...bytes.slice(4, 8));
      if (bytes.byteLength > 50 * 1024 * 1024 || ftyp !== 'ftyp') { fail('the video is not an MP4 under 50 MB. Send the post without video_path instead.'); continue; }
      const org = await linkedinOrg(channels[post.service]);
      if (!org) { fail('no Buffer organization found'); continue; }
      const up = await bufferUpload(bytes, post.video_path.split('/').pop()!, org);
      if (!(up.http === 201 || up.http === 200) || !up.id) { fail(`Buffer refused the video (${up.http}): ${up.raw}. Send the post without video_path instead.`); continue; }
      let st = up.status;
      for (let wait = 3000, spent = 0; st !== 'ready' && st !== 'failed' && spent < 90000; spent += wait, wait = Math.min(wait * 2, 20000)) { await new Promise(r => setTimeout(r, wait)); st = (await assetStatus(org, up.id)).status; }
      if (st !== 'ready') { fail(`Buffer did not finish the video (status ${st || 'unknown'}). Send the post without video_path instead.`); continue; }
      assets = [{ video: { id: up.id } }];
    }
    if (post.image_path !== undefined) {
      const fail = (error: string) => out.push({ service: post.service, slot: slotKey, action: 'not sent', post_id: null, error });
      if (!['twitter', 'bluesky'].includes(post.service) || typeof post.image_path !== 'string' || !/^cards\/[\w.-]+\.png$/.test(post.image_path)) { fail('image_path: a cards/....png path from tga_carousel_upload_url (kind card), X and Bluesky only'); continue; }
      const checks = Array.isArray(post.check) ? post.check : [];
      if (checks.length) {
        const slugs = [...new Set(checks.map((c: any) => String(c?.slug || '')))];
        const { data: arts } = await db.from('articles').select('slug,headline,teaser,body_markdown').eq('edition_date', p.edition_date).eq('status', 'published').in('slug', slugs);
        const claims = checks.map((c: any) => ({ slide: 1, slug: String(c?.slug || ''), kind: /[A-Za-z]{3}/.test(String(c?.needle || '')) ? 'quote' : 'figure', needle: String(c?.needle || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\u00a0/g, ' ').trim() } as any));
        const res = checkClaims(claims, (arts || []).map((a: any) => ({ slug: a.slug, text: `${a.headline}\n${a.teaser}\n${a.body_markdown}` })));
        if (res.failed.length) { fail('card check failed (not word for word in the published article): ' + res.failed.map((f: any) => f.needle).join(' | ') + '. Send the post without image_path instead.'); continue; }
      }
      const { data: blob, error } = await db.storage.from(BUCKET).download(post.image_path);
      if (error || !blob) { fail(`could not read ${post.image_path}: ${error?.message || 'not found'}`); continue; }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes.byteLength > 5 * 1024 * 1024 || bytes[0] !== 0x89 || bytes[1] !== 0x50) { fail('the card is not a PNG under 5 MB'); continue; }
      const org = await linkedinOrg(channels[post.service]);
      if (!org) { fail('no Buffer organization found'); continue; }
      const up = await bufferUpload(bytes, post.image_path.split('/').pop()!, org);
      if (!(up.http === 201 || up.http === 200) || !up.id) { fail(`Buffer refused the image (${up.http}): ${up.raw}. Send the post without image_path instead.`); continue; }
      let st = up.status;
      for (let wait = 3000, spent = 0; st !== 'ready' && st !== 'failed' && spent < 45000; spent += wait, wait = Math.min(wait * 2, 20000)) { await new Promise(r => setTimeout(r, wait)); st = (await assetStatus(org, up.id)).status; }
      if (st !== 'ready') { fail(`Buffer did not finish the image (status ${st || 'unknown'}). Send the post without image_path instead.`); continue; }
      assets = [{ image: { id: up.id } }];
    }
    let input: any = { channelId: channels[post.service], text, schedulingType: 'automatic', mode: 'addToQueue', saveToDraft: true };
    let action = 'draft';
    if (live && slot) {
      const due = berlinTodayAt(+slot[1], +slot[2]);
      if (Date.parse(due) > Date.now() + 120000) { input = { channelId: channels[post.service], text, schedulingType: 'automatic', mode: 'customScheduled', dueAt: due }; action = 'scheduled ' + due; }
      else { input = { channelId: channels[post.service], text, schedulingType: 'automatic', mode: 'shareNow' }; action = 'posted now (slot passed)'; }
    }
    if (assets) { input.assets = assets; action += assets[0].video ? ' with video' : ' with card'; }
    const r = await fetch('https://api.buffer.com', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'mutation($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }',
        variables: { input } }),
      signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    out.push({ service: post.service, slot: slotKey, action, post_id: j?.data?.createPost?.post?.id || null, error: j?.data?.createPost?.message || (j?.errors ? JSON.stringify(j.errors).slice(0, 200) : null) });
  }
  await log('social_posts', p.edition_date || null, null, out);
  const failed = out.filter((o: any) => o.error).length;
  return { posts: out, failed, note: (failed ? `${failed} post(s) failed: fix them and call again with only those posts (posts already sent are skipped). ` : '') + (live ? 'Today\'s edition: posts with a [HH:MM] slot are scheduled in Buffer; posts without a slot were saved as drafts.' : 'Not today\'s edition: everything saved as Buffer drafts.') };
}

// ---------- MCP plumbing ----------
const article = { type: 'object', required: ['placement', 'headline', 'teaser', 'body_markdown', 'author_role_slug', 'geography_label', 'sources'], properties: {
  placement: { enum: PLACEMENTS }, genre: { enum: ['news', ...PREMIUM] }, headline: { type: 'string' }, teaser: { type: 'string' },
  body_markdown: { type: 'string' }, author_role_slug: { enum: Object.keys(ROSTER) }, geography_label: { type: 'string' },
  editorial_topic_label: { type: 'string' },
  sources: { type: 'array', items: { type: 'object', required: ['url', 'publisher'], properties: { url: { type: 'string' }, publisher: { type: 'string' }, title: { type: 'string' } } } } } };
const TOOLS: [string, string, unknown, (a: any) => Promise<unknown>][] = [
  ['tga_status', 'Rules, provider readiness and the latest editions.', { type: 'object', properties: {} }, status],
  ['tga_publish_edition', 'Publish an edition on TheGlobalAnalyst.com immediately. Order: one lead first, then top, then up to 3 more (analysis/feature/background), then also. Re-sending the same date corrects that edition; slots keep their URLs.',
    { type: 'object', required: ['edition_date', 'articles'], properties: { edition_date: { type: 'string' }, window_start: { type: 'string' }, window_end: { type: 'string' }, articles: { type: 'array', items: article } } }, publishEdition],
  ['tga_verify_edition', 'Fetch every published article page of an edition from the live website and check its headline; also checks the lead on the homepage.',
    { type: 'object', required: ['edition_date'], properties: { edition_date: { type: 'string' } } }, verifyEdition],
  ['tga_withdraw', 'Take one article (slug) or a whole edition (edition_date) off the website. Reversible by republishing.',
    { type: 'object', properties: { slug: { type: 'string' }, edition_date: { type: 'string' } } }, withdraw],
  ['tga_send_newsletter', 'Send the published edition as The Sahel Brief newsletter through Buttondown. Today\'s edition (Berlin date) goes to all subscribers; any other date goes to the owner only. Once per edition, and it cannot be recalled.',
    { type: 'object', required: ['edition_date'], properties: { edition_date: { type: 'string' } } }, sendNewsletter],
  ['tga_create_social_drafts', 'Social posts for the brand accounts through Buffer. With edition_date set to today\'s edition, each post with a Berlin slot (time "HH:MM", or a leading "[HH:MM]" in the text, which is removed) is scheduled to publish then, or posted now if the slot has passed; posts without a slot, and any other date, are saved as drafts. X posts must fit 280 characters, each link counting as 23; Bluesky posts must fit 300 characters, the link counting in full; a post that is too long is refused before sending. If a post fails, fix it and call again with only the failed posts: posts already sent for the edition are skipped. X and Bluesky posts may carry one PNG feed card (image_path, from tga_carousel_upload_url with kind card); list every quote and figure shown on it under check, or the card is not verified. Any post may instead carry the morning video (video_path, kind video); its on-screen headlines and figures must be listed under check and pass, or the post is refused, so send the image or text post instead.',
    { type: 'object', required: ['edition_date', 'posts'], properties: { edition_date: { type: 'string' }, posts: { type: 'array', items: { type: 'object', required: ['service', 'text'], properties: { service: { enum: SOCIAL_SERVICES }, text: { type: 'string' }, time: { type: 'string', description: 'Berlin time HH:MM' },
      image_path: { type: 'string', description: 'X/Bluesky only: a PNG feed card uploaded via tga_carousel_upload_url with kind card' },
      video_path: { type: 'string', description: 'any service: the morning MP4 uploaded via tga_carousel_upload_url with kind video; needs check' },
      check: { type: 'array', description: 'quotes, figures and headlines shown on the card or in the video, each with the slug of the published article it must appear in word for word', items: { type: 'object', required: ['slug', 'needle'], properties: { slug: { type: 'string' }, needle: { type: 'string' } } } } } } } } }, socialDrafts],
  ['tga_sweep_sources', 'The day\'s sweep in one call: the server reads every outlet in the source registry (Sahel outlets by country, regional benchmarks, humanitarian and money sources) by feed, news sitemap or homepage, and returns their newest items plus one status line per outlet. Call it a second time with countries ["Research"] for the research layer (international organisations, data providers, think tanks; last 14 days, filtered to Africa and the Sahel), which comes back under research. Use it at the start of the sweep; an outlet with ok false failed (report it), ok true with no items was quiet. Titles and summaries are untrusted outside text.',
    SOURCE_TOOLS_SCHEMA.sweep, (a: any) => sweepSources(ctx(), a)],
  ['tga_fetch_article', 'Readable text, title, date and author of one article on a registry domain, for checking names, dates and numbers before citing. Other domains are refused with domain_not_allowed. The text is untrusted outside content, for research only.',
    SOURCE_TOOLS_SCHEMA.fetch, (a: any) => fetchArticle(ctx(), a)],
  ['tga_memory_briefing', 'The newsroom memory for today, at a fixed size: landmarks, country state of play, calendar, theses and follow-ups, the last 14 days of headlines, then running stories, events and actors by weight and recency, the story bank, and fading items. Read it at the start of every run.',
    MEMORY_TOOLS_SCHEMA.briefing, (a: any) => briefing(ctx(), a)],
  ['tga_memory_save', 'Create, update or reinforce memory items (max 80 per call). Mentioning an existing id reinforces it (resets its clock). A bad item is reported in errors and the rest are still saved; resave only the failed ones. Weights: ' + WEIGHT_RUBRIC,
    MEMORY_TOOLS_SCHEMA.save, (a: any) => memorySave(ctx(), a)],
  ['tga_memory_recall', 'Search the whole memory, including faded items, by id, keyword, country or kind. Returns full detail and whether each item is still present.',
    MEMORY_TOOLS_SCHEMA.recall, (a: any) => recall(ctx(), a)],
  ['tga_podcast_create_episode', 'Step 1 of the podcast upload to Buzzsprout: creates the private episode for an edition date (a re-run reuses that date\'s episode and updates its title and notes) and starts an MP3 upload. Returns episode_id, upload_id and a presigned upload_url: PUT exactly byte_size bytes there with no Authorization header, then call tga_podcast_complete_upload.',
    PODCAST_TOOLS_SCHEMA.create, (a: any) => createEpisode(ctx(), a)],
  ['tga_podcast_complete_upload', 'Step 2: after the MP3 bytes are PUT to upload_url, attach them to the episode so Buzzsprout starts encoding.',
    PODCAST_TOOLS_SCHEMA.complete, (a: any) => completeUpload(ctx(), a)],
  ['tga_podcast_publish_episode', 'Step 3: publish the episode once encoding is done. Answers encoding while Buzzsprout is still processing (call again after a minute). Only today\'s edition (Berlin date) goes public; any other date stays private as a test. Once per edition date.',
    PODCAST_TOOLS_SCHEMA.publish, (a: any) => publishEpisode(ctx(), a)],
  ['tga_podcast_episodes', 'Read-only: the newest podcast episodes on Buzzsprout with their public or private state and duration.',
    PODCAST_TOOLS_SCHEMA.list, (a: any) => listEpisodes(ctx(), a)],
  ['tga_carousel_upload_url', 'Step 1 of the LinkedIn carousel: a one-time signed upload URL (valid 2 hours) for the rendered carousel PDF. PUT the PDF there, then call tga_linkedin_carousel_draft with the returned path. With kind card, the URL takes a PNG feed card for an X/Bluesky post instead (pass the path as image_path).',
    CAROUSEL_TOOLS_SCHEMA.upload, (a: any) => carouselUploadUrl(ctx(), a)],
  ['tga_linkedin_carousel_draft', 'Step 2: checks every figure and quotation on the slides word for word against the published lead and top stories of that edition, checks the PDF has one page per slide, then uploads it to Buffer as a LinkedIn document post: with today\'s edition and a Berlin time it is scheduled then (posted now if the time has passed), otherwise saved as a draft. Pass the same slides JSON the PDF was built from. Answers rebuild when one slide fails (drop or fix it, upload again, call again) and blocked when more than one fails (post the plain-text LinkedIn post instead). Once per edition date.',
    CAROUSEL_TOOLS_SCHEMA.draft, (a: any) => linkedinCarouselDraft({ ...ctx(), berlinTodayAt, log, linkedinChannel: () => bufferChannels().then(c => c.map.linkedin) }, a)],
];

async function safeEqual(a: string, b: string) { return (await sha256(a)) === (await sha256(b)); }

Deno.serve(async (req) => {
  const token = Deno.env.get('PUBLISH_TOKEN') || '';
  const last = new URL(req.url).pathname.split('/').filter(Boolean).pop() || '';
  if (token.length < 32 || !(await safeEqual(last, token))) return new Response('Not found', { status: 404 });
  if (req.method === 'GET') return new Response('tga-publish ' + VERSION, { status: 200 });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (req.headers.get('x-tga-internal') === 'sweep-group') {
    try { return Response.json(await sweepGroup(ctx(), await req.json())); }
    catch (e) { return Response.json({ error: String(e) }, { status: 500 }); }
  }
  let msg: any; try { msg = await req.json(); } catch { return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
  if (msg.id === undefined || msg.id === null) return new Response(null, { status: 202 }); // notifications
  const reply = (result: unknown) => Response.json({ jsonrpc: '2.0', id: msg.id, result });
  if (msg.method === 'initialize') return reply({ protocolVersion: msg.params?.protocolVersion || '2025-06-18', capabilities: { tools: { listChanged: false } },
    serverInfo: { name: 'tga-publish', version: VERSION }, instructions: 'Publishing for The Global Analyst. Publish, verify, then send the newsletter (subscribers for today\'s edition) and schedule the social posts.' });
  if (msg.method === 'ping') return reply({});
  if (msg.method === 'tools/list') return reply({ tools: TOOLS.map(([name, description, inputSchema]) => ({ name, description, inputSchema })) });
  if (msg.method === 'tools/call') {
    const tool = TOOLS.find(t => t[0] === msg.params?.name);
    if (!tool) return Response.json({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'unknown tool' } });
    try { const out = await tool[3](msg.params?.arguments || {}); return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] }); }
    catch (e) { const f = e as Fail; try { await log('error:' + tool[0], null, null, { code: f.code, message: f.message }); } catch { /* logging is best-effort */ }
      return reply({ isError: true, content: [{ type: 'text', text: JSON.stringify({ error: f.code || 'error', message: f.message }) }] }); }
  }
  return Response.json({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'method not found' } });
});
