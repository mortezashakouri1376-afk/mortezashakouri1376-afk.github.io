import React, { useState } from 'react';
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Sparkles, X, Zap } from 'lucide-react';

interface InteractiveTutorialModalProps {
  onClose: () => void;
  onStartSoloPractice?: () => void;
}

export const InteractiveTutorialModal: React.FC<InteractiveTutorialModalProps> = ({
  onClose,
  onStartSoloPractice,
}) => {
  const [step, setStep] = useState(0);
  const [didContactDemo, setDidContactDemo] = useState(false);
  const [demoGuessResult, setDemoGuessResult] = useState<'idle' | 'match' | 'miss'>('idle');

  const totalSteps = 4;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090604]/85 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="راهنمای تعاملی بازی کانتکت"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#D98A36]/40 bg-[#1B130F] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#F5E6D3]/10 bg-[#140E0B] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-[#F0A94F]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#FBF2E3]">
                آموزش تعاملی کانتکت در ۴۰ ثانیه
              </h2>
              <p className="text-xs text-[#A99684]">
                گام {step + 1} از {totalSteps}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن آموزش"
            className="rounded-xl border border-[#F5E6D3]/15 bg-[#241A15] p-2 text-[#D6C7B5] hover:text-[#FBF2E3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step progress strip */}
        <div className="grid grid-cols-4 gap-1.5 bg-[#150F0C] px-5 py-2.5">
          {[0, 1, 2, 3].map((i) => (
            <button
              key={i}
              type="button"
              aria-label={`گام ${i + 1}`}
              onClick={() => setStep(i)}
              className={`h-1.5 rounded-full transition ${
                i <= step ? 'bg-[#D98A36]' : 'bg-[#F5E6D3]/15'
              }`}
            />
          ))}
        </div>

        <div className="space-y-4 p-5">
          {step === 0 && (
            <div className="space-y-3">
              <h3 className="font-display text-xl font-bold text-[#F0A94F]">
                ۱. میزبان یک کلمه مخفی انتخاب می‌کند
              </h3>
              <p className="text-sm leading-7 text-[#E6D9C7]">
                در شروع هر راند، میزبان یک کلمه فارسی در ذهن می‌گذارد و فقط{' '}
                <strong className="text-[#FBF2E3]">حرف اول</strong> آن روی میز فاش می‌شود. هدف بقیه
                بازیکنان این است که حرف‌به‌حرف کلمه را فاش کنند و آن را حدس بزنند!
              </p>
              <div className="rounded-xl border border-[#D98A36]/30 bg-[#120D0A] p-4 text-center">
                <p className="text-xs text-[#A99684]">نمایش روی میز برای بازیکنان:</p>
                <div className="mt-2 flex items-center justify-center gap-2">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#D98A36] bg-[#D98A36]/20 font-display text-2xl font-bold text-[#FBF2E3]">
                    پ
                  </span>
                  {['؟', '؟', '؟', '؟', '؟'].map((ch, idx) => (
                    <span
                      key={idx}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#F5E6D3]/12 bg-[#1D1511] text-base text-[#8B7B6B]"
                    >
                      {ch}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-xs text-[#D6C7B5]">
                  مثلاً میزبان کلمه «پروانه» را پنهان کرده و فعلاً فقط حرف «پ» مشخص است.
                </p>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <h3 className="font-display text-xl font-bold text-[#F0A94F]">
                ۲. سرنخ بده و «کانتکت» بزن!
              </h3>
              <p className="text-sm leading-7 text-[#E6D9C7]">
                یک بازیکن کلمه‌ای با همان شروع (مثلاً «پ» ← <strong>پرستو</strong>) انتخاب می‌کند و
                سرنخ می‌فرستد. اگر بازیکن دیگری فکر کرد کلمه را فهمیده، دکمه{' '}
                <strong className="text-[#56DFAD]">کانتکت</strong> را می‌زند تا شمارش معکوس شروع شود!
              </p>
              <div className="rounded-xl border border-[#F5E6D3]/12 bg-[#120D0A] p-4">
                <p className="text-xs text-[#A99684]">سرنخ آزمایشی سارا (شروع با «پ»):</p>
                <p className="mt-1 text-sm font-bold text-[#FBF2E3]">
                  «پرنده مهاجری که خبر آمدن بهار را می‌آورد و زیر سقف لانه می‌سازد»
                </p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDidContactDemo(true)}
                    className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                      didContactDemo
                        ? 'bg-[#2EA87E] text-[#0A1812]'
                        : 'bg-[#D98A36] text-[#140D09] hover:bg-[#E79E4C]'
                    }`}
                  >
                    <Zap className="h-4 w-4" />
                    {didContactDemo ? 'کانتکت زده شد! شمارش ۵ ثانیه‌ای فعال شد' : 'امتحان کن: کانتکت بزن!'}
                  </button>
                  {didContactDemo && <CheckCircle2 className="h-5 w-5 text-[#2EA87E]" />}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <h3 className="font-display text-xl font-bold text-[#F0A94F]">
                ۳. تله‌پاتی هم‌زمان یا دیس‌کانکت میزبان
              </h3>
              <p className="text-sm leading-7 text-[#E6D9C7]">
                در ۵ ثانیه شمارش معکوس، میزبان می‌تواند با حدس زدن کلمه سرنخ آن را{' '}
                <strong className="text-[#F59A86]">دیس‌کانکت</strong> کند. اگر نتواند، هر دو بازیکن
                هم‌زمان کلمه را ثبت می‌کنند. اگر یکی باشد، حرف بعدی کلمه مخفی فاش می‌شود!
              </p>
              <div className="rounded-xl border border-[#F5E6D3]/12 bg-[#120D0A] p-4">
                <p className="text-xs text-[#A99684]">
                  تمرین تله‌پاتی: کلمه سارا برای «پرنده مهاجر بهاری با پ» کدام است؟
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDemoGuessResult('match')}
                    className="rounded-xl border border-[#2EA87E]/40 bg-[#2EA87E]/15 py-2.5 text-sm font-bold text-[#7CE7C1] hover:bg-[#2EA87E]/25"
                  >
                    پرستو
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoGuessResult('miss')}
                    className="rounded-xl border border-[#F5E6D3]/15 bg-[#1D1511] py-2.5 text-sm font-bold text-[#D6C7B5] hover:border-[#E06D53]/50"
                  >
                    پنجره
                  </button>
                </div>
                {demoGuessResult === 'match' && (
                  <p className="mt-2.5 text-xs font-bold text-[#56DFAD]">
                    ✨ تله‌پاتی موفق! حرف دوم کلمه مخفی فاش شد: «پر...» (+۳۰ امتیاز)
                  </p>
                )}
                {demoGuessResult === 'miss' && (
                  <p className="mt-2.5 text-xs font-bold text-[#F59A86]">
                    کلمه‌ها یکی نبود! دوباره روی «پرستو» کلیک کن تا تله‌پاتی موفق را ببینی.
                  </p>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <h3 className="font-display text-xl font-bold text-[#F0A94F]">
                ۴. کارت‌های قدرت کافه و رقابت تیمی
              </h3>
              <p className="text-sm leading-7 text-[#E6D9C7]">
                هر بازیکن در هر راند ۳ کارت تاکتیکی ویژه دارد و در اتاق‌های تیمی می‌توانید با هم‌تیمی
                خود امتیاز کمبوی همکاری بگیرید:
              </p>
              <div className="grid gap-2 text-xs">
                <div className="rounded-xl border border-[#5CC9F5]/30 bg-[#120D0A] p-3">
                  <p className="font-bold text-[#7FD7FA]">❄️ توقف زمان</p>
                  <p className="mt-0.5 text-[#CBBBA9]">
                    ۴ ثانیه به شمارش معکوس کانتکت (یا ۶ ثانیه به سرنخ بلیتز) اضافه می‌کند.
                  </p>
                </div>
                <div className="rounded-xl border border-[#E7B448]/30 bg-[#120D0A] p-3">
                  <p className="font-bold text-[#F4CA6C]">🛡️ سپر کانتکت</p>
                  <p className="mt-0.5 text-[#CBBBA9]">
                    گنبد طلایی روی میز می‌سازد و اولین دیس‌کانکت درست میزبان را خنثی می‌کند!
                  </p>
                </div>
                <div className="rounded-xl border border-[#34C79B]/30 bg-[#120D0A] p-3">
                  <p className="font-bold text-[#6CE2B8]">💡 الهام کافه</p>
                  <p className="mt-0.5 text-[#CBBBA9]">
                    تعداد حروف و حرف پایانی کلمه سرنخ را روی میز فاش می‌کند (یا سرنخ مخفی به میزبان می‌دهد).
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#F5E6D3]/10 bg-[#140E0B] px-5 py-3.5">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="flex items-center gap-1 rounded-xl border border-[#F5E6D3]/15 bg-[#221813] px-3.5 py-2 text-xs font-bold text-[#D6C7B5] disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
            قبلی
          </button>

          <div className="flex items-center gap-2">
            {step === totalSteps - 1 && onStartSoloPractice && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartSoloPractice();
                }}
                className="flex items-center gap-1.5 rounded-xl bg-[#2EA87E] px-4 py-2 text-xs font-bold text-[#0A1812] hover:bg-[#3AC092]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                شروع تمرین با ربات‌ها
              </button>
            )}

            {step < totalSteps - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
                className="flex items-center gap-1 rounded-xl bg-[#D98A36] px-4 py-2 text-xs font-bold text-[#140D09] hover:bg-[#E79E4C]"
              >
                بعدی
                <ChevronLeft className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#D98A36] px-4 py-2 text-xs font-bold text-[#140D09] hover:bg-[#E79E4C]"
              >
                بزن بریم کافه!
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
