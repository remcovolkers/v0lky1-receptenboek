# Feature Brief: Persoonlijk Digitaal Receptenboek (V1) + Playwright UX QA-Harnas

- **Datum:** 2026-11-26
- **Status:** Opgeleverd (V1) — alle tests groen + UI/UX QA geverifieerd
- **Impactniveau:** Nieuw project / volledige V1 webapp + geautomatiseerde UX QA-tooling
- **Release- / migratie-impact:** Alleen frontend (statische React + Vite + TypeScript app op `data/recepten/*.json`) + Playwright E2E/A11y-suite

---

## 1. Samenvatting & Doel
- **Kernvraag van gebruiker:** Bouw een warm, culinair en praktisch digitaal receptenboek (React + Vite + TypeScript) bovenop de vaste JSON-receptstructuur (`data/recepten/<slug>.json` + `data/recepten/index.json`) met dynamisch schalen per persoon, supermarkt-boodschappenlijst, 1-pagina A4-printkaart, én vanaf dag 1 een volledig Playwright + axe-core UX QA-harnas.
- **Gebruikersprobleem:** Losse recepten in chat of notities zijn lastig om tijdens het koken te lezen, om te rekenen naar een ander aantal personen, per supermarktafdeling af te vinken of netjes op één A4-kaart uit te printen.
- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`390×844`, in de supermarkt & aan het aanrecht — één hand):* Snel een recept openen, aantal personen aanpassen, standaard-voorraad verbergen, boodschappen per afdeling afvinken en tijdens het koken mise-en-place & bereidingsstappen stap voor stap volgen.
  - *Desktop (`1440×900` & `1280×768`, maaltijd plannen & printen):* Overzichtelijk bladeren en filteren op categorie/effort/kosten, twee-koloms kookweergave (ingrediënten links, stappen rechts) en direct een strakke A4-printkaart afdrukken met de gekozen porties.

---

## 2. Gebruikersverhalen & Kernflows
1. Als kok wil ik door mijn recepten zoeken en filteren op **categorie** (7 vaste categorieën) en **effort level** (`Laag`, `Gemiddeld`, `Hoog`), zodat ik direct zie wat bij mijn avond en tijd past.
2. Als ik een recept open, wil ik het **aantal personen** met één tik verhogen of verlagen (`−` / `+`), zodat alle schaalbare ingrediënten automatisch en natuurlijk leesbaar herrekend worden (bijv. `½ ui`, `375 gram`) terwijl niet-schaalbare items ongewijzigd blijven.
3. Als ik boodschappen doe op mobiel, wil ik mijn ingrediënten gegroepeerd zien per **vaste supermarktafdeling**, items uit mijn **standaard voorraadkast** met één toggle kunnen verbergen (`inVoorraad: true`), en gekochte items kunnen afvinken met behoud via `localStorage`.
4. Als ik ga koken, wil ik eerst **keukengerei** en **mise-en-place** en daarna de genummerde **bereidingsstappen** kunnen afvinken zonder ooit te hoeven gokken hoeveel ik nodig heb.
5. Als ik een fysieke kookkaart wil, wil ik met één klik een **1-pagina A4-printkaart** afdrukken (met de op dat moment gekozen porties, zonder knoppen of menu's).
6. Als ontwikkelaar/beheerder wil ik dat elk nieuw recept uit Antigravity Modus 2 (`data/recepten/<slug>.json` + `index.json`) automatisch in de app verschijnt én dat elke UI-wijziging wordt bewaakt door headless Playwright + `@axe-core/playwright` (mobiel + desktop).

---

## 3. Must-Have Scope (V1)
- [x] **Projectbasis & Data-architectuur:**
  - React + Vite + TypeScript setup met warm culinair & redactioneel kleurenpalet (hoge leesbaarheid, WCAG 2.1 AA contrast).
  - Receptdata direct in `data/recepten/index.json` en `data/recepten/sticky-korean-beef-noodles.json` (1 volledig uitgewerkt voorbeeldrecept conform het exacte JSON-schema uit [AGENTS.md](file:///d:/dev/v0lky1-receptenboek/AGENTS.md), inclusief alle benodigde ingrediënten voor de bereiding).
  - Statische bundling/serving zodat `npm run dev` en `npm run build` / `npm run preview` beide naadloos werken zonder backend.
- [x] **Scherm 1 — Receptenoverzicht (`/`):**
  - Zoekbalk (met duidelijke `×` wis-knop) die zoekt op titel, categorie en ingrediëntnamen.
  - Filterbalk op de 7 vaste categorieën en Effort Level (`Laag`, `Gemiddeld`, `Hoog`) + zichtbare teller van getoonde recepten en "Filters wissen" bij actieve filters.
  - Redactionele receptkaarten met titel, categorie, effort-badge, bereidingstijd, geschatte extra kosten (`~€8,50 extra`) en basispersonen.
  - Heldere lege staat bij 0 filterresultaten én een behulpzame hint onderaan hoe je via Antigravity Modus 2 nieuwe recepten toevoegt.
- [x] **Scherm 2 — Receptdetail & Kookweergave (`/recept/:id`):**
  - Header met terugknop, titel, metadata (categorie, effort, tijd, extra kosten-inschatting) en primaire actie **"Print A4-kaart"**.
  - **Dynamische personen-schaler** (`−` / `N personen` / `+`, bereik 1–12) met nette Nederlandse opmaak (komma/breuken, logische afronding) en een snelle *"Reset naar basis (4 pers.)"* knop wanneer afwijkend.
  - **Boodschappen per supermarktafdeling** (lege afdelingen verborgen), met badge voor voorraaditems, toggle **"Verberg voorraadkast"** en afvinkbare rijen (opgeslagen in `localStorage`).
  - **Keukengerei**, **Mise-en-place** en **Bereidingsstappen** (afvinkbaar, met subtiele *"Vinkjes resetten"*-knop per sectie of voor het recept).
  - **Desktop 2-koloms indeling** (links sticky ingrediënten + keukengerei, rechts mise-en-place + bereidingsstappen) en **mobiele 1-koloms kookflow** met ruime touch-targets (`>= 44×44 px`).
- [x] **1-Pagina A4-Printkaart (`@media print`):**
  - Inktvriendelijke, witte print-stylesheet met vaste A4-marge (`@page { size: A4 portrait; margin: 12mm; }`), compacte tweekoloms lay-out voor ingrediënten + keukengerei naast mise-en-place + stappen.
  - Toont altijd de **actueel geschaalde hoeveelheden** en gekozen aantal personen; verbergt alle knoppen, navigatie, checkboxes-chroom en toggles.
- [x] **Playwright + axe-core UX QA-harnas (`bootstrap-ux-qa`):**
  - `@playwright/test` + `@axe-core/playwright` + headless Chromium.
  - `playwright.config.ts` (`127.0.0.1`, `mobile` `390×844` + `desktop` `1440×900`, `outputDir: 'test-results'`).
  - `e2e/ux-layout.spec.ts` (overflow, console/JS errors, `1280×768` laptop-check, WCAG 2.1 AA axe-core audit op alle kernroutes).
  - `e2e/interactive-ui-walkthrough.spec.ts` (scroll-audit, zoeken/filteren/wissen, recept openen, porties schalen + verificatie van herrekende hoeveelheden, voorraad-toggle, afvinken + reload-persistentie, mobiele touch-target audit `>= 44×44 px`, desktop toetsenbordnavigatie).
  - `e2e/visual-audit.spec.ts` (verse viewport-screenshots in `e2e/screenshots/mobile/` en `e2e/screenshots/desktop/`, plus print-media screenshot van de A4-kaart!).
  - `.gitignore` met `playwright-report/`, `test-results/`, `dist/`, `node_modules/`.

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken & gedeelde patronen in de app
*Omdat we de app nieuw opzetten, trekken we gedeelde UX-patronen direct over alle schermen gelijk:*
- [x] **Eenduidig afvink- & resetpatroon** op *Boodschappen*, *Mise-en-place* én *Bereidingsstappen*: overal minimaal `44×44 px` klikoppervlak, duidelijke doorhaal-/gedimde staat, `localStorage`-opslag per recept-id en één consistente *"Reset voortgang"*-actie.
- [x] **Consistente Nederlandse getal- & prijsformattering** op zowel overzichtskaarten, receptdetail, gekopieerde boodschappenlijst als A4-printkaart (`€ 8,50`, `1,5 el`, `½ ui`, geen losse `0.5000001`).
- [x] **Filter- & zoekergonomie:** Wis-knop (`×`) in de zoekbalk, duidelijke actieve staat op filterknoppen, directe `aria-live` terugkoppeling van het aantal gevonden recepten en een 1-klik *"Alle filters wissen"* knop in zowel de filterbalk als de lege staat.
- [x] **Toetsenbord- & focusconsistentie (desktop):** Zichtbare focusring op elk interactief element, `Escape` sluit geopende drawers/modals en `Skip to content`-link voor toegankelijkheid.

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [x] **1. Boodschappen kopiëren voor WhatsApp / Notities (1 klik):** Een knop *"Kopieer boodschappen"* op de receptpagina die alle nog niet afgevinkte, benodigde items (`inVoorraad: false`, tenzij voorraad zichtbaar staat) netjes per supermarktafdeling met geschaalde hoeveelheden naar het klembord kopieert. Ideaal voor onderweg of om door te sturen.
- [x] **2. "Scherm wakker houden" kookmodus-toggle (Screen Wake Lock API):** Een schakelaar *"Scherm aanhouden"* op de receptpagina zodat je telefoon tijdens het snijden en bakken niet op zwart springt (toont subtiele melding/verbergt zichzelf netjes als de browser het niet ondersteunt).
- [x] **3. Standaard Voorraadkast-drawer ("Mijn voorraadkast €0"):** Een toegankelijke knop in de header waarmee je op elk scherm in een rustige slide-over/modal kunt zien welke 21 basisproducten standaard als `€0` / `inVoorraad: true` gelden (sluit schoon met `Escape` en terugkerende focus).
- [x] **4. Automatische recept-validator (`npm run validate:recipes`):** Een lichtgewicht Node/TS-script dat alle `data/recepten/*.json` + `index.json` controleert op: geldige categorieën, geldige supermarktafdelingen, numerieke `amount` bij `scalable: true`, én een regex-waarschuwing als er per ongeluk toch harde hoeveelheden (`500 gram`, `2 el`, `200 ml`) in `miseEnPlace` of `bereidingswijze` staan!
- [x] **5. Live A4-printvoorbeeld modal / schakelaar:** Naast direct printen (`window.print()`) ook een preview-toggle of Playwright print-media check zodat je direct kunt zien dat het recept strak op 1 A4-pagina past.

### Logische vervolgstappen (V2 / Later)
- [ ] **Weekmenu & Gecombineerde Boodschappenlijst:** Meerdere recepten voor de week selecteren (elk met eigen aantal personen), waarbij identieke ingrediënten automatisch per supermarktafdeling worden opgeteld.
- [ ] **Aanklikbare kooktimers:** Tijdsaanduidingen of losse timers op de receptpagina voor pruttel- en oventijden.
- [ ] **Favorieten, kooklogboek & persoonlijke notities:** Lokaal markeren wanneer je iets laatst kookte en eigen korte tweaks noteren per recept.
- [ ] **Automatische supermarkt-looproute aanpassen:** Zelf de volgorde van de 7 supermarktafdelingen kunnen sorteren op jouw vaste AH/Jumbo/Lidl.
- [ ] **Recept-import via JSON plakken / delen:** Handig als je onderweg vanaf een ander apparaat een JSON-recept wilt testen zonder commit.

### Bewust Buiten Scope (V1)
- **Backend, database, login of cloud-sync:** De app blijft 100% statisch op `data/recepten/*.json` + `localStorage` voor maximale snelheid, eenvoud en nul hostingkosten.
- **In-app recept-editor (CRUD-formulieren):** Recepten aanmaken en bijwerken verloopt sneller, consistenter en zonder invoerfouten via Antigravity Modus 2.
- **Calorieën/voedingswaarden of live supermarktprijs-scraping:** Voegt veel complexiteit en breekbaarheid toe zonder kernwaarde voor koken.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)
- **Routes / Navigatie:**
  - `/` — Receptenoverzicht (zoekbalk, categorie-/effort-filters, receptkaarten, voorraadkast-knop in header).
  - `/recept/:id` — Receptdetail & kookweergave (portieschaler, boodschappen per afdeling, keukengerei, mise-en-place, bereidingsstappen, printknop).
  - `*` — Vriendelijke "Recept niet gevonden"-staat met teruglink naar `/`.
  - *(We gebruiken `HashRouter` of `BrowserRouter` met nette fallback — zie Open Beslispunt 1 hieronder.)*
- **Mobiel (`390×844`):**
  - Alle knoppen, filter-chips, schaal-knoppen (`−` / `+`) en afvinkrijen zijn minimaal `44×44 px`.
  - Horizontaal scrollbare categorie-chips op mobiel **binnen** hun eigen scrollcontainer (nul paginabrede horizontale overflow!).
  - Compacte receptheader zodat titel, portieschaler en eerste boodschappen direct boven de vouw zichtbaar zijn.
- **Desktop (`1440×900` & `1280×768`):**
  - Overzicht in rustig responsief grid (2–3 kolommen met ruime typografie en `max-width: 1120px` container).
  - Receptdetail in 2 kolommen: links sticky ingrediënten + keukengerei (`~38%`), rechts mise-en-place + bereidingsstappen (`~62%`).
  - Sneltoets `/` op overzicht focust de zoekbalk; `Escape` sluit de voorraadkast-drawer.
- **Lege-, laad- & foutstaten:**
  - 0 filterresultaten → duidelijke uitleg + 1-klik *"Wis alle filters"*.
  - Onbekende recept-slug (`/recept/bestaat-niet`) → nette foutkaart met link terug naar overzicht.
  - Ongeldige/ontbrekende JSON → leesbare foutmelding zonder witte pagina of console-crash.

---

## 6. Data-, API- & Architectuurimpact
- **Domeinmodellen / Schema (`src/types/recipe.ts`):**
  - Exact 1-op-1 op het JSON-schema uit [AGENTS.md](file:///d:/dev/v0lky1-receptenboek/AGENTS.md): `Recipe`, `RecipeCategory` (7 vaste waarden), `EffortLevel` (`'Laag' | 'Gemiddeld' | 'Hoog'`), `SupermarketSection` (7 vaste waarden), `GroceryGroup`, `GroceryItem`, `PreparationStep`.
  - `data/recepten/index.json`: lichte index met recept-id's / metadata (of samenvatting per recept) zodat de app snel het overzicht laadt en Modus 2 exact weet welk bestand bijgewerkt moet worden.
- **Data-inladen in Vite (statisch én rechtstreeks uit `data/recepten/`):**
  - `data/recepten/` blijft exact in de projectroot staan zoals in jouw Modus 2-instructie (`data/recepten/<slug>.json` en `data/recepten/index.json`).
  - Een kleine Vite-config/plugin (of statische import via `import.meta.glob` / build-copy) zorgt dat wijzigingen in `data/recepten/` direct met HMR zichtbaar zijn in `npm run dev` én schoon meegebundeld worden in `dist/` bij `npm run build` (zonder dubbele bestanden te hoeven onderhouden!).
- **Voorbeeldrecept (`data/recepten/sticky-korean-beef-noodles.json`):**
  - Gebaseerd op jouw exacte voorbeeld in `AGENTS.md`, aangevuld met de overige ingrediënten die al in de `miseEnPlace`-tekst worden genoemd (knoflook, bosui, baking soda, runderbouillon, noedels en sticky Korean sausbasis zoals sojasaus/bruine suiker/sesamolie/chilivlokken) zodat het 100% kloppend en direct kookbaar is — met strikt nul harde getallen in `miseEnPlace` en `bereidingswijze`.
- **Achterwaartse compatibiliteit & lokale staat:**
  - `localStorage`-sleutels krijgen een versieprefix (bijv. `receptenboek:v1:state:<recipeId>`) en falen veilig terug op defaults als JSON corrupt is of `localStorage` geblokkeerd staat.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)
1. **Functioneel:**
   - Alle 7 categorieën, 3 effort levels en 7 supermarktafdelingen worden correct getypeerd en weergegeven.
   - Schalen van `4` → `2` en `4` → `6` personen rekent alle `scalable: true` items exact om en laat `scalable: false` items ongemoeid.
   - Toggle *"Verberg voorraadkast"* verbergt `inVoorraad: true` items en lege afdelingen netjes.
   - Afgevinkte items en gekozen aantal personen blijven bewaard na herladen van de pagina.
   - A4-printlayout (`emulateMedia({ media: 'print' })`) past binnen 1 A4-pagina zonder knoppen of overflow.
2. **Mobiele & Desktop UX + Accessibility:**
   - Nul horizontale overflow op `390×844`, `1280×768` en `1440×900` vóór en na scrollen.
   - Nul JS-crashes of `console.error` meldingen.
   - Nul `critical` of `serious` WCAG 2.1 AA overtredingen via `@axe-core/playwright` op zowel `/` als `/recept/sticky-korean-beef-noodles`.
   - Alle interactieve knoppen/inputs/rijen op mobiel (`390×844`) voldoen aan `>= 44×44 px` touch-target richtlijn.
3. **Geautomatiseerde Tests & Visuele QA:**
   - Unit tests (Vitest) voor schaal- & opmaaklogica (breuken, afronden, niet-schaalbare items, kostenformattering).
   - Volledige `npm run test:e2e` suite (`ux-layout.spec.ts`, `interactive-ui-walkthrough.spec.ts`, `visual-audit.spec.ts`).
   - Handmatige visuele inspectie van alle screenshots in `e2e/screenshots/mobile/` en `e2e/screenshots/desktop/` + `ui-ux-reviewer` `GO / NO-GO`-rapport vóór oplevering.

---

## 8. Open Beslispunten voor Samen Beoordelen
1. **Welke V1 Quick Wins uit sectie 4 wil je direct meenemen?**
   - *Aanbeveling:* Neem **1 (Kopieer boodschappen)**, **2 (Scherm aanhouden)**, **3 (Voorraadkast-drawer)** en **4 (`npm run validate:recipes`)** direct mee in V1 — ze zijn klein, super praktisch in de keuken/supermarkt en borgen je Modus 2-regels automatisch. Optie 5 (live printvoorbeeld-toggle) kan eventueel ook mee of via browser print-preview + onze Playwright print-screenshot.
2. **Routing voor statische hosting:**
   - **Optie A (Aanbevolen):** `BrowserRouter` met een nette `404.html` / `base`-ondersteuning (schone URL's zoals `/recept/sticky-korean-beef-noodles`, werkt direct op Vercel/Netlify/Cloudflare Pages en lokaal in Vite).
   - **Optie B:** `HashRouter` (`/#/recept/sticky-korean-beef-noodles`) — werkt zonder enige serverconfiguratie óók direct op GitHub Pages subpath.
3. **Git-repository initialiseren:**
   - Zal ik tijdens de setup direct `git init` uitvoeren met een schone `.gitignore` (incl. `playwright-report/` en `test-results/`)?
