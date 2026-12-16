export type PlanningStepState = 'completed' | 'active' | 'pending'

export type PlanningStepItem = {
  number: 1 | 2 | 3
  title: string
  detail?: string
  state: PlanningStepState
}

type PlanningStepperProps = {
  steps: readonly PlanningStepItem[]
  ariaLabel?: string
}

export function PlanningStepper({
  steps,
  ariaLabel = 'Tiến trình lập kế hoạch',
}: PlanningStepperProps) {
  return (
    <nav className="f5-stepper" aria-label={ariaLabel}>
      <ol className="f5-stepper__list">
        {steps.map((step, index) => (
          <li
            key={step.number}
            className={`f5-stepper__item f5-stepper__item--${step.state}`}
          >
            <div className="f5-stepper__node" aria-hidden="true">
              {step.state === 'completed' ? '✓' : step.number}
            </div>
            <div className="f5-stepper__text">
              <span className="f5-stepper__title">{step.title}</span>
              {step.detail && (
                <span className="f5-stepper__detail">{step.detail}</span>
              )}
            </div>
            {index < steps.length - 1 && (
              <span className="f5-stepper__connector" aria-hidden="true" />
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
