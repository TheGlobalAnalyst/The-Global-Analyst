-- Research layer: international organisations, data providers, think tanks and
-- analysis magazines. Swept with a 14-day window and used mainly for analyses.
alter table public.source_registry add column if not exists layer text not null default 'news'
  check (layer in ('news', 'research'));

insert into public.source_registry (id, name, country, lang, start_url, feed_url, enabled, layer) values
  ('acled', 'ACLED', 'Research', 'en', 'https://acleddata.com/', null, true, 'research'),
  ('fewsnet', 'FEWS NET', 'Research', 'en', 'https://fews.net/west-africa', null, true, 'research'),
  ('iom-dtm', 'IOM Displacement Tracking Matrix', 'Research', 'en', 'https://dtm.iom.int/', null, true, 'research'),
  ('unhcr', 'UNHCR', 'Research', 'en', 'https://www.unhcr.org/news', null, true, 'research'),
  ('wfp', 'WFP', 'Research', 'en', 'https://www.wfp.org/news', null, true, 'research'),
  ('un-news-africa', 'UN News Africa', 'Research', 'en', 'https://news.un.org/en/news/region/africa', 'https://news.un.org/feed/subscribe/en/news/region/africa/feed/rss.xml', true, 'research'),
  ('scr', 'Security Council Report', 'Research', 'en', 'https://www.securitycouncilreport.org/', null, true, 'research'),
  ('crisisgroup', 'International Crisis Group', 'Research', 'en', 'https://www.crisisgroup.org/africa/sahel', null, true, 'research'),
  ('hrw', 'Human Rights Watch', 'Research', 'en', 'https://www.hrw.org/africa', null, true, 'research'),
  ('amnesty', 'Amnesty International', 'Research', 'en', 'https://www.amnesty.org/en/latest/', 'https://www.amnesty.org/en/feed/', true, 'research'),
  ('swp', 'SWP Berlin', 'Research', 'en', 'https://www.swp-berlin.org/en/', null, true, 'research'),
  ('brookings', 'Brookings', 'Research', 'en', 'https://www.brookings.edu/', 'https://www.brookings.edu/feed/', true, 'research'),
  ('chathamhouse', 'Chatham House', 'Research', 'en', 'https://www.chathamhouse.org/', null, true, 'research'),
  ('ecfr', 'ECFR', 'Research', 'en', 'https://ecfr.eu/', 'https://ecfr.eu/feed/', true, 'research'),
  ('ifri', 'IFRI', 'Research', 'fr', 'https://www.ifri.org/fr', null, true, 'research'),
  ('clingendael', 'Clingendael', 'Research', 'en', 'https://www.clingendael.org/', null, true, 'research'),
  ('iss-africa', 'ISS Africa', 'Research', 'en', 'https://issafrica.org/iss-today', null, true, 'research'),
  ('africacenter', 'Africa Center for Strategic Studies', 'Research', 'en', 'https://africacenter.org/', 'https://africacenter.org/feed/', true, 'research'),
  ('timbuktu', 'Timbuktu Institute', 'Research', 'fr', 'https://timbuktu-institute.org/', null, true, 'research'),
  ('pcns', 'Policy Center for the New South', 'Research', 'en', 'https://www.policycenter.ma/', null, true, 'research'),
  ('carnegie', 'Carnegie Endowment', 'Research', 'en', 'https://carnegieendowment.org/', null, true, 'research'),
  ('rusi', 'RUSI', 'Research', 'en', 'https://www.rusi.org/', null, true, 'research'),
  ('foreignpolicy', 'Foreign Policy', 'Research', 'en', 'https://foreignpolicy.com/', 'https://foreignpolicy.com/feed/', true, 'research'),
  ('conversation-africa', 'The Conversation Africa', 'Research', 'en', 'https://theconversation.com/africa', 'https://theconversation.com/africa/articles.atom', true, 'research'),
  ('warontherocks', 'War on the Rocks', 'Research', 'en', 'https://warontherocks.com/', 'https://warontherocks.com/feed/', true, 'research'),
  ('criticalthreats', 'Critical Threats', 'Research', 'en', 'https://www.criticalthreats.org/', null, true, 'research')
on conflict (id) do nothing;

-- These sites refuse automatic reading (403 or robots.txt); the morning run covers them by web search.
update public.source_registry set enabled = false, last_error = 'blocks automatic reading (403 or robots.txt); covered by web search'
  where id in ('crisisgroup', 'chathamhouse', 'clingendael', 'ifri', 'unhcr', 'africacenter', 'un-news-africa');
