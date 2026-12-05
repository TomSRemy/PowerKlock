-- requires: 047_news_vetting.sql
-- ════════════════════════════════════════════════════════════════════
-- PowerKlock · 048 · the « officiel » level in Veille › Sources
-- The owner, 5 Dec. 2026: an institution met through the press searches
-- (European Commission, Council of the EU, a ministry, a regulator) is
-- official, not press; the news admin can now choose it on the site.
-- ════════════════════════════════════════════════════════════════════
alter table public.news_vetting drop constraint if exists news_vetting_level_check;
alter table public.news_vetting add constraint news_vetting_level_check
  check (level in ('official', 'press', 'state', 'activist', 'commercial', 'association', 'unverified'));
