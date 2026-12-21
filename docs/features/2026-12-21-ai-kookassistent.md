# Feature Brief: Contextbewuste AI-Kookassistent & Blijvende Receptaanpassingen

- **Datum:** 2026-12-21
- **Status:** Opgeleverd (V1) — opgeleverd & geverifieerd (Vitest 72/72, Playwright E2E + axe-core WCAG 2.1 AA 34/34, `ui-ux-reviewer` GO) op 2026-12-21
- **Impactniveau:** Groot — nieuwe interactieve kookhulp-drawer op `/recept/:id`, 2-traps recept-aanpassingslaag (*Uitproberen met inline `Niet het origineel` + `Toon origineel` → Definitief opslaan naar GitHub-repo*), centrale `effectiveRecipes`-laag door de hele app, uitbreiding Gist-sync & Sync & AI instellingen
- **Release- / migratie-impact:** 100% frontend (zero-backend BYOK Gemini Auth Key + directe GitHub Contents API voor definitief opslaan); geen breaking changes aan `data/recepten/*.json`, bestaande `localStorage`-sleutels of GitHub Gist `schemaVersion: 1`

---

## 1. Samenvatting & Doel

- **Kernvraag van gebruiker:**
  Ik wil in het digitale receptenboek een **AI-kookassistent** (vergelijkbaar met de AI-coach uit `habit-builder`, maar helemaal toegespitst op het koken):
  1. **Praktisch & veilig secrets inrichten zonder Supabase in deze repo:** Hoe delen/bewaren we de AI-sleutel het beste voor zowel laptop als telefoon-PWA?
  2. **Live context-herkenning tijdens het koken:** De assistent weet exact in welk recept ik zit — inclusief gekozen `variant`, gekoppelde `erbij`-bijgerechten, actueel geschaald aantal personen, mijn actuele voorraadkast én **waar ik nu ben** (op basis van afgevinkte boodschappen, mise-en-place en bereidingsstappen).
  3. **Snelle hulp midden in de keuken:** Als er iets anders loopt dan gepland (saus te dun, iets vergeten, ingrediënt op, temperatuur-/tijdtwijfel), wil ik vanuit het recept razendsnel een kort, praktisch antwoord krijgen met tikbare vervolgopties.
  4. **Permanente receptaanpassingen:** Als ik merk dat ik iets **voortaan altijd anders** wil voor dit recept (bijv. minder zout, extra knoflook, 10 min langer in de oven, een ander ingrediënt of een vaste kooktip bij een stap), moet de assistent dat netjes voorstellen en — na mijn bevestiging — blijvend opslaan voor dat recept.
- **Gebruikersprobleem:**
  - Tijdens het koken met een hete pan op het vuur wil je niet schakelen naar een losse chat-app om eerst een heel recept, je aantal personen, je voorraad en je huidige stap uit te leggen.
  - En als je al doende ontdekt dat *"deze saus met 1 el extra sojasaus en 5 minuten langer inkoken veel beter is"*, zakt dat inzicht nu weg zodra het eten op is — of je moet achteraf handmatig een JSON-bestand in Git aanpassen.
  - Anders dan `habit-builder` is `v0lky1-receptenboek` een 100% statische PWA op GitHub Pages zonder eigen backend of gebruikerslogin, waardoor API-sleutelbeheer en permanente opslag slim moeten aansluiten op de bestaande lokale/Gist-architectuur.
- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`390×844`, één hand — aan het fornuis met vochtige/drukke handen):*
    - Midden in Stap 3 tik je op één bereikbare knop (`Kookhulp`) zonder terug naar boven te hoeven scrollen.
    - De assistent ziet al *"Stap 3 van 5 actief · 4 personen"* en biedt direct 2–3 korte tik-chips (*"Hulp bij stap 3"*, *"Vervanger uit voorraad"*, *"Saus/garing loopt anders"*) plus een compact invoerveld (ook prettig voor dicteren via het telefoontoetsenbord).
    - Korte antwoorden van 3–5 zinnen + max. 3 snelle vervolgknoppen (`quickReplies`) met touch-targets `>= 44×44 px`, zodat je met één duim door kunt.
  - *Desktop (`1440×900` & `1280×768`, voorbereiden, aanpassen & achteraf verfijnen):*
    - Vooraf ingrediënten of een variant doorpraten (*"Kan ik de kippendij vervangen door kipfilet?"*), of na het eten op de bank een blijvende receptaanpassing + diff rustig controleren, opslaan en direct in `A4-voorbeeld` checken of de printkaart nog op 1 pagina past. Volledige toetsenbordbediening (`Enter` verzenden, `Shift+Enter` nieuwe regel, `Escape` sluiten).

---

## 2. Gebruikersverhalen & Kernflows

### Architectuur- & Gebruikersflow in de keuken

```
/recept/:id (actieve variant + erbij + personen + voorraad + afgevinkte stappen)
       │
       ├──▶ [Tik op Kookhulp] ──▶ Live Kookcontext opgebouwd (100% lokaal)
       │                            • Recept + geschaalde hoeveelheden
       │                            • Huidige kookfase & actieve stap
       │                            • Actuele voorraadkast (voor vervangers)
       │                            • Eerder opgeslagen kooknotities
       ▼
Kookassistent-drawer (Gemini Interactions API `v1/interactions`, `store: false`)
       │
       ├──▶ Snelle hulp in de keuken (3–5 zinnen + max 3 tikbare quickReplies)
       │
       └──▶ Blijvende aanpassing gevraagd?
              │
              ▼
       Gestructureerd wijzigingsvoorstel (patch + target recept/variant)
              │
              ▼
       Client-side AGENTS.md-validatie + duidelijke "Was → Wordt"-diff
              │
              ▼ [Gebruiker tikt "Pas recept aan"]
       Direct actief in /recept/:id, /boodschappen, / & A4-PrintCard
       + opgeslagen in localStorage & privé GitHub Gist
       + "Ongedaan maken"-banner & altijd 1-tik "Herstel origineel"
```

### Gebruikersverhalen
1. **Directe redding bij het fornuis:** Als kok halverwege Stap 3 wil ik zonder uitleg te typen kunnen vragen *"Mijn saus blijft te dun"*, zodat de assistent direct op basis van de ingrediënten en techniek in precies dit recept (en wat ik in mijn voorraadkast heb) in 3 zinnen vertelt hoe ik hem nu red.
2. **Voorraadbewuste vervanger vinden:** Als ik tijdens de mise-en-place merk dat ik geen verse gember of kookroom heb, wil ik vragen *"Wat kan ik gebruiken in plaats van kookroom?"*, zodat de assistent eerst kijkt naar wat er in mijn actuele voorraadkast op `In huis` staat en een realistische verhouding geeft voor mijn gekozen aantal personen.
3. **Samenhang bij varianten & `erbij`-gerechten:** Als ik een samengestelde maaltijd kook (bijv. `Hutspot` + `Oma's sappige Gehaktballen`) of een specifieke variant (`Sloppy Joes — Smoky BBQ`), wil ik dat de assistent het volledige bord snapt en bij een blijvende wijziging duidelijk aangeeft welk onderdeel wordt aangepast.
4. **Blijvend verbeteren zonder kapot recept:** Als ik zeg *"Maak dit recept voortaan met 3 tenen knoflook i.p.v. 2 en zet bij stap 2 dat de uien echt goudbruin moeten zijn"*, wil ik eerst een heldere **Was → Wordt**-vergelijking zien (automatisch gecontroleerd op schaalregels), en met één klik permanent opslaan — met altijd een vangnet om terug te gaan naar het origineel.
5. **Eén keer instellen, op telefoon direct klaar:** Als gebruiker wil ik de AI-koppeling één keer op desktop instellen en mijn telefoon via de bestaande QR-koppelstroom kunnen meenemen zonder lange sleutels op een klein scherm over te typen.

### Concrete Flow- & Microcopy-schets

#### Flow A: Kookhulp openen op `/recept/:id`
- **Trigger:**
  - Compacte, rustige zwevende knop rechtsonder op `/recept/:id` (alleen `.screen-only`, `>= 48×48 px`, bijv. icoon `Sparkles` + `Kookhulp`, altijd op duimbereik tijdens stap 3/4 zonder dat hij de `Gekookt`-kaart bedekt) én een subtiele knop in de actie-toolbar bovenaan (zie Keuze D).
- **Drawer-header (`Kookassistent`):**
  - Titel: **`Kookassistent`**
  - Compacte context-subtitel (1 regel): bijv. `Stap 3 van 5 · 4 pers.` (of bij variant/combi: `Smoky BBQ · 2 pers. · Mise-en-place 2/4`). Zo ziet de gebruiker direct *dat* de assistent meekijkt met de juiste stand.
  - Knoppen rechts: `Nieuw gesprek` (als er al berichten zijn) en `Sluiten (×)`.
- **Startscherm in de drawer (vóór het eerste bericht — nul AI-kosten tot je tikt!):**
  - Korte 1-regelige status: *"Ik kijk mee met **Sticky Korean Beef Noodles** (4 pers., bij stap 2)."*
  - **3 contextbewuste start-chips** (direct tikbaar met 1 duim):
    - Tijdens *voorbereiden / mise-en-place*: **`Vervanger uit voorraad`**, **`Kan ik dit voorbereiden?`**, **`Pas dit recept blijvend aan`**.
    - Tijdens *koken* (bijv. Stap 2 afgevinkt → Stap 3 is de volgende): **`Hulp bij stap 3`**, **`Saus/garing loopt anders`**, **`Vervanger uit voorraad`**.
    - Wanneer *alle stappen afgevinkt* zijn (`allStepsDone`): **`Pas aan voor volgende keer`**, **`Sla kooktip op`**, **`Wat ging goed/anders?`**.
- **Tijdens het gesprek:**
  - Korte bubbels (max. 3–5 zinnen per antwoord, scanbaar op telefoon).
  - Onder het laatste modelbericht maximaal **3 korte `quickReplies`-knoppen** (bijv. *"Ja, ik heb maïzena"*, *"Sla deze tip blijvend op"*, *"Gelukt, volgende stap"*).
  - Vaste invoerbalk onderaan (`textarea` max. 2–3 regels + grote `Verstuur`-knop `>= 44×44 px`), met nette beurtlimiet (bijv. max. 16 berichten per gesprek, daarna 1-tik `Nieuw gesprek`).
  - **Gesprek blijft even bewaard:** Als je de drawer sluit om op stap 3 te spieken en 20 seconden later weer opent, staat het lopende gesprek (in `sessionStorage`/geheugen) er nog gewoon.

#### Flow B: Permanente receptaanpassing (`Was → Wordt` + Opslaan)
- Zodra je om een blijvende aanpassing vraagt — of op een `quickReply` zoals *"Pas dit blijvend aan"* tikt — levert Gemini naast zijn korte `reply` een gestructureerd `recipeProposal`-object terug.
- **In de chat verschijnt een duidelijke voorstelkaart:**
  - **Doel-label:** bijv. `Aanpassing voor: Sticky Korean Beef Noodles` (of bij variant: `Sloppy Joes — Smoky BBQ`, of bij combi: `Oma's sappige Gehaktballen`).
  - **Duidelijke Was → Wordt-diff per wijziging:**
    - Ingrediënt gewijzigd: `2 teentjes knoflook` → **`3 teentjes knoflook`** *(op basisrecept 4 pers.; voor jouw 2 pers. wordt dat 1,5 teentje)*.
    - Stap gewijzigd: *Stap 2 — De uien bakken:* oude zin doorgestreept/gedempt → nieuwe zin uitgelicht.
    - Persoonlijke kooktip toegevoegd: `+ Kooknotitie: "Bak de uien rustig 3 min langer voor diepere smaak."`
  - **Automatische kwaliteits- & A4-check:**
    - Groene badge `Voldoet aan recept- & schaalregels` — of bij een fout in het AI-voorstel (bijv. toch een harde maat `"500 gram"` in een staptekst): directe automatische herstelpoging óf blokkerende melding zodat een ongeldig voorstel **nooit** opgeslagen kan worden.
    - Bij een flinke uitbreiding: zachte waarschuwing *"Let op: dit recept wordt iets langer — controleer eventueel het A4-voorbeeld."*
  - **Actieknoppen onder de voorstelkaart:**
    - Primair: **`Pas recept aan`** (of **`Sla kooknotitie op`**)
    - Secundair: **`Pas voorstel aan`** (vult het tekstveld voor bijsturen, bijv. *"toch liever 4 tenen"*) / **`Negeer`**
- **Na bevestigen:**
  - Wijziging wordt **direct** zichtbaar op `/recept/:id` (en op `/boodschappen`, `/` en `PrintCard`).
  - Statusbanner: *"Recept blijvend bijgewerkt (opgeslagen & gesynct)."* + knop **`Ongedaan maken`**.
  - Op het recept zelf verschijnt naast de categorie-eyebrow een rustige badge **`Aangepast`** met 1-tik toegang tot **`Bekijk wijzigingen / Herstel origineel`**.

---

## 3. Must-Have Scope (V1)

- [x] **Pure domeinmodule voor live kookcontext (`src/utils/cookingContext.ts`):** Bouwt deterministisch een compacte JSON-context op uit actief recept (incl. gekozen `variant` en `erbij`-recepten), actueel `state.personen` met geschaalde hoeveelheden, afgevinkte boodschappen/mise-en-place/stappen (incl. afgeleide huidige kookfase & volgende open stap), actieve voorraadkast (`activePantryIds`) en eventuele persoonlijke kooknotities.
- [x] **AI-transportlaag volgens `habit-builder`-patroon (`src/utils/aiAssistant.ts` + eventuele Edge Function/Worker afhankelijk van Keuze A):**
  - Gemini Interactions API (`POST https://generativelanguage.googleapis.com/v1/interactions`, `store: false`), primair model `gemini-4-hydrogen` met automatische fallback naar `gemini-3.5-flash-lite` bij 5xx/timeout.
  - Gestructureerde JSON-output via `response_format` met `reply`, `quickReplies` (max. 3) en optioneel `recipeProposal` (kleine, expliciete patch-operaties).
  - Beveiligde opslag van configuratie/sleutel in `localStorage` (nooit in de repo, nooit in de publieke bundle, nooit in de Gist-data).
- [x] **Kookassistent-drawer (`CookingAssistantDrawer.tsx`):**
  - Herbruikbaar `drawer-panel` + `createPortal` + `useDialogFocusTrap`, met fasebewuste start-chips, korte chatbubbels, max. 3 tikbare `quickReplies`, beurtlimiet, nette laad-/offline-/fout-/niet-geconfigureerd-staten en behoud van gesprek binnen de sessie.
- [x] **Client-side receptvalidator & patch-engine (`src/utils/recipeValidation.ts` & `src/utils/recipeOverrides.ts`):**
  - Port alle harde `AGENTS.md`-regels uit [`scripts/validate-recipes.mjs`](file:///d:/dev/v0lky1-receptenboek/scripts/validate-recipes.mjs#L33-L194) naar de browser: geen vaste hoeveelheden in `miseEnPlace`/`bereidingswijze`, losse `Zout` & specifieke pepersoort, 7 vaste supermarktafdelingen, geldig `scalable`/`amount`/`unit`-contract, doorlopende stapnummers `1..N`, terugrekening naar `basisPersonen` en A4-lengtewaarschuwing.
  - Veilige patch-toepassing op exact het juiste doel (`recipeId` + optionele `variantId`) en duidelijke *Was → Wordt*-diff vóór opslaan.
- [x] **Blijvende opslag + volledige omkeerbaarheid:**
  - Opslaan van receptaanpassingen & persoonlijke kooknotities (volgens gekozen architectuur in Keuze B), met directe `Ongedaan maken`-banner én altijd een **`Herstel origineel`**-optie per aangepast recept.
- [x] **1-A4 Printkaart intact:** Alle nieuwe assistent-UI (knop, drawer, `Aangepast`-beheerknop) blijft strikt binnen `.screen-only`; toegepaste receptaanpassingen (en optioneel compacte kooknotities) renderen schoon mee op [`PrintCard.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/PrintCard.tsx).

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Volledige scan van alle schermen, drawers, helpers en scripts in `src/` en `scripts/` waar receptdata, sync-instellingen of kookhulp samenkomen:*

- [x] **[Centrale effectieve-receptenlaag — `src/data/recipes.ts` & `src/context/PantryContext.tsx`]:** Momenteel roepen 6 plekken direct statisch `getAllRecipes()` / `getRecipeById()` aan ([`PantryContext.tsx`](file:///d:/dev/v0lky1-receptenboek/src/context/PantryContext.tsx#L252), [`RecipeDetailPage.tsx`](file:///d:/dev/v0lky1-receptenboek/src/pages/RecipeDetailPage.tsx#L78), [`HomePage.tsx`](file:///d:/dev/v0lky1-receptenboek/src/pages/HomePage.tsx#L76), [`AddOnPickerDrawer.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/AddOnPickerDrawer.tsx#L62) en [`ShoppingRecipePickerDrawer.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/ShoppingRecipePickerDrawer.tsx#L25)). Door `effectiveRecipes` centraal in context aan te bieden (basisrecepten + opgeslagen overrides), werken blijvende AI-aanpassingen **overal** automatisch door: in de voorraadcatalogus (`buildPantryCatalogIndex`), in `/boodschappen` (`buildShoppingList`), in de receptzoekbalk en in beide picker-drawers.
- [x] **[`/recept/:id` — `RecipeDetailPage.tsx`]:** Toont de Kookassistent-trigger, eventuele opgeslagen **Persoonlijke kooknotities** als compact kaartje onderaan/bij bereidingswijze (ook handmatig bewerkbaar zonder AI), plus een subtiele **`Aangepast`**-badge met 1-tik `Bekijk wijzigingen / Herstel origineel` zodra het recept een override heeft.
- [x] **[`PrintCard.tsx` & `PrintPreviewModal.tsx`]:** Omdat [`PrintCard.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/PrintCard.tsx) direct op `meal` draait, print een aangepast recept automatisch met de nieuwe ingrediënten en stappen mee. Vanuit de zachte A4-lengtewaarschuwing op een AI-voorstel kunnen we direct een snelle knop `Controleer A4-voorbeeld` aanbieden zodat [`PrintPreviewModal.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/PrintPreviewModal.tsx) de 1-A4 invariant live bevestigt.
- [x] **[`/boodschappen` — `ShoppingListPage.tsx`]:** Zodra een recept blijvend is aangepast (bijv. `kookroom` vervangen door `crème fraîche` of `3 tenen knoflook` i.p.v. `2`), rekent [`ShoppingListPage.tsx`](file:///d:/dev/v0lky1-receptenboek/src/pages/ShoppingListPage.tsx) dit direct mee in `Nog te halen` en de `Gekookt`-checklist. Ook de bestaande `quantitySignature`-detectie ([`shoppingList.ts`](file:///d:/dev/v0lky1-receptenboek/src/utils/shoppingList.ts)) laat een eerder afgevinkt item netjes weer open springen als de AI-aanpassing de benodigde hoeveelheid verhoogde.
- [x] **[`/` — `HomePage.tsx`]:** Gebruikt `effectiveRecipes` voor kostenberekening (`getRecipeOverviewMetrics`), `Minste te halen`-sortering en zoeken (`matchRecipeSearchWithVariant` — een nieuw toegevoegd ingrediënt of kooktip is direct vindbaar). Optioneel een heel subtiele aanduiding `Eigen versie` op kaartjes van aangepaste recepten (zonder extra verticale regel).
- [x] **[Instellingen & Koppel-QR — `PantryDrawer.tsx`, `PantrySyncPanel.tsx`, `SyncPairingModal.tsx`, `Header.tsx`]:** Het receptenboek heeft nu géén losse instellingenpagina — [`PantryDrawer.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/PantryDrawer.tsx) herbergt met `drawerView: 'list' | 'sync'` al het hele sync-beheer ([`PantrySyncPanel.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/PantrySyncPanel.tsx)). We kunnen dit schoon uitbreiden naar **`Sync & AI`** (bereikbaar vanuit zowel `PantryDrawer` als rechtstreeks via een knop `Instellen` in de Kookassistent-drawer als die nog niet gekoppeld is) — zonder extra icoon in de al krappe mobiele [`Header.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/Header.tsx#L85-L166). In `PantrySyncPanel.tsx` en [`SyncPairingModal.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/SyncPairingModal.tsx) kan de bestaande lokale `#sync-setup=...` QR-code een optioneel vinkje krijgen (`Neem AI-koppeling mee`) zodat desktop → telefoon met 1 scan klaar is.
- [x] **[Gist-sync — `src/utils/gistSync.ts`]:** Voeg een optioneel top-level veld `recipeOverrides?: RecipeOverridesState` toe aan `GistFilePayload` ([`gistSync.ts`](file:///d:/dev/v0lky1-receptenboek/src/utils/gistSync.ts#L69-L75)) met item-level Last-Write-Wins merge per recept-ID + tombstones (exact hetzelfde bewezen patroon als `mergePinnedStates`). De AI-sleutel zelf wordt **nooit** in de Gist opgeslagen.
- [x] **[Receptvalidatie — `scripts/validate-recipes.mjs`]:** Zorg dat de nieuwe client-side validator (`src/utils/recipeValidation.ts`) exact dezelfde constanten en regex-regels hanteert als [`scripts/validate-recipes.mjs`](file:///d:/dev/v0lky1-receptenboek/scripts/validate-recipes.mjs#L8-L39) (met een Vitest-test die alle bestaande 41 recepten uit `data/recepten/*.json` óók door de client-side validator haalt tegen drift).

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [x] **[Voorraadbewuste vervangingshulp]:** Stuur de compacte lijst van actieve voorraad-labels (`activePantryIds`, ~30–60 korte productnamen, < 1 kB) standaard mee in de kookcontext. Vraag je *"Ik heb geen kookroom"* of tik je op `Vervanger uit voorraad`, dan stelt de assistent eerst concrete alternatieven voor **die je nu écht in huis hebt**, met aangepaste verhouding voor jouw `personen`.
- [x] **[Fase- & stapbewuste start-chips (nul typen met vieze vingers)]:** Laat de 3 openings-chips in de Kookassistent automatisch meebewegen met je vinkjes (`voorbereiden` → `mise-en-place` → `actieve stap X` → `alle stappen klaar`), inclusief een knop **`Hulp bij stap X`** die direct de exacte tekst van je huidige onafgevinkte stap als context uitlicht.
- [x] **[1-tik "Kopieer bijgewerkte recept-JSON" bij aangepaste recepten]:** In het `Bekijk wijzigingen / Herstel origineel`-paneel op een aangepast recept een compacte knop **`Kopieer recept-JSON`** (die het volledige samengevoegde en gevalideerde recept conform `AGENTS.md` op je klembord zet). Zo kun je een bewezen receptverbetering op elk moment moeiteloos overnemen in `data/recepten/<slug>.json` zonder dat de app brede GitHub-repo-schrijfrechten nodig heeft.
- [x] **[Handmatige kooknotitie als offline fallback]:** Net als de handmatige actieplan-invoer in `habit-builder` ([`HABIT-COACH.md`](file:///d:/dev/habit-builder/docs/HABIT-COACH.md#L93)): ben je offline of is de AI nog niet ingesteld, dan kun je op `/recept/:id` toch met één simpel veld een blijvende persoonlijke kooknotitie (bijv. *"Oven liever op 190 °C, 5 min korter"*) toevoegen en meesyncen via Gist.
- [x] **[Directe brug vanuit `Gekookt!` naar "Recept verfijnen"]:** Op het `Gekookt`-afrondblok onderaan `Bereidingswijze` (of wanneer `allStepsDone` is) een rustige secundaire link *"Iets aanpassen voor de volgende keer?"* die de Kookassistent direct opent in de na-kookstand — precies op het moment dat je de smaak nog vers in gedachten hebt.

### Logische vervolgstappen (V2 / Later)
- [ ] **[Home-sparringpartner ("Wat zal ik koken met mijn voorraad?")]:** Een aparte AI-sparmode op `/` die — exact volgens Modus 1 in `AGENTS.md` — kijkt naar jouw huidige voorraadkast + gewenst effort level + budget en 3–4 voorstellen doet (zowel uit je eigen receptenboek als nieuwe ideeën), inclusief optie om een nieuw recept als concept-JSON te genereren.
- [x] **[Direct vastleggen in GitHub-repo via Pull Request / Commit API — *meegenomen in V1 Fase 2*]:** Voor wie een fine-grained PAT met `Contents: Write` op alleen `v0lky1-receptenboek` wil koppelen: 1-tik *"Definitief opslaan in receptenboek"* die zowel `data/recepten/<slug>.json` als `data/recepten/index.json` atomair bijwerkt en na deploy de lokale override opruimt.
- [ ] **[Foto van de pan / saus meesturen (multimodaal)]:** Met de telefooncamera in de Kookassistent-drawer een foto maken van de dikte van je saus, het deeg of de kleur van het vlees (`"Is dit bruin genoeg?"`), gebruikmakend van Gemini's multimodale input.
- [ ] **[Spraak-invoer & voorlees-knop in de keuken (Web Speech API)]:** Dedicated microfoonknop naast het tekstveld + optionele korte spraakuitvoer zodat je handsfree kunt vragen tijdens het roeren. *(In V1 werkt het ingebouwde dicteer-microfoontje van iOS/Android al direct op het tekstveld.)*
- [ ] **[Slimme kooktimers uit het antwoord]:** Als de assistent zegt *"Laat nog 6 minuten zachtjes inkoken"*, toon een 1-tik pill `Start timer 6 min` direct in de chat.

### Bewust Buiten Scope (V1)
- **Geen volledige chatgeschiedenis opslaan in `localStorage` of GitHub Gist:** Houdt Gist compact, snel en privacy-vriendelijk (net als `habit-builder`, waar chats alleen tijdens de sessie leven en alleen het blijvende resultaat wordt opgeslagen).
- **Geen nieuw recept helemaal vanaf nul aanmaken & in de app-index schrijven:** Blijvende wijzigingen in V1 gelden voor **bestaande recepten** (incl. varianten); nieuwe recepten aanmaken hoort bij V2 (Home-sparringpartner).
- **Geen onbevestigde "auto-edits" door de AI:** De AI mag een recept **nooit** stilzwijgend wijzigen — altijd eerst valideren, *Was → Wordt* tonen en wachten op expliciete bevestiging.
- **Geen live voorraad- of boodschappenlijst-mutaties door de AI in V1:** De assistent *leest* je voorraad en boodschappen voor slim advies, maar zet zelf geen items aan/uit in je voorraadkast (dat blijft strak via de bestaande 1-tik flows).
- **Geen API-sleutel in de Git-repo of in de GitHub Gist-JSON:** Sleutels of toegangstokens blijven strikt gescheiden van de publieke broncode en van je Gist-bestand.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)

- **Routes / Navigatie:**
  - Geen nieuwe routes en geen extra knop in de al volle mobiele [`Header.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/Header.tsx#L85-L166) (op `360px` is de header exact uitgemeten met merknaam + thema + boodschappen + voorraad/sync-badge).
  - De Kookassistent opent als een herbruikbare **side/bottom drawer** (`CookingAssistantDrawer`, via `createPortal` + `useDialogFocusTrap`) direct op `/recept/:id`.
  - AI-koppeling instellen leeft onder een duidelijke sectie/tab **`AI-assistent`** binnen het bestaande sync-/instellingenpaneel van [`PantryDrawer.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/PantryDrawer.tsx) én is met 1 tik direct openbaar vanuit een niet-geconfigureerde Kookassistent-drawer.
- **Mobiel (`390×844` & `360×800`, één hand in de keuken):**
  - Zwevende pil/knop rechtsonder (`min-height: 48px`, `min-width: 48px`, ruime veilige marge boven `env(safe-area-inset-bottom)`), met extra `padding-bottom` onderaan `RecipeDetailPage` zodat hij nooit de `Reset alle vinkjes`- of `Gekookt`-knop overlapt.
  - Drawer gebruikt `height: 100dvh` (`max-height: 100dvh`) met sticky header, scrollbare berichtenlijst en sticky composer onderaan — zodat bij het openen van het virtuele toetsenbord op iOS/Android het invoerveld en de `Verstuur`-knop altijd netjes in beeld blijven.
  - Op touch-apparaten (`pointer: coarse`) zetten we `initialFocusRef` op de sluitknop (of eerste chip), **niet** op het tekstveld — zodat het virtuele toetsenbord niet ongevraagd het halve scherm bedekt voordat je de start-chips hebt gezien.
  - Alle `quickReplies`-knoppen, start-chips en de diff-actieknoppen zijn minimaal `44×44 px` en wrappen netjes zonder horizontale overflow.
- **Desktop (`1440×900` & `1280×768`):**
  - Rechterzij-drawer (`max-width: 480px`) zodat links op een breed scherm het recept nog gedeeltelijk zichtbaar blijft als visueel anker; focus netjes gevangen met `useDialogFocusTrap` en `Escape` om te sluiten.
  - Sneltoetsen in de composer: `Enter` verzendt, `Shift+Enter` maakt een nieuwe regel; `Escape` sluit de drawer en zet focus terug op de triggerknop (`returnFocusRef`).
  - Lichte én donkere modus (`data-theme="dark"`) volledig op bestaande CSS-tokens (`WCAG 2.1 AA`, contrast `>= 4.5:1` voor chattekst en diff-regels).
- **Lege-, laad-, fout- & offline-staten:**
  - *Nog niet geconfigureerd:* Rustige onboarding-kaart in de drawer die in 2 zinnen uitlegt hoe de AI-koppeling werkt + directe knop **`AI-assistent koppelen`** (opent het instellingenpaneel) + directe toegang tot handmatige kooknotities.
  - *Offline (in de keuken zonder wifi):* Duidelijke melding *"Je bent offline — live kookhulp werkt zodra je weer bereik hebt"*, terwijl alle eerder opgeslagen receptaanpassingen en persoonlijke kooknotities 100% offline blijven werken en handmatig aan te passen zijn.
  - *Laadstaat:* Rustige typing-indicator (*"Kookassistent denkt mee…"*) met `aria-live="polite"` en `Annuleren`-optie bij trage verbinding; automatische timeout + fallback-model melding alleen als beide falen.
  - *API-fout / rate-limit (`401`/`403`/`429`/`5xx`):* Begrijpelijke Nederlandse foutmelding zonder technische stacktrace + **`Opnieuw proberen`**-knop (of directe link **`Sleutel/token bijwerken`** bij `401`/`403`).
  - *Print (`@media print`):* FAB, drawer en `Aangepast`-beheerknoppen zitten in `.screen-only`; aangepaste ingrediënten/stappen renderen wél mee op de 1-pagina A4-printkaart.

---

## 6. Data-, API- & Architectuurimpact

### Architectuurkeuze 1 — Secrets & AI-koppeling zonder Supabase in deze repo

| Criterium | **Optie A: BYOK in `localStorage` + lokale QR-koppeling** | **Optie B: 2e Edge Function op bestaand `habit-builder` Supabase** *(Aanbevolen voor veiligheid)* | **Optie C: Eigen mini Cloudflare Worker proxy** |
|---|---|---|---|
| **Hoe het werkt** | Remco plakt zijn eigen Google AI Studio Auth Key in `Instellingen` (opgeslagen in `localStorage`, nooit in repo/Gist). App roept `generativelanguage.googleapis.com/v1/interactions` direct vanuit de browser aan. Optioneel meeliften in lokale `#sync-setup=...` QR-code. | Zelfde Supabase-project als `habit-builder` krijgt een 2e losse Edge Function `recipe-assistant` (1 bestand zonder imports) die het al bestaande server-secret `GEMINI_API_KEY` hergebruikt, beveiligd met een eigen `RECIPE_ASSISTANT_TOKEN` + `Origin`-check + dagquotum. | Kleine gratis Cloudflare Worker (1 bestand) met `GEMINI_API_KEY` + `ASSISTANT_TOKEN` als encrypted Worker Secrets, `Origin`-check en dagquotum. |
| **Waar leeft `GEMINI_API_KEY`?** | In `localStorage` op Remco's laptop & telefoon *(nooit in repo/bundle/Gist)*. | **100% op de server** (Supabase Secrets — exact zoals `habit-builder`). In browser/QR staat alleen het beperkte `RECIPE_ASSISTANT_TOKEN`. | **100% op de server** (Cloudflare Secrets). In browser/QR staat alleen `ASSISTANT_TOKEN`. |
| **Beveiliging & schaderadius bij lek** | Beperkt te maken via Google AI Studio **Auth Key** (sinds mei 2026 standaard beperkt tot Gemini API) + **HTTP-referrer restrictie** (`https://remcovolkers.github.io/v0lky1-receptenboek/*`) + billing alert. Maar bij XSS of gedeelde koppel-link is de echte API-key blootgesteld. | Zeer sterk: een gelekt `RECIPE_ASSISTANT_TOKEN` kan alleen de kookassistent aanroepen binnen de server-side daglimiet (bijv. 40 req/dag), nooit andere Gemini-endpoints of onbeperkte billing, en is in 10 sec te roteren. | Zeer sterk (identiek aan Optie B), met als extra plus dat het volledig losstaat van `habit-builder`. |
| **Setup & onderhoud** | **Nul extra infra/accounts/deploys.** Alleen key aanmaken + plakken (+ 1 QR-scan naar telefoon). *(Wel technisch verifiëren in spike of browser-CORS preflight op `v1/interactions` foutloos werkt.)* | **Nul nieuwe accounts** (Supabase-project + `GEMINI_API_KEY` bestaan al). Eenmalig 1 bestand plakken in Supabase Dashboard + `RECIPE_ASSISTANT_TOKEN` zetten. Lichte afhankelijkheid op het `habit-builder`-project. | Nieuw Cloudflare-account/Worker + eenmalige deploy (`wrangler` of dashboard) en aparte secret-beheerplek. |
| **Past bij PWA-filosofie** | 100% zelfstandige zero-backend PWA (exact gelijk aan GitHub Gist PAT). | Pragmatisch hergebruik van eigen bestaande infra; receptenboek blijft zonder AI 100% offline/statisch werken. | Schone scheiding van projecten, maar iets meer infra-overhead voor 1 persoonlijke app. |

> **Architectuurtip:** In de frontend houden we de transportlaag abstract (`AiTransportConfig`: `mode: 'proxy' | 'direct-byok'`). Zo is de hele UI, context-opbouw, validatie en patch-engine identiek ongeacht of we voor Optie B, A of C kiezen — en kun je later zelfs probleemloos wisselen.
> - **Aanbeveling:** **Optie B** als *geen echte Gemini API-key in de browser* + *nul nieuwe cloud-accounts* het zwaarst wegen (sluit 1-op-1 aan op `habit-builder`'s eigen regel en `GEMINI_API_KEY` + Google AI Pro credits zijn al gekoppeld). Kies **Optie A** als je `v0lky1-receptenboek` **100% los en zero-backend** wilt houden (mits met aparte Auth Key + HTTP-referrer restrictie + billing alert).

---

### Architectuurkeuze 2 — Permanent opslaan van receptaanpassingen

| Criterium | **Optie A: Alleen lokale & Gist recept-overrides** | **Optie B: Direct committen naar `data/recepten/*.json` via GitHub Contents API** | **Optie C: Hybride — Direct actief via Gist-override + 1-tik JSON-export** *(Aanbevolen)* |
|---|---|---|---|
| **Snelheid in de keuken** | **0 ms — direct actief** op `/recept/:id`, `/boodschappen`, `/` en `PrintCard`, binnen 1,2s op je andere apparaten via bestaande Gist-sync. | **~45–90 sec wachten** op GitHub Actions (`.github/workflows/deploy-pages.yml`: `validate:recipes` + `npm test` + `vite build` + Pages deploy) + app herladen. | **0 ms — direct actief** via Gist-override (zelfde snelheid als Optie A). |
| **GitHub-rechten** | Bestaande `gist`-PAT volstaat (**geen** repo-schrijfrechten nodig). | Vereist een fine-grained PAT met `Contents: Write` op `remcovolkers/v0lky1-receptenboek`. | Bestaande `gist`-PAT volstaat in V1 (geen extra token/rechten). |
| **Risico op kapotte CI / repo** | **Nul:** `data/recepten/*.json` blijft ongewijzigd; 1-tik `Herstel origineel` is altijd mogelijk. | Middel: bij wijziging van `bereidingstijd`/`effort`/`extraKostenSchatting` moet ook `data/recepten/index.json` atomair worden bijgewerkt ([`validate-recipes.mjs`](file:///d:/dev/v0lky1-receptenboek/scripts/validate-recipes.mjs#L261-L277)), anders faalt CI. | **Nul** in de keuken; wanneer een aanpassing zich bewezen heeft kopieer je met 1 tik de gevalideerde recept-JSON (en in V2 evt. 1-tik GitHub PR/commit). |
| **Terugdraaien / beheer** | Direct `Ongedaan maken` + altijd `Herstel origineel` per recept. | Vereist Git-revert + nieuwe deploy. | Direct `Ongedaan maken` + altijd `Herstel origineel` per recept. |

> **Aanbeveling:** **Optie C (Hybride)**. In de keuken wil je **0 ms wachttijd**, geen brede GitHub-repo-schrijftokens op je telefoon en altijd veilig kunnen terugvallen op het origineel — én met de simpele `Kopieer recept-JSON`-knop verlies je nooit de optie om bewezen verbeteringen later definitief in Git op te nemen.

---

### Waarborgen tegen kapotte recepten bij permanente AI-aanpassingen

1. **Compacte patch-operaties i.p.v. volledig recept herschrijven:**
   - Gemini levert geen hele 150-regels JSON terug, maar een compact `recipeProposal`:
     - `targetRecipeId: string` (bijv. `"omas-gehaktballen"` bij een samengestelde maaltijd)
     - `targetVariantId: string | null` (`null` / `"basis"` voor standaardversie, of bijv. `"smoky-bbq"` voor de actieve variant)
     - `summary: string` (1 korte Nederlandse zin, bijv. *"Extra teen knoflook en langere stooftijd voor de uien"*)
     - `operations: RecipePatchOp[]`:
       - `update_ingredient` *(zoek op bestaande naam/afdeling, pas `amount`, `unit`, `name`, `note`, `scalable` of `afdeling` aan)*
       - `add_ingredient` *(voeg toe onder een van de 7 `SUPERMARKET_SECTIONS`)*
       - `remove_ingredient` *(verwijder op naam)*
       - `update_mise` / `add_mise` / `remove_mise`
       - `update_step` *(op stapnummer)* / `add_step` / `remove_step`
       - `update_utensils` *(toevoegen/verwijderen in `keukengerei`)*
       - `update_meta` *(`bereidingstijd` of `effort`)*
       - `add_note` / `remove_note` *(persoonlijke kooknotitie / tip)*
2. **Automatische schaling-check op `basisPersonen`:**
   - De systeeminstructie krijgt zowel `basisPersonen` (bijv. 4) als `actuelePersonen` (bijv. 2) mee, met de harde regel dat `amount` in een patch **altijd op `basisPersonen`** wordt uitgedrukt.
   - De *Was → Wordt*-diff toont bij geschaalde recepten **beide** expliciet: *"Basis (4 pers.): 2 → 3 teentjes knoflook (voor jouw 2 pers.: 1,5 teentje)"*, zodat foutieve verdubbeling/halvering direct opvalt vóór opslaan.
3. **Verplichte client-side `AGENTS.md`-validatie (`src/utils/recipeValidation.ts`):**
   - Voordat de knop `Pas recept aan` actief wordt, past de app de patch toe op een kopie van het doelrecept en draait exact de regels uit [`scripts/validate-recipes.mjs`](file:///d:/dev/v0lky1-receptenboek/scripts/validate-recipes.mjs#L33-L194):
     - **Blokkerende fouten** *(mogen nooit opgeslagen worden)*:
       - Vaste ingrediënthoeveelheden in `miseEnPlace` of `bereidingswijze` (`HARDCODED_QTY_REGEX`, bijv. `500 gram`, `2 el`, `1 ui` — temperaturen zoals `180 °C` en tijden zoals `15 minuten` blijven uiteraard toegestaan).
       - Gecombineerde `"peper en zout"` of ongespecificeerde `"peper"` zonder soort (`COMBINED_SALT_PEPPER_REGEX` / `SPECIFIC_PEPPER_REGEX`).
       - Ongeldige supermarktafdeling buiten de 7 vaste `SUPERMARKET_SECTIONS` of lege afdeling.
       - Ongeldig schaalcontract (`scalable: true` zonder `amount > 0`, of `scalable: false` met `amount !== null || unit !== null`).
       - Lege boodschappenlijst, lege `keukengerei`, lege `miseEnPlace`, lege `bereidingswijze`, of gebroken stapnummering.
       - Ongeldig `targetRecipeId` / `targetVariantId` of patch die niets wijzigt.
     - **Zachte A4-waarschuwingen** *(wel op te slaan, met duidelijke melding + link naar `A4-voorbeeld`)*:
       - `miseEnPlace.length > 5` of `bereidingswijze.length > 6`, of meer dan 20% tekstgroei t.o.v. origineel.
4. **Veilig opslaan, `Ongedaan maken` & `Herstel origineel`:**
   - Elke opslag schrijft een atomaire override + nieuwe `updatedAt` in `localStorage` (`receptenboek:v1:recipe-overrides`) en triggert één debounced Gist-push (bestaande 1200ms debounce in [`PantryContext.tsx`](file:///d:/dev/v0lky1-receptenboek/src/context/PantryContext.tsx)).
   - Direct na opslaan verschijnt een **`Ongedaan maken`**-banner (met Gist-sync-veilige verse timestamp, identiek aan de voorraad-kringloop).
   - Op elk aangepast recept kun je op elk moment de volledige diff t.o.v. het basisrecept bekijken én met één bevestigde klik **`Herstel origineel`** uitvoeren (met tombstone `deletedAt` in Gist zodat herstel ook op andere apparaten doorwerkt).

---

### Domeinmodellen, Opslag & Achterwaartse Compatibiliteit

- **Nieuwe `localStorage`-sleutels (gescheiden van publieke Gist-data waar nodig):**
  - `receptenboek:v1:ai-config` *(lokaal op apparaat, NOOIT in Gist)*:
    - Bij Optie B/C: `{ version: 1, mode: 'proxy', endpointUrl, accessToken }`
    - Bij Optie A: `{ version: 1, mode: 'direct', apiKey, model? }`
  - `receptenboek:v1:recipe-overrides` *(lokaal + automatisch meegesynct in privé Gist)*:
    ```ts
    export interface RecipeBodyOverride {
      effort?: EffortLevel;
      bereidingstijd?: string;
      extraKostenSchatting?: number;
      boodschappen?: GroceryGroup[];
      keukengerei?: string[];
      miseEnPlace?: string[];
      bereidingswijze?: PreparationStep[];
    }

    export interface RecipeOverrideEntry {
      recipeId: string;
      /** Override op de basisversie van dit recept (alleen gewijzigde velden). */
      base?: RecipeBodyOverride;
      /** Overrides per variant-id (bijv. "smoky-bbq"). */
      variants?: Record<string, RecipeBodyOverride>;
      /** Korte persoonlijke kooknotities/tips (bijv. max 5 per recept, elk max 220 tekens). */
      notes?: Array<{ id: string; text: string; createdAt: string }>;
      updatedAt: string;
    }

    export interface RecipeOverridesState {
      version: 1;
      byRecipeId: Record<string, RecipeOverrideEntry>;
      /** Tombstones voor "Herstel origineel" zodat verwijdering bij Gist-sync niet terugspringt. */
      deletedRecipeIds?: Record<string, string>;
      updatedAt?: string;
    }
    ```
- **Gist-sync & QR-koppeling (100% achterwaarts compatibel):**
  - `GistFilePayload` (`schemaVersion: 1`) in [`src/utils/gistSync.ts`](file:///d:/dev/v0lky1-receptenboek/src/utils/gistSync.ts#L69-L75) krijgt één optioneel veld `recipeOverrides?: RecipeOverridesState`. Oudere Gists zonder dit veld en oudere app-versies die dit veld niet kennen blijven foutloos werken.
  - `SyncPairingPayload` (`#sync-setup=...`, `{ v: 1, g, t }`) kan achterwaarts compatibel worden uitgebreid met optionele velden voor de AI-koppeling (alleen opgenomen als de gebruiker in `PantrySyncPanel` het opt-in vinkje aanzet, en expliciet vermeld in [`SyncPairingModal.tsx`](file:///d:/dev/v0lky1-receptenboek/src/components/SyncPairingModal.tsx) voordat er op `Koppelen` wordt geklikt).
- **Privacy & Gemini-dataminimalisatie:**
  - `store: false` op elk `v1/interactions`-verzoek (identiek aan `habit-builder`).
  - Stuur alleen het huidige recept (incl. actieve variant/`erbij`), geschaalde hoeveelheden, afgevinkte voortgang en actieve voorraad-labels mee — geen GitHub-tokens, geen andere persoonlijke gegevens.
  - In het instellingenpaneel een heldere 1-regelige privacy-noot dat vragen en receptcontext alleen bij actief gebruik naar Google Gemini worden gestuurd.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)

1. **Functioneel (Vitest unit- & integratietests):**
   - `buildCookingContext`: leidt correct de actuele kookfase (`voorbereiden` / `mise-en-place` / `koken` + actieve stap / `afronden`), geschaalde hoeveelheden, actieve variant, `erbij`-recepten en actieve voorraad-labels af.
   - `validateRecipeBody` (`src/utils/recipeValidation.ts`):
     - Keurt alle 41 bestaande receptbestanden in `data/recepten/*.json` 100% goed (geen drift met `scripts/validate-recipes.mjs`).
     - Blokkeert harde hoeveelheden in `miseEnPlace`/`bereidingswijze`, gecombineerde `"peper en zout"`, vage `"peper"`, ongeldige supermarktafdelingen en foutieve `scalable`/`amount`-combinaties; laat temperaturen (`180 °C`) en tijden (`20 min`) wel door.
   - `applyRecipePatch` & `mergeRecipeOverridesStates`:
     - Past patches foutloos toe op zowel basisrecept, specifieke `variant` (`?variant=...`) als gekoppeld `erbij`-recept.
     - Conflictloze LWW-merge per recept-ID + tombstones voor `Herstel origineel` + sync-veilige `Ongedaan maken`.
   - `aiAssistant` client (en eventuele Edge Function/Worker):
     - Correcte `v1/interactions` request/response-parsing (`reply`, `quickReplies` max 3, `recipeProposal`), automatische fallback van `gemini-4-hydrogen` naar `gemini-3.5-flash-lite` bij 404/5xx/timeout, en foutafhandeling zonder lekken van keys/tokens.
2. **Mobiele & Desktop UX + Accessibility (`390×844`, `360×800`, `1440×900`, `1280×768`):**
   - Nul horizontale overflow, nul JS/console-fouten, nul `axe-core` critical/serious WCAG 2.1 AA overtredingen (in zowel lichte als donkere modus, inclusief geopende Kookassistent-drawer, *Was → Wordt*-diffkaart en AI-instellingenpaneel).
   - Alle interactieve knoppen, start-chips, `quickReplies` en de zwevende `Kookhulp`-knop hebben touch-targets `>= 44×44 px`, heldere focus-ring, `Escape`-sluiten en correcte focus-terugkeer; op `360×800` blijft `Header` ongewijzigd en schoon.
   - Volledige **1-A4 printkaart-invariant** blijft 100% groen (inclusief op een recept mét toegepaste override en persoonlijke kooknotitie).
3. **E2E Playwright Walkthrough & Screenshots (`e2e/`):**
   - Volledige gemockte E2E-flow (zonder echte Gemini API-calls in CI):
     1. Niet-geconfigureerde staat openen → onboarding & directe route naar instellingen + offline handmatige notitie testen.
     2. AI-koppeling instellen → op `/recept/hutspot?erbij=omas-gehaktballen` (geschaald naar 6 personen, stap 1 afgevinkt) `Kookhulp` openen → verifieer context-subtitel (`Stap 2` / `6 pers.`) en start-chips.
     3. Snelle vraag stellen (via start-chip + vrije tekst) → gemockt antwoord + tikbare `quickReplies` testen.
     4. Blijvende receptaanpassing aanvragen → controleer *Was → Wordt*-diff + blokkade bij ongeldige patch → geldige patch bevestigen → verifieer directe doorwerking op `/recept/:id`, `A4-voorbeeld`, `/boodschappen` en `/` → test `Ongedaan maken` én `Herstel origineel`.
   - Verse screenshots in `e2e/screenshots/mobile/` en `e2e/screenshots/desktop/` (light & dark) van de Kookassistent-drawer, de *Was → Wordt*-voorstelkaart en het AI-instellingenpaneel, beoordeeld door `ui-ux-reviewer`.

---

## 8. Definitieve Besluiten (2026-12-21)

1. **Keuze A — AI-koppeling & secrets:** **BYOK aparte Gemini Auth Key** direct in `localStorage` (`POST https://generativelanguage.googleapis.com/v1/interactions`, native CORS geverifieerd, `store: false`, standaard `gemini-4-hydrogen` + fallback `gemini-3.5-flash-lite`), met aparte key t.o.v. `habit-builder` (zelfde Google AI Pro credits, eigen HTTP-referrer restrictie op `https://remcovolkers.github.io/v0lky1-receptenboek/*`). Deelbaar met vriendin via 1 scan met de lokale **Koppel-QR** (`#sync-setup=...`).
2. **Keuze B — 2-traps permanente receptaanpassingen ("Uitproberen → Definitief maken"):**
   - **Fase 1 (Uitproberen — direct in `localStorage` + gedeelde privé GitHub Gist):** Elke toegepaste aanpassing vervangt direct de aangepaste stap / mise-en-place / ingrediëntregel op het scherm met een heldere inline markering ***"Niet het origineel"*** + **`Toon origineel`**-knopje (én `Herstel origineel`). Zowel Remco als zijn vriendin zien dit direct (0 ms wachttijd).
   - **Fase 2 (Definitief opslaan in receptenboek):** Zodra de verbetering bevalt, zet één UX-vriendelijke knop **`Definitief opslaan in receptenboek`** de gevalideerde JSON via de GitHub Contents API rechtstreeks door naar `data/recepten/<slug>.json` (en `index.json` indien metadata wijzigt) op `remcovolkers/v0lky1-receptenboek` (`main`), met 1-tik `Kopieer recept-JSON` als fallback zonder schrijftoken. Een gepubliceerde override verbergt meteen de *"Niet het origineel"*-waarschuwing en ruimt zichzelf automatisch op zodra de nieuwe Pages-build live staat.
3. **Keuze C — Wat mag de AI blijvend aanpassen:** **Volledige gevalideerde receptpatches** (ingrediënten, mise-en-place, stappen, tijd, effort, keukengerei) **én** persoonlijke kooknotities — altijd via controleerbare *Was → Wordt*-diff + client-side `AGENTS.md`-validatie.
4. **Keuze D — Toegangspunt op `/recept/:id`:** **Compacte zwevende duimknop rechtsonder (`Kookhulp`)**, altijd bereikbaar tijdens stap 3/4 en verborgen op print.
5. **Keuze E — Alle V1 Quick Wins & consistentie-uitbreidingen meenemen:** centrale `effectiveRecipes`-laag (werkt door op `/`, `/recept/:id`, `/boodschappen`, pickers en `PrintCard`), voorraadbewuste vervangingshulp, fase-/stapbewuste start-chips, handmatige kooknotitie als offline fallback, directe brug vanaf `Gekookt!` en optionele meenemen in de lokale koppel-QR.
