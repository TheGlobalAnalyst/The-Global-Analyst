import Link from 'next/link';
import { notFound } from 'next/navigation';
import StoryMeta from '../../../components/StoryMeta';
import { editorialTopicLabel } from '../../../lib/story-presentation.mjs';
import { getCountryArticles } from '../../../lib/publication-source';

export const revalidate = 300; // seconds; the publish step also refreshes pages on demand (app/api/revalidate)

export async function generateStaticParams(){ return []; }

export async function generateMetadata({params}){
  const {country} = await params;
  const data = await getCountryArticles(country, 1);
  return data ? {title: data.country.name, description: `News and analysis on ${data.country.name} from The Global Analyst.`} : {};
}

export default async function CountryPage({params}){
  const {country} = await params;
  const data = await getCountryArticles(country);
  if (!data) notFound();
  return (
    <main className="container">
      <section className="pageHero">
        <div className="kicker">Country</div>
        <h1>{data.country.name}</h1>
        <p>All our news and analysis on {data.country.name}, newest first.</p>
      </section>
      <section className="authorList">
        {data.stories.length === 0 && <p>No articles yet.</p>}
        {data.stories.map(story => (
          <article className="storyCard" key={story.canonical_key}>
            <div className="kicker">{(story.website_section !== 'News' ? story.website_section : editorialTopicLabel(story)) || data.country.name}</div>
            <h3><Link href={`/articles/${story.slug}`}>{story.headline}</Link></h3>
            <p>{story.teaser}</p>
            <StoryMeta story={story}/>
          </article>
        ))}
      </section>
    </main>
  );
}
