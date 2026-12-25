import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Building2, PackagePlus, Wallet } from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import { formatDateFR, formatMAD } from '../lib/format';
import {
  CHEQUE_STATUS_LABELS,
  POSTE_SUBNAV,
  type AchatsSubTab,
  type Cheque,
  type Product,
  type Supplier,
  type UserProfile,
} from '../types';
import { ModuleHub } from '../components/ModuleHub';
import { FournisseursSection } from '../components/FournisseursSection';
import { StatTile } from '../components/ui/StatTile';

interface AchatsModuleProps {
  userProfile: UserProfile;
  suppliers: Supplier[];
  products: Product[];
  cheques: Cheque[];
  activeSubTab: AchatsSubTab | null;
  onChangeSubTab: (sub: AchatsSubTab | null) => void;
  onRefresh: () => Promise<void>;
}

export const AchatsModule: React.FC<AchatsModuleProps> = ({
  userProfile,
  suppliers,
  products,
  cheques,
  activeSubTab,
  onChangeSubTab,
  onRefresh,
}) => {
  const [notice, setNotice] = useState<string | null>(null);
  const tab = activeSubTab;

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.active && p.stock <= p.minStock).sort((a, b) => a.stock - b.stock),
    [products]
  );

  const issuedCheques = useMemo(
    () => cheques.filter((c) => c.direction === 'emis'),
    [cheques]
  );

  const restockProduct = async (p: Product, qty: number) => {
    const nextStock = Math.max(0, p.stock + qty);
    try {
      await updateDoc(doc(db, 'products', p.id), {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
      await logAudit('Réapprovisionnement stock', 'achats', `${p.sku}: +${qty} (nouveau stock ${nextStock})`);
      setNotice(`Réception enregistrée : +${qty} unité(s) sur ${p.name} (stock : ${nextStock}).`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${p.id}`);
    }
  };

  if (!tab) {
    return (
      <ModuleHub
        title="Achats & Approvisionnements"
        subtitle="Gérez vos fournisseurs, le réapprovisionnement du stock et les chèques émis."
        items={POSTE_SUBNAV.achats}
        counts={{
          fournisseurs: suppliers.length,
          reappro: lowStockProducts.length,
          cheques_emis: issuedCheques.length,
        }}
        accentBg="bg-[#8F5B2D]/10"
        accentText="text-[#8F5B2D]"
        icons={{
          fournisseurs: <Building2 className="h-5 w-5" />,
          reappro: <PackagePlus className="h-5 w-5" />,
          cheques_emis: <Wallet className="h-5 w-5" />,
        }}
        onSelect={(id) => {
          setNotice(null);
          onChangeSubTab(id as AchatsSubTab);
        }}
      />
    );
  }

  const meta = POSTE_SUBNAV.achats.find((s) => s.id === tab);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
          {meta?.label || 'Achats'}
        </h1>
        <p className="text-xs text-[#5E4D42]">{meta?.description}</p>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {notice}
        </div>
      )}

      {tab === 'fournisseurs' && (
        <FournisseursSection userProfile={userProfile} suppliers={suppliers} onRefresh={onRefresh} />
      )}

      {tab === 'reappro' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile
              label="Articles à réapprovisionner"
              value={String(lowStockProducts.length)}
              tone={lowStockProducts.length > 0 ? 'warning' : 'positive'}
            />
            <StatTile
              label="En rupture totale (stock 0)"
              value={String(lowStockProducts.filter((p) => p.stock === 0).length)}
              tone={lowStockProducts.some((p) => p.stock === 0) ? 'danger' : 'positive'}
            />
            <StatTile label="Fournisseurs actifs" value={String(suppliers.filter((s) => s.active).length)} tone="accent" />
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Article</th>
                  <th className="px-4 py-3 font-medium">Fournisseur habituel</th>
                  <th className="px-4 py-3 text-right font-medium">Prix achat HT</th>
                  <th className="px-4 py-3 text-center font-medium">Stock / Seuil</th>
                  <th className="px-4 py-3 text-right font-medium">Réception rapide</th>
                </tr>
              </thead>
              <tbody>
                {lowStockProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#1B6B4F]">
                      Tous les articles actifs sont au-dessus de leur seuil d’alerte.
                    </td>
                  </tr>
                ) : (
                  lowStockProducts.map((p) => (
                    <tr key={p.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3 font-mono font-semibold text-[#5E4D42]">{p.sku}</td>
                      <td className="px-4 py-3 font-medium text-[#24160F]">{p.name}</td>
                      <td className="px-4 py-3 text-[#5E4D42]">{p.supplier || 'Non défini'}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(p.purchasePriceHT)}</td>
                      <td className="px-4 py-3 text-center font-mono font-bold tabular-nums text-[#9E2F2B]">
                        {p.stock} / {p.minStock}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {[1, 5, 10].map((qty) => (
                            <button
                              key={qty}
                              type="button"
                              onClick={() => restockProduct(p, qty)}
                              className="rounded border border-[#1B6B4F]/30 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#1B6B4F] hover:bg-[#1B6B4F]/10"
                            >
                              +{qty}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'cheques_emis' && (
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">N° Chèque</th>
                <th className="px-4 py-3 font-medium">Fournisseur</th>
                <th className="px-4 py-3 font-medium">Banque</th>
                <th className="px-4 py-3 font-medium">Échéance</th>
                <th className="px-4 py-3 text-right font-medium">Montant</th>
                <th className="px-4 py-3 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {issuedCheques.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[#8C7B70]">
                    Aucun chèque fournisseur émis enregistré.
                  </td>
                </tr>
              ) : (
                issuedCheques.map((c) => (
                  <tr key={c.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#24160F]">{c.chequeNumber}</td>
                    <td className="px-4 py-3 font-medium text-[#24160F]">{c.partyName}</td>
                    <td className="px-4 py-3 text-[#5E4D42]">{c.bankName}</td>
                    <td className="px-4 py-3 font-mono text-[#5E4D42]">{formatDateFR(c.dueDate)}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">{formatMAD(c.amount)}</td>
                    <td className="px-4 py-3 text-[#5E4D42]">{CHEQUE_STATUS_LABELS[c.status]}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
