// src/App.jsx
// Schritt 3: Schwebende Chrome.
//
// Strategie: Hub, Profil und Module rendern ihre ModuleTopBar selbst.
// Module rendern ihre eigene ModuleTopBar-Instanz (für Tab-Titel und
// onBack) — dabei wird hasWarnings jetzt global aus dem Store geholt
// und als Prop übergeben, damit der Warnpunkt auf ALLEN Screens erscheint.
// Module erhalten hasWarnings via onNavigateView-Props-Kette NICHT —
// stattdessen akzeptiert ModuleTopBar hasWarnings als optionalen Prop
// und Module müssen ihn nicht übergeben; das erledigt App.jsx für
// Hub+Profil, Module via useRequiredDataStatus direkt.
//
// In Schritt 4–7 werden die Modul-eigenen ModuleTopBar-Aufrufe
// auf den globalen ChromeContext umgestellt.
//
// Die frühere Swipe-Navigation zwischen Modulen wurde bewusst ENTFERNT
// (kollidierte mit horizontal scrollbaren Inhalten wie Heatmap/Tabs).
// Modulwechsel läuft ausschließlich über die Bottom-Nav — bitte nicht
// wieder einbauen.

import { lazy, Suspense, useEffect, useRef } from 'react';
import { useAuth } from './core/lib/AuthContext';
import { syncAnalyticsSession } from './core/lib/analytics';
import { restorePushForUser } from './core/lib/pushNotifications';
import AnalyticsConsent from './core/components/AnalyticsConsent';
import { useRoute } from './core/lib/useRoute';
import { useRequiredDataStatus } from './core/lib/useRequiredDataStatus';
import { useOnboardingStatus } from './core/lib/onboardingData';
import { EntrySheetProvider } from './core/lib/EntrySheetContext';
import { FinanceMonthProvider } from './modules/finance/lib/FinanceMonthContext';
import Login from './core/components/Login';
import ResetPassword from './core/components/ResetPassword';
import ProfileWizard from './core/components/ProfileWizard';
import ModuleTutorial from './core/components/ModuleTutorial';
import BirdDefs from './core/components/birds/BirdDefs';
import WelcomeWizard from './core/components/WelcomeWizard';
import { useGamificationStore } from './core/lib/gamificationStore';
import RequiredDataToast from './core/components/RequiredDataToast';
import EntrySheet from './modules/finance/components/EntrySheet';
// Module melden ihre Erfassen-Sheets bei der Sheet-Registry an
// (core/lib/sheetRegistry.js), GlobalFab/ModuleTutorial holen sie dort ab.
import './modules/habits/sheets';
import './modules/sport/sheets';
import './modules/shopping/sheets';
import './modules/vehicles/sheets.jsx';
// Fixposten-Brücke für Fahrzeuge (Versicherung/Steuer → Fixkosten in Finanzen)
import './modules/finance/bridge';
import ModuleBottomNav from './core/components/ModuleBottomNav';
import GlobalFab from './core/components/GlobalFab';
import { PageSkeleton } from './core/components/ui';
import Hub from './core/Hub';
import Profile from './core/Profile';
import Statistiken from './core/Statistiken';
import LockedModule from './core/LockedModule';
import { getModule } from './core/modules';

// Module werden erst geladen, wenn man sie betritt (Code-Splitting).
// Vorher steckte die gesamte App in EINER 1,23-MB-Datei — jeder Nutzer lud
// beim Start des Hubs u.a. die komplette Ernährungs-Datenbank (316 kB) und
// chart.js (177 kB) mit, ohne sie je zu öffnen.
//
// Login, Hub und Profil bleiben bewusst statisch importiert: Login ist der
// allererste Screen, Hub der Startpunkt nach dem Anmelden. Beide nachträglich
// zu laden würde den Start verlangsamen statt beschleunigen.
const FinanceModule   = lazy(() => import('./modules/finance/FinanceModule'));
const NutritionModule = lazy(() => import('./modules/nutrition/NutritionModule'));
const SportModule     = lazy(() => import('./modules/sport/SportModule'));
const HabitsModule    = lazy(() => import('./modules/habits/HabitsModule'));
const ShoppingModule  = lazy(() => import('./modules/shopping/ShoppingModule'));
const VehiclesModule  = lazy(() => import('./modules/vehicles/VehiclesModule'));
// Übersicht aller Bausteine (#/bausteine), nur im Entwicklungsserver; im Build fällt sie weg.
const Bausteine = import.meta.env.DEV ? lazy(() => import('./core/Bausteine')) : null;

// Module mit eigener Farbfamilie (siehe base.css, "Modul-Kontext")
const MODULE_IDS = ['finance', 'nutrition', 'sport', 'habits', 'shopping', 'vehicles'];

const MODULE_COMPONENTS = {
  finance:   FinanceModule,
  nutrition: NutritionModule,
  sport:     SportModule,
  habits:    HabitsModule,
  shopping:  ShoppingModule,
  vehicles:  VehiclesModule,
};

// Eigene Komponente (statt Hook in App): der Store lädt beim ersten Mount und
// braucht dafür eine Sitzung — App rendert diese Stelle erst nach dem Login.
function FirstRunWizard() {
  const gami = useGamificationStore();
  if (!gami.loaded || gami.bird_species) return null;
  return <WelcomeWizard level={gami.level} />;
}

export default function App() {
  const { session, ladeVorgang, recovery } = useAuth();
  const { module: activeModule, view, navigate } = useRoute();
  const { warnings } = useRequiredDataStatus(session);
  const hasWarnings = warnings.length > 0;
  const onboarding = useOnboardingStatus(session);

  // Tracking nur für eingeloggte Nutzer und nur mit Einwilligung — die
  // Prüfung steckt in analytics.js, hier wird nur die Anmeldung gemeldet.
  useEffect(() => { syncAnalyticsSession(session); }, [session]);

  // Frische Anmeldung (Login-Formular) landet immer im Hub. Beim Abmelden bleibt der
  // Hash (z. B. #/profile) stehen und würde sonst nach dem Login wieder greifen.
  // Ein Neuladen mit gespeicherter Sitzung und Links aus Mails/Pushes bleiben unberührt,
  // weil nur der Wechsel „abgemeldet → angemeldet“ nach dem ersten Laden zählt.
  const wasLoggedIn = useRef(null);
  useEffect(() => {
    if (ladeVorgang) return;
    const loggedIn = Boolean(session);
    if (wasLoggedIn.current === false && loggedIn) navigate('');
    wasLoggedIn.current = loggedIn;
  }, [session, ladeVorgang, navigate]);

  // Push-Abo dieses Geräts für den angemeldeten Nutzer wiederherstellen (ohne
  // neue Abfrage, wenn er es hier schon aktiviert hatte) — nur bei Nutzerwechsel.
  const sessionUserId = session?.user?.id;
  useEffect(() => { if (session) restorePushForUser(session); }, [sessionUserId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Farbfamilie des offenen Moduls: base.css liest data-module auf <html>
  // (Aktionsfarbe, Nav-Pille, Plus-Knopf). Hub und Core-Seiten: kein Attribut.
  useEffect(() => {
    const el = document.documentElement;
    if (MODULE_IDS.includes(activeModule)) el.dataset.module = activeModule;
    else delete el.dataset.module;
    return () => { delete el.dataset.module; };
  }, [activeModule]);

  if (ladeVorgang) return <PageSkeleton />;
  if (!session) return <Login />;
  // „Passwort vergessen“-Link geöffnet: erst neues Passwort festlegen, dann weiter
  if (recovery) return <ResetPassword />;
  // Neue Konten (E-Mail bestätigt) richten zuerst ihr Profil ein; erst danach
  // wird die App gerendert — und mit ihr der WelcomeWizard (Vogelwahl).
  if (onboarding.loading) return <PageSkeleton />;
  if (onboarding.needed) return <ProfileWizard />;

  // 'profile' und 'statistiken' sind Seiten des Cores, keine Module
  const isModule = activeModule && activeModule !== 'profile' && activeModule !== 'statistiken' && activeModule !== 'bausteine';
  const mod = isModule ? getModule(activeModule) : null;
  const ModuleComponent = mod?.built ? MODULE_COMPONENTS[mod.id] : null;

  // Hub, Profil und Module rendern ihre eigene ModuleTopBar-Instanz, weil sie
  // auf Detail-Screens einen Zurück-Pfeil und einen zentrierten Titel
  // brauchen — beides kann App.jsx von außen nicht wissen.

  // padding-top:0, wo die Seite ihre eigene fixed TopBar mitbringt (Hub, Profil
  // und Module); die Inhalte tragen den Abstand selbst über
  // .with-topbar-space.
  const eigeneTopBar = true; // alle Seiten tragen ihre TopBar selbst

  return (
    <EntrySheetProvider>
      <BirdDefs />
      <FirstRunWizard />
      <ModuleTutorial activeModule={activeModule} />
      {/* FinanceMonthProvider umschließt sowohl <main> (MonthsView schreibt
          den aktiven Monat rein) als auch EntrySheet/GlobalFab (lesen
          ihn raus). Beide MÜSSEN unter derselben Provider-Instanz hängen,
          sonst bekommt der FAB nur den Default-Wert (aktueller Kalender-
          monat) und bucht immer in den heutigen Monat statt in den, der
          gerade in den Buchungen angezeigt wird. */}
      <FinanceMonthProvider>

        <main className={`main-content${eigeneTopBar ? ' module-active' : ''}`}>
          {activeModule === null && <Hub onOpenModule={navigate} hasWarnings={hasWarnings} />}
          {activeModule === 'profile' && <Profile hasWarnings={hasWarnings} />}
          {activeModule === 'statistiken' && <Statistiken view={view} onOpenModule={navigate} hasWarnings={hasWarnings} />}
          {activeModule === 'bausteine' && Bausteine && (
            <Suspense fallback={<PageSkeleton />}><Bausteine /></Suspense>
          )}
          {mod && (ModuleComponent ? (
            // Ladegerüst statt leerer Fläche (Redesign). Es erscheint erst nach
            // 300 ms (ui.css), ein schnell geladener Chunk flackert also nicht.
            <Suspense fallback={<PageSkeleton />}>
              <ModuleComponent
                module={mod}
                view={view}
                hasWarnings={hasWarnings}
                onNavigateView={(v) => navigate(v ? `${mod.id}/${v}` : mod.id)}
              />
            </Suspense>
          ) : (
            <LockedModule module={mod} />
          ))}
        </main>

        <RequiredDataToast warnings={warnings} onFix={navigate} />
        <EntrySheet />
        <AnalyticsConsent />
        <GlobalFab activeModule={activeModule === 'bausteine' ? null : activeModule} />
        <ModuleBottomNav
          active={activeModule === null || activeModule === 'statistiken' ? '' : activeModule}
          onChange={navigate}
        />
      </FinanceMonthProvider>
    </EntrySheetProvider>
  );
}
