import { getPublicListings } from '../lib/publication-source';

export const revalidate = 3600; // refreshed on demand when an edition is published

export default async function sitemap(){
  const articles = await getPublicListings();
  return [
    {url:'https://www.theglobalanalyst.com',lastModified:new Date()},
    {url:'https://www.theglobalanalyst.com/newsletters',lastModified:new Date()},
    {url:'https://www.theglobalanalyst.com/about',lastModified:new Date()},
    ...articles.map(a => ({
      url:`https://www.theglobalanalyst.com/articles/${a.slug}`,
      lastModified:a.published_at ? new Date(a.published_at) : new Date()
    }))
  ];
}
