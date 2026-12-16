import {
  supabase,
  SUPABASE_CONFIG,
  CLOUDINARY_BACKUP_CONFIG,
  hasCloudinaryBackupConfig
} from "./supabaseClient.js";

export const ALLOWED_PROFILE_PHOTO = {
  extensions: [".jpg", ".jpeg", ".png", ".webp"],
  mimeTypes: ["image/jpeg", "image/jpg", "image/png", "image/webp"],
  maxSize: 5 * 1024 * 1024,
  label: "JPG/JPEG/PNG/WebP (maksimal 5 MB)"
};

export const ALLOWED_MEDIA = {
  images: {
    extensions: [".jpg", ".jpeg", ".png", ".webp"],
    mimeTypes: ["image/jpeg", "image/jpg", "image/png", "image/webp"],
    maxSize: 10 * 1024 * 1024,
    label: "JPG/JPEG/PNG/WebP (maksimal 10 MB)"
  },
  videos: {
    extensions: [".mp4", ".mov", ".webm"],
    mimeTypes: ["video/mp4", "video/quicktime", "video/webm"],
    maxSize: 50 * 1024 * 1024,
    label: "MP4/MOV/WebM (maksimal 50 MB)"
  }
};

export function normalizeMimeType(mime) {
  return String(mime || "").toLowerCase().split(";")[0].trim();
}

export function isVideoFile(file) {
  if (!file) return false;
  const mime = normalizeMimeType(file.type);
  const name = (file.name || "").toLowerCase();
  return mime.startsWith("video/") || name.endsWith(".mp4") || name.endsWith(".mov") || name.endsWith(".webm");
}

/**
 * Validasi file foto profil sebelum diunggah.
 */
export function validateProfilePhotoFile(file) {
  const fileName = file?.name || "";
  const lastDot = fileName.lastIndexOf(".");
  const ext = lastDot !== -1 ? fileName.slice(lastDot).toLowerCase() : "";
  const mime = normalizeMimeType(file?.type);

  if (!ALLOWED_PROFILE_PHOTO.extensions.includes(ext) || (mime && !ALLOWED_PROFILE_PHOTO.mimeTypes.includes(mime))) {
    return { valid: false, message: "Format foto tidak didukung. Gunakan file JPG, JPEG, PNG, atau WebP." };
  }

  if (file.size > ALLOWED_PROFILE_PHOTO.maxSize) {
    return { valid: false, message: "Ukuran foto profil melebihi batas maksimal 5 MB." };
  }

  return { valid: true };
}

/**
 * Validasi file foto atau video postingan sebelum diunggah.
 */
export function validateMediaFile(file) {
  const fileName = file.name || "";
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot === -1) {
    return { valid: false, message: "File tidak memiliki ekstensi. Gunakan JPG, PNG, WebP, MP4, MOV, atau WebM." };
  }

  const ext = fileName.slice(lastDot).toLowerCase();
  const mime = normalizeMimeType(file.type);

  const isImageExt = ALLOWED_MEDIA.images.extensions.includes(ext);
  const isVideoExt = ALLOWED_MEDIA.videos.extensions.includes(ext);

  if (!isImageExt && !isVideoExt) {
    return { valid: false, message: "Format tidak didukung. Gunakan JPG, PNG, WebP, MP4, MOV, atau WebM." };
  }

  if (isImageExt) {
    if (mime && !ALLOWED_MEDIA.images.mimeTypes.includes(mime)) {
      return { valid: false, message: "Tipe file gambar tidak valid. Gunakan file JPG, PNG, atau WebP." };
    }
    if (file.size > ALLOWED_MEDIA.images.maxSize) {
      return { valid: false, message: "Ukuran file foto melebihi batas maksimal 10 MB." };
    }
    return { valid: true, mediaType: "image" };
  }

  if (isVideoExt) {
    if (mime && !ALLOWED_MEDIA.videos.mimeTypes.includes(mime)) {
      return { valid: false, message: "Tipe file video tidak valid. Gunakan file video MP4, MOV, atau WebM." };
    }
    if (file.size > ALLOWED_MEDIA.videos.maxSize) {
      return { valid: false, message: "Ukuran file video melebihi batas maksimal 50 MB." };
    }
    return { valid: true, mediaType: "video" };
  }

  return { valid: false, message: "File tidak memenuhi syarat." };
}

/**
 * Mengompres gambar agar hemat kuota Supabase Storage (1 GB).
 */
export async function compressImageToBlob(file, { maxDimension = 1440, maxBytes = 650 * 1024 } = {}) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("File gambar rusak atau tidak dapat dibaca browser."));
      image.src = objectUrl;
    });

    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;
    if (!srcWidth || !srcHeight) {
      throw new Error("Dimensi gambar tidak valid.");
    }

    if (file.size <= maxBytes && Math.max(srcWidth, srcHeight) <= maxDimension) {
      return { blob: file, ext: "jpg", contentType: normalizeMimeType(file.type) || "image/jpeg" };
    }

    const baseRatio = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
    const scaleSteps = [1, 0.8, 0.65];
    const qualitySteps = [0.86, 0.75, 0.62];

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { blob: file, ext: "jpg", contentType: normalizeMimeType(file.type) || "image/jpeg" };
    }

    let lastBlob = null;
    for (const scale of scaleSteps) {
      const targetWidth = Math.max(1, Math.round(srcWidth * baseRatio * scale));
      const targetHeight = Math.max(1, Math.round(srcHeight * baseRatio * scale));
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      for (const quality of qualitySteps) {
        const blob = await new Promise(res => canvas.toBlob(res, "image/jpeg", quality));
        if (blob) {
          lastBlob = blob;
          if (blob.size <= maxBytes) {
            return { blob, ext: "jpg", contentType: "image/jpeg" };
          }
        }
      }
    }

    return {
      blob: lastBlob || file,
      ext: lastBlob ? "jpg" : "bin",
      contentType: lastBlob ? "image/jpeg" : (normalizeMimeType(file.type) || "application/octet-stream")
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function uploadToCloudinaryBackup(file, onProgress) {
  const cloudName = (CLOUDINARY_BACKUP_CONFIG?.cloudName || "").trim();
  const uploadPreset = (CLOUDINARY_BACKUP_CONFIG?.uploadPreset || "").trim();
  if (!cloudName || !uploadPreset) {
    throw new Error("Backup Cloudinary belum dikonfigurasi.");
  }

  const resourceType = isVideoFile(file) ? "video" : "image";
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`;

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", uploadPreset);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = event => {
        if (event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
    }

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          resolve({
            url: data.secure_url,
            path: "",
            mediaType: resourceType
          });
        } else {
          reject(new Error(data?.error?.message || `HTTP ${xhr.status}`));
        }
      } catch {
        reject(new Error("Gagal membaca respon backup Cloudinary."));
      }
    };

    xhr.onerror = () => reject(new Error("Gagal terhubung ke backup Cloudinary."));
    xhr.send(formData);
  });
}

/**
 * Mengunggah foto/video ke Supabase Storage dengan fallback otomatis ke Cloudinary.
 */
export async function uploadMediaAsset(userId, file, { isProfilePhoto = false, onProgress } = {}) {
  if (!supabase || !userId) {
    throw new Error("Sesi Supabase belum aktif.");
  }

  const bucket = (SUPABASE_CONFIG?.storageBucket || "instalite-media").trim();
  const isVideo = isVideoFile(file);
  let uploadBody = file;
  let contentType = normalizeMimeType(file.type) || (isVideo ? "video/mp4" : "image/jpeg");
  const rawExt = (file.name || "").split(".").pop()?.toLowerCase() || (isVideo ? "mp4" : "jpg");
  let ext = rawExt.replace(/[^a-z0-9]/g, "") || (isVideo ? "mp4" : "jpg");

  onProgress?.(15);

  if (!isVideo) {
    const compressed = await compressImageToBlob(file, {
      maxDimension: isProfilePhoto ? 512 : 1440,
      maxBytes: isProfilePhoto ? 220 * 1024 : 650 * 1024
    });
    uploadBody = compressed.blob;
    contentType = compressed.contentType;
    if (compressed.ext && compressed.ext !== "bin") ext = compressed.ext;
  }

  onProgress?.(45);

  const folder = isProfilePhoto ? "avatars" : "posts";
  const randomTag = Math.random().toString(36).slice(2, 8);
  const objectPath = `${userId}/${folder}/${Date.now()}_${randomTag}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(objectPath, uploadBody, {
      contentType,
      cacheControl: "3600",
      upsert: false
    });

  if (uploadError) {
    if (hasCloudinaryBackupConfig()) {
      return uploadToCloudinaryBackup(uploadBody instanceof File ? uploadBody : file, onProgress);
    }
    throw new Error(
      uploadError.message.includes("Bucket not found")
        ? `Bucket "${bucket}" belum dibuat. Jalankan backend/supabase_schema.sql di SQL Editor Supabase.`
        : uploadError.message
    );
  }

  const { data: pubData } = supabase.storage.from(bucket).getPublicUrl(objectPath);
  onProgress?.(100);

  if (!pubData?.publicUrl) {
    throw new Error("Gagal mendapatkan URL publik media dari Supabase Storage.");
  }

  return {
    url: pubData.publicUrl,
    path: objectPath,
    mediaType: isVideo ? "video" : "image"
  };
}

/**
 * Menghapus file lama di Supabase Storage agar kuota tetap efisien.
 */
export async function deleteStoragePaths(paths) {
  if (!supabase) return;
  const cleanPaths = (paths || []).filter(p => typeof p === "string" && p.trim().length > 0);
  if (cleanPaths.length === 0) return;

  const bucket = (SUPABASE_CONFIG?.storageBucket || "instalite-media").trim();
  const { error } = await supabase.storage.from(bucket).remove(cleanPaths);
  if (error) {
    console.warn("Storage cleanup notice:", error.message);
  }
}
