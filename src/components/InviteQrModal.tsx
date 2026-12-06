import React, { useMemo, useState } from 'react';
import { Check, Copy, Link2, QrCode, X } from 'lucide-react';
import { generateQrMatrix } from '../lib/qr';

interface InviteQrModalProps {
  roomCode: string;
  roomTitle: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const InviteQrModal: React.FC<InviteQrModalProps> = ({
  roomCode,
  roomTitle,
  onClose,
  onToast,
}) => {
  const [copiedMode, setCopiedMode] = useState<'none' | 'link' | 'code'>('none');

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${roomCode}`
      : `?room=${roomCode}`;

  const qr = useMemo(() => generateQrMatrix(inviteUrl), [inviteUrl]);
  const quietZone = 3;
  const viewBoxSize = qr.size + quietZone * 2;

  const copyText = async (text: string, mode: 'link' | 'code', msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      onToast(msg);
      window.setTimeout(() => setCopiedMode('none'), 2000);
    } catch {
      onToast('امکان کپی خودکار در این مرورگر نبود.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090604]/85 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="دعوت سریع و کد QR اتاق"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#D98A36]/40 bg-[#1B130F] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#F5E6D3]/10 bg-[#140E0B] px-5 py-4">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-[#F0A94F]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#FBF2E3]">دعوت به میز کافه</h2>
              <p className="text-xs text-[#A99684]">{roomTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره دعوت"
            className="rounded-xl border border-[#F5E6D3]/15 bg-[#241A15] p-2 text-[#D6C7B5] hover:text-[#FBF2E3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-center">
          <div className="mx-auto inline-block rounded-2xl border-2 border-[#D98A36]/55 bg-[#FBF2E3] p-3 shadow-lg">
            <svg
              viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
              className="h-48 w-48"
              role="img"
              aria-label={`کد QR ورود به اتاق ${roomCode}`}
            >
              <rect width={viewBoxSize} height={viewBoxSize} fill="#FBF2E3" />
              {qr.modules.map((row, r) =>
                row.map((dark, c) =>
                  dark ? (
                    <rect
                      key={`${r}-${c}`}
                      x={c + quietZone}
                      y={r + quietZone}
                      width={1.03}
                      height={1.03}
                      fill="#1A120E"
                    />
                  ) : null
                )
              )}
            </svg>
          </div>

          <div className="rounded-xl border border-[#F5E6D3]/12 bg-[#120D0A] px-4 py-3">
            <p className="text-[11px] text-[#A99684]">کد ورود چهارحرفی اتاق</p>
            <p className="mt-1 font-mono text-2xl font-black tracking-[0.28em] text-[#F0A94F] tabular-nums" dir="ltr">
              {roomCode}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => copyText(inviteUrl, 'link', 'لینک دعوت مستقیم کپی شد.')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#D98A36] py-2.5 text-xs font-bold text-[#140D09] hover:bg-[#E79E4C]"
            >
              {copiedMode === 'link' ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
              {copiedMode === 'link' ? 'کپی شد!' : 'کپی لینک دعوت'}
            </button>
            <button
              type="button"
              onClick={() => copyText(roomCode, 'code', `کد اتاق ${roomCode} کپی شد.`)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[#F5E6D3]/18 bg-[#241A15] py-2.5 text-xs font-bold text-[#FBF2E3] hover:border-[#D98A36]/50"
            >
              {copiedMode === 'code' ? <Check className="h-4 w-4 text-[#2EA87E]" /> : <Copy className="h-4 w-4" />}
              {copiedMode === 'code' ? 'کپی شد!' : 'کپی کد اتاق'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
