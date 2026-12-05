-- requires: 046_news_post_image.sql (news_post.image, share_post with 6 arguments)
-- ════════════════════════════════════════════════════════════════════
-- PowerKlock · 050 · why a LinkedIn post came without its text
-- The owner's wish (5 Dec. 2026): a post sent from the phone without its public text says why, so the cause is known
-- afterwards (until now only the phone's notification said it). The Worker (workers/ask › POST /share) gives a short code:
--   link_only  the phone sent the link alone (shared from the LinkedIn app: no open page to read)
--   login      the page the phone had open was LinkedIn's sign-in page
--   no_desc    the page's preview tags carry no description
--   no_meta    a page arrived without preview tags
-- The code is cleared once the text arrives (a post shared again fills what was missing). Only the person who added the
-- post sees it on the site.
-- ════════════════════════════════════════════════════════════════════
alter table public.news_post add column if not exists desc_reason text
  check (desc_reason is null or desc_reason in ('link_only', 'login', 'no_desc', 'no_meta'));

drop function if exists public.share_post(text, text, text, text, text, text);
create or replace function public.share_post(p_key text, p_url text, p_author text default null, p_note text default null, p_desc text default null, p_image text default null, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r share_key; d date := (now() at time zone 'Europe/Paris')::date; u text; n integer;
  img text := case when p_image ~ '^https://(media|static)\.licdn\.com/' and length(p_image) <= 1000 then p_image end;
  dsc text := nullif(left(trim(coalesce(p_desc, '')), 1500), '');
  why text := case when dsc is null and p_reason in ('link_only', 'login', 'no_desc', 'no_meta') then p_reason end;
begin
  select * into r from share_key where key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown key'); end if;
  if not exists (select 1 from user_access where user_id = r.user_id and status = 'approved') then
    return jsonb_build_object('ok', false, 'reason', 'not approved');
  end if;
  if r.day = d and r.sent >= 50 then return jsonb_build_object('ok', false, 'reason', 'quota'); end if;
  u := split_part(split_part(trim(coalesce(p_url, '')), '?', 1), '#', 1);   -- the link without its tracking parameters
  if u !~ '^https://([a-z]+\.)?linkedin\.com/' or length(u) > 600 then return jsonb_build_object('ok', false, 'reason', 'not a linkedin link'); end if;
  update share_key set day = d, sent = case when r.day = d then r.sent + 1 else 1 end where user_id = r.user_id;
  if exists (select 1 from news_post where url = u) then
    -- shared again: fill what was missing (the text, a better author name, a note, a fresh image address, why the text is missing)
    update news_post set description = coalesce(description, dsc),
        author = coalesce(nullif(left(trim(coalesce(p_author, '')), 80), ''), author),
        note = coalesce(note, nullif(left(trim(coalesce(p_note, '')), 200), '')),
        image = coalesce(img, image),
        desc_reason = case when coalesce(description, dsc) is not null then null else coalesce(why, desc_reason) end
      where url = u and (description is null and dsc is not null
                         or note is null and nullif(trim(coalesce(p_note, '')), '') is not null
                         or img is not null and img is distinct from image
                         or description is null and why is distinct from desc_reason and why is not null);
    get diagnostics n = row_count;
    return jsonb_build_object('ok', true, 'already', true, 'updated', n > 0);
  end if;
  insert into news_post (url, author, note, description, image, desc_reason, added_by)
    values (u, nullif(left(trim(coalesce(p_author, '')), 80), ''), nullif(left(trim(coalesce(p_note, '')), 200), ''),
            dsc, img, why, r.user_id);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.share_post(text, text, text, text, text, text, text) from public;
grant execute on function public.share_post(text, text, text, text, text, text, text) to anon, authenticated;   -- the Worker calls it with the publishable key
comment on column public.news_post.desc_reason is 'Why a post shared from the phone has no public text: link_only, login, no_desc, no_meta (workers/ask › POST /share); null once the text is there.';
