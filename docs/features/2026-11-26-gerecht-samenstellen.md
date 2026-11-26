# Feature Brief: Gerecht samenstellen (Recepten linken & combineren)

- **Datum:** 2026-11-26
- **Status:** Opgeleverd (V1) — alle tests & pre-push QA geverifieerd
- **Impactniveau:** Groot / Workflow-uitbreiding (Receptdetail, Boodschappen, A4-printkaart & Overzicht)
- **Release- / migratie-impact:** Alleen frontend + optionele recept-JSON metadata (100% backwards compatible, geen backend/DB)

---

## 1. Samenvatting & Doel

- **Kernvraag van gebruiker:** Losse, herbruikbare recepten (zoals *Hutspot*, *Oma's gehaktballen* en *Rookworst*) slim aan elkaar kunnen linken via een directe keuze op het receptscherm (*"Welk vlees / wat doe je erbij?"*). Zodra je een combinatie kiest, gaat alles direct mee in de weergave, boodschappenlijst, schaling, kostenschatting, kopieer-functie én op het live A4-printvoorbeeld en de A4-printkaart.
- **Gebruikersprobleem:** Nu staat elk recept volledig op zichzelf. Zonder combineer-workflow moet je óf recepten dupliceren (*"Hutspot met gehaktballen"*, *"Hutspot met rookworst"* — lastig te onderhouden en niet herbruikbaar bij bijv. boerenkool), óf in de supermarkt en keuken schakelen tussen twee tabbladen, zelf dubbele boodschappen (uien, boter, melk, peper & zout) optellen, twee WhatsApp-lijstjes kopiëren en twee losse A4'tjes afdrukken.
- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`390×844`, in de supermarkt & keuken, één hand):* Je opent *Hutspot*, tikt met je duim op **Oma's gehaktballen** (en morgen op **Rookworst**), zet de teller op 2 of 4 personen, tikt op **Kopieer lijst** of vinkt per supermarktafdeling af, en kookt daarna met **Scherm aan** beide onderdelen achter elkaar af op één pagina.
  - *Desktop (`1440×900` & `1280×768`, maaltijd plannen & printen):* Je stelt thuis het gerecht samen (*Hutspot + Oma's gehaktballen*, of later *Smash Burger + Burgersaus + Ovenfriet*), controleert direct het **A4-voorbeeld** en print met één klik **exact 1 A4-kookkaart** voor op het aanrecht.

---

## 2. Gebruikersverhalen & Kernflows

1. **Basisgerecht + wisselend vlees/bijgerecht:** Als gebruiker wil ik op *Hutspot* met één tik kiezen wat ik erbij eet (*Oma's gehaktballen* vandaag, *Rookworst* morgen, of los zonder extra), zodat elk recept maar één keer in mijn boek staat en ik razendsnel kan variëren.
2. **Eén samengevoegde boodschappenlijst & schaling:** Als ik een samengesteld gerecht schaal naar 2 of 6 personen, wil ik dat zowel de hutspot als de gehaktballen automatisch meeschalen vanuit ieders eigen `basisPersonen`, en dat dubbele ingrediënten per supermarktafdeling netjes samengevoegd worden (ook bij `Kopieer lijst` en `Verberg voorraad`).
3. **Direct mee op 1 A4-printkaart:** Als ik op **Voorbeeld** of **Print A4** klik terwijl ik *Hutspot + Gehaktballen* heb gekozen, wil ik direct één nette, inktvriendelijke A4-kookkaart zien met de geschaalde samengevoegde boodschappen én de bereiding van beide onderdelen op één enkele A4-pagina.
4. **Vrij combineren buiten vooraf ingestelde suggesties:** Als ik een keer iets onverwachts wil combineren (bijv. *Sticky Korean Beef Noodles* + een bijgerecht/salade, of *Stoofpot* + *Aardappelpuree*), wil ik via **+ Ander recept** elk recept uit het boek kunnen koppelen.
5. **Terugkomen & delen:** Als ik een samengestelde maaltijd herlaad of de link doorstuur naar mijn partner (`/recept/hutspot?erbij=omas-gehaktballen`), wil ik dat exact dezelfde combinatie direct opent zonder opnieuw te hoeven kiezen.

---

## 3. Must-Have Scope (V1)

- [ ] **Optionele receptkoppelingen in data (`src/types/recipe.ts`, `data/recepten/*.json`):** Ondersteuning voor optionele koppel-metadata op een recept (`aanbevolenErbij` met een natuurlijk vraaglabel zoals *"Wat doe je bij de hutspot?"* en een lijst `receptIds`), zonder bestaande recepten of de 7 vaste categorieën/supermarktafdelingen te breken.
- [ ] **Combinatie-kiezer op `RecipeDetailPage`:** Een heldere, compacte sectie direct bij de schaler met 1-tik keuzechips voor aanbevolen koppelingen (plus *"Alleen [hoofdgerecht]"* / deselecteren) én een knop **+ Ander recept** die een doorzoekbare kiezer opent (met hergebruik van het bestaande `useDialogFocusTrap` + drawer/modal patroon).
- [ ] **Pure samenvoegmotor (`src/utils/compose.ts`):** Eén gedeelde bron van waarheid voor scherm, klembord en printkaart:
  - **Schalen:** Elk ingrediënt wordt geschaald vanuit het `basisPersonen` van zijn eigen bronrecept naar de gedeelde `gekozenPersonen`.
  - **Boodschappen samenvoegen:** Gegroepeerd in de 7 vaste supermarktafdelingen (`SUPERMARKET_SECTIONS`). Identieke schaalbare items met gelijke eenheid worden **vóór afronding** opgeteld (`½ ui + ½ ui = 1 ui`) en daarna kook-logisch afgerond. Niet-schaalbare duplicaten (bijv. *Peper en zout naar smaak*) worden gededupliceerd. Bij verschillende eenheden of snijnotities blijven regels veilig en herkenbaar gescheiden met bronlabel.
  - **Keukengerei, Mise-en-place & Bereidingswijze:** Keukengerei wordt gededupliceerd; mise-en-place en bereidingswijze worden duidelijk per component gegroepeerd onder een eigen kopje (zodat stappen nooit onbedoeld door elkaar lopen).
  - **Metadata & kosten:** Samengestelde paginatitel (`document.title` + `<h1>`), opgetelde `extraKostenSchatting` (met heldere herkomst) en realistische weergave van effort (hoogste effort) en bereidingstijd (niet blind optellen, want componenten bereid je deels parallel).
- [ ] **Volledige integratie met bestaande receptacties:** `Verberg voorraad`, `Kopieer lijst` (samengevoegde WhatsApp-lijst), `Reset lijst`, `Reset alle vinkjes` en voortgangstellers werken naadloos op de volledige combinatie.
- [ ] **Live A4-printvoorbeeld & 1-pagina A4-printkaart (`PrintCard.tsx`, `PrintPreviewModal.tsx`, `src/styles/print.css`):** Samengestelde gerechten verschijnen direct in de live preview en onder `@media print`, met een adaptieve compacte printmodus (`print-card--composed`) zodat hoofdrecept + bijgerecht op **exact 1 A4-pagina (`<= 1040px`)** passen.
- [ ] **URL-state & botsingsvrije `localStorage` (`src/utils/storage.ts`):** Gekozen koppeling(en) worden gesynchroniseerd met de URL (`?erbij=omas-gehaktballen`) en check-keys voor mise-en-place en bereidingsstappen worden per recept-ID genamespaced (zodat Stap 1 van Hutspot en Stap 1 van Gehaktballen nooit botsen), met 100% backwards compatibility voor bestaande `localStorage`-status.
- [ ] **Schema- & referentievalidatie (`scripts/validate-recipes.mjs`):** Controleert dat elke `receptId` in `aanbevolenErbij` bestaat, verbiedt zelf-verwijzingen en duplicaten, en blijft slagen in CI (`.github/workflows/deploy-pages.yml`).

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Andere schermen, componenten en scripts in `v0lky1-receptenboek` die hetzelfde patroon delen of direct geraakt worden:*

- [ ] **`RecipeDetailPage.tsx` — Omgekeerde koppelingen ("Past goed bij..."):** Wanneer je *Oma's gehaktballen* of *Rookworst* los opent vanaf het overzicht, wil je ook daar kunnen zien waar het bij hoort (*"Lekker bij: Hutspot"*). Door omgekeerde koppelingen automatisch af te leiden in `src/data/recipes.ts`, werkt de workflow twee kanten op zonder dubbele JSON-administratie.
- [ ] **`HomePage.tsx` — Herkenbaarheid & zoeken op combinaties:** Als er losse bijgerechten/vleescomponenten bijkomen (Gehaktballen, Rookworst, Burgersaus, Aardappelpuree), wordt het overzicht waardevoller met een subtiele kaart-indicator (bijv. *"Te combineren"* / *"Erbij"*) én door `matchesSearch` ook gekoppelde recepttitels mee te laten vinden (zoeken op *"hutspot gehaktbal"* levert direct *Hutspot* op).
- [ ] **`HomePage.tsx` — Lichte filter voor Maaltijden vs. Erbij & Basis:** Naast de 7 vaste categorieën (die ongewijzigd blijven!) voorkomt een optionele filterkeuze (of duidelijke rol-tag) dat losse sauzen en bijgerechten tussen de hoofdmaaltijden verdrinken naarmate het receptenboek groeit.
- [ ] **`PrintPreviewModal.tsx` & `PantryDrawer.tsx` — Gedeeld dialog-patroon:** De nieuwe **+ Ander recept**-kiezer hergebruikt exact dezelfde `useDialogFocusTrap` hook, backdrop-afhandeling, `Escape`-sluiting en `returnFocusRef` als `PantryDrawer` en `PrintPreviewModal`.
- [ ] **`buildClipboardShoppingList` (`src/utils/scaling.ts`) — Consistente WhatsApp-export:** Gebruikt de nieuwe samengevoegde boodschappenlijst met duidelijke samengestelde kop (`Boodschappen — Hutspot + Oma's gehaktballen (4 personen)`) en sluit standaard voorraad + afgevinkte items consistent uit.
- [ ] **`e2e/ux-layout.spec.ts` & `e2e/visual-audit.spec.ts` — Geautomatiseerde A4-printcheck op combinaties:** De bestaande `@media print` hoogtetest (`<= 1040px`) uitbreiden zodat ook een samengesteld recept continu bewaakt wordt op de 1-pagina A4-invariant.

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [ ] **Automatische omgekeerde koppeling ("Lekker bij..."):** Koppelingen leg je maar op één plek vast (bijv. bij *Hutspot* → *Gehaktballen*, *Rookworst*). Open je *Oma's gehaktballen* los, dan toont de pagina automatisch *"Lekker bij: Hutspot"* waarmee je met 1 tik de gecombineerde kaart `/recept/hutspot?erbij=omas-gehaktballen` opent.
- [ ] **Slimme snijwijze- & bronherkomst bij dubbele ingrediënten:** Als twee recepten hetzelfde ingrediënt gebruiken maar met verschillende bereidingsnotitie (bijv. *uien — in halve ringen* voor Hutspot en *ui — fijn gesnipperd* voor Gehaktballen), laat de boodschappenlijst duidelijk de herkomst/snijwijze zien (bijv. subtiel label `Hutspot` / `Gehaktballen`) zodat je tijdens de mise-en-place nooit alles verkeerd snijdt.
- [ ] **"Voorraad verbergen op printkaart"-toggle in `PrintPreviewModal`:** Eén compacte schakelaar in de header van het A4-voorbeeld waarmee `· voorraad`-items (zoals olie, boter, peper/zout, melk) van de printkaart verdwijnen. Bespaart direct kostbare hoogte bij uitgebreide samengestelde recepten én maakt de printkaart rustiger.
- [ ] **Directe link "Open los recept" bij elk toegevoegd component:** Bij de subkop van het bijgerecht (in Mise-en-place / Bereidingswijze) een subtiele link naar `/recept/omas-gehaktballen` voor als je dat onderdeel even los wilt bekijken of apart wilt printen.

### Logische vervolgstappen (V2 / Later)
- [ ] **Apart aantal personen per component ("Gemengd gezelschap"):** Bijv. 4 personen *Hutspot*, maar 2 personen *Gehaktballen* + 2 personen *Rookworst* (of 2x vlees + 2x vega aan dezelfde tafel).
- [ ] **Parallel kook-tijdlijn / timing-hint:** Optionele startvolgorde-tip per combinatie (bijv. *"Start 15 min eerder met de gehaktballen; zet daarna de hutspot op"*), zodat beide componenten tegelijk warm op tafel staan.
- [ ] **Weekmenu- / meerdere-dagen boodschappenmand:** Meerdere maaltijden (bijv. vandaag *Hutspot + Gehaktballen* én morgen *Hutspot + Rookworst*) bundelen tot één weekboodschappenlijst.
- [ ] **Favoriete eigen combinaties bewaren:** Persoonlijke presets in `localStorage` zoals *"Winteravond (Hutspot + Gehaktballen, 4 pers.)"* direct vanaf de startpagina openen.

### Bewust Buiten Scope (V1)
- **Verschillende porties per component** (bijv. 2x bal + 2x worst bij 4x hutspot) — houdt de schaler, boodschappenlogica en A4-printkaart simpel en voorspelbaar in V1 (geparkeerd voor V2).
- **Automatisch door elkaar vlechten van bereidingsstappen** — elke component behoudt zijn eigen korte, scanbare stappen onder een eigen kopje; dit voorkomt verwarring tijdens het koken.
- **Aanpassen van de 7 vaste receptcategorieën of 7 supermarktafdelingen** uit `AGENTS.md` — die blijven ongewijzigd.
- **Backend, gebruikersaccounts of cloud-sync** — blijft 100% statische PWA op GitHub Pages.

---

## 5. UX- & Schermimpact (Mobiel, Desktop & A4-Printkaart)

- **Routes / Navigatie:**
  - Geen nieuwe hoofdroute nodig: `/recept/:id` ondersteunt optioneel `?erbij=<slug>` (en voorbereid op komma-gescheiden slugs `?erbij=slug1,slug2`).
  - Terugnavigatie naar `HomePage` (`fromSearch`) blijft ongewijzigd werken.
- **Mobiel (`390×844`):**
  - Direct onder de `scaler-card` (compacte kaart in lijn met `--bg-subtle` / `--bg-surface`) staat het blok **"Wat doe je erbij?"** met wrappende of horizontaal scrollbare keuzechips (`min-height: 44px`, `min-width: 44px`, zonder document-overflow).
  - De actieve keuze is direct herkenbaar (`aria-pressed="true"` in `--accent`, zelfde stijl als `.filter-chip[aria-pressed='true']`), met een heldere knop **+ Ander recept** voor vrije keuze.
  - **+ Ander recept** opent een mobielvriendelijke drawer (`.drawer-panel`) met zoekveld bovenaan, filter op categorie/rol en grote tikbare receptrijen (`>= 44px`), zonder horizontale overflow of verspringende layout bij het virtuele toetsenbord.
  - In de receptheader op mobiel blijft de actiebalk (`Print A4`, `Voorbeeld`, `Scherm aan`) schoon zonder extra knoppen erbij te proppen.
- **Desktop (`1440×900` & `1280×768`):**
  - De combinatie-balk zit strak naast of direct onder de `scaler-card` over de volle containerbreedte (`--container-max: 1120px`), zodat je boven de vouw in één oogopslag **titel + acties + schaler + "Wat doe je erbij?"** ziet.
  - In de 2-koloms `.recipe-columns` layout (`38% / 1fr`) toont de linker sidebar de **éne samengevoegde boodschappenlijst + gededupliceerd keukengerei**, en de rechter hoofdkolom **Mise-en-place** en **Bereidingswijze**, elk overzichtelijk opgedeeld per component (bijv. subtiele scheidingslijn + componentbadge *Hutspot* / *Oma's gehaktballen*).
  - Volledige toetsenbordbediening: Tab-navigatie langs chips, `useDialogFocusTrap` + `Escape` + focusherstel in de `+ Ander recept`-kiezer.
- **A4-printkaart (`PrintCard` & `@media print`):**
  - **Hoogte-budget bewaken:** Een enkel recept is nu ~750–850px hoog (max budget `1040px` op A4 portrait met `10mm` marge). Bij een samengesteld gerecht activeert `PrintCard` automatisch `.print-card--composed`:
    - Iets compactere typografie (`8.5pt–9pt`, `line-height: 1.32`) met behoud van hoge zwart-op-wit leesbaarheid;
    - `Keukengerei` als compacte inline kommalijst i.p.v. verticale opsomming;
    - Component-subkopjes compact inline boven de mise-en-place en bereidingsstappen;
    - `break-inside: avoid` op losse stappen en afdelingsgroepen.
  - **Overloop-beveiliging in `PrintPreviewModal`:** Meet de gerenderde hoogte van `.print-card` en toont een subtiele statusindicator (*"Past op 1 A4-pagina"* vs. een vriendelijke waarschuwing als iemand 2+ uitgebreide recepten tegelijk kiest, met tip om voorraad op de printkaart te verbergen of 1 bijgerecht te kiezen).
- **Lege-, laad- & foutstaten (en ongeldige URL's):**
  - Ongeldige of verwijderde slug in `?erbij=bestaat-niet`: veilig negeren zonder crash, met een korte niet-blokkerende melding in de bestaande `.status-banner` (*"Gekoppeld recept niet gevonden; alleen het hoofdrecept wordt getoond."*).
  - Recept zonder `aanbevolenErbij` (zoals *Sticky Korean Beef Noodles*): geen lege suggestie-doos; alleen een rustige, compacte knop *"Iets erbij combineren?"* zodat op zichzelf staande eenpansgerechten visueel licht blijven.
  - Geen overeenkomsten in de `+ Ander recept`-zoekmodal: heldere lege staat met knop *"Zoekterm wissen"*.

---

## 6. Data-, API- & Architectuurimpact

- **Domeinmodellen (`src/types/recipe.ts`):**
  - Nieuwe **optionele** velden op `Recipe` (en optioneel `rol` op `RecipeIndexEntry` voor filteren op `HomePage`):
    ```ts
    export type RecipeRole = 'hoofdgerecht' | 'bijgerecht' | 'basis';

    export interface RecipePairingConfig {
      label?: string;        // bijv. "Wat doe je bij de hutspot?"
      receptIds: string[];   // bijv. ["omas-gehaktballen", "rookworst"]
    }

    // Op Recipe (beide strikt optioneel):
    rol?: RecipeRole;
    aanbevolenErbij?: RecipePairingConfig;
    ```
  - Nieuwe pure viewmodel- en samenvoegmodule (`src/utils/compose.ts`):
    - `composeMeal(primary: Recipe, addons: Recipe[], personen: number, options)` → levert op: samengestelde titel, gecombineerde metadata (kosten + breakdown, hoogste effort, tijden per component), samengevoegde `MergedGroceryGroup[]` in `SUPERMARKET_SECTIONS`-volgorde, gededupliceerd keukengerei, en per-component secties voor mise-en-place & bereidingswijze.
    - `makeScopedKey(recipeId, localKey)` voor botsingsvrije check-keys.
- **Lokale opslag (`src/utils/storage.ts`):**
  - `RecipeLocalState` uitbreiden met `checkedMiseEnPlace: string[]` en `checkedSteps: string[]` (bijv. `"hutspot::0"`, `"omas-gehaktballen::1"`) plus optioneel `lastAddonIds?: string[]`.
  - **Achterwaartse compatibiliteit:** Bestaande `localStorage`-records onder `receptenboek:v1:recipe:<id>` met numerieke `number[]` arrays worden bij `loadRecipeState` automatisch en zonder dataverlies omgezet naar `"<recipeId>::<num>"`.
- **Databestanden & validatie (`scripts/validate-recipes.mjs`):**
  - Bestaande recepten (`sticky-korean-beef-noodles.json`) blijven **100% geldig zonder aanpassing**.
  - `validate-recipes.mjs` controleert aanvullend:
    1. Bestaan alle ID's in `aanbevolenErbij.receptIds` daadwerkelijk in `data/recepten/`?
    2. Verwijst een recept niet naar zichzelf (`id !== targetId`) en staan er geen duplicaten in `receptIds`?
    3. Heeft `rol` (indien aanwezig) een geldige waarde (`hoofdgerecht`, `bijgerecht`, `basis`) en komt die overeen met `index.json`?
  - De bestaande harde regel (**geen vaste hoeveelheden in `miseEnPlace` of `bereidingswijze`**) blijft onverkort gelden voor elk nieuw recept (ook *Hutspot*, *Gehaktballen* en *Rookworst*).
- **Deployment & GitHub Pages (`.github/workflows/deploy-pages.yml`):**
  - Geen pipeline-wijzigingen nodig; `npm run validate:recipes`, `npm test` en `npm run build` valideren alles automatisch bij push naar `main`, en `dist/404.html` SPA-fallback behoudt `?erbij=...` queryparameters.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright + Vitest)

1. **Functioneel:**
   - Op een recept met `aanbevolenErbij` (zoals *Hutspot*) kan de gebruiker met 1 tik kiezen tussen los recept, *Oma's gehaktballen* en *Rookworst* (en via **+ Ander recept** ook vrij combineren).
   - Wijzigen van de combinatie werkt direct en synchroon door in: titel, kosten, boodschappen (samengevoegd in 7 supermarktafdelingen), `Verberg voorraad`, `Kopieer lijst`, keukengerei, mise-en-place, bereidingswijze, URL (`?erbij=...`), live **A4-voorbeeld** en `@media print`.
   - Schalen (bijv. 4 → 2 of 6 personen) rekent elk recept correct terug vanuit zijn eigen `basisPersonen` en telt identieke schaalbare ingrediënten vóór afronding op.
   - Afvinken van Stap 1 van het hoofdrecept heeft geen invloed op Stap 1 van het bijgerecht; na herladen blijven combinatie, personen en vinkjes behouden.
2. **Mobiele & Desktop UX + Accessibility + A4-invariant:**
   - Op `390×844`, `1280×768` en `1440×900`: nul horizontale overflow (`scrollWidth <= innerWidth + 1`), nul console/page errors, nul `axe-core` critical/serious WCAG 2.1 AA overtredingen (inclusief samengestelde weergave, `+ Ander recept`-kiezer en A4-voorbeeld).
   - Alle combinatiechips en modal-knoppen op mobiel voldoen aan touch-targets `>= 44×44 px`.
   - Focus-trap, `Escape` en focus-herstel werken aantoonbaar in de `+ Ander recept`-kiezer.
   - **A4-printkaart invariant:** Zowel een enkel recept als een samengesteld recept (*Hutspot + Oma's gehaktballen* én *Hutspot + Rookworst*) past onder `@media print` (`794×1123`) op **exact 1 A4-pagina (`<= 1040px`)** zonder navigatiechroom.
3. **Tests:**
   - **Validatie:** `npm run validate:recipes` slaagt én vangt kapotte `receptIds` / zelf-verwijzingen af.
   - **Unit tests (Vitest):** Nieuwe tests voor `composeMeal` (optellen vóór afronding, ongelijke `basisPersonen`, ongelijke eenheden/snijnotities, `inVoorraad`-merge, deduplicatie keukengerei, samengestelde WhatsApp-lijst) + backwards-compatibiliteitstest voor `storage.ts`.
   - **Playwright E2E & Visuele QA:** Uitbreiding op `e2e/ux-layout.spec.ts`, `e2e/interactive-ui-walkthrough.spec.ts` en `e2e/visual-audit.spec.ts` inclusief verse screenshots in `e2e/screenshots/mobile/` en `e2e/screenshots/desktop/` (incl. samengestelde detailpagina, `+ Ander recept`-modal, samengesteld A4-voorbeeld en `@media print` A4-kaart).

---

## 8. Open Beslispunten voor Samen Beoordelen

1. **Hoe nemen we simpele bijgerechten zoals "Rookworst" op in het receptenboek?**
   - **Optie A *(Aanbevolen)*:** Als volwaardig maar **compact component-recept** (`rookworst.json` met bijv. rookworst + optioneel jus/mosterd en 1–2 korte bereidingsstappen: wellen in heet water zonder te koken). Voordeel: één uniform model, schaalt en rekent kosten automatisch mee, en direct herbruikbaar bij boerenkool, zuurkool of snert.
   - **Optie B:** Als lichtgewicht "snelle toevoeging" zonder eigen receptbestand (alleen extra boodschappenregel).
2. **Selectiegedrag bij "Wat doe je erbij?": wisselen of stapelen?**
   - **Optie A *(Aanbevolen)*:** Aanbevolen keuzes binnen de vraag (bijv. *Gehaktballen* vs. *Rookworst*) **wisselen met 1 tik** (zodat je morgen met 1 tik van Gehaktballen naar Rookworst schakelt), terwijl je via **+ Ander recept** optioneel tot **max. 2 bijgerechten** tegelijk kunt stapelen (handig voor bijv. *Burger + Burgersaus + Ovenfriet*).
   - **Optie B:** Alle keuzechips werken altijd als **multi-select** (los aan- en uitzetten).
   - **Optie C:** Strikt **max. 1 bijgerecht** tegelijk in V1 (hoogste rust en garantie op 1 A4).
3. **Hoe tonen we losse bijgerechten/vleescomponenten op de `HomePage`?**
   - **Optie A *(Aanbevolen)*:** Gewoon zichtbaar tussen alle recepten (vindbaar via zoeken en de 7 vaste categorieën), mét een subtiele badge (*"Erbij"* / *"Lekker bij: Hutspot"*) en een lichte filterkeuze (*Alle* / *Hoofdgerechten* / *Erbij & Basis*) zodat het overzicht opgeruimd blijft naarmate je boek groeit.
   - **Optie B:** Geen extra filter of rol-badge op `HomePage`; alleen de bestaande 7 categorieën en zoekbalk gebruiken.
4. **Welke vinkjes uit Sectie 4 (Consistentie-scan & V1 Quick Wins) wil je direct in V1 meenemen?**
   - Mijn top 3 om aan te vinken: *(1) Automatische omgekeerde koppeling "Lekker bij...", (2) Snijwijze-herkomst bij dubbele ingrediënten met verschillende `note`, en (3) Toggle "Voorraad verbergen op printkaart" in `PrintPreviewModal`.*
