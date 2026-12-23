# Feature Brief: Aftel-tijdlijn (T-min), Gecombineerd/Apart Bereiden, Gepinde Combinaties & Mobiele Toetsenbord-fix

- **Datum:** 2026-12-23
- **Status:** Opgeleverd (alle keuzes 1A, 2A, 3A, 4A gebouwd en geverifieerd)
- **Impactniveau:** Groot (workflow-uitbreiding + receptschema-verrijking op alle 41 recepten + app-brede mobiele viewport-fix)
- **Release- / migratie-impact:** Alleen frontend + statische recept-JSONs (`data/recepten/*.json`, 41 recepten incl. varianten) + backwards-compatible `localStorage` / privé GitHub Gist uitbreiding (geen breaking change)

---

## 1. Samenvatting & Doel

- **Kernvraag van gebruiker:** Vier gerichte keuken- en mobiele UX-verbeteringen:
  1. De Kookhulp-chat verspringt omhoog zodra het mobiele toetsenbord opkomt.
  2. Een samengesteld gerecht (en/of variant) vastzetten moet de hele combinatie onthouden.
  3. Bereidingsstappen krijgen een tijd vanaf **"klaar / serveren"** (aftellen naar tafel), en samengestelde gerechten kunnen als **één gecombineerde tijdlijn** worden gekookt.
  4. Bij samengestelde gerechten moet je ook kunnen kiezen om gerechten **apart** van elkaar te bereiden (bijv. een toetje eerst maken of koud bijgerecht vooraf).
- **Gebruikersprobleem:**
  - *Tijdens het koken op mobiel:* Als je midden in een recept de Kookhulp opent en op het tekstveld tikt, schuift de hele drawer-header en chat omhoog buiten beeld.
  - *Bij plannen van een weekmenu:* Als je *Gebraden Varkenshaas + Snelle Aardappel Roast + Komkommersla* samenstelt en op `Vastzetten` tikt, onthoudt de app alleen de kale *Varkenshaas* — zowel op Home (`VASTGEZET`) als bij `Zet vastgezette recepten op boodschappenlijst` raak je je bijgerechten en variant kwijt.
  - *Bij koken van meerdere gerechten tegelijk:* Zonder terugreken-tijden per stap moet je zelf hoofdrekenen wanneer de aardappels de oven in moeten t.o.v. het aanbraden en rusten van het vlees. En als je een toetje of salade toevoegt, wil je die juist los/vooraf kunnen houden zonder de warme timing te vervuilen.
- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`390×844`, in de keuken / één hand):* Rotsvaste chat-drawer boven het virtuele toetsenbord zonder springen; op `/recept/:id` in één oogopslag zien *"over 40 min starten met aardappels, op -25 min varkenshaas aanbraden"* en met één duim stappen afvinken of switchen tussen *Gecombineerd* en *Apart*.
  - *Desktop (`1440×900` & `1280×768`, plannen & printen):* Samengestelde gepinde gerechten direct vanuit `VASTGEZET` openen of met 1 klik op de boodschappenlijst zetten; 2-koloms kookboekspread met gecombineerde/aparte tijdlijn én 1-pagina A4-printkaart die de gekozen bereidingsweergave exact volgt.

---

## 2. Gebruikersverhalen & Kernflows

1. **Rotsvaste mobiele chat & invoer:** Als ik op mijn telefoon in `Kookhulp` (of `Kookcoach`) op het tekstveld tik, krimpt de drawer netjes tot boven het toetsenbord terwijl de header (`Kookassistent` + sluitknop) op zijn plek blijft en het laatste bericht zichtbaar blijft — zonder dat het scherm omhoog springt.
2. **Combinaties vastpinnen:** Als ik op `/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla` (of op een specifieke variant zoals `?variant=smoky-bbq`) op `Vastzetten` tik, zie ik die volledige combinatie terug onder `VASTGEZET` op Home (met samengestelde titel, totale tijd, live voorraadkosten en directe link) én neemt `Zet vastgezette recepten op lijst` die exacte combinatie + variant direct mee.
3. **Aftellen naar serveren (T-min):** Als ik een los recept open, zie ik per stap direct hoeveel minuten vóór serveren die stap start (bijv. `-40 min`, `-25 min`, `-8 min`, `Klaar`) — en als ik optioneel een eettijd invul (bijv. `18:30`), zie ik direct de kloktijden (`17:50`, `18:05`, `18:22`) en mijn starttijd.
4. **Gecombineerde tijdlijn vs. Apart bereiden:** Als ik meerdere gerechten combineer, zie ik ze standaard als één chronologische tijdlijn van vroegste stap naar serveren (met subtiele gerecht-herkomst per stap en 100% gesynchroniseerde vinkjes), maar ik kan met 1 tik overschakelen naar *Apart per gerecht* — óf een vooraf-gerecht (zoals *Tarta de Santiago* of *Komkommersla*) los/vooraf houden terwijl de warme componenten wél samen getimed worden.

---

## 3. Must-Have Scope (V1)

### A. Mobiel toetsenbord verspringt niet meer (structurele viewport-fix)
- [ ] **Diagnose verholpen in `index.html`, `src/styles/global.css` en centrale viewport-hook:**
  - `index.html`: `<meta name="viewport">` uitbreiden met `interactive-widget=resizes-content` voor Android Chrome/Edge.
  - Nieuwe lichtgewicht hook (bijv. `useVisualViewportSync` in `src/App.tsx`): luistert naar `window.visualViewport` (`resize` & `scroll` via `requestAnimationFrame`) en houdt `--vvh`, `--vv-top`, `--keyboard-inset` en `html[data-keyboard-open="true"]` synchroon (werkt rotsvast op zowel iOS Safari/PWA als Android).
  - `.modal-backdrop` en `.drawer-panel` op mobiel ankeren op `top: var(--vv-top, 0px); height: var(--vvh, 100dvh)` met `height: 100%; max-height: 100%` op `.drawer-panel` in plaats van starre `100dvh` (waardoor iOS de layout nooit meer omhoog duwt bij input-focus).
  - Tijdens `data-keyboard-open="true"` de overbodige `env(safe-area-inset-bottom)` op `.drawer-footer` uitschakelen zodat de composer strak op het toetsenbord rust.
  - In `CookingAssistantDrawer` en `RecipeCoachDrawer`: wanneer de beschikbare hoogte krimpt door het toetsenbord, blijft `scrollAreaRef` netjes onderaan bij het laatste bericht als de gebruiker al onderaan zat.

### B. Samengesteld gerecht & variant pinnen onthoudt de combinatie
- [ ] **Datamodel & sync (`src/utils/pins.ts`, `src/utils/gistSync.ts`, `src/context/PantryContext.tsx`):**
  - `PinnedRecipesState` backwards-compatible uitbreiden met `configs?: Record<string, PinnedRecipeConfig>` (`variantId?: string`, `addonIds: string[]`, optioneel `prepMode?: 'combined' | 'separate'`, `separateRecipeIds?: string[]`), terwijl `pinnedIds: string[]` exact synchroon blijft voor oudere clients/Gists.
  - `mergePinnedStates` behoudt conflictloze item-level LWW per `recipeId` via `itemUpdatedAt`, én `hasPinnedDiff` vergelijkt voortaan ook inhoudelijke wijzigingen in `variantId` / `addonIds` zodat een bijgewerkte combinatie altijd naar de Gist pusht.
  - `deleteCustomRecipe` ruimt verwijderde eigen recepten zowel uit `pinnedIds`/`configs` als uit `addonIds` van andere gepinde combinaties op.
- [ ] **UI op `/recept/:id`, `/` en `/boodschappen`:**
  - `RecipeDetailPage`: `Vastzetten` slaat het actieve recept inclusief gekozen `variantId` en `selectedAddonIds` op.
  - `HomePage` (`VASTGEZET` & filter `Vastgezet`): rendert gepinde combinaties/varianten met samengestelde titel, dynamische tijd, hoogste effort, live voorraadkosten & `te halen`-telling voor de actieve keuken, directe deep-link naar `/recept/:id?variant=...&erbij=...` én een `+`-knop die die volledige combinatie op de boodschappenlijst zet.
  - `ShoppingListPage` & `ShoppingRecipePickerDrawer`: `addPinnedRecipesToShoppingList()` neemt voortaan `variantId` en `addonIds` van elke gepinde combinatie mee.

### C. Tijd vanaf "done" (`minutenVoorServeren`) + Gecombineerde bereidingstijdlijn
- [ ] **Strak & foutloos receptdatamodel (`src/types/recipe.ts`):**
  - Op `PreparationStep`: verplicht veld `minutenVoorServeren: number` (geheel getal `>= 0` en `<= 1440`, aflopend door de stappen heen: aantal minuten vóór "klaar / serveren" waarop die stap start; `0` = bij serveren).
  - Optioneel op `Recipe`: `bereidingsMoment?: 'direct' | 'vooraf'` (standaard `'direct'`; `'vooraf'` voor taarten/gebak/koude vooraf-gerechten).
- [ ] **Eenmalige verrijking van alle 41 bestaande recepten + alle varianten (`data/recepten/*.json`):**
  - Alle 41 receptbestanden én alle varianten in `sloppy-joes.json` (basis + 3 opties) en `klassieke-hollandse-kippensoep.json` (basis + 3 opties) krijgen realistische, keukengetoetste `minutenVoorServeren`-waarden per stap.
  - Bak-/taart- en vooraf-koelkastgerechten (`tarta-de-santiago`, `oreo-cheesecake-hybride-taart`, `chewy-chocolate-chip-cookies`, `cacao-bananenbrood-extra-ei`, `zoetzure-komkommersla`) krijgen `bereidingsMoment: "vooraf"`.
- [ ] **Gecombineerde tijdlijn op `/recept/:id` (`src/utils/compose.ts`, `src/pages/RecipeDetailPage.tsx`):**
  - Elke stap toont subtiel zijn afteltijd in tabular-nums (bijv. `-40 min`, `-25 min`, `-8 min`, `Klaar`, en bij >= 60 min compact `-2u 30`).
  - Bij samengestelde maaltijden bouwt `composeMeal` een gesorteerde `combinedTimeline` (hoogste `minutenVoorServeren` eerst; stabiele tie-break: hoofdgerecht vóór bijgerechten, dan oplopend `stap`-nummer).
  - Elke stap in de gecombineerde tijdlijn toont rustig zonder pills de gerecht-herkomst + oorspronkelijk stapnummer (bijv. `AARDAPPEL ROAST · STAP 1`) in WCAG AA *Warm Editorial Paper*-kleuren.
  - Stap-vinkjes hergebruiken exact `makeScopedKey(scopeId, step.stap)` → afgevinkte stappen, voortgangsteller en inline `Aangepast / Toon origineel`-diffs blijven 100% synchroon tussen *Gecombineerd* en *Apart*.
- [ ] **Validatie, overrides, AI-schemas & `AGENTS.md` 100% gelijkgetrokken:**
  - `scripts/validate-recipes.mjs` & `src/utils/recipeValidation.ts`: verplichte check op `minutenVoorServeren` (geheel getal `0..1440`, monotoon aflopend binnen een recept/variant) en optioneel `bereidingsMoment`. Veilige runtime-fallback voor oudere eigen Gist-recepten die vóór deze release zijn opgeslagen.
  - `src/utils/recipeOverrides.ts`: `update_step` en `add_step` ondersteunen `minutenVoorServeren`, `renumberSteps` behoudt `minutenVoorServeren` (voorkomt dataverlies bij AI-patches!), diffs tonen timingwijzigingen en `serializeCanonicalRecipeJson` schrijft `bereidingsMoment` netjes mee.
  - `src/utils/aiAssistant.ts`: `COOKING_ASSISTANT_RESPONSE_SCHEMA`, `COOKING_COACH_RESPONSE_SCHEMA`, `sanitizeCoachRecipe` én beide systeemprompts afdwingen `minutenVoorServeren` (+ optioneel `bereidingsMoment`).
  - `AGENTS.md`: Modus 2 receptregels + voorbeeld-JSON bijwerken zodat elk nieuw recept uit chat altijd `minutenVoorServeren` bevat.

### D. Optie om gerechten apart van elkaar te bereiden
- [ ] **Rustige weergave-toggle bij samengestelde gerechten (`/recept/:id` & A4-printkaart):**
  - Bovenaan `Bereidingswijze` (alleen bij `meal.isComposed`) een strakke schakelaar **`Gecombineerd`** *(tegelijk klaar)* vs. **`Apart`** *(per gerecht)*.
  - In *Apart*-modus worden de componenten netjes onder hun eigen subkop getoond (zoals nu), maar met de nieuwe T-min tijden op elke stap.
  - `PrintCard` en `PrintPreviewModal` volgen de gekozen bereidingsweergave en blijven gegarandeerd op **1 enkele A4-pagina** passen (getoetst met Playwright voor 1-, 2- en 3-componenten maaltijden).

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Andere schermen/onderdelen uit de codebase waar ditzelfde patroon voorkomt — vink aan wat direct mee mag:*

**Toetsenbord- & viewport-consistentie:**
- [ ] **`RecipeCoachDrawer` (`src/components/RecipeCoachDrawer.tsx`):** Gebruikt exact dezelfde `.modal-backdrop` + `.drawer-panel.assistant-drawer-panel` + `<textarea>` composer onderaan als `Kookhulp` — krijgt met de centrale fix automatisch nul sprong.
- [ ] **`PantryDrawer` (`PantryListContent`, `PantrySyncPanel`, `AiSettingsPanel`):** Bevat zoekbalk (`#pantry-search`) én token/sleutel-invoervelden (`#sync-token-input`, `#ai-gemini-key-input`, `#ai-repo-token-input`). Profiteert direct van de `var(--vvh)`-drawer zodat de sluitknop en header nooit wegrollen tijdens typen of plakken.
- [ ] **`AddOnPickerDrawer` (`src/components/AddOnPickerDrawer.tsx`):** Bevat `#addon-picker-search`, maar rendert nu als enige picker nog **zonder `createPortal(..., document.body)`** binnen `#main-content`. Omzetten naar `createPortal` (net als `ShoppingRecipePickerDrawer`, `PrintPreviewModal` en `SyncPairingModal`) voor 100% uniforme stacking-context en toetsenbordstabiliteit.
- [ ] **`ShoppingRecipePickerDrawer` (`src/components/ShoppingRecipePickerDrawer.tsx`):** Bevat `#shopping-picker-search` in `.drawer-panel`; profiteert automatisch mee.
- [ ] **`ShoppingListPage`, `RecipeDetailPage`, `HomePage` & `PantryPage` (in-page invoervelden):** Bij `html[data-keyboard-open="true"]` op mobiel (`< 1024px`) de `.bottom-nav`, `.shopping-floating-finish` (boodschappenlijst los item `#shopping-custom-input`) en `.cook-assistant-fab` (handmatige kooknotitie `#manual-cooking-note`) tijdelijk verbergen zodat ze met `interactive-widget=resizes-content` op Android én iOS nooit over het tekstveld zweven.

**Gepinde combinaties op zusterschermen:**
- [ ] **`ShoppingRecipePickerDrawer` (`src/components/ShoppingRecipePickerDrawer.tsx`):** Toon bij een gepind recept in de kiezer de opgeslagen variant/combinatie (bijv. `Vastgezet · Smoky BBQ` of `Vastgezet · + Aardappel Roast`) en neem die combinatie ook mee bij 1 tik op de rij.
- [ ] **`RecipeDetailPage` slimme `Pin bijwerken`-status:** Gespiegeld aan het bestaande `Op lijst / Bijwerken`-patroon — als het hoofdgerecht al gepind is maar met een andere variant of andere bijgerechten, toont de topbar-knop **`Pin bijwerken`** i.p.v. hem bij tikken onbedoeld los te maken.

**T-min tijdlijn op zusterschermen:**
- [ ] **`CookingAssistantDrawer` & `src/utils/cookingContext.ts`:** Geef de `minutenVoorServeren`-tijden, actieve bereidingsmodus (*Gecombineerd* / *Apart* / vooraf-componenten) en evt. ingestelde eettijd mee aan Gemini, zodat `Kookhulp` live kan helpen bij uitloop of timingvragen (*"Aardappels moeten 10 min langer, hoe schuif ik de rest?"*).
- [ ] **`PrintPreviewModal` (`src/components/PrintPreviewModal.tsx`):** Bied in de subbalk naast `Verberg voorraad` ook de compacte toggle `Tijdlijn / Apart` aan voor samengestelde gerechten, zodat je tijdens het printvoorbeeld direct ziet wat het beste op 1 A4 past.

---

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [ ] **Optioneel Eettijd-ankertje ("Klaar om 18:30"):** Een subtiele inline knop/tijdkeuze in de kop van `Bereidingswijze` waarmee elke `-40 min` / `-25 min` stap live omrekent naar echte kloktijden (`17:50`, `18:05`) + één rustige regel *"Start om 17:50 om om 18:30 te eten"*. Met 1 tik weer te wissen naar relatieve `-min`.
- [ ] **Hybride "Vooraf / apart" per gerecht bij samengestelde maaltijden:** Gerechten met `bereidingsMoment: "vooraf"` (zoals *Tarta de Santiago* of *Zoetzure Komkommersla*) worden bij combineren automatisch in een rustig blokje *"Vooraf / apart"* boven de gecombineerde warme tijdlijn geplaatst, en bij elk component kun je met 1 tik switchen tussen *In tijdlijn* en *Apart* (bijv. *Varkenshaas + Aardappel Roast* tegelijk klaar, toetje apart).
- [ ] **URL- & Pin-persistentie van bereidingsmodus (`?bereiding=apart`):** De gekozen weergave (*Gecombineerd* vs. *Apart* + eventuele losgezette vooraf-componenten) meenemen in de URL én in de gepinde combinatie zodat heropenen of delen exact dezelfde kookplanning toont.
- [ ] **Dynamische samengestelde tijd uit echte T-min stappen (`src/utils/compose.ts`):** Nu raadt `formatComposedTime()` de tijd via een regex op `bereidingstijd` (die bijv. bij `"ca. 2,5 uur"` foutief `"2"` minuten kan lezen). Met `minutenVoorServeren` berekenen we de gecombineerde kooktijd (van de warme tijdlijn vs. aparte componenten) straks exact en foutloos.

---

### Logische vervolgstappen (V2 / Later)
- [ ] **1-tik stap-timer / kookwekker:** Op een stap of tijdstip tikken om een lokale aftel-timer te starten (bijv. *"12 min doorgaren"* of *"8 min rusten"*) met rustige melding binnen de app.
- [ ] **Oventemperatuur-conflict signaal:** Subtiele melding bovenaan de tijdlijn als twee gecombineerde gerechten een verschillende oventemperatuur vragen (bijv. *Beenham* 180 °C + *Aardappel Roast* 200 °C) met directe 1-tik vraag aan `Kookhulp` voor een compromis-instelling.
- [ ] **Meerdere gepinde combinaties per hoofdgerecht:** Als je ooit zowel *Hutspot + Gehaktballen* als *Hutspot + Rookworst* naast elkaar wilt vastzetten (vereist losse pin-entries i.p.v. 1 slot per `recipeId`).

---

### Bewust Buiten Scope (V1)
- **Geen achtergrond push-notificaties / OS-wekkers:** Vereist native/Push-permissies en past beter bij een eventuele V2-timer.
- **Geen grafische Gantt-chart of sleepbare tijdbalk:** Botst met *Warm Editorial Paper*, is krap op `390×844` en breekt de 1-A4-printkaart.
- **Geen wijzigingen aan categorieën, wereldkeukens, afdelingen of twee-keukensysteem (`Remco` / `Melany`):** Alle bestaande taxonomie en schaalregels blijven strikt intact.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)

- **Routes / Navigatie:** Geen nieuwe routes of tabbladen nodig. Bestaande routes (`/`, `/recept/:id`, `/boodschappen`) worden verrijkt; optionele query-parameter `?bereiding=apart` (en evt. `?apart=<slug>`) op `/recept/:id` blijft volledig optioneel en backwards-compatible.
- **Mobiel (`390×844`):**
  - *Toetsenbord:* `.modal-backdrop` volgt exact `window.visualViewport` (`--vv-top` + `--vvh`), `.drawer-panel` vult `100%` daarvan → `drawer-header` blijft altijd in beeld, composer rust direct boven het toetsenbord, 0px wegspringen. `.bottom-nav`, `.shopping-floating-finish` en `.cook-assistant-fab` verbergen bij `data-keyboard-open="true"`.
  - *Tijdlijn op `/recept/:id`:* Alle nieuwe knoppen (`Gecombineerd` / `Apart`, eettijd-knop, per-gerecht `Apart`-toggle) behouden touch-targets `>= 44×44 px`, nul pills (strakke 4px *cut-paper* of onderstreepte tabs) en nul horizontale overflow. Tijdskolom links (`~3.8rem`) gebruikt `font-variant-numeric: tabular-nums` zodat `-40 min`, `-2u 30` en `17:50` altijd strak uitlijnen.
- **Desktop (`1440×900` & `1280×768`):**
  - 2-koloms kookboekspread behoudt de sticky ingrediëntenkolom links; rechts staat de `Bereidingswijze` met ruime leesbreedte voor de T-min tijdlijn en subtiele gerecht-herkomst per stap.
  - `PrintCard` gebruikt een compacte 2-koloms A4-opmaak waarbij `-40m` en `[Aardappel]` inline staan zonder extra verticale regels, zodat ook 3-componenten maaltijden op exact 1 A4 passen.
  - Volledige toetsenbordnavigatie (`ArrowLeft`/`ArrowRight` op tabs, `Escape` op drawers, ongewijzigde `/` sneltoets op Home).
- **Lege-, laad- & foutstaten (en offline/legacy-data):**
  - Bestaande eigen Gist-recepten of oude lokale overrides zonder `minutenVoorServeren` crashen nooit: stappen zonder tijd tonen netjes het stapnummer zonder tijdbadge en blijven gewoon afvinkbaar.
  - Ongeldige `?bereiding=...` of verwijderde `addonIds` in een oude gepinde combinatie worden stilletjes opgeschoond met veilige fallback naar geldige recepten.
  - Alles (incl. eettijd-berekening en tijdlijn-sortering) werkt 100% offline.

---

## 6. Data-, API- & Architectuurimpact

- **Domeinmodellen / Schema's:**
  - `src/types/recipe.ts`:
    - `PreparationStep`: `+ minutenVoorServeren: number`
    - `Recipe`: `+ bereidingsMoment?: 'direct' | 'vooraf'`
  - `src/utils/pins.ts`:
    - Nieuw type `PinnedRecipeConfig`: `{ variantId?: string; addonIds: string[]; prepMode?: 'combined' | 'separate'; separateRecipeIds?: string[] }`
    - `PinnedRecipesState`: bestaande `pinnedIds: string[]` + `itemUpdatedAt` blijven behouden; nieuw optioneel veld `configs?: Record<string, PinnedRecipeConfig>`.
  - `data/recepten/*.json`: alle 41 receptbestanden + alle varianten (`sloppy-joes.json`, `klassieke-hollandse-kippensoep.json`) worden eenmalig verrijkt met `minutenVoorServeren` (en waar passend `bereidingsMoment: "vooraf"`). `data/recepten/index.json` hoeft niet te wijzigen.
- **Sync / AI / Validatie / Publicatie:**
  - `src/utils/gistSync.ts`: `GistFilePayload.pins` blijft op `schemaVersion: 1` (pure additieve uitbreiding binnen `pins`).
  - `scripts/validate-recipes.mjs` & `src/utils/recipeValidation.ts`: verplichte integer- & afloop-validatie op `minutenVoorServeren`.
  - `src/utils/recipeOverrides.ts`: `renumberSteps`, `update_step`, `add_step`, `computeActiveBodyInlineDiff` en `serializeCanonicalRecipeJson` bijwerken voor `minutenVoorServeren` & `bereidingsMoment`.
  - `src/utils/aiAssistant.ts` & `src/utils/cookingContext.ts`: Gemini JSON-schemas + systeemprompts (Kookhulp & Kookcoach) en live kookcontext bijwerken.
  - `AGENTS.md`: Modus 2 schema & voorbeeld-JSON bijwerken.
- **Achterwaartse compatibiliteit:**
  - Oude Gist-clients die alleen `pinnedIds` kennen blijven zonder fouten lezen/schrijven; een nieuwe client vult ontbrekende `configs` veilig aan als standaard los recept.
  - Oude `customRecipes` of `recipeOverrides` zonder `minutenVoorServeren` blijven werken (runtime behandelt `undefined` gracieus zonder crash; nieuwe Kookcoach-recepten worden strikt gevalideerd).
  - Bestaande `checkedSteps` (`<scopeId>::<stap>`) in `localStorage` blijven 100% geldig.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)

1. **Functioneel:**
   - Alle 41 recepten + alle varianten slagen foutloos voor `npm run validate:recipes`, `npm run typecheck` en `npm run test`.
   - Op mobiel (`390×844`) met gesimuleerde `visualViewport`-krimp (bijv. 844px → 520px + `offsetTop` simulatie) blijft `.drawer-header` in `CookingAssistantDrawer` en `RecipeCoachDrawer` op `y >= 0` volledig zichtbaar binnen de visual viewport, blijft de composer direct erboven zichtbaar, en zijn `.bottom-nav` / `.cook-assistant-fab` / `.shopping-floating-finish` verborgen zolang het toetsenbord open is.
   - Een samengesteld recept (bijv. `gebraden-varkenshaas?erbij=snelle-aardappel-roast,zoetzure-komkommersla`) en een receptvariant (`sloppy-joes?variant=smoky-bbq`) pinnen toont de exacte samengestelde titel, gecombineerde tijd/kosten en deep-link in `VASTGEZET` op `/` én zet met `Zet vastgezette recepten op lijst` die exacte combinatie/variant op `/boodschappen`.
   - Op een samengesteld recept op `/recept/:id` worden stappen in `Gecombineerd` exact van hoogste `minutenVoorServeren` naar `0` gesorteerd met duidelijke gerecht-herkomst; schakelen naar `Apart` (en terug) behoudt 100% van de afgevinkte stappen.
   - *(Indien V1 Quick Wins gekozen)*: Eettijd `18:30` rekent `-40 min` exact om naar `17:50` (met middernacht-wrap veilig afgehandeld) en `bereidingsMoment: "vooraf"` plaatst bijv. *Tarta de Santiago* of *Zoetzure Komkommersla* in het eigen `Vooraf / apart`-blokje.
   - **1-A4 invariant:** `PrintCard` past op 1 A4-pagina voor zowel enkele recepten als 2- en 3-componenten combinaties in zowel `Gecombineerd` als `Apart` modus.
2. **Mobiele & Desktop UX + Accessibility:**
   - Nul horizontale overflow op `390×844`, `1440×900` en `1280×768` (licht én donker thema).
   - Nul `axe-core` critical/serious WCAG 2.1 AA fouten op alle nieuwe states (gecombineerde tijdlijn, aparte weergave, gepinde combinaties op Home, geopende Kookhulp-drawer).
   - Alle interactieve knoppen/toggles hebben touch-targets `>= 44×44 px`, nul pills, max. 1 terracotta CTA per scherm en volledige visuele inspectie van verse screenshots via `ui-ux-reviewer`.
3. **Tests:**
   - Uitgebreide Vitest unit-tests voor `pins.ts` (rijke pins + LWW Gist-merge + backwards compatibility), `compose.ts` (gecombineerde tijdlijn, tie-breaking, vooraf-scheiding, eettijd-omrekening), `recipeValidation.ts` & `recipeOverrides.ts` (`minutenVoorServeren`-validatie en `renumberSteps`-behoud).
   - Playwright E2E-tests voor mobiele `visualViewport`-drawer-stabiliteit, gepinde combinaties end-to-end (`Detail → Home → Boodschappen`), gecombineerde/aparte tijdlijn + vinkjes-behoud en 1-A4 printkaart-hoogte.

---

## 8. Open Beslispunten voor Samen Beoordelen

1. **Tijdweergave & optioneel Eettijd-ankertje:**
   - **Optie A *(Aanbevolen)*:** Relatieve afteltijden (`-40 min`, `-25 min`, `Klaar`; bij >= 60 min `-2u 30`) **inclusief optionele eettijd-invoer** (*"Klaar om 18:30"* → toont live kloktijden `17:50`, `18:05` + *"Start om 17:50"*).
   - **Optie B:** Alleen relatieve afteltijden in V1; eettijd-omrekening parkeren voor V2.
2. **Gecombineerd vs. Apart bereiden:**
   - **Optie A *(Aanbevolen)*:** Globale 1-tik toggle **`Gecombineerd` | `Apart`** **plus hybride per component** (vooraf-gerechten zoals taarten/koude komkommersla staan automatisch in een eigen *"Vooraf / apart"*-blokje boven de warme tijdlijn, en je kunt elk gerecht met 1 tik in/uit de tijdlijn wisselen).
   - **Optie B:** Alleen één globale toggle (**alles** gecombineerd óf **alles** apart per gerecht).
3. **Gepinde combinaties (pin-model):**
   - **Optie A *(Aanbevolen)*:** **1 rijke pin per hoofdgerecht** (onthoudt variant + bijgerechten + evt. bereidingsmodus; wisselen op `/recept/:id` geeft **`Pin bijwerken`**). Volledig backwards-compatible met Gist-sync en 1-op-1 op de boodschappenlijst.
   - **Optie B:** Meerdere verschillende combinaties van hetzelfde hoofdgerecht tegelijk kunnen vastpinnen in `VASTGEZET`.
4. **Reikwijdte toetsenbord-fix & V1 Quick Wins uit sectie 4:**
   - **Optie A *(Aanbevolen)*:** Alle vinkjes in sectie 4 (*Consistentie-scan* + *V1 Quick Wins*) direct meenemen zodat het mobiele toetsenbord app-breed strak werkt, `AddOnPickerDrawer` op `createPortal` staat en `Kookhulp` + A4-printkaart de tijdlijn direct ondersteunen.
   - **Optie B:** Alleen de 4 kernpunten minimaal uitvoeren (alleen chat-drawers fixen, geen eettijd/hybride/Kookhulp-contextuitbreiding).
