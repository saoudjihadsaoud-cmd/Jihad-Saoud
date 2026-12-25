import React, { useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  ClipboardList,
  Clock,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  UserCheck,
  Users,
  Warehouse,
} from 'lucide-react';
import {
  canAccessPoste,
  POSTE_DEFINITIONS,
  ROLE_LABELS,
  type PosteId,
  type UserProfile,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  isAuthenticated: boolean;
  userProfile: UserProfile | null;
  authLoading: boolean;
  authError: string | null;
  rememberPoste: boolean;
  selectedPoste: PosteId;
  onSelectPoste: (poste: PosteId) => void;
  onToggleRemember: (val: boolean) => void;
  onGoogleSignIn: (targetPoste: PosteId) => void;
  onEnterPoste: (poste: PosteId) => void;
  onOpenDashboard?: () => void;
  onSignOut: () => void;
}

const POSTE_ICONS: Record<PosteId, React.ReactNode> = {
  caisse: <Calculator className="h-5 w-5" />,
  commercial: <Users className="h-5 w-5" />,
  achats: <ShoppingCart className="h-5 w-5" />,
  stock: <Warehouse className="h-5 w-5" />,
  comptabilite: <ShoppingBag className="h-5 w-5" />,
  rh: <UserCheck className="h-5 w-5" />,
  secretariat: <ClipboardList className="h-5 w-5" />,
  administration: <Layers className="h-5 w-5" />,
};

export const AuthGate: React.FC<AuthGateProps> = ({
  isAuthenticated,
  userProfile,
  authLoading,
  authError,
  rememberPoste,
  selectedPoste,
  onSelectPoste,
  onToggleRemember,
  onGoogleSignIn,
  onEnterPoste,
  onOpenDashboard,
  onSignOut,
}) => {
  const [accessNotice, setAccessNotice] = useState<string | null>(null);

  const todayLabel = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const handleCardClick = (posteId: PosteId) => {
    setAccessNotice(null);
    onSelectPoste(posteId);
    if (!isAuthenticated || !userProfile) return;
    if (canAccessPoste(userProfile.role, posteId)) {
      onEnterPoste(posteId);
    } else {
      const def = POSTE_DEFINITIONS.find((p) => p.id === posteId);
      setAccessNotice(
        `Accès restreint au poste « ${def?.title} ». Votre rôle actuel (${ROLE_LABELS[userProfile.role]}) ne dispose pas des droits requis. Seul le Gérant Saoud Abdelmajid a accès à tous les modules.`
      );
    }
  };

  if (isAuthenticated && userProfile && (userProfile.role === 'en_attente' || !userProfile.active)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F2EC] p-4 sm:p-8">
        <div className="w-full max-w-md rounded-2xl border border-[#E5DBD1] bg-white p-8 text-center shadow-sm">
          <img
            src="/logo-square.png"
            alt="Solutions d'Ameublement"
            className="mx-auto mb-5 h-16 w-16 rounded-xl border border-[#D8B296]/50 object-cover"
          />
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[#B4620A]/10 text-[#B4620A]">
            <Clock className="h-5 w-5" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#24160F]">
            Compte en attente d’autorisation
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#5E4D42]">
            Bienvenue <strong className="text-[#24160F]">{userProfile.displayName}</strong> ({userProfile.email}).
            Seuls le <strong>Gérant Saoud Abdelmajid</strong> et les comptes validés peuvent accéder au logiciel.
          </p>
          <p className="mt-4 rounded-xl bg-[#F8F5F1] px-4 py-3 text-xs leading-relaxed text-[#5E4D42]">
            Demandez l’activation de votre compte dans <strong>Administration → Accès &amp; Rôles</strong>.
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="mt-6 inline-flex items-center gap-2 rounded-lg border border-[#E5DBD1] bg-white px-5 py-2.5 text-sm font-medium text-[#24160F] transition hover:bg-[#F2ECE5]"
          >
            <LogOut className="h-4 w-4" />
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#F6F2EC] text-[#24160F]">
      {/* Minimal Top Bar */}
      <header className="w-full border-b border-[#E5DBD1] bg-white/85 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/logo-square.png"
              alt="Solutions d'Ameublement"
              className="h-9 w-9 shrink-0 rounded-lg border border-[#D8B296]/50 object-cover"
            />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold tracking-[0.03em] text-[#2D1A11]">
                SOLUTIONS D’AMEUBLEMENT
              </p>
              <p className="hidden truncate text-[11px] text-[#78492A] sm:block">
                Gérant : Saoud Abdelmajid
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <span className="hidden text-xs capitalize text-[#8C7B70] md:inline">{todayLabel}</span>
            <PWAInstallButton variant="light" />
            {isAuthenticated && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5DBD1] bg-white px-3 py-1.5 text-xs font-medium text-[#5E4D42] transition hover:bg-[#EFE7DE] hover:text-[#24160F]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Quitter</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Centered Airy Portal */}
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="w-full max-w-5xl">
          {/* Dignified Brand Crest */}
          <div className="mx-auto max-w-xl text-center">
            <div className="mx-auto inline-flex rounded-2xl border border-[#D8B296]/60 bg-white p-1.5 shadow-sm">
              <img
                src="/logo-square.png"
                alt="Solutions d'Ameublement"
                className="h-16 w-16 rounded-xl object-cover sm:h-20 sm:w-20"
              />
            </div>

            <h1 className="mt-4 font-display text-2xl font-bold tracking-[0.04em] text-[#2D1A11] sm:text-3xl">
              SOLUTIONS D’AMEUBLEMENT
            </h1>
            <p className="mt-1 text-sm font-medium text-[#78492A]">
              Gérant : Saoud Abdelmajid
            </p>
            <div className="mx-auto mt-3 h-px w-20 bg-[#D8B296]" />
            <p className="mt-3 text-sm text-[#5E4D42]">
              {isAuthenticated && userProfile
                ? `Connecté en tant que ${userProfile.displayName} · ${ROLE_LABELS[userProfile.role]}`
                : 'Sélectionnez votre espace de travail pour ouvrir le logiciel.'}
            </p>
            {isAuthenticated && userProfile?.role === 'directeur' && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#1B6B4F]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Accès complet autorisé</span>
              </div>
            )}
          </div>

          {/* Alerts */}
          {(authError || accessNotice) && (
            <div className="mx-auto mt-6 max-w-2xl space-y-2">
              {authError && (
                <div className="rounded-xl border border-[#9E2F2B]/25 bg-[#9E2F2B]/5 px-4 py-3 text-center text-xs text-[#9E2F2B]">
                  {authError}
                </div>
              )}
              {accessNotice && (
                <div className="rounded-xl border border-[#B4620A]/30 bg-[#B4620A]/5 px-4 py-3 text-center text-xs text-[#B4620A]">
                  {accessNotice}
                </div>
              )}
            </div>
          )}

          {/* Symmetrical 4x2 Workstation Grid */}
          <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {POSTE_DEFINITIONS.map((poste) => {
              const allowed = !isAuthenticated || canAccessPoste(userProfile?.role, poste.id);
              const isSelected = selectedPoste === poste.id;

              return (
                <button
                  key={poste.id}
                  type="button"
                  disabled={authLoading}
                  onClick={() => handleCardClick(poste.id)}
                  className={`group relative flex h-full flex-col justify-between rounded-2xl border p-4 text-left transition duration-150 ${
                    !allowed
                      ? 'cursor-not-allowed border-[#E5DBD1] bg-[#FAF8F5] opacity-60'
                      : isSelected
                      ? 'border-[#78492A] bg-white shadow-[0_10px_28px_-14px_rgba(45,26,17,0.3)] ring-1 ring-[#78492A]/20'
                      : 'border-[#E5DBD1] bg-white hover:border-[#C49A7A] hover:shadow-sm'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-xl text-white transition ${
                          allowed ? poste.accentBg : 'bg-[#B5ABA3]'
                        }`}
                      >
                        {POSTE_ICONS[poste.id]}
                      </div>
                      {!allowed ? (
                        <Lock className="h-4 w-4 text-[#8C7B70]" aria-label="Accès réservé" />
                      ) : isSelected ? (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#78492A] text-white">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <ArrowRight className="h-4 w-4 text-[#C9B9AA] transition group-hover:translate-x-0.5 group-hover:text-[#78492A]" />
                      )}
                    </div>

                    <h2 className="mt-3 font-display text-sm font-bold text-[#24160F] sm:text-base">
                      {poste.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#5E4D42]">
                      {poste.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Centered Action Strip */}
          <div className="mx-auto mt-7 flex max-w-2xl flex-col items-center justify-between gap-4 rounded-2xl border border-[#E5DBD1] bg-white px-5 py-4 shadow-sm sm:flex-row">
            <label className="inline-flex cursor-pointer select-none items-center gap-2.5 text-xs font-medium text-[#5E4D42]">
              <input
                type="checkbox"
                checked={rememberPoste}
                onChange={(e) => onToggleRemember(e.target.checked)}
                className="h-4 w-4 rounded border-[#C9B9AA] accent-[#78492A]"
              />
              <span>Toujours ouvrir ce poste sur ce PC</span>
            </label>

            {!isAuthenticated ? (
              <button
                type="button"
                disabled={authLoading}
                onClick={() => onGoogleSignIn(selectedPoste)}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#2D1A11] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#78492A] disabled:opacity-60 sm:w-auto"
              >
                <span>{authLoading ? 'Connexion en cours...' : 'Continuer avec Google'}</span>
                {!authLoading && <ArrowRight className="h-4 w-4" />}
              </button>
            ) : (
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                {onOpenDashboard && (
                  <button
                    type="button"
                    onClick={onOpenDashboard}
                    className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#E5DBD1] bg-[#FAF7F4] px-4 py-2.5 text-sm font-medium text-[#24160F] transition hover:border-[#C49A7A] hover:bg-[#F2ECE5] sm:w-auto"
                  >
                    <LayoutDashboard className="h-4 w-4 text-[#78492A]" />
                    <span>Tableau de bord</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCardClick(selectedPoste)}
                  className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#2D1A11] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#78492A] sm:w-auto"
                >
                  <span>Ouvrir {POSTE_DEFINITIONS.find((p) => p.id === selectedPoste)?.title}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E5DBD1]/70 py-4 text-center text-xs text-[#8C7B70]">
        © {new Date().getFullYear()} Solutions d’Ameublement · Gérant Saoud Abdelmajid · Windows, Android &amp; iPhone
      </footer>
    </div>
  );
};
