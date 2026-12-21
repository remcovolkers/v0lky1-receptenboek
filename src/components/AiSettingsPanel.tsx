import { FormEvent, useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import {
  AI_MODEL_OPTIONS,
  DEFAULT_AI_MODEL,
  GEMINI_AI_STUDIO_KEYS_URL,
  GOOGLE_CLOUD_CREDENTIALS_URL,
  sanitizeModelName,
  testGeminiConnection,
} from '../utils/aiAssistant';
import { buildSyncPairingUrl } from '../utils/gistSync';
import {
  GITHUB_FINE_GRAINED_TOKEN_URL,
  GITHUB_REPO_NAME,
  GITHUB_REPO_OWNER,
} from '../utils/githubPublish';

export function AiSettingsPanel() {
  const { aiConfig, isAiConfigured, canPublishToGitHub, updateAiConfig, syncConfig } =
    usePantry();

  const [apiKeyInput, setApiKeyInput] = useState(aiConfig?.geminiApiKey ?? '');
  const [modelInput, setModelInput] = useState(aiConfig?.model ?? DEFAULT_AI_MODEL);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  const [repoTokenInput, setRepoTokenInput] = useState(
    aiConfig?.repoWriteToken ?? ''
  );
  const [showRepoToken, setShowRepoToken] = useState(false);

  const [statusMessage, setStatusMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [includeGistInQr, setIncludeGistInQr] = useState(Boolean(syncConfig));
  const [includeRepoInQr, setIncludeRepoInQr] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmClearGemini, setConfirmClearGemini] = useState(false);
  const [confirmClearRepo, setConfirmClearRepo] = useState(false);

  useEffect(() => {
    setApiKeyInput(aiConfig?.geminiApiKey ?? '');
    setModelInput(aiConfig?.model ?? DEFAULT_AI_MODEL);
    setRepoTokenInput(aiConfig?.repoWriteToken ?? '');
  }, [aiConfig]);

  useEffect(() => {
    if (!showQr || !isAiConfigured) {
      setQrDataUrl(null);
      return;
    }

    let cancelled = false;
    const pairingUrl = buildSyncPairingUrl(
      includeGistInQr && syncConfig ? syncConfig.gistId : '',
      includeGistInQr && syncConfig ? syncConfig.token : '',
      undefined,
      {
        aiApiKey: aiConfig?.geminiApiKey,
        aiModel: aiConfig?.model,
        ...(includeRepoInQr && aiConfig?.repoWriteToken
          ? { repoWriteToken: aiConfig.repoWriteToken }
          : {}),
      }
    );

    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(pairingUrl, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 440,
          color: { dark: '#1f1a17', light: '#ffffff' },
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
  }, [showQr, isAiConfigured, includeGistInQr, includeRepoInQr, syncConfig, aiConfig]);

  const handleSaveAndTestGemini = async (event: FormEvent) => {
    event.preventDefault();
    const cleanKey = apiKeyInput.trim();
    if (!cleanKey) {
      setStatusMessage({
        tone: 'error',
        text: 'Plak eerst je persoonlijke Gemini Auth Key uit Google AI Studio.',
      });
      return;
    }

    const safeModel = sanitizeModelName(modelInput);
    setIsTesting(true);
    setStatusMessage(null);

    const testResult = await testGeminiConnection(cleanKey, safeModel);
    setIsTesting(false);

    if (!testResult.ok) {
      setStatusMessage({ tone: 'error', text: testResult.message });
      return;
    }

    updateAiConfig({
      version: 1,
      geminiApiKey: cleanKey,
      model: safeModel,
      ...(aiConfig?.repoWriteToken
        ? { repoWriteToken: aiConfig.repoWriteToken }
        : {}),
    });
    setShowApiKey(false);
    setStatusMessage({
      tone: 'ok',
      text: testResult.fellBackFrom
        ? `Kookassistent verbonden via fallback (${testResult.model}) omdat ${testResult.fellBackFrom} tijdelijk druk was. Je kunt direct vragen stellen.`
        : `Kookassistent verbonden (${testResult.model})! Je kunt nu direct vragen stellen op elk recept.`,
    });
  };

  const handleSaveGeminiWithoutTest = () => {
    const cleanKey = apiKeyInput.trim();
    if (!cleanKey) {
      setStatusMessage({
        tone: 'error',
        text: 'Plak eerst je Gemini Auth Key.',
      });
      return;
    }
    const safeModel = sanitizeModelName(modelInput);
    updateAiConfig({
      version: 1,
      geminiApiKey: cleanKey,
      model: safeModel,
      ...(aiConfig?.repoWriteToken
        ? { repoWriteToken: aiConfig.repoWriteToken }
        : {}),
    });
    setShowApiKey(false);
    setStatusMessage({
      tone: 'ok',
      text: 'Gemini-sleutel lokaal opgeslagen.',
    });
  };

  const handleClearGemini = () => {
    updateAiConfig(
      aiConfig?.repoWriteToken
        ? {
            version: 1,
            geminiApiKey: '',
            model: DEFAULT_AI_MODEL,
            repoWriteToken: aiConfig.repoWriteToken,
          }
        : null
    );
    setApiKeyInput('');
    setShowQr(false);
    setConfirmClearGemini(false);
    setStatusMessage({
      tone: 'ok',
      text: 'Gemini-sleutel gewist van dit apparaat.',
    });
  };

  const handleSaveRepoToken = (event: FormEvent) => {
    event.preventDefault();
    const clean = repoTokenInput.trim();
    if (!clean) {
      setStatusMessage({
        tone: 'error',
        text: 'Plak eerst een GitHub Fine-Grained token met Contents: Read & write op dit receptenboek.',
      });
      return;
    }
    updateAiConfig({
      version: 1,
      geminiApiKey: aiConfig?.geminiApiKey ?? '',
      model: aiConfig?.model ?? DEFAULT_AI_MODEL,
      repoWriteToken: clean,
    });
    setShowRepoToken(false);
    setStatusMessage({
      tone: 'ok',
      text: 'GitHub recept-token opgeslagen. Je kunt receptaanpassingen nu met één klik definitief opslaan.',
    });
  };

  const handleClearRepoToken = () => {
    updateAiConfig(
      aiConfig?.geminiApiKey
        ? {
            version: 1,
            geminiApiKey: aiConfig.geminiApiKey,
            model: aiConfig.model,
          }
        : null
    );
    setRepoTokenInput('');
    setIncludeRepoInQr(false);
    setConfirmClearRepo(false);
    setStatusMessage({
      tone: 'ok',
      text: 'GitHub recept-token gewist van dit apparaat.',
    });
  };

  const handleCopyAiPairingLink = async () => {
    if (!aiConfig?.geminiApiKey) return;
    const pairingUrl = buildSyncPairingUrl(
      includeGistInQr && syncConfig ? syncConfig.gistId : '',
      includeGistInQr && syncConfig ? syncConfig.token : '',
      undefined,
      {
        aiApiKey: aiConfig.geminiApiKey,
        aiModel: aiConfig.model,
        ...(includeRepoInQr && aiConfig.repoWriteToken
          ? { repoWriteToken: aiConfig.repoWriteToken }
          : {}),
      }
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
      setStatusMessage({
        tone: 'ok',
        text: 'Koppel-link gekopieerd. Deel deze alleen met je eigen apparaten of je partner.',
      });
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setStatusMessage({
        tone: 'error',
        text: 'Kon koppel-link niet kopiëren. Gebruik eventueel de QR-code.',
      });
    }
  };

  return (
    <div className="sync-panel">
      <p className="drawer-intro">
        Stel je persoonlijke <strong>Gemini Kookassistent</strong> in (zonder
        eigen server) om tijdens het koken vragen te stellen en stappen blijvend te
        verbeteren.
      </p>

      {statusMessage && (
        <div
          className={`status-banner${
            statusMessage.tone === 'error' ? ' status-banner--error' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          {statusMessage.text}
        </div>
      )}

      <section className="sync-card" aria-label="Gemini Auth Key stappenplan">
        <div className="sync-status-header">
          <div className="sync-status-title-wrap">
            <Sparkles
              size={19}
              className={isAiConfigured ? 'sync-icon--ok' : undefined}
              aria-hidden="true"
            />
            <div>
              <h3 className="sync-card-title">
                {isAiConfigured
                  ? 'Kookassistent actief'
                  : 'Gemini Auth Key (eenmalig)'}
              </h3>
              <p className="sync-meta-line">
                {isAiConfigured
                  ? `Model: ${aiConfig?.model ?? DEFAULT_AI_MODEL} · directe verbinding`
                  : 'Aparte key binnen je eigen Google AI Pro credits'}
              </p>
            </div>
          </div>
        </div>

        <details className="ai-setup-details" open={!isAiConfigured}>
          <summary>
            <span>Sleutel aanmaken of website-restrictie instellen</span>
            <ChevronDown size={16} className="details-chevron" aria-hidden="true" />
          </summary>
          <ol className="sync-steps-list ai-steps-list">
            <li>
              Maak in Google AI Studio een nieuwe <strong>Auth Key</strong> aan
              voor <em>Receptenboek</em> (gebruikt je eigen Google AI Pro credits).
              <span className="ai-step-link-row">
                <a
                  href={GEMINI_AI_STUDIO_KEYS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sync-inline-link"
                >
                  <span>Open AI Studio API keys</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </span>
            </li>
            <li>
              <em>Aanbevolen:</em> Zet op deze losse key een{' '}
              <strong>website-restrictie</strong> op{' '}
              <code className="ai-url-code">
                https://remcovolkers.github.io/v0lky1-receptenboek/*
              </code>{' '}
              zodat eventuele sleutels van andere apps apart en veilig blijven.
              <span className="ai-step-link-row">
                <a
                  href={GOOGLE_CLOUD_CREDENTIALS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sync-inline-link"
                >
                  <span>Open Google Cloud Credentials</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </span>
            </li>
            <li>
              Plak de sleutel hieronder en tik op <em>Opslaan &amp; testen</em>.
            </li>
          </ol>
        </details>

        <form
          className="sync-form"
          onSubmit={(e) => void handleSaveAndTestGemini(e)}
        >
          <div className="sync-field">
            <label htmlFor="ai-gemini-key-input" className="sync-field-label">
              Gemini Auth Key
            </label>
            <div className="sync-secret-wrap">
              <input
                id="ai-gemini-key-input"
                type={showApiKey ? 'text' : 'password'}
                className="sync-input sync-input--secret"
                placeholder="AIza..."
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                className="btn btn-ghost btn-icon sync-secret-toggle"
                onClick={() => setShowApiKey((v) => !v)}
                aria-label={
                  showApiKey ? 'Verberg Gemini sleutel' : 'Toon Gemini sleutel'
                }
              >
                {showApiKey ? (
                  <EyeOff size={18} aria-hidden="true" />
                ) : (
                  <Eye size={18} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="sync-field">
            <label htmlFor="ai-model-select" className="sync-field-label">
              Gemini-model
            </label>
            <select
              id="ai-model-select"
              className="sync-input"
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
            >
              {AI_MODEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sync-action-row">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isTesting}
            >
              <Sparkles size={17} aria-hidden="true" />
              <span>{isTesting ? 'Verbinding testen…' : 'Opslaan & testen'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSaveGeminiWithoutTest}
              disabled={isTesting}
            >
              Alleen opslaan
            </button>
            {isAiConfigured && !confirmClearGemini && (
              <button
                type="button"
                className="btn btn-ghost sync-danger-btn"
                onClick={() => setConfirmClearGemini(true)}
                disabled={isTesting}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Wissen</span>
              </button>
            )}
          </div>

          {confirmClearGemini && (
            <div className="sync-confirm-box">
              <p className="sync-meta-line">
                Gemini-sleutel van dit apparaat wissen? Je opgeslagen
                receptaanpassingen blijven gewoon bewaard.
              </p>
              <div className="sync-action-row">
                <button
                  type="button"
                  className="btn btn-primary sync-danger-confirm"
                  onClick={handleClearGemini}
                >
                  Ja, sleutel wissen
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setConfirmClearGemini(false)}
                >
                  Annuleren
                </button>
              </div>
            </div>
          )}

          <p className="sync-privacy-note">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>
              Je Gemini-sleutel blijft uitsluitend lokaal op dit apparaat — nooit in
              je Gist en nooit in de app-code. Alleen wanneer je een vraag stelt
              wordt het huidige recept zonder opslag bij Google verwerkt.
            </span>
          </p>
        </form>
      </section>

      {isAiConfigured && (
        <section
          className="sync-card"
          aria-label="Deel Kookassistent met partner of telefoon"
        >
          <h3 className="sync-card-title">
            Deel met je telefoon of partner (1 QR-scan)
          </h3>
          <p className="sync-card-desc">
            Scan eenmalig met de camera om de Kookassistent (en optioneel je
            gedeelde Gist-sync) direct over te zetten zonder overtypen.
          </p>

          <div className="ai-qr-options">
            {syncConfig && (
              <label className="cycle-footer-check">
                <input
                  type="checkbox"
                  checked={includeGistInQr}
                  onChange={(e) => setIncludeGistInQr(e.target.checked)}
                />
                <span>Neem gedeelde Gist-sync mee (voorraad &amp; aanpassingen)</span>
              </label>
            )}
            {canPublishToGitHub && (
              <label className="cycle-footer-check">
                <input
                  type="checkbox"
                  checked={includeRepoInQr}
                  onChange={(e) => setIncludeRepoInQr(e.target.checked)}
                />
                <span>Neem GitHub recept-schrijftoken mee (optioneel)</span>
              </label>
            )}
          </div>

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
              onClick={() => void handleCopyAiPairingLink()}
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
                  alt="Lokale koppel-QR-code voor Kookassistent"
                  className="sync-qr-image"
                  width={220}
                  height={220}
                />
              ) : (
                <p className="sync-meta-line">QR-code voorbereiden…</p>
              )}
              <p className="sync-qr-warning">
                100% lokaal gegenereerd (URL-hash verlaat het apparaat niet via een
                QR-server). Deel alleen met je eigen apparaten of je partner.
              </p>
            </div>
          )}
        </section>
      )}

      <section
        className="sync-card"
        aria-label="Definitief opslaan in receptenboek (GitHub)"
      >
        <div className="sync-status-header">
          <div className="sync-status-title-wrap">
            <GitCommitHorizontal
              size={19}
              className={canPublishToGitHub ? 'sync-icon--ok' : undefined}
              aria-hidden="true"
            />
            <div>
              <h3 className="sync-card-title">
                {canPublishToGitHub
                  ? 'Definitief opslaan actief'
                  : 'Definitief opslaan in receptenboek (optioneel)'}
              </h3>
              <p className="sync-meta-line">
                Repo: {GITHUB_REPO_OWNER}/{GITHUB_REPO_NAME}
              </p>
            </div>
          </div>
        </div>

        <p className="sync-card-desc">
          Aangepaste recepten probeer je eerst veilig uit (met{' '}
          <em>Toon origineel</em> en Gist-sync). Met een GitHub Fine-Grained token
          (alléén <strong>Contents: Read and write</strong> op{' '}
          <code>{GITHUB_REPO_NAME}</code>) maak je een bewezen aanpassing met één
          knop definitief.{' '}
          <a
            href={GITHUB_FINE_GRAINED_TOKEN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="sync-inline-link"
          >
            <span>Maak token aan op GitHub</span>
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </p>

        <form className="sync-form" onSubmit={handleSaveRepoToken}>
          <div className="sync-field">
            <label htmlFor="ai-repo-token-input" className="sync-field-label">
              GitHub recept-schrijftoken{' '}
              <span className="sync-field-optional">(optioneel)</span>
            </label>
            <div className="sync-secret-wrap">
              <input
                id="ai-repo-token-input"
                type={showRepoToken ? 'text' : 'password'}
                className="sync-input sync-input--secret"
                placeholder="github_pat_..."
                value={repoTokenInput}
                onChange={(e) => setRepoTokenInput(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                className="btn btn-ghost btn-icon sync-secret-toggle"
                onClick={() => setShowRepoToken((v) => !v)}
                aria-label={
                  showRepoToken
                    ? 'Verberg GitHub recept-token'
                    : 'Toon GitHub recept-token'
                }
              >
                {showRepoToken ? (
                  <EyeOff size={18} aria-hidden="true" />
                ) : (
                  <Eye size={18} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="sync-action-row">
            <button type="submit" className="btn btn-secondary">
              <GitCommitHorizontal size={16} aria-hidden="true" />
              <span>Recept-token opslaan</span>
            </button>
            {canPublishToGitHub && !confirmClearRepo && (
              <button
                type="button"
                className="btn btn-ghost sync-danger-btn"
                onClick={() => setConfirmClearRepo(true)}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Wissen</span>
              </button>
            )}
          </div>

          {confirmClearRepo && (
            <div className="sync-confirm-box">
              <p className="sync-meta-line">
                GitHub recept-token van dit apparaat wissen? Je kunt hem later
                altijd opnieuw koppelen.
              </p>
              <div className="sync-action-row">
                <button
                  type="button"
                  className="btn btn-primary sync-danger-confirm"
                  onClick={handleClearRepoToken}
                >
                  Ja, token wissen
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setConfirmClearRepo(false)}
                >
                  Annuleren
                </button>
              </div>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
