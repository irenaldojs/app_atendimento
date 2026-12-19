import { useEffect, useRef, useState } from 'react';

interface BrowserCameraProps {
  onClose: () => void;
  onCapture: (file: File) => void;
  onNativeCamera: () => void;
}

export function BrowserCamera({ onClose, onCapture, onNativeCamera }: BrowserCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    if (photo) return;
    let cancelled = false;
    setReady(false);
    setError('');

    const openCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('A câmera integrada precisa de um navegador compatível e conexão HTTPS.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280, max: 1600 },
            height: { ideal: 960, max: 1600 },
            frameRate: { ideal: 15, max: 24 },
          },
        });
        if (cancelled || !videoRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      } catch (cause) {
        if (cancelled) return;
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setError(
          cause instanceof DOMException && cause.name === 'NotAllowedError'
            ? 'Permita o acesso à câmera nas configurações do navegador.'
            : 'Não foi possível abrir a câmera integrada.'
        );
      }
    };
    void openCamera();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [photo]);

  useEffect(() => {
    if (!photo) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const takePhoto = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight || capturing) return;
    setCapturing(true);
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('canvas');
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) throw new Error('capture');
      setReady(false);
      setPhoto(blob);
    } catch {
      setError('Não foi possível capturar a foto. Tente novamente.');
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3">
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Câmera do chat"
        className="w-full max-w-lg rounded-2xl bg-white p-4 text-slate-900 shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold">Tirar foto</h2>
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm">Fechar</button>
        </div>
        <div className="flex min-h-36 items-center justify-center overflow-hidden rounded-xl bg-slate-950">
          {photo ? (
            previewUrl && <img src={previewUrl} alt="Prévia da foto" className="max-h-[55vh] w-full object-contain" />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              onLoadedData={() => setReady(true)}
              className="max-h-[55vh] w-full object-contain"
            />
          )}
        </div>
        {!photo && !ready && !error && <p role="status" className="mt-2 text-sm">Abrindo câmera…</p>}
        {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onNativeCamera} className="rounded-lg border px-3 py-2 text-sm">
            Usar câmera do celular
          </button>
          {photo ? (
            <>
              <button type="button" onClick={() => setPhoto(null)} className="rounded-lg border px-3 py-2 text-sm">
                Tirar novamente
              </button>
              <button
                type="button"
                onClick={() => onCapture(new File([photo], 'foto-camera.jpg', { type: 'image/jpeg' }))}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white"
              >
                Enviar foto
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!ready || capturing}
              onClick={() => void takePhoto()}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
            >
              Tirar foto
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
