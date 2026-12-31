import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../firebase';
import { compressImageToMax1MB } from './imageOptimization';

export interface PhotoUploadResult {
  imageUrl: string;
  storageProvider: 'firebase_storage' | 'server_fallback';
  sizeBytes: number;
}

function sanitizePathSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'chat';
}

/**
 * Compresses the photo on the client and uploads it to Firebase Cloud Storage
 * (chats/{chatId}/images/{id}.jpg). If Firebase Storage is not yet enabled on
 * a strict Spark (no-billing) project, transparently falls back to the local
 * Express media upload endpoint so photo attachments never break.
 */
export async function uploadChatPhotoToFirebase(
  chatId: string,
  file: File
): Promise<PhotoUploadResult> {
  const optimized = await compressImageToMax1MB(file);
  const safeChatId = sanitizePathSegment(chatId);
  const fileId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const ext = optimized.type === 'image/png' ? 'png' : 'jpg';
  const storagePath = `chats/${safeChatId}/images/${fileId}.${ext}`;

  try {
    const fileRef = ref(storage, storagePath);
    const snapshot = await uploadBytes(fileRef, optimized, {
      contentType: optimized.type || 'image/jpeg',
      customMetadata: {
        chatId: safeChatId,
      },
    });
    const imageUrl = await getDownloadURL(snapshot.ref);
    return {
      imageUrl,
      storageProvider: 'firebase_storage',
      sizeBytes: optimized.size,
    };
  } catch (storageError) {
    console.warn(
      'Firebase Storage unavailable (enable Storage in Firebase Console for cloud bucket); falling back to Express media upload:',
      storageError
    );

    const res = await fetch(
      `/api/chats/${encodeURIComponent(chatId)}/image`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Mime-Type': optimized.type || 'image/jpeg',
        },
        body: optimized,
      }
    );

    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(
        err.error ||
          'Não foi possível enviar a foto. Verifique a conexão e tente novamente.'
      );
    }

    const data = (await res.json()) as { url?: string; imageUrl?: string };
    const resolvedUrl = data.url || data.imageUrl;
    if (!resolvedUrl) {
      throw new Error('Resposta de upload sem URL da imagem.');
    }
    return {
      imageUrl: resolvedUrl,
      storageProvider: 'server_fallback',
      sizeBytes: optimized.size,
    };
  }
}
