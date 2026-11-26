import { EFFORT_DESCRIPTIONS, EffortLevel } from '../types/recipe';

interface EffortBadgeProps {
  effort: EffortLevel;
  showDescription?: boolean;
}

export function EffortBadge({ effort, showDescription = false }: EffortBadgeProps) {
  const modifier = effort.toLowerCase();
  const description = EFFORT_DESCRIPTIONS[effort];

  return (
    <span
      className={`effort-badge effort-badge--${modifier}`}
      title={`Effort level ${effort}: ${description}`}
    >
      <span className="effort-dot" aria-hidden="true" />
      <span>
        Effort: {effort}
        {showDescription ? ` · ${description}` : ''}
      </span>
    </span>
  );
}
