import Link from 'next/link';
import { articleProfileSlug, getEditorialProfile } from '../lib/editorial-team.mjs';

// The byline shows the newsroom role's current name (e.g. "AI Security Analyst"),
// so older articles follow renames; the stored credit is the fallback.
export default function StoryMeta({story}){
  const date = story.published_at
    ? new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric'}).format(new Date(story.published_at))
    : '';
  const slug = articleProfileSlug(story) || story.author_role_slug || 'general-analyst';
  const name = getEditorialProfile(slug)?.role || story.author_role;
  return (
    <div className="meta">
      <Link className="byline" href={`/authors/${slug}`}><strong>{name}</strong></Link>
      {date && <span> · {date}</span>}
    </div>
  );
}
