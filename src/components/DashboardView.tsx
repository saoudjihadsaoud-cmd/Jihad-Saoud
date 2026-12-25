import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  History,
  LayoutDashboard,
  Package,
  Receipt,
  ShoppingCart,
  TrendingUp,
  UserCheck,
  Users,
  Warehouse,
} from 'lucide-react';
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
import {
  formatCompactMAD,
  formatDateTimeFR,
  formatMAD,
  round2,
  todayISO,
} from '../lib/format';
import {
  canAccessPoste,
  ROLE_LABELS,
  type AuditLog,
  type BankAccount,
  type Cheque,
  type Client,
  type CommercialDoc,
  type HRLeave,
  type OfficeTask,
  type PayrollEmployee,
  type PosSale,
  type PosteId,
  type Product,
  type Supplier,
  type UserProfile,
} from '../types';
import { StatTile } from './ui/StatTile';

interface DashboardViewProps {
  userProfile: UserProfile;
  companyName: string;
  products: Product[];
  clients: Client[];
  suppliers: Supplier[];
  commercialDocs: CommercialDoc[];
  posSales: PosSale[];
  bankAccounts: BankAccount[];
  cheques: Cheque[];
  employees: PayrollEmployee[];
  hrLeaves: HRLeave[];
  officeTasks: OfficeTask[];
  auditLogs: AuditLog[];
  onNavigate: (poste: PosteId, subTab: string | null) => void;
  onOpenActivity: () => void;
}

const CHART_COLORS = ['#78492A', '#1D6B52', '#B4620A', '#36457A', '#A57655', '#5E4D42'];

const MODULE_LABELS: Record<string, string> = {
  commercial: 'Commercial',
  caisse: 'Caisse POS',
  achats: 'Achats',
  stock: 'Stock',
  comptabilite: 'Comptabilité',
  fournisseurs: 'Fournisseurs',
  rh: 'RH',
  secretariat: 'Secrétariat',
  administration: 'Administration',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  userProfile,
  companyName,
  products,
  clients,
  suppliers,
  commercialDocs,
  posSales,
  bankAccounts,
  cheques,
  employees,
  hrLeaves,
  officeTasks,
  auditLogs,
  onNavigate,
  onOpenActivity,
}) => {
  const role = userProfile.role;
  const isDir = role === 'directeur';
  const canComm = canAccessPoste(role, 'commercial');
  const canCaisse = canAccessPoste(role, 'caisse');
  const canAchats = canAccessPoste(role, 'achats');
  const canStock = canAccessPoste(role, 'stock');
  const canCompt = canAccessPoste(role, 'comptabilite');
  const canRH = canAccessPoste(role, 'rh');
  const canSec = canAccessPoste(role, 'secretariat');

  const today = todayISO();
  const todayLabel = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const stats = useMemo(() => {
    const validInvoices = commercialDocs.filter(
      (d) => d.docType === 'facture' && d.status !== 'annule'
    );
    const caFacture = round2(validInvoices.reduce((s, d) => s + d.totalTTC, 0));
    const creances = round2(
      validInvoices.reduce((s, d) => s + Math.max(0, d.totalTTC - d.paidAmount), 0)
    );
    const unpaidInvoices = validInvoices.filter((d) => d.totalTTC - d.paidAmount > 0.01).length;
    const pendingDevis = commercialDocs.filter(
      (d) => d.docType === 'devis' && d.status !== 'annule' && d.status !== 'accepte'
    ).length;
    const pendingBL = commercialDocs.filter(
      (d) => d.docType === 'bl' && d.status !== 'livre' && d.status !== 'annule'
    ).length;

    const validSales = posSales.filter((s) => s.status === 'validee');
    const caCaisse = round2(validSales.reduce((s, x) => s + x.totalTTC, 0));
    const caCaisseToday = round2(
      validSales
        .filter((s) => (s.date || '').slice(0, 10) === today)
        .reduce((s, x) => s + x.totalTTC, 0)
    );

    const lowStock = products.filter((p) => p.active && p.stock <= p.minStock);
    const stockCostValue = round2(
      products.reduce((s, p) => s + p.stock * p.purchasePriceHT, 0)
    );

    const treasury = round2(bankAccounts.reduce((s, a) => s + a.balance, 0));
    const chequesEnAttente = cheques.filter(
      (c) => c.status === 'en_portefeuille' || c.status === 'remis'
    );
    const chequesImpayes = cheques.filter((c) => c.status === 'impaye');
    const chequesAmount = round2(chequesEnAttente.reduce((s, c) => s + c.amount, 0));

    const activeEmployees = employees.filter((e) => e.active);
    const masseSalariale = round2(activeEmployees.reduce((s, e) => s + e.netSalary, 0));
    const paidEmployees = activeEmployees.filter((e) => e.paymentStatus === 'payee').length;
    const pendingLeaves = hrLeaves.filter((l) => l.status === 'en_attente').length;

    const openTasks = officeTasks.filter((t) => t.kind === 'tache' && t.status !== 'termine').length;
    const openRdv = officeTasks.filter((t) => t.kind === 'rdv' && t.status !== 'termine').length;
    const openMail = officeTasks.filter((t) => t.kind === 'courrier' && t.status !== 'termine').length;

    return {
      caFacture,
      caCaisse,
      caCaisseToday,
      caTotal: round2(caFacture + caCaisse),
      creances,
      unpaidInvoices,
      pendingDevis,
      pendingBL,
      lowStock,
      stockCostValue,
      treasury,
      chequesEnAttenteCount: chequesEnAttente.length,
      chequesImpayesCount: chequesImpayes.length,
      chequesAmount,
      activeEmployeesCount: activeEmployees.length,
      masseSalariale,
      paidEmployees,
      pendingLeaves,
      openTasks,
      openRdv,
      openMail,
    };
  }, [commercialDocs, posSales, products, bankAccounts, cheques, employees, hrLeaves, officeTasks, today]);

  // Primary KPI row adapted to role
  const kpiCards = useMemo(() => {
    if (isDir || canCompt) {
      return [
        {
          label: 'Chiffre d’affaires global',
          value: formatMAD(stats.caTotal),
          hint: `Factures + Caisse POS`,
          tone: 'accent' as const,
        },
        {
          label: 'Trésorerie disponible',
          value: formatMAD(stats.treasury),
          hint: `${bankAccounts.length} compte(s)`,
          tone: 'positive' as const,
        },
        {
          label: 'Créances clients',
          value: formatMAD(stats.creances),
          hint: `${stats.unpaidInvoices} facture(s) à solder`,
          tone: (stats.creances > 0 ? 'warning' : 'positive') as 'warning' | 'positive',
        },
        {
          label: 'Chèques en circulation',
          value: formatMAD(stats.chequesAmount),
          hint: `${stats.chequesEnAttenteCount} en cours · ${stats.chequesImpayesCount} impayé(s)`,
          tone: (stats.chequesImpayesCount > 0 ? 'danger' : 'default') as 'danger' | 'default',
        },
      ];
    }
    if (canComm) {
      return [
        {
          label: 'CA Facturé',
          value: formatMAD(stats.caFacture),
          hint: 'Factures validées',
          tone: 'accent' as const,
        },
        {
          label: 'Créances clients',
          value: formatMAD(stats.creances),
          hint: `${stats.unpaidInvoices} facture(s) ouverte(s)`,
          tone: (stats.creances > 0 ? 'warning' : 'positive') as 'warning' | 'positive',
        },
        {
          label: 'Devis en attente',
          value: String(stats.pendingDevis),
          hint: 'À relancer ou convertir',
          tone: 'default' as const,
        },
        {
          label: 'Clients actifs',
          value: String(clients.length),
          hint: `${products.length} article(s) au catalogue`,
          tone: 'positive' as const,
        },
      ];
    }
    if (canAchats || canStock) {
      return [
        {
          label: 'Valeur stock (coût HT)',
          value: formatMAD(stats.stockCostValue),
          hint: `${products.length} référence(s)`,
          tone: 'accent' as const,
        },
        {
          label: 'Alertes stock faible',
          value: String(stats.lowStock.length),
          hint: 'Articles sous le seuil min.',
          tone: (stats.lowStock.length > 0 ? 'warning' : 'positive') as 'warning' | 'positive',
        },
        {
          label: canStock ? 'BL à livrer' : 'Fournisseurs',
          value: String(canStock ? stats.pendingBL : suppliers.length),
          hint: canStock ? 'En attente de confirmation' : 'Partenaires enregistrés',
          tone: 'default' as const,
        },
        {
          label: canAchats ? 'Chèques émis en cours' : 'Clients actifs',
          value: String(
            canAchats
              ? cheques.filter((c) => c.direction === 'emis' && c.status !== 'encaisse' && c.status !== 'annule').length
              : clients.length
          ),
          hint: canAchats ? 'Suivi fournisseurs' : 'Base clients',
          tone: 'default' as const,
        },
      ];
    }
    if (canRH) {
      return [
        {
          label: 'Effectif actif',
          value: String(stats.activeEmployeesCount),
          hint: `${employees.length} dossier(s) total`,
          tone: 'accent' as const,
        },
        {
          label: 'Masse salariale nette',
          value: formatMAD(stats.masseSalariale),
          hint: 'Estimation mensuelle',
          tone: 'default' as const,
        },
        {
          label: 'Salaires payés',
          value: `${stats.paidEmployees} / ${stats.activeEmployeesCount}`,
          hint: 'Période en cours',
          tone: 'positive' as const,
        },
        {
          label: 'Congés en attente',
          value: String(stats.pendingLeaves),
          hint: 'À approuver ou refuser',
          tone: (stats.pendingLeaves > 0 ? 'warning' : 'positive') as 'warning' | 'positive',
        },
      ];
    }
    if (canSec) {
      return [
        {
          label: 'Tâches ouvertes',
          value: String(stats.openTasks),
          hint: 'À traiter',
          tone: (stats.openTasks > 0 ? 'warning' : 'positive') as 'warning' | 'positive',
        },
        {
          label: 'Rendez-vous planifiés',
          value: String(stats.openRdv),
          hint: 'Showroom & direction',
          tone: 'accent' as const,
        },
        {
          label: 'Courriers en suivi',
          value: String(stats.openMail),
          hint: 'Entrants / sortants',
          tone: 'default' as const,
        },
        {
          label: 'Contacts annuaire',
          value: String(clients.length + suppliers.length),
          hint: `${clients.length} clients · ${suppliers.length} fourn.`,
          tone: 'positive' as const,
        },
      ];
    }
    // Caisse fallback
    return [
      {
        label: 'Ventes Caisse du jour',
        value: formatMAD(stats.caCaisseToday),
        hint: 'Tickets validés aujourd’hui',
        tone: 'accent' as const,
      },
      {
        label: 'Total Caisse POS',
        value: formatMAD(stats.caCaisse),
        hint: `${posSales.filter((s) => s.status === 'validee').length} ticket(s)`,
        tone: 'positive' as const,
      },
      {
        label: 'Articles catalogue',
        value: String(products.length),
        hint: `${stats.lowStock.length} stock faible`,
        tone: 'default' as const,
      },
      {
        label: 'Clients enregistrés',
        value: String(clients.length),
        hint: 'Base partagée',
        tone: 'default' as const,
      },
    ];
  }, [
    isDir,
    canCompt,
    canComm,
    canAchats,
    canStock,
    canRH,
    canSec,
    stats,
    bankAccounts.length,
    clients.length,
    products.length,
    suppliers.length,
    cheques,
    employees.length,
    posSales,
  ]);

  // Monthly revenue chart (last 6 months)
  const monthlySalesChart = useMemo(() => {
    const map = new Map<string, { label: string; factures: number; caisse: number }>();
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(d);
      map.set(key, { label: label.charAt(0).toUpperCase() + label.slice(1), factures: 0, caisse: 0 });
    }
    for (const doc of commercialDocs) {
      if (doc.docType === 'facture' && doc.status !== 'annule') {
        const key = (doc.date || '').slice(0, 7);
        const bucket = map.get(key);
        if (bucket) bucket.factures = round2(bucket.factures + doc.totalTTC);
      }
    }
    for (const sale of posSales) {
      if (sale.status === 'validee') {
        const key = (sale.date || '').slice(0, 7);
        const bucket = map.get(key);
        if (bucket) bucket.caisse = round2(bucket.caisse + sale.totalTTC);
      }
    }
    return Array.from(map.values());
  }, [commercialDocs, posSales]);

  // Stock value by category chart
  const stockByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const val = p.stock * p.salePriceHT;
      map.set(p.category, round2((map.get(p.category) || 0) + val));
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({
        name: name.length > 15 ? `${name.slice(0, 15)}…` : name,
        value,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [products]);

  // Role-filtered operational alerts
  const alerts = useMemo(() => {
    const items: Array<{
      id: string;
      label: string;
      detail: string;
      tone: 'warning' | 'danger' | 'info';
      poste: PosteId;
      sub: string | null;
    }> = [];

    if (stats.lowStock.length > 0 && (canStock || canAchats || canComm || isDir)) {
      items.push({
        id: 'stock',
        label: `${stats.lowStock.length} article(s) en stock faible`,
        detail: stats.lowStock
          .slice(0, 3)
          .map((p) => `${p.name} (${p.stock})`)
          .join(', '),
        tone: 'warning',
        poste: canStock ? 'stock' : canAchats ? 'achats' : 'commercial',
        sub: canStock ? 'alertes' : canAchats ? 'reappro' : 'catalogue',
      });
    }
    if (stats.chequesImpayesCount > 0 && (canCompt || isDir)) {
      items.push({
        id: 'chq_imp',
        label: `${stats.chequesImpayesCount} chèque(s) impayé(s)`,
        detail: 'Vérifiez immédiatement la situation des chèques.',
        tone: 'danger',
        poste: 'comptabilite',
        sub: 'cheques',
      });
    }
    if (stats.unpaidInvoices > 0 && (canComm || canCompt || isDir)) {
      items.push({
        id: 'inv',
        label: `${stats.unpaidInvoices} facture(s) non soldée(s)`,
        detail: `Total restant à recouvrer : ${formatMAD(stats.creances)}`,
        tone: 'warning',
        poste: 'commercial',
        sub: 'facture',
      });
    }
    if (stats.pendingBL > 0 && (canStock || canComm || isDir)) {
      items.push({
        id: 'bl',
        label: `${stats.pendingBL} bon(s) de livraison en attente`,
        detail: 'Livraisons à confirmer dans Stock & Logistique.',
        tone: 'info',
        poste: canStock ? 'stock' : 'commercial',
        sub: canStock ? 'livraisons' : 'bl',
      });
    }
    if (stats.pendingLeaves > 0 && (canRH || isDir)) {
      items.push({
        id: 'leaves',
        label: `${stats.pendingLeaves} demande(s) de congé en attente`,
        detail: 'En attente de validation RH.',
        tone: 'info',
        poste: 'rh',
        sub: 'conges',
      });
    }
    if (stats.openTasks > 0 && (canSec || isDir)) {
      items.push({
        id: 'tasks',
        label: `${stats.openTasks} tâche(s) secrétariat ouverte(s)`,
        detail: `${stats.openRdv} rendez-vous · ${stats.openMail} courrier(s)`,
        tone: 'info',
        poste: 'secretariat',
        sub: 'taches',
      });
    }
    return items;
  }, [stats, canStock, canAchats, canComm, canCompt, canRH, canSec, isDir]);

  // Quick shortcuts adapted to role
  const shortcuts = useMemo(() => {
    const list: Array<{ label: string; subLabel: string; poste: PosteId; sub: string | null; icon: React.ReactNode }> = [];
    if (canCaisse)
      list.push({
        label: 'Point de vente',
        subLabel: 'Encaisser un ticket',
        poste: 'caisse',
        sub: 'pos',
        icon: <CreditCard className="h-4 w-4" />,
      });
    if (canComm)
      list.push({
        label: 'Factures',
        subLabel: `${stats.unpaidInvoices} en attente`,
        poste: 'commercial',
        sub: 'facture',
        icon: <Receipt className="h-4 w-4" />,
      });
    if (canCompt)
      list.push({
        label: 'Chèques & TVA',
        subLabel: `${stats.chequesEnAttenteCount} en cours`,
        poste: 'comptabilite',
        sub: 'cheques',
        icon: <TrendingUp className="h-4 w-4" />,
      });
    if (canAchats)
      list.push({
        label: 'Réapprovisionner',
        subLabel: `${stats.lowStock.length} alertes`,
        poste: 'achats',
        sub: 'reappro',
        icon: <ShoppingCart className="h-4 w-4" />,
      });
    if (canStock)
      list.push({
        label: 'Livraisons (BL)',
        subLabel: `${stats.pendingBL} à livrer`,
        poste: 'stock',
        sub: 'livraisons',
        icon: <Warehouse className="h-4 w-4" />,
      });
    if (canRH)
      list.push({
        label: 'Employés & Congés',
        subLabel: `${stats.pendingLeaves} en attente`,
        poste: 'rh',
        sub: 'conges',
        icon: <UserCheck className="h-4 w-4" />,
      });
    if (canSec)
      list.push({
        label: 'Tâches & RDV',
        subLabel: `${stats.openTasks} ouvertes`,
        poste: 'secretariat',
        sub: 'taches',
        icon: <ClipboardList className="h-4 w-4" />,
      });
    if (canComm)
      list.push({
        label: 'Clients',
        subLabel: `${clients.length} fiches`,
        poste: 'commercial',
        sub: 'clients',
        icon: <Users className="h-4 w-4" />,
      });
    return list.slice(0, 6);
  }, [canCaisse, canComm, canCompt, canAchats, canStock, canRH, canSec, stats, clients.length]);

  const recentLogs = useMemo(() => auditLogs.slice(0, 8), [auditLogs]);

  return (
    <div className="space-y-5">
      {/* Header greeting */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E5DBD1] bg-white px-5 py-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-[#78492A]">
            <LayoutDashboard className="h-3.5 w-3.5" />
            <span className="capitalize">{todayLabel}</span>
          </div>
          <h1 className="mt-1 truncate font-display text-xl font-bold tracking-tight text-[#24160F]">
            Bonjour, {userProfile.displayName}
          </h1>
          <p className="text-xs text-[#5E4D42]">
            {companyName} · {ROLE_LABELS[userProfile.role]}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenActivity}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[#E5DBD1] bg-[#FAF7F4] px-4 py-2 text-xs font-semibold text-[#24160F] transition hover:border-[#C49A7A] hover:bg-[#F2ECE5]"
        >
          <History className="h-3.5 w-3.5 text-[#78492A]" />
          <span>Activité de l’équipe ({auditLogs.length})</span>
        </button>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpiCards.map((k) => (
          <StatTile key={k.label} label={k.label} value={k.value} hint={k.hint} tone={k.tone} />
        ))}
      </div>

      {/* Quick Shortcuts */}
      {shortcuts.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {shortcuts.map((sc) => (
            <button
              key={`${sc.poste}-${sc.sub}`}
              type="button"
              onClick={() => onNavigate(sc.poste, sc.sub)}
              className="group flex flex-col justify-between rounded-xl border border-[#E5DBD1] bg-white p-3.5 text-left transition hover:border-[#C49A7A] hover:shadow-sm"
            >
              <div className="flex items-center justify-between text-[#78492A]">
                {sc.icon}
                <ArrowRight className="h-3.5 w-3.5 text-[#C9B9AA] transition group-hover:translate-x-0.5 group-hover:text-[#78492A]" />
              </div>
              <div className="mt-2.5">
                <p className="truncate text-xs font-bold text-[#24160F]">{sc.label}</p>
                <p className="truncate text-[11px] text-[#8C7B70]">{sc.subLabel}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E5DBD1] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#24160F]">
                Évolution des ventes (6 derniers mois)
              </h2>
              <p className="text-[11px] text-[#8C7B70]">
                Facturation commerciale et Caisse POS (DH)
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-[#78492A]" />
          </div>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySalesChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DE" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5E4D42' }} />
                <YAxis
                  tickFormatter={(v) => formatCompactMAD(v).replace(' DH', '')}
                  tick={{ fontSize: 11, fill: '#8C7B70' }}
                  width={48}
                />
                <Tooltip formatter={(val) => formatMAD(Number(val) || 0)} />
                <Bar dataKey="factures" name="Factures" fill="#78492A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="caisse" name="Caisse POS" fill="#1D6B52" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#E5DBD1] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#24160F]">
                Valeur du stock par famille (HT)
              </h2>
              <p className="text-[11px] text-[#8C7B70]">
                Top 6 familles au prix de vente HT
              </p>
            </div>
            <Package className="h-4 w-4 text-[#78492A]" />
          </div>
          {stockByCategory.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-[#8C7B70]">
              Aucun article en stock pour le moment.
            </div>
          ) : (
            <div className="mt-4 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stockByCategory} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DE" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => formatCompactMAD(v).replace(' DH', '')}
                    tick={{ fontSize: 11, fill: '#8C7B70' }}
                  />
                  <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 11, fill: '#5E4D42' }} />
                  <Tooltip formatter={(val) => formatMAD(Number(val) || 0)} />
                  <Bar dataKey="value" name="Valeur HT" radius={[0, 4, 4, 0]}>
                    {stockByCategory.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Split: Alerts & Priorities + Live Team Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Alerts & Priorities */}
        <div className="rounded-xl border border-[#E5DBD1] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#24160F]">
              Alertes &amp; points d’attention
            </h2>
            <CalendarClock className="h-4 w-4 text-[#78492A]" />
          </div>

          {alerts.length === 0 ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl bg-[#1B6B4F]/5 px-4 py-5 text-xs text-[#1B6B4F]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Aucune alerte urgente. Tous vos indicateurs sont au vert.</span>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {alerts.map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => onNavigate(al.poste, al.sub)}
                  className="flex w-full items-start justify-between gap-3 rounded-xl border border-[#EFE7DE] bg-[#FCF9F6] px-3.5 py-3 text-left transition hover:border-[#C49A7A]"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        al.tone === 'danger'
                          ? 'text-[#9E2F2B]'
                          : al.tone === 'warning'
                            ? 'text-[#B4620A]'
                            : 'text-[#36457A]'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#24160F]">{al.label}</p>
                      <p className="truncate text-[11px] text-[#5E4D42]">{al.detail}</p>
                    </div>
                  </div>
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C9B9AA]" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Recent Team Activity */}
        <div className="rounded-xl border border-[#E5DBD1] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#24160F]">
              Dernières actions de l’équipe
            </h2>
            <button
              type="button"
              onClick={onOpenActivity}
              className="text-xs font-medium text-[#78492A] hover:underline"
            >
              Voir tout
            </button>
          </div>

          {recentLogs.length === 0 ? (
            <div className="mt-4 flex h-40 items-center justify-center text-xs text-[#8C7B70]">
              Aucune action récente enregistrée.
            </div>
          ) : (
            <div className="mt-3 divide-y divide-[#F2ECE5]">
              {recentLogs.map((log) => (
                <div key={log.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-1 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-xs text-[#24160F]">
                      <span className="font-semibold">{log.actorName}</span>
                      <span className="mx-1.5 text-[#C9B9AA]">·</span>
                      <span>{log.action}</span>
                    </p>
                    <p className="truncate text-[11px] text-[#5E4D42]">
                      <span className="text-[#78492A]">{MODULE_LABELS[log.module] || log.module}</span>
                      {log.details ? ` — ${log.details}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#8C7B70]">
                    {log.createdAt ? formatDateTimeFR(log.createdAt.toDate()) : 'À l’instant'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
