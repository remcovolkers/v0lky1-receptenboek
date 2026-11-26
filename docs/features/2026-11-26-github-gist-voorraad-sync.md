# Feature Brief: Voorraad-sync via Private GitHub Gist (zonder backend)

- **Datum:** 2026-11-26
- **Status:** Geïmplementeerd (V1 + aanbevolen Quick Wins)
- **Impactniveau:** Workflow-uitbreiding (nieuwe cloud-sync laag + koppel-UI in Voorraad-drawer)
- **Release- / migratie-impact:** Alleen frontend (statische GitHub Pages PWA + client-side GitHub Gist API; 100% achterwaarts compatibel met bestaande `localStorage`)

---

## 1. Samenvatting & Doel
- **Kernvraag van gebruiker:** Synchroniseren van de persoonlijke voorraadkast tussen desktop/laptop (GitHub Pages) en telefoon (PWA) zonder een eigen backend of server op te zetten, via een **Private GitHub Gist**.
- **Gebruikersprobleem:** De huidige interactieve voorraadkast staat uitsluitend in de lokale browser (`localStorage`). Als je thuis op je laptop voorraad bijwerkt of in de supermarkt op je telefoon aangeeft dat iets op is (of gekocht), lopen beide apparaten direct uit elkaar.
- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`390×844`, in de supermarkt / keuken met één hand):* Snel een ingrediënt aan- of uitzetten terwijl je voor de koelkast staat; op de achtergrond wordt het automatisch gesynct (of bij slecht bereik lokaal bewaard en zodra je weer online bent gesynct). Eerste keer koppelen via één QR-scan zonder token overtypen.
  - *Desktop (`1440×900` & `1280×768`, weekplanning / voorraad nalopen):* Eenmalig token plakken en met 1 klik een privé-Gist aanmaken, daarna de koppel-QR-code op het scherm tonen om de telefoon direct aan te sluiten.

---

## 2. Gebruikersverhalen & Kernflows
1. **Eerste keer instellen op laptop:** Als gebruiker wil ik mijn GitHub-token (met alléén `gist`-rechten) plakken en met één klik een nieuwe privé-Gist laten aanmaken (of een bestaand Gist-ID invullen), zodat ik niet handmatig op GitHub JSON-bestanden hoef te maken.
2. **Telefoon koppelen zonder overtypen:** Als gebruiker wil ik op mijn laptop een lokale koppel-QR-code openen en met mijn telefoon scannen, zodat mijn telefoon na één expliciete bevestiging direct gekoppeld is aan dezelfde privé-Gist.
3. **Automatische 2-way sync:** Als ik op mijn telefoon of laptop een voorraad-schakelaar omzet (of een eigen item toevoeg/verwijder), dan wil ik dat dit stil en gedebounced wordt opgeslagen in de Gist en automatisch verschijnt zodra ik het andere apparaat open.
4. **Offline-veilig zonder dataverlies:** Als ik op mijn telefoon zonder bereik iets aanpas terwijl mijn laptop ook iets anders aanpaste, dan wil ik dat beide wijzigingen netjes worden samengevoegd zonder elkaars aanpassingen te overschrijven.
5. **Volledige controle & loskoppelen:** Als gebruiker wil ik kunnen zien wanneer er voor het laatst gesynct is, handmatig op *"Nu synchroniseren"* kunnen klikken, en op elk moment een apparaat kunnen loskoppelen (waarbij het token uit `localStorage` wordt gewist).

---

## 3. Must-Have Scope (V1)
- [ ] **GitHub Gist Sync-client (`src/utils/gistSync.ts`):** Directe `fetch`-integratie met de GitHub REST API (`GET /gists/:id`, `POST /gists` met `public: false`, `PATCH /gists/:id`) voor een privébestand `receptenboek-voorraad.json`.
- [ ] **1-klik Setup + Bestaande Gist koppelen:** In de Voorraad-drawer een overzichtelijke *"Sync"*-weergave/sectie met een korte 3-staps uitleg voor het GitHub-token (met directe link naar de GitHub token-pagina met `gist`-scope) én keuze uit *"Nieuwe privé-sync starten"* of *"Bestaande koppelen"*.
- [ ] **Lokale Koppel-QR-code (100% client-side, privacy-safe):** QR-code genereren in de browser (via lichtgewicht lokale SVG-generator, nul externe QR-diensten) met het token + Gist-ID uitsluitend in het **URL-hashfragment** (`#sync-setup=...`), zodat geheimen nooit in server-/GitHub-logs komen. Bij openen op de telefoon wordt de hash direct uit de URL gewist en verschijnt een bevestigingsdialoog.
- [ ] **Automatisch syncen (Local-First):**
  - *Auto-push:* Gedebounced (~1,2 s) na elke voorraadwijziging + directe flush wanneer online terugkeert (`online`-event).
  - *Auto-pull:* Bij opstarten van de app, bij terugkeren naar het tabblad (`visibilitychange`, met ~30 s cooldown) en via een handmatige *"Nu synchroniseren"*-knop.
- [ ] **Conflict-veilige item-level merge (CRDT / Last-Write-Wins per item):** Uitbreiding van `PantryStorageState` met `updatedAt` en per-item timestamps (`itemUpdatedAt`), zodat gelijktijdige wijzigingen op laptop en telefoon op verschillende ingrediënten zonder dataverlies worden samengevoegd.
- [ ] **Beveiliging & Privacy-invariants:** Het GitHub-token wordt **uitsluitend** lokaal in `localStorage` bewaard, staat nooit in de repository, nooit in de Gist-inhoud en nooit in zichtbare URL's/query-parameters.

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Andere plekken in de codebase waar lokale gebruikersstatus (`localStorage`) of voorraadstatus een rol speelt:*
- [ ] **[Header (`src/components/Header.tsx`)]:** De knop `Voorraad (22)` is op elk scherm zichtbaar. Een heel subtiele sync-statusindicator op of naast deze knop (bijv. wolkje/stip: gesynct, bezig, of offline/wachtrij) geeft direct vertrouwen op zowel de homepagina als op receptpagina's zonder extra navigatieknoppen toe te voegen.
- [ ] **[Voorraadkast-drawer (`src/components/PantryDrawer.tsx`)]:** Bevat nu al zoeken, filterchips en de reset-knop. Een compacte *"Sync"*-knop in de header/subbalk van de drawer (die een nette sub-view binnen dezelfde drawer opent, met *"← Terug naar voorraad"*) houdt de dagelijkse voorraadlijst 100% rustig en opgeruimd.
- [ ] **[Recept-voorkeuren & boodschappenvinkjes (`src/utils/storage.ts` & `RecipeDetailPage.tsx`)]:** Naast de voorraadkast bewaart de app per recept je afgevinkte boodschappen, mise-en-place/stappen en gekozen aantal personen in `localStorage`. *(Zie beslispunt: wel of niet optioneel meesyncen?)*

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [ ] **Offline wachtrij-badge & automatische hervatting:** Als je in een supermarkt zonder bereik een item uitzet, toont de drawer *"1 wijziging wacht op verbinding"* en pusht de app automatisch zodra het `online`-event vuurt.
- [ ] **Handmatige JSON-backup (Exporteer / Importeer) in hetzelfde Sync-paneel:** Slechts ~20 regels extra code, maar heel fijn als nooduitgang of als iemand even zonder GitHub-token een back-up wil opslaan.
- [ ] **Koppel-link kopiëren naast de QR-code:** Naast de QR-code een *"Kopieer koppel-link"* knop (met duidelijke waarschuwing dat de link je persoonlijke sync-sleutel bevat en alleen voor eigen apparaten is) — handig als je een tweede laptop of iPad wilt koppelen zonder camera.
- [ ] **Duidelijke foutafhandeling voor verlopen/ingetrokken token (401/403/404):** In plaats van een vage foutmelding laat de app in gewoon Nederlands zien of het token verlopen is, mist `gist`-rechten, of dat de Gist verwijderd is — met 1-klik *"Token vernieuwen"* zonder je lokale voorraad kwijt te raken.

### Logische vervolgstappen (V2 / Later)
- [ ] **Recept-boodschappenvinkjes & personen-aantal meesyncen:** Optioneel een tweede bestand `receptenboek-recepten.json` in dezelfde Gist zodat je thuis op je laptop een gerecht voor 6 personen klaarmaakt en in de supermarkt op je telefoon de afgevinkte boodschappen direct ziet.
- [ ] **Meerdere profielen / huishouden-gedeelde voorraad:** Expliciete indicatie van welk apparaat het laatst bijwerkte (bijv. *"Laatst bijgewerkt door Telefoon · 2 min geleden"*).
- [ ] **Sync-geschiedenis / Herstel vorige Gist-revisie:** GitHub Gists bewaren automatisch elke revisie (`GET /gists/:id/commits`), zodat je ooit met één klik een foutieve reset kunt terugdraaien.

### Bewust Buiten Scope (V1)
- **Geen OAuth-inlogscherm ("Login with GitHub"):** Vereist een eigen backend/proxy voor de OAuth client secret en druist in tegen het volledig serverloze karakter.
- **Geen real-time WebSockets / pushnotificaties:** Polling bij opstarten, tab-focus en na wijzigingen is voor een voorraadkast ruim voldoende en spaart batterij & GitHub API-rate-limits (5.000 calls/uur).
- **Geen sync van de receptendata zelf:** Recepten blijven gewoon via Git + GitHub Pages beheerd.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)
- **Routes / Navigatie:** Geen nieuw top-level menu-item. Sync leeft als uitklapbare sub-view / paneel binnen de bestaande `PantryDrawer` (bereikbaar via een knop *"Sync"* in de drawer-header), plus een eenmalige bevestigingsmodal wanneer een `#sync-setup=...` koppel-link wordt geopend.
- **Mobiel (`390×844`):**
  - Alle knoppen, invoervelden en terug-knoppen voldoen aan touch-targets `>= 44×44 px`.
  - QR-code schaalt netjes binnen de drawer-breedte zonder horizontale overflow.
  - Token-invoerveld is `type="password"` met oog-toggle en `autoComplete="off"`.
- **Desktop (`1440×900` & `1280×768`):**
  - Focus-trap en Escape-sluiting in `PantryDrawer` blijven intact wanneer je wisselt tussen *Voorraadlijst* en *Sync-instellingen*.
  - QR-code is ruim en scherp scanbaar vanaf telefoonscherm/camera.
- **Lege-, laad- & foutstaten (en standaard niet-gekoppelde modus):**
  - **Niet gekoppeld (standaard):** 0 netwerkverzoeken naar GitHub, bestaande app-ervaring blijft 100% identiek en snel.
  - **Bezig met syncen:** Subtiele status *"Synchroniseren..."* zonder de schakelaars te blokkeren (optimistic UI).
  - **Offline:** Lokaal blijven aanpassen werkt altijd; status toont *"Offline — wordt gesynct zodra je weer bereik hebt"*.
  - **Fout (401/403/404/rate-limit):** Duidelijke herstelactie (*"Opnieuw proberen"* / *"Token aanpassen"* / *"Loskoppelen"*).

---

## 6. Data-, API- & Architectuurimpact
- **Domeinmodellen / Schema's:**
  - `PantryStorageState` in [pantry.ts](file:///d:/dev/v0lky1-receptenboek/src/utils/pantry.ts):
    - Behoudt `version: 1`, `addedIds`, `removedDefaultIds`, `customItems`.
    - Voegt optionele achterwaarts-compatibele velden toe:
      - `updatedAt?: string` (ISO-timestamp van laatste wijziging)
      - `itemUpdatedAt?: Record<string, string>` (per item-id de laatste wijzigingstijd voor conflictloze merge)
      - `deletedCustomIds?: Record<string, string>` (tombstones met timestamp zodat een verwijderd eigen item niet terugspringt vanaf een ander apparaat)
  - Nieuwe lokale config-key `receptenboek:v1:sync-config`:
    - `{ gistId: string; token: string; lastSyncedAt: string | null; lastRemoteUpdatedAt: string | null; pendingPush: boolean }`
- **Externe API (GitHub Gist REST API v3):**
  - `POST https://api.github.com/gists` — eenmalig nieuwe secret Gist aanmaken (`public: false`, bestand `receptenboek-voorraad.json`).
  - `GET https://api.github.com/gists/{gistId}` — ophalen remote voorraadstatus (`If-None-Match` / ETag voor snelle `304 Not Modified` checks zonder dataverbruik!).
  - `PATCH https://api.github.com/gists/{gistId}` — wegschrijven samengevoegde voorraadstatus.
- **Koppel-QR payload (in `#sync-setup=`):**
  - Compacte base64url JSON `{ g: gistId, t: token }` in `window.location.hash`.
  - Direct na inlezen opgeruimd via `window.history.replaceState`.
- **Achterwaartse compatibiliteit:**
  - Bestaande `localStorage`-data zonder `updatedAt` of `itemUpdatedAt` wordt automatisch gemigreerd zonder verlies van huidige aan/uit-keuzes.
  - De 22 standaard voorraadproducten en alle bestaande `pantry.test.ts`-invariants blijven 100% intact.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)
1. **Functioneel:**
   - Zonder sync-config doet de app nul GitHub API-calls.
   - Eenmalig aanmaken van een nieuwe privé-Gist werkt end-to-end (met gemockte GitHub API in tests én echt getest tegen GitHub API-contract).
   - Scannen/openen van een `#sync-setup=...` URL wist de hash uit de adresbalk, toont een bevestigingsdialoog en koppelt het apparaat + voert direct een eerste merge-sync uit.
   - Gelijktijdige wijzigingen op twee apparaten (bijv. apparaat A zet `kipdijfilet` aan, apparaat B zet `uien` uit) worden zonder dataverlies samengevoegd.
   - Offline wijzigingen worden lokaal opgeslagen, gemarkeerd als wachtend en automatisch gepusht zodra `online` terugkeert.
   - 401/404 fouten geven heldere Nederlandse feedback zonder crash of verlies van lokale voorraad.
2. **Mobiele & Desktop UX + Accessibility:**
   - Nul horizontale overflow op `390×844`, `1440×900` en `1280×768`.
   - Nul `axe-core` critical/serious WCAG 2.1 AA fouten op zowel het Sync-paneel, de QR-weergave als de koppel-bevestigingsmodal.
   - Alle interactieve knoppen en velden op mobiel voldoen aan `>= 44×44 px` en focus-trap/Escape werken foutloos.
3. **Tests:**
   - Unit-tests (`src/utils/gistSync.test.ts` + uitbreiding `pantry.test.ts`) voor: item-level merge, deleted custom tombstones, `#sync-setup` encode/decode, ETag `304`, offline wachtrij en 401/404 foutafhandeling.
   - Playwright E2E-tests (`e2e/`) met gemockte `https://api.github.com/gists/**` routes: setup-flow, QR-weergave, koppel-link flow, auto-push/pull, foutstaat, axe-core check en verse mobiele & desktop screenshots.

---

## 8. Open Beslispunten voor Samen Beoordelen
1. **Wat syncen we in V1?**
   - **Optie A (Aanbevolen):** Alleen de **voorraadkast** (scherpe, superbetrouwbare V1; recept-vinkjes later in V2).
   - **Optie B:** Voorraadkast **én** recept-boodschappenvinkjes + gekozen aantal personen direct mee in V1.
2. **Header-indicator:**
   - **Optie A (Aanbevolen):** Subtiel klein status-icoon/stipje op de bestaande `Voorraad (22)`-knop zodra sync actief is (of oranje bij offline/fout), geen extra knop in de header.
   - **Optie B:** Alleen binnenin de Voorraad-drawer tonen (header volledig ongewijzigd).
3. **V1 Quick Wins uit sectie 4:** Welke wil je direct meenemen?
   - [x] Offline wachtrij + automatische hervatting *(sterk aanbevolen)*
   - [x] Koppel-link kopiëren naast QR-code *(handig voor 2e laptop/tablet)*
   - [x] Duidelijke 401/403/404 foutmelding met *"Token vernieuwen"*
   - [ ] Handmatige JSON Exporteer / Importeer noodknop
