const AVATAR_SIZE = 128;
const MAX_AVATAR_BYTES = 32 * 1024;

export class AvatarCropError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AvatarCropError";
  }
}

type DecodedSource = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

async function decodeImage(file: File): Promise<DecodedSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement decoding
    }
  }

  return new Promise<DecodedSource>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new AvatarCropError("无法读取该图片，请换一张重试"));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: "image/webp" | "image/jpeg",
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

export async function compressAvatarFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) {
    throw new AvatarCropError("请选择图片文件（PNG、JPEG、WebP 或 GIF）");
  }

  const decoded = await decodeImage(file);
  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new AvatarCropError("图片尺寸无效，请换一张重试");
    }

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new AvatarCropError("当前浏览器不支持图片处理，请改用头像链接");
    }

    const side = Math.min(decoded.width, decoded.height);
    const sx = (decoded.width - side) / 2;
    const sy = (decoded.height - side) / 2;
    ctx.drawImage(decoded.source, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

    const attempts: Array<{ mime: "image/webp" | "image/jpeg"; quality: number; ext: string }> = [
      { mime: "image/webp", quality: 0.82, ext: "webp" },
      { mime: "image/webp", quality: 0.65, ext: "webp" },
      { mime: "image/jpeg", quality: 0.82, ext: "jpg" },
      { mime: "image/jpeg", quality: 0.65, ext: "jpg" },
    ];

    for (const attempt of attempts) {
      const blob = await canvasToBlob(canvas, attempt.mime, attempt.quality);
      if (blob && blob.type === attempt.mime && blob.size > 0 && blob.size <= MAX_AVATAR_BYTES) {
        return new File([blob], `avatar.${attempt.ext}`, { type: attempt.mime });
      }
    }

    throw new AvatarCropError("压缩后图片仍超过 32 KB，请换一张更简洁的图片");
  } finally {
    decoded.cleanup();
  }
}
