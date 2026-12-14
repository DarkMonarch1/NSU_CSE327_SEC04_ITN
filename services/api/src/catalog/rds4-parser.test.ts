import { describe, it, expect } from 'vitest';
import {
  parseCatalog,
  detectFormat,
  splitCsvLine,
  splitCsvRecords,
  extractHtmlTableRows
} from './rds4-parser';
import {
  normalizeDays,
  parseClockTime,
  parseTimeRange,
  normalizeCourseCode,
  normalizeSectionNo,
  parseCredits
} from './normalize';

describe('normalizeDays', () => {
  it('maps NSU abbreviations', () => {
    expect(normalizeDays('ST')).toEqual(['Sun', 'Tue']);
    expect(normalizeDays('MW')).toEqual(['Mon', 'Wed']);
    expect(normalizeDays('RA')).toEqual(['Thu']);
    expect(normalizeDays('Thu')).toEqual(['Thu']);
    expect(normalizeDays('S')).toEqual(['Sun']);
    expect(normalizeDays('M')).toEqual(['Mon']);
    expect(normalizeDays('T')).toEqual(['Tue']);
    expect(normalizeDays('W')).toEqual(['Wed']);
    expect(normalizeDays('R')).toEqual(['Thu']);
  });

  it('is case and punctuation tolerant', () => {
    expect(normalizeDays('st')).toEqual(['Sun', 'Tue']);
    expect(normalizeDays('M.W.')).toEqual(['Mon', 'Wed']);
    expect(normalizeDays(' Sun ')).toEqual(['Sun']);
  });

  it('handles comma-separated day lists', () => {
    expect(normalizeDays('Sun,Tue')).toEqual(['Sun', 'Tue']);
    expect(normalizeDays('Mon/Wed')).toEqual(['Mon', 'Wed']);
  });

  it('rejects unknown values', () => {
    expect(normalizeDays('XYZ')).toBeNull();
    expect(normalizeDays('')).toBeNull();
    expect(normalizeDays('Saturday')).toEqual(['Sat']);
  });
});

describe('parseClockTime', () => {
  it('parses 12-hour times', () => {
    expect(parseClockTime('11:20 AM')).toBe(680);
    expect(parseClockTime('1:20 PM')).toBe(800);
    expect(parseClockTime('12:00 PM')).toBe(720);
    expect(parseClockTime('12:00 AM')).toBe(0);
    expect(parseClockTime('9:40 AM')).toBe(580);
  });

  it('tolerates missing spaces and dots', () => {
    expect(parseClockTime('11:20AM')).toBe(680);
    expect(parseClockTime('1:20 p.m.')).toBe(800);
  });

  it('rejects nonsense', () => {
    expect(parseClockTime('noon')).toBeNull();
    expect(parseClockTime('25:00 PM')).toBeNull();
    expect(parseClockTime('11:75 AM')).toBeNull();
    expect(parseClockTime('')).toBeNull();
  });
});

describe('parseTimeRange', () => {
  it('parses a normal range', () => {
    expect(parseTimeRange('11:20 AM - 12:50 PM')).toEqual({ start: 680, end: 770 });
  });

  it('accepts en dashes and "to"', () => {
    expect(parseTimeRange('09:40 AM – 11:10 AM')).toEqual({ start: 580, end: 670 });
    expect(parseTimeRange('01:20 PM to 02:50 PM')).toEqual({ start: 800, end: 890 });
  });

  it('rejects inverted or partial ranges', () => {
    expect(parseTimeRange('12:50 PM - 11:20 AM')).toBeNull();
    expect(parseTimeRange('11:20 AM')).toBeNull();
  });
});

describe('normalizeCourseCode', () => {
  it('canonicalises spacing and case', () => {
    expect(normalizeCourseCode('cse327')).toBe('CSE 327');
    expect(normalizeCourseCode('CSE-327')).toBe('CSE 327');
    expect(normalizeCourseCode(' cse 327 ')).toBe('CSE 327');
    expect(normalizeCourseCode('CSE311L')).toBe('CSE 311L');
    expect(normalizeCourseCode('MAT 361')).toBe('MAT 361');
    expect(normalizeCourseCode('CSE498R')).toBe('CSE 498R');
  });

  it('rejects malformed codes', () => {
    expect(normalizeCourseCode('327')).toBeNull();
    expect(normalizeCourseCode('CSE')).toBeNull();
    expect(normalizeCourseCode('')).toBeNull();
  });
});

describe('normalizeSectionNo', () => {
  it('pads and strips prefixes', () => {
    expect(normalizeSectionNo('1')).toBe('01');
    expect(normalizeSectionNo('Sec 1')).toBe('01');
    expect(normalizeSectionNo('Section 04')).toBe('04');
    expect(normalizeSectionNo('12')).toBe('12');
  });

  it('rejects junk', () => {
    expect(normalizeSectionNo('abc')).toBeNull();
    expect(normalizeSectionNo('')).toBeNull();
  });
});

describe('parseCredits', () => {
  it('extracts numeric credits', () => {
    expect(parseCredits('3')).toBe(3);
    expect(parseCredits('3.0')).toBe(3);
    expect(parseCredits('1 Cr')).toBe(1);
  });

  it('rejects out-of-range values', () => {
    expect(parseCredits('0')).toBeNull();
    expect(parseCredits('99')).toBeNull();
  });
});

describe('splitCsvLine', () => {
  it('splits plain fields', () => {
    expect(splitCsvLine('a,b,c')).toEqual(['a', 'b', 'c']);
  });

  it('splits tab-separated fields', () => {
    expect(splitCsvLine('a\tb\tc')).toEqual(['a', 'b', 'c']);
  });

  it('respects quoted commas', () => {
    expect(splitCsvLine('"Philips, Ryan",b')).toEqual(['Philips, Ryan', 'b']);
  });

  it('handles escaped quotes', () => {
    expect(splitCsvLine('"He said ""hi""",b')).toEqual(['He said "hi"', 'b']);
  });

  it('trims surrounding whitespace', () => {
    expect(splitCsvLine(' a , b ')).toEqual(['a', 'b']);
  });
});

describe('splitCsvRecords', () => {
  it('splits on newlines', () => {
    expect(splitCsvRecords('a,b\nc,d')).toEqual(['a,b', 'c,d']);
  });

  it('handles CRLF', () => {
    expect(splitCsvRecords('a,b\r\nc,d')).toEqual(['a,b', 'c,d']);
  });

  it('keeps quoted newlines inside one record', () => {
    expect(splitCsvRecords('a,"line1\nline2",c')).toEqual(['a,"line1\nline2",c']);
  });

  it('drops blank records', () => {
    expect(splitCsvRecords('a,b\n\n\nc,d')).toEqual(['a,b', 'c,d']);
  });
});

describe('extractHtmlTableRows', () => {
  it('extracts th and td cells, stripping tags and entities', () => {
    const html = `
      <table>
        <tr><th>Course</th><th>Section</th></tr>
        <tr><td>CSE&nbsp;327</td><td>01</td></tr>
      </table>`;
    const rows = extractHtmlTableRows(html);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(['Course', 'Section']);
    expect(rows[1]).toEqual(['CSE 327', '01']);
  });

  it('returns nothing when there is no table', () => {
    expect(extractHtmlTableRows('<div>no table</div>')).toEqual([]);
  });
});

describe('detectFormat', () => {
  it('uses the extension when available', () => {
    expect(detectFormat('x.csv', '<html>')).toBe('csv');
    expect(detectFormat('x.html', 'a,b')).toBe('html');
  });

  it('falls back to content sniffing', () => {
    expect(detectFormat('x.txt', '  <table>')).toBe('html');
    expect(detectFormat('x.txt', 'a,b')).toBe('csv');
  });
});

const CSV = [
  'Course Code,Course Title,Section,Faculty,Day,Time,Room,Capacity,Enrolled,Credits',
  'CSE327,Software Engineering,1,Dr. Nabeel Mohammed,ST,11:20 AM - 12:50 PM,SAC 502,40,28,3',
  'CSE327,Software Engineering,2,Dr. Silvia Ahmed,MW,09:40 AM - 11:10 AM,NAC 408,40,36,3',
  '"CSE 425",Concepts of Programming Languages,1,Dr. Nova Ahmed,MW,02:40 PM - 04:10 PM,LIB 602,40,40,3'
].join('\n');

describe('parseCatalog (CSV)', () => {
  it('parses valid rows into sections', () => {
    const result = parseCatalog(CSV, 'csv');

    expect(result.issues).toHaveLength(0);
    expect(result.sections).toHaveLength(3);

    const sec01 = result.sections[0];
    expect(sec01.courseCode).toBe('CSE 327');
    expect(sec01.sectionNo).toBe('01');
    expect(sec01.id).toBe('CSE327-01');
    expect(sec01.instructor).toBe('Dr. Nabeel Mohammed');
    expect(sec01.capacity).toBe(40);
    expect(sec01.enrolled).toBe(28);
    expect(sec01.meetings[0]).toEqual({
      days: ['Sun', 'Tue'],
      startMinutes: 680,
      endMinutes: 770,
      room: 'SAC 502'
    });
  });

  it('parses real RDS4 tab-separated rows, single-letter lab days, and TBA schedules', () => {
    const rds4Tsv = [
      '#\tCourse\tSection\tFaculty\tTime\tRoom\tSeats Available',
      '1\tACT201\t1\tAWKM\tMW 01:00 PM - 02:30 PM\tNAC206\t0',
      '4\tACT201\t4\tSHA1\tMW 04:20 PM - 05:50 PM\tNAC309\t8',
      '1279\tCSE498R\t1\tTBA\tTBA\tTBA\t0',
      '1315\tCSE311L\t1\tTBA\tS 08:00 AM - 11:10 AM\tLIB602\t5'
    ].join('\n');

    const result = parseCatalog(rds4Tsv, 'csv');

    expect(result.issues).toHaveLength(0);
    expect(result.sections).toHaveLength(4);

    expect(result.sections[0].courseCode).toBe('ACT 201');
    expect(result.sections[0].sectionNo).toBe('01');
    expect(result.sections[0].capacity).toBe(40);
    expect(result.sections[0].enrolled).toBe(40);

    expect(result.sections[1].enrolled).toBe(32);

    expect(result.sections[2].courseCode).toBe('CSE 498R');
    expect(result.sections[2].meetings).toEqual([]);

    expect(result.sections[3].courseCode).toBe('CSE 311L');
    expect(result.sections[3].meetings[0].days).toEqual(['Sun']);
  });

  it('de-duplicates courses while keeping every section', () => {
    const result = parseCatalog(CSV, 'csv');
    const codes = result.courses.map((c) => c.code).sort();
    expect(codes).toEqual(['CSE 327', 'CSE 425']);
  });

  it('captures credits and title from the first row of a course', () => {
    const result = parseCatalog(CSV, 'csv');
    const cse327 = result.courses.find((c) => c.code === 'CSE 327');
    expect(cse327?.title).toBe('Software Engineering');
    expect(cse327?.credits).toBe(3);
  });

  it('reports a bad time instead of writing a wrong value', () => {
    const bad = [
      'Course,Section,Day,Time,Room,Capacity',
      'CSE327,1,ST,noon-ish,SAC 502,40'
    ].join('\n');

    const result = parseCatalog(bad, 'csv');
    expect(result.sections).toHaveLength(0);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].field).toBe('timeSlot');
  });

  it('reports enrolled greater than capacity', () => {
    const bad = [
      'Course,Section,Day,Time,Room,Capacity,Enrolled',
      'CSE327,1,ST,11:20 AM - 12:50 PM,SAC 502,40,41'
    ].join('\n');

    const result = parseCatalog(bad, 'csv');
    expect(result.sections).toHaveLength(0);
    expect(result.issues[0].field).toBe('enrolled');
  });

  it('reports a missing required column', () => {
    const bad = ['Course,Day,Time', 'CSE327,ST,11:20 AM - 12:50 PM'].join('\n');
    const result = parseCatalog(bad, 'csv');
    expect(result.issues.some((i) => i.field === 'sectionNo')).toBe(true);
  });

  it('keeps parsing good rows while reporting bad ones', () => {
    const mixed = [
      'Course,Section,Day,Time,Room,Capacity',
      'CSE327,1,ST,11:20 AM - 12:50 PM,SAC 502,40',
      'CSE327,2,XX,09:40 AM - 11:10 AM,NAC 408,40'
    ].join('\n');

    const result = parseCatalog(mixed, 'csv');
    expect(result.sections).toHaveLength(1);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].field).toBe('days');
  });
});

const HTML = `
<html><body>
<table>
  <tr><td colspan="6">Offered Courses - Spring 2025</td></tr>
  <tr><th>Course</th><th>Section</th><th>Faculty</th><th>Day</th><th>Time</th><th>Room</th><th>Capacity</th><th>Enrolled</th></tr>
  <tr><td>CSE 327</td><td>01</td><td>Dr. Nabeel Mohammed</td><td>ST</td><td>11:20 AM - 12:50 PM</td><td>SAC 502</td><td>40</td><td>28</td></tr>
  <tr><td>CSE 311</td><td>03</td><td>Dr. Tanjila Farah</td><td>MW</td><td>09:40 AM - 11:10 AM</td><td>NAC 408</td><td>40</td><td>37</td></tr>
</table>
</body></html>`;

describe('parseCatalog (HTML)', () => {
  it('skips a banner row and finds the real header', () => {
    const result = parseCatalog(HTML, 'html');

    expect(result.issues).toHaveLength(0);
    expect(result.sections).toHaveLength(2);
    expect(result.sections[0].courseCode).toBe('CSE 327');
    expect(result.sections[1].courseCode).toBe('CSE 311');
  });

  it('applies the same validation as the CSV path', () => {
    const html = `
      <table>
        <tr><th>Course</th><th>Section</th><th>Day</th><th>Time</th><th>Capacity</th></tr>
        <tr><td>CSE 327</td><td>01</td><td>QQ</td><td>11:20 AM - 12:50 PM</td><td>40</td></tr>
      </table>`;
    const result = parseCatalog(html, 'html');
    expect(result.sections).toHaveLength(0);
    expect(result.issues[0].field).toBe('days');
  });

  it('reports when no table is present', () => {
    const result = parseCatalog('<html><body>nothing</body></html>', 'html');
    expect(result.issues[0].field).toBe('document');
  });
});
