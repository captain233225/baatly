alter table public.messages
 add column file_path text,
 add column file_type text,
 add constraint own_folder check (file_path is null or file_path like chat_id::text || '/%');
grant insert(file_path,file_type), delete on public.messages to authenticated;
create policy msg_delete on public.messages for delete to authenticated
 using (sender_id=auth.uid() and public.is_member(chat_id));
insert into storage.buckets(id,name,public,file_size_limit) values('media','media',false,10485760);
create policy media_read on storage.objects for select to authenticated
 using (bucket_id='media' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy media_add on storage.objects for insert to authenticated
 with check (bucket_id='media' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy media_delete on storage.objects for delete to authenticated
 using (bucket_id='media' and owner_id=auth.uid()::text);
