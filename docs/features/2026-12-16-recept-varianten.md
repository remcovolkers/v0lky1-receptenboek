# Feature Brief: Recept-varianten (Versie-toggle + Tijd- & Kostenrange) & Sloppy Joes

- **Datum:** 2026-12-16
- **Status:** Opgeleverd (V1 — korte namen op versie-chips, live voorraad-kostenrange op overzicht, alle aanbevolen Quick Wins; `ui-ux-reviewer` verdict: `GO`)
- **Impactniveau:** Groot / Nieuwe herbruikbare standaard (JSON-schema, validator, overzicht, detailpagina, printkaart & `AGENTS.md`) + eerste recept (*Sloppy Joes*)
- **Release- / migratie-impact:** Alleen frontend + optioneel `varianten`-veld op recept-JSON's (`data/recepten/*.json`) — 100% achterwaarts compatibel met alle 39 bestaande recepten en met GitHub Gist voorraad-sync.

---

## 1. Samenvatting & Doel

- **Kernvraag van gebruiker:**
  1. **Sloppy Joes** opnemen in het receptenboek met de **Budget**-versie als standaard én een intuïtieve **versie-toggle** om direct te schakelen tussen de andere uitvoeringen (*Classic American*, *Smoky BBQ & Cheddar*, *Deluxe met Coleslaw*).
  2. Hier direct een **vaste, herbruikbare standaard** van maken voor toekomstige recepten met meerdere uitvoeringen.
  3. Op het receptenoverzicht een **tijd- en kostenrange** tonen (bijv. `ca. 20–35 min` en `~€ 8,85 – € 17,25 extra`), zodat je in één oogopslag ziet hoe breed een recept inzetbaar is.

- **Gebruikersprobleem:**
  - Tot nu toe ondersteunt de app één uitvoering per recept, plus `aanbevolenErbij` om twee *aparte* gerechten bij elkaar op te tellen (zoals *Hutspot + Rookworst*).
  - Bij gerechten met meerdere stijlen of budgetniveaus (zoals *Sloppy Joes* in Budget vs. Classic vs. Smoky BBQ vs. Deluxe) wil je niet 4 losse bijna-identieke kaarten in je overzicht, maar **één overzichtelijke kaart** met een heldere **versie-kiezer** binnen het recept.

- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`320–390×844`, in de winkel of keuken):* Op de overzichtskaart direct `4 versies`, `ca. 20–35 min` en `~€ 8,85 – € 17,25` zien → Sloppy Joes openen (start op *Budget*) → met één duimtik wisselen naar *Smoky BBQ & Cheddar* → boodschappenlijst, kosten, `Kopieer lijst` en `Voorraad aanpassen` schakelen direct mee.
  - *Desktop (`1440×900` & `1280×768`, koken & A4-print):* Versie kiezen (bijv. `?variant=classic`), schalen naar gewenst aantal personen, en een schone **1-pagina A4-printkaart** afdrukken voor precies die uitvoering.

---

## 2. Gebruikersverhalen & Kernflows

1. **Overzicht met range:** Als ik door mijn receptenboek blader, wil ik op recepten met meerdere uitvoeringen direct een **kostenrange** (`~€ 8,85 – € 17,25 extra`), **tijdrange** (`ca. 20–35 min`) en het aantal versies (`4 versies`) zien, zodat ik direct inschat wat past bij mijn tijd en budget.
2. **Versie kiezen op het recept:** Als ik *Sloppy Joes* open, start het op de standaardversie (*Budget*) en kan ik bovenaan met één tik wisselen tussen *Budget*, *Classic American*, *Smoky BBQ & Cheddar* en *Deluxe met Coleslaw*, waarbij ingrediënten, kosten, tijd, effort, mise-en-place, bereidingsstappen én de A4-printkaart direct meebewegen.
3. **Live voorraadkast + ranges:** Als ik vlees of ingrediënten op voorraad zet in mijn Voorraad-drawer (bijv. gehakt of spekreepjes), moet ook de kostenrange op de kaart én de prijs op elke versie-chip direct meezakken.
4. **Zoeken & filteren op varianten:** Als ik op de homepage zoek op `"cheddar"` of `"coleslaw"` of filter op `Gemiddeld`, moet *Sloppy Joes* gevonden worden omdat een van de versies dat bevat.

---

## 3. Must-Have Scope (V1)

### A. Herbruikbare `varianten`-standaard (JSON-schema, validator & `AGENTS.md`)
- [x] **Optioneel `varianten`-blok in `Recipe` (`src/types/recipe.ts`):**
  - De hoofdvelden van het recept-JSON blijven altijd de **standaardversie** (voor Sloppy Joes: *Budget*, `~€ 8,85`, `ca. 20 minuten`, `Laag`), waardoor alle 39 bestaande recepten en `index.json` 100% achterwaarts compatibel blijven.
  - Nieuw optioneel veld `varianten`:
    - `label?: string` (koptekst boven de kiezer, standaard `"Kies jouw uitvoering"`)
    - `basisLabel: string` (bijv. `"Budget"`)
    - `basisOmschrijving?: string` (korte 1-regelige smaak-omschrijving)
    - `opties: RecipeVariant[]` — elke optie heeft `id` (slug voor `?variant=...`), `label`, optionele `omschrijving`, `effort`, `bereidingstijd`, `extraKostenSchatting`, `boodschappen`, `keukengerei`, `miseEnPlace` en `bereidingswijze`.
- [x] **Uitbreiding `scripts/validate-recipes.mjs`:**
  - Valideert elke variant in `varianten.opties` op exact dezelfde strenge regels: unieke kebab-case `id`, geldige `effort`, 7 vaste supermarktafdelingen, schaalbaarheid, **nul harde hoeveelheden in `miseEnPlace` / `bereidingswijze`**, en A4-richtlijn waarschuwingen.
- [x] **Vastleggen in `AGENTS.md`:** Documenteer de `varianten`-standaard in Deel 1 (Modus 2) en Deel 2 zodat toekomstige recepten met keuzes automatisch dit format volgen.

### B. Versie-toggle op `RecipeDetailPage` & 1-pagina A4-printkaart
- [x] **Logische plek: direct onder de receptheader (vóór schaler, `Gerecht samenstellen` en `Boodschappen`):**
  - Herkenbare kaart **`Kies jouw uitvoering`** (of `varianten.label`) met grote `>= 44 px` keuze-chips voor alle versies (`Budget`, `Classic American`, `Smoky BBQ & Cheddar`, `Deluxe + Coleslaw`).
  - Elke chip toont zijn **korte naam** (gekozen in review), met de korte smaak-omschrijving + live prijs/tijd/effort direct zichtbaar in de header.
  - Gekozen variant wordt opgeslagen in de URL (`?variant=classic`), zodat je links kunt delen en de terug-knop netjes werkt.
- [x] **Volledige integratie op de detailpagina:**
  - Schalen (`1–12 personen`), `Boodschappen` (incl. `Kopieer lijst`, `Verberg voorraad` en `Voorraad aanpassen` met `Dit recept`-filter), `Keukengerei`, `Mise-en-place`, `Bereidingswijze`, en **Live A4-voorbeeld / `@media print`** gebruiken allemaal de actief gekozen versie.
  - Afgevinkte stappen/mise-en-place worden per variant gescoped (`sloppy-joes@smoky-bbq::1`) zodat vinkjes tussen versies niet botsen.
  - Werkt ook foutloos samen met `+ Ander recept` (`?variant=...&erbij=...`).

### C. Tijd- & kostenrange op `HomePage`
- [x] **Automatische range-berekening (`src/utils/variants.ts`):**
  - **Kostenrange (live met jouw voorraadkast!):** bijv. `~€ 8,85 – € 17,25 extra` (of `€ 0,00 – € 8,50` zodra je alle spullen voor de goedkoopste versie al in huis hebt!).
  - **Tijdrange:** automatisch uit min–max minuten van alle varianten → bijv. `ca. 20–35 min`.
  - **Effort-indicatie:** toont bijv. `Laag – Gemiddeld` wanneer varianten verschillende effort-levels hebben.
  - **Visuele aanduiding op de kaart:** subtiele badge/hint **`4 versies · start op Budget`** (of **`match in ...`** bij zoeken op een specifiek variant-ingrediënt) zodat je direct ziet dat dit recept meerdere uitvoeringen heeft.

### D. Nieuw recept: `data/recepten/sloppy-joes.json` (+ `index.json`)
- [x] **Hoofdcategorie:** `Vlees, Burgers & Streetfood` (`basisPersonen: 4`)
- [x] **Standaardversie (`Budget` — `Laag`, `ca. 20 minuten`, `~€ 8,85 extra`):**
  - Half-om-half gehakt, zachte witte hamburgerbroodjes, paprika, augurken + volle smaak uit voorraadkast (ui, knoflook, tomatenpuree, runderbouillon, sojasaus, mosterd, azijn, honing, paprikapoeder, chilivlokken, roomboter om broodjes te toasten).
- [x] **Variant 2 (`classic` — `Classic American`, `Laag`, `ca. 25 minuten`, `~€ 13,75 extra`):**
  - Rundergehakt, brioche hamburgerbroodjes, paprika, passata, Worcestershiresaus, augurken + voorraadkast.
- [x] **Variant 3 (`smoky-bbq` — `Smoky BBQ & Cheddar`, `Gemiddeld`, `ca. 35 minuten`, `~€ 17,25 extra`):**
  - Rundergehakt, gerookte spekreepjes, brioche broodjes, paprika, passata, gerookt paprikapoeder, plakjes cheddar + voorraadkast.
- [x] **Variant 4 (`deluxe-coleslaw` — `Deluxe + Coleslaw`, `Gemiddeld`, `ca. 35 minuten`, `~€ 15,50 extra`):**
  - Rundergehakt, brioche- of kaiserbroodjes, paprika, passata, zakje gesneden spitskool/wortel, mayonaise, augurken + voorraadkast.
- [x] **Alle 4 varianten** voldoen aan de strikte A4-invariant (past op **1 enkele A4-pagina** onder `@media print`, nul harde hoeveelheden in bereidingstekst, metrische eenheden, normale AH/Jumbo/Lidl ingrediënten) én we voegen eventuele nieuwe ingrediënten (`worcestershiresaus`, `augurken`, `cheddar`, `spitskool`, `brioche hamburgerbroodjes`) netjes toe aan de voorraadcatalogus in `src/utils/pantry.ts`!

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Andere plekken in de codebase die hetzelfde patroon delen en consistent mee moeten bewegen:*
- [x] **`HomePage.tsx` (Zoeken, Effort-filter & `Minste te halen`-sortering):**
  - Zoekbalk doorzoekt ook variant-labels en ingrediënten van alle varianten (zoeken op `"cheddar"`, `"worcestershire"` of `"coleslaw"` vindt direct *Sloppy Joes*!).
  - Effort-filter (`Laag` / `Gemiddeld` / `Hoog`) matcht een recept zodra *minstens één* variant dat effort-level heeft.
  - Sortering `Minste te halen` rekent met de best-passende (minste te halen / goedkoopste) variant van een recept, zodat *Sloppy Joes* eerlijk scoort op zijn toegankelijkste versie.
- [x] **Dark mode (`[data-theme="dark"]`) & 320–390px mobiel:** Alle nieuwe versie-chips, kosten-sublabels en range-badges gebruiken semantische CSS-tokens uit `tokens.css` met WCAG 2.1 AA contrast in zowel light als warme dark mode en nul horizontale overflow op `320px` en `390px`.
- [x] **`AddOnPickerDrawer.tsx`:** Werkt veilig met variant-recepten (toont de basis- of range-kosten zonder layoutbreuk).
- [x] **Playwright A4-printcheck (`e2e/ux-layout.spec.ts`):** Test automatisch niet alleen elk basisrecept, maar ook **alle varianten** (`/recept/sloppy-joes?variant=...`) op exact 1 enkele A4-pagina (`<= 1040 px`)!

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [ ] **Live kosten- en tijdsverschil op elke versie-chip:** Bewust niet op de chips zelf geplaatst op verzoek van de gebruiker (korte namen op chips; live prijs/tijd direct erboven in de header).
- [x] **Slimme zoek-deep-link op `HomePage`:** Als je op de homepage zoekt op `"cheddar"` en op *Sloppy Joes* klikt, toont de kaart direct `match in Smoky BBQ & Cheddar` en opent de klik direct `/recept/sloppy-joes?variant=smoky-bbq`.
- [x] **Nieuwe Sloppy-Joe-ingrediënten direct in `BASE_PANTRY_CATALOG` (`src/utils/pantry.ts`):** `augurken`, `spitskool / coleslaw-mix`, `cheddarplakken` en `brioche hamburgerbroodjes` toegevoegd (naast bestaande `worcestershiresaus`) + automatische catalogus-scan over variant-ingrediënten.

### Logische vervolgstappen (V2 / Later)
- [ ] **Bestaande recepten optioneel verrijken met varianten** (bijv. *Hollandse Pannenkoeken*: Naturel vs. Spek & Rumrozijnen, of *Detroit Style Pizza*: Margherita vs. Pepperoni).
- [ ] **Snelle Coleslaw ook als los bijgerecht (`snelle-coleslaw.json`)** koppelen aan *Kimchi Crunch Smashburgers* en *GFC* (naast de ingebouwde Deluxe-variant van Sloppy Joes).
- [ ] **Laatst gekozen variant onthouden in `localStorage`** (naast de URL-parameter `?variant=...`).

### Bewust Buiten Scope (V1)
- **Automatisch ingrediënt-diffs ("vervang X door Y") in JSON:** Lijkt korter maar breekt snel bij bereidingsstappen, mise-en-place en A4-layout. Volledige, zelfstandige variant-objecten zijn betrouwbaarder, leesbaarder en 100% automatisch valideerbaar.
- **Twee varianten van hetzelfde recept tegelijk combineren:** Een variant is altijd een *1-uit-N* keuze; voor combinaties van losse gerechten blijft `Gerecht samenstellen` (`?erbij=...`) bestaan.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)

- **Routes / Navigatie:** Geen nieuwe route — werkt via de bestaande detailroute `/recept/:id` met optionele query-parameter `?variant=<variant-id>` (volledig combineerbaar met `?erbij=...`).
- **Mobiel (`320px` & `390×844`):**
  - Versie-chips wrappen netjes in een 2-koloms of flex-wrap grid (geen horizontale overflow, touch-targets `>= 44×44 px`).
  - Kostenrange op `HomePage` (`~€ 8,85 – € 17,25`) en tijdrange (`ca. 20–35 min`) breken netjes af zonder de kaart uit elkaar te drukken.
- **Desktop (`1440×900` & `1280×768`):**
  - Alle 4 versie-chips staan overzichtelijk op 1 rij met subtiele prijs-indicatie en een heldere 1-regelige smaak-omschrijving eronder.
  - Volledige toetsenbordbediening (`Tab`, `Enter`/`Space`, `aria-pressed`) zonder focusverlies bij wisselen.
- **Lege-, fout- & fallback-staten:**
  - Ongeldige `?variant=onbekend` in een gedeelde URL valt veilig terug op de standaardversie (*Budget*) met een rustige melding in de statusbanner (exact zoals bij ongeldige `?erbij=...`).

---

## 6. Data-, API- & Architectuurimpact

- **Nieuwe helpermodule `src/utils/variants.ts`:**
  - `getRecipeVariants(recipe): ResolvedRecipeVariant[]` — geeft voor elk recept altijd `[basis, ...opties]` als uniforme `Recipe`-objecten (bij gewone recepten zonder `varianten` gewoon een lijst van lengte 1!).
  - `resolveRecipeVariant(recipe, variantId)` — levert het actieve `Recipe`-object + `activeVariantId`, `activeVariantLabel`, `activeVariantDescription` en `isInvalidVariant`.
  - `getRecipeOverviewMetrics(recipe, catalog, activePantryIds)` — berekent in één klap voor `HomePage`:
    - `variantCount`, `minCost`, `maxCost`, `minMinutes`, `maxMinutes`, `effortRange`, `minToBuyCount`, `maxToBuyCount`, `bestSummary` (voor `Minste te halen` sortering).
- **Koppeling met `compose.ts` & `storage.ts`:**
  - `composeMeal(activeRecipe, selectedAddons, personen, hidePantry, pantryLookup)` werkt vrijwel ongewijzigd omdat `resolveRecipeVariant(...)` gewoon een geldig `Recipe`-object teruggeeft (met gescopete variant-sleutels voor mise/stappen zodat vinkjes niet botsen!).
- **Achterwaartse compatibiliteit:**
  - Bestaande 39 JSON-bestanden, `index.json`, `localStorage`-statussen en GitHub Gist sync blijven 100% onaangeroerd.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)

1. **Functioneel:**
   - *Sloppy Joes* staat in het receptenoverzicht met `4 versies`, tijdrange (`ca. 20–35 min`) en kostenrange (`~€ 8,85 – € 17,25 extra`), en past zijn kostenrange live aan wanneer voorraadproducten worden gewijzigd.
   - Openen van `/recept/sloppy-joes` start op *Budget* (`~€ 8,85`, `ca. 20 minuten`); klikken op *Classic American*, *Smoky BBQ & Cheddar* of *Deluxe met Coleslaw* werkt direct URL (`?variant=...`), titel, kosten, tijd, effort, boodschappen, mise-en-place, stappen, `Kopieer lijst`, `Voorraad aanpassen` (`Dit recept`) en het live A4-voorbeeld bij.
   - Zoeken op `"cheddar"` of `"coleslaw"` op de homepage vindt *Sloppy Joes*; filteren op `Laag` óf `Gemiddeld` vindt *Sloppy Joes*.
   - `npm run validate:recipes` valideert alle 40 recepten inclusief alle 4 varianten van *Sloppy Joes* zonder fouten.
2. **Mobiele & Desktop UX + Accessibility (Light & Dark mode):**
   - Nul horizontale overflow op `320px`, `390×844`, `1280×768` en `1440×900`.
   - Nul `axe-core` critical/serious WCAG 2.1 AA overtredingen (light én dark mode, op homepage en alle variant-staten).
   - Alle versie-chips en knoppen `>= 44×44 px` touch-target.
   - Alle 4 varianten van *Sloppy Joes* passen elk op **1 enkele A4-pagina** onder `@media print` (`<= 1040 px`).
3. **Tests:**
   - Vitest unit tests (`src/utils/variants.test.ts`) voor range-berekening, live voorraad-impact op kostenranges, ongeldige variant-fallback en variant-merging met `composeMeal`.
   - Playwright E2E-uitbreiding + verse screenshots (mobile, desktop, dark mode & A4-print) + strenge `ui-ux-reviewer` eindkeuring (`GO`).

---

## 8. Open Beslispunten voor Samen Beoordelen

1. **Weergave op de versie-chips (op de receptpagina):**
   - **Optie A *(Aanbevolen)*:** Elke chip toont **naam + live prijs** (bijv. `Budget · ~€ 8,85`, `Classic American · ~€ 13,75`, `Smoky BBQ & Cheddar · ~€ 17,25`, `Deluxe + Coleslaw · ~€ 15,50`) met de korte smaak-omschrijving direct onder de chips.
   - **Optie B:** Alleen de korte naam op de chips (`Budget`, `Classic American`, `Smoky BBQ`, `Deluxe`), en prijs/tijd pas zien in de header zodra je klikt.
2. **Kostenrange op `HomePage` met jouw persoonlijke voorraadkast:**
   - **Optie A *(Aanbevolen)*:** De range beweegt **live mee** met jouw voorraadkast (bijv. standaard `~€ 8,85 – € 17,25 extra`, en als je gehakt op voorraad zet zakt hij direct mee naar bijv. `~€ 4,00 – € 11,75 extra`).
   - **Optie B:** Altijd de vaste basisrange tonen (`~€ 8,85 – € 17,25 extra`) en pas op de receptpagina live herberekenen.
3. **Quick Wins uit sectie 4:**
   - Zal ik naast de kernscope ook direct de **slimme zoek-match op varianten** (zoeken op `"cheddar"`/`"coleslaw"` vindt *Sloppy Joes* en toont evt. een subtiele match-hint), de **live prijzen op de chips** en de **nieuwe ingrediënten in de voorraadcatalogus** (`worcestershiresaus`, `augurken`, `cheddar`, `spitskool`, `brioche broodjes`) meenemen?
   - Wil je de *Snelle Coleslaw* nu alvast puur in de *Deluxe*-variant van Sloppy Joes houden (V1, aanbevolen om het scherp te houden), of meteen óók als los bijgerecht opslaan?
