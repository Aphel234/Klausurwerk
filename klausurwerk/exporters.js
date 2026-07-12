import { examStats, formatNumber, studentResult } from './grading.js';

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
}

function escapeXml(value = '') {
  return String(value).replace(/[&<>'"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;' }[ch]));
}

function safeName(value = 'export') {
  return String(value).trim().replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_').replace(/^_+|_+$/g, '') || 'export';
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function exportJson(data, filename = 'klausurwerk-sicherung.json') {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  downloadBlob(blob, filename);
}

export function exportExamCsv(exam) {
  const stats = examStats(exam);
  const headers = ['Prüfling', 'Kürzel', ...exam.components.map(c => c.label), 'Gesamt', 'Gerundet', 'Status'];
  const rows = stats.rows.map(({ student, result }) => [
    student.name,
    student.code || '',
    ...result.components.map(item => item.result.score === null ? '' : item.result.score.toFixed(2).replace('.', ',')),
    result.total === null ? '' : result.total.toFixed(2).replace('.', ','),
    result.rounded ?? '',
    result.complete ? 'vollständig' : 'offen'
  ]);
  const quote = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = '\ufeff' + [headers, ...rows].map(row => row.map(quote).join(';')).join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${safeName(exam.title)}_Uebersicht.csv`);
}

function cellXml(value, style = 0) {
  if (value === null || value === undefined || value === '') return '<c/>';
  if (typeof value === 'number' && Number.isFinite(value)) return `<c s="${style}" t="n"><v>${value}</v></c>`;
  return `<c s="${style}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
}

function sheetXml(rows, widths = []) {
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const sheetRows = rows.map((row, rIndex) => {
    const cells = row.map((value, cIndex) => cellXml(value, rIndex === 0 ? 1 : (typeof value === 'number' ? 2 : 0))).join('');
    return `<row r="${rIndex + 1}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${sheetRows}</sheetData></worksheet>`;
}

function buildWorkbookSheets(exam) {
  const stats = examStats(exam);
  const overview = [
    ['Prüfling', 'Kürzel', ...exam.components.map(c => `${c.label} (${formatNumber(c.weight, 1)} %)`), 'Gesamt', 'Gerundet', 'Status'],
    ...stats.rows.map(({ student, result }) => [
      student.name,
      student.code || '',
      ...result.components.map(item => item.result.score === null ? '' : Number(item.result.score.toFixed(3))),
      result.total === null ? '' : Number(result.total.toFixed(3)),
      result.rounded ?? '',
      result.complete ? 'vollständig' : 'offen'
    ])
  ];

  const weights = [
    ['Klausur', exam.title], ['Fach', exam.subject], ['Kurs', exam.course], ['Niveau', exam.level], ['Datum', exam.date], [],
    ['Kompetenzbereich', 'Gewichtung (%)', 'Max. Bewertungseinheiten'],
    ...exam.components.map(c => [c.label, Number(c.weight) || 0, Number(c.maxUnits) || '']),
    [], ['Schreiben – Teilaufgabe', 'Gewichtung (%)', 'Max. Bewertungseinheiten'],
    ...(exam.writing?.tasks || []).map(t => [t.title, Number(t.weight) || 0, Number(t.maxUnits) || '']),
    [], ['Inhalt Schreiben (%)', Number(exam.writing?.contentWeight ?? 40)], ['Sprache Schreiben (%)', Number(exam.writing?.languageWeight ?? 60)]
  ];

  const details = [['Prüfling', 'Bereich', 'Unterbereich', 'Kriterium', 'Wert']];
  for (const { student, result } of stats.rows) {
    for (const item of result.components) {
      const assessment = student.assessments?.[item.component.id] || {};
      if (item.component.type === 'writing') {
        for (const task of exam.writing?.tasks || []) {
          const values = assessment.tasks?.[task.id]?.criteria || [];
          (task.criteria || []).forEach((criterion, i) => details.push([student.name, 'Schreiben', task.title, criterion, values[i] === '' ? '' : Number(values[i])]));
        }
        Object.entries(assessment.language || {}).forEach(([key, value]) => details.push([student.name, 'Schreiben', 'Sprache', key, value === '' ? '' : Number(value)]));
      } else if (item.component.type === 'mediation') {
        (exam.mediation?.contentCriteria || []).forEach((criterion, i) => details.push([student.name, 'Sprachmittlung', 'Inhalt', criterion, assessment.content?.[i] === '' ? '' : Number(assessment.content?.[i])]));
        Object.entries(assessment.language || {}).forEach(([key, value]) => details.push([student.name, 'Sprachmittlung', 'Sprache', key, value === '' ? '' : Number(value)]));
      } else if (item.component.type === 'hearing') {
        details.push([student.name, 'Hörverstehen', 'Bewertungseinheiten', 'erreicht', assessment.earned ?? '']);
        details.push([student.name, 'Hörverstehen', 'Bewertungseinheiten', 'maximal', assessment.max ?? item.component.maxUnits ?? '']);
      } else {
        details.push([student.name, item.component.label, 'Direktbewertung', 'Notenpunkte', assessment.points ?? '']);
      }
    }
  }
  return [
    { name: 'Übersicht', rows: overview, widths: [26, 14, ...exam.components.map(() => 20), 14, 12, 14] },
    { name: 'Gewichtung', rows: weights, widths: [34, 24, 26] },
    { name: 'Detailwerte', rows: details, widths: [24, 20, 24, 52, 12] }
  ];
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function writeU16(view, offset, value) { view.setUint16(offset, value, true); }
function writeU32(view, offset, value) { view.setUint32(offset, value >>> 0, true); }

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, date: day };
}

function zipStore(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const stamp = dosDateTime();

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = typeof file.data === 'string' ? encoder.encode(file.data) : file.data;
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length + data.length);
    const lv = new DataView(local.buffer);
    writeU32(lv, 0, 0x04034b50); writeU16(lv, 4, 20); writeU16(lv, 6, 0); writeU16(lv, 8, 0);
    writeU16(lv, 10, stamp.time); writeU16(lv, 12, stamp.date); writeU32(lv, 14, crc);
    writeU32(lv, 18, data.length); writeU32(lv, 22, data.length); writeU16(lv, 26, name.length); writeU16(lv, 28, 0);
    local.set(name, 30); local.set(data, 30 + name.length);
    localParts.push(local);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    writeU32(cv, 0, 0x02014b50); writeU16(cv, 4, 20); writeU16(cv, 6, 20); writeU16(cv, 8, 0); writeU16(cv, 10, 0);
    writeU16(cv, 12, stamp.time); writeU16(cv, 14, stamp.date); writeU32(cv, 16, crc); writeU32(cv, 20, data.length); writeU32(cv, 24, data.length);
    writeU16(cv, 28, name.length); writeU16(cv, 30, 0); writeU16(cv, 32, 0); writeU16(cv, 34, 0); writeU16(cv, 36, 0); writeU32(cv, 38, 0); writeU32(cv, 42, offset);
    central.set(name, 46); centralParts.push(central);
    offset += local.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  writeU32(ev, 0, 0x06054b50); writeU16(ev, 4, 0); writeU16(ev, 6, 0); writeU16(ev, 8, files.length); writeU16(ev, 10, files.length);
  writeU32(ev, 12, centralSize); writeU32(ev, 16, offset); writeU16(ev, 20, 0);

  const total = offset + centralSize + end.length;
  const output = new Uint8Array(total);
  let pos = 0;
  for (const part of localParts) { output.set(part, pos); pos += part.length; }
  for (const part of centralParts) { output.set(part, pos); pos += part.length; }
  output.set(end, pos);
  return output;
}

export function buildExamXlsxBytes(exam) {
  const sheets = buildWorkbookSheets(exam);
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`;
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF163A5F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`;
  const files = [
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    { name: 'xl/styles.xml', data: styles },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.rows, s.widths) }))
  ];
  return zipStore(files);
}

export function exportExamXlsx(exam) {
  const bytes = buildExamXlsxBytes(exam);
  downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${safeName(exam.title)}_Auswertung.xlsx`);
}

function printWindow(title, body) {
  const win = window.open('', '_blank');
  if (win) win.opener = null;
  if (!win) throw new Error('Das Druckfenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben.');
  win.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page{size:A4;margin:16mm}body{font-family:Arial,sans-serif;color:#1f2933;font-size:10.5pt;line-height:1.4}h1,h2,h3{color:#163a5f;margin:0 0 8px}h1{font-size:20pt}h2{font-size:14pt;margin-top:20px}.meta{color:#5f6e7b;margin-bottom:16px}.box{border:1px solid #ccd7e0;border-radius:8px;padding:11px;margin:10px 0;break-inside:avoid}.summary{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.summary div{background:#eef3f7;padding:8px;border-radius:6px}.score{font-size:18pt;font-weight:bold;color:#163a5f}table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border:1px solid #ccd7e0;padding:6px;text-align:left;vertical-align:top}th{background:#163a5f;color:#fff}small{color:#657381}.footer{margin-top:18px;color:#657381;font-size:8.5pt}.page-break{break-before:page}ul{margin:5px 0;padding-left:20px}.comment{white-space:pre-wrap}</style></head><body>${body}<script>setTimeout(()=>window.print(),250)<\/script></body></html>`);
  win.document.close();
}

export function printCourseReport(exam) {
  const stats = examStats(exam);
  const body = `<h1>${escapeHtml(exam.title)}</h1><div class="meta">${escapeHtml(exam.subject)} · ${escapeHtml(exam.course || 'ohne Kursangabe')} · ${escapeHtml(exam.level)} · ${escapeHtml(exam.date || '')}</div>
  <div class="summary"><div><small>Prüflinge</small><div class="score">${stats.totalStudents}</div></div><div><small>Vollständig</small><div class="score">${stats.completed}</div></div><div><small>Durchschnitt</small><div class="score">${formatNumber(stats.average)}</div></div></div>
  <h2>Ergebnisübersicht</h2><table><thead><tr><th>Prüfling</th>${exam.components.map(c => `<th>${escapeHtml(c.label)}</th>`).join('')}<th>Gesamt</th><th>NP</th></tr></thead><tbody>${stats.rows.map(({ student, result }) => `<tr><td>${escapeHtml(student.name)}${student.code ? `<br><small>${escapeHtml(student.code)}</small>` : ''}</td>${result.components.map(c => `<td>${formatNumber(c.result.score)}</td>`).join('')}<td>${formatNumber(result.total)}</td><td>${result.rounded ?? '–'}</td></tr>`).join('')}</tbody></table>
  <h2>Gewichtung</h2><div class="box">${exam.components.map(c => `${escapeHtml(c.label)}: <strong>${formatNumber(c.weight,1)} %</strong>`).join(' · ')}</div>
  <div class="footer">Erstellt mit KlausurWerk. Die fachliche Letztentscheidung verbleibt bei der bewertenden Lehrkraft.</div>`;
  printWindow(`${exam.title} – Kursübersicht`, body);
}

export function printStudentReport(exam, student) {
  const result = studentResult(exam, student);
  const componentBlocks = result.components.map(item => {
    const assessment = student.assessments?.[item.component.id] || {};
    if (item.component.type === 'writing') {
      const tasks = item.result.tasks.map(task => {
        const taskDef = exam.writing.tasks.find(t => t.id === task.taskId);
        const values = assessment.tasks?.[task.taskId]?.criteria || [];
        return `<h3>${escapeHtml(task.title)} <small>(${formatNumber(task.weight,1)} %)</small></h3><table><thead><tr><th>Kriterium</th><th>Punkte</th></tr></thead><tbody>${(taskDef.criteria || []).map((c, i) => `<tr><td>${escapeHtml(c)}</td><td>${values[i] === '' || values[i] === undefined ? '–' : escapeHtml(values[i])}</td></tr>`).join('')}<tr><td><strong>Ergebnis</strong></td><td><strong>${formatNumber(task.score)}</strong></td></tr></tbody></table>`;
      }).join('');
      return `<h2>Schreiben – ${formatNumber(item.result.score)} NP</h2><div class="box">Inhalt: <strong>${formatNumber(item.result.content)}</strong> · Sprache: <strong>${formatNumber(item.result.language.score)}</strong></div>${tasks}<div class="box comment"><strong>Kommentar</strong><br>${escapeHtml(assessment.comments || '–')}</div>`;
    }
    if (item.component.type === 'mediation') {
      return `<h2>Sprachmittlung – ${formatNumber(item.result.score)} NP</h2><div class="box">Inhalt: <strong>${formatNumber(item.result.content)}</strong> · Sprache: <strong>${formatNumber(item.result.language.score)}</strong></div><div class="box comment"><strong>Kommentar</strong><br>${escapeHtml(assessment.comments || '–')}</div>`;
    }
    if (item.component.type === 'hearing') {
      return `<h2>Hörverstehen – ${formatNumber(item.result.score)} NP</h2><div class="box">${formatNumber(item.result.earned,1)} von ${formatNumber(item.result.max,1)} Bewertungseinheiten · ${formatNumber(item.result.percent,1)} %</div>`;
    }
    return `<h2>${escapeHtml(item.component.label)} – ${formatNumber(item.result.score)} NP</h2>`;
  }).join('');
  const body = `<h1>Bewertung: ${escapeHtml(student.name)}</h1><div class="meta">${escapeHtml(exam.title)} · ${escapeHtml(exam.subject)} · ${escapeHtml(exam.course || '')}${student.code ? ` · ${escapeHtml(student.code)}` : ''}</div>
  <div class="summary"><div><small>Gesamtergebnis</small><div class="score">${formatNumber(result.total)}</div></div><div><small>Gerundet</small><div class="score">${result.rounded ?? '–'} NP</div></div><div><small>Status</small><div class="score" style="font-size:13pt">${result.complete ? 'vollständig' : 'offen'}</div></div></div>${componentBlocks}
  <div class="box comment"><strong>Gesamtbemerkung</strong><br>${escapeHtml(student.notes || '–')}</div><div class="footer">Erstellt mit KlausurWerk. Die fachliche Letztentscheidung verbleibt bei der bewertenden Lehrkraft.</div>`;
  printWindow(`${exam.title} – ${student.name}`, body);
}
