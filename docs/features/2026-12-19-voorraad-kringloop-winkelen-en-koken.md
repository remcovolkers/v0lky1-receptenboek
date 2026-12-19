# Feature Brief: Gesloten Voorraad-Kringloop (Winkelen → Voorraad → Koken)

- **Datum:** 2026-12-19
- **Status:** Opgeleverd (V1) — alle keuzes en V1 quick wins geïmplementeerd, geverifieerd (52/52 Vitest, 32/32 Playwright E2E, `ui-ux-reviewer` GO)
- **Impactniveau:** Groot — kernworkflow-uitbreiding over Boodschappen, Receptdetail, Voorraadkast & Gist-sync
- **Release- / migratie-impact:** Alleen frontend (geen breaking changes aan recept-JSON's, `localStorage`-schema of GitHub Gist `schemaVersion: 1`)

---

## 1. Samenvatting & Doel

- **Kernvraag van gebruiker:**
  1. **Winkelen → Voorraad aanvullen:** Wanneer ik items afvink op mijn boodschappenlijst en klaar ben met winkelen (`Klaar met winkelen` / `Toevoegen aan voorraad`), wil ik dat mijn gekochte boodschappen in één keer aan mijn voorraadkast worden toegevoegd.
  2. **Koken → Voorraad bijwerken (zonder hoeveelheden-administratie):** Nadat ik een recept heb gekookt, wil ik via een simpele knop (`Gekookt! Voorraad bijwerken`) een snelle checklist krijgen van alle gebruikte ingrediënten om aan te tikken wat inmiddels **op** is (en wat ik nog in huis heb).
- **Gebruikersprobleem:**
  Op dit moment zijn boodschappen afvinken, koken en voorraadbeheer losse eilandjes:
  - In [`ShoppingListPage.tsx`](file:///d:/dev/v0lky1-receptenboek/src/pages/ShoppingListPage.tsx#L705-L707) en [`RecipeDetailPage.tsx`](file:///d:/dev/v0lky1-receptenboek/src/pages/RecipeDetailPage.tsx#L993-L995) raakt een winkelvinkje de voorraadkast nooit aan. Daardoor moet je na thuiskomst uit de supermarkt handmatig de voorraad-drawer openen om gekochte spullen alsnog aan te zetten.
  - Na het koken blijven gebruikte producten (zoals die laatste 2 uien, het bakje room of de 500 g gehakt) op *"In huis"* staan tot je ze handmatig opzoekt en uitzet. Daardoor raken de live kostenschattingen (`€ 0,00 — Alles in huis`) en `Minste te halen`-sortering langzaam uit de pas met de echte keuken.
- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`390×844`, één hand — in de supermarkt & in de keuken):*
    - Bij de kassa / na het uitpakken van de tassen met één duim op `Klaar met winkelen` tikken om de voorraad direct bij te werken.
    - Na het koken (soms met licht vochtige handen of na het afruimen) zonder typen of rekenen in 3–5 seconden aantikken welke ingrediënten op zijn. Touch-targets `>= 44×44 px` (liefst `48px` rijen), nul toetsenbord nodig.
  - *Desktop (`1440×900` & `1280×768`, weekplanning & nakijken):*
    - Achter de laptop tijdens de weekplanning of na het koken vanaf de A4-printkaart snel een recept als `Gekookt` afronden (vanaf het recept óf direct vanuit `Gekozen gerechten` op `/boodschappen`), met volledige toetsenbordbediening (`Tab`, `Space`/`Enter`, `Escape`).

---

## 2. Gebruikersverhalen & Kernflows

### De complete weekkringloop
```
Week kiezen (Home / Recept) ──▶ Boodschappen (/boodschappen)
         ▲                               │
         │                        [Afvinken in winkel]
         │                               │
         │                               ▼
   [Gekookt! Wat is op?]      [Klaar met winkelen]
         │                               │
         ▼                               ▼
  Voorraad opgeschoond ◀────── Voorraad aangevuld
  + gerecht van lijst           (gerechten blijven klaarstaan om te koken)
```

### Gebruikersverhalen
1. **Winkelen afronden:** Als boodschapper wil ik na het afvinken op `/boodschappen` met één duidelijke actie (`Klaar met winkelen`) mijn gekochte producten op voorraad zetten, zodat receptkosten en voorraad direct weer kloppen zonder los door de voorraadkast te zoeken.
2. **Deel-boodschappen bij meerdere winkels:** Als ik bij de supermarkt 10 van de 12 items heb afgevinkt (en bijv. nog naar de slager of bakker moet voor de laatste 2), wil ik de 10 gekochte items alvast op voorraad kunnen zetten terwijl de laatste 2 gewoon in `Nog te halen` blijven staan en mijn gekozen gerechten bewaard blijven.
3. **Non-food buiten de keuken houden:** Als ik losse non-food boodschappen zoals `WC-papier` (`Overig`) heb afgevinkt, wil ik dat die netjes van de boodschappenlijst verdwijnen zonder mijn keuken-voorraadkast te vervuilen.
4. **Koken afronden zonder grammen-administratie:** Als kok wil ik na het maken van een gerecht (ook bij een gekozen `variant` of samengestelde maaltijd met `erbij`-bijgerechten, en ook als ik vanaf de A4-printkaart kookte) snel zien welke voorraad-ingrediënten ik net gebruikt heb — mét de geschaalde hoeveelheid als geheugensteun — en met één tik markeren wat nu **op** is.
5. **Foutje direct herstellen:** Als ik per ongeluk op bevestigen tikte of één product verkeerd op `Op` zette, wil ik met één klik op **`Ongedaan maken`** de hele wijziging veilig terugdraaien (ook wanneer GitHub Gist-sync actief is).

### Concrete Flow- & Microcopy-schets

#### Flow A: `Klaar met winkelen` (op `/boodschappen`)
- **Trigger:** Verschijnt zodra `shoppingList.checkedToBuyCount > 0`.
  - Als nog niet alles is afgevinkt: duidelijke primaire of prominente actie **`Zet X op voorraad`** / **`Klaar met winkelen (X)`**.
  - Zodra `allCheckedInCart` (`remainingToBuyCount === 0` en `checkedToBuyCount > 0`): prominente primaire banner/CTA bovenaan `Nog te halen`: **`Alles in karretje! Klaar met winkelen`** → knop **`Zet X items op voorraad`**.
- **Bevestigings-drawer (`Klaar met winkelen`):**
  - **Sectie 1 — Naar je voorraadkast (standaard aangevinkt):** Alle afgevinkte recept-ingrediënten die nog niet op voorraad stonden + losse boodschappen die matchen met de voorraadcatalogus.
    - *OF-ingrediënten* (bijv. `Olie of boter` uit `ANY_OF_PANTRY_RULES` als beide uit stonden): toont de losse keuzes (`Neutrale bakolie`, `Roomboter`) zodat je kiest welke je kocht.
  - **Sectie 2 — Al op voorraad (informatief / geen actie nodig):** Afgevinkte `Toch halen`-items (blijven gewoon op voorraad aan staan; `Toch halen`-vlag wordt opgeruimd).
  - **Sectie 3 — Losse boodschappen (optioneel, indien aanwezig):**
    - Onbekende losse voeding (bijv. *Pesto*, *Bier*): standaard **uitgevinkt** onder *"Ook toevoegen aan voorraadkast?"* (1 tik om aan te zetten als eigen voorraaditem).
    - `Overig` (non-food zoals *WC-papier*): korte 1-regelige noot *"WC-papier (Overig) wordt afgerond en niet in je voorraadkast gezet."*
  - **Lijst-opruimoptie (onderaan):**
    - Standaard: afgevinkte items & gekochte losse items worden opgeruimd; `Gekozen gerechten` blijven staan als kookoverzicht (*"Alles in huis — klaar om te koken"*).
    - Alleen wanneer `allCheckedInCart`: optioneel vinkje `[ ] Ook gekozen gerechten van boodschappenlijst halen` (standaard **UIT**).
  - **Primaire knop:** **`Toevoegen aan voorraad (N)`** (of **`Winkelen afronden`** als alleen non-food/`Toch halen` was afgevinkt).
- **Na bevestigen:** Statusbanner op `/boodschappen`: *"8 producten toegevoegd aan je voorraadkast."* + knop **`Ongedaan maken`**.

#### Flow B: `Gekookt! Voorraad bijwerken` (op `/recept/:id` en `/boodschappen`)
- **Trigger op `/recept/:id`:**
  - Vaste, rustige afrondkaart onderaan `Bereidingswijze` (altijd zichtbaar, dus ook voor printkaart-kokers!).
  - Microcopy standaard: *"Klaar met koken?"* → knop **`Gekookt — voorraad bijwerken`**.
  - Zodra alle bereidingsstappen zijn afgevinkt (`checkedStepsCount === allStepKeys.length`): kaart licht subtiel warm op met primaire knop: *"Alle stappen klaar! Werk direct je voorraad bij."* → **`Gekookt! Voorraad bijwerken`**.
- **Post-cook drawer (`Gekookt! Wat is nu op?`):**
  - Subtitel: `{meal.titel} · {personen} pers. · Tik aan wat op is`
  - **Groep 1 — Vers, vlees, zuivel & snel op** *(niet-basisproducten + bederfelijke basis zoals uien/eieren/melk bovenaan voor razendsnel scannen)*
  - **Groep 2 — Basiskruiden, olie & houdbaar** *(overige `defaultInPantry` / `Kruidenierswaren` & `Diepvries`)*
  - **Elke rij (`>= 48px` hoog, 1 tik wisselt status):**
    - Links: Productnaam (`Uien`) + gebruikte hoeveelheid als geheugensteun (`Gebruikt: 2 stuks` / `Gebruikt: 500 g` / `Naar smaak`).
    - Rechts: Duidelijke 2-stand statuspill: **`In huis`** (groen vinkje) ↔ **`Op`** (warm terracotta/rood) — nul verwarring over de betekenis van een checkbox!
    - OF-items (zoals `Olie of boter om te bakken`): worden uitgesplitst naar alleen de individuele producten die daadwerkelijk op voorraad staan (`Neutrale bakolie`, `Roomboter`) met subtiele hint *"Keuze in recept"*.
  - **Optionele ingeklapte sectie (V1 Quick Win):** `Niet op voorraad (N) — iets van overgehouden?` voor ingrediënten uit dit recept die al uit stonden (1 tik om op **`In huis`** te zetten als je bijv. een half bakje room overhield).
  - **Opruimvinkjes onderaan (alleen tonen wanneer van toepassing):**
    - `[✓] Haal dit gerecht ook van mijn boodschappenlijst` *(alleen als recept op `/boodschappen` staat — standaard AAN)*
    - `[✓] Reset kookvinkjes van dit recept` *(alleen op `/recept/:id` als `totalProgressChecks > 0` — standaard AAN)*
  - **Primaire knop:**
    - Bij `0` items op `Op`: **`Alles nog in huis — afronden`**
    - Bij `N` items op `Op`: **`Zet N {item/items} op 'op'`** (of bij ook overgehouden items: **`Voorraad bijwerken (N op, M erbij)`**).
- **Na bevestigen:** Statusbanner: *"Voorraad bijgewerkt: 3 items op 'op' gezet."* (+ evt. *"Gerecht van boodschappenlijst gehaald."*) + knop **`Ongedaan maken`**.

---

## 3. Must-Have Scope (V1)

- [x] **Atomische voorraad-batchhelper + Gist-sync-veilige Undo:** Pure mutatie- en undo-helpers in [`src/utils/pantry.ts`](file:///d:/dev/v0lky1-receptenboek/src/utils/pantry.ts) en [`src/context/PantryContext.tsx`](file:///d:/dev/v0lky1-receptenboek/src/context/PantryContext.tsx) die meerdere voorraad-items in één keer aan- of uitzetten (met één consistente `nowIso` in `itemUpdatedAt` en één Gist-sync push) en met één klik op `Ongedaan maken` (met verse timestamps) weer herstellen.
- [x] **Flow A — `Klaar met winkelen` op `/boodschappen`:**
  - [x] Actie zichtbaar zodra `checkedToBuyCount > 0`, en extra prominent zodra alles in het karretje ligt (`allCheckedInCart`).
  - [x] Afgevinkte recept-ingrediënten (via `item.pantryIds`) + matchende losse voedingsitems op voorraad zetten.
  - [x] Correcte afhandeling van `Overig` (nooit naar voorraad), `Toch halen`-items (blijven aan, `forceBuyKey` opgeruimd) en `ANY_OF_PANTRY_RULES` (individuele keuze).
  - [x] Afgevinkte winkelvinkjes + gekochte losse items opruimen terwijl niet-afgevinkte items en (standaard) `Gekozen gerechten` bewaard blijven.
  - [x] Hulptekst op `/boodschappen` bijwerken zodat het aansluit op de nieuwe voorraadkoppeling.
- [x] **Flow B — `Gekookt! Voorraad bijwerken` op `/recept/:id`:**
  - [x] Altijd bereikbare afrondsectie onderaan `Bereidingswijze` (ook zonder afgevinkte stappen, geschikt voor printkaart-gebruikers).
  - [x] Herbruikbare `CookedPantryDrawer` op basis van het actieve recept incl. gekozen `variant`, gekoppelde `erbij`-recepten en geschaalde `personen` (met gebruikte hoeveelheid per item).
  - [x] Kraanwater (`alwaysAvailable`) uitsluiten; `ANY_OF_PANTRY_RULES` en legacy `Peper en zout` netjes uitsplitsen naar echte individuele voorraad-ID's.
  - [x] Duidelijke 1-tik `In huis` ↔ `Op` rijen zonder verwarrende dubbele ontkenningen.
  - [x] Bij bevestigen: voorraad bijwerken + optioneel gerecht van `/boodschappen` halen + optioneel recept-vinkjes resetten + `Ongedaan maken`-banner.
- [x] **1-A4 Printkaart intact:** Alle nieuwe knoppen/banners op `/recept/:id` blijven strikt binnen `.screen-only` en draaien foutloos door de 1-A4 print-invariant.

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Andere schermen en onderdelen in de codebase waar ditzelfde winkel- of kookpatroon terugkomt:*

- [x] **[`/boodschappen` — `Gekozen gerechten` kaartjes (`ShoppingListPage.tsx`)]:** Voeg een compacte **`Gekookt`**-knop toe op elk gerechtkaartje in `Gekozen gerechten`. Opent exact dezelfde `CookedPantryDrawer` met de opgeslagen `personen`, `variantId` en `addonIds` van dat gerecht. Superhandig als je vanaf je A4-printkaart kookt of na het eten even je weeklijst afvinkt zonder eerst het recept te openen.
- [x] **[`/recept/:id` — Eenmalige boodschappenlijst (`RecipeDetailPage.tsx`)]:** Als een gebruiker direct vanaf een enkel recept winkelt (zonder `/boodschappen`) en te-halen items afvinkt (`liveCostSummary.checkedToBuyCount > 0`), toon naast `Reset lijst` ook een knop **`Zet X op voorraad`** die dezelfde batch-helper gebruikt en daarna de eenmalige boodschappenvinkjes opschoont. Werk daarbij ook de hulptekst op regel 994 bij.
- [x] **[`/` — Actieve boodschappenlijst quickbar (`HomePage.tsx`)]:** Verfijn de tekst van `.shopping-quickbar` (regels 471–473): maak onderscheid tussen *"Alles in karretje · Zet op voorraad"* (`allCheckedInCart`) en *"Alles in huis · Klaar om te koken"* (`allInStockOnly`), in plaats van het huidige vage *"Alles in huis of afgevinkt"*.

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [x] **[Gerechten bewaren als week-kooklijst na `Klaar met winkelen`]:** Ruim na `Klaar met winkelen` alleen afgevinkte items & losse boodschappen op, en laat `Gekozen gerechten` standaard staan (tot je ze kookt via `Gekookt`). Zo wordt `/boodschappen` na het winkelen vanzelf je *"Klaar om te koken"*-overzicht, met optioneel vinkje om toch alles leeg te maken.
- [x] **[Geschaalde "Gebruikt: X" geheugensteun in `Gekookt`-drawer]:** Toon onder elke productnaam hoeveel je net verbruikt hebt (bijv. `Gebruikt: 2 stuks` of `Gebruikt: 500 g` op basis van jouw gekozen aantal personen), zodat je zonder rekenen direct weet of een verpakking leeg is.
- [x] **[Subtiele highlight zodra laatste bereidingsstap wordt afgevinkt]:** Zodra `checkedStepsCount === allStepKeys.length` op `/recept/:id`, licht de afrondkaart onderaan `Bereidingswijze` warm op met primaire CTA (`Alle stappen klaar! Werk je voorraad bij`).
- [x] **[Vangnet "Niet op voorraad — iets van overgehouden?" in `Gekookt`-drawer]:** Compacte ingeklapte sectie onderaan de `Gekookt`-drawer met recept-ingrediënten die niet op voorraad stonden. Als je zonder de app boodschappen deed en bijv. een half pakje kookroom of stuk verse gember overhoudt, zet je die met 1 tik alsnog op voorraad!
- [x] **[Universele Gist-sync-veilige `Ongedaan maken`-banner]:** Zowel direct na `Klaar met winkelen` als na `Gekookt! Voorraad bijwerken` blijft een `Ongedaan maken`-knop zichtbaar tot de volgende mutatie of navigatie, met verse timestamps zodat GitHub Gist de undo nooit terugdraait.

### Logische vervolgstappen (V2 / Later)
- [ ] **[1-tik "Direct op boodschappenlijst" bij op-geraakte basisproducten]:** In de `Gekookt`-drawer een optioneel winkelwagen-icoontje naast een item dat je op `Op` zet (bijv. *Uien*, *Melk*, *Olijfolie*), zodat je basisvoorraad direct weer op `/boodschappen` terechtkomt. *(Bewust V2 zodat de keukenchecklist in V1 één simpele tik per rij blijft.)*
- [ ] **[Kookgeschiedenis / "Laatst gemaakt op ..."]:** Bij bevestigen van `Gekookt` optioneel de datum per recept opslaan (en mee-syncen via Gist), zodat je op `/` kunt zien wat je lang niet gemaakt hebt.
- [ ] **["Klaar om te koken"-badge op receptkaarten op `/`]:** Subtiele indicator op recepten die op je boodschappenlijst staan én inmiddels volledig in huis zijn.
- [ ] **[Houdbaarheids-geheugensteuntje voor vers aangevulde items]:** Zachte melding bij verse producten (`Vers`, `Vlees`, `Vis`, `Zuivel`) die langer dan X dagen op voorraad staan.

### Bewust Buiten Scope (V1)
- **Exacte voorraadhoeveelheden bijhouden (gram/ml/stuks):** Expliciet ongewenst — maakt voorraadbeheer zwaar en foutgevoelig; de simpele `In huis` / `Op`-checklist past veel beter bij dagelijks koken.
- **Automatisch losmaken uit `Vastgezet` na koken:** Sommige gebruikers pinnen favoriete recepten permanent vast; we ontpinnen nooit stilzwijgend. (Hooguit later optioneel, of handmatig via de bestaande pin-knop.)
- **Kassabon- of barcodescanner:** Overkill voor een snelle statische PWA.
- **Wijzigingen aan recept-JSON's (`data/recepten/*.json`):** Niet nodig; alle benodigde koppelingen (`pantryIds`, `ANY_OF_PANTRY_RULES`, `catalog`) bestaan al.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)

- **Routes / Navigatie:** Geen nieuwe routes of tabbladen nodig. Beide flows openen een herbruikbare **side/bottom drawer** (`drawer-panel` + `useDialogFocusTrap` + `createPortal`, identiek aan [`PantryDrawer.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/PantryDrawer.tsx) en [`ShoppingRecipePickerDrawer.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/ShoppingRecipePickerDrawer.tsx)).
- **Mobiel (`390×844`):**
  - Elke rij in zowel de `Klaar met winkelen`-drawer als de `Gekookt`-drawer is minimaal `48px` hoog en over de volledige breedte klikbaar (`>= 44×44 px` touch-target).
  - Geen tekstinvoervelden in beide drawers → virtueel toetsenbord blijft dicht; `initialFocusRef` op de sluit- of primaire actieknop (via bestaand `pointer: coarse` patroon).
  - Sticky drawer-footer met 1 grote primaire knop (`Toevoegen aan voorraad` / `Voorraad bijwerken`) binnen duimbereik.
  - Op `/boodschappen` verdringt de `Klaar met winkelen`-knop de lijst boven de vouw niet: hij verschijnt pas zodra `checkedToBuyCount > 0` (contextueel, progressive disclosure!).
  - Op `/boodschappen` in `Gekozen gerechten`: het eventuele `Gekookt`-knopje past netjes op de control-rij naast de portie-scaler zonder horizontale overflow bij `390px`.
- **Desktop (`1440×900` & `1280×768`):**
  - Rechterzij-drawer met volledig toetsenbordbeheer (`Tab`, `Shift+Tab`, `Space`/`Enter` om status te wisselen, `Escape` om te sluiten) en correcte focus-terugkeer (`returnFocusRef`) naar de triggerknop (of statusbanner/undo-knop na bevestigen).
  - Helder contrast in zowel lichte als donkere modus (`WCAG 2.1 AA`, >= 4.5:1 voor tekst en >= 3:1 voor statusbadges `In huis` / `Op`).
- **Lege-, laad-, fout- & offline-staten:**
  - *Geen items afgevinkt op `/boodschappen`:* `Klaar met winkelen`-knop wordt niet getoond (geen dode knoppen).
  - *Recept heeft 0 ingrediënten op voorraad bij klikken op `Gekookt`:* Drawer toont vriendelijke boodschap *"Geen ingrediënten van dit recept stonden op voorraad"* + (indien actief) direct de *"Iets van overgehouden?"*-lijst én eventuele opruimopties (*van boodschappenlijst halen* / *vinkjes resetten*).
  - *Offline / GitHub Gist-sync:* Werkt 100% offline-first in `localStorage`; `markLocalMutation()` zet `pendingPush: true` zodat zodra er weer bereik is de complete batch netjes synchroniseert.
  - *Print (`@media print`):* Nieuwe secties op `/recept/:id` zitten in `.screen-only`; drawers verbergen onder `@media print`.

---

## 6. Data-, API- & Architectuurimpact

- **Domeinmodellen & pure helpers (geen schema-breaking changes):**
  - [`src/utils/pantry.ts`](file:///d:/dev/v0lky1-receptenboek/src/utils/pantry.ts):
    - Nieuwe pure functie `applyPantryBatchUpdateState(prev, catalog, { turnOnIds, turnOffIds, newCustomItems }, nowIso): PantryStorageState`:
      - Zet alle `turnOnIds` aan (verwijderen uit `removedDefaultIds` bij `defaultInPantry`, of toevoegen aan `addedIds` anders; ruimt evt. `deletedCustomIds` op).
      - Zet alle `turnOffIds` uit (toevoegen aan `removedDefaultIds` bij `defaultInPantry`, of verwijderen uit `addedIds` anders).
      - Voegt optionele `newCustomItems` toe (met duplicaatcheck via `catalog.aliasToId`).
      - Schrijft één gedeelde `nowIso` in `updatedAt` en in `itemUpdatedAt[id]` voor elk gewijzigd ID.
    - Nieuwe pure functie `restorePantrySnapshotState(current, snapshot, affectedIds, nowIso): PantryStorageState` voor 100% Gist-sync-veilige Undo (herstelt vorige aan/uit-status en custom items, maar geeft alle geraakte ID's een **verse `nowIso`** in `itemUpdatedAt` / `deletedCustomIds` zodat een eerdere Gist-push de undo nooit terugdraait!).
    - Nieuwe helper `buildPostCookPantryChecklist(recipes, personen, catalog, activePantryIds)` die:
      - Alle ingrediënten van `[activeRecipe, ...selectedAddons]` normaliseert en ontdubbelt per uniek `pantryId`;
      - De geschaalde gebruikte hoeveelheden aggregeert (bijv. `2 stuks`, `500 gram`) als leesbare geheugensteun;
      - Kraanwater (`alwaysAvailable`) uitsluit en `ANY_OF_PANTRY_RULES` + `SALT_AND_PEPPER_NAMES` uitsplitst naar individuele voorraad-ID's met `isChoiceOption`-vlag;
      - Splitst in `inPantryItems` (gesorteerd: eerst vers/vlees/vis/bakkerij/zuivel, dan kruidenierswaren/diepvries/basis) en `notInPantryItems` (voor het *"Overgehouden?"*-vangnet).
  - [`src/utils/shoppingList.ts`](file:///d:/dev/v0lky1-receptenboek/src/utils/shoppingList.ts):
    - Nieuwe helper `buildFinishShoppingPlan(shoppingList, catalog, activePantryIds)` die alle afgevinkte `AggregatedShoppingItem`s indeelt in:
      - `toAddToPantry` (recept-items met 1 `pantryId` + losse voedingsitems met catalogusmatch);
      - `choiceItems` (afgevinkte OF-items met `pantryIds.length > 1`, zodat gebruiker kiest welke gekocht is);
      - `alreadyInPantryForced` (afgevinkte `Toch halen`-items);
      - `optionalCustomFood` (losse items op eet-afdeling zonder catalogusmatch);
      - `nonFoodSkipped` (afgevinkte items onder `Overig`).
    - Nieuwe pure mutatie `completeCheckedShoppingItemsState(prev, { checkedItemKeys, checkedCustomItemIds, checkedForceBuyKeys, clearAllEntries }, nowIso): ShoppingListStorageState` die precies de afgevinkte winkelvinkjes, `forceBuyKeys` en gekochte `customItems` (met tombstones in `deletedCustomItemIds`!) opruimt en optioneel ook de entries leegmaakt.
- **State & GitHub Gist-sync (`PantryContext.tsx` & `gistSync.ts`):**
  - `GistFilePayload` (`schemaVersion: 1`) en `mergePantryStates` / `mergeShoppingListStates` blijven **100% ongewijzigd en achterwaarts compatibel** met bestaande Gists en andere gekoppelde apparaten!
  - In `PantryContext.tsx` komen twee gecombineerde transactie-acties (`completeShoppingToPantry` en `applyPostCookPantryUpdate`) plus een gedeelde in-memory `lastPantryActionUndo` (met `undoLastPantryAction`), die elk precies één keer `markLocalMutation()` aanroepen voor één enkele debounced Gist-`PATCH`.
- **Achterwaartse compatibiliteit:**
  - Bestaande `localStorage`-sleutels (`receptenboek:v1:pantry`, `receptenboek:v1:shopping-list`, `receptenboek:v1:recipe:*`) behouden hun exacte structuur; bestaande gebruikersdata blijft zonder migratie direct werken.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)

1. **Functioneel (Vitest unit- & integratietests):**
   - `applyPantryBatchUpdateState` en `restorePantrySnapshotState` zetten zowel standaard (`defaultInPantry`) als niet-standaard en eigen items correct aan/uit en werken `itemUpdatedAt` / `deletedCustomIds` bij voor `mergePantryStates`.
   - `buildFinishShoppingPlan` classificeert recept-items, `Toch halen`-items, `ANY_OF_PANTRY_RULES`, matchende losse voeding, onbekende losse voeding en `Overig` non-food foutloos.
   - `completeCheckedShoppingItemsState` ruimt bij deel-boodschappen uitsluitend afgevinkte items/losse items op en laat onafgevinkte items + gekozen gerechten intact.
   - `buildPostCookPantryChecklist` schaalt hoeveelheden correct over actieve `variant` + `erbij`-bijgerechten, sluit water uit en splitst OF-items netjes uit.
2. **Mobiele & Desktop UX + Accessibility (`390×844`, `1440×900`, `1280×768`):**
   - Nul horizontale overflow, nul JS/console-fouten, nul `axe-core` critical/serious WCAG 2.1 AA overtredingen (ook met beide nieuwe drawers geopend in lichte én donkere modus).
   - Alle interactieve rijen en knoppen hebben touch-targets `>= 44×44 px`, heldere focus-ring en werkende `Escape` + focus-terugkeer.
   - Volledige 1-A4 printkaart-invariant op `/recept/:id` blijft 100% groen voor alle recepten en varianten.
3. **E2E Playwright Walkthrough & Screenshots:**
   - End-to-end kringlooptest in `e2e/`: gerecht op `/boodschappen` zetten → items + los `WC-papier` afvinken → `Klaar met winkelen` bevestigen → controleer dat voorraad stijgt, `WC-papier` niet in voorraad staat, gerecht klaarstaat en `Ongedaan maken` werkt → open recept (of `Gekookt` op `/boodschappen`) → markeer 2 ingrediënten als `Op` → bevestig → controleer dat voorraad daalt, recept van boodschappenlijst verdwijnt en `Ongedaan maken` de hele actie herstelt.
   - Verse screenshots op mobiel en desktop van zowel de `Klaar met winkelen`-drawer als de `Gekookt`-drawer beoordeeld via `ui-ux-reviewer`.

---

## 8. Open Beslispunten voor Samen Beoordelen

1. **Keuze A — Gerechten op `/boodschappen` na `Klaar met winkelen`:**
   - **Optie 1 *(Aanbevolen)*:** Afgevinkte items & gekochte losse items opruimen, maar `Gekozen gerechten` standaard **bewaren** (ze springen naar *"Alles in huis — klaar om te koken"* en gaan pas weg via `Gekookt`, met optioneel vinkje om toch de hele lijst leeg te maken als alles is afgevinkt).
   - **Optie 2:** Zodra alles is afgevinkt de hele boodschappenlijst incl. gerechten meteen leegmaken.
2. **Keuze B — Bevestigingsstap bij `Klaar met winkelen`:**
   - **Optie 1 *(Aanbevolen)*:** Altijd een **compacte bevestigings-drawer** (alles al slim voorgeselecteerd → 2 tikken: open & bevestig) + `Ongedaan maken`-banner. Maximale controle bij OF-items, losse items en lijst-opruimen.
   - **Optie 2:** **Direct 1 tik** zonder tussenstap (+ `Ongedaan maken`-banner), en alleen een drawer tonen wanneer er echte keuzes zijn (OF-items of onbekende losse voeding).
3. **Keuze C — Standaardstand van de checklist bij `Gekookt! Wat is nu op?`:**
   - **Optie 1 *(Aanbevolen)*:** Alle gebruikte voorraad-ingrediënten starten op **`In huis`** (met vers/vlees/vis/zuivel bovenaan en kruiden/olie onderaan) — je tikt in 2–4 tikken aan wat echt **`Op`** is.
   - **Optie 2:** Niet-basis vers/vlees/vis/bakkerij/zuivel alvast voorgeselecteerd op **`Op`**; de 22 basisproducten & kruidenierswaren op **`In huis`**.
4. **Keuze D — Losse eigen boodschappen (niet uit een recept) bij `Klaar met winkelen`:**
   - **Optie 1 *(Aanbevolen)*:** `Overig` (non-food) nooit; catalogus-matches standaard aan; onbekende losse voeding (bijv. *Pesto*, *Bier*) standaard **uitgevinkt** maar met 1 tik mee te nemen als eigen voorraaditem.
   - **Optie 2:** Alleen bekende catalogus-/recept-ingrediënten naar de voorraad; onbekende losse items nooit automatisch als eigen voorraaditem aanbieden.
5. **Keuze E — Welke vinkjes uit sectie 4 (Consistentie-scan & V1 Quick Wins) wil je direct meenemen in V1?**
   - Bijv. `Gekookt`-knop op `Gekozen gerechten` op `/boodschappen`, `Zet X op voorraad` op `/recept/:id`, *"Iets van overgehouden?"*-vangnet in de `Gekookt`-drawer, en/of verfijnde `HomePage`-quickbar?
