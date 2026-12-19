import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractClaims, checkClaims, pdfPages } from '../supabase/functions/tga-publish/carousel.ts';

const ed = JSON.parse(readFileSync(new URL('./fixtures/carousel-2026-12-19.json', import.meta.url)));
const S = i => ed.stories[i].slug;

// Short stand-ins for the published 19 Dec articles, holding the passages the slides quote.
const articles = [
  { slug: S(0), text: 'The spokesperson said they "should expect to share in the isolation of a withering regime".' },
  { slug: S(1), text: '"Today there are offences that can lead to journalists being deprived of their liberty."' },
  { slug: S(2), text: 'it struck "direct and precise blows" ... destroyed an Africa Corps Su-24 combat aircraft' },
  { slug: S(3), text: 'The same day, 225 people left Gedaref city' },
  { slug: S(4), text: 'Mauritania says it expelled 30,115 foreigners in 2026. 57 migrant-smuggling networks. 1,612,644 drug pills, 755 kg of hashish and 285 kg of cannabis' },
];

test('claims cover every figure and quotation on the slides', () => {
  const c = extractClaims(ed).map(x => `${x.slide}|${x.kind}|${x.needle}`);
  for (const want of ['1|figure|30,115', '2|quote|should expect to share in the isolation of a withering regime',
    '3|quote|Today there are offences that can lead to journalists being deprived of their liberty',
    '4|quote|direct and precise blows', '5|figure|225', '6|figure|1,612,644', '6|figure|755 kg', '6|figure|285 kg'])
    assert.ok(c.includes(want), want);
  assert.ok(!c.some(x => x.startsWith('7|')), 'the closing slide carries no claims');
});

test('the 19 Dec carousel passes', () => {
  const r = checkClaims(extractClaims(ed), articles);
  assert.equal(r.decision, 'pass', JSON.stringify(r.failed));
});

test('one wrong figure means rebuild without that slide', () => {
  const bad = structuredClone(ed); bad.stories[3].figure.value = '252';
  const r = checkClaims(extractClaims(bad), articles);
  assert.equal(r.decision, 'rebuild'); assert.deepEqual(r.failedSlides, [5]);
});

test('two failing slides block the carousel', () => {
  const bad = structuredClone(ed); bad.stories[3].figure.value = '252';
  bad.stories[1].quote.text = 'Journalists will be jailed.';
  const r = checkClaims(extractClaims(bad), articles);
  assert.equal(r.decision, 'blocked'); assert.deepEqual(r.failedSlides, [3, 5]);
});

test('a figure is checked against its own story, not the whole edition', () => {
  const bad = structuredClone(ed); bad.stories[3].figure.value = '30,115';
  assert.deepEqual(checkClaims(extractClaims(bad), articles).failedSlides, [5]);
});

test('a slide whose slug is not a published lead or top story fails', () => {
  const bad = structuredClone(ed); bad.stories[0].slug = 'not-in-this-edition';
  assert.deepEqual(checkClaims(extractClaims(bad), articles).failedSlides, [2]);
});

test('curly quotes and thin number spacing still match', () => {
  const r = checkClaims([{ slide: 2, slug: 'a', kind: 'figure', needle: '30,115' }, { slide: 2, slug: 'a', kind: 'quote', needle: "the juntas' pact" }],
    [{ slug: 'a', text: 'expelled 30 115 people; the juntas’ pact' }]);
  assert.equal(r.decision, 'pass');
});

test('bar chart values are checked', () => {
  const e = { cover: {}, stories: [{ slug: 'a', bars: { title: 'Refugees', rows: [['In Mali', 227850]] } }] };
  assert.ok(extractClaims(e).some(c => c.needle === '227,850'));
});

test('PDF pages are counted', () => {
  const pdf = '%PDF-1.4\n1 0 obj<</Type /Pages /Count 2>>endobj 2 0 obj<</Type /Page>>endobj 3 0 obj<</Type/Page/Parent 1 0 R>>endobj';
  assert.equal(pdfPages(new TextEncoder().encode(pdf)), 2);
});
