import { BookOpen, Package } from 'lucide-react';
import { Link } from 'react-router-dom';

interface HeaderProps {
  onOpenPantry: () => void;
  pantryTriggerRef: React.RefObject<HTMLButtonElement | null>;
}

export function Header({ onOpenPantry, pantryTriggerRef }: HeaderProps) {
  return (
    <>
      <a href="#main-content" className="skip-link">
        Direct naar inhoud
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="brand-link">
            <span className="brand-mark" aria-hidden="true">
              <BookOpen size={20} strokeWidth={2.2} />
            </span>
            <span className="brand-text">
              <span className="brand-title">Receptenboek</span>
              <span className="brand-subtitle">Koken vanaf de basis</span>
            </span>
          </Link>

          <button
            ref={pantryTriggerRef}
            type="button"
            className="btn btn-secondary header-pantry-btn"
            onClick={onOpenPantry}
            aria-haspopup="dialog"
          >
            <Package size={18} aria-hidden="true" />
            <span>Voorraad (€0)</span>
          </button>
        </div>
      </header>
    </>
  );
}
