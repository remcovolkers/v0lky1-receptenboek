import { EFFORT_DESCRIPTIONS, EffortLevel } from '../types/recipe';

interface EffortBadgeProps {
  effort: EffortLevel;
  maxEffort?: EffortLevel;
  showDescription?: boolean;
}

export function EffortBadge({
  effort,
  maxEffort,
  showDescription = false,
}: EffortBadgeProps) {
  const modifier = effort.toLowerCase();
  const hasRange = Boolean(maxEffort && maxEffort !== effort);
  const description = EFFORT_DESCRIPTIONS[effort];
  const labelText = hasRange ? `${effort} – ${maxEffort}` : effort;
  const titleText = hasRange
    ? `Effort level ${effort} tot ${maxEffort} (afhankelijk van gekozen uitvoering)`
    : `Effort level ${effort}: ${description}`;

  return (
    <span
      className={`effort-badge effort-badge--${modifier}`}
      title={titleText}
    >
      <span className="effort-dot" aria-hidden="true" />
      <span>
        Effort: {labelText}
        {!hasRange && showDescription ? ` · ${description}` : ''}
      </span>
    </span>
  );
}
