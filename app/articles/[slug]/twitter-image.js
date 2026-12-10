import { ogCard } from '../../../lib/og-card';
import { getArticleBySlug } from '../../../lib/publication-source';
import { storyLabel } from '../../../lib/story-presentation.mjs';

export const alt = 'Article from The Sahel Brief';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image({ params }) {
  const { slug } = await params;
  const story = await getArticleBySlug(slug).catch(() => null);
  if (!story) return ogCard({});
  const form = story.website_section && story.website_section !== 'News' ? story.website_section : '';
  return ogCard({ kicker: [form, storyLabel(story)].filter(Boolean).join(' · '), title: story.headline });
}
