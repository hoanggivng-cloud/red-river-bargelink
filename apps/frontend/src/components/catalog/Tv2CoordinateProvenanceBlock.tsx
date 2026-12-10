import type { Tv2CoordinateProvenance } from '../../types/catalog'
import { StatusBadge } from '../ui/StatusBadge'

export function Tv2CoordinateProvenanceBlock({
  provenance,
}: {
  provenance: Tv2CoordinateProvenance
}) {
  return (
    <section className="detail-section" aria-label="TV2 provenance">
      <h3 className="detail-section__title">TV2 · trạng thái nghiên cứu tọa độ</h3>
      <dl className="detail-list">
        <div className="detail-row">
          <dt>Mã bản ghi nguồn</dt>
          <dd className="cell-mono">{provenance.sourceRecordId}</dd>
        </div>
        <div className="detail-row">
          <dt>Vai trò tọa độ</dt>
          <dd>{provenance.coordinateRole}</dd>
        </div>
        <div className="detail-row">
          <dt>Phê duyệt nghiên cứu</dt>
          <dd><StatusBadge tone="info">{provenance.researchApprovalStatus}</StatusBadge></dd>
        </div>
        <div className="detail-row">
          <dt>Xác minh thực địa</dt>
          <dd>
            <StatusBadge tone="warning">{provenance.verificationStatus}</StatusBadge>
            <div className="cell-secondary">
              field_verified={String(provenance.fieldVerified)} · logistics_ready={String(provenance.logisticsReady)}
            </div>
          </dd>
        </div>
        <div className="detail-row">
          <dt>Trạng thái nguồn</dt>
          <dd>{provenance.sourceStatus}</dd>
        </div>
        <div className="detail-row">
          <dt>Tham chiếu nguồn</dt>
          <dd>{provenance.sourceReference}</dd>
        </div>
        <div className="detail-row">
          <dt>Điều kiện sử dụng</dt>
          <dd>{provenance.useConditions}</dd>
        </div>
        <div className="detail-row">
          <dt>Giới hạn</dt>
          <dd>{provenance.limitations}</dd>
        </div>
        <div className="detail-row">
          <dt>Artifact nguồn</dt>
          <dd className="cell-mono">{provenance.sourceArtifact}</dd>
        </div>
        <div className="detail-row">
          <dt>SHA-256 artifact</dt>
          <dd className="cell-mono">{provenance.sourceArtifactSha256}</dd>
        </div>
        <div className="detail-row">
          <dt>Commit nguồn</dt>
          <dd className="cell-mono">{provenance.sourceCommit}</dd>
        </div>
      </dl>
    </section>
  )
}
