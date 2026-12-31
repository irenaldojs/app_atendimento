import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import {
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  isQuotaExceededError,
} from '../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuota: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuota: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const quota = isQuotaExceededError(error);
    let readable = error.message || 'Erro inesperado ao carregar o aplicativo.';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        path?: string;
      };
      if (parsed?.error) {
        readable = parsed.path
          ? `${parsed.error} (coleção: ${parsed.path})`
          : parsed.error;
      }
    } catch {
      // keep raw message
    }
    return {
      hasError: true,
      message: readable,
      isQuota: quota,
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const upgradeUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIREBASE_DATABASE_ID}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base font-bold">
                {this.state.isQuota
                  ? 'Limite diário gratuito do Firestore atingido'
                  : 'Ocorreu um problema de acesso ou conexão'}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed break-words">
                {this.state.isQuota
                  ? 'A cota diária do plano gratuito é renovada à meia-noite (horário do Pacífico). Você também pode consultar ou ampliar o plano no Firebase Console.'
                  : this.state.message}
              </p>
            </div>
          </div>

          {this.state.isQuota && (
            <a
              href={upgradeUrl}
              target="_blank"
              rel="noreferrer"
              className="block w-full text-center px-4 py-2.5 text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl transition-colors"
            >
              Abrir banco de dados no Firebase Console
            </a>
          )}

          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '', isQuota: false });
              window.location.reload();
            }}
            className="w-full h-10 px-4 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Recarregar aplicação</span>
          </button>
        </div>
      </div>
    );
  }
}
