import React from 'react';
import { CloudRain, Headphones, Sliders, Volume2, VolumeX, X } from 'lucide-react';
import type { AudioMixerSettings } from '../../shared/types';

interface AudioMixerPopoverProps {
  mixer: AudioMixerSettings;
  onChange: (next: Partial<AudioMixerSettings>) => void;
  onClose: () => void;
}

export const AudioMixerPopover: React.FC<AudioMixerPopoverProps> = ({
  mixer,
  onChange,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090604]/75 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="میکسر صدای کافه"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs overflow-hidden rounded-2xl border border-[#D98A36]/40 bg-[#1B130F] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#F5E6D3]/10 bg-[#140E0B] px-4 py-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#F0A94F]" />
            <h2 className="text-sm font-bold text-[#FBF2E3]">میکسر صدای سه‌کاناله</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن میکسر صدا"
            className="rounded-lg p-1 text-[#A99684] hover:text-[#FBF2E3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          <button
            type="button"
            onClick={() => onChange({ muted: !mixer.muted })}
            className={`flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition ${
              mixer.muted
                ? 'border-[#E06D53]/45 bg-[#E06D53]/18 text-[#F89E8A]'
                : 'border-[#2EA87E]/45 bg-[#2EA87E]/15 text-[#75E8BF]'
            }`}
          >
            {mixer.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            {mixer.muted ? 'همه صداها بی‌صدا هستند (کلیک برای وصل)' : 'صدای کافه فعال است'}
          </button>

          <div className="space-y-3.5 text-xs">
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-[#E6D9C7]">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Volume2 className="h-3.5 w-3.5 text-[#F0A94F]" />
                  افکت‌های بازی و کارت قدرت
                </span>
                <span className="font-mono text-[#F0A94F] tabular-nums">
                  {Math.round(mixer.sfx * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(mixer.sfx * 100)}
                onChange={(e) => onChange({ sfx: Number(e.target.value) / 100, muted: false })}
                className="w-full accent-[#D98A36]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-[#E6D9C7]">
                <span className="flex items-center gap-1.5 font-semibold">
                  <CloudRain className="h-3.5 w-3.5 text-[#68B4F2]" />
                  صدای محیط کافه و باران
                </span>
                <span className="font-mono text-[#68B4F2] tabular-nums">
                  {Math.round(mixer.ambience * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(mixer.ambience * 100)}
                onChange={(e) => onChange({ ambience: Number(e.target.value) / 100, muted: false })}
                className="w-full accent-[#5B9BD5]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-[#E6D9C7]">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Headphones className="h-3.5 w-3.5 text-[#56DFAD]" />
                  چت صوتی بازیکنان
                </span>
                <span className="font-mono text-[#56DFAD] tabular-nums">
                  {Math.round(mixer.voice * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(mixer.voice * 100)}
                onChange={(e) => onChange({ voice: Number(e.target.value) / 100 })}
                className="w-full accent-[#2EA87E]"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
