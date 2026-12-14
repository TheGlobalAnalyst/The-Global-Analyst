-- Outlets that refuse automatic reading (403) or no longer answer are checked by
-- WebSearch in the morning run instead (approved by Ben, 14 Dec 2026).
-- Sudan Tribune (en), SUNA, The New Humanitarian, Présidence du Tchad: 403 to our reader.
-- Agence Ecofin: its feed is empty and the site blocks AI crawlers; search only.
-- L'Essor: site unreachable; its publisher AMAP (amap.ml) stays in the sweep.
update source_registry set enabled = false
where id in ('sudantribune','suna','tnh','presidence-td','ecofin','essor');
