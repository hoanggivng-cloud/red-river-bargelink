import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { PlanReport } from '../../utils/planReport'
import { PlanReportPrint } from './PlanReportPrint'

export function openPlanReportPrint(preview: Window, report: PlanReport): void {
  const doc = preview.document
  doc.documentElement.lang = 'vi'
  doc.title = report.filename
  const container = doc.createElement('div')
  doc.body.replaceChildren(container)
  const root = createRoot(container)
  flushSync(() => root.render(createElement(PlanReportPrint, { report, onPrint: () => preview.print() })))
  preview.addEventListener('pagehide', () => root.unmount(), { once: true })
}
