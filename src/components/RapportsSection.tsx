import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { exportToCsv, formatCompactMAD, formatMAD, round2 } from '../lib/format';
import type {
  BankAccount,
  Cheque,
  Client,
  CommercialDoc,
  PosSale,
  Product,
  Supplier,
} from '../types';
import { StatTile } from './ui/StatTile';

interface RapportsSectionProps {
  clients: Client[];
  suppliers: Supplier[];
  products: Product[];
  commercialDocs: CommercialDoc[];
  posSales: PosSale[];
  bankAccounts: BankAccount[];
  cheques: Cheque[];
}

const MONTHS_SHORT = [
  'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
  'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc',
];

const PIE_COLORS = ['#78492A', '#1D6B52', '#36457A', '#B4620A', '#A57655'];

export const RapportsSection: React.FC<RapportsSectionProps> = ({
  clients,
  suppliers,
  products,
  commercialDocs,
  posSales,
  bankAccounts,
  cheques,
}) => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);

  const years = useMemo(() => {
    const s = new Set<number>([currentYear, currentYear - 1]);
    commercialDocs.forEach((d) => {
      const y = Number(d.date?.slice(0, 4));
      if (y > 2000) s.add(y);
    });
    posSales.forEach((p) => {
      const y = Number(p.date?.slice(0, 4));
      if (y > 2000) s.add(y);
    });
    return Array.from(s).sort((a, b) => b - a);
  }, [commercialDocs, posSales, currentYear]);

  const monthlyData = useMemo(() => {
    return MONTHS_SHORT.map((label, idx) => {
      const prefix = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      const factures = round2(
        commercialDocs
          .filter((d) => d.docType === 'facture' && d.status !== 'annule' && d.date.startsWith(prefix))
          .reduce((s, d) => s + d.totalTTC, 0)
      );
      const avoirs = round2(
        commercialDocs
          .filter((d) => d.docType === 'avoir' && d.status !== 'annule' && d.date.startsWith(prefix))
          .reduce((s, d) => s + d.totalTTC, 0)
      );
      const caisse = round2(
        posSales
          .filter((p) => p.status === 'validee' && p.date.startsWith(prefix))
          .reduce((s, p) => s + p.totalTTC, 0)
      );
      return {
        month: label,
        Factures: Math.max(0, round2(factures - avoirs)),
        Caisse: caisse,
        Total: Math.max(0, round2(factures - avoirs + caisse)),
      };
    });
  }, [commercialDocs, posSales, selectedYear]);

  const summary = useMemo(() => {
    const yearDocs = commercialDocs.filter(
      (d) => d.status !== 'annule' && d.date.startsWith(String(selectedYear))
    );
    const facturesTTC = round2(
      yearDocs.filter((d) => d.docType === 'facture').reduce((s, d) => s + d.totalTTC, 0)
    );
    const avoirsTTC = round2(
      yearDocs.filter((d) => d.docType === 'avoir').reduce((s, d) => s + d.totalTTC, 0)
    );
    const caisseTTC = round2(
      posSales
        .filter((p) => p.status === 'validee' && p.date.startsWith(String(selectedYear)))
        .reduce((s, p) => s + p.totalTTC, 0)
    );
    const caNet = Math.max(0, round2(facturesTTC - avoirsTTC + caisseTTC));

    const totalCreances = round2(
      commercialDocs
        .filter((d) => d.docType === 'facture' && d.status !== 'annule')
        .reduce((s, d) => s + Math.max(0, d.totalTTC - d.paidAmount), 0)
    );
    const totalEncaisse = round2(
      commercialDocs
        .filter((d) => d.docType === 'facture' && d.status !== 'annule')
        .reduce((s, d) => s + d.paidAmount, 0) + caisseTTC
    );
    const recoveryRate =
      facturesTTC + caisseTTC > 0
        ? Math.min(100, Math.round((totalEncaisse / (facturesTTC + caisseTTC)) * 100))
        : 0;

    const stockCost = round2(products.reduce((s, p) => s + p.stock * p.purchasePriceHT, 0));
    const stockSale = round2(products.reduce((s, p) => s + p.stock * p.salePriceHT, 0));
    const potentialMargin = round2(stockSale - stockCost);
    const lowStockCount = products.filter((p) => p.active && p.stock <= p.minStock).length;

    const supplierDebt = round2(suppliers.reduce((s, f) => s + (f.balanceDue || 0), 0));
    const chequesPending = round2(
      cheques
        .filter((c) => c.direction === 'recu' && (c.status === 'en_portefeuille' || c.status === 'remis'))
        .reduce((s, c) => s + c.amount, 0)
    );
    const treasury = round2(bankAccounts.reduce((s, a) => s + a.balance, 0));

    return {
      caNet,
      facturesTTC,
      caisseTTC,
      totalCreances,
      recoveryRate,
      stockCost,
      stockSale,
      potentialMargin,
      lowStockCount,
      supplierDebt,
      chequesPending,
      treasury,
    };
  }, [commercialDocs, posSales, products, suppliers, cheques, bankAccounts, selectedYear]);

  const topClients = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number; due: number }>();
    for (const d of commercialDocs) {
      if (d.docType !== 'facture' || d.status === 'annule') continue;
      if (!d.date.startsWith(String(selectedYear))) continue;
      const key = d.clientId || d.clientName;
      const existing = map.get(key) || { name: d.clientName, count: 0, total: 0, due: 0 };
      existing.count += 1;
      existing.total = round2(existing.total + d.totalTTC);
      existing.due = round2(existing.due + Math.max(0, d.totalTTC - d.paidAmount));
      map.set(key, existing);
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [commercialDocs, selectedYear]);

  const paymentBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    const labelOf = (m?: string) => {
      switch (m) {
        case 'especes': return 'Espèces';
        case 'carte': return 'Carte';
        case 'cheque': return 'Chèque';
        case 'virement': return 'Virement';
        default: return 'Autre / Non précisé';
      }
    };
    for (const p of posSales) {
      if (p.status !== 'validee' || !p.date.startsWith(String(selectedYear))) continue;
      const k = labelOf(p.paymentMethod);
      map.set(k, round2((map.get(k) || 0) + p.totalTTC));
    }
    for (const d of commercialDocs) {
      if (d.docType !== 'facture' || d.status === 'annule' || d.paidAmount <= 0) continue;
      if (!d.date.startsWith(String(selectedYear))) continue;
      const k = labelOf(d.paymentMethod);
      map.set(k, round2((map.get(k) || 0) + d.paidAmount));
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [posSales, commercialDocs, selectedYear]);

  const stockByCategory = useMemo(() => {
    const map = new Map<string, { qty: number; value: number }>();
    for (const p of products) {
      if (!p.active) continue;
      const cur = map.get(p.category) || { qty: 0, value: 0 };
      cur.qty += p.stock;
      cur.value = round2(cur.value + p.stock * p.purchasePriceHT);
      map.set(p.category, cur);
    }
    return Array.from(map.entries())
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.value - a.value);
  }, [products]);

  const handleExport = () => {
    exportToCsv(
      `rapport_annuel_${selectedYear}.csv`,
      ['Mois', 'CA Factures net TTC', 'CA Caisse POS TTC', 'CA Total TTC'],
      monthlyData.map((m) => [m.month, m.Factures, m.Caisse, m.Total])
    );
  };

  return (
    <div className="space-y-5">
      {/* Year & export bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[#5E4D42]">Exercice :</span>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-1.5 font-mono text-xs font-semibold text-[#24160F]"
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
        >
          <Download className="h-3.5 w-3.5" />
          Export rapport {selectedYear} (CSV)
        </button>
      </div>

      {/* Primary KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label={`CA Net TTC (${selectedYear})`}
          value={formatMAD(summary.caNet)}
          tone="accent"
          hint={`Factures ${formatCompactMAD(summary.facturesTTC)} · POS ${formatCompactMAD(summary.caisseTTC)}`}
        />
        <StatTile
          label="Taux de recouvrement"
          value={`${summary.recoveryRate}%`}
          tone={summary.recoveryRate >= 75 ? 'positive' : 'warning'}
          hint={`Créances : ${formatMAD(summary.totalCreances)}`}
        />
        <StatTile
          label="Valeur stock (coût HT)"
          value={formatMAD(summary.stockCost)}
          hint={`Marge potentielle : ${formatCompactMAD(summary.potentialMargin)}`}
        />
        <StatTile
          label="Alertes stock bas"
          value={String(summary.lowStockCount)}
          tone={summary.lowStockCount > 0 ? 'danger' : 'positive'}
          hint={`${products.filter((p) => p.active).length} article(s) actif(s)`}
        />
      </div>

      {/* Secondary finance snapshot */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile label="Trésorerie bancaire" value={formatMAD(summary.treasury)} tone="positive" />
        <StatTile label="Chèques clients en attente" value={formatMAD(summary.chequesPending)} tone="accent" />
        <StatTile
          label="Dettes fournisseurs"
          value={formatMAD(summary.supplierDebt)}
          tone={summary.supplierDebt > 0 ? 'warning' : 'positive'}
          hint={`${suppliers.length} fournisseur(s) · ${clients.length} client(s)`}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E5DBD1] bg-white p-5 lg:col-span-8">
          <h3 className="font-display text-sm font-bold text-[#24160F]">
            Évolution mensuelle du chiffre d’affaires ({selectedYear})
          </h3>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DE" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#5E4D42' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCompactMAD(Number(v))} tick={{ fontSize: 11, fill: '#5E4D42' }} axisLine={false} tickLine={false} width={56} />
                <Tooltip
                  formatter={(v) => formatMAD(Number(v))}
                  contentStyle={{ borderRadius: 10, borderColor: '#E5DBD1', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Factures" stackId="a" fill="#78492A" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Caisse" stackId="a" fill="#1D6B52" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#E5DBD1] bg-white p-5 lg:col-span-4">
          <h3 className="font-display text-sm font-bold text-[#24160F]">
            Encaissements par mode
          </h3>
          <div className="mt-4 h-72 w-full">
            {paymentBreakdown.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#8C7B70]">
                Aucun encaissement sur {selectedYear}.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paymentBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="46%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {paymentBreakdown.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v) => formatMAD(Number(v))}
                    contentStyle={{ borderRadius: 10, borderColor: '#E5DBD1', fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Tables */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-[#E5DBD1] bg-white">
          <div className="border-b border-[#E5DBD1] bg-[#FAF7F4] px-4 py-3">
            <h3 className="font-display text-sm font-bold text-[#24160F]">
              Meilleurs clients ({selectedYear})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#F2ECE5] text-[#5E4D42]">
                  <th className="px-4 py-2.5 font-medium">Client</th>
                  <th className="px-4 py-2.5 text-center font-medium">Fact.</th>
                  <th className="px-4 py-2.5 text-right font-medium">CA TTC</th>
                  <th className="px-4 py-2.5 text-right font-medium">Reste dû</th>
                </tr>
              </thead>
              <tbody>
                {topClients.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-[#8C7B70]">
                      Aucune facture enregistrée sur {selectedYear}.
                    </td>
                  </tr>
                ) : (
                  topClients.map((c, idx) => (
                    <tr key={idx} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-2.5 font-medium text-[#24160F]">{c.name}</td>
                      <td className="px-4 py-2.5 text-center font-mono text-[#5E4D42]">{c.count}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#24160F]">
                        {formatMAD(c.total)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                          c.due > 0 ? 'text-[#B4620A]' : 'text-[#1B6B4F]'
                        }`}
                      >
                        {formatMAD(c.due)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-[#E5DBD1] bg-white">
          <div className="border-b border-[#E5DBD1] bg-[#FAF7F4] px-4 py-3">
            <h3 className="font-display text-sm font-bold text-[#24160F]">
              Stock par catégorie (valeur achat HT)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#F2ECE5] text-[#5E4D42]">
                  <th className="px-4 py-2.5 font-medium">Catégorie</th>
                  <th className="px-4 py-2.5 text-right font-medium">Unités</th>
                  <th className="px-4 py-2.5 text-right font-medium">Valeur HT</th>
                </tr>
              </thead>
              <tbody>
                {stockByCategory.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-[#8C7B70]">
                      Aucun article en stock.
                    </td>
                  </tr>
                ) : (
                  stockByCategory.map((row) => (
                    <tr key={row.category} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-2.5 font-medium text-[#24160F]">{row.category}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#5E4D42]">
                        {row.qty}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#24160F]">
                        {formatMAD(row.value)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
