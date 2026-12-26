alter table public.messages
 add column reply_to bigint references public.messages on delete set null,
 add column edited_at timestamptz,
 add column reactions jsonb not null default '{}';
grant insert(reply_to) on public.messages to authenticated;
create function public.edit_message(m bigint, t text) returns void language sql security definer set search_path='' as
$$ update public.messages set body=t, edited_at=now()
 where id=m and sender_id=auth.uid() and file_path is null and public.is_member(chat_id) $$;
create function public.react(m bigint, e text) returns void language sql security definer set search_path='' as
$$ update public.messages set reactions = case when reactions->>(auth.uid()::text) = e
   then reactions - (auth.uid()::text)
   else reactions || jsonb_build_object(auth.uid()::text, e) end
 where id=m and e in ('👍','❤️','😂') and public.is_member(chat_id) $$;
revoke execute on function public.edit_message, public.react from public, anon;
grant execute on function public.edit_message, public.react to authenticated;
