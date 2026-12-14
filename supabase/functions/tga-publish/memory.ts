// Weighted newsroom memory: briefing, save and recall.
//
// Weight decides how long an item stays fully present (1: 14 days, 2: 30,
// 3: 90, 4: 365, 5: always). A new mention reinforces an item and resets its
// clock. Faded items are never deleted; the briefing shows them as one-line
// gists only when room allows, and tga_memory_recall brings back the detail.

const RETENTION: Record<number, number> = { 1: 14, 2: 30, 3: 90, 4: 365 };
const KINDS = ['event', 'story', 'actor', 'country', 'calendar', 'thesis', 'idea', 'backlog'];
export const WEIGHT_RUBRIC =
  '5 landmark (never fades): coup or coup attempt, head of state killed or replaced, capital or major city falls, a state leaves or joins a bloc, a war or major front opens, a new constitution or term-limit change takes effect. ' +
  '4 major shift (1 year): mass-casualty attack or massacre, a foreign base or major military deal, sanctions or embargo decisions, a minister or army chief killed or purged, a major economic rupture (nationalisation, default, big contract cancelled). ' +
  '3 notable (90 days): significant battle or attack, high-profile arrest or release, key appointment, important bilateral visit with outcomes, a big report. ' +
  '2 routine (30 days): ordinary meetings, smaller attacks, statistics, routine statements. ' +
  '1 minor (14 days): protocol visits, small announcements. ' +
  'Re-mentioning an item reinforces it; raise its weight when a story grows.';

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
// Open items with a due date (calendar, theses, follow-ups) stay present until
// two weeks past that date, however light they are.
export const present = (m: any, today: string) => m.weight === 5 || daysBetween(m.last_reinforced, today) <= RETENTION[m.weight]
  || (m.status === 'open' && !!m.due_date && daysBetween(m.due_date, today) <= 14);
const fmtDate = (d?: string | null) => d || 'undated';
const where = (m: any) => (m.countries?.length ? m.countries.join(', ') : 'Region');
const slugify = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90).replace(/-+$/, '');

type Ctx = { db: any; must: (ok: unknown, code: string, msg?: string) => void; berlinToday: () => string };

export async function briefing(ctx: Ctx, p: any) {
  const { db } = ctx;
  const today = /^\d{4}-\d{2}-\d{2}$/.test(p?.date || '') ? p.date : ctx.berlinToday();
  const budget = Math.min(Math.max(Number(p?.budget_chars) || 45000, 10000), 120000);
  const { data: all, error } = await db.from('memories').select('*').neq('status', 'retired').limit(20000);
  if (error) throw new Error(error.message);
  const mems = (all || []) as any[];
  const since = new Date(Date.parse(today + 'T00:00:00Z') - 14 * 864e5).toISOString();
  const { data: recent } = await db.from('articles').select('edition_date,placement,genre,headline,geography_label,author_role,slug,published_at')
    .eq('status', 'published').gte('published_at', since).order('published_at', { ascending: false }).limit(300);

  const out: string[] = [];
  let used = 0;
  const add = (s: string) => { out.push(s); used += s.length + 1; };
  const room = () => budget - used;
  const byPriority = (a: any, b: any) => b.weight - a.weight || String(b.last_reinforced).localeCompare(String(a.last_reinforced));
  const live = mems.filter(m => present(m, today));
  const faded = mems.filter(m => !present(m, today));
  // Say each thing once: drop a gist that merely repeats the title, and show
  // the detail instead of the gist when the detail already begins with it.
  const stem = (s: string) => String(s || '').replace(/[…\s]+$/, '').trim();
  const body = (m: any, withDetail = false) => {
    const t = stem(m.title), g = stem(m.gist);
    let s = g && g !== t && !g.startsWith(t) ? `${m.title}: ${m.gist}` : (g.startsWith(t) && g !== t ? m.gist : m.title);
    if (withDetail && m.detail) s = stem(m.detail).startsWith(g.slice(0, 120)) ? `${m.title}: ${m.detail}` : `${s}\n${m.detail}`;
    return s.replace(/\n/g, '\n  ');
  };
  const line = (m: any, withDetail = false) => `- [w${m.weight}] ${where(m)} · ${fmtDate(m.event_date)} · ${body(m, withDetail)} (id ${m.id})`;
  const shown = new Set<string>();

  add(`# Memory briefing for ${today}`);
  add(`Present items: ${live.length}. Faded items (recallable with tga_memory_recall): ${faded.length}.`);

  // 1. Landmark events never fade. (Weight-5 stories and actors also never
  //    fade; they lead their own sections below.)
  const landmarks = mems.filter(m => m.weight === 5 && m.kind === 'event').sort((a, b) => String(b.event_date || '').localeCompare(String(a.event_date || '')));
  add(`\n## Landmarks (never forget)`);
  landmarks.forEach(m => { add(line(m)); shown.add(m.id); });

  // 2. Country state of play.
  add(`\n## Countries: state of play`);
  mems.filter(m => m.kind === 'country').sort((a, b) => a.title.localeCompare(b.title)).forEach(m => add(`### ${m.title} (updated ${m.last_reinforced})\n${m.detail || m.gist}`));

  // 3. Due now: calendar, theses and follow-ups.
  const horizon = new Date(Date.parse(today + 'T00:00:00Z') + 30 * 864e5).toISOString().slice(0, 10);
  const back = new Date(Date.parse(today + 'T00:00:00Z') - 3 * 864e5).toISOString().slice(0, 10);
  const open = mems.filter(m => m.status === 'open' && m.due_date);
  add(`\n## Calendar: next 30 days`);
  open.filter(m => m.kind === 'calendar' && m.due_date >= back && m.due_date <= horizon).sort((a, b) => a.due_date.localeCompare(b.due_date))
    .forEach(m => add(`- ${m.due_date} · ${where(m)} · ${body(m)} (id ${m.id})`));
  const overdue = open.filter(m => m.kind === 'calendar' && m.due_date < back);
  if (overdue.length) add(`Past calendar items still open (record their outcome and close them): ${overdue.map(m => m.id).join(', ')}`);
  add(`\n## Theses to check`);
  open.filter(m => m.kind === 'thesis').sort((a, b) => a.due_date.localeCompare(b.due_date))
    .forEach(m => add(`- check by ${m.due_date}${m.due_date <= today ? ' (DUE)' : ''} · ${m.gist} (id ${m.id})`));
  const follow = open.filter(m => !['calendar', 'thesis'].includes(m.kind) && m.due_date <= horizon).sort((a, b) => a.due_date.localeCompare(b.due_date));
  if (follow.length) { add(`\n## Follow-ups due`); follow.forEach(m => { add(`- ${m.due_date} · ${body(m)} (id ${m.id})`); shown.add(m.id); }); }

  // 4. What readers were told: one line per edition. Lead, top and analysis
  //    slots for 14 days; the short "also" items only for the last 3 days.
  add(`\n## Published in the last 14 days (avoid repeating; follow up where news moved)`);
  const byDate = new Map<string, any[]>();
  for (const r of recent || []) { const d = String(r.edition_date || r.published_at).slice(0, 10); if (!byDate.has(d)) byDate.set(d, []); byDate.get(d)!.push(r); }
  const recentCut = new Date(Date.parse(today + 'T00:00:00Z') - 3 * 864e5).toISOString().slice(0, 10);
  for (const [d, rows] of [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
    const seen = new Set<string>();
    const pick = (p: string) => rows.filter(r => r.placement === p && !seen.has(r.headline) && seen.add(r.headline)).map(r => r.headline).join('; ');
    const parts = [['Lead', pick('lead')], ['Top', pick('top')], ['Analysis', pick('more')], ['Also', d >= recentCut ? pick('also') : '']]
      .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
    add(`- ${d} · ${parts.join(' | ')}`);
  }

  // Keep room for the story bank and fading items, which come last.
  const reserve = Math.min(9000, Math.round(budget * 0.2));

  // 5. Running stories, then recent events and actors, by weight and recency;
  //    detail while there is room, then gist only, then title only.
  const tiers: [string, any[]][] = [
    ['Running stories', live.filter(m => m.kind === 'story' && m.status === 'open').sort(byPriority)],
    ['Recent events', live.filter(m => m.kind === 'event' && m.weight < 5).sort(byPriority)],
    ['Actors', live.filter(m => m.kind === 'actor').sort(byPriority)],
  ];
  for (const [title, list] of tiers) {
    if (!list.length) continue;
    add(`\n## ${title}`);
    let shortened = 0;
    for (const m of list) {
      if (shown.has(m.id)) continue;
      const free = room() - reserve;
      const full = line(m, m.kind === 'story');
      if (full.length < free * 0.5) add(full);
      else if (line(m).length < free * 0.3) add(line(m));
      else { shortened++; continue; }
      shown.add(m.id);
    }
    if (shortened) add(`(+${shortened} more ${title.toLowerCase()} not shown for space; recall by country or keyword)`);
  }

  // 6. Story bank: backlog and ideas, heaviest first, titles only.
  const bank = live.filter(m => ['backlog', 'idea'].includes(m.kind) && m.status === 'open').sort(byPriority);
  if (bank.length && room() > 2000) {
    add(`\n## Story bank (backlog and ideas)`);
    for (const m of bank) { if (shown.has(m.id)) continue; const s = `- [${m.kind}, w${m.weight}] ${body(m)} (id ${m.id})`; if (s.length < room() - 500) add(s); }
  }

  // 7. Faded but recent enough to jog the memory.
  const jog = faded.filter(m => daysBetween(m.last_reinforced, today) <= 180).sort(byPriority);
  if (jog.length && room() > 1500) {
    add(`\n## Fading (no longer fully present; recall if relevant)`);
    for (const m of jog) { const s = `- ${m.title} (${where(m)}, last ${m.last_reinforced}, id ${m.id})`; if (s.length < room() - 200) add(s); }
  }
  return { date: today, chars: used, budget, briefing: out.join('\n') };
}

export async function save(ctx: Ctx, p: any) {
  const { db, must } = ctx;
  const today = ctx.berlinToday();
  must(Array.isArray(p?.items) && p.items.length >= 1 && p.items.length <= 80, 'items', '1-80 items');
  const results = [];
  const errors: any[] = [];
  for (const [n, it] of p.items.entries()) {
   try {
    const id = it.id ? String(it.id) : null;
    const { data: cur } = id ? await db.from('memories').select('*').eq('id', id).maybeSingle() : { data: null };
    if (it.kind !== undefined) must(KINDS.includes(it.kind), 'kind', `kind must be one of ${KINDS.join(', ')}`);
    if (it.weight !== undefined) must(Number.isInteger(it.weight) && it.weight >= 1 && it.weight <= 5, 'weight', 'weight 1-5');
    for (const k of ['event_date', 'due_date']) if (it[k] != null) must(/^\d{4}-\d{2}-\d{2}$/.test(it[k]), k, `${k} must be YYYY-MM-DD`);
    if (it.status !== undefined) must(['open', 'closed', 'retired'].includes(it.status), 'status');
    if (it.sources !== undefined) must(Array.isArray(it.sources), 'sources', 'sources must be an array of {url, publisher}');
    const history = [...(cur?.history || [])];
    const note: string[] = [];
    if (cur && it.weight !== undefined && it.weight !== cur.weight) note.push(`weight ${cur.weight}→${it.weight}`);
    if (cur && it.status !== undefined && it.status !== cur.status) note.push(`status ${cur.status}→${it.status}`);
    if (it.note) note.push(String(it.note).slice(0, 500));
    if (note.length || !cur) history.push({ date: today, change: cur ? note.join('; ') : 'created' + (it.note ? ': ' + String(it.note).slice(0, 500) : '') });
    const reinforce = it.reinforce !== false;
    if (!cur) {
      must(it.kind && it.title && it.gist && it.weight, 'new_item', 'new items need kind, title, gist and weight');
      let newId = id || `${it.kind}-${slugify(it.title)}`;
      const { data: taken } = await db.from('memories').select('id').eq('id', newId).maybeSingle();
      if (taken) newId = `${newId}-${today.replaceAll('-', '')}`;
      const row = { id: newId, kind: it.kind, title: it.title, gist: it.gist, detail: it.detail ?? null, countries: it.countries ?? [],
        weight: it.weight, event_date: it.event_date ?? null, due_date: it.due_date ?? null, status: it.status ?? 'open',
        sources: it.sources ?? [], related: it.related ?? [], history, first_seen: today, last_reinforced: today };
      const { error } = await db.from('memories').insert(row);
      if (error) throw new Error(`${newId}: ${error.message}`);
      results.push({ id: newId, created: true });
    } else {
      const patch: any = { history };
      for (const k of ['kind', 'title', 'gist', 'detail', 'countries', 'weight', 'event_date', 'due_date', 'status', 'related']) if (it[k] !== undefined) patch[k] = it[k];
      if (Array.isArray(it.sources)) {
        const seen = new Set((cur.sources || []).map((s: any) => s.url));
        patch.sources = [...(cur.sources || []), ...it.sources.filter((s: any) => s?.url && !seen.has(s.url))].slice(-60);
      }
      if (reinforce) patch.last_reinforced = today;
      const { error } = await db.from('memories').update(patch).eq('id', cur.id);
      if (error) throw new Error(`${cur.id}: ${error.message}`);
      results.push({ id: cur.id, updated: Object.keys(patch).filter(k => k !== 'history'), reinforced: reinforce });
    }
   } catch (e) {
    // One bad item never stops the rest of the batch.
    errors.push({ item: n + 1, id: it?.id ?? null, title: it?.title ?? null, error: String((e as Error)?.message || e) });
   }
  }
  return { saved: results.length, failed: errors.length, results, errors,
    ...(errors.length ? { note: 'Some items were not saved; fix them and save only those again.' } : {}) };
}

export async function recall(ctx: Ctx, p: any) {
  const { db } = ctx;
  let q = db.from('memories').select('*');
  if (p?.id) q = q.eq('id', p.id);
  if (p?.kind) q = q.eq('kind', p.kind);
  if (p?.country) q = q.contains('countries', [p.country]);
  if (p?.query) {
    const s = String(p.query).replace(/[%,()]/g, ' ').trim().slice(0, 80);
    q = q.or(`title.ilike.%${s}%,gist.ilike.%${s}%,detail.ilike.%${s}%`);
  }
  if (!p?.include_retired) q = q.neq('status', 'retired');
  const { data, error } = await q.order('weight', { ascending: false }).order('last_reinforced', { ascending: false }).limit(Math.min(Number(p?.limit) || 20, 100));
  if (error) throw new Error(error.message);
  const today = ctx.berlinToday();
  return { count: data.length, items: data.map((m: any) => ({ ...m, present: present(m, today) })) };
}

export const MEMORY_TOOLS_SCHEMA = {
  briefing: { type: 'object', properties: { date: { type: 'string' }, budget_chars: { type: 'number' } } },
  save: { type: 'object', required: ['items'], properties: { items: { type: 'array', items: { type: 'object', properties: {
    id: { type: 'string', description: 'Existing id to update or reinforce; omit to create.' },
    kind: { enum: KINDS }, title: { type: 'string' }, gist: { type: 'string', description: 'One or two sentences: the current state, written to be read cold.' },
    detail: { type: 'string', description: 'Fuller account with dates and figures (stories and countries).' },
    countries: { type: 'array', items: { type: 'string' } }, weight: { type: 'integer', minimum: 1, maximum: 5 },
    event_date: { type: 'string' }, due_date: { type: 'string', description: 'Calendar date, thesis check-by date or follow-up date.' },
    status: { enum: ['open', 'closed', 'retired'] }, related: { type: 'array', items: { type: 'string' } },
    sources: { type: 'array', items: { type: 'object', properties: { url: { type: 'string' }, publisher: { type: 'string' }, date: { type: 'string' } } } },
    reinforce: { type: 'boolean', description: 'Default true: this mention resets the item’s clock.' },
    note: { type: 'string', description: 'Why it changed, kept in the item’s history.' } } } } } },
  recall: { type: 'object', properties: { id: { type: 'string' }, query: { type: 'string' }, country: { type: 'string' }, kind: { enum: KINDS },
    include_retired: { type: 'boolean' }, limit: { type: 'number' } } },
};
