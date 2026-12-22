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
} from "../backend/authService.js?v=3";
import {
  validateMediaFile,
  validateProfilePhotoFile,
  uploadMediaAsset,
  deleteStoragePaths
} from "../backend/storageService.js?v=2";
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
} from "../backend/profileService.js?v=2";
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
} from "../backend/postService.js?v=2";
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
} from "./ui.js?v=2";

/* ==========================================================================
   STATE APLIKASI FRONTEND
   ========================================================================== */
const RECOVERY_STORAGE_KEY = "instalite_pending_recovery";
const FEED_PAGE_SIZE = 10;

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
let isUpdatingSettingsPwd = false;
let realtimeChannel = null;
let postToDeleteId = null;
let selectedMediaObjectUrl = null;
let activeDetailPostId = null;

// Navigasi & Views
let activeAppView = "home"; // "home" | "explore" | "notifications" | "profile" | "userProfile" | "settings"
let lastNavViewBeforeModal = "home";
let previousViewBeforeOtherProfile = "home";

// State Edit Profil & Zoom Crop
let pendingProfilePhotoFile = null;
let removeProfilePhotoPending = false;
let selectedProfilePhotoObjectUrl = null;
let profilePhotoZoomScale = 1;

// State Feed, Explore & Pagination
let rawFeedPosts = [];
const userProfilesCache = new Map();
let feedSearchKeyword = "";
let feedSortCriteria = "newest";
let feedScopeFilter = "all"; // "all" | "following"
let feedVisibleLimit = FEED_PAGE_SIZE;
let exploreSearchTimer = null;
let exploreUsersSeq = 0;

// State Interaksi Sosial, Notifikasi, Bookmark, Hide & Mutualan
let activeProfileTab = "my"; // "my" | "saved" | "hidden"
let activeNotifFilter = "all"; // "all" | "unread"
let userBookmarksSet = new Set();
let userHiddenPostsSet = new Set();
let userFollowingSet = new Set();
let userFollowersSet = new Set();
let rawNotifications = [];
let activeCommentPost = null;
let activeReplyTarget = null;
let activePostCommentsCache = [];
const mentionControllers = [];
const postLikesCache = new Map();
const postCommentsCache = new Map();
const likingPostsSet = new Set();
const bookmarkingPostsSet = new Set();
const hidingPostsSet = new Set();
const followingInFlightSet = new Set();
let activeConnectionsTab = "followers";
let connectionsSearchKeyword = "";
let connectionsSearchTimer = null;
let connectionsRenderSeq = 0;
let otherUserProfileUid = null;
let otherUserProfileUsername = "";

/* ==========================================================================
   1. INISIALISASI MODAL DISMISS & SETUP BANNER
   ========================================================================== */
function resetPasswordFormFields() {
  resetPasswordFieldState("newResetPassword", "toggleNewResetPasswordBtn");
  resetPasswordFieldState("confirmResetPassword", "toggleConfirmResetPasswordBtn");
}

function closeAllPostMenus() {
  document.querySelectorAll(".post-more-dropdown:not([hidden])").forEach(menu => {
    menu.hidden = true;
  });
}

document.addEventListener("click", event => {
  if (!event.target.closest(".post-menu-host")) {
    closeAllPostMenus();
  }
});

initModalDismissHandlers(modal => {
  if (modal.id === "deletePostModal") {
    postToDeleteId = null;
  }
  if (modal.id === "postDetailModal") {
    activeDetailPostId = null;
    $("postDetailBody")?.replaceChildren();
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
  if (modal.id === "connectionsModal") {
    syncNavHighlight(activeAppView === "userProfile" ? lastNavViewBeforeModal : activeAppView);
  }
});

function ensureBackendConfigured() {
  if (hasSupabaseConfig()) return true;
  showToast("Layanan autentikasi sedang tidak tersedia. Silakan coba beberapa saat lagi.", "warning");
  return false;
}

/* ==========================================================================
   2. AUTENTIKASI: LOGIN, REGISTER & LUPA/RESET KATA SANDI
   ========================================================================== */
function clearAuthInlineError() {
  const errEl = $("authFormError");
  if (errEl) {
    errEl.hidden = true;
    errEl.textContent = "";
  }
  [$("regUsername"), $("email"), $("password")].forEach(el => el?.classList.remove("is-invalid"));
}

function showAuthInlineError(message, fieldEl = null) {
  const errEl = $("authFormError");
  if (errEl) {
    errEl.textContent = message;
    errEl.hidden = false;
  }
  if (fieldEl) {
    fieldEl.classList.add("is-invalid");
    fieldEl.focus();
  }
}

function setAuthMode(registerMode) {
  isRegister = registerMode;
  clearAuthInlineError();

  const regGroup = $("registerUsernameGroup");
  const regInput = $("regUsername");
  const forgotRow = $("forgotPasswordRow");

  if (regGroup) regGroup.hidden = !registerMode;
  if (regInput) regInput.required = registerMode;
  if (forgotRow) forgotRow.hidden = registerMode;

  $("tabLogin")?.classList.toggle("active", !registerMode);
  $("tabLogin")?.setAttribute("aria-selected", String(!registerMode));
  $("tabRegister")?.classList.toggle("active", registerMode);
  $("tabRegister")?.setAttribute("aria-selected", String(registerMode));

  const title = $("authTitle");
  const subtitle = $("authSubtitle");
  const submitText = document.querySelector("#authSubmit .btn-text");
  const toggleBtn = $("toggleAuth");

  if (title) title.textContent = registerMode ? "Buat akun InstaLite" : "Selamat datang di InstaLite";
  if (subtitle) {
    subtitle.textContent = registerMode
      ? "Daftar gratis untuk mulai berbagi momen dan mencari teman baru."
      : "Masuk untuk berbagi momen dan terhubung dengan teman.";
  }
  if (submitText) submitText.textContent = registerMode ? "Daftar Sekarang" : "Masuk";
  if (toggleBtn) {
    toggleBtn.innerHTML = registerMode
      ? `<span class="auth-prompt-text">Sudah punya akun?</span> <strong class="auth-action-text">Masuk</strong>`
      : `<span class="auth-prompt-text">Belum punya akun?</span> <strong class="auth-action-text">Daftar sekarang</strong>`;
  }
}

[$("regUsername"), $("email"), $("password")].forEach(input => {
  input?.addEventListener("input", clearAuthInlineError);
});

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
bindPasswordVisibilityToggle("settingsNewPassword", "toggleSettingsNewPasswordBtn");
bindPasswordVisibilityToggle("settingsConfirmPassword", "toggleSettingsConfirmPasswordBtn");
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
  clearAuthInlineError();

  const emailEl = $("email");
  const passwordEl = $("password");
  const regUsernameInput = $("regUsername");
  const email = emailEl ? emailEl.value.trim() : "";
  const password = passwordEl ? passwordEl.value : "";
  const submitBtn = $("authSubmit");
  const spinner = submitBtn?.querySelector(".spinner");

  if (isRegister) {
    const regUsername = regUsernameInput ? regUsernameInput.value.trim() : "";
    if (!/^[a-zA-Z0-9_.]{3,30}$/.test(regUsername)) {
      const msg = "Username harus 3–30 karakter: huruf, angka, titik, atau garis bawah.";
      showAuthInlineError(msg, regUsernameInput);
      showToast(msg, "warning");
      return;
    }
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const msg = "Masukkan alamat email yang valid.";
    showAuthInlineError(msg, emailEl);
    showToast(msg, "warning");
    return;
  }

  if (!password || password.length < 6) {
    const msg = "Kata sandi minimal harus 6 karakter.";
    showAuthInlineError(msg, passwordEl);
    showToast(msg, "warning");
    return;
  }

  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    if (isRegister) {
      const regUsername = regUsernameInput.value.trim();

      const { data: available, error: rpcError } = await checkUsernameAvailable(regUsername);
      if (rpcError) {
        console.warn("Cek username RPC error:", rpcError.message);
      } else if (available === false) {
        const msg = `Username "${regUsername}" sudah digunakan. Silakan pilih username lain.`;
        showAuthInlineError(msg, regUsernameInput);
        showToast(msg, "warning");
        return;
      }

      isRegistering = true;
      const data = await signUpUser({ email, password, username: regUsername });

      if (!data.session) {
        isRegistering = false;
        setAuthMode(false);
        showToast("Akun dibuat! Cek email untuk konfirmasi sebelum masuk.", "info");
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
    const msg = getAuthErrorMessage(error);
    showAuthInlineError(msg, passwordEl);
    showToast(msg, "error");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

/* ==========================================================================
   3. MANAJEMEN SESI PENGGUNA, PROFIL & REALTIME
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
  activeDetailPostId = null;
  otherUserProfileUid = null;
  otherUserProfileUsername = "";
  closeAllMentionDropdowns();
  closeAllPostMenus();
  userBookmarksSet.clear();
  userHiddenPostsSet.clear();
  userFollowingSet.clear();
  userFollowersSet.clear();
  postLikesCache.clear();
  postCommentsCache.clear();
  updateProfileSocialCounters();
  updateProfileBadges();

  [$("bottomTabNotificationBadge"), $("railNotificationBadge")].forEach(b => {
    if (b) b.hidden = true;
  });

  feedSearchKeyword = "";
  feedSortCriteria = "newest";
  feedScopeFilter = "all";
  feedVisibleLimit = FEED_PAGE_SIZE;
  document.querySelectorAll(".feed-scope-btn").forEach(btn => {
    const isAll = btn.dataset.feedScope === "all";
    btn.classList.toggle("is-active", isAll);
    btn.setAttribute("aria-selected", isAll ? "true" : "false");
  });

  navigateToView("home", { skipScroll: true });
  lastNavViewBeforeModal = "home";
  previousViewBeforeOtherProfile = "home";
  switchProfileTab("my");

  document.body.classList.remove("is-authenticated", "has-bottom-nav");
  if ($("bottomTabNav")) $("bottomTabNav").hidden = true;
  $("navUserMenu").hidden = true;
  $("appSection").hidden = true;
  $("authSection").hidden = false;

  $("profileUsername").textContent = "Pengguna";
  $("profileEmail").textContent = "";
  $("profileBioText").textContent = "";
  ["profileAvatar", "railAvatar", "bottomTabAvatar", "quickComposeAvatar", "rightRailAvatar", "settingsAvatar"].forEach(id => {
    const el = $(id);
    if (el) el.textContent = "U";
  });
  $("feed").replaceChildren();
}

function updateProfileUI(profile) {
  if (!profile) return;
  const username = profile.username || "Pengguna";
  const initial = username.charAt(0).toUpperCase();
  const emailText = currentUser?.email || "";
  const bioText = profile.bio || "Belum ada bio.";

  $("profileUsername").textContent = username;
  $("profileEmail").textContent = emailText;
  $("profileBioText").textContent = bioText;
  $("username").value = username;
  $("bio").value = profile.bio || "";
  $("bioCounter").textContent = `${(profile.bio || "").length}/500`;

  if ($("railUsername")) $("railUsername").textContent = username;
  if ($("rightRailUsername")) $("rightRailUsername").textContent = username;
  if ($("settingsUsername")) $("settingsUsername").textContent = username;
  if ($("settingsEmail")) $("settingsEmail").textContent = emailText || "Tidak tersedia";
  if ($("settingsBioSnippet")) $("settingsBioSnippet").textContent = bioText;

  ["profileAvatar", "railAvatar", "bottomTabAvatar", "quickComposeAvatar", "rightRailAvatar", "settingsAvatar"].forEach(id => {
    renderAvatarElement($(id), profile.photo_url, initial, username);
  });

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
    document.body.classList.add("is-authenticated", "has-bottom-nav");

    navigateToView("home", { skipScroll: true });

    await Promise.all([
      loadFeedAndInteractions(),
      loadNotifications()
    ]);

    refreshSuggestedUsers().catch(e => console.warn("Suggestions notice:", e));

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
    showToast("Gagal memuat data akun: " + (error.message || "Silakan muat ulang halaman."), "error");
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
   4. NAVIGASI SHELL & MULTI-VIEW ROUTING
   ========================================================================== */
function syncNavHighlight(targetKey) {
  document.querySelectorAll(".rail-nav-btn[data-nav-view], .rail-nav-btn[data-nav-action]").forEach(btn => {
    const match = (btn.dataset.navView || btn.dataset.navAction) === targetKey;
    btn.classList.toggle("is-active", match);
    if (match) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });

  document.querySelectorAll(".bottom-tab-btn[data-bottom-tab]").forEach(btn => {
    const match = btn.dataset.bottomTab === targetKey;
    btn.classList.toggle("is-active", match);
    btn.setAttribute("aria-selected", match ? "true" : "false");
  });
}

function navigateToView(viewName, options = {}) {
  const viewMap = {
    home: $("viewHome"),
    explore: $("viewExplore"),
    create: $("viewCreatePost"),
    notifications: $("viewNotifications"),
    profile: $("viewProfile"),
    userProfile: $("viewUserProfile"),
    settings: $("viewSettings")
  };

  if (!viewMap[viewName]) return;

  closeAllMentionDropdowns();

  if (viewName !== "userProfile") {
    lastNavViewBeforeModal = viewName;
    previousViewBeforeOtherProfile = viewName;
  }

  activeAppView = viewName;
  const appSection = $("appSection");
  if (appSection) appSection.dataset.activeView = viewName;

  Object.entries(viewMap).forEach(([key, section]) => {
    if (section) section.hidden = key !== viewName;
  });

  const navHighlight = viewName === "userProfile" ? lastNavViewBeforeModal : viewName;
  syncNavHighlight(navHighlight);

  if (viewName === "explore") {
    renderExploreView();
    if (options.focusSearch) {
      setTimeout(() => $("exploreSearchInput")?.focus(), 80);
    }
  } else if (viewName === "create") {
    if (options.focusCaption) {
      setTimeout(() => $("caption")?.focus(), 80);
    }
  } else if (viewName === "notifications") {
    renderNotificationList();
  } else if (viewName === "profile") {
    renderProfileTabContent();
  }

  if (!options.skipScroll) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function openCreatePostView() {
  if (!currentUser || !currentProfile) return;
  navigateToView("create", { focusCaption: true });
}

function resetCreatePostForm() {
  $("postForm")?.reset();
  closeAllMentionDropdowns();
  if ($("captionCounter")) $("captionCounter").textContent = "0/2200";
  if (selectedMediaObjectUrl) {
    URL.revokeObjectURL(selectedMediaObjectUrl);
    selectedMediaObjectUrl = null;
  }
  if ($("mediaPreviewBox")) $("mediaPreviewBox").hidden = true;
  if ($("uploadProgressBox")) $("uploadProgressBox").hidden = true;
}

// Desktop Rail & Brand Links
document.querySelectorAll(".rail-nav-btn[data-nav-view]").forEach(btn => {
  btn.addEventListener("click", () => {
    const view = btn.dataset.navView || "home";
    navigateToView(view, {
      focusSearch: view === "explore",
      focusCaption: view === "create"
    });
  });
});

document.querySelectorAll(".rail-nav-btn[data-nav-action]").forEach(btn => {
  btn.addEventListener("click", () => {
    const action = btn.dataset.navAction;
    if (action === "create") openCreatePostView();
  });
});

// Mobile / Tablet Bottom Dock
document.querySelectorAll(".bottom-tab-btn[data-bottom-tab]").forEach(btn => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.bottomTab;
    navigateToView(tab || "home", {
      focusSearch: tab === "explore",
      focusCaption: tab === "create"
    });
  });
});

// Top Navbar Mobile Controls
[$("brandLogoLink"), $("railBrandBtn")].forEach(el => {
  el?.addEventListener("click", event => {
    event.preventDefault();
    if (currentUser) navigateToView("home");
  });
});

$("navSettingsBtn")?.addEventListener("click", () => navigateToView("settings"));
$("settingsEditProfileBtn")?.addEventListener("click", () => $("toggleEditProfileBtn")?.click());
$("settingsOpenConnectionsBtn")?.addEventListener("click", () => openConnectionsModal("followers"));
$("settingsLogoutBtn")?.addEventListener("click", () => openModal("logoutModal"));
$("railLogoutBtn")?.addEventListener("click", () => openModal("logoutModal"));

// Sembunyikan bottom tab dock sementara saat keyboard virtual aktif di layar sentuh
let mobileViewportBaseHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
function syncMobileKeyboardState(focusedTarget = null) {
  const activeEl = focusedTarget || document.activeElement;
  const isEditableTextFocused = Boolean(
    activeEl &&
    window.innerWidth < 1024 &&
    (
      activeEl.tagName === "TEXTAREA" ||
      (activeEl.tagName === "INPUT" && !/^(checkbox|radio|range|file|button|submit|reset)$/i.test(activeEl.type || ""))
    )
  );
  const vpHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  if (!isEditableTextFocused) {
    mobileViewportBaseHeight = vpHeight;
    document.body.classList.remove("is-keyboard-open");
    return;
  }
  const shrunk = mobileViewportBaseHeight - vpHeight > 140;
  document.body.classList.toggle("is-keyboard-open", Boolean(shrunk || isEditableTextFocused));
}
window.addEventListener("focusin", event => syncMobileKeyboardState(event.target));
window.addEventListener("focusout", () => setTimeout(() => syncMobileKeyboardState(), 80));
window.visualViewport?.addEventListener("resize", () => {
  const h = window.visualViewport.height;
  if (!document.body.classList.contains("is-keyboard-open") || h > mobileViewportBaseHeight) {
    mobileViewportBaseHeight = h;
  }
  syncMobileKeyboardState();
});

$("quickComposeTrigger")?.addEventListener("click", openCreatePostView);
$("quickComposeTrigger")?.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openCreatePostView();
  }
});
$("emptyCreatePostBtn")?.addEventListener("click", openCreatePostView);
$("cancelCreatePostBtn")?.addEventListener("click", () => {
  resetCreatePostForm();
  navigateToView("home");
});

// Right Rail Shortcuts
$("rightRailProfileClick")?.addEventListener("click", () => navigateToView("profile"));
$("rightRailProfileClick")?.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    navigateToView("profile");
  }
});
$("rightRailEditBtn")?.addEventListener("click", () => $("toggleEditProfileBtn")?.click());
$("rightRailSeeAllBtn")?.addEventListener("click", () => openConnectionsModal("discover"));

/* ==========================================================================
   5. FORM EDIT PROFIL & ZOOM / CROP FOTO PROFIL
   ========================================================================== */
function resetProfileCropControl() {
  profilePhotoZoomScale = 1;
  const slider = $("profilePhotoZoomSlider");
  const valEl = $("profilePhotoZoomVal");
  const cropBox = $("profilePhotoCropControl");
  const img = $("editProfileAvatarImg");
  if (slider) slider.value = "1";
  if (valEl) valEl.textContent = "1.0x";
  if (cropBox) cropBox.hidden = true;
  if (img) img.style.transform = "";
}

function updateEditProfileAvatarPreview() {
  const previewImg = $("editProfileAvatarImg");
  const initialSpan = $("editProfileAvatarInitial");
  const removeBtn = $("removeProfilePhotoBtn");
  const currentUsername = $("username")?.value.trim() || currentProfile?.username || "U";
  const initial = currentUsername.charAt(0).toUpperCase();

  if (pendingProfilePhotoFile && selectedProfilePhotoObjectUrl) {
    if (previewImg) {
      previewImg.src = selectedProfilePhotoObjectUrl;
      previewImg.style.transform = `scale(${profilePhotoZoomScale})`;
      previewImg.hidden = false;
    }
    if (initialSpan) initialSpan.hidden = true;
    if (removeBtn) removeBtn.hidden = false;
  } else if (!removeProfilePhotoPending && currentProfile?.photo_url) {
    if (previewImg) {
      previewImg.src = currentProfile.photo_url;
      previewImg.style.transform = "";
      previewImg.hidden = false;
    }
    if (initialSpan) initialSpan.hidden = true;
    if (removeBtn) removeBtn.hidden = false;
  } else {
    if (previewImg) {
      previewImg.src = "";
      previewImg.style.transform = "";
      previewImg.hidden = true;
    }
    if (initialSpan) {
      initialSpan.textContent = initial;
      initialSpan.hidden = false;
    }
    if (removeBtn) removeBtn.hidden = true;
  }
}

async function cropProfileImageWithZoom(file, zoom = 1) {
  if (!file || zoom <= 1.01) return file;
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Gagal membaca gambar profil."));
      image.src = objectUrl;
    });

    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    const baseSide = Math.min(sw, sh);
    const cropSide = Math.max(1, baseSide / zoom);
    const sx = (sw - cropSide) / 2;
    const sy = (sh - cropSide) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, 512, 512);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return file;
    return new File([blob], "avatar.jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(objectUrl);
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
  resetProfileCropControl();
  if (selectedProfilePhotoObjectUrl) {
    URL.revokeObjectURL(selectedProfilePhotoObjectUrl);
    selectedProfilePhotoObjectUrl = null;
  }
  const photoInput = $("profilePhotoInput");
  if (photoInput) photoInput.value = "";
  const photoError = $("profilePhotoError");
  if (photoError) {
    photoError.textContent = "";
    photoError.hidden = true;
  }

  updateEditProfileAvatarPreview();
  openModal("editProfileModal");
  setTimeout(() => $("username")?.focus(), 80);
});

$("cancelEditProfileBtn")?.addEventListener("click", () => closeModal("editProfileModal"));
$("pickProfilePhotoBtn")?.addEventListener("click", () => $("profilePhotoInput")?.click());

$("profilePhotoZoomSlider")?.addEventListener("input", event => {
  const val = Number.parseFloat(event.target.value) || 1;
  profilePhotoZoomScale = Math.min(2, Math.max(1, val));
  if ($("profilePhotoZoomVal")) {
    $("profilePhotoZoomVal").textContent = `${profilePhotoZoomScale.toFixed(1)}x`;
  }
  const img = $("editProfileAvatarImg");
  if (img && !img.hidden) {
    img.style.transform = `scale(${profilePhotoZoomScale})`;
  }
});

$("profilePhotoInput")?.addEventListener("change", event => {
  const file = event.target.files && event.target.files[0];
  const errorEl = $("profilePhotoError");
  if (!file) return;

  const validation = validateProfilePhotoFile(file);
  if (!validation.valid) {
    if (errorEl) {
      errorEl.textContent = validation.message;
      errorEl.hidden = false;
    }
    showToast(validation.message, "warning");
    event.target.value = "";
    return;
  }

  if (errorEl) {
    errorEl.textContent = "";
    errorEl.hidden = true;
  }
  if (selectedProfilePhotoObjectUrl) {
    URL.revokeObjectURL(selectedProfilePhotoObjectUrl);
  }
  selectedProfilePhotoObjectUrl = URL.createObjectURL(file);
  pendingProfilePhotoFile = file;
  removeProfilePhotoPending = false;
  profilePhotoZoomScale = 1;
  if ($("profilePhotoZoomSlider")) $("profilePhotoZoomSlider").value = "1";
  if ($("profilePhotoZoomVal")) $("profilePhotoZoomVal").textContent = "1.0x";
  if ($("profilePhotoCropControl")) $("profilePhotoCropControl").hidden = false;
  updateEditProfileAvatarPreview();
});

$("removeProfilePhotoBtn")?.addEventListener("click", () => {
  pendingProfilePhotoFile = null;
  removeProfilePhotoPending = true;
  resetProfileCropControl();
  const photoInput = $("profilePhotoInput");
  if (photoInput) photoInput.value = "";
  if (selectedProfilePhotoObjectUrl) {
    URL.revokeObjectURL(selectedProfilePhotoObjectUrl);
    selectedProfilePhotoObjectUrl = null;
  }
  const errorEl = $("profilePhotoError");
  if (errorEl) {
    errorEl.textContent = "";
    errorEl.hidden = true;
  }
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
      const readyFile = await cropProfileImageWithZoom(pendingProfilePhotoFile, profilePhotoZoomScale);
      const uploaded = await uploadMediaAsset(currentUser.id, readyFile, { isProfilePhoto: true });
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
    resetProfileCropControl();
    if (selectedProfilePhotoObjectUrl) {
      URL.revokeObjectURL(selectedProfilePhotoObjectUrl);
      selectedProfilePhotoObjectUrl = null;
    }

    renderFilteredFeed();
    renderProfileTabContent();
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

// Pengaturan Keamanan: Ganti Kata Sandi saat Sudah Masuk
$("settingsPasswordForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!hasSupabaseConfig() || !currentUser || isUpdatingSettingsPwd) return;

  const newPwdEl = $("settingsNewPassword");
  const confirmPwdEl = $("settingsConfirmPassword");
  const errEl = $("settingsPasswordError");
  const newPwd = newPwdEl ? newPwdEl.value : "";
  const confirmPwd = confirmPwdEl ? confirmPwdEl.value : "";
  const btn = $("settingsSavePasswordBtn");
  const spinner = btn?.querySelector(".spinner");

  const showPwdErr = msg => {
    if (errEl) {
      errEl.textContent = msg;
      errEl.hidden = false;
    }
    showToast(msg, "warning");
  };

  if (errEl) {
    errEl.textContent = "";
    errEl.hidden = true;
  }

  if (!newPwd || newPwd.length < 6) {
    showPwdErr("Kata sandi baru minimal harus 6 karakter.");
    newPwdEl?.focus();
    return;
  }
  if (newPwd !== confirmPwd) {
    showPwdErr("Konfirmasi kata sandi baru tidak cocok.");
    confirmPwdEl?.focus();
    return;
  }

  isUpdatingSettingsPwd = true;
  if (btn) btn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    await updateUserPassword(newPwd);
    resetPasswordFieldState("settingsNewPassword", "toggleSettingsNewPasswordBtn");
    resetPasswordFieldState("settingsConfirmPassword", "toggleSettingsConfirmPasswordBtn");
    showToast("Kata sandi berhasil diperbarui!", "success");
  } catch (error) {
    console.error("Change password error:", error);
    const msg = getAuthErrorMessage(error);
    if (errEl) {
      errEl.textContent = msg;
      errEl.hidden = false;
    }
    showToast(msg, "error");
  } finally {
    isUpdatingSettingsPwd = false;
    if (btn) btn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

/* ==========================================================================
   6. BUAT POSTINGAN (DEDICATED MODAL)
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
  fileNameText.textContent = `${file.name} (${formatFileSize(file.size)})`;

  if (validation.mediaType === "video") {
    imgPreview.hidden = true;
    imgPreview.src = "";
    videoPreview.src = selectedMediaObjectUrl;
    videoPreview.hidden = false;
  } else {
    videoPreview.hidden = true;
    videoPreview.src = "";
    imgPreview.src = selectedMediaObjectUrl;
    imgPreview.hidden = false;
  }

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
    showToast("Silakan tulis caption atau pilih foto/video untuk dibagikan.", "warning");
    return;
  }

  isSubmittingPost = true;
  if (uploadBtn) uploadBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    let mediaUrl = "";
    let mediaPath = "";
    let mediaType = "text";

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
      renderProfileTabContent();
      if (activeAppView === "explore") renderExploreView();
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

    resetCreatePostForm();
    navigateToView("home");
    showToast(mediaUrl ? "Momen Anda berhasil dibagikan!" : "Postingan berhasil dibagikan!", "success");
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
   7. FEED POSTINGAN, PAGINATION, FILTER & POST CARD COMPONENT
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
  if (badge) badge.innerHTML = `<strong>${count}</strong> Postingan`;
  updateRightRailSummary();
}

function updateRightRailSummary() {
  if (!currentUser) return;
  const count = rawFeedPosts.filter(p => p.user_id === currentUser.id).length;
  const statsEl = $("rightRailStats");
  if (statsEl) statsEl.textContent = `${count} Postingan • ${userFollowersSet.size} Pengikut`;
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
  nameTimeBox.className = "post-author-meta";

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

  const headerRight = document.createElement("div");
  headerRight.className = "post-header-right";

  if (currentUser && post.user_id && post.user_id !== currentUser.id) {
    const followBtn = document.createElement("button");
    followBtn.className = "btn-follow-pill";
    followBtn.type = "button";
    followBtn.dataset.targetUid = post.user_id;
    applyFollowButtonUI(followBtn, post.user_id);
    followBtn.addEventListener("click", () => toggleFollowUser(post.user_id, authorUsername));
    headerRight.append(followBtn);
  }

  // Dropdown Opsi Postingan (Hide / Unhide / Hapus)
  if (!options?.showUnhideBtn) {
    const menuHost = document.createElement("div");
    menuHost.className = "post-menu-host";

    const moreBtn = document.createElement("button");
    moreBtn.className = "post-more-btn";
    moreBtn.type = "button";
    moreBtn.title = "Opsi postingan";
    moreBtn.setAttribute("aria-label", "Opsi postingan");
    moreBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="12" cy="5" r="1.8"></circle>
        <circle cx="12" cy="12" r="1.8"></circle>
        <circle cx="12" cy="19" r="1.8"></circle>
      </svg>
    `;

    const dropdown = document.createElement("div");
    dropdown.className = "post-more-dropdown";
    dropdown.hidden = true;

    const hideItem = document.createElement("button");
    hideItem.className = "post-menu-item";
    hideItem.type = "button";
    hideItem.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
      <span>Sembunyikan</span>
    `;
    hideItem.addEventListener("click", () => {
      dropdown.hidden = true;
      hidePostFromFeed(postId);
    });
    dropdown.append(hideItem);

    if (currentUser && post.user_id === currentUser.id) {
      const delItem = document.createElement("button");
      delItem.className = "post-menu-item is-danger";
      delItem.type = "button";
      delItem.innerHTML = `
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        <span>Hapus Postingan</span>
      `;
      delItem.addEventListener("click", () => {
        dropdown.hidden = true;
        postToDeleteId = postId;
        openModal("deletePostModal");
      });
      dropdown.append(delItem);
    }

    moreBtn.addEventListener("click", event => {
      event.stopPropagation();
      const willOpen = dropdown.hidden;
      closeAllPostMenus();
      dropdown.hidden = !willOpen;
    });

    menuHost.append(moreBtn, dropdown);
    headerRight.append(menuHost);
  }

  header.append(headerRight);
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
    <svg width="19" height="19" viewBox="0 0 24 24" fill="${isLiked ? "#ef4444" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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
    unhideBtn.textContent = "Tampilkan di Feed";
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
      <svg width="19" height="19" viewBox="0 0 24 24" fill="${isBookmarked ? "#f59e0b" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
      </svg>
    `;
    bookmarkBtn.addEventListener("click", () => togglePostBookmark(postId));
    rightActions.append(bookmarkBtn);
  }

  actionsRow.append(rightActions);
  card.append(actionsRow);

  return card;
}

function getFilteredFeedPosts() {
  let filtered = rawFeedPosts.filter(post => !userHiddenPostsSet.has(post.id));

  if (feedScopeFilter === "following") {
    filtered = filtered.filter(post => post.user_id === currentUser?.id || userFollowingSet.has(post.user_id));
  }

  const keyword = (feedSearchKeyword || "").trim().toLowerCase();
  if (keyword.length > 0) {
    filtered = filtered.filter(post => {
      const username = safeText(post.username).toLowerCase();
      const caption = safeText(post.caption).toLowerCase();
      return username.includes(keyword) || caption.includes(keyword);
    });
  }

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

  return filtered;
}

function renderFilteredFeed() {
  const feed = $("feed");
  const emptyFeed = $("emptyFeed");
  const emptySearchFeed = $("emptySearchFeed");
  const emptySearchText = $("emptySearchText");
  const statusRow = $("feedFilterStatusRow");
  const resultCountText = $("feedResultCountText");
  const paginationBox = $("feedPaginationBox");

  if (!feed) return;

  if (rawFeedPosts.length === 0) {
    if (emptyFeed) emptyFeed.hidden = false;
    if (emptySearchFeed) emptySearchFeed.hidden = true;
    if (statusRow) statusRow.hidden = true;
    if (paginationBox) paginationBox.hidden = true;
    feed.replaceChildren();
    return;
  }

  if (emptyFeed) emptyFeed.hidden = true;

  const filtered = getFilteredFeedPosts();
  const keyword = (feedSearchKeyword || "").trim();
  const hasActiveFilter = keyword.length > 0 || feedSortCriteria !== "newest" || feedScopeFilter !== "all";

  if (statusRow) statusRow.hidden = !hasActiveFilter;
  if (resultCountText) {
    resultCountText.textContent = keyword
      ? `Filter "@${safeText(keyword)}": ${filtered.length} postingan`
      : `Menampilkan ${filtered.length} postingan`;
  }

  if (filtered.length === 0) {
    if (emptySearchFeed) emptySearchFeed.hidden = false;
    if (paginationBox) paginationBox.hidden = true;
    if (emptySearchText) {
      if (keyword) {
        emptySearchText.textContent = `Tidak ada postingan untuk "${safeText(keyword)}".`;
      } else if (feedScopeFilter === "following") {
        emptySearchText.textContent = "Belum ada postingan dari akun yang Anda ikuti.";
      } else {
        emptySearchText.textContent = "Tidak ada postingan yang sesuai dengan filter.";
      }
    }
    feed.replaceChildren();
    return;
  }

  if (emptySearchFeed) emptySearchFeed.hidden = true;
  feed.replaceChildren();

  const visiblePosts = filtered.slice(0, feedVisibleLimit);
  visiblePosts.forEach(post => feed.append(createPostCardElement(post)));

  if (paginationBox) {
    paginationBox.hidden = filtered.length <= feedVisibleLimit;
  }
}

$("loadMorePostsBtn")?.addEventListener("click", () => {
  feedVisibleLimit += FEED_PAGE_SIZE;
  renderFilteredFeed();
});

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
  renderProfileTabContent();

  if (activeAppView === "explore") renderExploreView();
  if (activeAppView === "userProfile" && otherUserProfileUid) {
    renderOtherUserPostsGrid(otherUserProfileUid);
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
  updateRightRailSummary();
  document.querySelectorAll(".btn-follow-pill[data-target-uid]").forEach(btn => {
    applyFollowButtonUI(btn, btn.dataset.targetUid);
  });
  if (otherUserProfileUid) {
    refreshOtherUserRelationUI(otherUserProfileUid);
  }
  if (feedScopeFilter !== "all") {
    renderFilteredFeed();
  }
}

$("feedSortSelect")?.addEventListener("change", event => {
  feedSortCriteria = event.target.value;
  feedVisibleLimit = FEED_PAGE_SIZE;
  renderFilteredFeed();
});

document.querySelectorAll(".feed-scope-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const scope = btn.dataset.feedScope || "all";
    feedScopeFilter = scope;
    feedVisibleLimit = FEED_PAGE_SIZE;
    document.querySelectorAll(".feed-scope-btn").forEach(b => {
      const active = b.dataset.feedScope === scope;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    renderFilteredFeed();
  });
});

let feedSearchTimer = null;
$("feedSearchInput")?.addEventListener("input", event => {
  const raw = event.target.value || "";
  const clearBtn = $("clearFeedSearchBtn");
  if (clearBtn) clearBtn.hidden = raw.trim().length === 0;
  clearTimeout(feedSearchTimer);
  feedSearchTimer = setTimeout(() => {
    feedSearchKeyword = raw;
    feedVisibleLimit = FEED_PAGE_SIZE;
    renderFilteredFeed();
  }, 150);
});

$("clearFeedSearchBtn")?.addEventListener("click", () => {
  const input = $("feedSearchInput");
  if (input) {
    input.value = "";
    input.focus();
  }
  const clearBtn = $("clearFeedSearchBtn");
  if (clearBtn) clearBtn.hidden = true;
  feedSearchKeyword = "";
  feedVisibleLimit = FEED_PAGE_SIZE;
  renderFilteredFeed();
});

const handleResetFeedFilter = () => {
  const select = $("feedSortSelect");
  if (select) select.value = "newest";
  const feedInput = $("feedSearchInput");
  if (feedInput) feedInput.value = "";
  const clearFeedBtn = $("clearFeedSearchBtn");
  if (clearFeedBtn) clearFeedBtn.hidden = true;
  feedSearchKeyword = "";
  feedSortCriteria = "newest";
  feedScopeFilter = "all";
  feedVisibleLimit = FEED_PAGE_SIZE;
  document.querySelectorAll(".feed-scope-btn").forEach(btn => {
    const isAll = btn.dataset.feedScope === "all";
    btn.classList.toggle("is-active", isAll);
    btn.setAttribute("aria-selected", isAll ? "true" : "false");
  });
  renderFilteredFeed();
};

$("resetFeedFilterBtn")?.addEventListener("click", handleResetFeedFilter);
$("emptyResetFilterBtn")?.addEventListener("click", handleResetFeedFilter);

async function refreshSuggestedUsers() {
  const listEl = $("suggestedUsersList");
  if (!listEl || !currentUser || !hasSupabaseConfig()) return;

  try {
    const candidates = await discoverProfiles(currentUser.id, "", 12);
    const filtered = candidates
      .filter(u => !u.is_banned && !userFollowingSet.has(u.id))
      .slice(0, 4);

    candidates.forEach(u => userProfilesCache.set(u.id, u));
    listEl.replaceChildren();

    if (filtered.length === 0) {
      const p = document.createElement("p");
      p.className = "suggestions-empty";
      p.textContent = "Semua pengguna sudah Anda ikuti.";
      listEl.append(p);
      return;
    }

    filtered.forEach(user => {
      const row = document.createElement("div");
      row.className = "suggestion-row";

      const info = document.createElement("div");
      info.className = "suggestion-user";
      const uname = safeText(user.username || "Pengguna");
      info.addEventListener("click", () => showUserProfilePreview(uname));

      const avatar = document.createElement("div");
      avatar.className = "avatar-mini";
      renderAvatarElement(avatar, user.photo_url, uname.charAt(0).toUpperCase(), uname);

      const meta = document.createElement("div");
      meta.className = "suggestion-meta";

      const nameEl = document.createElement("div");
      nameEl.className = "suggestion-name";
      nameEl.textContent = uname;

      const subEl = document.createElement("div");
      subEl.className = "suggestion-sub";
      subEl.textContent = userFollowersSet.has(user.id) ? "Mengikuti Anda" : (user.bio || "Pengguna InstaLite");

      meta.append(nameEl, subEl);
      info.append(avatar, meta);

      const btn = document.createElement("button");
      btn.className = "btn-follow-pill";
      btn.type = "button";
      btn.dataset.targetUid = user.id;
      applyFollowButtonUI(btn, user.id);
      btn.addEventListener("click", () => toggleFollowUser(user.id, uname));

      row.append(info, btn);
      listEl.append(row);
    });
  } catch (err) {
    console.warn("Load suggested users:", err);
  }
}

/* ==========================================================================
   8. EXPLORE & PENCARIAN TERPADU (PENGGUNA & KONTEN)
   ========================================================================== */
function createGridPostTile(post) {
  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = "grid-post-tile";
  tile.setAttribute("aria-label", `Buka postingan oleh ${safeText(post.username)}`);

  if (isSafeMediaUrl(post.media_url)) {
    const url = post.media_url.trim();
    if (post.media_type === "video") {
      const video = document.createElement("video");
      video.src = url;
      video.muted = true;
      video.preload = "metadata";
      tile.append(video);

      const badge = document.createElement("span");
      badge.className = "grid-post-type-badge";
      badge.textContent = "VIDEO";
      tile.append(badge);
    } else {
      const img = document.createElement("img");
      img.src = url;
      img.alt = post.caption ? safeText(post.caption).slice(0, 60) : "Foto postingan";
      img.loading = "lazy";
      tile.append(img);
    }
  } else {
    tile.classList.add("grid-post-text-tile");
    const author = document.createElement("span");
    author.className = "grid-post-text-author";
    author.textContent = `@${safeText(post.username || "pengguna")}`;
    const snippet = document.createElement("span");
    snippet.className = "grid-post-text-snippet";
    snippet.textContent = safeText(post.caption || "Postingan teks");
    tile.append(author, snippet);
  }

  const overlay = document.createElement("div");
  overlay.className = "grid-post-hover-overlay";
  overlay.textContent = `${getPostLikesCount(post)} ❤  •  ${getPostCommentsCount(post)} 💬`;
  tile.append(overlay);

  tile.addEventListener("click", () => openPostDetailModal(post.id));
  return tile;
}

function openPostDetailModal(postId) {
  const post = rawFeedPosts.find(p => p.id === postId);
  if (!post) return false;
  activeDetailPostId = postId;

  const body = $("postDetailBody");
  if (!body) return false;
  body.replaceChildren(createPostCardElement(post));
  openModal("postDetailModal");
  return true;
}

async function renderExploreView() {
  if (!currentUser || !hasSupabaseConfig()) return;

  const searchInput = $("exploreSearchInput");
  const clearBtn = $("clearExploreSearchBtn");
  const rawQuery = (searchInput?.value || "").trim();
  const cleanQuery = rawQuery.replace(/^@/, "");
  if (clearBtn) clearBtn.hidden = rawQuery.length === 0;

  const usersHeading = $("exploreUsersHeading");
  const postsHeading = $("explorePostsHeading");
  if (usersHeading) usersHeading.textContent = cleanQuery ? `Pengguna untuk "${cleanQuery}"` : "Temukan Pengguna";
  if (postsHeading) postsHeading.textContent = cleanQuery ? `Konten untuk "${cleanQuery}"` : "Jelajahi Momen Terbaru";

  // 1. Render Postingan yang cocok
  const postsGrid = $("explorePostsGrid");
  const postsEmpty = $("explorePostsEmpty");
  const countBadge = $("explorePostsCountBadge");

  let matchedPosts = rawFeedPosts.filter(p => !userHiddenPostsSet.has(p.id));
  if (cleanQuery) {
    const lower = cleanQuery.toLowerCase();
    matchedPosts = matchedPosts.filter(p =>
      safeText(p.username).toLowerCase().includes(lower) ||
      safeText(p.caption).toLowerCase().includes(lower)
    );
  }

  if (countBadge) countBadge.textContent = `${matchedPosts.length} postingan`;
  if (postsGrid) {
    postsGrid.replaceChildren();
    if (matchedPosts.length === 0) {
      if (postsEmpty) postsEmpty.hidden = false;
    } else {
      if (postsEmpty) postsEmpty.hidden = true;
      matchedPosts.slice(0, 30).forEach(p => postsGrid.append(createGridPostTile(p)));
    }
  }

  // 2. Render Pengguna (Remote Search + Loading State)
  const usersList = $("exploreUsersList");
  const usersEmpty = $("exploreUsersEmpty");
  const loadingEl = $("exploreUsersLoading");
  if (!usersList) return;

  const seq = ++exploreUsersSeq;
  if (loadingEl) loadingEl.hidden = false;
  if (usersEmpty) usersEmpty.hidden = true;

  try {
    const users = await discoverProfiles(currentUser.id, cleanQuery, 12);
    if (seq !== exploreUsersSeq) return;

    users.forEach(u => userProfilesCache.set(u.id, u));
    usersList.replaceChildren();

    if (users.length === 0) {
      if (usersEmpty) usersEmpty.hidden = false;
    } else {
      if (usersEmpty) usersEmpty.hidden = true;
      users.forEach(user => {
        const card = document.createElement("div");
        card.className = user.is_banned ? "explore-user-card is-banned-user" : "explore-user-card";

        const main = document.createElement("div");
        main.className = "explore-user-main";
        const uname = safeText(user.username || "Pengguna");
        main.addEventListener("click", () => showUserProfilePreview(uname));

        const avatar = document.createElement("div");
        avatar.className = "avatar-mini";
        renderAvatarElement(avatar, user.photo_url, uname.charAt(0).toUpperCase(), uname);

        const meta = document.createElement("div");
        meta.className = "explore-user-meta";

        const nameRow = document.createElement("div");
        nameRow.className = "explore-user-name";
        const nameText = document.createElement("span");
        nameText.className = "connection-username-text";
        nameText.textContent = uname;
        nameRow.append(nameText);

        if (user.is_banned) {
          const bannedBadge = document.createElement("span");
          bannedBadge.className = "badge-banned-inline";
          bannedBadge.textContent = "Diblokir";
          nameRow.append(bannedBadge);
        }

        const bioEl = document.createElement("div");
        bioEl.className = "explore-user-bio";
        bioEl.textContent = user.is_banned ? "Akun diblokir oleh Admin" : (user.bio || "Pengguna InstaLite");

        meta.append(nameRow, bioEl);
        main.append(avatar, meta);

        const followBtn = document.createElement("button");
        followBtn.className = "btn-follow-pill";
        followBtn.type = "button";
        followBtn.dataset.targetUid = user.id;
        applyFollowButtonUI(followBtn, user.id);
        followBtn.addEventListener("click", () => toggleFollowUser(user.id, uname));

        card.append(main, followBtn);
        usersList.append(card);
      });
    }
  } catch (err) {
    if (seq === exploreUsersSeq) {
      console.warn("Explore users error:", err);
      if (usersEmpty) usersEmpty.hidden = false;
    }
  } finally {
    if (seq === exploreUsersSeq && loadingEl) {
      loadingEl.hidden = true;
    }
  }
}

$("exploreSearchInput")?.addEventListener("input", () => {
  clearTimeout(exploreSearchTimer);
  exploreSearchTimer = setTimeout(() => renderExploreView(), 180);
});

$("clearExploreSearchBtn")?.addEventListener("click", () => {
  const input = $("exploreSearchInput");
  if (input) {
    input.value = "";
    input.focus();
  }
  renderExploreView();
});

$("exploreOpenMutualsBtn")?.addEventListener("click", () => openConnectionsModal("followers"));

/* ==========================================================================
   9. LOGOUT, HAPUS POSTINGAN & HAPUS AKUN
   ========================================================================== */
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

    const deletedId = postToDeleteId;
    rawFeedPosts = rawFeedPosts.filter(p => p.id !== deletedId);
    updateMyPostsCountBadge();
    renderFilteredFeed();
    renderProfileTabContent();
    if (activeAppView === "explore") renderExploreView();
    if (activeDetailPostId === deletedId) closeModal("postDetailModal");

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
  const pwdInput = $("deleteAccountPassword");
  if (pwdInput) pwdInput.value = "";
  openModal("deleteAccountModal");
});

$("cancelDeleteAccountBtn")?.addEventListener("click", () => closeModal("deleteAccountModal"));

$("confirmDeleteAccountBtn")?.addEventListener("click", async () => {
  if (!currentUser || isDeletingAccount) return;

  const pwdInput = $("deleteAccountPassword");
  const password = pwdInput ? pwdInput.value : "";
  const confirmBtn = $("confirmDeleteAccountBtn");
  const spinner = confirmBtn?.querySelector(".spinner");

  if (!password) {
    showToast("Masukkan kata sandi akun Anda untuk konfirmasi.", "warning");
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
    showToast(error.code === "INVALID_PASSWORD" ? error.message : "Gagal menghapus akun: " + error.message, "error");
  } finally {
    isDeletingAccount = false;
    if (confirmBtn) confirmBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

/* ==========================================================================
   10. LIKE, KOMENTAR, BALAS KOMENTAR & MENTION @USERNAME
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
   11. MENTION AUTOCOMPLETE & HALAMAN PROFIL PENGGUNA LAIN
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
      if (rel.isFollowing) {
        const tag = document.createElement("span");
        tag.className = "mention-option-tag";
        tag.textContent = "Mengikuti";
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

function refreshOtherUserRelationUI(userUid) {
  const relationBadge = $("otherUserRelationBadge");
  const followBtn = $("otherUserFollowBtn");
  const targetBanned = isUserBanned(userUid);
  const relation = getFollowRelation(userUid);

  if (relationBadge) {
    relationBadge.classList.toggle("badge-banned", targetBanned);
    if (targetBanned) {
      relationBadge.textContent = "Akun Diblokir";
      relationBadge.hidden = false;
    } else if (relation.followsMe) {
      relationBadge.textContent = "Mengikuti Anda";
      relationBadge.hidden = false;
    } else {
      relationBadge.hidden = true;
    }
  }

  if (followBtn) {
    followBtn.hidden = false;
    followBtn.dataset.targetUid = userUid;
    followBtn.dataset.targetUsername = otherUserProfileUsername;
    applyFollowButtonUI(followBtn, userUid);
  }
}

async function refreshOtherUserMutualContext(targetUid) {
  const ctxEl = $("otherUserMutualContext");
  if (!ctxEl || !currentUser || !targetUid || userFollowingSet.size === 0) {
    if (ctxEl) {
      ctxEl.hidden = true;
      ctxEl.textContent = "";
    }
    return;
  }

  try {
    const rows = await fetchFollowSets(targetUid);
    if (otherUserProfileUid !== targetUid) return;

    const targetFollowerIds = (rows || [])
      .filter(r => r.following_id === targetUid && r.follower_id !== currentUser.id)
      .map(r => r.follower_id);
    const mutualFollowerIds = targetFollowerIds.filter(fid => userFollowingSet.has(fid));

    if (mutualFollowerIds.length === 0) {
      ctxEl.hidden = true;
      ctxEl.textContent = "";
      return;
    }

    const firstProfiles = await fetchUsersByIds(mutualFollowerIds.slice(0, 2));
    if (otherUserProfileUid !== targetUid) return;

    const names = firstProfiles.map(p => p.username).filter(Boolean);
    const restCount = mutualFollowerIds.length - names.length;
    if (names.length === 1 && restCount === 0) {
      ctxEl.textContent = `Diikuti oleh ${names[0]} yang Anda ikuti`;
    } else if (names.length >= 1 && restCount > 0) {
      ctxEl.textContent = `Diikuti oleh ${names[0]} dan ${mutualFollowerIds.length - 1} orang lain yang Anda ikuti`;
    } else if (names.length === 2) {
      ctxEl.textContent = `Diikuti oleh ${names[0]} dan ${names[1]} yang Anda ikuti`;
    } else {
      ctxEl.textContent = `Diikuti oleh ${mutualFollowerIds.length} orang yang Anda ikuti`;
    }
    ctxEl.hidden = false;
  } catch (_) {
    ctxEl.hidden = true;
  }
}

function renderOtherUserPostsGrid(userUid) {
  const grid = $("otherUserPostsGrid");
  const empty = $("otherUserPostsEmpty");
  const viewInFeedBtn = $("otherUserViewInFeedBtn");
  if (!grid) return;

  const userPosts = rawFeedPosts.filter(p => p.user_id === userUid && !userHiddenPostsSet.has(p.id));
  if (viewInFeedBtn) viewInFeedBtn.hidden = userPosts.length === 0;

  grid.replaceChildren();
  if (userPosts.length === 0) {
    if (empty) empty.hidden = false;
  } else {
    if (empty) empty.hidden = true;
    userPosts.forEach(post => grid.append(createGridPostTile(post)));
  }
}

async function showUserProfilePreview(username) {
  if (!hasSupabaseConfig() || !username) return;
  const cleanUsername = username.replace(/^@/, "").trim();

  try {
    const found = await findUserByUsername(cleanUsername);
    if (!found) {
      showToast(`Pengguna @${cleanUsername} tidak ditemukan.`, "warning");
      return;
    }

    const userData = found.data;
    const userUid = found.uid;
    userProfilesCache.set(userUid, userData);

    closeModal("commentModal");
    closeModal("postDetailModal");
    closeModal("connectionsModal");

    // Jika profil milik sendiri, langsung arahkan ke halaman Profil Saya
    if (currentUser && userUid === currentUser.id) {
      navigateToView("profile");
      return;
    }

    const returnView = activeAppView === "userProfile" ? previousViewBeforeOtherProfile : activeAppView;
    otherUserProfileUid = userUid;
    otherUserProfileUsername = userData.username || "";

    const initial = (userData.username || "U").charAt(0).toUpperCase();
    if ($("otherUserTopTitle")) $("otherUserTopTitle").textContent = `@${userData.username}`;
    renderAvatarElement($("otherUserAvatar"), userData.photo_url, initial, userData.username);
    $("otherUserUsername").textContent = userData.username;
    $("otherUserBio").textContent = userData.is_banned
      ? "Akun ini sedang dibatasi atau diblokir oleh Admin."
      : (userData.bio || "Belum ada bio.");

    const { postsCount, followersCount, followingCount } = await fetchUserProfileStats(userUid);
    if ($("otherUserPostsCount")) $("otherUserPostsCount").innerHTML = `<strong>${postsCount}</strong> Postingan`;
    if ($("otherUserFollowersCount")) $("otherUserFollowersCount").innerHTML = `<strong>${followersCount}</strong> Pengikut`;
    if ($("otherUserFollowingCount")) $("otherUserFollowingCount").innerHTML = `<strong>${followingCount}</strong> Mengikuti`;

    refreshOtherUserRelationUI(userUid);
    if ($("otherUserMutualContext")) {
      $("otherUserMutualContext").hidden = true;
      $("otherUserMutualContext").textContent = "";
    }
    refreshOtherUserMutualContext(userUid);
    renderOtherUserPostsGrid(userUid);

    navigateToView("userProfile");
    previousViewBeforeOtherProfile = returnView;
  } catch (err) {
    console.error("Show user profile error:", err);
    showToast("Gagal memuat profil pengguna: " + err.message, "error");
  }
}

$("backFromUserProfileBtn")?.addEventListener("click", () => {
  navigateToView(previousViewBeforeOtherProfile || "home");
});

$("otherUserFollowBtn")?.addEventListener("click", () => {
  const btn = $("otherUserFollowBtn");
  const targetUid = btn?.dataset.targetUid;
  const targetUsername = btn?.dataset.targetUsername || otherUserProfileUsername;
  if (targetUid) toggleFollowUser(targetUid, targetUsername);
});

$("otherUserViewInFeedBtn")?.addEventListener("click", () => {
  const targetUsername = otherUserProfileUsername;
  if (!targetUsername) return;

  feedSearchKeyword = targetUsername;
  feedScopeFilter = "all";
  feedVisibleLimit = FEED_PAGE_SIZE;
  document.querySelectorAll(".feed-scope-btn").forEach(btn => {
    const isAll = btn.dataset.feedScope === "all";
    btn.classList.toggle("is-active", isAll);
    btn.setAttribute("aria-selected", isAll ? "true" : "false");
  });
  renderFilteredFeed();
  navigateToView("home");
});

/* ==========================================================================
   12. NOTIFIKASI REAL-TIME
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
  const textVal = unreadCount > 99 ? "99+" : String(unreadCount);

  [$("bottomTabNotificationBadge"), $("railNotificationBadge")].forEach(badge => {
    if (!badge) return;
    if (unreadCount > 0) {
      badge.textContent = textVal;
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  });

  if (activeAppView === "notifications") {
    renderNotificationList();
  }
}

function renderNotificationList() {
  const container = $("notificationList");
  const emptyState = $("notificationEmptyState");
  if (!container) return;

  const items = activeNotifFilter === "unread"
    ? rawNotifications.filter(n => !n.read)
    : rawNotifications;

  if (items.length === 0) {
    container.replaceChildren();
    if (emptyState) emptyState.hidden = false;
    return;
  }

  if (emptyState) emptyState.hidden = true;
  container.replaceChildren();

  const typeIcons = {
    like: `<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>`,
    comment: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>`,
    mention: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"></circle><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94"></path></svg>`,
    follow: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>`
  };

  items.forEach(notif => {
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

      if (notif.post_id) {
        const opened = openPostDetailModal(notif.post_id);
        if (!opened) {
          showToast("Postingan terkait sudah tidak tersedia.", "info");
          return;
        }
        if (notif.type === "comment") {
          setTimeout(() => openCommentModal(notif.post_id), 200);
        }
      } else if (notif.type === "follow" && notif.sender_username) {
        showUserProfilePreview(notif.sender_username);
      }
    });

    container.append(item);
  });
}

document.querySelectorAll(".notif-filter-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    activeNotifFilter = btn.dataset.notifFilter || "all";
    document.querySelectorAll(".notif-filter-btn").forEach(b => {
      const match = (b.dataset.notifFilter || "all") === activeNotifFilter;
      b.classList.toggle("is-active", match);
      b.setAttribute("aria-selected", match ? "true" : "false");
    });
    renderNotificationList();
  });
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
   13. BOOKMARK, HIDE POST & TAB PROFIL SAYA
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
    renderProfileTabContent();
    if (activeAppView === "explore") renderExploreView();
    if (activeDetailPostId === postId) closeModal("postDetailModal");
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
    renderProfileTabContent();
    if (activeAppView === "explore") renderExploreView();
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

function switchProfileTab(tabName) {
  activeProfileTab = tabName;
  const tabMy = $("tabMyPostsBtn");
  const tabSaved = $("tabSavedPostsBtn");
  const tabHidden = $("tabHiddenPostsBtn");

  tabMy?.classList.toggle("is-active", tabName === "my");
  tabMy?.setAttribute("aria-selected", tabName === "my" ? "true" : "false");

  tabSaved?.classList.toggle("is-active", tabName === "saved");
  tabSaved?.setAttribute("aria-selected", tabName === "saved" ? "true" : "false");

  tabHidden?.classList.toggle("is-active", tabName === "hidden");
  tabHidden?.setAttribute("aria-selected", tabName === "hidden" ? "true" : "false");

  renderProfileTabContent();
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
    if (emptyDesc) emptyDesc.textContent = "Tekan ikon bookmark pada postingan untuk menyimpannya di sini.";
  } else if (activeProfileTab === "hidden") {
    targetPosts = rawFeedPosts.filter(p => userHiddenPostsSet.has(p.id));
    if (emptyTitle) emptyTitle.textContent = "Tidak Ada Postingan Disembunyikan";
    if (emptyDesc) emptyDesc.textContent = "Postingan yang Anda sembunyikan akan muncul di sini.";
  } else {
    targetPosts = rawFeedPosts.filter(p => p.user_id === currentUser?.id && !userHiddenPostsSet.has(p.id));
    if (emptyTitle) emptyTitle.textContent = "Belum Ada Postingan";
    if (emptyDesc) emptyDesc.textContent = "Momen yang Anda bagikan akan tampil dalam grid ini.";
  }

  feed.classList.toggle("is-hidden-list", activeProfileTab === "hidden");
  feed.replaceChildren();

  if (targetPosts.length === 0) {
    if (emptyState) emptyState.hidden = false;
    return;
  }

  if (emptyState) emptyState.hidden = true;

  if (activeProfileTab === "hidden") {
    targetPosts.forEach(post => {
      feed.append(createPostCardElement(post, { showUnhideBtn: true }));
    });
  } else {
    targetPosts.forEach(post => feed.append(createGridPostTile(post)));
  }
}

$("tabMyPostsBtn")?.addEventListener("click", () => switchProfileTab("my"));
$("tabSavedPostsBtn")?.addEventListener("click", () => switchProfileTab("saved"));
$("tabHiddenPostsBtn")?.addEventListener("click", () => switchProfileTab("hidden"));

/* ==========================================================================
   14. FOLLOW, PENGIKUT & MUTUALAN REAL-TIME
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
  if (relation.isFollowing) {
    return { label: "Mengikuti", extraClass: "is-following", title: "Berhenti mengikuti" };
  }
  if (relation.followsMe) {
    return { label: "Ikuti Balik", extraClass: "is-follow-back", title: "Pengguna ini mengikuti Anda — klik untuk mengikuti balik" };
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
    btn.title = "Akun ini sedang diblokir oleh Admin";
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

  if (otherUserProfileUid === targetUid) {
    refreshOtherUserRelationUI(targetUid);
  }
}

function getMutualUidList() {
  const mutuals = [];
  userFollowingSet.forEach(uid => {
    if (userFollowersSet.has(uid)) mutuals.push(uid);
  });
  return mutuals;
}

function updateProfileSocialCounters() {
  const followersBtn = $("profileFollowersBtn");
  const followingBtn = $("profileFollowingBtn");

  if (followersBtn) followersBtn.innerHTML = `<strong>${userFollowersSet.size}</strong> Pengikut`;
  if (followingBtn) followingBtn.innerHTML = `<strong>${userFollowingSet.size}</strong> Mengikuti`;
  updateRightRailSummary();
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
      showToast(`Akun ${targetUsername} sedang diblokir oleh Admin dan tidak dapat diikuti.`, "warning");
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

      showToast(
        followsMe
          ? `Anda mengikuti balik ${targetUsername}.`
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
        message: followsMe
          ? `${currentProfile.username} mengikuti Anda balik.`
          : `${currentProfile.username} mulai mengikuti Anda.`
      });
    }

    if (otherUserProfileUid === targetUid) {
      const el = $("otherUserFollowersCount");
      if (el) {
        const count = await fetchFollowerCount(targetUid);
        el.innerHTML = `<strong>${count}</strong> Pengikut`;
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
    if (activeConnectionsTab === "followers") targetUids = Array.from(userFollowersSet);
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
        if (emptyDesc) emptyDesc.textContent = `Tidak ada akun yang cocok dengan pencarian "${safeText(rawQuery)}".`;
      } else if (activeConnectionsTab === "followers") {
        if (emptyTitle) emptyTitle.textContent = "Belum Ada Pengikut";
        if (emptyDesc) emptyDesc.textContent = "Bagikan momen menarik agar pengguna lain mengikuti Anda.";
      } else if (activeConnectionsTab === "following") {
        if (emptyTitle) emptyTitle.textContent = "Belum Mengikuti Siapa Pun";
        if (emptyDesc) emptyDesc.textContent = "Jelajahi tab Temukan untuk menemukan pengguna lain.";
      } else {
        if (emptyTitle) emptyTitle.textContent = "Belum Ada Pengguna Lain";
        if (emptyDesc) emptyDesc.textContent = "Pengguna baru yang mendaftar akan muncul di sini.";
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
    const username = safeText(user.username || "Pengguna");
    info.addEventListener("click", () => {
      closeModal("connectionsModal");
      setTimeout(() => showUserProfilePreview(username), 150);
    });

    const avatar = document.createElement("div");
    avatar.className = "avatar-mini";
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
    bioEl.textContent = user.is_banned ? "Akun ini diblokir oleh Admin" : (user.bio || "Pengguna InstaLite");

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

function openConnectionsModal(tabName = "followers") {
  connectionsSearchKeyword = "";
  const input = $("connectionsSearchInput");
  if (input) input.value = "";
  const clearBtn = $("clearConnectionsSearchBtn");
  if (clearBtn) clearBtn.hidden = true;
  openModal("connectionsModal");
  switchConnectionsTab(tabName);
}

$("profileFollowersBtn")?.addEventListener("click", () => openConnectionsModal("followers"));
$("profileFollowingBtn")?.addEventListener("click", () => openConnectionsModal("following"));
$("openDiscoverUsersBtn")?.addEventListener("click", () => openConnectionsModal("discover"));

document.querySelectorAll(".connections-tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    switchConnectionsTab(btn.dataset.connectionsTab || "followers");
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
