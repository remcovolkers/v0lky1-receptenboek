import { BookOpen, Moon, Settings, Sun } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { GistSyncStatus } from '../utils/gistSync';

interface HeaderProps {
  activePantryCount: number;
  shoppingListCount: number;
  shoppingListEntryCount: number;
  syncStatus: GistSyncStatus;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  settingsTriggerRef: React.RefObject<HTMLButtonElement | null>;
}

function getSettingsAriaLabel(status: GistSyncStatus): string {
  switch (status) {
    case 'error':
      return 'Instellingen — synchronisatiefout, open om te herstellen';
    case 'offline':
      return 'Instellingen — offline, synchronisatie in wachtrij';
    case 'syncing':
      return 'Instellingen — bezig met synchroniseren';
    case 'synced':
      return 'Instellingen — gesynchroniseerd';
    default:
      return 'Instellingen, sync en kookassistent';
  }
}

export function Header({
  activePantryCount,
  shoppingListCount,
  shoppingListEntryCount,
  syncStatus,
  isDark,
  onToggleTheme,
  onOpenSettings,
  settingsTriggerRef,
}: HeaderProps) {
  const location = useLocation();
  const isOnRecipeDetail = location.pathname.startsWith('/recept/');
  const isOnRecipes = location.pathname === '/' || isOnRecipeDetail;
  const isOnShopping = location.pathname === '/boodschappen';
  const isOnPantry = location.pathname === '/voorraad';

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

  const showSyncDot =
    syncStatus === 'error' ||
    syncStatus === 'offline' ||
    syncStatus === 'synced' ||
    syncStatus === 'syncing';

  return (
    <>
      <a href="#main-content" className="skip-link">
        Direct naar inhoud
      </a>
      <header
        className={`site-header${
          isOnRecipeDetail ? ' site-header--hide-mobile' : ''
        }`}
      >
        <div className="site-header-inner">
          <Link to="/" className="brand-link">
            <span className="brand-mark" aria-hidden="true">
              <BookOpen size={19} strokeWidth={2} />
            </span>
            <span className="brand-title">Receptenboek</span>
          </Link>

          <nav className="desktop-nav" aria-label="Hoofdnavigatie">
            <Link
              to="/"
              className={`desktop-nav-link${
                isOnRecipes ? ' desktop-nav-link--active' : ''
              }`}
              aria-current={location.pathname === '/' ? 'page' : undefined}
            >
              Recepten
            </Link>
            <Link
              to="/boodschappen"
              className={`desktop-nav-link${
                isOnShopping ? ' desktop-nav-link--active' : ''
              }`}
              aria-current={isOnShopping ? 'page' : undefined}
              title={shoppingTitle}
            >
              <span>Boodschappen</span>
              {shoppingListCount > 0 && (
                <span className="desktop-nav-count">· {shoppingListCount}</span>
              )}
            </Link>
            <Link
              to="/voorraad"
              className={`desktop-nav-link${
                isOnPantry ? ' desktop-nav-link--active' : ''
              }`}
              aria-current={isOnPantry ? 'page' : undefined}
              title={`Voorraad (${activePantryCount} in huis)`}
            >
              <span>Voorraad</span>
            </Link>
          </nav>

          <div className="header-actions">
            <button
              type="button"
              className="icon-action-btn header-theme-btn"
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
                <Sun size={19} strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <Moon size={19} strokeWidth={1.8} aria-hidden="true" />
              )}
            </button>

            <button
              ref={settingsTriggerRef}
              type="button"
              className="icon-action-btn header-settings-btn"
              onClick={onOpenSettings}
              aria-haspopup="dialog"
              aria-label={getSettingsAriaLabel(syncStatus)}
              title={getSettingsAriaLabel(syncStatus)}
              data-sync-status={syncStatus}
            >
              <Settings size={19} strokeWidth={1.8} aria-hidden="true" />
              {showSyncDot && (
                <span
                  className={`header-sync-dot header-sync-dot--${syncStatus}`}
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
      </header>
    </>
  );
}
