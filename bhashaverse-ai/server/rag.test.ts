import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_TEXTBOOK_BYTES,
  MAX_TEXTBOOK_CHUNKS,
  chunkPages,
  extractPdfBuffer,
  hasSufficientEvidence,
  isValidPdfBuffer,
  parseOcrExtractedText,
  sanitizeFileName,
  toPgVectorLiteral,
  validateCitations,
  validateTextbookUpload,
} from './rag.ts';
import { resolveResponseLanguage } from './mentor.ts';

function buildMinimalTwoPagePdf(): Buffer {
  const escapePdfText = (s: string) => s.replace(/([()\\])/g, '\\$1');
  const makeStream = (line: string) =>
    `BT /F1 12 Tf 72 720 Td (${escapePdfText(line)}) Tj ET`;

  const s1 = makeStream('Page one describes Newton first law of motion and inertia.');
  const s2 = makeStream('Page two defines force as mass multiplied by acceleration.');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(s1, 'ascii')} >>\nstream\n${s1}\nendstream\nendobj\n`,
    `6 0 obj\n<< /Length ${Buffer.byteLength(s2, 'ascii')} >>\nstream\n${s2}\nendstream\nendobj\n`,
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'ascii'));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, 'ascii');
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body + xref + trailer, 'ascii');
}

test('sanitizeFileName removes path traversal and control characters', () => {
  assert.equal(sanitizeFileName('../../etc/Chapter 1?.pdf', '.pdf'), 'Chapter 1_.pdf');
  assert.equal(sanitizeFileName('..\\win\\notes\u0000.txt', '.txt'), 'notes.txt');
  assert.equal(sanitizeFileName('', '.pdf'), 'chapter.pdf');
  assert.equal(sanitizeFileName('chapter-without-ext', '.pdf'), 'chapter-without-ext.pdf');
  assert.ok(sanitizeFileName(`${'a'.repeat(200)}.pdf`, '.pdf').length <= 120);
});

test('isValidPdfBuffer checks exact %PDF- magic bytes', () => {
  assert.equal(isValidPdfBuffer(Buffer.from('%PDF-1.7\n', 'ascii')), true);
  assert.equal(isValidPdfBuffer(Buffer.from('NOTPDF', 'ascii')), false);
  assert.equal(isValidPdfBuffer(Buffer.from('', 'ascii')), false);
});

test('validateTextbookUpload enforces 10 MB limit, MIME types, extensions, and PDF header', () => {
  // Empty file rejected
  const emptyRes = validateTextbookUpload({
    fileName: 'empty.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(0),
  });
  assert.equal(emptyRes.ok, false);
  if (!emptyRes.ok) assert.equal(emptyRes.status, 400);

  // Over 10 MB rejected
  const oversizeRes = validateTextbookUpload({
    fileName: 'huge.txt',
    mimeType: 'text/plain',
    buffer: Buffer.alloc(MAX_TEXTBOOK_BYTES + 1, 65),
  });
  assert.equal(oversizeRes.ok, false);
  if (!oversizeRes.ok) assert.equal(oversizeRes.status, 400);

  // Spoofed PDF header rejected
  const spoofedRes = validateTextbookUpload({
    fileName: 'fake.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('<html>not a pdf</html>', 'utf8'),
  });
  assert.equal(spoofedRes.ok, false);
  if (!spoofedRes.ok) assert.equal(spoofedRes.status, 400);

  // Unsupported extension with empty MIME rejected
  const exeRes = validateTextbookUpload({
    fileName: 'script.exe',
    mimeType: '',
    buffer: Buffer.from('MZ', 'ascii'),
  });
  assert.equal(exeRes.ok, false);
  if (!exeRes.ok) assert.equal(exeRes.status, 415);

  // Unsupported MIME rejected
  const imgRes = validateTextbookUpload({
    fileName: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from('pngbytes', 'utf8'),
  });
  assert.equal(imgRes.ok, false);
  if (!imgRes.ok) assert.equal(imgRes.status, 415);

  // Valid plain text accepted
  const txtRes = validateTextbookUpload({
    fileName: 'chapter1.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Motion is change in position.', 'utf8'),
  });
  assert.equal(txtRes.ok, true);
  if (txtRes.ok) {
    assert.equal(txtRes.mimeType, 'text/plain');
    assert.equal(txtRes.ext, '.txt');
  }

  // Valid PDF accepted
  const pdfRes = validateTextbookUpload({
    fileName: 'motion.pdf',
    mimeType: 'application/pdf',
    buffer: buildMinimalTwoPagePdf(),
  });
  assert.equal(pdfRes.ok, true);
  if (pdfRes.ok) {
    assert.equal(pdfRes.mimeType, 'application/pdf');
    assert.equal(pdfRes.ext, '.pdf');
  }
});

test('chunkPages preserves page numbers, applies overlap, and enforces MAX_TEXTBOOK_CHUNKS', () => {
  const longText = Array.from({ length: 120 }, (_, i) => `Sentence number ${i} explains acceleration cleanly.`).join(' ');
  const chunks = chunkPages([{ pageNumber: 4, text: longText }], 400, 80);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => c.pageNumber === 4));
  assert.equal(chunks[0].chunkIndex, 0);
  assert.equal(chunks[1].chunkIndex, 1);

  const manyPages = Array.from({ length: MAX_TEXTBOOK_CHUNKS + 25 }, (_, i) => ({
    pageNumber: i + 1,
    text: `Page ${i + 1} content discussing thermodynamics and energy conservation.`,
  }));
  const capped = chunkPages(manyPages);
  assert.equal(capped.length, MAX_TEXTBOOK_CHUNKS);
});

test('extractPdfBuffer parses a real 2-page PDF with pdf-parse v2 preserving page numbers', async () => {
  const pdfBuffer = buildMinimalTwoPagePdf();
  const extracted = await extractPdfBuffer(pdfBuffer);
  assert.equal(extracted.pageCount, 2);
  assert.ok(extracted.chunks.length >= 2);
  assert.equal(extracted.chunks[0].pageNumber, 1);
  assert.equal(extracted.chunks[1].pageNumber, 2);
  assert.match(extracted.chunks[0].content, /Newton first law/i);
  assert.match(extracted.chunks[1].content, /mass multiplied by acceleration/i);
});

test('parseOcrExtractedText preserves explicit [PAGE N] markers and leaves unnumbered honest', () => {
  const marked = parseOcrExtractedText('[PAGE 3]\nVelocity has magnitude and direction.\n[PAGE 4]\nSpeed is scalar.');
  assert.equal(marked.pageCount, 2);
  assert.equal(marked.chunks[0].pageNumber, 3);
  assert.equal(marked.chunks[1].pageNumber, 4);

  const unmarked = parseOcrExtractedText('Some scanned paragraph without visible page labels.');
  assert.equal(unmarked.pageCount, null);
  assert.equal(unmarked.chunks[0].pageNumber, null);
});

test('toPgVectorLiteral validates 768 dimensions and rejects non-finite numbers', () => {
  const vec: number[] = Array.from({ length: 768 }, (_, i) => (i === 0 ? 0.5 : 0));
  const literal = toPgVectorLiteral(vec);
  assert.ok(literal.startsWith('[0.5,0,'));
  assert.ok(literal.endsWith(']'));

  assert.throws(() => toPgVectorLiteral([0.1, 0.2]), /768-dim/);
  const bad = [...vec];
  bad[10] = Number.NaN;
  assert.throws(() => toPgVectorLiteral(bad), /non-finite/);
});

test('validateCitations keeps only verified retrieved page numbers and drops fabricated ones', () => {
  const retrieved = [
    { pageNumber: 2, content: 'Force equals mass times acceleration.' },
    { pageNumber: 5, content: 'Every action has an equal and opposite reaction.' },
  ];
  const verified = validateCitations(
    [
      { pageNumber: 2, excerpt: 'Force equals mass times acceleration.' },
      { pageNumber: 99, excerpt: 'Hallucinated page 99 quote.' },
      { pageNumber: null, excerpt: 'Unnumbered citation when all retrieved pages are numbered.' },
      { pageNumber: 5, excerpt: 'Equal and opposite reaction.' },
    ],
    retrieved,
  );
  assert.equal(verified.length, 2);
  assert.deepEqual(
    verified.map((v) => v.pageNumber),
    [2, 5],
  );
});

test('hasSufficientEvidence gates non-summary answers honestly', () => {
  assert.equal(hasSufficientEvidence([], 'answer'), false);
  assert.equal(
    hasSufficientEvidence(
      [
        {
          chunkIndex: 0,
          pageNumber: 1,
          content: 'text',
          tokenEstimate: 5,
          semanticScore: 0.12,
          lexicalScore: 0.0,
          score: 0.09,
          matchMethod: 'hybrid_pgvector',
        },
      ],
      'answer',
    ),
    false,
  );
  assert.equal(
    hasSufficientEvidence(
      [
        {
          chunkIndex: 0,
          pageNumber: 1,
          content: 'text',
          tokenEstimate: 5,
          semanticScore: 0.61,
          lexicalScore: 0.2,
          score: 0.51,
          matchMethod: 'hybrid_pgvector',
        },
      ],
      'answer',
    ),
    true,
  );
});

test('resolveResponseLanguage supports explicit override and selected preference for textbook queries', () => {
  const explicitEn = resolveResponseLanguage({
    message: 'Explain page 2 in English please.',
    selectedLanguage: 'bho',
    bridgeLanguage: 'hi',
  });
  assert.equal(explicitEn.code, 'en');
  assert.equal(explicitEn.source, 'explicit_request');

  const explicitHi = resolveResponseLanguage({
    message: 'यह अध्याय हिंदी में समझाओ',
    selectedLanguage: 'en',
    bridgeLanguage: 'en',
  });
  assert.equal(explicitHi.code, 'hi');
  assert.equal(explicitHi.source, 'explicit_request');

  const prefBho = resolveResponseLanguage({
    message: 'Define acceleration from page 3.',
    selectedLanguage: 'bho',
    bridgeLanguage: 'hi',
  });
  assert.equal(prefBho.code, 'bho');
  assert.equal(prefBho.source, 'selected_preference');
});
