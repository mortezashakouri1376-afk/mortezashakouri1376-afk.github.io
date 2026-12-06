import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {
  advanceRevealedLength,
  countVisibleLetters,
  findBotClueByPrefix,
  normalizePersian,
  pickRandomWord,
  sanitizeSecretWord,
} from '../shared/wordBank';
import {
  applyRoundToProgression,
  calculateLevelFromXp,
  claimDailyMission,
  createDefaultProgression,
  getDailyMissions,
} from '../shared/progression';
import { generateQrMatrix } from '../src/lib/qr';
import type { RoomState, RoundSummary } from '../shared/types';

// Prevent server.ts from auto-listening on port 3000 when imported by tests
process.env.CONTACT_NO_AUTOSTART = '1';

type ServerMessage = Record<string, unknown> & { type: string };

class TestWsClient {
  ws: WebSocket;
  inbox: ServerMessage[] = [];
  private waiters: Array<{
    pred: (msg: ServerMessage) => boolean;
    resolve: (msg: ServerMessage) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as ServerMessage;
      for (let i = 0; i < this.waiters.length; i++) {
        if (this.waiters[i].pred(msg)) {
          const w = this.waiters.splice(i, 1)[0];
          clearTimeout(w.timer);
          w.resolve(msg);
          return;
        }
      }
      this.inbox.push(msg);
    });
  }

  static connect(port: number): Promise<TestWsClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      ws.once('open', () => resolve(new TestWsClient(ws)));
      ws.once('error', reject);
    });
  }

  send(payload: Record<string, unknown>): void {
    this.ws.send(JSON.stringify(payload));
  }

  waitFor(pred: (msg: ServerMessage) => boolean, timeoutMs = 4500): Promise<ServerMessage> {
    const idx = this.inbox.findIndex(pred);
    if (idx !== -1) {
      return Promise.resolve(this.inbox.splice(idx, 1)[0]);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const wi = this.waiters.findIndex((w) => w.resolve === resolve);
        if (wi !== -1) this.waiters.splice(wi, 1);
        reject(new Error(`Timed out waiting for WebSocket message (${timeoutMs}ms)`));
      }, timeoutMs);
      this.waiters.push({ pred, resolve, reject, timer });
    });
  }

  waitForType(type: string, timeoutMs = 4500): Promise<ServerMessage> {
    return this.waitFor((m) => m.type === type, timeoutMs);
  }

  waitForState(pred: (state: RoomState) => boolean, timeoutMs = 4500): Promise<RoomState> {
    return this.waitFor((m) => m.type === 'room:state' && pred(m.state as RoomState), timeoutMs).then(
      (m) => m.state as RoomState
    );
  }

  drain(): void {
    this.inbox = [];
  }

  async close(): Promise<void> {
    for (const w of this.waiters) clearTimeout(w.timer);
    this.waiters = [];
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
      await new Promise<void>((resolve) => {
        this.ws.once('close', () => resolve());
        this.ws.close();
      });
    }
  }
}

describe('Pure Logic — Persian Word Bank, Progression & QR', () => {
  test('normalizePersian & sanitizeSecretWord unify Arabic/Persian variants and clean spaces', () => {
    assert.equal(normalizePersian('كافه‌نشيني'), normalizePersian('کافه نشینی'));
    assert.equal(normalizePersian('آسمان'), 'اسمان');
    assert.equal(sanitizeSecretWord('  قرمه   سبزی  '), 'قرمه سبزی');
  });

  test('advanceRevealedLength skips Persian ZWNJ and spaces so no wasted reveal turns occur', () => {
    const zwnjWord = 'قطب\u200cنما'; // ق ط ب ZWNJ ن م ا
    assert.equal(countVisibleLetters(zwnjWord), 6);
    // Starting from 2 ('قط'), advancing reveals index 2 ('ب') AND automatically skips ZWNJ at index 3 -> length 4
    const nextLen = advanceRevealedLength(zwnjWord, 2);
    assert.equal(nextLen, 4);
    assert.equal(zwnjWord.slice(0, nextLen), 'قطب\u200c');

    const spaceWord = 'قرمه سبزی';
    // Starting from 3 ('قرم'), advancing reveals 'ه' AND skips the space -> length 5
    const nextSpaceLen = advanceRevealedLength(spaceWord, 3);
    assert.equal(nextSpaceLen, 5);
    assert.equal(spaceWord.slice(0, nextSpaceLen), 'قرمه ');
  });

  test('pickRandomWord prioritizes custom packs without repeating until exhausted', () => {
    const custom = ['فانوس', 'اسپرسو', 'مهتاب'];
    const used = new Set<string>();
    const picked: string[] = [];
    for (let i = 0; i < 3; i++) {
      const w = pickRandomWord('general', used, custom);
      picked.push(w);
      used.add(normalizePersian(w));
    }
    assert.equal(new Set(picked).size, 3);
    for (const w of picked) {
      assert.ok(custom.includes(w));
    }
  });

  test('findBotClueByPrefix never returns a word equal to the prefix itself', () => {
    const clue = findBotClueByPrefix('پروانه', 'پروانه', new Set());
    if (clue) {
      assert.notEqual(normalizePersian(clue.word), normalizePersian('پروانه'));
      assert.ok(normalizePersian(clue.word).length > normalizePersian('پروانه').length);
    }
  });

  test('progression calculates levels, unlocks badges, resets win streak on loss, and claims missions once', () => {
    const base = createDefaultProgression('2026-12-05');
    const summary: RoundSummary = {
      roundId: 'R1',
      roomCode: 'CAFE',
      roundNumber: 1,
      mode: 'classic',
      category: 'general',
      secretWord: 'پروانه',
      winnerSide: 'players',
      winnerMessage: 'بازیکنان بردند',
      nextHostId: 'p2',
      tournamentFinished: false,
      tournamentChampion: null,
      teamMode: true,
      teamScores: { amber: 50, emerald: 20 },
      winningTeam: 'amber',
      maxTableCombo: 3,
      usedCustomPack: true,
      playerStats: {
        p1: {
          name: 'آرش',
          avatar: '☕',
          role: 'player',
          team: 'amber',
          won: true,
          scoreEarned: 60,
          totalScore: 60,
          contactsCount: 3,
          disconnectsCount: 0,
          powerUpsUsed: 1,
          speedBonusEarned: true,
        },
      },
    };

    const r1 = applyRoundToProgression(base, summary, 'p1');
    assert.ok(r1.xpEarned > 50);
    assert.equal(r1.next.currentWinStreak, 1);
    assert.ok(r1.next.badges.includes('first_win'));
    assert.ok(r1.next.badges.includes('combo_master'));
    assert.ok(r1.next.badges.includes('speed_demon'));
    assert.ok(r1.next.badges.includes('tactician'));
    assert.ok(r1.next.badges.includes('team_mvp'));
    assert.ok(r1.next.badges.includes('deck_creator'));

    const levelInfo = calculateLevelFromXp(r1.next.xp);
    assert.ok(levelInfo.level >= 2);

    // Claim daily_contacts mission once; second claim must grant 0 XP
    const missions = getDailyMissions(r1.next);
    const contactMission = missions.find((m) => m.id === 'daily_contacts');
    assert.ok(contactMission && contactMission.progress >= contactMission.target);

    const claimed1 = claimDailyMission(r1.next, 'daily_contacts');
    assert.equal(claimed1.xpGranted, 80);
    const claimed2 = claimDailyMission(claimed1.next, 'daily_contacts');
    assert.equal(claimed2.xpGranted, 0);

    // Loss resets currentWinStreak to 0
    const lossSummary: RoundSummary = {
      ...summary,
      roundId: 'R2',
      playerStats: {
        p1: { ...summary.playerStats.p1, won: false, scoreEarned: 0 },
      },
    };
    const r2 = applyRoundToProgression(claimed1.next, lossSummary, 'p1');
    assert.equal(r2.next.currentWinStreak, 0);
  });

  test('generateQrMatrix produces a valid square QR matrix with 7x7 finder corners', () => {
    const qr = generateQrMatrix('https://contact.cafe/?room=ABCD');
    assert.ok(qr.size >= 25);
    assert.equal(qr.modules.length, qr.size);
    assert.equal(qr.modules[0].length, qr.size);
    // Top-left finder corners and center dot must be dark
    assert.equal(qr.modules[0][0], true);
    assert.equal(qr.modules[0][6], true);
    assert.equal(qr.modules[3][3], true);
    assert.equal(qr.modules[1][1], false);
  });
});

describe('Contact 3D Server — E2E WebSocket Integration & Bug Audit', () => {
  let serverHandle: { port: number; close: () => Promise<void> };

  before(async () => {
    const mod = await import('../server');
    serverHandle = await mod.createContactServer({ port: 0, attachVite: false });
  });

  after(async () => {
    await serverHandle.close();
  });

  test('Host Private Secret isolation, anti-cheat guards, and Power Cards (Freeze, Shield, Hint)', async () => {
    const host = await TestWsClient.connect(serverHandle.port);
    const p1 = await TestWsClient.connect(serverHandle.port);
    const p2 = await TestWsClient.connect(serverHandle.port);

    try {
      // 1. Host creates room
      host.send({
        type: 'room:create',
        name: 'میزبان تست',
        avatar: '☕',
        color: '#D98A36',
        title: 'اتاق تست قدرت',
        isPublic: true,
        mode: 'classic',
        category: 'general',
        autoRotateHost: true,
        tournamentRounds: 0,
      });
      const joinedHost = await host.waitForType('room:joined');
      const roomCode = String(joinedHost.roomCode);

      // 2. Two guessers join
      p1.send({ type: 'room:join', roomCode, name: 'بازیکن اول', avatar: '🦊', color: '#2EA87E' });
      await p1.waitForType('room:joined');
      p2.send({ type: 'room:join', roomCode, name: 'بازیکن دوم', avatar: '🦉', color: '#5B9BD5' });
      await p2.waitForType('room:joined');

      // 3. Bug #5 guard: room:end_game rejected during setup
      host.drain();
      host.send({ type: 'room:end_game' });
      const endErr = await host.waitForType('error');
      assert.ok(String(endErr.message).length > 0);

      // 4. Host sets secret & starts round; check hostPrivateSecret isolation!
      host.send({ type: 'room:set_secret', secret: 'پروانه' });
      await host.waitForState((s) => s.hasSecret);

      host.drain();
      p1.drain();
      host.send({ type: 'room:start' });
      const hostClueState = await host.waitForState((s) => s.phase === 'clue');
      const p1ClueState = await p1.waitForState((s) => s.phase === 'clue');
      assert.equal(hostClueState.hostPrivateSecret, 'پروانه');
      assert.equal(p1ClueState.hostPrivateSecret, null);

      // 5. Bug #5 guard: mid-round room:start is rejected
      host.drain();
      host.send({ type: 'room:start' });
      const startErr = await host.waitForType('error');
      assert.ok(String(startErr.message).length > 0);

      // 6. Anti-cheat: prefix-only clue word & verbatim spoiler clue are rejected
      p1.drain();
      p1.send({ type: 'room:post_clue', word: 'پ', clue: 'فقط یک حرف' });
      const prefixErr = await p1.waitForType('error');
      assert.ok(String(prefixErr.message).length > 0);

      p1.drain();
      p1.send({ type: 'room:post_clue', word: 'پرستو', clue: 'همان پرستو است' });
      const spoilerErr = await p1.waitForType('error');
      assert.ok(String(spoilerErr.message).length > 0);

      // 7. Valid clue posted by p1
      p1.send({ type: 'room:post_clue', word: 'پرستو', clue: 'پرنده مهاجر بهاری' });
      await p2.waitForState((s) => s.currentClue?.clueText === 'پرنده مهاجر بهاری');

      // 8. Hint Power-Up by p2 populates clue.hintNote; Host Hint sends private host:hint_reveal
      p2.send({ type: 'powerup:use', powerType: 'hint' });
      const hintedState = await p2.waitForState((s) => Boolean(s.currentClue?.hintNote));
      assert.ok(hintedState.currentClue?.hintNote?.includes('و'));

      host.drain();
      host.send({ type: 'powerup:use', powerType: 'hint' });
      const hostHintMsg = await host.waitForType('host:hint_reveal');
      assert.ok(/[5۵]/.test(String(hostHintMsg.message)));
      assert.ok(String(hostHintMsg.message).includes('و'));

      // 9. Shield Power-Up by p1 activates golden dome
      p1.send({ type: 'powerup:use', powerType: 'shield' });
      const shieldedState = await p1.waitForState((s) => Boolean(s.currentClue?.shielded));
      assert.equal(shieldedState.currentClue?.shielded, true);

      // 10. p2 hits Contact -> countdown starts
      p2.send({ type: 'room:connect' });
      const cdState = await p2.waitForState((s) => s.phase === 'countdown');
      const initialEndsAt = cdState.countdownEndsAt || 0;
      assert.ok(initialEndsAt > Date.now());

      // 11. Freeze Power-Up extends countdownEndsAt by ~4s
      p2.send({ type: 'powerup:use', powerType: 'freeze' });
      const frozenState = await p2.waitForState(
        (s) => s.phase === 'countdown' && (s.countdownEndsAt || 0) >= initialEndsAt + 3500
      );
      assert.ok((frozenState.countdownEndsAt || 0) >= initialEndsAt + 3500);

      // 12. Host guesses 'پرستو' -> Shield absorbs it instead of disconnecting!
      host.send({ type: 'room:disconnect_guess', guess: 'پرستو' });
      const afterShieldBreak = await p1.waitForState(
        (s) => s.phase === 'countdown' && s.currentClue?.shielded === false
      );
      assert.equal(afterShieldBreak.phase, 'countdown');
      assert.equal(afterShieldBreak.currentClue?.shielded, false);

      // 13. Host guesses 'پرستو' a second time -> now Disconnect succeeds!
      host.send({ type: 'room:disconnect_guess', guess: 'پرستو' });
      const afterDisconnect = await host.waitForState(
        (s) => s.phase === 'clue' && s.currentClue === null
      );
      const hostObj = afterDisconnect.players.find((pl) => pl.id === afterDisconnect.hostId);
      assert.ok((hostObj?.score || 0) >= 15);
    } finally {
      await Promise.all([host.close(), p1.close(), p2.close()]);
    }
  });

  test('2-Team Cafe Duel Mode, Custom Word Pack, Host Controls (Update/Transfer/Kick) & Spectator Take-Seat', async () => {
    const host = await TestWsClient.connect(serverHandle.port);
    const p1 = await TestWsClient.connect(serverHandle.port);
    const p2 = await TestWsClient.connect(serverHandle.port);
    const spec = await TestWsClient.connect(serverHandle.port);

    try {
      const packWords = ['فانوس', 'اسپرسو', 'مهتاب', 'کهکشان'];
      host.send({
        type: 'room:create',
        name: 'میزبان تیمی',
        avatar: '☕',
        color: '#D98A36',
        title: 'رقابت تیمی',
        isPublic: true,
        mode: 'classic',
        category: 'general',
        autoRotateHost: false,
        tournamentRounds: 0,
        teamMode: true,
        customWords: packWords,
        customPackTitle: 'بسته تست',
      });
      const hostJoin = await host.waitForType('room:joined');
      const roomCode = String(hostJoin.roomCode);

      // Custom pack word suggestion draws exclusively from packWords without repeating
      const suggested = new Set<string>();
      for (let i = 0; i < packWords.length; i++) {
        host.send({ type: 'room:suggest_word' });
        const sug = await host.waitForType('room:word_suggestion');
        assert.ok(packWords.includes(String(sug.word)));
        suggested.add(String(sug.word));
      }
      assert.equal(suggested.size, packWords.length);

      // Join p1 & p2; both switch to emerald team to test +10 synergy bonus
      p1.send({ type: 'room:join', roomCode, name: 'زمرد ۱', avatar: '🦊', color: '#2EA87E' });
      const p1Join = await p1.waitForType('room:joined');
      const p1Id = String(p1Join.playerId);

      p2.send({ type: 'room:join', roomCode, name: 'زمرد ۲', avatar: '🦉', color: '#5B9BD5' });
      const p2Join = await p2.waitForType('room:joined');
      const p2Id = String(p2Join.playerId);

      p1.send({ type: 'room:switch_team', team: 'emerald' });
      p2.send({ type: 'room:switch_team', team: 'emerald' });
      const teamState = await p1.waitForState(
        (s) =>
          s.players.find((pl) => pl.id === p1Id)?.team === 'emerald' &&
          s.players.find((pl) => pl.id === p2Id)?.team === 'emerald'
      );
      assert.equal(teamState.settings.teamMode, true);

      // Host updates settings live
      host.send({
        type: 'room:update_settings',
        title: 'رقابت تیمی ارتقایافته',
        isPublic: true,
        mode: 'blitz',
        category: 'food',
        autoRotateHost: false,
        tournamentRounds: 3,
        teamMode: true,
      });
      const updatedState = await host.waitForState(
        (s) => s.settings.title === 'رقابت تیمی ارتقایافته' && s.settings.mode === 'blitz'
      );
      assert.equal(updatedState.settings.tournamentRounds, 3);

      // Spectator joins, chats, and takes a seat
      spec.send({ type: 'room:spectate', roomCode, name: 'تماشاگر تست', avatar: '🌙', color: '#9A6BFF' });
      const specJoin = await spec.waitForType('room:joined');
      assert.equal(specJoin.isSpectator, true);

      spec.send({ type: 'chat:send', text: 'سلام از بخش تماشاگران!' });
      const chatMsg = await p1.waitForType('chat:new');
      assert.equal((chatMsg.message as { text: string }).text, 'سلام از بخش تماشاگران!');

      spec.send({ type: 'room:take_seat' });
      const seatedJoin = await spec.waitForType('room:joined');
      assert.equal(seatedJoin.isSpectator, false);
      const specPlayerId = String(seatedJoin.playerId);

      // Host kicks seated spectator -> emits room:kicked
      spec.drain();
      host.send({ type: 'room:kick_player', targetPlayerId: specPlayerId });
      const kickedMsg = await spec.waitForType('room:kicked');
      assert.ok(String(kickedMsg.message).length > 0);

      // Host transfers host role to p1
      host.send({ type: 'room:transfer_host', targetPlayerId: p1Id });
      const transferred = await p1.waitForState((s) => s.hostId === p1Id);
      assert.equal(transferred.hostId, p1Id);
    } finally {
      await Promise.all([host.close(), p1.close(), p2.close(), spec.close()]);
    }
  });

  test('Reconnect token restores player session & solo bot room initializes cleanly', async () => {
    const solo = await TestWsClient.connect(serverHandle.port);
    try {
      solo.send({
        type: 'room:create_solo',
        name: 'تمرین‌کننده',
        avatar: '☕',
        color: '#D98A36',
        category: 'general',
      });
      const joined = await solo.waitForType('room:joined');
      const roomCode = String(joined.roomCode);
      const reconnectToken = String(joined.reconnectToken);
      const originalPlayerId = String(joined.playerId);

      const state = await solo.waitForState((s) => s.players.length >= 3);
      assert.ok(state.players.some((p) => p.isBot));

      // Drop socket and rejoin with token
      await solo.close();
      const rejoined = await TestWsClient.connect(serverHandle.port);
      try {
        rejoined.send({ type: 'room:rejoin', roomCode, reconnectToken });
        const rejoinAck = await rejoined.waitForType('room:joined');
        assert.equal(rejoinAck.playerId, originalPlayerId);
        assert.equal(rejoinAck.roomCode, roomCode);
      } finally {
        await rejoined.close();
      }
    } finally {
      await solo.close();
    }
  });
});
