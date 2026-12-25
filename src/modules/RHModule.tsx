import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { CalendarDays, Check, Download, Pencil, Plus, Printer, Trash2, Users, X } from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import {
  calculateMoroccanPayroll,
  clampStr,
  currentMonthISO,
  exportToCsv,
  formatDateFR,
  formatMAD,
  round2,
  statusColorClass,
  todayISO,
} from '../lib/format';
import {
  POSTE_SUBNAV,
  type HRLeave,
  type PayrollEmployee,
  type RHSubTab,
  type UserProfile,
} from '../types';
import { ModuleHub } from '../components/ModuleHub';
import { Modal } from '../components/ui/Modal';
import { StatTile } from '../components/ui/StatTile';
import type { PrintPayload } from '../components/PrintPreviewModal';

interface RHModuleProps {
  userProfile: UserProfile;
  employees: PayrollEmployee[];
  leaves: HRLeave[];
  activeSubTab: RHSubTab | null;
  onChangeSubTab: (sub: RHSubTab | null) => void;
  onRefresh: () => Promise<void>;
  onPrint: (payload: PrintPayload) => void;
}

const LEAVE_TYPE_LABELS: Record<HRLeave['type'], string> = {
  conge: 'Congé annuel',
  maladie: 'Arrêt maladie',
  absence: 'Absence',
  autorisation: 'Autorisation',
};

export const RHModule: React.FC<RHModuleProps> = ({
  userProfile,
  employees,
  leaves,
  activeSubTab,
  onChangeSubTab,
  onRefresh,
  onPrint,
}) => {
  const tab = activeSubTab;
  const [payrollMonth, setPayrollMonth] = useState(currentMonthISO());
  const [notice, setNotice] = useState<string | null>(null);

  // Employee Modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<PayrollEmployee | null>(null);
  const [empForm, setEmpForm] = useState({
    fullName: '',
    cin: '',
    cnssNumber: '',
    jobTitle: '',
    department: 'Commercial',
    hireDate: todayISO(),
    baseSalary: '5000',
    bonuses: '0',
    phone: '',
  });

  // Leave Modal
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    employeeId: '',
    type: 'conge' as HRLeave['type'],
    startDate: todayISO(),
    endDate: todayISO(),
    days: '1',
    reason: '',
  });

  const payrollTotals = useMemo(() => {
    const totalBrut = round2(employees.reduce((s, e) => s + e.baseSalary + e.bonuses, 0));
    const totalNet = round2(employees.reduce((s, e) => s + e.netSalary, 0));
    return { totalBrut, totalNet };
  }, [employees]);

  const previewPayroll = useMemo(
    () =>
      calculateMoroccanPayroll(
        Math.max(0, parseFloat(empForm.baseSalary) || 0),
        Math.max(0, parseFloat(empForm.bonuses) || 0)
      ),
    [empForm.baseSalary, empForm.bonuses]
  );

  const openNewEmp = () => {
    setEditingEmp(null);
    setEmpForm({
      fullName: '',
      cin: '',
      cnssNumber: '',
      jobTitle: '',
      department: 'Commercial',
      hireDate: todayISO(),
      baseSalary: '5000',
      bonuses: '0',
      phone: '',
    });
    setEmpModalOpen(true);
  };

  const openEditEmp = (emp: PayrollEmployee) => {
    setEditingEmp(emp);
    setEmpForm({
      fullName: emp.fullName,
      cin: emp.cin || '',
      cnssNumber: emp.cnssNumber || '',
      jobTitle: emp.jobTitle,
      department: emp.department || 'Commercial',
      hireDate: emp.hireDate || todayISO(),
      baseSalary: String(emp.baseSalary),
      bonuses: String(emp.bonuses),
      phone: emp.phone || '',
    });
    setEmpModalOpen(true);
  };

  const saveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    const base = Math.max(0, parseFloat(empForm.baseSalary) || 0);
    const bonus = Math.max(0, parseFloat(empForm.bonuses) || 0);
    const calc = calculateMoroccanPayroll(base, bonus);
    const data = {
      fullName: clampStr(empForm.fullName, 120),
      cin: clampStr(empForm.cin, 30),
      cnssNumber: clampStr(empForm.cnssNumber, 30),
      jobTitle: clampStr(empForm.jobTitle, 100),
      department: clampStr(empForm.department, 80),
      hireDate: empForm.hireDate,
      baseSalary: base,
      bonuses: bonus,
      cnssDeduction: calc.cnssDeduction,
      amoDeduction: calc.amoDeduction,
      igrDeduction: calc.igrDeduction,
      netSalary: calc.netSalary,
      phone: clampStr(empForm.phone, 40),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingEmp) {
        await updateDoc(doc(db, 'payroll_employees', editingEmp.id), data);
        await logAudit('Modification employé', 'rh', data.fullName);
        setNotice(`Fiche de ${data.fullName} mise à jour.`);
      } else {
        await addDoc(collection(db, 'payroll_employees'), {
          ...data,
          paymentStatus: 'en_attente',
          lastPaidMonth: '',
          active: true,
          createdAt: serverTimestamp(),
        });
        await logAudit('Ajout employé', 'rh', data.fullName);
        setNotice(`Employé ${data.fullName} ajouté.`);
      }
      setEmpModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'payroll_employees');
    }
  };

  const markPaid = async (emp: PayrollEmployee) => {
    try {
      await updateDoc(doc(db, 'payroll_employees', emp.id), {
        paymentStatus: 'payee',
        lastPaidMonth: payrollMonth,
        updatedAt: serverTimestamp(),
      });
      await logAudit('Paiement salaire', 'rh', `${emp.fullName} · ${payrollMonth} · ${formatMAD(emp.netSalary)}`);
      setNotice(`Salaire marqué payé pour ${emp.fullName} (${payrollMonth}).`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payroll_employees/${emp.id}`);
    }
  };

  const saveLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === leaveForm.employeeId);
    if (!emp) return;
    try {
      await addDoc(collection(db, 'hr_leaves'), {
        employeeId: emp.id,
        employeeName: emp.fullName,
        type: leaveForm.type,
        startDate: leaveForm.startDate,
        endDate: leaveForm.endDate,
        days: Math.max(0, Number(leaveForm.days) || 1),
        status: 'en_attente',
        reason: clampStr(leaveForm.reason, 300),
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit('Demande congé', 'rh', `${emp.fullName} (${leaveForm.days} j)`);
      setNotice(`Demande enregistrée pour ${emp.fullName}.`);
      setLeaveModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'hr_leaves');
    }
  };

  const setLeaveStatus = async (lv: HRLeave, status: HRLeave['status']) => {
    try {
      await updateDoc(doc(db, 'hr_leaves', lv.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await logAudit(
        status === 'approuve' ? 'Congé approuvé' : 'Congé refusé',
        'rh',
        `${lv.employeeName} · ${lv.days} j`
      );
      setNotice(`Demande de ${lv.employeeName} : ${status === 'approuve' ? 'approuvée' : 'refusée'}.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `hr_leaves/${lv.id}`);
    }
  };

  const deleteLeave = async (lv: HRLeave) => {
    if (userProfile.role !== 'directeur') return;
    try {
      await deleteDoc(doc(db, 'hr_leaves', lv.id));
      await logAudit('Suppression congé', 'rh', `${lv.employeeName} · ${lv.days} j`);
      setNotice(`Demande supprimée.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `hr_leaves/${lv.id}`);
    }
  };

  if (!tab) {
    return (
      <ModuleHub
        title="Ressources Humaines"
        subtitle="Gérez les dossiers salariés, les salaires marocains et les congés & absences."
        items={POSTE_SUBNAV.rh}
        counts={{
          employes: employees.length,
          conges: leaves.filter((l) => l.status === 'en_attente').length,
        }}
        accentBg="bg-[#7A3F54]/10"
        accentText="text-[#7A3F54]"
        icons={{
          employes: <Users className="h-5 w-5" />,
          conges: <CalendarDays className="h-5 w-5" />,
        }}
        onSelect={(id) => {
          setNotice(null);
          onChangeSubTab(id as RHSubTab);
        }}
      />
    );
  }

  const meta = POSTE_SUBNAV.rh.find((s) => s.id === tab);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
            {meta?.label || 'Ressources Humaines'}
          </h1>
          <p className="text-xs text-[#5E4D42]">{meta?.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'employes' && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `employes_paie_${payrollMonth}.csv`,
                    ['Nom', 'CIN', 'CNSS', 'Poste', 'Service', 'Téléphone', 'Base', 'Primes', 'Net'],
                    employees.map((e) => [
                      e.fullName, e.cin || '', e.cnssNumber || '', e.jobTitle, e.department || '',
                      e.phone || '', e.baseSalary, e.bonuses, e.netSalary,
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
                onClick={openNewEmp}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#7A3F54] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#643245]"
              >
                <Plus className="h-3.5 w-3.5" />
                Nouvel employé
              </button>
            </>
          )}
          {tab === 'conges' && (
            <button
              type="button"
              disabled={employees.length === 0}
              onClick={() => {
                setLeaveForm((f) => ({ ...f, employeeId: employees[0]?.id || '' }));
                setLeaveModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7A3F54] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#643245] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Nouvelle demande
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {notice}
        </div>
      )}

      {tab === 'employes' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile label="Effectif actif" value={String(employees.filter((e) => e.active).length)} tone="accent" />
            <StatTile label="Masse salariale nette" value={formatMAD(payrollTotals.totalNet)} hint={`Brut : ${formatMAD(payrollTotals.totalBrut)}`} />
            <StatTile
              label="Salaires en attente"
              value={String(employees.filter((e) => e.paymentStatus !== 'payee').length)}
              tone={employees.some((e) => e.paymentStatus !== 'payee') ? 'warning' : 'positive'}
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#5E4D42]">
            <span>Période de paie :</span>
            <input
              type="month"
              value={payrollMonth}
              onChange={(e) => setPayrollMonth(e.target.value)}
              className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-1.5 font-mono text-xs text-[#24160F]"
            />
          </label>

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[880px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">Employé</th>
                  <th className="px-4 py-3 font-medium">Poste / Service</th>
                  <th className="px-4 py-3 text-right font-medium">Brut</th>
                  <th className="px-4 py-3 text-right font-medium">Net à payer</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {employees.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#8C7B70]">
                      Aucun employé enregistré.
                    </td>
                  </tr>
                ) : (
                  employees.map((emp) => (
                    <tr key={emp.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#24160F]">{emp.fullName}</p>
                        <p className="font-mono text-[11px] text-[#8C7B70]">
                          {[emp.cin ? `CIN ${emp.cin}` : null, emp.cnssNumber ? `CNSS ${emp.cnssNumber}` : null, emp.phone || null]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#24160F]">{emp.jobTitle}</p>
                        <p className="text-[11px] text-[#8C7B70]">{emp.department || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(emp.baseSalary + emp.bonuses)}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-[#2D1A11]">{formatMAD(emp.netSalary)}</td>
                      <td className={`px-4 py-3 font-medium ${statusColorClass(emp.paymentStatus)}`}>
                        {emp.paymentStatus === 'payee' ? `Payé (${emp.lastPaidMonth || payrollMonth})` : 'En attente'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button type="button" onClick={() => openEditEmp(emp)} className="rounded border border-[#E5DBD1] p-1.5 text-[#5E4D42] hover:bg-[#F2ECE5]">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {emp.paymentStatus !== 'payee' && (
                            <button type="button" onClick={() => markPaid(emp)} className="rounded border border-[#1B6B4F]/30 px-2 py-1 text-[11px] font-medium text-[#1B6B4F] hover:bg-[#1B6B4F]/10">
                              Payer
                            </button>
                          )}
                          <button type="button" onClick={() => onPrint({ kind: 'payroll', data: emp, month: payrollMonth })} className="inline-flex items-center gap-1 rounded border border-[#E5DBD1] px-2 py-1 text-[11px] text-[#5E4D42] hover:bg-[#F2ECE5]">
                            <Printer className="h-3 w-3" />
                            Bulletin
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'conges' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile label="Demandes en attente" value={String(leaves.filter((l) => l.status === 'en_attente').length)} tone="warning" />
            <StatTile label="Approuvées" value={String(leaves.filter((l) => l.status === 'approuve').length)} tone="positive" />
            <StatTile label="Total jours posés" value={String(leaves.filter((l) => l.status === 'approuve').reduce((s, l) => s + l.days, 0))} />
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">Employé</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Période</th>
                  <th className="px-4 py-3 text-center font-medium">Jours</th>
                  <th className="px-4 py-3 font-medium">Motif</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {leaves.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#8C7B70]">
                      Aucune demande de congé ou absence enregistrée.
                    </td>
                  </tr>
                ) : (
                  leaves.map((lv) => (
                    <tr key={lv.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3 font-semibold text-[#24160F]">{lv.employeeName}</td>
                      <td className="px-4 py-3 text-[#5E4D42]">{LEAVE_TYPE_LABELS[lv.type]}</td>
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">
                        {formatDateFR(lv.startDate)} → {formatDateFR(lv.endDate)}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-semibold">{lv.days}</td>
                      <td className="px-4 py-3 text-[#5E4D42]">{lv.reason || '—'}</td>
                      <td
                        className={`px-4 py-3 font-medium ${
                          lv.status === 'approuve'
                            ? 'text-[#1B6B4F]'
                            : lv.status === 'refuse'
                              ? 'text-[#9E2F2B]'
                              : 'text-[#B4620A]'
                        }`}
                      >
                        {lv.status === 'approuve' ? 'Approuvé' : lv.status === 'refuse' ? 'Refusé' : 'En attente'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {lv.status === 'en_attente' && (
                            <>
                              <button type="button" onClick={() => setLeaveStatus(lv, 'approuve')} className="rounded border border-[#1B6B4F]/30 p-1.5 text-[#1B6B4F] hover:bg-[#1B6B4F]/10" aria-label="Approuver">
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" onClick={() => setLeaveStatus(lv, 'refuse')} className="rounded border border-[#9E2F2B]/30 p-1.5 text-[#9E2F2B] hover:bg-[#9E2F2B]/10" aria-label="Refuser">
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          {userProfile.role === 'directeur' && (
                            <button type="button" onClick={() => deleteLeave(lv)} className="rounded border border-[#E5DBD1] p-1.5 text-[#9E2F2B] hover:bg-[#9E2F2B]/10" aria-label="Supprimer">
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
        </div>
      )}

      {/* Employee Modal */}
      <Modal open={empModalOpen} onClose={() => setEmpModalOpen(false)} title={editingEmp ? `Modifier ${editingEmp.fullName}` : 'Nouvel employé'}>
        <form onSubmit={saveEmployee} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="font-medium text-[#5E4D42]">Nom complet *
              <input required value={empForm.fullName} onChange={(e) => setEmpForm((f) => ({ ...f, fullName: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">Poste *
              <input required value={empForm.jobTitle} onChange={(e) => setEmpForm((f) => ({ ...f, jobTitle: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">Service
              <select value={empForm.department} onChange={(e) => setEmpForm((f) => ({ ...f, department: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm">
                <option value="Direction">Direction</option>
                <option value="Commercial">Commercial</option>
                <option value="Achats">Achats</option>
                <option value="Stock & Logistique">Stock &amp; Logistique</option>
                <option value="Showroom & Caisse">Showroom &amp; Caisse</option>
                <option value="Comptabilité & Finance">Comptabilité &amp; Finance</option>
                <option value="RH & Secrétariat">RH &amp; Secrétariat</option>
                <option value="Atelier & Production">Atelier &amp; Production</option>
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">Date d’embauche
              <input type="date" value={empForm.hireDate} onChange={(e) => setEmpForm((f) => ({ ...f, hireDate: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">Téléphone
              <input value={empForm.phone} onChange={(e) => setEmpForm((f) => ({ ...f, phone: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">CIN
              <input value={empForm.cin} onChange={(e) => setEmpForm((f) => ({ ...f, cin: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">N° CNSS
              <input value={empForm.cnssNumber} onChange={(e) => setEmpForm((f) => ({ ...f, cnssNumber: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">Salaire base (DH)
              <input type="number" min={0} value={empForm.baseSalary} onChange={(e) => setEmpForm((f) => ({ ...f, baseSalary: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42] sm:col-span-2">Primes (DH)
              <input type="number" min={0} value={empForm.bonuses} onChange={(e) => setEmpForm((f) => ({ ...f, bonuses: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
          </div>
          <div className="rounded-lg bg-[#F8F5F1] p-3 font-mono text-[11px] text-[#5E4D42]">
            Net estimé : <strong className="text-[#2D1A11]">{formatMAD(previewPayroll.netSalary)}</strong> (CNSS {formatMAD(previewPayroll.cnssDeduction)} · AMO {formatMAD(previewPayroll.amoDeduction)} · IR {formatMAD(previewPayroll.igrDeduction)})
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEmpModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs">Annuler</button>
            <button type="submit" className="rounded-lg bg-[#7A3F54] px-4 py-2 text-xs font-medium text-white">Enregistrer</button>
          </div>
        </form>
      </Modal>

      {/* Leave Modal */}
      <Modal open={leaveModalOpen} onClose={() => setLeaveModalOpen(false)} title="Nouvelle demande de congé / absence" size="sm">
        <form onSubmit={saveLeave} className="space-y-3 text-xs">
          <label className="block font-medium text-[#5E4D42]">Employé
            <select value={leaveForm.employeeId} onChange={(e) => setLeaveForm((f) => ({ ...f, employeeId: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.fullName}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="font-medium text-[#5E4D42]">Type
              <select value={leaveForm.type} onChange={(e) => setLeaveForm((f) => ({ ...f, type: e.target.value as HRLeave['type'] }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm">
                <option value="conge">Congé annuel</option>
                <option value="maladie">Maladie</option>
                <option value="absence">Absence</option>
                <option value="autorisation">Autorisation</option>
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">Jours
              <input type="number" min={0.5} step="0.5" value={leaveForm.days} onChange={(e) => setLeaveForm((f) => ({ ...f, days: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">Début
              <input type="date" value={leaveForm.startDate} onChange={(e) => setLeaveForm((f) => ({ ...f, startDate: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">Fin
              <input type="date" value={leaveForm.endDate} onChange={(e) => setLeaveForm((f) => ({ ...f, endDate: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
          </div>
          <label className="block font-medium text-[#5E4D42]">Motif
            <input value={leaveForm.reason} onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLeaveModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs">Annuler</button>
            <button type="submit" className="rounded-lg bg-[#7A3F54] px-4 py-2 text-xs font-medium text-white">Enregistrer</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
