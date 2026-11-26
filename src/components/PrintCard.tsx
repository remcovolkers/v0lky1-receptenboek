import { getOrderedGroceryGroups } from '../data/recipes';
import { Recipe } from '../types/recipe';
import { formatEuro, formatGroceryDisplay } from '../utils/scaling';

interface PrintCardProps {
  recipe: Recipe;
  personen: number;
}

export function PrintCard({ recipe, personen }: PrintCardProps) {
  const groceryGroups = getOrderedGroceryGroups(recipe, false);
  const isScaled = personen !== recipe.basisPersonen;

  return (
    <article className="print-card" aria-label={`A4 printkaart voor ${recipe.titel}`}>
      <header className="print-card-header">
        <div className="print-card-kicker">
          <span>{recipe.categorie}</span>
          <span>Effort: {recipe.effort}</span>
        </div>
        <h2 className="print-card-title">{recipe.titel}</h2>
        <div className="print-card-meta">
          <span>
            <strong>
              {personen} {personen === 1 ? 'persoon' : 'personen'}
            </strong>
            {isScaled ? ` (geschaald vanaf ${recipe.basisPersonen})` : ''}
          </span>
          <span>Tijd: {recipe.bereidingstijd}</span>
          <span>
            Extra kosten: ~{formatEuro(recipe.extraKostenSchatting)}
            {isScaled ? ` (basis ${recipe.basisPersonen} pers.)` : ''}
          </span>
        </div>
      </header>

      <div className="print-card-grid">
        <div>
          <section className="print-card-section">
            <h3>Boodschappen</h3>
            {groceryGroups.map((group) => (
              <div key={group.afdeling} className="print-grocery-group">
                <h4>{group.afdeling}</h4>
                <ul className="print-list">
                  {group.items.map((item) => {
                    const formatted = formatGroceryDisplay(
                      item,
                      recipe.basisPersonen,
                      personen
                    );
                    return (
                      <li key={`${group.afdeling}-${item.name}-${item.note ?? ''}`}>
                        <span className="print-checkbox-box" aria-hidden="true" />
                        <span>
                          {formatted.quantityText ? (
                            <>
                              <strong>{formatted.quantityText}</strong>{' '}
                              {formatted.nameText}
                            </>
                          ) : (
                            formatted.nameText
                          )}
                          {formatted.noteText ? ` (${formatted.noteText})` : ''}
                          {item.inVoorraad ? (
                            <>
                              {' '}
                              <span className="print-pantry-mark">·&nbsp;voorraad</span>
                            </>
                          ) : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>

          <section className="print-card-section">
            <h3>Keukengerei</h3>
            <ul className="print-bullet-list">
              {recipe.keukengerei.map((tool) => (
                <li key={tool}>{tool}</li>
              ))}
            </ul>
          </section>
        </div>

        <div>
          <section className="print-card-section">
            <h3>Mise-en-place</h3>
            <ul className="print-bullet-list">
              {recipe.miseEnPlace.map((prep) => (
                <li key={prep}>{prep}</li>
              ))}
            </ul>
          </section>

          <section className="print-card-section">
            <h3>Bereidingswijze</h3>
            <ol className="print-steps">
              {recipe.bereidingswijze.map((step) => (
                <li key={step.stap} className="print-step-item">
                  <span className="print-step-num" aria-hidden="true">
                    {step.stap}
                  </span>
                  <div>
                    <div className="print-step-title">{step.titel}</div>
                    <div>{step.tekst}</div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      <footer className="print-card-footer">
        <span>Digitaal Receptenboek — A4 Kookkaart</span>
        <span>
          Hoeveelheden voor {personen} {personen === 1 ? 'persoon' : 'personen'}
        </span>
      </footer>
    </article>
  );
}
