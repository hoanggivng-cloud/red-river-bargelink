import { useEffect, useState } from 'react'
import { BreakevenPanel } from '../components/planning/BreakevenPanel'
import { WeeklyPlanningPanel } from '../components/planning/WeeklyPlanningPanel'
import { ResearchOptimizerPanel } from '../components/planning/ResearchOptimizerPanel'
import { PageHeader } from '../components/ui/PageHeader'
import { getHashQueryParam, navigateToHash } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'

type PlanningTab = 'f4' | 'f5'

function getPlanningTabFromHash(): PlanningTab {
  return getHashQueryParam(window.location.hash, 'tab') === 'f5' ? 'f5' : 'f4'
}

export function PlanningPage() {
  const { dataMode, mockVersion } = useDataMode()
  const [activeTab, setActiveTab] = useState<PlanningTab>(getPlanningTabFromHash)

  useEffect(() => {
    const handleHashChange = () => {
      setActiveTab(getPlanningTabFromHash())
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  return (
    <div className="page-stack">
      <PageHeader
        featureCode="F4 · F5 · F8"
        title="Lập kế hoạch & tính hòa vốn"
        subtitle="Tính hòa vốn nhanh một lô giữa xe tải thẳng và sà lan (F4) hoặc cấu hình bài toán tối ưu phân bổ lô hàng tuần (F5)."
        stageLabel={
          activeTab === 'f4'
            ? dataMode === 'mock'
              ? 'F4 · MOCK UI'
              : 'F4 · Giao diện TV6-04'
            : dataMode === 'mock'
              ? 'F5 · MOCK UI'
              : 'F5 UI · Chờ POST /plans'
        }
        stageTone={dataMode === 'mock' ? 'warning' : 'info'}
        actions={
          <div className="segmented" role="tablist" aria-label="Chế độ lập kế hoạch">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'f4'}
              className={
                activeTab === 'f4'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => navigateToHash('#/planning?tab=f4')}
            >
              F4 · Hòa vốn nhanh
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'f5'}
              className={
                activeTab === 'f5'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => navigateToHash('#/planning?tab=f5')}
            >
              F5 · Kế hoạch tuần
            </button>
          </div>
        }
      />

      {activeTab === 'f4' ? (
        <BreakevenPanel key={`f4-${dataMode}-${mockVersion}`} />
      ) : (
        <WeeklyPlanningPanel key={`f5-${dataMode}-${mockVersion}`} />
      )}
      <ResearchOptimizerPanel />
    </div>
  )
}
