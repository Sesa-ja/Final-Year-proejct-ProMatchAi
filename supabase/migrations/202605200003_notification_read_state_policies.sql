drop policy if exists "notifications owner insert" on public.notifications;
create policy "notifications owner insert" on public.notifications
for insert with check (user_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "notifications owner update" on public.notifications;
create policy "notifications owner update" on public.notifications
for update using (user_id = auth.uid() or public.current_user_role() = 'admin')
with check (user_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "notifications owner delete" on public.notifications;
create policy "notifications owner delete" on public.notifications
for delete using (user_id = auth.uid() or public.current_user_role() = 'admin');
