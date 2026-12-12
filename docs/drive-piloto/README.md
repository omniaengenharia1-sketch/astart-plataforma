# Astart gallery Drive storage: database draft

**Not deployed.** Keep this SQL outside `supabase/migrations` until the rest of the upload and delivery flow is ready. The migration creates a closed private schema and defaults `novas_galerias` to false. It does not backfill, move files, or reclassify existing galleries. Gallery creation is only marked after an INSERT with `provedor = 'storage'` made while the switch is enabled.

## Server-only interface

- `drive_galeria_destino(galeria, sessao)`: one row with a nullable `pasta_id` for eligible new galleries and an active admin/operations session. No row is not authorization to use Drive.
- `drive_galeria_vincular_pasta(galeria, sessao, pasta)`: atomically returns the persistent ID selected by the first caller. Reserve an ID through Google, bind it before creation, then always use the returned ID. Verify the selected root and resolved folder are private and that the folder belongs directly to the expected root, including after idempotent create/retry.
- `drive_galeria_confirmar_item(...)`: call after verifying the stable item ID from the app's upload ticket, completed upload in the expected Drive folder, file size and MIME type, and presence of the correct Supabase thumbnail. Inserts item and private mapping atomically and updates cover/counts. Replaying the same IDs, editor, MIME and size returns the same item. Photos only; the current video path remains unchanged. Public item rows contain only a virtual storage path and no Drive IDs.
- `drive_galeria_autorizar_link(token, galeria, item, baixar)`: derive a validated link UUID from the bearer token at download/view ticket issuance, and run the existing gallery flow for thumbnails/favorites/download auditing. The token is not included in signed tickets.
- `drive_galeria_original_por_link(galeria, item, link, baixar)` and `drive_galeria_original_por_sessao(galeria, item, sessao, baixar)`: call with verified claims from the signed short-lived ticket. Each call revalidates matching gallery/item plus archive, link revocation/client access and download flag where applicable. Stream bytes through the existing platform, never redirect to Drive or return Google identifiers. Use existing separate `ver`/`baixar` semantics; an original view is not a download event, and browser viewing is not DRM.

The `sessao` values are the signed Supabase access token's `session_id` claims, not capture session IDs, user IDs, or values provided by browser JSON. Verify the access token with Supabase Auth before issuing a ticket; where a still-active auth session matters, its existence/expiry is also checked in SQL. Do not expose the private schema to PostgREST. Only the service role may execute the public RPC surface.

## Before turning on

- Check real authorization and storage contracts in a dedicated staging project with non-client fixtures. Include cover and preview, old Supabase image/video paths, upload `retry`, single and bulk downloads/audit, app/portal access, Drive credential/parent permission failures, and revoked/archived link behavior.
- Keep the original on Drive and only the thumbnail/preview in Supabase. Do not silently retry as a Supabase original in a Drive-eligible gallery if a Drive upload fails. Deliver with current policy through the platform; no public file links or CDN caching of private originals.
- Reconcile abandoned uploads and deletions explicitly. DB cascade removes mapping/access, not the remote bytes. Retain a secure queue if the old UI allows deletion, so deleting the row does not lose the remote cleanup ID. Folder and file deletion are not exercised by this draft. Do not turn on before defining the approved retention/cleanup behavior.
- Turning off `novas_galerias` stops enrollment of future galleries only. Keep read/delivery routes for previously enrolled galleries. Do not drop the private schema or roll back the code to Supabase-only after Drive items exist without an explicit recovery plan.

## Test

Install into a brand-new disposable database and run in order, for example:

```sh
psql -X -v ON_ERROR_STOP=1 "$DISPOSABLE_DATABASE_URL" \
  -f drive-galeria-fixture.sql -f drive-galeria-piloto.sql -f drive-galeria-test.sql
```

All three passed in a local PGlite 0.3.14 disposable database. The fixture models verified columns, authorization rules and actor roles; it is not production Supabase or full end-to-end verification. The digest fixture is a deterministic stand-in, not a cryptography test.
