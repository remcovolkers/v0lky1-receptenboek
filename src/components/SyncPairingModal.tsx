import { useRef, useState } from 'react';
import { AlertCircle, Cloud, ShieldCheck, Sparkles, X } from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { GistSyncError } from '../utils/gistSync';

export function SyncPairingModal() {
  const {
    pendingPairing,
    syncConfig,
    acceptPendingPairing,
    dismissPendingPairing,
  } = usePantry();

  const [isConnecting, setIsConnecting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);

  const isOpen = Boolean(pendingPairing);

  const handleDismiss = () => {
    if (isConnecting) return;
    setErrorText(null);
    dismissPendingPairing();
  };

  useDialogFocusTrap({
    isOpen,
    onClose: handleDismiss,
    dialogRef,
    initialFocusRef: confirmButtonRef,
  });

  if (!pendingPairing) return null;

  const hasGist = Boolean(pendingPairing.gistId && pendingPairing.token);
  const hasAi = Boolean(pendingPairing.aiApiKey);
  const hasRepoToken = Boolean(pendingPairing.repoWriteToken);

  const shortGistId = pendingPairing.gistId
    ? pendingPairing.gistId.length > 10
      ? `${pendingPairing.gistId.slice(0, 10)}…`
      : pendingPairing.gistId
    : '';
  const replacingDifferentGist =
    hasGist && Boolean(syncConfig) && syncConfig?.gistId !== pendingPairing.gistId;

  const titleText =
    hasGist && hasAi
      ? 'Sync & Kookassistent koppelen?'
      : hasAi
      ? 'Kookassistent koppelen?'
      : 'Voorraad-sync koppelen?';

  const subtitleParts: string[] = [];
  if (hasGist) subtitleParts.push(`Privé GitHub Gist (${shortGistId})`);
  if (hasAi) subtitleParts.push('Gemini Kookassistent');
  if (hasRepoToken) subtitleParts.push('Definitief opslaan in repo');

  const handleConfirm = async () => {
    setIsConnecting(true);
    setErrorText(null);
    try {
      await acceptPendingPairing();
    } catch (err) {
      setErrorText(
        err instanceof GistSyncError
          ? err.message
          : 'Koppelen mislukt. Controleer of de link compleet is en of je internet hebt.'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  return (
    <div
      className="modal-backdrop modal-backdrop--center"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleDismiss();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="pairing-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-pairing-modal-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="sync-pairing-modal-title">{titleText}</h2>
            <span className="drawer-subtitle">{subtitleParts.join(' · ')}</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={handleDismiss}
            disabled={isConnecting}
            aria-label="Annuleer koppelen"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="pairing-modal-body">
          <p>
            Je hebt een koppel-link geopend voor dit receptenboek. Dit wordt op dit
            apparaat ingesteld:
          </p>

          <ul className="pairing-items-list">
            {hasGist && (
              <li>
                <strong>Beide keukens (Remco &amp; Melany) &amp; aanpassingen</strong>{' '}
                via privé GitHub Gist <code>{shortGistId}</code>
              </li>
            )}
            {hasAi && (
              <li>
                <strong>AI-Kookassistent</strong> (gedeelde Gemini Auth Key)
              </li>
            )}
            {hasRepoToken && (
              <li>
                <strong>Definitief opslaan</strong> (GitHub recept-schrijftoken)
              </li>
            )}
          </ul>

          <p className="sync-privacy-note">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              {hasGist
                ? 'Je lokale voorraad wordt veilig samengevoegd — er gaat niets verloren. '
                : ''}
              Alle sleutels blijven uitsluitend lokaal op dit apparaat en zijn al uit
              je adresbalk gewist.
            </span>
          </p>

          {replacingDifferentGist && (
            <div className="status-banner status-banner--warn" role="status">
              Dit apparaat was al gekoppeld aan een andere Gist. Koppelen vervangt de
              huidige sync-verbinding.
            </div>
          )}

          {errorText && (
            <div className="status-banner status-banner--error" role="alert">
              <div className="sync-error-row">
                <AlertCircle size={17} aria-hidden="true" />
                <span>{errorText}</span>
              </div>
            </div>
          )}
        </div>

        <div className="pairing-modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleDismiss}
            disabled={isConnecting}
          >
            Annuleren
          </button>
          <button
            ref={confirmButtonRef}
            type="button"
            className="btn btn-primary"
            onClick={() => void handleConfirm()}
            disabled={isConnecting}
          >
            {hasGist ? (
              <Cloud size={18} aria-hidden="true" />
            ) : (
              <Sparkles size={18} aria-hidden="true" />
            )}
            <span>
              {isConnecting
                ? 'Koppelen…'
                : hasGist
                ? 'Koppelen & synchroniseren'
                : 'Kookassistent koppelen'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
