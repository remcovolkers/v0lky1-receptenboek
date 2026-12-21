import { BookOpen, Package, ShoppingBasket } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

interface BottomNavProps {
  shoppingListCount: number;
}

export function BottomNav({ shoppingListCount }: BottomNavProps) {
  const location = useLocation();
  const isOnRecipeDetail = location.pathname.startsWith('/recept/');

  // Op mobiel verdwijnt de bottom bar in een open recept voor volledige focus in de keuken
  if (isOnRecipeDetail) return null;

  const isRecipes = location.pathname === '/';
  const isShopping = location.pathname === '/boodschappen';
  const isPantry = location.pathname === '/voorraad';

  return (
    <nav className="bottom-nav screen-only" aria-label="Hoofdnavigatie">
      <Link
        to="/"
        className={`bottom-nav-item${isRecipes ? ' bottom-nav-item--active' : ''}`}
        aria-current={isRecipes ? 'page' : undefined}
      >
        <span className="bottom-nav-icon-wrap" aria-hidden="true">
          <BookOpen size={20} strokeWidth={isRecipes ? 2.1 : 1.75} />
        </span>
        <span className="bottom-nav-label">Recepten</span>
      </Link>

      <Link
        to="/boodschappen"
        className={`bottom-nav-item${isShopping ? ' bottom-nav-item--active' : ''}`}
        aria-current={isShopping ? 'page' : undefined}
      >
        <span className="bottom-nav-icon-wrap" aria-hidden="true">
          <ShoppingBasket size={20} strokeWidth={isShopping ? 2.1 : 1.75} />
          {shoppingListCount > 0 && (
            <span className="bottom-nav-count">{shoppingListCount}</span>
          )}
        </span>
        <span className="bottom-nav-label">
          Boodschappen
          {shoppingListCount > 0 && (
            <span className="sr-only"> ({shoppingListCount})</span>
          )}
        </span>
      </Link>

      <Link
        to="/voorraad"
        className={`bottom-nav-item${isPantry ? ' bottom-nav-item--active' : ''}`}
        aria-current={isPantry ? 'page' : undefined}
      >
        <span className="bottom-nav-icon-wrap" aria-hidden="true">
          <Package size={20} strokeWidth={isPantry ? 2.1 : 1.75} />
        </span>
        <span className="bottom-nav-label">Voorraad</span>
      </Link>
    </nav>
  );
}
