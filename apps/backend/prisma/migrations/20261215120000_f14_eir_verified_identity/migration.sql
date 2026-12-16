-- Additive: legacy identity remains NULL/unverified. No backfill.
ALTER TABLE phieu_eir ADD COLUMN uploader_user_id UUID;
ALTER TABLE phieu_eir ADD CONSTRAINT phieu_eir_uploader_fk FOREIGN KEY (uploader_user_id) REFERENCES auth_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE eir_review_audit ADD COLUMN reviewer_user_id UUID;
ALTER TABLE eir_review_audit ADD CONSTRAINT eir_review_audit_reviewer_fk FOREIGN KEY (reviewer_user_id) REFERENCES auth_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE eir_review_audit ADD CONSTRAINT eir_verified_identity_check CHECK (
  (actor_verification = 'verified' AND actor_source = 'session' AND reviewer_user_id IS NOT NULL AND actor_id IS NOT NULL AND actor_id = reviewer_user_id::text)
  OR (actor_verification = 'unverified' AND reviewer_user_id IS NULL)
) NOT VALID;
-- NOT VALID preserves legacy rows without rewriting them; every new/updated row is checked.
CREATE INDEX phieu_eir_uploader_idx ON phieu_eir(uploader_user_id);
CREATE INDEX eir_review_audit_reviewer_idx ON eir_review_audit(reviewer_user_id);
