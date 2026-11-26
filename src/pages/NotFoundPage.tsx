import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <section className="empty-state">
      <h1>Pagina niet gevonden</h1>
      <p>
        Deze pagina bestaat niet in je receptenboek. Ga terug naar het overzicht
        om verder te koken.
      </p>
      <Link to="/" className="btn btn-primary">
        <ArrowLeft size={18} aria-hidden="true" />
        <span>Naar alle recepten</span>
      </Link>
    </section>
  );
}
