import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  BookUser,
  CalendarClock,
  Check,
  ClipboardCheck,
  Mail,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import { clampStr, formatDateFR, todayISO } from '../lib/format';
import {
  POSTE_SUBNAV,
  type Client,
  type OfficeTask,
  type SecretariatSubTab,
  type Supplier,
  type UserProfile,
} from '../types';
import { ModuleHub } from '../components/ModuleHub';
import { Modal } from '../components/ui/Modal';

interface SecretariatModuleProps {
  userProfile: UserProfile;
  tasks: OfficeTask[];
  clients: Client[];
  suppliers: Supplier[];
  activeSubTab: SecretariatSubTab | null;
  onChangeSubTab: (sub: SecretariatSubTab | null) => void;
  onRefresh: () => Promise<void>;
}

export const SecretariatModule: React.FC<SecretariatModuleProps> = ({
  userProfile,
  tasks,
  clients,
  suppliers,
  activeSubTab,
  onChangeSubTab,
  onRefresh,
}) => {
  const tab = activeSubTab;
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    kind: 'tache' as OfficeTask['kind'],
    title: '',
    contactName: '',
    dueDate: todayISO(),
    priority: 'normale' as OfficeTask['priority'],
    notes: '',
  });

  const activeKind: OfficeTask['kind'] | null =
    tab === 'taches' ? 'tache' : tab === 'rdv' ? 'rdv' : tab === 'courrier' ? 'courrier' : null;

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (activeKind && t.kind !== activeKind) return false;
      return (
        !q ||
        t.title.toLowerCase().includes(q) ||
        (t.contactName || '').toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q)
      );
    });
  }, [tasks, activeKind, search]);

  const contacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [
      ...clients.map((c) => ({
        id: `c_${c.id}`,
        role: 'Client',
        name: c.company || c.name,
        contact: c.company ? c.name : '',
        phone: c.phone,
        email: c.email || '',
        city: c.city,
        ice: c.ice || '',
      })),
      ...suppliers.map((s) => ({
        id: `s_${s.id}`,
        role: 'Fournisseur',
        name: s.name,
        contact: s.contactName || '',
        phone: s.phone,
        email: s.email || '',
        city: s.city,
        ice: s.ice || '',
      })),
    ];
    return list.filter(
      (x) =>
        !q ||
        x.name.toLowerCase().includes(q) ||
        x.phone.toLowerCase().includes(q) ||
        x.city.toLowerCase().includes(q) ||
        x.role.toLowerCase().includes(q)
    );
  }, [clients, suppliers, search]);

  const saveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    try {
      await addDoc(collection(db, 'office_tasks'), {
        kind: form.kind,
        title: clampStr(form.title, 160),
        contactName: clampStr(form.contactName, 120),
        dueDate: form.dueDate,
        priority: form.priority,
        status: 'a_faire',
        notes: clampStr(form.notes, 400),
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit('Ajout secrétariat', 'secretariat', form.title);
      setNotice(`Enregistré : "${form.title}".`);
      setModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'office_tasks');
    }
  };

  const toggleDone = async (t: OfficeTask) => {
    const next = t.status === 'termine' ? 'a_faire' : 'termine';
    try {
      await updateDoc(doc(db, 'office_tasks', t.id), {
        status: next,
        updatedAt: serverTimestamp(),
      });
      await logAudit(
        next === 'termine' ? 'Tâche terminée' : 'Tâche rouverte',
        'secretariat',
        t.title
      );
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `office_tasks/${t.id}`);
    }
  };

  const removeTask = async (t: OfficeTask) => {
    try {
      await deleteDoc(doc(db, 'office_tasks', t.id));
      await logAudit('Suppression secrétariat', 'secretariat', t.title);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `office_tasks/${t.id}`);
    }
  };

  if (!tab) {
    return (
      <ModuleHub
        title="Secrétariat & Accueil"
        subtitle="Suivez vos tâches administratives, rendez-vous showroom, courriers et contacts."
        items={POSTE_SUBNAV.secretariat}
        counts={{
          taches: tasks.filter((t) => t.kind === 'tache' && t.status !== 'termine').length,
          rdv: tasks.filter((t) => t.kind === 'rdv' && t.status !== 'termine').length,
          courrier: tasks.filter((t) => t.kind === 'courrier').length,
          annuaire: clients.length + suppliers.length,
        }}
        accentBg="bg-[#5E4D42]/10"
        accentText="text-[#5E4D42]"
        icons={{
          taches: <ClipboardCheck className="h-5 w-5" />,
          rdv: <CalendarClock className="h-5 w-5" />,
          courrier: <Mail className="h-5 w-5" />,
          annuaire: <BookUser className="h-5 w-5" />,
        }}
        onSelect={(id) => {
          setNotice(null);
          setSearch('');
          onChangeSubTab(id as SecretariatSubTab);
        }}
      />
    );
  }

  const meta = POSTE_SUBNAV.secretariat.find((s) => s.id === tab);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
            {meta?.label || 'Secrétariat'}
          </h1>
          <p className="text-xs text-[#5E4D42]">{meta?.description}</p>
        </div>

        {activeKind && (
          <button
            type="button"
            onClick={() => {
              setForm({
                kind: activeKind,
                title: '',
                contactName: '',
                dueDate: todayISO(),
                priority: 'normale',
                notes: '',
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5E4D42] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#493B32]"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajouter
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {notice}
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7B70]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tab === 'annuaire' ? 'Rechercher un client ou fournisseur...' : 'Rechercher...'}
          className="w-full rounded-lg border border-[#E5DBD1] bg-white py-2 pl-9 pr-3 text-xs text-[#24160F]"
        />
      </div>

      {activeKind && (
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">Objet</th>
                <th className="px-4 py-3 font-medium">Contact / Tiers</th>
                <th className="px-4 py-3 font-medium">Échéance</th>
                <th className="px-4 py-3 font-medium">Priorité</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[#8C7B70]">
                    Aucun élément enregistré.
                  </td>
                </tr>
              ) : (
                filteredTasks.map((t) => (
                  <tr key={t.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                    <td className="px-4 py-3">
                      <p className={`font-semibold ${t.status === 'termine' ? 'text-[#8C7B70] line-through' : 'text-[#24160F]'}`}>
                        {t.title}
                      </p>
                      {t.notes && <p className="text-[11px] text-[#8C7B70]">{t.notes}</p>}
                    </td>
                    <td className="px-4 py-3 text-[#5E4D42]">{t.contactName || '—'}</td>
                    <td className="px-4 py-3 font-mono text-[#5E4D42]">{formatDateFR(t.dueDate)}</td>
                    <td
                      className={`px-4 py-3 font-medium capitalize ${
                        t.priority === 'haute' ? 'text-[#9E2F2B]' : t.priority === 'basse' ? 'text-[#8C7B70]' : 'text-[#5E4D42]'
                      }`}
                    >
                      {t.priority}
                    </td>
                    <td className={`px-4 py-3 font-medium ${t.status === 'termine' ? 'text-[#1B6B4F]' : 'text-[#B4620A]'}`}>
                      {t.status === 'termine' ? 'Terminé' : 'En cours'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleDone(t)}
                          className="rounded border border-[#1B6B4F]/30 p-1.5 text-[#1B6B4F] hover:bg-[#1B6B4F]/10"
                          aria-label="Terminer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeTask(t)}
                          className="rounded border border-[#E5DBD1] p-1.5 text-[#9E2F2B] hover:bg-[#9E2F2B]/10"
                          aria-label="Supprimer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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

      {tab === 'annuaire' && (
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Nom / Société</th>
                <th className="px-4 py-3 font-medium">Téléphone</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Ville</th>
                <th className="px-4 py-3 font-medium">ICE</th>
              </tr>
            </thead>
            <tbody>
              {contacts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[#8C7B70]">
                    Aucun contact trouvé.
                  </td>
                </tr>
              ) : (
                contacts.map((c) => (
                  <tr key={c.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                    <td className={`px-4 py-3 font-medium ${c.role === 'Client' ? 'text-[#9A5328]' : 'text-[#36457A]'}`}>
                      {c.role}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#24160F]">{c.name}</p>
                      {c.contact && <p className="text-[11px] text-[#8C7B70]">{c.contact}</p>}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#5E4D42]">{c.phone || '—'}</td>
                    <td className="px-4 py-3 text-[#5E4D42]">{c.email || '—'}</td>
                    <td className="px-4 py-3 text-[#5E4D42]">{c.city}</td>
                    <td className="px-4 py-3 font-mono text-[#5E4D42]">{c.ice || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nouvel enregistrement secrétariat" size="sm">
        <form onSubmit={saveTask} className="space-y-3 text-xs">
          <label className="block font-medium text-[#5E4D42]">Objet *
            <input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
          </label>
          <label className="block font-medium text-[#5E4D42]">Contact / Tiers
            <input value={form.contactName} onChange={(e) => setForm((f) => ({ ...f, contactName: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="font-medium text-[#5E4D42]">Date
              <input type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">Priorité
              <select value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as OfficeTask['priority'] }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm">
                <option value="basse">Basse</option>
                <option value="normale">Normale</option>
                <option value="haute">Haute</option>
              </select>
            </label>
          </div>
          <label className="block font-medium text-[#5E4D42]">Notes
            <textarea rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs">Annuler</button>
            <button type="submit" className="rounded-lg bg-[#5E4D42] px-4 py-2 text-xs font-medium text-white">Enregistrer</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
