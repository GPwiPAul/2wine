-- 2Wine : à coller dans Supabase > SQL Editor, puis "Run". Une seule fois.

-- Les caves : une ligne par bouteille (ou réglage), propre à chaque utilisateur.
create table if not exists public.bottles (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.bottles enable row level security;

drop policy if exists "lire ma cave" on public.bottles;
drop policy if exists "ajouter dans ma cave" on public.bottles;
drop policy if exists "modifier ma cave" on public.bottles;
drop policy if exists "supprimer de ma cave" on public.bottles;

create policy "lire ma cave" on public.bottles
  for select to authenticated using (auth.uid() = user_id);
create policy "ajouter dans ma cave" on public.bottles
  for insert to authenticated with check (auth.uid() = user_id);
create policy "modifier ma cave" on public.bottles
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "supprimer de ma cave" on public.bottles
  for delete to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.bottles to authenticated;

-- Le cache des photos, partagé : un vin trouvé une fois sert à tout le monde.
create table if not exists public.photo_cache (
  key text primary key,
  url text,
  source text,
  created_at timestamptz not null default now()
);

alter table public.photo_cache enable row level security;
drop policy if exists "lire le cache photo" on public.photo_cache;
create policy "lire le cache photo" on public.photo_cache
  for select to authenticated using (true);
grant select on public.photo_cache to authenticated;
-- L'écriture du cache se fait uniquement par la fonction "photo" (clé de service).

-- L'espace de stockage des photos, lisible publiquement (les images s'affichent dans l'appli).
insert into storage.buckets (id, name, public)
values ('photos', 'photos', true)
on conflict (id) do update set public = true;
