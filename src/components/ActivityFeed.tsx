import React, { useMemo, useState } from 'react';
import { History, Search, Users, X } from 'lucide-react';
import { formatDateTimeFR } from '../lib/format';
import type { AuditLog } from '../types';

const MODULE_LABELS: Record<string, string> = {
  commercial: 'Commercial',
  caisse: 'Caisse POS',
  achats: 'Achats',
  stock: 'Stock & Logistique',
  comptabilite: 'Comptabilité',
  fournisseurs: 'Fournisseurs',
  rh: 'RH',
  secretariat: 'Secrétariat',
  administration: 'Administration',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getModuleLabel(mod: string): string {
  return MODULE_LABELS[mod] || mod;
}

const AVATAR_TONES = [
  'bg-[#78492A] text-white',
  'bg-[#2F5D50] text-white',
  'bg-[#36457A] text-white',
  'bg-[#7A3F4B] text-white',
  'bg-[#6E4A2E] text-white',
  'bg-[#4D5A6B] text-white',
];

function toneForUid(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

interface ActivityFeedPanelProps {
  logs: AuditLog[];
  currentUserUid?: string;
  compact?: boolean;
}

export const ActivityFeedPanel: React.FC<ActivityFeedPanelProps> = ({
  logs,
  currentUserUid,
  compact = false,
}) => {
  const [selectedActor, setSelectedActor] = useState<string>('all');
  const [selectedModule, setSelectedModule] = useState<string>('all');
  const [search, setSearch] = useState('');

  const actors = useMemo(() => {
    const map = new Map<
      string,
      { uid: string; name: string; email: string; count: number; lastAction: string; lastDate: Date | null }
    >();
    for (const log of logs) {
      const existing = map.get(log.actorUid);
      const d = log.createdAt ? log.createdAt.toDate() : null;
      if (!existing) {
        map.set(log.actorUid, {
          uid: log.actorUid,
          name: log.actorName || log.actorEmail,
          email: log.actorEmail,
          count: 1,
          lastAction: log.action,
          lastDate: d,
        });
      } else {
        existing.count += 1;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [logs]);

  const modules = useMemo(() => {
    const set = new Set<string>();
    for (const log of logs) {
      if (log.module) set.add(log.module);
    }
    return Array.from(set).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (selectedActor !== 'all' && log.actorUid !== selectedActor) return false;
      if (selectedModule !== 'all' && log.module !== selectedModule) return false;
      if (!q) return true;
      return (
        (log.actorName || '').toLowerCase().includes(q) ||
        (log.actorEmail || '').toLowerCase().includes(q) ||
        (log.action || '').toLowerCase().includes(q) ||
        (log.details || '').toLowerCase().includes(q) ||
        getModuleLabel(log.module).toLowerCase().includes(q)
      );
    });
  }, [logs, selectedActor, selectedModule, search]);

  return (
    <div className="space-y-4">
      {/* Collaborators summary strip */}
      {actors.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5E4D42]">
              <Users className="h-3.5 w-3.5 text-[#78492A]" />
              Activité par collaborateur
            </p>
            {selectedActor !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedActor('all')}
                className="text-xs font-medium text-[#78492A] hover:underline"
              >
                Afficher tout le monde
              </button>
            )}
          </div>
          <div className={`grid gap-2.5 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'}`}>
            {actors.map((actor) => {
              const isSelected = selectedActor === actor.uid;
              const isMe = actor.uid === currentUserUid;
              return (
                <button
                  key={actor.uid}
                  type="button"
                  onClick={() => setSelectedActor(isSelected ? 'all' : actor.uid)}
                  className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-[#78492A] bg-[#FAF4EE] ring-1 ring-[#78492A]/25'
                      : 'border-[#E5DBD1] bg-white hover:border-[#C49A7A]'
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${toneForUid(
                      actor.uid
                    )}`}
                  >
                    {getInitials(actor.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#24160F]">
                      {actor.name}
                      {isMe && <span className="ml-1 font-normal text-[#78492A]">(Vous)</span>}
                    </p>
                    <p className="truncate text-[11px] text-[#8C7B70]">
                      {actor.lastAction}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-[#78492A]">
                    {actor.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & Module Filter */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C7B70]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une personne, action, document..."
            className="w-full rounded-lg border border-[#E5DBD1] bg-white py-2 pl-9 pr-3 text-xs text-[#24160F] placeholder:text-[#A5968B] focus:border-[#78492A] focus:outline-none"
          />
        </div>
        <select
          value={selectedModule}
          onChange={(e) => setSelectedModule(e.target.value)}
          className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs text-[#24160F] focus:border-[#78492A] focus:outline-none"
        >
          <option value="all">Tous les modules</option>
          {modules.map((mod) => (
            <option key={mod} value={mod}>
              {getModuleLabel(mod)}
            </option>
          ))}
        </select>
      </div>

      {/* Feed list or table */}
      {compact ? (
        <div className="divide-y divide-[#F2ECE5] rounded-xl border border-[#E5DBD1] bg-white">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[#8C7B70]">
              Aucune action enregistrée pour ce filtre.
            </div>
          ) : (
            filtered.map((log) => {
              const isMe = log.actorUid === currentUserUid;
              return (
                <div key={log.id} className="flex items-start gap-3 px-4 py-3">
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${toneForUid(
                      log.actorUid
                    )}`}
                  >
                    {getInitials(log.actorName || log.actorEmail)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <p className="text-xs font-semibold text-[#24160F]">
                        {log.actorName}
                        {isMe && <span className="ml-1 font-normal text-[#78492A]">(Vous)</span>}
                      </p>
                      <span className="font-mono text-[11px] tabular-nums text-[#8C7B70]">
                        {log.createdAt ? formatDateTimeFR(log.createdAt.toDate()) : 'À l’instant'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#24160F]">
                      <span className="font-medium">{log.action}</span>
                      <span className="mx-1.5 text-[#C9B9AA]">·</span>
                      <span className="text-[#78492A]">{getModuleLabel(log.module)}</span>
                    </p>
                    {log.details && (
                      <p className="mt-0.5 truncate text-[11px] text-[#5E4D42]" title={log.details}>
                        {log.details}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[740px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">Date &amp; heure</th>
                <th className="px-4 py-3 font-medium">Auteur</th>
                <th className="px-4 py-3 font-medium">Module</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Détails</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#8C7B70]">
                    Aucune opération enregistrée pour ce filtre.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => {
                  const isMe = log.actorUid === currentUserUid;
                  return (
                    <tr key={log.id} className="border-b border-[#F2ECE5] hover:bg-[#FCF9F6]">
                      <td className="px-4 py-3 font-mono tabular-nums text-[#5E4D42]">
                        {log.createdAt ? formatDateTimeFR(log.createdAt.toDate()) : 'À l’instant'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${toneForUid(
                              log.actorUid
                            )}`}
                          >
                            {getInitials(log.actorName || log.actorEmail)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#24160F]">
                              {log.actorName}
                              {isMe && <span className="ml-1 font-normal text-[#78492A]">(Vous)</span>}
                            </p>
                            <p className="truncate font-mono text-[10px] text-[#8C7B70]">
                              {log.actorEmail}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#78492A] font-medium">
                        {getModuleLabel(log.module)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#24160F]">{log.action}</td>
                      <td className="px-4 py-3 text-[#5E4D42]">{log.details}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

interface ActivityFeedDrawerProps {
  open: boolean;
  onClose: () => void;
  logs: AuditLog[];
  currentUserUid?: string;
}

export const ActivityFeedDrawer: React.FC<ActivityFeedDrawerProps> = ({
  open,
  onClose,
  logs,
  currentUserUid,
}) => {
  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Activité de l'équipe"
    >
      <div className="fixed inset-0 bg-[#1F120B]/45 backdrop-blur-[1px]" />
      <div
        className="relative z-10 flex h-full w-full max-w-xl flex-col bg-[#F8F5F1] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#E5DBD1] bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#78492A]/10 text-[#78492A]">
              <History className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-[#24160F]">
                Activité de l’équipe
              </h2>
              <p className="text-[11px] text-[#8C7B70]">
                Historique en direct visible par tous · {logs.length} action{logs.length > 1 ? 's' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E4D42] hover:bg-[#F2ECE5]"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <ActivityFeedPanel logs={logs} currentUserUid={currentUserUid} compact />
        </div>
      </div>
    </div>
  );
};
