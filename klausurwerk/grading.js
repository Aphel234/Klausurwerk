import { HEARING_THRESHOLDS, LANGUAGE_CRITERIA } from './templates.js';

export function isScore(value) {
  return value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value));
}

export function clampScore(value) {
  if (!isScore(value)) return null;
  return Math.max(0, Math.min(15, Number(value)));
}

export function average(values, requireAll = true) {
  const parsed = values.map(clampScore);
  if (requireAll && parsed.some(v => v === null)) return null;
  const present = parsed.filter(v => v !== null);
  if (!present.length) return null;
  return present.reduce((a, b) => a + b, 0) / present.length;
}

export function weightedAverage(items, requireAll = true) {
  const valid = items.map(item => ({ value: clampScore(item.value), weight: Number(item.weight) || 0 }));
  if (requireAll && valid.some(item => item.weight > 0 && item.value === null)) return null;
  const present = valid.filter(item => item.weight > 0 && item.value !== null);
  const weightSum = present.reduce((s, item) => s + item.weight, 0);
  if (!weightSum) return null;
  return present.reduce((s, item) => s + item.value * item.weight, 0) / weightSum;
}

export function languageScore(values = {}, config = {}) {
  const bandWeight = Number(config.bandWeight ?? 50);
  const correctnessWeight = Number(config.correctnessWeight ?? 50);
  const pairWeightSum = bandWeight + correctnessWeight || 100;

  const lex = weightedAverage([
    { value: values.lexicalRange, weight: bandWeight },
    { value: values.lexicalAccuracy, weight: correctnessWeight }
  ]);
  const grammar = weightedAverage([
    { value: values.grammarRange, weight: bandWeight },
    { value: values.grammarAccuracy, weight: correctnessWeight }
  ]);
  const textDesign = average([values.textStructure, values.appropriateness]);

  const categoryWeights = config.categoryWeights || { lexicon: 1, grammar: 1, textDesign: 1 };
  const total = weightedAverage([
    { value: lex, weight: categoryWeights.lexicon ?? 1 },
    { value: grammar, weight: categoryWeights.grammar ?? 1 },
    { value: textDesign, weight: categoryWeights.textDesign ?? 1 }
  ]);

  return {
    score: total,
    lexicon: lex,
    grammar,
    textDesign,
    pairWeightSum
  };
}

export function writingScore(exam, assessment = {}) {
  const tasks = exam.writing?.tasks || [];
  const taskAssessments = assessment.tasks || {};
  const taskResults = tasks.map(task => ({
    taskId: task.id,
    title: task.title,
    weight: Number(task.weight) || 0,
    score: average(taskAssessments[task.id]?.criteria || [])
  }));
  const content = weightedAverage(taskResults.map(r => ({ value: r.score, weight: r.weight })));
  const language = languageScore(assessment.language || {}, exam.writing?.language || {});
  const contentWeight = Number(exam.writing?.contentWeight ?? 40);
  const languageWeight = Number(exam.writing?.languageWeight ?? 60);
  const total = weightedAverage([
    { value: content, weight: contentWeight },
    { value: language.score, weight: languageWeight }
  ]);

  return { score: total, content, language, tasks: taskResults };
}

export function mediationScore(exam, assessment = {}) {
  const content = average(assessment.content || []);
  const language = languageScore(assessment.language || {}, exam.mediation?.language || {});
  const total = weightedAverage([
    { value: content, weight: Number(exam.mediation?.contentWeight ?? 40) },
    { value: language.score, weight: Number(exam.mediation?.languageWeight ?? 60) }
  ]);
  return { score: total, content, language };
}

export function hearingScore(exam, assessment = {}, component = {}) {
  const earned = Number(assessment.earned);
  const max = Number(assessment.max ?? component.maxUnits ?? 0);
  if (!Number.isFinite(earned) || !Number.isFinite(max) || max <= 0 || earned < 0) {
    return { score: null, percent: null, earned: null, max: max || null };
  }
  const percent = Math.max(0, Math.min(100, earned / max * 100));
  const thresholds = exam.hearing?.thresholds || HEARING_THRESHOLDS;
  const found = thresholds.find(([, threshold]) => percent + 1e-9 >= Number(threshold));
  return { score: found ? Number(found[0]) : 0, percent, earned, max };
}

export function customScore(assessment = {}, component = {}) {
  if (component.directMode === 'units') {
    const earned = Number(assessment.earned);
    const max = Number(assessment.max ?? component.maxUnits ?? 0);
    if (!Number.isFinite(earned) || !Number.isFinite(max) || max <= 0) return { score: null, percent: null };
    const percent = Math.max(0, Math.min(100, earned / max * 100));
    return { score: percent / 100 * 15, percent };
  }
  return { score: clampScore(assessment.points), percent: null };
}

export function componentResult(exam, student, component) {
  const assessment = student.assessments?.[component.id] || {};
  if (component.type === 'writing') return writingScore(exam, assessment);
  if (component.type === 'mediation') return mediationScore(exam, assessment);
  if (component.type === 'hearing') return hearingScore(exam, assessment, component);
  return customScore(assessment, component);
}

export function studentResult(exam, student) {
  const components = (exam.components || []).map(component => ({
    component,
    result: componentResult(exam, student, component)
  }));
  const complete = components.every(item => Number(item.component.weight) <= 0 || item.result.score !== null);
  const total = complete ? weightedAverage(components.map(item => ({
    value: item.result.score,
    weight: Number(item.component.weight) || 0
  }))) : null;
  return {
    total,
    rounded: total === null ? null : Math.round(total),
    components,
    complete
  };
}

export function examStats(exam) {
  const rows = (exam.students || []).map(student => ({ student, result: studentResult(exam, student) }));
  const completeRows = rows.filter(r => r.result.total !== null);
  const values = completeRows.map(r => r.result.total);
  const averageScore = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const distribution = Array.from({ length: 16 }, (_, score) => ({ score, count: 0 }));
  completeRows.forEach(row => distribution[row.result.rounded].count++);
  return {
    rows,
    completed: completeRows.length,
    totalStudents: rows.length,
    average: averageScore,
    min: values.length ? Math.min(...values) : null,
    max: values.length ? Math.max(...values) : null,
    distribution
  };
}

export function assessmentWarnings(exam, student) {
  const warnings = [];
  const result = studentResult(exam, student);
  for (const item of result.components) {
    const { component } = item;
    const assessment = student.assessments?.[component.id] || {};
    const languageValues = component.type === 'writing' || component.type === 'mediation' ? assessment.language || {} : null;
    if (languageValues) {
      const pairs = [
        ['Lexik', languageValues.lexicalRange, languageValues.lexicalAccuracy],
        ['Grammatik', languageValues.grammarRange, languageValues.grammarAccuracy]
      ];
      for (const [label, range, accuracy] of pairs) {
        if (isScore(range) && isScore(accuracy) && Number(accuracy) - Number(range) >= 4 && Number(range) <= 6) {
          warnings.push(`${component.label}: Bei ${label} liegt die Korrektheit deutlich über der Bandbreite. Eine geringe Bandbreite sollte nicht vollständig kompensiert werden.`);
        }
      }
    }
  }
  const weightSum = (exam.components || []).reduce((s, c) => s + (Number(c.weight) || 0), 0);
  if (Math.abs(weightSum - 100) > 0.001) warnings.push(`Die Kompetenzbereiche ergeben zusammen ${formatNumber(weightSum)} % statt 100 %.`);
  const hasWriting = exam.components?.some(c => c.type === 'writing');
  const hasMediation = exam.components?.some(c => c.type === 'mediation');
  const taskWeightSum = (exam.writing?.tasks || []).reduce((s, t) => s + (Number(t.weight) || 0), 0);
  if (hasWriting && Math.abs(taskWeightSum - 100) > 0.001) {
    warnings.push(`Die Schreibteilaufgaben ergeben zusammen ${formatNumber(taskWeightSum)} % statt 100 %.`);
  }
  const writingMainSum = Number(exam.writing?.contentWeight || 0) + Number(exam.writing?.languageWeight || 0);
  if (hasWriting && Math.abs(writingMainSum - 100) > 0.001) warnings.push(`Inhalt und Sprache im Schreiben ergeben zusammen ${formatNumber(writingMainSum)} % statt 100 %.`);
  const mediationMainSum = Number(exam.mediation?.contentWeight || 0) + Number(exam.mediation?.languageWeight || 0);
  if (hasMediation && Math.abs(mediationMainSum - 100) > 0.001) warnings.push(`Inhalt und Sprache in der Sprachmittlung ergeben zusammen ${formatNumber(mediationMainSum)} % statt 100 %.`);
  const writingLanguageSum = Number(exam.writing?.language?.bandWeight || 0) + Number(exam.writing?.language?.correctnessWeight || 0);
  if (hasWriting && Math.abs(writingLanguageSum - 100) > 0.001) warnings.push(`Bandbreite und Korrektheit im Schreiben ergeben zusammen ${formatNumber(writingLanguageSum)} % statt 100 %.`);
  const mediationLanguageSum = Number(exam.mediation?.language?.bandWeight || 0) + Number(exam.mediation?.language?.correctnessWeight || 0);
  if (hasMediation && Math.abs(mediationLanguageSum - 100) > 0.001) warnings.push(`Bandbreite und Korrektheit in der Sprachmittlung ergeben zusammen ${formatNumber(mediationLanguageSum)} % statt 100 %.`);
  return warnings;
}

export function formatNumber(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '–';
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(Number(value));
}

export function emptyLanguageAssessment() {
  return Object.fromEntries(LANGUAGE_CRITERIA.map(item => [item.key, '']));
}
