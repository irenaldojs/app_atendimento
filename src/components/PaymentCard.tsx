import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Lock,
  QrCode,
} from 'lucide-react';
import { PaymentCardData } from '../types/chat';

interface PaymentCardProps {
  payment: PaymentCardData;
  mode?: 'client' | 'attendant';
  onConfirmPayment?: (details: {
    installments?: number;
    transactionId: string;
  }) => void;
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length >= 3) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return digits;
}

/**
 * Generates a deterministic 21x21 QR-like matrix SVG from the Pix payload string
 * so no external image URL is ever needed.
 */
function buildQrCells(seedText: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array(size).fill(false)
  );

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isInner;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (Math.abs(hash) % 10) < 5;
    }
  }

  return grid;
}

export const PaymentCard: React.FC<PaymentCardProps> = ({
  payment,
  mode = 'client',
  onConfirmPayment,
}) => {
  const [copied, setCopied] = useState(false);
  const [cardNumber, setCardNumber] = useState('4532 8910 2201 8842');
  const [cardHolder, setCardHolder] = useState('');
  const [expiry, setExpiry] = useState('08/29');
  const [cvv, setCvv] = useState('412');
  const [installments, setInstallments] = useState<number>(1);
  const [error, setError] = useState('');

  const qrCells = useMemo(
    () => buildQrCells(payment.pixCode || payment.orderCode),
    [payment.pixCode, payment.orderCode]
  );

  const handleCopyPix = async () => {
    if (!payment.pixCode) return;
    try {
      await navigator.clipboard.writeText(payment.pixCode);
    } catch {
      // clipboard fallback
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCreditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 13) {
      setError('Informe um número de cartão válido.');
      return;
    }
    if (!cardHolder.trim()) {
      setError('Informe o nome impresso no cartão.');
      return;
    }
    if (expiry.length < 5 || cvv.replace(/\D/g, '').length < 3) {
      setError('Confira a validade (MM/AA) e o CVV do cartão.');
      return;
    }
    setError('');
    const txId = `CRD-${Math.floor(100000 + Math.random() * 900000)}`;
    onConfirmPayment?.({ installments, transactionId: txId });
  };

  const handlePixConfirm = () => {
    const txId = `PIX-${Math.floor(100000 + Math.random() * 900000)}`;
    onConfirmPayment?.({ transactionId: txId });
  };

  if (payment.status === 'pago') {
    return (
      <div className="mt-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 rounded-xl p-4 text-slate-900 dark:text-slate-100 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Pagamento confirmado</span>
          </div>
          <span className="font-mono text-xs font-semibold text-emerald-900 dark:text-emerald-200 tabular-nums">
            {payment.orderCode}
          </span>
        </div>

        <div className="text-xs text-slate-700 dark:text-slate-200 space-y-1 pt-1.5 border-t border-emerald-200/80 dark:border-emerald-800/80">
          <div className="flex justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-400">Forma:</span>
            <span className="font-medium">
              {payment.method === 'pix'
                ? 'Pix instantâneo'
                : `Cartão de crédito (${payment.installments || 1}x)`}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-400">Valor pago:</span>
            <span className="font-mono font-bold tabular-nums">
              {formatBRL(payment.amount)}
            </span>
          </div>
          {payment.transactionId && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Comprovante:</span>
              <span className="font-mono text-[11px] tabular-nums">
                {payment.transactionId}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'attendant') {
    return (
      <div className="mt-3 bg-amber-50/90 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-xl p-4 text-slate-900 dark:text-slate-100 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 font-semibold text-xs">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Efetuando pagamento</span>
          </div>
          <span className="font-mono text-xs font-semibold text-amber-900 dark:text-amber-200 tabular-nums">
            {payment.orderCode}
          </span>
        </div>

        <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1 pt-1.5 border-t border-amber-200/80 dark:border-amber-800/80">
          <div className="flex justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-400">Forma escolhida:</span>
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {payment.method === 'pix' ? 'Pix' : 'Cartão de crédito'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-400">Valor:</span>
            <span className="font-mono font-bold text-slate-900 dark:text-amber-300 tabular-nums">
              {formatBRL(payment.amount)}
            </span>
          </div>
        </div>

        <p className="text-[11px] text-amber-900/90 dark:text-amber-200/90 pt-1">
          Aguardando o cliente concluir o pagamento no chat para seguir com o pedido.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 bg-slate-50 border border-slate-200 rounded-xl overflow-hidden text-slate-900">
      <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
          {payment.method === 'pix' ? (
            <QrCode className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <CreditCard className="w-4 h-4 text-slate-800 shrink-0" />
          )}
          <span>
            {payment.method === 'pix'
              ? 'Pagamento via Pix'
              : 'Pagamento com Cartão de Crédito'}
          </span>
        </div>
        <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
          {formatBRL(payment.amount)}
        </span>
      </div>

      {payment.method === 'pix' ? (
        <div className="p-4 space-y-3.5">
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="bg-white p-2.5 border border-slate-200 rounded-xl shrink-0">
              <svg
                width="105"
                height="105"
                viewBox="0 0 21 21"
                role="img"
                aria-label="QR Code Pix"
                className="block"
              >
                <rect width="21" height="21" fill="#ffffff" />
                {qrCells.map((row, r) =>
                  row.map(
                    (filled, c) =>
                      filled && (
                        <rect
                          key={`${r}-${c}`}
                          x={c}
                          y={r}
                          width="1"
                          height="1"
                          fill="#0f172a"
                        />
                      )
                  )
                )}
              </svg>
            </div>

            <div className="flex-1 min-w-0 space-y-2 text-xs w-full">
              <div className="text-slate-600">
                Pedido <span className="font-mono font-semibold text-slate-900">{payment.orderCode}</span> · Válido por 30 min
              </div>
              <div className="p-2 bg-white border border-slate-200 rounded-lg font-mono text-[11px] text-slate-600 break-all line-clamp-2">
                {payment.pixCode}
              </div>
              <button
                type="button"
                onClick={handleCopyPix}
                className="w-full min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Código Pix copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar Pix Copia e Cola</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={handlePixConfirm}
            className="w-full min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            Já fiz o Pix · Confirmar pagamento
          </button>
        </div>
      ) : (
        <form onSubmit={handleCreditSubmit} className="p-4 space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Número do cartão
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={cardNumber}
              onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
              placeholder="0000 0000 0000 0000"
              className="w-full h-10 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Nome impresso no cartão
            </label>
            <input
              type="text"
              value={cardHolder}
              onChange={(e) => setCardHolder(e.target.value)}
              placeholder="COMO ESTÁ NO CARTÃO"
              className="w-full h-10 px-3 text-xs uppercase bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Validade
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={expiry}
                onChange={(e) => setExpiry(formatExpiry(e.target.value))}
                placeholder="MM/AA"
                className="w-full h-10 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                CVV
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={cvv}
                onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="123"
                className="w-full h-10 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Parcelamento
            </label>
            <select
              value={installments}
              onChange={(e) => setInstallments(Number(e.target.value))}
              className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}x de {formatBRL(payment.amount / n)} sem juros
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p className="text-[11px] font-medium text-red-600" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Pagar {formatBRL(payment.amount)}</span>
          </button>
        </form>
      )}
    </div>
  );
};
