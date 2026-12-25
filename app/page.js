import {storyLabel, editorialTopicLabel} from '../lib/story-presentation.mjs';
import Link from 'next/link';
import StoryMeta from '../components/StoryMeta';
import { getHomepageData } from '../lib/publication-source';
import SubscribeForm from '../components/SubscribeForm';

export const revalidate = 300; // seconds; the publish step also refreshes pages on demand (app/api/revalidate)

const place = story => story.geography_label || story.countries?.[0] || 'Sahel';

export default async function Home(){
  const {featured, topNews, moreNews, analysis, countries} = await getHomepageData();

  return (
    <main>
      {featured && (
        <section className="hero">
          <div className="container">
            <div className="kicker">{storyLabel(featured)}</div>
            <h1 className="heroTitle"><Link href={`/articles/${featured.slug}`}>{featured.headline}</Link></h1>
            <p className="heroDeck">{featured.teaser}</p>
            <StoryMeta story={featured}/>
          </div>
        </section>
      )}

      {analysis.length > 0 && <section className="section" id="analysis">
        <div className="container">
          <div className="sectionHeader"><h2 className="sectionTitle">Analysis &amp; More</h2><Link href="/analysis">All analysis →</Link></div>
          <div className="analysisGrid">
            {analysis.map(story => (
              <article className="analysisCard" key={story.canonical_key}>
                <div className="kicker">{story.website_section}</div>
                <h3><Link href={`/articles/${story.slug}`}>{story.headline}</Link></h3>
                <p>{story.teaser}</p>
                <StoryMeta story={story}/>
              </article>
            ))}
          </div>
        </div>
      </section>}

      <section className="section" id="news">
        <div className="container">
          <div className="sectionHeader"><h2 className="sectionTitle">Top News</h2><Link href="/news">All news →</Link></div>
          <div className="storyGrid">
            {topNews.map(story => (
              <article className="storyCard" key={story.canonical_key}>
                <div className="kicker">{editorialTopicLabel(story) || place(story)}</div>
                <h3><Link href={`/articles/${story.slug}`}>{story.headline}</Link></h3>
                <p>{story.teaser}</p>
                <StoryMeta story={story}/>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="newsletterBand">
        <div className="container newsletterInner">
          <div>
            <div className="kicker" style={{color:'white'}}>Daily newsletter</div>
            <h2>The Sahel Brief</h2>
            <p>Start the day knowing what changed across the Sahel. Broad multilingual monitoring, regional context and verification bring the developments worth your attention into focus.</p>
          </div>
          <SubscribeForm tone="red" id="band-email"/>
        </div>
      </section>

      {moreNews.length > 0 && <section className="section">
        <div className="container">
          <div className="sectionHeader"><h2 className="sectionTitle">More News</h2><Link href="/news">All news →</Link></div>
          <ul className="newsList">
            {moreNews.map(story => (
              <li key={story.canonical_key}>
                <span className="listPlace">{place(story)}</span>
                <Link href={`/articles/${story.slug}`}>{story.headline}</Link>
              </li>
            ))}
          </ul>
        </div>
      </section>}

      <section className="section" id="countries">
        <div className="container">
          <div className="sectionHeader"><h2 className="sectionTitle">By country</h2></div>
          <div className="countryGrid">
            {countries.map(c => (
              <div className="countryBlock" key={c.slug}>
                <h3><Link href={`/countries/${c.slug}`}>{c.name}</Link></h3>
                <ul>
                  {c.stories.map(story => (
                    <li key={story.canonical_key}><Link href={`/articles/${story.slug}`}>{story.headline}</Link></li>
                  ))}
                </ul>
                <Link className="countryMore" href={`/countries/${c.slug}`}>All {c.name} coverage →</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="aiBand">
        <div className="container"><strong>AI-powered news and analysis.</strong> Every morning our newsroom reads the region’s reporting in French, Arabic and English and links every source it uses. <Link href="/about">How we work →</Link></div>
      </div>
    </main>
  );
}
