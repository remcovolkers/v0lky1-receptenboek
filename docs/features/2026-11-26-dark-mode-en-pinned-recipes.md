# Feature Brief: Warme Dark Mode & Vastgezette (Pinned) Recepten

- **Datum:** 2026-11-26
- **Status:** Geïmplementeerd (V1 + Gist-sync voor pins + alle Quick Wins)
- **Impactniveau:** Workflow- & UX-uitbreiding (app-breed thema + vastzetten over overzicht, detail, picker & optioneel cloud-sync)
- **Release- / migratie-impact:** Alleen frontend (CSS design tokens + `localStorage` + optionele achterwaarts-compatibele uitbreiding op bestaande GitHub Gist sync)

---

## 1. Samenvatting & Doel
- **Kernvraag van gebruiker:**
  1. Een **dark mode** die 's avonds in de keuken of op de bank prettig voor de ogen is.
  2. **Pinned recipes** (vastgezette recepten) die altijd bovenaan het receptenoverzicht blijven staan.
- **Gebruikersprobleem:**
  - De warme lichte crèmekleur (`#faf6f0`) is overdag heel fris, maar 's avonds op een telefoonscherm in een gedimde keuken of op de bank te fel.
  - Met inmiddels **39 recepten** moet je voor je favoriete weekrecepten of de 2–3 gerechten die je deze week wilt koken telkens scrollen of zoeken.
- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`390×844`, 's avonds in de keuken / op de bank):* Met 1 tik wisselen tussen licht/donker (of automatisch meebewegen met telefoon-systeemthema), zonder felle witte flits bij openen van de PWA; met 1 tik een recept vastpinnen op de kaart of vanuit het geopende recept.
  - *Desktop (`1440×900` & `1280×768`, weekplanning):* 2–3 weekrecepten vastpinnen zodat ze direct bovenaan het grid staan (en via je Gist-sync direct ook op je telefoon bovenaan verschijnen).

---

## 2. Gebruikersverhalen & Kernflows
1. **Avondmodus zonder felle flits:** Als gebruiker wil ik kunnen schakelen tussen *Licht*, *Donker* en *Systeem* (automatisch meebewegen met iOS/Android/Windows), waarbij mijn keuze wordt onthouden en de app bij openen direct donker start zonder witte flits.
2. **Warm culinair donker palet & leesbare print:** Als ik dark mode aan heb, wil ik een warm espresso-/houtskoolpalet met hoog contrast (WCAG 2.1 AA), terwijl mijn **A4-printkaart** (en het papier in *A4-voorbeeld*) altijd strak zwart-op-wit blijft voor de printer.
3. **Recepten vastzetten & altijd bovenaan:** Als gebruiker wil ik recepten met één tik kunnen vastzetten (pinnen) en losmaken, zodat mijn favorieten of weekmenu altijd direct bovenaan het overzicht staan.
4. **Pinnen vanaf elk logisch moment:** Of ik nu door het overzicht blader of een recept open heb staan in de keuken, ik wil direct kunnen pinnen/unpinnen en direct visuele bevestiging zien.

---

## 3. Must-Have Scope (V1)
- [ ] **Warm culinair Dark Mode kleurenpalet (`src/styles/tokens.css` & `global.css`):**
  - Diep warm houtskool-canvas (`#161311`), kaartoppervlak (`#201c19`), subtiele vlakken (`#2a2420`), helder crème-inkt (`#f5efe6`) en getoetste terracotta/groen/amber/rood accenten (allemaal `>= 4.5:1` / WCAG 2.1 AA!).
  - Alle resterende hardcoded licht-kleuren in `global.css` (header-blur, scroll-fades op categorie-/filterchips, switch-track, hover-tinten) omzetten naar semantische CSS-variabelen.
  - **Print-invariant:** `@media print` en het A4-papier in `PrintPreviewModal` blijven altijd helder wit met donkere inkt; de koppel-QR-code behoudt altijd een wit kader voor betrouwbaar scannen.
- [ ] **Zero-flash initialisatie (`index.html` + `src/context/ThemeContext.tsx`):**
  - Klein inline script in `<head>` leest `localStorage` (`receptenboek:v1:theme`) of `prefers-color-scheme: dark` vóór React mount → 0 ms witte flits bij openen van de PWA 's avonds.
  - Dynamische update van `<meta name="theme-color">` zodat de mobiele statusbalk mee-kleurt.
- [ ] **Thema-schakelaar in `Header.tsx`:**
  - Compacte `>= 44×44 px` icoonknop in de header naast `Voorraad (22)` (past ruim op `390px` mobiel zonder de titel of voorraadknop te verdringen).
- [ ] **Pinned Recipes state & sortering (`src/utils/pins.ts` + `HomePage.tsx`):**
  - Lokale opslag in `localStorage` (`receptenboek:v1:pins`) met `pinnedIds` + per-recept timestamps (`itemUpdatedAt`) zodat volgorde/sync conflictloos werkt.
  - Vastgezette recepten staan **altijd bovenaan** het receptenoverzicht (met een duidelijke warme pin-badge & subtiele accentrand op de kaart).
  - **Geldige toegankelijke HTML op receptkaarten:** Pin-knop (`>= 44×44 px`, `aria-pressed`) ligt als sibling naast de `<Link>` (nooit een `<button>` genest in een `<a>`!).

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Andere schermen/onderdelen waar ditzelfde patroon voorkomt en waar dit direct logisch aansluit:*
- [ ] **[Receptdetailpagina (`src/pages/RecipeDetailPage.tsx`)]:** Voeg een **Vastzetten / Vastgezet**-knop toe in de `action-toolbar` (naast *Print A4*, *Voorbeeld* en *Scherm aan*), zodat je een recept dat je net hebt bekeken of gekookt direct met 1 tik kunt pinnen zonder terug te hoeven naar het overzicht.
- [ ] **[Recept erbij combineren (`src/components/AddOnPickerDrawer.tsx`)]:** Als je een bijgerecht hebt vastgezet (bijv. *Frisse Zoetzure Komkommersla*), krijgt dat een subtiel pin-icoon en sorteert het boven niet-gepinde bijgerechten (direct onder aanbevolen koppelingen).
- [ ] **[Private GitHub Gist Cloud-Sync (`src/utils/gistSync.ts` & `PantryContext.tsx`)]:** We hebben nét cloud-sync via een privé-Gist gebouwd! Door `pinnedIds` + per-item timestamps achterwaarts-compatibel mee te nemen in dezelfde privé-Gist (`receptenboek-voorraad.json`), verschijnen recepten die je op je laptop vastpint voor deze week **automatisch ook bovenaan op je telefoon**.

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [ ] **3-standen thema (*Systeem* / *Licht* / *Donker*) of slimme 1-tik toggle:** Standaard volgt de app je telefoon/laptop (`prefers-color-scheme`); zodra je op de knop tikt wissel je direct naar Donker of Licht (met duidelijke tooltip/status, zodat 's avonds 1 tik genoeg is).
- [ ] **Snelfilterchip "Vastgezet (N)" op `HomePage` (alleen zichtbaar als je ≥ 1 pin hebt):** Op de `Type`-filterrij (naast *Alle*, *Maaltijden*, *Erbij*) verschijnt zodra je iets vastpint automatisch een chip `Vastgezet (3)` — ideaal als weekmenu-weergave!
- [ ] **Cloud-sync voor pinned recipes via bestaande GitHub Gist:** Zonder extra setup of nieuwe Gist: als je Gist-sync al aan hebt staan, synchroniseren je vastgezette recepten direct conflictloos mee tussen laptop en telefoon.

### Logische vervolgstappen (V2 / Later)
- [ ] **Meerdere collecties / "Deze week koken" vs. "Favorieten":** Onderscheid maken tussen permanente favorieten en een tijdelijke weekplanning (bijv. met gezamenlijke weekboodschappenlijst).
- [ ] **Volgorde van gepinde recepten handmatig herschikken (drag & drop / omhoog-omlaag).**

### Bewust Buiten Scope (V1)
- **Geen custom kleurenthema's / accentkiezer:** Eén zorgvuldig op WCAG 2.1 AA getoetst warm donker palet naast het warme lichte palet.
- **Geen donkere printkaarten:** Print blijft bewust altijd inktvriendelijk zwart-op-wit.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)
- **Routes / Navigatie:** Geen nieuwe routes; optionele URL-filter `?rol=vastgezet` wanneer de *Vastgezet*-chip gekozen is.
- **Mobiel (`390×844`):**
  - Header op `390px`: Merklogo (`Receptenboek`) links + rechts een compacte knoppengroep met `[Maan/Zon 44×44]` + `[Voorraad (22)]`. Getest op 0 overflow en nul tekst-afbreking.
  - Pin-knop op elke receptkaart rechtsboven (of in de kaart-header) met minimaal `44×44 px` klikvlak zodat je op je telefoon niet per ongeluk de kaart opent als je wilt pinnen.
- **Desktop (`1440×900` & `1280×768`):**
  - Duidelijke hover- en focus-visible-staten in zowel licht als donker thema.
  - Gepinde kaarten krijgen een subtiele terracotta pin-indicator + lichte accentrand zodat het direct opvalt wat vaststaat.
- **Lege-, laad- & foutstaten:**
  - 0 gepinde recepten → geen lege "Vastgezet"-balk, geen rommel; de app oogt exact zo rustig als nu.
  - Als je op *Vastgezet* filtert en de laatste pin losmaakt → nette lege staat met 1-klik *"Alle recepten tonen"*.

---

## 6. Data-, API- & Architectuurimpact
- **Thema (`src/utils/theme.ts`):**
  - `localStorage` key `receptenboek:v1:theme` met waarden `'system' | 'light' | 'dark'`.
  - Zet `data-theme="dark" | "light"` + `color-scheme` op `document.documentElement`.
- **Pinned recipes (`src/utils/pins.ts`):**
  - `localStorage` key `receptenboek:v1:pins`:
    `{ version: 1, pinnedIds: string[], updatedAt?: string, itemUpdatedAt?: Record<string, string> }`.
  - Pure merge-functie `mergePinnedStates(local, remote)` (identiek aan het item-level LWW-patroon van de voorraadkast!).
- **GitHub Gist payload (`src/utils/gistSync.ts`):**
  - Optioneel top-level veld `pins?: PinnedRecipesState` naast `pantry` in `receptenboek-voorraad.json`.
  - 100% achterwaarts compatibel: oudere Gist-bestanden zonder `pins` blijven foutloos werken.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)
1. **Functioneel:**
   - Thema wisselt direct naar warm donker en blijft na herladen (zonder witte flits) behouden; `prefers-color-scheme: dark` wordt automatisch gevolgd zolang gebruiker niet handmatig overschrijft.
   - Pinnen werkt op `HomePage` en `RecipeDetailPage`, blijft bewaard na reload, zet gepinde recepten altijd bovenaan het grid en synct (indien Gist gekoppeld is) mee naar andere apparaten.
   - A4-printkaart onder `@media print` blijft in dark mode 100% licht/inktvriendelijk en `<= 1040px`.
2. **Mobiele & Desktop UX + Accessibility:**
   - Nul horizontale overflow op `390×844`, `1440×900` en `1280×768` in zowel **light** als **dark mode**.
   - **Volledige `axe-core` WCAG 2.1 AA audit in DARK MODE** (kleurcontrast van alle kaarten, chips, badges, inputs, modals en drawers `>= 4.5:1` / `>= 3:1` voor UI-elementen!).
   - Alle pin- en thema-knoppen op mobiel `>= 44×44 px`, en geen geneste `<button>` in `<a>`.
3. **Tests:**
   - Unit-tests (`src/utils/pins.test.ts` + uitbreiding `gistSync.test.ts`) voor pinnen, sortering en conflictloze pin-merge.
   - Playwright E2E walkthrough + axe-core + verse **dark mode screenshots** op mobiel (`390×844`) en desktop (`1440×900`) van Home (met gepinde recepten bovenaan), RecipeDetail en Voorraad-drawer.

---

## 8. Open Beslispunten voor Samen Beoordelen
1. **Thema-schakelaar gedrag:**
   - **Optie A (Aanbevolen):** Volgt standaard je telefoon/laptop (`prefers-color-scheme`); 1 tik op het maan-/zon-icoon in de header schakelt direct tussen *Donker* en *Licht* (lekker simpel, geen submenu nodig).
   - **Optie B:** 3-standen klikcyclus (*Systeem → Donker → Licht*).
2. **Sortering met "Minste te halen":**
   - **Optie A (Aanbevolen):** Gepinde recepten staan **altijd** bovenaan (ook bij *"Minste te halen"* worden eerst de gepinde onderling gesorteerd, en daaronder de rest).
   - **Optie B:** Alleen bovenaan bij *Standaard*-sortering; bij *"Minste te halen"* telt puur het aantal boodschappen.
3. **Meenemen uit sectie 4 (Consistentie-scan & Quick Wins):**
   - [x] Pin-knop ook op de receptpagina zelf (`RecipeDetailPage`)
   - [x] Gepinde recepten automatisch meesyncen via je bestaande Private GitHub Gist
   - [x] Snelfilterchip *"Vastgezet (N)"* op Home zodra je ≥ 1 recept hebt vastgepind
   - [x] Gepinde bijgerechten ook uitlichten in `"+ Ander recept"` (`AddOnPickerDrawer`)
