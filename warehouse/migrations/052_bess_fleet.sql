-- ════════════════════════════════════════════════════════════════════
-- PowerKlock warehouse · 052 · grid batteries as published, every zone
-- data/history/bess_fleet/<ZONE>/YYYY-MM.json (scripts/fetch_bess_fleet.py):
-- France from RTE éCO2mix real-time, before that Energy-Charts (which
-- republishes RTE); Belgium (Elia) and the other zones from Energy-Charts,
-- ENTSO-E B25 where Energy-Charts has nothing. France's consolidated
-- éCO2mix days carry no battery fields, so market.fr_eco2mix_day.battery_net_mw
-- is empty before 1 Nov. 2026: this table holds the whole history.
-- ════════════════════════════════════════════════════════════════════
create table if not exists market.bess_fleet_day (
  zone            text not null references meta.zone(zone),
  delivery_date   date not null,
  resolution_min  smallint not null,           -- 15 or 60
  discharge_mw    real[],                      -- injection into the grid, >= 0
  charge_mw       real[],                      -- withdrawal from the grid, >= 0
  source          text not null,               -- rte | ec | entsoe
  loaded_at       timestamptz not null default now(),
  primary key (zone, delivery_date)
);
create index if not exists bess_fleet_day_date on market.bess_fleet_day (delivery_date);

create or replace view analytics.bess_fleet_daily as
select zone, delivery_date, resolution_min, source,
       (select sum(v) from unnest(discharge_mw) v) * resolution_min / 60.0 as discharge_mwh,
       (select sum(v) from unnest(charge_mw) v) * resolution_min / 60.0 as charge_mwh,
       (select max(v) from unnest(discharge_mw) v) as max_discharge_mw,
       (select max(v) from unnest(charge_mw) v) as max_charge_mw
from market.bess_fleet_day;

comment on table market.bess_fleet_day is 'Grid-scale batteries as published, per zone and Paris-clock day (local clock of the zone): discharge and charge in MW, both >= 0, one value per slot (96 quarter-hours or 24 hours). FR: RTE éCO2mix real-time since Sep. 2026, Energy-Charts (RTE figures) before, from May 2025.';
comment on view analytics.bess_fleet_daily is 'Daily energy discharged and charged by grid batteries (MWh) and the peak MW, per zone.';

grant select on market.bess_fleet_day, analytics.bess_fleet_daily to pk_reader;
do $$ begin
  if exists (select from pg_roles where rolname = 'pk_mcp_member') then
    grant select on market.bess_fleet_day, analytics.bess_fleet_daily to pk_mcp_member, pk_mcp_admin;
  end if;
end $$;
