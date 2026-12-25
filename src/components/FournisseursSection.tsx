import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { Download, Pencil, Plus, Search, Trash2, Wallet } from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import { clampStr, exportToCsv, formatMAD, round2 } from '../lib/format';
import {
  SUPPLIER_CATEGORIES,
  SUPPLIER_PAYMENT_TERMS,
  type Supplier,
  type UserProfile,
} from '../types';
import { Modal } from './ui/Modal';
import { StatTile } from './ui/StatTile';

interface FournisseursSectionProps {
  userProfile: UserProfile;
  suppliers: Supplier[];
  onRefresh: () => Promise<void>;
}

const EMPTY_FORM = {
  name: '',
  contactName: '',
  category: SUPPLIER_CATEGORIES[0],
  ice: '',
  rc: '',
  ifNumber: '',
  phone: '',
  email: '',
  city: 'Casablanca',
  address: '',
  paymentTerms: SUPPLIER_PAYMENT_TERMS[1],
  balanceDue: '0',
  notes: '',
  active: true,
};

export const FournisseursSection: React.FC<FournisseursSectionProps> = ({
  userProfile,
  suppliers,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Tous');
  const [onlyWithDebt, setOnlyWithDebt] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [payTarget, setPayTarget] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState('');

  const kpis = useMemo(() => {
    const activeCount = suppliers.filter((s) => s.active).length;
    const totalDue = round2(suppliers.reduce((sum, s) => sum + (s.balanceDue || 0), 0));
    const withDebtCount = suppliers.filter((s) => (s.balanceDue || 0) > 0).length;
    const citiesCount = new Set(suppliers.map((s) => s.city.trim()).filter(Boolean)).size;
    return { activeCount, totalDue, withDebtCount, citiesCount };
  }, [suppliers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (categoryFilter !== 'Tous' && s.category !== categoryFilter) return false;
      if (onlyWithDebt && (s.balanceDue || 0) <= 0) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.contactName || '').toLowerCase().includes(q) ||
        (s.ice || '').toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
      );
    });
  }, [suppliers, search, categoryFilter, onlyWithDebt]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setForm({
      name: s.name,
      contactName: s.contactName || '',
      category: s.category,
      ice: s.ice || '',
      rc: s.rc || '',
      ifNumber: s.ifNumber || '',
      phone: s.phone,
      email: s.email || '',
      city: s.city,
      address: s.address || '',
      paymentTerms: s.paymentTerms || SUPPLIER_PAYMENT_TERMS[1],
      balanceDue: String(s.balanceDue || 0),
      notes: s.notes || '',
      active: s.active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setNotice(null);
    const payload = {
      name: clampStr(form.name, 140),
      contactName: clampStr(form.contactName, 120),
      category: clampStr(form.category, 80),
      ice: clampStr(form.ice, 40),
      rc: clampStr(form.rc, 40),
      ifNumber: clampStr(form.ifNumber, 40),
      phone: clampStr(form.phone, 40),
      email: clampStr(form.email, 120),
      city: clampStr(form.city, 80),
      address: clampStr(form.address, 240),
      paymentTerms: clampStr(form.paymentTerms, 80),
      balanceDue: Math.max(0, round2(Number(form.balanceDue) || 0)),
      notes: clampStr(form.notes, 400),
      active: form.active,
    };

    try {
      if (editing) {
        await updateDoc(doc(db, 'suppliers', editing.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        await logAudit('Modification fournisseur', 'fournisseurs', payload.name);
        setNotice(`Fournisseur "${payload.name}" mis à jour.`);
      } else {
        await addDoc(collection(db, 'suppliers'), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAudit('Création fournisseur', 'fournisseurs', payload.name);
        setNotice(`Fournisseur "${payload.name}" ajouté.`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(
        error,
        editing ? OperationType.UPDATE : OperationType.CREATE,
        editing ? `suppliers/${editing.id}` : 'suppliers'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const paid = Math.max(0, round2(Number(payAmount) || 0));
    if (paid <= 0) return;
    const nextBalance = Math.max(0, round2((payTarget.balanceDue || 0) - paid));
    try {
      await updateDoc(doc(db, 'suppliers', payTarget.id), {
        balanceDue: nextBalance,
        updatedAt: serverTimestamp(),
      });
      await logAudit(
        'Règlement fournisseur',
        'fournisseurs',
        `${payTarget.name}: -${formatMAD(paid)} (reste ${formatMAD(nextBalance)})`
      );
      setNotice(`Règlement de ${formatMAD(paid)} enregistré pour ${payTarget.name}.`);
      setPayTarget(null);
      setPayAmount('');
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `suppliers/${payTarget.id}`);
    }
  };

  const handleDelete = async (s: Supplier) => {
    if (userProfile.role !== 'directeur') return;
    try {
      await deleteDoc(doc(db, 'suppliers', s.id));
      await logAudit('Suppression fournisseur', 'fournisseurs', s.name);
      setNotice(`Fournisseur "${s.name}" supprimé.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `suppliers/${s.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Fournisseurs actifs" value={String(kpis.activeCount)} tone="accent" hint={`${suppliers.length} fiche(s) au total`} />
        <StatTile
          label="Soldes dus (Dettes F/rs)"
          value={formatMAD(kpis.totalDue)}
          tone={kpis.totalDue > 0 ? 'warning' : 'positive'}
          hint={`${kpis.withDebtCount} avec encours`}
        />
        <StatTile label="Avec solde en cours" value={String(kpis.withDebtCount)} />
        <StatTile label="Villes couvertes" value={String(kpis.citiesCount)} />
      </div>

      {notice && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {notice}
        </div>
      )}

      {/* Filter & action toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7B70]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par raison sociale, contact, ICE, ville..."
              className="w-full rounded-lg border border-[#E5DBD1] bg-white py-2 pl-9 pr-3 text-xs text-[#24160F] focus:border-[#78492A] focus:outline-none"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs text-[#24160F]"
          >
            <option value="Tous">Toutes catégories</option>
            {SUPPLIER_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setOnlyWithDebt((v) => !v)}
            className={`whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-medium transition ${
              onlyWithDebt
                ? 'border-[#B4620A]/40 bg-[#B4620A]/10 text-[#B4620A]'
                : 'border-[#E5DBD1] bg-white text-[#5E4D42] hover:bg-[#F2ECE5]'
            }`}
          >
            Avec solde dû
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportToCsv(
                'fournisseurs_solutions_ameublement.csv',
                ['Raison sociale', 'Contact', 'Catégorie', 'ICE', 'RC', 'IF', 'Téléphone', 'Email', 'Ville', 'Conditions', 'Solde dû'],
                filtered.map((s) => [
                  s.name,
                  s.contactName || '',
                  s.category,
                  s.ice || '',
                  s.rc || '',
                  s.ifNumber || '',
                  s.phone,
                  s.email || '',
                  s.city,
                  s.paymentTerms || '',
                  s.balanceDue,
                ])
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#78492A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#633A20]"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouveau fournisseur
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
        <table className="w-full min-w-[860px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
              <th className="px-4 py-3 font-medium">Fournisseur</th>
              <th className="px-4 py-3 font-medium">Catégorie</th>
              <th className="px-4 py-3 font-medium">ICE / RC</th>
              <th className="px-4 py-3 font-medium">Téléphone</th>
              <th className="px-4 py-3 font-medium">Ville</th>
              <th className="px-4 py-3 font-medium">Conditions</th>
              <th className="px-4 py-3 text-right font-medium">Solde dû</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-[#8C7B70]">
                  Aucun fournisseur enregistré. Cliquez sur « Nouveau fournisseur » pour démarrer.
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#24160F]">{s.name}</p>
                    {s.contactName && <p className="text-[11px] text-[#8C7B70]">{s.contactName}</p>}
                  </td>
                  <td className="px-4 py-3 text-[#5E4D42]">{s.category}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#5E4D42]">
                    {s.ice ? `ICE ${s.ice}` : '—'}
                    {s.rc ? <div className="text-[#8C7B70]">RC {s.rc}</div> : null}
                  </td>
                  <td className="px-4 py-3 font-mono text-[#5E4D42]">{s.phone || '—'}</td>
                  <td className="px-4 py-3 text-[#5E4D42]">{s.city}</td>
                  <td className="px-4 py-3 text-[#5E4D42]">{s.paymentTerms || '—'}</td>
                  <td
                    className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                      s.balanceDue > 0 ? 'text-[#B4620A]' : 'text-[#1B6B4F]'
                    }`}
                  >
                    {formatMAD(s.balanceDue || 0)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {s.balanceDue > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(s);
                            setPayAmount(String(s.balanceDue));
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#1B6B4F]/30 px-2 py-1 text-[11px] font-medium text-[#1B6B4F] hover:bg-[#1B6B4F]/10"
                        >
                          <Wallet className="h-3 w-3" />
                          Régler
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        className="rounded border border-[#E5DBD1] p-1.5 text-[#5E4D42] hover:bg-[#F2ECE5]"
                        aria-label="Modifier"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {userProfile.role === 'directeur' && (
                        <button
                          type="button"
                          onClick={() => handleDelete(s)}
                          className="rounded border border-[#E5DBD1] p-1.5 text-[#9E2F2B] hover:bg-[#9E2F2B]/10"
                          aria-label="Supprimer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Modifier le fournisseur' : 'Nouveau fournisseur'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Raison sociale *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Contact principal</label>
              <input
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Catégorie</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm text-[#24160F]"
              >
                {SUPPLIER_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Conditions de paiement</label>
              <select
                value={form.paymentTerms}
                onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm text-[#24160F]"
              >
                {SUPPLIER_PAYMENT_TERMS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Téléphone</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm text-[#24160F]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">ICE</label>
              <input
                value={form.ice}
                onChange={(e) => setForm({ ...form, ice: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm text-[#24160F]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">RC</label>
              <input
                value={form.rc}
                onChange={(e) => setForm({ ...form, rc: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm text-[#24160F]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Identifiant fiscal (IF)</label>
              <input
                value={form.ifNumber}
                onChange={(e) => setForm({ ...form, ifNumber: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm text-[#24160F]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Ville</label>
              <input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Adresse</label>
              <input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Solde dû (MAD)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.balanceDue}
                onChange={(e) => setForm({ ...form, balanceDue: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm text-[#24160F]"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#24160F]">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="h-4 w-4 accent-[#78492A]"
                />
                Fournisseur actif
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">Notes</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#78492A] px-4 py-2 text-xs font-medium text-white hover:bg-[#633A20] disabled:opacity-60"
            >
              {saving ? 'Enregistrement...' : editing ? 'Mettre à jour' : 'Ajouter'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Settle Balance Modal */}
      <Modal
        open={!!payTarget}
        onClose={() => setPayTarget(null)}
        title={payTarget ? `Règlement — ${payTarget.name}` : 'Règlement fournisseur'}
        size="sm"
      >
        {payTarget && (
          <form onSubmit={handleSettle} className="space-y-4">
            <p className="text-xs text-[#5E4D42]">
              Solde actuel dû :{' '}
              <span className="font-mono font-bold text-[#24160F]">
                {formatMAD(payTarget.balanceDue)}
              </span>
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5E4D42]">
                Montant réglé (MAD)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={payTarget.balanceDue}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm text-[#24160F]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs font-medium text-[#5E4D42]"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1B6B4F] px-4 py-2 text-xs font-medium text-white hover:bg-[#15573F]"
              >
                Valider le règlement
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
