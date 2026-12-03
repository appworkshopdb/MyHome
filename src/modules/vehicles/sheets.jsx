// Meldet das Fahrzeug-Sheet bei der Sheet-Registry an (core/lib/sheetRegistry.js).
// Der globale Plus-Knopf legt im Fahrzeugmodul ein neues Fahrzeug an.
import { registerSheet } from '../../core/lib/sheetRegistry';
import { useUi } from '../../core/lib/UiContext';
import { VehicleWizard } from './components/sheets.jsx';
import { VEHICLES_CHANGED } from './events.js';

function VehicleQuickSheet({ onClose, onSaved }) {
  const { showToast } = useUi();
  return (
    <VehicleWizard showToast={showToast} onClose={onClose}
      onSaved={() => { window.dispatchEvent(new Event(VEHICLES_CHANGED)); onSaved?.(); }} />
  );
}

registerSheet('vehicles.quick', VehicleQuickSheet);
