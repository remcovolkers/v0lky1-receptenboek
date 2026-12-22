import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { KitchenSwitcher } from '../components/KitchenSwitcher';
import { PantryListContent } from '../components/PantryListContent';
import { PantryDrawerFilter, usePantry } from '../context/PantryContext';
import { DEFAULT_PANTRY_IDS } from '../utils/pantry';

export function PantryPage() {
  const {
    activeKitchen,
    activeCount,
    isDefault,
    resetPantryToDefaults,
    openRecipeCoach,
  } = usePantry();
  const [filter, setFilter] = useState<PantryDrawerFilter>('all');
  const coachBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    document.title = 'Voorraad — Receptenboek';
  }, []);

  return (
    <div className="pantry-page">
      <header className="editorial-page-head pantry-page-head">
        <div className="pantry-page-head-row">
          <h1 className="editorial-page-title">Voorraad</h1>
          <button
            ref={coachBtnRef}
            type="button"
            className="btn btn-outline btn-compact"
            aria-haspopup="dialog"
            onClick={() =>
              openRecipeCoach({
                initialPrompt:
                  'Wat kan ik lekker koken met wat ik nu in mijn voorraadkast heb? Geef 3 concrete ideeën met lage extra kosten.',
                returnFocusRef: coachBtnRef,
              })
            }
          >
            <Sparkles
              size={15}
              className="home-coach-btn-icon"
              aria-hidden="true"
            />
            <span>Wat kan ik koken?</span>
          </button>
        </div>
        <div className="pantry-page-sub-row">
          <p className="editorial-page-sub">
            {activeKitchen.name} · {activeCount} in huis · telt als €&nbsp;0,00
          </p>
          {!isDefault && (
            <button
              type="button"
              className="btn btn-outline btn-compact"
              onClick={resetPantryToDefaults}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Standaard {DEFAULT_PANTRY_IDS.size}</span>
            </button>
          )}
        </div>
      </header>

      <KitchenSwitcher className="page-kitchen-switcher" ariaLabel="Kies voorraadkeuken" />

      <PantryListContent
        filter={filter}
        onFilterChange={setFilter}
        showInlineReset={false}
      />
    </div>
  );
}
