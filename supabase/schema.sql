-- BUZZR BEATER online backend.
-- Visitors never touch tables directly: they may only call the bb_* functions below.
-- Each browser keeps a random secret; its public player id is a hash of that secret, so nobody can act as someone else.
create schema if not exists bb;
revoke all on schema bb from public;

create table if not exists bb.rooms(code text primary key, doc jsonb not null, at timestamptz not null default now());
create table if not exists bb.leases(code text primary key, holder text not null, exp timestamptz not null);
create table if not exists bb.players(code text not null, uid text not null, doc jsonb, seen timestamptz not null default now(), primary key(code,uid));
create table if not exists bb.stats(uid text primary key, doc jsonb not null, at timestamptz not null default now());
create table if not exists bb.picks(id text primary key, q text not null, a text not null, n bigint not null default 0);
create index if not exists rooms_open on bb.rooms(at) where doc->>'status'='lobby' and doc->>'pub'='true';
create index if not exists rooms_at on bb.rooms(at);
create index if not exists stats_wins on bb.stats(((doc->>'wins')::int) desc);
alter table bb.rooms enable row level security; alter table bb.leases enable row level security;
alter table bb.players enable row level security; alter table bb.stats enable row level security; alter table bb.picks enable row level security;

create or replace function bb.uid(secret text) returns text language plpgsql immutable set search_path='' as $$
begin
  if secret is null or length(secret)<24 or length(secret)>100 then raise exception 'bad secret'; end if;
  return 'u'||left(encode(sha256(convert_to(secret,'UTF8')),'hex'),16);
end $$;
create or replace function bb.okcode(c text) returns void language plpgsql immutable set search_path='' as $$
begin if c is null or c !~ '^[A-Z0-9]{4,6}$' then raise exception 'bad room code'; end if; end $$;
-- live update to everyone in the room; a failure here never blocks the game (clients also check in every 3 seconds)
create or replace function bb.tell(c text, ev text, payload jsonb) returns void language plpgsql security definer set search_path='' as $$
begin perform realtime.send(payload,ev,'room:'||c,true); exception when others then null; end $$;

create or replace function public.bb_me(secret text) returns text language sql immutable security definer set search_path='' as $$ select bb.uid(secret) $$;

create or replace function public.bb_room(code text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform bb.okcode(code); return (select r.doc from bb.rooms r where r.code=bb_room.code); end $$;

create or replace function public.bb_players(code text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform bb.okcode(code);
  return coalesce((select jsonb_agg(p.doc) from bb.players p where p.code=bb_players.code and p.doc is not null),'[]'::jsonb); end $$;

-- host lease: free, expired or already yours; in an existing room only its players can hold it
create or replace function public.bb_lease(secret text, code text, ttl int) returns boolean language plpgsql security definer set search_path='' as $$
declare me text:=bb.uid(secret); d jsonb; h text;
begin
  perform bb.okcode(code);
  select r.doc into d from bb.rooms r where r.code=bb_lease.code;
  if d is not null and not (coalesce(d->'P','{}'::jsonb) ? me) and coalesce(d->>'host','')<>me then return false; end if;
  insert into bb.leases as l(code,holder,exp) values(bb_lease.code,me,now()+make_interval(secs=>least(greatest(ttl,1000),15000)/1000.0))
    on conflict on constraint leases_pkey do update set holder=excluded.holder,exp=excluded.exp where l.exp<now() or l.holder=me
    returning l.holder into h;
  return h is not distinct from me;
end $$;

create or replace function public.bb_save(secret text, code text, doc jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me text:=bb.uid(secret); fresh boolean;
begin
  perform bb.okcode(code);
  if jsonb_typeof(doc)<>'object' or doc->>'code' is distinct from code or doc->>'host' is distinct from me or octet_length(doc::text)>120000 then raise exception 'bad room'; end if;
  if not exists(select 1 from bb.leases l where l.code=bb_save.code and l.holder=me and l.exp>now()) then raise exception 'not the host'; end if;
  insert into bb.rooms as r(code,doc,at) values(bb_save.code,bb_save.doc,now())
    on conflict on constraint rooms_pkey do update set doc=excluded.doc,at=now() returning (r.xmax=0) into fresh;
  if fresh then
    -- tidy up as rooms are made: anything quiet for 6 hours goes, and a flood of new rooms is refused
    delete from bb.rooms r where r.at<now()-interval '6 hours';
    delete from bb.players p where p.seen<now()-interval '6 hours';
    delete from bb.leases l where l.exp<now()-interval '6 hours';
    if (select count(*) from bb.rooms)>3000 then raise exception 'too many rooms right now'; end if;
  end if;
  perform bb.tell(code,'room',doc);
end $$;

-- a player writes only their own entry; null removes it
create or replace function public.bb_put(secret text, code text, doc jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me text:=bb.uid(secret);
begin
  perform bb.okcode(code);
  if doc is null or jsonb_typeof(doc)='null' then
    delete from bb.players p where p.code=bb_put.code and p.uid=me;
    perform bb.tell(code,'player',jsonb_build_object('uid',me,'doc',null)); return;
  end if;
  if jsonb_typeof(doc)<>'object' or doc->>'uid' is distinct from me or octet_length(doc::text)>4000 then raise exception 'bad player'; end if;
  if not exists(select 1 from bb.rooms r where r.code=bb_put.code) then raise exception 'no such room'; end if;
  if (select count(*) from bb.players p where p.code=bb_put.code and p.uid<>me)>=40 then raise exception 'room is full'; end if;
  insert into bb.players(code,uid,doc,seen) values(bb_put.code,me,bb_put.doc,now())
    on conflict on constraint players_pkey do update set doc=excluded.doc,seen=now();
  perform bb.tell(code,'player',jsonb_build_object('uid',me,'doc',doc));
end $$;

-- "I'm still here", plus who else is, plus the latest room version so a missed live update heals itself
create or replace function public.bb_beat(secret text, code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare me text:=bb.uid(secret);
begin
  perform bb.okcode(code);
  update bb.players p set seen=now() where p.code=bb_beat.code and p.uid=me;
  return jsonb_build_object(
    'here',coalesce((select jsonb_agg(p.uid) from bb.players p where p.code=bb_beat.code and p.seen>now()-interval '7 seconds'),'[]'::jsonb),
    'ver',(select (r.doc->>'ver')::bigint from bb.rooms r where r.code=bb_beat.code),
    'players',coalesce((select jsonb_agg(p.doc) from bb.players p where p.code=bb_beat.code and p.doc is not null),'[]'::jsonb));
end $$;

create or replace function public.bb_open() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(x.doc),'[]'::jsonb) from (select r.doc from bb.rooms r
    where r.doc->>'status'='lobby' and r.doc->>'pub'='true' and r.at>now()-interval '5 minutes' order by r.at desc limit 30) x $$;

create or replace function public.bb_stats(secret text) returns jsonb language sql stable security definer set search_path='' as $$
  select s.doc from bb.stats s where s.uid=bb.uid(secret) $$;
create or replace function public.bb_top() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(x.doc),'[]'::jsonb) from (select s.doc from bb.stats s order by (s.doc->>'wins')::int desc limit 10) x $$;
-- own record only, one finished game at a time
create or replace function public.bb_stats_save(secret text, doc jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me text:=bb.uid(secret); o bb.stats; k text; a numeric; b numeric; lim jsonb:='{"games":1,"wins":1,"points":5000,"answers":100,"legendary":100}';
begin
  if jsonb_typeof(doc)<>'object' or octet_length(doc::text)>3000 then raise exception 'bad stats'; end if;
  select * into o from bb.stats s where s.uid=me for update;
  if found and o.at>now()-interval '20 seconds' then raise exception 'too soon'; end if;
  for k in select jsonb_object_keys(lim) loop
    a:=coalesce((o.doc->>k)::numeric,0); b:=coalesce((doc->>k)::numeric,0);
    if b<>trunc(b) or b<a or b-a>(lim->>k)::numeric then raise exception 'bad stats'; end if;
  end loop;
  if coalesce((doc->>'best')::numeric,0) not between 0 and 5000 then raise exception 'bad stats'; end if;
  insert into bb.stats as s(uid,doc,at) values(me,bb_stats_save.doc,now()) on conflict on constraint stats_pkey do update set doc=excluded.doc,at=now();
end $$;

-- daily trivia: how many people gave each answer
create or replace function public.bb_picks() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('q',x.q,'a',x.a,'n',x.n)),'[]'::jsonb) from (select * from bb.picks order by n desc limit 5000) x $$;
create or replace function public.bb_pick(q text, a text) returns void language plpgsql security definer set search_path='' as $$
begin
  if q !~ '^[A-Za-z0-9_-]{1,40}$' or a !~ '^[a-z0-9-]{1,60}$' then raise exception 'bad pick'; end if;
  if not exists(select 1 from bb.picks p where p.id=bb_pick.q||'__'||bb_pick.a) and (select count(*) from bb.picks)>=20000 then return; end if;
  insert into bb.picks as p(id,q,a,n) values(bb_pick.q||'__'||bb_pick.a,bb_pick.q,bb_pick.a,1) on conflict on constraint picks_pkey do update set n=p.n+1;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as s from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('bb') or (n.nspname='public' and p.proname like 'bb\_%') loop
    execute format('revoke all on function %s from public',f.s); end loop;
  for f in select p.oid::regprocedure as s from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'bb\_%' loop
    execute format('grant execute on function %s to anon,authenticated',f.s); end loop;
end $$;
-- live updates: visitors may listen to a room, never send into it
drop policy if exists "bb listen" on realtime.messages;
create policy "bb listen" on realtime.messages for select to anon,authenticated using (realtime.topic() like 'room:%' and extension='broadcast');
