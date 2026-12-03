import Icon from '../../../core/components/Icon.jsx';

// Kurzer Hinweis über der Eingabeleiste: der getippte Artikel steht schon auf der Liste.
// Hinweis, kein Verbot (zweite Menge oder anderer Laden ist erlaubt).
export default function DupHint() {
  return (
    <p className="sho-dup" role="status">
      <Icon name="info" size={16} />
      Steht schon auf der Liste
    </p>
  );
}
