/**
 * Helper pemilih elemen DOM berdasarkan ID.
 */
export const $ = id => document.getElementById(id);

export function safeText(value) {
  return String(value ?? "");
}

export function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

export function getPostTimestamp(post) {
  if (!post?.created_at) return 0;
  const parsed = Date.parse(post.created_at);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function formatDate(value) {
  if (!value) return "Baru saja";
  const ms = typeof value === "string" ? Date.parse(value) : (value instanceof Date ? value.getTime() : 0);
  if (!ms || Number.isNaN(ms)) return "Baru saja";

  const date = new Date(ms);
  const diffSec = Math.floor((Date.now() - ms) / 1000);

  if (diffSec < 60) return "Baru saja";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m lalu`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}j lalu`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}h lalu`;

  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

export function isSafeMediaUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return true;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
}

export function renderAvatarElement(container, photoURL, initial, username = "Pengguna") {
  if (!container) return;
  if (isSafeMediaUrl(photoURL)) {
    const img = document.createElement("img");
    img.src = photoURL.trim();
    img.alt = ["navAvatar", "bottomTabAvatar", "railAvatar"].includes(container.id) ? "" : safeText(username);
    img.className = "avatar-photo-img";
    img.loading = "lazy";
    container.replaceChildren(img);
  } else {
    container.textContent = initial || "U";
  }
}

export function parseMentionsToHtml(text) {
  if (!text) return "";
  const div = document.createElement("div");
  div.textContent = text;
  const escaped = div.innerHTML;
  return escaped.replace(/(^|[^a-zA-Z0-9_])@([a-zA-Z0-9_.]{3,30})/g, (match, prefix, rawUsername) => {
    const clean = rawUsername.replace(/\.+$/, "");
    const trailingDots = rawUsername.slice(clean.length);
    if (clean.length < 3) return match;
    return `${prefix}<button type="button" class="mention-tag" data-username="${clean}" title="Lihat profil @${clean}">@${clean}</button>${trailingDots}`;
  });
}

/* ==========================================================================
   TOAST NOTIFICATION (TOP CENTER)
   ========================================================================== */
export function showToast(message, type = "info", customTitle = "") {
  const container = $("toastContainer");
  if (!container) return;

  const defaultTitles = {
    success: "Berhasil",
    error: "Terjadi Kesalahan",
    warning: "Perhatian",
    info: "Informasi"
  };

  const icons = {
    success: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
    error: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`,
    warning: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
    info: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`
  };

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;

  const iconEl = document.createElement("div");
  iconEl.className = "toast-icon";
  iconEl.innerHTML = icons[type] || icons.info;

  const bodyEl = document.createElement("div");
  bodyEl.className = "toast-body";

  const titleEl = document.createElement("div");
  titleEl.className = "toast-title";
  titleEl.textContent = customTitle || defaultTitles[type] || "Informasi";

  const msgEl = document.createElement("div");
  msgEl.className = "toast-msg";
  msgEl.textContent = message;

  bodyEl.append(titleEl, msgEl);

  const closeBtn = document.createElement("button");
  closeBtn.className = "toast-close";
  closeBtn.type = "button";
  closeBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
  closeBtn.setAttribute("aria-label", "Tutup Notifikasi");

  toast.append(iconEl, bodyEl, closeBtn);
  container.append(toast);

  const srStatus = $("status");
  if (srStatus) srStatus.textContent = message;

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    toast.classList.add("is-removing");
    setTimeout(() => toast.remove(), 220);
  };

  closeBtn.addEventListener("click", dismiss);
  setTimeout(dismiss, 4500);
}

/* ==========================================================================
   KONTROL MODAL DIALOG
   ========================================================================== */
const MODAL_ANIMATION_DURATION = 220;
let modalCloseHandler = null;

export function openModal(modalId) {
  const modal = $(modalId);
  if (!modal) return;

  if (modal._closeTimer) {
    clearTimeout(modal._closeTimer);
    modal._closeTimer = null;
  }

  modal.classList.remove("is-closing");
  modal.hidden = false;
  modal.removeAttribute("hidden");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  void modal.offsetHeight;

  let rafHandled = false;
  const activate = () => {
    if (rafHandled) return;
    rafHandled = true;
    modal.classList.add("is-open");
  };

  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(activate);
  }
  setTimeout(activate, 40);
}

export function closeModal(modalOrId) {
  const modal = typeof modalOrId === "string" ? $(modalOrId) : modalOrId;
  if (!modal || modal.hidden || modal.classList.contains("is-closing")) return;

  if (modal._closeTimer) {
    clearTimeout(modal._closeTimer);
    modal._closeTimer = null;
  }

  modalCloseHandler?.(modal);

  modal.classList.remove("is-open");
  modal.classList.add("is-closing");
  modal.setAttribute("aria-hidden", "true");

  modal._closeTimer = setTimeout(() => {
    modal.hidden = true;
    modal.setAttribute("hidden", "");
    modal.classList.remove("is-closing");
    modal._closeTimer = null;

    const stillOpen = document.querySelectorAll(".modal-backdrop.is-open:not([hidden])");
    if (stillOpen.length === 0) {
      document.body.style.overflow = "";
    }
  }, MODAL_ANIMATION_DURATION);
}

export function initModalDismissHandlers(onModalClosed) {
  modalCloseHandler = onModalClosed || null;

  let modalMouseDownTarget = null;
  document.addEventListener("mousedown", event => {
    modalMouseDownTarget = event.target;
  });

  document.addEventListener("click", event => {
    const closeTrigger = event.target.closest("[data-close-modal], .modal-close-btn, .modal-close-btn-bottom");
    if (closeTrigger) {
      event.preventDefault();
      const modalId = closeTrigger.getAttribute("data-close-modal");
      if (modalId) {
        closeModal(modalId);
      } else {
        const parentModal = closeTrigger.closest(".modal-backdrop");
        if (parentModal) closeModal(parentModal);
      }
      return;
    }

    if (event.target.classList.contains("modal-backdrop") && modalMouseDownTarget === event.target) {
      closeModal(event.target);
    }
  });

  window.addEventListener("keydown", event => {
    if (event.key === "Escape" || event.key === "Esc") {
      const openModals = Array.from(document.querySelectorAll(".modal-backdrop.is-open:not([hidden])"));
      if (openModals.length > 0) {
        closeModal(openModals[openModals.length - 1]);
      }
    }
  });
}

/* ==========================================================================
   TOGGLE VISIBILITAS KATA SANDI
   ========================================================================== */
export function bindPasswordVisibilityToggle(inputId, btnId) {
  $(btnId)?.addEventListener("click", () => {
    const pwd = $(inputId);
    const btn = $(btnId);
    if (!pwd || !btn) return;
    if (pwd.type === "password") {
      pwd.type = "text";
      btn.textContent = "Sembunyikan";
    } else {
      pwd.type = "password";
      btn.textContent = "Lihat";
    }
  });
}

export function resetPasswordFieldState(inputId, btnId) {
  const pwd = $(inputId);
  const btn = $(btnId);
  if (pwd) {
    pwd.value = "";
    pwd.type = "password";
  }
  if (btn) btn.textContent = "Lihat";
}
