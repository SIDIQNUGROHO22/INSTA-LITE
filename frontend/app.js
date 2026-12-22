import { hasSupabaseConfig } from "../backend/supabaseClient.js";
import {
  getAuthErrorMessage,
  checkUsernameAvailable,
  signUpUser,
  signInUser,
  signOutUser,
  sendPasswordResetEmail,
  verifyPasswordResetOtp,
  updateUserPassword,
  subscribeAuthState,
  deleteUserAccountWithCleanup
} from "../backend/authService.js";
import {
  validateMediaFile,
  validateProfilePhotoFile,
  uploadMediaAsset,
  deleteStoragePaths
} from "../backend/storageService.js";
import {
  ensureProfileForUser,
  updateUserProfile,
  fetchProfileById,
  fetchProfileByUsername,
  fetchProfilesByIds,
  discoverProfiles,
  searchProfilesForMention,
  fetchUserProfileStats,
  fetchFollowSets,
  followUser,
  unfollowUser,
  fetchFollowerCount
} from "../backend/profileService.js";
import {
  loadFeedAndInteractionsData,
  createPostRecord,
  deletePostRecord,
  fetchPostLikes,
  likePost,
  unlikePost,
  fetchPostComments,
  fetchPostCommentsCount,
  createPostComment,
  deletePostComment,
  addBookmark,
  removeBookmark,
  hidePost,
  unhidePost
} from "../backend/postService.js";
import {
  fetchUserNotifications,
  createNotification,
  markNotificationRead,
  markAllNotificationsRead,
  sendMentionNotifications
} from "../backend/notificationService.js";
import {
  subscribeUserRealtime,
  unsubscribeRealtime
} from "../backend/realtimeService.js";
import {
  $,
  safeText,
  formatFileSize,
  getPostTimestamp,
  formatDate,
  isSafeMediaUrl,
  renderAvatarElement,
  parseMentionsToHtml,
  showToast,
  openModal,
  closeModal,
  initModalDismissHandlers,
  bindPasswordVisibilityToggle,
  resetPasswordFieldState
} from "./ui.js";

// State Aplikasi Frontend
let currentUser = null;
let currentProfile = null;
let activeSessionUserId = null;
let isRegister = false;
let isRegistering = false;
let isSubmittingPost = false;
let isUpdatingProfile = false;
let isDeletingAccount = false;
let isSendingResetEmail = false;
let isUpdatingPassword = false;
const RECOVERY_STORAGE_KEY = "instalite_pending_recovery";
function hasUrlRecoveryParams() {
  return /type=recovery/i.test(window.location.href || "");
}
let isSigningOutRecovery = false;
let isPasswordRecoveryMode = hasUrlRecoveryParams();
if (isPasswordRecoveryMode) {
  try {
    sessionStorage.setItem(RECOVERY_STORAGE_KEY, "1");
    localStorage.setItem(RECOVERY_STORAGE_KEY, "1");
  } catch (_) {}
}

function setRecoveryPending(pending) {
  isPasswordRecoveryMode = Boolean(pending);
  try {
    if (pending) {
      sessionStorage.setItem(RECOVERY_STORAGE_KEY, "1");
      localStorage.setItem(RECOVERY_STORAGE_KEY, "1");
    } else {
      sessionStorage.removeItem(RECOVERY_STORAGE_KEY);
      localStorage.removeItem(RECOVERY_STORAGE_KEY);
    }
  } catch (_) {}
}

function isRecoveryPending() {
  if (isPasswordRecoveryMode || hasUrlRecoveryParams()) return true;
  try {
    return (
      sessionStorage.getItem(RECOVERY_STORAGE_KEY) === "1" ||
      localStorage.getItem(RECOVERY_STORAGE_KEY) === "1"
    );
  } catch (_) {
    return false;
  }
}

function clearRecoveryUrlParams() {
  if (window.history?.replaceState && /type=recovery|access_token=|code=|refresh_token=/i.test(window.location.href || "")) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}
let realtimeChannel = null;
let postToDeleteId = null;
let selectedMediaObjectUrl = null;

// State Foto Profil & Feed Controls
let pendingProfilePhotoFile = null;
let removeProfilePhotoPending = false;
let selectedProfilePhotoObjectUrl = null;
let rawFeedPosts = [];
const userProfilesCache = new Map();
let feedSearchKeyword = "";
let feedSortCriteria = "newest";
let feedScopeFilter = "all"; // "all" | "following" | "mutual"

// State Interaksi Sosial, Notifikasi, Bookmark, Hide & Mutualan
let activeProfileTab = "my"; // "my" | "saved" | "hidden"
let activeBottomTab = "home"; // "home" | "search" | "post" | "mutual" | "profile"
let lastPageBottomTab = "home"; // "home" | "search" | "post" | "profile"
let userBookmarksSet = new Set();
let userHiddenPostsSet = new Set();
let userFollowingSet = new Set();
let userFollowersSet = new Set();
let rawNotifications = [];
let activeCommentPost = null;
let activeReplyTarget = null;
let activePostCommentsCache = [];
const mentionControllers = [];
const postLikesCache = new Map(); // postId => { count: number, userLiked: boolean }
const postCommentsCache = new Map(); // postId => { count: number }
const likingPostsSet = new Set();
const bookmarkingPostsSet = new Set();
const hidingPostsSet = new Set();
const followingInFlightSet = new Set();
let activeConnectionsTab = "mutual";
let connectionsSearchKeyword = "";
let connectionsSearchTimer = null;
let connectionsRenderSeq = 0;
let previewedProfileUid = "";
let previewedProfileUsername = "";

/* ==========================================================================
   1. INISIALISASI MODAL DISMISS & SETUP BANNER
   ========================================================================== */
function resetPasswordFormFields() {
  resetPasswordFieldState("newResetPassword", "toggleNewResetPasswordBtn");
  resetPasswordFieldState("confirmResetPassword", "toggleConfirmResetPasswordBtn");
}

initModalDismissHandlers(modal => {
  if (modal.id === "deletePostModal") {
    postToDeleteId = null;
  }
  if (modal.id === "deleteAccountModal") {
    const pwdInput = $("deleteAccountPassword");
    if (pwdInput) pwdInput.value = "";
  }
  if (modal.id === "forgotPasswordModal") {
    const emailInput = $("forgotEmail");
    const statusBox = $("forgotPasswordStatus");
    const otpForm = $("forgotOtpForm");
    const otpInput = $("forgotOtpCode");
    if (emailInput) emailInput.value = "";
    if (otpInput) otpInput.value = "";
    if (otpForm) otpForm.hidden = true;
    if (statusBox) {
      statusBox.hidden = true;
      statusBox.textContent = "";
    }
  }
  if (modal.id === "resetPasswordModal") {
    resetPasswordFormFields();
    if (isRecoveryPending()) {
      setRecoveryPending(false);
      clearRecoveryUrlParams();
      resetAppToLoggedOut();
      signOutUser().catch(() => {});
      showToast("Reset kata sandi dibatalkan. Silakan masuk menggunakan kata sandi Anda.", "info");
    }
  }
  if (modal.id === "commentModal") {
    activeCommentPost = null;
    clearActiveReplyTarget();
    closeAllMentionDropdowns();
  }
  if (modal.id === "connectionsModal" && activeBottomTab === "mutual") {
    updateBottomTabBarUI(lastPageBottomTab);
  }
});

function checkSupabaseReady() {
  const ready = hasSupabaseConfig();
  const banner = $("supabaseConfigBanner");
  if (banner) banner.hidden = ready;
  return ready;
}

function ensureBackendConfigured() {
  if (hasSupabaseConfig()) return true;
  openModal("supabaseGuideModal");
  showToast("Isi SUPABASE_CONFIG di backend/supabaseClient.js terlebih dahulu.", "warning");
  return false;
}

$("openSupabaseGuideBannerBtn")?.addEventListener("click", () => openModal("supabaseGuideModal"));
$("dismissSupabaseGuideBtn")?.addEventListener("click", () => closeModal("supabaseGuideModal"));

checkSupabaseReady();

/* ==========================================================================
   2. SISTEM AUTENTIKASI (MASUK, DAFTAR & LUPA KATA SANDI)
   ========================================================================== */
function setAuthMode(registerMode) {
  isRegister = registerMode;
  const tabLogin = $("tabLogin");
  const tabRegister = $("tabRegister");
  const regGroup = $("registerUsernameGroup");
  const authTitle = $("authTitle");
  const authSubtitle = $("authSubtitle");
  const submitBtnText = $("authSubmit")?.querySelector(".btn-text");
  const toggleBtn = $("toggleAuth");
  const regInput = $("regUsername");
  const forgotRow = $("forgotPasswordRow");
  const passwordInput = $("password");

  if (tabLogin) {
    tabLogin.classList.toggle("active", !isRegister);
    tabLogin.setAttribute("aria-selected", !isRegister ? "true" : "false");
  }
  if (tabRegister) {
    tabRegister.classList.toggle("active", isRegister);
    tabRegister.setAttribute("aria-selected", isRegister ? "true" : "false");
  }

  if (regGroup) regGroup.hidden = !isRegister;
  if (regInput) regInput.required = isRegister;
  if (forgotRow) forgotRow.hidden = isRegister;
  if (passwordInput) passwordInput.autocomplete = isRegister ? "new-password" : "current-password";

  if (authTitle) authTitle.textContent = isRegister ? "Buat Akun Baru" : "Selamat datang";
  if (authSubtitle) authSubtitle.textContent = isRegister
    ? "Lengkapi data diri Anda untuk mulai berbagi momen."
    : "Masuk ke akun InstaLite Anda untuk terhubung.";

  if (submitBtnText) submitBtnText.textContent = isRegister ? "Daftar Sekarang" : "Masuk";
  if (toggleBtn) {
    toggleBtn.innerHTML = isRegister
      ? `<span class="auth-prompt-text">Sudah punya akun?</span> <strong class="auth-action-text">Masuk</strong>`
      : `<span class="auth-prompt-text">Belum punya akun?</span> <strong class="auth-action-text">Daftar sekarang</strong>`;
  }
}

$("tabLogin")?.addEventListener("click", () => setAuthMode(false));
$("tabRegister")?.addEventListener("click", () => setAuthMode(true));
$("toggleAuth")?.addEventListener("click", () => setAuthMode(!isRegister));

function openResetPasswordModal() {
  const modal = $("resetPasswordModal");
  if (!modal) return;
  if (!modal.hidden && modal.classList.contains("is-open")) return;
  resetPasswordFormFields();
  openModal("resetPasswordModal");
  setTimeout(() => $("newResetPassword")?.focus(), 80);
}

function checkAuthUrlErrors() {
  const hash = (window.location.hash || "").replace(/^#/, "");
  const search = (window.location.search || "").replace(/^\?/, "");
  const params = new URLSearchParams(hash || search);
  const errorCode = params.get("error_code") || params.get("error");
  if (!errorCode) return;

  const isExpiredOrInvalid = /otp_expired|access_denied|invalid/i.test(errorCode);
  const msg = isExpiredOrInvalid
    ? "Tautan reset kata sandi sudah kedaluwarsa atau tidak valid. Silakan minta tautan baru."
    : safeText(params.get("error_description") || "Tautan autentikasi tidak valid.");
  showToast(msg, "warning");

  if (window.history?.replaceState) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

bindPasswordVisibilityToggle("password", "togglePasswordVisibility");
bindPasswordVisibilityToggle("newResetPassword", "toggleNewResetPasswordBtn");
bindPasswordVisibilityToggle("confirmResetPassword", "toggleConfirmResetPasswordBtn");
checkAuthUrlErrors();

$("forgotPasswordBtn")?.addEventListener("click", () => {
  if (!ensureBackendConfigured()) return;

  const forgotEmailInput = $("forgotEmail");
  const statusBox = $("forgotPasswordStatus");
  const currentLoginEmail = $("email")?.value.trim() || "";

  if (statusBox) {
    statusBox.hidden = true;
    statusBox.textContent = "";
  }
  if (forgotEmailInput) {
    forgotEmailInput.value = currentLoginEmail;
  }

  openModal("forgotPasswordModal");
  setTimeout(() => forgotEmailInput?.focus(), 80);
});

$("forgotPasswordForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!ensureBackendConfigured() || isSendingResetEmail) return;

  const emailInput = $("forgotEmail");
  const email = emailInput ? emailInput.value.trim() : "";
  const statusBox = $("forgotPasswordStatus");
  const submitBtn = $("sendResetPasswordBtn");
  const spinner = submitBtn?.querySelector(".spinner");

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast("Masukkan alamat email yang valid.", "warning");
    emailInput?.focus();
    return;
  }

  isSendingResetEmail = true;
  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.hidden = false;
  if (statusBox) {
    statusBox.hidden = true;
    statusBox.textContent = "";
  }

  try {
    const redirectTo = window.location.origin && window.location.origin !== "null"
      ? `${window.location.origin}${window.location.pathname}`
      : undefined;

    await sendPasswordResetEmail(email, redirectTo);

    if (statusBox) {
      statusBox.textContent = `Permintaan reset telah dikirim ke ${email}. Cek email Anda untuk kode OTP atau tautan reset.`;
      statusBox.hidden = false;
    }
    const otpForm = $("forgotOtpForm");
    if (otpForm) otpForm.hidden = false;
    showToast("Kode OTP / tautan reset berhasil dikirim ke email Anda.", "success");
  } catch (error) {
    console.error("Forgot password error:", error);
    showToast(getAuthErrorMessage(error), "error");
  } finally {
    isSendingResetEmail = false;
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

$("toggleForgotOtpBtn")?.addEventListener("click", () => {
  const otpForm = $("forgotOtpForm");
  if (!otpForm) return;
  otpForm.hidden = !otpForm.hidden;
  if (!otpForm.hidden) {
    $("forgotOtpCode")?.focus();
  }
});

let isVerifyingOtp = false;
$("forgotOtpForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!ensureBackendConfigured() || isVerifyingOtp) return;

  const email = $("forgotEmail")?.value.trim() || "";
  const token = ($("forgotOtpCode")?.value || "").replace(/\s+/g, "").trim();
  const submitBtn = $("verifyForgotOtpBtn");
  const spinner = submitBtn?.querySelector(".spinner");

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast("Isi alamat email Anda di atas terlebih dahulu.", "warning");
    $("forgotEmail")?.focus();
    return;
  }

  if (!token || token.length < 6) {
    showToast("Masukkan kode OTP minimal 6 digit dari email.", "warning");
    $("forgotOtpCode")?.focus();
    return;
  }

  isVerifyingOtp = true;
  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.hidden = false;
  setRecoveryPending(true);

  try {
    await verifyPasswordResetOtp(email, token);
    closeModal("forgotPasswordModal");
    showToast("Kode OTP valid! Silakan buat kata sandi baru.", "success");
    setTimeout(() => openResetPasswordModal(), 250);
  } catch (error) {
    setRecoveryPending(false);
    console.error("Verify OTP error:", error);
    showToast(getAuthErrorMessage(error), "error");
  } finally {
    isVerifyingOtp = false;
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

$("resetPasswordForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!hasSupabaseConfig() || isUpdatingPassword) return;

  const newPwdInput = $("newResetPassword");
  const confirmPwdInput = $("confirmResetPassword");
  const newPassword = newPwdInput ? newPwdInput.value : "";
  const confirmPassword = confirmPwdInput ? confirmPwdInput.value : "";
  const submitBtn = $("saveResetPasswordBtn");
  const spinner = submitBtn?.querySelector(".spinner");

  if (!newPassword || newPassword.length < 6) {
    showToast("Kata sandi baru minimal harus 6 karakter.", "warning");
    newPwdInput?.focus();
    return;
  }

  if (newPassword !== confirmPassword) {
    showToast("Konfirmasi kata sandi baru tidak cocok.", "warning");
    confirmPwdInput?.focus();
    return;
  }

  isUpdatingPassword = true;
  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    const data = await updateUserPassword(newPassword);
    const savedEmail = data?.user?.email || currentUser?.email || "";

    isSigningOutRecovery = true;
    setRecoveryPending(false);
    clearRecoveryUrlParams();
    closeModal("resetPasswordModal");

    await signOutUser().catch(() => {});
    isSigningOutRecovery = false;
    resetAppToLoggedOut();
    setAuthMode(false);

    if (savedEmail && $("email")) $("email").value = savedEmail;
    if ($("password")) {
      $("password").value = "";
      $("password").focus();
    }
    showToast("Kata sandi baru berhasil disimpan! Silakan masuk dengan kata sandi baru Anda.", "success");
  } catch (error) {
    console.error("Reset password error:", error);
    showToast(getAuthErrorMessage(error), "error");
  } finally {
    isSigningOutRecovery = false;
    isUpdatingPassword = false;
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

$("authForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!ensureBackendConfigured()) return;

  const email = $("email").value.trim();
  const password = $("password").value;
  const regUsernameInput = $("regUsername");
  const submitBtn = $("authSubmit");
  const spinner = submitBtn?.querySelector(".spinner");

  if (!email || !password) {
    showToast("Email dan kata sandi wajib diisi.", "warning");
    return;
  }

  if (password.length < 6) {
    showToast("Kata sandi minimal harus 6 karakter.", "warning");
    return;
  }

  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    if (isRegister) {
      const regUsername = regUsernameInput ? regUsernameInput.value.trim() : "";

      if (!/^[a-zA-Z0-9_.]{3,30}$/.test(regUsername)) {
        showToast("Username harus 3–30 karakter: hanya huruf, angka, titik, atau garis bawah.", "warning");
        return;
      }

      const { data: available, error: rpcError } = await checkUsernameAvailable(regUsername);
      if (rpcError) {
        console.warn("Cek username RPC error:", rpcError.message);
      } else if (available === false) {
        showToast(`Username "${regUsername}" sudah digunakan. Silakan pilih username lain.`, "warning");
        return;
      }

      isRegistering = true;
      const data = await signUpUser({ email, password, username: regUsername });

      if (!data.session) {
        isRegistering = false;
        setAuthMode(false);
        showToast("Akun dibuat! Cek email untuk konfirmasi sebelum masuk (atau matikan Confirm Email di Supabase Auth).", "info");
        return;
      }

      isRegistering = false;
      setRecoveryPending(false);
      await handleSignedInSession(data.user, regUsername);
      setAuthMode(false);
      showToast("Selamat datang di InstaLite! Akun Anda berhasil dibuat.", "success");
    } else {
      const data = await signInUser({ email, password });
      setRecoveryPending(false);
      if (data?.user) {
        await handleSignedInSession(data.user);
      }
      if (activeSessionUserId) {
        showToast("Berhasil masuk. Selamat datang kembali!", "success");
      }
    }
  } catch (error) {
    console.error("Auth error detail:", error);
    isRegistering = false;
    showToast(getAuthErrorMessage(error), "error");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

/* ==========================================================================
   3. MANAJEMEN SESI PENGGUNA, PROFIL & REALTIME CALLBACKS
   ========================================================================== */
function resetAppToLoggedOut() {
  unsubscribeRealtime(realtimeChannel);
  realtimeChannel = null;

  activeSessionUserId = null;
  currentUser = null;
  currentProfile = null;
  userProfilesCache.clear();
  rawFeedPosts = [];
  rawNotifications = [];
  activeCommentPost = null;
  activeReplyTarget = null;
  activePostCommentsCache = [];
  closeAllMentionDropdowns();
  userBookmarksSet.clear();
  userHiddenPostsSet.clear();
  userFollowingSet.clear();
  userFollowersSet.clear();
  postLikesCache.clear();
  postCommentsCache.clear();
  updateProfileSocialCounters();
  updateProfileBadges();

  const notifBadge = $("navNotificationBadge");
  if (notifBadge) notifBadge.hidden = true;

  feedSearchKeyword = "";
  feedSortCriteria = "newest";
  feedScopeFilter = "all";
  document.querySelectorAll(".feed-scope-btn").forEach(btn => {
    const isAll = btn.dataset.feedScope === "all";
    btn.classList.toggle("is-active", isAll);
    btn.setAttribute("aria-selected", isAll ? "true" : "false");
  });

  switchProfileTab("my");
  activeBottomTab = "home";
  lastPageBottomTab = "home";
  updateBottomTabBarUI("home");
  if ($("bottomTabNav")) $("bottomTabNav").hidden = true;
  document.body.classList.remove("has-bottom-nav");
  $("appSection")?.removeAttribute("data-mobile-view");
  $("navUserMenu").hidden = true;
  $("appSection").hidden = true;
  $("authSection").hidden = false;
  $("profileUsername").textContent = "Pengguna";
  $("profileEmail").textContent = "";
  $("profileBioText").textContent = "";
  $("profileAvatar").textContent = "U";
  $("navAvatar").textContent = "U";
  if ($("bottomTabAvatar")) $("bottomTabAvatar").textContent = "U";
  $("feed").replaceChildren();
}

function updateProfileUI(profile) {
  if (!profile) return;
  const username = profile.username || "Pengguna";
  const initial = username.charAt(0).toUpperCase();

  $("profileUsername").textContent = username;
  $("profileEmail").textContent = currentUser?.email || "";
  $("profileBioText").textContent = profile.bio || "Belum ada bio.";
  $("username").value = username;
  $("bio").value = profile.bio || "";
  $("bioCounter").textContent = `${(profile.bio || "").length}/500`;

  renderAvatarElement($("profileAvatar"), profile.photo_url, initial, username);
  renderAvatarElement($("navAvatar"), profile.photo_url, initial, username);
  renderAvatarElement($("bottomTabAvatar"), profile.photo_url, initial, username);
  $("navUsername").textContent = username;

  if (currentUser) {
    userProfilesCache.set(currentUser.id, profile);
  }
}

async function handleSignedInSession(user, preferredUsername = "") {
  if (!user || isRegistering || isRecoveryPending() || isSigningOutRecovery) return;
  if (activeSessionUserId === user.id && currentProfile) return;

  activeSessionUserId = user.id;
  currentUser = user;

  const skeleton = $("feedSkeleton");
  if (skeleton) skeleton.hidden = false;

  try {
    const profile = await ensureProfileForUser(user, preferredUsername);
    if (profile?.is_banned) {
      await signOutUser().catch(() => {});
      resetAppToLoggedOut();
      showToast("Akun Anda sedang dibatasi/diblokir oleh Admin.", "error");
      return;
    }
    currentProfile = profile;
    updateProfileUI(profile);

    $("authSection").hidden = true;
    $("appSection").hidden = false;
    $("navUserMenu").hidden = false;
    if ($("bottomTabNav")) $("bottomTabNav").hidden = false;
    document.body.classList.add("has-bottom-nav");
    setActiveBottomTab("home", { skipScroll: true });

    await Promise.all([
      loadFeedAndInteractions(),
      loadNotifications()
    ]);

    unsubscribeRealtime(realtimeChannel);
    realtimeChannel = subscribeUserRealtime(user.id, {
      onPostsChange: () => {
        loadFeedAndInteractions().catch(e => console.warn("Realtime posts refresh:", e));
      },
      onLikesChange: postId => refreshPostLikes(postId),
      onCommentsChange: postId => {
        refreshPostCommentsCount(postId);
        if (activeCommentPost && activeCommentPost.id === postId) {
          loadActivePostComments(postId);
        }
      },
      onFollowsChange: () => refreshFollowSets(),
      onNotificationsChange: () => loadNotifications()
    });
  } catch (error) {
    console.error("Load profile/session error:", error);
    activeSessionUserId = null;
    showToast("Gagal memuat data Supabase: " + (error.message || "Pastikan backend/supabase_schema.sql sudah dijalankan."), "error");
  } finally {
    if (skeleton) skeleton.hidden = true;
  }
}

subscribeAuthState((event, session) => {
  if (event === "SIGNED_OUT" || !session?.user) {
    setRecoveryPending(false);
    resetAppToLoggedOut();
    return;
  }

  if (event === "PASSWORD_RECOVERY") {
    setRecoveryPending(true);
    resetAppToLoggedOut();
    openResetPasswordModal();
    return;
  }

  if (isRecoveryPending() || isSigningOutRecovery) {
    if (!isSigningOutRecovery) {
      setRecoveryPending(true);
      resetAppToLoggedOut();
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN") {
        openResetPasswordModal();
      }
    }
    return;
  }

  if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
    if (!isRegistering) {
      handleSignedInSession(session.user);
    }
  }
});

/* ==========================================================================
   4. FORM EDIT PROFIL & UPLOAD FOTO PROFIL
   ========================================================================== */
function updateEditProfileAvatarPreview() {
  const previewImg = $("editProfileAvatarImg");
  const initialSpan = $("editProfileAvatarInitial");
  const removeBtn = $("removeProfilePhotoBtn");
  const currentUsername = $("username")?.value.trim() || currentProfile?.username || "U";
  const initial = currentUsername.charAt(0).toUpperCase();

  if (pendingProfilePhotoFile && selectedProfilePhotoObjectUrl) {
    if (previewImg) { previewImg.src = selectedProfilePhotoObjectUrl; previewImg.hidden = false; }
    if (initialSpan) initialSpan.hidden = true;
    if (removeBtn) removeBtn.hidden = false;
  } else if (!removeProfilePhotoPending && currentProfile?.photo_url) {
    if (previewImg) { previewImg.src = currentProfile.photo_url; previewImg.hidden = false; }
    if (initialSpan) initialSpan.hidden = true;
    if (removeBtn) removeBtn.hidden = false;
  } else {
    if (previewImg) { previewImg.src = ""; previewImg.hidden = true; }
    if (initialSpan) { initialSpan.textContent = initial; initialSpan.hidden = false; }
    if (removeBtn) removeBtn.hidden = true;
  }
}

$("toggleEditProfileBtn")?.addEventListener("click", () => {
  if (currentProfile) {
    if ($("username")) $("username").value = currentProfile.username || "";
    if ($("bio")) $("bio").value = currentProfile.bio || "";
    if ($("bioCounter")) $("bioCounter").textContent = `${(currentProfile.bio || "").length}/500`;
  }

  pendingProfilePhotoFile = null;
  removeProfilePhotoPending = false;
  if (selectedProfilePhotoObjectUrl) {
    URL.revokeObjectURL(selectedProfilePhotoObjectUrl);
    selectedProfilePhotoObjectUrl = null;
  }
  const photoInput = $("profilePhotoInput");
  if (photoInput) photoInput.value = "";
  const photoError = $("profilePhotoError");
  if (photoError) { photoError.textContent = ""; photoError.hidden = true; }

  updateEditProfileAvatarPreview();
  openModal("editProfileModal");
  setTimeout(() => $("username")?.focus(), 80);
});

$("cancelEditProfileBtn")?.addEventListener("click", () => closeModal("editProfileModal"));
$("pickProfilePhotoBtn")?.addEventListener("click", () => $("profilePhotoInput")?.click());

$("profilePhotoInput")?.addEventListener("change", event => {
  const file = event.target.files && event.target.files[0];
  const errorEl = $("profilePhotoError");
  if (!file) return;

  const validation = validateProfilePhotoFile(file);
  if (!validation.valid) {
    if (errorEl) { errorEl.textContent = validation.message; errorEl.hidden = false; }
    showToast(validation.message, "warning");
    event.target.value = "";
    return;
  }

  if (errorEl) { errorEl.textContent = ""; errorEl.hidden = true; }
  if (selectedProfilePhotoObjectUrl) {
    URL.revokeObjectURL(selectedProfilePhotoObjectUrl);
  }
  selectedProfilePhotoObjectUrl = URL.createObjectURL(file);
  pendingProfilePhotoFile = file;
  removeProfilePhotoPending = false;
  updateEditProfileAvatarPreview();
});

$("removeProfilePhotoBtn")?.addEventListener("click", () => {
  pendingProfilePhotoFile = null;
  removeProfilePhotoPending = true;
  const photoInput = $("profilePhotoInput");
  if (photoInput) photoInput.value = "";
  if (selectedProfilePhotoObjectUrl) {
    URL.revokeObjectURL(selectedProfilePhotoObjectUrl);
    selectedProfilePhotoObjectUrl = null;
  }
  const errorEl = $("profilePhotoError");
  if (errorEl) { errorEl.textContent = ""; errorEl.hidden = true; }
  updateEditProfileAvatarPreview();
});

$("bio")?.addEventListener("input", event => {
  const counter = $("bioCounter");
  if (counter) counter.textContent = `${event.target.value.length}/500`;
});

$("username")?.addEventListener("input", () => {
  if (!pendingProfilePhotoFile && (removeProfilePhotoPending || !currentProfile?.photo_url)) {
    updateEditProfileAvatarPreview();
  }
});

$("profileForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!hasSupabaseConfig() || !currentUser || isUpdatingProfile) return;

  const newUsername = $("username").value.trim();
  const newBio = $("bio").value.trim();
  const saveBtn = $("saveProfileBtn");
  const spinner = saveBtn?.querySelector(".spinner");

  if (!/^[a-zA-Z0-9_.]{3,30}$/.test(newUsername)) {
    showToast("Username harus 3–30 karakter: hanya huruf, angka, titik, atau garis bawah.", "warning");
    return;
  }

  if (newBio.length > 500) {
    showToast("Bio maksimal 500 karakter.", "warning");
    return;
  }

  isUpdatingProfile = true;
  if (saveBtn) saveBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    const previousUsername = currentProfile?.username || "";
    const previousPhotoPath = currentProfile?.photo_path || "";

    if (newUsername.toLowerCase() !== previousUsername.toLowerCase()) {
      const { data: available } = await checkUsernameAvailable(newUsername);
      if (available === false) {
        showToast(`Username "${newUsername}" sudah digunakan oleh orang lain.`, "warning");
        return;
      }
    }

    let newPhotoUrl = undefined;
    let newPhotoPath = undefined;

    if (pendingProfilePhotoFile) {
      const uploaded = await uploadMediaAsset(currentUser.id, pendingProfilePhotoFile, { isProfilePhoto: true });
      newPhotoUrl = uploaded.url;
      newPhotoPath = uploaded.path;
    } else if (removeProfilePhotoPending) {
      newPhotoUrl = "";
      newPhotoPath = "";
    }

    const updatePayload = { username: newUsername, bio: newBio };
    if (newPhotoUrl !== undefined) {
      updatePayload.photo_url = newPhotoUrl;
      updatePayload.photo_path = newPhotoPath;
    }

    const updatedProfile = await updateUserProfile(currentUser.id, updatePayload);

    if (newPhotoUrl !== undefined && previousPhotoPath && previousPhotoPath !== newPhotoPath) {
      deleteStoragePaths([previousPhotoPath]);
    }

    currentProfile = updatedProfile;
    updateProfileUI(currentProfile);

    if (newUsername !== previousUsername) {
      rawFeedPosts = rawFeedPosts.map(p =>
        p.user_id === currentUser.id ? { ...p, username: newUsername } : p
      );
    }

    pendingProfilePhotoFile = null;
    removeProfilePhotoPending = false;
    if (selectedProfilePhotoObjectUrl) {
      URL.revokeObjectURL(selectedProfilePhotoObjectUrl);
      selectedProfilePhotoObjectUrl = null;
    }

    renderFilteredFeed();
    closeModal("editProfileModal");
    showToast("Profil berhasil diperbarui!", "success");
  } catch (error) {
    console.error("Update profile error:", error);
    showToast("Profil gagal diperbarui: " + (error.message || "Coba lagi."), "error");
  } finally {
    isUpdatingProfile = false;
    if (saveBtn) saveBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

/* ==========================================================================
   5. PEMBUATAN POSTINGAN, PREVIEW MEDIA & NAVIGASI CEPAT
   ========================================================================== */
$("caption")?.addEventListener("input", event => {
  const counter = $("captionCounter");
  if (counter) counter.textContent = `${event.target.value.length}/2200`;
});

$("mediaFile")?.addEventListener("change", event => {
  const file = event.target.files && event.target.files[0];
  const previewBox = $("mediaPreviewBox");
  const imgPreview = $("mediaPreviewImg");
  const videoPreview = $("mediaPreviewVideo");
  const fileNameText = $("previewFileName");

  if (!file) {
    if (previewBox) previewBox.hidden = true;
    return;
  }

  const validation = validateMediaFile(file);
  if (!validation.valid) {
    showToast(validation.message, "warning");
    event.target.value = "";
    if (previewBox) previewBox.hidden = true;
    return;
  }

  if (selectedMediaObjectUrl) {
    URL.revokeObjectURL(selectedMediaObjectUrl);
  }
  selectedMediaObjectUrl = URL.createObjectURL(file);

  if (validation.mediaType === "image") {
    imgPreview.src = selectedMediaObjectUrl;
    imgPreview.hidden = false;
    videoPreview.hidden = true;
    videoPreview.pause();
  } else {
    videoPreview.src = selectedMediaObjectUrl;
    videoPreview.hidden = false;
    imgPreview.hidden = true;
  }

  fileNameText.textContent = `${file.name} (${formatFileSize(file.size)})`;
  previewBox.hidden = false;
});

$("removeMediaBtn")?.addEventListener("click", () => {
  const fileInput = $("mediaFile");
  if (fileInput) fileInput.value = "";
  if (selectedMediaObjectUrl) {
    URL.revokeObjectURL(selectedMediaObjectUrl);
    selectedMediaObjectUrl = null;
  }
  const previewBox = $("mediaPreviewBox");
  if (previewBox) previewBox.hidden = true;
});

$("navCreateBtn")?.addEventListener("click", () => setActiveBottomTab("post"));
$("navDashboardBtn")?.addEventListener("click", () => setActiveBottomTab("home"));
$("navProfileBtn")?.addEventListener("click", () => setActiveBottomTab("profile"));

$("postForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!hasSupabaseConfig() || !currentUser || !currentProfile || isSubmittingPost) return;

  const fileInput = $("mediaFile");
  const file = fileInput.files && fileInput.files[0];
  const caption = $("caption").value.trim();
  const uploadBtn = $("uploadButton");
  const spinner = uploadBtn?.querySelector(".spinner");
  const progressBox = $("uploadProgressBox");
  const progressBar = $("uploadProgressBar");
  const progressText = $("uploadProgressText");

  if (!file && !caption) {
    showToast("Silakan tulis caption atau pilih media untuk dibagikan.", "warning");
    return;
  }

  if (caption.length > 2200) {
    showToast("Caption maksimal 2200 karakter.", "warning");
    return;
  }

  let mediaUrl = "";
  let mediaPath = "";
  let mediaType = "text";

  isSubmittingPost = true;
  if (uploadBtn) uploadBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    if (file) {
      const validation = validateMediaFile(file);
      if (!validation.valid) {
        showToast(validation.message, "warning");
        return;
      }

      if (progressBox) progressBox.hidden = false;
      if (progressBar) progressBar.style.width = "0%";
      if (progressText) progressText.textContent = "Mengunggah media: 0%";

      const uploaded = await uploadMediaAsset(currentUser.id, file, {
        isProfilePhoto: false,
        onProgress: percent => {
          if (progressBar) progressBar.style.width = `${percent}%`;
          if (progressText) progressText.textContent = `Mengunggah media: ${percent}%`;
        }
      });

      mediaUrl = uploaded.url;
      mediaPath = uploaded.path;
      mediaType = uploaded.mediaType;
    }

    const insertedPost = await createPostRecord({
      userId: currentUser.id,
      username: currentProfile.username,
      caption,
      mediaUrl,
      mediaPath,
      mediaType
    });

    if (insertedPost && !rawFeedPosts.some(p => p.id === insertedPost.id)) {
      rawFeedPosts.unshift(insertedPost);
      updateMyPostsCountBadge();
      renderFilteredFeed();
    }

    if (caption && insertedPost) {
      sendMentionNotifications({
        text: caption,
        postId: insertedPost.id,
        commentId: null,
        currentUser,
        currentProfile,
        onProfileCached: p => userProfilesCache.set(p.id, p)
      }).catch(err => console.warn("Mention notifications notice:", err));
    }

    $("postForm").reset();
    closeAllMentionDropdowns();
    $("captionCounter").textContent = "0/2200";
    if (selectedMediaObjectUrl) {
      URL.revokeObjectURL(selectedMediaObjectUrl);
      selectedMediaObjectUrl = null;
    }
    $("mediaPreviewBox").hidden = true;
    if (progressBox) progressBox.hidden = true;

    if (activeBottomTab === "post") {
      setActiveBottomTab("home");
    } else if (shouldShowMyPostsInProfilePanel()) {
      renderProfileTabContent();
    }

    showToast(mediaUrl ? "Momen Anda berhasil diposting!" : "Postingan teks berhasil dibuat!", "success");
  } catch (error) {
    console.error("Create post error:", error);
    showToast("Postingan gagal disimpan: " + (error.message || "Coba lagi."), "error");
    if (progressBox) progressBox.hidden = true;
  } finally {
    isSubmittingPost = false;
    if (uploadBtn) uploadBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

/* ==========================================================================
   6. FEED POSTINGAN REAL-TIME, PENCARIAN, FILTER & PENGURUTAN FEED
   ========================================================================== */
function getPostLikesCount(post) {
  const cached = postLikesCache.get(post.id);
  return cached ? (cached.count || 0) : 0;
}

function getPostCommentsCount(post) {
  const cached = postCommentsCache.get(post.id);
  return cached ? (cached.count || 0) : 0;
}

function updateMyPostsCountBadge() {
  if (!currentUser) return;
  const count = rawFeedPosts.filter(p => p.user_id === currentUser.id).length;
  const badge = $("profilePostCountBadge");
  if (badge) badge.textContent = `${count} Postingan`;
}

async function fetchAndCacheUserProfile(uid) {
  if (!hasSupabaseConfig() || !uid || userProfilesCache.has(uid)) return;
  userProfilesCache.set(uid, { username: "", photo_url: "", pending: true });

  try {
    const data = await fetchProfileById(uid);
    if (data) {
      userProfilesCache.set(uid, data);
      if (isSafeMediaUrl(data.photo_url)) {
        const authorName = data.username || "Pengguna";
        const authorInitial = authorName.charAt(0).toUpperCase();
        document.querySelectorAll(`.post-author-avatar[data-author-uid="${uid}"]`).forEach(el => {
          renderAvatarElement(el, data.photo_url, authorInitial, authorName);
        });
      }
      if (data.is_banned) {
        updateFollowButtonsInDom(uid);
      }
    } else {
      userProfilesCache.set(uid, null);
    }
  } catch (err) {
    console.warn("Gagal membaca profil penulis:", uid, err);
  }
}

function createPostCardElement(post, options = {}) {
  const postId = post.id;
  const card = document.createElement("article");
  card.className = "post-card";
  card.dataset.postId = postId;

  const authorUsername = safeText(post.username || "Pengguna");
  const authorInitial = authorUsername.charAt(0).toUpperCase();
  const formattedDate = formatDate(post.created_at);

  const header = document.createElement("div");
  header.className = "post-header";

  const authorBox = document.createElement("div");
  authorBox.className = "post-author-box";

  const avatarEl = document.createElement("div");
  avatarEl.className = "avatar-mini post-author-avatar post-author-name-clickable";
  avatarEl.dataset.authorUid = post.user_id || "";
  avatarEl.title = `Lihat profil ${authorUsername}`;
  avatarEl.addEventListener("click", () => showUserProfilePreview(authorUsername));

  const cachedAuthor = (currentUser && post.user_id === currentUser.id)
    ? currentProfile
    : userProfilesCache.get(post.user_id);

  if (cachedAuthor && isSafeMediaUrl(cachedAuthor.photo_url)) {
    renderAvatarElement(avatarEl, cachedAuthor.photo_url, authorInitial, authorUsername);
  } else {
    avatarEl.textContent = authorInitial;
    if (post.user_id && !userProfilesCache.has(post.user_id)) {
      fetchAndCacheUserProfile(post.user_id);
    }
  }

  const nameTimeBox = document.createElement("div");
  const nameEl = document.createElement("div");
  nameEl.className = "post-author-name post-author-name-clickable";
  nameEl.title = `Lihat profil ${authorUsername}`;
  nameEl.textContent = authorUsername;
  nameEl.addEventListener("click", () => showUserProfilePreview(authorUsername));

  const dateEl = document.createElement("div");
  dateEl.className = "post-date";
  dateEl.textContent = formattedDate;

  nameTimeBox.append(nameEl, dateEl);
  authorBox.append(avatarEl, nameTimeBox);
  header.append(authorBox);

  if (currentUser && post.user_id && post.user_id !== currentUser.id) {
    const followBtn = document.createElement("button");
    followBtn.className = "btn-follow-pill";
    followBtn.type = "button";
    followBtn.dataset.targetUid = post.user_id;
    applyFollowButtonUI(followBtn, post.user_id);
    followBtn.addEventListener("click", () => toggleFollowUser(post.user_id, authorUsername));
    header.append(followBtn);
  }

  card.append(header);

  if (isSafeMediaUrl(post.media_url)) {
    const mediaUrlTrimmed = post.media_url.trim();
    const isHttpMedia = mediaUrlTrimmed.startsWith("http://") || mediaUrlTrimmed.startsWith("https://");

    if (post.media_type === "video" && isHttpMedia) {
      const mediaContainer = document.createElement("div");
      mediaContainer.className = "post-media-container";
      const video = document.createElement("video");
      video.className = "post-media";
      video.src = mediaUrlTrimmed;
      video.controls = true;
      video.preload = "metadata";
      video.playsInline = true;
      mediaContainer.append(video);
      card.append(mediaContainer);
    } else if (post.media_type === "image") {
      const mediaContainer = document.createElement("div");
      mediaContainer.className = "post-media-container";
      const img = document.createElement("img");
      img.className = "post-media";
      img.src = mediaUrlTrimmed;
      img.alt = "Foto postingan";
      img.loading = "lazy";
      mediaContainer.append(img);
      card.append(mediaContainer);
    }
  }

  if (post.caption) {
    const captionBox = document.createElement("div");
    captionBox.className = "post-caption-box";
    captionBox.innerHTML = parseMentionsToHtml(post.caption);
    card.append(captionBox);
  }

  const actionsRow = document.createElement("div");
  actionsRow.className = "post-actions-row";

  const leftActions = document.createElement("div");
  leftActions.className = "post-actions-left";

  const likeCache = postLikesCache.get(postId);
  const isLiked = likeCache ? !!likeCache.userLiked : false;
  const likesCount = likeCache ? (likeCache.count || 0) : 0;

  const likeBtn = document.createElement("button");
  likeBtn.className = `post-action-btn btn-like-post ${isLiked ? "is-active-like" : ""}`;
  likeBtn.type = "button";
  likeBtn.dataset.postId = postId;
  likeBtn.setAttribute("aria-label", isLiked ? "Batal menyukai" : "Sukai postingan");
  likeBtn.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="${isLiked ? "#ef4444" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
    </svg>
    <span class="post-like-count">${likesCount}</span>
  `;
  likeBtn.addEventListener("click", () => togglePostLike(postId));
  leftActions.append(likeBtn);

  const commentCache = postCommentsCache.get(postId);
  const commentsCount = commentCache ? (commentCache.count || 0) : 0;

  const commentBtn = document.createElement("button");
  commentBtn.className = "post-action-btn btn-comment-post";
  commentBtn.type = "button";
  commentBtn.dataset.postId = postId;
  commentBtn.setAttribute("aria-label", "Lihat dan tulis komentar");
  commentBtn.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
    </svg>
    <span class="post-comment-count">${commentsCount}</span>
  `;
  commentBtn.addEventListener("click", () => openCommentModal(postId));
  leftActions.append(commentBtn);

  actionsRow.append(leftActions);

  const rightActions = document.createElement("div");
  rightActions.className = "post-actions-right";

  if (options?.showUnhideBtn) {
    const unhideBtn = document.createElement("button");
    unhideBtn.className = "btn-unhide-post";
    unhideBtn.type = "button";
    unhideBtn.title = "Kembalikan postingan ke feed";
    unhideBtn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
        <circle cx="12" cy="12" r="3"></circle>
      </svg>
      <span>Tampilkan di Feed</span>
    `;
    unhideBtn.addEventListener("click", () => unhidePostFromFeed(postId));
    rightActions.append(unhideBtn);
  } else {
    const isBookmarked = userBookmarksSet.has(postId);
    const bookmarkBtn = document.createElement("button");
    bookmarkBtn.className = `post-action-btn btn-bookmark-post ${isBookmarked ? "is-active-bookmark" : ""}`;
    bookmarkBtn.type = "button";
    bookmarkBtn.dataset.postId = postId;
    bookmarkBtn.title = isBookmarked ? "Batalkan Simpan" : "Simpan Postingan";
    bookmarkBtn.setAttribute("aria-label", bookmarkBtn.title);
    bookmarkBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="${isBookmarked ? "#f59e0b" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
      </svg>
    `;
    bookmarkBtn.addEventListener("click", () => togglePostBookmark(postId));
    rightActions.append(bookmarkBtn);

    const hideBtn = document.createElement("button");
    hideBtn.className = "post-action-icon-btn btn-hide-post";
    hideBtn.type = "button";
    hideBtn.title = "Sembunyikan dari feed saya";
    hideBtn.setAttribute("aria-label", "Sembunyikan postingan dari feed");
    hideBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
        <line x1="1" y1="1" x2="23" y2="23"></line>
      </svg>
    `;
    hideBtn.addEventListener("click", () => hidePostFromFeed(postId));
    rightActions.append(hideBtn);
  }

  if (currentUser && post.user_id === currentUser.id) {
    const deleteBtn = document.createElement("button");
    deleteBtn.className = "btn-delete-post";
    deleteBtn.type = "button";
    deleteBtn.title = "Hapus Postingan Permanen";
    deleteBtn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="3 6 5 6 21 6"></polyline>
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
      </svg>
      <span>Hapus</span>
    `;
    deleteBtn.addEventListener("click", () => {
      postToDeleteId = postId;
      openModal("deletePostModal");
    });
    rightActions.append(deleteBtn);
  }

  actionsRow.append(rightActions);
  card.append(actionsRow);

  return card;
}

function renderFilteredFeed() {
  const feed = $("feed");
  const emptyFeed = $("emptyFeed");
  const emptySearchFeed = $("emptySearchFeed");
  const emptySearchText = $("emptySearchText");
  const statusRow = $("feedFilterStatusRow");
  const resultCountText = $("feedResultCountText");
  const clearBtn = $("clearSearchBtn");

  if (!feed) return;

  if (rawFeedPosts.length === 0) {
    if (emptyFeed) emptyFeed.hidden = false;
    if (emptySearchFeed) emptySearchFeed.hidden = true;
    if (statusRow) statusRow.hidden = true;
    feed.replaceChildren();
    return;
  }

  if (emptyFeed) emptyFeed.hidden = true;

  let filtered = rawFeedPosts.filter(post => !userHiddenPostsSet.has(post.id));

  if (feedScopeFilter === "following") {
    filtered = filtered.filter(post => post.user_id === currentUser?.id || userFollowingSet.has(post.user_id));
  } else if (feedScopeFilter === "mutual") {
    filtered = filtered.filter(post => userFollowingSet.has(post.user_id) && userFollowersSet.has(post.user_id));
  }

  const keyword = (feedSearchKeyword || "").trim().toLowerCase();
  if (keyword.length > 0) {
    filtered = filtered.filter(post => {
      const username = safeText(post.username).toLowerCase();
      const caption = safeText(post.caption).toLowerCase();
      return username.includes(keyword) || caption.includes(keyword);
    });
  }

  if (clearBtn) clearBtn.hidden = keyword.length === 0;

  filtered.sort((a, b) => {
    switch (feedSortCriteria) {
      case "oldest":
        return getPostTimestamp(a) - getPostTimestamp(b);
      case "az": {
        const cmp = safeText(a.username).localeCompare(safeText(b.username), "id", { sensitivity: "base" });
        return cmp !== 0 ? cmp : getPostTimestamp(b) - getPostTimestamp(a);
      }
      case "za": {
        const cmp = safeText(b.username).localeCompare(safeText(a.username), "id", { sensitivity: "base" });
        return cmp !== 0 ? cmp : getPostTimestamp(b) - getPostTimestamp(a);
      }
      case "likes": {
        const diff = getPostLikesCount(b) - getPostLikesCount(a);
        return diff !== 0 ? diff : getPostTimestamp(b) - getPostTimestamp(a);
      }
      case "comments": {
        const diff = getPostCommentsCount(b) - getPostCommentsCount(a);
        return diff !== 0 ? diff : getPostTimestamp(b) - getPostTimestamp(a);
      }
      case "newest":
      default:
        return getPostTimestamp(b) - getPostTimestamp(a);
    }
  });

  const hasActiveFilter = keyword.length > 0 || feedSortCriteria !== "newest" || feedScopeFilter !== "all";
  if (statusRow) statusRow.hidden = !hasActiveFilter;
  if (resultCountText) resultCountText.textContent = `Ditemukan ${filtered.length} postingan`;

  if (filtered.length === 0) {
    if (emptySearchFeed) emptySearchFeed.hidden = false;
    if (emptySearchText) {
      if (keyword) {
        emptySearchText.textContent = `Tidak ada postingan yang cocok dengan kata kunci "${safeText(feedSearchKeyword)}".`;
      } else if (feedScopeFilter === "following") {
        emptySearchText.textContent = "Belum ada postingan dari akun yang Anda ikuti. Coba ikuti pengguna lain di feed atau lewat Cari & Mutualan.";
      } else if (feedScopeFilter === "mutual") {
        emptySearchText.textContent = "Belum ada postingan dari akun mutualan Anda. Saling ikuti dengan pengguna lain untuk melihat momen mereka di sini.";
      } else {
        emptySearchText.textContent = "Tidak ada postingan yang sesuai dengan filter yang Anda pilih.";
      }
    }
    feed.replaceChildren();
    return;
  }

  if (emptySearchFeed) emptySearchFeed.hidden = true;
  feed.replaceChildren();
  filtered.forEach(post => feed.append(createPostCardElement(post)));
}

async function loadFeedAndInteractions() {
  if (!hasSupabaseConfig() || !currentUser) return;

  const data = await loadFeedAndInteractionsData(currentUser.id);
  if (!data) return;

  rawFeedPosts = data.posts;

  postLikesCache.clear();
  data.likes.forEach(row => {
    const cur = postLikesCache.get(row.post_id) || { count: 0, userLiked: false };
    cur.count += 1;
    if (row.user_id === currentUser.id) cur.userLiked = true;
    postLikesCache.set(row.post_id, cur);
  });

  postCommentsCache.clear();
  data.comments.forEach(row => {
    const cur = postCommentsCache.get(row.post_id) || { count: 0 };
    cur.count += 1;
    postCommentsCache.set(row.post_id, cur);
  });

  userBookmarksSet = new Set(data.bookmarks.map(r => r.post_id));
  userHiddenPostsSet = new Set(data.hiddenPosts.map(r => r.post_id));

  userFollowingSet = new Set();
  userFollowersSet = new Set();
  data.follows.forEach(row => {
    if (row.follower_id === currentUser.id) userFollowingSet.add(row.following_id);
    if (row.following_id === currentUser.id) userFollowersSet.add(row.follower_id);
  });

  updateMyPostsCountBadge();
  updateProfileBadges();
  updateProfileSocialCounters();
  renderFilteredFeed();

  if (activeProfileTab !== "my" || shouldShowMyPostsInProfilePanel()) {
    renderProfileTabContent();
  }
}

async function refreshPostLikes(postId) {
  const rows = await fetchPostLikes(postId);
  if (!rows) return;
  const count = rows.length;
  const isLiked = currentUser ? rows.some(r => r.user_id === currentUser.id) : false;
  postLikesCache.set(postId, { count, userLiked: isLiked });

  document.querySelectorAll(`.btn-like-post[data-post-id="${postId}"]`).forEach(btn => {
    btn.classList.toggle("is-active-like", isLiked);
    btn.setAttribute("aria-label", isLiked ? "Batal menyukai" : "Sukai postingan");
    const countEl = btn.querySelector(".post-like-count");
    if (countEl) countEl.textContent = count;
    const svg = btn.querySelector("svg");
    if (svg) svg.setAttribute("fill", isLiked ? "#ef4444" : "none");
  });
}

async function refreshPostCommentsCount(postId) {
  const total = await fetchPostCommentsCount(postId);
  if (total === null) return;
  postCommentsCache.set(postId, { count: total });

  document.querySelectorAll(`.btn-comment-post[data-post-id="${postId}"]`).forEach(btn => {
    const countEl = btn.querySelector(".post-comment-count");
    if (countEl) countEl.textContent = total;
  });
}

async function refreshFollowSets() {
  if (!currentUser) return;
  const rows = await fetchFollowSets(currentUser.id).catch(() => null);
  if (!rows) return;

  userFollowingSet = new Set();
  userFollowersSet = new Set();
  rows.forEach(row => {
    if (row.follower_id === currentUser.id) userFollowingSet.add(row.following_id);
    if (row.following_id === currentUser.id) userFollowersSet.add(row.follower_id);
  });

  updateProfileSocialCounters();
  document.querySelectorAll(".btn-follow-pill[data-target-uid]").forEach(btn => {
    applyFollowButtonUI(btn, btn.dataset.targetUid);
  });
  if (feedScopeFilter !== "all") {
    renderFilteredFeed();
  }
}

// Pencarian, Scope & Pengurutan Feed
$("feedSearchInput")?.addEventListener("input", event => {
  feedSearchKeyword = event.target.value;
  renderFilteredFeed();
});

$("clearSearchBtn")?.addEventListener("click", () => {
  const input = $("feedSearchInput");
  if (input) input.value = "";
  feedSearchKeyword = "";
  const clearBtn = $("clearSearchBtn");
  if (clearBtn) clearBtn.hidden = true;
  renderFilteredFeed();
  input?.focus();
});

$("feedSortSelect")?.addEventListener("change", event => {
  feedSortCriteria = event.target.value;
  renderFilteredFeed();
});

document.querySelectorAll(".feed-scope-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const scope = btn.dataset.feedScope || "all";
    feedScopeFilter = scope;
    document.querySelectorAll(".feed-scope-btn").forEach(b => {
      const active = b.dataset.feedScope === scope;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    renderFilteredFeed();
  });
});

const handleResetFeedFilter = () => {
  const input = $("feedSearchInput");
  const select = $("feedSortSelect");
  if (input) input.value = "";
  if (select) select.value = "newest";
  feedSearchKeyword = "";
  feedSortCriteria = "newest";
  feedScopeFilter = "all";
  document.querySelectorAll(".feed-scope-btn").forEach(btn => {
    const isAll = btn.dataset.feedScope === "all";
    btn.classList.toggle("is-active", isAll);
    btn.setAttribute("aria-selected", isAll ? "true" : "false");
  });
  const clearBtn = $("clearSearchBtn");
  if (clearBtn) clearBtn.hidden = true;
  renderFilteredFeed();
};

$("resetFeedFilterBtn")?.addEventListener("click", handleResetFeedFilter);
$("emptyResetFilterBtn")?.addEventListener("click", handleResetFeedFilter);

/* ==========================================================================
   7. MODAL WORKFLOW: LOGOUT, HAPUS POSTINGAN, & HAPUS AKUN
   ========================================================================== */
$("logoutButton")?.addEventListener("click", () => openModal("logoutModal"));
$("cancelLogoutBtn")?.addEventListener("click", () => closeModal("logoutModal"));

$("confirmLogoutBtn")?.addEventListener("click", async () => {
  closeModal("logoutModal");
  try {
    await signOutUser();
    resetAppToLoggedOut();
    showToast("Anda telah keluar dari akun.", "info");
  } catch (error) {
    console.error("Logout error:", error);
    showToast("Gagal keluar: " + error.message, "error");
  }
});

$("cancelDeletePostBtn")?.addEventListener("click", () => {
  postToDeleteId = null;
  closeModal("deletePostModal");
});

$("confirmDeletePostBtn")?.addEventListener("click", async () => {
  if (!postToDeleteId || !currentUser) return;

  const btn = $("confirmDeletePostBtn");
  const spinner = btn?.querySelector(".spinner");
  if (btn) btn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    const targetPost = rawFeedPosts.find(p => p.id === postToDeleteId);
    await deletePostRecord(postToDeleteId, currentUser.id);

    if (targetPost?.media_path) {
      await deleteStoragePaths([targetPost.media_path]);
    }

    rawFeedPosts = rawFeedPosts.filter(p => p.id !== postToDeleteId);
    updateMyPostsCountBadge();
    renderFilteredFeed();
    if (activeProfileTab !== "my" || shouldShowMyPostsInProfilePanel()) renderProfileTabContent();

    closeModal("deletePostModal");
    postToDeleteId = null;
    showToast("Postingan berhasil dihapus.", "success");
  } catch (error) {
    console.error("Delete post error:", error);
    showToast("Gagal menghapus postingan: " + error.message, "error");
  } finally {
    if (btn) btn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

$("deleteAccountButton")?.addEventListener("click", () => {
  closeModal("logoutModal");
  const pwdInput = $("deleteAccountPassword");
  if (pwdInput) pwdInput.value = "";
  setTimeout(() => openModal("deleteAccountModal"), 180);
});

$("cancelDeleteAccountBtn")?.addEventListener("click", () => closeModal("deleteAccountModal"));

$("confirmDeleteAccountBtn")?.addEventListener("click", async () => {
  if (!currentUser || isDeletingAccount) return;

  const pwdInput = $("deleteAccountPassword");
  const password = pwdInput ? pwdInput.value : "";
  const confirmBtn = $("confirmDeleteAccountBtn");
  const spinner = confirmBtn?.querySelector(".spinner");

  if (!password) {
    showToast("Silakan masukkan kata sandi akun Anda untuk konfirmasi.", "warning");
    pwdInput?.focus();
    return;
  }

  isDeletingAccount = true;
  if (confirmBtn) confirmBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    await deleteUserAccountWithCleanup({
      userId: currentUser.id,
      email: currentUser.email,
      password,
      profilePhotoPath: currentProfile?.photo_path || ""
    });

    resetAppToLoggedOut();
    closeModal("deleteAccountModal");
    showToast("Akun Anda berhasil dihapus secara permanen.", "success");
  } catch (error) {
    console.error("Delete account error:", error);
    if (error.code === "INVALID_PASSWORD") {
      showToast(error.message, "error");
    } else {
      showToast("Gagal menyelesaikan penghapusan akun: " + error.message, "error");
    }
  } finally {
    isDeletingAccount = false;
    if (confirmBtn) confirmBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

/* ==========================================================================
   8. FITUR LIKE & KOMENTAR REAL-TIME
   ========================================================================== */
async function togglePostLike(postId) {
  if (!currentUser || !currentProfile) {
    showToast("Silakan masuk terlebih dahulu untuk menyukai postingan.", "warning");
    return;
  }

  if (likingPostsSet.has(postId)) return;
  likingPostsSet.add(postId);

  const cur = postLikesCache.get(postId) || { count: 0, userLiked: false };
  const wasLiked = cur.userLiked;

  try {
    if (wasLiked) {
      await unlikePost(postId, currentUser.id);
    } else {
      await likePost(postId, currentUser.id);

      const post = rawFeedPosts.find(p => p.id === postId);
      if (post && post.user_id && post.user_id !== currentUser.id) {
        createNotification({
          recipientId: post.user_id,
          senderId: currentUser.id,
          senderUsername: currentProfile.username,
          type: "like",
          postId,
          commentId: null,
          message: `${currentProfile.username} menyukai postingan Anda.`
        });
      }
    }

    await refreshPostLikes(postId);
  } catch (error) {
    console.error("Like toggle error:", error);
    showToast("Gagal memperbarui Like: " + error.message, "error");
  } finally {
    likingPostsSet.delete(postId);
  }
}

function closeAllMentionDropdowns() {
  mentionControllers.forEach(ctrl => ctrl.close());
}

function clearActiveReplyTarget() {
  activeReplyTarget = null;
  const banner = $("commentReplyBanner");
  const label = $("commentReplyLabel");
  const input = $("commentInput");
  if (banner) banner.hidden = true;
  if (label) label.textContent = "";
  if (input) input.placeholder = "Tulis komentar atau balasan... Ketik @ untuk mention";
}

function startReplyToComment({ rootParentId, targetComment }) {
  if (!targetComment || !rootParentId) return;
  const targetUsername = safeText(targetComment.username || "Pengguna");
  activeReplyTarget = {
    parentCommentId: rootParentId,
    targetCommentId: targetComment.id,
    targetUserId: targetComment.user_id,
    targetUsername
  };

  const banner = $("commentReplyBanner");
  const label = $("commentReplyLabel");
  const input = $("commentInput");
  if (label) label.textContent = `Membalas @${targetUsername}`;
  if (banner) banner.hidden = false;

  if (input) {
    input.placeholder = `Tulis balasan untuk @${targetUsername}...`;
    if (targetComment.parent_comment_id && targetComment.user_id !== currentUser?.id) {
      const mentionPrefix = `@${targetUsername} `;
      const curVal = input.value;
      if (!curVal.toLowerCase().startsWith(`@${targetUsername.toLowerCase()}`)) {
        input.value = curVal.trim() ? `${mentionPrefix}${curVal}` : mentionPrefix;
        const counter = $("commentCharCounter");
        if (counter) counter.textContent = `${input.value.length}/500`;
      }
    }
    input.focus();
    const endPos = input.value.length;
    input.setSelectionRange(endPos, endPos);
  }
}

$("cancelReplyBtn")?.addEventListener("click", () => {
  clearActiveReplyTarget();
  $("commentInput")?.focus();
});

function openCommentModal(postId) {
  const post = rawFeedPosts.find(p => p.id === postId);
  if (!post) return;

  activeCommentPost = post;
  clearActiveReplyTarget();
  closeAllMentionDropdowns();

  const authorUsername = safeText(post.username || "Pengguna");
  const authorInitial = authorUsername.charAt(0).toUpperCase();
  const cachedAuthor = (currentUser && post.user_id === currentUser.id)
    ? currentProfile
    : userProfilesCache.get(post.user_id);

  renderAvatarElement($("commentPostAuthorAvatar"), cachedAuthor?.photo_url, authorInitial, authorUsername);
  $("commentPostAuthorName").textContent = authorUsername;
  $("commentPostSnippet").textContent = post.caption ? safeText(post.caption) : (post.media_url ? "[Media foto/video]" : "Postingan");

  const myInitial = (currentProfile?.username || "U").charAt(0).toUpperCase();
  renderAvatarElement($("commentUserAvatar"), currentProfile?.photo_url, myInitial, currentProfile?.username);

  const commentInput = $("commentInput");
  if (commentInput) commentInput.value = "";
  const counter = $("commentCharCounter");
  if (counter) counter.textContent = "0/500";

  openModal("commentModal");
  loadActivePostComments(postId);
  setTimeout(() => commentInput?.focus(), 100);
}

function createCommentItemElement(c, postId, { isReply = false, rootParentId }) {
  const item = document.createElement("div");
  item.className = isReply ? "comment-item is-reply" : "comment-item";
  item.dataset.commentId = c.id;

  const cUsername = safeText(c.username || "Pengguna");
  const cInitial = cUsername.charAt(0).toUpperCase();
  const cDate = formatDate(c.created_at);

  const avatarEl = document.createElement("div");
  avatarEl.className = "avatar-mini comment-item-avatar post-author-name-clickable";
  avatarEl.title = `Lihat profil ${cUsername}`;
  avatarEl.addEventListener("click", () => showUserProfilePreview(cUsername));
  renderAvatarElement(avatarEl, c.photo_url, cInitial, cUsername);

  const contentBox = document.createElement("div");
  contentBox.className = "comment-item-content";

  const headerBox = document.createElement("div");
  headerBox.className = "comment-item-header";

  const authorWrap = document.createElement("div");
  authorWrap.className = "comment-author-wrap";

  const authorNameEl = document.createElement("span");
  authorNameEl.className = "comment-author";
  authorNameEl.textContent = cUsername;
  authorNameEl.title = `Lihat profil ${cUsername}`;
  authorNameEl.addEventListener("click", () => showUserProfilePreview(cUsername));

  const timeEl = document.createElement("span");
  timeEl.className = "comment-time";
  timeEl.textContent = cDate;

  authorWrap.append(authorNameEl, timeEl);
  headerBox.append(authorWrap);

  if (currentUser && c.user_id === currentUser.id) {
    const deleteBtn = document.createElement("button");
    deleteBtn.className = "btn-delete-comment";
    deleteBtn.type = "button";
    deleteBtn.title = "Hapus Komentar Saya";
    deleteBtn.innerHTML = `
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="3 6 5 6 21 6"></polyline>
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
      </svg>
    `;
    deleteBtn.addEventListener("click", () => handleDeleteComment(postId, c.id));
    headerBox.append(deleteBtn);
  }

  const textBox = document.createElement("p");
  textBox.className = "comment-text";
  textBox.innerHTML = parseMentionsToHtml(c.text);

  const actionsRow = document.createElement("div");
  actionsRow.className = "comment-item-actions";

  const replyBtn = document.createElement("button");
  replyBtn.className = "btn-reply-comment";
  replyBtn.type = "button";
  replyBtn.textContent = "Balas";
  replyBtn.addEventListener("click", () => startReplyToComment({ rootParentId, targetComment: c }));
  actionsRow.append(replyBtn);

  contentBox.append(headerBox, textBox, actionsRow);
  item.append(avatarEl, contentBox);
  return item;
}

function resolveRootCommentId(comment, commentById) {
  let cursor = comment;
  const visited = new Set();
  while (cursor?.parent_comment_id && commentById.has(cursor.parent_comment_id) && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    cursor = commentById.get(cursor.parent_comment_id);
  }
  return cursor?.id || comment.id;
}

async function loadActivePostComments(postId, options = {}) {
  if (!postId) return;
  const commentsList = $("commentModalList");
  const emptyState = $("commentEmptyState");
  if (!commentsList) return;

  const { data: comments, error } = await fetchPostComments(postId);
  if (error) {
    console.error("Load comments error:", error);
    return;
  }

  activePostCommentsCache = comments || [];
  activePostCommentsCache.forEach(c => {
    if (c.user_id && c.username && !userProfilesCache.has(c.user_id)) {
      userProfilesCache.set(c.user_id, {
        id: c.user_id,
        username: c.username,
        photo_url: c.photo_url || ""
      });
    }
  });

  if (activePostCommentsCache.length === 0) {
    commentsList.replaceChildren();
    if (emptyState) emptyState.hidden = false;
    return;
  }

  if (emptyState) emptyState.hidden = true;
  commentsList.replaceChildren();

  const commentById = new Map(activePostCommentsCache.map(c => [c.id, c]));
  const topLevel = [];
  const repliesByParent = new Map();

  activePostCommentsCache.forEach(c => {
    if (c.parent_comment_id && commentById.has(c.parent_comment_id)) {
      const rootId = resolveRootCommentId(c, commentById);
      if (!repliesByParent.has(rootId)) repliesByParent.set(rootId, []);
      repliesByParent.get(rootId).push(c);
    } else {
      topLevel.push(c);
    }
  });

  topLevel.forEach(parent => {
    const threadEl = document.createElement("div");
    threadEl.className = "comment-thread";
    threadEl.dataset.threadId = parent.id;

    threadEl.append(createCommentItemElement(parent, postId, { isReply: false, rootParentId: parent.id }));

    const replies = repliesByParent.get(parent.id) || [];
    if (replies.length > 0) {
      const repliesWrap = document.createElement("div");
      repliesWrap.className = "comment-replies-list";
      replies.forEach(reply => {
        repliesWrap.append(createCommentItemElement(reply, postId, { isReply: true, rootParentId: parent.id }));
      });
      threadEl.append(repliesWrap);
    }

    commentsList.append(threadEl);
  });

  const modalBody = commentsList.closest(".comment-modal-body");
  if (options.focusCommentId) {
    const targetEl = commentsList.querySelector(`[data-comment-id="${options.focusCommentId}"]`);
    if (targetEl) {
      targetEl.classList.add("is-highlight");
      targetEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
      setTimeout(() => targetEl.classList.remove("is-highlight"), 1500);
      return;
    }
  }
  if (modalBody && !options.preserveScroll) {
    modalBody.scrollTop = modalBody.scrollHeight;
  }
}

$("commentInput")?.addEventListener("input", event => {
  const counter = $("commentCharCounter");
  if (counter) counter.textContent = `${event.target.value.length}/500`;
});

$("commentForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentUser || !currentProfile || !activeCommentPost) return;

  const input = $("commentInput");
  const text = input ? input.value.trim() : "";
  const submitBtn = $("commentSubmitBtn");
  const spinner = submitBtn?.querySelector(".spinner");

  if (!text) {
    showToast("Komentar tidak boleh kosong.", "warning");
    return;
  }
  if (text.length > 500) {
    showToast("Komentar maksimal 500 karakter.", "warning");
    return;
  }

  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  const postId = activeCommentPost.id;
  const postAuthorUid = activeCommentPost.user_id;
  const replySnapshot = activeReplyTarget ? { ...activeReplyTarget } : null;

  try {
    const insertedComment = await createPostComment({
      postId,
      userId: currentUser.id,
      username: currentProfile.username,
      photoUrl: currentProfile.photo_url || "",
      text,
      parentCommentId: replySnapshot?.parentCommentId || null
    });

    input.value = "";
    const counter = $("commentCharCounter");
    if (counter) counter.textContent = "0/500";
    clearActiveReplyTarget();
    closeAllMentionDropdowns();

    await Promise.all([
      loadActivePostComments(postId, { focusCommentId: insertedComment?.id }),
      refreshPostCommentsCount(postId)
    ]);

    const snippet = text.length > 50 ? text.slice(0, 47) + "..." : text;
    if (replySnapshot?.targetUserId && replySnapshot.targetUserId !== currentUser.id) {
      createNotification({
        recipientId: replySnapshot.targetUserId,
        senderId: currentUser.id,
        senderUsername: currentProfile.username,
        type: "comment",
        postId,
        commentId: insertedComment?.id || null,
        message: `${currentProfile.username} membalas komentar Anda: "${snippet}"`
      });
    }

    if (postAuthorUid && postAuthorUid !== currentUser.id && postAuthorUid !== replySnapshot?.targetUserId) {
      createNotification({
        recipientId: postAuthorUid,
        senderId: currentUser.id,
        senderUsername: currentProfile.username,
        type: "comment",
        postId,
        commentId: insertedComment?.id || null,
        message: `${currentProfile.username} mengomentari postingan Anda: "${snippet}"`
      });
    }

    sendMentionNotifications({
      text,
      postId,
      commentId: insertedComment?.id || null,
      currentUser,
      currentProfile,
      onProfileCached: p => userProfilesCache.set(p.id, p)
    }).catch(err => console.warn("Mention notifications notice:", err));

    showToast(replySnapshot ? "Balasan komentar berhasil dikirim." : "Komentar berhasil dikirim.", "success");
  } catch (error) {
    console.error("Save comment error:", error);
    showToast("Gagal mengirim komentar: " + error.message, "error");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

async function handleDeleteComment(postId, commentId) {
  if (!currentUser) return;
  try {
    await deletePostComment(commentId, currentUser.id);
    if (activeReplyTarget && (activeReplyTarget.targetCommentId === commentId || activeReplyTarget.parentCommentId === commentId)) {
      clearActiveReplyTarget();
    }
    await Promise.all([
      loadActivePostComments(postId, { preserveScroll: true }),
      refreshPostCommentsCount(postId)
    ]);
    showToast("Komentar berhasil dihapus.", "success");
  } catch (err) {
    console.error("Delete comment error:", err);
    showToast("Gagal menghapus komentar: " + err.message, "error");
  }
}

/* ==========================================================================
   9. MENTION @USERNAME, AUTOCOMPLETE & PREVIEW PROFIL PENGGUNA
   ========================================================================== */
function getLocalMentionCandidates(query) {
  const lower = (query || "").toLowerCase();
  const byKey = new Map();

  const register = profile => {
    if (!profile?.username || profile.is_banned) return;
    if (currentUser && profile.id === currentUser.id) return;
    const key = profile.username.toLowerCase();
    if (lower && !key.includes(lower)) return;
    if (!byKey.has(key)) byKey.set(key, profile);
  };

  activePostCommentsCache.forEach(c => {
    if (c.user_id && c.username) {
      register(userProfilesCache.get(c.user_id) || {
        id: c.user_id,
        username: c.username,
        photo_url: c.photo_url || ""
      });
    }
  });

  if (activeCommentPost?.user_id && activeCommentPost?.username) {
    register(userProfilesCache.get(activeCommentPost.user_id) || {
      id: activeCommentPost.user_id,
      username: activeCommentPost.username,
      photo_url: ""
    });
  }

  userProfilesCache.forEach(p => register(p));

  const list = Array.from(byKey.values());
  list.sort((a, b) => {
    const aStarts = lower && a.username.toLowerCase().startsWith(lower) ? 0 : 1;
    const bStarts = lower && b.username.toLowerCase().startsWith(lower) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    const aRel = getFollowRelation(a.id);
    const bRel = getFollowRelation(b.id);
    const aScore = aRel.isMutual ? 0 : (aRel.isFollowing ? 1 : 2);
    const bScore = bRel.isMutual ? 0 : (bRel.isFollowing ? 1 : 2);
    if (aScore !== bScore) return aScore - bScore;
    return a.username.localeCompare(b.username);
  });

  return list.slice(0, 8);
}

function attachMentionAutocomplete(textarea, dropdown) {
  if (!textarea || !dropdown) return null;

  let activeMention = null;
  let suggestions = [];
  let activeIndex = 0;
  let debounceTimer = null;
  let fetchSeq = 0;

  const close = () => {
    clearTimeout(debounceTimer);
    activeMention = null;
    suggestions = [];
    activeIndex = 0;
    dropdown.hidden = true;
    dropdown.replaceChildren();
  };

  const insertSelectedUser = user => {
    if (!activeMention || !user?.username) return;
    userProfilesCache.set(user.id, user);
    const val = textarea.value;
    const insertion = `@${user.username} `;
    const nextVal = val.slice(0, activeMention.startIndex) + insertion + val.slice(activeMention.endIndex);
    const nextCaret = activeMention.startIndex + insertion.length;

    textarea.value = nextVal;
    close();
    textarea.focus();
    textarea.setSelectionRange(nextCaret, nextCaret);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  };

  const renderDropdown = (loading = false) => {
    if (!activeMention) return;
    dropdown.replaceChildren();

    if (suggestions.length === 0) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "mention-autocomplete-empty";
      emptyEl.textContent = loading
        ? "Mencari pengguna..."
        : (activeMention.query ? `Tidak ada pengguna "@${activeMention.query}"` : "Belum ada saran pengguna.");
      dropdown.append(emptyEl);
      dropdown.hidden = false;
      return;
    }

    if (activeIndex >= suggestions.length) activeIndex = 0;

    suggestions.forEach((user, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = idx === activeIndex ? "mention-option-btn is-active" : "mention-option-btn";
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", idx === activeIndex ? "true" : "false");

      const avatar = document.createElement("div");
      avatar.className = "avatar-mini mention-option-avatar";
      const uname = safeText(user.username || "Pengguna");
      renderAvatarElement(avatar, user.photo_url, uname.charAt(0).toUpperCase(), uname);

      const meta = document.createElement("div");
      meta.className = "mention-option-meta";

      const unameEl = document.createElement("span");
      unameEl.className = "mention-option-username";
      unameEl.textContent = `@${uname}`;

      const subEl = document.createElement("span");
      subEl.className = "mention-option-sub";
      subEl.textContent = user.bio ? user.bio : "Pengguna InstaLite";

      meta.append(unameEl, subEl);
      btn.append(avatar, meta);

      const rel = getFollowRelation(user.id);
      if (rel.isMutual || rel.isFollowing) {
        const tag = document.createElement("span");
        tag.className = "mention-option-tag";
        tag.textContent = rel.isMutual ? "Mutual" : "Mengikuti";
        btn.append(tag);
      }

      btn.addEventListener("mousedown", ev => ev.preventDefault());
      btn.addEventListener("click", ev => {
        ev.preventDefault();
        ev.stopPropagation();
        insertSelectedUser(user);
      });

      dropdown.append(btn);
    });

    dropdown.hidden = false;
  };

  const evaluateMentionAtCaret = () => {
    if (!currentUser || !hasSupabaseConfig()) {
      close();
      return;
    }

    const caret = textarea.selectionStart ?? textarea.value.length;
    const before = textarea.value.slice(0, caret);
    const match = before.match(/(?:^|[\s(\["'])@([a-zA-Z0-9_.]*)$/);
    if (!match) {
      close();
      return;
    }

    const query = match[1] || "";
    const startIndex = caret - query.length - 1;
    activeMention = { startIndex, endIndex: caret, query };
    activeIndex = 0;

    suggestions = getLocalMentionCandidates(query);
    renderDropdown(suggestions.length === 0);

    const seq = ++fetchSeq;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      try {
        const remote = await searchProfilesForMention(currentUser.id, query, 8);
        if (seq !== fetchSeq || !activeMention) return;

        remote.forEach(p => {
          if (p?.id) userProfilesCache.set(p.id, p);
        });

        const mergedMap = new Map();
        suggestions.forEach(u => mergedMap.set(u.username.toLowerCase(), u));
        remote.forEach(u => {
          if (u?.username && !u.is_banned) {
            mergedMap.set(u.username.toLowerCase(), u);
          }
        });

        const lower = query.toLowerCase();
        const merged = Array.from(mergedMap.values()).filter(u =>
          !lower || u.username.toLowerCase().includes(lower)
        );
        merged.sort((a, b) => {
          const aStarts = lower && a.username.toLowerCase().startsWith(lower) ? 0 : 1;
          const bStarts = lower && b.username.toLowerCase().startsWith(lower) ? 0 : 1;
          if (aStarts !== bStarts) return aStarts - bStarts;
          return a.username.localeCompare(b.username);
        });

        suggestions = merged.slice(0, 8);
        renderDropdown(false);
      } catch (err) {
        console.warn("Mention lookup error:", err);
        if (seq === fetchSeq && activeMention) renderDropdown(false);
      }
    }, query ? 120 : 0);
  };

  textarea.addEventListener("input", evaluateMentionAtCaret);
  textarea.addEventListener("click", evaluateMentionAtCaret);
  textarea.addEventListener("keyup", ev => {
    if (["ArrowDown", "ArrowUp", "Enter", "Escape", "Tab"].includes(ev.key)) return;
    evaluateMentionAtCaret();
  });
  textarea.addEventListener("keydown", ev => {
    if (dropdown.hidden || !activeMention) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      close();
      return;
    }
    if (suggestions.length === 0) return;

    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      activeIndex = (activeIndex + 1) % suggestions.length;
      renderDropdown(false);
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      activeIndex = (activeIndex - 1 + suggestions.length) % suggestions.length;
      renderDropdown(false);
    } else if (ev.key === "Enter" || ev.key === "Tab") {
      ev.preventDefault();
      insertSelectedUser(suggestions[activeIndex] || suggestions[0]);
    }
  });
  textarea.addEventListener("blur", () => {
    setTimeout(() => {
      if (document.activeElement !== textarea) close();
    }, 150);
  });

  const controller = { close };
  mentionControllers.push(controller);
  return controller;
}

attachMentionAutocomplete($("commentInput"), $("commentMentionDropdown"));
attachMentionAutocomplete($("caption"), $("captionMentionDropdown"));
async function findUserByUsername(username) {
  const data = await fetchProfileByUsername(username);
  if (!data) return null;
  userProfilesCache.set(data.id, data);
  return { uid: data.id, data };
}

document.addEventListener("click", event => {
  const mentionEl = event.target.closest(".mention-tag");
  if (mentionEl) {
    event.preventDefault();
    event.stopPropagation();
    const username = mentionEl.dataset.username || mentionEl.textContent.replace("@", "").trim();
    if (username) showUserProfilePreview(username);
  }
});

$("userPreviewViewPostsBtn")?.addEventListener("click", () => {
  const targetUsername = previewedProfileUsername;
  closeModal("userPreviewModal");
  closeModal("commentModal");
  closeModal("connectionsModal");
  closeModal("notificationModal");
  if (!targetUsername) return;

  if (activeProfileTab !== "my") switchProfileTab("my");
  setActiveBottomTab("home", { skipScroll: true });

  const searchInput = $("feedSearchInput");
  if (searchInput) searchInput.value = targetUsername;
  feedSearchKeyword = targetUsername;
  feedScopeFilter = "all";
  document.querySelectorAll(".feed-scope-btn").forEach(btn => {
    const isAll = btn.dataset.feedScope === "all";
    btn.classList.toggle("is-active", isAll);
    btn.setAttribute("aria-selected", isAll ? "true" : "false");
  });
  renderFilteredFeed();
  $("feed")?.scrollIntoView({ behavior: "smooth", block: "start" });
});

$("userPreviewFollowBtn")?.addEventListener("click", () => {
  const btn = $("userPreviewFollowBtn");
  const targetUid = btn?.dataset.targetUid;
  const targetUsername = btn?.dataset.targetUsername || previewedProfileUsername;
  if (targetUid) toggleFollowUser(targetUid, targetUsername);
});

async function showUserProfilePreview(username) {
  if (!hasSupabaseConfig() || !username) return;
  const cleanUsername = username.replace(/^@/, "").trim();

  try {
    const found = await findUserByUsername(cleanUsername);
    if (!found) {
      showToast(`Pengguna ${cleanUsername} tidak ditemukan.`, "warning");
      return;
    }

    const userData = found.data;
    const userUid = found.uid;
    userProfilesCache.set(userUid, userData);
    const initial = (userData.username || "U").charAt(0).toUpperCase();
    previewedProfileUsername = userData.username || "";
    previewedProfileUid = userUid;

    $("userPreviewTitle").textContent = `Profil ${userData.username}`;
    renderAvatarElement($("userPreviewAvatar"), userData.photo_url, initial, userData.username);
    $("userPreviewUsername").textContent = userData.username;
    $("userPreviewBio").textContent = userData.bio || "Belum ada bio.";

    const { postsCount, followersCount, followingCount } = await fetchUserProfileStats(userUid);

    $("userPreviewPostsCount").textContent = `${postsCount} Postingan`;
    if ($("userPreviewFollowersCount")) $("userPreviewFollowersCount").textContent = `${followersCount} Pengikut`;
    if ($("userPreviewFollowingCount")) $("userPreviewFollowingCount").textContent = `${followingCount} Mengikuti`;

    const relationBadge = $("userPreviewRelationBadge");
    const previewFollowBtn = $("userPreviewFollowBtn");
    const isSelf = currentUser && userUid === currentUser.id;
    const targetBanned = isUserBanned(userUid);

    if (isSelf) {
      if (relationBadge) {
        relationBadge.classList.remove("badge-banned");
        relationBadge.hidden = true;
      }
      if (previewFollowBtn) previewFollowBtn.hidden = true;
    } else {
      const relation = getFollowRelation(userUid);
      if (relationBadge) {
        relationBadge.classList.toggle("badge-banned", targetBanned);
        if (targetBanned) {
          relationBadge.textContent = "Akun Diblokir";
          relationBadge.hidden = false;
        } else if (relation.isMutual) {
          relationBadge.textContent = "Mutualan";
          relationBadge.hidden = false;
        } else if (relation.followsMe) {
          relationBadge.textContent = "Mengikuti Anda";
          relationBadge.hidden = false;
        } else {
          relationBadge.hidden = true;
        }
      }
      if (previewFollowBtn) {
        previewFollowBtn.hidden = false;
        previewFollowBtn.dataset.targetUid = userUid;
        previewFollowBtn.dataset.targetUsername = userData.username || "";
        applyFollowButtonUI(previewFollowBtn, userUid);
      }
    }

    const viewPostsBtn = $("userPreviewViewPostsBtn");
    if (viewPostsBtn) viewPostsBtn.hidden = postsCount === 0;

    openModal("userPreviewModal");
  } catch (err) {
    console.error("Show profile error:", err);
    showToast("Gagal memuat profil pengguna: " + err.message, "error");
  }
}

/* ==========================================================================
   10. NOTIFIKASI REAL-TIME
   ========================================================================== */
async function loadNotifications() {
  if (!hasSupabaseConfig() || !currentUser) return;

  const { data, error } = await fetchUserNotifications(currentUser.id);
  if (error) {
    console.error("Load notifications error:", error);
    return;
  }

  rawNotifications = data || [];
  const unreadCount = rawNotifications.filter(n => !n.read).length;
  const badge = $("navNotificationBadge");
  if (badge) {
    if (unreadCount > 0) {
      badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  const modal = $("notificationModal");
  if (modal && modal.classList.contains("is-open")) {
    renderNotificationList();
  }
}

function renderNotificationList() {
  const container = $("notificationList");
  const emptyState = $("notificationEmptyState");
  if (!container) return;

  if (rawNotifications.length === 0) {
    container.replaceChildren();
    if (emptyState) emptyState.hidden = false;
    return;
  }

  if (emptyState) emptyState.hidden = true;
  container.replaceChildren();

  const typeIcons = {
    like: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>`,
    comment: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>`,
    mention: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"></circle><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94"></path></svg>`,
    follow: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>`
  };

  rawNotifications.forEach(notif => {
    const item = document.createElement("div");
    item.className = `notification-item ${!notif.read ? "is-unread" : ""}`;

    const iconWrap = document.createElement("div");
    iconWrap.className = `notification-icon-wrap type-${notif.type || "like"}`;
    iconWrap.innerHTML = typeIcons[notif.type] || typeIcons.like;

    const body = document.createElement("div");
    body.className = "notification-body";

    const text = document.createElement("p");
    text.className = "notification-text";
    text.textContent = notif.message || "Aktivitas baru";

    const time = document.createElement("div");
    time.className = "notification-time";
    time.textContent = formatDate(notif.created_at);

    body.append(text, time);
    item.append(iconWrap, body);

    item.addEventListener("click", async () => {
      if (!notif.read) {
        markNotificationRead(notif.id).then(() => loadNotifications());
      }

      closeModal("notificationModal");

      if (notif.post_id) {
        if (activeProfileTab !== "my") switchProfileTab("my");
        setActiveBottomTab("home", { skipScroll: true });

        setTimeout(() => {
          const postCard = document.querySelector(`.post-card[data-post-id="${notif.post_id}"]`);
          if (postCard) {
            postCard.scrollIntoView({ behavior: "smooth", block: "center" });
            postCard.classList.remove("post-highlight");
            void postCard.offsetWidth;
            postCard.classList.add("post-highlight");
            setTimeout(() => postCard.classList.remove("post-highlight"), 2600);
          }

          if (notif.type === "comment") {
            setTimeout(() => openCommentModal(notif.post_id), 400);
          }
        }, 300);
      } else if (notif.type === "follow" && notif.sender_username) {
        setTimeout(() => showUserProfilePreview(notif.sender_username), 220);
      }
    });

    container.append(item);
  });
}

$("navNotificationBtn")?.addEventListener("click", () => {
  renderNotificationList();
  openModal("notificationModal");
});

$("markAllReadBtn")?.addEventListener("click", async () => {
  if (!currentUser) return;
  const unreadDocs = rawNotifications.filter(n => !n.read);
  if (unreadDocs.length === 0) return;

  try {
    await markAllNotificationsRead(currentUser.id);
    await loadNotifications();
    showToast("Semua notifikasi ditandai telah dibaca.", "success");
  } catch (err) {
    console.error("Mark all read error:", err);
    showToast("Gagal memperbarui notifikasi: " + err.message, "error");
  }
});

/* ==========================================================================
   11. BOOKMARK, HIDE POST & TAB PROFIL
   ========================================================================== */
async function togglePostBookmark(postId) {
  if (!currentUser) {
    showToast("Silakan masuk untuk menyimpan postingan.", "warning");
    return;
  }

  if (bookmarkingPostsSet.has(postId)) return;
  bookmarkingPostsSet.add(postId);

  try {
    const isBookmarked = userBookmarksSet.has(postId);
    if (isBookmarked) {
      await removeBookmark(currentUser.id, postId);
      userBookmarksSet.delete(postId);
      showToast("Postingan dihapus dari koleksi tersimpan.", "info");
    } else {
      await addBookmark(currentUser.id, postId);
      userBookmarksSet.add(postId);
      showToast("Postingan disimpan ke koleksi tersimpan.", "success");
    }

    updateProfileBadges();

    document.querySelectorAll(`.btn-bookmark-post[data-post-id="${postId}"]`).forEach(btn => {
      const bookmarkedNow = userBookmarksSet.has(postId);
      btn.classList.toggle("is-active-bookmark", bookmarkedNow);
      btn.title = bookmarkedNow ? "Batalkan Simpan" : "Simpan Postingan";
      btn.setAttribute("aria-label", btn.title);
      const svg = btn.querySelector("svg");
      if (svg) svg.setAttribute("fill", bookmarkedNow ? "#f59e0b" : "none");
    });

    if (activeProfileTab === "saved") renderProfileTabContent();
  } catch (error) {
    console.error("Bookmark toggle error:", error);
    showToast("Gagal mengubah bookmark: " + error.message, "error");
  } finally {
    bookmarkingPostsSet.delete(postId);
  }
}

async function hidePostFromFeed(postId) {
  if (!currentUser || hidingPostsSet.has(postId)) return;
  hidingPostsSet.add(postId);

  try {
    await hidePost(currentUser.id, postId);
    userHiddenPostsSet.add(postId);
    updateProfileBadges();
    showToast("Postingan disembunyikan dari feed Anda.", "info");
    renderFilteredFeed();
    if (activeProfileTab === "hidden" || shouldShowMyPostsInProfilePanel()) renderProfileTabContent();
  } catch (error) {
    console.error("Hide post error:", error);
    showToast("Gagal menyembunyikan postingan: " + error.message, "error");
  } finally {
    hidingPostsSet.delete(postId);
  }
}

async function unhidePostFromFeed(postId) {
  if (!currentUser || hidingPostsSet.has(postId)) return;
  hidingPostsSet.add(postId);

  try {
    await unhidePost(currentUser.id, postId);
    userHiddenPostsSet.delete(postId);
    updateProfileBadges();
    showToast("Postingan berhasil ditampilkan kembali di feed.", "success");
    renderFilteredFeed();
    if (activeProfileTab === "hidden" || shouldShowMyPostsInProfilePanel()) renderProfileTabContent();
  } catch (error) {
    console.error("Unhide post error:", error);
    showToast("Gagal mengembalikan postingan: " + error.message, "error");
  } finally {
    hidingPostsSet.delete(postId);
  }
}

function updateProfileBadges() {
  const savedBadge = $("profileSavedCountBadge");
  if (savedBadge) {
    savedBadge.textContent = userBookmarksSet.size;
    savedBadge.hidden = userBookmarksSet.size === 0;
  }
  const hiddenBadge = $("profileHiddenCountBadge");
  if (hiddenBadge) {
    hiddenBadge.textContent = userHiddenPostsSet.size;
    hiddenBadge.hidden = userHiddenPostsSet.size === 0;
  }
}

function isCompactViewport() {
  return window.innerWidth < 1024;
}

function shouldShowMyPostsInProfilePanel() {
  return isCompactViewport() && activeBottomTab === "profile";
}

function updateBottomTabBarUI(tabName) {
  activeBottomTab = tabName;
  document.querySelectorAll(".bottom-tab-btn").forEach(btn => {
    const isMatch = btn.dataset.bottomTab === tabName;
    btn.classList.toggle("is-active", isMatch);
    btn.setAttribute("aria-selected", isMatch ? "true" : "false");
  });
}

function pulseTemporaryHighlight(el, className, durationMs = 1200) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
  setTimeout(() => el.classList.remove(className), durationMs);
}

function setActiveBottomTab(tabName, options = {}) {
  const validTabs = new Set(["home", "search", "post", "mutual", "profile"]);
  const target = validTabs.has(tabName) ? tabName : "home";

  if (target === "mutual") {
    updateBottomTabBarUI("mutual");
    openConnectionsModal(options.connectionsTab || "mutual");
    return;
  }

  lastPageBottomTab = target;
  updateBottomTabBarUI(target);

  const appSection = $("appSection");
  if (appSection) {
    appSection.dataset.mobileView = target;
  }

  syncProfileTabPanelForViewport();

  if (options.skipScroll) return;

  if (target === "home") {
    window.scrollTo({ top: 0, behavior: "smooth" });
  } else if (target === "search") {
    const searchInput = $("feedSearchInput");
    const controlsCard = document.querySelector(".feed-controls-card");
    if (controlsCard) {
      if (isCompactViewport()) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        controlsCard.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      pulseTemporaryHighlight(controlsCard, "search-controls-highlight");
    }
    setTimeout(() => searchInput?.focus(), 140);
  } else if (target === "post") {
    const createCard = $("createPostCard");
    if (createCard) {
      if (isCompactViewport()) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        createCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
    setTimeout(() => $("caption")?.focus(), 160);
  } else if (target === "profile") {
    const profileCard = document.querySelector(".profile-card");
    if (profileCard) {
      if (isCompactViewport()) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        const sidebar = document.querySelector(".app-sidebar");
        if (sidebar) sidebar.scrollTo({ top: 0, behavior: "smooth" });
        window.scrollTo({ top: 0, behavior: "smooth" });
        pulseTemporaryHighlight(profileCard, "profile-card-highlight");
      }
    }
  }
}

function syncProfileTabPanelForViewport() {
  const tabPanel = $("profileTabPanel");
  if (!tabPanel) return;
  const showPanel = activeProfileTab !== "my" || shouldShowMyPostsInProfilePanel();
  tabPanel.hidden = !showPanel;
  if (showPanel && currentUser) {
    renderProfileTabContent();
  }
}

document.querySelectorAll(".bottom-tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    setActiveBottomTab(btn.dataset.bottomTab || "home");
  });
});

window.addEventListener("resize", () => {
  if (!currentUser) return;
  syncProfileTabPanelForViewport();
});

function switchProfileTab(tabName) {
  activeProfileTab = tabName;
  const tabMy = $("tabMyPostsBtn");
  const tabSaved = $("tabSavedPostsBtn");
  const tabHidden = $("tabHiddenPostsBtn");
  const tabPanel = $("profileTabPanel");

  tabMy?.classList.toggle("is-active", tabName === "my");
  tabMy?.setAttribute("aria-selected", tabName === "my" ? "true" : "false");

  tabSaved?.classList.toggle("is-active", tabName === "saved");
  tabSaved?.setAttribute("aria-selected", tabName === "saved" ? "true" : "false");

  tabHidden?.classList.toggle("is-active", tabName === "hidden");
  tabHidden?.setAttribute("aria-selected", tabName === "hidden" ? "true" : "false");

  const showPanel = tabName !== "my" || shouldShowMyPostsInProfilePanel();
  if (tabPanel) tabPanel.hidden = !showPanel;
  if (showPanel) {
    renderProfileTabContent();
  } else {
    renderFilteredFeed();
  }
}

function renderProfileTabContent() {
  const feed = $("profileTabFeed");
  const emptyState = $("profileTabEmptyState");
  const emptyTitle = $("profileTabEmptyTitle");
  const emptyDesc = $("profileTabEmptyDesc");
  if (!feed) return;

  let targetPosts = [];
  if (activeProfileTab === "saved") {
    targetPosts = rawFeedPosts.filter(p => userBookmarksSet.has(p.id));
    if (emptyTitle) emptyTitle.textContent = "Belum Ada Postingan Tersimpan";
    if (emptyDesc) emptyDesc.textContent = "Postingan yang Anda bookmark akan tersimpan secara rapi dan pribadi di sini.";
  } else if (activeProfileTab === "hidden") {
    targetPosts = rawFeedPosts.filter(p => userHiddenPostsSet.has(p.id));
    if (emptyTitle) emptyTitle.textContent = "Tidak Ada Postingan Disembunyikan";
    if (emptyDesc) emptyDesc.textContent = "Postingan yang Anda sembunyikan dari feed akan muncul di sini dan dapat dikembalikan kapan saja.";
  } else {
    targetPosts = rawFeedPosts.filter(p => p.user_id === currentUser?.id && !userHiddenPostsSet.has(p.id));
    if (emptyTitle) emptyTitle.textContent = "Belum Ada Postingan";
    if (emptyDesc) emptyDesc.textContent = "Postingan yang Anda bagikan akan tampil di sini.";
  }

  if (targetPosts.length === 0) {
    feed.replaceChildren();
    if (emptyState) emptyState.hidden = false;
    return;
  }

  if (emptyState) emptyState.hidden = true;
  feed.replaceChildren();

  targetPosts.forEach(post => {
    feed.append(createPostCardElement(post, {
      showUnhideBtn: activeProfileTab === "hidden"
    }));
  });
}

$("tabMyPostsBtn")?.addEventListener("click", () => switchProfileTab("my"));
$("tabSavedPostsBtn")?.addEventListener("click", () => switchProfileTab("saved"));
$("tabHiddenPostsBtn")?.addEventListener("click", () => switchProfileTab("hidden"));

/* ==========================================================================
   12. FITUR FOLLOW, PENGIKUT & MUTUALAN REAL-TIME
   ========================================================================== */
function isUserBanned(uid) {
  if (!uid) return false;
  return Boolean(userProfilesCache.get(uid)?.is_banned);
}

function getFollowRelation(targetUid) {
  const isFollowing = Boolean(targetUid && userFollowingSet.has(targetUid));
  const followsMe = Boolean(targetUid && userFollowersSet.has(targetUid));
  return {
    isFollowing,
    followsMe,
    isMutual: isFollowing && followsMe
  };
}

function getFollowButtonConfig(relation) {
  if (relation.isMutual) {
    return { label: "Mutual", extraClass: "is-mutual", title: "Kalian saling mengikuti (klik untuk berhenti mengikuti)" };
  }
  if (relation.isFollowing) {
    return { label: "Mengikuti", extraClass: "is-following", title: "Berhenti mengikuti" };
  }
  if (relation.followsMe) {
    return { label: "Ikuti Balik", extraClass: "is-follow-back", title: "Pengguna ini mengikuti Anda — klik untuk mutualan" };
  }
  return { label: "+ Ikuti", extraClass: "", title: "Ikuti pengguna ini" };
}

function applyFollowButtonUI(btn, targetUid) {
  if (!btn || !targetUid) return;
  const relation = getFollowRelation(targetUid);
  const targetBanned = isUserBanned(targetUid);

  btn.classList.remove("is-mutual", "is-following", "is-follow-back", "is-banned");

  if (targetBanned && !relation.isFollowing) {
    btn.classList.add("is-banned");
    btn.textContent = "Diblokir";
    btn.title = "Akun ini sedang diblokir oleh Admin dan tidak dapat diajak mutualan";
    btn.disabled = true;
    return;
  }

  const { label, extraClass, title } = getFollowButtonConfig(relation);
  if (extraClass) btn.classList.add(extraClass);
  btn.textContent = label;
  btn.title = targetBanned ? "Akun ini sedang diblokir (klik untuk berhenti mengikuti)" : title;
  btn.disabled = followingInFlightSet.has(targetUid);
}

function updateFollowButtonsInDom(targetUid) {
  document.querySelectorAll(`.btn-follow-pill[data-target-uid="${targetUid}"]`).forEach(btn => {
    applyFollowButtonUI(btn, targetUid);
  });

  const previewFollowBtn = $("userPreviewFollowBtn");
  if (previewFollowBtn && !previewFollowBtn.hidden && previewFollowBtn.dataset.targetUid === targetUid) {
    applyFollowButtonUI(previewFollowBtn, targetUid);
    const relation = getFollowRelation(targetUid);
    const targetBanned = isUserBanned(targetUid);
    const relationBadge = $("userPreviewRelationBadge");
    if (relationBadge) {
      relationBadge.classList.toggle("badge-banned", targetBanned);
      if (targetBanned) {
        relationBadge.textContent = "Akun Diblokir";
        relationBadge.hidden = false;
      } else if (relation.isMutual) {
        relationBadge.textContent = "Mutualan";
        relationBadge.hidden = false;
      } else if (relation.followsMe) {
        relationBadge.textContent = "Mengikuti Anda";
        relationBadge.hidden = false;
      } else {
        relationBadge.hidden = true;
      }
    }
  }
}

function getMutualUidList() {
  return Array.from(userFollowingSet).filter(uid => userFollowersSet.has(uid));
}

function updateProfileSocialCounters() {
  const followersBtn = $("profileFollowersBtn");
  const followingBtn = $("profileFollowingBtn");

  if (followersBtn) followersBtn.textContent = `${userFollowersSet.size} Pengikut`;
  if (followingBtn) followingBtn.textContent = `${userFollowingSet.size} Mengikuti`;

  const modal = $("connectionsModal");
  if (modal && modal.classList.contains("is-open")) {
    renderConnectionsList();
  }
}

async function toggleFollowUser(targetUid, targetUsername = "Pengguna") {
  if (!currentUser || !currentProfile) {
    showToast("Silakan masuk terlebih dahulu untuk mengikuti pengguna.", "warning");
    return;
  }
  if (!targetUid || targetUid === currentUser.id || followingInFlightSet.has(targetUid)) return;

  const wasFollowing = userFollowingSet.has(targetUid);
  if (!wasFollowing) {
    if (currentProfile?.is_banned) {
      showToast("Akun Anda sedang diblokir oleh Admin dan tidak dapat mengikuti pengguna.", "warning");
      return;
    }
    let cachedTarget = userProfilesCache.get(targetUid);
    if (!cachedTarget || cachedTarget.pending) {
      try {
        cachedTarget = await fetchProfileById(targetUid);
        if (cachedTarget) userProfilesCache.set(targetUid, cachedTarget);
      } catch (_) {}
    }
    if (cachedTarget?.is_banned) {
      updateFollowButtonsInDom(targetUid);
      showToast(`Akun ${targetUsername} sedang diblokir oleh Admin dan tidak dapat diajak mutualan.`, "warning");
      return;
    }
  }

  followingInFlightSet.add(targetUid);
  const followsMe = userFollowersSet.has(targetUid);

  if (wasFollowing) {
    userFollowingSet.delete(targetUid);
  } else {
    userFollowingSet.add(targetUid);
  }
  updateFollowButtonsInDom(targetUid);
  updateProfileSocialCounters();

  try {
    if (wasFollowing) {
      await unfollowUser(currentUser.id, targetUid);
      showToast(`Berhenti mengikuti ${targetUsername}.`, "info");
    } else {
      await followUser(currentUser.id, targetUid);

      const becameMutual = followsMe;
      showToast(
        becameMutual
          ? `Anda dan ${targetUsername} sekarang mutualan!`
          : `Anda mulai mengikuti ${targetUsername}.`,
        "success"
      );

      createNotification({
        recipientId: targetUid,
        senderId: currentUser.id,
        senderUsername: currentProfile.username,
        type: "follow",
        postId: null,
        commentId: null,
        message: becameMutual
          ? `${currentProfile.username} mengikuti Anda balik! Kalian sekarang mutualan.`
          : `${currentProfile.username} mulai mengikuti Anda.`
      });
    }

    if (previewedProfileUid === targetUid) {
      const previewFollowersEl = $("userPreviewFollowersCount");
      if (previewFollowersEl) {
        const count = await fetchFollowerCount(targetUid);
        previewFollowersEl.textContent = `${count} Pengikut`;
      }
    }

    if (feedScopeFilter !== "all") {
      renderFilteredFeed();
    }
  } catch (error) {
    console.error("Follow toggle error:", error);
    if (wasFollowing) {
      userFollowingSet.add(targetUid);
    } else {
      userFollowingSet.delete(targetUid);
    }
    const errMsg = String(error?.message || "");
    if (errMsg.toLowerCase().includes("row-level security")) {
      showToast(`Tidak dapat mengikuti ${targetUsername} karena akun sedang diblokir oleh Admin.`, "warning");
    } else {
      showToast("Gagal memperbarui status ikuti: " + errMsg, "error");
    }
  } finally {
    followingInFlightSet.delete(targetUid);
    updateFollowButtonsInDom(targetUid);
    updateProfileSocialCounters();
  }
}

async function fetchUsersByIds(uids) {
  if (!uids || uids.length === 0) return [];
  const missing = [];
  const results = [];

  for (const uid of uids) {
    const cached = userProfilesCache.get(uid);
    if (cached && cached.username) {
      results.push(cached);
    } else {
      missing.push(uid);
    }
  }

  if (missing.length > 0) {
    const fetched = await fetchProfilesByIds(missing).catch(() => []);
    fetched.forEach(p => {
      userProfilesCache.set(p.id, p);
      results.push(p);
    });
  }

  return results;
}

async function renderConnectionsList() {
  const listEl = $("connectionsList");
  const emptyEl = $("connectionsEmptyState");
  const emptyTitle = $("connectionsEmptyTitle");
  const emptyDesc = $("connectionsEmptyDesc");
  const clearBtn = $("clearConnectionsSearchBtn");
  if (!listEl || !currentUser) return;

  const reqSeq = ++connectionsRenderSeq;
  const rawQuery = connectionsSearchKeyword.trim();
  const keyword = rawQuery.replace(/^@/, "").toLowerCase();
  if (clearBtn) clearBtn.hidden = rawQuery.length === 0;

  let users = [];
  if (activeConnectionsTab === "discover") {
    try {
      users = await discoverProfiles(currentUser.id, keyword, 50);
      if (reqSeq !== connectionsRenderSeq) return;
      users.forEach(u => userProfilesCache.set(u.id, u));
    } catch (error) {
      if (reqSeq !== connectionsRenderSeq) return;
      showToast("Gagal memuat daftar pengguna: " + error.message, "error");
    }
  } else {
    let targetUids = [];
    if (activeConnectionsTab === "mutual") targetUids = getMutualUidList();
    else if (activeConnectionsTab === "followers") targetUids = Array.from(userFollowersSet);
    else if (activeConnectionsTab === "following") targetUids = Array.from(userFollowingSet);
    users = await fetchUsersByIds(targetUids);
    if (reqSeq !== connectionsRenderSeq) return;
  }

  listEl.replaceChildren();
  if (emptyEl) emptyEl.hidden = true;

  if (keyword) {
    users = users.filter(u => {
      const uname = safeText(u.username).toLowerCase();
      const bio = safeText(u.bio).toLowerCase();
      return uname.includes(keyword) || bio.includes(keyword);
    });
  }

  if (users.length === 0) {
    if (emptyEl) {
      emptyEl.hidden = false;
      if (keyword) {
        if (emptyTitle) emptyTitle.textContent = "Pengguna Tidak Ditemukan";
        if (emptyDesc) emptyDesc.textContent = `Tidak ada akun yang cocok dengan "${rawQuery}".`;
      } else if (activeConnectionsTab === "mutual") {
        if (emptyTitle) emptyTitle.textContent = "Belum Ada Mutualan";
        if (emptyDesc) emptyDesc.textContent = "Saling ikuti dengan pengguna lain di feed atau tab Temukan Orang untuk menjadi mutual.";
      } else if (activeConnectionsTab === "followers") {
        if (emptyTitle) emptyTitle.textContent = "Belum Ada Pengikut";
        if (emptyDesc) emptyDesc.textContent = "Pengguna yang mengikuti akun Anda akan tampil di sini.";
      } else if (activeConnectionsTab === "following") {
        if (emptyTitle) emptyTitle.textContent = "Belum Mengikuti Siapa Pun";
        if (emptyDesc) emptyDesc.textContent = "Buka tab Temukan Orang untuk mengikuti pengguna lain.";
      } else {
        if (emptyTitle) emptyTitle.textContent = "Belum Ada Pengguna Lain";
        if (emptyDesc) emptyDesc.textContent = "Pengguna baru yang mendaftar di InstaLite akan tampil di sini.";
      }
    }
    return;
  }

  users.sort((a, b) => safeText(a.username).localeCompare(safeText(b.username), "id", { sensitivity: "base" }));

  users.forEach(user => {
    const item = document.createElement("div");
    item.className = "connection-item";

    const info = document.createElement("div");
    info.className = "connection-user-info";
    info.title = `Lihat profil ${safeText(user.username)}`;
    info.addEventListener("click", () => {
      closeModal("connectionsModal");
      if (user.username) showUserProfilePreview(user.username);
    });

    const avatar = document.createElement("div");
    avatar.className = "avatar-mini";
    const username = safeText(user.username || "Pengguna");
    renderAvatarElement(avatar, user.photo_url, username.charAt(0).toUpperCase(), username);

    const meta = document.createElement("div");
    meta.className = "connection-user-meta";

    const nameEl = document.createElement("div");
    nameEl.className = "connection-username";

    const nameTextEl = document.createElement("span");
    nameTextEl.className = "connection-username-text";
    nameTextEl.textContent = username;
    nameEl.append(nameTextEl);

    if (user.is_banned) {
      item.classList.add("is-banned-user");
      const bannedBadge = document.createElement("span");
      bannedBadge.className = "badge-banned-inline";
      bannedBadge.textContent = "Diblokir";
      bannedBadge.title = "Akun ini sedang diblokir oleh Admin";
      nameEl.append(bannedBadge);
    }

    const bioEl = document.createElement("div");
    bioEl.className = "connection-bio";
    bioEl.textContent = user.is_banned
      ? "Akun ini diblokir oleh Admin"
      : (user.bio || "Pengguna InstaLite");

    meta.append(nameEl, bioEl);
    info.append(avatar, meta);

    const followBtn = document.createElement("button");
    followBtn.className = "btn-follow-pill";
    followBtn.type = "button";
    followBtn.dataset.targetUid = user.id;
    applyFollowButtonUI(followBtn, user.id);
    followBtn.addEventListener("click", () => toggleFollowUser(user.id, username));

    item.append(info, followBtn);
    listEl.append(item);
  });
}

function switchConnectionsTab(tabName) {
  activeConnectionsTab = tabName;
  document.querySelectorAll(".connections-tab-btn").forEach(btn => {
    const active = btn.dataset.connectionsTab === tabName;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  renderConnectionsList();
}

function openConnectionsModal(tabName = "mutual") {
  connectionsSearchKeyword = "";
  const searchInput = $("connectionsSearchInput");
  if (searchInput) searchInput.value = "";
  const clearBtn = $("clearConnectionsSearchBtn");
  if (clearBtn) clearBtn.hidden = true;
  openModal("connectionsModal");
  switchConnectionsTab(tabName);
}

$("profileFollowersBtn")?.addEventListener("click", () => {
  updateBottomTabBarUI("mutual");
  openConnectionsModal("followers");
});
$("profileFollowingBtn")?.addEventListener("click", () => {
  updateBottomTabBarUI("mutual");
  openConnectionsModal("following");
});
$("openDiscoverUsersBtn")?.addEventListener("click", () => {
  updateBottomTabBarUI("mutual");
  openConnectionsModal("discover");
});

document.querySelectorAll(".connections-tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    switchConnectionsTab(btn.dataset.connectionsTab || "mutual");
  });
});

$("connectionsSearchInput")?.addEventListener("input", event => {
  connectionsSearchKeyword = event.target.value || "";
  const clearBtn = $("clearConnectionsSearchBtn");
  if (clearBtn) clearBtn.hidden = connectionsSearchKeyword.trim().length === 0;
  if (connectionsSearchTimer) clearTimeout(connectionsSearchTimer);
  connectionsSearchTimer = setTimeout(() => {
    renderConnectionsList();
  }, 150);
});

$("connectionsSearchInput")?.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    if (connectionsSearchTimer) clearTimeout(connectionsSearchTimer);
    renderConnectionsList();
  }
});

$("clearConnectionsSearchBtn")?.addEventListener("click", () => {
  connectionsSearchKeyword = "";
  const input = $("connectionsSearchInput");
  if (input) {
    input.value = "";
    input.focus();
  }
  const clearBtn = $("clearConnectionsSearchBtn");
  if (clearBtn) clearBtn.hidden = true;
  if (connectionsSearchTimer) clearTimeout(connectionsSearchTimer);
  renderConnectionsList();
});
