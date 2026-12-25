import React, { useEffect, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  History,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  ShoppingBag,
  ShoppingCart,
  UserCheck,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import {
  canAccessPoste,
  POSTE_DEFINITIONS,
  POSTE_SUBNAV,
  ROLE_LABELS,
  type PosteId,
  type UserProfile,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  activePoste: PosteId;
  activeSubTab: string | null;
  showDashboard?: boolean;
  subCounts?: Partial<Record<PosteId, Record<string, number>>>;
  auditCount?: number;
  userProfile: UserProfile;
  companyName: string;
  onNavigate: (poste: PosteId, subTab: string | null) => void;
  onOpenDashboard: () => void;
  onOpenActivity: () => void;
  onShowPostePicker: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const ICONS: Record<PosteId, React.ReactNode> = {
  caisse: <Calculator className="h-4 w-4 shrink-0" />,
  commercial: <Users className="h-4 w-4 shrink-0" />,
  achats: <ShoppingCart className="h-4 w-4 shrink-0" />,
  stock: <Warehouse className="h-4 w-4 shrink-0" />,
  comptabilite: <ShoppingBag className="h-4 w-4 shrink-0" />,
  rh: <UserCheck className="h-4 w-4 shrink-0" />,
  secretariat: <ClipboardList className="h-4 w-4 shrink-0" />,
  administration: <Layers className="h-4 w-4 shrink-0" />,
};

const SHORT_LABELS: Record<PosteId, string> = {
  caisse: 'Caisse',
  commercial: 'Comm.',
  achats: 'Achats',
  stock: 'Stock',
  comptabilite: 'Compta',
  rh: 'RH',
  secretariat: 'Secrét.',
  administration: 'Admin',
};

export const AppShell: React.FC<AppShellProps> = ({
  activePoste,
  activeSubTab,
  showDashboard = false,
  subCounts,
  auditCount,
  userProfile,
  companyName,
  onNavigate,
  onOpenDashboard,
  onOpenActivity,
  onShowPostePicker,
  onSignOut,
  children,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<PosteId, boolean>>({
    caisse: activePoste === 'caisse',
    commercial: activePoste === 'commercial',
    achats: activePoste === 'achats',
    stock: activePoste === 'stock',
    comptabilite: activePoste === 'comptabilite',
    rh: activePoste === 'rh',
    secretariat: activePoste === 'secretariat',
    administration: activePoste === 'administration',
  });

  useEffect(() => {
    setExpanded((prev) => (prev[activePoste] ? prev : { ...prev, [activePoste]: true }));
  }, [activePoste]);

  const accessiblePostes = POSTE_DEFINITIONS.filter((p) =>
    canAccessPoste(userProfile.role, p.id)
  );
  const currentPosteDef = POSTE_DEFINITIONS.find((p) => p.id === activePoste);
  const currentSubDef = activeSubTab
    ? POSTE_SUBNAV[activePoste]?.find((s) => s.id === activeSubTab)
    : undefined;

  const toggleExpand = (id: PosteId, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleParentClick = (id: PosteId) => {
    if (activePoste !== id) {
      setExpanded((prev) => ({ ...prev, [id]: true }));
      onNavigate(id, null);
    } else if (activeSubTab !== null) {
      onNavigate(id, null);
      setExpanded((prev) => ({ ...prev, [id]: true }));
    } else {
      setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
    }
    setDrawerOpen(false);
  };

  const handleSubClick = (posteId: PosteId, subId: string) => {
    setExpanded((prev) => ({ ...prev, [posteId]: true }));
    onNavigate(posteId, subId);
    setDrawerOpen(false);
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#2D1A11] text-[#F8F5F1]">
      {/* Brand mark */}
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
        <img
          src="/logo-square.png"
          alt={companyName}
          className="h-10 w-10 shrink-0 rounded-lg border border-[#D8B296]/30 object-cover"
        />
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold leading-tight text-white">
            Solutions d'Ameublement
          </p>
          <p className="truncate text-[11px] text-[#D8B296]">Gestion intégrée</p>
        </div>
      </div>

      {/* Workstations + collapsible indented sub-items */}
      <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            onOpenDashboard();
          }}
          className={`mb-2 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
            showDashboard
              ? 'bg-[#78492A] text-white shadow-sm'
              : 'text-[#E8DCD2] hover:bg-white/8 hover:text-white'
          }`}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          <span className="truncate">Tableau de bord</span>
        </button>

        <p className="px-3 pb-1.5 text-[11px] font-medium text-[#C4A692]">Postes autorisés</p>
        {accessiblePostes.map((poste) => {
          const isPosteActive = !showDashboard && activePoste === poste.id;
          const isOpen = expanded[poste.id];
          const items = POSTE_SUBNAV[poste.id] || [];
          const counts = subCounts?.[poste.id];

          return (
            <div key={poste.id} className="space-y-0.5">
              <div
                className={`flex w-full items-center justify-between gap-1 rounded-lg transition ${
                  isPosteActive && activeSubTab === null
                    ? 'bg-[#78492A] text-white shadow-sm'
                    : isPosteActive
                      ? 'bg-white/10 text-white'
                      : 'text-[#E8DCD2] hover:bg-white/8 hover:text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleParentClick(poste.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left text-sm font-medium"
                >
                  {ICONS[poste.id]}
                  <span className="truncate">{poste.title}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => toggleExpand(poste.id, e)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-r-lg text-[#D8B296] hover:bg-white/10 hover:text-white"
                  aria-label={isOpen ? `Replier ${poste.title}` : `Déplier ${poste.title}`}
                >
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {isOpen && items.length > 0 && (
                <div className="ml-5 space-y-0.5 border-l border-white/15 pl-2.5 pt-0.5 pb-1">
                  {items.map((sub) => {
                    const isSubActive = isPosteActive && activeSubTab === sub.id;
                    const count = counts?.[sub.id];
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSubClick(poste.id, sub.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition ${
                          isSubActive
                            ? 'bg-[#78492A] font-semibold text-white'
                            : 'font-normal text-[#DFCFC2] hover:bg-white/8 hover:text-white'
                        }`}
                      >
                        <span className="truncate">{sub.label}</span>
                        {typeof count === 'number' && (
                          <span
                            className={`shrink-0 tabular-nums text-[11px] ${
                              isSubActive ? 'text-[#F5E6D9]' : 'text-[#A88F7D]'
                            }`}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        <div className="my-4 border-t border-white/10" />

        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            onOpenActivity();
          }}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E8DCD2] transition hover:bg-white/10 hover:text-white"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <History className="h-4 w-4 shrink-0 text-[#D8B296]" />
            <span className="truncate">Activité de l’équipe</span>
          </span>
          {typeof auditCount === 'number' && auditCount > 0 && (
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#D8B296]">
              {auditCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            onShowPostePicker();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#D8B296] transition hover:bg-white/10 hover:text-white"
        >
          <LayoutGrid className="h-4 w-4 shrink-0" />
          <span className="truncate">Écran de choix des postes</span>
        </button>
      </nav>

      {/* Footer user & install */}
      <div className="space-y-3 border-t border-white/10 p-4">
        <PWAInstallButton variant="dark" className="w-full" />

        <div className="rounded-lg bg-white/5 px-3 py-2.5">
          <p className="truncate text-xs font-semibold text-white">{userProfile.displayName}</p>
          <p className="truncate text-[11px] text-[#D8B296]">{ROLE_LABELS[userProfile.role]}</p>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 py-2 text-xs font-medium text-[#E8DCD2] transition hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Déconnexion
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8F5F1] text-[#24160F]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 md:fixed md:inset-y-0 md:left-0 md:block">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex md:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <div className="fixed inset-0 bg-[#1F120B]/60 backdrop-blur-[1px]" />
          <div
            className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-3 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-lg text-[#D8B296] hover:bg-white/10"
              aria-label="Fermer le menu"
            >
              <X className="h-4 w-4" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col md:pl-64">
        {/* Top Bar Contract: single row, concise breadcrumb + single-line actions */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#E5DBD1] bg-white/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#24160F] hover:bg-[#F2ECE5] md:hidden"
              aria-label="Ouvrir le menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden truncate font-medium text-[#8C7B70] lg:inline">
                {companyName}
              </span>
              <span className="hidden text-[#C9B9AA] lg:inline">/</span>
              {showDashboard ? (
                <span className="truncate font-display font-bold text-[#24160F]">
                  Tableau de bord
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate(activePoste, null)}
                    className={`truncate transition ${
                      currentSubDef
                        ? 'font-medium text-[#8C7B70] hover:text-[#24160F]'
                        : 'font-display font-bold text-[#24160F]'
                    }`}
                  >
                    {currentPosteDef?.title}
                  </button>
                  {currentSubDef && (
                    <>
                      <span className="text-[#C9B9AA]">/</span>
                      <span className="truncate font-display font-bold text-[#24160F]">
                        {currentSubDef.label}
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenActivity}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5DBD1] bg-[#FAF7F4] px-2.5 py-1.5 text-xs font-medium text-[#24160F] transition hover:border-[#C49A7A] hover:bg-[#F2ECE5]"
              aria-label="Voir qui a fait quoi"
            >
              <History className="h-3.5 w-3.5 text-[#78492A]" />
              <span>Activité</span>
              {typeof auditCount === 'number' && auditCount > 0 && (
                <span className="hidden font-mono text-[11px] tabular-nums text-[#78492A] sm:inline">
                  {auditCount}
                </span>
              )}
            </button>
            <span className="hidden whitespace-nowrap text-xs text-[#5E4D42] lg:inline">
              {userProfile.displayName} · {ROLE_LABELS[userProfile.role]}
            </span>
            <PWAInstallButton variant="subtle" className="hidden sm:inline-flex" />
          </div>
        </header>

        {/* Active Module */}
        <main className="min-w-0 flex-1 px-4 pb-20 pt-5 sm:px-6 md:pb-8">{children}</main>

        {/* Compact Mobile Bottom Navigation Bar */}
        {accessiblePostes.length > 1 && (
          <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-[#E5DBD1] bg-white/95 px-1 backdrop-blur-sm md:hidden">
            {accessiblePostes.slice(0, accessiblePostes.length > 4 ? 4 : accessiblePostes.length).map((poste) => {
              const active = activePoste === poste.id;
              return (
                <button
                  key={poste.id}
                  type="button"
                  onClick={() => onNavigate(poste.id, null)}
                  className={`flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${
                    active ? 'text-[#78492A]' : 'text-[#8C7B70]'
                  }`}
                >
                  {ICONS[poste.id]}
                  <span className="truncate">{SHORT_LABELS[poste.id]}</span>
                </button>
              );
            })}
            {accessiblePostes.length > 4 && (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#8C7B70] transition hover:text-[#78492A]"
              >
                <Menu className="h-4 w-4 shrink-0" />
                <span className="truncate">Plus</span>
              </button>
            )}
          </nav>
        )}
      </div>
    </div>
  );
};
