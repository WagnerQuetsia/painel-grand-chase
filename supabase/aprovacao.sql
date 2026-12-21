-- Painel Grand Chase Classic — aprovação de novos usuários
-- Rode DEPOIS de schema.sql: Supabase › SQL Editor › New query › Cole tudo › Run. Pode rodar de novo sem problema.
--
-- Como funciona: quem cria conta entra como "pendente" e não consegue ler nem gravar dados
-- até um administrador aprovar (dentro do próprio painel, em Conta › Solicitações de acesso).
-- A regra vale no banco (RLS): mesmo quem alterar o código da página não passa.

create table if not exists public.perfis (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text        not null,
  status  text        not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado')),
  admin   boolean     not null default false,
  criado  timestamptz not null default now()
);
alter table public.perfis enable row level security;

-- Cada usuário só pode alterar a coluna "status", e só se for administrador (política abaixo).
revoke all on public.perfis from authenticated;
grant select, insert on public.perfis to authenticated;
grant update (status) on public.perfis to authenticated;

-- Funções auxiliares (security definer evita recursão nas políticas).
create or replace function public.eh_aprovado() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and status = 'aprovado')
$$;
create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and admin and status = 'aprovado')
$$;
revoke all on function public.eh_aprovado() from public;
revoke all on function public.eh_admin() from public;
grant execute on function public.eh_aprovado() to authenticated;
grant execute on function public.eh_admin() to authenticated;

drop policy if exists "perfis_select"  on public.perfis;
drop policy if exists "perfis_insert"  on public.perfis;
drop policy if exists "perfis_update"  on public.perfis;
-- vê o próprio perfil; o administrador vê todos
create policy "perfis_select" on public.perfis
  for select to authenticated using (user_id = auth.uid() or public.eh_admin());
-- só cria o próprio perfil, sempre como pendente e sem ser admin (o gatilho abaixo já faz isso; serve de reserva)
create policy "perfis_insert" on public.perfis
  for insert to authenticated with check (user_id = auth.uid() and status = 'pendente' and admin = false);
-- só o administrador aprova/recusa
create policy "perfis_update" on public.perfis
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Todo cadastro novo vira "pendente".
create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (user_id, email) values (new.id, coalesce(new.email, '')) on conflict do nothing;
  return new;
end $$;
drop trigger if exists novo_perfil on auth.users;
create trigger novo_perfil after insert on auth.users
  for each row execute function public.novo_perfil();

-- Contas que já existem: a MAIS ANTIGA (a sua) vira administradora aprovada; as demais ficam pendentes.
insert into public.perfis (user_id, email)
  select id, coalesce(email, '') from auth.users on conflict do nothing;
update public.perfis set status = 'aprovado', admin = true
  where user_id = (select id from auth.users order by created_at asc limit 1)
    and not exists (select 1 from public.perfis where admin);

-- Os dados do painel só valem para contas aprovadas.
drop policy if exists "paineis_select_proprio" on public.paineis;
drop policy if exists "paineis_insert_proprio" on public.paineis;
drop policy if exists "paineis_update_proprio" on public.paineis;
drop policy if exists "paineis_delete_proprio" on public.paineis;
create policy "paineis_select_proprio" on public.paineis
  for select to authenticated using (auth.uid() = user_id and public.eh_aprovado());
create policy "paineis_insert_proprio" on public.paineis
  for insert to authenticated with check (auth.uid() = user_id and public.eh_aprovado());
create policy "paineis_update_proprio" on public.paineis
  for update to authenticated using (auth.uid() = user_id and public.eh_aprovado()) with check (auth.uid() = user_id and public.eh_aprovado());
create policy "paineis_delete_proprio" on public.paineis
  for delete to authenticated using (auth.uid() = user_id and public.eh_aprovado());
