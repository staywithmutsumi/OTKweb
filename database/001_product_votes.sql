-- Anonymous product voting. No direct browser access to raw vote/session tables.
create schema if not exists otk_poll;
revoke all on schema otk_poll from public, anon, authenticated;

create table otk_poll.products (
  id text primary key,
  name text not null,
  position integer not null
);
create table otk_poll.browsers (
  token_hash text primary key check (length(token_hash) = 64),
  created_at timestamptz not null default now()
);
create table otk_poll.votes (
  product_id text not null references otk_poll.products(id),
  browser_hash text not null references otk_poll.browsers(token_hash),
  choice text not null check (choice in ('want', 'restock')),
  created_at timestamptz not null default now(),
  primary key (product_id, browser_hash)
);
alter table otk_poll.products enable row level security;
alter table otk_poll.browsers enable row level security;
alter table otk_poll.votes enable row level security;
revoke all on all tables in schema otk_poll from public, anon, authenticated;

insert into otk_poll.products(id,name,position) values
 ('exusiai','能天使 · 士气章',1),
 ('nessie','Nessie 小水怪 · 骷髅海',2),
 ('longshu','黍 · 长龙泡泡',3),
 ('ac8','AC8 · 部队章系列',4),
 ('suzuran','铃兰 · 春之颂',5),
 ('exucat','能天使 · 猫猫头',6),
 ('amiya','阿米娅 · 花窗长条章',7),
 ('kevlar-shu','黍 · 凯夫拉魔术贴',8),
 ('kevlar-ar15','AR-15 · 凯夫拉魔术贴',9),
 ('kevlar-m200','M200 · 凯夫拉魔术贴',10),
 ('kevlar-anno','千早爱音 · 凯夫拉魔术贴',11),
 ('75rg','75RG · 士气章',12),
 ('ac8-third','AC8 · 第三弹',13),
 ('bf6','Battlefield 6 · 小队章',14),
 ('blackfox','黑狐 WEF DGE · 士气章',15),
 ('cat','小猫 · 轮廓魔术贴',16),
 ('nailong','奶龙 · 趣味魔术贴',17),
 ('deepseek','DeepSeek · 萌系魔术贴',18),
 ('gauchuan','高川 · 打拳梗图章',19),
 ('ipsc','IPSC · 角色主题章',20),
 ('navy','NAVY · 海军主题系列',21),
 ('keychain','AC8 · 标识钥匙扣',22),
 ('eyes','终末地 · 眼神系列',23),
 ('pig','Tac Pig · 趣味猪猪章',24);

create function otk_poll.snapshot(p_hash text default null)
returns jsonb language sql stable set search_path = '' as $$
 select pg_catalog.jsonb_build_object(
  'counts',coalesce((select pg_catalog.jsonb_object_agg(s.id,
    pg_catalog.jsonb_build_object('want',s.want,'restock',s.restock))
   from (select p.id,
     count(v.product_id) filter(where v.choice='want') as want,
     count(v.product_id) filter(where v.choice='restock') as restock
    from otk_poll.products p left join otk_poll.votes v on v.product_id=p.id
    group by p.id) s),'{}'::jsonb),
  'myVotes',coalesce((select pg_catalog.jsonb_object_agg(product_id,choice)
    from otk_poll.votes where browser_hash=p_hash),'{}'::jsonb),
  'totalVotes',(select count(*) from otk_poll.votes),
  'participants',(select count(distinct browser_hash) from otk_poll.votes),
  'updatedAt',pg_catalog.clock_timestamp()
 );
$$;
revoke all on function otk_poll.snapshot(text) from public, anon, authenticated;

create function public.otk_poll_start()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_token text; v_hash text;
begin
 v_token := pg_catalog.replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text,'-','');
 v_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_token,'UTF8')),'hex');
 insert into otk_poll.browsers(token_hash) values(v_hash);
 return pg_catalog.jsonb_build_object('browserToken',v_token,'state',otk_poll.snapshot(v_hash));
end;
$$;

create function public.otk_poll_get(p_session_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_hash text := null;
begin
 if p_session_token is not null then
  if p_session_token !~ '^[0-9a-f]{64}$' then
   raise exception using errcode='22023', message='Invalid voting session';
  end if;
  v_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_session_token,'UTF8')),'hex');
  if not exists(select 1 from otk_poll.browsers where token_hash=v_hash) then
   raise exception using errcode='22023', message='Invalid voting session';
  end if;
 end if;
 return otk_poll.snapshot(v_hash);
end;
$$;

create function public.otk_poll_vote(p_session_token text,p_product_id text,p_choice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_hash text; v_inserted integer; v_recorded text;
begin
 if p_session_token is null or p_session_token !~ '^[0-9a-f]{64}$' then
  raise exception using errcode='22023', message='Invalid voting session';
 end if;
 if p_product_id is null or not exists(select 1 from otk_poll.products where id=p_product_id)
   or p_choice is null or p_choice not in ('want','restock') then
  raise exception using errcode='22023', message='Invalid product or vote choice';
 end if;
 v_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_session_token,'UTF8')),'hex');
 if not exists(select 1 from otk_poll.browsers where token_hash=v_hash) then
  raise exception using errcode='22023', message='Invalid voting session';
 end if;
 insert into otk_poll.votes(product_id,browser_hash,choice)
  values(p_product_id,v_hash,p_choice) on conflict(product_id,browser_hash) do nothing;
 get diagnostics v_inserted = row_count;
 select choice into v_recorded from otk_poll.votes where product_id=p_product_id and browser_hash=v_hash;
 return pg_catalog.jsonb_build_object('accepted',v_inserted=1,'productId',p_product_id,
  'recordedChoice',v_recorded,'state',otk_poll.snapshot(v_hash));
end;
$$;

revoke all on function public.otk_poll_start() from public;
revoke all on function public.otk_poll_get(text) from public;
revoke all on function public.otk_poll_vote(text,text,text) from public;
grant execute on function public.otk_poll_start() to anon, authenticated;
grant execute on function public.otk_poll_get(text) to anon, authenticated;
grant execute on function public.otk_poll_vote(text,text,text) to anon, authenticated;
notify pgrst, 'reload schema';
