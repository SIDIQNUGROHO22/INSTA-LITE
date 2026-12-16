-- ============================================================================
-- MIGRASI BALAS KOMENTAR (REPLY COMMENT) INSTALITE
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run
-- Aman dijalankan ulang (tidak menghapus data atau tabel yang sudah ada)
-- ============================================================================

alter table public.post_comments
  add column if not exists parent_comment_id uuid references public.post_comments(id) on delete cascade;

create index if not exists post_comments_parent_id_idx
  on public.post_comments (parent_comment_id);
