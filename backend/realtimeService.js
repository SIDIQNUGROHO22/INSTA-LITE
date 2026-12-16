import { supabase } from "./supabaseClient.js";

/**
 * Membuka channel Supabase Realtime untuk memantau posts, likes, komentar, follow, dan notifikasi.
 */
export function subscribeUserRealtime(uid, {
  onPostsChange,
  onLikesChange,
  onCommentsChange,
  onFollowsChange,
  onNotificationsChange
}) {
  if (!supabase || !uid) return null;

  return supabase
    .channel(`instalite-realtime-${uid}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, () => {
      onPostsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "post_likes" }, payload => {
      const postId = payload.new?.post_id || payload.old?.post_id;
      if (postId) onLikesChange?.(postId);
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "post_comments" }, payload => {
      const postId = payload.new?.post_id || payload.old?.post_id;
      if (postId) onCommentsChange?.(postId);
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "follows" }, payload => {
      const row = payload.new || payload.old;
      if (row && (row.follower_id === uid || row.following_id === uid)) {
        onFollowsChange?.();
      }
    })
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "notifications",
      filter: `recipient_id=eq.${uid}`
    }, () => {
      onNotificationsChange?.();
    })
    .subscribe();
}

/**
 * Menutup channel Realtime aktif saat pengguna keluar atau berganti sesi.
 */
export function unsubscribeRealtime(channel) {
  if (channel && supabase) {
    supabase.removeChannel(channel);
  }
}
