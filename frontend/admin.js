import {
  SUPABASE_CONFIG,
  hasSupabaseConfig,
  hasCloudinaryBackupConfig
} from "../backend/supabaseClient.js";
import {
  getAuthErrorMessage,
  signInUser,
  signOutUser,
  subscribeAuthState
} from "../backend/authService.js";
import {
  checkCurrentUserIsAdmin,
  fetchAdminOverviewData,
  adminDeletePost,
  adminDeleteComment,
  adminSetUserBan,
  adminDeleteUser
} from "../backend/adminService.js";
import {
  $,
  safeText,
  formatDate,
  isSafeMediaUrl,
  renderAvatarElement,
  showToast,
  openModal,
  closeModal,
  initModalDismissHandlers,
  bindPasswordVisibilityToggle
} from "./ui.js";

let currentAdminUser = null;
let adminData = {
  stats: {},
  users: [],
  posts: [],
  comments: [],
  likesMap: new Map(),
  commentsCountMap: new Map()
};
let activeAdminTab = "posts";
let pendingConfirmAction = null;
let isConfirmRunning = false;

initModalDismissHandlers(modal => {
  if (modal.id === "adminConfirmModal") {
    pendingConfirmAction = null;
  }
});

bindPasswordVisibilityToggle("adminPassword", "toggleAdminPasswordBtn");

$("openAdminGuideBtn")?.addEventListener("click", () => openModal("adminGuideModal"));
$("openDeniedGuideBtn")?.addEventListener("click", () => openModal("adminGuideModal"));

function showAdminView(view) {
  const authSec = $("adminAuthSection");
  const deniedSec = $("adminDeniedSection");
  const dashSec = $("adminDashboardSection");
  const refreshBtn = $("adminRefreshBtn");
  const logoutBtn = $("adminLogoutBtn");

  if (authSec) authSec.hidden = view !== "login";
  if (deniedSec) deniedSec.hidden = view !== "denied";
  if (dashSec) dashSec.hidden = view !== "dashboard";
  if (refreshBtn) refreshBtn.hidden = view !== "dashboard";
  if (logoutBtn) logoutBtn.hidden = view === "login";
}

function switchAdminTab(tabName) {
  activeAdminTab = tabName;
  document.querySelectorAll(".admin-tab-btn").forEach(btn => {
    const active = btn.dataset.adminTab === tabName;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });

  $("panelAdminPosts").hidden = tabName !== "posts";
  $("panelAdminComments").hidden = tabName !== "comments";
  $("panelAdminUsers").hidden = tabName !== "users";
  $("panelAdminSetup").hidden = tabName !== "setup";
  $("panelAdminStorage").hidden = tabName !== "storage";
}

document.querySelectorAll(".admin-tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    switchAdminTab(btn.dataset.adminTab || "posts");
  });
});

function openAdminConfirm({ title, message, confirmLabel = "Ya, Lanjutkan", onConfirm }) {
  $("adminConfirmTitle").textContent = title;
  $("adminConfirmMessage").textContent = message;
  const actionBtn = $("adminConfirmActionBtn");
  const btnText = actionBtn?.querySelector(".btn-text");
  if (btnText) btnText.textContent = confirmLabel;
  pendingConfirmAction = onConfirm;
  openModal("adminConfirmModal");
}

$("adminConfirmActionBtn")?.addEventListener("click", async () => {
  if (!pendingConfirmAction || isConfirmRunning) return;
  const btn = $("adminConfirmActionBtn");
  const spinner = btn?.querySelector(".spinner");
  isConfirmRunning = true;
  if (btn) btn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    await pendingConfirmAction();
    closeModal("adminConfirmModal");
  } catch (error) {
    console.error("Admin action error:", error);
    showToast(error.message || "Aksi admin gagal dijalankan.", "error");
  } finally {
    isConfirmRunning = false;
    if (btn) btn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

function renderAdminStats() {
  const s = adminData.stats || {};
  $("statTotalUsers").textContent = s.total_users ?? adminData.users.length;
  $("statBannedUsers").textContent = s.banned_users ?? 0;
  $("statTotalPosts").textContent = s.total_posts ?? adminData.posts.length;
  $("statPostsToday").textContent = s.posts_today ?? 0;
  $("statTotalComments").textContent = s.total_comments ?? adminData.comments.length;
  $("statTotalLikes").textContent = s.total_likes ?? 0;

  $("badgePostsCount").textContent = adminData.posts.length;
  $("badgeCommentsCount").textContent = adminData.comments.length;
  $("badgeUsersCount").textContent = adminData.users.length;
}

function renderAdminPosts() {
  const listEl = $("adminPostsList");
  const emptyEl = $("adminPostsEmpty");
  if (!listEl) return;

  const keyword = ($("adminPostSearch")?.value || "").trim().toLowerCase();
  const typeFilter = $("adminPostTypeFilter")?.value || "all";

  let items = adminData.posts;
  if (typeFilter !== "all") {
    items = items.filter(p => p.media_type === typeFilter);
  }
  if (keyword) {
    items = items.filter(p =>
      safeText(p.username).toLowerCase().includes(keyword) ||
      safeText(p.caption).toLowerCase().includes(keyword)
    );
  }

  listEl.replaceChildren();
  if (items.length === 0) {
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;

  items.forEach(post => {
    const row = document.createElement("div");
    row.className = "admin-row";

    const main = document.createElement("div");
    main.className = "admin-row-main";

    if (post.media_type === "image" && isSafeMediaUrl(post.media_url)) {
      const img = document.createElement("img");
      img.className = "admin-thumb";
      img.src = post.media_url.trim();
      img.alt = "Media postingan";
      img.loading = "lazy";
      main.append(img);
    } else if (post.media_type === "video") {
      const vBadge = document.createElement("div");
      vBadge.className = "admin-thumb";
      vBadge.textContent = "VIDEO";
      main.append(vBadge);
    } else {
      const tBadge = document.createElement("div");
      tBadge.className = "admin-thumb";
      tBadge.textContent = "TEKS";
      main.append(tBadge);
    }

    const info = document.createElement("div");
    info.className = "admin-row-info";

    const titleLine = document.createElement("div");
    titleLine.className = "admin-row-title-line";

    const author = document.createElement("span");
    author.className = "admin-row-author";
    author.textContent = "@" + safeText(post.username || "pengguna");

    const mediaBadge = document.createElement("span");
    mediaBadge.className = "admin-badge admin-badge-media";
    mediaBadge.textContent = (post.media_type || "text").toUpperCase();

    titleLine.append(author, mediaBadge);

    const caption = document.createElement("p");
    caption.className = "admin-row-text";
    caption.textContent = post.caption ? post.caption : "[Tanpa caption]";

    const meta = document.createElement("div");
    meta.className = "admin-row-meta";
    const likesCount = adminData.likesMap.get(post.id) || 0;
    const commentsCount = adminData.commentsCountMap.get(post.id) || 0;
    meta.textContent = `${formatDate(post.created_at)} • ${likesCount} Like • ${commentsCount} Komentar`;

    info.append(titleLine, caption, meta);
    main.append(info);

    const actions = document.createElement("div");
    actions.className = "admin-row-actions";

    const delBtn = document.createElement("button");
    delBtn.className = "btn-delete-post";
    delBtn.type = "button";
    delBtn.textContent = "Hapus";
    delBtn.addEventListener("click", () => {
      openAdminConfirm({
        title: "Hapus Postingan?",
        message: `Hapus postingan milik @${safeText(post.username)} secara permanen beserta file medianya?`,
        confirmLabel: "Hapus Postingan",
        onConfirm: async () => {
          await adminDeletePost(post);
          showToast("Postingan berhasil dihapus oleh Admin.", "success");
          await loadAdminDashboard();
        }
      });
    });

    actions.append(delBtn);
    row.append(main, actions);
    listEl.append(row);
  });
}

function renderAdminComments() {
  const listEl = $("adminCommentsList");
  const emptyEl = $("adminCommentsEmpty");
  if (!listEl) return;

  const keyword = ($("adminCommentSearch")?.value || "").trim().toLowerCase();
  let items = adminData.comments;
  if (keyword) {
    items = items.filter(c =>
      safeText(c.username).toLowerCase().includes(keyword) ||
      safeText(c.text).toLowerCase().includes(keyword)
    );
  }

  listEl.replaceChildren();
  if (items.length === 0) {
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;

  items.forEach(comment => {
    const row = document.createElement("div");
    row.className = "admin-row";

    const main = document.createElement("div");
    main.className = "admin-row-main";

    const avatar = document.createElement("div");
    avatar.className = "avatar-mini";
    const uname = safeText(comment.username || "U");
    renderAvatarElement(avatar, comment.photo_url, uname.charAt(0).toUpperCase(), uname);

    const info = document.createElement("div");
    info.className = "admin-row-info";

    const titleLine = document.createElement("div");
    titleLine.className = "admin-row-title-line";
    const author = document.createElement("span");
    author.className = "admin-row-author";
    author.textContent = "@" + uname;
    titleLine.append(author);

    const text = document.createElement("p");
    text.className = "admin-row-text";
    text.textContent = safeText(comment.text);

    const meta = document.createElement("div");
    meta.className = "admin-row-meta";
    meta.textContent = `${formatDate(comment.created_at)} • Post ID: ${safeText(comment.post_id).slice(0, 8)}...`;

    info.append(titleLine, text, meta);
    main.append(avatar, info);

    const actions = document.createElement("div");
    actions.className = "admin-row-actions";

    const delBtn = document.createElement("button");
    delBtn.className = "btn-delete-post";
    delBtn.type = "button";
    delBtn.textContent = "Hapus";
    delBtn.addEventListener("click", () => {
      openAdminConfirm({
        title: "Hapus Komentar?",
        message: `Hapus komentar milik @${uname} secara permanen?`,
        confirmLabel: "Hapus Komentar",
        onConfirm: async () => {
          await adminDeleteComment(comment.id);
          showToast("Komentar berhasil dihapus.", "success");
          await loadAdminDashboard();
        }
      });
    });

    actions.append(delBtn);
    row.append(main, actions);
    listEl.append(row);
  });
}

function renderAdminUsers() {
  const listEl = $("adminUsersList");
  const emptyEl = $("adminUsersEmpty");
  if (!listEl) return;

  const keyword = ($("adminUserSearch")?.value || "").trim().toLowerCase();
  const statusFilter = $("adminUserStatusFilter")?.value || "all";

  let items = adminData.users;
  if (statusFilter === "active") items = items.filter(u => !u.is_banned && !u.is_admin);
  else if (statusFilter === "banned") items = items.filter(u => u.is_banned);
  else if (statusFilter === "admin") items = items.filter(u => u.is_admin);

  if (keyword) {
    items = items.filter(u =>
      safeText(u.username).toLowerCase().includes(keyword) ||
      safeText(u.email).toLowerCase().includes(keyword)
    );
  }

  listEl.replaceChildren();
  if (items.length === 0) {
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;

  items.forEach(user => {
    const row = document.createElement("div");
    row.className = "admin-row";

    const main = document.createElement("div");
    main.className = "admin-row-main";

    const avatar = document.createElement("div");
    avatar.className = "avatar-mini";
    const uname = safeText(user.username || "U");
    renderAvatarElement(avatar, user.photo_url, uname.charAt(0).toUpperCase(), uname);

    const info = document.createElement("div");
    info.className = "admin-row-info";

    const titleLine = document.createElement("div");
    titleLine.className = "admin-row-title-line";

    const nameEl = document.createElement("span");
    nameEl.className = "admin-row-author";
    nameEl.textContent = "@" + uname;

    const badge = document.createElement("span");
    if (user.is_admin) {
      badge.className = "admin-badge admin-badge-admin";
      badge.textContent = "ADMIN";
    } else if (user.is_banned) {
      badge.className = "admin-badge admin-badge-banned";
      badge.textContent = "DIBLOKIR";
    } else {
      badge.className = "admin-badge admin-badge-active";
      badge.textContent = "AKTIF";
    }

    titleLine.append(nameEl, badge);

    const emailEl = document.createElement("div");
    emailEl.className = "admin-row-sub";
    emailEl.textContent = user.email || "(Email tidak tersedia)";

    const meta = document.createElement("div");
    meta.className = "admin-row-meta";
    meta.textContent = `${user.posts_count || 0} Post • ${user.comments_count || 0} Komentar • ${user.followers_count || 0} Pengikut • Gabung ${formatDate(user.created_at)}`;

    info.append(titleLine, emailEl, meta);
    main.append(avatar, info);

    const actions = document.createElement("div");
    actions.className = "admin-row-actions";

    if (!user.is_admin && currentAdminUser?.id !== user.id) {
      const banBtn = document.createElement("button");
      banBtn.className = "btn-secondary btn-sm";
      banBtn.type = "button";
      banBtn.textContent = user.is_banned ? "Buka Blokir" : "Blokir";
      banBtn.addEventListener("click", () => {
        const nextBanned = !user.is_banned;
        openAdminConfirm({
          title: nextBanned ? "Blokir Pengguna?" : "Buka Blokir Pengguna?",
          message: nextBanned
            ? `Blokir akun @${uname}? Pengguna tidak akan bisa masuk atau membuat postingan/komentar.`
            : `Pulihkan akses akun @${uname}?`,
          confirmLabel: nextBanned ? "Ya, Blokir" : "Ya, Buka Blokir",
          onConfirm: async () => {
            await adminSetUserBan(user.id, nextBanned);
            showToast(nextBanned ? `Akun @${uname} diblokir.` : `Blokir @${uname} dibuka.`, "success");
            await loadAdminDashboard();
          }
        });
      });

      const delUserBtn = document.createElement("button");
      delUserBtn.className = "btn-delete-post";
      delUserBtn.type = "button";
      delUserBtn.textContent = "Hapus Akun";
      delUserBtn.addEventListener("click", () => {
        openAdminConfirm({
          title: "Hapus Akun Permanen?",
          message: `Hapus akun @${uname} (${user.email}) beserta seluruh postingan, media, dan komentarnya? Tindakan ini tidak dapat dibatalkan.`,
          confirmLabel: "Hapus Akun",
          onConfirm: async () => {
            await adminDeleteUser(user);
            showToast(`Akun @${uname} berhasil dihapus permanen.`, "success");
            await loadAdminDashboard();
          }
        });
      });

      actions.append(banBtn, delUserBtn);
    }

    row.append(main, actions);
    listEl.append(row);
  });
}

async function loadAdminDashboard() {
  const storageStatusEl = $("adminStorageStatusText");
  if (storageStatusEl) {
    const bucket = (SUPABASE_CONFIG?.storageBucket || "instalite-media").trim();
    const backupLabel = hasCloudinaryBackupConfig()
      ? "Backup Cloudinary: Aktif"
      : "Backup Cloudinary: Belum diisi (Opsional)";
    storageStatusEl.textContent = `Bucket Supabase: "${bucket}" • ${backupLabel}`;
  }

  adminData = await fetchAdminOverviewData();
  renderAdminStats();
  renderAdminPosts();
  renderAdminComments();
  renderAdminUsers();
}

async function handleAdminSession(user) {
  if (!user) {
    currentAdminUser = null;
    showAdminView("login");
    return;
  }

  currentAdminUser = user;

  try {
    const isAdmin = await checkCurrentUserIsAdmin();
    if (!isAdmin) {
      $("adminDeniedTitle").textContent = "Akses Admin Diperlukan";
      $("adminDeniedDesc").textContent = `Akun ${user.email || ""} belum terdaftar sebagai Admin di tabel app_admins.`;
      showAdminView("denied");
      return;
    }

    $("adminCurrentEmail").textContent = `Masuk sebagai ${user.email || "Admin"}`;
    showAdminView("dashboard");
    await loadAdminDashboard();
  } catch (error) {
    console.error("Admin session check error:", error);
    if (error.code === "ADMIN_SCHEMA_MISSING") {
      $("adminDeniedTitle").textContent = "Setup SQL Admin Belum Dijalankan";
      $("adminDeniedDesc").textContent = "Jalankan backend/admin_schema.sql di Supabase SQL Editor lalu daftarkan email admin Anda.";
      showAdminView("denied");
    } else {
      showToast(getAuthErrorMessage(error), "error");
    }
  }
}

$("adminLoginForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!hasSupabaseConfig()) {
    showToast("Isi konfigurasi Supabase di backend/supabaseClient.js terlebih dahulu.", "warning");
    return;
  }

  const email = $("adminEmail").value.trim();
  const password = $("adminPassword").value;
  const submitBtn = $("adminLoginSubmit");
  const spinner = submitBtn?.querySelector(".spinner");

  if (!email || !password) {
    showToast("Email dan kata sandi wajib diisi.", "warning");
    return;
  }

  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    const data = await signInUser({ email, password });
    try {
      sessionStorage.removeItem("instalite_pending_recovery");
      localStorage.removeItem("instalite_pending_recovery");
    } catch (_) {}
    if (data?.user) {
      await handleAdminSession(data.user);
    }
  } catch (error) {
    console.error("Admin login error:", error);
    showToast(getAuthErrorMessage(error), "error");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
});

const handleAdminLogout = async () => {
  try {
    await signOutUser();
    currentAdminUser = null;
    showAdminView("login");
    showToast("Anda telah keluar dari Panel Admin.", "info");
  } catch (error) {
    showToast("Gagal keluar: " + error.message, "error");
  }
};

$("adminLogoutBtn")?.addEventListener("click", handleAdminLogout);
$("deniedLogoutBtn")?.addEventListener("click", handleAdminLogout);
$("recheckAdminBtn")?.addEventListener("click", async () => {
  if (currentAdminUser) {
    await handleAdminSession(currentAdminUser);
  }
});

$("adminRefreshBtn")?.addEventListener("click", async () => {
  try {
    await loadAdminDashboard();
    showToast("Data dashboard diperbarui.", "success");
  } catch (error) {
    showToast("Gagal memuat ulang data: " + error.message, "error");
  }
});

$("adminPostSearch")?.addEventListener("input", renderAdminPosts);
$("adminPostTypeFilter")?.addEventListener("change", renderAdminPosts);
$("adminCommentSearch")?.addEventListener("input", renderAdminComments);
$("adminUserSearch")?.addEventListener("input", renderAdminUsers);
$("adminUserStatusFilter")?.addEventListener("change", renderAdminUsers);

function isPendingPasswordRecovery() {
  if (/type=recovery/i.test(window.location.href || "")) return true;
  try {
    return (
      sessionStorage.getItem("instalite_pending_recovery") === "1" ||
      localStorage.getItem("instalite_pending_recovery") === "1"
    );
  } catch (_) {
    return false;
  }
}

subscribeAuthState((event, session) => {
  if (event === "SIGNED_OUT" || !session?.user) {
    currentAdminUser = null;
    showAdminView("login");
    return;
  }
  if (event === "PASSWORD_RECOVERY" || isPendingPasswordRecovery()) {
    currentAdminUser = null;
    showAdminView("login");
    return;
  }
  if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
    handleAdminSession(session.user);
  }
});
