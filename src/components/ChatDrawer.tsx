import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CornerDownLeft,
  Crown,
  Eye,
  Flame,
  History,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Users,
  X,
} from 'lucide-react';
import {
  QUICK_CHAT_PHRASES,
  TEAM_META,
  type ChatMessage,
  type HistoryItem,
  type PlayerState,
  type SpectatorState,
} from '../../shared/types';

interface ChatDrawerProps {
  open: boolean;
  initialTab?: 'chat' | 'log' | 'players';
  onTabChange?: (tab: 'chat' | 'log' | 'players') => void;
  onClose: () => void;
  chatLog: ChatMessage[];
  history: HistoryItem[];
  players: PlayerState[];
  spectators: SpectatorState[];
  hostId: string;
  myPlayerId: string | null;
  typingUsers: Record<string, string>;
  speakingLevels: Record<string, number>;
  onSendChat: (text: string, replyToId?: number) => void;
  onTypingChange: (isTyping: boolean) => void;
}

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  open,
  initialTab = 'chat',
  onTabChange,
  onClose,
  chatLog,
  history,
  players,
  spectators,
  hostId,
  myPlayerId,
  typingUsers,
  speakingLevels,
  onSendChat,
  onTypingChange,
}) => {
  const [tab, setTab] = useState<'chat' | 'log' | 'players'>(initialTab);

  const selectTab = (next: 'chat' | 'log' | 'players') => {
    setTab(next);
    onTabChange?.(next);
  };
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (open && tab === 'chat') {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatLog.length, open, tab]);

  // Bug fix: clean up typing debounce timer on unmount to prevent post-leave socket errors
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
    };
  }, []);

  const handleInputChange = (value: string) => {
    setText(value);
    if (value.trim().length > 0) {
      onTypingChange(true);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = window.setTimeout(() => {
        onTypingChange(false);
        typingTimeoutRef.current = null;
      }, 2200);
    } else {
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      onTypingChange(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    onSendChat(cleaned, replyTo?.id);
    setText('');
    setReplyTo(null);
    onTypingChange(false);
  };

  const typingNames = Object.values(typingUsers).filter(Boolean);
  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);

  return (
    <aside
      aria-label="چت‌روم و گزارش اتاق"
      className={`fixed inset-y-0 left-0 z-40 flex w-full max-w-[360px] flex-col border-r border-[#D98A36]/20 bg-[#18120E]/96 transition-transform duration-200 ease-out ${
        open ? 'translate-x-0' : '-translate-x-full pointer-events-none'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#D98A36]/15 px-4 py-3">
        <div className="flex items-center gap-1 rounded-lg bg-[#120E0C] p-1">
          <button
            type="button"
            onClick={() => selectTab('chat')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'chat' ? 'bg-[#D98A36] text-[#120E0C]' : 'text-[#D6C7B5] hover:text-[#F5EDE3]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>چت‌روم</span>
          </button>
          <button
            type="button"
            onClick={() => selectTab('players')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'players' ? 'bg-[#D98A36] text-[#120E0C]' : 'text-[#D6C7B5] hover:text-[#F5EDE3]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span className="tabular-nums">میز ({players.length})</span>
          </button>
          <button
            type="button"
            onClick={() => selectTab('log')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'log' ? 'bg-[#D98A36] text-[#120E0C]' : 'text-[#D6C7B5] hover:text-[#F5EDE3]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>گزارش</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="بستن پنل"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D6C7B5] transition-colors hover:bg-[#261C16] hover:text-[#F5EDE3]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Tab 1: Chat */}
      {tab === 'chat' && (
        <>
          <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
            {chatLog.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#A3917E]">
                هنوز پیامی ثبت نشده است. گفتگو را شروع کنید!
              </div>
            ) : (
              chatLog.map((m) => {
                const isMine = m.playerId === myPlayerId;
                return (
                  <div
                    key={m.id}
                    className={`group rounded-xl border px-3 py-2.5 text-sm transition-colors ${
                      isMine
                        ? 'border-[#D98A36]/25 bg-[#281E17]'
                        : 'border-[#F5EDE3]/8 bg-[#201813]'
                    }`}
                  >
                    {m.replyTo && (
                      <div className="mb-1.5 rounded-md bg-[#120E0C]/70 px-2.5 py-1 text-xs text-[#A3917E]">
                        <span className="font-semibold text-[#D98A36]">{m.replyTo.name}: </span>
                        <span>{m.replyTo.text}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-base leading-none">{m.avatar}</span>
                        <span
                          className="truncate text-xs font-bold"
                          style={{ color: m.color || '#F0A94F' }}
                        >
                          {m.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyTo(m)}
                        title="پاسخ به این پیام"
                        className="opacity-70 transition-opacity hover:opacity-100 text-[#A3917E] hover:text-[#F0A94F]"
                      >
                        <CornerDownLeft className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 break-words text-[13px] leading-relaxed text-[#F5EDE3]">
                      {m.text}
                    </p>
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {typingNames.length > 0 && (
            <div className="px-4 py-1 text-xs text-[#D98A36]">
              {typingNames.join('، ')} در حال نوشتن...
            </div>
          )}

          <div className="flex gap-1.5 overflow-x-auto border-t border-[#D98A36]/12 px-3 py-2">
            {QUICK_CHAT_PHRASES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => onSendChat(phrase)}
                className="shrink-0 whitespace-nowrap rounded-lg border border-[#D98A36]/20 bg-[#231A14] px-2.5 py-1 text-xs text-[#D6C7B5] transition-colors hover:border-[#D98A36]/50 hover:text-[#F5EDE3]"
              >
                {phrase}
              </button>
            ))}
          </div>

          {replyTo && (
            <div className="flex items-center justify-between border-t border-[#D98A36]/20 bg-[#231A14] px-4 py-1.5 text-xs">
              <span className="truncate text-[#D6C7B5]">
                پاسخ به <strong className="text-[#F0A94F]">{replyTo.name}</strong>: {replyTo.text}
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="mr-2 text-[#A3917E] hover:text-[#F5EDE3]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-[#D98A36]/15 p-3"
          >
            <input
              type="text"
              value={text}
              maxLength={240}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder="پیامتان را بنویسید..."
              className="min-w-0 flex-1 rounded-xl border border-[#D98A36]/20 bg-[#120E0C] px-3.5 py-2.5 text-sm text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#D98A36]"
            />
            <button
              type="submit"
              disabled={!text.trim()}
              aria-label="ارسال پیام"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#D98A36] text-[#120E0C] transition-colors hover:bg-[#F0A94F] disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </>
      )}

      {/* Tab 2: Players (sorted by score) + Spectators */}
      {tab === 'players' && (
        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {sortedPlayers.map((p, rank) => {
            const level = speakingLevels[p.id] || 0;
            const isHost = p.id === hostId;
            return (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#D98A36]/15 bg-[#201813] px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 bg-[#120E0C] text-lg"
                    style={{ borderColor: p.color }}
                  >
                    {p.avatar}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-[#A3917E] tabular-nums">#{rank + 1}</span>
                      <span className="truncate text-sm font-bold text-[#F5EDE3]">{p.name}</span>
                      {isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-[#F0A94F]" />}
                      {p.isBot && <Bot className="h-3.5 w-3.5 shrink-0 text-[#2EA87E]" />}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#A3917E] tabular-nums">
                      <span className="text-[#F0A94F] font-semibold">{p.score} امتیاز</span>
                      {p.team && (
                        <span
                          className="font-semibold"
                          style={{ color: TEAM_META[p.team].color }}
                        >
                          · {TEAM_META[p.team].label}
                        </span>
                      )}
                      {p.streak >= 2 && (
                        <span className="inline-flex items-center gap-0.5 text-[#E06D53]">
                          <Flame className="h-3 w-3" />
                          {p.streak}
                        </span>
                      )}
                      {p.disconnected ? '· قطع موقت' : p.id === myPlayerId ? '· شما' : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {p.inVoice && !p.muted && (
                    <div className="flex h-5 items-end gap-0.5" aria-label="سطح صدا">
                      {[0.4, 0.85, 1, 0.65].map((mult, idx) => (
                        <span
                          key={idx}
                          className="w-1 rounded-full bg-[#2EA87E] transition-transform duration-75"
                          style={{
                            height: '18px',
                            transformOrigin: 'bottom',
                            transform: `scaleY(${Math.max(0.16, Math.min(1, level * mult * 1.4))})`,
                          }}
                        />
                      ))}
                    </div>
                  )}
                  {p.inVoice ? (
                    p.muted ? (
                      <MicOff className="h-4 w-4 text-[#D9534F]" />
                    ) : (
                      <Mic className="h-4 w-4 text-[#2EA87E]" />
                    )
                  ) : null}
                </div>
              </div>
            );
          })}

          {spectators.length > 0 && (
            <div className="pt-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#A3917E]">
                <Eye className="h-3.5 w-3.5" />
                <span>تماشاگران زنده ({spectators.length})</span>
              </div>
              <div className="space-y-1.5">
                {spectators.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center gap-2 rounded-lg border border-[#F5EDE3]/6 bg-[#16110E] px-3 py-1.5 text-xs text-[#D6C7B5]"
                  >
                    <span>{s.avatar}</span>
                    <span className="truncate font-semibold">{s.name}</span>
                    {s.id === myPlayerId && <span className="text-[#A3917E]">(شما)</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Game History Log */}
      {tab === 'log' && (
        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {history.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#A3917E]">رویدادی ثبت نشده است.</p>
          ) : (
            [...history].reverse().map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                  item.kind === 'powerup'
                    ? 'border-[#5CC9F5]/35 bg-[#142029]'
                    : item.kind === 'success'
                      ? 'border-[#2EA87E]/25 bg-[#15241D]'
                      : item.kind === 'fail' || item.kind === 'disconnect'
                        ? 'border-[#E06D53]/25 bg-[#281614]'
                        : 'border-[#F5EDE3]/8 bg-[#201813]'
                }`}
              >
                <span className="font-bold text-[#F0A94F]">{item.author}: </span>
                <span className="text-[#D6C7B5]">{item.text}</span>
              </div>
            ))
          )}
        </div>
      )}
    </aside>
  );
};
