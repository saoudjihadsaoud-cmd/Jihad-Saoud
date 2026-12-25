import React from 'react';
import { Printer, X } from 'lucide-react';
import type { CommercialDoc, CompanySettings, PayrollEmployee, PosSale } from '../types';
import {
  DOC_STATUS_LABELS,
  DOC_TYPE_LABELS,
  formatDateFR,
  formatMAD,
  PAYMENT_METHOD_LABELS,
} from '../lib/format';

export type PrintPayload =
  | { kind: 'commercial'; data: CommercialDoc }
  | { kind: 'pos'; data: PosSale }
  | { kind: 'payroll'; data: PayrollEmployee; month: string };

interface Props {
  payload: PrintPayload | null;
  settings: CompanySettings;
  onClose: () => void;
}

export const PrintPreviewModal: React.FC<Props> = ({ payload, settings, onClose }) => {
  if (!payload) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F120B]/65 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#E5DBD1] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex items-center justify-between border-b border-[#E5DBD1] bg-[#F8F5F1] px-5 py-3">
          <p className="font-display text-sm font-bold text-[#24160F]">
            Aperçu avant impression
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#78492A] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#633A20]"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimer / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E4D42] hover:bg-[#E5DBD1]/60"
              aria-label="Fermer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="print-container overflow-y-auto bg-white p-6 text-[#24160F] sm:p-10">
          {payload.kind === 'commercial' && (
            <CommercialDocumentSheet doc={payload.data} settings={settings} />
          )}
          {payload.kind === 'pos' && (
            <PosReceiptSheet sale={payload.data} settings={settings} />
          )}
          {payload.kind === 'payroll' && (
            <PayrollSlipSheet employee={payload.data} month={payload.month} settings={settings} />
          )}
        </div>
      </div>
    </div>
  );
};

const BrandHeader: React.FC<{ settings: CompanySettings; title: string; refNum: string }> = ({
  settings,
  title,
  refNum,
}) => (
  <div className="flex flex-col justify-between gap-4 border-b-2 border-[#78492A] pb-5 sm:flex-row sm:items-start">
    <div className="flex items-start gap-4">
      <img
        src="/logo-square.png"
        alt={settings.companyName}
        className="h-16 w-16 shrink-0 rounded-lg object-cover"
      />
      <div>
        <h1 className="font-display text-lg font-bold tracking-tight text-[#2D1A11]">
          {settings.companyName}
        </h1>
        {settings.tagline && <p className="text-xs text-[#5E4D42]">{settings.tagline}</p>}
        <p className="mt-1 text-xs text-[#5E4D42]">
          {[settings.address, settings.city].filter(Boolean).join(', ')}
        </p>
        <p className="text-xs text-[#5E4D42]">
          {[settings.phone, settings.email].filter(Boolean).join(' · ')}
        </p>
      </div>
    </div>
    <div className="sm:text-right">
      <p className="text-xs font-semibold uppercase tracking-wider text-[#78492A]">{title}</p>
      <p className="mt-0.5 font-mono text-lg font-bold text-[#24160F] tabular-nums">{refNum}</p>
    </div>
  </div>
);

const LegalFooter: React.FC<{ settings: CompanySettings }> = ({ settings }) => (
  <div className="mt-8 border-t border-[#E5DBD1] pt-4 text-center text-[11px] leading-relaxed text-[#5E4D42]">
    {settings.invoiceFooter && <p className="mb-1.5 text-[#24160F]">{settings.invoiceFooter}</p>}
    <p className="font-mono tabular-nums">
      {[
        settings.ice ? `ICE: ${settings.ice}` : null,
        settings.ifNumber ? `IF: ${settings.ifNumber}` : null,
        settings.rc ? `RC: ${settings.rc}` : null,
        settings.tp ? `TP: ${settings.tp}` : null,
        settings.cnss ? `CNSS: ${settings.cnss}` : null,
      ]
        .filter(Boolean)
        .join(' · ')}
    </p>
    {settings.rib && <p className="mt-0.5 font-mono tabular-nums">RIB: {settings.rib}</p>}
  </div>
);

const CommercialDocumentSheet: React.FC<{ doc: CommercialDoc; settings: CompanySettings }> = ({
  doc,
  settings,
}) => {
  const remaining = Math.max(0, doc.totalTTC - doc.paidAmount);
  return (
    <div>
      <BrandHeader settings={settings} title={DOC_TYPE_LABELS[doc.docType]} refNum={doc.number} />

      <div className="mt-6 grid grid-cols-1 gap-4 rounded-lg bg-[#F8F5F1] p-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium text-[#8C7B70]">Client</p>
          <p className="mt-0.5 text-sm font-bold text-[#24160F]">{doc.clientName}</p>
          {doc.clientAddress && <p className="text-xs text-[#5E4D42]">{doc.clientAddress}</p>}
          {doc.clientPhone && <p className="text-xs text-[#5E4D42]">Tél : {doc.clientPhone}</p>}
          {doc.clientIce && (
            <p className="font-mono text-xs text-[#5E4D42]">ICE : {doc.clientIce}</p>
          )}
        </div>
        <div className="sm:text-right">
          <p className="text-xs text-[#5E4D42]">
            Date : <span className="font-mono font-medium text-[#24160F]">{formatDateFR(doc.date)}</span>
          </p>
          {doc.dueDate && (
            <p className="mt-0.5 text-xs text-[#5E4D42]">
              Échéance : <span className="font-mono font-medium text-[#24160F]">{formatDateFR(doc.dueDate)}</span>
            </p>
          )}
          <p className="mt-0.5 text-xs text-[#5E4D42]">
            Statut : <span className="font-semibold text-[#24160F]">{DOC_STATUS_LABELS[doc.status]}</span>
          </p>
        </div>
      </div>

      <table className="mt-6 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b-2 border-[#2D1A11] text-left text-xs text-[#5E4D42]">
            <th className="py-2 pr-2">Réf.</th>
            <th className="py-2 pr-2">Désignation</th>
            <th className="py-2 pr-2 text-right">Qté</th>
            <th className="py-2 pr-2 text-right">PU HT</th>
            <th className="py-2 pr-2 text-right">Rem.%</th>
            <th className="py-2 pr-2 text-right">TVA%</th>
            <th className="py-2 text-right">Total HT</th>
          </tr>
        </thead>
        <tbody>
          {doc.items.map((item, idx) => (
            <tr key={`${item.sku}-${idx}`} className="border-b border-[#E5DBD1] text-xs">
              <td className="py-2.5 pr-2 font-mono text-[#5E4D42]">{item.sku}</td>
              <td className="py-2.5 pr-2 font-medium text-[#24160F]">{item.name}</td>
              <td className="py-2.5 pr-2 text-right font-mono tabular-nums">{item.quantity}</td>
              <td className="py-2.5 pr-2 text-right font-mono tabular-nums">
                {formatMAD(item.unitPriceHT)}
              </td>
              <td className="py-2.5 pr-2 text-right font-mono tabular-nums">
                {item.discountPct}%
              </td>
              <td className="py-2.5 pr-2 text-right font-mono tabular-nums">{item.tvaRate}%</td>
              <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                {formatMAD(item.totalHT)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-sm text-xs text-[#5E4D42]">
          {doc.notes && (
            <>
              <p className="font-semibold text-[#24160F]">Observations</p>
              <p className="mt-1">{doc.notes}</p>
            </>
          )}
        </div>
        <div className="w-full space-y-1.5 sm:w-64">
          <div className="flex justify-between text-xs">
            <span className="text-[#5E4D42]">Total HT</span>
            <span className="font-mono tabular-nums">{formatMAD(doc.totalHT)}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-[#5E4D42]">Total TVA</span>
            <span className="font-mono tabular-nums">{formatMAD(doc.totalTVA)}</span>
          </div>
          <div className="flex justify-between border-t-2 border-[#78492A] pt-2 text-sm font-bold text-[#2D1A11]">
            <span>Total TTC</span>
            <span className="font-mono tabular-nums">{formatMAD(doc.totalTTC)}</span>
          </div>
          {doc.docType === 'facture' && (
            <>
              <div className="flex justify-between text-xs text-[#1B6B4F]">
                <span>Déjà réglé</span>
                <span className="font-mono tabular-nums">{formatMAD(doc.paidAmount)}</span>
              </div>
              <div className="flex justify-between text-xs font-semibold text-[#9E2F2B]">
                <span>Reste à payer</span>
                <span className="font-mono tabular-nums">{formatMAD(remaining)}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {(doc.docType === 'devis' || doc.docType === 'bc' || doc.docType === 'bl') && (
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-dashed border-[#C9B9AA] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E4D42]">
              {settings.companyName}
            </p>
            <p className="mt-1 text-[11px] text-[#8C7B70]">
              {doc.docType === 'bl' ? 'Signature & cachet livreur' : 'Cachet & signature direction'}
            </p>
            <div className="h-14" />
          </div>
          <div className="rounded-lg border border-dashed border-[#C9B9AA] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E4D42]">
              {doc.docType === 'devis'
                ? 'Bon pour accord — Client'
                : doc.docType === 'bc'
                ? 'Validation commande — Client'
                : 'Réception conforme — Client'}
            </p>
            <p className="mt-1 text-[11px] text-[#8C7B70]">Nom, date, cachet &amp; signature</p>
            <div className="h-14" />
          </div>
        </div>
      )}

      <LegalFooter settings={settings} />
    </div>
  );
};

const PosReceiptSheet: React.FC<{ sale: PosSale; settings: CompanySettings }> = ({
  sale,
  settings,
}) => (
  <div className="mx-auto max-w-sm rounded-lg border border-dashed border-[#C9B9AA] p-5">
    <div className="text-center">
      <img
        src="/logo-square.png"
        alt={settings.companyName}
        className="mx-auto mb-2 h-14 w-14 rounded-lg object-cover"
      />
      <p className="font-display text-sm font-bold text-[#2D1A11]">{settings.companyName}</p>
      <p className="text-[11px] text-[#5E4D42]">{[settings.address, settings.city].filter(Boolean).join(', ')}</p>
      <p className="text-[11px] text-[#5E4D42]">{settings.phone}</p>
    </div>

    <div className="my-4 border-y border-dashed border-[#C9B9AA] py-2.5 text-xs">
      <div className="flex justify-between">
        <span className="text-[#5E4D42]">Ticket</span>
        <span className="font-mono font-semibold">{sale.receiptNumber}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-[#5E4D42]">Date</span>
        <span className="font-mono">{formatDateFR(sale.date)}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-[#5E4D42]">Client</span>
        <span>{sale.clientName}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-[#5E4D42]">Caissier</span>
        <span>{sale.cashierName}</span>
      </div>
    </div>

    <div className="space-y-2 text-xs">
      {sale.items.map((it, idx) => (
        <div key={idx} className="flex justify-between gap-2">
          <div>
            <p className="font-medium text-[#24160F]">{it.name}</p>
            <p className="font-mono text-[11px] text-[#5E4D42]">
              {it.quantity} × {formatMAD(it.unitPriceHT * (1 + it.tvaRate / 100))}
            </p>
          </div>
          <span className="shrink-0 font-mono font-semibold tabular-nums">
            {formatMAD(it.totalHT * (1 + it.tvaRate / 100))}
          </span>
        </div>
      ))}
    </div>

    <div className="mt-4 space-y-1 border-t border-dashed border-[#C9B9AA] pt-3 text-xs">
      <div className="flex justify-between">
        <span className="text-[#5E4D42]">Sous-total HT</span>
        <span className="font-mono tabular-nums">{formatMAD(sale.subtotalHT)}</span>
      </div>
      {sale.discountAmount > 0 && (
        <div className="flex justify-between text-[#1B6B4F]">
          <span>Remise</span>
          <span className="font-mono tabular-nums">-{formatMAD(sale.discountAmount)}</span>
        </div>
      )}
      <div className="flex justify-between">
        <span className="text-[#5E4D42]">TVA</span>
        <span className="font-mono tabular-nums">{formatMAD(sale.tvaAmount)}</span>
      </div>
      <div className="flex justify-between pt-1 text-base font-bold text-[#2D1A11]">
        <span>Total TTC</span>
        <span className="font-mono tabular-nums">{formatMAD(sale.totalTTC)}</span>
      </div>
      <div className="flex justify-between pt-1 text-[#5E4D42]">
        <span>Mode ({PAYMENT_METHOD_LABELS[sale.paymentMethod]})</span>
        <span className="font-mono tabular-nums">{formatMAD(sale.amountReceived)}</span>
      </div>
      {sale.changeDue > 0 && (
        <div className="flex justify-between font-medium text-[#1B6B4F]">
          <span>Monnaie rendue</span>
          <span className="font-mono tabular-nums">{formatMAD(sale.changeDue)}</span>
        </div>
      )}
    </div>

    <p className="mt-4 text-center text-[10px] text-[#5E4D42]">
      Merci pour votre achat · {settings.ice ? `ICE ${settings.ice}` : settings.companyName}
    </p>
  </div>
);

const PayrollSlipSheet: React.FC<{
  employee: PayrollEmployee;
  month: string;
  settings: CompanySettings;
}> = ({ employee, month, settings }) => {
  const gross = employee.baseSalary + employee.bonuses;
  return (
    <div>
      <BrandHeader settings={settings} title="Bulletin de paie" refNum={month} />

      <div className="mt-6 grid grid-cols-1 gap-4 rounded-lg bg-[#F8F5F1] p-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium text-[#8C7B70]">Salarié</p>
          <p className="text-sm font-bold text-[#24160F]">{employee.fullName}</p>
          <p className="text-xs text-[#5E4D42]">{employee.jobTitle}</p>
          {employee.department && <p className="text-xs text-[#5E4D42]">Service : {employee.department}</p>}
        </div>
        <div className="sm:text-right">
          {employee.cin && <p className="font-mono text-xs text-[#5E4D42]">CIN : {employee.cin}</p>}
          {employee.cnssNumber && (
            <p className="font-mono text-xs text-[#5E4D42]">N° CNSS : {employee.cnssNumber}</p>
          )}
          {employee.hireDate && (
            <p className="text-xs text-[#5E4D42]">Embauche : {formatDateFR(employee.hireDate)}</p>
          )}
        </div>
      </div>

      <table className="mt-6 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b-2 border-[#2D1A11] text-left text-xs text-[#5E4D42]">
            <th className="py-2">Rubrique</th>
            <th className="py-2 text-right">Gains</th>
            <th className="py-2 text-right">Retenues</th>
          </tr>
        </thead>
        <tbody className="text-xs">
          <tr className="border-b border-[#E5DBD1]">
            <td className="py-2.5 font-medium">Salaire de base mensuel</td>
            <td className="py-2.5 text-right font-mono tabular-nums">{formatMAD(employee.baseSalary)}</td>
            <td className="py-2.5 text-right font-mono">—</td>
          </tr>
          <tr className="border-b border-[#E5DBD1]">
            <td className="py-2.5 font-medium">Primes et indemnités</td>
            <td className="py-2.5 text-right font-mono tabular-nums">{formatMAD(employee.bonuses)}</td>
            <td className="py-2.5 text-right font-mono">—</td>
          </tr>
          <tr className="border-b border-[#E5DBD1]">
            <td className="py-2.5">Cotisation salariale CNSS (4,48% plafonné 6 000 DH)</td>
            <td className="py-2.5 text-right font-mono">—</td>
            <td className="py-2.5 text-right font-mono tabular-nums">{formatMAD(employee.cnssDeduction)}</td>
          </tr>
          <tr className="border-b border-[#E5DBD1]">
            <td className="py-2.5">Cotisation salariale AMO (2,26%)</td>
            <td className="py-2.5 text-right font-mono">—</td>
            <td className="py-2.5 text-right font-mono tabular-nums">{formatMAD(employee.amoDeduction)}</td>
          </tr>
          <tr className="border-b border-[#E5DBD1]">
            <td className="py-2.5">Impôt sur le revenu (IGR estimatif)</td>
            <td className="py-2.5 text-right font-mono">—</td>
            <td className="py-2.5 text-right font-mono tabular-nums">{formatMAD(employee.igrDeduction)}</td>
          </tr>
          <tr className="bg-[#F8F5F1] font-semibold">
            <td className="py-3 pl-2">Totaux</td>
            <td className="py-3 text-right font-mono tabular-nums">{formatMAD(gross)}</td>
            <td className="py-3 pr-2 text-right font-mono tabular-nums">
              {formatMAD(employee.cnssDeduction + employee.amoDeduction + employee.igrDeduction)}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-6 flex justify-end">
        <div className="rounded-lg bg-[#2D1A11] px-6 py-3.5 text-right text-white">
          <p className="text-xs text-[#D8B296]">Net à payer</p>
          <p className="mt-0.5 font-mono text-2xl font-bold tabular-nums">
            {formatMAD(employee.netSalary)}
          </p>
        </div>
      </div>

      <LegalFooter settings={settings} />
    </div>
  );
};
