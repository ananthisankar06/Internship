const MAX_INPUT_BYTES = 12 * 1024 * 1024; // 12 MB source photo
const MAX_DATA_URL_LENGTH = 195000; // safely under Firestore rule limit (200,000 chars)

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read this image file. Please try another JPG, PNG, or WebP photo.'));
    };
    img.src = objectUrl;
  });
}

function encodeScaledJpeg(
  img: HTMLImageElement,
  maxEdge: number,
  quality: number
): string {
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || maxEdge) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || maxEdge) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }

  // Paint a clean light backing in case a PNG has transparent pixels
  ctx.fillStyle = '#F8F7F4';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Compresses a restaurant-uploaded food photo into a safe, lightweight JPEG data URI
 * ready to store persistently in Firestore (no extra storage bucket setup required).
 */
export async function compressFoodPhoto(file: File): Promise<string> {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type.toLowerCase()) && !file.type.startsWith('image/')) {
    throw new Error('Please upload a JPG, PNG, or WebP image file.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Please choose a photo smaller than 12 MB.');
  }

  const img = await loadImageElement(file);
  const attempts: Array<{ maxEdge: number; quality: number }> = [
    { maxEdge: 720, quality: 0.78 },
    { maxEdge: 720, quality: 0.64 },
    { maxEdge: 600, quality: 0.56 },
    { maxEdge: 520, quality: 0.48 },
    { maxEdge: 440, quality: 0.42 },
  ];

  for (const { maxEdge, quality } of attempts) {
    const dataUrl = encodeScaledJpeg(img, maxEdge, quality);
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
      return dataUrl;
    }
  }

  throw new Error('Photo could not be compressed small enough. Please pick a simpler or smaller image.');
}

export function isUploadedDataPhoto(url: string): boolean {
  return url.startsWith('data:image/');
}
