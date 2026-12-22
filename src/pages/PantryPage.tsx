import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { KitchenSwitcher } from '../components/KitchenSwitcher';
import { PantryListContent } from '../components/PantryListContent';
import { PantryDrawerFilter, usePantry } from '../context/PantryContext';
import { DEFAULT_PANTRY_IDS } from '../utils/pantry';

export function PantryPage() {
  const { activeKitchen, activeCount, isDefault, resetPantryToDefaults } = usePantry();
  const [filter, setFilter] = useState<PantryDrawerFilter>('all');

  useEffect(() => {
    document.title = 'Voorraad — Receptenboek';
  }, []);

  return (
    <div className="pantry-page">
      <header className="editorial-page-head">
        <div>
          <h1 className="editorial-page-title">Voorraad</h1>
          <p className="editorial-page-sub">
            {activeKitchen.name} · {activeCount} in huis · telt als €&nbsp;0,00
          </p>
        </div>
        {!isDefault && (
          <button
            type="button"
            className="text-link-btn"
            onClick={resetPantryToDefaults}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Standaard {DEFAULT_PANTRY_IDS.size}</span>
          </button>
        )}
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
