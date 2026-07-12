import { clearState, loadState, saveState } from './db.js';
import {
  COMPONENT_LABELS, LANGUAGE_CRITERIA, OPERATORS, TASK_KINDS, TEMPLATE_DEFINITIONS,
  createExamFromTemplate, descriptorFor, getContentCriteria, makeDefaultTask, newId
} from './templates.js';
import {
  assessmentWarnings, componentResult, emptyLanguageAssessment, examStats, formatNumber,
  studentResult
} from './grading.js';
import {
  exportExamCsv, exportExamXlsx, exportJson, printCourseReport, printStudentReport
} from './exporters.js';

const DEFAULT_STATE = {
  schemaVersion: 1,
  settings: { teacher: '', subject: 'Englisch' },
  exams: []
};

let state = globalThis.structuredClone ? structuredClone(DEFAULT_STATE) : JSON.parse(JSON.stringify(DEFAULT_STATE));
let route = { view: 'dashboard', examId: null, tab: 'overview', studentId: null };
let modal = null;
let saveTimer = null;
let saveStatus = 'bereit';

const app = document.querySelector('#app');
const toastRegion = document.querySelector('#toast-region');

function esc(value = '') {
  return String(value).replace(/[&<>'"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
}

function clone(value) {
  return globalThis.structuredClone ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

function currentExam() {
  return state.exams.find(exam => exam.id === route.examId) || null;
}

function currentStudent(exam = currentExam()) {
  if (!exam) return null;
  return exam.students.find(student => student.id === route.studentId) || exam.students[0] || null;
}

function queueSave(renderAfter = false) {
  saveStatus = 'speichert …';
  updateSaveIndicator();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await saveState(state);
      saveStatus = 'lokal gespeichert';
    } catch (error) {
      console.error(error);
      saveStatus = 'Speicherfehler';
      toast('Die Daten konnten nicht gespeichert werden.', true);
    }
    updateSaveIndicator();
    if (renderAfter) render();
  }, 220);
}

function updateSaveIndicator() {
  const el = document.querySelector('[data-save-status]');
  if (el) el.textContent = saveStatus;
}

function toast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = message;
  toastRegion.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function formatDate(value) {
  if (!value) return 'ohne Datum';
  const d = new Date(`${value}T12:00:00`);
  return Number.isNaN(d.getTime()) ? value : new Intl.DateTimeFormat('de-DE').format(d);
}

function totalWeight(items = []) {
  return items.reduce((sum, item) => sum + (Number(item.weight) || 0), 0);
}

function normalizeWeights(items) {
  const sum = totalWeight(items);
  if (!sum) return;
  const normalized = items.map(item => Number(((Number(item.weight) || 0) / sum * 100).toFixed(2)));
  if (normalized.length) normalized[normalized.length - 1] = Number((normalized[normalized.length - 1] + (100 - normalized.reduce((a, b) => a + b, 0))).toFixed(2));
  items.forEach((item, index) => { item.weight = normalized[index]; });
}

function distributeUnits(tasks, totalUnits) {
  const total = Math.max(0, Math.round(Number(totalUnits) || 0));
  const sum = totalWeight(tasks);
  if (!sum || !tasks.length) return;
  const raw = tasks.map(task => total * (Number(task.weight) || 0) / sum);
  const floors = raw.map(Math.floor);
  let remainder = total - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((value, i) => ({ i, fraction: value - floors[i] })).sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; i < remainder; i++) floors[order[i % order.length].i]++;
  tasks.forEach((task, i) => { task.maxUnits = floors[i]; });
}

function ensureAssessment(exam, student, component) {
  student.assessments ||= {};
  let assessment = student.assessments[component.id];
  if (!assessment) {
    if (component.type === 'writing') assessment = { tasks: {}, language: emptyLanguageAssessment(), comments: '' };
    else if (component.type === 'mediation') assessment = { content: ['', '', ''], language: emptyLanguageAssessment(), comments: '' };
    else if (component.type === 'hearing') assessment = { earned: '', max: component.maxUnits || '' };
    else assessment = { points: '', earned: '', max: component.maxUnits || '' };
    student.assessments[component.id] = assessment;
  }
  if (component.type === 'writing') {
    assessment.tasks ||= {};
    for (const task of exam.writing.tasks) {
      assessment.tasks[task.id] ||= { criteria: ['', '', ''] };
      while (assessment.tasks[task.id].criteria.length < 3) assessment.tasks[task.id].criteria.push('');
    }
    assessment.language ||= emptyLanguageAssessment();
  }
  if (component.type === 'mediation') {
    assessment.content ||= ['', '', ''];
    assessment.language ||= emptyLanguageAssessment();
  }
  return assessment;
}

function ensureExamShape(exam) {
  exam.components ||= [];
  exam.students ||= [];
  exam.writing ||= createExamFromTemplate('type4').writing;
  exam.mediation ||= createExamFromTemplate('type1').mediation;
  exam.hearing ||= createExamFromTemplate('type1').hearing;
  exam.writing.tasks ||= [makeDefaultTask(0), makeDefaultTask(1), makeDefaultTask(2)];
  exam.writing.language ||= { bandWeight: 50, correctnessWeight: 50, categoryWeights: { lexicon: 1, grammar: 1, textDesign: 1 } };
  exam.students.forEach(student => {
    student.assessments ||= {};
    exam.components.forEach(component => ensureAssessment(exam, student, component));
  });
  return exam;
}

function navButton(view, icon, label) {
  return `<button class="nav-button ${route.view === view ? 'active' : ''}" data-action="nav" data-view="${view}"><span class="nav-icon">${icon}</span><span>${label}</span></button>`;
}

function renderShell(content) {
  const exam = currentExam();
  const subtitle = route.view === 'exam' && exam ? `${exam.subject} · ${exam.course || 'ohne Kursangabe'}` : 'Bewertung bleibt lokal im Browser';
  const title = route.view === 'exam' && exam ? exam.title : route.view === 'info' ? 'Einstellungen & Hinweise' : 'Klausurübersicht';
  app.innerHTML = `
    <aside class="sidebar">
      <div class="brand"><img src="assets/icon.svg" alt=""><div><strong>KlausurWerk</strong><small>Planen · Bewerten · Auswerten</small></div></div>
      <nav class="nav-list" aria-label="Hauptnavigation">
        ${navButton('dashboard', '⌂', 'Übersicht')}
        ${navButton('exams', '▤', 'Klausuren')}
        ${navButton('info', 'ⓘ', 'Hinweise')}
      </nav>
      <div class="sidebar-footer"><div class="local-badge">● Nur lokal</div><br>Keine Anmeldung, kein Server, keine Übertragung von Schülerdaten.</div>
    </aside>
    <main class="main">
      <header class="topbar">
        <div class="topbar-title"><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>
        <div class="topbar-actions"><span class="badge gray" data-save-status>${esc(saveStatus)}</span>${route.view === 'exam' && exam ? '<button class="btn btn-secondary btn-small" data-action="back-to-exams">← Klausuren</button>' : ''}</div>
      </header>
      <div class="content">${content}</div>
    </main>
    ${renderModal()}`;
}

function render() {
  if (route.view === 'exam' && !currentExam()) route = { view: 'dashboard', examId: null, tab: 'overview', studentId: null };
  let content;
  if (route.view === 'dashboard') content = renderDashboard();
  else if (route.view === 'exams') content = renderExams();
  else if (route.view === 'info') content = renderInfo();
  else content = renderExam(currentExam());
  renderShell(content);
}

function renderDashboard() {
  const allStudents = state.exams.reduce((s, exam) => s + (exam.students?.length || 0), 0);
  const completed = state.exams.reduce((s, exam) => s + examStats(exam).completed, 0);
  const recent = [...state.exams].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 3);
  return `
    <div class="page-heading"><div><h2>Willkommen bei KlausurWerk</h2><p>Lege Klausuren aus vier Vorlagen oder frei an, bewerte kriterial und exportiere Einzelgutachten sowie Kursübersichten.</p></div><button class="btn btn-primary" data-action="open-create">＋ Neue Klausur</button></div>
    <section class="grid grid-3">
      <div class="card kpi"><div class="kpi-label">Klausuren</div><div class="kpi-value">${state.exams.length}</div><div class="kpi-sub">lokal auf diesem Gerät</div></div>
      <div class="card kpi"><div class="kpi-label">Prüflinge</div><div class="kpi-value">${allStudents}</div><div class="kpi-sub">in allen Klausuren</div></div>
      <div class="card kpi"><div class="kpi-label">Vollständige Bewertungen</div><div class="kpi-value">${completed}</div><div class="kpi-sub">mit Gesamtergebnis</div></div>
    </section>
    <section style="margin-top:24px"><div class="form-section-title"><h3>Zuletzt bearbeitet</h3>${state.exams.length ? '<button class="btn btn-secondary btn-small" data-action="nav" data-view="exams">Alle Klausuren</button>' : ''}</div>
      ${recent.length ? `<div class="exam-grid">${recent.map(renderExamCard).join('')}</div>` : `<div class="card empty-state"><div class="symbol">📝</div><h3>Noch keine Klausur angelegt</h3><p>Starte mit Typ 1 bis 4 oder einer freien Klausur. Gewichtungen und Bewertungsraster bleiben anschließend anpassbar.</p><button class="btn btn-primary" data-action="open-create">Erste Klausur anlegen</button></div>`}
    </section>`;
}

function renderExams() {
  return `
    <div class="page-heading"><div><h2>Klausuren</h2><p>Alle Klausuren werden ausschließlich im lokalen Browserspeicher verwaltet. Sichere wichtige Daten regelmäßig als JSON-Datei.</p></div><div class="actions"><button class="btn btn-secondary" data-action="import-backup">⇧ Sicherung importieren</button><button class="btn btn-primary" data-action="open-create">＋ Neue Klausur</button></div></div>
    ${state.exams.length ? `<div class="exam-grid">${state.exams.map(renderExamCard).join('')}</div>` : `<div class="card empty-state"><div class="symbol">▤</div><h3>Keine Klausuren vorhanden</h3><p>Lege eine Klausur an oder importiere eine vorhandene Sicherungsdatei.</p><button class="btn btn-primary" data-action="open-create">Klausur anlegen</button></div>`}
    <input id="backup-import" type="file" accept="application/json,.json" hidden>`;
}

function renderExamCard(exam) {
  const stats = examStats(exam);
  const weights = exam.components.map(c => `<span title="${esc(c.label)} ${formatNumber(c.weight,1)} %" style="width:${Math.max(0, Number(c.weight) || 0)}%"></span>`).join('');
  return `<article class="card exam-card"><button class="btn btn-icon btn-secondary" style="position:absolute;right:12px;top:12px" title="Menü" data-action="duplicate-exam" data-exam-id="${exam.id}">⧉</button><h3>${esc(exam.title)}</h3><p>${esc(exam.subject)} · ${esc(exam.course || 'ohne Kursangabe')}<br>${formatDate(exam.date)}</p><div class="exam-meta"><span class="badge orange">${esc(TEMPLATE_DEFINITIONS[exam.templateId]?.name || 'Frei')}</span><span class="badge green">${stats.completed}/${stats.totalStudents} fertig</span></div><div class="weight-strip">${weights}</div><small class="muted">${exam.components.map(c => `${esc(c.label)} ${formatNumber(c.weight,1)} %`).join(' · ')}</small><div class="exam-card-footer"><strong class="score">Ø ${formatNumber(stats.average)}</strong><div class="actions"><button class="btn btn-secondary btn-small" data-action="delete-exam" data-exam-id="${exam.id}">Löschen</button><button class="btn btn-primary btn-small" data-action="open-exam" data-exam-id="${exam.id}">Öffnen</button></div></div></article>`;
}

function renderInfo() {
  return `
    <div class="page-heading"><div><h2>Einstellungen & Hinweise</h2><p>KlausurWerk ist ein inoffizielles, serverloses Werkzeug. Es unterstützt die Bewertung, ersetzt aber keine landes- oder schulrechtlichen Vorgaben.</p></div></div>
    <div class="grid grid-2">
      <section class="card"><h3>Lokale Standards</h3><div class="form-grid" style="margin-top:15px"><div class="field"><label>Standardfach</label><select class="select" data-setting="subject"><option ${state.settings.subject === 'Englisch' ? 'selected' : ''}>Englisch</option><option ${state.settings.subject === 'Französisch' ? 'selected' : ''}>Französisch</option></select></div><div class="field"><label>Name der Lehrkraft</label><input class="input" data-setting="teacher" value="${esc(state.settings.teacher || '')}" placeholder="optional"></div></div><p>Diese Angaben werden nur als Vorgabe für neue Klausuren verwendet.</p></section>
      <section class="card"><h3>Datensicherung</h3><p>Browserdaten können durch das Löschen von Website-Daten verloren gehen. Eine Sicherung enthält alle Klausuren und Bewertungen.</p><div class="actions"><button class="btn btn-primary" data-action="export-backup">Gesamtsicherung herunterladen</button><button class="btn btn-secondary" data-action="import-backup">Sicherung importieren</button></div><input id="backup-import" type="file" accept="application/json,.json" hidden></section>
      <section class="card"><h3>Fachliche Grundlage</h3><p>Die Vorlagen orientieren sich an der analysierten Arbeitsmappe und den bereitgestellten Hinweisen zu Aufgabenstruktur, Operatoren sowie inhaltlicher und sprachlicher Bewertung.</p><ul><li>Standard Typ 1: 20 % Hörverstehen, 55 % Schreiben, 25 % Sprachmittlung</li><li>Schreiben und Sprachmittlung: standardmäßig 40 % Inhalt, 60 % Sprache</li><li>Schreibteilaufgaben: Standard 20/40/40, frei anpassbar</li><li>Hörverstehen: Umrechnung über prozentuale Schwellenwerte</li></ul></section>
      <section class="card"><h3>Datenschutz</h3><p>Es gibt keine Konten und keinen Server. Daten werden in IndexedDB des Browsers gespeichert. Bei gemeinsam genutzten Geräten sollten Prüfungsnummern statt Klarnamen verwendet und Sicherungsdateien geschützt aufbewahrt werden.</p><div class="notice warn">Der Quellcode kann öffentlich auf GitHub liegen. Lokale Klausur- und Schülerdaten werden dadurch nicht veröffentlicht.</div></section>
      <section class="card"><h3>Gefahrenzone</h3><p>Diese Aktion entfernt alle lokal gespeicherten Klausuren. Zuvor sollte eine Sicherung erstellt werden.</p><button class="btn btn-danger" data-action="clear-all">Alle lokalen Daten löschen</button></section>
    </div>`;
}

function renderExam(exam) {
  ensureExamShape(exam);
  const tabs = [
    ['overview', 'Übersicht'], ['students', 'Prüflinge'], ['assessment', 'Bewertung'], ['settings', 'Klausuraufbau']
  ];
  let body = route.tab === 'students' ? renderStudents(exam)
    : route.tab === 'assessment' ? renderAssessment(exam)
    : route.tab === 'settings' ? renderExamSettings(exam)
    : renderExamOverview(exam);
  return `<div class="page-heading"><div><h2>${esc(exam.title)}</h2><p>${esc(exam.subject)} · ${esc(exam.course || 'ohne Kursangabe')} · ${formatDate(exam.date)} · ${esc(exam.level)}</p></div><div class="actions"><button class="btn btn-secondary" data-action="export-exam-json">JSON</button><button class="btn btn-secondary" data-action="export-xlsx">Excel</button><button class="btn btn-secondary" data-action="print-course">PDF/Druck</button></div></div><nav class="tabs">${tabs.map(([id, label]) => `<button class="tab ${route.tab === id ? 'active' : ''}" data-action="exam-tab" data-tab="${id}">${label}</button>`).join('')}</nav>${body}`;
}

function renderExamOverview(exam) {
  const stats = examStats(exam);
  const maxCount = Math.max(1, ...stats.distribution.map(x => x.count));
  return `
    <section class="grid grid-4">
      <div class="card kpi"><div class="kpi-label">Prüflinge</div><div class="kpi-value">${stats.totalStudents}</div><div class="kpi-sub">angelegt</div></div>
      <div class="card kpi"><div class="kpi-label">Vollständig</div><div class="kpi-value">${stats.completed}</div><div class="kpi-sub">Gesamtergebnis berechnet</div></div>
      <div class="card kpi"><div class="kpi-label">Durchschnitt</div><div class="kpi-value">${formatNumber(stats.average)}</div><div class="kpi-sub">Notenpunkte, ungerundet</div></div>
      <div class="card kpi"><div class="kpi-label">Spannweite</div><div class="kpi-value">${stats.min === null ? '–' : `${formatNumber(stats.min,1)}–${formatNumber(stats.max,1)}`}</div><div class="kpi-sub">niedrigster bis höchster Wert</div></div>
    </section>
    <div class="grid grid-2" style="margin-top:20px">
      <section class="card"><div class="form-section-title"><h3>Ergebnisübersicht</h3><div class="actions"><button class="btn btn-secondary btn-small" data-action="export-csv">CSV</button><button class="btn btn-secondary btn-small" data-action="export-xlsx">Excel</button></div></div>${stats.rows.length ? `<div class="table-wrap"><table><thead><tr><th>Prüfling</th>${exam.components.map(c => `<th>${esc(c.label)}</th>`).join('')}<th>Gesamt</th><th>NP</th></tr></thead><tbody>${stats.rows.map(({ student, result }) => `<tr class="clickable" data-action="open-student" data-student-id="${student.id}"><td><strong>${esc(student.name)}</strong>${student.code ? `<br><small class="muted">${esc(student.code)}</small>` : ''}</td>${result.components.map(item => `<td>${formatNumber(item.result.score)}</td>`).join('')}<td class="score">${formatNumber(result.total)}</td><td><span class="badge ${result.complete ? 'green' : 'gray'}">${result.rounded ?? 'offen'}</span></td></tr>`).join('')}</tbody></table></div>` : `<div class="empty-state"><div class="symbol">👥</div><h3>Noch keine Prüflinge</h3><p>Lege zunächst Prüflinge an und beginne anschließend mit der Bewertung.</p><button class="btn btn-primary" data-action="exam-tab" data-tab="students">Prüflinge anlegen</button></div>`}</section>
      <section class="card"><h3>Verteilung der gerundeten Notenpunkte</h3><p class="muted">Nur vollständig bewertete Prüflinge werden berücksichtigt.</p><div class="distribution">${[...stats.distribution].reverse().map(item => `<div class="bar-row"><strong>${item.score}</strong><div class="bar-track"><div class="bar-fill" style="width:${item.count / maxCount * 100}%"></div></div><span>${item.count}</span></div>`).join('')}</div></section>
    </div>
    <section class="card" style="margin-top:20px"><div class="form-section-title"><h3>Gewichtung</h3><button class="btn btn-secondary btn-small" data-action="exam-tab" data-tab="settings">Bearbeiten</button></div><div class="weight-strip">${exam.components.map(c => `<span style="width:${Math.max(0, Number(c.weight)||0)}%"></span>`).join('')}</div><div class="exam-meta">${exam.components.map(c => `<span class="badge">${esc(c.label)} ${formatNumber(c.weight,1)} %</span>`).join('')}</div></section>`;
}

function renderStudents(exam) {
  const stats = examStats(exam);
  return `<div class="grid grid-2">
    <section class="card"><h3>Prüfling hinzufügen</h3><form data-form="add-student" class="form-grid" style="margin-top:14px"><div class="field"><label>Name oder Prüfungsnummer</label><input class="input" name="name" required placeholder="z. B. Max Mustermann oder P-001"></div><div class="field"><label>Kürzel</label><input class="input" name="code" placeholder="optional"></div><div class="field full"><button class="btn btn-primary" type="submit">Prüfling hinzufügen</button></div></form></section>
    <section class="card"><h3>Mehrere Prüflinge hinzufügen</h3><form data-form="bulk-students" style="margin-top:14px"><div class="field full"><label>Eine Person pro Zeile</label><textarea class="textarea" name="names" placeholder="Anna Beispiel\nBen Muster\nP-003"></textarea></div><button class="btn btn-secondary" type="submit" style="margin-top:10px">Liste übernehmen</button></form></section>
  </div>
  <section class="card" style="margin-top:20px"><div class="form-section-title"><h3>Prüflingsliste</h3><span class="badge green">${exam.students.length} Personen</span></div>${exam.students.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Kürzel</th><th>Status</th><th>Gesamt</th><th></th></tr></thead><tbody>${stats.rows.map(({student,result}) => `<tr><td><strong>${esc(student.name)}</strong></td><td>${esc(student.code || '–')}</td><td><span class="badge ${result.complete ? 'green' : 'gray'}">${result.complete ? 'vollständig' : 'offen'}</span></td><td class="score">${formatNumber(result.total)}</td><td><div class="actions"><button class="btn btn-primary btn-small" data-action="open-student" data-student-id="${student.id}">Bewerten</button><button class="btn btn-danger btn-small" data-action="delete-student" data-student-id="${student.id}">Löschen</button></div></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Noch keine Prüflinge angelegt.</p>'}</section>`;
}

function scoreOptions(value) {
  return `<option value="">–</option>${Array.from({ length: 16 }, (_, i) => `<option value="${i}" ${String(value) === String(i) ? 'selected' : ''}>${i}</option>`).join('')}`;
}

function criterionSelect(componentId, path, value, type = 'content') {
  return `<select class="select" data-assessment-component="${componentId}" data-assessment-path="${esc(path)}">${scoreOptions(value)}</select><div class="rubric-hint">${esc(descriptorFor(value, type))}</div>`;
}

function renderAssessment(exam) {
  if (!exam.students.length) return `<div class="card empty-state"><div class="symbol">👥</div><h3>Zuerst Prüflinge anlegen</h3><p>Die Bewertungsansicht benötigt mindestens einen Prüfling.</p><button class="btn btn-primary" data-action="exam-tab" data-tab="students">Prüflinge verwalten</button></div>`;
  const student = currentStudent(exam);
  route.studentId = student.id;
  const result = studentResult(exam, student);
  const warnings = assessmentWarnings(exam, student);
  const degree = result.total === null ? 0 : result.total / 15 * 360;
  return `<div class="student-toolbar"><div class="field student-picker"><label>Prüfling auswählen</label><select class="select" data-action-change="select-student">${exam.students.map(s => `<option value="${s.id}" ${s.id === student.id ? 'selected' : ''}>${esc(s.name)}${s.code ? ` · ${esc(s.code)}` : ''}</option>`).join('')}</select></div><div class="actions"><button class="btn btn-secondary" data-action="previous-student">← Vorherige</button><button class="btn btn-secondary" data-action="next-student">Nächste →</button><button class="btn btn-primary" data-action="print-student">PDF/Druck</button></div></div>
  <div class="assessment-layout"><div>${exam.components.map(component => renderComponentAssessment(exam, student, component)).join('')}<section class="card"><h3>Gesamtbemerkung</h3><textarea class="textarea" data-student-field="notes" placeholder="Übergreifende Rückmeldung …">${esc(student.notes || '')}</textarea></section></div>
  <aside class="card assessment-summary"><h3>Ergebnis</h3><div class="score-ring" style="--degree:${degree}deg"><div><strong>${formatNumber(result.total)}</strong><small>${result.rounded === null ? 'offen' : `${result.rounded} NP`}</small></div></div>${result.components.map(item => `<div class="component-score-line"><span>${esc(item.component.label)} <small class="muted">${formatNumber(item.component.weight,1)} %</small></span><strong>${formatNumber(item.result.score)}</strong></div>`).join('')}${warnings.length ? `<div class="notice warn"><strong>Plausibilität</strong><ul>${warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : '<div class="notice success">Keine auffälligen Plausibilitätswarnungen.</div>'}<p class="muted" style="font-size:.77rem">Leere Bereiche werden nicht als 0 gewertet. Das Gesamtergebnis erscheint erst, wenn alle gewichteten Bereiche vollständig bewertet sind.</p></aside></div>`;
}

function renderComponentAssessment(exam, student, component) {
  const assessment = ensureAssessment(exam, student, component);
  const result = componentResult(exam, student, component);
  if (component.type === 'writing') return renderWritingAssessment(exam, component, assessment, result);
  if (component.type === 'mediation') return renderMediationAssessment(exam, component, assessment, result);
  if (component.type === 'hearing') return renderHearingAssessment(component, assessment, result);
  return renderCustomAssessment(component, assessment, result);
}

function renderWritingAssessment(exam, component, assessment, result) {
  const taskBlocks = exam.writing.tasks.map(task => {
    const values = assessment.tasks[task.id].criteria;
    const taskResult = result.tasks.find(r => r.taskId === task.id);
    return `<div class="rubric-group"><div class="rubric-header"><div><h4>${esc(task.title)}</h4><p>${esc(task.operator || 'ohne Operator')} · ${formatNumber(task.weight,1)} % · ${task.maxUnits || 0} BE</p></div><span class="task-result">${formatNumber(taskResult?.score)} NP</span></div><div class="criteria-grid">${task.criteria.map((criterion, i) => `<div class="criterion"><label>${esc(criterion)}</label>${criterionSelect(component.id, `tasks.${task.id}.criteria.${i}`, values[i], 'content')}</div>`).join('')}</div>${task.expectation ? `<div class="notice info"><strong>Erwartungshorizont:</strong> ${esc(task.expectation)}</div>` : ''}</div>`;
  }).join('');
  return `<section class="card form-section"><div class="form-section-title"><h3>Schreiben <span class="badge orange">${formatNumber(result.score)} NP</span></h3><span class="muted">Inhalt ${formatNumber(exam.writing.contentWeight,1)} % · Sprache ${formatNumber(exam.writing.languageWeight,1)} %</span></div><h3 style="font-size:1rem;margin-top:18px">Inhaltliche Leistung <span class="badge">${formatNumber(result.content)} NP</span></h3>${taskBlocks}<h3 style="font-size:1rem;margin-top:18px">Sprachliche Leistung <span class="badge">${formatNumber(result.language.score)} NP</span></h3>${renderLanguageGrid(component.id, assessment.language)}<div class="field full" style="margin-top:13px"><label>Kommentar zum Schreiben</label><textarea class="textarea" data-assessment-component="${component.id}" data-assessment-path="comments">${esc(assessment.comments || '')}</textarea></div></section>`;
}

function renderLanguageGrid(componentId, values) {
  return `<div class="criteria-grid two">${LANGUAGE_CRITERIA.map(item => `<div class="criterion"><label>${esc(item.group)} – ${esc(item.label)}</label>${criterionSelect(componentId, `language.${item.key}`, values[item.key], 'language')}</div>`).join('')}</div>`;
}

function renderMediationAssessment(exam, component, assessment, result) {
  return `<section class="card form-section"><div class="form-section-title"><h3>Sprachmittlung <span class="badge green">${formatNumber(result.score)} NP</span></h3><span class="muted">Inhalt ${formatNumber(exam.mediation.contentWeight,1)} % · Sprache ${formatNumber(exam.mediation.languageWeight,1)} %</span></div><h3 style="font-size:1rem;margin-top:18px">Inhaltliche Leistung <span class="badge">${formatNumber(result.content)} NP</span></h3><div class="criteria-grid">${exam.mediation.contentCriteria.map((criterion, i) => `<div class="criterion"><label>${esc(criterion)}</label>${criterionSelect(component.id, `content.${i}`, assessment.content[i], 'content')}</div>`).join('')}</div><h3 style="font-size:1rem;margin-top:18px">Sprachliche Leistung <span class="badge">${formatNumber(result.language.score)} NP</span></h3>${renderLanguageGrid(component.id, assessment.language)}${exam.mediation.expectation ? `<div class="notice info"><strong>Erwartungshorizont:</strong> ${esc(exam.mediation.expectation)}</div>` : ''}<div class="field full" style="margin-top:13px"><label>Kommentar zur Sprachmittlung</label><textarea class="textarea" data-assessment-component="${component.id}" data-assessment-path="comments">${esc(assessment.comments || '')}</textarea></div></section>`;
}

function renderHearingAssessment(component, assessment, result) {
  return `<section class="card form-section"><div class="form-section-title"><h3>Hörverstehen <span class="badge">${formatNumber(result.score)} NP</span></h3><span class="muted">${formatNumber(result.percent,1)} %</span></div><div class="form-grid"><div class="field"><label>Erreichte Bewertungseinheiten</label><input class="input" type="number" min="0" step="0.5" data-assessment-component="${component.id}" data-assessment-path="earned" value="${esc(assessment.earned ?? '')}"></div><div class="field"><label>Maximale Bewertungseinheiten</label><input class="input" type="number" min="1" step="0.5" data-assessment-component="${component.id}" data-assessment-path="max" value="${esc(assessment.max ?? component.maxUnits ?? '')}"></div></div><div class="notice info">Die Notenpunkte werden aus dem erreichten Prozentanteil anhand des hinterlegten Schwellenrasters berechnet.</div></section>`;
}

function renderCustomAssessment(component, assessment, result) {
  if (component.directMode === 'units') return `<section class="card form-section"><div class="form-section-title"><h3>${esc(component.label)} <span class="badge">${formatNumber(result.score)} NP</span></h3></div><div class="form-grid"><div class="field"><label>Erreichte Einheiten</label><input class="input" type="number" min="0" data-assessment-component="${component.id}" data-assessment-path="earned" value="${esc(assessment.earned ?? '')}"></div><div class="field"><label>Maximale Einheiten</label><input class="input" type="number" min="1" data-assessment-component="${component.id}" data-assessment-path="max" value="${esc(assessment.max ?? component.maxUnits ?? '')}"></div></div></section>`;
  return `<section class="card form-section"><div class="form-section-title"><h3>${esc(component.label)} <span class="badge">${formatNumber(result.score)} NP</span></h3></div><div class="field"><label>Direkte Bewertung in Notenpunkten</label><select class="select" data-assessment-component="${component.id}" data-assessment-path="points">${scoreOptions(assessment.points)}</select></div></section>`;
}

function renderExamSettings(exam) {
  const componentSum = totalWeight(exam.components);
  const taskSum = totalWeight(exam.writing.tasks);
  const hasWriting = exam.components.some(c => c.type === 'writing');
  const hasMediation = exam.components.some(c => c.type === 'mediation');
  return `<section class="card form-section"><div class="form-section-title"><h3>Stammdaten</h3><span class="badge gray">automatisch lokal gespeichert</span></div><div class="form-grid"><div class="field"><label>Titel</label><input class="input" data-exam-field="title" value="${esc(exam.title)}"></div><div class="field"><label>Fach</label><select class="select" data-exam-field="subject"><option ${exam.subject === 'Englisch' ? 'selected' : ''}>Englisch</option><option ${exam.subject === 'Französisch' ? 'selected' : ''}>Französisch</option></select></div><div class="field third"><label>Kurs / Klasse</label><input class="input" data-exam-field="course" value="${esc(exam.course || '')}"></div><div class="field third"><label>Datum</label><input class="input" type="date" data-exam-field="date" value="${esc(exam.date || '')}"></div><div class="field third"><label>Prüfungsjahr</label><input class="input" data-exam-field="year" value="${esc(exam.year || '')}"></div><div class="field"><label>Anforderungsniveau</label><select class="select" data-exam-field="level"><option ${exam.level.startsWith('grund') ? 'selected' : ''}>grundlegendes Anforderungsniveau</option><option ${exam.level.startsWith('erhöht') ? 'selected' : ''}>erhöhtes Anforderungsniveau</option></select></div><div class="field"><label>Lehrkraft</label><input class="input" data-exam-field="teacher" value="${esc(exam.teacher || '')}"></div><div class="field full"><label>Notizen zur Klausur</label><textarea class="textarea" data-exam-field="notes">${esc(exam.notes || '')}</textarea></div></div></section>
  <section class="card form-section"><div class="form-section-title"><h3>Kompetenzbereiche</h3><div class="actions"><span class="weight-total ${Math.abs(componentSum - 100) > .001 ? 'bad' : ''}">${formatNumber(componentSum,2)} %</span><button class="btn btn-secondary btn-small" data-action="proportional-components">Proportional 20/55/25</button><button class="btn btn-secondary btn-small" data-action="normalize-components">Auf 100 % normieren</button></div></div>${exam.components.map(component => `<div class="component-row"><div><label>Bezeichnung</label><input class="input" data-component-id="${component.id}" data-component-field="label" value="${esc(component.label)}"><small>${esc(COMPONENT_LABELS[component.type] || 'Freier Bereich')}</small></div><div><label>Gewicht (%)</label><input class="input" type="number" min="0" step="0.01" data-component-id="${component.id}" data-component-field="weight" value="${esc(component.weight)}"></div><div><label>Max. BE</label><input class="input" type="number" min="1" step="1" data-component-id="${component.id}" data-component-field="maxUnits" value="${esc(component.maxUnits || 100)}"></div><button class="btn btn-danger btn-small" data-action="remove-component" data-component-id="${component.id}">Entfernen</button></div>`).join('')}<div class="actions"><button class="btn btn-soft btn-small" data-action="add-component" data-component-type="hearing">＋ Hörverstehen</button><button class="btn btn-soft btn-small" data-action="add-component" data-component-type="writing">＋ Schreiben</button><button class="btn btn-soft btn-small" data-action="add-component" data-component-type="mediation">＋ Sprachmittlung</button><button class="btn btn-soft btn-small" data-action="add-component" data-component-type="custom">＋ Freier Bereich</button></div>${Math.abs(componentSum - 100) > .001 ? '<div class="notice error">Die Gewichtungen müssen zusammen 100 % ergeben.</div>' : ''}</section>
  ${hasWriting ? renderWritingSettings(exam, taskSum) : ''}
  ${hasMediation ? renderMediationSettings(exam) : ''}
  <section class="card form-section"><div class="form-section-title"><h3>Gefahrenzone</h3></div><p class="muted">Beim Löschen werden alle zugehörigen Bewertungen entfernt.</p><button class="btn btn-danger" data-action="delete-exam" data-exam-id="${exam.id}">Klausur löschen</button></section>`;
}

function renderWritingSettings(exam, taskSum) {
  return `<section class="card form-section"><div class="form-section-title"><h3>Schreiben: Teilaufgaben & Punkteverteilung</h3><div class="actions"><span class="weight-total ${Math.abs(taskSum - 100) > .001 ? 'bad' : ''}">${formatNumber(taskSum,2)} %</span><button class="btn btn-secondary btn-small" data-action="normalize-tasks">Auf 100 % normieren</button><button class="btn btn-secondary btn-small" data-action="distribute-units">BE verteilen</button></div></div><div class="form-grid" style="margin-bottom:14px"><div class="field third"><label>Gesamte Bewertungseinheiten Schreiben</label><input class="input" type="number" min="1" data-writing-field="totalUnits" value="${esc(exam.writing.totalUnits || 100)}"></div><div class="field third"><label>Inhalt (%)</label><input class="input" type="number" min="0" max="100" data-writing-field="contentWeight" value="${esc(exam.writing.contentWeight)}"></div><div class="field third"><label>Sprache (%)</label><input class="input" type="number" min="0" max="100" data-writing-field="languageWeight" value="${esc(exam.writing.languageWeight)}"></div></div>${exam.writing.tasks.map(task => `<div class="task-row"><div><label>Titel</label><input class="input" data-task-id="${task.id}" data-task-field="title" value="${esc(task.title)}"></div><div><label>Operator</label><select class="select" data-task-id="${task.id}" data-task-field="operator">${OPERATORS.map(op => `<option value="${esc(op)}" ${op === task.operator ? 'selected' : ''}>${esc(op || '–')}</option>`).join('')}</select></div><div><label>Aufgabenart</label><select class="select" data-task-id="${task.id}" data-task-field="kind">${TASK_KINDS.map(kind => `<option value="${kind.id}" ${kind.id === task.kind ? 'selected' : ''}>${esc(kind.label)}</option>`).join('')}</select></div><div><label>Gewicht %</label><input class="input" type="number" min="0" step="0.01" data-task-id="${task.id}" data-task-field="weight" value="${esc(task.weight)}"></div><div><label>Max. BE</label><input class="input" type="number" min="0" step="1" data-task-id="${task.id}" data-task-field="maxUnits" value="${esc(task.maxUnits || 0)}"></div><button class="btn btn-danger btn-small" data-action="remove-task" data-task-id="${task.id}">Entfernen</button><div style="grid-column:1/-1"><label>Erwartungshorizont / Hinweise</label><textarea class="textarea" data-task-id="${task.id}" data-task-field="expectation">${esc(task.expectation || '')}</textarea><small>${task.criteria.map(esc).join(' · ')}</small></div></div>`).join('')}<button class="btn btn-soft btn-small" data-action="add-task">＋ Teilaufgabe hinzufügen</button>${Math.abs(taskSum - 100) > .001 ? '<div class="notice error">Die Gewichte der Schreibteilaufgaben müssen zusammen 100 % ergeben.</div>' : ''}<hr><h3 style="font-size:1rem">Gewichtung Bandbreite / Korrektheit</h3><div class="form-grid"><div class="field"><label>Bandbreite (%)</label><input class="input" type="number" min="0" max="100" data-language-config="writing" data-language-field="bandWeight" value="${esc(exam.writing.language.bandWeight)}"></div><div class="field"><label>Korrektheit (%)</label><input class="input" type="number" min="0" max="100" data-language-config="writing" data-language-field="correctnessWeight" value="${esc(exam.writing.language.correctnessWeight)}"></div></div><div class="notice warn">Eine unzureichende Bandbreite sollte nicht durch hohe Korrektheit vollständig ausgeglichen werden. Die App weist bei starken Abweichungen darauf hin.</div></section>`;
}

function renderMediationSettings(exam) {
  return `<section class="card form-section"><div class="form-section-title"><h3>Sprachmittlung</h3></div><div class="form-grid"><div class="field third"><label>Inhalt (%)</label><input class="input" type="number" min="0" max="100" data-mediation-field="contentWeight" value="${esc(exam.mediation.contentWeight)}"></div><div class="field third"><label>Sprache (%)</label><input class="input" type="number" min="0" max="100" data-mediation-field="languageWeight" value="${esc(exam.mediation.languageWeight)}"></div><div class="field third"><label>Bandbreite (%)</label><input class="input" type="number" min="0" max="100" data-language-config="mediation" data-language-field="bandWeight" value="${esc(exam.mediation.language.bandWeight)}"></div><div class="field third"><label>Korrektheit (%)</label><input class="input" type="number" min="0" max="100" data-language-config="mediation" data-language-field="correctnessWeight" value="${esc(exam.mediation.language.correctnessWeight)}"></div><div class="field full"><label>Erwartungshorizont / Hinweise</label><textarea class="textarea" data-mediation-field="expectation">${esc(exam.mediation.expectation || '')}</textarea></div></div></section>`;
}

function renderModal() {
  if (!modal) return '';
  if (modal.type === 'create') {
    return `<div class="modal-backdrop" data-action="close-modal"><div class="modal" role="dialog" aria-modal="true" aria-label="Neue Klausur" data-modal-stop><div class="modal-header"><div><h2>Neue Klausur anlegen</h2><p>Wähle eine Vorlage. Alle Werte können später verändert werden.</p></div><button class="btn btn-icon btn-secondary" data-action="close-modal">×</button></div><form data-form="create-exam"><div class="modal-body"><div class="template-grid">${Object.values(TEMPLATE_DEFINITIONS).map(t => `<label class="template-card ${modal.templateId === t.id ? 'selected' : ''}"><input type="radio" name="template" value="${t.id}" ${modal.templateId === t.id ? 'checked' : ''} data-create-template><strong>${esc(t.name)}</strong><small>${esc(t.description)}</small></label>`).join('')}</div><hr><div class="form-grid"><div class="field"><label>Titel</label><input class="input" name="title" value="Klausur ${new Date().getFullYear()}" required></div><div class="field"><label>Fach</label><select class="select" name="subject"><option ${state.settings.subject === 'Englisch' ? 'selected' : ''}>Englisch</option><option ${state.settings.subject === 'Französisch' ? 'selected' : ''}>Französisch</option></select></div><div class="field"><label>Kurs / Klasse</label><input class="input" name="course" placeholder="z. B. Englisch 12/1"></div><div class="field"><label>Datum</label><input class="input" type="date" name="date" value="${new Date().toISOString().slice(0,10)}"></div><div class="field"><label>Anforderungsniveau</label><select class="select" name="level"><option>erhöhtes Anforderungsniveau</option><option>grundlegendes Anforderungsniveau</option></select></div><div class="field"><label>Lehrkraft</label><input class="input" name="teacher" value="${esc(state.settings.teacher || '')}"></div></div></div><div class="modal-footer"><button class="btn btn-secondary" type="button" data-action="close-modal">Abbrechen</button><button class="btn btn-primary" type="submit">Klausur anlegen</button></div></form></div></div>`;
  }
  return '';
}

function setNested(target, path, rawValue) {
  const keys = path.split('.');
  let obj = target;
  keys.forEach((key, index) => {
    if (index === keys.length - 1) obj[key] = rawValue;
    else {
      obj[key] ||= /^\d+$/.test(keys[index + 1]) ? [] : {};
      obj = obj[key];
    }
  });
}

function parseInputValue(el) {
  if (el.type === 'number') return el.value === '' ? '' : Number(el.value);
  if (el.type === 'checkbox') return el.checked;
  return el.value;
}

function touchExam(exam) {
  exam.updatedAt = new Date().toISOString();
  queueSave();
}

function handleClick(event) {
  const trigger = event.target.closest('[data-action]');
  if (!trigger) return;
  const action = trigger.dataset.action;
  if (action === 'close-modal' && event.target.closest('[data-modal-stop]') && !event.target.closest('button[data-action="close-modal"]')) return;
  if (action === 'nav') { route = { view: trigger.dataset.view, examId: null, tab: 'overview', studentId: null }; render(); }
  else if (action === 'back-to-exams') { route = { view: 'exams', examId: null, tab: 'overview', studentId: null }; render(); }
  else if (action === 'open-create') { modal = { type: 'create', templateId: 'type1' }; render(); }
  else if (action === 'close-modal') { modal = null; render(); }
  else if (action === 'open-exam') { route = { view: 'exam', examId: trigger.dataset.examId, tab: 'overview', studentId: null }; render(); }
  else if (action === 'exam-tab') { route.tab = trigger.dataset.tab; render(); }
  else if (action === 'open-student') { route.tab = 'assessment'; route.studentId = trigger.dataset.studentId; render(); }
  else if (action === 'delete-exam') deleteExam(trigger.dataset.examId);
  else if (action === 'duplicate-exam') duplicateExam(trigger.dataset.examId);
  else if (action === 'delete-student') deleteStudent(trigger.dataset.studentId);
  else if (action === 'previous-student') moveStudent(-1);
  else if (action === 'next-student') moveStudent(1);
  else if (action === 'normalize-components') { const exam = currentExam(); normalizeWeights(exam.components); touchExam(exam); render(); }
  else if (action === 'proportional-components') applyProportionalWeights();
  else if (action === 'add-component') addComponent(trigger.dataset.componentType);
  else if (action === 'remove-component') removeComponent(trigger.dataset.componentId);
  else if (action === 'normalize-tasks') { const exam = currentExam(); normalizeWeights(exam.writing.tasks); touchExam(exam); render(); }
  else if (action === 'distribute-units') { const exam = currentExam(); distributeUnits(exam.writing.tasks, exam.writing.totalUnits); touchExam(exam); render(); toast('Bewertungseinheiten wurden nach Gewicht verteilt.'); }
  else if (action === 'add-task') addTask();
  else if (action === 'remove-task') removeTask(trigger.dataset.taskId);
  else if (action === 'export-backup') exportJson(state, `KlausurWerk_Sicherung_${new Date().toISOString().slice(0,10)}.json`);
  else if (action === 'export-exam-json') exportJson(currentExam(), `${currentExam().title.replace(/\s+/g,'_')}.json`);
  else if (action === 'export-csv') exportExamCsv(currentExam());
  else if (action === 'export-xlsx') exportExamXlsx(currentExam());
  else if (action === 'print-course') safePrint(() => printCourseReport(currentExam()));
  else if (action === 'print-student') safePrint(() => printStudentReport(currentExam(), currentStudent()));
  else if (action === 'import-backup') document.querySelector('#backup-import')?.click();
  else if (action === 'clear-all') clearAllData();
}

function safePrint(fn) {
  try { fn(); } catch (error) { toast(error.message || 'Druckansicht konnte nicht geöffnet werden.', true); }
}

function handleSubmit(event) {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  if (form.dataset.form === 'create-exam') {
    const exam = createExamFromTemplate(data.get('template') || modal.templateId, {
      title: data.get('title'), subject: data.get('subject'), course: data.get('course'),
      date: data.get('date'), level: data.get('level'), teacher: data.get('teacher')
    });
    state.exams.unshift(exam); modal = null; route = { view: 'exam', examId: exam.id, tab: 'settings', studentId: null };
    queueSave(); render(); toast('Klausur wurde angelegt.');
  } else if (form.dataset.form === 'add-student') {
    const name = String(data.get('name') || '').trim();
    if (!name) return;
    const exam = currentExam();
    const student = { id: newId('student'), name, code: String(data.get('code') || '').trim(), notes: '', assessments: {} };
    exam.students.push(student); exam.components.forEach(c => ensureAssessment(exam, student, c));
    route.studentId = student.id; touchExam(exam); render(); toast('Prüfling wurde hinzugefügt.');
  } else if (form.dataset.form === 'bulk-students') {
    const names = String(data.get('names') || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    if (!names.length) return;
    const exam = currentExam();
    names.forEach(name => {
      const student = { id: newId('student'), name, code: '', notes: '', assessments: {} };
      exam.students.push(student); exam.components.forEach(c => ensureAssessment(exam, student, c));
    });
    touchExam(exam); render(); toast(`${names.length} Prüflinge wurden hinzugefügt.`);
  }
}

function handleChange(event) {
  const el = event.target;
  if (el.matches('[data-create-template]')) { modal.templateId = el.value; render(); return; }
  if (el.matches('[data-action-change="select-student"]')) { route.studentId = el.value; render(); return; }
  if (el.id === 'backup-import') { importBackup(el.files?.[0]); return; }
  if (el.dataset.setting) { state.settings[el.dataset.setting] = parseInputValue(el); queueSave(); return; }
  const exam = currentExam();
  if (!exam) return;
  if (el.dataset.examField) { exam[el.dataset.examField] = parseInputValue(el); touchExam(exam); return; }
  if (el.dataset.componentId && el.dataset.componentField) {
    const component = exam.components.find(c => c.id === el.dataset.componentId);
    if (component) component[el.dataset.componentField] = parseInputValue(el);
    touchExam(exam); render(); return;
  }
  if (el.dataset.writingField) { exam.writing[el.dataset.writingField] = parseInputValue(el); touchExam(exam); render(); return; }
  if (el.dataset.mediationField) { exam.mediation[el.dataset.mediationField] = parseInputValue(el); touchExam(exam); render(); return; }
  if (el.dataset.languageConfig) {
    const config = el.dataset.languageConfig === 'writing' ? exam.writing.language : exam.mediation.language;
    config[el.dataset.languageField] = parseInputValue(el); touchExam(exam); render(); return;
  }
  if (el.dataset.taskId && el.dataset.taskField) {
    const task = exam.writing.tasks.find(t => t.id === el.dataset.taskId);
    if (task) {
      task[el.dataset.taskField] = parseInputValue(el);
      if (el.dataset.taskField === 'kind') task.criteria = getContentCriteria(task.kind);
    }
    touchExam(exam); render(); return;
  }
  if (el.dataset.studentField) { const student = currentStudent(exam); student[el.dataset.studentField] = parseInputValue(el); touchExam(exam); return; }
  if (el.dataset.assessmentComponent) {
    const student = currentStudent(exam);
    const component = exam.components.find(c => c.id === el.dataset.assessmentComponent);
    const assessment = ensureAssessment(exam, student, component);
    setNested(assessment, el.dataset.assessmentPath, parseInputValue(el));
    touchExam(exam); render();
  }
}

function deleteExam(id) {
  const exam = state.exams.find(e => e.id === id);
  if (!exam || !confirm(`„${exam.title}“ einschließlich aller Bewertungen löschen?`)) return;
  state.exams = state.exams.filter(e => e.id !== id);
  if (route.examId === id) route = { view: 'exams', examId: null, tab: 'overview', studentId: null };
  queueSave(); render(); toast('Klausur wurde gelöscht.');
}

function duplicateExam(id) {
  const original = state.exams.find(e => e.id === id);
  if (!original) return;
  const copy = clone(original);
  copy.id = newId('exam'); copy.title = `${original.title} – Kopie`; copy.createdAt = new Date().toISOString(); copy.updatedAt = copy.createdAt;
  copy.students = [];
  copy.components.forEach(c => { c.id = newId('component'); });
  copy.writing.tasks.forEach(t => { t.id = newId('task'); });
  state.exams.unshift(copy); queueSave(); render(); toast('Klausurvorlage wurde dupliziert.');
}

function deleteStudent(id) {
  const exam = currentExam();
  const student = exam.students.find(s => s.id === id);
  if (!student || !confirm(`„${student.name}“ und alle Bewertungen löschen?`)) return;
  exam.students = exam.students.filter(s => s.id !== id);
  if (route.studentId === id) route.studentId = exam.students[0]?.id || null;
  touchExam(exam); render();
}

function moveStudent(direction) {
  const exam = currentExam();
  const student = currentStudent(exam);
  const index = exam.students.findIndex(s => s.id === student.id);
  const next = Math.max(0, Math.min(exam.students.length - 1, index + direction));
  route.studentId = exam.students[next].id; render();
}

function applyProportionalWeights() {
  const exam = currentExam();
  const base = { hearing: 20, writing: 55, mediation: 25 };
  const known = exam.components.filter(c => base[c.type]);
  if (!known.length) { toast('Keine standardisierten Kompetenzbereiche vorhanden.', true); return; }
  const sum = known.reduce((s, c) => s + base[c.type], 0);
  exam.components.forEach(c => { c.weight = base[c.type] ? Number((base[c.type] / sum * 100).toFixed(2)) : 0; });
  const diff = 100 - totalWeight(exam.components);
  known[known.length - 1].weight = Number((Number(known[known.length - 1].weight) + diff).toFixed(2));
  touchExam(exam); render(); toast('Gewichte wurden proportional aus 20/55/25 berechnet.');
}

function addComponent(type) {
  const exam = currentExam();
  if (type !== 'custom' && exam.components.some(c => c.type === type)) { toast(`${COMPONENT_LABELS[type]} ist bereits vorhanden.`, true); return; }
  const component = { id: newId('component'), type, label: COMPONENT_LABELS[type], weight: 0, maxUnits: type === 'hearing' ? 40 : 100 };
  if (type === 'custom') { component.label = 'Freier Bereich'; component.directMode = 'points'; }
  exam.components.push(component); exam.students.forEach(s => ensureAssessment(exam, s, component)); touchExam(exam); render();
}

function removeComponent(id) {
  const exam = currentExam();
  const component = exam.components.find(c => c.id === id);
  if (!component || !confirm(`${component.label} aus der Klausur entfernen? Vorhandene Bewertungen dieses Bereichs gehen verloren.`)) return;
  exam.components = exam.components.filter(c => c.id !== id);
  exam.students.forEach(s => { if (s.assessments) delete s.assessments[id]; });
  touchExam(exam); render();
}

function addTask() {
  const exam = currentExam();
  const task = makeDefaultTask(exam.writing.tasks.length);
  task.weight = 0; task.maxUnits = 0;
  exam.writing.tasks.push(task); exam.students.forEach(s => exam.components.filter(c => c.type === 'writing').forEach(c => ensureAssessment(exam, s, c)));
  touchExam(exam); render();
}

function removeTask(id) {
  const exam = currentExam();
  if (exam.writing.tasks.length <= 1) { toast('Mindestens eine Schreibteilaufgabe muss erhalten bleiben.', true); return; }
  if (!confirm('Teilaufgabe und zugehörige Bewertungen entfernen?')) return;
  exam.writing.tasks = exam.writing.tasks.filter(t => t.id !== id);
  exam.students.forEach(s => exam.components.filter(c => c.type === 'writing').forEach(c => { if (s.assessments?.[c.id]?.tasks) delete s.assessments[c.id].tasks[id]; }));
  touchExam(exam); render();
}

async function importBackup(file) {
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (Array.isArray(parsed.exams)) {
      if (!confirm('Die aktuelle lokale Sammlung durch die importierte Sicherung ersetzen?')) return;
      state = { ...clone(DEFAULT_STATE), ...parsed, settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) } };
    } else if (parsed.components && parsed.students) {
      const exam = ensureExamShape(parsed); exam.id = state.exams.some(e => e.id === exam.id) ? newId('exam') : exam.id;
      state.exams.unshift(exam);
    } else throw new Error('Unbekanntes Sicherungsformat');
    state.exams.forEach(ensureExamShape); queueSave(); modal = null; route = { view: 'exams', examId: null, tab: 'overview', studentId: null }; render(); toast('Sicherung wurde importiert.');
  } catch (error) { console.error(error); toast('Die Datei ist keine gültige KlausurWerk-Sicherung.', true); }
}

async function clearAllData() {
  if (!confirm('Wirklich alle lokal gespeicherten Klausuren unwiderruflich löschen?')) return;
  await clearState(); state = clone(DEFAULT_STATE); route = { view: 'dashboard', examId: null, tab: 'overview', studentId: null }; render(); toast('Alle lokalen Daten wurden gelöscht.');
}

async function init() {
  const loaded = await loadState();
  if (loaded?.exams) state = { ...clone(DEFAULT_STATE), ...loaded, settings: { ...DEFAULT_STATE.settings, ...(loaded.settings || {}) } };
  state.exams.forEach(ensureExamShape);
  render();
  document.addEventListener('click', handleClick);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('change', handleChange);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(console.warn);
}

init();
