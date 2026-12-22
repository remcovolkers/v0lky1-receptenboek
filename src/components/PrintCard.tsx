import { ComposedMeal, filterGroceryGroupsForPantry } from '../utils/compose';
import { formatEuro } from '../utils/scaling';

interface PrintCardProps {
  meal: ComposedMeal;
  personen: number;
  hidePantry?: boolean;
}

export function PrintCard({
  meal,
  personen,
  hidePantry = false,
}: PrintCardProps) {
  const groceryGroups = filterGroceryGroupsForPantry(
    meal.allGroceryGroups,
    hidePantry
  );
  const isScaled = personen !== meal.primary.basisPersonen;

  const isTripleComposed = meal.addons.length >= 2;

  return (
    <article
      className={`print-card${meal.isComposed ? ' print-card--composed' : ''}${
        isTripleComposed ? ' print-card--triple' : ''
      }`}
      aria-label={`A4 printkaart voor ${meal.titel}`}
    >
      <header className="print-card-header">
        <div className="print-card-kicker">
          <span>
            {meal.primary.categorie}
            {meal.primary.keukens && meal.primary.keukens.length > 0
              ? ` · ${meal.primary.keukens.join(' / ')}`
              : ''}
            {meal.isComposed ? ' · Samengesteld gerecht' : ''}
          </span>
          <span>Effort: {meal.effort}</span>
        </div>
        <h2 className="print-card-title">{meal.titel}</h2>
        <div className="print-card-meta">
          <span>
            <strong>
              {personen} {personen === 1 ? 'persoon' : 'personen'}
            </strong>
            {isScaled ? ` (geschaald vanaf ${meal.primary.basisPersonen})` : ''}
          </span>
          <span>Tijd: {meal.timeDisplay}</span>
          <span>
            Extra kosten:{' '}
            {meal.pantrySummary.toBuyCount === 0
              ? '€ 0,00 (alles in huis)'
              : `~${formatEuro(meal.extraKostenSchatting)}${
                  isScaled ? ` (basis ${meal.primary.basisPersonen} pers.)` : ''
                }`}
          </span>
        </div>
      </header>

      <div className="print-card-grid">
        <div>
          <section className="print-card-section">
            <h3>
              Boodschappen
              {hidePantry ? ' (excl. voorraad)' : ''}
            </h3>
            {groceryGroups.length === 0 ? (
              <p className="print-empty-note">
                Alle ingrediënten staan in je voorraadkast.
              </p>
            ) : (
              groceryGroups.map((group) => (
                <div key={group.afdeling} className="print-grocery-group">
                  <h4>{group.afdeling}</h4>
                  <ul className="print-list">
                    {group.items.map((item) => (
                      <li key={item.key}>
                        <span className="print-checkbox-box" aria-hidden="true" />
                        <span>
                          {item.quantityText ? (
                            <>
                              <strong>{item.quantityText}</strong> {item.nameText}
                            </>
                          ) : (
                            item.nameText
                          )}
                          {item.noteText ? ` (${item.noteText})` : ''}
                          {item.sourceLabel ? (
                            <>
                              {' '}
                              <span className="print-source-mark">
                                [{item.sourceLabel}]
                              </span>
                            </>
                          ) : null}
                          {item.inVoorraad && !hidePantry ? (
                            <>
                              {' '}
                              <span className="print-pantry-mark">
                                ·&nbsp;voorraad
                              </span>
                            </>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </section>

          <section className="print-card-section">
            <h3>Keukengerei</h3>
            {meal.isComposed ? (
              <p className="print-utensils-inline">
                {meal.keukengerei.join(' · ')}
              </p>
            ) : (
              <ul className="print-bullet-list">
                {meal.keukengerei.map((tool) => (
                  <li key={tool}>{tool}</li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div>
          <section className="print-card-section">
            <h3>Mise-en-place</h3>
            {meal.miseSections.map((section) => (
              <div key={section.recipeId} className="print-component-block">
                {meal.isComposed && (
                  <h4 className="print-component-heading">
                    {section.shortTitle}
                  </h4>
                )}
                <ul className="print-bullet-list">
                  {section.items.map((prep) => (
                    <li key={prep.key}>{prep.text}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          <section className="print-card-section">
            <h3>Bereidingswijze</h3>
            {meal.stepSections.map((section) => (
              <div key={section.recipeId} className="print-component-block">
                {meal.isComposed && (
                  <h4 className="print-component-heading">
                    {section.shortTitle}
                  </h4>
                )}
                <ol className="print-steps">
                  {section.steps.map((step) => (
                    <li key={step.key} className="print-step-item">
                      <span className="print-step-num" aria-hidden="true">
                        {step.stap}
                      </span>
                      <div>
                        <span className="print-step-title">{step.titel}: </span>
                        <span>{step.tekst}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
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
