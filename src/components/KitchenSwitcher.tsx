import { KeyboardEvent, useRef } from 'react';
import { usePantry } from '../context/PantryContext';
import { KitchenId } from '../utils/kitchens';

interface KitchenSwitcherProps {
  className?: string;
  ariaLabel?: string;
}

/**
 * Rustige onderstreepte keukenwissel (Warm Editorial Paper: nul pills, nul scrollbars).
 * Schakelt zowel de actieve voorraad als de eigen boodschappenlijst lokaal per apparaat.
 */
export function KitchenSwitcher({
  className,
  ariaLabel = 'Kies keuken',
}: KitchenSwitcherProps) {
  const { kitchens, activeKitchenId, setActiveKitchenId } = usePantry();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      nextIdx = (idx + 1) % kitchens.length;
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      nextIdx = (idx - 1 + kitchens.length) % kitchens.length;
    } else if (event.key === 'Home') {
      event.preventDefault();
      nextIdx = 0;
    } else if (event.key === 'End') {
      event.preventDefault();
      nextIdx = kitchens.length - 1;
    } else {
      return;
    }
    const target = kitchens[nextIdx];
    setActiveKitchenId(target.id as KitchenId);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <div
      className={`underline-tabs kitchen-switcher${className ? ` ${className}` : ''}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      {kitchens.map((kitchen, idx) => {
        const isActive = kitchen.id === activeKitchenId;
        return (
          <button
            key={kitchen.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            className={`underline-tab kitchen-switcher-tab${
              isActive ? ' underline-tab--active' : ''
            }`}
            onClick={() => setActiveKitchenId(kitchen.id)}
            onKeyDown={(event) => handleKeyDown(event, idx)}
          >
            {kitchen.name}
          </button>
        );
      })}
    </div>
  );
}
