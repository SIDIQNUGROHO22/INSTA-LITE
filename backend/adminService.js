import { supabase } from "./supabaseClient.js";
import { deleteStoragePaths } from "./storageService.js";

/**
 * Mengecek apakah user aktif terdaftar sebagai Admin di tabel app_admins / RPC is_admin.
 */
export async function checkCurrentUserIsAdmin() {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { data, error } = await supabase.rpc("is_admin");
  if (error) {
    if (/could not find the function|does not exist/i.test(error.message || "")) {
      const setupErr = new Error("Skrip backend/admin_schema.sql belum dijalankan di Supabase SQL Editor.");
      setupErr.code = "ADMIN_SCHEMA_MISSING";
      throw setupErr;
    }
    throw error;
  }
  return Boolean(data);
}

/**
 * Mengambil seluruh data dashboard admin (statistik, daftar user, postingan, dan komentar).
 */
export async function fetchAdminOverviewData() {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");

  const [statsRes, usersRes, postsRes, commentsRes, likesRes] = await Promise.all([
    supabase.rpc("admin_get_dashboard_stats"),
    supabase.rpc("admin_list_users"),
    supabase.from("posts").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("post_comments").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("post_likes").select("post_id")
  ]);

  if (statsRes.error) throw statsRes.error;
  if (usersRes.error) throw usersRes.error;
  if (postsRes.error) throw postsRes.error;
  if (commentsRes.error) throw commentsRes.error;

  const likesMap = new Map();
  (likesRes.data || []).forEach(row => {
    likesMap.set(row.post_id, (likesMap.get(row.post_id) || 0) + 1);
  });

  const commentsCountMap = new Map();
  (commentsRes.data || []).forEach(row => {
    commentsCountMap.set(row.post_id, (commentsCountMap.get(row.post_id) || 0) + 1);
  });

  return {
    stats: statsRes.data || {},
    users: usersRes.data || [],
    posts: postsRes.data || [],
    comments: commentsRes.data || [],
    likesMap,
    commentsCountMap
  };
}

/**
 * Menghapus postingan siapa saja oleh Admin beserta file medianya di Storage.
 */
export async function adminDeletePost(post) {
  if (!supabase || !post?.id) throw new Error("Postingan tidak valid.");
  const { error } = await supabase
    .from("posts")
    .delete()
    .eq("id", post.id);
  if (error) throw error;

  if (post.media_path) {
    await deleteStoragePaths([post.media_path]);
  }
}

/**
 * Menghapus komentar siapa saja oleh Admin.
 */
export async function adminDeleteComment(commentId) {
  if (!supabase || !commentId) throw new Error("Komentar tidak valid.");
  const { error } = await supabase
    .from("post_comments")
    .delete()
    .eq("id", commentId);
  if (error) throw error;
}

/**
 * Memblokir atau membuka blokir pengguna oleh Admin.
 */
export async function adminSetUserBan(targetUserId, banned) {
  if (!supabase || !targetUserId) throw new Error("Pengguna tidak valid.");
  const { error } = await supabase.rpc("admin_set_user_ban", {
    target_user_id: targetUserId,
    banned: Boolean(banned)
  });
  if (error) throw error;
}

/**
 * Menghapus akun pengguna permanen oleh Admin beserta seluruh file medianya di Storage.
 */
export async function adminDeleteUser(user) {
  if (!supabase || !user?.id) throw new Error("Pengguna tidak valid.");

  const { data: userPosts } = await supabase
    .from("posts")
    .select("media_path")
    .eq("user_id", user.id);

  const storagePaths = (userPosts || []).map(p => p.media_path).filter(Boolean);
  if (user.photo_path) storagePaths.push(user.photo_path);
  await deleteStoragePaths(storagePaths);

  const { error } = await supabase.rpc("admin_delete_user", {
    target_user_id: user.id
  });
  if (error) throw error;
}
