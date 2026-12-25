import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Download,
  History,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import { clampStr, exportToCsv, formatDateTimeFR, formatMAD, round2 } from '../lib/format';
import {
  RAW_MATERIAL_CATEGORIES,
  RAW_MATERIAL_UNITS,
  type RawMaterial,
  type RawMaterialMovement,
  type Supplier,
  type UserProfile,
} from '../types';
import { Modal } from './ui/Modal';
import { StatTile } from './ui/StatTile';

interface RawMaterialsSectionProps {
  userProfile: UserProfile;
  materials: RawMaterial[];
  movements: RawMaterialMovement[];
  suppliers: Supplier[];
  onRefresh: () => Promise<void>;
}

const EMPTY_FORM = {
  name: '',
  reference: '',
  category: RAW_MATERIAL_CATEGORIES[0],
  unit: RAW_MATERIAL_UNITS[0],
  quantity: '0',
  minStock: '5',
  unitPriceHT: '0',
  supplier: '',
  notes: '',
};

export const RawMaterialsSection: React.FC<RawMaterialsSectionProps> = ({
  userProfile,
  materials,
  movements,
  suppliers,
  onRefresh,
}) => {
  const [view, setView] = useState<'stock' | 'history'>('stock');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Tous');
  const [onlyLow, setOnlyLow] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Add/Edit material modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RawMaterial | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Entrée / Sortie calculator modal (e.g. 50 - 7 = 43)
  const [moveTarget, setMoveTarget] = useState<RawMaterial | null>(null);
  const [moveType, setMoveType] = useState<'sortie' | 'entree'>('sortie');
  const [moveQty, setMoveQty] = useState('');
  const [moveReason, setMoveReason] = useState('');
  const [moving, setMoving] = useState(false);

  const canDelete = userProfile.role === 'directeur';

  const stats = useMemo(() => {
    const low = materials.filter((m) => m.active && m.quantity <= m.minStock);
    const out = materials.filter((m) => m.active && m.quantity <= 0);
    const totalValue = round2(materials.reduce((s, m) => s + m.quantity * m.unitPriceHT, 0));
    return {
      totalCount: materials.length,
      lowCount: low.length,
      outCount: out.length,
      totalValue,
    };
  }, [materials]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (category !== 'Tous' && m.category !== category) return false;
      if (onlyLow && m.quantity > m.minStock) return false;
      return (
        !q ||
        m.name.toLowerCase().includes(q) ||
        (m.reference || '').toLowerCase().includes(q) ||
        (m.supplier || '').toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [materials, search, category, onlyLow]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter(
      (mv) =>
        !q ||
        mv.materialName.toLowerCase().includes(q) ||
        mv.actorName.toLowerCase().includes(q) ||
        (mv.reason || '').toLowerCase().includes(q)
    );
  }, [movements, search]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (m: RawMaterial) => {
    setEditing(m);
    setForm({
      name: m.name,
      reference: m.reference || '',
      category: m.category,
      unit: m.unit,
      quantity: String(m.quantity),
      minStock: String(m.minStock),
      unitPriceHT: String(m.unitPriceHT),
      supplier: m.supplier || '',
      notes: m.notes || '',
    });
    setFormOpen(true);
  };

  const openMove = (m: RawMaterial, type: 'sortie' | 'entree') => {
    setMoveTarget(m);
    setMoveType(type);
    setMoveQty('');
    setMoveReason('');
  };

  const parsedMoveQty = Math.max(0, parseFloat(moveQty.replace(',', '.')) || 0);
  const previewAfterQty = moveTarget
    ? round2(
        moveType === 'sortie'
          ? moveTarget.quantity - parsedMoveQty
          : moveTarget.quantity + parsedMoveQty
      )
    : 0;
  const moveInvalid =
    !moveTarget || parsedMoveQty <= 0 || (moveType === 'sortie' && parsedMoveQty > moveTarget.quantity);

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setNotice(null);
    const qty = Math.max(0, round2(parseFloat(form.quantity.replace(',', '.')) || 0));
    const minStock = Math.max(0, round2(parseFloat(form.minStock.replace(',', '.')) || 0));
    const unitPriceHT = Math.max(0, round2(parseFloat(form.unitPriceHT.replace(',', '.')) || 0));

    const payload = {
      name: clampStr(form.name, 140),
      reference: clampStr(form.reference, 40),
      category: clampStr(form.category, 80),
      unit: clampStr(form.unit, 30),
      quantity: qty,
      minStock,
      unitPriceHT,
      supplier: clampStr(form.supplier, 120),
      notes: clampStr(form.notes, 400),
      active: true,
      updatedAt: serverTimestamp(),
    };

    try {
      if (editing) {
        await updateDoc(doc(db, 'raw_materials', editing.id), payload);
        await logAudit(
          'Modification matière première',
          'stock',
          `${payload.name} (${payload.quantity} ${payload.unit})`
        );
        setNotice(`Matière première « ${payload.name} » mise à jour.`);
      } else {
        await addDoc(collection(db, 'raw_materials'), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
        await logAudit(
          'Ajout matière première',
          'stock',
          `${payload.name} : ${payload.quantity} ${payload.unit}`
        );
        setNotice(`Matière première « ${payload.name} » ajoutée (${qty} ${payload.unit}).`);
      }
      setFormOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'raw_materials');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTarget || moveInvalid) return;
    setMoving(true);
    setNotice(null);
    const beforeQty = moveTarget.quantity;
    const afterQty = previewAfterQty;
    const sign = moveType === 'sortie' ? '−' : '+';
    const labelAction =
      moveType === 'sortie' ? 'Sortie matière première' : 'Entrée matière première';

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'raw_materials', moveTarget.id), {
        quantity: afterQty,
        updatedAt: serverTimestamp(),
      });
      const mvRef = doc(collection(db, 'raw_material_movements'));
      batch.set(mvRef, {
        materialId: moveTarget.id,
        materialName: moveTarget.name,
        unit: moveTarget.unit,
        type: moveType,
        quantity: parsedMoveQty,
        beforeQty,
        afterQty,
        reason: clampStr(moveReason, 240),
        actorUid: userProfile.uid,
        actorName: clampStr(userProfile.displayName || userProfile.email, 120),
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      await logAudit(
        labelAction,
        'stock',
        `${moveTarget.name} : ${beforeQty} ${sign} ${parsedMoveQty} = ${afterQty} ${moveTarget.unit}${
          moveReason.trim() ? ` (${moveReason.trim()})` : ''
        }`
      );
      setNotice(
        `${moveTarget.name} : ${beforeQty} ${sign} ${parsedMoveQty} → Reste ${afterQty} ${moveTarget.unit}`
      );
      setMoveTarget(null);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `raw_materials/${moveTarget.id}`);
    } finally {
      setMoving(false);
    }
  };

  const handleDelete = async (m: RawMaterial) => {
    if (!canDelete) return;
    try {
      await deleteDoc(doc(db, 'raw_materials', m.id));
      await logAudit('Suppression matière première', 'stock', m.name);
      setNotice(`Matière première « ${m.name} » supprimée.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `raw_materials/${m.id}`);
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      'stock-matieres-premieres.csv',
      ['Référence', 'Matière première', 'Catégorie', 'Unité', 'Quantité restante', 'Seuil alerte', 'Prix unitaire HT', 'Valeur HT', 'Fournisseur'],
      filteredMaterials.map((m) => [
        m.reference || '',
        m.name,
        m.category,
        m.unit,
        String(m.quantity),
        String(m.minStock),
        String(m.unitPriceHT),
        String(round2(m.quantity * m.unitPriceHT)),
        m.supplier || '',
      ])
    );
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {notice}
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Matières référencées"
          value={String(stats.totalCount)}
          hint="Colle, bois, mousse, tissus..."
          tone="accent"
        />
        <StatTile
          label="Valeur stock (HT)"
          value={formatMAD(stats.totalValue)}
          tone="positive"
        />
        <StatTile
          label="Stock faible"
          value={String(stats.lowCount)}
          hint="Sous le seuil d’alerte"
          tone={stats.lowCount > 0 ? 'warning' : 'positive'}
        />
        <StatTile
          label="En rupture"
          value={String(stats.outCount)}
          hint="Quantité à 0"
          tone={stats.outCount > 0 ? 'danger' : 'positive'}
        />
      </div>

      {/* View Switcher & Primary Actions */}
      <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
        <div className="inline-flex rounded-lg border border-[#E5DBD1] bg-white p-1">
          <button
            type="button"
            onClick={() => setView('stock')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              view === 'stock'
                ? 'bg-[#2D1A11] text-white'
                : 'text-[#5E4D42] hover:bg-[#F2ECE5]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Stock actuel ({materials.length})
          </button>
          <button
            type="button"
            onClick={() => setView('history')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              view === 'history'
                ? 'bg-[#2D1A11] text-white'
                : 'text-[#5E4D42] hover:bg-[#F2ECE5]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Historique ({movements.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs font-medium text-[#24160F] hover:bg-[#F2ECE5]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#78492A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#633A20]"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajouter une matière
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7B70]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              view === 'stock'
                ? 'Rechercher (ex: colle, mousse, vis, fournisseur...)'
                : 'Rechercher dans l’historique (matière, personne, motif...)'
            }
            className="w-full rounded-lg border border-[#E5DBD1] bg-white py-2 pl-9 pr-3 text-xs text-[#24160F] focus:border-[#78492A] focus:outline-none"
          />
        </div>
        {view === 'stock' && (
          <>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs text-[#24160F]"
            >
              <option value="Tous">Toutes catégories</option>
              {RAW_MATERIAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs text-[#5E4D42]">
              <input
                type="checkbox"
                checked={onlyLow}
                onChange={(e) => setOnlyLow(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#78492A]"
              />
              Alertes uniquement
            </label>
          </>
        )}
      </div>

      {/* STOCK TABLE */}
      {view === 'stock' ? (
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">Matière première</th>
                <th className="px-4 py-3 font-medium">Catégorie</th>
                <th className="px-4 py-3 font-medium">Fournisseur</th>
                <th className="px-4 py-3 text-center font-medium">Reste en stock</th>
                <th className="px-4 py-3 text-right font-medium">Valeur HT</th>
                <th className="px-4 py-3 text-center font-medium">Sortie / Entrée</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredMaterials.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-[#8C7B70]">
                    Aucune matière première enregistrée. Cliquez sur{' '}
                    <strong className="text-[#24160F]">Ajouter une matière</strong> (ex : Colle — 50 Bidons).
                  </td>
                </tr>
              ) : (
                filteredMaterials.map((m) => {
                  const isOut = m.quantity <= 0;
                  const isLow = m.quantity <= m.minStock;
                  return (
                    <tr key={m.id} className="border-b border-[#F2ECE5] hover:bg-[#FCF9F6]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#24160F]">{m.name}</p>
                        <p className="text-[11px] text-[#8C7B70]">
                          {m.reference ? `${m.reference} · ` : ''}
                          Seuil : {m.minStock} {m.unit}
                          {m.unitPriceHT > 0 ? ` · ${formatMAD(m.unitPriceHT)}/${m.unit}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#5E4D42]">{m.category}</td>
                      <td className="px-4 py-3 text-[#5E4D42]">{m.supplier || '—'}</td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`font-mono text-base font-bold tabular-nums ${
                            isOut
                              ? 'text-[#9E2F2B]'
                              : isLow
                                ? 'text-[#B4620A]'
                                : 'text-[#1B6B4F]'
                          }`}
                        >
                          {m.quantity}
                        </span>
                        <span className="ml-1 text-[11px] text-[#5E4D42]">{m.unit}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#24160F]">
                        {formatMAD(round2(m.quantity * m.unitPriceHT))}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            disabled={m.quantity <= 0}
                            onClick={() => openMove(m, 'sortie')}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#9E2F2B]/30 bg-[#9E2F2B]/5 px-2.5 py-1.5 text-[11px] font-semibold text-[#9E2F2B] transition hover:bg-[#9E2F2B]/15 disabled:opacity-40"
                          >
                            <ArrowDownCircle className="h-3.5 w-3.5" />
                            Sortie
                          </button>
                          <button
                            type="button"
                            onClick={() => openMove(m, 'entree')}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#1B6B4F]/30 bg-[#1B6B4F]/5 px-2.5 py-1.5 text-[11px] font-semibold text-[#1B6B4F] transition hover:bg-[#1B6B4F]/15"
                          >
                            <ArrowUpCircle className="h-3.5 w-3.5" />
                            Entrée
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            className="rounded border border-[#E5DBD1] p-1.5 text-[#5E4D42] hover:bg-[#F2ECE5]"
                            aria-label="Modifier"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(m)}
                              className="rounded border border-[#9E2F2B]/25 p-1.5 text-[#9E2F2B] hover:bg-[#9E2F2B]/10"
                              aria-label="Supprimer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        /* MOVEMENTS HISTORY TABLE */
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">Date &amp; heure</th>
                <th className="px-4 py-3 font-medium">Matière</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 text-center font-medium">Calcul (Avant → Reste)</th>
                <th className="px-4 py-3 font-medium">Fait par</th>
                <th className="px-4 py-3 font-medium">Motif / Atelier</th>
              </tr>
            </thead>
            <tbody>
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-[#8C7B70]">
                    Aucun mouvement enregistré pour le moment.
                  </td>
                </tr>
              ) : (
                filteredMovements.map((mv) => (
                  <tr key={mv.id} className="border-b border-[#F2ECE5] hover:bg-[#FCF9F6]">
                    <td className="px-4 py-3 font-mono tabular-nums text-[#5E4D42]">
                      {mv.createdAt ? formatDateTimeFR(mv.createdAt.toDate()) : 'À l’instant'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#24160F]">{mv.materialName}</td>
                    <td
                      className={`px-4 py-3 font-semibold ${
                        mv.type === 'sortie' ? 'text-[#9E2F2B]' : 'text-[#1B6B4F]'
                      }`}
                    >
                      {mv.type === 'sortie' ? 'Sortie (−)' : 'Entrée (+)'}
                    </td>
                    <td className="px-4 py-3 text-center font-mono tabular-nums">
                      <span className="text-[#8C7B70]">{mv.beforeQty}</span>
                      <span
                        className={`mx-1.5 font-bold ${
                          mv.type === 'sortie' ? 'text-[#9E2F2B]' : 'text-[#1B6B4F]'
                        }`}
                      >
                        {mv.type === 'sortie' ? `− ${mv.quantity}` : `+ ${mv.quantity}`}
                      </span>
                      <span className="text-[#C9B9AA]">=</span>
                      <span className="ml-1.5 font-bold text-[#24160F]">
                        {mv.afterQty} {mv.unit}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-[#24160F]">{mv.actorName}</td>
                    <td className="px-4 py-3 text-[#5E4D42]">{mv.reason || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL: ADD / EDIT RAW MATERIAL */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Modifier la matière première' : 'Nouvelle matière première'}
      >
        <form onSubmit={handleSaveMaterial} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="font-medium text-[#5E4D42] sm:col-span-2">
              Désignation (ex : Colle à bois D3, Mousse HD 30kg)
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Ex : Colle à bois D3"
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Référence (optionnel)
              <input
                value={form.reference}
                onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))}
                placeholder="MP-COL-01"
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Catégorie
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm"
              >
                {RAW_MATERIAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">
              Quantité en stock
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.quantity}
                onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Unité
              <select
                value={form.unit}
                onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm"
              >
                {RAW_MATERIAL_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">
              Seuil d’alerte stock bas
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.minStock}
                onChange={(e) => setForm((f) => ({ ...f, minStock: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Prix unitaire HT (DH)
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.unitPriceHT}
                onChange={(e) => setForm((f) => ({ ...f, unitPriceHT: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42] sm:col-span-2">
              Fournisseur habituel
              <input
                list="mp-suppliers-list"
                value={form.supplier}
                onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))}
                placeholder="Sélectionner ou saisir un fournisseur"
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              />
              <datalist id="mp-suppliers-list">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </label>
            <label className="font-medium text-[#5E4D42] sm:col-span-2">
              Notes / Emplacement magasin
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-xs"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#78492A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#633A20] disabled:opacity-60"
            >
              {saving ? 'Enregistrement...' : editing ? 'Mettre à jour' : 'Ajouter'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: SORTIE / ENTREE WITH LIVE CALCULATOR (e.g. 50 - 7 = 43) */}
      <Modal
        open={!!moveTarget}
        onClose={() => setMoveTarget(null)}
        title={
          moveTarget
            ? moveType === 'sortie'
              ? `Sortie de stock — ${moveTarget.name}`
              : `Entrée de stock — ${moveTarget.name}`
            : ''
        }
      >
        {moveTarget && (
          <form onSubmit={handleConfirmMove} className="space-y-4 text-xs">
            {/* Switch between Sortie and Entrée inside the modal */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMoveType('sortie')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition ${
                  moveType === 'sortie'
                    ? 'border-[#9E2F2B] bg-[#9E2F2B] text-white'
                    : 'border-[#E5DBD1] bg-white text-[#5E4D42]'
                }`}
              >
                <ArrowDownCircle className="h-4 w-4" />
                Prendre (Sortie −)
              </button>
              <button
                type="button"
                onClick={() => setMoveType('entree')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition ${
                  moveType === 'entree'
                    ? 'border-[#1B6B4F] bg-[#1B6B4F] text-white'
                    : 'border-[#E5DBD1] bg-white text-[#5E4D42]'
                }`}
              >
                <ArrowUpCircle className="h-4 w-4" />
                Ajouter (Entrée +)
              </button>
            </div>

            <label className="block font-medium text-[#5E4D42]">
              {moveType === 'sortie'
                ? `Combien voulez-vous prendre ? (${moveTarget.unit})`
                : `Combien voulez-vous ajouter ? (${moveTarget.unit})`}
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                autoFocus
                value={moveQty}
                onChange={(e) => setMoveQty(e.target.value)}
                placeholder="Ex : 7"
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2.5 font-mono text-base font-bold text-[#24160F] focus:border-[#78492A] focus:outline-none"
              />
            </label>

            {/* LIVE CALCULATION PREVIEW */}
            <div
              className={`rounded-xl border p-4 text-center ${
                moveType === 'sortie' && parsedMoveQty > moveTarget.quantity
                  ? 'border-[#9E2F2B]/40 bg-[#9E2F2B]/5'
                  : 'border-[#E5DBD1] bg-[#FAF7F4]'
              }`}
            >
              <div className="flex items-center justify-center gap-3 font-mono text-sm sm:text-base">
                <div>
                  <p className="text-[10px] font-sans uppercase tracking-wider text-[#8C7B70]">
                    Actuel
                  </p>
                  <p className="text-lg font-bold tabular-nums text-[#24160F]">
                    {moveTarget.quantity}
                  </p>
                </div>
                <span
                  className={`text-xl font-bold ${
                    moveType === 'sortie' ? 'text-[#9E2F2B]' : 'text-[#1B6B4F]'
                  }`}
                >
                  {moveType === 'sortie' ? '−' : '+'}
                </span>
                <div>
                  <p className="text-[10px] font-sans uppercase tracking-wider text-[#8C7B70]">
                    {moveType === 'sortie' ? 'Pris' : 'Ajouté'}
                  </p>
                  <p
                    className={`text-lg font-bold tabular-nums ${
                      moveType === 'sortie' ? 'text-[#9E2F2B]' : 'text-[#1B6B4F]'
                    }`}
                  >
                    {parsedMoveQty}
                  </p>
                </div>
                <span className="text-xl font-bold text-[#8C7B70]">=</span>
                <div>
                  <p className="text-[10px] font-sans uppercase tracking-wider text-[#8C7B70]">
                    Reste
                  </p>
                  <p
                    className={`text-2xl font-bold tabular-nums ${
                      previewAfterQty < 0
                        ? 'text-[#9E2F2B]'
                        : previewAfterQty <= moveTarget.minStock
                          ? 'text-[#B4620A]'
                          : 'text-[#1B6B4F]'
                    }`}
                  >
                    {previewAfterQty}
                  </p>
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-[#5E4D42]">
                {moveType === 'sortie' && parsedMoveQty > moveTarget.quantity
                  ? `Stock insuffisant : il ne reste que ${moveTarget.quantity} ${moveTarget.unit}.`
                  : `Nouveau stock après validation : ${previewAfterQty} ${moveTarget.unit}`}
              </p>
            </div>

            <label className="block font-medium text-[#5E4D42]">
              Motif / Chantier / Commande (optionnel)
              <input
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder="Ex : Atelier fabrication salon M. Alami"
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-xs text-[#24160F]"
              />
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMoveTarget(null)}
                className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={moveInvalid || moving}
                className={`rounded-lg px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                  moveType === 'sortie'
                    ? 'bg-[#9E2F2B] hover:bg-[#822522]'
                    : 'bg-[#1B6B4F] hover:bg-[#14533C]'
                }`}
              >
                {moving
                  ? 'Validation...'
                  : moveType === 'sortie'
                    ? 'Valider la sortie'
                    : 'Valider l’entrée'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
