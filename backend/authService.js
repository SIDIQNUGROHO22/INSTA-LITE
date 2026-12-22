import { supabase } from "./supabaseClient.js";
import { deleteStoragePaths } from "./storageService.js";

/**
 * Menerjemahkan error Supabase Auth menjadi pesan Bahasa Indonesia yang ramah.
 */
export function getAuthErrorMessage(err) {
  const msg = String(err?.message || err || "");
  if (/invalid login credentials/i.test(msg)) return "Email atau kata sandi salah.";
  if (/email not confirmed/i.test(msg)) return "Email belum dikonfirmasi. Cek kotak masuk Anda (atau matikan Confirm Email di Supabase Auth).";
  if (/already registered|already exists/i.test(msg)) return "Email ini sudah terdaftar. Silakan masuk.";
  if (/password should be at least/i.test(msg)) return "Kata sandi minimal 6 karakter.";
  if (/same password|different from the old password/i.test(msg)) return "Kata sandi baru harus berbeda dari kata sandi sebelumnya.";
  if (/token has expired|otp_expired|invalid otp|invalid token/i.test(msg)) return "Kode OTP salah atau sudah kedaluwarsa. Silakan minta kode baru.";
  if (/redirect.*not allowed|invalid redirect/i.test(msg)) return "URL redirect reset kata sandi belum diizinkan di pengaturan Supabase Auth.";
  if (/invalid email|unable to validate email/i.test(msg)) return "Format alamat email tidak valid.";
  if (/rate limit|too many requests/i.test(msg)) return "Terlalu banyak percobaan. Coba lagi sebentar.";
  if (/network|failed to fetch|load failed/i.test(msg)) {
    return "Tidak dapat terhubung ke server. Periksa koneksi internet Anda atau mungkin Server sedang offline.";
  }
  return msg || "Autentikasi gagal.";
}

/**
 * Mengecek apakah username tersedia lewat fungsi RPC PostgreSQL.
 */
export async function checkUsernameAvailable(username) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  return supabase.rpc("is_username_available", { p_username: username });
}

/**
 * Mendaftarkan akun baru menggunakan email, kata sandi, dan metadata username.
 */
export async function signUpUser({ email, password, username }) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username }
    }
  });
  if (error) throw error;
  return data;
}

/**
 * Masuk ke akun menggunakan email dan kata sandi.
 */
export async function signInUser({ email, password }) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

/**
 * Keluar dari sesi Supabase Auth saat ini.
 */
export async function signOutUser() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

/**
 * Mengirim email tautan atur ulang kata sandi (Forgot Password).
 */
export async function sendPasswordResetEmail(email, redirectTo) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { error } = await supabase.auth.resetPasswordForEmail(
    email,
    redirectTo ? { redirectTo } : undefined
  );
  if (error) throw error;
}

/**
 * Memverifikasi kode OTP reset kata sandi (type: "recovery") langsung di modal.
 */
export async function verifyPasswordResetOtp(email, token) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: "recovery"
  });
  if (error) throw error;
  return data;
}

/**
 * Memperbarui kata sandi pengguna pada sesi aktif atau sesi recovery.
 */
export async function updateUserPassword(newPassword) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");
  const { data, error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return data;
}

/**
 * Mendaftarkan listener perubahan status autentikasi Supabase.
 */
export function subscribeAuthState(callback) {
  if (!supabase) return null;
  return supabase.auth.onAuthStateChange(callback);
}

/**
 * Menghapus akun secara permanen setelah verifikasi kata sandi dan pembersihan media.
 */
export async function deleteUserAccountWithCleanup({ userId, email, password, profilePhotoPath = "" }) {
  if (!supabase) throw new Error("Konfigurasi Supabase belum siap.");

  const { error: authErr } = await supabase.auth.signInWithPassword({ email, password });
  if (authErr) {
    const err = new Error("Kata sandi salah. Verifikasi gagal, tidak ada data yang dihapus.");
    err.code = "INVALID_PASSWORD";
    throw err;
  }

  const { data: userPosts } = await supabase
    .from("posts")
    .select("media_path")
    .eq("user_id", userId);

  const storagePaths = (userPosts || []).map(p => p.media_path).filter(Boolean);
  if (profilePhotoPath) storagePaths.push(profilePhotoPath);
  await deleteStoragePaths(storagePaths);

  const { error: rpcErr } = await supabase.rpc("delete_user_self");
  if (rpcErr) throw rpcErr;

  try {
    for (const key of Object.keys(window.localStorage)) {
      if (/^sb-.*-auth-token/i.test(key)) {
        window.localStorage.removeItem(key);
      }
    }
  } catch (_) {}
}
