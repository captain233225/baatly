create table public.profiles(
 id uuid primary key references auth.users on delete cascade,
 username text unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
 bio text not null default '' check (length(bio)<=200));
create table public.chats(id uuid primary key default gen_random_uuid(), pair text unique not null);
create table public.chat_members(
 chat_id uuid references public.chats on delete cascade,
 user_id uuid references public.profiles on delete cascade,
 last_read_at timestamptz not null default now(),
 primary key(chat_id,user_id));
create table public.messages(
 id bigint generated always as identity primary key,
 chat_id uuid not null references public.chats on delete cascade,
 sender_id uuid not null default auth.uid() references public.profiles,
 body text not null check (length(body) between 1 and 4000),
 created_at timestamptz not null default now());
create index on public.messages(chat_id,id desc);

create function public.new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.profiles(id,username) values(new.id, lower(new.raw_user_meta_data->>'username')); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function public.new_user();

create function public.is_member(c uuid) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.chat_members where chat_id=c and user_id=auth.uid()) $$;

create function public.start_chat(other uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare c uuid; k text;
begin
 if auth.uid() is null or other=auth.uid() then raise exception 'not allowed'; end if;
 k := least(auth.uid(),other)::text||greatest(auth.uid(),other)::text;
 insert into public.chats(pair) values(k) on conflict(pair) do update set pair=excluded.pair returning id into c;
 insert into public.chat_members(chat_id,user_id) values(c,auth.uid()),(c,other) on conflict do nothing;
 return c;
end $$;

create function public.mark_read(c uuid) returns void language sql security definer set search_path='' as
$$ update public.chat_members set last_read_at=now() where chat_id=c and user_id=auth.uid() $$;

create function public.my_chats() returns table(chat_id uuid, username text, other_id uuid, last text, unread bigint)
language sql stable security invoker set search_path='' as $$
 select me.chat_id, p.username, p.id, l.body,
  (select count(*) from public.messages m where m.chat_id=me.chat_id and m.sender_id<>me.user_id and m.created_at>me.last_read_at)
 from public.chat_members me
 join public.chat_members o on o.chat_id=me.chat_id and o.user_id<>me.user_id
 join public.profiles p on p.id=o.user_id
 left join lateral (select body,id from public.messages m where m.chat_id=me.chat_id order by id desc limit 1) l on true
 where me.user_id=auth.uid() order by l.id desc nulls last $$;

alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
alter table public.messages enable row level security;
create policy p_read on public.profiles for select to authenticated using (true);
create policy p_edit on public.profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid());
create policy m_read on public.chat_members for select to authenticated using (public.is_member(chat_id));
create policy msg_read on public.messages for select to authenticated using (public.is_member(chat_id));
create policy msg_send on public.messages for insert to authenticated with check (sender_id=auth.uid() and public.is_member(chat_id));
revoke all on public.profiles, public.chats, public.chat_members, public.messages from anon, authenticated;
grant select, update(bio) on public.profiles to authenticated;
grant select on public.chat_members to authenticated;
grant select, insert(chat_id,body) on public.messages to authenticated;
revoke execute on function public.new_user() from public, anon, authenticated;
revoke execute on function public.start_chat, public.mark_read, public.my_chats, public.is_member from public, anon;
grant execute on function public.start_chat, public.mark_read, public.my_chats, public.is_member to authenticated;

create policy rt_read on realtime.messages for select to authenticated
 using (realtime.topic()='online' or public.is_member(nullif(split_part(realtime.topic(),':',2),'')::uuid));
create policy rt_send on realtime.messages for insert to authenticated
 with check (realtime.topic()='online' or public.is_member(nullif(split_part(realtime.topic(),':',2),'')::uuid));
alter publication supabase_realtime add table public.messages, public.chat_members;
