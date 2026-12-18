import {
  AlertCircle,
  BookOpen,
  Cloud,
  CloudOff,
  Moon,
  Package,
  RefreshCw,
  ShoppingCart,
  Sun,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { GistSyncStatus } from '../utils/gistSync';

interface HeaderProps {
  activePantryCount: number;
  isCustomPantry: boolean;
  shoppingListCount: number;
  shoppingListEntryCount: number;
  syncStatus: GistSyncStatus;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenPantry: () => void;
  pantryTriggerRef: React.RefObject<HTMLButtonElement | null>;
}

function getSyncTitle(status: GistSyncStatus): string | undefined {
  switch (status) {
    case 'synced':
      return 'Voorraad, vastgezette recepten en boodschappenlijst gesynchroniseerd met je privé GitHub Gist';
    case 'syncing':
      return 'Bezig met synchroniseren…';
    case 'offline':
      return 'Offline — wijzigingen worden later gesynct';
    case 'error':
      return 'Synchronisatiefout — open de voorraadkast om te herstellen';
    default:
      return undefined;
  }
}

export function Header({
  activePantryCount,
  isCustomPantry,
  shoppingListCount,
  shoppingListEntryCount,
  syncStatus,
  isDark,
  onToggleTheme,
  onOpenPantry,
  pantryTriggerRef,
}: HeaderProps) {
  const location = useLocation();
  const isOnShoppingPage = location.pathname === '/boodschappen';
  const showSyncBadge = syncStatus !== 'unconfigured' && syncStatus !== 'idle';

  const shoppingTitle =
    shoppingListEntryCount > 0
      ? `Boodschappenlijst (${shoppingListEntryCount} ${
          shoppingListEntryCount === 1 ? 'gerecht' : 'gerechten'
        })`
      : shoppingListCount > 0
      ? `Boodschappenlijst (${shoppingListCount} ${
          shoppingListCount === 1 ? 'item' : 'items'
        })`
      : 'Boodschappenlijst';

  return (
    <>
      <a href="#main-content" className="skip-link">
        Direct naar inhoud
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="brand-link">
            <span className="brand-mark" aria-hidden="true">
              <BookOpen size={20} strokeWidth={2.2} />
            </span>
            <span className="brand-text">
              <span className="brand-title">Receptenboek</span>
              <span className="brand-subtitle">Koken vanaf de basis</span>
            </span>
          </Link>

          <div className="header-actions">
            <button
              type="button"
              className="btn btn-secondary btn-icon header-theme-btn"
              onClick={onToggleTheme}
              aria-label={
                isDark
                  ? 'Schakel naar lichte modus'
                  : 'Schakel naar donkere modus'
              }
              title={
                isDark
                  ? 'Schakel naar lichte modus'
                  : 'Schakel naar donkere modus'
              }
            >
              {isDark ? (
                <Sun size={18} aria-hidden="true" />
              ) : (
                <Moon size={18} aria-hidden="true" />
              )}
            </button>

            <Link
              to="/boodschappen"
              className={`btn btn-secondary header-shopping-btn${
                isOnShoppingPage
                  ? ' header-shopping-btn--active'
                  : shoppingListCount > 0
                  ? ' header-shopping-btn--has-items'
                  : ''
              }`}
              aria-current={isOnShoppingPage ? 'page' : undefined}
              title={shoppingTitle}
            >
              <ShoppingCart
                size={17}
                className="header-shopping-icon"
                aria-hidden="true"
              />
              <span className="header-responsive-label">Boodschappen</span>
              {shoppingListCount > 0 && (
                <span className="header-count-pill">{shoppingListCount}</span>
              )}
            </Link>

            <button
              ref={pantryTriggerRef}
              type="button"
              className={`btn btn-secondary header-pantry-btn${
                isCustomPantry ? ' header-pantry-btn--custom' : ''
              }`}
              onClick={onOpenPantry}
              aria-haspopup="dialog"
              title={getSyncTitle(syncStatus) ?? `Voorraad (${activePantryCount})`}
              data-sync-status={syncStatus}
            >
              <Package size={17} className="header-pantry-icon" aria-hidden="true" />
              <span className="header-responsive-label">
                Voorraad ({activePantryCount})
              </span>
              <span className="header-pantry-mobile-count" aria-hidden="true">
                {activePantryCount}
              </span>
              {showSyncBadge && (
                <span
                  className={`header-sync-indicator header-sync-indicator--${syncStatus}`}
                  aria-hidden="true"
                >
                  {syncStatus === 'syncing' ? (
                    <RefreshCw size={13} className="sync-icon--spin" />
                  ) : syncStatus === 'offline' ? (
                    <CloudOff size={13} />
                  ) : syncStatus === 'error' ? (
                    <AlertCircle size={13} />
                  ) : (
                    <Cloud size={13} />
                  )}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>
    </>
  );
}
