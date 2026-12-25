import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface Props {
  variant?: 'dark' | 'light' | 'subtle';
  className?: string;
}

export const PWAInstallButton: React.FC<Props> = ({ variant = 'light', className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const baseStyles =
    variant === 'dark'
      ? 'border border-[#D8B296]/35 bg-white/10 text-[#F8F5F1] hover:bg-white/20'
      : variant === 'subtle'
      ? 'border border-[#E5DBD1] bg-[#F8F5F1] text-[#24160F] hover:bg-[#EFE7DE]'
      : 'border border-[#78492A]/25 bg-white text-[#78492A] hover:bg-[#F5EFE9]';

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg px-3 py-2 text-xs font-medium transition ${baseStyles} ${className}`}
      >
        {isIOS ? <Smartphone className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
        <span>{isInstallable ? 'Installer' : 'App PC / Mobile'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F120B]/60 p-4 backdrop-blur-xs"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-[#E5DBD1] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#24160F]">
                  Installer sur Windows ou Téléphone
                </h3>
                <p className="mt-1 text-xs text-[#5E4D42]">
                  Utilisez Solutions d'Ameublement comme un logiciel natif hors-ligne.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-[#8C7B70] hover:bg-[#F2ECE5] hover:text-[#24160F]"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-[#24160F]">
              {isIOS ? (
                <div className="rounded-lg bg-[#F8F5F1] p-3 text-xs leading-relaxed text-[#5E4D42]">
                  <p className="font-semibold text-[#24160F]">Sur iPhone / iPad (Safari)</p>
                  <p className="mt-1">1. Touchez le bouton <strong>Partager</strong> en bas de Safari.</p>
                  <p>2. Sélectionnez <strong>Sur l'écran d'accueil</strong> puis <strong>Ajouter</strong>.</p>
                </div>
              ) : (
                <>
                  <div className="rounded-lg bg-[#F8F5F1] p-3 text-xs leading-relaxed text-[#5E4D42]">
                    <p className="font-semibold text-[#24160F]">Sur Windows (Chrome / Edge)</p>
                    <p className="mt-1">
                      Cliquez sur l'icône d'installation dans la barre d'adresse du navigateur (ou menu ⋮ → <strong>Installer Solutions d'Ameublement ERP</strong>).
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F8F5F1] p-3 text-xs leading-relaxed text-[#5E4D42]">
                    <p className="font-semibold text-[#24160F]">Sur Android (Chrome)</p>
                    <p className="mt-1">
                      Menu ⋮ → <strong>Ajouter à l'écran d'accueil</strong> ou <strong>Installer l'application</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#78492A] py-2.5 text-sm font-medium text-white transition hover:bg-[#633A20]"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg bg-[#B4620A] px-3.5 py-2 text-xs font-medium text-white shadow-lg md:bottom-4">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span className="whitespace-nowrap">Mode hors-ligne — données en cache</span>
    </div>
  );
};
