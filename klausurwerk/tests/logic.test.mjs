import assert from 'node:assert/strict';
import { createExamFromTemplate } from '../templates.js';
import { emptyLanguageAssessment, studentResult } from '../grading.js';
import { buildExamXlsxBytes } from '../exporters.js';

const exam = createExamFromTemplate('type1', { title: 'Testklausur' });
const student = { id: 's1', name: 'Test Person', code: 'P-1', notes: '', assessments: {} };

for (const component of exam.components) {
  if (component.type === 'hearing') student.assessments[component.id] = { earned: 38, max: 40 };
  if (component.type === 'writing') student.assessments[component.id] = {
    tasks: Object.fromEntries(exam.writing.tasks.map(task => [task.id, { criteria: [12, 12, 12] }])),
    language: Object.fromEntries(Object.keys(emptyLanguageAssessment()).map(key => [key, 12])),
    comments: ''
  };
  if (component.type === 'mediation') student.assessments[component.id] = {
    content: [10, 10, 10],
    language: Object.fromEntries(Object.keys(emptyLanguageAssessment()).map(key => [key, 10])),
    comments: ''
  };
}
exam.students.push(student);

const result = studentResult(exam, student);
assert.equal(result.rounded, 12);
assert.equal(Number(result.total.toFixed(2)), 12.10);

const bytes = buildExamXlsxBytes(exam);
assert.equal(bytes[0], 0x50);
assert.equal(bytes[1], 0x4b);
assert.ok(bytes.length > 5000);

console.log('KlausurWerk-Logiktest erfolgreich.');
