import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Cloud,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { useTheme } from '../context/ThemeContext';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { DEFAULT_PANTRY_IDS } from '../utils/pantry';
import { AiSettingsPanel } from './AiSettingsPanel';
import { KitchenSwitcher } from './KitchenSwitcher';
import { PantryListContent } from './PantryListContent';
import { PantrySyncPanel } from './PantrySyncPanel';

interface PantryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function PantryDrawer({
  isOpen,
  onClose,
  returnFocusRef,
}: PantryDrawerProps) {
  const {
    activeKitchen,
    activeCount,
    isDefault,
    resetPantryToDefaults,
    drawerView,
    setDrawerView,
    drawerFilter: filter,
    setDrawerFilter: setFilter,
  } = usePantry();
  const { isDark, toggleTheme } = useTheme();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const syncTabRef = useRef<HTMLButtonElement | null>(null);
  const aiTabRef = useRef<HTMLButtonElement | null>(null);
  const prevDrawerViewRef = useRef(drawerView);
  const [cameFromPantryList, setCameFromPantryList] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setCameFromPantryList(false);
    }
  }, [isOpen]);

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  const isSettingsView = drawerView === 'sync' || drawerView === 'ai';

  // Verplaats focus alleen bij binnenkomst vanuit 'list' naar settings (niet bij tabwissel sync <-> ai)
  useEffect(() => {
    const prev = prevDrawerViewRef.current;
    prevDrawerViewRef.current = drawerView;
    if (!isOpen) return;
    if (prev === 'list' && (drawerView === 'sync' || drawerView === 'ai')) {
      window.requestAnimationFrame(() => {
        (drawerView === 'ai' ? aiTabRef : syncTabRef).current?.focus();
      });
    }
  }, [isOpen, drawerView]);

  const handleSettingsTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = drawerView === 'sync' ? 'ai' : 'sync';
      setDrawerView(next);
      (next === 'ai' ? aiTabRef : syncTabRef).current?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      setDrawerView('sync');
      syncTabRef.current?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      setDrawerView('ai');
      aiTabRef.current?.focus();
    }
  };

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef:
      isSettingsView || isCoarsePointer ? closeButtonRef : searchRef,
    returnFocusRef,
  });

  if (!isOpen) return null;

  return createPortal(
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="drawer-panel pantry-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pantry-drawer-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="pantry-drawer-title">
              {isSettingsView ? 'Instellingen' : 'Voorraadkast'}
            </h2>
            <span className="drawer-subtitle">
              {isSettingsView
                ? 'Weergave, privé GitHub-sync & Kookassistent'
                : `${activeKitchen.name} · ${activeCount} in huis · telt als €\u00A00,00`}
            </span>
          </div>
          <div className="drawer-header-actions">
            {!isSettingsView && (
              <button
                type="button"
                className="btn btn-outline btn-compact drawer-header-text-btn"
                onClick={() => {
                  setCameFromPantryList(true);
                  setDrawerView('sync');
                }}
              >
                <span>Sync &amp; AI</span>
              </button>
            )}
            <button
              ref={closeButtonRef}
              type="button"
              className="icon-action-btn"
              onClick={onClose}
              aria-label={isSettingsView ? 'Sluit instellingen' : 'Sluit voorraadkast'}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        {isSettingsView ? (
          <>
            <div className="settings-drawer-top">
              <div className="settings-theme-row">
                <div className="settings-theme-copy">
                  <span className="settings-theme-title">Donkere modus</span>
                  <span className="settings-theme-sub">
                    {isDark ? 'Warm avondthema actief' : 'Warm papier (licht)'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isDark}
                  aria-label="Donkere modus schakelen"
                  className={`pantry-hairline-row settings-theme-switch${
                    isDark ? ' pantry-hairline-row--active' : ''
                  }`}
                  onClick={toggleTheme}
                >
                  {isDark ? (
                    <Moon size={15} aria-hidden="true" />
                  ) : (
                    <Sun size={15} aria-hidden="true" />
                  )}
                  <span className="pantry-switch-track" aria-hidden="true">
                    <span className="pantry-switch-thumb" />
                  </span>
                </button>
              </div>

              <div
                className="underline-tabs settings-underline-tabs"
                role="tablist"
                aria-label="Sync en AI instellingen"
              >
                <button
                  ref={syncTabRef}
                  id="settings-tab-sync"
                  type="button"
                  role="tab"
                  aria-selected={drawerView === 'sync'}
                  aria-controls="settings-tabpanel-sync"
                  tabIndex={drawerView === 'sync' ? 0 : -1}
                  className={`underline-tab${
                    drawerView === 'sync' ? ' underline-tab--active' : ''
                  }`}
                  onClick={() => setDrawerView('sync')}
                  onKeyDown={handleSettingsTabKeyDown}
                >
                  <Cloud size={15} aria-hidden="true" />
                  <span>Gist-sync</span>
                </button>
                <button
                  ref={aiTabRef}
                  id="settings-tab-ai"
                  type="button"
                  role="tab"
                  aria-selected={drawerView === 'ai'}
                  aria-controls="settings-tabpanel-ai"
                  tabIndex={drawerView === 'ai' ? 0 : -1}
                  className={`underline-tab${
                    drawerView === 'ai' ? ' underline-tab--active' : ''
                  }`}
                  onClick={() => setDrawerView('ai')}
                  onKeyDown={handleSettingsTabKeyDown}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  <span>Kookassistent</span>
                </button>
              </div>
            </div>

            <div
              id={
                drawerView === 'ai'
                  ? 'settings-tabpanel-ai'
                  : 'settings-tabpanel-sync'
              }
              className="drawer-body pantry-drawer-body"
              tabIndex={0}
              role="tabpanel"
              aria-labelledby={
                drawerView === 'ai' ? 'settings-tab-ai' : 'settings-tab-sync'
              }
            >
              {drawerView === 'ai' ? <AiSettingsPanel /> : <PantrySyncPanel />}
            </div>

            <div className="drawer-footer pantry-drawer-footer">
              {cameFromPantryList && (
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => {
                    setCameFromPantryList(false);
                    setDrawerView('list');
                  }}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Voorraadkast</span>
                </button>
              )}
              <button
                key="settings-close"
                type="button"
                className="btn btn-secondary drawer-done-btn"
                onClick={onClose}
              >
                Sluiten
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="drawer-kitchen-switcher-wrap">
              <KitchenSwitcher ariaLabel="Kies voorraadkeuken" />
            </div>
            <div
              className="drawer-body pantry-drawer-body"
              tabIndex={0}
              role="region"
              aria-label="Inhoud mijn voorraadkast"
            >
              <PantryListContent
                showRecipeFilter
                filter={filter}
                onFilterChange={setFilter}
                searchInputRef={searchRef}
                fallbackFocusRef={dialogRef}
              />
            </div>

            <div className="drawer-footer pantry-drawer-footer">
              {!isDefault && (
                <button
                  type="button"
                  className="btn btn-outline btn-compact pantry-reset-btn"
                  onClick={resetPantryToDefaults}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>Standaard {DEFAULT_PANTRY_IDS.size}</span>
                </button>
              )}
              <button
                key="pantry-close"
                type="button"
                className="btn btn-primary drawer-done-btn"
                onClick={onClose}
              >
                Klaar ({activeCount} in huis)
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
