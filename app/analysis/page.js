import {editorialTopicLabel} from '../../lib/story-presentation.mjs';
import Link from 'next/link';
import StoryMeta from '../../components/StoryMeta';
import { getAnalysisArchive } from '../../lib/publication-source';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Analysis & More', description: 'Analysis, features and background from The Global Analyst on the Sahel.' };

export default async function AnalysisArchive({ searchParams }) {
  const query = await searchParams;
  const requested = Number(query?.page || 1);
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
  const pageSize = 24;
  const { articles, total } = await getAnalysisArchive(page, pageSize);
  const lastPage = Math.max(1, Math.ceil(total / pageSize));

  return (
    <main className="container">
      <section className="section listingPage">
        <div className="sectionHeader"><h1 className="sectionTitle">Analysis &amp; More</h1>{page > 1 && <span className="meta">Page {page} of {lastPage}</span>}</div>
        {articles.length === 0 ? <p>No pieces on this page.</p> : (
          <div className="storyGrid">
            {articles.map(story => (
              <article className="storyCard" key={story.id || story.canonical_key}>
                <div className="kicker">{[story.website_section, editorialTopicLabel(story)].filter(Boolean).join(' · ')}</div>
                <h3><Link href={`/articles/${story.slug}`}>{story.headline}</Link></h3>
                <p>{story.teaser}</p>
                <StoryMeta story={story}/>
              </article>
            ))}
          </div>
        )}
        {lastPage > 1 && (
          <nav aria-label="Analysis archive pages" style={{display:'flex',gap:'24px',margin:'32px 0'}}>
            {page > 1 && <Link href={page === 2 ? '/analysis' : `/analysis?page=${page - 1}`}>← Newer pieces</Link>}
            <span>Page {page} of {lastPage}</span>
            {page < lastPage && <Link href={`/analysis?page=${page + 1}`}>Older pieces →</Link>}
          </nav>
        )}
      </section>
    </main>
  );
}
