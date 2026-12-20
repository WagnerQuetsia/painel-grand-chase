-- Painel Grand Chase Classic — banco no Supabase
-- Cole este arquivo inteiro em Supabase › SQL Editor › New query › Run.
-- Cada pessoa só enxerga e altera a própria linha (RLS).

create table if not exists public.paineis (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  dados      jsonb       not null default '{}'::jsonb,
  atualizado timestamptz not null default now()
);

alter table public.paineis enable row level security;

-- Projetos novos do Supabase não liberam as tabelas para a API automaticamente: sem isto dá erro 403 (42501).
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.paineis to authenticated;

drop policy if exists "paineis_select_proprio" on public.paineis;
drop policy if exists "paineis_insert_proprio" on public.paineis;
drop policy if exists "paineis_update_proprio" on public.paineis;
drop policy if exists "paineis_delete_proprio" on public.paineis;

create policy "paineis_select_proprio" on public.paineis
  for select to authenticated using (auth.uid() = user_id);
create policy "paineis_insert_proprio" on public.paineis
  for insert to authenticated with check (auth.uid() = user_id);
create policy "paineis_update_proprio" on public.paineis
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "paineis_delete_proprio" on public.paineis
  for delete to authenticated using (auth.uid() = user_id);

-- Atualiza o carimbo de data a cada gravação.
create or replace function public.paineis_touch() returns trigger
language plpgsql as $$
begin
  new.atualizado := now();
  return new;
end $$;

drop trigger if exists paineis_touch on public.paineis;
create trigger paineis_touch before update on public.paineis
  for each row execute function public.paineis_touch();
