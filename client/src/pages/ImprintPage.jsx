import LegalPage, { OperatorAddress, Section, useOperator } from '../components/LegalPage.jsx';

export default function ImprintPage() {
  const operator = useOperator();
  return (
    <LegalPage title="Impressum">
      <Section title="Angaben gemäß § 5 DDG">
        <OperatorAddress operator={operator} />
      </Section>
      {operator && (
        <Section title="Verantwortlich für den Inhalt">
          <p>{operator.name}, Anschrift wie oben.</p>
          <p>Die Inhalte der einzelnen Präsentationen erstellen die jeweiligen Lehrkräfte.</p>
        </Section>
      )}
      {operator?.note && <Section title="Über dieses Angebot"><p>{operator.note}</p></Section>}
      <Section title="Haftung für Inhalte">
        <p>Die Inhalte wurden mit Sorgfalt erstellt. Für Richtigkeit, Vollständigkeit und Aktualität kann jedoch keine Gewähr übernommen werden. Hinweise auf Fehler oder unzulässige Inhalte nehmen wir gerne per E-Mail entgegen.</p>
      </Section>
    </LegalPage>
  );
}
