drop policy if exists "employers public read" on public.employers;
create policy "employers public read" on public.employers
for select using (true);
