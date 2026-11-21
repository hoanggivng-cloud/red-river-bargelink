-- PostgreSQL integration check for Domain Schema v1.
-- Run only against the development DB after applying migrations:
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/domain-schema-v1.sql
-- All fixture rows are rolled back at the end.

BEGIN;

INSERT INTO diem_nut (id, ma, ten, loai, geom, nhan_du_lieu, ten_nguon)
VALUES
  ('10000000-0000-4000-8000-000000000001', 'TEST-ORIGIN', 'Test origin', 'industrial_cluster', ST_SetSRID(ST_MakePoint(106.1, 21.1), 4326), 'synthetic', 'domain-schema-test'),
  ('10000000-0000-4000-8000-000000000002', 'TEST-DEST', 'Test destination', 'seaport', ST_SetSRID(ST_MakePoint(106.8, 20.8), 4326), 'synthetic', 'domain-schema-test');

INSERT INTO tuyen (id, ma, diem_di_id, diem_den_id, loai_phuong_thuc, khoang_cach_km, thoi_gian_gio, nhan_du_lieu, ten_nguon)
VALUES
  ('20000000-0000-4000-8000-000000000001', 'TEST-WATER', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'waterway', 120.00, 10.00, 'synthetic', 'domain-schema-test'),
  ('20000000-0000-4000-8000-000000000002', 'TEST-ROAD', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'road', 110.00, 3.00, 'synthetic', 'domain-schema-test');

INSERT INTO bieu_phi (id, ma, ten, loai_phuong_thuc, loai_phi, don_vi_tinh, so_tien_vnd, tuyen_id, hieu_luc_tu, nhan_du_lieu, ten_nguon)
VALUES ('30000000-0000-4000-8000-000000000001', 'TEST-TARIFF', 'Test tariff', 'waterway', 'linehaul', 'per_teu', 100000, '20000000-0000-4000-8000-000000000001', '2026-01-01T00:00:00Z', 'synthetic', 'domain-schema-test');

INSERT INTO chuyen_sa_lan (id, ma, tuyen_id, roi_cang_luc, du_kien_den_luc, suc_chua_teu, mua, nhan_du_lieu, ten_nguon)
VALUES ('40000000-0000-4000-8000-000000000001', 'TEST-TRIP', '20000000-0000-4000-8000-000000000001', '2026-11-20T00:00:00Z', '2026-11-20T10:00:00Z', 100, 'dry', 'synthetic', 'domain-schema-test');

INSERT INTO lo_hang (id, ma_tham_chieu, diem_di_id, diem_den_id, container_20ft, container_40ft, san_sang_luc, cutoff_luc, nhan_du_lieu, ten_nguon)
VALUES
  ('50000000-0000-4000-8000-000000000001', 'TEST-SHIPMENT-1', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 2, 3, '2026-11-19T00:00:00Z', '2026-11-23T00:00:00Z', 'synthetic', 'domain-schema-test'),
  ('50000000-0000-4000-8000-000000000002', 'TEST-SHIPMENT-2', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 1, 0, '2026-11-19T00:00:00Z', '2026-11-23T00:00:00Z', 'synthetic', 'domain-schema-test');

INSERT INTO ke_hoach (id, trang_thai, muc_tieu, risk_beta, cua_so_tu, cua_so_den, snapshot_dau_vao, snapshot_dau_ra, tong_chi_phi_vnd, tong_co2e_kg)
VALUES ('60000000-0000-4000-8000-000000000001', 'succeeded', 'cheapest', 0.2500, '2026-11-19T00:00:00Z', '2026-11-24T00:00:00Z', '{"version":"test-v1"}', '{"solve_status":"succeeded"}', 400000, 15.250);

INSERT INTO phan_bo (id, ke_hoach_id, lo_hang_id, phuong_thuc, chuyen_sa_lan_id, chi_phi_vnd, co2e_kg, xac_suat_lo_tau)
VALUES
  ('70000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'barge', '40000000-0000-4000-8000-000000000001', 300000, 10.000, 0.1000),
  ('70000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', 'truck', NULL, 100000, 5.250, 0.0000);

INSERT INTO phieu_eir (id, lo_hang_id, storage_key, ten_file_goc, mime_type, kich_thuoc_bytes, sha256, trang_thai, nhan_du_lieu, xac_nhan_luc)
VALUES ('80000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'test/domain-schema-v1.pdf', 'sample.pdf', 'application/pdf', 128, repeat('a', 64), 'confirmed', 'synthetic', CURRENT_TIMESTAMP);

INSERT INTO ban_ghi_eir (id, phieu_eir_id, lan_thu, ocr_provider, ocr_version, du_lieu_trich_xuat, confidence_theo_truong, du_lieu_da_xac_nhan, nguoi_xac_nhan_id, xac_nhan_luc)
VALUES ('90000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000001', 1, 'test-provider', '0.0', '{"container_no":"TEST"}', '{"container_no":0.9}', '{"container_no":"TEST"}', 'test-actor', CURRENT_TIMESTAMP);

DO $$
DECLARE
  actual_teu INTEGER;
  joined_rows INTEGER;
  spatial_index_exists BOOLEAN;
BEGIN
  SELECT container_20ft + 2 * container_40ft INTO actual_teu
  FROM lo_hang WHERE id = '50000000-0000-4000-8000-000000000001';
  IF actual_teu <> 8 THEN RAISE EXCEPTION 'TEU calculation failed: got %', actual_teu; END IF;

  SELECT count(*) INTO joined_rows
  FROM phan_bo p
  JOIN ke_hoach k ON k.id = p.ke_hoach_id
  JOIN lo_hang l ON l.id = p.lo_hang_id
  LEFT JOIN chuyen_sa_lan c ON c.id = p.chuyen_sa_lan_id
  WHERE k.id = '60000000-0000-4000-8000-000000000001'
    AND ((p.phuong_thuc = 'barge' AND c.ma = 'TEST-TRIP') OR (p.phuong_thuc = 'truck' AND c.id IS NULL));
  IF joined_rows <> 2 THEN RAISE EXCEPTION 'Assignment relation query failed: got % rows', joined_rows; END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'diem_nut_geom_gist_idx'
  ) INTO spatial_index_exists;
  IF NOT spatial_index_exists THEN RAISE EXCEPTION 'PostGIS GiST index is missing'; END IF;
END $$;

DO $$ BEGIN
  BEGIN
    INSERT INTO diem_nut (id, ma, ten, loai, geom, nhan_du_lieu, ten_nguon)
    VALUES ('10000000-0000-4000-8000-000000000099', 'TEST-BAD-COORD', 'Bad coordinate', 'other', ST_SetSRID(ST_MakePoint(300, 21), 4326), 'synthetic', 'domain-schema-test');
    RAISE EXCEPTION 'Expected coordinate check constraint to reject out-of-range longitude';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

DO $$ BEGIN
  BEGIN
    INSERT INTO lo_hang (id, diem_di_id, diem_den_id, container_20ft, container_40ft, san_sang_luc, cutoff_luc, nhan_du_lieu, ten_nguon)
    VALUES ('50000000-0000-4000-8000-000000000099', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 0, 0, '2026-11-19T00:00:00Z', '2026-11-23T00:00:00Z', 'synthetic', 'domain-schema-test');
    RAISE EXCEPTION 'Expected nonempty shipment check constraint to reject zero containers';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

DO $$ BEGIN
  BEGIN
    INSERT INTO phan_bo (id, ke_hoach_id, lo_hang_id, phuong_thuc, chuyen_sa_lan_id)
    VALUES ('70000000-0000-4000-8000-000000000099', '60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'truck', '40000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'Expected truck assignment check constraint to reject a barge trip';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

DO $$ BEGIN
  BEGIN
    INSERT INTO phan_bo (id, ke_hoach_id, lo_hang_id, phuong_thuc)
    VALUES ('70000000-0000-4000-8000-000000000099', '60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'barge');
    RAISE EXCEPTION 'Expected barge assignment check constraint to require a trip';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

DO $$ BEGIN
  BEGIN
    INSERT INTO phan_bo (id, ke_hoach_id, lo_hang_id, phuong_thuc)
    VALUES ('70000000-0000-4000-8000-000000000099', '60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'truck');
    RAISE EXCEPTION 'Expected unique plan/shipment constraint to reject duplicate assignment';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;

ROLLBACK;
