# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`threatScans`, `incidentReports`, `complianceLogs`, `threatAlerts`) must match `request.auth.uid` on creation and preserve immutable ownership (`ownerId` / `reporterId` / `actorId`) on update.
2. **PII Isolation**: User email, GDPR/HIPAA acknowledgements, and family safety checklists live strictly in `/users/{userId}/private/info` and are readable only by `owner` or `admin`. Public/leaderboard queries on `/users/{userId}` expose zero PII.
3. **RBAC Privilege Protection**: Newly created `/users/{userId}` documents cannot self-assign `admin`, `analyst`, or `responder` roles unless the caller is already an admin. Non-admins cannot mutate `role`.
4. **Terminal State Locking**: Once an `incidentReport` reaches `status == 'filed'` or a `threatAlert` reaches `status == 'archived'`, standard users cannot modify it; only admins can override.
5. **Immutable Audit Trail**: `complianceLogs` cannot be updated or deleted by any client.
6. **Temporal & Volumetric Bounds**: All `createdAt`/`updatedAt` timestamps must equal `request.time`. All IDs match `^[a-zA-Z0-9_\-]+$` (max 128 chars), all strings have explicit `maxLength` bounds, and all arrays are bounded (`<= 10` to `<= 20` items).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Admin Role**: `users/attacker1` create with `{ role: "admin" }`.
2. **Role Escalation Update**: `users/member1` update changing `role` from `"member"` to `"analyst"`.
3. **Ghost Field Shadow Write**: `threatScans/s1` create with extra field `{ isBypassed: true }`.
4. **PII Cross-User Read**: Signed-in user `u2` attempting `get` on `users/u1/private/info`.
5. **Identity Spoofing on Scan**: User `u1` creating `threatScans/s2` with `ownerId: "u2"`.
6. **Unverified Email Write**: Token with `email_verified: false` attempting `create` on `threatAlerts/a1`.
7. **Timestamp Forgery**: `incidentReports/r1` create with backdated `createdAt` not equal to `request.time`.
8. **ID Poisoning**: `threatScans/../../admin` or 500-char ID write attempt.
9. **Oversized Payload / Array Exhaustion**: `threatScans/s3` with 30-element `findings` array or 1000-char `targetSummary`.
10. **Terminal State Tampering**: Owner attempting to edit `description` after `incidentReports/r1` has `status: "filed"`.
11. **Compliance Log Deletion**: Non-admin or owner attempting `delete` on `complianceLogs/l1`.
12. **Blanket Query Scraping**: User `u2` listing `incidentReports` without `ownerId == u2` filter.
