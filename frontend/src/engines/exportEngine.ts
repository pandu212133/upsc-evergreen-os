/**
 * Pro Vector A4 PDF (jsPDF), DOCX, Markdown, Apple Notes Share Sheet, and CSV exports.
 */

import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import type { DigestCluster, EvergreenNote } from '../db/database';
import type { SynthesizedNotePayload } from './aiEngine';

export interface BriefingPayload {
  date: string;
  window: '06-18' | '18-06';
  windowStartIso: string;
  windowEndIso: string;
  clusters: DigestCluster[];
  totalItems: number;
  sourcesChecked: number;
  failedSources: string[];
  detailedNotes?: Record<string, SynthesizedNotePayload>;
}

/**
 * Sanitizes rupee symbol and smart punctuation so standard PDF fonts never render tofu boxes.
 */
export function sanitizePdfText(input: string): string {
  return input
    .replace(/₹\s*/g, 'Rs. ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, ' - ')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function deduplicateConsecutiveLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (out.length === 0 || out[out.length - 1] !== trimmed) {
      out.push(trimmed);
    }
  }
  return out;
}

export function exportNotesToA4Pdf(notes: EvergreenNote[], filename = 'upsc-evergreen-capsule.pdf'): void {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      pdf.addPage();
      y = margin;
    }
  };

  const drawBanner = (title: string, subtitle: string) => {
    ensureSpace(22);
    pdf.setFillColor(15, 23, 42);
    pdf.roundedRect(margin, y, contentWidth, 16, 2, 2, 'F');
    pdf.setTextColor(248, 250, 252);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text(sanitizePdfText(title).slice(0, 82), margin + 4, y + 7);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(148, 163, 184);
    pdf.text(sanitizePdfText(subtitle).slice(0, 95), margin + 4, y + 12.5);
    pdf.setTextColor(15, 23, 42);
    y += 20;
  };

  const writeSection = (heading: string, lines: string[]) => {
    const cleanLines = deduplicateConsecutiveLines(lines.map(sanitizePdfText));
    if (cleanLines.length === 0) return;
    ensureSpace(14);
    pdf.setFillColor(241, 245, 249);
    pdf.rect(margin, y, contentWidth, 7, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 58, 138);
    pdf.text(heading, margin + 2.5, y + 5);
    y += 10;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 41, 59);

    for (const line of cleanLines) {
      const wrapped = pdf.splitTextToSize(`• ${line}`, contentWidth - 4) as string[];
      ensureSpace(wrapped.length * 4.5 + 2);
      pdf.text(wrapped, margin + 2, y);
      y += wrapped.length * 4.5 + 1.5;
    }
    y += 2;
  };

  notes.forEach((note, idx) => {
    if (idx > 0) {
      pdf.addPage();
      y = margin;
    }

    drawBanner(note.title, `${note.gsPaper} | ${note.syllabusTopic} | Updated ${note.updatedAt.slice(0, 10)}`);
    writeSection('PRELIMS LENS (KEY FACTS & BODIES)', note.prelimsFacts);

    if (note.mainsFramework.introHook) {
      writeSection('MAINS INTRO HOOK', [note.mainsFramework.introHook]);
    }
    writeSection('CORE ARGUMENTS & DIMENSIONS', note.mainsFramework.coreArguments);
    writeSection('DATA, COMMITTEES & SC CASE LAW', note.mainsFramework.dataAndCases);
    writeSection('CHALLENGES & WAY FORWARD', [
      ...note.mainsFramework.challenges,
      ...note.mainsFramework.wayForward,
    ]);
    if (note.mainsFramework.modelAnswer150) {
      writeSection('150-WORD MODEL ANSWER', [note.mainsFramework.modelAnswer150]);
    }
    writeSection('ESSAY / ETHICS VALUE-ADD', note.valueAdd);

    if (note.sources.length > 0) {
      ensureSpace(14);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(30, 58, 138);
      pdf.text('VERIFIED PRIMARY SOURCES', margin, y);
      y += 5;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      for (const src of note.sources) {
        ensureSpace(6);
        pdf.setTextColor(2, 132, 199);
        const label = sanitizePdfText(src.title || src.url).slice(0, 85);
        pdf.textWithLink(label, margin + 2, y, { url: src.url });
        y += 5;
      }
    }
  });

  // Page X of Y footers
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`UPSC Evergreen OS  |  Page ${p} of ${totalPages}`, margin, pageHeight - 8);
  }

  pdf.save(filename);
}

export function notesToMarkdown(notes: EvergreenNote[]): string {
  return notes
    .map((n) => {
      const lines = [
        `# ${n.title}`,
        `**Paper:** ${n.gsPaper} | **Topic:** ${n.syllabusTopic} | **Updated:** ${n.updatedAt.slice(0, 10)}`,
        '',
        '## Prelims Facts',
        ...n.prelimsFacts.map((f) => `- ${f}`),
        '',
        '## Mains Framework',
        `**Intro Hook:** ${n.mainsFramework.introHook}`,
        '',
        '### Core Arguments',
        ...n.mainsFramework.coreArguments.map((a) => `- ${a}`),
        '',
        '### Data, Committees & Case Law',
        ...n.mainsFramework.dataAndCases.map((d) => `- ${d}`),
        '',
        '### Challenges & Way Forward',
        ...n.mainsFramework.challenges.map((c) => `- Challenge: ${c}`),
        ...n.mainsFramework.wayForward.map((w) => `- Way Forward: ${w}`),
        '',
        '### 150-Word Model Answer',
        n.mainsFramework.modelAnswer150,
        '',
        '## Verified Sources',
        ...n.sources.map((s) => `- [${s.title}](${s.url})`),
      ];
      return lines.join('\n');
    })
    .join('\n\n---\n\n');
}

export async function exportNotesToDocx(notes: EvergreenNote[], filename = 'upsc-evergreen-notes.docx'): Promise<void> {
  const children: Paragraph[] = [];

  for (const n of notes) {
    children.push(
      new Paragraph({ text: n.title, heading: HeadingLevel.HEADING_1 }),
      new Paragraph({
        children: [
          new TextRun({ text: `${n.gsPaper} | ${n.syllabusTopic}`, bold: true }),
        ],
      }),
      new Paragraph({ text: 'Prelims Facts', heading: HeadingLevel.HEADING_2 }),
      ...n.prelimsFacts.map((f) => new Paragraph({ text: `• ${f}` })),
      new Paragraph({ text: 'Mains Framework', heading: HeadingLevel.HEADING_2 }),
      new Paragraph({ text: `Intro: ${n.mainsFramework.introHook}` }),
      ...n.mainsFramework.coreArguments.map((a) => new Paragraph({ text: `• ${a}` })),
      ...n.mainsFramework.dataAndCases.map((d) => new Paragraph({ text: `• [Data/Case] ${d}` })),
      ...n.mainsFramework.wayForward.map((w) => new Paragraph({ text: `• [Way Forward] ${w}` })),
      new Paragraph({ text: `Model Answer: ${n.mainsFramework.modelAnswer150}` })
    );
  }

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, filename);
}

export function exportNotesToCsv(notes: EvergreenNote[], filename = 'upsc-evergreen-notes.csv'): void {
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const header = ['Title', 'GS Paper', 'Syllabus Topic', 'Prelims Facts', 'Mains Intro', 'Updated At'].join(',');
  const rows = notes.map((n) =>
    [
      escape(n.title),
      escape(n.gsPaper),
      escape(n.syllabusTopic),
      escape(n.prelimsFacts.join(' | ')),
      escape(n.mainsFramework.introHook),
      escape(n.updatedAt),
    ].join(',')
  );
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, filename);
}

export async function shareToAppleNotes(note: EvergreenNote): Promise<boolean> {
  const text = notesToMarkdown([note]);
  if (typeof navigator !== 'undefined' && navigator.share) {
    await navigator.share({ title: note.title, text });
    return true;
  }
  await navigator.clipboard.writeText(text);
  return false;
}

export function exportBriefingToA4Pdf(briefing: BriefingPayload): void {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const windowLabel = briefing.window === '06-18' ? '06:00 AM - 06:00 PM IST' : '06:00 PM - 06:00 AM IST';
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      pdf.addPage();
      y = margin;
    }
  };

  pdf.setFillColor(15, 23, 42);
  pdf.roundedRect(margin, y, contentWidth, 18, 2, 2, 'F');
  pdf.setTextColor(248, 250, 252);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.text(`UPSC 12-Hour Official Briefing - ${briefing.date}`, margin + 4, y + 7.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(
    `Window: ${windowLabel} | ${briefing.totalItems} items across ${briefing.clusters.length} topics | Sources: ${briefing.sourcesChecked}`,
    margin + 4,
    y + 13.5
  );
  y += 23;

  for (const cluster of briefing.clusters) {
    ensureSpace(22);
    pdf.setFillColor(241, 245, 249);
    pdf.rect(margin, y, contentWidth, 7, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 58, 138);
    pdf.text(
      sanitizePdfText(`${cluster.gsPaper} | ${cluster.syllabusTopic} (Yield ${cluster.relevanceScore}/10)`).slice(0, 90),
      margin + 2.5,
      y + 5
    );
    y += 10;

    for (const item of cluster.items) {
      const titleLines = pdf.splitTextToSize(sanitizePdfText(item.title), contentWidth - 4) as string[];
      const sumLines = pdf.splitTextToSize(sanitizePdfText(item.summary), contentWidth - 6) as string[];
      ensureSpace((titleLines.length + sumLines.length) * 4.4 + 10);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text(titleLines, margin + 2, y);
      y += titleLines.length * 4.4 + 1;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.8);
      pdf.setTextColor(51, 65, 85);
      pdf.text(sumLines, margin + 4, y);
      y += sumLines.length * 4.2 + 1;

      pdf.setTextColor(2, 132, 199);
      pdf.setFontSize(8);
      pdf.textWithLink(sanitizePdfText(`Source: ${item.source}`), margin + 4, y, { url: item.url });
      y += 6;
    }

    const detail = briefing.detailedNotes?.[cluster.clusterId];
    if (detail) {
      const writeDetailBlock = (label: string, lines: string[]) => {
        const clean = deduplicateConsecutiveLines(lines.map(sanitizePdfText));
        if (clean.length === 0) return;
        ensureSpace(10);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.8);
        pdf.setTextColor(30, 58, 138);
        pdf.text(label, margin + 2, y);
        y += 4.5;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.6);
        pdf.setTextColor(30, 41, 59);
        for (const line of clean) {
          const wrapped = pdf.splitTextToSize(`- ${line}`, contentWidth - 6) as string[];
          ensureSpace(wrapped.length * 4.2 + 2);
          pdf.text(wrapped, margin + 4, y);
          y += wrapped.length * 4.2 + 1;
        }
      };

      writeDetailBlock('PRELIMS FACTS:', detail.prelimsFacts);
      if (detail.mainsFramework.introHook) {
        writeDetailBlock('MAINS INTRO:', [detail.mainsFramework.introHook]);
      }
      writeDetailBlock('CORE ARGUMENTS:', detail.mainsFramework.coreArguments);
      writeDetailBlock('DATA & CASES:', detail.mainsFramework.dataAndCases);
      writeDetailBlock('WAY FORWARD:', detail.mainsFramework.wayForward);
      if (detail.mainsFramework.modelAnswer150) {
        writeDetailBlock('MODEL ANSWER (150W):', [detail.mainsFramework.modelAnswer150]);
      }
    }
    y += 2;
  }

  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`UPSC Evergreen OS 12h Briefing (${briefing.date})  |  Page ${p} of ${totalPages}`, margin, pageHeight - 8);
  }

  pdf.save(`upsc-12h-briefing-${briefing.date}-${briefing.window}.pdf`);
}

export async function exportBriefingToDocx(briefing: BriefingPayload): Promise<void> {
  const windowLabel = briefing.window === '06-18' ? '06:00 AM - 06:00 PM IST' : '06:00 PM - 06:00 AM IST';
  const children: Paragraph[] = [
    new Paragraph({
      text: `UPSC 12-Hour Official Briefing (${briefing.date})`,
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Window: ${windowLabel} | ${briefing.totalItems} items | ${briefing.sourcesChecked} official/policy sources checked`,
          bold: true,
        }),
      ],
    }),
  ];

  for (const cluster of briefing.clusters) {
    children.push(
      new Paragraph({
        text: `${cluster.gsPaper} — ${cluster.syllabusTopic} (Yield ${cluster.relevanceScore}/10)`,
        heading: HeadingLevel.HEADING_2,
      })
    );
    for (const item of cluster.items) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: item.title, bold: true })],
        }),
        new Paragraph({ text: item.summary }),
        new Paragraph({ text: `Source: ${item.source} — ${item.url}` })
      );
    }
    const detail = briefing.detailedNotes?.[cluster.clusterId];
    if (detail) {
      if (detail.prelimsFacts.length > 0) {
        children.push(
          new Paragraph({ children: [new TextRun({ text: 'Prelims Facts:', bold: true })] }),
          ...detail.prelimsFacts.map((f) => new Paragraph({ text: `• ${f}` }))
        );
      }
      if (detail.mainsFramework.introHook) {
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: 'Mains Intro: ', bold: true }),
              new TextRun({ text: detail.mainsFramework.introHook }),
            ],
          })
        );
      }
      if (detail.mainsFramework.coreArguments.length > 0) {
        children.push(
          new Paragraph({ children: [new TextRun({ text: 'Core Arguments:', bold: true })] }),
          ...detail.mainsFramework.coreArguments.map((a) => new Paragraph({ text: `• ${a}` }))
        );
      }
      if (detail.mainsFramework.wayForward.length > 0) {
        children.push(
          new Paragraph({ children: [new TextRun({ text: 'Way Forward:', bold: true })] }),
          ...detail.mainsFramework.wayForward.map((w) => new Paragraph({ text: `• ${w}` }))
        );
      }
      if (detail.mainsFramework.modelAnswer150) {
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: '150-Word Model Answer: ', bold: true }),
              new TextRun({ text: detail.mainsFramework.modelAnswer150 }),
            ],
          })
        );
      }
    }
  }

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `upsc-12h-briefing-${briefing.date}-${briefing.window}.docx`);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
