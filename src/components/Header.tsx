import { AlertCircle, BookOpen, Cloud, CloudOff, Package, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { GistSyncStatus } from '../utils/gistSync';

interface HeaderProps {
  activePantryCount: number;
  isCustomPantry: boolean;
  syncStatus: GistSyncStatus;
  onOpenPantry: () => void;
  pantryTriggerRef: React.RefObject<HTMLButtonElement | null>;
}

function getSyncTitle(status: GistSyncStatus): string | undefined {
  switch (status) {
    case 'synced':
      return 'Voorraadkast gesynchroniseerd met je privé GitHub Gist';
    case 'syncing':
      return 'Voorraadkast wordt gesynchroniseerd…';
    case 'offline':
      return 'Offline — wijzigingen in je voorraadkast worden later gesynct';
    case 'error':
      return 'Synchronisatiefout — open de voorraadkast om te herstellen';
    default:
      return undefined;
  }
}

export function Header({
  activePantryCount,
  isCustomPantry,
  syncStatus,
  onOpenPantry,
  pantryTriggerRef,
}: HeaderProps) {
  const showSyncBadge = syncStatus !== 'unconfigured' && syncStatus !== 'idle';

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

          <button
            ref={pantryTriggerRef}
            type="button"
            className={`btn btn-secondary header-pantry-btn${
              isCustomPantry ? ' header-pantry-btn--custom' : ''
            }`}
            onClick={onOpenPantry}
            aria-haspopup="dialog"
            title={getSyncTitle(syncStatus)}
            data-sync-status={syncStatus}
          >
            <Package size={18} aria-hidden="true" />
            <span>Voorraad ({activePantryCount})</span>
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
      </header>
    </>
  );
}
