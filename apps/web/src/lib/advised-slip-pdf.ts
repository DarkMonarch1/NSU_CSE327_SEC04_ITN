/**
 * Client-side PDF generator for the SmartAdvisor NSU Advised Slip & Fee
 * Summary. Builds a clean, printable PDF (no external dependency) and triggers
 * a real browser download named `SmartAdvisor-Advising-Slip-271.pdf`.
 */

export const ADVISED_SLIP_PDF_FILENAME = 'SmartAdvisor-Advising-Slip-271.pdf';

export interface AdvisedSlipCourseLine {
  code: string;
  title: string;
  section: string;
  faculty: string;
  room: string;
  days: string;
  time: string;
  credits: number;
}

export interface AdvisedSlipPdfInput {
  studentName: string;
  studentId: string;
  batchLabel: string;
  programName: string;
  termLabel: string;
  transactionId: string;
  ratePerCredit: number;
  academicCredits: number;
  billableCredits: number;
  tuitionSubtotal: number;
  fixedFees: {
    computerLabFee: number;
    libraryFee: number;
    studentActivityFee: number;
    subtotal: number;
  };
  grandTotal: number;
  courses: AdvisedSlipCourseLine[];
}

type PdfLine =
  | { kind: 'title' | 'subtitle' | 'section' | 'normal' | 'small' | 'bold' | 'total'; text: string }
  | { kind: 'spacer' };

function ascii(value: string): string {
  return String(value ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, '');
}

function escapePdfText(value: string): string {
  return ascii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function money(value: number): string {
  const rounded = Math.round(Number(value) || 0);
  return `BDT ${rounded.toLocaleString('en-US')}`;
}

function truncate(value: string, max: number): string {
  const clean = ascii(value).replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1))}\u2026`;
}

function buildLines(input: AdvisedSlipPdfInput): PdfLine[] {
  const lines: PdfLine[] = [];
  lines.push({ kind: 'title', text: 'NORTH SOUTH UNIVERSITY' });
  lines.push({ kind: 'subtitle', text: 'SmartAdvisor NSU  |  Advised Slip & Fee Summary' });
  lines.push({ kind: 'small', text: `${input.termLabel}  |  Transaction Receipt: ${input.transactionId}` });
  lines.push({ kind: 'spacer' });

  lines.push({ kind: 'section', text: 'STUDENT DETAILS' });
  lines.push({ kind: 'normal', text: `Student Name: ${input.studentName}` });
  lines.push({ kind: 'normal', text: `10-Digit NSU ID: ${input.studentId}` });
  lines.push({ kind: 'normal', text: `Batch: ${input.batchLabel}` });
  lines.push({ kind: 'normal', text: `Program: ${input.programName}` });
  lines.push({ kind: 'normal', text: `Term: ${input.termLabel}` });
  lines.push({ kind: 'spacer' });

  lines.push({ kind: 'section', text: 'ADVISED COURSES' });
  if (input.courses.length === 0) {
    lines.push({ kind: 'small', text: 'No advised courses yet. Stage sections or confirm your schedule first.' });
  } else {
    const header = [
      'Code'.padEnd(10),
      'Title'.padEnd(32),
      'Sec'.padEnd(5),
      'Days'.padEnd(10),
      'Time'.padEnd(19),
      'Credits'.padStart(8)
    ].join(' ');
    lines.push({ kind: 'small', text: header });
    lines.push({ kind: 'small', text: '-'.repeat(88) });
    for (const course of input.courses) {
      const creditLabel = `${Number(course.credits).toFixed(1)} Cr`;
      const row = [
        truncate(course.code, 9).padEnd(10),
        truncate(course.title, 31).padEnd(32),
        truncate(course.section, 4).padEnd(5),
        truncate(course.days || 'TBA', 9).padEnd(10),
        truncate(course.time || 'TBA', 18).padEnd(19),
        creditLabel.padStart(8)
      ].join(' ');
      lines.push({ kind: 'small', text: row });
      lines.push({
        kind: 'small',
        text: `         Faculty: ${truncate(course.faculty || 'TBA', 28)}   Room: ${truncate(course.room || 'TBA', 18)}`
      });
      if (Number(course.credits) === 0) {
        lines.push({
          kind: 'small',
          text: '         * 0.0 Cr co-requisite lab: 0.0 academic credit, billed as 1.0 Cr lab for tuition.'
        });
      }
    }
  }
  lines.push({ kind: 'spacer' });

  lines.push({ kind: 'section', text: 'FEE BREAKDOWN' });
  lines.push({
    kind: 'normal',
    text: `Academic Credits (toward degree & cap): ${input.academicCredits.toFixed(1)} Cr`
  });
  lines.push({
    kind: 'normal',
    text: `Billable Credits x Rate (${money(input.ratePerCredit)} per billable credit): ${input.billableCredits.toFixed(1)} Cr x ${money(input.ratePerCredit)} = ${money(input.tuitionSubtotal)}`
  });
  lines.push({
    kind: 'small',
    text: `Per-credit rate: ${input.ratePerCredit < 8000 ? '6,500 BDT/credit (batch < 253)' : '8,000 BDT/credit (batch >= 253)'}. 0.0 Cr labs bill as 1.0 billable credit.`
  });
  lines.push({ kind: 'spacer' });
  lines.push({ kind: 'section', text: 'MANDATORY FIXED SEMESTER FEES' });
  lines.push({ kind: 'normal', text: `Computer Lab Fee: ${money(input.fixedFees.computerLabFee)}` });
  lines.push({ kind: 'normal', text: `Library Fee: ${money(input.fixedFees.libraryFee)}` });
  lines.push({ kind: 'normal', text: `Student Activity Fee: ${money(input.fixedFees.studentActivityFee)}` });
  lines.push({
    kind: 'bold',
    text: `Fixed Semester Fee Subtotal: ${money(input.fixedFees.subtotal)} (3,500 + 2,500 + 3,500 = 9,500 BDT)`
  });
  lines.push({ kind: 'spacer' });
  lines.push({ kind: 'total', text: `Grand Total Payable: ${money(input.grandTotal)}` });
  lines.push({ kind: 'spacer' });
  lines.push({
    kind: 'small',
    text: '* 0.0 Cr labs stay 0.0 academic credit toward earned credits and semester caps, but each bills as 1.0 billable credit for tuition.'
  });
  lines.push({
    kind: 'small',
    text: 'Every semester carries mandatory fixed fees of 9,500 BDT (Computer Lab 3,500 + Library 2,500 + Student Activity 3,500).'
  });
  lines.push({
    kind: 'small',
    text: 'Generated by SmartAdvisor NSU - Term 271 (Spring 2027) course advising and registration engine.'
  });
  return lines;
}

function lineStyle(line: Exclude<PdfLine, { kind: 'spacer' }>): { font: 'F1' | 'F2'; size: number; gap: number } {
  switch (line.kind) {
    case 'title':
      return { font: 'F2', size: 18, gap: 24 };
    case 'subtitle':
      return { font: 'F2', size: 12, gap: 18 };
    case 'section':
      return { font: 'F2', size: 11, gap: 17 };
    case 'bold':
      return { font: 'F2', size: 10, gap: 14 };
    case 'total':
      return { font: 'F2', size: 13, gap: 20 };
    case 'small':
      return { font: 'F1', size: 8.5, gap: 11.5 };
    default:
      return { font: 'F1', size: 10, gap: 14 };
  }
}

export function buildAdvisedSlipPdf(input: AdvisedSlipPdfInput): Blob {
  const lines = buildLines(input);
  const topY = 800;
  const bottomY = 44;
  const pageHeight = 842;
  const pageWidth = 595;

  const pages: string[][] = [];
  let current: string[] = [];
  let y = topY;

  for (const line of lines) {
    if (line.kind === 'spacer') {
      if (current.length > 0) current.push('');
      y -= 8;
      continue;
    }
    const style = lineStyle(line);
    if (y - style.gap < bottomY) {
      pages.push(current);
      current = [];
      y = topY;
    }
    const text = escapePdfText(line.text);
    current.push(
      `BT /${style.font} ${style.size} Tf 1 0 0 1 40 ${y.toFixed(1)} Tm (${text}) Tj ET`
    );
    y -= style.gap;
  }
  if (current.length > 0 || pages.length === 0) pages.push(current);

  const pageCount = pages.length;
  const fontRegularId = 3 + pageCount * 2;
  const fontBoldId = fontRegularId + 1;
  const pageRefs = Array.from({ length: pageCount }, (_, i) => `${3 + i * 2} 0 R`).join(' ');

  const objects: string[] = [];
  objects.push(`<< /Type /Catalog /Pages 2 0 R >>`);
  objects.push(`<< /Type /Pages /Kids [${pageRefs}] /Count ${pageCount} >>`);

  for (let i = 0; i < pageCount; i += 1) {
    const pageObjId = 3 + i * 2;
    const contentObjId = pageObjId + 1;
    const stream = pages[i].join('\n');
    const streamBytes = stream.length;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentObjId} 0 R >>`
    );
    objects.push(
      `<< /Length ${streamBytes} >>\nstream\n${stream}\nendstream`
    );
  }

  objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`);
  objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((obj, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function downloadAdvisedSlipPdf(input: AdvisedSlipPdfInput): void {
  const blob = buildAdvisedSlipPdf(input);
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = ADVISED_SLIP_PDF_FILENAME;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
