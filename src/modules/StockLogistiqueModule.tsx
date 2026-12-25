import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AlertTriangle, Check, Layers, Minus, Package, Plus, Printer, Search, Truck } from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import { DOC_STATUS_LABELS, formatDateFR, formatMAD, statusColorClass } from '../lib/format';
import {
  FURNITURE_CATEGORIES,
  POSTE_SUBNAV,
  type CommercialDoc,
  type Product,
  type RawMaterial,
  type RawMaterialMovement,
  type StockSubTab,
  type Supplier,
  type UserProfile,
} from '../types';
import { ModuleHub } from '../components/ModuleHub';
import { RawMaterialsSection } from '../components/RawMaterialsSection';
import { StatTile } from '../components/ui/StatTile';
import type { PrintPayload } from '../components/PrintPreviewModal';

interface StockLogistiqueModuleProps {
  userProfile: UserProfile;
  products: Product[];
  commercialDocs: CommercialDoc[];
  rawMaterials: RawMaterial[];
  rawMaterialMovements: RawMaterialMovement[];
  suppliers: Supplier[];
  activeSubTab: StockSubTab | null;
  onChangeSubTab: (sub: StockSubTab | null) => void;
  onRefresh: () => Promise<void>;
  onPrint: (payload: PrintPayload) => void;
}

export const StockLogistiqueModule: React.FC<StockLogistiqueModuleProps> = ({
  userProfile,
  products,
  commercialDocs,
  rawMaterials,
  rawMaterialMovements,
  suppliers,
  activeSubTab,
  onChangeSubTab,
  onRefresh,
  onPrint,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Tous');
  const [notice, setNotice] = useState<string | null>(null);
  const tab = activeSubTab;

  const lowProducts = useMemo(
    () => products.filter((p) => p.active && p.stock <= p.minStock),
    [products]
  );
  const deliveryNotes = useMemo(
    () => commercialDocs.filter((d) => d.docType === 'bl'),
    [commercialDocs]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = tab === 'alertes' ? lowProducts : products;
    return base.filter((p) => {
      if (category !== 'Tous' && p.category !== category) return false;
      return (
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.supplier || '').toLowerCase().includes(q)
      );
    });
  }, [tab, products, lowProducts, search, category]);

  const adjustStock = async (p: Product, delta: number) => {
    const nextStock = Math.max(0, p.stock + delta);
    if (nextStock === p.stock) return;
    try {
      await updateDoc(doc(db, 'products', p.id), {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
      await logAudit('Mouvement stock', 'stock', `${p.sku}: ${p.stock} → ${nextStock}`);
      setNotice(`Stock de ${p.name} mis à jour : ${nextStock} unité(s).`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${p.id}`);
    }
  };

  const markDelivered = async (d: CommercialDoc) => {
    try {
      await updateDoc(doc(db, 'commercial_docs', d.id), {
        status: 'livre',
        updatedAt: serverTimestamp(),
      });
      await logAudit('BL marqué livré', 'stock', d.number);
      setNotice(`${d.number} marqué comme livré.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `commercial_docs/${d.id}`);
    }
  };

  if (!tab) {
    return (
      <ModuleHub
        title="Stock & Logistique"
        subtitle="Suivi magasinier : inventaire, alertes de rupture et validation des bons de livraison."
        items={POSTE_SUBNAV.stock}
        counts={{
          matieres: rawMaterials.length,
          inventaire: products.length,
          alertes: lowProducts.length,
          livraisons: deliveryNotes.length,
        }}
        accentBg="bg-[#2C6B73]/10"
        accentText="text-[#2C6B73]"
        icons={{
          matieres: <Layers className="h-5 w-5" />,
          inventaire: <Package className="h-5 w-5" />,
          alertes: <AlertTriangle className="h-5 w-5" />,
          livraisons: <Truck className="h-5 w-5" />,
        }}
        onSelect={(id) => {
          setNotice(null);
          setSearch('');
          onChangeSubTab(id as StockSubTab);
        }}
      />
    );
  }

  const meta = POSTE_SUBNAV.stock.find((s) => s.id === tab);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
          {meta?.label || 'Stock & Logistique'}
        </h1>
        <p className="text-xs text-[#5E4D42]">{meta?.description}</p>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {notice}
        </div>
      )}

      {tab === 'matieres' && (
        <RawMaterialsSection
          userProfile={userProfile}
          materials={rawMaterials}
          movements={rawMaterialMovements}
          suppliers={suppliers}
          onRefresh={onRefresh}
        />
      )}

      {(tab === 'inventaire' || tab === 'alertes') && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile label="Références catalogue" value={String(products.length)} tone="accent" />
            <StatTile
              label="Total unités en stock"
              value={String(products.reduce((s, p) => s + p.stock, 0))}
              tone="positive"
            />
            <StatTile
              label="Articles sous seuil"
              value={String(lowProducts.length)}
              tone={lowProducts.length > 0 ? 'danger' : 'positive'}
            />
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7B70]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par SKU, désignation ou fournisseur..."
                className="w-full rounded-lg border border-[#E5DBD1] bg-white py-2 pl-9 pr-3 text-xs text-[#24160F]"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs text-[#24160F]"
            >
              <option value="Tous">Toutes catégories</option>
              {FURNITURE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Article</th>
                  <th className="px-4 py-3 font-medium">Catégorie</th>
                  <th className="px-4 py-3 font-medium">Fournisseur</th>
                  <th className="px-4 py-3 text-center font-medium">Seuil</th>
                  <th className="px-4 py-3 text-center font-medium">Stock (Entrée / Sortie)</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#8C7B70]">
                      Aucun article à afficher.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const low = p.stock <= p.minStock;
                    return (
                      <tr key={p.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                        <td className="px-4 py-3 font-mono font-semibold text-[#5E4D42]">{p.sku}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#24160F]">{p.name}</p>
                          {(p.dimensions || p.color) && (
                            <p className="text-[11px] text-[#8C7B70]">
                              {[p.dimensions, p.color].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[#5E4D42]">{p.category}</td>
                        <td className="px-4 py-3 text-[#5E4D42]">{p.supplier || '—'}</td>
                        <td className="px-4 py-3 text-center font-mono text-[#8C7B70]">{p.minStock}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => adjustStock(p, -1)}
                              disabled={p.stock <= 0}
                              className="flex h-7 w-7 items-center justify-center rounded border border-[#E5DBD1] bg-white text-[#5E4D42] hover:bg-[#F2ECE5] disabled:opacity-40"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span
                              className={`min-w-[3rem] text-center font-mono text-sm font-bold tabular-nums ${
                                low ? 'text-[#9E2F2B]' : 'text-[#24160F]'
                              }`}
                            >
                              {p.stock}
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustStock(p, 1)}
                              className="flex h-7 w-7 items-center justify-center rounded border border-[#E5DBD1] bg-white text-[#5E4D42] hover:bg-[#F2ECE5]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'livraisons' && (
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">N° BL</th>
                <th className="px-4 py-3 font-medium">Client / Adresse</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 text-right font-medium">Total TTC</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {deliveryNotes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[#8C7B70]">
                    Aucun bon de livraison enregistré.
                  </td>
                </tr>
              ) : (
                deliveryNotes.map((d) => (
                  <tr key={d.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#24160F]">{d.number}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#24160F]">{d.clientName}</p>
                      <p className="text-[11px] text-[#8C7B70]">{d.clientAddress || d.clientPhone || '—'}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#5E4D42]">{formatDateFR(d.date)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(d.totalTTC)}</td>
                    <td className={`px-4 py-3 font-medium ${statusColorClass(d.status)}`}>
                      {DOC_STATUS_LABELS[d.status]}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {d.status !== 'livre' && d.status !== 'annule' && (
                          <button
                            type="button"
                            onClick={() => markDelivered(d)}
                            className="inline-flex items-center gap-1 rounded border border-[#1B6B4F]/30 px-2.5 py-1 text-[11px] font-medium text-[#1B6B4F] hover:bg-[#1B6B4F]/10"
                          >
                            <Check className="h-3 w-3" />
                            Livré
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onPrint({ kind: 'commercial', data: d })}
                          className="rounded border border-[#E5DBD1] p-1.5 text-[#5E4D42] hover:bg-[#F2ECE5]"
                          aria-label="Imprimer BL"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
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
