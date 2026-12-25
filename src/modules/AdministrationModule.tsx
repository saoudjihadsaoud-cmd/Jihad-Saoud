import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Database, LayoutDashboard, Save, Settings, ShieldCheck, Users } from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import { clampStr, formatCompactMAD, formatMAD, round2 } from '../lib/format';
import { seedDemoData } from '../lib/seed';
import {
  DIRECTOR_EMAILS,
  isDirectorEmail,
  POSTE_SUBNAV,
  ROLE_LABELS,
  type AdminSubTab,
  type AuditLog,
  type BankAccount,
  type Cheque,
  type Client,
  type CommercialDoc,
  type CompanySettings,
  type PosSale,
  type Product,
  type Supplier,
  type UserProfile,
  type UserRole,
} from '../types';
import { StatTile } from '../components/ui/StatTile';
import { ModuleHub } from '../components/ModuleHub';
import { RapportsSection } from '../components/RapportsSection';
import { ActivityFeedPanel } from '../components/ActivityFeed';

interface AdministrationModuleProps {
  userProfile: UserProfile;
  settings: CompanySettings;
  users: UserProfile[];
  clients: Client[];
  suppliers: Supplier[];
  cheques: Cheque[];
  products: Product[];
  commercialDocs: CommercialDoc[];
  posSales: PosSale[];
  bankAccounts: BankAccount[];
  auditLogs: AuditLog[];
  demoSeeded: boolean;
  activeSubTab: AdminSubTab | null;
  onChangeSubTab: (sub: AdminSubTab | null) => void;
  onRefresh: () => Promise<void>;
}

export const AdministrationModule: React.FC<AdministrationModuleProps> = ({
  userProfile,
  settings,
  users,
  clients,
  suppliers,
  cheques,
  products,
  commercialDocs,
  posSales,
  bankAccounts,
  auditLogs,
  demoSeeded,
  activeSubTab,
  onChangeSubTab,
  onRefresh,
}) => {
  const tab = activeSubTab;
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const [form, setForm] = useState<CompanySettings>({ ...settings });

  const kpis = useMemo(() => {
    const caFacture = round2(
      commercialDocs
        .filter((d) => d.docType === 'facture' && d.status !== 'annule')
        .reduce((s, d) => s + d.totalTTC, 0)
    );
    const caCaisse = round2(
      posSales.filter((s) => s.status === 'validee').reduce((s, x) => s + x.totalTTC, 0)
    );
    const caTotal = round2(caFacture + caCaisse);
    const creances = round2(
      commercialDocs
        .filter((d) => d.docType === 'facture' && d.status !== 'annule')
        .reduce((s, d) => s + Math.max(0, d.totalTTC - d.paidAmount), 0)
    );
    const stockValue = round2(products.reduce((s, p) => s + p.stock * p.purchasePriceHT, 0));
    const treasury = round2(bankAccounts.reduce((s, a) => s + a.balance, 0));
    return { caFacture, caCaisse, caTotal, creances, stockValue, treasury };
  }, [commercialDocs, posSales, products, bankAccounts]);

  const stockByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const val = p.stock * p.salePriceHT;
      map.set(p.category, round2((map.get(p.category) || 0) + val));
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name: name.length > 16 ? name.slice(0, 16) + '…' : name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [products]);

  const revenueComparison = useMemo(
    () => [
      { label: 'Facturation B2B/B2C', value: kpis.caFacture },
      { label: 'Ventes Caisse POS', value: kpis.caCaisse },
      { label: 'Créances en attente', value: kpis.creances },
      { label: 'Trésorerie nette', value: kpis.treasury },
    ],
    [kpis]
  );

  const handleSeed = async () => {
    setSeeding(true);
    setNotice(null);
    try {
      const created = await seedDemoData();
      setNotice(
        created
          ? 'Données de démonstration chargées avec succès dans tous les modules.'
          : 'Les données de démonstration sont déjà initialisées.'
      );
      await onRefresh();
    } finally {
      setSeeding(false);
    }
  };

  const handleUpdateUserRole = async (target: UserProfile, role: UserRole, active: boolean) => {
    if (isDirectorEmail(target.email) && role !== 'directeur') return;
    try {
      await updateDoc(doc(db, 'users', target.id), {
        role,
        active,
        updatedAt: serverTimestamp(),
      });
      await logAudit(
        'Modification droits accès',
        'administration',
        `${target.email} → ${ROLE_LABELS[role]} (${active ? 'Actif' : 'Inactif'})`
      );
      setNotice(`Droits mis à jour pour ${target.displayName}.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${target.id}`);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setNotice(null);
    try {
      await setDoc(doc(db, 'company_settings', 'main'), {
        companyName: clampStr(form.companyName, 120),
        tagline: clampStr(form.tagline || '', 160),
        address: clampStr(form.address || '', 240),
        city: clampStr(form.city || '', 80),
        phone: clampStr(form.phone || '', 40),
        email: clampStr(form.email || '', 120),
        website: clampStr(form.website || '', 120),
        ice: clampStr(form.ice || '', 40),
        ifNumber: clampStr(form.ifNumber || '', 40),
        rc: clampStr(form.rc || '', 40),
        tp: clampStr(form.tp || '', 40),
        cnss: clampStr(form.cnss || '', 40),
        rib: clampStr(form.rib || '', 60),
        defaultTva: Math.min(30, Math.max(0, Number(form.defaultTva) || 20)),
        invoiceFooter: clampStr(form.invoiceFooter || '', 400),
        caissePinEnabled: Boolean(form.caissePinEnabled),
        caissePinCode: clampStr(form.caissePinCode || '1234', 12),
        updatedAt: serverTimestamp(),
        updatedBy: userProfile.uid,
      });
      await logAudit('Mise à jour paramètres société', 'administration', form.companyName);
      setNotice('Paramètres de la société enregistrés.');
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'company_settings/main');
    } finally {
      setSavingSettings(false);
    }
  };

  const BAR_COLORS = ['#78492A', '#1D6B52', '#B4620A', '#36457A', '#A57655', '#5E4D42'];

  const seedButton = !demoSeeded && products.length === 0 ? (
    <button
      type="button"
      disabled={seeding}
      onClick={handleSeed}
      className="inline-flex items-center gap-2 rounded-lg bg-[#78492A] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#633A20] disabled:opacity-60"
    >
      <Database className="h-3.5 w-3.5" />
      {seeding ? 'Chargement...' : 'Charger des données de démonstration'}
    </button>
  ) : null;

  if (!tab) {
    return (
      <ModuleHub
        title="Administration"
        subtitle="Pilotez la société, les droits d’accès et les paramètres depuis le menu de gauche."
        items={POSTE_SUBNAV.administration}
        counts={{ rbac: users.length, audit: auditLogs.length }}
        accentBg="bg-[#78492A]/10"
        accentText="text-[#78492A]"
        icons={{
          dashboard: <LayoutDashboard className="h-5 w-5" />,
          rapports: <BarChart3 className="h-5 w-5" />,
          rbac: <Users className="h-5 w-5" />,
          parametres: <Settings className="h-5 w-5" />,
          audit: <ShieldCheck className="h-5 w-5" />,
        }}
        headerAction={seedButton}
        onSelect={(id) => {
          setNotice(null);
          onChangeSubTab(id as AdminSubTab);
        }}
      />
    );
  }

  const activeSubMeta = POSTE_SUBNAV.administration.find((s) => s.id === tab);

  if (tab === 'rapports') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
            {activeSubMeta?.label || 'Rapports & Statistiques'}
          </h1>
          <p className="text-xs text-[#5E4D42]">{activeSubMeta?.description}</p>
        </div>
        <RapportsSection
          clients={clients}
          suppliers={suppliers}
          products={products}
          commercialDocs={commercialDocs}
          posSales={posSales}
          bankAccounts={bankAccounts}
          cheques={cheques}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
            {activeSubMeta?.label || 'Administration'}
          </h1>
          <p className="text-xs text-[#5E4D42]">{activeSubMeta?.description}</p>
        </div>

        {seedButton}
      </div>

      {notice && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {notice}
        </div>
      )}

      {/* DIRECTION DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Chiffre d’affaires global" value={formatMAD(kpis.caTotal)} tone="accent" hint={`Factures + Caisse`} />
            <StatTile label="Trésorerie disponible" value={formatMAD(kpis.treasury)} tone="positive" />
            <StatTile label="Créances à recouvrer" value={formatMAD(kpis.creances)} tone={kpis.creances > 0 ? 'warning' : 'positive'} />
            <StatTile label="Valeur stock (coût HT)" value={formatMAD(kpis.stockValue)} hint={`${products.length} référence(s)`} />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-[#E5DBD1] bg-white p-5">
              <h3 className="font-display text-sm font-bold text-[#24160F]">
                Répartition financière globale (DH)
              </h3>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueComparison} margin={{ top: 8, right: 12, left: 4, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DE" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5E4D42' }} />
                    <YAxis tickFormatter={(v) => formatCompactMAD(v).replace(' DH', '')} tick={{ fontSize: 11, fill: '#8C7B70' }} />
                    <Tooltip formatter={(val) => formatMAD(Number(val) || 0)} />
                    <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                      {revenueComparison.map((_, i) => (
                        <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5DBD1] bg-white p-5">
              <h3 className="font-display text-sm font-bold text-[#24160F]">
                Valeur du stock en vente HT par famille
              </h3>
              {stockByCategory.length === 0 ? (
                <div className="flex h-64 items-center justify-center text-xs text-[#8C7B70]">
                  Ajoutez des articles ou chargez les données de démonstration pour visualiser le graphique.
                </div>
              ) : (
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stockByCategory} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DE" horizontal={false} />
                      <XAxis type="number" tickFormatter={(v) => formatCompactMAD(v).replace(' DH', '')} tick={{ fontSize: 11, fill: '#8C7B70' }} />
                      <YAxis type="category" dataKey="name" width={125} tick={{ fontSize: 11, fill: '#5E4D42' }} />
                      <Tooltip formatter={(val) => formatMAD(Number(val) || 0)} />
                      <Bar dataKey="value" fill="#78492A" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#E5DBD1] bg-white p-5">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1B6B4F]" />
              <div>
                <h3 className="font-display text-sm font-bold text-[#24160F]">
                  Politique d’accès sécurisée active
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#5E4D42]">
                  Votre compte <strong>Gérant Saoud Abdelmajid</strong> ({DIRECTOR_EMAILS.join(' / ')}) dispose d’un accès intégral aux huit postes (Caisse, Commercial, Achats, Stock &amp; Logistique, Comptabilité, RH, Secrétariat et Administration). Les autres collaborateurs connectés sont placés en attente jusqu’à activation manuelle de leur rôle exact dans l’onglet <strong>Accès &amp; Rôles</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RBAC USERS */}
      {tab === 'rbac' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[740px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">Utilisateur</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Rôle / Poste autorisé</th>
                  <th className="px-4 py-3 font-medium">Statut du compte</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isOwner = isDirectorEmail(u.email);
                  return (
                    <tr key={u.id} className="border-b border-[#F2ECE5]">
                      <td className="px-4 py-3 font-semibold text-[#24160F]">
                        {u.displayName} {isOwner && <span className="text-[#78492A]">(Gérant — Saoud Abdelmajid)</span>}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">{u.email}</td>
                      <td className="px-4 py-3">
                        <select
                          disabled={isOwner}
                          value={u.role}
                          onChange={(e) =>
                            handleUpdateUserRole(u, e.target.value as UserRole, e.target.value !== 'en_attente')
                          }
                          className="rounded-lg border border-[#E5DBD1] bg-white px-2.5 py-1.5 text-xs disabled:opacity-70"
                        >
                          <option value="directeur">Gérant Saoud Abdelmajid (Tous les postes)</option>
                          <option value="commercial">Commercial uniquement</option>
                          <option value="achats">Achats &amp; Fournisseurs</option>
                          <option value="stock">Stock &amp; Logistique</option>
                          <option value="comptable">Comptabilité uniquement</option>
                          <option value="rh">Ressources Humaines (RH)</option>
                          <option value="secretariat">Secrétariat &amp; Accueil</option>
                          <option value="caisse">Caisse POS uniquement</option>
                          <option value="en_attente">En attente (bloqué)</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        {isOwner ? (
                          <span className="font-medium text-[#1B6B4F]">Accès permanent</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleUpdateUserRole(u, u.role, !u.active)}
                            className={`rounded border px-2.5 py-1 text-[11px] font-medium ${
                              u.active
                                ? 'border-[#1B6B4F]/30 text-[#1B6B4F] hover:bg-[#1B6B4F]/10'
                                : 'border-[#9E2F2B]/30 text-[#9E2F2B] hover:bg-[#9E2F2B]/10'
                            }`}
                          >
                            {u.active ? 'Actif (cliquer pour bloquer)' : 'Désactivé (activer)'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-[#E5DBD1] bg-white p-5">
            <h3 className="font-display text-sm font-bold text-[#24160F]">
              Matrice des permissions par rôle
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg bg-[#FAF7F4] p-3">
                <p className="font-bold text-[#78492A]">Gérant — Saoud Abdelmajid</p>
                <p className="mt-1 text-[#5E4D42]">Accès complet : tous les postes, Paie, Paramètres, Audit et gestion des comptes.</p>
              </div>
              <div className="rounded-lg bg-[#FAF7F4] p-3">
                <p className="font-bold text-[#9A5328]">Commercial</p>
                <p className="mt-1 text-[#5E4D42]">Clients, Devis, BC, BL, Factures, Avoirs et catalogue. Aucun accès paie ou administration.</p>
              </div>
              <div className="rounded-lg bg-[#FAF7F4] p-3">
                <p className="font-bold text-[#6E4A2E]">Achats &amp; Fournisseurs</p>
                <p className="mt-1 text-[#5E4D42]">Fournisseurs, réapprovisionnement stock faible et suivi des chèques émis.</p>
              </div>
              <div className="rounded-lg bg-[#FAF7F4] p-3">
                <p className="font-bold text-[#2F5D50]">Stock &amp; Logistique</p>
                <p className="mt-1 text-[#5E4D42]">Inventaire, alertes de rupture et validation des bons de livraison (BL).</p>
              </div>
              <div className="rounded-lg bg-[#FAF7F4] p-3">
                <p className="font-bold text-[#36457A]">Comptabilité</p>
                <p className="mt-1 text-[#5E4D42]">Journaux PCGM, Banque, Chèques, TVA, Paie et consultation factures/tickets.</p>
              </div>
              <div className="rounded-lg bg-[#FAF7F4] p-3">
                <p className="font-bold text-[#7A3F4B]">Ressources Humaines (RH)</p>
                <p className="mt-1 text-[#5E4D42]">Dossiers employés, bulletins de paie CNSS/AMO/IR et validation des congés.</p>
              </div>
              <div className="rounded-lg bg-[#FAF7F4] p-3">
                <p className="font-bold text-[#4D5A6B]">Secrétariat &amp; Accueil</p>
                <p className="mt-1 text-[#5E4D42]">Tâches, rendez-vous, courrier entrant/sortant et annuaire clients/fournisseurs.</p>
              </div>
              <div className="rounded-lg bg-[#FAF7F4] p-3">
                <p className="font-bold text-[#1D6B52]">Caisse POS</p>
                <p className="mt-1 text-[#5E4D42]">Point de vente tactile, tickets et session Z. Ne peut pas modifier les prix ni voir la comptabilité.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COMPANY SETTINGS */}
      {tab === 'parametres' && (
        <form onSubmit={handleSaveSettings} className="space-y-5 rounded-xl border border-[#E5DBD1] bg-white p-6 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="font-medium text-[#5E4D42]">
              Raison sociale
              <input required value={form.companyName} onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Activité / Slogan
              <input value={form.tagline || ''} onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Adresse
              <input value={form.address || ''} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Ville
              <input value={form.city || ''} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Téléphone
              <input value={form.phone || ''} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Email société
              <input value={form.email || ''} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]" />
            </label>
          </div>

          <div className="border-t border-[#EFE7DE] pt-4">
            <h4 className="mb-3 font-display text-sm font-bold text-[#24160F]">Identifiants fiscaux &amp; bancaires (Maroc)</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="font-medium text-[#5E4D42]">ICE
                <input value={form.ice || ''} onChange={(e) => setForm((f) => ({ ...f, ice: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
              </label>
              <label className="font-medium text-[#5E4D42]">IF
                <input value={form.ifNumber || ''} onChange={(e) => setForm((f) => ({ ...f, ifNumber: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
              </label>
              <label className="font-medium text-[#5E4D42]">RC
                <input value={form.rc || ''} onChange={(e) => setForm((f) => ({ ...f, rc: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
              </label>
              <label className="font-medium text-[#5E4D42]">Patente (TP)
                <input value={form.tp || ''} onChange={(e) => setForm((f) => ({ ...f, tp: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
              </label>
              <label className="font-medium text-[#5E4D42]">N° CNSS
                <input value={form.cnss || ''} onChange={(e) => setForm((f) => ({ ...f, cnss: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
              </label>
              <label className="font-medium text-[#5E4D42]">TVA par défaut (%)
                <input type="number" min={0} max={30} value={form.defaultTva} onChange={(e) => setForm((f) => ({ ...f, defaultTva: Number(e.target.value) }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
              </label>
            </div>
            <label className="mt-3 block font-medium text-[#5E4D42]">
              RIB bancaire (affiché sur factures)
              <input value={form.rib || ''} onChange={(e) => setForm((f) => ({ ...f, rib: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
          </div>

          <div className="border-t border-[#EFE7DE] pt-4">
            <h4 className="mb-3 font-display text-sm font-bold text-[#24160F]">Sécurité Caisse (Code PIN)</h4>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#24160F]">
                <input
                  type="checkbox"
                  checked={form.caissePinEnabled}
                  onChange={(e) => setForm((f) => ({ ...f, caissePinEnabled: e.target.checked }))}
                  className="h-4 w-4 rounded border-[#C9B9AA] text-[#78492A]"
                />
                Activer le code PIN de verrouillage sur le poste Caisse
              </label>
              {form.caissePinEnabled && (
                <input
                  value={form.caissePinCode || ''}
                  onChange={(e) => setForm((f) => ({ ...f, caissePinCode: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                  placeholder="Code (ex: 1234)"
                  className="w-36 rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm"
                />
              )}
            </div>
          </div>

          <label className="block font-medium text-[#5E4D42]">
            Mentions légales pied de facture
            <textarea rows={2} value={form.invoiceFooter || ''} onChange={(e) => setForm((f) => ({ ...f, invoiceFooter: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-xs" />
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-[#78492A] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#633A20] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {savingSettings ? 'Enregistrement...' : 'Enregistrer les paramètres'}
            </button>
          </div>
        </form>
      )}

      {/* AUDIT LOG */}
      {tab === 'audit' && (
        <ActivityFeedPanel logs={auditLogs} currentUserUid={userProfile.uid} />
      )}
    </div>
  );
};
