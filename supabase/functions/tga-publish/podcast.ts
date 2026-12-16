// The Sahel Brief podcast on Buzzsprout.
//
// The Buzzsprout API token lives only in this function's secrets
// (BUZZSPROUT_API_TOKEN, optional BUZZSPROUT_PODCAST_ID) and never reaches the model.
// Flow, one episode per edition date:
//   1. tga_podcast_create_episode: creates a private episode (or reuses the one for
//      that date) and starts an upload; returns a presigned upload_url.
//   2. The caller PUTs the MP3 bytes to upload_url (no auth header, exact byte_size).
//   3. tga_podcast_complete_upload: attaches the file; Buzzsprout starts encoding.
//   4. tga_podcast_publish_episode: once encoding is done, publishes today's episode.
//      Any other date (a test) stays private.

const API = 'https://www.buzzsprout.com/api';
const DEFAULT_PODCAST_ID = '2671799';
const USER_AGENT = 'TheGlobalAnalyst-tga-publish/1.6 (+https://www.theglobalanalyst.com)';

type Ctx = { db: any; must: (ok: unknown, code: string, msg?: string) => void; berlinToday: () => string };

const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const podcastId = () => (Deno.env.get('BUZZSPROUT_PODCAST_ID') || DEFAULT_PODCAST_ID).trim();
// BUZZSPROUT_API_TOKEN is the documented name; the other spellings are accepted too.
const TOKEN_NAMES = ['BUZZSPROUT_API_TOKEN', 'BUZZSPROUT_API_KEY', 'BUZZSPROUT_TOKEN', 'BUZZSPROUT_KEY', 'BUZZSPROUT_API'];
const tokenName = () => TOKEN_NAMES.find(n => (Deno.env.get(n) || '').trim());
const buzzSecretNames = () => { try { return Object.keys(Deno.env.toObject()).filter(k => /buzz/i.test(k)).sort(); } catch { return []; } };
export const buzzsproutConfigured = () => !!tokenName();

class BuzzError extends Error { constructor(public code: string, msg: string) { super(msg); } }

async function buzz(ctx: Ctx, method: string, path: string, body?: unknown) {
  const name = tokenName();
  ctx.must(name, 'buzzsprout_not_configured', 'BUZZSPROUT_API_TOKEN secret is not set');
  const token = Deno.env.get(name!)!.trim().replace(/^Token token=/i, '');
  const r = await fetch(API + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Token token=${token}`, 'User-Agent': USER_AGENT, Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json; charset=utf-8' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  if (r.status === 401 || r.status === 403) throw new BuzzError('buzzsprout_unauthorized', `${r.status}: the ${name} secret was refused (check the token under Profile → API in Buzzsprout)`);
  if (!r.ok) throw new BuzzError('buzzsprout_rejected', `${r.status}: ${text.slice(0, 300)}`);
  try { return text ? JSON.parse(text) : {}; } catch { return { http_status: r.status }; }
}

// Wrap Buzzsprout errors as the caller's Fail via must(false, ...).
async function call<T>(ctx: Ctx, fn: () => Promise<T>): Promise<T> {
  try { return await fn(); }
  catch (e) { if (e instanceof BuzzError) ctx.must(false, e.code, e.message); throw e; }
}

const log = (ctx: Ctx, action: string, edition_date: string, outcome: unknown) =>
  ctx.db.from('publish_log').insert({ action, edition_date, input_sha256: null, outcome });

async function lastLog(ctx: Ctx, action: string, edition_date: string) {
  const { data } = await ctx.db.from('publish_log').select('outcome').eq('action', action).eq('edition_date', edition_date)
    .order('id', { ascending: false }).limit(1);
  return data?.[0]?.outcome as any | undefined;
}

const view = (ep: any) => ep && ({ id: ep.id, title: ep.title, private: ep.private, published_at: ep.published_at,
  duration: ep.duration, encoding_done: typeof ep.duration === 'number' && ep.duration > 0, audio_url: ep.audio_url || null });

// For tga_status: is the token set and accepted, and which podcast it reaches.
export async function podcastStatus(ctx: Ctx) {
  if (!buzzsproutConfigured()) return { configured: false, podcast_id: podcastId(), secrets_named_buzz: buzzSecretNames() };
  try {
    const list = await buzz(ctx, 'GET', '/podcasts');
    const pods = Array.isArray(list) ? list : [];
    return { configured: true, secret: tokenName(), auth_ok: true, podcast_id: podcastId(), podcast_found: pods.some((p: any) => String(p.id) === podcastId()),
      podcasts: pods.map((p: any) => ({ id: p.id, title: p.title })) };
  } catch (e) { return { configured: true, secret: tokenName(), auth_ok: false, podcast_id: podcastId(), error: (e as Error).message }; }
}

function validateMeta(ctx: Ctx, p: any) {
  ctx.must(isDate(p?.edition_date), 'edition_date', 'edition_date must be YYYY-MM-DD');
  ctx.must(typeof p.title === 'string' && p.title.trim() && p.title.length <= 255 && !/[\r\n]/.test(p.title), 'title', 'one-line title, max 255');
  ctx.must(p.description === undefined || (typeof p.description === 'string' && p.description.length <= 20000), 'description', 'description max 20000 characters');
  ctx.must(p.episode_number === undefined || (Number.isInteger(p.episode_number) && p.episode_number > 0), 'episode_number');
  ctx.must(p.tags === undefined || (typeof p.tags === 'string' && p.tags.length <= 500), 'tags', 'tags is a comma-separated string');
}

export async function createEpisode(ctx: Ctx, p: any) {
  validateMeta(ctx, p);
  ctx.must(typeof p.filename === 'string' && /^[\w.-]{1,120}\.mp3$/i.test(p.filename), 'filename', 'filename must be a plain name ending in .mp3');
  ctx.must(Number.isInteger(p.byte_size) && p.byte_size > 10000 && p.byte_size <= 500 * 1024 * 1024, 'byte_size', 'byte_size must be the exact file size in bytes (max 500 MB)');
  const id = podcastId();
  const published = await lastLog(ctx, 'podcast_published', p.edition_date);
  ctx.must(!published, 'already_published', `the episode for ${p.edition_date} is already published (episode ${published?.episode_id})`);
  const meta: Record<string, unknown> = { title: p.title.trim(), description: (p.description || '').trim(), explicit: false, episode_type: 'full' };
  if (p.episode_number) meta.episode_number = p.episode_number;
  if (p.tags) meta.tags = p.tags;
  if (p.artist) meta.artist = String(p.artist).slice(0, 255);

  // One episode per edition date: a re-run reuses the episode it created before.
  const prior = await lastLog(ctx, 'podcast_episode', p.edition_date);
  let episode: any = null;
  if (prior?.episode_id) episode = await call(ctx, () => buzz(ctx, 'PATCH', `/${id}/episodes/${prior.episode_id}`, { ...meta, private: true })).catch(() => null);
  const reused = !!episode;
  if (!episode) {
    episode = await call(ctx, () => buzz(ctx, 'POST', `/${id}/episodes`, { ...meta, private: true }));
    ctx.must(episode?.id, 'buzzsprout_no_id');
    await log(ctx, 'podcast_episode', p.edition_date, { episode_id: episode.id, title: meta.title });
  }
  const start = await call(ctx, () => buzz(ctx, 'POST', `/${id}/episodes/${episode.id}/uploads`, { filename: p.filename, type: 'audio/mpeg', byte_size: p.byte_size }));
  const up = start?.upload;
  ctx.must(up?.id && up?.upload_url, 'buzzsprout_no_upload', 'Buzzsprout returned no upload URL');
  return {
    status: 'upload_started', edition_date: p.edition_date, episode_id: episode.id, reused_episode: reused, upload_id: up.id, upload_url: up.upload_url,
    next: `PUT exactly ${p.byte_size} bytes of the MP3 to upload_url with no Authorization header (curl -sS -X PUT "<upload_url>" -H "Content-Length: ${p.byte_size}" --data-binary @file.mp3), then call tga_podcast_complete_upload with edition_date, episode_id and upload_id. The URL expires after 6 hours.`,
  };
}

export async function completeUpload(ctx: Ctx, p: any) {
  ctx.must(isDate(p?.edition_date), 'edition_date');
  ctx.must(Number.isInteger(p.episode_id), 'episode_id');
  ctx.must(typeof p.upload_id === 'string' && p.upload_id.trim(), 'upload_id');
  const prior = await lastLog(ctx, 'podcast_episode', p.edition_date);
  ctx.must(prior?.episode_id === p.episode_id, 'episode_mismatch', `episode ${p.episode_id} is not the episode created for ${p.edition_date}`);
  const ep = await call(ctx, () => buzz(ctx, 'POST', `/${podcastId()}/episodes/${p.episode_id}/uploads/${encodeURIComponent(p.upload_id)}/complete`));
  const out = { status: 'upload_completed', edition_date: p.edition_date, episode: view(ep?.episode ?? ep) };
  await log(ctx, 'podcast_upload', p.edition_date, out);
  return { ...out, next: 'Buzzsprout is encoding. Call tga_podcast_publish_episode; if it answers encoding, wait a minute and call it again.' };
}

export async function publishEpisode(ctx: Ctx, p: any) {
  ctx.must(isDate(p?.edition_date), 'edition_date');
  const done = await lastLog(ctx, 'podcast_published', p.edition_date);
  if (done) return { status: 'already_published', ...done };
  const prior = await lastLog(ctx, 'podcast_episode', p.edition_date);
  ctx.must(prior?.episode_id, 'no_episode', `no episode was created for ${p.edition_date}`);
  const id = podcastId();
  const ep = view(await call(ctx, () => buzz(ctx, 'GET', `/${id}/episodes/${prior.episode_id}`)));
  if (!ep.encoding_done) return { status: 'encoding', episode: ep, next: 'Not ready yet: wait about a minute and call again. If it stays at -1 for 15 minutes, the upload was probably not completed.' };
  // Only today's edition goes public; any other date (a test) stays private.
  if (p.edition_date !== ctx.berlinToday()) return { status: 'kept_private', reason: 'not today\'s edition (test): the episode stays private', episode: ep };
  const pub = view(await call(ctx, () => buzz(ctx, 'PATCH', `/${id}/episodes/${prior.episode_id}`, { private: false })));
  ctx.must(pub && pub.private === false, 'buzzsprout_not_published', 'Buzzsprout did not confirm the episode as public');
  const outcome = { episode_id: pub.id, title: pub.title, published_at: pub.published_at, duration: pub.duration, audio_url: pub.audio_url,
    rss: `https://rss.buzzsprout.com/${id}.rss` };
  await log(ctx, 'podcast_published', p.edition_date, outcome);
  return { status: 'published', ...outcome };
}

// Read-only: the newest episodes, to check what is live.
export async function listEpisodes(ctx: Ctx, p: any) {
  const limit = Math.min(Math.max(Number(p?.limit) || 5, 1), 20);
  const list = await call(ctx, () => buzz(ctx, 'GET', `/${podcastId()}/episodes`));
  return { episodes: (Array.isArray(list) ? list : []).slice(0, limit).map(view) };
}

const date = { type: 'string', description: 'Edition date YYYY-MM-DD (Berlin). Only today\'s date is ever published; other dates are private tests.' };
export const PODCAST_TOOLS_SCHEMA = {
  create: { type: 'object', required: ['edition_date', 'title', 'filename', 'byte_size'], properties: {
    edition_date: date, title: { type: 'string' }, description: { type: 'string', description: 'Show notes (HTML or plain text)' },
    filename: { type: 'string', description: 'e.g. sahel-brief-2026-12-17.mp3' }, byte_size: { type: 'integer', description: 'Exact MP3 size in bytes' },
    episode_number: { type: 'integer' }, tags: { type: 'string', description: 'Comma-separated' }, artist: { type: 'string' } } },
  complete: { type: 'object', required: ['edition_date', 'episode_id', 'upload_id'], properties: {
    edition_date: date, episode_id: { type: 'integer' }, upload_id: { type: 'string' } } },
  publish: { type: 'object', required: ['edition_date'], properties: { edition_date: date } },
  list: { type: 'object', properties: { limit: { type: 'integer', description: '1-20, default 5' } } },
};
