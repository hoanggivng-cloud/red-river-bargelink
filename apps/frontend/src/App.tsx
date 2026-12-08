import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { AppShell } from './components/layout/AppShell'
import { StateNotice } from './components/ui/StateNotice'
import {
  getHashForPage,
  getPageById,
  getPageFromHash,
  type PageId,
} from './config/navigation'
import { DataModeProvider } from './context/DataModeContext'
import { useHealthStatus } from './hooks/useHealthStatus'
import { OverviewPage } from './pages/OverviewPage'
import './App.css'

const CatalogPage = lazy(() => import('./pages/CatalogPage').then(({ CatalogPage }) => ({ default: CatalogPage })))
const ComparisonPage = lazy(() => import('./pages/ComparisonPage').then(({ ComparisonPage }) => ({ default: ComparisonPage })))
const EirPage = lazy(() => import('./pages/EirPage').then(({ EirPage }) => ({ default: EirPage })))
const PlanningPage = lazy(() => import('./pages/PlanningPage').then(({ PlanningPage }) => ({ default: PlanningPage })))
const ResultsPage = lazy(() => import('./pages/ResultsPage').then(({ ResultsPage }) => ({ default: ResultsPage })))
const ShipmentsPage = lazy(() => import('./pages/ShipmentsPage').then(({ ShipmentsPage }) => ({ default: ShipmentsPage })))
const WhatIfPage = lazy(() => import('./pages/WhatIfPage').then(({ WhatIfPage }) => ({ default: WhatIfPage })))

class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <StateNotice
        kind="error"
        title="Không thể mở màn hình"
        description="Hãy tải lại trang hoặc chọn màn hình khác trong menu."
        actionLabel="Tải lại trang"
        onAction={() => window.location.reload()}
      />
    )
  }
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>(() =>
    getPageFromHash(window.location.hash),
  )
  const { state: healthState, refresh: refreshHealth } = useHealthStatus()

  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, '', getHashForPage(activePage))
    }

    const handleHashChange = () => {
      setActivePage(getPageFromHash(window.location.hash))
    }

    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [activePage])

  const currentPage = getPageById(activePage)

  useEffect(() => {
    document.title = `${currentPage.name} · Red River BargeLink`
  }, [currentPage.name])

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return (
          <OverviewPage
            healthState={healthState}
            onRefreshHealth={refreshHealth}
          />
        )
      case 'shipments':
        return <ShipmentsPage />
      case 'eir':
        return <EirPage />
      case 'planning':
        return <PlanningPage />
      case 'results':
        return <ResultsPage />
      case 'comparison':
        return <ComparisonPage />
      case 'what-if':
        return <WhatIfPage />
      case 'catalog':
        return <CatalogPage />
    }
  }

  return (
    <DataModeProvider>
      <AppShell
        activePage={activePage}
        currentPage={currentPage}
        healthState={healthState}
      >
        <PageErrorBoundary key={activePage}>
          <Suspense fallback={
            <StateNotice
              kind="loading"
              title={`Đang mở ${currentPage.name}…`}
              description="Đang tải màn hình đã chọn."
            />
          }>
            {renderPage()}
          </Suspense>
        </PageErrorBoundary>
      </AppShell>
    </DataModeProvider>
  )
}
