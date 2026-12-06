import type { CafeThemeId, RoundSummary } from '../../shared/types';
import { TEAM_META } from '../../shared/types';

const THEME_PALETTES: Record<
  CafeThemeId,
  { bgTop: string; bgBottom: string; glow: string; accent: string; border: string }
> = {
  cozy: {
    bgTop: '#241812',
    bgBottom: '#0F0A07',
    glow: 'rgba(217, 138, 54, 0.28)',
    accent: '#E8A54B',
    border: 'rgba(232, 165, 75, 0.45)',
  },
  rainy: {
    bgTop: '#131D29',
    bgBottom: '#0A0F17',
    glow: 'rgba(92, 168, 232, 0.25)',
    accent: '#68B4F2',
    border: 'rgba(104, 180, 242, 0.45)',
  },
  neon: {
    bgTop: '#1E132F',
    bgBottom: '#0C0816',
    glow: 'rgba(154, 107, 255, 0.28)',
    accent: '#B589FF',
    border: 'rgba(181, 137, 255, 0.45)',
  },
  sunset: {
    bgTop: '#2D1712',
    bgBottom: '#140B08',
    glow: 'rgba(226, 116, 75, 0.30)',
    accent: '#F08A5D',
    border: 'rgba(240, 138, 93, 0.45)',
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderShareCardDataUrl(
  summary: RoundSummary,
  roomTitle: string,
  cafeTheme: CafeThemeId = 'cozy'
): string {
  const width = 960;
  const height = 1140;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const palette = THEME_PALETTES[cafeTheme] || THEME_PALETTES.cozy;

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, palette.bgTop);
  bg.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Center lantern glow
  const glow = ctx.createRadialGradient(width / 2, 260, 20, width / 2, 260, 460);
  glow.addColorStop(0, palette.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Double brass ornamental frame
  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 28);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 3;
  ctx.stroke();

  drawRoundedRect(ctx, 50, 50, width - 100, height - 100, 22);
  ctx.strokeStyle = 'rgba(247, 238, 224, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';

  // Brand emblem header
  ctx.fillStyle = palette.accent;
  ctx.font = '800 52px Vazirmatn, sans-serif';
  ctx.fillText('☕  کانتکت  ·  کافه تله‌پاتی کلمات', width / 2, 134);

  ctx.fillStyle = 'rgba(247, 238, 224, 0.72)';
  ctx.font = '600 26px Vazirmatn, sans-serif';
  ctx.fillText(`${roomTitle}   •   کد اتاق: ${summary.roomCode}   •   راند ${summary.roundNumber}`, width / 2, 184);

  // Secret word centerpiece card
  drawRoundedRect(ctx, 120, 228, width - 240, 178, 24);
  ctx.fillStyle = 'rgba(18, 12, 9, 0.82)';
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(247, 238, 224, 0.65)';
  ctx.font = '600 24px Vazirmatn, sans-serif';
  ctx.fillText('کلمه مخفی این راند', width / 2, 276);

  ctx.fillStyle = '#FBF2E3';
  ctx.font = '900 66px Vazirmatn, sans-serif';
  ctx.fillText(summary.secretWord, width / 2, 356);

  // Outcome banner
  let nextY = 446;
  const headline = summary.tournamentChampion
    ? `🏆 قهرمان کاپ: ${summary.tournamentChampion.avatar} ${summary.tournamentChampion.name}`
    : summary.teamMode && summary.winningTeam && summary.winningTeam !== 'draw'
      ? `🏆 پیروزی ${TEAM_META[summary.winningTeam].label}`
      : summary.winnerSide === 'players'
        ? '✨ پیروزی گروه حدس‌زننده‌ها'
        : summary.winnerSide === 'host'
          ? '🎩 پیروزی میزبان اتاق'
          : '☕ پایان راند کافه';

  ctx.fillStyle = palette.accent;
  ctx.font = '800 36px Vazirmatn, sans-serif';
  ctx.fillText(headline, width / 2, nextY);
  nextY += 36;

  ctx.fillStyle = 'rgba(247, 238, 224, 0.8)';
  ctx.font = '500 22px Vazirmatn, sans-serif';
  ctx.fillText(summary.winnerMessage.slice(0, 68), width / 2, nextY);
  nextY += 46;

  // Team battle bar if Team Mode
  if (summary.teamMode) {
    const amber = summary.teamScores.amber || 0;
    const emerald = summary.teamScores.emerald || 0;
    drawRoundedRect(ctx, 120, nextY, width - 240, 88, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = TEAM_META.amber.color;
    ctx.font = '800 28px Vazirmatn, sans-serif';
    ctx.fillText(`🟠 ${TEAM_META.amber.label}: ${amber}`, width - 150, nextY + 54);

    ctx.textAlign = 'left';
    ctx.fillStyle = TEAM_META.emerald.color;
    ctx.fillText(`🟢 ${TEAM_META.emerald.label}: ${emerald}`, 150, nextY + 54);

    ctx.textAlign = 'center';
    nextY += 118;
  }

  // Top players podium
  const sortedPlayers = Object.entries(summary.playerStats)
    .map(([id, stat]) => ({ id, ...stat }))
    .sort((a, b) => b.totalScore - a.totalScore || b.scoreEarned - a.scoreEarned)
    .slice(0, 4);

  ctx.fillStyle = 'rgba(247, 238, 224, 0.65)';
  ctx.font = '700 24px Vazirmatn, sans-serif';
  ctx.fillText('جدول امتیازات میز', width / 2, nextY + 12);
  nextY += 36;

  const medals = ['🥇', '🥈', '🥉', '☕'];
  sortedPlayers.forEach((p, idx) => {
    const rowY = nextY + idx * 96;
    drawRoundedRect(ctx, 110, rowY, width - 220, 80, 18);
    ctx.fillStyle = idx === 0 ? 'rgba(217, 138, 54, 0.16)' : 'rgba(255, 255, 255, 0.045)';
    ctx.fill();
    ctx.strokeStyle = idx === 0 ? palette.border : 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FBF2E3';
    ctx.font = '800 28px Vazirmatn, sans-serif';
    ctx.fillText(`${medals[idx] || '•'}  ${p.avatar} ${p.name}`, width - 140, rowY + 48);

    ctx.textAlign = 'left';
    ctx.fillStyle = palette.accent;
    ctx.font = '800 30px Vazirmatn, sans-serif';
    ctx.fillText(`${p.totalScore} امتیاز`, 140, rowY + 48);

    if (p.scoreEarned > 0) {
      ctx.fillStyle = '#55D6A8';
      ctx.font = '700 20px Vazirmatn, sans-serif';
      ctx.fillText(`(+${p.scoreEarned})`, 320, rowY + 46);
    }
  });

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(247, 238, 224, 0.48)';
  ctx.font = '500 20px Vazirmatn, sans-serif';
  ctx.fillText('ساخته‌شده در کافه سه‌بعدی کانتکت  •  آماده برای راند بعدی؟', width / 2, height - 74);

  return canvas.toDataURL('image/png');
}

export function buildPersianShareSummary(
  summary: RoundSummary,
  roomTitle: string,
  inviteUrl: string
): string {
  const top = Object.values(summary.playerStats)
    .sort((a, b) => b.totalScore - a.totalScore)
    .slice(0, 3)
    .map((p, i) => `${['🥇', '🥈', '🥉'][i]} ${p.avatar} ${p.name}: ${p.totalScore} امتیاز`)
    .join('\n');

  const teamLine = summary.teamMode
    ? `\n⚔️ امتیاز تیم‌ها — کهربا ${summary.teamScores.amber} | زمرد ${summary.teamScores.emerald}`
    : '';

  return [
    `☕ نتیجه راند ${summary.roundNumber} بازی «کانتکت» در ${roomTitle}`,
    `🔑 کلمه مخفی: «${summary.secretWord}»`,
    `✨ ${summary.winnerMessage}${teamLine}`,
    top ? `\nبرترین‌های میز:\n${top}` : '',
    `\n🔗 لینک دعوت به اتاق (${summary.roomCode}): ${inviteUrl}`,
  ]
    .filter(Boolean)
    .join('\n');
}
