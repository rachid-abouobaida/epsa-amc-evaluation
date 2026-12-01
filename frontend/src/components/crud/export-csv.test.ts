import { describe, expect, it } from 'vitest';
import {
  buildExportFilename,
  escapeCsvValue,
  toCsv,
  type CsvColumn,
} from './export-csv';

describe('escapeCsvValue', () => {
  it('returns an empty string for null and undefined', () => {
    expect(escapeCsvValue(null)).toBe('');
    expect(escapeCsvValue(undefined)).toBe('');
  });

  it('leaves simple values untouched', () => {
    expect(escapeCsvValue('Next-Starter')).toBe('Next-Starter');
    expect(escapeCsvValue(42)).toBe('42');
    expect(escapeCsvValue(true)).toBe('true');
  });

  it('quotes values containing separators, quotes or newlines', () => {
    expect(escapeCsvValue('a,b')).toBe('"a,b"');
    expect(escapeCsvValue('line\nbreak')).toBe('"line\nbreak"');
    expect(escapeCsvValue('he said "hi"')).toBe('"he said ""hi"""');
  });

  it('quotes values with leading or trailing whitespace', () => {
    expect(escapeCsvValue(' padded ')).toBe('" padded "');
  });
});

interface Row {
  name: string;
  role: string;
}

const columns: CsvColumn<Row>[] = [
  { header: 'Nom', value: (row) => row.name },
  { header: 'Rôle', value: (row) => row.role },
];

describe('toCsv', () => {
  it('writes a header row then one line per record with CRLF endings', () => {
    const csv = toCsv([{ name: 'Amina', role: 'admin' }], columns);
    expect(csv).toBe('Nom,Rôle\r\nAmina,admin');
  });

  it('serialises multiple rows in order', () => {
    const csv = toCsv(
      [
        { name: 'Amina', role: 'admin' },
        { name: 'Luc', role: 'member' },
      ],
      columns,
    );
    expect(csv.split('\r\n')).toEqual([
      'Nom,Rôle',
      'Amina,admin',
      'Luc,member',
    ]);
  });

  it('escapes cell values that contain commas', () => {
    const csv = toCsv([{ name: 'Dubois, Camille', role: 'member' }], columns);
    expect(csv).toContain('"Dubois, Camille",member');
  });

  it('produces just the header when there are no rows', () => {
    expect(toCsv<Row>([], columns)).toBe('Nom,Rôle');
  });
});

describe('buildExportFilename', () => {
  it('appends the ISO date and .csv extension', () => {
    expect(buildExportFilename('users', new Date('2026-01-31T10:00:00Z'))).toBe(
      'users-2026-01-31.csv',
    );
  });
});
