import { Link } from 'react-router-dom';

export default function PrivacyPage() {
  return (
    <div className="max-w-2xl mx-auto px-6 py-10 prose">
      <Link to="/" className="text-blue-700 underline">← Zurück</Link>
      <h1 className="text-2xl font-bold mt-4 mb-4">Datenschutz auf einen Blick</h1>
      <ul className="list-disc pl-6 space-y-2 text-slate-700">
        <li>Schülerinnen und Schüler brauchen kein Konto und geben keine persönlichen Daten an.</li>
        <li>Zur Wiedererkennung (z. B. damit niemand doppelt abstimmt) speichert dein Browser eine zufällige Kennung im lokalen Speicher. Sie enthält keine Informationen über dich.</li>
        <li>Der Server speichert keine IP-Adressen und führt keine Zugriffsprotokolle.</li>
        <li>Antworten werden nur zusammengefasst gespeichert (z. B. „12 Stimmen für Antwort B“). Wer was geantwortet hat, wird nach Ende der Sitzung verworfen.</li>
        <li>Spitznamen (falls die Lehrkraft sie erlaubt) existieren nur während der laufenden Sitzung im Arbeitsspeicher.</li>
        <li>Es werden keine externen Dienste, Schriftarten, Tracker oder Cookies von Dritten verwendet.</li>
        <li>Von Lehrkräften werden nur Name, E-Mail-Adresse und ein verschlüsselter Passwort-Prüfwert gespeichert. Die Administration verwaltet diese Konten und sieht dabei nur die Anzahl der Präsentationen und Ergebnisse. Löscht sie ein Konto, kann sie dessen Präsentationen und Ergebnisse übernehmen.</li>
        <li>Lehrkräfte können gespeicherte Ergebnisse jederzeit löschen.</li>
      </ul>
    </div>
  );
}
