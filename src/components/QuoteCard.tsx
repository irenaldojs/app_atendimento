import React from 'react';
import { CarFront, Check, FileText, PencilLine, X } from 'lucide-react';
import { QuoteCardData } from '../types/chat';

interface QuoteCardProps {
  quote: QuoteCardData;
  onAction?: (action: 'aprovado' | 'alteracao' | 'recusado') => void;
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

const STATUS_LABEL: Record<QuoteCardData['status'], string> = {
  pendente: 'Aguardando sua resposta',
  aprovado: 'Orçamento aprovado',
  alteracao: 'Alteração solicitada',
  recusado: 'Orçamento recusado',
};

const STATUS_STYLE: Record<QuoteCardData['status'], string> = {
  pendente: 'text-amber-700 dark:text-amber-300',
  aprovado: 'text-emerald-700 dark:text-emerald-300',
  alteracao: 'text-slate-700 dark:text-slate-300',
  recusado: 'text-rose-700 dark:text-rose-300',
};

export const QuoteCard: React.FC<QuoteCardProps> = ({ quote, onAction }) => {
  const total = quote.items.reduce((acc, item) => acc + item.qty * item.unitPrice, 0);

  return (
    <div className="mt-3 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden text-slate-900 dark:text-slate-100">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {quote.quoteNumber}
          </span>
          {quote.erpCode && (
            <>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {quote.erpCode}
              </span>
            </>
          )}
        </div>
        <span className={`text-xs font-semibold ${STATUS_STYLE[quote.status]}`}>
          {STATUS_LABEL[quote.status]}
        </span>
      </div>

      {quote.vehicleLabel && quote.vehicleLabel !== 'Sem veículo' && (
        <div className="px-4 py-2 bg-slate-100/70 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
          <CarFront className="w-3.5 h-3.5 text-slate-500 dark:text-amber-400 shrink-0" />
          <span className="font-medium truncate">{quote.vehicleLabel}</span>
        </div>
      )}

      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        {quote.items.map((item) => (
          <div
            key={`${quote.quoteNumber}-${item.code}`}
            className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
          >
            <div className="min-w-0">
              <div className="font-medium text-slate-900 dark:text-slate-100">
                {item.description}
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                <span className="font-mono text-[11px]">{item.code}</span>
                <span aria-hidden="true">·</span>
                <span>{item.brand}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Qtd: {item.qty}</span>
              </div>
            </div>
            <div className="text-right shrink-0 font-mono tabular-nums">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {formatBRL(item.qty * item.unitPrice)}
              </div>
              {item.qty > 1 && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatBRL(item.unitPrice)} un.
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="px-4 py-3 bg-white dark:bg-slate-950/70 border-t border-slate-200 dark:border-slate-700 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {quote.validUntil}
          </span>
          <div className="text-right">
            <span className="text-xs text-slate-500 dark:text-slate-400 mr-2">
              Total
            </span>
            <span className="font-mono text-sm font-bold text-slate-900 dark:text-amber-300 tabular-nums">
              {formatBRL(total)}
            </span>
          </div>
        </div>

        {quote.notes && (
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {quote.notes}
          </p>
        )}

        {quote.status === 'pendente' && onAction && (
          <div className="pt-1 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onAction('aprovado')}
              className="flex-1 min-w-[120px] min-h-[40px] px-3 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 text-white dark:text-slate-950 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Aprovar</span>
            </button>
            <button
              type="button"
              onClick={() => onAction('alteracao')}
              className="min-h-[40px] px-3 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PencilLine className="w-3.5 h-3.5" />
              <span>Pedir alteração</span>
            </button>
            <button
              type="button"
              onClick={() => onAction('recusado')}
              className="min-h-[40px] px-3 py-2 bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-rose-950/60 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:text-red-700 dark:hover:text-rose-300 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Recusar</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
