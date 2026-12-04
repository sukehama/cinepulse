# CinePulse Security Specification

## 1. Data Invariants
- **Profile Integrity**: A user can only create or update their own profile `/users/{userId}` where `{userId} == request.auth.uid`.
- **PII Isolation**: `/users/{userId}/private/{docId}` is strictly readable and writable only by the authenticated owner (`request.auth.uid == userId`). No other user can list or read private user data.
- **Watch History & Diary**: A user's watch history `/users/{userId}/history/{entryId}` can only be written by the authenticated owner where `userId == request.auth.uid`. History items must contain valid mediaId, type (`movie` or `series`), and rating between 0 and 10.
- **Watchlist**: A user can only add or remove items in their own `/users/{userId}/watchlist/{mediaId}` where `userId == request.auth.uid`.
- **Social Activities**: Public activity feed `/activities/{activityId}` can only be created by an authenticated user whose `request.auth.uid == request.resource.data.userId`. Activities are immutable once created (no update/delete by arbitrary users).
- **Default Deny**: All unmapped paths are completely denied.

## 2. The Dirty Dozen Payloads
1. **Payload 1 (Identity Spoofing - Profile)**: Attacker `uid_bad` writes to `/users/uid_victim` with modified favoriteIds.
   * Expected: `PERMISSION_DENIED`.
2. **Payload 2 (PII Exfiltration - Private)**: Attacker `uid_bad` reads `/users/uid_victim/private/settings`.
   * Expected: `PERMISSION_DENIED`.
3. **Payload 3 (History Spoofing)**: Attacker `uid_bad` writes a fake log into `/users/uid_victim/history/log_123`.
   * Expected: `PERMISSION_DENIED`.
4. **Payload 4 (Watchlist Tampering)**: Attacker `uid_bad` deletes `/users/uid_victim/watchlist/tt0111161`.
   * Expected: `PERMISSION_DENIED`.
5. **Payload 5 (Unauthenticated Write)**: Unauthenticated visitor attempts to write to `/activities/act_1`.
   * Expected: `PERMISSION_DENIED`.
6. **Payload 6 (Activity Impersonation)**: Authenticated user `uid_alice` creates activity with `userId: "uid_bob"`.
   * Expected: `PERMISSION_DENIED`.
7. **Payload 7 (Oversized Payload / Wallet Drain)**: User attempts to write profile with 500KB string in `bio`.
   * Expected: `PERMISSION_DENIED`.
8. **Payload 8 (Invalid Enum / Malformed Type)**: User creates history entry with `type: "malicious_type"`.
   * Expected: `PERMISSION_DENIED`.
9. **Payload 9 (Rating Out-Of-Bounds)**: User logs media with `rating: 999`.
   * Expected: `PERMISSION_DENIED`.
10. **Payload 10 (Activity Mutation)**: Attacker attempts to update or alter someone else's activity in `/activities/act_1`.
    * Expected: `PERMISSION_DENIED`.
11. **Payload 11 (ID Poisoning Attack)**: Attacker submits document ID with 500 invalid control characters.
    * Expected: `PERMISSION_DENIED`.
12. **Payload 12 (Root Traversal / Shadow Collection)**: Attacker attempts to write to `/unmapped_collection/leak`.
    * Expected: `PERMISSION_DENIED`.
