# Security Specification — Contact 3D Game Firestore Rules

## 1. Data Invariants
1. **PII Isolation**: User `email` and preferences live exclusively in `/users_private/{userId}` and can NEVER be read or listed by anyone other than the authenticated owner (`request.auth.uid == userId`).
2. **Public Profile Ownership**: Any user can read public leaderboard profiles (`/players_public/{userId}`) only where `resource.data.isPublic == true`, while writes are strictly limited to the verified email owner (`request.auth.uid == userId`).
3. **Anti-Inflation Score Guard**: Initial profile creation requires zeroed counters (`score == 0`, `gamesPlayed == 0`, `wins == 0`). Subsequent match stat updates strictly enforce `gamesPlayed == existing().gamesPlayed + 1` and bounded score delta (`0 <= delta <= 500`).
4. **Master Gate on Match History**: Documents in `/users_private/{userId}/matches/{matchId}` require the parent `/users_private/{userId}` document to exist via `exists()`, must match `userId == request.auth.uid`, and are strictly immutable once created (no `update` or `delete`).
5. **Temporal Integrity & Path Hardening**: All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`. All single-document path IDs must match `^[a-zA-Z0-9_\-]+$` with length <= 128.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Public Profile Create**: Include `isAdmin: true` in `/players_public/{uid}`.
2. **Score Pre-Seeding on Create**: Create `/players_public/{uid}` with `score: 99999`.
3. **Identity Spoofing**: User A tries to create or update `/players_public/{userB}` or set `uid: userB`.
4. **Unverified Email Write**: Authenticated token with `email_verified: false` tries to write `/players_public/{uid}`.
5. **Score Manipulation Exploit**: User updates `/players_public/{uid}` increasing `score` by `+5000` in one match.
6. **Immutable Timestamp Tampering**: User updates `/players_public/{uid}` modifying `createdAt` or passing client timestamp instead of `request.time`.
7. **PII Cross-Read**: User A attempts `get` on `/users_private/{userB}` to steal User B's email.
8. **PII Collection Scrape**: User A attempts `list` on `/users_private`.
9. **ID Poisoning**: Write to `/players_public/invalid..id$$$long` or 1.5KB ID string.
10. **Orphaned Match History Write**: Create `/users_private/{uid}/matches/{matchId}` when parent `/users_private/{uid}` does not exist.
11. **Match History Mutation**: Attempt `update` or `delete` on an existing `/users_private/{uid}/matches/{matchId}` record.
12. **Unbounded Leaderboard Scrape**: Query `/players_public` with `limit(500)` exceeding the `<= 50` rule cap or reading non-public doc.
