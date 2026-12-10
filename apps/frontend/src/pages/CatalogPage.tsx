import { useState } from 'react'
import { LocationsTab } from '../components/catalog/LocationsTab'
import { RoutesTab } from '../components/catalog/RoutesTab'
import { TariffsTab } from '../components/catalog/TariffsTab'
import { Tv2ResearchTab } from '../components/catalog/Tv2ResearchTab'
import { InfoIcon } from '../components/icons/AppIcons'
import { FeedbackBanner, type FeedbackMessage } from '../components/ui/FeedbackBanner'
import { PageHeader } from '../components/ui/PageHeader'
import { SectionCard } from '../components/ui/SectionCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { useDataMode } from '../context/useDataMode'

type CatalogTabId = 'locations' | 'routes' | 'tariffs' | 'tv2'

const CATALOG_TABS: ReadonlyArray<{
  id: CatalogTabId
  label: string
  endpoint: string
}> = [
  {
    id: 'locations',
    label: '1. Địa điểm',
    endpoint: '/api/v1/locations',
  },
  {
    id: 'routes',
    label: '2. Tuyến vận tải',
    endpoint: '/api/v1/routes',
  },
  {
    id: 'tariffs',
    label: '3. Biểu phí',
    endpoint: '/api/v1/tariffs',
  },
  {
    id: 'tv2',
    label: '4. TV2 nguồn',
    endpoint: '/api/v1/tv2/source-inventory',
  },
]

export function CatalogPage() {
  const { dataMode, mockVersion } = useDataMode()
  const [activeTab, setActiveTab] = useState<CatalogTabId>('locations')
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null)
  const [locationVersion, setLocationVersion] = useState(0)
  const [routeVersion, setRouteVersion] = useState(0)

  const currentTab =
    CATALOG_TABS.find((tab) => tab.id === activeTab) ?? CATALOG_TABS[0]
  const modeKey = `${dataMode}-${mockVersion}`

  return (
    <div className="page-stack">
      <PageHeader
        featureCode="F1 · DANH MỤC"
        title="Quản lý danh mục & dữ liệu nguồn"
        subtitle="Quản trị địa điểm (KCN, ICD, cảng), tuyến vận tải đường bộ/đường thủy và biểu phí có ngày hiệu lực kèm truy vết nguồn."
        stageLabel={
          dataMode === 'mock' ? 'MOCK DATA · TV6-03A' : 'TV6-02 · Đã tích hợp F1'
        }
        stageTone={dataMode === 'mock' ? 'warning' : 'success'}
      />

      <FeedbackBanner
        feedback={feedback}
        onDismiss={() => setFeedback(null)}
      />

      <SectionCard
        title="Danh mục vận tải nền"
        description={
          dataMode === 'mock'
            ? `Nguồn dữ liệu: MockDataService (mô phỏng cấu trúc ${currentTab.endpoint})`
            : `Endpoint đang kết nối: ${currentTab.endpoint}`
        }
        headerRight={
          dataMode === 'mock' ? (
            <StatusBadge tone="warning" dot>
              MOCK DATA (synthetic)
            </StatusBadge>
          ) : (
            <StatusBadge tone="info">Chỉ gọi NestJS /api/v1</StatusBadge>
          )
        }
      >
        <div className="tab-strip" role="tablist" aria-label="Nhóm danh mục F1">
          {CATALOG_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={
                activeTab === tab.id ? 'tab-btn tab-btn--active' : 'tab-btn'
              }
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div role="tabpanel">
          {activeTab === 'locations' && (
            <LocationsTab
              key={`loc-${modeKey}`}
              onFeedback={setFeedback}
              onCatalogMutated={() => setLocationVersion((v) => v + 1)}
            />
          )}
          {activeTab === 'routes' && (
            <RoutesTab
              key={`rte-${modeKey}`}
              locationVersion={locationVersion}
              onFeedback={setFeedback}
              onCatalogMutated={() => setRouteVersion((v) => v + 1)}
            />
          )}
          {activeTab === 'tariffs' && (
            <TariffsTab
              key={`trf-${modeKey}`}
              routeVersion={routeVersion}
              onFeedback={setFeedback}
            />
          )}
          {activeTab === 'tv2' && <Tv2ResearchTab key={`tv2-${modeKey}`} />}
        </div>
      </SectionCard>

      <div className="catalog-scope-note" role="note">
        <InfoIcon size={18} />
        <div>
          <strong>Phạm vi Backend F1 hiện có &amp; phần còn thiếu:</strong>{' '}
          Hiện tại NestJS đã cung cấp đầy đủ CRUD cho <code>/locations</code>,{' '}
          <code>/routes</code> và <code>/tariffs</code>. Danh mục{' '}
          <strong>Chuyến sà lan</strong> (bảng <code>chuyen_sa_lan</code> trong
          Prisma), nhà xe/đối tác và bảng tham số mùa/hệ thống chưa có endpoint
          REST trên Backend nên chưa mở tab tương tác. Dữ liệu tọa độ/tuyến
          trong <code>data/processed/</code> hiện vẫn đang ở trạng thái nghiên
          cứu (<code>logistics_ready=false</code>), không tự động nạp vào cơ sở
          dữ liệu. Tab TV2 nguồn chỉ đọc inventory và route candidate nghiên
          cứu từ API; không ghi các candidate này vào danh mục tuyến vận hành.
        </div>
      </div>
    </div>
  )
}
