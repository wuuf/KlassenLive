import { Link } from 'react-router-dom';

/** Links zu Impressum und Datenschutz. newTab: im laufenden Unterricht, damit die Sitzung offen bleibt. */
export default function LegalLinks({ newTab = false }) {
  const extra = newTab ? { target: '_blank', rel: 'noopener' } : {};
  return (
    <>
      <Link to="/impressum" className="underline" {...extra}>Impressum</Link>
      <Link to="/datenschutz" className="underline" {...extra}>Datenschutz</Link>
    </>
  );
}
