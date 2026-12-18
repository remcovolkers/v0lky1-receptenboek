# Feature Brief: Meer-gerechten Boodschappenlijst (met live Voorraadkoppeling)

- **Datum:** 2026-12-18
- **Status:** Opgeleverd (V1) — alle gekozen opties gebouwd, getest (45/45 Vitest + 29/29 Playwright E2E) en `ui-ux-reviewer` **`GO`**
- **Impactniveau:** Groot / Nieuw hoofdscherm (`/boodschappen`) + uitbreiding op `Header`, `HomePage`, `RecipeDetailPage`, `PantryContext` & `GitHub Gist` sync
- **Release- / migratie-impact:** Alleen frontend + uitbreiding `localStorage` & optioneel `shoppingList`-veld in privé GitHub Gist (`schemaVersion: 1`) — 100% achterwaarts compatibel met alle 41 bestaande recepten, voorraadstaten, pins en bestaande Gists.

---

## 1. Samenvatting & Doel

- **Kernvraag van gebruiker:** Een gezamenlijk boodschappenlijstje kunnen samenstellen uit **meerdere gerechten** (bijv. voor de komende dagen of de hele week), dat **automatisch rekening houdt met de persoonlijke voorraadkast**.
- **Gebruikersprobleem:**
  - Op een los recept (of een 1-avond combinatie via `Gerecht samenstellen`, bijv. *Hutspot + Oma's gehaktballen*) werken boodschappen, schalen en live voorraadkast al uitstekend.
  - Maar zodra je voor **3 of 4 maaltijden tegelijk** boodschappen doet — elk met een eigen aantal personen, eventueel een gekozen uitvoering/variant (zoals *Sloppy Joes — Smoky BBQ & Cheddar* of *Kippensoep — Prei & Kerrie*) én gekoppelde `erbij`-bijgerechten — moet je nu handmatig recepten naast elkaar openen, aantallen zelf optellen en losse lijstjes kopiëren.
  - Bovendien wil je tijdens het plannen thuis direct zien wat je **al op voorraad hebt** (en of je er voor meerdere gerechten wel *genoeg* van hebt) en die lijst in de supermarkt op je telefoon met één hand kunnen afvinken.
- **Belangrijkste gebruiksmomenten:**
  - *Desktop (`1440×900` & `1280×768`, thuis weekplanning maken):* Je bladert door `HomePage` (of je `Vastgezet`-selectie), tikt bij 3–4 gerechten op `+ Op lijst` (of voegt vanaf een receptpagina direct je gekozen variant + `erbij` + personen toe), stelt op `/boodschappen` per gerecht het aantal personen/variant bij, checkt je voorraad via `Voorraad aanpassen`, voegt eventueel nog 2 losse supermarkt-items toe, en laat de lijst automatisch naar je telefoon syncen (of kopieert/print hem).
  - *Mobiel (`360–390×844`, in de supermarkt met één hand):* Je opent `/boodschappen` via het compacte lijst-icoon in de header, zet desgewenst `Scherm aan`, loopt de 7 Nederlandse supermarktafdelingen in logische volgorde langs, en vinkt met je duim (`>= 44×44 px`) af wat in je winkelwagen ligt — zonder per ongeluk je vaste voorraadkast aan te passen.

---

## 2. Gebruikersverhalen & Kernflows

1. **Meerdere gerechten plannen met eigen porties & varianten:** Als ik deze week *Hutspot + Oma's gehaktballen* (4 pers.), *Sloppy Joes — Smoky BBQ & Cheddar* (2 pers.) en *Gebonden Kippensoep — Prei & Kerrie* (8 pers.) wil koken, wil ik ze allemaal op één boodschappenlijst kunnen zetten en per gerecht het aantal personen en de uitvoering kunnen aanpassen.
2. **Slim samengevoegde boodschappen per supermarktafdeling:** Als zowel *Hutspot*, *Gehaktballen*, *Sloppy Joes* als *Kippensoep* uien, gehakt of roomboter vragen, wil ik in de winkel niet vier losse regels door verschillende snijnotities (*"gesnipperd"* vs. *"in halve ringen"*), maar één duidelijke regel per product met het opgetelde totaal (en bij verschillende eenheden zoals `500 gram + 2 stuks` leesbaar gecombineerd op één regel).
3. **Live voorraadkast + grootverbruik-check:** Alles wat in mijn persoonlijke voorraadkast (`PantryContext`) staat, moet automatisch herkend worden als *Al op voorraad* en niet tussen mijn te-halen boodschappen staan — maar ik wil wél snel kunnen checken hoeveel ik totaal nodig heb (bijv. *6 eieren* of *1 kg uien*) en met één tik **"Toch halen"** op mijn winkellijst kunnen zetten als ik niet genoeg heb.
4. **Afvinken in de winkel zonder voorraad te vervuilen:** Als ik in de supermarkt een item afvink, betekent dat *"zit in mijn karretje"* (consistent met het bestaande eenmalig-afvinken op `RecipeDetailPage`), en raakt dat mijn vaste voorraadkast niet. Via `Voorraad aanpassen` kan ik mijn vaste voorraad wel altijd gericht bijwerken voor alle ingrediënten op deze lijst.
5. **Plannen op laptop, winkelen op telefoon:** Als ik privé GitHub Gist-sync heb gekoppeld, wil ik dat mijn geplande gerechten, aantallen en afgevinkte items automatisch tussen desktop en telefoon synchroniseren (én offline in een supermarkt zonder bereik gewoon doorwerken).

---

## 3. Must-Have Scope (V1)

### A. Gerechten op de boodschappenlijst zetten & beheren
- [x] **Nieuwe pagina `/boodschappen` (`ShoppingListPage.tsx`)** met twee overzichtelijke blokken (2-koloms op desktop `>= 1024px`, mobiele supermarktvolgorde met compact ingeklapte gerechten bovenaan):
  1. **Gekozen gerechten (planning):** Compacte kaarten per gekozen maaltijd met titel, gekozen variant (indien recept `varianten` heeft, direct wisselbaar!), eventueel gekoppelde `erbij`-bijgerechten, eigen **`-` / `+` personenschaler (`1–12`)**, directe link naar het recept (mét `?variant=...&erbij=...`), en een `Verwijder`-knop.
  2. **Boodschappenlijst (supermarkt):** Gegroepeerd in de **7 vaste supermarktafdelingen** in Nederlandse winkelloopvolgorde (`SUPERMARKET_SECTIONS`, plus `Overig` voor eigen non-food items).
- [x] **Toevoegen vanaf 3 logische plekken:**
  - **`RecipeDetailPage`:** Knop **`Zet op boodschappenlijst` / `Staat op lijst` / `Bijwerken op lijst`** die exact de actieve weergave toevoegt — inclusief het gekozen **aantal personen**, de actieve **variant** (`?variant=...`) én actieve **`erbij`-bijgerechten** (`?erbij=...`).
  - **`HomePage`:** Snelle 1-tik actie op elke receptkaart om zonder openen direct een gerecht (of gematchte zoekvariant + `basisPersonen`) aan de lijst toe te voegen of eraf te halen.
  - **`/boodschappen` zelf:** Knop **`+ Gerecht toevoegen`** die een doorzoekbare receptkiezer-drawer opent (`ShoppingRecipePickerDrawer`, via portal in `document.body`, met `Vastgezet` bovenaan en hergebruik van `useDialogFocusTrap`).

### B. Slimme samenvoeg- & voorraadmotor (`src/utils/shoppingList.ts`)
- [x] **Per-gerecht schaling:** Elk ingrediënt wordt geschaald op basis van `(item.amount * entry.personen) / sourceRecipe.basisPersonen` vóór optellen en kook-logisch afronden (`roundCulinaryAmount` / `formatAmount` / `formatUnitForAmount` uit `src/utils/scaling.ts`).
- [x] **Supermarkt-aggregatie op canoniek product (via `src/utils/pantry.ts` & `canonicalizeShoppingProduct`):**
  - Koppelt ingrediënten eerst aan hun canonieke product zonder ooit verschillende producten te mengen (zoals runder- vs. kippenbouillon, of cheddar vs. Parmezaan) en negeert bereidingsnotities (`note` zoals *"gesnipperd"*, *"in blokjes"*) bij het samenvoegen — in de winkel wil je één totaal per product.
  - **Gelijke eenheden:** Telt ruwe hoeveelheden eerst op en rondt daarna 1× kook-logisch af.
  - **Ongelijke eenheden (bijv. `500 gram uien` + `2 uien`):** Toont één productregel met heldere gecombineerde hoeveelheid (`500 gram + 2 stuks`) in plaats van fout optellen of dubbele rijen.
  - **Schaalbaar + niet-schaalbaar (bijv. `50 gram roomboter` + `Roomboter om te bakken`):** Toont `50 gram (+ extra)` zonder dubbele rij; meerdere niet-schaalbare items (*Peper en zout naar smaak*) worden ontdubbeld tot één regel. Kraanwater wordt automatisch overgeslagen.
- [x] **Live koppeling met persoonlijke Voorraadkast (`PantryContext`):**
  - Elke wijziging in `PantryDrawer` werkt direct door op `/boodschappen`.
  - **Standaard rustige supermarktweergave:**
    - Bovenaan: **Nog te halen** (alleen niet-voorraad items + eventueel handmatig gemarkeerde *"Toch halen"*-items), gegroepeerd per supermarktafdeling.
    - Onderaan: een inklapbare sectie **"Al op voorraad — even checken (N)"** die alle herkende voorraad-ingrediënten mét hun opgetelde totaalhoeveelheid toont (bijv. *Uien · nodig: 7 stuks*), elk met een 1-tik knop **`Toch halen`** voor als je voorraad niet genoeg is voor de hele week.
  - **Geen vervuiling van vaste voorraad:** Afvinken op `/boodschappen` betekent puur *"ligt in mijn karretje"* voor deze boodschappenronde; via **`Voorraad aanpassen`** (opent `PantryDrawer` voorgefilterd op **`Deze lijst`**) pas je bewust je vaste voorraadkast aan.

### C. Winkel-UX, Export & Afronden
- [x] **Duidelijke voortgang & reset-acties:** Voortgangspil (`Nog 11 te halen · 4 afgevinkt`), eerlijke kostenindicatie (`Richtprijs ~€ X extra`, `alles in karretje` bij afgevinkt winkelwagentje, en `€ 0,00 — Alles in huis` alleen wanneer alles op voorraad staat), knop **`Vinkjes wissen`** en **`Lijst leegmaken`** met directe **`Ongedaan maken`**-banner.
- [x] **Slimme afvink-veiligheid:** Als een product al was afgevinkt (bijv. `500 gram rundergehakt`) en je verhoogt de hoeveelheid naar `1000 gram`, wordt dat item automatisch weer opengevinkt met een subtiele hint (*"Aangepast"*).
- [x] **`Kopieer lijst`:** Kopieert een schone, per supermarktafdeling gegroepeerde tekstlijst (alleen nog te halen & niet-afgevinkte items + overzicht van gekozen gerechten bovenaan) voor WhatsApp / Apple Herinneringen.

### D. Persistentie & Cloud-Sync
- [x] **Lokale opslag (`localStorage`):** Slaat gekozen gerechten (incl. `personen`, `variantId`, `addonIds`), winkelvinkjes, `tochHalen`-overrides en eigen losse items op onder `receptenboek:v1:shopping-list`.
- [x] **GitHub Gist Cloud-Sync (gekozen voor V1):** Uitbreiding op `GistFilePayload` (`src/utils/gistSync.ts`) met een optioneel `shoppingList`-blok en conflictloze item-level merge + tombstones.

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Alle plekken in `v0lky1-receptenboek` die geraakt worden of hetzelfde patroon delen:*

- [ ] **`Header.tsx` & `src/styles/global.css` (360px/390px ruimtebudget!):** De header zit op `360px` nu al strak (`Receptenboek` + dark-mode knop + `Voorraad (22)` + sync-wolkje laat ~`25px` over). Voeg een **compacte `Boodschappen`-knop met tellerbadge** toe die op `< 640px` als `44×44 px` icoon+badge rendert (en op `>= 640px` met volledig label `Boodschappen (N)`), met gegarandeerde `0px` overflow op `360px` en `390px` (getoetst in de strenge mobiele E2E-audit!).
- [ ] **`HomePage.tsx` (Kaart-actie & relatie met `Vastgezet`):** Elke kaart heeft nu al een pin-knop (`Vastgezet`). Houd de kaart rustig en overzichtelijk: pin blijft voor favorieten, een compacte **`+ Lijst` / `Op lijst`**-knop op de kaart (met `>= 44×44 px` touch-target, los van de `<Link>`) maakt weekplanning razendsnel. Daarnaast optioneel een subtiele **snelbalk** zodra `>= 1` gerecht op de lijst staat (*"Boodschappenlijst: 3 gerechten · 12 te halen → Bekijk lijst"*).
- [ ] **`RecipeDetailPage.tsx` (Actieknop zonder overvolle toolbar):** De `.action-toolbar` bevat op mobiel al 4 knoppen (`Print A4`, `Voorbeeld`, `Scherm aan`, `Vastzetten`). Plaats **`+ Op boodschappenlijst` / `Op lijst ✓`** logisch én goed bereikbaar (bijv. bovenaan in de `Boodschappen`-sectie naast `Kopieer lijst`, of als compacte knop met heldere feedback), en laat het losse recept-boodschappenlijstje ongewijzigd bestaan voor wie 1 enkel recept kookt.
- [ ] **`PantryDrawer.tsx` & `PantryContext.tsx` (Hergebruik `activeRecipeContext`!):** `PantryContext` heeft al `ActiveRecipePantryContext { title, pantryIds }` voor de filterchip **`Dit recept (N)`**. Op `/boodschappen` vullen we diezelfde context met alle unieke voorraad-ID's van de volledige boodschappenlijst (label: **`Deze lijst (N)`**), zodat `Voorraad aanpassen` direct 100% consistent werkt!
- [ ] **`AddOnPickerDrawer.tsx` (Hergebruik receptkiezer-patroon):** De nieuwe **`+ Gerecht toevoegen`**-drawer op `/boodschappen` deelt hetzelfde visuele en toegankelijkheidspatroon (`drawer-panel`, `useDialogFocusTrap`, zoeken op titel/categorie/ingrediënt, `Vastgezet` bovenaan, variant- & kostenweergave).
- [ ] **`PantrySyncPanel.tsx` & `Header.tsx` (Sync-communicatie):** Als de boodschappenlijst meesynct in de privé Gist, werk de toelichtende tekst bij naar *"voorraadkast, vastgezette recepten en boodschappenlijst"* (consistente verwachting op beide apparaten).
- [ ] **Warm Dark Mode (`[data-theme="dark"]`) & `useWakeLock`:** Alle nieuwe componenten gebruiken strikt de semantische tokens uit `tokens.css` (WCAG 2.1 AA in light én dark mode) en `/boodschappen` hergebruikt de bestaande `useWakeLock`-hook voor `Scherm aan` in de winkel.

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [x] **Eigen losse supermarkt-items toevoegen (bijv. *"WC-papier"*, *"Bier"*, *"Appels"*):** Eén compact invoerveld op `/boodschappen` (met automatische afdelingsherkenning + **`Overig`** voor non-food).
- [x] **1-tik "Zet mijn vastgezette recepten op de lijst":** Direct bij een lege boodschappenlijst én in de receptkiezer-drawer.
- [x] **`Scherm aan` (`useWakeLock`) op `/boodschappen`:** Hergebruik van de bestaande hook (`src/hooks/useWakeLock.ts`).
- [x] **Subtiele herkomst-tags per ingrediënt (*Hutspot · Sloppy Joes*):** Links-uitgelijnd onder elk ingrediënt in `Nog te halen` en `Al op voorraad — even checken`.
- [ ] **Inktvriendelijke A4-print voor de boodschappenlijst (`@media print` op `/boodschappen`):** *(Bewust geparkeerd voor V2 na gezamenlijke keuze.)*

### Logische vervolgstappen (V2 / Later)
- [ ] **Na het winkelen: "Gekochte producten in voorraad zetten":** Optionele opruimstap na het afrekenen waarmee je gekochte houdbare/vlees-/vriezerproducten met 1 tik aanzet in je `Voorraadkast`.
- [ ] **Daglabels / lichte weekplanner (Ma t/m Zo):** Optioneel een daglabel aan een gerecht op je lijst hangen om je weekmenu in één oogopslag te zien.
- [ ] **Deelbare lees-URL voor gezinsleden zonder Gist-koppeling:** Een compacte URL-hash waarmee iemand anders een momentopname van jouw boodschappenlijst kan openen.
- [ ] **Slimme verpakkings- & kostenontdubbeling over meerdere gerechten:** Voorkomen dat een flesje ketjap/worcestershiresaus dat in 2 gerechten voorkomt 2× wordt meegeteld in de geschatte totaalprijs.

### Bewust Buiten Scope (V1)
- **Volledige kalender / weekmenu-agenda met datums en eetgeschiedenis** — houdt V1 scherp gefocust op snel boodschappen samenstellen en winkelen.
- **Automatisch aanpassen van je vaste voorraadkast bij afvinken in de winkel** — afvinken op de boodschappenlijst blijft strikt "zit in mijn karretje", conform het bestaande mentale model van de app.
- **Vervangen of verwijderen van `Vastgezet` of de boodschappensectie op `RecipeDetailPage`** — alle bestaande workflows blijven 100% intact.
- **Wijzigingen aan recept-JSON's, de 7 vaste categorieën of de 7 supermarktafdelingen uit `AGENTS.md`** — alle 41 bestaande recepten blijven onaangeroerd.
- **Backend, gebruikersaccounts of eigen server** — blijft 100% statische GitHub Pages PWA.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)

- **Routes / Navigatie:**
  - Nieuwe route `/boodschappen` in `src/App.tsx` (SPA fallback via bestaande `dist/404.html` op GitHub Pages werkt direct).
  - Bereikbaar vanaf elke pagina via de header-knop met live tellerbadge (`aria-label="Boodschappenlijst (N gerechten)"`).
- **Mobiel (`360×800` & `390×844`):**
  - **Header-budget (`360px`):** Brand (`Receptenboek`, max-width + ellipsis) links; rechts `[Boodschappen-icoon + tellerbadge (44×44)]` + `[Voorraad (compact) + sync-icoon]` + `[Theme toggle (44×44)]`. Nul horizontale overflow, nul clipping.
  - **Op `/boodschappen`:** Compacte header met voortgangspil (`Nog X te halen`) en primaire acties (`Kopieer lijst`, `Scherm aan`, `Voorraad aanpassen`). De gekozen gerechten staan bovenaan in een compact (eventueel inklapbaar) blok zodat je tijdens het lopen in de supermarkt direct boven de vouw bij je **Nog te halen**-lijst bent.
  - Alle checkboxes, `-`/`+` personentoetsen, `Toch halen`-knoppen, afdeling-selects en invoervelden hebben `>= 44×44 px` touch-targets en `font-size >= 16px` op inputs/selects (voorkomt automatische iOS Safari zoom — gecontroleerd door de bestaande E2E-audit!).
- **Desktop (`1440×900` & `1280×768`):**
  - 2-koloms indeling (in lijn met `.recipe-columns` op `RecipeDetailPage`):
    - **Linkerkolom (~38%):** *Gekozen gerechten* (met direct aanpasbare porties, variant-keuze, `erbij`-badges, `+ Gerecht toevoegen`) + *Los item toevoegen*.
    - **Rechterkolom (~62%):** *Boodschappenlijst* gegroepeerd per supermarktafdeling (met actiebalk `Kopieer lijst`, `Print lijst`, `Voorraad aanpassen`, `Vinkjes wissen`, `Lijst leegmaken`) en onderaan de inklapbare sectie *Al op voorraad — even checken*.
  - Volledige toetsenbordnavigatie (`Tab`, `Enter` om los item toe te voegen, `Escape` en focus-trap in de receptkiezer-drawer).
- **Lege-, laad-, offline- & foutstaten:**
  - **Lege boodschappenlijst:** Warme, uitnodigende lege staat met primaire CTA **`+ Gerecht toevoegen`**, secundaire link **`Naar receptenoverzicht`**, én (als er gepinde recepten zijn) de 1-tik CTA **`Zet mijn X vastgezette recepten op de lijst`**.
  - **Alles in huis / alles afgevinkt:** Heldere bevestiging (*"Alles voor je X gerechten is afgevinkt of staat al op voorraad!"*) met directe knoppen `Vinkjes wissen` en `Lijst leegmaken`.
  - **Offline / Gist-fout:** Lokale `localStorage` blijft 100% direct werken; sync-status in header toont subtiel `Offline` / wachtrij en synct automatisch zodra bereik terugkeert.
  - **Verwijderd recept-ID of verouderde variant in opgeslagen state:** Wordt veilig uitgefilterd / teruggevallen op standaardversie zonder crash (zelfde patroon als `PantryContext` bij `validRecipeIds` en `resolveRecipeVariant`).

---

## 6. Data-, API- & Architectuurimpact

- **Nieuwe datastructuur (`src/utils/shoppingList.ts`):**
  ```ts
  export interface ShoppingListEntry {
    /** Stabiele unieke entry-id (bijv. recept-id of combinatie-sleutel) */
    id: string;
    recipeId: string;
    /** Optionele gekozen variant-id (bijv. "smoky-bbq" voor Sloppy Joes) */
    variantId?: string;
    /** Optionele gekoppelde erbij-recepten (bijv. ["omas-gehaktballen"]) */
    addonIds: string[];
    personen: number;
    addedAt: string;
  }

  export interface ShoppingListCustomItem {
    id: string;
    label: string;
    afdeling: SupermarketSection | 'Overig';
    addedAt: string;
  }

  export interface ShoppingListStorageState {
    version: 1;
    entries: ShoppingListEntry[];
    customItems: ShoppingListCustomItem[];
    /** Afgevinkte boodschappen in de winkel (itemKey -> { checkedAt, quantitySignature }) */
    checkedKeys: string[];
    /** Voorraad-items waar de gebruiker 1-tik "Toch halen" voor heeft gekozen */
    forceBuyKeys: string[];
    updatedAt?: string;
    /** Per-item timestamps & tombstones voor conflictloze Gist-sync (zelfde patroon als pantry.ts & pins.ts) */
    entryUpdatedAt?: Record<string, string>;
    deletedEntryIds?: Record<string, string>;
    customItemUpdatedAt?: Record<string, string>;
    deletedCustomItemIds?: Record<string, string>;
    checkedUpdatedAt?: Record<string, string>;
    forceBuyUpdatedAt?: Record<string, string>;
  }
  ```
- **Hergebruik van bestaande modules (minimale duplicatie):**
  - `src/utils/variants.ts`: `resolveRecipeVariant(recipe, entry.variantId)` voor het exacte ingrediëntenpakket van elke variant.
  - `src/utils/pantry.ts`: `resolveGroceryItemPantry`, `getRecipePantryIds` (voor `Deze lijst` in `PantryDrawer`) en `guessSupermarketSection` (voor eigen losse items).
  - `src/utils/scaling.ts`: `roundCulinaryAmount`, `formatAmount`, `formatUnitForAmount`, `formatEuro`.
  - `src/hooks/useDialogFocusTrap.ts` & `src/hooks/useWakeLock.ts`: hergebruik zonder nieuwe dependencies.
- **State-beheer & Gist-sync (`src/context/PantryContext.tsx` & `src/utils/gistSync.ts`):**
  - `GistFilePayload` krijgt een optioneel veld `shoppingList?: ShoppingListStorageState` (met `schemaVersion: 1` behouden — exact zoals `pins?: PinnedRecipesState` eerder is toegevoegd!).
  - Bestaande Gists zonder `shoppingList` blijven 100% geldig en worden pas verrijkt zodra de gebruiker een gerecht op de lijst zet.
  - `localStorage` sleutel: `receptenboek:v1:shopping-list` (raakt `receptenboek:v1:pantry`, `receptenboek:v1:pins` en `receptenboek:v1:recipe:*` niet).
- **Achterwaartse compatibiliteit:**
  - Geen enkele wijziging aan `data/recepten/*.json`, `index.json` of `scripts/validate-recipes.mjs`.
  - Alle bestaande `PrintCard` 1-A4 kookkaarten blijven onaangeroerd.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright + Vitest)

1. **Functioneel:**
   - Gebruiker kan meerdere gerechten toevoegen vanaf `HomePage`, `RecipeDetailPage` (inclusief actieve variant + gekoppelde `erbij` + personen) én vanaf `/boodschappen`.
   - Op `/boodschappen` kan per gerecht het aantal personen (`1–12`) en (indien aanwezig) de variant aangepast worden; de samengevoegde boodschappenlijst rekent direct live mee.
   - Ingrediënten met hetzelfde canonieke product worden samengevoegd over gerechten heen zonder onnodige splitsing op snijnotities; ongelijke eenheden worden leesbaar gecombineerd (`500 gram + 2 stuks`) zonder rekenfouten.
   - Items in de persoonlijke voorraadkast verschijnen automatisch onder **"Al op voorraad — even checken"** (met totaal benodigde hoeveelheid); wijzigen via `Voorraad aanpassen` (`Deze lijst`) of `Toch halen` werkt direct door.
   - Afvinken op `/boodschappen` past de vaste voorraadkast **niet** aan; als de hoeveelheid van een al afgevinkt item stijgt door een extra gerecht, wordt dit duidelijk zichtbaar en opnieuw opengevinkt.
   - `Kopieer lijst` exporteert alleen nog te halen, niet-afgevinkte items gegroepeerd op supermarktafdeling.
   - (Indien gekozen in V1) Eigen losse items worden automatisch op afdeling geplaatst en meegesynct via de privé GitHub Gist met conflictloze merge.
2. **Mobiele & Desktop UX + Accessibility (Light & Dark mode):**
   - Nul horizontale overflow en nul iOS-zoom (`font-size >= 16px` op inputs/selects) op `360×800`, `390×844`, `1280×768` en `1440×900` — **in het bijzonder de header op `360px` met actieve sync-badge én boodschappen-badge!**
   - Nul `axe-core` critical/serious WCAG 2.1 AA overtredingen op `/boodschappen` (leeg, gevuld, afgevinkt, met receptkiezer-drawer en `PantryDrawer` erop), in zowel light als warme dark mode.
   - Alle interactieve knoppen, checkboxes en kaartacties op mobiel `>= 44×44 px` touch-targets.
   - Bestaande 1-pagina A4-printcheck (`<= 1040px`) op alle 41 recepten + varianten blijft 100% groen.
3. **Tests:**
   - **Vitest (`src/utils/shoppingList.test.ts` + uitbreiding `gistSync.test.ts`):** Samenvoegen over meerdere gerechten met ongelijke `basisPersonen`, varianten, `erbij`, ongelijke eenheden, voorraad-matching, `Toch halen`, oplopende-hoeveelheid re-open check, clipboard-export en conflictloze Gist-merge.
   - **Playwright E2E (`e2e/ux-layout.spec.ts`, `e2e/interactive-ui-walkthrough.spec.ts`, `e2e/visual-audit.spec.ts`):** End-to-end flow (toevoegen vanaf Home + RecipeDetail met variant + erbij → aanpassen op `/boodschappen` → voorraad wijzigen → afvinken → herladen), strenge `360px`/`390px` header- & overflow-audit, light & dark mode `axe-core`, en verse mobile + desktop screenshots voor `ui-ux-reviewer` (`GO`).

---

## 8. Open Beslispunten voor Samen Beoordelen

1. **Plek in de app & navigatie (met oog op `360px` mobiele header):**
   - **Optie A *(Aanbevolen)*:** Volwaardige pagina **`/boodschappen`** met een compacte knop + tellerbadge in de header (icoon+badge op smal mobiel, volledig label op desktop) + optionele snelbalk op `HomePage` zodra er `>= 1` gerecht op je lijst staat.
   - **Optie B:** Een slide-over drawer zoals `PantryDrawer` (blijft op huidige pagina, maar krapper en lastiger in combinatie met `Voorraad aanpassen`).
2. **Omgaan met producten die al op voorraad staan:**
   - **Optie A *(Aanbevolen)*:** Standaard gescheiden in **Nog te halen** (bovenaan) en een ingeklapte sectie **Al op voorraad — even checken (N)** (onderaan) mét opgetelde hoeveelheden én een 1-tik knop **`Toch halen`** als je niet genoeg op voorraad hebt.
   - **Optie B:** Alles in één lijst met `Voorraad`-pil en een handmatige `Verberg voorraad`-knop (net als op de losse receptpagina).
3. **Eigen losse supermarkt-items (bijv. *"WC-papier"*, *"Bier"*, *"Appels"*) direct in V1?**
   - **Optie A *(Aanbevolen)*:** **Ja, direct meenemen in V1** (met automatische afdelingsherkenning + `Overig` voor non-food).
   - **Optie B:** Alleen recept-ingrediënten in V1; losse items parkeren naar V2.
4. **Direct meesynchroniseren via je bestaande privé GitHub Gist?**
   - **Optie A *(Aanbevolen)*:** **Ja, direct meenemen in V1** (in dezelfde Gist naast voorraad & pins, 100% achterwaarts compatibel — thuis plannen op laptop, direct winkelen op telefoon).
   - **Optie B:** Eerst alleen lokaal (`localStorage`) + `Kopieer lijst`, Gist-sync later in V2.
5. **Welke Quick Wins uit sectie 4 wil je direct aanvinken voor V1?**
   - Aanbevolen pakket: **`+ Lijst`-knop op `HomePage`-kaarten én `RecipeDetailPage`**, **1-tik *"Zet vastgezette recepten op lijst"* bij lege staat**, **`Scherm aan` (`useWakeLock`) op `/boodschappen`**, en **subtiele bron-tags per ingrediënt**. *(Extra keuze: ook direct inktvriendelijk `Print boodschappenlijst` meenemen in V1 of parkeren voor V2?)*
