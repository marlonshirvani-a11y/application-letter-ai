/**
 * =====================================================================
 *  Bewerbungs-Studio v3.1 (3-fach geprüfte Version)
 *  Modulare, fehlerabgesicherte JavaScript-Logik ohne externe Libraries.
 *  Alle Daten bleiben lokal im Browser (localStorage).
 * =====================================================================
 */

"use strict";

/* ---------------------------------------------------------------------
 * 1. KONFIGURATION & KONSTANTEN
 * -------------------------------------------------------------------*/
const STORAGE_KEYS = {
  state: "bewerbung_studio_state_v3",
  apiKey: "bewerbung_studio_apikey_v3",
  theme: "bewerbung_studio_theme_v3"
};

const PROFILE_FIELDS = [
  "fullName",
  "applicationType",
  "birthDate",
  "email",
  "phone",
  "street",
  "city",
  "schoolOrStatus",
  "period",
  "experienceSummary",
  "skills",
  "languages",
  "hobbies",
  "interests",
  "attachments"
];

const HISTORY_STATUSES = ["Entwurf", "Abgesendet", "Antwort", "Zusage", "Absage"];
const DEFAULT_MODEL = "gemini-2.0-flash";
const MAX_PHOTO_INPUT_BYTES = 15 * 1024 * 1024; // 15 MB vor Komprimierung
const MAX_PHOTO_DATAURL_CHARS = 850_000;        // Schutz vor vollem localStorage

// Grammatik-Helfer für saubere deutsche Artikel
const APPLICATION_GRAMMAR = {
  "Praktikum": { indefNom: "ein", indefAcc: "ein", possAcc: "mein" },
  "Ausbildung": { indefNom: "eine", indefAcc: "eine", possAcc: "meine" },
  "Ferienjob": { indefNom: "ein", indefAcc: "einen", possAcc: "meinen" },
  "Schüler- / Nebenjob": { indefNom: "ein", indefAcc: "einen", possAcc: "meinen" },
  "Freiwilliges Soziales Jahr (FSJ)": { indefNom: "ein", indefAcc: "ein", possAcc: "mein" },
  "Festanstellung": { indefNom: "eine", indefAcc: "eine", possAcc: "meine" }
};

function getApplicationGrammar(type) {
  return APPLICATION_GRAMMAR[type] || { indefNom: "ein/eine", indefAcc: "einen Platz für", possAcc: "mein/meine" };
}

// Strenge System-Anweisung für natürliche, menschliche Texte ohne KI-Floskeln
const AI_SYSTEM_INSTRUCTION = `Du bist ein erfahrener deutscher Bewerbungscoach.
Schreibe Bewerbungen, die echt, sympathisch, klar und menschlich klingen.
Vermeide typische KI-Floskeln wie:
- "Hiermit bewerbe ich mich..."
- "Mit großem Interesse habe ich..."
- "Ich bin hochmotiviert und teamfähig..."
- Übertriebene Werbesprache oder gestelzte Schachtelsätze.
Nutze stattdessen kurze, konkrete Sätze, authentische Formulierungen und echten Bezug zum Unternehmen.
Erfinde NIEMALS E-Mail-Adressen, Praktika, Abschlüsse oder Fakten, die nicht im Profil oder in der Suche stehen.`;

/* ---------------------------------------------------------------------
 * 2. STATE, SANITIZING & HILFSFUNKTIONEN
 * -------------------------------------------------------------------*/
let state = createEmptyState();
let sessionApiKey = "";
let currentWizardStep = 1;
let currentInsights = null;
let currentSources = [];
let currentEmailType = "";
let previousLetter = "";

let resetArmed = false;
let resetArmedTimer = null;
let clearHistArmed = false;
let clearHistTimer = null;

function createEmptyState() {
  return {
    onboarded: false,
    profile: {
      fullName: "",
      applicationType: "Praktikum",
      birthDate: "",
      email: "",
      phone: "",
      street: "",
      city: "",
      schoolOrStatus: "",
      period: "",
      experienceSummary: "",
      skills: "",
      languages: "",
      hobbies: "",
      interests: "",
      attachments: ""
    },
    resume: {
      headline: "",
      summary: "",
      layout: "modern",
      accentColor: "#2563eb",
      photoDataUrl: "",
      education: [],
      experience: [],
      skillsList: [],
      languagesList: [],
      extras: ""
    },
    settings: {
      model: DEFAULT_MODEL,
      rememberApiKey: false
    },
    history: []
  };
}

const $ = (id) => document.getElementById(id);

const UI_LANGUAGE_KEY = "bewerbung_studio_language_v1";
const UI_TRANSLATIONS_EN = {
  "Ersteinrichtung": "Getting started",
  "Willkommen im Bewerbungs-Studio": "Welcome to Application Studio",
  "Fülle dein Profil einmalig aus. Alle Angaben bleiben ausschließlich lokal in deinem Browser.": "Set up your profile once. All details stay in your browser.",
  "Schritt 1 von 3 – Persönliche Daten": "Step 1 of 3 – Personal details",
  "Schritt 2 von 3 – Schule, Erfahrung & Stärken": "Step 2 of 3 – Education, experience & skills",
  "Schritt 3 von 3 – Interessen & KI-Optionen": "Step 3 of 3 – Interests & AI options",
  "Vollständiger Name *": "Full name *",
  "Gesuchte Bewerbungsart": "Application type",
  "Praktikum": "Internship",
  "Ausbildung": "Apprenticeship",
  "Ferienjob": "Holiday job",
  "Schüler- / Nebenjob": "Student / part-time job",
  "Freiwilliges Soziales Jahr (FSJ)": "Voluntary social year",
  "Festanstellung": "Full-time position",
  "Geburtsdatum (optional)": "Date of birth (optional)",
  "E-Mail-Adresse *": "Email address *",
  "Telefonnummer (optional)": "Phone number (optional)",
  "Straße & Hausnummer (optional)": "Street and number (optional)",
  "PLZ & Ort (optional)": "Postal code and city (optional)",
  "Aktuelle Schule / Klasse / Zweig oder Status *": "Current school / grade / status *",
  "Gewünschter Zeitraum & Modell (optional)": "Preferred period and arrangement (optional)",
  "Bisherige Erfahrungen / Praktika / Projekte": "Previous experience / internships / projects",
  "Kenntnisse (Komma-getrennt)": "Skills (comma-separated)",
  "Sprachen (Komma-getrennt)": "Languages (comma-separated)",
  "Ehrenamt / Hobbys / Stärken": "Volunteering / hobbies / strengths",
  "Besondere Interessen (werden von der KI an jede Firma angepasst)": "Interests (tailored to each company by AI)",
  "Übliche Anhänge": "Typical attachments",
  "Optional – KI-Funktion aktivieren:": "Optional – enable AI features:",
  "Gemini API-Key (optional)": "Gemini API key (optional)",
  "Gemini-Modellname": "Gemini model",
  "API-Key lokal in diesem Browser merken (auf geteilten Geräten besser auslassen)": "Remember API key in this browser (not recommended on shared devices)",
  "← Zurück": "← Back",
  "Weiter →": "Next →",
  "Profil speichern & starten ✓": "Save profile & start ✓",
  "Bewerbungs-Studio": "Application Studio",
  "KI-Anschreiben, E-Mail-Recherche & Lebenslauf-Builder": "AI cover letters, email research & resume builder",
  "Offline-Vorlage": "Offline template",
  "Bewerbungs-Generator & Schnellstart": "Application generator & quick start",
  "Bereiche": "Sections",
  "Generator-Modus wählen:": "Choose generator mode:",
  "1. Ohne API-Key – Lokaler Vorlagen-Generator (sofort & kostenlos)": "1. No API key – Local template generator (free)",
  "2. Ohne API-Key – Lokale Browser-KI (experimentell / WebGPU)": "2. No API key – Local browser AI (experimental / WebGPU)",
  "3. Mit eigenem Gemini API-Key (optional)": "3. Use your own Gemini API key (optional)",
  "Gemini API-Key:": "Gemini API key:",
  "API-Key hier eingeben (nur für diese Sitzung)": "Enter API key here (this session only)",
  "Hinweis: Für öffentliche Seiten empfiehlt sich statt eines Keys im Browser ein eigener Server/Proxy.": "Tip: For public sites, use your own server/proxy instead of exposing a browser key.",
  "Autofill-Beispiele:": "Quick-fill examples:",
  "Schülerpraktikum": "Student internship",
  "Ausbildung IT": "IT apprenticeship",
  "Nebenjob / Minijob": "Part-time job",
  "Dein Name:": "Your name:",
  "z. B. Alex Muster": "e.g. Alex Smith",
  "Gewünschte Stelle:": "Desired position:",
  "z. B. Praktikum Mediendesign": "e.g. media design internship",
  "Unternehmen:": "Company:",
  "Stärken (mit Komma trennen):": "Strengths (comma-separated):",
  "z. B. zuverlässig, teamfähig, lernbereit": "e.g. reliable, collaborative, eager to learn",
  "Tonfall:": "Tone:",
  "Modern & freundlich": "Modern & friendly",
  "Klassisch & formell": "Classic & formal",
  "Kreativ & locker": "Creative & casual",
  "Anschreiben generieren": "Generate cover letter",
  "Hier erscheint dein fertiges Anschreiben...": "Your finished cover letter will appear here...",
  "✍️ Anschreiben": "✍️ Cover letter",
  "📄 Lebenslauf": "📄 Resume",
  "🗂️ Verlauf": "🗂️ History",
  "⚙️ Profil & KI": "⚙️ Profile & AI",
  "1. Unternehmen & Ziel": "1. Company & position",
  "Felder leeren": "Clear fields",
  "Name des Unternehmens *": "Company name *",
  "Abteilung / Rolle (optional)": "Department / role (optional)",
  "Ort / Standort (optional)": "City / location (optional)",
  "Anrede": "Salutation",
  "Damen und Herren": "Dear Sir or Madam",
  "Frau ...": "Ms ...",
  "Herr ...": "Mr ...",
  "Per „Du“ (Start-up)": "Informal (startup)",
  "Name Ansprechpartner (optional)": "Contact name (optional)",
  "Freundlich & authentisch": "Friendly & authentic",
  "Modern & engagiert": "Modern & enthusiastic",
  "Kurz & auf den Punkt": "Brief & direct",
  "Länge": "Length",
  "Kurz (~150 Wörter)": "Short (~150 words)",
  "Standard (~230 Wörter)": "Standard (~230 words)",
  "Ausführlich (~310 Wörter)": "Detailed (~310 words)",
  "Persönlicher Bezug / Warum diese Firma? (optional)": "Personal connection / Why this company? (optional)",
  "Stellenanzeige / Text von der Website (optional)": "Job listing / website text (optional)",
  "✨ Bewerbung & E-Mail generieren": "✨ Generate cover letter & email",
  "Tipp: Im Eingabefeld kannst du auch Strg + Enter drücken.": "Tip: Press Ctrl + Enter in a field to generate.",
  "Tipp: Im Eingabefeld kannst du auch": "Tip: You can also press",
  "drücken.": "to generate.",
  "Strg + Enter": "Ctrl + Enter",
  "2. Dein Ergebnis": "2. Your result",
  "Bewerbungs- / Kontakt-E-Mail": "Application / contact email",
  "Wird mit KI-Key automatisch gesucht ...": "Searched automatically when using an AI key...",
  "Wird automatisch erstellt ...": "Generated automatically...",
  "Starte links die Generierung – hier erscheint dein individuelles Anschreiben.": "Generate on the left to see your cover letter here.",
  "0 Wörter": "0 words",
  "Wörter": "words",
  "Kopieren": "Copy",
  "Quellen prüfen:": "Check sources:",
  "Betreffzeile": "Subject line",
  "Anschreiben (jederzeit frei bearbeitbar)": "Cover letter (editable)",
  "KI-Feinschliff:": "AI refinement:",
  "Menschlicher": "More natural",
  "Formeller": "More formal",
  "Kürzer": "Shorter",
  "Mehr Firmenbezug": "More company-specific",
  "Korrekturlesen": "Proofread",
  "↩ Rückgängig": "↩ Undo",
  "Text kopieren": "Copy text",
  "In E-Mail-App": "Open email app",
  "Als PDF drucken": "Print as PDF",
  "Im Verlauf sichern": "Save to history",
  "Design & Kopfzeile": "Design & heading",
  "Layout": "Layout",
  "Modern (zweispaltig)": "Modern (two-column)",
  "Klassisch (einspaltig)": "Classic (one-column)",
  "Akzentfarbe": "Accent color",
  "Untertitel / Ziel (z. B. Schüler der 11. Klasse)": "Subtitle / objective (e.g. 11th-grade student)",
  "Bewerbungsfoto (JPG/PNG/WebP, bleibt lokal & wird komprimiert)": "Photo (JPG/PNG/WebP, stored locally and compressed)",
  "Entfernen": "Remove",
  "Kurzprofil / Über mich (optional)": "Summary / About me (optional)",
  "✨ KI formulieren": "✨ Draft with AI",
  "Schulbildung": "Education",
  "Kontakt": "Contact",
  "Praktika, Jobs & Projekte": "Internships, jobs & projects",
  "Kenntnisse & IT": "Skills & IT",
  "Sprachen": "Languages",
  "Ehrenamt, Hobbys & Zertifikate": "Volunteering, hobbies & certificates",
  "Optional: Lebenslauf auf Ziel-Firma optimieren": "Optional: Tailor resume to a company",
  "✨ KI optimieren": "✨ Optimize with AI",
  "Die KI überarbeitet dein Kurzprofil und deine Tätigkeits-Stichpunkte sauber und fehlerfrei.": "AI will polish your summary and experience descriptions.",
  "Live-A4-Vorschau": "Live A4 preview",
  "(zieht Kontaktdaten aus deinem Profil)": "(uses contact details from your profile)",
  "HTML speichern": "Save HTML",
  "🖨️ Als PDF drucken": "🖨️ Print as PDF",
  "+ Station": "+ Entry",
  "+ Kenntnis": "+ Skill",
  "+ Sprache": "+ Language",
  "Gesamt": "Total",
  "Abgesendet": "Sent",
  "Rückmeldungen": "Replies",
  "Zusagen": "Offers",
  "Bewerbungs-Verlauf": "Application history",
  "Alle Status": "All statuses",
  "Entwurf": "Draft",
  "Antwort": "Reply",
  "Zusage": "Offer",
  "Absage": "Rejection",
  "CSV-Export": "Export CSV",
  "Alle löschen": "Delete all",
  "Persönliches Profil": "Personal profile",
  "Bewerbungsart": "Application type",
  "Geburtsdatum": "Date of birth",
  "Telefonnummer": "Phone number",
  "Straße & Hausnummer": "Street and number",
  "PLZ & Ort": "Postal code and city",
  "Schule / Klasse / Zweig oder Status *": "School / grade / status *",
  "Zeitraum & Modell": "Period and arrangement",
  "Bisherige Erfahrungen / Praktika": "Previous experience / internships",
  "Kenntnisse": "Skills",
  "Interessen (werden an Firmen angepasst)": "Interests (tailored to companies)",
  "Erwähnte Anhänge": "Attachments to mention",
  "Profil speichern": "Save profile",
  "KI-Einstellungen (Gemini API)": "AI settings (Gemini API)",
  "API-Key (bleibt lokal – niemals auf GitHub hochladen!)": "API key (stored locally – never upload to GitHub!)",
  "API-Key lokal in diesem Browser speichern": "Store API key in this browser",
  "Modellname (in Google AI Studio prüfbar)": "Model (check Google AI Studio)",
  "KI-Einstellungen speichern": "Save AI settings",
  "Verbindung testen": "Test connection",
  "Backup & Datenschutz": "Backup & privacy",
  "Backup exportieren (.json)": "Export backup (.json)",
  "Backup importieren": "Import backup",
  "Neustart:": "Reset:",
  "Löscht alle gespeicherten Daten inkl. API-Key und öffnet wieder das leere Setup.": "Deletes all saved data, including the API key, and opens a fresh setup.",
  "Alle lokalen Daten löschen": "Delete all local data",
  "Sprache / Language": "Language",
  "Farbschema wechseln": "Switch color theme",
  "Profil speichern!": "Profile saved!",
  "Betreffzeile kopieren": "Copy subject",
  "E-Mail-Adresse kopieren": "Copy email address",
  "Lebenslauf-Vorschau": "Resume preview",
  "Verlauf durchsuchen": "Search history",
  "Nach Status filtern": "Filter by status",
  "Firma, Bereich oder E-Mail...": "Company, role or email...",
  "Leer lassen für Offline-Modus": "Leave blank for offline mode",
  "z. B. 11. Klasse Fachoberschule (Wirtschaft)": "e.g. 11th grade, business-focused school",
  "z. B. 01.09.2027 – 31.01.2028 im Wechselmodell": "e.g. Sep 1, 2027 – Jan 31, 2028, alternating schedule",
  "z. B. Word, Excel, PowerPoint, Canva": "e.g. Word, Excel, PowerPoint, Canva",
  "z. B. Deutsch (Muttersprache), Englisch (B1)": "e.g. German (native), English (B1)",
  "z. B. meinen Lebenslauf und mein letztes Zeugnis": "e.g. my resume and latest school report",
  "z. B. Muster GmbH": "e.g. Example Ltd.",
  "z. B. Muster GmbH, Stadtwerke ...": "e.g. Example Ltd., City Utilities...",
  "z. B. Max Mustermann": "e.g. Alex Smith",
  "z. B. name@beispiel.de": "e.g. name@example.com",
  "TT.MM.JJJJ": "DD.MM.YYYY",
  "z. B. TT.MM.JJJJ": "e.g. DD.MM.YYYY",
  "z. B. 0170 0000000": "e.g. +49 170 0000000",
  "z. B. Musterstraße 12": "e.g. Example Street 12",
  "z. B. 12345 Musterstadt": "e.g. 12345 Example City",
  "z. B. Marketing, Verwaltung, IT": "e.g. Marketing, administration, IT",
  "z. B. Berlin, Hamburg, München": "e.g. Berlin, Hamburg, Munich",
  "z. B. Müller / Anna": "e.g. Smith / Anna",
  "z. B. Empfehlung, Produkt genutzt, Tag der offenen Tür besucht ...": "e.g. referral, used a product, attended an open day...",
  "Hier kannst du Stichpunkte aus einer Stellenanzeige einfügen – die KI greift sie gezielt auf.": "Paste job listing notes here so the AI can use them.",
  "z. B. Schülerpraktikum im Bereich ..., Mithilfe im Verein ..., Schulprojekt ...": "e.g. school internship, volunteering, school project...",
  "z. B. Sportverein, Musik, Jugendgruppe, Teamfähigkeit ...": "e.g. sports, music, youth group, teamwork...",
  "z. B. Marketing, Kundenkontakt, Technik, Organisation": "e.g. marketing, customer service, technology, organization",
  "z. B. Engagement im Verein, Sprachzertifikat, Erste-Hilfe-Kurs ...": "e.g. volunteering, language certificate, first aid course...",
  "z. B. Muster GmbH (Marketing)": "e.g. Example Ltd. (Marketing)",
  "2–3 kurze Sätze zu deinen Stärken und deinem Ziel ...": "2–3 short sentences about your strengths and goals...",
  "z. B. Schüler/in – Bewerbung um ein Praktikum": "e.g. student applying for an internship",
  "z. B. 2025 – heute": "e.g. 2025 – present",
  "z. B. 03/2026 – 07/2026": "e.g. 03/2026 – 07/2026",
  "Schule / Abschluss": "School / qualification",
  "Rolle / Praktikum": "Role / internship",
  "Unternehmen / Ort": "Company / location",
  "Tätigkeiten (Stichpunkte)": "Responsibilities (bullet points)",
  "Ort": "Location",
  "Schwerpunkte / Notendurchschnitt": "Focus / grade average",
  "z. B. Excel, Canva": "e.g. Excel, Canva",
  "z. B. Gut / Sehr gut": "e.g. Good / Very good",
  "z. B. Englisch": "e.g. English",
  "z. B. B1 / Fließend": "e.g. B1 / Fluent",
  "Profil gespeichert! Du kannst jetzt sofort loslegen.": "Profile saved! You can get started now.",
  "Profil gespeichert!": "Profile saved!",
  "Bitte gib zuerst den Namen des Unternehmens ein.": "Please enter the company name first.",
  "Bewerbung wurde erstellt!": "Application created!",
  "Vorlage generiert (Offline-Modus).": "Template generated (offline mode).",
  "Aus Offline-Vorlage erstellt.": "Created from offline template.",
  "Erstelle zuerst ein Anschreiben.": "Create a cover letter first.",
  "Für KI-Feinschliff wird ein Gemini API-Key benötigt.": "A Gemini API key is required for AI refinement.",
  "KI-Feinschliff fertig!": "AI refinement complete!",
  "Änderung rückgängig gemacht.": "Change undone.",
  "Noch keine Einträge.": "No entries yet.",
  "Noch keine Einträge – klicke auf „+ Station“.": "No entries yet – click “+ Add entry”.",
  "Keine Bewerbungen in dieser Ansicht vorhanden.": "No applications in this view.",
  "Sichere dein Profil, deinen Lebenslauf und deinen Verlauf als JSON-Datei. Dein API-Key wird aus Sicherheitsgründen": "Export your profile, resume, and history as a JSON file. For security, your API key is",
  "nie": "never",
  "mit exportiert.": "included in the backup.",
  "Laden": "Load",
  "Notiz (z. B. angerufen am ...)": "Note (e.g. called on...)",
  "Unbenannt": "Unnamed",
  "keine E-Mail": "no email",
  "Verlauf geleert.": "History cleared.",
  "Eingabefelder geleert.": "Fields cleared.",
  "Name und eine gültige E-Mail-Adresse sind Pflichtfelder.": "Name and a valid email address are required.",
  "Lebenslauf wurde optimiert!": "Resume optimized!",
  "KI formuliert Kurzprofil...": "AI is drafting your summary...",
  "KI optimiert Lebenslauf-Texte...": "AI is optimizing resume text...",
  "Foto konnte nicht gelesen werden.": "Could not read photo.",
  "Datei ist kein gültiges Bild.": "File is not a valid image.",
  "Backup erfolgreich importiert!": "Backup imported successfully!",
  "Alle Daten gelöscht – frischer Start!": "All data deleted – starting fresh!",
  "Modus 1 aktiv: Läuft komplett ohne API-Key im Browser.": "Mode 1 active: Runs entirely in your browser without an API key.",
  "Modus 2 aktiv: Prüft WebGPU für lokale Browser-KI ohne API-Key.": "Mode 2 active: Checking WebGPU for local browser AI without an API key.",
  "Modus 3 aktiv: Nutzt deinen eingegebenen Gemini API-Key.": "Mode 3 active: Uses the Gemini API key you entered.",
  "Anschreiben lokal ohne API-Key erstellt.": "Cover letter created locally without an API key.",
  "Kein API-Key eingegeben – stattdessen wurde der lokale Vorlagen-Generator verwendet.": "No API key entered – the local template generator was used instead.",
  "Sende Anfrage an die Gemini API...": "Sending request to the Gemini API...",
  "Anschreiben erfolgreich mit Gemini erstellt.": "Cover letter successfully created with Gemini.",
  "Dein Browser unterstützt kein WebGPU für lokale Browser-KI. Nutze den lokalen Vorlagen-Generator oder Modus 3.": "Your browser does not support WebGPU for local AI. Use the local template generator or mode 3.",
  "Lokale Browser-KI ist als Modul vorbereitet – aktuell wird der sofortige Vorlagen-Text ausgegeben.": "Local browser AI is planned; the instant template is used for now."
};
const UI_TRANSLATIONS_DE = Object.fromEntries(
  Object.entries(UI_TRANSLATIONS_EN).map(([german, english]) => [english, german])
);

function translateUiText(value, language) {
  const map = language === "en" ? UI_TRANSLATIONS_EN : UI_TRANSLATIONS_DE;
  const trimmed = value.trim();
  const translated = map[trimmed];
  return translated ? value.replace(trimmed, translated) : value;
}

function applyUiLanguage(language) {
  const selectedLanguage = language === "en" ? "en" : "de";
  document.documentElement.lang = selectedLanguage;
  document.title = selectedLanguage === "en"
    ? "Application Studio | AI Cover Letters & Resume"
    : "Bewerbungs-Studio | KI-Anschreiben & Lebenslauf";
  document.querySelectorAll(".language-selector").forEach((select) => {
    select.value = selectedLanguage;
  });

  translateUiNode(document.body, selectedLanguage);
  if (typeof state !== "undefined") updateHeaderSubtitle();
}

function translateUiNode(root, language) {
  if (root.nodeType === Node.TEXT_NODE) {
    const parent = root.parentElement;
    if (parent?.closest("#printLetterArea")) return;
    if (parent?.closest("#hist_list") && !parent.closest("p, button, option")) return;
    if (parent?.closest("#cvPreview") && !parent.closest("h3, em")) return;
    const translated = translateUiText(root.nodeValue, language);
    if (translated !== root.nodeValue) root.nodeValue = translated;
    return;
  }

  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (parent.closest("#printLetterArea")) continue;
    if (parent.closest("#hist_list") && !parent.closest("p, button, option")) continue;
    if (parent.closest("#cvPreview") && !parent.closest("h3, em")) continue;
    const translated = translateUiText(node.nodeValue, language);
    if (translated !== node.nodeValue) node.nodeValue = translated;
  }

  const elements = [root, ...root.querySelectorAll("[placeholder], [title], [aria-label]")];
  elements.forEach((element) => {
    if (element.closest("#printLetterArea")) return;
    ["placeholder", "title", "aria-label"].forEach((attribute) => {
      if (element.closest("#hist_list") && !(element.matches("input") && attribute === "placeholder")) return;
      if (element.hasAttribute(attribute)) {
        const current = element.getAttribute(attribute);
        const translated = translateUiText(current, language);
        if (translated !== current) element.setAttribute(attribute, translated);
      }
    });
  });
}

function setupLanguageSelector() {
  let language = "de";
  try {
    language = localStorage.getItem(UI_LANGUAGE_KEY) || "de";
  } catch {
    // The app can still use the selected language for this session.
  }
  applyUiLanguage(language);

  document.querySelectorAll(".language-selector").forEach((select) => {
    select.addEventListener("change", () => {
      const nextLanguage = select.value === "en" ? "en" : "de";
      applyUiLanguage(nextLanguage);
      try {
        localStorage.setItem(UI_LANGUAGE_KEY, nextLanguage);
      } catch {
        showToast(
          nextLanguage === "en"
            ? "Language preference could not be saved; it will reset after closing the app."
            : "Sprache konnte nicht gespeichert werden; sie gilt nur für diese Sitzung.",
          "error"
        );
      }
    });
  });

  const observer = new MutationObserver((mutations) => {
    const activeLanguage = document.documentElement.lang;
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => translateUiNode(node, activeLanguage));
    });
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
}

function generateId() {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || "").trim());
}

function sanitizeHexColor(color) {
  return /^#[0-9a-fA-F]{6}$/.test(String(color || "")) ? color : "#2563eb";
}

function sanitizePhotoDataUrl(url) {
  const s = String(url || "");
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(s) ? s : "";
}

function sanitizeStringArray(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.filter((x) => typeof x === "string" || typeof x === "number").map((x) => String(x));
}

function sanitizeSources(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((s) => s && typeof s === "object" && isSafeUrl(s.url))
    .map((s) => ({ title: String(s.title || s.url), url: String(s.url) }))
    .slice(0, 8);
}

function sanitizeInsights(obj) {
  if (!obj || typeof obj !== "object") return null;
  const firmenInfos = sanitizeStringArray(obj.firmenInfos);
  const interviewTipps = sanitizeStringArray(obj.interviewTipps);
  const branchenMatch = typeof obj.branchenMatch === "string" ? obj.branchenMatch : "";
  if (!firmenInfos.length && !interviewTipps.length && !branchenMatch) return null;
  return { firmenInfos, branchenMatch, interviewTipps };
}

/**
 * Prüft und säubert geladene oder importierte Daten, damit defekte Backups
 * die App nicht zum Absturz bringen können.
 */
function sanitizeState(raw) {
  const clean = createEmptyState();
  if (!raw || typeof raw !== "object") return clean;

  clean.onboarded = Boolean(raw.onboarded);

  if (raw.profile && typeof raw.profile === "object") {
    PROFILE_FIELDS.forEach((key) => {
      if (raw.profile[key] !== undefined && raw.profile[key] !== null) {
        clean.profile[key] = String(raw.profile[key]);
      }
    });
  }

  if (raw.resume && typeof raw.resume === "object") {
    const r = raw.resume;
    clean.resume.headline = typeof r.headline === "string" ? r.headline : "";
    clean.resume.summary = typeof r.summary === "string" ? r.summary : "";
    clean.resume.layout = r.layout === "classic" ? "classic" : "modern";
    clean.resume.accentColor = sanitizeHexColor(r.accentColor);
    clean.resume.photoDataUrl = sanitizePhotoDataUrl(r.photoDataUrl);
    clean.resume.extras = typeof r.extras === "string" ? r.extras : "";

    clean.resume.education = Array.isArray(r.education)
      ? r.education.filter((x) => x && typeof x === "object").map((x) => ({
          id: typeof x.id === "string" && x.id ? x.id : generateId(),
          period: String(x.period ?? ""),
          title: String(x.title ?? ""),
          institution: String(x.institution ?? ""),
          details: String(x.details ?? "")
        }))
      : [];

    clean.resume.experience = Array.isArray(r.experience)
      ? r.experience.filter((x) => x && typeof x === "object").map((x) => ({
          id: typeof x.id === "string" && x.id ? x.id : generateId(),
          period: String(x.period ?? ""),
          title: String(x.title ?? ""),
          institution: String(x.institution ?? ""),
          details: String(x.details ?? "")
        }))
      : [];

    clean.resume.skillsList = Array.isArray(r.skillsList)
      ? r.skillsList.filter((x) => x && typeof x === "object").map((x) => ({
          id: typeof x.id === "string" && x.id ? x.id : generateId(),
          name: String(x.name ?? ""),
          level: String(x.level ?? "")
        }))
      : [];

    clean.resume.languagesList = Array.isArray(r.languagesList)
      ? r.languagesList.filter((x) => x && typeof x === "object").map((x) => ({
          id: typeof x.id === "string" && x.id ? x.id : generateId(),
          name: String(x.name ?? ""),
          level: String(x.level ?? "")
        }))
      : [];
  }

  if (raw.settings && typeof raw.settings === "object") {
    clean.settings.model = typeof raw.settings.model === "string" && raw.settings.model.trim()
      ? raw.settings.model.trim()
      : DEFAULT_MODEL;
    clean.settings.rememberApiKey = Boolean(raw.settings.rememberApiKey);
  }

  clean.history = Array.isArray(raw.history)
    ? raw.history.filter((x) => x && typeof x === "object").map((x) => ({
        id: typeof x.id === "string" && x.id ? x.id : generateId(),
        date: String(x.date ?? ""),
        company: String(x.company ?? ""),
        position: String(x.position ?? ""),
        email: String(x.email ?? ""),
        emailType: String(x.emailType ?? ""),
        emailHint: String(x.emailHint ?? ""),
        sources: sanitizeSources(x.sources),
        subject: String(x.subject ?? ""),
        letter: String(x.letter ?? ""),
        insights: sanitizeInsights(x.insights),
        status: HISTORY_STATUSES.includes(x.status) ? x.status : "Entwurf",
        notes: String(x.notes ?? "")
      })).slice(0, 50)
    : [];

  return clean;
}

function showToast(message, type = "info", duration = 3200) {
  const container = $("toastContainer");
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), duration);
}

async function copyText(text, label = "Kopiert!") {
  if (!text) {
    showToast("Nichts zum Kopieren vorhanden.", "error");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast(label, "success");
  } catch {
    const temp = document.createElement("textarea");
    temp.value = text;
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.appendChild(temp);
    temp.select();
    const ok = document.execCommand("copy");
    temp.remove();
    showToast(
      ok ? label : "Kopieren fehlgeschlagen – bitte manuell markieren.",
      ok ? "success" : "error"
    );
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.state);
    state = raw ? sanitizeState(JSON.parse(raw)) : createEmptyState();
    if (state.settings.rememberApiKey) {
      sessionApiKey = localStorage.getItem(STORAGE_KEYS.apiKey) || "";
    } else {
      sessionApiKey = "";
      localStorage.removeItem(STORAGE_KEYS.apiKey);
    }
  } catch (err) {
    console.error("Fehler beim Laden:", err);
    state = createEmptyState();
    sessionApiKey = "";
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEYS.state, JSON.stringify(state));
  } catch (err) {
    console.error("Speicherfehler:", err);
    showToast("Speicher voll! Entferne ggf. ein großes Lebenslauf-Foto.", "error", 5000);
  }
}

function saveApiKeyStorage() {
  try {
    if (state.settings.rememberApiKey && sessionApiKey) {
      localStorage.setItem(STORAGE_KEYS.apiKey, sessionApiKey);
    } else {
      localStorage.removeItem(STORAGE_KEYS.apiKey);
    }
  } catch {
    showToast("API-Key konnte nicht lokal gespeichert werden.", "error");
  }
}

function updateAiModeBadge() {
  const badge = $("aiModeBadge");
  if (sessionApiKey) {
    badge.textContent = "KI aktiv (Gemini)";
    badge.className = "badge good";
  } else {
    badge.textContent = "Offline-Vorlage";
    badge.className = "badge neutral";
  }
}

/* ---------------------------------------------------------------------
 * 3. DARK / LIGHT THEME
 * -------------------------------------------------------------------*/
function initTheme() {
  let saved = "light";
  try {
    saved = localStorage.getItem(STORAGE_KEYS.theme) === "dark" ? "dark" : "light";
  } catch {
    saved = "light";
  }
  applyTheme(saved);
  document.querySelectorAll(".theme-toggle-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = document.body.dataset.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(STORAGE_KEYS.theme, next);
      } catch {
        /* ignore storage failure */
      }
      applyTheme(next);
    });
  });
}

function applyTheme(theme) {
  document.body.dataset.theme = theme;
  const label = theme === "dark" ? "☀️ Light" : "🌙 Dark";
  document.querySelectorAll(".theme-toggle-btn").forEach((btn) => {
    btn.textContent = label;
  });
}

/* ---------------------------------------------------------------------
 * 4. ONBOARDING-WIZARD (komplett leer beim Start)
 * -------------------------------------------------------------------*/
function renderWizardStep() {
  const labels = {
    1: "Schritt 1 von 3 – Persönliche Daten",
    2: "Schritt 2 von 3 – Schule, Erfahrung & Stärken",
    3: "Schritt 3 von 3 – Interessen & KI-Optionen"
  };

  document.querySelectorAll(".ob-step").forEach((el) => {
    el.classList.toggle("hidden", Number(el.dataset.step) !== currentWizardStep);
  });

  $("ob_progressFill").style.width = `${(currentWizardStep / 3) * 100}%`;
  $("ob_stepLabel").textContent = labels[currentWizardStep];
  $("ob_prev").classList.toggle("hidden", currentWizardStep === 1);
  $("ob_next").classList.toggle("hidden", currentWizardStep === 3);
  $("ob_finish").classList.toggle("hidden", currentWizardStep !== 3);
  $("ob_error").classList.add("hidden");
}

function validateWizardStep(step) {
  const errors = [];
  if (step === 1) {
    if (!$("ob_fullName").value.trim()) errors.push("Bitte gib deinen Namen an.");
    if (!isValidEmail($("ob_email").value)) errors.push("Bitte gib eine gültige E-Mail-Adresse an (z. B. name@beispiel.de).");
  } else if (step === 2) {
    if (!$("ob_schoolOrStatus").value.trim()) {
      errors.push("Bitte gib deine aktuelle Schule, Klasse oder deinen Status an.");
    }
  }
  if (errors.length) {
    $("ob_error").textContent = errors.join(" ");
    $("ob_error").classList.remove("hidden");
    return false;
  }
  return true;
}

function seedResumeFromProfile() {
  const p = state.profile;
  const r = state.resume;

  if (!r.headline && p.schoolOrStatus) {
    r.headline = `${p.schoolOrStatus} – Bewerbung (${p.applicationType})`;
  }
  if (!r.education.length && p.schoolOrStatus) {
    r.education.push({
      id: generateId(),
      period: "Aktuell",
      title: p.schoolOrStatus,
      institution: "",
      details: ""
    });
  }
  if (!r.experience.length && p.experienceSummary) {
    r.experience.push({
      id: generateId(),
      period: "",
      title: "Praktikum / Erfahrung",
      institution: "",
      details: p.experienceSummary
    });
  }
  if (!r.skillsList.length && p.skills) {
    p.skills.split(",").map((s) => s.trim()).filter(Boolean).forEach((name) => {
      r.skillsList.push({ id: generateId(), name, level: "Gut" });
    });
  }
  if (!r.languagesList.length && p.languages) {
    p.languages.split(",").map((s) => s.trim()).filter(Boolean).forEach((name) => {
      r.languagesList.push({ id: generateId(), name, level: "" });
    });
  }
  if (!r.extras && p.hobbies) {
    r.extras = p.hobbies;
  }
}

function finishOnboarding() {
  if (!validateWizardStep(1)) { currentWizardStep = 1; renderWizardStep(); return; }
  if (!validateWizardStep(2)) { currentWizardStep = 2; renderWizardStep(); return; }

  PROFILE_FIELDS.forEach((key) => {
    const el = $(`ob_${key}`);
    if (el) state.profile[key] = el.value.trim();
  });

  state.settings.model = $("ob_model").value.trim() || DEFAULT_MODEL;
  state.settings.rememberApiKey = $("ob_rememberKey").checked;
  sessionApiKey = $("ob_apiKey").value.trim();
  state.onboarded = true;

  seedResumeFromProfile();
  saveState();
  saveApiKeyStorage();
  enterMainApp();
  showToast("Profil gespeichert! Du kannst jetzt sofort loslegen.", "success");
}

function enterMainApp() {
  $("onboardingOverlay").classList.add("hidden");
  $("appShell").classList.remove("hidden");
  syncProfileForm();
  syncSettingsForm();
  syncResumeForm();
  renderCvPreview();
  renderHistory();
  updateAiModeBadge();
  updateHeaderSubtitle();
}

function updateHeaderSubtitle() {
  const language = document.documentElement.lang;
  const greeting = language === "en" ? "Hello" : "Hallo";
  const applicationType = translateUiText(state.profile.applicationType, language);
  $("headerSubtitle").textContent = state.profile.fullName
    ? `${greeting} ${state.profile.fullName} · ${applicationType}`
    : translateUiText("KI-Anschreiben, E-Mail-Recherche & Lebenslauf-Builder", language);
}

function openEmptyOnboarding() {
  currentWizardStep = 1;
  PROFILE_FIELDS.forEach((key) => {
    const el = $(`ob_${key}`);
    if (!el) return;
    el.value = el.tagName === "SELECT" ? el.options[0].value : "";
  });
  $("ob_apiKey").value = "";
  $("ob_model").value = DEFAULT_MODEL;
  $("ob_rememberKey").checked = false;
  $("appShell").classList.add("hidden");
  $("onboardingOverlay").classList.remove("hidden");
  renderWizardStep();
}

/* ---------------------------------------------------------------------
 * 5. TAB-NAVIGATION
 * -------------------------------------------------------------------*/
function initTabs() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
}

function switchTab(tabName) {
  document.querySelectorAll(".tab-btn").forEach((b) => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.id !== `tab-${tabName}`);
  });
  if (tabName === "resume") renderCvPreview();
  if (tabName === "history") renderHistory();
}

/* ---------------------------------------------------------------------
 * 6. ROBUSTER GEMINI API-CLIENT (Retry + smarter Fallback + Quellen)
 * -------------------------------------------------------------------*/
function extractJsonObject(text) {
  const cleaned = String(text || "")
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("KI-Antwort enthielt kein gültiges JSON-Objekt.");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function callGemini({
  prompt,
  useSearch = false,
  temperature = 0.4,
  maxRetries = 1,
  apiKey = sessionApiKey,
  model = state.settings.model || DEFAULT_MODEL
}) {
  const key = String(apiKey || "").trim();
  if (!key) throw new Error("Kein API-Key eingetragen.");

  const cleanModel = String(model || DEFAULT_MODEL).trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(key)}`;

  const payload = {
    systemInstruction: { parts: [{ text: AI_SYSTEM_INSTRUCTION }] },
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature }
  };
  if (useSearch) {
    payload.tools = [{ google_search: {} }];
  }

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    } catch {
      throw new Error("Netzwerkfehler – prüfe deine Internetverbindung oder Browser-Erweiterungen.");
    }

    if (response.ok) {
      const data = await response.json();
      const candidate = data?.candidates?.[0];
      const text = (candidate?.content?.parts || []).map((p) => p.text || "").join("\n").trim();

      if (!text) {
        const block = data?.promptFeedback?.blockReason;
        const finish = candidate?.finishReason;
        if (block) throw new Error(`Anfrage wurde blockiert (${block}).`);
        if (finish && finish !== "STOP") throw new Error(`Keine vollständige Antwort erhalten (${finish}).`);
        throw new Error("Leere Antwort von der API erhalten.");
      }

      const chunks = candidate?.groundingMetadata?.groundingChunks || [];
      const sources = [];
      const seen = new Set();
      chunks.forEach((c) => {
        const web = c?.web;
        if (web?.uri && isSafeUrl(web.uri) && !seen.has(web.uri)) {
          seen.add(web.uri);
          sources.push({ title: String(web.title || web.uri), url: String(web.uri) });
        }
      });

      return { text, sources };
    }

    let errMessage = `HTTP ${response.status}`;
    try {
      const errData = await response.json();
      if (errData?.error?.message) errMessage = errData.error.message;
    } catch {
      /* ignore JSON parse error */
    }

    if ((response.status === 429 || response.status === 503) && attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, 1200));
      continue;
    }

    // Fallback nur auslösen, wenn der Fehler tatsächlich mit dem Search-Tool zu tun hat
    if (useSearch && response.status === 400 && /search|tool|grounding|supported/i.test(errMessage)) {
      console.warn("Google Search Tool nicht unterstützt – Fallback ohne Live-Suche:", errMessage);
      const fallback = await callGemini({
        prompt,
        useSearch: false,
        temperature,
        maxRetries: 0,
        apiKey: key,
        model: cleanModel
      });
      return { ...fallback, searchFallback: true };
    }

    throw new Error(errMessage);
  }
}

/* ---------------------------------------------------------------------
 * 7. ANSCHREIBEN-GENERATOR & KI-FEINSCHLIFF
 * -------------------------------------------------------------------*/
function buildSalutation() {
  const type = $("gen_salutationType").value;
  // Verhindert "Sehr geehrte Frau Frau Müller,"
  const rawName = $("gen_contactName").value.trim().replace(/^(frau|herr)\s+/i, "");

  if (type === "du") return rawName ? `Hallo ${rawName},` : "Hallo liebes Team,";
  if (type === "frau") return rawName ? `Sehr geehrte Frau ${rawName},` : "Sehr geehrte Damen und Herren,";
  if (type === "herr") return rawName ? `Sehr geehrter Herr ${rawName},` : "Sehr geehrte Damen und Herren,";
  return "Sehr geehrte Damen und Herren,";
}

function getToneInstruction() {
  const map = {
    authentisch: "freundlich, sympathisch, natürlich und bodenständig (nicht steif)",
    formell: "klassisch-professionell, respektvoll und klar strukturiert",
    modern: "frisch, engagiert, selbstbewusst ohne überheblich zu wirken",
    direkt: "knapp, präzise und sofort auf den Punkt"
  };
  return map[$("gen_tone").value] || map.authentisch;
}

function getLengthInstruction() {
  const map = {
    kurz: "ca. 130 bis 170 Wörter (kurz & knackig)",
    standard: "ca. 200 bis 260 Wörter (klassisches Anschreiben)",
    ausfuehrlich: "ca. 280 bis 340 Wörter (mit etwas mehr Detailtiefe)"
  };
  return map[$("gen_length").value] || map.standard;
}

function setGeneratingState(busy, statusText = "") {
  $("btn_generate").disabled = busy;
  $("gen_spinner").classList.toggle("hidden", !busy);
  $("gen_btnText").textContent = busy ? "Arbeitet..." : "✨ Bewerbung & E-Mail generieren";
  document.querySelectorAll(".refine-btn").forEach((b) => (b.disabled = busy));
  $("btn_undoRefine").disabled = busy || !previousLetter;
  $("gen_status").textContent = statusText;
}

async function handleGenerateLetter() {
  const company = $("gen_company").value.trim();
  if (!company) {
    showToast("Bitte gib zuerst den Namen des Unternehmens ein.", "error");
    $("gen_company").focus();
    return;
  }

  const position = $("gen_position").value.trim();
  const location = $("gen_location").value.trim();
  const hook = $("gen_hook").value.trim();
  const jobText = $("gen_jobText").value.trim();
  const salutation = buildSalutation();
  const p = state.profile;
  const g = getApplicationGrammar(p.applicationType);

  const companyFull = location ? `${company} (${location})` : company;
  const fallbackSubject = position
    ? `Bewerbung: ${p.applicationType} – ${position} bei ${company}`
    : `Bewerbung um ${g.indefAcc} ${p.applicationType} – ${company}`;

  previousLetter = "";

  if (!sessionApiKey) {
    generateOfflineTemplate({ company, position, location, hook, salutation, subject: fallbackSubject });
    return;
  }

  setGeneratingState(true, "KI recherchiert Unternehmen & E-Mail...");

  const prompt = `Führe für "${companyFull}" alle folgenden Aufgaben durch und nutze die Google-Suche für aktuelle Fakten:

AUFGABE 1 – E-MAIL-RECHERCHE (strikte Reihenfolge, NIEMALS erfinden!)
1. Priorität: Direkte Bewerbungs-/HR-Mail (bewerbung@, karriere@, jobs@, hr@, praktikum@, ausbildung@).
2. Priorität: Allgemeine offizielle Kontakt-Mail aus dem Impressum (info@, kontakt@, office@).
3. Falls nur Online-Portal existiert: "email": "" und in "emailHinweis" klar beschreiben.

AUFGABE 2 – BEWERBUNGSSCHREIBEN
Erstelle ein echtes, menschliches Anschreiben auf Deutsch.
- Bewerbungsart: ${p.applicationType}
- Bereich/Rolle: ${position || "offen / nach Interesse"}
- Anrede: ${salutation}
- Tonfall: ${getToneInstruction()}
- Länge: ${getLengthInstruction()}
- Persönlicher Bezug: ${hook || "Nutze echte Fakten aus der Suche über das Unternehmen."}
- Infos aus Stellenanzeige: ${jobText || "keine eingefügt"}
- Passe die Interessen ("${p.interests || "offen"}") gezielt an die Branche von ${company} an!

BEWERBERPROFIL:
- Name: ${p.fullName}
- Schule/Status: ${p.schoolOrStatus}
- Zeitraum/Modell: ${p.period || "noch flexibel"}
- Erfahrung: ${p.experienceSummary || "bisher noch keine Angabe"}
- Kenntnisse: ${p.skills || "keine Angabe"}
- Sprachen: ${p.languages || "keine Angabe"}
- Ehrenamt/Stärken: ${p.hobbies || "keine Angabe"}
- Anhänge: ${p.attachments || "Lebenslauf und Zeugnis"}

ANTWORTFORMAT: Ausschließlich gültiges JSON (ohne erklärenden Text außenrum):
{
  "betreff": "Passende Betreffzeile",
  "anschreiben": "Vollständiger Text mit Absätzen (\\n\\n)",
  "email": "gefundene@adresse.de oder leer",
  "emailTyp": "Karriere/HR | Praktikum/Ausbildung | Impressum | Online-Portal",
  "emailHinweis": "Kurze Erklärung zur Fundstelle",
  "firmenInfos": ["Fakt 1", "Fakt 2"],
  "branchenMatch": "1–2 Sätze, warum Profil & Firma zusammenpassen",
  "interviewTipps": ["Tipp 1", "Tipp 2"]
}`;

  try {
    const res = await callGemini({ prompt, useSearch: true, temperature: 0.35, maxRetries: 1 });
    const result = extractJsonObject(res.text);

    let email = String(result.email || "").trim();
    if (!email && result.emailHinweis) {
      const match = String(result.emailHinweis).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (match) email = match[0];
    }

    currentEmailType = String(result.emailTyp || (email ? "Gefunden" : "Online-Portal"));
    currentSources = sanitizeSources(res.sources);
    currentInsights = sanitizeInsights({
      firmenInfos: result.firmenInfos,
      branchenMatch: result.branchenMatch,
      interviewTipps: result.interviewTipps
    });

    $("out_email").value = email;
    $("out_emailHint").textContent = res.searchFallback
      ? `${result.emailHinweis || ""} (Hinweis: Live-Websuche war im API-Tarif nicht verfügbar – Adresse bitte prüfen!)`
      : String(result.emailHinweis || "");
    $("out_subject").value = String(result.betreff || fallbackSubject);
    $("out_letter").value = String(result.anschreiben || "");

    renderEmailBadge(currentEmailType);
    renderSources(currentSources);
    renderInsights(currentInsights);
    updateLetterStats();
    updateMailtoLink();

    saveHistoryEntry({
      company: companyFull,
      position,
      email,
      emailType: currentEmailType,
      emailHint: $("out_emailHint").textContent,
      sources: currentSources,
      subject: $("out_subject").value,
      letter: $("out_letter").value,
      insights: currentInsights
    });

    setGeneratingState(false, res.searchFallback ? "Fertig (ohne Live-Suche)." : "Fertig recherchiert!");
    showToast("Bewerbung wurde erstellt!", "success");
  } catch (err) {
    console.error(err);
    setGeneratingState(false, `Fehler: ${err.message}`);
    showToast(`KI-Fehler: ${err.message}`, "error", 4500);
  }
}

function generateOfflineTemplate({ company, position, location, hook, salutation, subject }) {
  const p = state.profile;
  const g = getApplicationGrammar(p.applicationType);
  const isInformal = $("gen_salutationType").value === "du";
  const companyFull = location ? `${company} (${location})` : company;

  const teamWord = isInformal ? "eurem Team" : "Ihrem Team";
  const learnWord = isInformal ? "bei euch" : "bei Ihnen";
  const attachStart = isInformal ? "Im Anhang findest du" : "Im Anhang finden Sie";
  const closing = isInformal ? "Viele Grüße" : "Mit freundlichen Grüßen";

  const intro = hook
    ? `${hook} – deshalb wäre ${g.indefNom} ${p.applicationType} bei ${company} für mich ein echter Wunschplatz.`
    : `Die Arbeit von ${company}${position ? ` im Bereich ${position}` : ""} spricht mich sehr an. Deshalb möchte ich ${g.possAcc} ${p.applicationType} sehr gerne in ${teamWord} absolvieren.`;

  const lines = [
    salutation,
    "",
    intro,
    "",
    `Ich bin aktuell ${p.schoolOrStatus}${p.period ? ` und suche für den Zeitraum ${p.period}` : ""} einen passenden Betrieb.`
  ];

  if (p.experienceSummary) lines.push("", p.experienceSummary);
  if (p.skills || p.languages) {
    const parts = [];
    if (p.skills) parts.push(`Kenntnisse in ${p.skills}`);
    if (p.languages) parts.push(`Sprachkenntnisse (${p.languages})`);
    lines.push(`Dabei bringe ich meine ${parts.join(" sowie ")} zuverlässig ein.`);
  }
  if (p.hobbies) lines.push("", p.hobbies);
  if (p.interests) {
    lines.push("", `Besonders spannend finde ich ${p.interests} – genau solche Aufgaben möchte ich ${learnWord} bei ${company} näher kennenlernen.`);
  }

  lines.push(
    "",
    "Über eine Rückmeldung oder ein kurzes Gespräch freue ich mich sehr.",
    "",
    `${attachStart} ${p.attachments || "meinen Lebenslauf und mein Zeugnis"}.`,
    "",
    closing,
    "",
    p.fullName
  );

  currentEmailType = "";
  currentSources = [];
  currentInsights = null;
  $("out_email").value = "";
  $("out_emailHint").textContent = "Offline-Modus: Für automatische E-Mail-Suche & Recherche API-Key unter „Profil & KI“ eintragen.";
  $("out_subject").value = subject;
  $("out_letter").value = lines.join("\n");

  renderEmailBadge("");
  renderSources([]);
  renderInsights(null);
  updateLetterStats();
  updateMailtoLink();
  $("btn_undoRefine").disabled = true;

  saveHistoryEntry({
    company: companyFull,
    position,
    email: "",
    emailType: "",
    emailHint: $("out_emailHint").textContent,
    sources: [],
    subject,
    letter: $("out_letter").value,
    insights: null
  });

  $("gen_status").textContent = "Aus Offline-Vorlage erstellt.";
  showToast("Vorlage generiert (Offline-Modus).", "success");
}

async function handleRefineLetter(mode) {
  const currentText = $("out_letter").value.trim();
  if (!currentText) {
    showToast("Erstelle zuerst ein Anschreiben.", "error");
    return;
  }
  if (!sessionApiKey) {
    showToast("Für KI-Feinschliff wird ein Gemini API-Key benötigt.", "error");
    return;
  }

  const instructions = {
    human: "Schreibe den Text noch natürlicher, persönlicher und menschlicher – streiche jede steife Standardfloskel.",
    formal: "Formuliere den Text etwas klassischer und formeller, aber weiterhin angenehm lesbar.",
    shorter: "Kürze den Text um etwa 30 %, ohne die wichtigsten Argumente zu verlieren.",
    company: `Verstärke den konkreten Bezug zum Unternehmen "${$("gen_company").value.trim() || "diesem Unternehmen"}" und verknüpfe die Stärken klarer mit der Branche.`,
    grammar: "Prüfe ausschließlich Rechtschreibung, Grammatik, Zeichensetzung und Lesefluss. Inhalt und Persönlichkeit beibehalten."
  };

  if (!instructions[mode]) return;

  setGeneratingState(true, "KI überarbeitet Text...");
  try {
    const prompt = `${instructions[mode]}
Gib AUSSCHLIESSLICH das überarbeitete Anschreiben zurück (keine Kommentare, keine Anführungszeichen).

AKTUELLES ANSCHREIBEN:
${currentText}`;
    const res = await callGemini({ prompt, useSearch: false, temperature: mode === "grammar" ? 0.1 : 0.5 });
    previousLetter = currentText;
    $("out_letter").value = res.text.trim();
    updateLetterStats();
    updateMailtoLink();
    setGeneratingState(false, "Text wurde überarbeitet! (Mit „Rückgängig“ wiederherstellbar)");
    showToast("KI-Feinschliff fertig!", "success");
  } catch (err) {
    setGeneratingState(false, `Fehler: ${err.message}`);
    showToast(`Fehler beim Überarbeiten: ${err.message}`, "error");
  }
}

function undoRefineLetter() {
  if (!previousLetter) return;
  $("out_letter").value = previousLetter;
  previousLetter = "";
  $("btn_undoRefine").disabled = true;
  updateLetterStats();
  updateMailtoLink();
  $("gen_status").textContent = "Vorherige Textfassung wiederhergestellt.";
  showToast("Änderung rückgängig gemacht.", "info");
}

function renderEmailBadge(type) {
  const badge = $("out_emailTypeBadge");
  if (!type) {
    badge.classList.add("hidden");
    return;
  }
  badge.textContent = type;
  badge.classList.remove("hidden", "good", "warn", "neutral");
  if (/karriere|hr|praktikum|ausbildung/i.test(type)) badge.classList.add("good");
  else if (/portal/i.test(type)) badge.classList.add("warn");
  else badge.classList.add("neutral");
}

function renderSources(sources) {
  const wrap = $("out_sourcesWrap");
  const list = $("out_sourcesList");
  list.innerHTML = "";
  if (!sources || !sources.length) {
    wrap.classList.add("hidden");
    return;
  }
  sources.slice(0, 5).forEach((s) => {
    const a = document.createElement("a");
    a.className = "source-link";
    a.href = s.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = s.title.length > 36 ? `${s.title.slice(0, 35)}…` : s.title;
    list.appendChild(a);
  });
  wrap.classList.remove("hidden");
}

function renderInsights(insights) {
  const box = $("out_insightsBox");
  const content = $("out_insightsContent");
  content.innerHTML = "";
  if (!insights || (!insights.firmenInfos?.length && !insights.branchenMatch && !insights.interviewTipps?.length)) {
    box.classList.add("hidden");
    return;
  }

  if (insights.branchenMatch) {
    const p = document.createElement("p");
    p.style.margin = "0";
    const strong = document.createElement("strong");
    strong.textContent = "Warum es passt: ";
    p.append(strong, document.createTextNode(insights.branchenMatch));
    content.appendChild(p);
  }
  if (insights.firmenInfos?.length) {
    content.appendChild(buildInsightList("Recherchierte Fakten", insights.firmenInfos));
  }
  if (insights.interviewTipps?.length) {
    content.appendChild(buildInsightList("Tipps fürs Gespräch", insights.interviewTipps));
  }
  box.classList.remove("hidden");
}

function buildInsightList(title, items) {
  const wrap = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = `${title}:`;
  const ul = document.createElement("ul");
  items.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    ul.appendChild(li);
  });
  wrap.append(strong, ul);
  return wrap;
}

function updateLetterStats() {
  const text = $("out_letter").value.trim();
  const words = text ? text.split(/\s+/).length : 0;
  const minutes = Math.max(1, Math.round(words / 200));
  $("out_stats").textContent = words ? `${words} Wörter · ~${minutes} Min. Lesezeit` : "0 Wörter";

  const placeholders = text.match(/\[[^\]\n]{2,40}\]/g);
  const warn = $("out_placeholderWarning");
  if (placeholders && placeholders.length) {
    warn.textContent = `Achtung – noch Platzhalter im Text: ${[...new Set(placeholders)].join(", ")}`;
    warn.classList.remove("hidden");
  } else {
    warn.classList.add("hidden");
  }
}

function updateMailtoLink() {
  const toRaw = $("out_email").value.trim();
  const subjectRaw = $("out_subject").value.trim();
  const bodyRaw = $("out_letter").value.trim().replace(/\r?\n/g, "\r\n");
  const href = `mailto:${encodeURIComponent(toRaw)}?subject=${encodeURIComponent(subjectRaw)}&body=${encodeURIComponent(bodyRaw)}`;
  $("btn_mailto").href = href;
  $("btn_mailto").dataset.tooLong = href.length > 1900 ? "true" : "false";
}

function downloadTxtFile() {
  const text = $("out_letter").value.trim();
  if (!text) return showToast("Kein Text zum Herunterladen.", "error");
  const companySlug = ($("gen_company").value.trim() || "bewerbung")
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/gi, "-");
  const blob = new Blob([`${$("out_subject").value.trim()}\n\n${text}`], { type: "text/plain;charset=utf-8" });
  triggerDownload(blob, `anschreiben-${companySlug}.txt`);
}

function printLetter() {
  const bodyText = $("out_letter").value.trim();
  if (!bodyText) return showToast("Erstelle zuerst ein Anschreiben.", "error");

  const area = $("printLetterArea");
  area.innerHTML = "";
  const p = state.profile;

  const sender = document.createElement("div");
  sender.className = "pl-sender";
  sender.textContent = [p.fullName, p.street, p.city, p.email, p.phone].filter(Boolean).join("  ·  ");

  const recipient = document.createElement("div");
  recipient.className = "pl-recipient";
  recipient.textContent = [$("gen_company").value.trim(), $("gen_location").value.trim()].filter(Boolean).join("\n");

  const date = document.createElement("div");
  date.className = "pl-date";
  date.textContent = new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "long", year: "numeric" });

  const subject = document.createElement("div");
  subject.className = "pl-subject";
  subject.textContent = $("out_subject").value.trim();

  const body = document.createElement("div");
  body.className = "pl-body";
  body.textContent = bodyText;

  area.append(sender, recipient, date, subject, body);

  document.body.classList.remove("print-mode-cv", "print-mode-letter");
  document.body.classList.add("print-mode-letter");
  window.print();
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------------------------------------------------------------
 * 8. LEBENSLAUF-BUILDER (Live-A4-Vorschau, Foto-Komprimierung & KI)
 * -------------------------------------------------------------------*/
function syncResumeForm() {
  const r = state.resume;
  $("cv_layout").value = r.layout || "modern";
  $("cv_accentColor").value = sanitizeHexColor(r.accentColor);
  $("cv_headline").value = r.headline || "";
  $("cv_summary").value = r.summary || "";
  $("cv_extras").value = r.extras || "";
  renderAllCvEditors();
}

function renderAllCvEditors() {
  renderTimelineEditor("cv_eduList", state.resume.education, "z. B. 2025 – heute", "Schule / Abschluss", "Ort", "Schwerpunkte / Notendurchschnitt");
  renderTimelineEditor("cv_expList", state.resume.experience, "z. B. 03/2026 – 07/2026", "Rolle / Praktikum", "Unternehmen / Ort", "Tätigkeiten (Stichpunkte)");
  renderSkillEditor("cv_skillsList", state.resume.skillsList, "z. B. Excel, Canva", "z. B. Gut / Sehr gut");
  renderSkillEditor("cv_langList", state.resume.languagesList, "z. B. Englisch", "z. B. B1 / Fließend");
}

function renderTimelineEditor(containerId, list, pPeriod, pTitle, pInst, pDetails) {
  const container = $(containerId);
  container.innerHTML = "";
  if (!list.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Noch keine Einträge – klicke auf „+ Station“.";
    container.appendChild(empty);
    return;
  }

  list.forEach((item) => {
    const card = document.createElement("div");
    card.className = "dyn-item";

    const row1 = document.createElement("div");
    row1.className = "dyn-row";
    const iPeriod = makeInput(item.period, pPeriod, (val) => { item.period = val; onCvChanged(); });
    const iTitle = makeInput(item.title, pTitle, (val) => { item.title = val; onCvChanged(); });
    row1.append(iPeriod, iTitle);

    const iInst = makeInput(item.institution, pInst, (val) => { item.institution = val; onCvChanged(); });
    const iDetails = document.createElement("textarea");
    iDetails.placeholder = pDetails;
    iDetails.value = item.details || "";
    iDetails.addEventListener("input", () => { item.details = iDetails.value; onCvChanged(); });

    const actions = document.createElement("div");
    actions.className = "dyn-actions";
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn ghost small";
    delBtn.textContent = "Entfernen";
    delBtn.addEventListener("click", () => {
      const idx = list.findIndex((x) => x.id === item.id);
      if (idx !== -1) list.splice(idx, 1);
      onCvChanged();
      renderAllCvEditors();
    });
    actions.appendChild(delBtn);

    card.append(row1, iInst, iDetails, actions);
    container.appendChild(card);
  });
}

function renderSkillEditor(containerId, list, pName, pLevel) {
  const container = $(containerId);
  container.innerHTML = "";
  if (!list.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Noch keine Einträge.";
    container.appendChild(empty);
    return;
  }

  list.forEach((item) => {
    const row = document.createElement("div");
    row.className = "dyn-row skill";
    const iName = makeInput(item.name, pName, (val) => { item.name = val; onCvChanged(); });
    const iLevel = makeInput(item.level, pLevel, (val) => { item.level = val; onCvChanged(); });
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn ghost small";
    delBtn.textContent = "✕";
    delBtn.setAttribute("aria-label", "Eintrag entfernen");
    delBtn.addEventListener("click", () => {
      const idx = list.findIndex((x) => x.id === item.id);
      if (idx !== -1) list.splice(idx, 1);
      onCvChanged();
      renderAllCvEditors();
    });
    row.append(iName, iLevel, delBtn);
    container.appendChild(row);
  });
}

function makeInput(value, placeholder, onChange, ariaLabel = "") {
  const input = document.createElement("input");
  input.type = "text";
  input.value = value || "";
  input.placeholder = placeholder;
  if (ariaLabel) input.setAttribute("aria-label", ariaLabel);
  input.addEventListener("input", () => onChange(input.value));
  return input;
}

function onCvChanged() {
  saveState();
  renderCvPreview();
}

function handlePhotoUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    showToast("Bitte wähle ein JPG-, PNG- oder WebP-Foto aus.", "error");
    event.target.value = "";
    return;
  }
  if (file.size > MAX_PHOTO_INPUT_BYTES) {
    showToast("Das Bild ist zu groß (maximal 15 MB vor der Komprimierung).", "error");
    event.target.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onerror = () => showToast("Foto konnte nicht gelesen werden.", "error");
  reader.onload = (e) => {
    const img = new Image();
    img.onerror = () => showToast("Datei ist kein gültiges Bild.", "error");
    img.onload = () => {
      const maxWidth = 400;
      const scale = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      // Weißer Hintergrund, damit transparente PNGs im JPEG nicht schwarz werden
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      if (dataUrl.length > MAX_PHOTO_DATAURL_CHARS) {
        showToast("Foto ist nach Komprimierung noch zu groß für den Browser-Speicher.", "error");
        return;
      }
      state.resume.photoDataUrl = dataUrl;
      onCvChanged();
      showToast("Foto lokal hinzugefügt (komprimiert).", "success");
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function renderCvPreview() {
  const preview = $("cvPreview");
  const r = state.resume;
  const p = state.profile;
  preview.style.setProperty("--cv-accent", sanitizeHexColor(r.accentColor));
  preview.className = `cv-paper layout-${r.layout === "classic" ? "classic" : "modern"}`;
  preview.innerHTML = "";

  const safePhoto = sanitizePhotoDataUrl(r.photoDataUrl);

  const buildPhoto = () => {
    if (!safePhoto) return null;
    const img = document.createElement("img");
    img.className = "cv-photo";
    img.src = safePhoto;
    img.alt = "Bewerbungsfoto";
    return img;
  };

  const buildSection = (title, bodyNode) => {
    const sec = document.createElement("div");
    sec.className = "cv-section";
    const h3 = document.createElement("h3");
    h3.textContent = title;
    sec.append(h3, bodyNode);
    return sec;
  };

  const buildContactNode = () => {
    const div = document.createElement("div");
    [p.street, p.city, p.phone, p.email, p.birthDate ? `Geb.: ${p.birthDate}` : ""]
      .filter(Boolean)
      .forEach((line) => {
        const row = document.createElement("div");
        row.className = "cv-contact-item";
        row.textContent = line;
        div.appendChild(row);
      });
    return div;
  };

  const buildTimelineNode = (items) => {
    const div = document.createElement("div");
    if (!items.length) {
      const em = document.createElement("span");
      em.className = "cv-empty-hint";
      em.textContent = "Noch keine Einträge.";
      div.appendChild(em);
      return div;
    }
    items.forEach((item) => {
      const entry = document.createElement("div");
      entry.className = "cv-entry";
      const head = document.createElement("div");
      head.className = "cv-entry-head";
      const title = document.createElement("span");
      title.textContent = item.title || "Station";
      const period = document.createElement("span");
      period.className = "cv-entry-period";
      period.textContent = item.period || "";
      head.append(title, period);
      entry.appendChild(head);

      if (item.institution) {
        const sub = document.createElement("div");
        sub.className = "cv-entry-sub";
        sub.textContent = item.institution;
        entry.appendChild(sub);
      }
      if (item.details) {
        const det = document.createElement("p");
        det.className = "cv-entry-details";
        det.textContent = item.details;
        entry.appendChild(det);
      }
      div.appendChild(entry);
    });
    return div;
  };

  const buildSkillNode = (items) => {
    const div = document.createElement("div");
    div.className = "cv-chip-list";
    if (!items.length) {
      const em = document.createElement("span");
      em.className = "cv-empty-hint";
      em.textContent = "Noch keine Einträge.";
      div.appendChild(em);
      return div;
    }
    items.forEach((item) => {
      const row = document.createElement("div");
      row.className = "cv-chip-row";
      const name = document.createElement("span");
      name.textContent = item.name || "";
      const lvl = document.createElement("span");
      lvl.className = "cv-chip-level";
      lvl.textContent = item.level || "";
      row.append(name, lvl);
      div.appendChild(row);
    });
    return div;
  };

  const buildTextNode = (txt) => {
    const pEl = document.createElement("p");
    pEl.className = "cv-entry-details";
    pEl.textContent = txt;
    return pEl;
  };

  if (r.layout === "classic") {
    const header = document.createElement("div");
    header.className = "cv-classic-header";
    const hLeft = document.createElement("div");
    const nameEl = document.createElement("h2");
    nameEl.className = "cv-name";
    nameEl.textContent = p.fullName || "Dein Name";
    const headEl = document.createElement("div");
    headEl.className = "cv-headline";
    headEl.textContent = r.headline || "";
    hLeft.append(nameEl, headEl, buildContactNode());
    header.appendChild(hLeft);
    const photo = buildPhoto();
    if (photo) header.appendChild(photo);

    preview.appendChild(header);
    if (r.summary) preview.appendChild(buildSection("Kurzprofil", buildTextNode(r.summary)));
    preview.appendChild(buildSection("Schulbildung", buildTimelineNode(r.education)));
    if (r.experience.length) preview.appendChild(buildSection("Praktika & Erfahrung", buildTimelineNode(r.experience)));
    if (r.skillsList.length) preview.appendChild(buildSection("Kenntnisse & IT", buildSkillNode(r.skillsList)));
    if (r.languagesList.length) preview.appendChild(buildSection("Sprachen", buildSkillNode(r.languagesList)));
    if (r.extras) preview.appendChild(buildSection("Ehrenamt & Zertifikate", buildTextNode(r.extras)));
  } else {
    const sidebar = document.createElement("aside");
    sidebar.className = "cv-sidebar";
    const photo = buildPhoto();
    if (photo) sidebar.appendChild(photo);
    sidebar.appendChild(buildSection("Kontakt", buildContactNode()));
    if (r.skillsList.length) sidebar.appendChild(buildSection("Kenntnisse", buildSkillNode(r.skillsList)));
    if (r.languagesList.length) sidebar.appendChild(buildSection("Sprachen", buildSkillNode(r.languagesList)));
    if (r.extras) sidebar.appendChild(buildSection("Weitere Angaben", buildTextNode(r.extras)));

    const main = document.createElement("div");
    main.className = "cv-main";
    const nameEl = document.createElement("h2");
    nameEl.className = "cv-name";
    nameEl.textContent = p.fullName || "Dein Name";
    const headEl = document.createElement("div");
    headEl.className = "cv-headline";
    headEl.textContent = r.headline || "";
    main.append(nameEl, headEl);
    if (r.summary) main.appendChild(buildSection("Kurzprofil", buildTextNode(r.summary)));
    main.appendChild(buildSection("Schulbildung", buildTimelineNode(r.education)));
    main.appendChild(buildSection("Praktika, Jobs & Projekte", buildTimelineNode(r.experience)));

    preview.append(sidebar, main);
  }
}

async function generateCvSummaryWithAI() {
  if (!sessionApiKey) return showToast("Für KI-Hilfe wird ein Gemini API-Key benötigt.", "error");
  showToast("KI formuliert Kurzprofil...", "info", 2000);
  try {
    const prompt = `Schreibe ein authentisches, modernes Kurzprofil (2 bis 3 Sätze, maximal 45 Wörter) für einen Lebenslauf auf Deutsch.
Profil: ${state.profile.schoolOrStatus}, Bewerbungsart: ${state.profile.applicationType}, Erfahrungen: ${state.profile.experienceSummary}, Kenntnisse: ${state.profile.skills}, Interessen: ${state.profile.interests}.
Optionales Zielunternehmen: ${$("cv_targetCompany").value.trim() || "allgemein"}.
Gib nur den fertigen Text zurück.`;
    const res = await callGemini({ prompt, useSearch: false, temperature: 0.45 });
    state.resume.summary = res.text.trim();
    $("cv_summary").value = state.resume.summary;
    onCvChanged();
    showToast("Kurzprofil aktualisiert!", "success");
  } catch (err) {
    showToast(`KI-Fehler: ${err.message}`, "error");
  }
}

async function optimizeCvWithAI() {
  if (!sessionApiKey) return showToast("Für KI-Optimierung wird ein Gemini API-Key benötigt.", "error");
  const target = $("cv_targetCompany").value.trim() || state.profile.applicationType;
  showToast("KI optimiert Lebenslauf-Texte...", "info", 2500);
  try {
    const payload = {
      summary: state.resume.summary,
      experience: state.resume.experience.map((e) => ({ id: e.id, title: e.title, details: e.details }))
    };
    const prompt = `Optimiere das Kurzprofil und die Tätigkeitsbeschreibungen für den Lebenslauf (Ziel: ${target}).
Halte alles ehrlich, konkret, kurz und fehlerfrei. Erfinde KEINE neuen Erfahrungen!
Antworte ausschließlich als gültiges JSON:
{
  "summary": "Verbessertes Kurzprofil",
  "experience": [ { "id": "...", "details": "Klare Stichpunkte oder kurzer Satz" } ]
}

EINGABEDATEN:
${JSON.stringify(payload)}`;

    const res = await callGemini({ prompt, useSearch: false, temperature: 0.3 });
    const parsed = extractJsonObject(res.text);
    if (typeof parsed.summary === "string" && parsed.summary.trim()) {
      state.resume.summary = parsed.summary.trim();
    }
    if (Array.isArray(parsed.experience)) {
      parsed.experience.forEach((upd) => {
        if (!upd || typeof upd !== "object") return;
        const match = state.resume.experience.find((e) => e.id === upd.id);
        if (match && typeof upd.details === "string") match.details = upd.details;
      });
    }
    syncResumeForm();
    onCvChanged();
    showToast("Lebenslauf wurde optimiert!", "success");
  } catch (err) {
    showToast(`KI-Fehler: ${err.message}`, "error");
  }
}

function downloadCvHtml() {
  const r = state.resume;
  const p = state.profile;
  const safeAccent = sanitizeHexColor(r.accentColor);
  const safePhoto = sanitizePhotoDataUrl(r.photoDataUrl);
  const isClassic = r.layout === "classic";

  const contactHtml = [p.street, p.city, p.phone, p.email, p.birthDate ? `Geb.: ${p.birthDate}` : ""]
    .filter(Boolean)
    .map((line) => `<div class="contact">${escapeHtml(line)}</div>`)
    .join("");

  const timelineHtml = (items) => items.map((e) => `
    <div class="entry">
      <div class="row"><span>${escapeHtml(e.title || "Station")}</span><span class="meta">${escapeHtml(e.period)}</span></div>
      ${e.institution ? `<div class="sub-meta">${escapeHtml(e.institution)}</div>` : ""}
      ${e.details ? `<p>${escapeHtml(e.details)}</p>` : ""}
    </div>`).join("");

  const skillListHtml = (items) => items.map((s) =>
    `<div class="chip"><span>${escapeHtml(s.name)}</span><span class="meta">${escapeHtml(s.level)}</span></div>`
  ).join("");

  const bodyContent = isClassic
    ? `<div class="sheet classic">
        <div class="classic-head">
          <div>
            <h1>${escapeHtml(p.fullName)}</h1>
            ${r.headline ? `<div class="sub">${escapeHtml(r.headline)}</div>` : ""}
            ${contactHtml}
          </div>
          ${safePhoto ? `<img class="photo" src="${safePhoto}" alt="Foto" />` : ""}
        </div>
        ${r.summary ? `<section><h2>Kurzprofil</h2><p>${escapeHtml(r.summary)}</p></section>` : ""}
        <section><h2>Schulbildung</h2>${timelineHtml(r.education)}</section>
        ${r.experience.length ? `<section><h2>Praktika &amp; Erfahrung</h2>${timelineHtml(r.experience)}</section>` : ""}
        ${r.skillsList.length ? `<section><h2>Kenntnisse</h2>${skillListHtml(r.skillsList)}</section>` : ""}
        ${r.languagesList.length ? `<section><h2>Sprachen</h2>${skillListHtml(r.languagesList)}</section>` : ""}
        ${r.extras ? `<section><h2>Ehrenamt &amp; Zertifikate</h2><p>${escapeHtml(r.extras)}</p></section>` : ""}
      </div>`
    : `<div class="sheet modern">
        <aside>
          ${safePhoto ? `<img class="photo" src="${safePhoto}" alt="Foto" />` : ""}
          <section><h2>Kontakt</h2>${contactHtml}</section>
          ${r.skillsList.length ? `<section><h2>Kenntnisse</h2>${skillListHtml(r.skillsList)}</section>` : ""}
          ${r.languagesList.length ? `<section><h2>Sprachen</h2>${skillListHtml(r.languagesList)}</section>` : ""}
          ${r.extras ? `<section><h2>Weitere Angaben</h2><p>${escapeHtml(r.extras)}</p></section>` : ""}
        </aside>
        <main>
          <h1>${escapeHtml(p.fullName)}</h1>
          ${r.headline ? `<div class="sub">${escapeHtml(r.headline)}</div>` : ""}
          ${r.summary ? `<section><h2>Kurzprofil</h2><p>${escapeHtml(r.summary)}</p></section>` : ""}
          <section><h2>Schulbildung</h2>${timelineHtml(r.education)}</section>
          ${r.experience.length ? `<section><h2>Praktika, Jobs &amp; Projekte</h2>${timelineHtml(r.experience)}</section>` : ""}
        </main>
      </div>`;

  const html = `<!DOCTYPE html>
<html lang="de"><head><meta charset="UTF-8"><title>Lebenslauf – ${escapeHtml(p.fullName)}</title>
<style>
  * { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 20px; color: #1e293b; background: #e2e8f0; font-size: 13px; line-height: 1.45; }
  .sheet { max-width: 820px; min-height: 1080px; margin: 0 auto; background: #fff; box-shadow: 0 6px 20px rgba(0,0,0,.12); }
  .sheet.modern { display: grid; grid-template-columns: 34% 66%; }
  .sheet.modern aside { background: #f8fafc; border-right: 1px solid #e2e8f0; padding: 24px 18px; border-top: 8px solid ${safeAccent}; }
  .sheet.modern main { padding: 26px 24px; border-top: 8px solid ${safeAccent}; }
  .sheet.classic { padding: 32px 36px; border-top: 8px solid ${safeAccent}; }
  .classic-head { display: flex; justify-content: space-between; align-items: center; gap: 16px; border-bottom: 3px solid ${safeAccent}; padding-bottom: 14px; margin-bottom: 16px; }
  h1 { margin: 0; font-size: 1.7rem; color: #0f172a; }
  .sub { color: ${safeAccent}; font-weight: 600; margin: 4px 0 8px; }
  section { margin-top: 16px; break-inside: avoid; page-break-inside: avoid; }
  h2 { font-size: .82rem; text-transform: uppercase; letter-spacing: .08em; color: ${safeAccent}; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 3px; margin: 0 0 8px; }
  .photo { width: 108px; height: 134px; object-fit: cover; border-radius: 8px; border: 2px solid ${safeAccent}; display: block; margin-bottom: 12px; }
  .classic .photo { margin-bottom: 0; }
  .contact { font-size: .86rem; margin: 3px 0; word-break: break-word; }
  .entry { margin-bottom: 10px; break-inside: avoid; page-break-inside: avoid; }
  .row { display: flex; justify-content: space-between; gap: 10px; font-weight: 700; color: #0f172a; }
  .sub-meta { font-size: .86rem; color: #475569; }
  .meta { color: #64748b; font-size: .82rem; white-space: nowrap; font-weight: 600; }
  .chip { display: flex; justify-content: space-between; gap: 8px; margin: 4px 0; font-size: .86rem; }
  p { margin: 3px 0 0; white-space: pre-wrap; color: #334155; }
  @page { size: A4; margin: 10mm; }
  @media print { body { background: #fff; padding: 0; } .sheet { box-shadow: none; min-height: auto; max-width: 100%; } }
</style></head><body>${bodyContent}</body></html>`;

  const slug = (p.fullName || "lebenslauf").toLowerCase().replace(/[^a-z0-9äöüß]+/gi, "-");
  triggerDownload(new Blob([html], { type: "text/html;charset=utf-8" }), `lebenslauf-${slug}.html`);
}

/* ---------------------------------------------------------------------
 * 9. VERLAUF & STATUS-TRACKER
 * -------------------------------------------------------------------*/
function saveHistoryEntry(entry) {
  state.history.unshift({
    id: generateId(),
    date: new Date().toLocaleDateString("de-DE"),
    status: "Entwurf",
    notes: "",
    ...entry
  });
  if (state.history.length > 50) state.history = state.history.slice(0, 50);
  saveState();
  renderHistory();
}

function renderHistory() {
  const h = state.history;
  $("hist_total").textContent = h.length;
  $("hist_sent").textContent = h.filter((x) => x.status === "Abgesendet").length;
  $("hist_replies").textContent = h.filter((x) => ["Antwort", "Zusage", "Absage"].includes(x.status)).length;
  $("hist_offers").textContent = h.filter((x) => x.status === "Zusage").length;

  const query = $("hist_search").value.trim().toLowerCase();
  const filter = $("hist_filter").value;
  const listEl = $("hist_list");
  listEl.innerHTML = "";

  const filtered = h.filter((item) => {
    const matchStatus = filter === "all" || item.status === filter;
    const matchQuery = !query || `${item.company} ${item.email} ${item.position || ""}`.toLowerCase().includes(query);
    return matchStatus && matchQuery;
  });

  if (!filtered.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Keine Bewerbungen in dieser Ansicht vorhanden.";
    listEl.appendChild(empty);
    return;
  }

  filtered.forEach((item) => {
    const card = document.createElement("div");
    card.className = "history-card";

    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = item.company || "Unbenannt";
    const meta = document.createElement("div");
    meta.className = "history-meta";
    meta.textContent = [item.date, item.position, item.email || "keine E-Mail"].filter(Boolean).join(" · ");

    const notesInput = makeInput(
      item.notes || "",
      "Notiz (z. B. angerufen am ...)",
      (val) => {
        item.notes = val;
        saveState();
      },
      `Notiz zu ${item.company}`
    );
    notesInput.style.marginTop = "6px";
    info.append(title, meta, notesInput);

    const statusSel = document.createElement("select");
    statusSel.setAttribute("aria-label", `Status für ${item.company}`);
    HISTORY_STATUSES.forEach((st) => {
      const opt = document.createElement("option");
      opt.value = st;
      opt.textContent = st;
      if (item.status === st) opt.selected = true;
      statusSel.appendChild(opt);
    });
    statusSel.addEventListener("change", () => {
      item.status = statusSel.value;
      saveState();
      renderHistory();
    });

    const actions = document.createElement("div");
    actions.className = "btn-row-tight";
    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.className = "btn secondary small";
    loadBtn.textContent = "Laden";
    loadBtn.addEventListener("click", () => {
      $("gen_company").value = item.company || "";
      $("gen_position").value = item.position || "";
      $("out_email").value = item.email || "";
      $("out_emailHint").textContent = item.emailHint || "";
      $("out_subject").value = item.subject || "";
      $("out_letter").value = item.letter || "";

      // Interne Variablen sauber mitwiederherstellen!
      currentEmailType = item.emailType || "";
      currentSources = sanitizeSources(item.sources);
      currentInsights = sanitizeInsights(item.insights);
      previousLetter = "";
      $("btn_undoRefine").disabled = true;

      renderEmailBadge(currentEmailType);
      renderSources(currentSources);
      renderInsights(currentInsights);
      updateLetterStats();
      updateMailtoLink();
      switchTab("letter");
      showToast("Bewerbung geladen.", "info");
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn ghost small";
    delBtn.textContent = "✕";
    delBtn.setAttribute("aria-label", `${item.company} löschen`);
    delBtn.addEventListener("click", () => {
      state.history = state.history.filter((x) => x.id !== item.id);
      saveState();
      renderHistory();
    });

    actions.append(loadBtn, delBtn);
    card.append(info, statusSel, actions);
    listEl.appendChild(card);
  });
}

function exportHistoryCsv() {
  if (!state.history.length) return showToast("Verlauf ist leer.", "error");
  // Schutz vor Formel-Injection in Excel (inkl. Tab/CR) + UTF-8 BOM für Umlaute
  const safeCell = (val) => {
    let s = String(val ?? "").replace(/\r?\n/g, " ");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = ["Datum", "Unternehmen", "Bereich", "E-Mail", "Status", "Betreff", "Notizen"];
  const rows = state.history.map((i) =>
    [i.date, i.company, i.position, i.email, i.status, i.subject, i.notes].map(safeCell).join(";")
  );
  const csv = "\uFEFF" + [header.join(";"), ...rows].join("\n");
  triggerDownload(new Blob([csv], { type: "text/csv;charset=utf-8" }), "bewerbungen-verlauf.csv");
}

function handleClearHistory() {
  if (!state.history.length) return;
  const btn = $("btn_clearHistory");
  if (!clearHistArmed) {
    clearHistArmed = true;
    btn.textContent = "Sicher? (Nochmal klicken)";
    clearHistTimer = setTimeout(() => {
      clearHistArmed = false;
      btn.textContent = "Alle löschen";
    }, 4500);
    return;
  }
  clearTimeout(clearHistTimer);
  clearHistArmed = false;
  btn.textContent = "Alle löschen";
  state.history = [];
  saveState();
  renderHistory();
  showToast("Verlauf geleert.", "info");
}

/* ---------------------------------------------------------------------
 * 10. PROFIL, EINSTELLUNGEN, BACKUP & RESET
 * -------------------------------------------------------------------*/
function syncProfileForm() {
  PROFILE_FIELDS.forEach((key) => {
    const el = $(`pf_${key}`);
    if (el) el.value = state.profile[key] || "";
  });
}

function syncSettingsForm() {
  $("set_apiKey").value = sessionApiKey;
  $("set_rememberApiKey").checked = Boolean(state.settings.rememberApiKey);
  $("set_model").value = state.settings.model || DEFAULT_MODEL;
}

function saveProfileTab() {
  if (!$("pf_fullName").value.trim() || !isValidEmail($("pf_email").value)) {
    showToast("Name und eine gültige E-Mail-Adresse sind Pflichtfelder.", "error");
    return;
  }
  PROFILE_FIELDS.forEach((key) => {
    const el = $(`pf_${key}`);
    if (el) state.profile[key] = el.value.trim();
  });
  saveState();
  renderCvPreview();
  updateHeaderSubtitle();
  showToast("Profil gespeichert!", "success");
}

function saveSettingsTab() {
  sessionApiKey = $("set_apiKey").value.trim();
  state.settings.rememberApiKey = $("set_rememberApiKey").checked;
  state.settings.model = $("set_model").value.trim() || DEFAULT_MODEL;
  saveState();
  saveApiKeyStorage();
  updateAiModeBadge();
  showToast("KI-Einstellungen gespeichert!", "success");
}

async function testApiConnection() {
  // Temporäre Werte nutzen – verändert globale Einstellungen erst beim Speichern!
  const testKey = $("set_apiKey").value.trim();
  const testModel = $("set_model").value.trim() || DEFAULT_MODEL;
  if (!testKey) {
    $("set_apiStatus").textContent = "Bitte zuerst einen API-Key eingeben.";
    return;
  }
  $("set_apiStatus").textContent = "Teste Verbindung...";
  try {
    const res = await callGemini({
      prompt: "Antworte nur mit: OK",
      useSearch: false,
      temperature: 0,
      maxRetries: 0,
      apiKey: testKey,
      model: testModel
    });
    const unsaved = testKey !== sessionApiKey || testModel !== state.settings.model;
    $("set_apiStatus").textContent = unsaved
      ? `✅ Verbindung klappt (${res.text.slice(0, 20)})! Klicke jetzt auf „KI-Einstellungen speichern“.`
      : `✅ Verbindung klappt! Antwort: ${res.text.slice(0, 40)}`;
    showToast("API-Verbindung erfolgreich!", "success");
  } catch (err) {
    $("set_apiStatus").textContent = `❌ Fehler: ${err.message}`;
    showToast("Verbindung fehlgeschlagen.", "error");
  }
}

function exportBackupJson() {
  // Sicherheitsmaßnahme: API-Key ist nicht in `state` und wird nie exportiert!
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json;charset=utf-8" });
  triggerDownload(blob, "bewerbungs-studio-backup.json");
  showToast("Backup heruntergeladen (ohne API-Key).", "success");
}

function importBackupJson(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => showToast("Backup-Datei konnte nicht gelesen werden.", "error");
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!parsed || typeof parsed !== "object" || !parsed.profile || typeof parsed.profile !== "object" || !parsed.resume || typeof parsed.resume !== "object") {
        throw new Error("Ungültige Backup-Struktur.");
      }
      state = sanitizeState(parsed);
      state.onboarded = Boolean(state.profile.fullName);
      saveState();
      saveApiKeyStorage();
      if (state.onboarded) {
        enterMainApp();
      } else {
        openEmptyOnboarding();
      }
      showToast("Backup erfolgreich importiert!", "success");
    } catch (err) {
      showToast(`Import fehlgeschlagen: ${err.message}`, "error");
    }
    event.target.value = "";
  };
  reader.readAsText(file);
}

function handleResetAll() {
  const btn = $("btn_resetAll");
  if (!resetArmed) {
    resetArmed = true;
    btn.textContent = "Wirklich alles löschen? (Nochmal klicken)";
    resetArmedTimer = setTimeout(() => {
      resetArmed = false;
      btn.textContent = "Alle lokalen Daten löschen";
    }, 4500);
    return;
  }
  clearTimeout(resetArmedTimer);
  clearTimeout(clearHistTimer);
  resetArmed = false;
  clearHistArmed = false;
  btn.textContent = "Alle lokalen Daten löschen";
  $("btn_clearHistory").textContent = "Alle löschen";
  try {
    localStorage.removeItem(STORAGE_KEYS.state);
    localStorage.removeItem(STORAGE_KEYS.apiKey);
  } catch {
    /* ignore */
  }
  sessionApiKey = "";
  currentEmailType = "";
  currentSources = [];
  currentInsights = null;
  previousLetter = "";
  state = createEmptyState();
  openEmptyOnboarding();
  showToast("Alle Daten gelöscht – frischer Start!", "info");
}

/* ---------------------------------------------------------------------
 * 11. EVENT-LISTENER & APP-START
 * -------------------------------------------------------------------*/
document.addEventListener("DOMContentLoaded", () => {
  setupLanguageSelector();
  initTheme();
  initTabs();
  loadState();

  window.addEventListener("afterprint", () => {
    document.body.classList.remove("print-mode-cv", "print-mode-letter");
  });

  // Onboarding-Buttons & Enter-Taste in Einzeiler-Inputs
  $("ob_next").addEventListener("click", () => {
    if (!validateWizardStep(currentWizardStep)) return;
    currentWizardStep += 1;
    renderWizardStep();
  });
  $("ob_prev").addEventListener("click", () => {
    currentWizardStep -= 1;
    renderWizardStep();
  });
  $("ob_finish").addEventListener("click", finishOnboarding);
  document.querySelectorAll(".ob-step input:not([type='checkbox'])").forEach((inp) => {
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && currentWizardStep < 3) {
        e.preventDefault();
        $("ob_next").click();
      }
    });
  });

  // Anschreiben-Generator
  $("btn_generate").addEventListener("click", handleGenerateLetter);
  $("btn_clearDraft").addEventListener("click", () => {
    ["gen_company", "gen_position", "gen_location", "gen_contactName", "gen_hook", "gen_jobText"].forEach((id) => {
      $(id).value = "";
    });
    showToast("Eingabefelder geleert.", "info");
  });
  ["gen_company", "gen_hook", "gen_jobText"].forEach((id) => {
    $(id).addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") handleGenerateLetter();
    });
  });

  document.querySelectorAll(".refine-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleRefineLetter(btn.dataset.refine));
  });
  $("btn_undoRefine").addEventListener("click", undoRefineLetter);

  $("btn_copyEmail").addEventListener("click", () => copyText($("out_email").value.trim(), "E-Mail kopiert!"));
  $("btn_copySubject").addEventListener("click", () => copyText($("out_subject").value.trim(), "Betreff kopiert!"));
  $("btn_copyLetter").addEventListener("click", () => copyText($("out_letter").value.trim(), "Anschreiben kopiert!"));
  $("btn_downloadTxt").addEventListener("click", downloadTxtFile);
  $("btn_printLetter").addEventListener("click", printLetter);
  $("btn_saveHistory").addEventListener("click", () => {
    const letter = $("out_letter").value.trim();
    if (!letter) return showToast("Kein Anschreiben vorhanden.", "error");
    saveHistoryEntry({
      company: $("gen_company").value.trim() || "Ohne Firmennamen",
      position: $("gen_position").value.trim(),
      email: $("out_email").value.trim(),
      emailType: currentEmailType,
      emailHint: $("out_emailHint").textContent,
      sources: currentSources,
      subject: $("out_subject").value.trim(),
      letter,
      insights: currentInsights
    });
    showToast("Im Verlauf gespeichert!", "success");
  });

  $("btn_mailto").addEventListener("click", (e) => {
    if (!$("out_email").value.trim() && !$("out_letter").value.trim()) {
      e.preventDefault();
      showToast("Erstelle zuerst ein Anschreiben oder gib eine E-Mail ein.", "error");
      return;
    }
    if ($("btn_mailto").dataset.tooLong === "true") {
      showToast("Hinweis: Der Text ist sehr lang – falls dein Mail-Programm ihn abschneidet, nutze „Text kopieren“.", "info", 5000);
    }
  });

  ["out_email", "out_subject", "out_letter"].forEach((id) => {
    $(id).addEventListener("input", () => {
      updateLetterStats();
      updateMailtoLink();
    });
  });

  // Lebenslauf-Builder
  $("cv_layout").addEventListener("change", (e) => { state.resume.layout = e.target.value === "classic" ? "classic" : "modern"; onCvChanged(); });
  $("cv_accentColor").addEventListener("input", (e) => { state.resume.accentColor = sanitizeHexColor(e.target.value); onCvChanged(); });
  $("cv_headline").addEventListener("input", (e) => { state.resume.headline = e.target.value; onCvChanged(); });
  $("cv_summary").addEventListener("input", (e) => { state.resume.summary = e.target.value; onCvChanged(); });
  $("cv_extras").addEventListener("input", (e) => { state.resume.extras = e.target.value; onCvChanged(); });
  $("cv_photoInput").addEventListener("change", handlePhotoUpload);
  $("btn_removePhoto").addEventListener("click", () => {
    state.resume.photoDataUrl = "";
    $("cv_photoInput").value = "";
    onCvChanged();
  });

  $("btn_addEdu").addEventListener("click", () => {
    state.resume.education.push({ id: generateId(), period: "", title: "", institution: "", details: "" });
    onCvChanged();
    renderAllCvEditors();
  });
  $("btn_addExp").addEventListener("click", () => {
    state.resume.experience.push({ id: generateId(), period: "", title: "", institution: "", details: "" });
    onCvChanged();
    renderAllCvEditors();
  });
  $("btn_addSkill").addEventListener("click", () => {
    state.resume.skillsList.push({ id: generateId(), name: "", level: "" });
    onCvChanged();
    renderAllCvEditors();
  });
  $("btn_addLang").addEventListener("click", () => {
    state.resume.languagesList.push({ id: generateId(), name: "", level: "" });
    onCvChanged();
    renderAllCvEditors();
  });

  $("btn_aiSummary").addEventListener("click", generateCvSummaryWithAI);
  $("btn_aiOptimizeCv").addEventListener("click", optimizeCvWithAI);
  $("btn_downloadCvHtml").addEventListener("click", downloadCvHtml);
  $("btn_printCv").addEventListener("click", () => {
    document.body.classList.remove("print-mode-cv", "print-mode-letter");
    document.body.classList.add("print-mode-cv");
    window.print();
  });

  // Verlauf
  $("hist_search").addEventListener("input", renderHistory);
  $("hist_filter").addEventListener("change", renderHistory);
  $("btn_exportCsv").addEventListener("click", exportHistoryCsv);
  $("btn_clearHistory").addEventListener("click", handleClearHistory);

  // Profil & KI
  $("btn_saveProfile").addEventListener("click", saveProfileTab);
  $("btn_saveSettings").addEventListener("click", saveSettingsTab);
  $("btn_testApi").addEventListener("click", testApiConnection);
  $("btn_exportBackup").addEventListener("click", exportBackupJson);
  $("set_importBackup").addEventListener("change", importBackupJson);
  $("btn_resetAll").addEventListener("click", handleResetAll);

  // Start-Entscheidung
  if (state.onboarded) {
    enterMainApp();
  } else {
    openEmptyOnboarding();
  }
});
// Konfigurierbare Autofill-Vorlagen (einfach um eigene Profile ergänzbar)
const APPLICATION_PROFILES = {
  praktikum: {
    targetRole: "Schülerpraktikum im Büro",
    targetCompany: "Muster GmbH",
    keyStrengths: "zuverlässig, organisiert, lernbereit",
    writingStyle: "modern"
  },
  ausbildung: {
    targetRole: "Ausbildung zum Fachinformatiker",
    targetCompany: "TechSolutions AG",
    keyStrengths: "analytisch, technikbegeistert, teamfähig",
    writingStyle: "klassisch"
  },
  minijob: {
    targetRole: "Nebenjob im Einzelhandel",
    targetCompany: "Stadtladen GmbH",
    keyStrengths: "freundlich, flexibel, pünktlich",
    writingStyle: "modern"
  }
};

// Formatiert eine Liste von Stärken sprachlich sauber (z. B. "A, B und C")
function formatStrengthsForText(rawText) {
  const parts = rawText
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (parts.length === 0) return "Zuverlässigkeit und Lernbereitschaft";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} und ${parts[parts.length - 1]}`;
}

// Erstellt lokal (ohne API-Key und ohne Netzwerkaufruf) ein Anschreiben
function createTemplateLetter({ applicantName, targetRole, targetCompany, keyStrengths, writingStyle }) {
  const name = applicantName || "[Dein Name]";
  const role = targetRole || "[Gewünschte Stelle]";
  const company = targetCompany || "[Unternehmen]";
  const strengths = formatStrengthsForText(keyStrengths);

  const openings = {
    modern: `mit großem Interesse bin ich auf die Position als ${role} bei ${company} aufmerksam geworden. Gerne möchte ich mit meinem Engagement und meiner Motivation bei Ihnen einsteigen.`,
    klassisch: `hiermit bewerbe ich mich um die ausgeschriebene Stelle als ${role} bei ${company}.`,
    kreativ: `warum ich gut zu ${company} passe? Die Aufgabe als ${role} spricht mich direkt an und ich habe große Lust, neue Ideen praktisch umzusetzen.`
  };

  const closings = {
    modern: "Ich freue mich darauf, Sie und Ihr Team in einem persönlichen Gespräch kennenzulernen.",
    klassisch: "Über eine Einladung zu einem persönlichen Vorstellungsgespräch freue ich mich sehr.",
    kreativ: "Lassen Sie uns gerne unverbindlich ins Gespräch kommen – ich freue mich auf Ihre Rückmeldung!"
  };

  return [
    `Betreff: Bewerbung als ${role}`,
    "",
    "Sehr geehrte Damen und Herren,",
    "",
    openings[writingStyle] || openings.modern,
    "",
    `Zu meinen besonderen Stärken zählen ${strengths}. Ich arbeite mich zügig in neue Aufgaben ein und lege Wert auf eine verlässliche Zusammenarbeit.`,
    "",
    closings[writingStyle] || closings.modern,
    "",
    "Mit freundlichen Grüßen",
    name
  ].join("\n");
}

// Platzhalter für lokale Browser-KI (z. B. WebLLM / Transformers.js im Browser)
async function createLocalBrowserAiLetter(payload, setStatus) {
  const hasWebGpu = typeof navigator !== "undefined" && "gpu" in navigator;
  if (!hasWebGpu) {
    setStatus("Dein Browser unterstützt kein WebGPU für lokale Browser-KI. Nutze den lokalen Vorlagen-Generator oder Modus 3.");
    return createTemplateLetter(payload);
  }

  setStatus("Lokale Browser-KI ist als Modul vorbereitet – aktuell wird der sofortige Vorlagen-Text ausgegeben.");
  // Hier kannst du später dein WebGPU/WebLLM-Modell anbinden, ohne einen Cloud-API-Key zu benötigen.
  return createTemplateLetter(payload);
}

// Ruft die Gemini API auf, wenn der Nutzer einen eigenen API-Key hinterlegt hat
async function createGeminiLetterWithKey(payload, apiKey, setStatus) {
  if (!apiKey) {
    setStatus("Kein API-Key eingegeben – stattdessen wurde der lokale Vorlagen-Generator verwendet.");
    return createTemplateLetter(payload);
  }

  setStatus("Sende Anfrage an die Gemini API...");

  const prompt = [
    "Schreibe ein präzises, professionelles Bewerbungsanschreiben auf Deutsch.",
    `Absender: ${payload.applicantName || "[Dein Name]"}`,
    `Stelle: ${payload.targetRole}`,
    `Unternehmen: ${payload.targetCompany}`,
    `Stärken: ${payload.keyStrengths}`,
    `Tonfall: ${payload.writingStyle}`
  ].join("\n");

  // Hinweis: Modellnamen und Endpunkte bei Bedarf an deine aktuelle API-Version anpassen.
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });

  if (!response.ok) {
    throw new Error(`API-Antwort mit Status ${response.status}`);
  }

  const result = await response.json();
  const text = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Keine Textantwort von der API erhalten.");
  }

  setStatus("Anschreiben erfolgreich mit Gemini erstellt.");
  return text.trim();
}

// Initialisiert UI-Events, Autofill und Formularverarbeitung
function setupApplicationAssistant() {
  const modeSelect = document.getElementById("generatorMode");
  const apiKeyWrapper = document.getElementById("apiKeyWrapper");
  const apiKeyInput = document.getElementById("geminiApiKey");
  const form = document.getElementById("applicationHelperForm");
  const output = document.getElementById("generatedOutput");
  const statusEl = document.getElementById("statusMessage");

  if (!modeSelect || !form || !output) return;

  const setStatus = (msg) => {
    if (statusEl) statusEl.textContent = msg;
  };

  // Blendet das API-Key-Feld nur im Modus "api-key" ein
  const syncModeUi = () => {
    const isApiKeyMode = modeSelect.value === "api-key";
    if (apiKeyWrapper) apiKeyWrapper.hidden = !isApiKeyMode;
    setStatus(
      modeSelect.value === "template"
        ? "Modus 1 aktiv: Läuft komplett ohne API-Key im Browser."
        : modeSelect.value === "local-ai"
          ? "Modus 2 aktiv: Prüft WebGPU für lokale Browser-KI ohne API-Key."
          : "Modus 3 aktiv: Nutzt deinen eingegebenen Gemini API-Key."
    );
  };

  modeSelect.addEventListener("change", syncModeUi);
  syncModeUi();

  // Autofill-Buttons verdrahten
  document.querySelectorAll("[data-autofill]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.getAttribute("data-autofill");
      const profile = APPLICATION_PROFILES[key];
      if (!profile) return;

      document.getElementById("targetRole").value = profile.targetRole;
      document.getElementById("targetCompany").value = profile.targetCompany;
      document.getElementById("keyStrengths").value = profile.keyStrengths;
      document.getElementById("writingStyle").value = profile.writingStyle;
      setStatus(`Autofill „${key}“ wurde eingefügt.`);
    });
  });

  // Formular absenden
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const payload = {
      applicantName: document.getElementById("applicantName")?.value.trim() || "",
      targetRole: document.getElementById("targetRole")?.value.trim() || "",
      targetCompany: document.getElementById("targetCompany")?.value.trim() || "",
      keyStrengths: document.getElementById("keyStrengths")?.value.trim() || "",
      writingStyle: document.getElementById("writingStyle")?.value || "modern"
    };

    try {
      if (modeSelect.value === "template") {
        output.value = createTemplateLetter(payload);
        setStatus("Anschreiben lokal ohne API-Key erstellt.");
      } else if (modeSelect.value === "local-ai") {
        output.value = await createLocalBrowserAiLetter(payload, setStatus);
      } else if (modeSelect.value === "api-key") {
        const key = apiKeyInput?.value.trim() || "";
        output.value = await createGeminiLetterWithKey(payload, key, setStatus);
      }
    } catch (error) {
      setStatus(`Fehler: ${error.message}. Fallback auf lokalen Vorlagen-Generator.`);
      output.value = createTemplateLetter(payload);
    }
  });
}

document.addEventListener("DOMContentLoaded", setupApplicationAssistant);
