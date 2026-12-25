import type { DocStatus, DocType, PaymentMethod } from '../types';

export function formatMAD(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${new Intl.NumberFormat('fr-MA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe)} DH`;
}

export function formatCompactMAD(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (Math.abs(safe) >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(2).replace('.', ',')} M DH`;
  }
  if (Math.abs(safe) >= 1_000) {
    return `${(safe / 1_000).toFixed(1).replace('.', ',')} k DH`;
  }
  return formatMAD(safe);
}

export function formatDateFR(dateStr?: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed);
}

export function formatDateTimeFR(date?: Date): string {
  if (!date || Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function currentMonthISO(): string {
  return new Date().toISOString().slice(0, 7);
}

export function addDaysISO(baseDate: string, days: number): string {
  const d = baseDate ? new Date(baseDate) : new Date();
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + days);
    return fallback.toISOString().slice(0, 10);
  }
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function generateDocNumber(docType: DocType, count: number): string {
  const prefixMap: Record<DocType, string> = {
    devis: 'DEV',
    bc: 'BC',
    bl: 'BL',
    facture: 'FAC',
    avoir: 'AV',
  };
  const year = new Date().getFullYear();
  return `${prefixMap[docType]}-${year}-${String(count + 1).padStart(4, '0')}`;
}

export function generateReceiptNumber(count: number): string {
  const d = new Date();
  const y = d.getFullYear().toString().slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `TC-${y}${m}${day}-${String(count + 1).padStart(3, '0')}`;
}

export function round2(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

export function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function calculateMoroccanPayroll(baseSalary: number, bonuses: number) {
  const gross = Math.max(0, baseSalary) + Math.max(0, bonuses);
  const cnssBase = Math.min(gross, 6000);
  const cnssDeduction = round2(cnssBase * 0.0448);
  const amoDeduction = round2(gross * 0.0226);
  const professionalExpenses = Math.min(gross * 0.25, 2916.67);
  const taxable = Math.max(0, gross - cnssDeduction - amoDeduction - professionalExpenses);

  let igrDeduction = 0;
  if (taxable > 15000) {
    igrDeduction = taxable * 0.37 - 2200;
  } else if (taxable > 8333.33) {
    igrDeduction = taxable * 0.34 - 1720;
  } else if (taxable > 6666.67) {
    igrDeduction = taxable * 0.3 - 1386.67;
  } else if (taxable > 5000) {
    igrDeduction = taxable * 0.2 - 720;
  } else if (taxable > 3333.33) {
    igrDeduction = taxable * 0.1 - 333.33;
  }
  igrDeduction = round2(Math.max(0, igrDeduction));

  const netSalary = round2(Math.max(0, gross - cnssDeduction - amoDeduction - igrDeduction));
  return { gross: round2(gross), cnssDeduction, amoDeduction, igrDeduction, netSalary };
}

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  devis: 'Devis',
  bc: 'Bon de commande',
  bl: 'Bon de livraison',
  facture: 'Facture',
  avoir: 'Avoir',
};

export const DOC_STATUS_LABELS: Record<DocStatus, string> = {
  brouillon: 'Brouillon',
  envoye: 'Envoyé',
  accepte: 'Accepté',
  livre: 'Livré',
  payee: 'Payée',
  partielle: 'Partielle',
  impayee: 'Impayée',
  annule: 'Annulé',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  especes: 'Espèces',
  carte: 'Carte bancaire',
  cheque: 'Chèque',
  virement: 'Virement',
};

export function statusColorClass(status: string): string {
  switch (status) {
    case 'payee':
    case 'valide':
    case 'validee':
    case 'accepte':
    case 'livre':
    case 'ouverte':
      return 'text-[#1B6B4F]';
    case 'partielle':
    case 'envoye':
    case 'en_attente':
    case 'brouillon':
      return 'text-[#B4620A]';
    case 'impayee':
    case 'annule':
    case 'annulee':
    case 'cloturee':
      return 'text-[#9E2F2B]';
    default:
      return 'text-[#5E4D42]';
  }
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (cell: string | number) => {
    const str = String(cell ?? '');
    if (/[",\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' + [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
