import { supabase } from "./supabaseClient.js";
import { fetchProfileByUsername } from "./profileService.js?v=2";

/**
 * Mengambil seluruh notifikasi milik pengguna yang sedang masuk.
 */
export async function fetchUserNotifications(userId) {
  if (!supabase || !userId) return { data: [], error: null };
  return supabase
    .from("notifications")
    .select("*")
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false });
}

/**
 * Mengirim satu notifikasi baru (like, comment, mention, atau follow).
 */
export async function createNotification({
  recipientId,
  senderId,
  senderUsername,
  type,
  postId = null,
  commentId = null,
  message
}) {
  if (!supabase || !recipientId || !senderId) return;
  const { error } = await supabase.from("notifications").insert({
    recipient_id: recipientId,
    sender_id: senderId,
    sender_username: senderUsername,
    type,
    post_id: postId,
    comment_id: commentId,
    message,
    read: false
  });
  if (error) {
    console.warn(`Notifikasi ${type} notice:`, error.message);
  }
}

export async function markNotificationRead(notificationId) {
  if (!supabase || !notificationId) return;
  return supabase
    .from("notifications")
    .update({ read: true })
    .eq("id", notificationId);
}

export async function markAllNotificationsRead(userId) {
  if (!supabase || !userId) return;
  const { error } = await supabase
    .from("notifications")
    .update({ read: true })
    .eq("recipient_id", userId)
    .eq("read", false);
  if (error) throw error;
}

/**
 * Mengekstrak daftar username unik yang di-mention dengan awalan @.
 */
export function extractMentions(text) {
  if (!text) return [];
  const matches = text.match(/@([a-zA-Z0-9_.]{3,30})/g);
  if (!matches) return [];
  const seen = new Set();
  const usernames = [];
  for (const raw of matches) {
    const clean = raw.slice(1);
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      usernames.push(clean);
    }
  }
  return usernames;
}

/**
 * Mengirim notifikasi mention kepada pengguna yang disebut di caption atau komentar.
 */
export async function sendMentionNotifications({
  text,
  postId,
  commentId = null,
  currentUser,
  currentProfile,
  onProfileCached
}) {
  if (!supabase || !currentUser || !currentProfile) return;
  const usernames = extractMentions(text);
  if (usernames.length === 0) return;

  for (const username of usernames) {
    if (username.toLowerCase() === (currentProfile.username || "").toLowerCase()) continue;

    try {
      const profile = await fetchProfileByUsername(username);
      if (profile) {
        onProfileCached?.(profile);
        if (profile.id !== currentUser.id) {
          await createNotification({
            recipientId: profile.id,
            senderId: currentUser.id,
            senderUsername: currentProfile.username,
            type: "mention",
            postId: postId || null,
            commentId: commentId || null,
            message: `${currentProfile.username} menyebut Anda dalam sebuah ${commentId ? "komentar" : "postingan"}.`
          });
        }
      }
    } catch (err) {
      console.warn("Gagal mengirim notifikasi mention ke @" + username, err);
    }
  }
}
