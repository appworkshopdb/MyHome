import Icon from '../../../core/components/Icon.jsx';

// Kennzeichnung in der Vorschlagszeile: dieser Artikel steht schon auf der Liste.
// Nur ein Hinweis, Hinzufügen bleibt erlaubt (zweite Menge oder anderer Laden).
export default function DupTag() {
  return (
    <span className="sho-dup">
      <Icon name="info" size={16} />
      Schon aufgeschrieben
    </span>
  );
}
