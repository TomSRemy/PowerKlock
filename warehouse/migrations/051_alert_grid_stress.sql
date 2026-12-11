-- requires: 043_alert_pp_day.sql
-- A « grid under stress » alert (kind 'grid_stress'), France, the day before: imbalance price PRE− above €1,000/MWh,
-- frequency under 49.95 Hz for more than 10 minutes in a row, or more than 5 GW short of the day-ahead forecasts
-- (data/history/grid_stress.json, scripts/fetch_grid_stress.py; the owner, 11 Dec. 2026, after 7 December 2026).
-- tests/test_consistency.py checks this list against the site.
alter table public.alert_rule drop constraint if exists alert_rule_kind_check;
alter table public.alert_rule add constraint alert_rule_kind_check check (kind = any (array['neg_price', 'pp', 'base_above', 'base_below',
  'cal_move', 'cal_above', 'cal_below', 'ppa_move', 'corr_break', 'grid_stress']));
