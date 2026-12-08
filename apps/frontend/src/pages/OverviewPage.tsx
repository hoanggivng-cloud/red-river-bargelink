import type { HealthState } from '../api/client'
import {
  AnchorIcon,
  ArrowRightIcon,
  NavIcon,
  TruckIcon,
} from '../components/icons/AppIcons'
import { PageHeader } from '../components/ui/PageHeader'
import { SectionCard } from '../components/ui/SectionCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { getHashForPage, NAV_PAGES } from '../config/navigation'
import HealthStatus from '../HealthStatus'

type OverviewPageProps = {
  healthState: HealthState
  onRefreshHealth: () => void
}

const API_READINESS: ReadonlyArray<{
  area: string
  endpoint: string
  status: 'ready' | 'pending'
  note: string
}> = [
  {
    area: 'Sức khỏe hệ thống',
    endpoint: 'GET /api/v1/health',
    status: 'ready',
    note: 'Đang kết nối trực tiếp trên trang Tổng quan.',
  },
  {
    area: 'Danh mục (F1)',
    endpoint: '/api/v1/locations, /routes, /tariffs',
    status: 'ready',
    note: 'Đã tích hợp CRUD, lọc và phân trang tại màn hình Danh mục (TV6-02).',
  },
  {
    area: 'Lô hàng & Excel (F2)',
    endpoint: '/api/v1/shipments, POST /api/v1/imports/excel',
    status: 'ready',
    note: 'Đã tích hợp CRUD lô hàng và quy trình import XLSX (dryRun=true/false) tại màn hình Lô hàng (TV6-03).',
  },
  {
    area: 'Đọc kế hoạch (F6)',
    endpoint: 'GET /api/v1/plans, /plans/:id, /allocations',
    status: 'ready',
    note: 'API đọc kế hoạch đã có trên Backend.',
  },
  {
    area: 'Hòa vốn & Lập kế hoạch (F4 / F5)',
    endpoint: 'POST /api/v1/hoa-von, POST /api/v1/plans',
    status: 'pending',
    note: 'Chờ chốt HTTP contract & triển khai worker trên Backend.',
  },
  {
    area: 'Số hóa EIR (F3 / F10)',
    endpoint: 'POST /api/v1/eir/upload, PUT /eir/:id/xac-nhan',
    status: 'pending',
    note: 'OCR service có /v1/extract; chờ module EIR trên NestJS.',
  },
]

export function OverviewPage({
  healthState,
  onRefreshHealth,
}: OverviewPageProps) {
  const modulePages = NAV_PAGES.filter((page) => page.id !== 'overview')

  return (
    <div className="page-stack">
      <PageHeader
        featureCode="TV6-01 · TỔNG QUAN"
        title="Điều phối hành lang Bắc Ninh – Hải Phòng"
        subtitle="Nền tảng quản lý và tối ưu phân bổ container khô 20/40 ft xuất khẩu giữa đường bộ và vận tải đa phương thức qua ICD Quế Võ."
        stageLabel="Foundation sẵn sàng"
        stageTone="navy"
      />

      <section className="corridor-strip" aria-label="Phạm vi hành lang vận tải">
        <div className="corridor-strip__node">
          <span className="corridor-strip__eyebrow">Điểm xuất phát</span>
          <strong>Các cụm KCN Bắc Ninh</strong>
          <span>Quế Võ · Yên Phong · VSIP · Tiên Sơn · Đại Đồng</span>
        </div>

        <div className="corridor-strip__modes" aria-hidden="true">
          <div className="corridor-mode corridor-mode--road">
            <TruckIcon size={16} />
            <span>Xe tải thẳng</span>
          </div>
          <div className="corridor-mode corridor-mode--barge">
            <AnchorIcon size={16} />
            <span>Feeder → ICD Quế Võ → Sà lan</span>
          </div>
        </div>

        <div className="corridor-strip__node corridor-strip__node--end">
          <span className="corridor-strip__eyebrow">Cảng đích xuất khẩu</span>
          <strong>Hải Phòng &amp; Lạch Huyện</strong>
          <span>Đơn vị: 20 ft = 1 TEU · 40 ft = 2 TEU · VND · kgCO₂e</span>
        </div>
      </section>

      <HealthStatus state={healthState} onRefresh={onRefreshHealth} />

      <div className="two-col-grid">
        <SectionCard
          title="Mức độ sẵn sàng API Backend"
          description="Đối chiếu trực tiếp từ controller hiện có trong NestJS (/api/v1)."
          headerRight={<StatusBadge tone="info">Chỉ gọi NestJS</StatusBadge>}
        >
          <ul className="readiness-list">
            {API_READINESS.map((item) => (
              <li key={item.area} className="readiness-item">
                <div className="readiness-item__head">
                  <strong>{item.area}</strong>
                  <StatusBadge
                    tone={item.status === 'ready' ? 'success' : 'warning'}
                  >
                    {item.status === 'ready' ? 'Backend đã có' : 'Đang chờ contract'}
                  </StatusBadge>
                </div>
                <code className="readiness-item__endpoint">{item.endpoint}</code>
                <p className="readiness-item__note">{item.note}</p>
              </li>
            ))}
          </ul>
        </SectionCard>

        <SectionCard
          title="Nguyên tắc dữ liệu & phạm vi TV6-01"
          description="Ranh giới hiển thị dữ liệu theo quy chuẩn nhóm Smart Logistics."
          headerRight={<StatusBadge tone="neutral">Chưa nạp dữ liệu thật</StatusBadge>}
        >
          <div className="governance-box">
            <div className="governance-rule">
              <h3>Không dùng số liệu giả làm dữ liệu thực</h3>
              <p>
                Các chỉ số vận hành (số lô, tổng chi phí VND, xác suất lỡ tàu,
                kgCO₂e) sẽ giữ trạng thái trống (<code>—</code>) cho đến khi kết
                nối dữ liệu thật hoặc dữ liệu mô phỏng có nhãn{' '}
                <code>synthetic</code>.
              </p>
            </div>
            <div className="governance-rule">
              <h3>Nhãn nguồn &amp; múi giờ chuẩn</h3>
              <p>
                Mọi tham số hiển thị trong các giai đoạn sau phải kèm nhãn{' '}
                <code>real</code>, <code>estimated</code> hoặc{' '}
                <code>synthetic</code>; lưu trữ UTC và hiển thị theo{' '}
                <code>Asia/Ho_Chi_Minh</code> (UTC+7).
              </p>
            </div>
            <div className="governance-rule">
              <h3>Ranh giới tích hợp dịch vụ</h3>
              <p>
                Frontend giao tiếp duy nhất qua <code>/api/v1</code> của NestJS,
                không gọi trực tiếp Python Optimizer hay Python OCR.
              </p>
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="Các màn hình chức năng (7 phân hệ nghiệp vụ)"
        description="Cấu trúc điều hướng đã được thiết lập đầy đủ; chọn từng phân hệ để xem khung giao diện."
      >
        <div className="module-grid">
          {modulePages.map((page) => (
            <a
              key={page.id}
              href={getHashForPage(page.id)}
              className="module-card"
            >
              <div className="module-card__top">
                <span className="module-card__icon">
                  <NavIcon pageId={page.id} size={18} />
                </span>
                <span className="feature-tag">{page.featureCode}</span>
              </div>
              <h3 className="module-card__title">{page.name}</h3>
              <p className="module-card__desc">{page.subtitle}</p>
              <span className="module-card__cta">
                <span>Mở khung màn hình</span>
                <ArrowRightIcon size={14} />
              </span>
            </a>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}
