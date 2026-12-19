import { useState } from 'react';

export function ChatImage({ url, label }: { url: string; label?: string }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  if (failed) {
    return (
      <div className="mb-2 text-xs">
        <p>Foto indisponível ou expirada.</p>
        <button
          type="button"
          className="underline"
          onClick={() => {
            setAttempt((value) => value + 1);
            setFailed(false);
          }}
        >
          Tentar carregar novamente
        </button>
      </div>
    );
  }

  return (
    <a href={url} target="_blank" rel="noreferrer" className="block mb-2">
      <img
        key={attempt}
        src={url}
        alt={label || 'Imagem enviada'}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="max-h-60 max-w-full rounded-lg object-contain border border-white/20"
      />
    </a>
  );
}
