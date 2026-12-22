import jsPDF from 'jspdf';
import autoTable, { type CellHookData, type UserOptions } from 'jspdf-autotable';
import type {
  MemberFinancialSummary,
  SettlementSuggestion,
  TripFinancialSummary,
} from '../domain/financialEngine';
import type {
  BudgetPlan,
  Contribution,
  Expense,
  ExpenseSplit,
  Settlement,
  Trip,
} from '../types/models';
import { formatDuration } from './routePlanner';

export type PdfAction = 'download' | 'share';

type RGB = [number, number, number];

const PALETTE = {
  navy: [13, 27, 62] as RGB,
  indigo: [30, 64, 175] as RGB,
  teal: [13, 148, 136] as RGB,
  emerald: [22, 163, 74] as RGB,
  rose: [220, 38, 38] as RGB,
  amber: [217, 119, 6] as RGB,
  slate900: [15, 23, 42] as RGB,
  slate600: [71, 85, 105] as RGB,
  slate400: [148, 163, 184] as RGB,
  slate200: [226, 232, 240] as RGB,
  slate50: [248, 250, 252] as RGB,
  white: [255, 255, 255] as RGB,
};

const PAGE_MARGIN = 14;

const COMPLEX_UNICODE_RE = /[^\u0000-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022]/;
const UNICODE_FONT_STACK =
  '"Nirmala UI", "Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", "Lohit Devanagari", "Segoe UI", system-ui, sans-serif';

function hasComplexUnicode(text: string): boolean {
  return COMPLEX_UNICODE_RE.test(text);
}

function rgbToCss(color: unknown): string {
  if (Array.isArray(color) && color.length >= 3) {
    return `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
  }
  if (typeof color === 'number') {
    return `rgb(${color}, ${color}, ${color})`;
  }
  if (typeof color === 'string') {
    return color;
  }
  return 'rgb(15, 23, 42)';
}

function renderUnicodeLinesToPng(params: {
  lines: string[];
  fontSizePt: number;
  fontStyle: string;
  colorCss: string;
  maxWidthMm: number;
  lineHeightMm: number;
  align: 'left' | 'center' | 'right';
}): { dataUrl: string; widthMm: number; heightMm: number } | null {
  if (typeof document === 'undefined') return null;
  const { lines, fontSizePt, fontStyle, colorCss, maxWidthMm, lineHeightMm, align } = params;
  const cleanLines = lines.map((l) => l.trimEnd()).filter((l) => l.length > 0);
  if (cleanLines.length === 0) return null;

  // Convert mm -> high-DPI canvas px (1pt = 0.352778mm; scale = 12 px/mm ~= 305 DPI)
  const pxPerMm = 12;
  const fontSizePx = fontSizePt * 0.352778 * pxPerMm;
  const lineHeightPx = Math.max(fontSizePx * 1.32, lineHeightMm * pxPerMm);
  const weight = fontStyle.includes('bold') ? '700' : '400';
  const style = fontStyle.includes('italic') ? 'italic' : 'normal';
  const font = `${style} ${weight} ${fontSizePx}px ${UNICODE_FONT_STACK}`;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.font = font;

  const maxLineW = Math.max(...cleanLines.map((l) => ctx.measureText(l).width), 1);
  const targetWidthPx = Math.min(
    Math.ceil(maxLineW + fontSizePx * 0.35),
    Math.max(Math.ceil(maxWidthMm * pxPerMm), 10)
  );
  // Extra vertical padding so Devanagari matras (upper & lower) never clip
  const topPadPx = fontSizePx * 0.25;
  const bottomPadPx = fontSizePx * 0.3;
  const targetHeightPx = Math.ceil(topPadPx + cleanLines.length * lineHeightPx + bottomPadPx);

  canvas.width = targetWidthPx;
  canvas.height = targetHeightPx;

  ctx.font = font;
  ctx.fillStyle = colorCss;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;

  const drawX =
    align === 'center'
      ? targetWidthPx / 2
      : align === 'right'
        ? targetWidthPx - fontSizePx * 0.12
        : fontSizePx * 0.12;

  cleanLines.forEach((line, idx) => {
    const drawY = topPadPx + lineHeightPx * (idx + 0.5);
    ctx.fillText(line, drawX, drawY, Math.max(targetWidthPx - fontSizePx * 0.24, 1));
  });

  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthMm: targetWidthPx / pxPerMm,
    heightMm: targetHeightPx / pxPerMm,
  };
}

function drawSmartText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  options?: {
    fontSizePt?: number;
    fontStyle?: 'normal' | 'bold' | 'italic';
    color?: RGB;
    maxWidth?: number;
    align?: 'left' | 'center' | 'right';
  }
): void {
  const fontSizePt = options?.fontSizePt ?? doc.getFontSize();
  const fontStyle = options?.fontStyle ?? 'normal';
  const color = options?.color ?? PALETTE.slate900;
  const align = options?.align ?? 'left';
  const maxWidth = options?.maxWidth ?? doc.internal.pageSize.getWidth() - PAGE_MARGIN * 2;

  if (!hasComplexUnicode(text)) {
    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSizePt);
    doc.setTextColor(...color);
    doc.text(text, x, y, { maxWidth, align });
    return;
  }

  const lineHeightMm = fontSizePt * 0.352778 * 1.3;
  const rendered = renderUnicodeLinesToPng({
    lines: [text],
    fontSizePt,
    fontStyle,
    colorCss: rgbToCss(color),
    maxWidthMm: maxWidth,
    lineHeightMm,
    align,
  });
  if (!rendered) {
    doc.text(text, x, y, { maxWidth, align });
    return;
  }
  const drawX =
    align === 'center'
      ? x - rendered.widthMm / 2
      : align === 'right'
        ? x - rendered.widthMm
        : x;
  const drawY = y - rendered.heightMm * 0.68;
  doc.addImage(rendered.dataUrl, 'PNG', drawX, drawY, rendered.widthMm, rendered.heightMm);
}

function autoTableUnicode(doc: jsPDF, options: UserOptions): void {
  const savedTexts = new Map<string, { lines: string[]; styles: Record<string, unknown> }>();
  const origWillDraw = options.willDrawCell;
  const origDidDraw = options.didDrawCell;

  const cellKey = (data: CellHookData) =>
    `${data.section}:${data.row.index}:${data.column.index}`;

  autoTable(doc, {
    ...options,
    willDrawCell: (data) => {
      if (origWillDraw) origWillDraw(data);
      const rawLines = Array.isArray(data.cell.text)
        ? data.cell.text.map((t) => String(t))
        : data.cell.text
          ? [String(data.cell.text)]
          : [];
      const joined = rawLines.join(' ');
      if (joined && hasComplexUnicode(joined)) {
        savedTexts.set(cellKey(data), {
          lines: rawLines,
          styles: {
            fontSize: data.cell.styles.fontSize,
            fontStyle: data.cell.styles.fontStyle,
            textColor: data.cell.styles.textColor,
            halign: data.cell.styles.halign,
            valign: data.cell.styles.valign,
          },
        });
        data.cell.text = [];
      }
    },
    didDrawCell: (data) => {
      const saved = savedTexts.get(cellKey(data));
      if (saved) {
        const padLeft = data.cell.padding('left');
        const padRight = data.cell.padding('right');
        const padTop = data.cell.padding('top');
        const padBottom = data.cell.padding('bottom');
        const innerW = Math.max(data.cell.width - padLeft - padRight, 4);
        const innerH = Math.max(data.cell.height - padTop - padBottom, 3);
        const fontSizePt = Number(saved.styles.fontSize ?? 9);
        const fontStyle = String(saved.styles.fontStyle ?? 'normal');
        const colorCss = rgbToCss(saved.styles.textColor);
        const rawAlign = String(saved.styles.halign ?? 'left');
        const align: 'left' | 'center' | 'right' =
          rawAlign === 'center' || rawAlign === 'right' ? rawAlign : 'left';
        const lineHeightMm = Math.max(fontSizePt * 0.352778 * 1.25, innerH / Math.max(saved.lines.length, 1));

        const rendered = renderUnicodeLinesToPng({
          lines: saved.lines,
          fontSizePt,
          fontStyle,
          colorCss,
          maxWidthMm: innerW,
          lineHeightMm: Math.min(lineHeightMm, innerH),
          align,
        });

        if (rendered) {
          const drawW = Math.min(rendered.widthMm, innerW);
          const drawH = Math.min(rendered.heightMm, innerH + 1.2);
          const drawX =
            align === 'center'
              ? data.cell.x + padLeft + (innerW - drawW) / 2
              : align === 'right'
                ? data.cell.x + data.cell.width - padRight - drawW
                : data.cell.x + padLeft;
          const valign = String(saved.styles.valign ?? 'middle');
          const drawY =
            valign === 'top'
              ? data.cell.y + padTop
              : valign === 'bottom'
                ? data.cell.y + data.cell.height - padBottom - drawH
                : data.cell.y + (data.cell.height - drawH) / 2;

          doc.addImage(rendered.dataUrl, 'PNG', drawX, drawY, drawW, drawH);
        }
      }
      if (origDidDraw) origDidDraw(data);
    },
  });
}

function fmtDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getIncludedSplits(list: ExpenseSplit[]): ExpenseSplit[] {
  return list.filter((x) => !x.isDeleted && x.sharePaise > 0);
}

function formatSplitNamesTwoPerLine(names: string[]): string {
  if (names.length === 0) return '-';
  const lines: string[] = [];
  for (let i = 0; i < names.length; i += 2) {
    lines.push(names.slice(i, i + 2).join(', '));
  }
  return lines.join('\n');
}

function pdfCurrencyPrefix(code: string): string {
  const upper = code.toUpperCase();
  const map: Record<string, string> = {
    INR: 'Rs. ',
    USD: '$',
    EUR: 'EUR ',
    GBP: 'GBP ',
    JPY: 'JPY ',
    AED: 'AED ',
    SGD: 'S$',
    THB: 'THB ',
  };
  return map[upper] ?? `${upper} `;
}

/// Formats integer paise using ASCII-only characters so jsPDF built-in fonts
/// render crisp, evenly spaced digits without Unicode glyph distortion.
function fmtPdfMoney(paise: number, currency = 'INR'): string {
  const isNeg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  const locale = currency.toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
  const majorStr = major.toLocaleString(locale);
  const prefix = pdfCurrencyPrefix(currency);
  const sign = isNeg ? '-' : '';
  if (minor === 0) return `${sign}${prefix}${majorStr}`;
  return `${sign}${prefix}${majorStr}.${String(minor).padStart(2, '0')}`;
}

function ensureSpace(doc: jsPDF, y: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + neededHeight > pageHeight - 18) {
    doc.addPage();
    return 18;
  }
  return y;
}

function addHeaderBanner(
  doc: jsPDF,
  kicker: string,
  title: string,
  subtitle: string,
  badgeText?: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Deep navy header background
  doc.setFillColor(...PALETTE.navy);
  doc.rect(0, 0, pageWidth, 34, 'F');

  // Vibrant teal bottom accent bar
  doc.setFillColor(...PALETTE.teal);
  doc.rect(0, 34, pageWidth, 2, 'F');

  // Brand monogram badge ("TX")
  doc.setFillColor(...PALETTE.teal);
  doc.roundedRect(PAGE_MARGIN, 8, 12, 12, 2.5, 2.5, 'F');
  doc.setTextColor(...PALETTE.white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('TX', PAGE_MARGIN + 6, 15.8, { align: 'center' });

  // Kicker label
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(94, 234, 212);
  doc.text(kicker.toUpperCase(), PAGE_MARGIN + 16, 11.5);

  // Main Title
  drawSmartText(doc, title, PAGE_MARGIN + 16, 18.5, {
    fontSizePt: 15,
    fontStyle: 'bold',
    color: PALETTE.white,
    maxWidth: pageWidth - 82,
  });

  // Subtitle
  drawSmartText(doc, subtitle, PAGE_MARGIN, 28, {
    fontSizePt: 8.5,
    fontStyle: 'normal',
    color: [203, 213, 225],
    maxWidth: pageWidth - 70,
  });

  // Right-side generated date + optional status pill
  const rightX = pageWidth - PAGE_MARGIN;
  if (badgeText) {
    const pillW = Math.max(24, doc.getTextWidth(badgeText) + 8);
    doc.setFillColor(30, 58, 138);
    doc.roundedRect(rightX - pillW, 7.5, pillW, 6.5, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(191, 219, 254);
    doc.text(badgeText, rightX - pillW / 2, 11.9, { align: 'center' });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Generated ${fmtDate(Date.now())}`, rightX, 28, { align: 'right' });

  doc.setTextColor(...PALETTE.slate900);
  return 42;
}

interface KpiCard {
  label: string;
  value: string;
  accent: RGB;
  valueColor?: RGB;
}

function drawKpiCards(doc: jsPDF, y: number, cards: KpiCard[]): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const gap = 4;
  const totalWidth = pageWidth - PAGE_MARGIN * 2;
  const cardWidth = (totalWidth - gap * (cards.length - 1)) / cards.length;
  const cardHeight = 19;

  cards.forEach((card, idx) => {
    const x = PAGE_MARGIN + idx * (cardWidth + gap);

    // Card background + border
    doc.setFillColor(...PALETTE.slate50);
    doc.setDrawColor(...PALETTE.slate200);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardWidth, cardHeight, 2.2, 2.2, 'FD');

    // Top accent strip
    doc.setFillColor(...card.accent);
    doc.roundedRect(x, y, cardWidth, 2, 1, 1, 'F');

    // Label
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...PALETTE.slate600);
    doc.text(card.label.toUpperCase(), x + 3.5, y + 7);

    // Value
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...(card.valueColor ?? PALETTE.slate900));
    doc.text(card.value, x + 3.5, y + 14.5, { maxWidth: cardWidth - 7 });
  });

  doc.setTextColor(...PALETTE.slate900);
  return y + cardHeight + 8;
}

function addSectionTitle(
  doc: jsPDF,
  text: string,
  y: number,
  accent: RGB = PALETTE.teal,
  minSpace = 42
): number {
  const safeY = ensureSpace(doc, y, minSpace);
  const pageWidth = doc.internal.pageSize.getWidth();

  // Left vertical accent pill
  doc.setFillColor(...accent);
  doc.roundedRect(PAGE_MARGIN, safeY - 3.8, 2.2, 5.2, 0.8, 0.8, 'F');

  // Section title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...PALETTE.navy);
  doc.text(text, PAGE_MARGIN + 4.5, safeY);

  // Subtle horizontal divider rule
  const titleWidth = doc.getTextWidth(text);
  const lineStart = PAGE_MARGIN + 4.5 + titleWidth + 4;
  if (lineStart < pageWidth - PAGE_MARGIN) {
    doc.setDrawColor(...PALETTE.slate200);
    doc.setLineWidth(0.3);
    doc.line(lineStart, safeY - 1.2, pageWidth - PAGE_MARGIN, safeY - 1.2);
  }

  return safeY + 4;
}

function baseTableStyles(
  headColor: RGB,
  rightAlignCols: number[] = [],
  extraDidParseCell?: (data: CellHookData) => void
) {
  return {
    theme: 'plain' as const,
    rowPageBreak: 'avoid' as const,
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN, bottom: 18 },
    headStyles: {
      fillColor: headColor,
      textColor: PALETTE.white,
      fontStyle: 'bold' as const,
      fontSize: 8.5,
      cellPadding: { top: 3.2, right: 3.5, bottom: 3.2, left: 3.5 },
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: PALETTE.slate900,
      cellPadding: { top: 3, right: 3.5, bottom: 3, left: 3.5 },
      lineColor: PALETTE.slate200,
      lineWidth: 0.2,
    },
    alternateRowStyles: {
      fillColor: PALETTE.slate50,
    },
    didParseCell: (data: CellHookData) => {
      if (rightAlignCols.includes(data.column.index)) {
        data.cell.styles.halign = 'right';
      }
      extraDidParseCell?.(data);
    },
  };
}

function addPageFooters(doc: jsPDF): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...PALETTE.slate200);
    doc.setLineWidth(0.3);
    doc.line(PAGE_MARGIN, pageHeight - 13, pageWidth - PAGE_MARGIN, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...PALETTE.slate400);
    doc.text(
      'Trip Xpense  |  Plan Together. Spend Smarter. Settle Easier.  |  Created by Dhananjay Ranate',
      PAGE_MARGIN,
      pageHeight - 8
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...PALETTE.slate600);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - PAGE_MARGIN, pageHeight - 8, {
      align: 'right',
    });
  }
}

function lastY(doc: jsPDF): number {
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

async function deliverPdf(doc: jsPDF, filename: string, action: PdfAction): Promise<void> {
  if (action === 'download') {
    doc.save(filename);
    return;
  }
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });
  if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ title: filename, text: 'Trip Xpense PDF Report', files: [file] });
      return;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
    }
  }
  doc.save(filename);
}

export async function exportCompleteTripPdf(params: {
  trip: Trip;
  summary: TripFinancialSummary;
  members: MemberFinancialSummary[];
  contributions: Contribution[];
  expenses: Expense[];
  splits?: ExpenseSplit[];
  settlements: Settlement[];
  suggestions: SettlementSuggestion[];
  action?: PdfAction;
}): Promise<void> {
  const {
    trip,
    summary,
    members,
    contributions,
    expenses,
    splits = [],
    suggestions,
    action = 'download',
  } = params;
  const cur = trip.currency;
  const memberNameById = Object.fromEntries(members.map((m) => [m.memberId, m.fullName]));
  const splitsByExpenseId = new Map<string, ExpenseSplit[]>();
  for (const s of splits) {
    const arr = splitsByExpenseId.get(s.expenseId) ?? [];
    arr.push(s);
    splitsByExpenseId.set(s.expenseId, arr);
  }
  const hasAnySplits = splits.length > 0;

  const doc = new jsPDF();
  let y = addHeaderBanner(
    doc,
    'Trip Expense Report',
    trip.name,
    `${trip.destination ? `${trip.destination}  |  ` : ''}${fmtDate(trip.startDate)} - ${fmtDate(trip.endDate)}  |  ${members.length} Members`,
    trip.status.toUpperCase()
  );

  y = drawKpiCards(doc, y, [
    {
      label: 'Total Contributed',
      value: fmtPdfMoney(summary.totalContributionsPaise, cur),
      accent: PALETTE.navy,
    },
    {
      label: 'Total Spent',
      value: fmtPdfMoney(summary.totalExpensesPaise, cur),
      accent: PALETTE.indigo,
    },
    {
      label: 'Remaining Fund',
      value: fmtPdfMoney(summary.remainingGroupFundPaise, cur),
      accent: PALETTE.teal,
      valueColor: summary.remainingGroupFundPaise >= 0 ? PALETTE.teal : PALETTE.rose,
    },
  ]);

  y = addSectionTitle(doc, 'Group Fund & Balance Breakdown', y, PALETTE.navy);
  const groupFundRows: string[][] = [
    ['Total Contributions', fmtPdfMoney(summary.totalContributionsPaise, cur)],
    ['Total Expenses', fmtPdfMoney(summary.totalExpensesPaise, cur)],
  ];
  if (summary.commonFundExpensesPaise > 0) {
    groupFundRows.push([
      '   - Paid from Common Fund',
      fmtPdfMoney(summary.commonFundExpensesPaise, cur),
    ]);
  }
  if (summary.personalMemberExpensesPaise > 0) {
    groupFundRows.push([
      '   - Paid Personally by Members',
      fmtPdfMoney(summary.personalMemberExpensesPaise, cur),
    ]);
  }
  if (summary.availableCommonCashPaise !== 0) {
    groupFundRows.push([
      'Available Common Cash',
      fmtPdfMoney(summary.availableCommonCashPaise, cur),
    ]);
  }
  if (summary.availableCommonOnlinePaise !== 0) {
    groupFundRows.push([
      'Available Common Online',
      fmtPdfMoney(summary.availableCommonOnlinePaise, cur),
    ]);
  }
  groupFundRows.push([
    'Remaining Group Fund',
    fmtPdfMoney(summary.remainingGroupFundPaise, cur),
  ]);

  autoTableUnicode(doc, {
    ...baseTableStyles(PALETTE.navy, [1]),
    startY: y,
    head: [['Group Fund Metric', 'Amount']],
    body: groupFundRows,
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold', cellWidth: 48 } },
  });

  y = addSectionTitle(doc, 'Member-wise Financial Summary', lastY(doc) + 9, PALETTE.indigo);
  autoTableUnicode(doc, {
    ...baseTableStyles(PALETTE.indigo, [1, 2, 3, 4], (data) => {
      if (data.section === 'body' && data.column.index === 4) {
        const text = String(data.cell.raw ?? '');
        data.cell.styles.textColor = text.startsWith('Receive') ? PALETTE.emerald : PALETTE.rose;
      }
    }),
    startY: y,
    head: [['Member', 'Contributed', 'Personal Paid', 'Expense Share', 'Net Balance']],
    body: members.map((m) => [
      m.fullName,
      fmtPdfMoney(m.totalContributionPaise, cur),
      fmtPdfMoney(m.personalPaymentsMadePaise, cur),
      fmtPdfMoney(m.totalExpenseSharePaise, cur),
      m.netBalancePaise >= 0
        ? `Receive ${fmtPdfMoney(m.netBalancePaise, cur)}`
        : `Pay ${fmtPdfMoney(-m.netBalancePaise, cur)}`,
    ]),
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  if (contributions.length > 0) {
    y = addSectionTitle(doc, `Contributions (${contributions.length})`, lastY(doc) + 9, PALETTE.teal);
    autoTableUnicode(doc, {
      ...baseTableStyles(PALETTE.teal, [4]),
      startY: y,
      head: [['Date', 'Member', 'Method', 'Description', 'Amount']],
      body: contributions.map((c) => [
        fmtDate(c.contributedAt),
        memberNameById[c.memberId] ?? 'Member',
        c.paymentMethod.toUpperCase(),
        c.description || '-',
        fmtPdfMoney(c.amountPaise, cur),
      ]),
      columnStyles: {
        1: { fontStyle: 'bold' },
        4: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  if (expenses.length > 0) {
    y = addSectionTitle(doc, `Expenses (${expenses.length})`, lastY(doc) + 9, PALETTE.navy);
    if (hasAnySplits) {
      autoTableUnicode(doc, {
        ...baseTableStyles(PALETTE.navy, [4, 6]),
        startY: y,
        head: [['Date', 'Title', 'Paid By', 'Method', 'Total Bill', 'Split With', 'Amount']],
        body: expenses.map((e) => {
          const includedSplits = getIncludedSplits(splitsByExpenseId.get(e.id) ?? []);
          const splitNames = formatSplitNamesTwoPerLine(
            includedSplits.map((s) => memberNameById[s.memberId] ?? 'Member')
          );
          const totalBillText =
            includedSplits.length > 0
              ? `${fmtPdfMoney(e.amountPaise, cur)} / ${includedSplits.length}`
              : fmtPdfMoney(e.amountPaise, cur);
          const amountText = fmtPdfMoney(e.amountPaise, cur);
          return [
            fmtDate(e.expenseDate),
            e.title,
            e.paymentSource === 'common_fund'
              ? 'Common Fund'
              : (memberNameById[e.paidByMemberId ?? ''] ?? 'Personal'),
            e.paymentMethod.toUpperCase(),
            totalBillText,
            splitNames,
            amountText,
          ];
        }),
        columnStyles: {
          0: { cellWidth: 25 },
          1: { fontStyle: 'bold' },
          2: { cellWidth: 23 },
          3: { cellWidth: 20 },
          4: { halign: 'right', cellWidth: 25 },
          5: { cellWidth: 34 },
          6: { halign: 'right', fontStyle: 'bold', cellWidth: 21 },
        },
      });
    } else {
      autoTableUnicode(doc, {
        ...baseTableStyles(PALETTE.navy, [4]),
        startY: y,
        head: [['Date', 'Title', 'Paid By', 'Method', 'Amount']],
        body: expenses.map((e) => [
          fmtDate(e.expenseDate),
          e.title,
          e.paymentSource === 'common_fund'
            ? 'Common Fund'
            : (memberNameById[e.paidByMemberId ?? ''] ?? 'Personal'),
          e.paymentMethod.toUpperCase(),
          fmtPdfMoney(e.amountPaise, cur),
        ]),
        columnStyles: {
          1: { fontStyle: 'bold' },
          4: { halign: 'right', fontStyle: 'bold' },
        },
      });
    }
  }

  if (suggestions.length > 0) {
    y = addSectionTitle(doc, 'Suggested Settlements', lastY(doc) + 9, PALETTE.emerald);
    autoTableUnicode(doc, {
      ...baseTableStyles(PALETTE.emerald, [3]),
      startY: y,
      head: [['From (Payer)', '', 'To (Receiver)', 'Amount']],
      body: suggestions.map((s) => [
        s.fromMemberName,
        '->',
        s.toMemberName,
        fmtPdfMoney(s.amountPaise, cur),
      ]),
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'center', cellWidth: 12, textColor: PALETTE.slate400 },
        2: { fontStyle: 'bold' },
        3: { halign: 'right', fontStyle: 'bold', textColor: PALETTE.emerald },
      },
    });
  }

  addPageFooters(doc);
  await deliverPdf(doc, `${trip.name.replace(/\s+/g, '_')}_Report.pdf`, action);
}

export async function exportMemberPdf(params: {
  trip: Trip;
  member: MemberFinancialSummary;
  contributions: Contribution[];
  splits: ExpenseSplit[];
  allSplits?: ExpenseSplit[];
  memberNameById?: Record<string, string>;
  expenseById: Record<string, Expense>;
  action?: PdfAction;
}): Promise<void> {
  const {
    trip,
    member,
    contributions,
    splits,
    allSplits,
    memberNameById,
    expenseById,
    action = 'download',
  } = params;
  const cur = trip.currency;
  const splitSource = allSplits ?? splits;
  const splitsByExpenseId = new Map<string, ExpenseSplit[]>();
  for (const s of splitSource) {
    const arr = splitsByExpenseId.get(s.expenseId) ?? [];
    arr.push(s);
    splitsByExpenseId.set(s.expenseId, arr);
  }
  const hasSplitNames = Boolean(memberNameById && splitSource.length > 0);
  const doc = new jsPDF();

  const isPositive = member.netBalancePaise >= 0;
  let y = addHeaderBanner(
    doc,
    'Member Account Statement',
    member.fullName,
    `Trip: ${trip.name}${trip.destination ? ` (${trip.destination})` : ''}  |  ${fmtDate(trip.startDate)} - ${fmtDate(trip.endDate)}`,
    member.role.toUpperCase()
  );

  y = drawKpiCards(doc, y, [
    {
      label: 'Total Contributed',
      value: fmtPdfMoney(member.totalContributionPaise, cur),
      accent: PALETTE.navy,
    },
    {
      label: 'Personal Paid',
      value: fmtPdfMoney(member.personalPaymentsMadePaise, cur),
      accent: PALETTE.indigo,
    },
    {
      label: 'Expense Share',
      value: fmtPdfMoney(member.totalExpenseSharePaise, cur),
      accent: PALETTE.amber,
    },
    {
      label: isPositive ? 'To Receive' : 'To Pay',
      value: isPositive
        ? fmtPdfMoney(member.amountToReceivePaise, cur)
        : fmtPdfMoney(member.amountToPayPaise, cur),
      accent: isPositive ? PALETTE.emerald : PALETTE.rose,
      valueColor: isPositive ? PALETTE.emerald : PALETTE.rose,
    },
  ]);

  y = addSectionTitle(doc, 'Account Summary', y, PALETTE.navy);
  const accountRows: string[][] = [];
  if (member.extraContributionPaise > 0) {
    accountRows.push([
      'Initial Contribution',
      fmtPdfMoney(member.initialContributionPaise, cur),
    ]);
    accountRows.push([
      'Extra Contributions',
      fmtPdfMoney(member.extraContributionPaise, cur),
    ]);
  }
  accountRows.push(['Total Contribution', fmtPdfMoney(member.totalContributionPaise, cur)]);
  if (member.personalPaymentsMadePaise > 0) {
    accountRows.push([
      'Personal Payments Made',
      fmtPdfMoney(member.personalPaymentsMadePaise, cur),
    ]);
  }
  accountRows.push(['Total Expense Share', fmtPdfMoney(member.totalExpenseSharePaise, cur)]);
  accountRows.push(['Remaining Budget', fmtPdfMoney(member.remainingBudgetPaise, cur)]);
  accountRows.push([
    `Settlement Status (${member.settlementStatus.toUpperCase()})`,
    isPositive
      ? `Receive ${fmtPdfMoney(member.amountToReceivePaise, cur)}`
      : `Pay ${fmtPdfMoney(member.amountToPayPaise, cur)}`,
  ]);

  autoTableUnicode(doc, {
    ...baseTableStyles(PALETTE.navy, [1], (data) => {
      if (
        data.section === 'body' &&
        data.row.index === accountRows.length - 1 &&
        data.column.index === 1
      ) {
        data.cell.styles.textColor = isPositive ? PALETTE.emerald : PALETTE.rose;
      }
    }),
    startY: y,
    head: [['Metric', 'Amount']],
    body: accountRows,
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold', cellWidth: 48 } },
  });

  if (contributions.length > 0) {
    y = addSectionTitle(doc, `Contribution History (${contributions.length})`, lastY(doc) + 9, PALETTE.teal);
    autoTableUnicode(doc, {
      ...baseTableStyles(PALETTE.teal, [3]),
      startY: y,
      head: [['Date', 'Method', 'Description', 'Amount']],
      body: contributions.map((c) => [
        fmtDate(c.contributedAt),
        c.paymentMethod.toUpperCase(),
        c.description || '-',
        fmtPdfMoney(c.amountPaise, cur),
      ]),
      columnStyles: { 3: { halign: 'right', fontStyle: 'bold' } },
    });
  }

  const activeExpenses = Object.values(expenseById)
    .filter((e) => !e.isDeleted)
    .sort((a, b) => a.expenseDate - b.expenseDate);

  const memberShareByExpenseId = new Map<string, number>();
  for (const s of splits) {
    if (s.isDeleted) continue;
    memberShareByExpenseId.set(
      s.expenseId,
      (memberShareByExpenseId.get(s.expenseId) ?? 0) + s.sharePaise
    );
  }

  if (activeExpenses.length > 0) {
    y = addSectionTitle(doc, `Expense Share Breakdown (${activeExpenses.length})`, lastY(doc) + 9, PALETTE.indigo);
    if (hasSplitNames && memberNameById) {
      autoTableUnicode(doc, {
        ...baseTableStyles(PALETTE.indigo, [2, 4]),
        startY: y,
        head: [['Date', 'Expense', 'Total Bill', 'Split With', 'Your Share']],
        body: activeExpenses.map((exp) => {
          const includedSplits = getIncludedSplits(splitsByExpenseId.get(exp.id) ?? []);
          const splitNames = formatSplitNamesTwoPerLine(
            includedSplits.map((x) => memberNameById[x.memberId] ?? 'Member')
          );
          const totalBillText =
            includedSplits.length > 0
              ? `${fmtPdfMoney(exp.amountPaise, cur)} / ${includedSplits.length}`
              : fmtPdfMoney(exp.amountPaise, cur);
          const myShare = memberShareByExpenseId.get(exp.id) ?? 0;
          return [
            fmtDate(exp.expenseDate),
            exp.title,
            totalBillText,
            splitNames,
            fmtPdfMoney(myShare, cur),
          ];
        }),
        columnStyles: {
          0: { cellWidth: 24 },
          1: { fontStyle: 'bold' },
          2: { halign: 'right', cellWidth: 28 },
          3: { cellWidth: 42 },
          4: { halign: 'right', fontStyle: 'bold', cellWidth: 24 },
        },
      });
    } else {
      autoTableUnicode(doc, {
        ...baseTableStyles(PALETTE.indigo, [2, 3]),
        startY: y,
        head: [['Date', 'Expense', 'Total Bill', 'Your Share']],
        body: activeExpenses.map((exp) => {
          const includedSplits = getIncludedSplits(splitsByExpenseId.get(exp.id) ?? []);
          const totalBillText =
            includedSplits.length > 0
              ? `${fmtPdfMoney(exp.amountPaise, cur)} / ${includedSplits.length}`
              : fmtPdfMoney(exp.amountPaise, cur);
          const myShare = memberShareByExpenseId.get(exp.id) ?? 0;
          return [
            fmtDate(exp.expenseDate),
            exp.title,
            totalBillText,
            fmtPdfMoney(myShare, cur),
          ];
        }),
        columnStyles: {
          1: { fontStyle: 'bold' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
        },
      });
    }
  }

  addPageFooters(doc);
  await deliverPdf(doc, `${member.fullName.replace(/\s+/g, '_')}_Statement.pdf`, action);
}

export async function exportBudgetPlanPdf(params: {
  plan: BudgetPlan;
  action?: PdfAction;
}): Promise<void> {
  const { plan, action = 'download' } = params;
  const cur = plan.currency;
  const peopleCount = Math.max(1, plan.memberNames.length);

  const calc = (n: number) => {
    const safeN = Math.max(1, n);
    let total = 0;
    for (const it of plan.items) {
      total += it.isPerPerson ? it.amountPaise * safeN : it.amountPaise;
    }
    return { n: safeN, totalPaise: total, perHeadPaise: Math.round(total / safeN) };
  };

  const currEst = calc(peopleCount);
  const minusOne = peopleCount > 1 ? calc(peopleCount - 1) : null;
  const plusOne = calc(peopleCount + 1);

  const doc = new jsPDF();
  let y = addHeaderBanner(
    doc,
    'Tentative Budget Plan',
    plan.tripName,
    `Estimated Cost & Split Forecast  |  ${peopleCount} Planned Members`,
    'ESTIMATE'
  );

  y = drawKpiCards(doc, y, [
    {
      label: 'Total Estimated Budget',
      value: fmtPdfMoney(currEst.totalPaise, cur),
      accent: PALETTE.navy,
    },
    {
      label: `Per Head (${currEst.n} Persons)`,
      value: fmtPdfMoney(currEst.perHeadPaise, cur),
      accent: PALETTE.teal,
      valueColor: PALETTE.teal,
    },
    {
      label: 'Planned Items',
      value: `${plan.items.length} Items`,
      accent: PALETTE.indigo,
    },
  ]);

  y = addSectionTitle(doc, 'Headcount Sensitivity Estimate', y, PALETTE.navy);
  const summaryRows: string[][] = [
    [`Current Plan (${currEst.n} Persons)`, fmtPdfMoney(currEst.perHeadPaise, cur), fmtPdfMoney(currEst.totalPaise, cur)],
  ];
  if (minusOne) {
    summaryRows.push([
      `If ${minusOne.n} Persons (-1)`,
      fmtPdfMoney(minusOne.perHeadPaise, cur),
      fmtPdfMoney(minusOne.totalPaise, cur),
    ]);
  }
  summaryRows.push([
    `If ${plusOne.n} Persons (+1)`,
    fmtPdfMoney(plusOne.perHeadPaise, cur),
    fmtPdfMoney(plusOne.totalPaise, cur),
  ]);

  autoTableUnicode(doc, {
    ...baseTableStyles(PALETTE.navy, [1, 2]),
    startY: y,
    head: [['Scenario', 'Per Head', 'Total Budget']],
    body: summaryRows,
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'right', fontStyle: 'bold', textColor: PALETTE.teal },
      2: { halign: 'right', fontStyle: 'bold' },
    },
  });

  if (plan.items.length > 0) {
    y = addSectionTitle(doc, `Planned Expense Items (${plan.items.length})`, lastY(doc) + 9, PALETTE.teal);
    autoTableUnicode(doc, {
      ...baseTableStyles(PALETTE.teal, [2]),
      startY: y,
      head: [['Item', 'Pricing Type', 'Effective Amount']],
      body: plan.items.map((it) => {
        const eff = it.isPerPerson ? it.amountPaise * peopleCount : it.amountPaise;
        return [
          it.title,
          it.isPerPerson ? `Per Person (${fmtPdfMoney(it.amountPaise, cur)} x ${peopleCount})` : 'Fixed Group',
          fmtPdfMoney(eff, cur),
        ];
      }),
      columnStyles: {
        0: { fontStyle: 'bold' },
        2: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  y = addSectionTitle(doc, `Member-wise Per Head Share (${peopleCount})`, lastY(doc) + 9, PALETTE.indigo);
  autoTableUnicode(doc, {
    ...baseTableStyles(PALETTE.indigo, [1]),
    startY: y,
    head: [['Member', 'Estimated Share']],
    body: plan.memberNames.map((m) => [m, fmtPdfMoney(currEst.perHeadPaise, cur)]),
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'right', fontStyle: 'bold', cellWidth: 48 },
    },
  });

  if (plan.routePlan) {
    const rp = plan.routePlan;
    y = addSectionTitle(doc, 'Optimized Route & Petrol Estimate', lastY(doc) + 9, PALETTE.navy);
    autoTableUnicode(doc, {
      ...baseTableStyles(PALETTE.navy, [1]),
      startY: y,
      head: [['Route Leg / Metric', 'Distance & Estimate']],
      body: [
        ...rp.legs.map((l, i) => [
          `${i + 1}. ${l.from} -> ${l.to}`,
          `${l.distanceKm} km (${formatDuration(l.durationMinutes)})`,
        ]),
        ['Total Distance & Time', `${rp.totalDistanceKm} km (${formatDuration(rp.totalDurationMinutes)})`],
        ['Estimated Petrol', `${rp.estimatedFuelLiters} L (${fmtPdfMoney(rp.estimatedPetrolPaise, cur)})`],
        [
          `Toll Plazas (${rp.tollPlazas?.length ?? 0})`,
          rp.tollPlazas && rp.tollPlazas.length > 0
            ? `${rp.tollPlazas.map((t) => t.name).join(', ')} (Est. ${fmtPdfMoney(rp.estimatedTollPaise ?? 0, cur)})`
            : 'None detected',
        ],
      ],
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  addPageFooters(doc);
  await deliverPdf(doc, `${plan.tripName.replace(/\s+/g, '_')}_Budget_Plan.pdf`, action);
}
