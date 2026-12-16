-- ============================================================================
-- INSTALITE ADMIN SCHEMA (Jalankan di Supabase Dashboard -> SQL Editor -> Run)
-- Menambahkan role Admin, moderasi konten/pengguna, & statistik dashboard
-- ============================================================================

-- 1. Kolom status blokir pada tabel profiles
alter table public.profiles
  add column if not exists is_banned boolean not null default false;

-- 2. Tabel daftar Admin resmi (hanya bisa diisi via SQL Editor Supabase)
create table if not exists public.app_admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null default 'admin',
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;

-- Fungsi helper cek apakah user saat ini adalah Admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_admins where user_id = auth.uid()
  );
$$;

grant execute on function public.is_admin() to authenticated;

-- Policy app_admins: admin boleh melihat daftar admin
drop policy if exists "app_admins_select_admin" on public.app_admins;
create policy "app_admins_select_admin" on public.app_admins
  for select to authenticated
  using (public.is_admin() or auth.uid() = user_id);

-- ============================================================================
-- 3. POLICY MODERASI ADMIN PADA POSTS, COMMENTS, PROFILES & STORAGE
-- ============================================================================

-- Cegah user yang diblokir membuat postingan atau komentar baru
drop policy if exists "posts_insert_own" on public.posts;
create policy "posts_insert_own" on public.posts
  for insert to authenticated with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.username = username
        and coalesce(p.is_banned, false) = false
    )
  );

drop policy if exists "comments_insert_own" on public.post_comments;
create policy "comments_insert_own" on public.post_comments
  for insert to authenticated with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.username = username
        and coalesce(p.is_banned, false) = false
    )
  );

-- Cegah user yang diblokir melakukan follow atau diajak follow/mutualan
drop policy if exists "follows_insert_own" on public.follows;
create policy "follows_insert_own" on public.follows
  for insert to authenticated with check (
    auth.uid() = follower_id
    and follower_id <> following_id
    and exists (
      select 1 from public.profiles f
      where f.id = auth.uid()
        and coalesce(f.is_banned, false) = false
    )
    and exists (
      select 1 from public.profiles t
      where t.id = following_id
        and coalesce(t.is_banned, false) = false
    )
  );

-- Admin boleh menghapus postingan siapa saja
drop policy if exists "posts_delete_admin" on public.posts;
create policy "posts_delete_admin" on public.posts
  for delete to authenticated
  using (public.is_admin());

-- Admin boleh menghapus komentar siapa saja
drop policy if exists "comments_delete_admin" on public.post_comments;
create policy "comments_delete_admin" on public.post_comments
  for delete to authenticated
  using (public.is_admin());

-- Admin boleh memperbarui status blokir / profil pengguna
drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Admin boleh menghapus file media siapa saja di bucket instalite-media
drop policy if exists "InstaLite Admin Delete Any Media" on storage.objects;
create policy "InstaLite Admin Delete Any Media" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'instalite-media'
    and public.is_admin()
  );

-- ============================================================================
-- 4. FUNGSI RPC KHUSUS ADMIN
-- ============================================================================

-- Statistik dashboard admin
create or replace function public.admin_get_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak: hanya Admin yang diizinkan.';
  end if;

  select jsonb_build_object(
    'total_users', (select count(*) from public.profiles),
    'banned_users', (select count(*) from public.profiles where coalesce(is_banned, false) = true),
    'total_posts', (select count(*) from public.posts),
    'media_posts', (select count(*) from public.posts where media_type in ('image', 'video')),
    'posts_today', (select count(*) from public.posts where created_at >= date_trunc('day', now())),
    'total_comments', (select count(*) from public.post_comments),
    'total_likes', (select count(*) from public.post_likes),
    'total_follows', (select count(*) from public.follows)
  ) into result;

  return result;
end;
$$;

grant execute on function public.admin_get_dashboard_stats() to authenticated;

-- Daftar semua pengguna beserta email & ringkasan aktivitas (khusus Admin)
create or replace function public.admin_list_users()
returns table (
  id uuid,
  username text,
  email text,
  bio text,
  photo_url text,
  photo_path text,
  is_banned boolean,
  is_admin boolean,
  posts_count bigint,
  comments_count bigint,
  followers_count bigint,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak: hanya Admin yang diizinkan.';
  end if;

  return query
  select
    p.id,
    p.username,
    coalesce(u.email::text, ''),
    p.bio,
    p.photo_url,
    p.photo_path,
    coalesce(p.is_banned, false) as is_banned,
    exists(select 1 from public.app_admins a where a.user_id = p.id) as is_admin,
    (select count(*) from public.posts ps where ps.user_id = p.id) as posts_count,
    (select count(*) from public.post_comments pc where pc.user_id = p.id) as comments_count,
    (select count(*) from public.follows fl where fl.following_id = p.id) as followers_count,
    p.created_at,
    u.last_sign_in_at
  from public.profiles p
  left join auth.users u on u.id = p.id
  order by p.created_at desc;
end;
$$;

grant execute on function public.admin_list_users() to authenticated;

-- Blokir atau buka blokir pengguna (tidak boleh memblokir sesama admin / diri sendiri)
create or replace function public.admin_set_user_ban(target_user_id uuid, banned boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak: hanya Admin yang diizinkan.';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'Tidak dapat memblokir akun Anda sendiri.';
  end if;

  if exists (select 1 from public.app_admins where user_id = target_user_id) then
    raise exception 'Tidak dapat memblokir akun Admin.';
  end if;

  update public.profiles
  set is_banned = coalesce(banned, false)
  where id = target_user_id;
end;
$$;

grant execute on function public.admin_set_user_ban(uuid, boolean) to authenticated;

-- Hapus akun pengguna permanen oleh Admin (menghapus auth.users + cascade)
create or replace function public.admin_delete_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak: hanya Admin yang diizinkan.';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'Tidak dapat menghapus akun Anda sendiri dari panel Admin.';
  end if;

  if exists (select 1 from public.app_admins where user_id = target_user_id) then
    raise exception 'Tidak dapat menghapus akun sesama Admin.';
  end if;

  delete from auth.users where id = target_user_id;
end;
$$;

grant execute on function public.admin_delete_user(uuid) to authenticated;

-- ============================================================================
-- 5. FUNGSI AKTIVASI ADMIN LEWAT EMAIL (AMAN, HANYA BISA DI SQL EDITOR)
-- ============================================================================
create or replace function public.promote_admin_by_email(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_uid uuid;
  target_email text := lower(trim(coalesce(p_email, '')));
  fallback_username text;
begin
  select id into target_uid
  from auth.users
  where lower(email) = target_email
  limit 1;

  if target_uid is null then
    raise exception 'Email "%" belum terdaftar di Authentication -> Users. Daftar dulu di InstaLite atau buat user di menu Authentication.', target_email;
  end if;

  fallback_username := 'admin_' || left(replace(target_uid::text, '-', ''), 8);

  insert into public.profiles (id, username, bio, photo_url, photo_path)
  values (target_uid, fallback_username, '', '', '')
  on conflict (id) do nothing;

  insert into public.app_admins (user_id)
  values (target_uid)
  on conflict (user_id) do nothing;

  return 'Berhasil menjadikan ' || target_email || ' sebagai Admin (user_id: ' || target_uid::text || ')';
end;
$$;

revoke all on function public.promote_admin_by_email(text) from public, anon, authenticated;

-- Jalankan baris ini setelah mengganti email admin Anda:
-- select public.promote_admin_by_email('sidiqnugroho777@gmail.com');
