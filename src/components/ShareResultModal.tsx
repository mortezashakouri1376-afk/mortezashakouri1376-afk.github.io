import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import type { CafeThemeId, RoundSummary } from '../../shared/types';
import { buildPersianShareSummary, renderShareCardDataUrl } from '../lib/shareCard';

interface ShareResultModalProps {
  summary: RoundSummary;
  roomTitle: string;
  cafeTheme: CafeThemeId;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const ShareResultModal: React.FC<ShareResultModalProps> = ({
  summary,
  roomTitle,
  cafeTheme,
  onClose,
  onToast,
}) => {
  const [imageUrl, setImageUrl] = useState<string>('');
  const [copiedText, setCopiedText] = useState(false);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${summary.roomCode}`
      : `?room=${summary.roomCode}`;

  useEffect(() => {
    const url = renderShareCardDataUrl(summary, roomTitle, cafeTheme);
    setImageUrl(url);
  }, [summary, roomTitle, cafeTheme]);

  const handleDownload = () => {
    if (!imageUrl) return;
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = `contact-${summary.roomCode}-r${summary.roundNumber}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    onToast('کارت تصویر نتیجه بازی ذخیره شد.');
  };

  const handleCopyText = async () => {
    const text = buildPersianShareSummary(summary, roomTitle, inviteUrl);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      onToast('خلاصه فارسی نتیجه در حافظه کپی شد.');
      window.setTimeout(() => setCopiedText(false), 2000);
    } catch {
      onToast('امکان کپی خودکار نبود.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090604]/85 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="کارت اشتراک‌گذاری نتیجه بازی"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#D98A36]/40 bg-[#1B130F] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#F5E6D3]/10 bg-[#140E0B] px-5 py-4">
          <div className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-[#F0A94F]" />
            <h2 className="font-display text-lg font-bold text-[#FBF2E3]">کارت اشتراک‌گذاری نتیجه</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن کارت نتیجه"
            className="rounded-xl border border-[#F5E6D3]/15 bg-[#241A15] p-2 text-[#D6C7B5] hover:text-[#FBF2E3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="overflow-hidden rounded-xl border border-[#D98A36]/30 bg-[#100B08]">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={`کارت نتیجه اتاق ${summary.roomCode}`}
                className="mx-auto max-h-[52vh] w-auto object-contain"
              />
            ) : (
              <div className="flex h-64 items-center justify-center text-xs text-[#A99684]">
                در حال آماده‌سازی پوستر کافه...
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!imageUrl}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#D98A36] py-3 text-xs font-bold text-[#140D09] transition hover:bg-[#E79E4C] disabled:opacity-40"
            >
              <Download className="h-4 w-4" />
              دانلود تصویر PNG
            </button>

            <button
              type="button"
              onClick={handleCopyText}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[#F5E6D3]/18 bg-[#241A15] py-3 text-xs font-bold text-[#FBF2E3] transition hover:border-[#D98A36]/50"
            >
              {copiedText ? <Check className="h-4 w-4 text-[#2EA87E]" /> : <Copy className="h-4 w-4" />}
              {copiedText ? 'کپی شد!' : 'کپی متن و لینک'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
