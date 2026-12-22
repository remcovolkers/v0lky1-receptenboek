# Feature Brief: Meerdere Voorraadlocaties, Categorie-tegels & Categorie Blijvend Wijzigen

- **Datum:** 2026-12-22
- **Status:** Opgeleverd & aangescherpt (2026-12-22) — inclusief 8-tegelraster met iconen, browser-terug, 1-tik keukenwissel op Home, volledige WAI-ARIA, uitgebreide tests en `ui-ux-reviewer` QA-gate
- **Gekozen beslissingen:**
  1. **Volledig gescheiden per keuken:** Elke keuken (`Remco` en `Melany`) heeft zowel een **eigen voorraad** als een **eigen boodschappenlijst**.
  2. **Startstaat `Melany`:** Start met de **22 standaard basisproducten** (`Remco` erft bestaande `localStorage` / Gist-data).
  3. **Keukennamen:** **`Remco`** en **`Melany`** (wisselbaar op `/`, `/voorraad`, `/boodschappen` en in `PantryDrawer`).
  4. **Categorie-tegels op Home:** Symmetrisch 8-tegelraster met bijpassende iconen (7 vaste categorieën + 8e tegel `Alle recepten`, altijd met totaaltellers en browser-terug; `VASTGEZET` blijft bovenaan open; zoeken/filteren/`Minste te halen` toont direct de resultatenlijst).
  5. **Categorie blijvend wijzigen:** Zowel via **`⋯ → Categorie wijzigen`** op `/recept/:id` als via **`Kookhulp`**-chat (`update_meta.categorie`), via 2-traps `recipeOverrides` + Gist-sync + atomaire GitHub-publicatie op `<slug>.json` en `index.json`.
- **Impactniveau:** Groot (raakt datamodel, Gist-sync, `/`, `/recept/:id`, `/boodschappen`, `/voorraad` en alle voorraad-drawers; 100% achterwaarts compatibel met bestaande `localStorage`, Gist en partner-QR)

---

## 1. Doel & Gebruikersscenario's

1. **Twee voorraden bijhouden (`Thuis` & `Bij vriendin`):**
   - Eenvoudig schakelen tussen je eigen keuken en die bij je vriendin, zonder elkaars voorraad door elkaar te gooien.
   - Recepten, kosteninschattingen, *Minste te halen*, boodschappenlijst en de AI-kookassistent (`Kookhulp`) rekenen altijd live met de **actieve** keuken.
   - Samen via GitHub Gist syncen zonder dat jij op jouw telefoon haar actieve keuken overschrijft (en andersom).
2. **Recepten rustig onder categorieën verschuilen op Home:**
   - Op `/` niet direct overvallen worden door alle 41 recepten onder elkaar, maar eerst een overzichtelijke haarlijn-lijst van de 7 vaste categorieën zien (`Doordeweeks & Snel`, `Stoof, Oven & Comfort`, enz. met aantallen).
   - `VASTGEZET` blijft bovenaan open staan zodat favorieten van deze week altijd met 1 tik bereikbaar zijn.
3. **Categorie van een recept blijvend kunnen veranderen:**
   - Via een directe keuze op het recept de categorie meteen wijzigen (direct actief via `effectiveRecipes` + gesynct via Gist).
   - Via de bestaande 2-traps **`Definitief opslaan in receptenboek`**-flow (die `index.json` en `<slug>.json` al atomair kan bijwerken!) optioneel permanent in Git opslaan.

---

## 2. Ontwerpprincipes (Warm Editorial Paper)

Alle UI-voorstellen blijven trouw aan het huidige ontwerp ([2026-12-21-warm-editorial-minimalism.md](file:///d:/dev/v0lky1-receptenboek/docs/features/2026-12-21-warm-editorial-minimalism.md)):
- Open warm papier (`#FAF7F2` / `#161311`), `1px` haarlijnen, `4px` *cut-paper* hoeken.
- **Nul pills** en **nul horizontale scrollbars** — schakelen gebeurt via rustige onderstreepte tekst-tabs (`underline-tabs`).
- Maximaal 1 terracotta CTA per scherm en `>= 44×44 px` touch-targets.

---

## 3. App-brede Consistentiescan

### A. Meerdere voorraadlocaties
| Scherm / Onderdeel | Huidig gedrag | Voorstel (Warm Editorial Paper) |
|---|---|---|
| `/voorraad` (`PantryPage.tsx`) | 1 globale voorraadkast | Onderstreepte tabs direct onder de titel: **`Thuis \| Bij vriendin`** (+ eventueel beheer in `⚙ Instellingen` of naam aanpassen) |
| Contextuele `Voorraadkast`-drawer (`PantryDrawer.tsx`) | Toont actieve lijst | Zelfde onderstreepte locatie-tabs bovenaan + actieve keuken in de subtitel |
| `/` (`HomePage.tsx`) | Rekende met 1 voorraad (`Minste te halen`, kosten) | Toont rustig de actieve keuken in de statusregel (bijv. `41 recepten · Voorraad: Thuis`) met 1-tik wissel naar de andere keuken |
| `/recept/:id` (`RecipeDetailPage.tsx`) | `Voorraad`-label, `Zet N op voorraad`, `Gekookt?` | Gebruikt automatisch de actieve voorraad; bij `Zet N op voorraad` en `Gekookt?` staat expliciet welke keuken wordt bijgewerkt (bijv. *"Werk voorraad bij · Bij vriendin"*) |
| `/boodschappen` (`ShoppingListPage.tsx`) | Rekende met 1 voorraad | Compacte locatie-wissel in de samenvattingsregel (`Voorraad: Thuis ▾`), zodat je in de supermarkt snel kunt wisselen en `Al op voorraad — even checken` direct herrekent |
| `FinishShoppingDrawer` & `CookedPantryDrawer` | Boekt bij/af in 1 voorraad | Subtitel én primaire knop noemen de actieve keuken (voorkomt per ongeluk de verkeerde voorraad aanpassen) + optie om de boeking nog één keer te switchen vóór bevestigen |
| `cookingContext.ts` (`Kookhulp`) | Stuurt `inPantryLabels` | Stuurt automatisch de voorraad van de actieve locatie + locatienaam mee in de context |
| `Header.tsx` / `BottomNav.tsx` | Geen locatie-info | Rustig houden: geen extra badge/pill in de navigatiebalk; locatie staat helder op de schermen zelf |

### B. Inklapbare categorieën op Home
| Scherm / Onderdeel | Huidig gedrag | Voorstel |
|---|---|---|
| `/` zonder zoek/filter (`HomePage.tsx`) | 41 recepten direct onder `ALLE RECEPTEN` | 7 rustige haarlijn-rijen (`Doordeweeks & Snel`, `Stoof, Oven & Comfort`, ...) met aantal recepten rechts en chevron (`▾`). Klikken klapt open/dicht. |
| `/` met zoektekst, actief filter of `Sorteer: Minste te halen` | Gefilterde platte lijst | Categorieën klappen **automatisch open** (of tonen direct de gefilterde lijst) zodat je nooit een zoekresultaat mist achter een dichte categorie. |
| `VASTGEZET` | Aparte topsectie | Blijft altijd bovenaan zichtbaar & open staan. |
| URL / `localStorage` | Filters in URL | Opengeklapte categorieën bijhouden in `localStorage` (of `sessionStorage`), zodat je na het bekijken van een recept precies terugkomt waar je was. |

### C. Categorie blijvend wijzigen
| Scherm / Onderdeel | Huidig gedrag | Voorstel |
|---|---|---|
| `/recept/:id` (`⋯` menu) | Print, Voorbeeld, Kopieer, Voorraad, Notitie | Nieuw menu-item: **`Categorie wijzigen`** → opent compacte haarlijn-picker met de 7 vaste categorieën (zelfde stijl als `RecipeFilterDrawer`). |
| `recipeOverrides.ts` & `PantryContext.tsx` | Ondersteunt body-overrides (`effort`, ingrediënten, stappen) + `notes` | Optioneel `categorie?: RecipeCategory` toevoegen aan `RecipeOverrideEntry`, direct doorgegeven via `effectiveRecipes` (dus Home, categorie-accordeon, filters en A4-printkaart werken meteen mee!). |
| Fase 2 GitHub-publicatie (`githubPublish.ts`) | Werkt `data/recepten/<slug>.json` en `index.json` al atomair bij (incl. `categorie`!) | De bestaande `Definitief opslaan in receptenboek`-strip verschijnt automatisch zodra de categorie afwijkt van het origineel, zodat je hem met 1 klik permanent naar `main` kunt committen. |
| `Kookhulp` (optioneel) | `update_meta` ondersteunt `bereidingstijd`, `effort`, `extraKostenSchatting` | Optioneel uitbreiden met `categorie` zodat je ook in de chat kunt vragen *"zet deze onder Doordeweeks & Snel"*. |

---

## 4. Datamodel & Achterwaarts Compatibele Gist-Sync

### Voorraadlocaties
- Bestaande opslag (`receptenboek:v1:pantry`) en Gist (`receptenboek-voorraad.json`) blijven **100% leesbaar**:
  - Bestaande platte `pantry`-velden worden bij het eerste laden automatisch gemigreerd naar locatie **`thuis`** (`"Thuis"`).
  - Nieuwe optionele structuur in `PantryStorageState` (of `pantryLocations` in Gist):
    - `locations`: lijst met `{ id, name, pantry: PantryStorageState }` (standaard `thuis` + `vriendin` met alle 22 basisproducten van `AGENTS.md`).
    - Bestaande conflictloze item-level merge (`itemUpdatedAt`, `deletedCustomIds`) draait **per locatie**.
    - **`activeLocationId`** wordt bewust **lokaal per apparaat** opgeslagen (`localStorage`), dus Gist-sync synchroniseert wel beide voorraden maar overschrijft nooit de actieve keuken op jouw of haar telefoon!
    - Voor oude Gist-versies blijft het top-level `pantry`-veld synchroon met de `thuis`-locatie.

### Receptcategorie-override
- In `RecipeOverrideEntry`: optioneel veld `categorie?: RecipeCategory` (plus `categorieUpdatedAt` of bestaande `updatedAt`).
- `applyRecipeOverride` past `categorie` toe op het basisrecept (en houdt `hasUnpublishedBodyChanges` actief tot het naar GitHub is gepubliceerd of hersteld via `Herstel origineel`).
- `validateFullRecipe` en `indexEntryNeedsUpdate` in `githubPublish.ts` ondersteunen `categorie` al volledig.

---

## 5. Scope-keuzes (Checkboxes)

### V1 Kernscope (direct meenemen)
- [x] Twee voorraadlocaties (`Thuis` & `Bij vriendin`) met gedeelde catalogus en eigen aan/uit-status + eigen items per huis.
- [x] `activeLocationId` lokaal per apparaat bewaren (veilig bij Gist-sync met partner).
- [x] App-brede koppeling: Home, Receptdetail, Boodschappenlijst, `Klaar met winkelen`, `Gekookt!` en `Kookhulp`.
- [x] Inklapbare categorieën op Home (`VASTGEZET` blijft open; zoeken/filteren klapt automatisch open).
- [x] `⋯ → Categorie wijzigen` op `/recept/:id` via 2-traps `recipeOverrides` + Gist-sync + bestaande GitHub-publicatie.

### Optionele V1 Quick Wins / V2 Vervolgideeën
- [ ] **Locaties zelf kunnen hernoemen / extra locatie toevoegen** (bijv. *"Vakantiehuisje"* of naam van je vriendin).
- [ ] **Voorraad kopiëren** bij aanmaken nieuwe locatie (*"Start leeg"*, *"22 basisproducten"* of *"Kopieer van Thuis"*).
- [ ] **1 gedeelde boodschappenlijst** (die rekent met de gekozen keuken) vs. **aparte boodschappenlijst per keuken**.
- [ ] **Categorie ook via `Kookhulp`-chat wijzigen** (`update_meta.categorie`).
- [ ] **Inklapstatus onthouden** na reload / terugkeren vanaf een recept.

---

## 6. Open Vragen ter Beslissing
1. **Boodschappenlijst bij 2 keukens:** Wil je **1 gedeelde boodschappenlijst** (waarbij je zelf kiest welke keuken je gebruikt om *"Al op voorraad"* te bepalen), of echt **2 losse boodschappenlijsten**?
2. **Startstaat van `Bij vriendin`:** Wil je dat de tweede voorraad start met de **22 standaard basisproducten** (olie, zout, peper, enz.) of liever als **kopie van je huidige `Thuis`-voorraad** / **helemaal leeg**?
3. **Locatienamen:** Zijn **`Thuis`** en **`Bij vriendin`** goed als standaardnamen, of wil je ze zelf kunnen hernoemen (en evt. een 3e locatie kunnen toevoegen)?
4. **Inklapbare categorieën bij openen Home:** Alles standaard **dichtgeklapt** (alleen de 7 categorie-koppen zichtbaar + `VASTGEZET` open), of **1e categorie (`Doordeweeks & Snel`) alvast open**?
5. **Categorie wijzigen:** Alleen via **`⋯ → Categorie wijzigen`** op de receptpagina, of ook een snelle edit-actie binnen `Kookhulp`?
