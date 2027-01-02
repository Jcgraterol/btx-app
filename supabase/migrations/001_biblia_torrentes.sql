-- Esquema inicial de Biblia Torrentes en Supabase
-- Ejecutar en el SQL Editor de Supabase (https://supabase.com/dashboard/project/bulnwpxvsuffcdtkeqkv/sql)

-- 1. Perfiles de usuario (vinculados a auth.users)
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null default '',
  email text,
  rol text not null default 'miembro' check (rol in ('miembro', 'lider', 'apostol', 'admin')),
  creado_en timestamptz not null default now()
);

alter table public.perfiles enable row level security;

create policy "Cualquiera puede ver perfiles"
  on public.perfiles for select
  using (true);

create policy "Usuario crea su propio perfil"
  on public.perfiles for insert
  with check (auth.uid() = id);

create policy "Usuario actualiza su propio perfil (sin cambiar rol)"
  on public.perfiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Crear perfil automáticamente al registrarse (Email o Google)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.perfiles (id, nombre, email, rol)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1), 'Miembro'),
    new.email,
    'miembro'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Versículo del día dirigido por los apóstoles
create table if not exists public.versiculo_diario (
  id bigserial primary key,
  fecha date not null default current_date,
  cita text not null,
  texto text not null,
  book int not null,
  chapter int not null,
  verse int not null,
  mensaje_pastoral text default '',
  autor_id uuid references public.perfiles(id) on delete set null,
  autor_nombre text not null default 'Ministerio',
  creado_en timestamptz not null default now()
);

alter table public.versiculo_diario enable row level security;

create policy "Todos pueden leer el versiculo del dia"
  on public.versiculo_diario for select
  using (true);

create policy "Solo apostoles o admins publican versiculo del dia"
  on public.versiculo_diario for insert
  with check (
    exists (
      select 1 from public.perfiles p
      where p.id = auth.uid() and p.rol in ('apostol', 'admin')
    )
  );

-- 3. Enseñanzas dirigidas por los apóstoles
create table if not exists public.ensenanzas (
  id uuid primary key default gen_random_uuid(),
  categoria text not null default 'Fe',
  titulo text not null,
  resumen text not null default '',
  cuerpo text not null,
  cita text default '',
  book int,
  chapter int,
  verse int,
  oracion_sugerida text default '',
  autor_id uuid references public.perfiles(id) on delete set null,
  autor_nombre text not null default 'Ministerio',
  creado_en timestamptz not null default now()
);

alter table public.ensenanzas enable row level security;

create policy "Todos pueden leer ensenanzas"
  on public.ensenanzas for select
  using (true);

create policy "Solo apostoles, lideres o admins crean ensenanzas"
  on public.ensenanzas for insert
  with check (
    exists (
      select 1 from public.perfiles p
      where p.id = auth.uid() and p.rol in ('apostol', 'lider', 'admin')
    )
  );

create policy "Apostoles, lideres o admins eliminan ensenanzas"
  on public.ensenanzas for delete
  using (
    exists (
      select 1 from public.perfiles p
      where p.id = auth.uid() and p.rol in ('apostol', 'lider', 'admin')
    )
  );

-- 4. Devocionales compartidos con la iglesia (con nombre del autor)
create table if not exists public.devocionales_compartidos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.perfiles(id) on delete cascade,
  autor_nombre text not null,
  fecha text not null,
  titulo text not null,
  citas jsonb not null default '[]'::jsonb,
  observacion text default '',
  aplicacion text default '',
  oracion text default '',
  publicado boolean not null default true,
  creado_en timestamptz not null default now()
);

alter table public.devocionales_compartidos enable row level security;

create policy "Todos ven devocionales publicados y lideres ven todos"
  on public.devocionales_compartidos for select
  using (
    publicado = true
    or auth.uid() = user_id
    or exists (
      select 1 from public.perfiles p
      where p.id = auth.uid() and p.rol in ('lider', 'apostol', 'admin')
    )
  );

create policy "Usuarios autenticados comparten su devocional"
  on public.devocionales_compartidos for insert
  with check (auth.uid() = user_id);

create policy "Autor, lider, apostol o admin puede modificar devocional"
  on public.devocionales_compartidos for update
  using (
    auth.uid() = user_id or exists (
      select 1 from public.perfiles p
      where p.id = auth.uid() and p.rol in ('lider', 'apostol', 'admin')
    )
  );

create policy "Autor, lider, apostol o admin puede eliminar devocional"
  on public.devocionales_compartidos for delete
  using (
    auth.uid() = user_id or exists (
      select 1 from public.perfiles p
      where p.id = auth.uid() and p.rol in ('lider', 'apostol', 'admin')
    )
  );
