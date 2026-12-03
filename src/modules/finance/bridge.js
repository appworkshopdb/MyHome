// Meldet die Fixposten-Funktionen des Finanzmoduls bei der Brücke an
// (core/lib/financeBridge.js), damit das Fahrzeugmodul Versicherung und Kfz-Steuer
// als Fixkosten anlegen kann, ohne aus modules/finance zu importieren.
// Wird von App.jsx beim Start importiert.
import { registerFixTemplateApi } from '../../core/lib/financeBridge';
import { saveFixTemplate, applyNewTemplateEverywhere, deleteFixTemplate } from './lib/finData';

registerFixTemplateApi({
  async save(session, tpl) {
    const isNew = !tpl.id;
    const saved = await saveFixTemplate(session, tpl);
    if (isNew) {
      const now = new Date();
      await applyNewTemplateEverywhere(session, saved, now.getFullYear(), now.getMonth() + 1);
    }
    return saved;
  },
  remove: (session, id) => deleteFixTemplate(session, id),
});
