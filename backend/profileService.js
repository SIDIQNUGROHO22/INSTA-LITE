import { supabase } from "./supabaseClient.js";

/**
 * Memastikan baris profil tersedia di tabel public.profiles untuk user aktif.
 */
export async function ensureProfileForUser(user, preferredUsername = "") {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");

  const { data: existing, error: selectErr } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (selectErr) throw selectErr;
  if (existing) return existing;

  const metaUsername = (preferredUsername || user.user_metadata?.username || "").trim();
  const safeUsername = /^[a-zA-Z0-9_.]{3,30}$/.test(metaUsername)
    ? metaUsername
    : `user_${user.id.replace(/-/g, "").slice(0, 8)}`;

  const { data: created, error: insertErr } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      username: safeUsername,
      bio: "",
      photo_url: "",
      photo_path: ""
    })
    .select("*")
    .single();

  if (insertErr) throw insertErr;
  return created;
}

/**
 * Memperbarui data profil pengguna pada tabel public.profiles.
 */
export async function updateUserProfile(userId, updatePayload) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { data, error } = await supabase
    .from("profiles")
    .update(updatePayload)
    .eq("id", userId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

/**
 * Mengambil profil tunggal berdasarkan user ID.
 */
export async function fetchProfileById(uid) {
  if (!supabase || !uid) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", uid)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Mengambil profil pengguna berdasarkan username (case-insensitive).
 */
export async function fetchProfileByUsername(username) {
  if (!supabase) return null;
  const cleanUsername = (username || "").replace(/^@/, "").trim();
  if (!cleanUsername) return null;

  const escapedLike = cleanUsername.replace(/[\\%_]/g, "\\$&");
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .ilike("username", escapedLike)
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}

/**
 * Mengambil daftar profil berdasarkan sekumpulan user ID.
 */
export async function fetchProfilesByIds(uids) {
  if (!supabase || !uids || uids.length === 0) return [];
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .in("id", uids);
  if (error) throw error;
  return data || [];
}

/**
 * Mencari pengguna untuk rekomendasi autocomplete @mention.
 */
export async function searchProfilesForMention(currentUserId, keyword = "", limit = 8) {
  if (!supabase) return [];
  const clean = (keyword || "").replace(/^@/, "").replace(/[,()%\\_*]/g, "").trim();

  let query = supabase
    .from("profiles")
    .select("*")
    .order("username", { ascending: true })
    .limit(Math.max(limit * 2, 16));

  if (currentUserId) {
    query = query.neq("id", currentUserId);
  }
  if (clean) {
    query = query.ilike("username", `%${clean}%`);
  }

  const { data, error } = await query;
  if (error) throw error;

  const lower = clean.toLowerCase();
  const activeUsers = (data || []).filter(p => !p.is_banned);
  activeUsers.sort((a, b) => {
    if (lower) {
      const aStarts = (a.username || "").toLowerCase().startsWith(lower) ? 0 : 1;
      const bStarts = (b.username || "").toLowerCase().startsWith(lower) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
    }
    return (a.username || "").localeCompare(b.username || "");
  });

  return activeUsers.slice(0, limit);
}

/**
 * Mencari daftar pengguna lain untuk tab Temukan Orang.
 */
export async function discoverProfiles(currentUserId, keyword = "", limit = 50) {
  if (!supabase || !currentUserId) return [];
  let query = supabase
    .from("profiles")
    .select("*")
    .neq("id", currentUserId);

  const safeLike = keyword.replace(/[,()%\\]/g, "").trim();
  if (safeLike) {
    query = query.or(`username.ilike.%${safeLike}%,bio.ilike.%${safeLike}%`);
  }

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

/**
 * Mencari pengguna untuk rekomendasi autocomplete @mention.
 */
export async function searchProfilesForMention(currentUserId, keyword = "", limit = 8) {
  if (!supabase) return [];
  const clean = (keyword || "").replace(/^@/, "").replace(/[,()%\\_*]/g, "").trim();

  let query = supabase
    .from("profiles")
    .select("*")
    .order("username", { ascending: true })
    .limit(Math.max(limit * 2, 16));

  if (currentUserId) {
    query = query.neq("id", currentUserId);
  }
  if (clean) {
    query = query.ilike("username", `%${clean}%`);
  }

  const { data, error } = await query;
  if (error) throw error;

  const lower = clean.toLowerCase();
  const activeUsers = (data || []).filter(p => !p.is_banned);
  activeUsers.sort((a, b) => {
    if (lower) {
      const aStarts = (a.username || "").toLowerCase().startsWith(lower) ? 0 : 1;
      const bStarts = (b.username || "").toLowerCase().startsWith(lower) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
    }
    return (a.username || "").localeCompare(b.username || "");
  });

  return activeUsers.slice(0, limit);
}

/**
 * Mengambil statistik jumlah postingan, pengikut, dan mengikuti suatu profil.
 */
export async function fetchUserProfileStats(userUid) {
  if (!supabase || !userUid) {
    return { postsCount: 0, followersCount: 0, followingCount: 0 };
  }

  const [postsCountRes, followersCountRes, followingCountRes] = await Promise.all([
    supabase.from("posts").select("id", { count: "exact", head: true }).eq("user_id", userUid),
    supabase.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", userUid),
    supabase.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", userUid)
  ]);

  return {
    postsCount: postsCountRes.count || 0,
    followersCount: followersCountRes.count || 0,
    followingCount: followingCountRes.count || 0
  };
}

/**
 * Mengambil daftar ID yang diikuti (following) dan pengikut (followers) user aktif.
 */
export async function fetchFollowSets(userId) {
  if (!supabase || !userId) return [];
  const { data, error } = await supabase
    .from("follows")
    .select("follower_id, following_id")
    .or(`follower_id.eq.${userId},following_id.eq.${userId}`);
  if (error) throw error;
  return data || [];
}

/**
 * Mencari pengguna untuk rekomendasi autocomplete @mention.
 */
export async function searchProfilesForMention(currentUserId, keyword = "", limit = 8) {
  if (!supabase) return [];
  const clean = (keyword || "").replace(/^@/, "").replace(/[,()%\\_*]/g, "").trim();

  let query = supabase
    .from("profiles")
    .select("*")
    .order("username", { ascending: true })
    .limit(Math.max(limit * 2, 16));

  if (currentUserId) {
    query = query.neq("id", currentUserId);
  }
  if (clean) {
    query = query.ilike("username", `%${clean}%`);
  }

  const { data, error } = await query;
  if (error) throw error;

  const lower = clean.toLowerCase();
  const activeUsers = (data || []).filter(p => !p.is_banned);
  activeUsers.sort((a, b) => {
    if (lower) {
      const aStarts = (a.username || "").toLowerCase().startsWith(lower) ? 0 : 1;
      const bStarts = (b.username || "").toLowerCase().startsWith(lower) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
    }
    return (a.username || "").localeCompare(b.username || "");
  });

  return activeUsers.slice(0, limit);
}

/**
 * Menambahkan relasi follow ke target user.
 */
export async function followUser(followerId, followingId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("follows")
    .insert({ follower_id: followerId, following_id: followingId });
  if (error) throw error;
}

/**
 * Menghapus relasi follow dari target user.
 */
export async function unfollowUser(followerId, followingId) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("follower_id", followerId)
    .eq("following_id", followingId);
  if (error) throw error;
}

/**
 * Mengambil jumlah pengikut terkini untuk satu pengguna.
 */
export async function fetchFollowerCount(targetUid) {
  if (!supabase || !targetUid) return 0;
  const { count } = await supabase
    .from("follows")
    .select("follower_id", { count: "exact", head: true })
    .eq("following_id", targetUid);
  return count || 0;
}
