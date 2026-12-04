import React from 'react';
import { BookOpen } from 'lucide-react';

const STEPS = [
  {
    num: '۰۱',
    title: 'انتخاب کلمه مخفی توسط میزبان',
    body: 'میزبان یک کلمه فارسی (یا پیشنهاد هوشمند از دسته‌بندی انتخابی) ثبت می‌کند. تنها حرف اول کلمه برای همه بازیکنان روی میز فاش می‌شود.',
  },
  {
    num: '۰۲',
    title: 'ارسال سرنخ هوشمندانه',
    body: 'بازیکنان کلمه‌ای پیدا می‌کنند که با حروف فاش‌شده شروع شود (مثلاً با «پـ»: «پروانه») و راهنمایی مبهمی می‌نویسند تا بقیه حدس بزنند ولی میزبان متوجه نشود.',
  },
  {
    num: '۰۳',
    title: 'کانتکت و شمارش معکوس',
    body: 'هر بازیکنی که منظور سرنخ را فهمید دکمه «کانتکت!» را می‌زند. کمان انرژی سه‌بعدی روی میز وصل می‌شود و شمارش معکوس ۵ ثانیه‌ای (یا ۳ ثانیه در حالت بلیتز) آغاز می‌گردد.',
  },
  {
    num: '۰۴',
    title: 'فرصت دیس‌کانکت میزبان',
    body: 'میزبان در مهلت شمارش معکوس می‌تواند کلمه منظور آن‌ها را حدس بزند. اگر درست بگوید، سرنخ می‌سوزد و +۱۵ امتیاز می‌گیرد.',
  },
  {
    num: '۰۵',
    title: 'تله‌پاتی همزمان و امتیازدهی',
    body: 'اگر میزبان نتوانست دیس‌کانکت کند، طراح سرنخ و کانتکت‌زننده کلمه خود را همزمان ثبت می‌کنند. در صورت یکسان بودن، هر دو +۲۰ امتیاز می‌گیرند و حرف بعدی کلمه مخفی فاش می‌شود!',
  },
];

export const RulesView: React.FC = () => {
  return (
    <section className="mx-auto mt-6 max-w-3xl rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/94 p-6 sm:p-8">
      <div className="flex items-center gap-3 border-b border-[#D98A36]/15 pb-4">
        <BookOpen className="h-6 w-6 text-[#F0A94F]" />
        <div>
          <h2 className="font-display text-2xl text-[#F5EDE3]">راهنمای بازی کانتکت</h2>
          <p className="text-xs text-[#A3917E]">
            پنج قدم ساده برای تسلط به دورهمی تله‌پاتی کلمات
          </p>
        </div>
      </div>

      <div className="mt-5 divide-y divide-[#F5EDE3]/8">
        {STEPS.map((step) => (
          <div key={step.num} className="flex items-start gap-4 py-4">
            <span className="font-display text-2xl text-[#D98A36] tabular-nums shrink-0">
              {step.num}
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#F5EDE3]">{step.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#D6C7B5]">{step.body}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
