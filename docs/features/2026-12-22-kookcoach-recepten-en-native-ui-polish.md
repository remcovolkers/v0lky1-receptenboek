# Feature Brief: Kookcoach (nieuwe recepten in Gist), Onbeperkte Chat & Native UI-Polish

- **Datum:** 2026-12-22
- **Status:** Opgeleverd — keuzes `1A, 2A, 3A, 4A` + alle V1-aanbevelingen geïmplementeerd en geverifieerd
- **Impactniveau:** Groot (nieuwe kernworkflow + app-brede UI-polish + datamodel-uitbreiding)
- **Release- / migratie-impact:** Alleen frontend + backwards-compatible uitbreiding op privé GitHub Gist (`customRecipes`) en optionele GitHub repo-commit (`data/recepten/<slug>.json` + `index.json`)

---

## 1. Samenvatting, Directe Diagnose & Doel

### Kernvraag van de gebruiker
Vier samenhangende wensen uit dagelijks gebruik op mobiel én desktop:
1. **Bottom bar bounce op mobiel verhelpen** zodat scrollen echt *native* aanvoelt.
2. **Ghost- / tekstbuttons app-breed opknappen** tot één verzorgd, consistent *Warm Editorial Paper*-knoppensysteem.
3. **De melding *"Gesprekslimiet bereikt — start een schoon gesprek"* wegnemen** zodat je ongestoord kunt blijven kletsen met de kookassistent.
4. **Een Kookcoach toevoegen** waarmee je nieuwe gerechten kunt bedenken (op basis van voorraad, wensen en budget) en direct kunt opslaan in je receptenboek via de gedeelde privé GitHub Gist (+ optioneel definitief naar GitHub `main`).

### Directe diagnose uit de codebase

| Onderwerp | Exacte oorzaak in de huidige code |
| :--- | :--- |
| **1. Bottom bar bounce** | In `src/styles/global.css` scrollt de hele pagina op `html`/`body` (`overflow-y: scroll`) terwijl `.bottom-nav` op `position: fixed; bottom: 0` staat. Bij omhoog/omlaag scrollen op mobiel verplaatst de dynamische browser-adresbalk de viewport én beweegt rubber-band overscroll op `body` het hele document, waardoor `.bottom-nav` (en `.shopping-floating-finish`) zichtbaar mee-bouncen. Daarnaast ontbreekt `viewport-fit=cover` in `index.html` voor betrouwbare iOS safe-area handling. |
| **2. Lelijke ghost-/tekstbuttons** | De app gebruikt nu **11 losse tekstknop-klasses** (`.btn-ghost`, `.text-link-btn`, `.inline-reset-link`, `.pairing-text-btn`, `.pairing-more-link`, `.home-browse-all-link`, `.home-sort-link`, `.home-kitchen-toggle`, `.back-link`, `.recipe-top-btn`, `.shopping-dishes-toggle-link`) met **6 verschillende visuele stijlen** door elkaar. Op mobiel (zonder hover!) ogen veel actieknoppen als verdwaalde kale tekst zonder klik-affordance (bijv. `+ Op lijst` naast de zandkleurige stepper, `Verberg voorraad`, `Gelderse Rookworst`, `Bijsturen`/`Negeer` in Kookassistent, `Gekookt` naast de stepper op Boodschappen en `Wissen` in Instellingen), terwijl andere willekeurig een harde browser-underline krijgen (`+ Kies erbij`, `3 gerechten ⌄`, `Toon origineel`). |
| **3. Gesprekslimiet Kookassistent** | In `src/utils/aiAssistant.ts` staat `MAX_CHAT_TURNS = 16`, en `src/components/CookingAssistantDrawer.tsx` blokkeert het invoerveld hard bij `userTurnCount >= MAX_CHAT_TURNS / 2` — dus **al na 8 gebruikersberichten**. Elke klik op een `quickReply`-chip, kort vervolgantwoord, mislukte/retried API-aanroep én oude berichten die in een mobiele PWA dagenlang in `sessionStorage` blijven staan tellen allemaal mee. |
| **4. Nieuwe recepten met Kookcoach** | De huidige `CookingAssistantDrawer` werkt uitsluitend *binnen* een bestaand recept (`/recept/:id`) en kan alleen patches (`RecipeProposal`) voorstellen. Er is nog geen vrije brainstorm-/ontwerpmodus op Home of lege planken (*Vis & Zeevruchten*, *Vegetarisch*, *Sauzen & Basis*, *Grieks*, *Indiaas* staan nu op `0`), en `PantryContext`/`gistSync` hebben nog geen opslaglaag voor eigen recepten (`customRecipes`). |

### Belangrijkste gebruiksmomenten
- **Mobiel (`390×844`, op de bank, in de supermarkt of aan het aanrecht):**
  - Vloeiend scrollen door categorieën, boodschappen en voorraad met een rotsvaste native bottom bar (nul bounce).
  - Met één hand een duidelijk herkenbare knop aantikken (ook zonder hover-state).
  - Op de bank sparren met de Kookcoach (*"Wat kan ik vanavond koken met kippendij en paprika, max 30 min?"*), één idee kiezen, laten uitschrijven en direct opslaan → 10 seconden later op de boodschappenlijst zetten.
- **Desktop (`1440×900` & `1280×768`, weekplanning & koken):**
  - Ongestoord doorpraten met de Kookassistent / Kookcoach zonder abrupte limiet.
  - Strakke, consistente knoppenhiërarchie naast steppers, tabellen en drawers.
  - Eigen Gist-recepten reviewen, A4-printen en — zodra een gerecht een blijver is — met één klik definitief committen naar GitHub `main`.

---

## 2. Gebruikersverhalen & Kernflows

1. **Native mobiel bladeren:** Als mobiele gebruiker wil ik dat de onderste navigatiebalk (en de zwevende winkelknop) bij omhoog en omlaag scrollen strak op zijn plek blijft zonder na te stuiteren, zodat de PWA aanvoelt als een native app.
2. **Rustige, verzorgde knoppen:** Als gebruiker wil ik dat secundaire en ghost-actieknoppen op elk scherm direct herkenbaar, consequent uitgelijnd en verzorgd ogen in zowel licht als donker thema (zonder schreeuwerige pills of rommelige underlines).
3. **Doorlopend kookgesprek:** Als ik midden in het koken (of tijdens het brainstormen) 10+ korte berichten heen en weer stuur met de assistent, wil ik gewoon kunnen blijven doorpraten zonder een harde stop na 8 vragen.
4. **Nieuw gerecht bedenken & direct koken (Modus 1 → Modus 2):** Als ik niet weet wat ik moet koken of een lege plank (zoals *Vis & Zeevruchten* of *Grieks*) wil vullen, wil ik met de Kookcoach kunnen sparren o.b.v. mijn echte keukenvoorraad (`Remco` of `Melany`), één voorstel kiezen, het volledig gevalideerde recept met 1 tik opslaan in onze gedeelde Gist, en het daarna direct kunnen schalen, vastzetten, op de boodschappenlijst zetten, A4-printen én via Kookhulp verfijnen.
5. **Eigen recept beheren & promoveren:** Als een zelfbedacht Gist-recept een blijver blijkt, wil ik het met één klik definitief in de GitHub-repo kunnen opslaan (of weer kunnen verwijderen als het tegenviel).

---

## 3. Must-Have Scope (V1)

### Pijler 1 — Native Mobiele Scroll (Geen Bottom-Bar Bounce)
- [ ] **Fixed app-shell op mobiel (`< 1024px`):** `html, body, #root` op `height: 100%; overflow: hidden; overscroll-behavior: none;` en `.app-shell` op `position: fixed; inset: 0; display: flex; flex-direction: column;`.
- [ ] **Eigen scrollcontainer op `.main-content` (mobiel):** `flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior-y: contain;` zodat alleen de pagina-inhoud scrollt en de browser-chrome / rubber-band de navigatie niet kan laten stuiteren.
- [ ] **In-flow `.bottom-nav` onderaan `.app-shell` op mobiel:** `position: relative; flex-shrink: 0;` met `env(safe-area-inset-bottom)` én `viewport-fit=cover` in `index.html`.
- [ ] **Stabiele floating balken & sticky controls:** `.shopping-floating-finish` netjes direct boven `.bottom-nav` zonder positie-sprong; `.recipe-mobile-tabs` (`Ingrediënten | Bereiding`) strak sticky binnen `.main-content`; `.cook-assistant-fab` rotsvast op `/recept/:id`.
- [ ] **`ScrollToTop` & scroll-lock bijwerken:** `ScrollToTop` reset zowel `window` als `#main-content`; desktop (`>= 1024px`) behoudt ongewijzigd documentscroll met `0px` shift; `@media print` reset `overflow`/`height`/`position` volledig voor de 1-A4 invariant.

### Pijler 2 — Strak *Warm Editorial Paper* Knoppensysteem (App-breed)
- [ ] **4 uniforme knoptypen** (4px *cut-paper* hoeken, nul pills, WCAG 2.1 AA in licht & donker):
  1. **`.btn-primary`** — Terracotta solid (max. 1 primaire actie per scherm).
  2. **`.btn-secondary`** — Zacht warm zand (`--bg-subtle`) mét fijne `1px` haarlijn (`--border-subtle`) voor duidelijke afbakening.
  3. **`.btn-outline` (vervangt losse kale ghost-knoppen)** — Helder papier-oppervlak of transparant mét fijne `1px` haarlijn (`--border-subtle`), nette horizontale padding, `4px` radius en subtiele zand-hover/active tint (plus een compacte variant voor knoppen naast steppers/koppen en een subtiele danger-variant voor *Wissen / Loskoppelen*).
  4. **`.editorial-link`** — Alleen voor pure navigatie & lichte inline metadata-toggles (consistente kleur/typografie, géén lompe browser-underline maar hooguit een subtiele getinte onderlijn op hover).
- [ ] **Straktrekken van de meest opvallende losse knoppen:**
  - `+ Op lijst` op mobiel (`.recipe-list-cta`), `Erbij`-keuzes (`.pairing-text-btn`) & `+ Kies erbij` (`.pairing-more-link`) als verzorgde cut-paper toggles/knoppen zonder harde underline.
  - `Verberg voorraad` + `Reset` netjes als compacte cut-paper knop(pen) en beter uitgelijnd met de `Boodschappen`-sectiekop (geen zwevende extra lege regel).
  - `Bijsturen` en `Negeer` in `CookingAssistantDrawer` als nette omlijnde cut-paper knoppen i.p.v. transparante zwevende tekst.
  - `+ Gerecht`, `Gekookt`, `+ Toch halen` en `3 gerechten ⌄` op `/boodschappen` in exact dezelfde knoppentaal.
  - Alle drawer-sluitknoppen (`×`) uniform op `.icon-action-btn` (weg met de dubbele `.btn.btn-ghost.btn-icon` mix).

### Pijler 3 — Kookassistent Gesprekslimiet Permanent Oplossen
- [ ] **Harde blokkade (`atTurnLimit`) volledig verwijderen:** Het invoerveld wordt nooit meer geblokkeerd na 8 vragen.
- [ ] **Sliding context window naar Gemini:** Bewaar lokaal ruim de laatste **60 berichten** (30 heen-en-weer beurten) om terug te lezen, maar stuur alleen de laatste **~20–24 berichten** (altijd startend op `user_input`) + de altijd actuele live recept-/voorraadcontext mee in de API-call.
- [ ] **Compacte historie voor oudere voorstellen:** Stuur van eerdere model-turns alleen het tekstantwoord + `proposal.summary` (niet het volledige JSON-object van elk oud voorstel) zodat het gesprek snel en zuinig in tokens blijft.
- [ ] **Automatische schone sessie na inactiviteit (12 uur):** Sla `lastActivityAt` op in `sessionStorage` zodat een gesprek van een eerdere kookdag niet stiekem oude context meesleept.
- [ ] **Mislukte API-calls loskoppelen van vervuiling** + handmatige `Nieuw gesprek` (↺) knop behouden in de header.

### Pijler 4 — Kookcoach: Nieuwe Gerechten Bedenken & Opslaan in Gist (+ GitHub)
- [ ] **Nieuwe `RecipeCoachDrawer` (of gedeelde AI-drawer in `coach`-modus)** met **2-fasen flow conform `AGENTS.md`**:
  - **Modus 1 (Sparren):** AI krijgt actieve keukenvoorraad (`Remco` of `Melany`), lijst van bestaande recepttitels (tegen dubbele voorstellen), de 16 categorieën, 11 wereldkeukens en eventuele startcontext (bijv. lege categorie/wereldkeuken). Stelt 3–4 korte, gevarieerde voorstellen voor met geschatte extra kosten + 1-tik `quickReplies`.
  - **Modus 2 (Volledig recept-JSON):** Zodra de gebruiker kiest (of direct om een recept vraagt), levert Gemini een volledig `Recipe`-object met verruimde `max_output_tokens: 4096` en eigen JSON-schema (`COOKING_COACH_RESPONSE_SCHEMA`).
- [ ] **Client-side validatie & herstelknop:** Elk gegenereerd recept wordt direct getoetst door de bestaande `validateFullRecipe()` (16 categorieën, 11 wereldkeukens, 7 supermarktafdelingen, losse zout/peper + specifieke pepersoort, geen harde hoeveelheden in `miseEnPlace`/`bereidingswijze`, A4-richtlijn). Bij fouten verschijnt de 1-tik **`Laat Kookcoach herstellen`**-knop.
- [ ] **Recept-previewkaart & 1-tik opslaan:** Duidelijke voorvertoning (titel, categorie/wereldkeuken, tijd, effort, live voorraad-kosten, ingrediënten- & stappentelling + uitklapbare details) met knoppen **`Voeg toe aan receptenboek`**, **`Bijsturen`** en **`Negeer`**. Direct na opslaan een knop **`Open recept →`**.
- [ ] **Nieuwe opslaglaag `customRecipes` in `localStorage` + privé GitHub Gist:**
  - Conflictloze merge (`mergeCustomRecipesStates`) met `updatedAt` timestamps en `deletedIds` tombstones.
  - Automatisch opgenomen in `effectiveRecipes` en `validRecipeIds` in `PantryContext.tsx` → eigen recepten werken direct op Home, in categorieën/wereldkeukens, zoekbalk, vastzetten, boodschappenlijst, voorraadcatalogus, A4-print en Kookhulp.
  - Unieke slug-garantie (nooit overschrijven van bestaande standaardrecepten).
- [ ] **Eigen recept beheren op `/recept/:id`:**
  - Rustige statusstrip *"Eigen recept (in Gist)"* (zelfde stijl als `recipe-draft-strip`).
  - Bestaande `Kookhulp` + `⋯ → Categorie & wereldkeuken` werken rechtstreeks de eigen `customRecipe` bij (met `Ongedaan maken` + Gist-sync).
  - **`⋯ → Verwijder eigen recept`** met inline bevestiging + tombstone in Gist + nette opruiming uit pins en boodschappenlijst.
  - **Optionele promotie naar GitHub `main`:** Bestaande `publishRecipeToGitHub()` uitbreiden zodat ook *nieuwe* recepten in één atomaire Git Data API commit worden toegevoegd aan `data/recepten/<slug>.json` én `data/recepten/index.json` (plus automatische opruiming uit Gist zodra de nieuwe Pages-build live is, en `Kopieer recept-JSON` als fallback).

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan A: Alle ghost- / tekstbuttons in de app
*Overzicht van alle plekken uit de codebase-scan die in één moeite worden meegenomen voor 100% visuele rust:*

- [ ] **Home (`HomePage.tsx`):** `Alle recepten →` (`.home-browse-all-link`), `Remco ⇄` (`.home-kitchen-toggle`), `Sorteer: Standaard ⌄` (`.home-sort-link`), `Wis` (`.inline-reset-link`), `← Alle categorieën / Alle wereldkeukens` (`.back-link`).
- [ ] **Receptdetail (`RecipeDetailPage.tsx`):**
  - Topbar: `← Recepten` (`.back-link`), `Vastzetten` / `Scherm aan` / `Print A4` (`.recipe-top-btn`).
  - Kop & controls: `Basis (4)` (`.inline-reset-link`), `+ Op lijst` op mobiel (`.recipe-list-cta`), `Lijst ↗` (`.recipe-list-open-link`).
  - Erbij-combinaties: bijgerecht-knoppen (`.pairing-text-btn`) & `+ Kies erbij` (`.pairing-more-link`).
  - Draft-strip & secties: `Herstel origineel`, `Verberg voorraad`, `Reset`, `Toon origineel` (`.inline-original-toggle`), `Open los recept ↗` (`.component-open-link`), `+ Notitie`, `Annuleren`, en de onderste links `Iets aanpassen voor volgende keer?` / `Kooknotitie toevoegen` / `Reset vinkjes`.
- [ ] **Boodschappen (`ShoppingListPage.tsx`):** `+ Gerecht` (`.shopping-add-dish-btn`), `3 gerechten ⌄` (`.shopping-dishes-toggle-link`), `Gekookt` naast de stepper (`.shopping-cooked-link`), `+ Toch halen` (`.shopping-force-buy-link`), `Op voorraad` (`.shopping-inline-action`).
- [ ] **Voorraad (`PantryPage.tsx` & `PantryListContent.tsx` & `PantryDrawer.tsx`):** `Standaard 22` / `Herstel standaard 22 producten`, `Sync & AI` in drawer-header, `← Voorraadkast` in drawer-footer.
- [ ] **Kookassistent (`CookingAssistantDrawer.tsx`):** `Bijsturen`, `Negeer`, `Annuleren` (tijdens laden), `Controleer A4-voorbeeld`, en de header-acties (`↺`, `⚙`, `×`).
- [ ] **Instellingen & Modals (`AiSettingsPanel.tsx`, `PantrySyncPanel.tsx`, `RecipeFilterDrawer.tsx`, `PrintPreviewModal.tsx`, `AddOnPickerDrawer.tsx`, `ShoppingRecipePickerDrawer.tsx`, `CookedPantryDrawer.tsx`, `FinishShoppingDrawer.tsx`, `SyncPairingModal.tsx`):** `Wissen`, `Apparaat loskoppelen`, `Annuleren`, `Wis filters`, plus alle `×`-sluitknoppen uniform op `.icon-action-btn`.

### Consistentie-scan B: Logische instappunten voor de Kookcoach
*Andere schermen waar "een nieuw gerecht bedenken" natuurlijk thuishoort:*

- [ ] **Home — Vaste Kookcoach-ingang:** Compacte, rustige `Kookcoach`-knop op Home zodat je vanuit het startscherm direct kunt sparren.
- [ ] **Home — Alle 5 lege categorie- & wereldkeukenplanken (`HomePage.tsx`):** Nu staan *Vis & Zeevruchten*, *Vegetarisch*, *Sauzen & Basis*, *Grieks* en *Indiaas* op `0` met de tekst *"een mooi startpunt om samen met je kook-coach nieuwe gerechten toe te voegen"*. Maak daar de primaire CTA **`Bedenk een [Categorie/Keuken]-recept`** die de Kookcoach direct met die voorkeur opent!
- [ ] **Home — Geen zoekresultaten:** Bij 0 hits op bijv. *"risotto"* of *"taco's"*: directe knop **`Bedenk een recept voor "[zoekterm]"`** naast `Alle filters wissen`.
- [ ] **Home — Geopende categorie / wereldkeuken:** Subtiele cut-paper knop **`+ Bedenk [Categorie]-recept`** naast of onder de lijst.
- [ ] **Voorraadpagina (`/voorraad`):** Korte actieknop **`Wat kan ik hiermee koken?`** die de Kookcoach direct opent met de huidige keukenvoorraad (`Remco` of `Melany`).
- [ ] **Boodschappenlijst (`/boodschappen` — lege staat & `ShoppingRecipePickerDrawer`):** Subtiele link/knop **`Geen inspiratie? Vraag de Kookcoach`** zodat je tijdens weekplanning direct een nieuw gerecht kunt bedenken en op je lijst zetten.

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [ ] **Starter-chips in de Kookcoach (1-tik inspiratie):** Standaard 3 slimme chips bij een nieuw Kookcoach-gesprek:
  1. *"Koken met mijn voorraad"* (kijkt live naar wat Remco/Melany in huis heeft),
  2. *"Snel doordeweeks (< 25 min)"*,
  3. *"Weekend-gerecht / goed uitpakken"* (of een context-chip zoals *"Ideeën voor Vis & Zeevruchten"* wanneer geopend vanaf een plank).
- [ ] **Subtiel `Eigen` label + optioneel filter:** Op receptrijen op Home een ingetogen typografisch label `· Eigen` (zelfde stijl als `· Aangepast`, geen pill!) en onder `Type` in `RecipeFilterDrawer` de optie `Eigen recepten (N)` zodra er minstens 1 eigen recept in Gist staat.
- [ ] **`Verberg voorraad` op `/recept/:id` beter uitlijnen:** Verplaats `Verberg voorraad` uit zijn losse zwevende regel naar netjes rechts naast `Boodschappen` (of op één strakke actieregel), zodat de ingrediëntenlijst hoger boven de vouw start.
- [ ] **Direct op boodschappenlijst zetten na aanmaken:** In de bevestiging na het opslaan van een nieuw Kookcoach-recept naast `Open recept →` ook een 1-tik knop `Zet op boodschappenlijst` aanbieden.

### Logische vervolgstappen (V2 / Later)
- [ ] **Handmatige recept-editor (zonder AI):** Een licht formulier om eigen familierecepten ook zonder Gemini in te voeren of een foto/link te importeren.
- [ ] **Recept-varianten laten genereren door de Kookcoach:** Bijv. *"Maak ook een vegetarische of snelle variant van dit bestaande recept"* (vult `varianten` aan).
- [ ] **Weekmenu-planning met Kookcoach:** In één gesprek 3 doordeweekse maaltijden met overlappende verse ingrediënten bedenken en samen op `/boodschappen` zetten.
- [ ] **Export / back-up van alle eigen Gist-recepten** als één JSON-bundel.

### Bewust Buiten Scope (V1)
- **Geen volledig handmatig recept-invoerformulier met 20+ velden** in V1 (de Kookcoach + bestaande Kookhulp + Categorie-drawer dekken 95% van de bewerkingsbehoefte veel sneller af zonder formulier-complexiteit).
- **Geen foto-upload / receptfoto-hosting** (blijft trouw aan *Warm Editorial Paper* en nul externe opslag/backend).
- **Geen automatische koppeling (`aanbevolenErbij`) genereren voor nieuwe recepten** door de AI in V1 (voorkomt kapotte verwijzingen; handmatig combineren via `+ Kies erbij` werkt wél direct met eigen recepten!).
- **Geen nieuwe backend of database:** Alles blijft 100% statische PWA + privé GitHub Gist + lokale BYOK Gemini API-key.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)

- **Routes & Navigatie:**
  - Geen nieuwe hoofdtabbladen nodig: mobiel blijft de schone 3-tab `BottomNav` (`Recepten`, `Boodschappen`, `Voorraad`) en desktop blijft de 3-link topbar.
  - Eigen recepten krijgen de normale route `/recept/<slug>` (identiek aan vaste recepten; delen van links werkt voor beide partners zodra Gist gesynct is).
  - De Kookcoach opent als bekende rechter slide-over drawer (`drawer-panel`, full-screen op `< 640px`, `460px` op desktop — met optioneel `500px` op grote schermen voor ruime recept-previews).
- **Mobiel (`390×844`):**
  - Fixed app-shell (`inset: 0`) elimineert bottom-bar bounce en onbedoeld pull-to-refresh.
  - Alle nieuwe knoppen (cut-paper outline, starter-chips, preview-acties) voldoen aan `>= 44×44 px` touch-target.
  - Virtueel toetsenbord in `RecipeCoachDrawer`: composer blijft onderaan gepind binnen de flex-drawer (`100dvh`), en `autoFocus` blijft uit op touch (`pointer: coarse`) zodat je eerst rustig de starter-chips ziet.
- **Desktop (`1440×900` & `1280×768`):**
  - Documentscroll en `scrollbar-gutter: stable` blijven ongewijzigd (`0px` layout shift bij openen van drawers).
  - Toetsenbord: `Enter` verstuurt in Kookcoach (`Shift+Enter` = nieuwe regel), `Escape` sluit de drawer met nette focus-teruggave naar de trigger-knop.
- **Dark Mode & Print A4:**
  - Alle nieuwe cut-paper knopvarianten gebruiken uitsluitend semantische tokens uit `src/styles/tokens.css` (WCAG 2.1 AA contrast in licht én donker).
  - Eigen Gist-recepten gebruiken dezelfde `PrintCard` + `PrintPreviewModal` en `@media print` reset de mobiele app-shell-regels zodat elk recept op 1 A4 past.
- **Lege-, laad- & foutstaten:**
  - **Geen Gemini-sleutel ingesteld:** Kookcoach toont dezelfde vriendelijke 1-stap setup-kaart met directe link naar `Instellingen → Kookassistent`.
  - **Offline:** Duidelijke waarschuwingsbanner in de Kookcoach; bestaande eigen Gist-recepten blijven 100% offline leesbaar, schaalbaar, aanpasbaar en printbaar (en syncen zodra bereik terug is).
  - **Validatiefout in AI-recept:** Blokkeert opslaan netjes, toont de precieze regel(s) en biedt een 1-tik `Laat Kookcoach herstellen`-knop.
  - **Geen Gist gekoppeld:** Een eigen recept wordt gewoon lokaal in `localStorage` opgeslagen met een subtiele hint dat je via `⚙ Gist-sync` automatisch deelt met je telefoon/partner.

---

## 6. Data-, API- & Architectuurimpact

### Domeinmodellen & Opslag
- **Nieuwe module `src/utils/customRecipes.ts`:**
  - `CUSTOM_RECIPES_STORAGE_KEY = 'receptenboek:v1:custom-recipes'`
  - `CustomRecipeEntry`: `{ recipe: Recipe; createdAt: string; updatedAt: string; source?: 'kookcoach' | 'manual'; publishedSignature?: string; publishedAt?: string }`
  - `CustomRecipesState`: `{ version: 1; byId: Record<string, CustomRecipeEntry>; deletedIds?: Record<string, string>; updatedAt?: string }`
  - Helpers: `parseCustomRecipesState`, `loadCustomRecipesState`, `saveCustomRecipesState`, `mergeCustomRecipesStates`, `upsertCustomRecipeState`, `deleteCustomRecipeState`, `markCustomRecipePublishedState`, `prunePublishedCustomRecipesState`, `ensureUniqueRecipeSlug`.
- **Gist-sync (`src/utils/gistSync.ts`):**
  - Optioneel top-level veld `customRecipes?: CustomRecipesState` in `GistFilePayload` en `ParsedGistSyncData`.
  - Volledig backwards-compatible: oudere Gists zonder `customRecipes` parsen zonder fouten naar `null`; `schemaVersion: 1` blijft intact.
  - `pantry`, `pins`, `shoppingList`, `recipeOverrides` en `kitchens.melany` blijven strikt onaangeroerd.
- **Centrale catalogus (`src/context/PantryContext.tsx` & `src/data/recipes.ts`):**
  - `catalogBaseRecipes = [...baseRecipes, ...activeCustomRecipes]` (eigen recepten alleen opnemen als hun `id` niet al in `baseRecipes` zit).
  - `validRecipeIds` afleiden van `catalogBaseRecipes` (kritisch! Zo werken vastzetten, boodschappenlijst, voorraadcatalogus en kooknotities direct op eigen recepten).
  - `getRecommendedAddons` en `getReversePairingsFor` optioneel laten werken op `effectiveRecipes` i.p.v. uitsluitend de statische `recipeMap` in `recipes.ts`.
  - Bestaande receptbewerkingen (`applyRecipeProposalOverride`, `setRecipeCategoryOverride`) routeren netjes naar `customRecipes` wanneer `isCustomRecipe(id)` waar is (met dezelfde 1-klik `Ongedaan maken`-ervaring).
- **Gemini AI-laag (`src/utils/aiAssistant.ts`):**
  - Sliding window functie `sliceMessagesForGemini(messages, maxMessages = 20)` die altijd op een `user_input` start en oude proposals compact houdt.
  - Nieuwe functie `askRecipeCoach()` + `COOKING_COACH_RESPONSE_SCHEMA` (`reply`, `quickReplies`, `newRecipe: Recipe | null`) met `max_output_tokens: 4096` en `AI_COACH_TIMEOUT_MS = 30_000`, gebruikmakend van dezelfde lokale Gemini Auth Key en model-fallback (`gemini-helium` → `gemini-3.5-flash-lite`).
- **GitHub Publicatie (`src/utils/githubPublish.ts`):**
  - `publishRecipeToGitHub` uitbreiden voor *nieuwe* recepten (`mode: 'update' | 'create'` of automatische detectie bij `404` op `data/recepten/<slug>.json`):
    - Voegt in **één atomaire commit** via Git Data API zowel de nieuwe blob `data/recepten/<slug>.json` toe als het bijgewerkte `data/recepten/index.json` (nieuwe `RecipeIndexEntry` onderaan `recepten[]`).
    - Blijft strikt vergrendeld op `remcovolkers/v0lky1-receptenboek` (`main`).

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)

1. **Native mobiele scroll:**
   - Op mobiel (`390×844`) is `.app-shell` gefixeerd op de viewport, scrollt uitsluitend `#main-content`, en blijft `.bottom-nav` op alle posities (top, midden, bodem) op exact dezelfde Y-coördinaat (`0px` verschuiving).
   - Op desktop (`1440×900` en `1280×768`) blijft documentscroll + `0px` shift bij openen van modals intact.
   - `@media print` (794×1123) levert nog steeds exact 1 schone A4-pagina op voor zowel standaard- als eigen recepten.
2. **Knoppensysteem & Visuele Audit:**
   - Nul horizontale overflow, nul `axe-core` critical/serious WCAG 2.1 AA fouten, alle mobiele knoppen `>= 44×44 px` in licht én donker thema.
   - Visuele screenshot-review op Home, Receptdetail, Boodschappen, Voorraad, Kookassistent en Instellingen bevestigt consistente cut-paper knoppen zonder zwevende kale actie-tekst of harde underlines.
3. **Kookassistent zonder limiet:**
   - Gebruiker kan >= 12 opeenvolgende berichten sturen zonder blokkade of *"Gesprekslimiet bereikt"*; unit-test verifieert dat het sliding window naar Gemini begrensd blijft en altijd met `user_input` start.
4. **Kookcoach & Gist-recepten end-to-end:**
   - Unit-tests (`Vitest`) voor `customRecipes.ts` (CRUD, slug-uniekheid, LWW merge met tombstones, auto-prune na GitHub-publicatie), `askRecipeCoach()` schema-parsing, `sliceMessagesForGemini()` en `publishRecipeToGitHub()` voor nieuwe recepten.
   - Playwright E2E walkthrough (met gemockte Gemini + GitHub Gist + Repo API):
     - Open Kookcoach vanaf lege plank (*Vis & Zeevruchten*), spar 1 beurt, ontvang volledig recept, zie validatievinkje, klik `Voeg toe aan receptenboek`.
     - Verifieer dat het nieuwe recept direct zichtbaar is onder *Vis & Zeevruchten* (teller `0 → 1`), op `/recept/<slug>` kan schalen, op `/boodschappen` kan, op 1 A4 past, via `Kookhulp` bewerkt kan worden, gesynct wordt in de Gist-payload én netjes verwijderd kan worden.

---

## 8. Open Beslispunten voor Samen Beoordelen

1. **Instappunt Kookcoach op Home:**
   - **Optie A *(Aanbevolen)*:** Rustige, vaste `Kookcoach`-knop (cut-paper outline + `Sparkles`) in de browse-/zoekzone op Home — altijd in 1 tik bereikbaar zonder ooit over tegels of recepten heen te zweven.
   - **Optie B:** Zwevende `Kookcoach`-knop rechtsonder op Home (net als `Kookhulp` op een receptpagina, maar dan boven de bottom bar).
2. **Eigen Gist-recepten achteraf aanpassen:**
   - **Optie A *(Aanbevolen)*:** Via de bestaande **`Kookhulp`** (in gewone taal, bijv. *"maak het voor 2 personen"* of *"voeg courgette toe"*) + **`⋯ → Categorie & wereldkeuken`** + **`⋯ → Verwijder eigen recept`**.
   - **Optie B:** Ook direct een handmatig bewerkformulier voor alle losse velden in V1 bouwen.
3. **Nieuw eigen recept direct naar GitHub `main` kunnen publiceren:**
   - **Optie A *(Aanbevolen)*:** Ja, direct meenemen in V1 (hergebruikt het bestaande GitHub recept-token met één atomaire commit voor `<slug>.json` + `index.json`, met `Kopieer recept-JSON` als fallback).
   - **Optie B:** In V1 alleen Gist-opslag + `Kopieer recept-JSON`; GitHub-publicatie van nieuwe recepten bewaren voor V2.
4. **Stijl van secundaire actieknoppen (`+ Op lijst`, `Erbij`, `Verberg voorraad`, `Gekookt`, `Bijsturen`/`Negeer`):**
   - **Optie A *(Aanbevolen)*:** Strakke **cut-paper outline-knoppen** (heldere achtergrond + fijne `1px` haarlijn + `4px` hoeken) voor actieknoppen, en subtiele links zonder harde underline puur voor navigatie (`← Recepten`, `Alle recepten →`, `Remco ⇄`, `Toon origineel`).
   - **Optie B:** Iets voller: zacht warm zand (`--bg-subtle`) + `1px` haarlijn voor alle secundaire actieknoppen.
5. **Welke vinkjes uit Sectie 4 (Consistentie-scan & V1 Quick Wins) wil je direct meenemen?**
   *(Aanbevolen top-3 om direct aan te vinken: lege-planken CTA op Vis/Vega/Sauzen/Grieks/Indiaas, 0-zoekresultaten CTA op Home, en de 3 starter-chips incl. "Koken met mijn voorraad" + `Verberg voorraad` strakker uitlijnen.)*
