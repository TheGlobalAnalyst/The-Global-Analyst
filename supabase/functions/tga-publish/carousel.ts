// The daily LinkedIn document carousel (PDF) as a Buffer draft.
//
// Since 1.8.0 (Ben, 20 Dec 2026): with today's edition and a Berlin time the carousel is
// scheduled (or posted now if the time has passed); otherwise it is saved as a draft.
// The same upload URL also takes the PNG feed cards for X and Bluesky (kind "card") and the
// morning video, an MP4 for LinkedIn, X and Bluesky (kind "video").
// Flow, one carousel per edition date:
//   1. tga_carousel_upload_url: a one-time signed upload URL in the private
//      "social-assets" bucket. The caller PUTs the rendered PDF there.
//   2. tga_linkedin_carousel_draft: the server checks every figure and quotation on the
//      slides word for word against the published articles of that edition, then uploads
//      the PDF to Buffer and saves it as a LinkedIn document draft. One failed slide:
//      rebuild without it and call again. More than one: blocked, post the text post.
// BUFFER_API_KEY lives only in this function's secrets and never reaches the model.

type Ctx = { db: any; must: (ok: unknown, code: string, msg?: string) => void; berlinToday: () => string; berlinTodayAt?: (h: number, m: number) => string };

export const BUCKET = 'social-assets';
const MAX_PDF = 100 * 1024 * 1024; // Buffer's limit for PDF documents
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));

// ---------- the word-for-word check (pure, unit-tested) ----------
const norm = (t: string) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '').replace(/\u00a0/g, ' ').trim();
const NUM = /(?<![\w.])\d[\d,.]*(?:\s?(?:kg|km|m|bn|%))?/g;
const SKIP = new Set(['slug', 'map', 'layout', 'sources']);

function* texts(x: unknown): Generator<string> {
  if (typeof x === 'string') yield x;
  else if (Array.isArray(x)) for (const y of x) yield* texts(y);
  else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) if (!SKIP.has(k)) yield* texts(y);
}

export type Claim = { slide: number; slug: string; kind: 'figure' | 'quote'; needle: string };

// Every figure (any number, with its unit) and every quotation on the cover and story slides.
// Numbers in bar charts count too. The closing slide carries no claims.
export function extractClaims(ed: any): Claim[] {
  const out: Claim[] = [];
  const add = (slide: number, slug: string, obj: unknown) => {
    for (const raw of texts(obj)) {
      const t = norm(raw);
      for (const n of t.match(NUM) || []) out.push({ slide, slug, kind: 'figure', needle: n.replace(/[.,]+$/, '') });
      for (const m of t.matchAll(/"([^"]{3,})"/g)) out.push({ slide, slug, kind: 'quote', needle: m[1] });
    }
  };
  add(1, '*', ed?.cover);
  (ed?.stories || []).forEach((s: any, k: number) => {
    const { quote, bars, ...rest } = s || {};
    add(k + 2, s?.slug, rest);
    if (bars) add(k + 2, s?.slug, { title: bars.title, note: bars.note, rows: (bars.rows || []).map((r: any[]) => [r[0], Number(r[1]).toLocaleString('en-US')]) });
    if (quote?.text) out.push({ slide: k + 2, slug: s.slug, kind: 'quote', needle: norm(quote.text).replace(/[.,;:]+$/, '') });
  });
  return out;
}

// A number may appear in the article as "30,115", "30 115" or "30115"; a quotation must appear as written.
const numberForms = (n: string) => { const bare = n.replace(/,/g, ''); return [n, bare, n.replace(/,/g, ' '), n.replace(/,/g, '\u00a0')]; };

export function checkClaims(claims: Claim[], articles: { slug: string; text: string }[]) {
  const bySlug = new Map(articles.map(a => [a.slug, norm(a.text)]));
  const all = [...bySlug.values()].join('\n');
  const results = claims.map(c => {
    const hay = c.slug === '*' ? all : bySlug.get(c.slug);
    if (hay === undefined) return { ...c, ok: false, why: 'no published lead or top story with this slug in the edition' };
    const ok = c.kind === 'figure' ? numberForms(c.needle).some(f => hay.includes(f)) : hay.includes(c.needle);
    return { ...c, ok, why: ok ? null : 'not found word for word in the published article' };
  });
  const failedSlides = [...new Set(results.filter(r => !r.ok).map(r => r.slide))].sort((a, b) => a - b);
  return { results, failed: results.filter(r => !r.ok), failedSlides, decision: failedSlides.length === 0 ? 'pass' : failedSlides.length === 1 ? 'rebuild' : 'blocked' };
}

// Pages in a PDF, counted from its page objects (Chrome's output has one "/Type /Page" per page).
export function pdfPages(bytes: Uint8Array) {
  const s = new TextDecoder('latin1').decode(bytes);
  return (s.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
}

// ---------- step 1: upload URL ----------
export async function carouselUploadUrl(ctx: Ctx, p: any) {
  ctx.must(isDate(p?.edition_date), 'edition_date', 'edition_date must be YYYY-MM-DD');
  if (p?.kind === 'video') {
    const path = `videos/${p.edition_date}-${crypto.randomUUID().slice(0, 8)}.mp4`;
    const { data, error } = await ctx.db.storage.from(BUCKET).createSignedUploadUrl(path);
    ctx.must(!error && data?.signedUrl, 'storage', `could not create an upload URL: ${error?.message || 'unknown'}`);
    return { path, upload_url: data.signedUrl, expires: 'in 2 hours',
      how: `PUT the MP4 bytes to upload_url (curl -X PUT -H 'Content-Type: video/mp4' --data-binary @video.mp4 "<upload_url>"), then pass this path as video_path on each post in tga_create_social_drafts.` };
  }
  if (p?.kind === 'card') {
    const path = `cards/${p.edition_date}-${crypto.randomUUID().slice(0, 8)}.png`;
    const { data, error } = await ctx.db.storage.from(BUCKET).createSignedUploadUrl(path);
    ctx.must(!error && data?.signedUrl, 'storage', `could not create an upload URL: ${error?.message || 'unknown'}`);
    return { path, upload_url: data.signedUrl, expires: 'in 2 hours',
      how: `PUT the PNG bytes to upload_url (curl -X PUT -H 'Content-Type: image/png' --data-binary @card.png "<upload_url>"), then pass this path as image_path on the post in tga_create_social_drafts.` };
  }
  const path = `carousels/${p.edition_date}-${crypto.randomUUID().slice(0, 8)}.pdf`;
  const { data, error } = await ctx.db.storage.from(BUCKET).createSignedUploadUrl(path);
  ctx.must(!error && data?.signedUrl, 'storage', `could not create an upload URL: ${error?.message || 'unknown'}`);
  return { path, upload_url: data.signedUrl, expires: 'in 2 hours',
    how: `PUT the PDF bytes to upload_url with Content-Type application/pdf (curl -X PUT -H 'Content-Type: application/pdf' --data-binary @carousel.pdf "<upload_url>"), then call tga_linkedin_carousel_draft with this path.` };
}

// ---------- Buffer ----------
export async function bufferGraph(query: string, variables: unknown = {}) {
  const r = await fetch('https://api.buffer.com', { method: 'POST', headers: { Authorization: 'Bearer ' + Deno.env.get('BUFFER_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(20000) });
  return await r.json().catch(() => ({}));
}

// The organization that owns a channel.
export async function linkedinOrg(channelId: string) {
  const orgs = (await bufferGraph('query { account { organizations { id name } } }'))?.data?.account?.organizations || [];
  for (const org of orgs) {
    const res = await bufferGraph('query($id: OrganizationId!) { channels(input: { organizationId: $id }) { id service } }', { id: org.id });
    if ((res?.data?.channels || []).some((c: any) => c.id === channelId)) return org.id as string;
  }
  return orgs[0]?.id as string | undefined;
}

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

export async function bufferUpload(bytes: Uint8Array, filename: string, organizationId: string) {
  const r = await fetch('https://uploads.buffer.com/uploads', { method: 'POST', signal: AbortSignal.timeout(60000),
    headers: { Authorization: 'Bearer ' + Deno.env.get('BUFFER_API_KEY'), 'Tus-Resumable': '1.0.0', 'Content-Type': 'application/offset+octet-stream',
      'Upload-Length': String(bytes.byteLength), 'Upload-Metadata': `filename ${b64(filename)},organizationId ${b64(organizationId)}` },
    body: new Blob([bytes as BlobPart]) });
  const text = await r.text();
  let j: any = {}; try { j = JSON.parse(text); } catch { /* not JSON */ }
  return { http: r.status, id: j?.id as string | undefined, status: j?.status as string | undefined, raw: r.ok ? null : text.slice(0, 300) };
}

export async function assetStatus(organizationId: string, id: string) {
  const j = await bufferGraph('query($input: AssetsInput!) { assets(input: $input) { edges { node { id status type } } } }', { input: { organizationId, ids: [id] } });
  return { status: j?.data?.assets?.edges?.[0]?.node?.status as string | undefined, errors: j?.errors ? JSON.stringify(j.errors).slice(0, 300) : null };
}

// ---------- step 2: check, upload, draft ----------
export async function linkedinCarouselDraft(ctx: Ctx & { log: (a: string, d: string | null, h: string | null, o: unknown) => PromiseLike<unknown>; linkedinChannel: () => Promise<string | undefined> }, p: any) {
  ctx.must(Deno.env.get('BUFFER_API_KEY'), 'buffer_not_configured', 'BUFFER_API_KEY secret is not set');
  ctx.must(isDate(p?.edition_date), 'edition_date', 'edition_date must be YYYY-MM-DD');
  ctx.must(p?.slides && typeof p.slides === 'object' && Array.isArray(p.slides.stories) && p.slides.stories.length >= 1 && p.slides.stories.length <= 6, 'slides', 'slides: the edition JSON the PDF was built from, with 1-6 stories');
  ctx.must(typeof p?.caption === 'string' && p.caption.trim() && p.caption.length <= 3000, 'caption', 'caption: 1-3000 characters');
  ctx.must(typeof p?.title === 'string' && p.title.trim() && p.title.length <= 120, 'title', 'title: the document title LinkedIn shows, 1-120 characters');
  ctx.must(typeof p?.path === 'string' && /^carousels\/[\w.-]+\.pdf$/.test(p.path), 'path', 'path from tga_carousel_upload_url');

  const { data: prior } = await ctx.db.from('publish_log').select('outcome').eq('action', 'linkedin_carousel').eq('edition_date', p.edition_date);
  const done = (prior || []).map((r: any) => r.outcome).find((o: any) => o?.post_id);
  if (done) return { status: 'skipped: already sent for this edition', post_id: done.post_id };
  const slot = String(p?.time || '').match(/^(\d{1,2}):(\d{2})$/);
  const live = !!slot && p.edition_date === ctx.berlinToday();

  // 1. Word-for-word check against what was actually published.
  const { data: arts } = await ctx.db.from('articles').select('slug,headline,teaser,body_markdown,placement')
    .eq('edition_date', p.edition_date).eq('status', 'published').in('placement', ['lead', 'top']);
  ctx.must(arts?.length, 'edition', 'no published lead or top stories for this edition_date');
  const check = checkClaims(extractClaims(p.slides), arts.map((a: any) => ({ slug: a.slug, text: `${a.headline}\n${a.teaser}\n${a.body_markdown}` })));
  const summary = { claims: check.results.length, failed: check.failed.map(({ slide, kind, needle, why }) => ({ slide, kind, needle, why })) };
  if (check.decision !== 'pass') {
    const out = check.decision === 'rebuild'
      ? { status: 'rebuild', failed_slides: check.failedSlides, check: summary, note: `Slide ${check.failedSlides[0]} failed the word-for-word check. Rebuild the carousel without that story (or with the figure or quote corrected to the article's wording), upload it again and call once more.` }
      : { status: 'blocked', failed_slides: check.failedSlides, check: summary, note: 'More than one slide failed the word-for-word check, so no carousel today. Post the plain-text LinkedIn post instead.' };
    await ctx.log('linkedin_carousel', p.edition_date, null, out);
    return out;
  }

  // 2. The PDF the caller uploaded: a real PDF, within Buffer's limit, one page per slide.
  const { data: blob, error } = await ctx.db.storage.from(BUCKET).download(p.path);
  ctx.must(!error && blob, 'storage', `could not read ${p.path}: ${error?.message || 'not found'} (PUT the PDF to the upload URL first)`);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  ctx.must(bytes.byteLength <= MAX_PDF, 'pdf_size', 'PDF is over 100 MB');
  ctx.must(new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-', 'pdf', 'the uploaded file is not a PDF');
  const pages = pdfPages(bytes), want = p.slides.stories.length + 2;
  ctx.must(pages === want, 'pdf_pages', `the PDF has ${pages} pages but the slides describe ${want} (cover, ${want - 2} stories, closing slide); rebuild from the same JSON`);

  // 3. Buffer: upload the document, wait until it is ready, save the LinkedIn draft.
  const channelId = await ctx.linkedinChannel();
  ctx.must(channelId, 'buffer_channel', 'no LinkedIn channel found on Buffer');
  const org = await linkedinOrg(channelId!);
  ctx.must(org, 'buffer_org', 'no Buffer organization found');
  let assetId: string | undefined = typeof p.asset_id === 'string' ? p.asset_id : undefined, st: string | undefined;
  if (!assetId) {
    const up = await bufferUpload(bytes, `sahel-brief-${p.edition_date}.pdf`, org!);
    ctx.must(up.http === 201 || up.http === 200, 'buffer_upload', `Buffer refused the upload (${up.http}): ${up.raw}`);
    assetId = up.id; st = up.status;
    ctx.must(assetId, 'buffer_upload', 'Buffer returned no asset id');
  }
  for (let wait = 5000, spent = 0; st !== 'ready' && spent < 75000; spent += wait, wait = Math.min(wait * 2, 60000)) {
    if (st === 'failed') break;
    await new Promise(r => setTimeout(r, wait));
    const a = await assetStatus(org!, assetId!); st = a.status;
    if (a.errors && !st) { const out = { status: 'asset_status_unknown', asset_id: assetId, error: a.errors, note: 'Buffer did not answer the asset status query; call again with asset_id to retry without re-uploading.' }; await ctx.log('linkedin_carousel', p.edition_date, null, out); return out; }
  }
  if (st !== 'ready') {
    const out = st === 'failed'
      ? { status: 'asset_failed', asset_id: assetId, note: 'Buffer could not process the PDF. Rebuild it and start again from tga_carousel_upload_url.' }
      : { status: 'asset_processing', asset_id: assetId, note: 'Buffer is still processing the PDF. Call again in a minute with the same arguments plus asset_id.' };
    await ctx.log('linkedin_carousel', p.edition_date, null, out);
    return out;
  }
  const assets = [{ document: { id: assetId, title: p.title.trim() } }];
  let input: any = { channelId, text: p.caption.trim(), schedulingType: 'automatic', mode: 'addToQueue', saveToDraft: true, assets };
  let action = 'draft saved';
  if (live) {
    const due = ctx.berlinTodayAt!(+slot![1], +slot![2]);
    if (Date.parse(due) > Date.now() + 120000) { input = { channelId, text: p.caption.trim(), schedulingType: 'automatic', mode: 'customScheduled', dueAt: due, assets }; action = 'scheduled ' + due; }
    else { input = { channelId, text: p.caption.trim(), schedulingType: 'automatic', mode: 'shareNow', assets }; action = 'posted now (time passed)'; }
  }
  const j = await bufferGraph('mutation($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }', { input });
  const post_id = j?.data?.createPost?.post?.id || null;
  const out = { status: post_id ? action : 'not saved', post_id, asset_id: assetId, pages, check: summary,
    error: j?.data?.createPost?.message || (j?.errors ? JSON.stringify(j.errors).slice(0, 300) : null),
    note: post_id ? (live ? 'The LinkedIn carousel is scheduled in Buffer. Do not also send a plain-text LinkedIn post at that time.' : 'Saved as an unpublished LinkedIn draft in Buffer. Nothing was posted.') : 'Buffer did not take the post; see error. Post the plain-text LinkedIn post instead.' };
  await ctx.log('linkedin_carousel', p.edition_date, null, out);
  return out;
}

export const CAROUSEL_TOOLS_SCHEMA = {
  upload: { type: 'object', required: ['edition_date'], properties: { edition_date: { type: 'string' }, kind: { enum: ['carousel', 'card', 'video'], description: 'carousel (PDF, default), card (PNG feed card for X/Bluesky) or video (MP4 for a post on any of the three services)' } } },
  draft: { type: 'object', required: ['edition_date', 'path', 'slides', 'caption', 'title'], properties: {
    edition_date: { type: 'string' }, path: { type: 'string', description: 'path returned by tga_carousel_upload_url' },
    slides: { type: 'object', description: 'the edition JSON the PDF was built from (cover, stories with slug, cta)' },
    caption: { type: 'string', description: 'post text above the carousel' }, title: { type: 'string', description: 'document title LinkedIn shows' },
    time: { type: 'string', description: 'Berlin time HH:MM: with today\'s edition the carousel is scheduled then (posted now if passed); without it, a draft' },
    asset_id: { type: 'string', description: 'only when retrying after asset_processing' } } },
};
