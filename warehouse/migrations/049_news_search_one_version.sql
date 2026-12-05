-- 049: keep one news_search. 036 created it with 10 arguments, 036b added p_any (11 arguments, default false)
-- as a second function instead of replacing it. Every call naming only common arguments then matched both
-- ("function is not unique"), so the site's archive search always failed and showed « compte validé ».
drop function if exists public.news_search(text, text, text, text, text, date, date, text, int, int);
revoke all on function public.news_search(text, text, text, text, text, date, date, text, int, int, boolean) from public, anon;
grant execute on function public.news_search(text, text, text, text, text, date, date, text, int, int, boolean) to authenticated;
