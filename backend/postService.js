import { supabase } from "./supabaseClient.js";

/**
 * Mengambil seluruh data feed, like, komentar, bookmark, hidden post, dan follow sekaligus.
 */
export async function loadFeedAndInteractionsData(userId) {
  if (!supabase || !userId) return null;

  const [postsRes, likesRes, commentsRes, bookmarksRes, hiddenRes, followsRes] = await Promise.all([
    supabase.from("posts").select("*").order("created_at", { ascending: false }),
    supabase.from("post_likes").select("post_id, user_id"),
    supabase.from("post_comments").select("id, post_id"),
    supabase.from("bookmarks").select("post_id").eq("user_id", userId),
    supabase.from("hidden_posts").select("post_id").eq("user_id", userId),
    supabase.from("follows").select("follower_id, following_id").or(`follower_id.eq.${userId},following_id.eq.${userId}`)
  ]);

  if (postsRes.error) throw postsRes.error;

  return {
    posts: postsRes.data || [],
    likes: likesRes.data || [],
    comments: commentsRes.data || [],
    bookmarks: bookmarksRes.data || [],
    hiddenPosts: hiddenRes.data || [],
    follows: followsRes.data || []
  };
}

/**
 * Membuat postingan baru pada tabel public.posts.
 */
export async function createPostRecord({ userId, username, caption, mediaUrl, mediaPath, mediaType }) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { data, error } = await supabase
    .from("posts")
    .insert({
      user_id: userId,
      username,
      caption,
      media_url: mediaUrl,
      media_path: mediaPath,
      media_type: mediaType
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

/**
 * Menghapus postingan milik user dari tabel public.posts.
 */
export async function deletePostRecord(postId, userId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("posts")
    .delete()
    .eq("id", postId)
    .eq("user_id", userId);
  if (error) throw error;
}

/**
 * Mengambil daftar user ID yang menyukai suatu postingan.
 */
export async function fetchPostLikes(postId) {
  if (!supabase || !postId) return null;
  const { data, error } = await supabase
    .from("post_likes")
    .select("user_id")
    .eq("post_id", postId);
  if (error) return null;
  return data || [];
}

export async function likePost(postId, userId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("post_likes")
    .insert({ post_id: postId, user_id: userId });
  if (error) throw error;
}

export async function unlikePost(postId, userId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("post_likes")
    .delete()
    .eq("post_id", postId)
    .eq("user_id", userId);
  if (error) throw error;
}

/**
 * Mengambil seluruh komentar pada satu postingan secara urut waktu.
 */
export async function fetchPostComments(postId) {
  if (!supabase || !postId) return { data: [], error: null };
  return supabase
    .from("post_comments")
    .select("*")
    .eq("post_id", postId)
    .order("created_at", { ascending: true });
}

/**
 * Mengambil jumlah komentar terkini pada satu postingan.
 */
export async function fetchPostCommentsCount(postId) {
  if (!supabase || !postId) return null;
  const { count, error } = await supabase
    .from("post_comments")
    .select("id", { count: "exact", head: true })
    .eq("post_id", postId);
  if (error) return null;
  return count || 0;
}

export async function createPostComment({
  postId,
  userId,
  username,
  photoUrl,
  text,
  parentCommentId = null
}) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const payload = {
    post_id: postId,
    user_id: userId,
    username,
    photo_url: photoUrl || "",
    text
  };
  if (parentCommentId) {
    payload.parent_comment_id = parentCommentId;
  }

  const { data, error } = await supabase
    .from("post_comments")
    .insert(payload)
    .select("*")
    .single();
  if (error) {
    const msg = String(error.message || "");
    if (parentCommentId && /parent_comment_id|PGRST204/i.test(`${error.code || ""} ${msg}`)) {
      throw new Error(
        "Kolom balasan komentar (parent_comment_id) belum ada di Supabase. Jalankan backend/comments_reply_migration.sql di Supabase SQL Editor."
      );
    }
    throw error;
  }
  return data;
}

export async function deletePostComment(commentId, userId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("post_comments")
    .delete()
    .eq("id", commentId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function addBookmark(userId, postId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("bookmarks")
    .insert({ user_id: userId, post_id: postId });
  if (error) throw error;
}

export async function removeBookmark(userId, postId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("bookmarks")
    .delete()
    .eq("user_id", userId)
    .eq("post_id", postId);
  if (error) throw error;
}

export async function hidePost(userId, postId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("hidden_posts")
    .upsert({ user_id: userId, post_id: postId });
  if (error) throw error;
}

export async function unhidePost(userId, postId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("hidden_posts")
    .delete()
    .eq("user_id", userId)
    .eq("post_id", postId);
  if (error) throw error;
}
