import LegalPage, { OperatorAddress, Section, useOperator } from '../components/LegalPage.jsx';

const List = ({ children }) => <ul className="list-disc pl-6 space-y-2">{children}</ul>;

// Beschreibt, was der Code tatsächlich speichert. Bei Änderungen an Datenbank, Cookies oder Browser-Speicher mitpflegen.
export default function PrivacyPage() {
  const operator = useOperator();
  return (
    <LegalPage title="Datenschutzerklärung">
      <Section title="Das Wichtigste in Kürze">
        <List>
          <li>Schülerinnen und Schüler brauchen kein Konto und müssen keinen Namen angeben.</li>
          <li>Wer was geantwortet hat, wird gelöscht, sobald die Sitzung beendet ist. Danach gibt es nur noch zusammengefasste Ergebnisse, z. B. „12 Stimmen für Antwort B“.</li>
          <li>Es gibt keine Werbung, kein Tracking und keine eingebundenen Dienste, Schriftarten oder Skripte von anderen Anbietern.</li>
        </List>
      </Section>

      <Section title="1. Verantwortlicher">
        <OperatorAddress operator={operator} />
      </Section>

      <Section title="2. Wenn du als Schülerin oder Schüler mitmachst">
        <p>Dabei verarbeiten wir:</p>
        <List>
          <li><b>Zufällige Kennung:</b> Dein Browser erzeugt eine Zufallszahl, damit niemand doppelt abstimmt und du nach einem Verbindungsabbruch weitermachen kannst. Sie enthält keine Angaben über dich. Der Server speichert davon nur einen Prüfwert.</li>
          <li><b>Antworten und Quizpunkte</b> während der laufenden Sitzung.</li>
          <li><b>Spitzname:</b> Du bekommst einen zufälligen Fantasienamen. Wenn die Lehrkraft es erlaubt, kannst du einen eigenen eingeben. Bitte nimm nicht deinen echten Namen. In der Bestenliste kann die Klasse Spitznamen und Punkte sehen.</li>
        </List>
        <p><b>Löschung:</b> Kennung, Spitzname, Punkte und die einzelnen Antworten werden auf dem Server gelöscht, wenn die Lehrkraft die Sitzung beendet. Vergisst sie das, endet die Sitzung nach 12 Stunden ohne Aktivität, technisch beim nächsten Zugriff auf die Sitzung oder beim Start einer neuen.</p>
        <p><b>Was bleibt:</b> Die Lehrkraft behält die zusammengefassten Ergebnisse, die Zahl der Teilnehmenden und die Begriffe aus Wortwolken, bis sie das Ergebnis löscht. Schreib deshalb keine Namen oder privaten Dinge in eine Wortwolke.</p>
        <p><b>Rechtsgrundlage</b> ist Art. 6 Abs. 1 lit. f DSGVO. Unser berechtigtes Interesse ist, dass Live-Umfragen im Unterricht funktionieren, ohne dass jemand ein Konto braucht.</p>
      </Section>

      <Section title="3. Wenn du als Lehrkraft ein Konto hast">
        <p>Wir speichern:</p>
        <List>
          <li>Name, E-Mail-Adresse, Rolle, Zeitpunkt der Kontoerstellung und ob das Konto gesperrt ist</li>
          <li>das Passwort nur als Prüfwert (Hash), nicht im Klartext</li>
          <li>deine Präsentationen mit hochgeladenen Bildern und die gespeicherten Ergebnisse</li>
          <li>Anmeldungen als Prüfwert mit Ablaufdatum (30 Tage)</li>
          <li>Anmeldeversuche als Prüfwert der E-Mail-Adresse mit Uhrzeit, zum Schutz vor dem Ausprobieren von Passwörtern. Sie zählen 15 Minuten und werden beim nächsten Anmeldeversuch danach gelöscht.</li>
        </List>
        <p>Die Administration verwaltet die Konten. Sie sieht die Kontodaten und die Anzahl deiner Präsentationen und Ergebnisse, aber nicht deren Inhalt. Hat die Administration dein Konto angelegt, stammen Name und E-Mail-Adresse von ihr.</p>
        <p><b>Löschung:</b> Präsentationen und Ergebnisse kannst du jederzeit selbst löschen. Dein Konto löscht die Administration auf Wunsch. Dabei werden auch deine Präsentationen und Ergebnisse gelöscht, außer die Administration übernimmt sie. Dann kann sie die Inhalte sehen.</p>
        <p><b>Rechtsgrundlage</b> ist Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung des Kontos), für den Schutz der Anmeldung Art. 6 Abs. 1 lit. f DSGVO. Ohne Name, E-Mail-Adresse und Passwort können wir kein Konto anlegen.</p>
      </Section>

      <Section title="4. Cookies und Browser-Speicher">
        <List>
          <li><b>klassenlive_token</b> (lokaler Speicher): die zufällige Kennung beim Mitmachen. Sie bleibt, bis du die Websitedaten im Browser löschst.</li>
          <li><b>klassenlive_nick_…</b> (Sitzungsspeicher): dein Spitzname, bis du den Tab schließt.</li>
          <li><b>pp_auth</b> (Cookie): hält Lehrkräfte bis zu 30 Tage oder bis zum Abmelden angemeldet. Wer nur mitmacht, bekommt kein Cookie.</li>
        </List>
        <p>Alle drei sind technisch unbedingt erforderlich. Eine Einwilligung ist dafür nicht nötig (§ 25 Abs. 2 Nr. 2 TDDDG).</p>
      </Section>

      <Section title="5. Hosting und Zugriffsprotokolle">
        {operator?.hosting && <p>{operator.hosting}</p>}
        <p>KlassenLive selbst speichert keine IP-Adressen. Beim Aufruf der Seiten kann aber der Webserver des Hosters technische Daten protokollieren: IP-Adresse, Zeitpunkt, aufgerufene Adresse und Browser. Das dient dem sicheren Betrieb (Art. 6 Abs. 1 lit. f DSGVO).{operator?.logDays ? ` Die Protokolle werden nach spätestens ${operator.logDays} Tagen gelöscht.` : ''}</p>
      </Section>

      <Section title="6. Wenn du uns schreibst">
        <p>Schreibst du uns eine E-Mail, verarbeiten wir deine Adresse und deine Nachricht, um dir zu antworten (Art. 6 Abs. 1 lit. f DSGVO), und löschen sie, wenn sie nicht mehr gebraucht werden.{operator?.mailProvider ? ` Unser Postfach liegt bei ${operator.mailProvider}.` : ''}</p>
      </Section>

      <Section title="7. Weitergabe">
        <p>Außer an die genannten Dienstleister geben wir keine Daten weiter. Es gibt keine automatisierte Entscheidungsfindung und kein Profiling.</p>
      </Section>

      <Section title="8. Deine Rechte">
        <p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit (Art. 15 bis 18 und 20 DSGVO). Eine E-Mail an die oben genannte Adresse genügt.</p>
        <p><b>Widerspruch:</b> Verarbeitungen auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO kannst du aus Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO).</p>
        <p>Nach dem Ende einer Sitzung können wir einzelne Antworten keiner Person mehr zuordnen und deshalb auch nicht mehr heraussuchen.</p>
        <p>Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren{operator?.authority ? `. Zuständig ist z. B.: ${operator.authority}` : ''}.</p>
      </Section>

      <p className="mt-8 text-sm">Stand: Dezember 2026</p>
    </LegalPage>
  );
}
