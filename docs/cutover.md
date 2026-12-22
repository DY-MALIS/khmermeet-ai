# Supabase cutover (prepared, not deployed)

This checkout is the migration candidate. The current production app remains on Supabase until a separately verified cutover. No Supabase objects should be deleted during this work.

## Target

- Neon Managed PostgreSQL holds the full Prisma application database, including the existing `User.id` values and all ownership relationships.
- Better Auth handles Google sign-in against the copied `User` table. Google must report a verified email before an existing row is linked. The OAuth callback URL is `/api/auth/callback/google` on the final app domain.
- A private Daun Penh Cloud (DPDC) DP Cloud S3 Vault bucket holds **new** recordings. New object keys start with `vault/audio/` and are referenced by `/api/storage/vault/audio/...` URLs.
- Existing `/api/storage/audio/...` URLs remain Supabase recordings. The app can request them using server-only legacy credentials if Supabase Storage becomes available. A 402/restricted response means the old recording is temporarily unavailable; it is not copied or removed by this code.

## Before switching production

1. Create the Neon PostgreSQL branch and the Daun Penh Cloud S3 Vault bucket. Record each provider's actual endpoint, region, and bucket name. Configure CORS on the bucket for the app origin, `PUT`, and `Content-Type` so direct browser uploads can use presigned URLs.
2. Create a staging deployment with the variables in `.env.example`. Put database, Better Auth, Google, S3, and legacy Supabase secrets only in the hosting provider's server-side environment settings. Set `NEXTAUTH_URL` to the exact staging URL while testing. Use a distinct `BETTER_AUTH_SECRET` with sufficient entropy.
3. Export a consistent backup of the complete Supabase PostgreSQL application data. Restore into the new PostgreSQL database; keep all primary keys. Compare counts for every application table, check foreign keys, and sample users, meetings, transcript segments, and their audio URLs. Do not run `prisma db push` against the populated production target without reviewing its SQL changes. Production Supabase may lack `_prisma_migrations`, so do not blindly replay the repository's initial migration with `prisma migrate deploy`.
4. Apply only the reviewed schema additions needed by Better Auth (`User.emailVerified`, `User.image`, `User.updatedAt`, `Session`, `Account`, `Verification`) to the restored copy. Confirm Better Auth can read and write those tables. Keep the source database intact.
5. Configure a Google OAuth client for the staging and final domains. Test sign-in with an existing Google user and confirm the same `User.id` owns the same meetings. Test sign-out and unauthorized access as well.
6. Test a new short recording and a chunked recording. Confirm objects are in the bucket under `vault/audio/`, playback requires an owned meeting, and failed-upload cleanup never touches Supabase. Test a restored old meeting; while Supabase is restricted, report it as unavailable without modifying its database URL.
7. Verify new database backups, S3 Vault capacity, and upload/download limits. Then switch production database and auth settings together. Keep the original Supabase database and recordings as rollback copies.

## Later legacy recording migration

When Supabase Storage is accessible, copy each referenced old object, including every part of a chunk manifest, into the new bucket. Verify byte counts and hashes before changing a meeting or segment URL. Update only that verified URL to `/api/storage/vault/audio/...` in a transaction. Keep the original Supabase object for rollback until the full inventory and playback are checked.

The last live audit already found missing Storage objects referenced by 11 meetings and 4 transcript segments after manual folder deletion. Recheck the exact inventory and recover those objects from a backup if available before claiming a complete migration.

## Status as of 2026-12-22

- Neon PostgreSQL already holds a copy of production data, verified against live Supabase: Users 25/25, Meetings 118/118, MeetingTranscriptSegment 10/10, Meetings with `audioUrl` 113/113.
- **Storage provider mismatch**: `STORAGE_S3_ENDPOINT` in `.env`/`.env.local` points to a Neon Object Storage endpoint (`*.storage.c-2.us-east-1.aws.neon.tech`), not Daun Penh Cloud. An S3 object-list check succeeded, but this does not verify the intended DPDC Vault or browser PUT CORS. Obtain and test the actual DPDC Vault endpoint, access key, secret key, region, and bucket name before cutover. `scripts/check-storage-readiness.mjs` now fails when the endpoint belongs to Neon.
- `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` in `.env` are placeholders, not real Google Cloud Console credentials. `NEXTAUTH_URL` is still `localhost:3000`. On 2026-12-22, the existing Google OAuth web client named `khmermeet` (`363589231024-6egbk7pr4t4jbj30ih6boklpsqafavtj.apps.googleusercontent.com`) was updated to include `https://khmermeet.angkorgate.ai/api/auth/callback/google` as an Authorized redirect URI; its Supabase callback was retained. Google may take up to several hours to apply the change. Production must retain its current deployment until the matching real Google client credentials are configured and a login test passes.
- The read-only Neon check found 25 users, 118 meetings, no ownerless meetings, and the Better Auth tables. It does not establish that the copied database remains synchronized with any later production writes.
- Supabase Storage usage at the time of this check: 210 objects, ~2.76 GB in the `meeting-recordings` bucket — over its plan limit, which is the proximate cause of the outage driving this migration.
