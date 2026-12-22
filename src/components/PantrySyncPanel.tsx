import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  CloudOff,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import {
  buildSyncPairingUrl,
  extractGistId,
  formatSyncRelativeTime,
  GistSyncError,
  GITHUB_NEW_TOKEN_URL,
} from '../utils/gistSync';

export function PantrySyncPanel() {
  const {
    syncConfig,
    syncStatus,
    syncError,
    syncNow,
    connectNewGist,
    connectExistingGist,
    updateSyncToken,
    disconnectSync,
    aiConfig,
    isAiConfigured,
  } = usePantry();

  const [tokenInput, setTokenInput] = useState('');
  const [gistIdInput, setGistIdInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localMessage, setLocalMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [includeAiInQr, setIncludeAiInQr] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);

  const [showTokenRefresh, setShowTokenRefresh] = useState(false);
  const [refreshTokenInput, setRefreshTokenInput] = useState('');
  const [showRefreshToken, setShowRefreshToken] = useState(false);

  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  // Genereer 100% lokale client-side QR-code pas wanneer de gebruiker op "Toon koppel-QR-code" klikt
  useEffect(() => {
    if (!showQr || !syncConfig) {
      setQrDataUrl(null);
      return;
    }

    let cancelled = false;
    const pairingUrl = buildSyncPairingUrl(
      syncConfig.gistId,
      syncConfig.token,
      undefined,
      includeAiInQr && isAiConfigured && aiConfig?.geminiApiKey
        ? { aiApiKey: aiConfig.geminiApiKey, aiModel: aiConfig.model }
        : undefined
    );

    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(pairingUrl, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 440,
          color: {
            dark: '#1f1a17',
            light: '#ffffff',
          },
        })
      )
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [showQr, syncConfig, includeAiInQr, isAiConfigured, aiConfig]);

  // Open token-vernieuw formulier automatisch als een 401/403 tokenfout optreedt
  useEffect(() => {
    if (syncError?.needsTokenRefresh) {
      setShowTokenRefresh(true);
    }
  }, [syncError]);

  const handleConnectSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanToken = tokenInput.trim();
    const rawGist = gistIdInput.trim();

    if (!cleanToken) {
      setLocalMessage({
        tone: 'error',
        text: 'Plak eerst je persoonlijke GitHub-token (met gist-rechten).',
      });
      return;
    }

    if (rawGist && !extractGistId(rawGist)) {
      setLocalMessage({
        tone: 'error',
        text: 'Dat lijkt geen geldig Gist-ID of gist.github.com-link. Laat leeg om een nieuwe privé-Gist aan te maken.',
      });
      return;
    }

    setIsSubmitting(true);
    setLocalMessage(null);

    try {
      if (rawGist) {
        await connectExistingGist(rawGist, cleanToken);
        setLocalMessage({
          tone: 'ok',
          text: 'Gekoppeld met je bestaande privé-Gist en voorraad direct samengevoegd.',
        });
      } else {
        await connectNewGist(cleanToken);
        setLocalMessage({
          tone: 'ok',
          text: 'Privé-Gist aangemaakt en gekoppeld! Je kunt nu je telefoon via QR koppelen.',
        });
      }
      setTokenInput('');
      setGistIdInput('');
      setShowToken(false);
    } catch (err) {
      const msg =
        err instanceof GistSyncError
          ? err.message
          : 'Koppelen mislukt. Controleer je token en internetverbinding.';
      setLocalMessage({ tone: 'error', text: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRefreshTokenSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const clean = refreshTokenInput.trim();
    if (!clean) {
      setLocalMessage({ tone: 'error', text: 'Vul eerst je nieuwe GitHub-token in.' });
      return;
    }

    setIsSubmitting(true);
    setLocalMessage(null);
    try {
      await updateSyncToken(clean);
      setRefreshTokenInput('');
      setShowRefreshToken(false);
      setShowTokenRefresh(false);
      setLocalMessage({
        tone: 'ok',
        text: 'Token vernieuwd en voorraad succesvol gesynchroniseerd.',
      });
    } catch (err) {
      const msg =
        err instanceof GistSyncError
          ? err.message
          : 'Kon het nieuwe token niet verifiëren.';
      setLocalMessage({ tone: 'error', text: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyPairingLink = async () => {
    if (!syncConfig) return;
    const pairingUrl = buildSyncPairingUrl(
      syncConfig.gistId,
      syncConfig.token,
      undefined,
      includeAiInQr && isAiConfigured && aiConfig?.geminiApiKey
        ? { aiApiKey: aiConfig.geminiApiKey, aiModel: aiConfig.model }
        : undefined
    );
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(pairingUrl);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = pairingUrl;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedLink(true);
      setLocalMessage({
        tone: 'ok',
        text: 'Koppel-link gekopieerd. Deel deze uitsluitend met je eigen apparaten.',
      });
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setLocalMessage({
        tone: 'error',
        text: 'Kon koppel-link niet naar klembord kopiëren. Gebruik eventueel de QR-code.',
      });
    }
  };

  const handleManualSync = async () => {
    setLocalMessage(null);
    const ok = await syncNow({ forceFull: true });
    if (ok) {
      setLocalMessage({ tone: 'ok', text: 'Voorraadkast is helemaal bijgewerkt.' });
    }
  };

  const handleDisconnect = () => {
    disconnectSync();
    setShowQr(false);
    setShowTokenRefresh(false);
    setConfirmDisconnect(false);
    setLocalMessage({
      tone: 'ok',
      text: 'Apparaat losgekoppeld. Je lokale voorraad is bewaard en het token is gewist.',
    });
  };

  if (!syncConfig) {
    const hasGistId = gistIdInput.trim().length > 0;
    return (
      <div className="sync-panel">
        <p className="drawer-intro">
          Synchroniseer{' '}
          <strong>
            beide keukens (Remco &amp; Melany: voorraad en boodschappenlijst),
            vastgezette recepten en aanpassingen
          </strong>{' '}
          automatisch via een <strong>privé GitHub Gist</strong> — gratis en
          zonder eigen server. Welke keuken openstaat blijft lokaal per apparaat.
        </p>

        {localMessage && (
          <div
            className={`status-banner${
              localMessage.tone === 'error' ? ' status-banner--error' : ''
            }`}
            role="status"
            aria-live="polite"
          >
            {localMessage.text}
          </div>
        )}

        <section className="sync-card" aria-label="Stappenplan GitHub-token">
          <h3 className="sync-card-title">In 3 stappen instellen</h3>
          <ol className="sync-steps-list">
            <li>
              Maak op GitHub een persoonlijk token aan met alléén het vinkje bij{' '}
              <code>gist</code>:{' '}
              <a
                href={GITHUB_NEW_TOKEN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="sync-inline-link"
              >
                <span>Open GitHub token-pagina</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </li>
            <li>
              Klik op <em>Generate token</em> en kopieer de sleutel (<code>ghp_…</code>).
            </li>
            <li>
              Plak hieronder en start een nieuwe privé-sync. Koppel daarna je telefoon
              met één QR-scan.
            </li>
          </ol>
        </section>

        <form className="sync-card sync-form" onSubmit={(e) => void handleConnectSubmit(e)}>
          <div className="sync-field">
            <label htmlFor="sync-token-input" className="sync-field-label">
              GitHub-token (alleen <code>gist</code>-rechten)
            </label>
            <div className="sync-secret-wrap">
              <input
                id="sync-token-input"
                type={showToken ? 'text' : 'password'}
                className="sync-input sync-input--secret"
                placeholder="ghp_..."
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                required
              />
              <button
                type="button"
                className="btn btn-ghost btn-icon sync-secret-toggle"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? 'Verberg GitHub-token' : 'Toon GitHub-token'}
              >
                {showToken ? (
                  <EyeOff size={18} aria-hidden="true" />
                ) : (
                  <Eye size={18} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="sync-field">
            <label htmlFor="sync-gist-id-input" className="sync-field-label">
              Bestaand Gist-ID of link{' '}
              <span className="sync-field-optional">(optioneel)</span>
            </label>
            <input
              id="sync-gist-id-input"
              type="text"
              className="sync-input"
              placeholder="Laat leeg voor een nieuwe privé-Gist"
              value={gistIdInput}
              onChange={(e) => setGistIdInput(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary sync-submit-btn"
            disabled={isSubmitting}
          >
            <Cloud size={18} aria-hidden="true" />
            <span>
              {isSubmitting
                ? 'Bezig met verbinden…'
                : hasGistId
                ? 'Koppelen met bestaande Gist'
                : 'Nieuwe privé-sync starten'}
            </span>
          </button>

          <p className="sync-privacy-note">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>
              Je token blijft uitsluitend lokaal in deze browser opgeslagen — nooit in
              je Gist en nooit in de app-code.
            </span>
          </p>
        </form>
      </div>
    );
  }

  const shortGistId =
    syncConfig.gistId.length > 10
      ? `${syncConfig.gistId.slice(0, 10)}…`
      : syncConfig.gistId;
  const gistUrl = `https://gist.github.com/${encodeURIComponent(syncConfig.gistId)}`;

  return (
    <div className="sync-panel">
      {localMessage && (
        <div
          className={`status-banner${
            localMessage.tone === 'error' ? ' status-banner--error' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          {localMessage.text}
        </div>
      )}

      {syncError && (
        <div className="status-banner status-banner--error" role="alert">
          <div className="sync-error-row">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{syncError.message}</span>
          </div>
          {syncError.needsTokenRefresh && !showTokenRefresh && (
            <button
              type="button"
              className="btn btn-secondary sync-inline-action"
              onClick={() => setShowTokenRefresh(true)}
            >
              <KeyRound size={16} aria-hidden="true" />
              <span>Token vernieuwen</span>
            </button>
          )}
        </div>
      )}

      <section className="sync-card" aria-label="Sync-status">
        <div className="sync-status-header">
          <div className="sync-status-title-wrap">
            {syncStatus === 'offline' ? (
              <CloudOff size={20} className="sync-icon--warn" aria-hidden="true" />
            ) : syncStatus === 'error' ? (
              <AlertCircle size={20} className="sync-icon--error" aria-hidden="true" />
            ) : syncStatus === 'syncing' ? (
              <RefreshCw size={20} className="sync-icon--spin" aria-hidden="true" />
            ) : (
              <Cloud size={20} className="sync-icon--ok" aria-hidden="true" />
            )}
            <div>
              <h3 className="sync-card-title">
                {syncStatus === 'syncing'
                  ? 'Bezig met synchroniseren…'
                  : syncStatus === 'offline'
                  ? syncConfig.pendingPush
                    ? 'Offline · wijzigingen in wachtrij'
                    : 'Offline · lokaal opgeslagen'
                  : syncStatus === 'error'
                  ? 'Synchronisatie onderbroken'
                  : syncConfig.pendingPush
                  ? 'Wijzigingen worden opgeslagen…'
                  : 'Automatische sync actief'}
              </h3>
              <p className="sync-meta-line">
                Laatste sync: {formatSyncRelativeTime(syncConfig.lastSyncedAt)}
              </p>
            </div>
          </div>

          <a
            href={gistUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="sync-gist-pill"
            title="Bekijk privé-Gist op GitHub"
          >
            <span>Gist {shortGistId}</span>
            <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>

        <button
          type="button"
          className="btn btn-primary sync-submit-btn"
          onClick={() => void handleManualSync()}
          disabled={syncStatus === 'syncing'}
        >
          <RefreshCw
            size={17}
            className={syncStatus === 'syncing' ? 'sync-icon--spin' : undefined}
            aria-hidden="true"
          />
          <span>
            {syncStatus === 'syncing' ? 'Synchroniseren…' : 'Nu synchroniseren'}
          </span>
        </button>
      </section>

      <section className="sync-card" aria-label="Ander apparaat koppelen">
        <h3 className="sync-card-title">Telefoon of ander apparaat koppelen</h3>
        <p className="sync-card-desc">
          Scan eenmalig de QR-code met je telefooncamera om zonder overtypen aan
          dezelfde privé-Gist te koppelen.
        </p>

        {isAiConfigured && (
          <div className="ai-qr-options">
            <label className="cycle-footer-check">
              <input
                type="checkbox"
                checked={includeAiInQr}
                onChange={(e) => setIncludeAiInQr(e.target.checked)}
              />
              <span>Neem Kookassistent (Gemini Auth Key) mee in QR</span>
            </label>
          </div>
        )}

        <div className="sync-action-row">
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={showQr}
            onClick={() => setShowQr((v) => !v)}
          >
            <QrCode size={17} aria-hidden="true" />
            <span>{showQr ? 'Verberg QR-code' : 'Toon koppel-QR-code'}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleCopyPairingLink()}
          >
            {copiedLink ? (
              <Check size={17} aria-hidden="true" />
            ) : (
              <Copy size={17} aria-hidden="true" />
            )}
            <span>{copiedLink ? 'Gekopieerd!' : 'Kopieer koppel-link'}</span>
          </button>
        </div>

        {showQr && (
          <div className="sync-qr-box">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Lokale koppel-QR-code voor je GitHub Gist voorraad-sync"
                className="sync-qr-image"
                width={220}
                height={220}
              />
            ) : (
              <p className="sync-meta-line">QR-code voorbereiden…</p>
            )}
            <p className="sync-qr-warning">
              Bevat je persoonlijke sync-sleutel in de URL-hash (verlaat je apparaat
              niet via een QR-server). Deel alleen met je eigen apparaten.
            </p>
          </div>
        )}
      </section>

      <section className="sync-card" aria-label="Sync-beheer">
        <h3 className="sync-card-title">Beheer</h3>

        {showTokenRefresh ? (
          <form
            className="sync-form"
            onSubmit={(e) => void handleRefreshTokenSubmit(e)}
          >
            <div className="sync-field">
              <label htmlFor="sync-refresh-token" className="sync-field-label">
                Nieuw GitHub-token voor Gist <code>{shortGistId}</code>
              </label>
              <div className="sync-secret-wrap">
                <input
                  id="sync-refresh-token"
                  type={showRefreshToken ? 'text' : 'password'}
                  className="sync-input sync-input--secret"
                  placeholder="ghp_..."
                  value={refreshTokenInput}
                  onChange={(e) => setRefreshTokenInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-icon sync-secret-toggle"
                  onClick={() => setShowRefreshToken((v) => !v)}
                  aria-label={
                    showRefreshToken ? 'Verberg nieuw token' : 'Toon nieuw token'
                  }
                >
                  {showRefreshToken ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            <div className="sync-action-row">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting}
              >
                <span>{isSubmitting ? 'Opslaan…' : 'Opslaan & testen'}</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setShowTokenRefresh(false);
                  setRefreshTokenInput('');
                }}
              >
                Annuleren
              </button>
            </div>
          </form>
        ) : (
          <div className="sync-action-row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowTokenRefresh(true)}
            >
              <KeyRound size={16} aria-hidden="true" />
              <span>Token vernieuwen</span>
            </button>

            {!confirmDisconnect ? (
              <button
                type="button"
                className="btn btn-ghost sync-danger-btn"
                onClick={() => setConfirmDisconnect(true)}
              >
                <Unlink size={16} aria-hidden="true" />
                <span>Apparaat loskoppelen</span>
              </button>
            ) : (
              <div className="sync-confirm-box">
                <p className="sync-meta-line">
                  Weet je het zeker? Je lokale voorraad blijft staan, alleen het token
                  wordt van dit apparaat gewist.
                </p>
                <div className="sync-action-row">
                  <button
                    type="button"
                    className="btn btn-primary sync-danger-confirm"
                    onClick={handleDisconnect}
                  >
                    <span>Ja, loskoppelen</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setConfirmDisconnect(false)}
                  >
                    Annuleren
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
