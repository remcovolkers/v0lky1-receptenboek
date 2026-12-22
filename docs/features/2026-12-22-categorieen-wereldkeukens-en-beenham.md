# Feature Brief: Zuivere Categorieën, Wereldkeukens & Geglazuurde Beenham

- **Datum:** 2026-12-22
- **Status:** Opgeleverd (definitieve keuzes verwerkt: 16 losse hoofdcategorieën, 11 wereldkeukens met max. 2 fusion-keukens, vriendelijke empty states bij lege planken, GFC onder `Burgers, Pizza & Streetfood`, en `beenham-honing-mosterd-glaze` als volwaardig hoofdgerecht)
- **Impactniveau:** Groot (informatiearchitectuur, datamodel voor alle 41 recepten, Home-/Filter-/Detail-UX, AI- & GitHub-publicatieflow + recept-herontwerp)
- **Release- / migratie-impact:** Frontend + statische receptdata (`data/recepten/*.json` + `index.json`) + backwards-compatible mapping voor bestaande `localStorage` & GitHub Gist `recipeOverrides` (geen dataverlies)

---

## 1. Samenvatting & Doel

- **Kernvraag van gebruiker:** De huidige 7 receptcategorieën voelen scheefgegroeid en te veel gecombineerd (*Doordeweeks & Snel* overlapt met *Effort: Laag*, *Taart* zit verstopt bij *Ontbijt & Lunch*, en er is geen plek voor wereldkeukens zoals *Italiaans* en *Mexicaans*). Daarnaast hoort *Simpele Honing-Mosterd Glaze (voor Beenham)* niet als los sausje te zwerven maar een volwaardig beenham-gerecht te worden. Het systeem moet zijn ingericht op een groeiend receptenboek — niet kunstmatig combineren omdat een categorie nu nog klein is.
- **Gebruikersprobleem:**
  Uit een volledige audit van alle **41 recepten** in `data/recepten/` blijken vier concrete frictiepunten:
  1. **Overlap met Effort Level:** `Doordeweeks & Snel` bevat slechts 4 recepten, terwijl het receptenboek in totaal **19 recepten met `Effort: Laag`** telt (o.a. *Hutspot*, *Sticky Korean Beef Noodles*, *Gebraden Varkenshaas*, *Kimchi Smashburgers*, *Sloppy Joes*, *Maaltijdsalade*). De categorie voegt geen heldere betekenis toe naast het bestaande Effort-filter.
  2. **Ongelijke eetmomenten op één hoop:** `Ontbijt, Lunch & Bakken` (8 recepten) combineert hartige lunches (*Eier-wraps met kipfilet*, *Lunch-Frittata*) en een fruitsmoothie met volwaardige taarten, cakes en koekjes (*Oreo Cheesecake Hybride Taart*, *Tarta de Santiago*, *Cacao-Bananenbrood*, *Chewy Chocolate Chip Cookies*).
  3. **Samenvoegingen uit de beginfase:** `Soepen & Maaltijdsalades` (3 recepten) combineert warme wintersoepen met koude salades; `Vlees, Burgers & Streetfood` (7 recepten) mengt klassieke vlees-/kipstukken met *Detroit Style Pan-Pizza* (waar vlees zelfs optioneel is!); `Bijgerechten, Sauzen & Basis` (7 recepten) bevat naast aardappelroast en salades ook *Gelderse Rookworst* (vleescomponent) en een losse glaze zonder vlees.
  4. **Geen ruimte voor Wereldkeukens:** Wie op vrijdagavond zin heeft in *Italiaans* of *Mexicaans* kan daar nu niet op bladeren of filteren.
  5. **Onvolledig recept `honing-mosterd-glaze`:** Stap 2 zegt letterlijk *"Haal je beenham 15 tot 20 minuten voor het einde van de baktijd uit de oven"*, maar de beenham zelf ontbreekt op de boodschappenlijst, in de schaling en in de oventijd.
- **Belangrijkste gebruiksmomenten:**
  - *Mobiel (`390×844`, onderweg / op de bank / in de supermarkt):* Met één duim snel kiezen *"wat voor gerecht wil ik maken?"* (bijv. *Taart, Gebak & Zoet* of *Soepen*) óf *"welke wereldkeuken?"* (bijv. *Mexicaans* of *Italiaans*), zonder eindeloos scrollen en zonder verwarring met `Keuken: Remco / Melany`.
  - *Desktop (`1440×900` & `1280×768`, weekplanning & kookboekbeheer):* Strak, symmetrisch overzicht boven de vouw, snel kruisfilteren (bijv. *Italiaans* + *Effort: Laag*), en per recept zowel categorie als wereldkeuken direct kunnen bijsturen en definitief opslaan naar GitHub.

---

## 2. Gebruikersverhalen & Kernflows

1. **Bladeren op gerechtstype:** Als thuiskok wil ik op Home direct kiezen uit zuivere gerechtscategorieën (zoals *Taart, Gebak & Zoet*, *Soepen*, *Vlees & Kip* of *Burgers, Pizza & Streetfood*) zonder overlap met *Effort*, zodat ik intuïtief vind waar ik trek in heb.
2. **Bladeren & filteren op wereldkeuken:** Als thuiskok wil ik op Home met één tik overschakelen naar *Wereldkeukens* (*Italiaans*, *Mexicaans*, *Aziatisch*, *Hollands*, enz.) én in de `Filter`-sheet kunnen combineren (bijv. *Mexicaans* + *Effort: Laag*), zodat een gerecht als *Tarta de Santiago* zowel bij *Taart, Gebak & Zoet* als bij *Spaans* vindbaar is.
3. **Volwaardig Beenham-gerecht koken:** Als thuiskok wil ik *Geglazuurde Beenham met Honing-Mosterd Glaze* als compleet hoofdgerecht openen, schalen op aantal personen en op 1 A4 kunnen printen (inclusief de beenham zelf op mijn boodschappenlijst en optionele bijgerechten zoals *Snelle Aardappel Roast* en *Zoetzure Komkommersla*).
4. **Snel herindelen & groeien:** Als beheerder van een groeiend receptenboek wil ik via `⋯ → Categorie & wereldkeuken` (of via de Kookassistent) elk recept direct kunnen herindelen en definitief naar GitHub kunnen opslaan, waarbij ook nieuwe categorieën (*Vis & Vega*, *Sauzen & Basis*) en keukens (*Grieks*, *Indiaas*) direct beschikbaar zijn.

---

## 3. Must-Have Scope (V1)

### 3.1 Strategische Taxonomie-vergelijking (Waarom 2 assen essentieel zijn)

| Criterium | **Optie A: Twee schone assen (`categorie` + `keuken`) — Aanbevolen** | **Optie B: Alles in één platte `categorie`-lijst (~14–16 items)** | **Optie C: Twee assen, beide direct als gestapelde blokken op Home** |
|---|---|---|---|
| **Twijfelgevallen?** | **Nul:** *Tarta de Santiago* = `Taart, Gebak & Zoet` + `Spaans`. *Chili con Carne* = `Stoof & Ovenschotels` + `Mexicaans`. *Bolognese* = `Pasta & Risotto` + `Italiaans`. | **Structureel:** Je moet steeds kiezen tussen gerechtstype óf land. Bij 100+ recepten raak je gerechten kwijt. | **Nul** (zelfde schone datamodel als Optie A). |
| **Kruisfilteren** | Ja: bijv. *Italiaans + Effort: Laag* of *Mexicaans + Burgers, Pizza & Streetfood*. | Niet mogelijk (1 enkel veld). | Ja. |
| **Rust op mobiel (`390×844`)** | **Hoog:** Onderstreepte tab `Gerechten \| Wereldkeukens` houdt tegels compact boven/rond de vouw. | Matig: lange lijst gemengde tegels door elkaar. | Lager: 12 gerechtstegels + 10 keukentegels = 11 rijen scrollen op mobiel. |
| **Schaalbaarheid (100+ recepten)** | **Uitstekend:** Elke as blijft overzichtelijk en zelfstandig uitbreidbaar. | Slecht: categorieën groeien scheef en overlappen. | Goed op desktop, lang op mobiel. |

**Aanbeveling Business Analyst:** Kies **Optie A** — een verplicht, zuiver `categorie`-veld (gerechtstype) plus een optioneel `keuken`-veld (wereldkeuken, in de UI gelabeld als **Wereldkeuken** om verwarring met `Keuken: Remco / Melany` uit te sluiten).

---

### 3.2 Voorgestelde Hoofdcategorieën (13 zuivere gerechtstypen)

Geen effort-categorie meer (`Doordeweeks & Snel` vervalt volledig ten gunste van `Effort: Laag`), geen gemengde ontbijt/taart- of soep/salade-combinaties, en bewust voorbereid op uitbreiding:

| # | Nieuwe Categorie | Korte beschrijving / groeirichting | Nu (#) |
|---|---|---|---|
| 1 | **Vlees & Kip** | Hoofdstukken vlees & kip (oven, braadpan, vlees bij stamppot) | 7 |
| 2 | **Vis & Vega** | Zalm, garnalen, witvis en vegetarische hoofdgerechten *(klaar voor groei)* | 0 |
| 3 | **Stoof & Ovenschotels** | Langzaam gegaarde stoven, braadpan-klassiekers, pies & gratins | 6 |
| 4 | **Eenpans & Stamppot** | Directe eenpansmaaltijden (aardappelschotels, shakshuka) & stamppotten | 4 |
| 5 | **Pasta & Risotto** | Alle pastagerechten, sauzen met pasta en risotto's *(klaar voor groei)* | 1 |
| 6 | **Rijst & Noedels** | Aziatische noedels, wokrijst, curry met rijst, jambalaya | 3 |
| 7 | **Burgers, Pizza & Streetfood** | Smashburgers, broodjes, pan-pizza, fajita's, taco's, wraps | 4 |
| 8 | **Soepen** | Heldere en gebonden maaltijd- en voorgerechtsoepen | 2 |
| 9 | **Salades & Bowls** | Maaltijdsalades, poké bowls, burrito bowls *(klaar voor groei)* | 1 |
| 10 | **Ontbijt & Lunch** | Pannenkoeken, frittata, eier-wraps, smoothies, tosti's | 4 |
| 11 | **Taart, Gebak & Zoet** | Taarten, cakes, bananenbrood, koekjes, desserts | 4 |
| 12 | **Bijgerechten & Borrel** | Aardappels voor erbij, bij-salades, groentebijgerechten, borrelhapjes | 5 |
| 13 | **Sauzen & Basis** | Glazes, dressings, pesto, chimichurri, pizzadeeg, bouillon *(klaar voor groei)* | 0 |

> **Grid-symmetrie op Home:** Met de bestaande regel dat lege categorieën nog niet als tegel op Home verschijnen (wel direct kiesbaar in `RecipeCategoryDrawer`, `Filter` en `AGENTS.md`), toont Home nu **11 gevulde categorieën + `Alle recepten` = exact 12 tegels** → **3×4 op desktop** en **6×2 op mobiel**. Zodra het eerste *Vis & Vega*- of *Sauzen & Basis*-recept wordt toegevoegd, verschijnt de tegel vanzelf.

---

### 3.3 Voorgestelde Wereldkeukens (`keuken`, optioneel — 11 herkenbare keukens)

Geen overlappende container-term zoals *"Mediterraans"* naast losse landen, en optioneel zodat neutrale recepten (zoals *Fruitsmoothie* of *Eier-wraps*) niet kunstmatig in een land worden geperst:

| # | Wereldkeuken | Wat valt eronder | Nu (# primair) | Met fusion (max. 2) |
|---|---|---|---|---|
| 1 | **Hollands** | Stamppot, AVG, pannenkoeken, Vlaams/Hollands stoofvlees | 12 | 12 |
| 2 | **Amerikaans** | Burgers, BBQ, diner-klassiekers, Cajun, cheesecakes, cookies | 9 | 9 |
| 3 | **Italiaans** | Pasta, gratin, frittata, Italiaanse salades, pizza | 4 | 5 *(+ Detroit Pizza)* |
| 4 | **Mexicaans** | Tex-Mex, chili, fajita's, taco's, enchilada's | 3 | 3 |
| 5 | **Brits & Pub** | Cottage pie, Sunday roast potatoes, pub-klassiekers | 3 | 3 |
| 6 | **Midden-Oosters** | Turks, Levantijns, Noord-Afrikaans (shakshuka, sucuk, mezze) | 2 | 2 |
| 7 | **Frans** | Vinaigrettes, bistro-kip, quiches, uiensoep, stoof | 2 | 2 |
| 8 | **Aziatisch** | Koreaans, Japans, Thais, Chinees, Indonesisch *(later opsplitsbaar)* | 1 | 3 *(+ Kimchi Burgers & Gochujang Fajita's)* |
| 9 | **Spaans** | Tarta de Santiago, tapas, paella, patatas bravas | 1 | 1 |
| 10 | **Grieks** | Gyros, souvlaki, moussaka, tzatziki *(klaar voor groei)* | 0 | 0 |
| 11 | **Indiaas** | Curry's, tikka masala, dahl, naan *(klaar voor groei)* | 0 | 0 |
| — | *(Geen specifieke keuken)* | Neutrale/universele recepten (*Aardappel Roast*, *Bananenbrood*, *Eier-wraps*, *Fruitsmoothie*) | 4 | 4 |

---

### 3.4 Complete Herindelingstabel voor ALLE 41 Huidige Recepten

| # | Recept (`id`) | Huidige categorie | Effort | Rol | Nieuwe Categorie | Wereldkeuken *(primair)* |
|---|---|---|---|---|---|---|
| 1 | Klassieke smeuïge Hutspot (`hutspot`) | Stoof, Oven & Comfort | Laag | hoofdgerecht | Eenpans & Stamppot | Hollands |
| 2 | Oma's sappige Gehaktballen met uienjus (`omas-gehaktballen`) | Vlees, Burgers & Streetfood | Gemiddeld | bijgerecht | Vlees & Kip | Hollands |
| 3 | Gelderse Rookworst met snelle stamppotjus (`rookworst-met-stamppotjus`) | Bijgerechten, Sauzen & Basis | Laag | bijgerecht | Vlees & Kip | Hollands |
| 4 | Sticky Korean Beef Noodles (`sticky-korean-beef-noodles`) | Pasta, Rijst & Noedels | Laag | hoofdgerecht | Rijst & Noedels | Aziatisch |
| 5 | Eenpans Boeren-Aardappelschotel met Spek en Groente (`boeren-aardappelschotel-met-spek`) | Doordeweeks & Snel | Laag | hoofdgerecht | Eenpans & Stamppot | Hollands |
| 6 | **Geglazuurde Beenham met Honing-Mosterd Glaze** *(vervangt `honing-mosterd-glaze` → `beenham-honing-mosterd-glaze`)* | Bijgerechten, Sauzen & Basis | Laag | **hoofdgerecht** | **Vlees & Kip** | Hollands |
| 7 | Gebraden Varkenshaas in Roomboter (`gebraden-varkenshaas`) | Vlees, Burgers & Streetfood | Laag | hoofdgerecht | Vlees & Kip | Hollands |
| 8 | Snelle Aardappel Roast uit de Oven (`snelle-aardappel-roast`) | Bijgerechten, Sauzen & Basis | Laag | bijgerecht | Bijgerechten & Borrel | — |
| 9 | Frisse Zoetzure Komkommersla met Dille (`zoetzure-komkommersla`) | Bijgerechten, Sauzen & Basis | Laag | bijgerecht | Bijgerechten & Borrel | Hollands |
| 10 | Eenpansgerecht met Rookworst, Rijst en Groenten (`eenpansgerecht-rookworst-rijst`) | Pasta, Rijst & Noedels | Gemiddeld | hoofdgerecht | Rijst & Noedels | Hollands |
| 11 | Kruidige Eenpans-Jambalaya (Kip & Rookworst) (`eenpans-jambalaya-kip-rookworst`) | Pasta, Rijst & Noedels | Gemiddeld | hoofdgerecht | Rijst & Noedels | Amerikaans |
| 12 | Één-Pan Wonder (Kip & Sucuk Stoof) (`kip-sucuk-stoof`) | Stoof, Oven & Comfort | Gemiddeld | hoofdgerecht | Stoof & Ovenschotels | Midden-Oosters |
| 13 | Chicken Pot Pie uit de Gietijzeren Pan (`chicken-pot-pie-gietijzeren-pan`) | Stoof, Oven & Comfort | Hoog | hoofdgerecht | Stoof & Ovenschotels | Amerikaans |
| 14 | Kimchi Crunch Smashburgers (`kimchi-crunch-smashburgers`) | Vlees, Burgers & Streetfood | Laag | hoofdgerecht | Burgers, Pizza & Streetfood | Amerikaans *(+ Aziatisch)* |
| 15 | Aussie Pub Style Chicken Parmy (`aussie-chicken-parmy`) | Vlees, Burgers & Streetfood | Gemiddeld | hoofdgerecht | Vlees & Kip | Brits & Pub |
| 16 | Krokante Roast Potatoes (Voorgekookt & Opgeruwd) (`krokante-roast-potatoes`) | Bijgerechten, Sauzen & Basis | Gemiddeld | bijgerecht | Bijgerechten & Borrel | Brits & Pub |
| 17 | Frisse Tuinsalade met Mosterd-Vinaigrette (`frisse-tuinsalade`) | Bijgerechten, Sauzen & Basis | Laag | bijgerecht | Bijgerechten & Borrel | Frans |
| 18 | GFC (Homemade Crispy Fried Chicken) (`gfc-crispy-fried-chicken`) | Vlees, Burgers & Streetfood | Hoog | hoofdgerecht | Vlees & Kip | Amerikaans |
| 19 | Gevulde Groentesoep met Gehaktballetjes en Vermicelli (`gevulde-groentesoep-gehaktballetjes`) | Soepen & Maaltijdsalades | Gemiddeld | hoofdgerecht | Soepen | Hollands |
| 20 | Klassieke Hollandse Kippensoep *(5 varianten)* (`klassieke-hollandse-kippensoep`) | Soepen & Maaltijdsalades | Gemiddeld–Hoog | hoofdgerecht | Soepen | Hollands |
| 21 | Klassieke Hollandse Pannenkoeken (Spek & Rumrozijnen) (`hollandse-pannenkoeken-spek-rumrozijnen`) | Ontbijt, Lunch & Bakken | Gemiddeld | hoofdgerecht | Ontbijt & Lunch | Hollands |
| 22 | Oreo Cheesecake Hybride Taart (26 cm) (`oreo-cheesecake-hybride-taart`) | Ontbijt, Lunch & Bakken | Hoog | hoofdgerecht | Taart, Gebak & Zoet | Amerikaans |
| 23 | Cottage Pie uit de Gietijzeren Pan (`cottage-pie-gietijzeren-pan`) | Stoof, Oven & Comfort | Gemiddeld | hoofdgerecht | Stoof & Ovenschotels | Brits & Pub |
| 24 | Stoofvlees met Bokbier en Ontbijtkoek (`stoofvlees-met-bokbier`) | Stoof, Oven & Comfort | Hoog | hoofdgerecht | Stoof & Ovenschotels | Hollands |
| 25 | Ragù alla Bolognese met Chipotle (Dubbele Batch) (`ragu-alla-bolognese-chipotle`) | Pasta, Rijst & Noedels | Hoog | hoofdgerecht | Pasta & Risotto | Italiaans |
| 26 | Aardappel-Bolognese Gratin uit de Oven (`aardappel-bolognese-gratin`) | Stoof, Oven & Comfort | Gemiddeld | hoofdgerecht | Stoof & Ovenschotels | Italiaans |
| 27 | Pan-Pizza / Detroit Style Pizza (Gietijzeren Pan) (`detroit-style-pan-pizza`) | Vlees, Burgers & Streetfood | Hoog | hoofdgerecht | Burgers, Pizza & Streetfood | Amerikaans *(+ Italiaans)* |
| 28 | Kruidige Shakshuka met Rundergehakt (`shakshuka-met-rundergehakt`) | Doordeweeks & Snel | Laag | hoofdgerecht | Eenpans & Stamppot | Midden-Oosters |
| 29 | Staand Geroosterde Hele Kip met Aardappels (`staand-geroosterde-hele-kip`) | Stoof, Oven & Comfort | Gemiddeld | hoofdgerecht | Vlees & Kip | Frans |
| 30 | Mexicaanse Aardappelschotel met Gehakt (`mexicaanse-aardappelschotel`) | Doordeweeks & Snel | Laag | hoofdgerecht | Eenpans & Stamppot | Mexicaans |
| 31 | Klassieke Chili con Carne (`chili-con-carne`) | Stoof, Oven & Comfort | Gemiddeld | hoofdgerecht | Stoof & Ovenschotels | Mexicaans |
| 32 | Mexicaans-Koreaanse Fajita's met Gochujang-Kip (`gochujang-kip-fajitas`) | Doordeweeks & Snel | Laag | hoofdgerecht | Burgers, Pizza & Streetfood | Mexicaans *(+ Aziatisch)* |
| 33 | Eiwitrijk Cacao-Bananenbrood (Extra Eieren) (`cacao-bananenbrood-extra-ei`) | Ontbijt, Lunch & Bakken | Gemiddeld | hoofdgerecht | Taart, Gebak & Zoet | — |
| 34 | Lunch-Frittata uit de Oven met Spinazie & Paprika (`oven-lunch-frittata`) | Ontbijt, Lunch & Bakken | Laag | hoofdgerecht | Ontbijt & Lunch | Italiaans |
| 35 | Snelle Eier-Wraps met Kipfilet en Zuivelspread (`eier-wraps-kipfilet-zuivelspread`) | Ontbijt, Lunch & Bakken | Laag | hoofdgerecht | Ontbijt & Lunch | — |
| 36 | Chewy Chocolate Chip Cookies (`chewy-chocolate-chip-cookies`) | Ontbijt, Lunch & Bakken | Gemiddeld | hoofdgerecht | Taart, Gebak & Zoet | Amerikaans |
| 37 | Krokante Pigs in a Blanket (`pigs-in-a-blanket`) | Bijgerechten, Sauzen & Basis | Laag | bijgerecht | Bijgerechten & Borrel | Amerikaans |
| 38 | Maaltijdsalade met Gegrilde Kip, Avocado & Mozzarella (`maaltijdsalade-kip-avocado-mozzarella`) | Soepen & Maaltijdsalades | Laag | hoofdgerecht | Salades & Bowls | Italiaans |
| 39 | Tropische Fruitsmoothie (Banaan, Mango & Aardbei) (`tropische-fruitsmoothie-kokosyoghurt`) | Ontbijt, Lunch & Bakken | Laag | hoofdgerecht | Ontbijt & Lunch | — |
| 40 | Sloppy Joes *(4 varianten)* (`sloppy-joes`) | Vlees, Burgers & Streetfood | Laag–Gemiddeld | hoofdgerecht | Burgers, Pizza & Streetfood | Amerikaans |
| 41 | Tarta de Santiago (Glutenvrije Amandelcake) (`tarta-de-santiago`) | Ontbijt, Lunch & Bakken | Gemiddeld | hoofdgerecht | Taart, Gebak & Zoet | Spaans |

---

### 3.5 Herontwerp: `honing-mosterd-glaze` → Volwaardig Beenham-gerecht

- **Huidige situatie in de repo:**
  - `data/recepten/honing-mosterd-glaze.json` is nu een los 5-minuten bijgerecht met 4 kruidenierswaren (`honing`, `grove mosterd`, `bruine basterdsuiker`, `zwarte peper`), zonder beenham op de boodschappenlijst.
  - Enige koppeling in alle 41 bestanden: `data/recepten/boeren-aardappelschotel-met-spek.json` verwijst in `aanbevolenErbij.receptIds` naar `["honing-mosterd-glaze", "zoetzure-komkommersla"]`.
- **Voorstel voor V1 (Aanbevolen):**
  - Vervang `honing-mosterd-glaze.json` door een volwaardig, 1-A4 kookklaar hoofdgerecht **`Geglazuurde Beenham met Honing-Mosterd Glaze`** (`id: "beenham-honing-mosterd-glaze"`):
    - `categorie: "Vlees & Kip"`, `keuken: "Hollands"`, `rol: "hoofdgerecht"`, `effort: "Laag"` *(~10 min actief werk + 40–45 min oven)*, `basisPersonen: 4`, `bereidingstijd: "ca. 55 minuten"`, `extraKostenSchatting: 10.0` (naturel beenham ca. 700 gram ~€8,50 + bruine basterdsuiker ~€1,50; honing, grove mosterd, olijfolie en zwarte peper zijn voorraad).
    - Volledige bereiding: oven voorverwarmen (180 °C), beenham droogdeppen en ruitjes in de vetkap insnijden, rondom garen tot bijna op kerntemperatuur, laatste 15–20 min royaal lakken met de honing-mosterd glaze voor een karamelkorst (kern 62–65 °C), 10 min rusten onder losse folie en in plakken snijden.
    - `aanbevolenErbij`: `selectie: "meerdere"`, `receptIds: ["snelle-aardappel-roast", "zoetzure-komkommersla"]` (eventueel ook `boeren-aardappelschotel-met-spek` als optie).
  - Werk `data/recepten/boeren-aardappelschotel-met-spek.json` bij: vervang `"honing-mosterd-glaze"` in `aanbevolenErbij.receptIds` door `"beenham-honing-mosterd-glaze"` zodat er **nul dode koppelingen** ontstaan en je nog steeds met 1 tik Boeren-Aardappelschotel + Geglazuurde Beenham + Komkommersla kunt combineren!
  - Voeg een nette route-redirect toe voor `/recept/honing-mosterd-glaze` → `/recept/beenham-honing-mosterd-glaze` zodat eventuele oude bookmarks blijven werken.

### 3.6 V1 Must-Have Checklist
- [ ] Nieuwe zuivere `RECIPE_CATEGORIES` (13 stuks) en optionele `RECIPE_CUISINES` (11 stuks) vastleggen in `src/types/recipe.ts`, `scripts/validate-recipes.mjs`, `src/utils/recipeValidation.ts` en `AGENTS.md`.
- [ ] Alle 41 receptbestanden + `data/recepten/index.json` herindelen volgens de goedgekeurde tabel.
- [ ] `honing-mosterd-glaze` omvormen naar volwaardig hoofdgerecht `beenham-honing-mosterd-glaze` + koppeling in `boeren-aardappelschotel-met-spek.json` bijwerken + apart voorraad-item `hele-beenham` in `src/utils/pantry.ts`.
- [ ] Home uitbreiden met rustige onderstreepte schakelaar **`Gerechten | Wereldkeukens`** boven het tegelraster + URL-ondersteuning (`?cat=...`, `?keuken=...`, `?tab=keukens`, browser-terug).
- [ ] `RecipeFilterDrawer` uitbreiden met sectie **Wereldkeuken** zodat vrij kruisfilteren (Categorie + Wereldkeuken + Effort + Type) werkt.
- [ ] `RecipeCategoryDrawer` uitbreiden zodat op `/recept/:id` zowel **Categorie** als **Wereldkeuken** direct gewijzigd, gesynct en definitief naar GitHub gepubliceerd kunnen worden.
- [ ] Achterwaartse compatibiliteit voor oude categorienamen in `localStorage` / GitHub Gist `recipeOverrides` en URL-bookmarks.

---

## 4. Ideeën van de Business Analyst ("Wat past hier logisch bij?")

### Consistentie-scan: Soortgelijke plekken in de app
*Alle plekken in de codebase waar receptcategorieën of zoek-/metadata-patronen terugkomen en die we in één moeite consistent moeten bijwerken:*

- [ ] **`src/utils/variants.ts` (`variantSearchableText`):** Neem `keuken` op in de zoektekst zodat typen van `"Italiaans"`, `"Mexicaans"` of `"Spaans"` op Home én in `ShoppingRecipePickerDrawer` direct alle recepten uit die wereldkeuken vindt.
- [ ] **`src/components/AddOnPickerDrawer.tsx`:** Gebruikt nu een eigen inline zoekfilter (`titel`, `categorie`, ingrediënten); breid die uit met `keuken` zodat je ook in *"+ Kies erbij"* kunt zoeken op bijv. `"Hollands"` of `"Brits"`.
- [ ] **`src/pages/RecipeDetailPage.tsx` (kop-metadata & inline diff):** Toon `keuken` rustig achter `categorie` in `.recipe-editorial-meta` (bijv. `Stoof & Ovenschotels · Italiaans · Gemiddeld · 55 min`) inclusief inline `(was: …)` wanneer aangepast.
- [ ] **`src/components/PrintCard.tsx`:** Toon optioneel `keuken` subtiel in `.print-card-kicker` (op dezelfde regel naast categorie — kost 0 px extra hoogte, 1-A4 invariant blijft 100% intact).
- [ ] **`src/utils/aiAssistant.ts` & `src/utils/cookingContext.ts`:** Geef de Kookassistent zowel de actuele `categorie` als `keuken` mee in `CookingAssistantContext`, maak het aantal categorieën in de system prompt dynamisch (nu staat er hardcoded `"7 vaste categorieën"`), en ondersteun `update_meta.keuken` zodat je ook in de chat kunt zeggen *"zet deze onder Mexicaans"*.
- [ ] **`src/utils/githubPublish.ts`:** Laat `indexEntryNeedsUpdate()` ook wijzigingen in `keuken` detecteren en atomair meeschrijven naar `data/recepten/index.json` (anders faalt `validate-recipes.mjs` in CI op metadata-drift!).
- [ ] **`src/utils/recipeOverrides.ts`:** Ondersteun `keuken?: RecipeCuisine | null` in overrides, inline diffs en Gist-sync, en voeg een `LEGACY_CATEGORY_MAP` toe zodat een eventuele oude `categorie`-override in iemands Gist of `localStorage` veilig wordt gemapt zonder data te verliezen of te crashen.
- [ ] **`src/utils/pantry.ts` (`hele-beenham` vs. `ham`):** Nu staat `'beenham'` als alias op `id: 'ham'` (*Beenham / achterham*, €3,00 vleeswaren voor *Aussie Chicken Parmy*). Splits dit schoon naar een eigen catalogusitem `hele-beenham` (~€8,50) zodat de dynamische kostenberekening en `pantry.test.ts` exact blijven kloppen.
- [ ] **`src/utils/categoryIcons.ts`:** Geef elke nieuwe categorie een eigen herkenbaar `lucide-react` lijnicoon (o.a. `CakeSlice` voor *Taart, Gebak & Zoet*, `Salad` voor *Salades & Bowls*, `Fish` voor *Vis & Vega*, `Pizza` voor *Burgers, Pizza & Streetfood*, `CookingPot` voor *Eenpans & Stamppot*).
- [ ] **`AGENTS.md`:** Werk Deel 1 (Vaste Categorieën + nieuwe Vaste Wereldkeukens + JSON-voorbeeld) bij zodat elk nieuw recept dat we samen toevoegen direct de nieuwe taxonomie gebruikt.

### Aanbevolen om direct mee te nemen (V1 Quick Wins)
- [ ] **Geen verwarring tussen huishouden en wereldkeuken:** Gebruik in alle zichtbare UI consequent **`Wereldkeuken` / `Wereldkeukens`** (zodat `Keuken: Remco ↔` in de statusstrip op Home nooit botst met culinaire keukens).
- [ ] **Snelle `≤ 30 min` / `Effort: Laag` vindbaarheid behouden:** Nu `Doordeweeks & Snel` verdwijnt, maak de bestaande `Effort: Laag`-optie extra duidelijk als *"Laag · Snel klaar (≤ 25–30 min)"*.
- [ ] **Compacte tegelhoogte op mobiel (`min-height: 92px` i.p.v. `108px`):** Met 12 tegels op Home passen alle 6 rijen op mobiel (`390×844`) vrijwel in één blik zonder dat de pagina zwaar of lang aanvoelt, terwijl touch-targets ruim boven `44×44 px` blijven.
- [ ] **URL-redirect `/recept/honing-mosterd-glaze` → `/recept/beenham-honing-mosterd-glaze`:** Bestaande bookmarks of gedeelde links naar de oude glaze landen direct netjes op het nieuwe Beenham-gerecht.

### Logische vervolgstappen (V2 / Later)
- [ ] **Gericht aanvullen van de "witte vlekken" in het receptenboek:**
  - *Vis & Vega (0):* bijv. Zalm uit de oven met citroen-dille, Knoflookgarnalen pasta, Vegetarische curry.
  - *Sauzen & Basis (0):* bijv. Huisgemaakte Chimichurri, Verse Pesto, Knoflooksaus/Aioli, Basis Pizzadeeg.
  - *Pasta & Risotto (1), Salades & Bowls (1), Grieks (0), Indiaas (0), Aziatisch (1), Spaans (1):* gericht mooie favorieten uitbreiden via Modus 1 & 2.
- [ ] **Verder opsplitsen van `Aziatisch` (zodra er 8+ Aziatische recepten zijn):** Bijv. in *Koreaans*, *Indonesisch*, *Thais*, *Japans/Chinees*.
- [ ] **Dieet-/kenmerk-tags (`Vegetarisch`, `Glutenvrij`, `In te vriezen`):** Pas zinvol wanneer *Vis & Vega* en glutenvrije baksels (zoals *Tarta de Santiago*) groter worden — nu nog niet nodig.
- [ ] **Varianten op Geglazuurde Beenham:** Bijv. *Honing-Mosterd* (basis) vs. *Ketjap-Knoflook* of *Bier-Stroop* via het bestaande `varianten`-systeem.

### Bewust Buiten Scope (V1)
- **Zelf vrije categorieën of keukens kunnen aanmaken in de UI:** Vaste gecureerde lijsten houden Home, iconen, AI-validatie en A4-printkaarten schoon en voorkomen versnippering (*"Mexicaans"* vs. *"Tex-Mex"* vs. *"Mexicaanse"*).
- **Vlaggetjes-emoji's op Wereldkeukens-tegels:** Botst met *Warm Editorial Paper* (pure typografie & verfijnde lijniconen).
- **Direct nieuwe recepten verzinnen voor lege categorieën tijdens deze migratie:** Eerst de taxonomie + Beenham schoon neerzetten en verifiëren; daarna gericht nieuwe recepten toevoegen in Modus 1/2.

---

## 5. UX- & Schermimpact (Mobiel & Desktop)

- **Routes / Navigatie:**
  - Geen nieuwe top-level navigatietabs nodig (`Recepten`, `Boodschappen`, `Voorraad` blijven ongewijzigd).
  - Home (`/`) krijgt boven het tegelraster een rustige `.underline-tabs` schakelaar: **`Gerechten`** | **`Wereldkeukens`**.
  - URL-state: `/?cat=...`, `/?keuken=...`, `/?tab=keukens`, `/?weergave=alle` — volledig deelbaar en met werkende browser-terugknop.
  - Route-redirect in `src/App.tsx`: `/recept/honing-mosterd-glaze` → `/recept/beenham-honing-mosterd-glaze` (`replace`).
- **Mobiel (`390×844`):**
  - 2-koloms tegelgrid (`min-height: 92px`), ruime touch-targets (`>= 44×44 px` ook op de `.underline-tabs` en alle filter-/drawer-rijen).
  - Boven de vouw direct zichtbaar: zoekbalk + `Filter`, statusstrip (`41 recepten · Remco ↔ · Sorteer`), tabs `Gerechten | Wereldkeukens` en de eerste 3–4 rijen tegels.
  - Nul pills, nul horizontale scrollbars; `Filter`-drawer en `Categorie & wereldkeuken`-drawer scrollen netjes binnen het modal met werkend focusbeheer.
- **Desktop (`1440×900` & `1280×768`):**
  - 4-koloms tegelgrid: 11 gevulde categorieën + `Alle recepten` = **exact 3 volle rijen van 4** volledig boven de vouw.
  - Op `Wereldkeukens`-tab: 9 gevulde keukens + `Alle recepten` = 10 tegels (en 12 zodra *Grieks* & *Indiaas* gevuld zijn).
  - Toetsenbordnavigatie: `/` focust zoekveld, pijltjestoetsen werken op de tabs en op radiogroups in `RecipeCategoryDrawer`, `Escape` sluit elke drawer en geeft focus terug aan de trigger.
- **Lege-, laad- & foutstaten:**
  - Kruisfilter zonder resultaat (bijv. *Spaans* + *Soepen*) toont de bestaande rustige lege staat met 1-klik *"Alle filters wissen"*.
  - Categorieën/keukens met `0` recepten worden op Home (in het tegelraster) niet als lege tegel getoond (of optioneel wel — zie beslispunt 4), maar zijn in `Filter` (gedempt met `0`), `Categorie & wereldkeuken`-drawer en `AGENTS.md` wél direct beschikbaar.
  - Ongeldige/verouderde `?cat=...` of `?keuken=...` query-params vallen veilig terug zonder foutmelding of lege witte pagina.

---

## 6. Data-, API- & Architectuurimpact

- **Domeinmodellen / Schema's:**
  - `src/types/recipe.ts`:
    - Vervang `RECIPE_CATEGORIES` door de 13 nieuwe waarden.
    - Voeg `RECIPE_CUISINES` (`RecipeCuisine`) toe.
    - Voeg optioneel `keuken?: RecipeCuisine` (of `keukens?: RecipeCuisine[]` — zie beslispunt 3) toe aan `Recipe` en `RecipeIndexEntry`.
  - `data/recepten/*.json` (41 bestanden) + `data/recepten/index.json`:
    - Bijwerken van `categorie` + toevoegen van `keuken` op alle recepten.
    - Vervangen van `honing-mosterd-glaze.json` door `beenham-honing-mosterd-glaze.json` en bijwerken van `boeren-aardappelschotel-met-spek.json`.
- **Validatie, Sync & Publicatie:**
  - `scripts/validate-recipes.mjs` & `src/utils/recipeValidation.ts`: valideren van de nieuwe categorieën én `keuken` (incl. index-synchronisatiecheck).
  - `src/utils/recipeOverrides.ts`: uitbreiden met `keuken?: RecipeCuisine | null`, `serializeCanonicalRecipeJson()` (met vaste veldvolgorde direct na `categorie`), `computeActiveBodyInlineDiff()` en `LEGACY_CATEGORY_MAP`.
  - `src/utils/githubPublish.ts`: `indexEntryNeedsUpdate()` uitbreiden met `keuken`-check en update.
  - `src/utils/aiAssistant.ts` & `src/utils/cookingContext.ts`: `update_meta.keuken` + dynamische lijst categorieën/keukens.
  - `src/utils/pantry.ts`: apart voorraad-item `hele-beenham` (€8,50) los van vleeswaren `ham` (€3,00).
- **Achterwaartse compatibiliteit (100% veilig voor bestaande data van Remco & Melany):**
  - Bestaande `localStorage` / GitHub Gist `recipeOverrides` met een oude categorienaam worden via `LEGACY_CATEGORY_MAP` netjes gemapt (of opgeschoond bij `"Doordeweeks & Snel"`), nooit een parse-fout.
  - Bestaande Gist `pantry`, `pins` en `shoppingList` blijven 100% compatibel (onbekende `recipeId` zoals een oud gepind `honing-mosterd-glaze` wordt veilig genegeerd of omgezet).
  - Bestaande recepten zonder `keuken`-veld (bijv. toekomstige neutrale recepten) zijn volledig geldig.

---

## 7. Acceptatiecriteria & Testplan (`ui-ux-reviewer` + Playwright)

1. **Data- & Schema-integriteit:**
   - `npm run validate:recipes` slaagt met 0 fouten over alle 41 recepten + `index.json` (incl. `aanbevolenErbij`-integriteit na hernoeming van `honing-mosterd-glaze` naar `beenham-honing-mosterd-glaze`).
   - `npm test` (Vitest) slaagt 100%, inclusief nieuwe tests voor:
     - `LEGACY_CATEGORY_MAP` in `recipeOverrides.test.ts` + `keuken`-override/diff/Gist-merge;
     - `githubPublish.test.ts` atomaire commit wanneer `keuken` wijzigt;
     - `variants.test.ts` & `pantry.test.ts`: kosten-invariant bij standaard 22 voorraadproducten op alle 41 recepten (incl. nieuwe Beenham met `hele-beenham` los van `ham`), en zoeken op wereldkeuken.
2. **1-A4 Printkaart Invariant:**
   - `/recept/beenham-honing-mosterd-glaze` (zowel los als gecombineerd met `snelle-aardappel-roast` en `zoetzure-komkommersla`) past onder `@media print` schoon op exact **1 enkele A4-pagina** met geschaalde hoeveelheden.
3. **Mobiele (`390×844` & `360×800`) en Desktop (`1440×900` & `1280×768`) UX + Accessibility:**
   - Nul horizontale overflow, nul JS-/console-fouten, nul `axe-core` critical/serious WCAG 2.1 AA overtredingen (in lichte én donkere modus).
   - Alle interactieve elementen (tabs `Gerechten | Wereldkeukens`, tegels, Filter-sheet, `Categorie & wereldkeuken`-drawer) hebben op mobiel touch-targets `>= 44×44 px`.
   - Volledige Playwright E2E-suite (`npm run test:e2e`) bijgewerkt en groen, inclusief verse screenshots in `e2e/screenshots/mobile/` en `e2e/screenshots/desktop/` (Home Gerechten-tab, Home Wereldkeukens-tab, Filter-sheet met Wereldkeuken, `Categorie & wereldkeuken`-drawer, en het nieuwe Beenham-recept + A4-print) en volledige `ui-ux-reviewer` `GO`-beoordeling.

---

## 8. Open Beslispunten voor Samen Beoordelen

1. **Keuze A — Taxonomie-structuur:**
   - **Optie 1 (Aanbevolen):** Twee schone assen — **13 zuivere hoofdcategorieën** (gerechtstype) + **optionele Wereldkeuken** (11 keukens).
   - **Optie 2:** Alles in één platte categorie-lijst (gerechtstypen en wereldkeukens door elkaar).
   - *Subvraag op de 13 categorieën:* Wil je `Stoof & Ovenschotels` zo samen houden (6 recepten), of liever direct opsplitsen in losse **`Stoof`** (3) en **`Ovenschotels`** (3)? En klopt `Vlees & Kip` voor *GFC* en *Chicken Parmy*, of zie je *GFC* liever onder `Burgers, Pizza & Streetfood`?
2. **Keuze B — Wereldkeukens op Home:**
   - **Optie 1 (Aanbevolen):** Rustige onderstreepte tab-schakelaar **`Gerechten | Wereldkeukens`** boven het tegelraster (compact op mobiel, 0 extra scroll, past 100% in *Warm Editorial Paper*).
   - **Optie 2:** Beide tegelsecties onder elkaar op Home (meer scroll op mobiel, alles direct zichtbaar).
3. **Keuze C — 1 of max. 2 wereldkeukens per recept (voor fusion):**
   - **Optie 1 (Aanbevolen voor rust):** Exact **1 primaire wereldkeuken** (optioneel) per recept — simpel op de kaart, in de drawer en op A4.
   - **Optie 2:** **1 tot max. 2 wereldkeukens** (`keukens?: RecipeCuisine[]`) zodat fusion-gerechten als *Gochujang-Kip Fajita's* onder zowel *Mexicaans* als *Aziatisch* staan en *Kimchi Smashburgers* onder *Amerikaans* én *Aziatisch*.
4. **Keuze D — Lege groeicategorieën & -keukens op Home (`Vis & Vega`, `Sauzen & Basis`, `Grieks`, `Indiaas`):**
   - **Optie 1 (Aanbevolen):** Direct beschikbaar in `AGENTS.md`, `Filter` en `Categorie & wereldkeuken`-drawer, en op Home pas als tegel zichtbaar zodra er **minstens 1 recept** in staat (nu exact 12 symmetrische tegels op Home!).
   - **Optie 2:** Nu al gedempt met `0` op Home tonen als uitnodiging om ze te vullen.
5. **Keuze E — Beenham & vinkjes uit Sectie 4:**
   - Akkoord om `honing-mosterd-glaze` om te vormen tot volwaardig hoofdgerecht **`Geglazuurde Beenham met Honing-Mosterd Glaze`** (met koppeling vanaf *Boeren-Aardappelschotel* behouden)?
   - Welke extra vinkjes uit Sectie 4 (Consistentie-scan & V1 Quick Wins) wil je direct meenemen in V1?
