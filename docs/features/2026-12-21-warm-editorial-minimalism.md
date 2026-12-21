# Feature Brief: Warm Editorial Paper — Minimalistisch Herontwerp

- **Datum:** 2026-12-21
- **Status:** Opgeleverd (gebaseerd op Google Stitch North Star project `14433858834162303314`, pre-push UI/UX review `GO`)
- **Impactniveau:** Groot (app-breed visueel & IA-herontwerp op alle routes en drawers; 100% functionele compatibiliteit + 1-A4 printkaart-invariant behouden)

## 1. Doel & Ontwerppijlers ("Warm Editorial Paper")
1. **Nul "box-itis":** Weg met kaarten-in-kaarten, dikke borders om elk blokje en 145 omkaderde voorraadkaarten. Hiërarchie komt uit open papier (`#FAF7F2` / donker `#161311`), typografie (`Fraunces` + `Plus Jakarta Sans` met `tabular-nums`) en subtiele `1px` haarlijnen (`#E8E0D4` / `#2F2823`).
2. **Nul pills & nul horizontale scrollbars:** Zachte *cut-paper* hoeken (`4px` / `0.25rem`); geen `999px` pill-knoppen, geen gekleurde Effort-/categorie-badges en geen horizontaal scrollende chip-rijen.
3. **Hoofdtaak direct boven de vouw:**
   - `/` (Home): randloze zoekbalk + `Filter`-sheet + directe haarlijn-receptindex (4–5 recepten zichtbaar op mobiel; ruim 3-koloms grid op desktop).
   - `/recept/:id` (Keukenmodus): één rustige header zonder 4 gestapelde kaarten, `− 4 pers. +` inline, tekstuele `Erbij:` / variant-rij, `⋯` overflow-menu (Print A4, A4-voorbeeld, Kopieer, Voorraad, Notitie), op mobiel 2-tab schakelaar `Ingrediënten | Bereiding` en op desktop klassieke 2-koloms kookboekspread met grote serif-stapnummers (`01`, `02`, `03`).
   - `/boodschappen` (Supermarktmodus): compacte topbar + inklapbare regel `N gerechten ▾` zodat de afvinklijst bovenaan start, en contextuele terracotta balk `Klaar met winkelen · Zet N op voorraad` pas zodra items zijn afgevinkt.
   - `/voorraad` (Voorraadpagina) + `⚙` Instellingen: eigen schone haarlijn-voorraadpagina op het tabmenu én Instellingen (`Thema`, `Gist-sync`, `Kookassistent`) direct bereikbaar achter `⚙` in de topbar.
4. **Kleur-schaarste:** Maximaal 1 terracotta CTA (`#A63D22`) per scherm; groen (`#275437` / `#93D9AA`) uitsluitend als rustige tekst voor *"Alles in huis"* / *"Voorraad"*.
5. **100% behoud van kernfuncties & printkaart:** Dynamisch schalen, combinaties (`erbij`), varianten, voorraad-kringloop, Gist-sync + QR, Kookhulp AI + 2-traps aanpassingen, dark mode en 1-A4 `@media print` blijven volledig werken.
