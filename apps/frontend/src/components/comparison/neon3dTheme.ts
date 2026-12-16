import type { F7AlternativeSummary } from '../../types/comparison'

export type ComparisonBarDatum = {
  referenceInvalid?: boolean
  alt: Pick<
    F7AlternativeSummary,
    'label' | 'shortLabel' | 'accentColor' | 'availability' | 'availabilityReason'
  > & { key: string }
  numericValue: number | null
  displayValue: string
  subValue: string
}

type PillarColor = (token: string) => string

export function getNeonPillarTheme(
  key: string,
  color: PillarColor = (token) => 'var(' + token + ')',
) {
  const normalized = key.toLowerCase()
  const token =
    normalized === 'all_road' || normalized === 'all_truck'
      ? '--alternative-reference'
      : normalized === 'milp' || normalized === 'optimal'
        ? '--alternative-milp'
        : '--alternative-heuristic'

  return {
    accentColor: color(token),
    topColor: color(token + '-light'),
    sideColor: color(token + '-depth'),
  }
}
