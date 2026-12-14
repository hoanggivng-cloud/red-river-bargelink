import { useEffect, useState } from 'react'
import { LocationsTab } from '../components/catalog/LocationsTab'
import { RoutesTab } from '../components/catalog/RoutesTab'
import { TariffsTab } from '../components/catalog/TariffsTab'
import { Tv2ResearchTab } from '../components/catalog/Tv2ResearchTab'
import { FeedbackBanner, type FeedbackMessage } from '../components/ui/FeedbackBanner'
import { PageHeader } from '../components/ui/PageHeader'
import { ReadOnlyWriteNotice } from '../components/ui/ReadOnlyWriteNotice'
import { SectionCard } from '../components/ui/SectionCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { getHashQueryParam } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'

type CatalogTabId = 'locations' | 'routes' | 'tariffs' | 'tv2'

const CATALOG_TABS: ReadonlyArray<{
  id: CatalogTabId
  label: string
}> = [
  {
    id: 'locations',
    label: '1. Địa điểm',
  },
  {
    id: 'routes',
    label: '2. Tuyến vận tải',
  },
  {
    id: 'tariffs',
    label: '3. Biểu phí',
  },
  {
    id: 'tv2',
    label: '4. Nghiên cứu TV2',
  },
]

function readCatalogTab(): CatalogTabId {
  const tab = getHashQueryParam(window.location.hash, 'tab')
  return CATALOG_TABS.some((item) => item.id === tab)
    ? (tab as CatalogTabId)
    : 'locations'
}

export function CatalogPage() {
  const { dataMode, mockVersion } = useDataMode()
  // The selected tab lives in the URL (#/catalog?tab=…) so it survives reloads
  // and can be shared, like the EIR and Planning tabs.
  const [activeTab, setActiveTab] = useState<CatalogTabId>(readCatalogTab)

  useEffect(() => {
    const handleHashChange = () => setActiveTab(readCatalogTab())
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const selectTab = (tab: CatalogTabId) => {
    setActiveTab(tab)
    const nextHash = tab === 'locations' ? '#/catalog' : `#/catalog?tab=${tab}`
    if (window.location.hash !== nextHash) window.location.assign(nextHash)
  }
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null)
  const [locationVersion, setLocationVersion] = useState(0)
  const [routeVersion, setRouteVersion] = useState(0)

  const modeKey = `${dataMode}-${mockVersion}`

  return (
    <div className="page-stack">
      <PageHeader
        title="Danh mục và dữ liệu nguồn"
        subtitle="Quản trị địa điểm, tuyến vận tải và biểu phí có ngày hiệu lực kèm truy vết nguồn."
        stageLabel={
          dataMode === 'mock' ? 'Dữ liệu mô phỏng' : 'Danh mục kết nối'
        }
        stageTone={dataMode === 'mock' ? 'warning' : 'success'}
      />

      <FeedbackBanner
        feedback={feedback}
        onDismiss={() => setFeedback(null)}
      />

      <ReadOnlyWriteNotice scope="Danh mục" />

      <SectionCard
        title="Danh mục vận tải nền"
        description={dataMode === 'mock' ? 'Dữ liệu mô phỏng · synthetic.' : 'Danh mục vận tải đã lưu và dữ liệu nghiên cứu được phân tách.'}
        headerRight={
          dataMode === 'mock' ? (
            <StatusBadge tone="warning" dot>
              Mô phỏng · synthetic
            </StatusBadge>
          ) : (
            <StatusBadge tone="info">Dữ liệu từ Backend</StatusBadge>
          )
        }
      >
        <div className="tab-strip" role="tablist" aria-label="Nhóm danh mục vận tải">
          {CATALOG_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={
                activeTab === tab.id ? 'tab-btn tab-btn--active' : 'tab-btn'
              }
              onClick={() => selectTab(tab.id)}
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

      <details className="integration-diagnostics">
        <summary>Phạm vi danh mục và trạng thái xác minh</summary>
        <div className="integration-diagnostics__content">
          <p><strong>Danh mục vận hành:</strong> địa điểm, tuyến và biểu phí đã lưu được quản lý tại các tab tương ứng.</p>
          <p><strong>Dữ liệu TV2:</strong> các địa điểm và tuyến nghiên cứu chỉ đọc, giữ nguyên provenance cùng trạng thái xác minh; candidate chưa được duyệt không trở thành tuyến vận hành.</p>
          <p><strong>Chưa khả dụng:</strong> quản lý chuyến sà lan, đối tác vận tải và tham số mùa chưa có thao tác trong ứng dụng.</p>
        </div>
      </details>
    </div>
  )
}
