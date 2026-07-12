export const COMPONENT_LABELS = {
  hearing: 'Hörverstehen',
  writing: 'Schreiben',
  mediation: 'Sprachmittlung',
  custom: 'Freier Bereich'
};

export const OPERATORS = [
  '', 'analyze', 'assess', 'comment (on)', 'compare', 'describe', 'discuss',
  'evaluate', 'examine', 'explain', 'outline', 'point out', 'summarize', 'write (+ text type)'
];

export const TASK_KINDS = [
  { id: 'comprehension', label: 'Textverständnis / Reorganisation' },
  { id: 'analysis', label: 'Analyse / Deutung' },
  { id: 'comment', label: 'Persönliche Stellungnahme' },
  { id: 'creative', label: 'Gestaltendes Schreiben' },
  { id: 'custom', label: 'Freie Aufgabenart' }
];

export const HEARING_THRESHOLDS = [
  [15, 95], [14, 90], [13, 85], [12, 80], [11, 75], [10, 70], [9, 65], [8, 60],
  [7, 55], [6, 50], [5, 45], [4, 40], [3, 33], [2, 27], [1, 20], [0, 0]
];

export const TEMPLATE_DEFINITIONS = {
  type1: {
    id: 'type1',
    name: 'Typ 1 – vollständig',
    description: 'Hörverstehen 20 %, Schreiben 55 %, Sprachmittlung 25 %',
    components: [
      { type: 'hearing', label: 'Hörverstehen', weight: 20 },
      { type: 'writing', label: 'Schreiben', weight: 55 },
      { type: 'mediation', label: 'Sprachmittlung', weight: 25 }
    ]
  },
  type2: {
    id: 'type2',
    name: 'Typ 2 – ohne Hörverstehen',
    description: 'Schreiben 65 %, Sprachmittlung 35 %',
    components: [
      { type: 'writing', label: 'Schreiben', weight: 65 },
      { type: 'mediation', label: 'Sprachmittlung', weight: 35 }
    ]
  },
  type3: {
    id: 'type3',
    name: 'Typ 3 – ohne Sprachmittlung',
    description: 'Hörverstehen 30 %, Schreiben 70 %',
    components: [
      { type: 'hearing', label: 'Hörverstehen', weight: 30 },
      { type: 'writing', label: 'Schreiben', weight: 70 }
    ]
  },
  type4: {
    id: 'type4',
    name: 'Typ 4 – nur Schreiben',
    description: 'Schreiben 100 %',
    components: [
      { type: 'writing', label: 'Schreiben', weight: 100 }
    ]
  },
  free: {
    id: 'free',
    name: 'Freie Klausur',
    description: 'Kompetenzbereiche und Gewichtungen frei konfigurieren',
    components: [
      { type: 'writing', label: 'Schreiben', weight: 100 }
    ]
  }
};

const contentCriterionLabels = {
  comprehension: [
    'Allgemeine Aufgabenerfüllung gemäß Operator',
    'Fokussierung auf relevante Aspekte / Abstraktion',
    'Inhaltlicher Aufbau: Struktur, Stringenz, Kohärenz'
  ],
  analysis: [
    'Allgemeine Aufgabenerfüllung gemäß Operator',
    'Deutung, Gestaltungsmittel und funktionale Textbelege',
    'Inhaltlicher Aufbau: Struktur, Stringenz, Kohärenz'
  ],
  comment: [
    'Allgemeine Aufgabenerfüllung gemäß Operator',
    'Argumentation, eigene Position und Material-/Themenbezug',
    'Inhaltlicher Aufbau: Struktur, Stringenz, Kohärenz'
  ],
  creative: [
    'Allgemeine Aufgabenerfüllung gemäß Operator',
    'Ideen, Textsortenausgestaltung und Situations-/Adressatenbezug',
    'Inhaltlicher Aufbau: Struktur, Stringenz, Kohärenz'
  ],
  custom: [
    'Allgemeine Aufgabenerfüllung gemäß Operator',
    'Umgang mit Text, Thema oder Material',
    'Inhaltlicher Aufbau: Struktur, Stringenz, Kohärenz'
  ]
};

export function getContentCriteria(kind = 'custom') {
  return contentCriterionLabels[kind] || contentCriterionLabels.custom;
}

export function newId(prefix = 'id') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function makeDefaultTask(index = 0) {
  const kinds = ['comprehension', 'analysis', 'comment'];
  const kind = kinds[index] || 'custom';
  return {
    id: newId('task'),
    title: `Teilaufgabe ${index + 1}`,
    operator: index === 0 ? 'outline' : index === 1 ? 'analyze' : 'comment (on)',
    kind,
    weight: index === 0 ? 20 : 40,
    maxUnits: index === 0 ? 20 : 40,
    expectation: '',
    criteria: getContentCriteria(kind)
  };
}

export function createExamFromTemplate(templateId = 'type1', metadata = {}) {
  const template = TEMPLATE_DEFINITIONS[templateId] || TEMPLATE_DEFINITIONS.type1;
  const now = new Date();
  return {
    id: newId('exam'),
    schemaVersion: 1,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    templateId: template.id,
    title: metadata.title || `Klausur ${now.getFullYear()}`,
    subject: metadata.subject || 'Englisch',
    course: metadata.course || '',
    level: metadata.level || 'erhöhtes Anforderungsniveau',
    date: metadata.date || now.toISOString().slice(0, 10),
    year: metadata.year || String(now.getFullYear()),
    teacher: metadata.teacher || '',
    notes: '',
    components: template.components.map(c => ({
      id: newId('component'),
      type: c.type,
      label: c.label,
      weight: c.weight,
      maxUnits: c.type === 'hearing' ? 40 : 100,
      directMode: c.type === 'custom' ? 'points' : undefined
    })),
    writing: {
      contentWeight: 40,
      languageWeight: 60,
      totalUnits: 100,
      tasks: [makeDefaultTask(0), makeDefaultTask(1), makeDefaultTask(2)],
      language: {
        bandWeight: 50,
        correctnessWeight: 50,
        categoryWeights: { lexicon: 1, grammar: 1, textDesign: 1 }
      }
    },
    mediation: {
      contentWeight: 40,
      languageWeight: 60,
      contentCriteria: [
        'Allgemeine Aufgabenerfüllung gemäß Operator',
        'Auswahl, Fokussierung, Abstraktion und Situations-/Adressatenbezug',
        'Inhaltlicher Aufbau: Struktur, Stringenz, Kohärenz'
      ],
      language: {
        bandWeight: 50,
        correctnessWeight: 50,
        categoryWeights: { lexicon: 1, grammar: 1, textDesign: 1 }
      },
      expectation: ''
    },
    hearing: {
      thresholds: HEARING_THRESHOLDS.map(x => [...x])
    },
    students: []
  };
}

export const LANGUAGE_CRITERIA = [
  { key: 'lexicalRange', group: 'Lexik', label: 'Bandbreite' },
  { key: 'lexicalAccuracy', group: 'Lexik', label: 'Korrektheit' },
  { key: 'grammarRange', group: 'Grammatik', label: 'Bandbreite' },
  { key: 'grammarAccuracy', group: 'Grammatik', label: 'Korrektheit' },
  { key: 'textStructure', group: 'Textgestaltung', label: 'Textaufbau' },
  { key: 'appropriateness', group: 'Textgestaltung', label: 'Angemessenheit' }
];

export const BAND_DESCRIPTORS = {
  content: [
    { min: 13, max: 15, label: 'sehr gut', text: 'umfassend, korrekt, durchgängig fokussiert und klar strukturiert' },
    { min: 10, max: 12, label: 'gut', text: 'weitgehend korrekt, fokussiert, schlüssig und kohärent' },
    { min: 7, max: 9, label: 'befriedigend', text: 'im Wesentlichen korrekt, nachvollziehbar und strukturiert' },
    { min: 4, max: 6, label: 'ausreichend', text: 'ansatzweise korrekt und strukturiert; teilweise redundant oder unklar' },
    { min: 1, max: 3, label: 'mangelhaft', text: 'kaum angemessen, wenig nachvollziehbar und kaum strukturiert' },
    { min: 0, max: 0, label: 'ungenügend', text: 'Aufgabenbezug fehlt; unstrukturiert oder nicht nachvollziehbar' }
  ],
  language: [
    { min: 13, max: 15, label: 'sehr gut', text: 'präzise und variable Sprache; funktional, korrekt und adressatengerecht' },
    { min: 10, max: 12, label: 'gut', text: 'weitgehend variabel, korrekt, zielgerichtet und angemessen' },
    { min: 7, max: 9, label: 'befriedigend', text: 'im Wesentlichen variabel und korrekt; Verständlichkeit nur geringfügig eingeschränkt' },
    { min: 4, max: 6, label: 'ausreichend', text: 'eingeschränkte, noch angemessene Sprache; Verständlichkeit stellenweise beeinträchtigt' },
    { min: 1, max: 3, label: 'mangelhaft', text: 'deutlich eingeschränkt und häufig unkorrekt; Verständlichkeit stark beeinträchtigt' },
    { min: 0, max: 0, label: 'ungenügend', text: 'keine angemessene Sprachverwendung; Verständlichkeit nicht mehr gegeben' }
  ]
};

export function descriptorFor(score, type = 'content') {
  if (score === null || score === undefined || score === '') return 'Noch nicht bewertet';
  const n = Number(score);
  const band = (BAND_DESCRIPTORS[type] || BAND_DESCRIPTORS.content).find(b => n >= b.min && n <= b.max);
  return band ? `${band.label}: ${band.text}` : '';
}
