import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { HybridResearchReport } from '../../utils/hybridResearch'
import { HybridResearchReportPrint } from './HybridResearchReportPrint'

export function openHybridReportPrint(preview: Window, report: HybridResearchReport): void {
  const doc = preview.document
  doc.documentElement.lang = 'vi'
  doc.title = report.filename
  const container = doc.createElement('div')
  doc.body.replaceChildren(container)
  const root = createRoot(container)
  flushSync(() => root.render(createElement(HybridResearchReportPrint, { report, onPrint: () => preview.print() })))
  preview.addEventListener('pagehide', () => root.unmount(), { once: true })
}
