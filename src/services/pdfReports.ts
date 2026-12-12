import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  MemberFinancialSummary,
  SettlementSuggestion,
  TripFinancialSummary,
} from '../domain/financialEngine';
import type { Contribution, Expense, ExpenseSplit, Settlement, Trip } from '../types/models';

export type PdfAction = 'download' | 'share';

function fmtDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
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

function addHeaderBanner(doc: jsPDF, title: string, subtitle: string): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(13, 27, 62);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(title, 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(subtitle, 14, 19);

  const generated = `Generated: ${fmtDate(Date.now())}`;
  doc.text(generated, pageWidth - 14, 19, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  return 36;
}

function addSectionTitle(doc: jsPDF, text: string, y: number): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(13, 27, 62);
  doc.text(text, 14, y);
  return y + 3;
}

function addPageFooters(doc: jsPDF): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Trip Xpense - Plan Together. Spend Smarter. Settle Easier.   |   Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' }
    );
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
  settlements: Settlement[];
  suggestions: SettlementSuggestion[];
  action?: PdfAction;
}): Promise<void> {
  const { trip, summary, members, contributions, expenses, suggestions, action = 'download' } =
    params;
  const cur = trip.currency;
  const memberNameById = Object.fromEntries(members.map((m) => [m.memberId, m.fullName]));

  const doc = new jsPDF();
  let y = addHeaderBanner(
    doc,
    `Trip Xpense - ${trip.name}`,
    `Destination: ${trip.destination}  |  ${fmtDate(trip.startDate)} to ${fmtDate(trip.endDate)}  |  Status: ${trip.status.toUpperCase()}`
  );

  y = addSectionTitle(doc, 'Group Fund & Balance Summary', y);
  autoTable(doc, {
    startY: y,
    head: [['Group Fund Metric', 'Amount']],
    body: [
      ['Total Contributions', fmtPdfMoney(summary.totalContributionsPaise, cur)],
      ['Total Expenses', fmtPdfMoney(summary.totalExpensesPaise, cur)],
      ['  - Paid from Common Fund', fmtPdfMoney(summary.commonFundExpensesPaise, cur)],
      ['  - Paid Personally by Members', fmtPdfMoney(summary.personalMemberExpensesPaise, cur)],
      ['Available Common Cash', fmtPdfMoney(summary.availableCommonCashPaise, cur)],
      ['Available Common Online', fmtPdfMoney(summary.availableCommonOnlinePaise, cur)],
      ['Remaining Group Fund', fmtPdfMoney(summary.remainingGroupFundPaise, cur)],
      ['Reconciliation Status', summary.isReconciled ? 'RECONCILED' : 'DISCREPANCY'],
    ],
    theme: 'striped',
    headStyles: { fillColor: [13, 27, 62], fontSize: 9.5 },
    bodyStyles: { fontSize: 9.5, cellPadding: 3.2 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  y = addSectionTitle(doc, 'Member-wise Financial Summary', lastY(doc) + 10);
  autoTable(doc, {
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
    theme: 'striped',
    headStyles: { fillColor: [30, 64, 175], fontSize: 9 },
    bodyStyles: { fontSize: 9, cellPadding: 3 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  if (contributions.length > 0) {
    y = addSectionTitle(doc, 'Contributions', lastY(doc) + 10);
    autoTable(doc, {
      startY: y,
      head: [['Date', 'Member', 'Method', 'Description', 'Amount']],
      body: contributions.map((c) => [
        fmtDate(c.contributedAt),
        memberNameById[c.memberId] ?? 'Member',
        c.paymentMethod.toUpperCase(),
        c.description,
        fmtPdfMoney(c.amountPaise, cur),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [13, 148, 136], fontSize: 9 },
      bodyStyles: { fontSize: 9, cellPadding: 3 },
      columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
    });
  }

  if (expenses.length > 0) {
    y = addSectionTitle(doc, 'Expenses', lastY(doc) + 10);
    autoTable(doc, {
      startY: y,
      head: [['Date', 'Title', 'Category', 'Source', 'Method', 'Amount']],
      body: expenses.map((e) => [
        fmtDate(e.expenseDate),
        e.title,
        e.category.toUpperCase(),
        e.paymentSource === 'common_fund'
          ? 'Common Fund'
          : (memberNameById[e.paidByMemberId ?? ''] ?? 'Personal'),
        e.paymentMethod.toUpperCase(),
        fmtPdfMoney(e.amountPaise, cur),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [13, 27, 62], fontSize: 9 },
      bodyStyles: { fontSize: 9, cellPadding: 3 },
      columnStyles: { 5: { halign: 'right', fontStyle: 'bold' } },
    });
  }

  if (suggestions.length > 0) {
    y = addSectionTitle(doc, 'Suggested Settlements', lastY(doc) + 10);
    autoTable(doc, {
      startY: y,
      head: [['From', 'To', 'Amount']],
      body: suggestions.map((s) => [
        s.fromMemberName,
        s.toMemberName,
        fmtPdfMoney(s.amountPaise, cur),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [22, 163, 74], fontSize: 9 },
      bodyStyles: { fontSize: 9, cellPadding: 3 },
      columnStyles: { 2: { halign: 'right', fontStyle: 'bold' } },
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
  expenseById: Record<string, Expense>;
  action?: PdfAction;
}): Promise<void> {
  const { trip, member, contributions, splits, expenseById, action = 'download' } = params;
  const cur = trip.currency;
  const doc = new jsPDF();

  let y = addHeaderBanner(
    doc,
    `Trip Xpense - ${member.fullName} Statement`,
    `Trip: ${trip.name} (${trip.destination})  |  Role: ${member.role.toUpperCase()}`
  );

  y = addSectionTitle(doc, 'Account Summary', y);
  autoTable(doc, {
    startY: y,
    head: [['Metric', 'Amount']],
    body: [
      ['Initial Contribution', fmtPdfMoney(member.initialContributionPaise, cur)],
      ['Extra Contributions', fmtPdfMoney(member.extraContributionPaise, cur)],
      ['Total Contribution', fmtPdfMoney(member.totalContributionPaise, cur)],
      ['Personal Payments Made', fmtPdfMoney(member.personalPaymentsMadePaise, cur)],
      ['Total Expense Share', fmtPdfMoney(member.totalExpenseSharePaise, cur)],
      ['Remaining Budget', fmtPdfMoney(member.remainingBudgetPaise, cur)],
      [
        `Settlement Status (${member.settlementStatus.toUpperCase()})`,
        member.netBalancePaise >= 0
          ? `To Receive ${fmtPdfMoney(member.amountToReceivePaise, cur)}`
          : `To Pay ${fmtPdfMoney(member.amountToPayPaise, cur)}`,
      ],
    ],
    theme: 'striped',
    headStyles: { fillColor: [13, 27, 62], fontSize: 9.5 },
    bodyStyles: { fontSize: 9.5, cellPadding: 3.2 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  if (contributions.length > 0) {
    y = addSectionTitle(doc, 'Contribution History', lastY(doc) + 10);
    autoTable(doc, {
      startY: y,
      head: [['Date', 'Method', 'Description', 'Amount']],
      body: contributions.map((c) => [
        fmtDate(c.contributedAt),
        c.paymentMethod.toUpperCase(),
        c.description,
        fmtPdfMoney(c.amountPaise, cur),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [13, 148, 136], fontSize: 9 },
      bodyStyles: { fontSize: 9, cellPadding: 3 },
      columnStyles: { 3: { halign: 'right', fontStyle: 'bold' } },
    });
  }

  if (splits.length > 0) {
    y = addSectionTitle(doc, 'Expense Share Breakdown', lastY(doc) + 10);
    autoTable(doc, {
      startY: y,
      head: [['Date', 'Expense', 'Total Bill', 'Your Share']],
      body: splits.map((s) => {
        const exp = expenseById[s.expenseId];
        return [
          exp ? fmtDate(exp.expenseDate) : '-',
          exp?.title ?? 'Expense',
          exp ? fmtPdfMoney(exp.amountPaise, cur) : '-',
          fmtPdfMoney(s.sharePaise, cur),
        ];
      }),
      theme: 'striped',
      headStyles: { fillColor: [30, 64, 175], fontSize: 9 },
      bodyStyles: { fontSize: 9, cellPadding: 3 },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  addPageFooters(doc);
  await deliverPdf(doc, `${member.fullName.replace(/\s+/g, '_')}_Statement.pdf`, action);
}
