import { MAX_IMAGE_BYTES } from '../shared/mediaLimits';

const TARGET_IMAGE_BYTES = 850_000;

function encodeCanvas(
  canvas: HTMLCanvasElement,
  type: 'image/webp' | 'image/jpeg',
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function decodeImage(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      // Ask the browser for a smaller decoded image on large uploads.
      const bitmap = await createImageBitmap(
        file,
        file.size > MAX_IMAGE_BYTES
          ? { resizeWidth: 1280, resizeQuality: 'low' }
          : undefined
      );
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Some browsers can display formats their bitmap decoder cannot open.
    }
  }

  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('invalid_image'));
      image.src = url;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => {
        image.src = '';
        URL.revokeObjectURL(url);
      },
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export async function compressImageToMax1MB(file: File): Promise<Blob> {
  const image = await decodeImage(file);
  const canvas = document.createElement('canvas');
  try {
    if (!image.width || !image.height) throw new Error('invalid_image');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no_canvas');

    let dimension = Math.min(1920, Math.max(image.width, image.height));
    const qualities = [0.86, 0.76, 0.65, 0.54, 0.42];
    while (dimension >= 1) {
      const scale = dimension / Math.max(image.width, image.height);
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image.source, 0, 0, canvas.width, canvas.height);

      let smallest: Blob | null = null;
      for (const quality of qualities) {
        let blob = await encodeCanvas(canvas, 'image/webp', quality);
        if (!blob || blob.type !== 'image/webp') {
          blob = await encodeCanvas(canvas, 'image/jpeg', quality);
        }
        if (!blob || !['image/webp', 'image/jpeg'].includes(blob.type)) {
          throw new Error('image_encoding_failed');
        }
        if (!smallest || blob.size < smallest.size) smallest = blob;
        if (blob.size <= TARGET_IMAGE_BYTES) return blob;
      }
      if (smallest && smallest.size <= MAX_IMAGE_BYTES) return smallest;
      if (dimension === 1) break;
      const ratio = smallest
        ? Math.min(0.8, Math.sqrt(TARGET_IMAGE_BYTES / smallest.size) * 0.9)
        : 0.65;
      dimension = Math.max(1, Math.floor(dimension * ratio));
    }
    throw new Error('image_too_large');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    image.release();
  }
}
