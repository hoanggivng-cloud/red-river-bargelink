-- Domain Schema v1. Existing PostGIS extension is installed by the prior migration.

CREATE TYPE "data_label" AS ENUM ('real', 'estimated', 'synthetic');
CREATE TYPE "node_type" AS ENUM ('industrial_cluster', 'icd', 'seaport', 'inland_port', 'other');
CREATE TYPE "transport_mode" AS ENUM ('road', 'waterway');
CREATE TYPE "fee_kind" AS ENUM ('linehaul', 'fixed_trip', 'variable', 'first_mile', 'last_mile', 'handling', 'other');
CREATE TYPE "fee_basis" AS ENUM ('per_container', 'per_teu', 'per_trip');
CREATE TYPE "season" AS ENUM ('dry', 'wet', 'all_year');
CREATE TYPE "plan_status" AS ENUM ('queued', 'running', 'succeeded', 'feasible', 'infeasible', 'timed_out', 'failed');
CREATE TYPE "objective_mode" AS ENUM ('cheapest', 'balanced', 'green');
CREATE TYPE "assignment_mode" AS ENUM ('truck', 'barge');
CREATE TYPE "eir_status" AS ENUM ('pending', 'confirmed', 'rejected');

CREATE TABLE "diem_nut" (
    "id" UUID NOT NULL,
    "ma" VARCHAR(64) NOT NULL,
    "ten" VARCHAR(200) NOT NULL,
    "loai" "node_type" NOT NULL,
    "tinh_thanh" VARCHAR(100),
    "dia_chi" VARCHAR(500),
    "geom" geometry(Point, 4326) NOT NULL,
    "dang_hoat_dong" BOOLEAN NOT NULL DEFAULT true,
    "nhan_du_lieu" "data_label" NOT NULL,
    "ten_nguon" VARCHAR(200) NOT NULL,
    "url_nguon" VARCHAR(1000),
    "lay_nguon_luc" TIMESTAMPTZ(6),
    "tao_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cap_nhat_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "diem_nut_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "diem_nut_geom_not_empty_chk" CHECK (NOT ST_IsEmpty("geom")),
    CONSTRAINT "diem_nut_geom_coordinates_chk" CHECK (ST_X("geom") BETWEEN -180 AND 180 AND ST_Y("geom") BETWEEN -90 AND 90)
);

CREATE TABLE "tuyen" (
    "id" UUID NOT NULL,
    "ma" VARCHAR(64) NOT NULL,
    "diem_di_id" UUID NOT NULL,
    "diem_den_id" UUID NOT NULL,
    "loai_phuong_thuc" "transport_mode" NOT NULL,
    "khoang_cach_km" DECIMAL(10,2),
    "thoi_gian_gio" DECIMAL(8,2),
    "nhan_du_lieu" "data_label" NOT NULL,
    "ten_nguon" VARCHAR(200) NOT NULL,
    "url_nguon" VARCHAR(1000),
    "lay_nguon_luc" TIMESTAMPTZ(6),
    "tao_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cap_nhat_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tuyen_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tuyen_diem_khac_nhau_chk" CHECK ("diem_di_id" <> "diem_den_id"),
    CONSTRAINT "tuyen_khoang_cach_km_chk" CHECK ("khoang_cach_km" IS NULL OR "khoang_cach_km" >= 0),
    CONSTRAINT "tuyen_thoi_gian_gio_chk" CHECK ("thoi_gian_gio" IS NULL OR "thoi_gian_gio" > 0)
);

CREATE TABLE "bieu_phi" (
    "id" UUID NOT NULL,
    "ma" VARCHAR(64) NOT NULL,
    "ten" VARCHAR(200) NOT NULL,
    "loai_phuong_thuc" "transport_mode" NOT NULL,
    "loai_phi" "fee_kind" NOT NULL,
    "don_vi_tinh" "fee_basis" NOT NULL,
    "so_tien_vnd" DECIMAL(18,0) NOT NULL,
    "tuyen_id" UUID,
    "hieu_luc_tu" TIMESTAMPTZ(6) NOT NULL,
    "hieu_luc_den" TIMESTAMPTZ(6),
    "nhan_du_lieu" "data_label" NOT NULL,
    "ten_nguon" VARCHAR(200) NOT NULL,
    "url_nguon" VARCHAR(1000),
    "lay_nguon_luc" TIMESTAMPTZ(6),
    "tao_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cap_nhat_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bieu_phi_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bieu_phi_so_tien_vnd_chk" CHECK ("so_tien_vnd" >= 0),
    CONSTRAINT "bieu_phi_hieu_luc_chk" CHECK ("hieu_luc_den" IS NULL OR "hieu_luc_den" > "hieu_luc_tu")
);

CREATE TABLE "chuyen_sa_lan" (
    "id" UUID NOT NULL,
    "ma" VARCHAR(64) NOT NULL,
    "tuyen_id" UUID NOT NULL,
    "roi_cang_luc" TIMESTAMPTZ(6) NOT NULL,
    "du_kien_den_luc" TIMESTAMPTZ(6) NOT NULL,
    "suc_chua_teu" INTEGER NOT NULL,
    "mua" "season" NOT NULL,
    "thue_nguyen_chuyen" BOOLEAN NOT NULL DEFAULT false,
    "nhan_du_lieu" "data_label" NOT NULL,
    "ten_nguon" VARCHAR(200) NOT NULL,
    "url_nguon" VARCHAR(1000),
    "lay_nguon_luc" TIMESTAMPTZ(6),
    "tao_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cap_nhat_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chuyen_sa_lan_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chuyen_sa_lan_lich_chk" CHECK ("du_kien_den_luc" > "roi_cang_luc"),
    CONSTRAINT "chuyen_sa_lan_suc_chua_chk" CHECK ("suc_chua_teu" > 0)
);

CREATE TABLE "lo_hang" (
    "id" UUID NOT NULL,
    "ma_tham_chieu" VARCHAR(100),
    "diem_di_id" UUID NOT NULL,
    "diem_den_id" UUID NOT NULL,
    "container_20ft" INTEGER NOT NULL,
    "container_40ft" INTEGER NOT NULL,
    "san_sang_luc" TIMESTAMPTZ(6) NOT NULL,
    "cutoff_luc" TIMESTAMPTZ(6) NOT NULL,
    "nhan_du_lieu" "data_label" NOT NULL,
    "ten_nguon" VARCHAR(200) NOT NULL,
    "url_nguon" VARCHAR(1000),
    "lay_nguon_luc" TIMESTAMPTZ(6),
    "tao_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cap_nhat_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lo_hang_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lo_hang_diem_khac_nhau_chk" CHECK ("diem_di_id" <> "diem_den_id"),
    CONSTRAINT "lo_hang_container_nonnegative_chk" CHECK ("container_20ft" >= 0 AND "container_40ft" >= 0),
    CONSTRAINT "lo_hang_container_nonempty_chk" CHECK ("container_20ft" + "container_40ft" > 0),
    CONSTRAINT "lo_hang_cutoff_chk" CHECK ("cutoff_luc" > "san_sang_luc")
);

CREATE TABLE "ke_hoach" (
    "id" UUID NOT NULL,
    "ke_hoach_goc_id" UUID,
    "trang_thai" "plan_status" NOT NULL,
    "muc_tieu" "objective_mode" NOT NULL,
    "risk_beta" DECIMAL(5,4) NOT NULL,
    "gioi_han_phat_thai_kg" DECIMAL(18,3),
    "cua_so_tu" TIMESTAMPTZ(6) NOT NULL,
    "cua_so_den" TIMESTAMPTZ(6) NOT NULL,
    "seed" BIGINT,
    "phien_ban_solver" VARCHAR(100),
    "snapshot_dau_vao" JSONB NOT NULL,
    "snapshot_dau_ra" JSONB,
    "tong_chi_phi_vnd" DECIMAL(18,0),
    "tong_co2e_kg" DECIMAL(18,3),
    "tao_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cap_nhat_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ke_hoach_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ke_hoach_risk_beta_chk" CHECK ("risk_beta" BETWEEN 0 AND 1),
    CONSTRAINT "ke_hoach_window_chk" CHECK ("cua_so_den" > "cua_so_tu"),
    CONSTRAINT "ke_hoach_emission_limit_chk" CHECK ("gioi_han_phat_thai_kg" IS NULL OR "gioi_han_phat_thai_kg" >= 0),
    CONSTRAINT "ke_hoach_total_cost_chk" CHECK ("tong_chi_phi_vnd" IS NULL OR "tong_chi_phi_vnd" >= 0),
    CONSTRAINT "ke_hoach_total_co2e_chk" CHECK ("tong_co2e_kg" IS NULL OR "tong_co2e_kg" >= 0)
);

CREATE TABLE "phan_bo" (
    "id" UUID NOT NULL,
    "ke_hoach_id" UUID NOT NULL,
    "lo_hang_id" UUID NOT NULL,
    "phuong_thuc" "assignment_mode" NOT NULL,
    "chuyen_sa_lan_id" UUID,
    "chi_phi_vnd" DECIMAL(18,0),
    "co2e_kg" DECIMAL(18,3),
    "xac_suat_lo_tau" DECIMAL(5,4),
    "tao_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "phan_bo_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "phan_bo_mode_trip_chk" CHECK (("phuong_thuc" = 'barge' AND "chuyen_sa_lan_id" IS NOT NULL) OR ("phuong_thuc" = 'truck' AND "chuyen_sa_lan_id" IS NULL)),
    CONSTRAINT "phan_bo_cost_chk" CHECK ("chi_phi_vnd" IS NULL OR "chi_phi_vnd" >= 0),
    CONSTRAINT "phan_bo_co2e_chk" CHECK ("co2e_kg" IS NULL OR "co2e_kg" >= 0),
    CONSTRAINT "phan_bo_probability_chk" CHECK ("xac_suat_lo_tau" IS NULL OR "xac_suat_lo_tau" BETWEEN 0 AND 1)
);

CREATE TABLE "phieu_eir" (
    "id" UUID NOT NULL,
    "lo_hang_id" UUID,
    "storage_key" VARCHAR(500) NOT NULL,
    "ten_file_goc" VARCHAR(255),
    "mime_type" VARCHAR(100) NOT NULL,
    "kich_thuoc_bytes" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "trang_thai" "eir_status" NOT NULL DEFAULT 'pending',
    "nhan_du_lieu" "data_label" NOT NULL,
    "tai_len_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "xac_nhan_luc" TIMESTAMPTZ(6),
    CONSTRAINT "phieu_eir_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "phieu_eir_size_chk" CHECK ("kich_thuoc_bytes" > 0),
    CONSTRAINT "phieu_eir_sha256_chk" CHECK ("sha256" ~ '^[0-9A-Fa-f]{64}$'),
    CONSTRAINT "phieu_eir_confirmed_at_chk" CHECK ("trang_thai" <> 'confirmed' OR "xac_nhan_luc" IS NOT NULL)
);

CREATE TABLE "ban_ghi_eir" (
    "id" UUID NOT NULL,
    "phieu_eir_id" UUID NOT NULL,
    "lan_thu" INTEGER NOT NULL,
    "ocr_provider" VARCHAR(100),
    "ocr_version" VARCHAR(100),
    "du_lieu_trich_xuat" JSONB NOT NULL,
    "confidence_theo_truong" JSONB,
    "loi_xac_thuc" JSONB,
    "du_lieu_da_xac_nhan" JSONB,
    "nguoi_xac_nhan_id" VARCHAR(100),
    "tao_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "xac_nhan_luc" TIMESTAMPTZ(6),
    CONSTRAINT "ban_ghi_eir_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ban_ghi_eir_attempt_chk" CHECK ("lan_thu" > 0),
    CONSTRAINT "ban_ghi_eir_confirmation_chk" CHECK (("xac_nhan_luc" IS NULL AND "du_lieu_da_xac_nhan" IS NULL) OR ("xac_nhan_luc" IS NOT NULL AND "du_lieu_da_xac_nhan" IS NOT NULL))
);

CREATE UNIQUE INDEX "diem_nut_ma_key" ON "diem_nut"("ma");
CREATE UNIQUE INDEX "tuyen_ma_key" ON "tuyen"("ma");
CREATE INDEX "tuyen_diem_di_den_mode_idx" ON "tuyen"("diem_di_id", "diem_den_id", "loai_phuong_thuc");
CREATE UNIQUE INDEX "bieu_phi_ma_hieu_luc_tu_key" ON "bieu_phi"("ma", "hieu_luc_tu");
CREATE INDEX "bieu_phi_lookup_idx" ON "bieu_phi"("tuyen_id", "loai_phuong_thuc", "loai_phi", "hieu_luc_tu", "hieu_luc_den");
CREATE UNIQUE INDEX "chuyen_sa_lan_ma_key" ON "chuyen_sa_lan"("ma");
CREATE INDEX "chuyen_sa_lan_tuyen_roi_cang_idx" ON "chuyen_sa_lan"("tuyen_id", "roi_cang_luc");
CREATE INDEX "lo_hang_route_window_idx" ON "lo_hang"("diem_di_id", "diem_den_id", "san_sang_luc", "cutoff_luc");
CREATE INDEX "lo_hang_cutoff_idx" ON "lo_hang"("cutoff_luc");
CREATE INDEX "ke_hoach_status_created_idx" ON "ke_hoach"("trang_thai", "tao_luc");
CREATE INDEX "ke_hoach_goc_idx" ON "ke_hoach"("ke_hoach_goc_id");
CREATE UNIQUE INDEX "phan_bo_ke_hoach_lo_hang_key" ON "phan_bo"("ke_hoach_id", "lo_hang_id");
CREATE INDEX "phan_bo_lo_hang_idx" ON "phan_bo"("lo_hang_id");
CREATE INDEX "phan_bo_chuyen_sa_lan_idx" ON "phan_bo"("chuyen_sa_lan_id");
CREATE UNIQUE INDEX "phieu_eir_storage_key_key" ON "phieu_eir"("storage_key");
CREATE INDEX "phieu_eir_lo_hang_status_idx" ON "phieu_eir"("lo_hang_id", "trang_thai");
CREATE UNIQUE INDEX "ban_ghi_eir_phieu_lan_thu_key" ON "ban_ghi_eir"("phieu_eir_id", "lan_thu");
CREATE INDEX "ban_ghi_eir_phieu_tao_luc_idx" ON "ban_ghi_eir"("phieu_eir_id", "tao_luc");
CREATE INDEX "diem_nut_geom_gist_idx" ON "diem_nut" USING GIST ("geom");

ALTER TABLE "tuyen" ADD CONSTRAINT "tuyen_diem_di_id_fkey" FOREIGN KEY ("diem_di_id") REFERENCES "diem_nut"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tuyen" ADD CONSTRAINT "tuyen_diem_den_id_fkey" FOREIGN KEY ("diem_den_id") REFERENCES "diem_nut"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bieu_phi" ADD CONSTRAINT "bieu_phi_tuyen_id_fkey" FOREIGN KEY ("tuyen_id") REFERENCES "tuyen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "chuyen_sa_lan" ADD CONSTRAINT "chuyen_sa_lan_tuyen_id_fkey" FOREIGN KEY ("tuyen_id") REFERENCES "tuyen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lo_hang" ADD CONSTRAINT "lo_hang_diem_di_id_fkey" FOREIGN KEY ("diem_di_id") REFERENCES "diem_nut"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lo_hang" ADD CONSTRAINT "lo_hang_diem_den_id_fkey" FOREIGN KEY ("diem_den_id") REFERENCES "diem_nut"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ke_hoach" ADD CONSTRAINT "ke_hoach_ke_hoach_goc_id_fkey" FOREIGN KEY ("ke_hoach_goc_id") REFERENCES "ke_hoach"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "phan_bo" ADD CONSTRAINT "phan_bo_ke_hoach_id_fkey" FOREIGN KEY ("ke_hoach_id") REFERENCES "ke_hoach"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "phan_bo" ADD CONSTRAINT "phan_bo_lo_hang_id_fkey" FOREIGN KEY ("lo_hang_id") REFERENCES "lo_hang"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "phan_bo" ADD CONSTRAINT "phan_bo_chuyen_sa_lan_id_fkey" FOREIGN KEY ("chuyen_sa_lan_id") REFERENCES "chuyen_sa_lan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "phieu_eir" ADD CONSTRAINT "phieu_eir_lo_hang_id_fkey" FOREIGN KEY ("lo_hang_id") REFERENCES "lo_hang"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ban_ghi_eir" ADD CONSTRAINT "ban_ghi_eir_phieu_eir_id_fkey" FOREIGN KEY ("phieu_eir_id") REFERENCES "phieu_eir"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
