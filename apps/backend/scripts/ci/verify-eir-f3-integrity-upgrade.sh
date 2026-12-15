#!/usr/bin/env bash
# F3 integrity migration: legacy EIR rows keep NULL integrity columns, no originals are backfilled.
set -euo pipefail
url="$1"
for m in 20261015000000_enable_postgis 20261118000000_domain_schema_v1 20261203000000_planning_durable_execution_v1 20261204000000_planning_dispatch_safety_v1 20261209000000_eir_metadata_storage_key_nullable 20261210000000_eir_review_confirmation_audit 20261211000000_tv2_coordinate_provenance 20261211100000_tv2_source_inventory_research_routes 20261214000000_research_scenario_import 20261215000000_f14_session_auth 20261215120000_f14_eir_verified_identity; do
  psql "$url" -q -v ON_ERROR_STOP=1 -f prisma/migrations/$m/migration.sql
done
psql "$url" -q -v ON_ERROR_STOP=1 -c "INSERT INTO phieu_eir (id, storage_key, ten_file_goc, mime_type, kich_thuoc_bytes, sha256, trang_thai, nhan_du_lieu) VALUES ('00000000-0000-4000-8000-000000000061', 'legacy/eir/f3.pdf', 'legacy.pdf', 'application/pdf', 120, repeat('e', 64), 'pending', 'synthetic'), ('00000000-0000-4000-8000-000000000062', NULL, NULL, 'application/pdf', 120, repeat('e', 64), 'pending', 'synthetic');"
psql "$url" -q -v ON_ERROR_STOP=1 -f prisma/migrations/20261216000000_eir_session_idempotency_original/migration.sql
psql "$url" -q -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF (SELECT count(*) FROM phieu_eir WHERE idempotency_key_sha256 IS NULL
        AND request_fingerprint IS NULL AND duplicate_of_id IS NULL) <> 2
  THEN RAISE EXCEPTION 'legacy EIR rows were backfilled'; END IF;
  IF (SELECT storage_key FROM phieu_eir WHERE id = '00000000-0000-4000-8000-000000000061') <> 'legacy/eir/f3.pdf'
  THEN RAISE EXCEPTION 'legacy storage key changed'; END IF;
  IF (SELECT count(*) FROM eir_original_document) <> 0
  THEN RAISE EXCEPTION 'originals were backfilled'; END IF;
  BEGIN
    UPDATE phieu_eir SET idempotency_key_sha256 = repeat('a', 64), request_fingerprint = repeat('b', 64)
      WHERE id = '00000000-0000-4000-8000-000000000061';
    RAISE EXCEPTION 'idempotency key accepted without verified uploader';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO eir_original_document (phieu_eir_id, noi_dung, sha256, mime_type, kich_thuoc_bytes, het_han_luc)
      VALUES ('00000000-0000-4000-8000-000000000061', '\x01'::bytea, repeat('f', 64), 'text/html', 1, now() + interval '7 days');
    RAISE EXCEPTION 'unsafe original MIME type accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
SQL
echo "EIR F3 integrity upgrade check passed"
