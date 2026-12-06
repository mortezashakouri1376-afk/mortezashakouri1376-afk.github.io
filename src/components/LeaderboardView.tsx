import React, { useEffect, useState } from 'react';
import { Award, History, LogIn, RefreshCw, Trophy } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  fetchLeaderboard,
  fetchUserMatches,
  type MatchHistoryRecord,
  type PublicPlayerProfile,
} from '../lib/firebase';
import { WORD_CATEGORIES } from '../../shared/types';
import { calculateLevelFromXp } from '../../shared/progression';

interface LeaderboardViewProps {
  activeSection: 'leaderboard' | 'history';
  firebaseUser: User | null;
  onSignInGoogle: () => void;
}

const MODE_LABELS: Record<string, string> = {
  classic: 'کلاسیک',
  blitz: 'سرعتی بلیتز',
  category: 'موضوعی',
};

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  activeSection,
  firebaseUser,
  onSignInGoogle,
}) => {
  const [leaders, setLeaders] = useState<PublicPlayerProfile[]>([]);
  const [matches, setMatches] = useState<MatchHistoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (activeSection === 'leaderboard') {
        const list = await fetchLeaderboard(25);
        setLeaders(list);
      } else if (firebaseUser) {
        const list = await fetchUserMatches(firebaseUser.uid);
        setMatches(list);
      }
    } catch {
      setErrorMsg('امکان بارگذاری اطلاعات از پایگاه داده وجود نداشت.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, firebaseUser?.uid]);

  if (activeSection === 'history' && !firebaseUser) {
    return (
      <section className="mx-auto mt-10 max-w-2xl rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/94 p-10 text-center">
        <History className="mx-auto h-10 w-10 text-[#D98A36]" />
        <h2 className="mt-4 font-display text-3xl text-[#F5EDE3]">تاریخچه بازی‌های اخیر شما</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#D6C7B5]">
          برای ذخیره خودکار امتیازات، رکوردهای کانتکت و مرور تاریخچه بازی‌ها، با حساب گوگل خود وارد شوید.
        </p>
        <button
          type="button"
          onClick={onSignInGoogle}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#D98A36] px-6 py-3 text-sm font-bold text-[#120E0C] transition-colors hover:bg-[#F0A94F]"
        >
          <LogIn className="h-4 w-4" />
          <span>ورود با حساب گوگل</span>
        </button>
      </section>
    );
  }

  return (
    <section className="mx-auto mt-6 max-w-4xl rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/94 p-6">
      <div className="flex items-center justify-between gap-4 border-b border-[#D98A36]/15 pb-4">
        <div className="flex items-center gap-3">
          {activeSection === 'leaderboard' ? (
            <Trophy className="h-6 w-6 text-[#F0A94F]" />
          ) : (
            <Award className="h-6 w-6 text-[#F0A94F]" />
          )}
          <div>
            <h2 className="font-display text-2xl text-[#F5EDE3]">
              {activeSection === 'leaderboard' ? 'جدول برترین‌های کافه کانتکت' : 'تاریخچه بازی‌های اخیر من'}
            </h2>
            <p className="text-xs text-[#A3917E]">
              {activeSection === 'leaderboard'
                ? 'رتبه‌بندی زنده بازیکنان بر اساس امتیاز کل در Firebase'
                : 'نتایج راندهای ثبت‌شده روی حساب گوگل شما'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-xl border border-[#D98A36]/25 bg-[#261C16] px-3.5 py-2 text-xs font-semibold text-[#D6C7B5] transition-colors hover:text-[#F5EDE3] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>بروزرسانی</span>
        </button>
      </div>

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-[#D9534F]/30 bg-[#D9534F]/10 p-4 text-sm text-[#F5B7B5]">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-sm text-[#A3917E]">در حال دریافت اطلاعات...</div>
      ) : activeSection === 'leaderboard' ? (
        leaders.length === 0 ? (
          <div className="py-16 text-center text-sm text-[#A3917E]">
            هنوز امتیازی در جدول ثبت نشده است. اولین نفری باشید که یک راند را به پایان می‌رساند!
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#D98A36]/15 text-xs text-[#A3917E]">
                  <th className="py-3 pr-2 font-medium">رتبه</th>
                  <th className="py-3 font-medium">بازیکن</th>
                  <th className="py-3 font-medium text-center">امتیاز کل</th>
                  <th className="py-3 font-medium text-center">برد</th>
                  <th className="py-3 font-medium text-center">کانتکت</th>
                  <th className="py-3 pl-2 font-medium text-center">دیس‌کانکت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5EDE3]/6">
                {leaders.map((p, idx) => {
                  const isMe = firebaseUser?.uid === p.uid;
                  const level = p.level || calculateLevelFromXp(p.xp || 0).level;
                  const badges = p.badgeCount || 0;
                  return (
                    <tr
                      key={p.uid}
                      className={isMe ? 'bg-[#D98A36]/10' : 'hover:bg-[#261C16]/60'}
                    >
                      <td className="py-3 pr-2 font-bold tabular-nums text-[#F0A94F]">
                        #{idx + 1}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-[#120E0C] text-base"
                            style={{ borderColor: p.color }}
                          >
                            {p.avatar}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-[#F5EDE3]">
                              {p.displayName}
                              {isMe ? ' (شما)' : ''}
                            </div>
                            <div className="text-[11px] text-[#A3917E] tabular-nums">
                              سطح {level}
                              {badges > 0 ? ` · 🏅 ${badges} مدال` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 text-center font-bold tabular-nums text-[#F0A94F]">
                        {p.score}
                      </td>
                      <td className="py-3 text-center tabular-nums text-[#D6C7B5]">
                        {p.wins} / {p.gamesPlayed}
                      </td>
                      <td className="py-3 text-center tabular-nums text-[#2EA87E]">
                        {p.contactsSuccess}
                      </td>
                      <td className="py-3 pl-2 text-center tabular-nums text-[#E06D53]">
                        {p.disconnectsSuccess}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : matches.length === 0 ? (
        <div className="py-16 text-center text-sm text-[#A3917E]">
          هنوز بازی تکمیل‌شده‌ای در تاریخچه شما ثبت نشده است.
        </div>
      ) : (
        <div className="mt-4 divide-y divide-[#F5EDE3]/8">
          {matches.map((m) => {
            const catLabel =
              WORD_CATEGORIES.find((c) => c.id === m.category)?.label || m.category;
            return (
              <div
                key={m.matchId}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5"
              >
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-[#F5EDE3]">
                    <span>کلمه «{m.secretWord}»</span>
                    <span className="text-xs font-normal text-[#A3917E]">·</span>
                    <span className={m.won ? 'text-xs text-[#2EA87E]' : 'text-xs text-[#E06D53]'}>
                      {m.won ? 'پیروزی' : 'پایان راند'}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#A3917E] tabular-nums">
                    اتاق {m.roomCode} · {MODE_LABELS[m.mode] || m.mode} · {catLabel} · نقش:{' '}
                    {m.role === 'host' ? 'میزبان' : 'حدس‌زننده'}
                  </div>
                </div>
                <div className="text-left tabular-nums">
                  <div className="text-sm font-bold text-[#F0A94F]">+{m.scoreEarned} امتیاز</div>
                  <div className="text-xs text-[#A3917E]">
                    کانتکت: {m.contactsCount} · دیس‌کانکت: {m.disconnectsCount}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
