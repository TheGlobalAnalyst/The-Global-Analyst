const places = ['Burkina Faso','Mauritania','Sudan','Mali','Niger','Chad','West Africa','Western Sahara','Sahel','Senegal'];
export const AI_DISCLOSURE = 'Produced by The Global Analyst’s AI-powered newsroom.';
export function storyLabel(story) {
  return editorialTopicLabel(story) || storyGeography(story);
}
// Longer pieces show their form only (Analysis, Feature, Background); news shows topic or place.
export const isLongForm = story => !!story.website_section && story.website_section !== 'News';
export const kickerLabel = story => isLongForm(story) ? story.website_section : storyLabel(story);
export const editorialTopicLabel = story => typeof story.editorial_topic_label === 'string' ? story.editorial_topic_label.trim() : '';
export function storyGeography(story) {
  const explicit = [story.geography_label, ...(Array.isArray(story.countries)?story.countries:[])].find(s=>typeof s==='string'&&s.trim()&&s!=='Sahel');
  if (explicit) return explicit.trim();
  const headline=String(story.headline||'');
  for (const place of places) if (headline.toLocaleLowerCase('en').includes(place.toLocaleLowerCase('en'))) return place;
  const topic=Array.isArray(story.topics)?story.topics[0]:story.topic_label;
  if (topic && !/^(news|analysis|feature|background|also important|today.s lead)$/i.test(topic)) return topic;
  return 'Sahel';
}
