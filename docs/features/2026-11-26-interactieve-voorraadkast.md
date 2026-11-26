# Feature Brief: Interactieve Voorraadkast & Recept-voorraad

- **Datum:** 2026-11-26
- **Status:** Opgeleverd (V1 — akkoord op aanbevolen opties + alle V1 Quick Wins & consistentie-updates, `ui-ux-reviewer` verdict: `GO`)
- **Impactniveau:** Groot / Workflow- & state-uitbreiding (app-breed)
- **Release- / migratie-impact:** Alleen frontend + `localStorage` (`receptenboek:v1:pantry`) — bestaande recept-JSON's (`data/recepten/*.json`) en `validate-recipes.mjs` blijven 100% achterwaarts compatibel.

---

## 1. Samenvatting & Doel

- **Kernvraag van gebruiker:**
  1. De voorraadkast interactief maken: ingrediënten **aan en uit** kunnen zetten zodat alleen actieve voorraad meetelt als **"gratis" (€ 0)**.
  2. Een **zoekbalk** toevoegen in de Voorraad-drawer én de lijst flink **uitbreiden met meer ingrediënten** (ook vlees, koelkast, vriezer, groente en veelgebruikte kruiden/sauzen).
  3. Op een **receptpagina** kunnen aangeven dat je een ingrediënt al hebt liggen (via afvinken in de boodschappenlijst), **zonder dat het ingrediënt verdwijnt** en **zonder dat het blijvend als "op voorraad" wordt opgeslagen** (omdat je vaak precies genoeg hebt voor dít gerecht en het de volgende keer gewoon weer moet kopen).

- **Gebruikersprobleem:**
  - Nu is de Voorraad-drawer een statische leeslijst van 22 standaardproducten en staat `inVoorraad` vastgebakken in elk JSON-recept. Als je eieren op zijn, telt de app ze toch als gratis; en als je nog een pak kipdijfilet of rookworst in de vriezer/koelkast hebt liggen, zie je dat niet terug in de kosten of het boodschappenlijstje.
  - Op een receptpagina is het verschil tussen *"heb ik eenmalig al liggen voor vanavond"* en *"staat vast bij mij op voorraad"* nog niet expliciet uitgewerkt in de kosten- en tellersamenvatting.

- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`390×844`, in de keuken of supermarkt, één hand):* Snel de koelkast/vriezer nakijken via de Voorraad-drawer (zoeken op `"kip"` of `"eieren"`, met één tik aan/uit), daarna op het recept eenmalig afvinken wat je vandaag al in huis hebt liggen zonder dat je kooklijst verdwijnt, en met één tik de resterende boodschappen kopiëren.
  - *Desktop (`1440×900` & `1280×768`, weekplanning & printkaart):* Voorraad bijwerken met toetsenbord + zoekbalk, op het overzicht direct zien welke gerechten het minst bij te halen vragen, en een schone 1-pagina A4-printkaart afdrukken afgestemd op jouw echte voorraad.

---

## 2. UX-Advies: Twee Duidelijk Gescheiden Staten (Het Beste Model)

Je raakt precies de belangrijkste UX-valkuil van voorraad-apps: **eenmalig al in huis hebben voor dít recept** vs. **blijvend op voorraad hebben voor álle recepten**. Als een simpel vinkje in een recept je globale voorraad zou wijzigen, raakt je voorraadkast binnen een week vervuild met eenmalige restjes (*"ik had nog 1 rookworst, maar volgende week niet meer"*).

**Aanbevolen UX-model (2 heldere lagen + 1 slimme brug):**

| Laag | Betekenis | Waar bedien je dit? | Effect op boodschappenlijst | Effect op kosten & andere recepten |
| :--- | :--- | :--- | :--- | :--- |
| **1. Recept-vinkje (Eenmalig)** | *"Heb ik al liggen voor dít recept / zit in mijn mandje"* | Checkbox op elke boodschappenregel in het recept | **Blijft altijd zichtbaar** (rustig doorgestreept, verdwijnt nooit). Met 1 tik weer uit te zetten of via `Reset lijst`. | Telt direct als **€ 0 voor dít recept** en wordt overgeslagen bij `Kopieer lijst`. **Verandert je vaste voorraadkast NIET.** |
| **2. Mijn Voorraadkast (Blijvend)** | *"Staat op voorraad in mijn kast, koelkast of vriezer"* | De **Voorraad-drawer** (zoekbaar, aan/uit per ingrediënt) | Krijgt automatisch de `Voorraad`-pil en reageert op `Verberg voorraad (X)`. | Telt direct als **€ 0 over álle recepten** (overzichtskaarten, receptpagina, samengestelde maaltijd, bijgerechtkiezer, kopiëren en printkaart). |
| **Brug op de receptpagina** | *"Wacht, mijn eieren zijn op"* of *"Die fles sesamolie staat nu vast in de kast"* | Knop **`Voorraad aanpassen`** naast `Verberg voorraad`, die de Voorraad-drawer opent **voorgefilterd op de ingrediënten van dít recept** | De regel zelf blijft 1 groot, foutloos tikvlak voor het eenmalige recept-vinkje — geen gedoe met twee kleine knopjes naast elkaar op een smal mobiel scherm. | 1 tik op de schakelaar in de drawer werkt direct je vaste voorraad bij over de hele app. |

> **Waarom deze brug beter werkt dan een 2e knopje op elke boodschappenregel:**
> Op een telefoonscherm van `390 px` heeft elke boodschappenregel al een checkbox, hoeveelheid, ingrediëntnaam, evt. bereidingsnotitie en `Voorraad`-pil. Een tweede interactieve knop van `44×44 px` op elke regel vreet ruimte weg en leidt met natte handen tot mis-tikken. Met de recept-checkbox als 100% eenduidig *"al geregeld voor dit recept"* + één `Voorraad aanpassen`-knop (voorgefilterd op dit recept) blijft de lijst rustig, snel en glashelder. *(Zie Open Beslispunt 1 als je tóch liever direct op elke regel een voorraad-knop wilt.)*

---

## 3. Must-Have Scope (V1)

### A. Interactieve, zoekbare Voorraad-drawer (`PantryDrawer`)
- [x] **Zoekbalk met wis-knop (`×`):** Direct filteren op ingrediëntnaam of synoniem (bijv. zoeken op `"kip"`, `"gehakt"`, `"ui"`, `"boter"`, `"room"`), in exact dezelfde stijl als de zoekbalk op `HomePage` en `AddOnPickerDrawer` (op desktop direct focus in zoekbalk; op mobiel/touch geen automatisch opspringend toetsenbord).
- [x] **Aan/uit-schakelaars per ingrediënt:** Elke rij is een toegankelijke toggle (`>= 44×44 px`) die direct opslaat in `localStorage` (`receptenboek:v1:pantry`) en live de hele app bijwerkt.
- [x] **Uitgebreide ingrediëntencatalogus (gegroepeerd per afdeling):**
  - Alle **22 standaard voorraadkast-producten** staan standaard **AAN** (gemarkeerd als *Standaard*), maar kunnen nu gewoon **UIT** worden gezet als iets op is (bijv. eieren, melk, uien, roomboter).
  - **Ruime uitbreiding** met veelvoorkomende ingrediënten (standaard **UIT**), onder andere:
    - *Vleeswaren & Gevogelte:* kipdijfilet, kipfilet, kippenpoten, rundergehakt, half-om-half gehakt, rookworst, spekreepjes, ontbijtspek, ham, varkenshaas, sucuk, soepballetjes.
    - *Zuivel & Koeling:* roomboter, eieren, melk, karnemelk, slagroom, zure room, verse roomkaas, geraspte mozzarella, taartdeeg.
    - *Vers (Groente & Fruit):* uien, knoflook, rode ui, bosui, aardappelen, winterpeen/wortels, bleekselderij, rode/groene paprika, komkommer, tomaten, champignons, prei, verse gember, verse kruiden (peterselie, tijm, basilicum, dille), soepgroente, sla, kimchi.
    - *Kruidenierswaren & Bakkerij:* alle basisoliën/kruiden + gerookt paprikapoeder, komijn, koriander, cayenne, gemberpoeder, laurier, kruidnagel, baking soda, bakpoeder, rijst, noedels, vermicelli, tomatenblokjes/passata, boterbonen/witte bonen, sesamolie, gochujang, mayonaise, paneermeel, panko, cacaopoeder, vanille-extract, bruine suiker, witte bollen.
    - *Diepvries:* doperwten (en ruimte voor extra vriezer-items).
  - **Automatische aanvulling uit recepten:** Elk ingrediënt uit huidige en toekomstige `data/recepten/*.json`-bestanden dat nog niet via een alias aan een catalogus-item gekoppeld is, wordt automatisch als togglebaar item toegevoegd in de juiste supermarktafdeling.
- [x] **Slimme normalisatie / alias-koppeling:** Variantnamen in recepten koppelen netjes aan één herkenbaar voorraad-item, zodat je in de Voorraad-drawer niet 4 losse varianten ziet. Voorbeelden uit de huidige 18 recepten:
  - `kipdijfilet`, `kippendijfilet`, `kipdijfilet blokjes` → **Kipdijfilet**
  - `Gelderse rookworst`, `stevige rookworst` → **Rookworst**
  - `ei`, `eieren`, `eieren (cheesecake)`, `eieren (chocoladecake)` → **Eieren**
  - `roomboter`, `ongezouten roomboter`, `Roomboter om in te bakken` → **Roomboter**
  - `ui`, `uien` → **Uien** (terwijl `rode ui` en `bosui` bewust apart blijven!)
  - `teentje knoflook`, `teentjes knoflook` → **Knoflook** (apart van `knoflookpoeder`!)
  - `Zout en versgemalen zwarte peper`, `Peper en zout naar smaak` → gekoppeld aan **Zout** & **Zwarte peper**
  - `olijfolie`, `Olijfolie om te bakken` → **Olijfolie**
  - `bloem`, `tarwebloem`, `Bloem om te paneren` → **Bloem**
  - `langkorrelrijst`, `langkorrelige witte rijst` → **Witte rijst**
  - `kruimige aardappelen`, `kruimige aardappels` → **Aardappelen (kruimig)**
- [x] **Snelfilters & reset in de Voorraad-drawer:**
  - Compacte filterchips: `Alle` · `Op voorraad (X)` · `Niet in huis (Y)`.
  - Knop `Standaard 22 herstellen` wanneer je voorraad afwijkt van de standaardinstelling (met directe terugkoppeling).

### B. Eerlijke, dynamische "Gratis (€ 0)" & Extra-kostenberekening
Omdat recept-JSON's één totaalbedrag `extraKostenSchatting` opslaan (berekend op de 22 standaardproducten) in plaats van losse prijzen per ingrediënt, berekenen we de live kosten slim en transparant op basis van **realistische NL supermarkt-verpakkingsgewichten** per catalogus-item/afdeling (bijv. vlees/kip ~€ 5,50, rookworst ~€ 3,50, eieren ~€ 2,75, roomboter ~€ 2,50, groente ~€ 1,50):
- [x] **Standaard 22 aan = 100% exact de bekende `extraKostenSchatting`** uit het recept (geen verrassingen of verschuivingen).
- [x] **Extra ingrediënt op voorraad óf afgevinkt op dit recept:** Het aandeel van dat ingrediënt wordt proportioneel van `extraKostenSchatting` afgehaald (duur item zoals `rundergehakt` of `kipdijfilet` geeft dus een duidelijk grotere daling dan een `bosui`).
- [x] **Alle benodigde ingrediënten op voorraad of afgevinkt (`0 nog te halen`):** Toont exact **`€ 0,00`** (*"Alles in huis"*).
- [x] **Standaard voorraadproduct uitgezet (bijv. eieren zijn op):** Telt de realistische winkelverpakking (~€ 2,75) eerlijk bij de geschatte extra kosten op.

### C. Receptpagina: Afvinken = "Al in huis / gepakt voor dít recept"
- [x] **Blijft altijd zichtbaar:** Afgevinkte ingrediënten worden netjes doorgestreept (met WCAG AA contrast ≥ 4.5:1) en verdwijnen nooit uit de lijst.
- [x] **Raakt globale voorraad niet:** Afvinken blijft strikt gekoppeld aan dít recept in `receptenboek:v1:recipe:<id>`.
- [x] **Duidelijke teller & live kosten:** De boodschappen-header en recept-metabalk laten direct zien hoeveel items nog echt gehaald moeten worden (bijv. `Nog 3 te halen` / `Alles in huis`) en rekenen afgevinkte items direct mee als € 0 voor deze kookbeurt (met subtiele aanduiding als je kosten lager uitvallen dan het basisrecept).
- [x] **`Kopieer lijst`:** Slaat automatisch zowel items uit je vaste voorraad áls de eenmalig afgevinkte items over, zodat je boodschappenbriefje 100% schoon is.
- [x] **Korte hulptekst onder de boodschappen-actiebalk (subtiel, 1 regel):** Bijv. *"Vink af wat je vandaag al hebt (blijft staan voor het koken, verandert je vaste voorraad niet)."*

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Alle plekken in de codebase waar voorraad, kosten of te-halen tellers voorkomen en die direct mee moeten bewegen met jouw persoonlijke voorraad:*
- [x] **`Header.tsx` (`Voorraad`-knop):** Toon live het aantal actieve producten — bijv. `Voorraad (22)` in plaats van het vaste label `Voorraad (€0)` — zodat je altijd ziet of je voorraad is aangepast.
- [x] **`HomePage.tsx` (Receptkaarten):** Bereken `X te halen · Y totaal` en `~€ X,XX extra` per receptkaart live vanuit jouw persoonlijke voorraad (met een opvallende `Alles in huis · € 0,00` status wanneer `X === 0`).
- [x] **`AddOnPickerDrawer.tsx` (Bijgerechtkiezer):** Laat ook bij elk kiesbaar bijgerecht de live geschatte extra kosten / `Alles in huis` zien o.b.v. jouw huidige voorraad (bijv. als je `rookworst` al op voorraad hebt gezet).
- [x] **`RecipeDetailPage.tsx` + `compose.ts` (Samengestelde maaltijden):** Laat de dynamische voorraad én de live kostenberekening ook naadloos werken voor samengestelde gerechten (zoals *Hutspot + Oma's Gehaktballen*).
- [x] **`PrintCard.tsx` & `PrintPreviewModal.tsx`:** Laat `Verberg voorraad (X)` op het A4-printvoorbeeld en de A4-printkaart automatisch jouw actuele persoonlijke voorraad gebruiken (terwijl eenmalige recept-vinkjes de printkaart bewust **niet** leegmaken, zodat je op papier altijd alle ingrediënten en hoeveelheden ziet tijdens het koken).

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [x] **Contextuele filterchip `"Alleen dit recept (X)"` in de Voorraad-drawer + knop `Voorraad aanpassen` op de receptpagina:** Wanneer je de Voorraad-drawer opent vanaf een receptpagina (of via de knop boven de boodschappenlijst), zie je direct een filterchip voor alleen de ingrediënten van dat recept (incl. gekoppelde bijgerechten). Zo zet je in 2 seconden *"eieren uit"* of *"kipdijfilet aan"* zonder te hoeven zoeken.
- [x] **Snelfilter / sortering op `HomePage` ("Wat kan ik bijna zo koken?"):** Een compacte toggle/chip `Sorteer op: Standaard / Minste te halen` (of filterchip `≤ 3 te halen`) op de homepage, zodat je direct bovenaan ziet welke gerechten het best matchen met wat er nu in je koelkast/vriezer ligt.
- [x] **Eigen los ingrediënt toevoegen in de Voorraad-drawer:** Als je zoekt op iets dat nog niet in de lijst staat (bijv. `"zalmfilet"` of `"crème fraîche"`), verschijnt er in de lege zoekstaat direct een knop `+ Voeg "<zoekterm>" toe aan mijn voorraad` (opgeslagen in `localStorage`).

### Logische vervolgstappen (V2 / Later)
- [ ] **Voorraad-presets / "Net boodschappen gedaan":** Snelknoppen om bijv. een groep koelkast-items of favorieten in één keer aan/uit te zetten.
- [ ] **"Gekookt! Verwijder verbruikte versproducten"-check:** Na het afronden van de laatste bereidingsstap optioneel vragen of je aangezette vers/vlees-voorraad (zoals `kipdijfilet` of `rookworst`) weer wilt uitzetten omdat het op is.
- [ ] **Inklapbare mobiele filterbalk op `HomePage`:** Nu er 18 recepten zijn (en er straks mogelijk een sorteerkiezer bijkomt), op mobiel `< 680 px` de uitgebreide filterchips achter een nette `Filters (X)` toggle plaatsen voor sneller overzicht.
- [ ] **Export / Import van je voorraad & receptstatus (JSON-back-up):** Handig als je op zowel telefoon als desktop je voorraad wilt overzetten (aangezien de statische PWA nu puur `localStorage` per apparaat gebruikt).

### Bewust Buiten Scope (V1)
- **Exacte grammen/hoeveelheden bijhouden in de voorraadkast** (bijv. *"nog 340 gram bloem en 2 eieren"*): Dat vraagt continu voorraad-administratie na elke maaltijd en werkt in de praktijk juist vertragend. Aan/uit per ingrediënt + eenmalig recept-vinkje is veel sneller en betrouwbaarder.
- **Live supermarktprijzen ophalen via externe API (AH/Jumbo):** Deze app is bewust een snelle, offline-vriendelijke statische PWA zonder backend of externe API-afhankelijkheden.
- **Cloud-sync tussen apparaten:** Blijft lokaal in `localStorage` per browser/apparaat (eventueel later via V2 export/import).

---

## 5. UX- & Schermimpact (Mobiel & Desktop)

- **Routes / Navigatie:** Geen nieuwe routes nodig. De bestaande `PantryDrawer` (bereikbaar vanuit de vaste `Header` én optioneel vanaf de receptpagina) wordt geüpgraded tot interactieve voorraadkast.
- **Mobiel (`390×844`):**
  - Zoekbalk + filterchips blijven bovenaan de drawer sticky (zodat je tijdens het scrollen door vlees/zuivel/kruiden altijd direct kunt zoeken of wisselen naar `Op voorraad`).
  - Elke ingrediënt-toggle heeft minimaal `44×44 px` tikhoogte, `min-width: 0` en goede tekstafbreking (geen horizontale overflow).
  - Op `pointer: coarse` (mobiel/tablet) krijgt bij openen de sluitknop of drawer-header focus in plaats van het zoekveld, zodat het virtuele toetsenbord het overzicht niet bedekt.
  - Boodschappenregels op de receptpagina blijven 1 enkel groot tikvlak (`>= 44 px`), met heldere status-badges zonder te krappe zij-aan-zij knoppen.
- **Desktop (`1440×900` & `1280×768`):**
  - Drawer breedte iets ruimer indien nodig (`min(480px, 100vw)`), 1-koloms of overzichtelijke toggle-rijen met supermarkt-sectiekopjes en live teller per sectie.
  - Direct typen in de zoekbalk na openen van de drawer (`initialFocusRef = searchRef` op desktop), volledige `Tab`/`Shift+Tab`/`Escape` focus-trap via het bestaande `useDialogFocusTrap`.
- **Lege- & foutstaten:**
  - *Geen zoekresultaten in Voorraad-drawer:* Duidelijke lege staat met knop `Zoekterm wissen` (en bij V1 Quick Win: `+ Voeg "<zoekterm>" toe aan voorraad`).
  - *Alle standaardproducten uitgezet:* Nette melding `0 items op voorraad` met knop `Standaard 22 herstellen`.
  - *Privémodus / `localStorage` geblokkeerd:* Valt veilig terug op in-memory state (standaard 22 aan), zonder JS-fouten.

---

## 6. Data-, API- & Architectuurimpact

- **Nieuwe module `src/utils/pantry.ts` + `src/context/PantryContext.tsx`:**
  - `PANTRY_CATALOG`: Gecureerde lijst (~65–80 veelvoorkomende Nederlandse keuken-, koelkast-, vriezer- en vleesproducten) met:
    - `id` (stabiele slug, bijv. `'kipdijfilet'`, `'eieren'`, `'rookworst'`, `'ui'`)
    - `label` (weergavenaam, bijv. `'Kipdijfilet'`, `'Rookworst'`, `'Uien'`)
    - `afdeling` (`SupermarketSection`, in vertrouwde winkelloopvolgorde)
    - `defaultInPantry: boolean` (`true` voor de 22 standaard voorraadkast-items, `false` voor de rest)
    - `aliases: string[]` (genormaliseerde matchers op ingrediëntnamen uit `data/recepten/*.json`)
    - `estimatedPackPrice: number` (realistische NL winkelverpakking-richtprijs voor gewogen kostenberekening)
  - Automatische extensie vanuit `getAllRecipes()`: alle ingrediënten in recepten die niet op een catalogus-alias matchen, krijgen deterministisch een extra catalogus-entry (`defaultInPantry: item.inVoorraad`, afdeling uit het recept, fallback-richtprijs per afdeling).
  - Pure helperfuncties:
    - `resolveIngredientPantryState(item, pantryState)` → `{ isInPantry, pantryItemId }`
    - `calculateDynamicRecipeCost(recipe, pantryState, checkedKeys?)` → `{ estimatedCost, baseCost, toBuyCount, pantryCount, checkedToBuyCount, totalCount, isAdjusted }`
- **Lokale opslag (`receptenboek:v1:pantry`):**
  - Delta-structuur: `{ version: 1, addedIds: string[], removedDefaultIds: string[], customItems?: Array<{ id: string; label: string; afdeling: SupermarketSection }> }`.
  - **Voordeel:** Bestaande gebruikerskeuzes blijven altijd behouden als we later nieuwe recepten of catalogus-ingrediënten toevoegen.
- **Achterwaartse compatibiliteit:**
  - `data/recepten/*.json` en `scripts/validate-recipes.mjs` blijven **volledig ongewijzigd**.
  - Bestaande `receptenboek:v1:recipe:<id>` opslag blijft 100% compatibel.
  - `composeMeal(...)` krijgt een optionele parameter `pantryState` (default = standaard 22), zodat bestaande unit tests blijven werken en uitgebreid worden met nieuwe pantry-scenario's.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)

1. **Functioneel:**
   - Gebruiker kan in de Voorraad-drawer zoeken (met `×` wis-knop), filteren (`Alle` / `Op voorraad` / `Niet in huis` / optioneel `Alleen dit recept`), items (incl. vlees & standaardproducten) aan- en uitzetten, en resetten naar de standaard 22.
   - Aanzetten van bijv. `Kipdijfilet` of `Rookworst` markeert dat ingrediënt direct als `Voorraad` (€ 0) op alle relevante recepten, verlaagt de extra-kostenschatting en werkt `HomePage` (`X te halen`), `Kopieer lijst` en `PrintCard` direct bij.
   - Uitzetten van een standaardproduct (bijv. `Eieren`) haalt de `Voorraad`-pil overal weg en verhoogt de extra-kostenschatting eerlijk.
   - Afvinken van een ingrediënt op een receptpagina streept het netjes door (haalt het **niet** weg), verlaagt de resterende kosten en `Nog te halen`-teller voor **dít recept**, slaat het over bij `Kopieer lijst`, en verandert de globale voorraadkast **niet**.
   - Alle voorraadkeuzes blijven behouden na paginaherlading (`localStorage`).
2. **Mobiele & Desktop UX + Accessibility:**
   - Nul horizontale overflow op `390×844`, `1440×900` en `1280×768` (ook met open Voorraad-drawer en lange ingrediëntnamen).
   - Nul `axe-core` critical/serious WCAG 2.1 AA fouten (inclusief open interactieve Voorraad-drawer, zoekresultaten en afgevinkte receptregels).
   - Alle toggle-rijen, filterchips en knoppen hebben touch-targets `>= 44×44 px` en volledige focus-trap (`Tab` / `Escape`).
   - Alle 18 recepten + 3 samengestelde maaltijden blijven onder `@media print` op exact **1 enkele A4-pagina** (`<= 1040 px`).
3. **Tests:**
   - Vitest unit tests (`src/utils/pantry.test.ts` + uitbreiding `compose.test.ts`) voor alias-matching (enkelvoud/meervoud, varianten zoals `kipdijfilet`/`kippendijfilet`, `ui` vs. `rode ui`, `knoflook` vs. `knoflookpoeder`), delta-opslag, kostenberekening (`€ 0,00` bij 0 te halen, daling bij extra voorraad, stijging bij uitgezet standaarditem) en recept-lokaal afvinken zonder globale voorraad-mutatie.
   - Playwright E2E-uitbreiding in `e2e/interactive-ui-walkthrough.spec.ts`, `e2e/ux-layout.spec.ts` en `e2e/visual-audit.spec.ts` + volledige screenshot-beoordeling door `ui-ux-reviewer`.

---

## 8. Open Beslispunten voor Samen Beoordelen

1. **Bediening vaste voorraad vanaf een receptpagina:**
   - **Optie A *(Aanbevolen)*:** Op de boodschappenlijst is elke regel 100% eenduidig het **eenmalige recept-vinkje** ("al in huis voor dit recept", blijft staan, verandert je vaste voorraad niet). Direct erboven staat een knop **`Voorraad aanpassen`** die de Voorraad-drawer opent voorgefilterd op de ingrediënten van dít recept.
   - **Optie B:** Naast het eenmalige recept-vinkje komt óók op elke boodschappenregel rechts een klikbare `Voorraad`-toggleknop om met 1 tik je globale voorraad aan/uit te zetten.
2. **Dynamische extra kosten (`€`):**
   - **Optie A *(Aanbevolen)*:** Gewogen richtprijzen (NL winkelverpakkingen) per ingrediënt/afdeling, zodat aanzetten van vlees een realistische grote daling geeft, uitzetten van eieren eerlijk ~€ 2,75 optelt, en 0 te halen altijd `€ 0,00 (alles in huis)` toont — terwijl de standaard 22 precies de huidige receptbedragen behouden.
   - **Optie B:** Geen geschatte euro-herberekening bij gedeeltelijke voorraad; alleen `€ 0,00` bij alles in huis en verder vooral sturen op de teller `Nog X te halen`.
3. **Welke extra's uit sectie 4 wil je direct in V1 meenemen?**
   - Consistentie-scan: `Header`-teller, `HomePage`-kaarten, `AddOnPickerDrawer`, samengestelde maaltijden & `PrintCard` *(allemaal sterk aanbevolen)*.
   - Quick Win 1: `Voorraad aanpassen` + chip `Alleen dit recept` in de Voorraad-drawer *(sterk aanbevolen)*.
   - Quick Win 2: Sortering/filter `Minste te halen` op `HomePage`.
   - Quick Win 3: `+ Eigen ingrediënt toevoegen` als een zoekterm nog niet in de voorraadlijst staat.
