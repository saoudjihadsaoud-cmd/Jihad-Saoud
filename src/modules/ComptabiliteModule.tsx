import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpen,
  Check,
  Download,
  Landmark,
  Pencil,
  Percent,
  Plus,
  Printer,
  Search,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import {
  calculateMoroccanPayroll,
  clampStr,
  currentMonthISO,
  exportToCsv,
  formatCompactMAD,
  formatDateFR,
  formatMAD,
  round2,
  statusColorClass,
  todayISO,
} from '../lib/format';
import {
  CHEQUE_STATUS_LABELS,
  JOURNAL_LABELS,
  MOROCCAN_BANKS,
  PCGM_ACCOUNTS,
  POSTE_SUBNAV,
  type AccountingEntry,
  type BankAccount,
  type BankTransaction,
  type Cheque,
  type ChequeDirection,
  type ChequeStatus,
  type CommercialDoc,
  type ComptaSubTab,
  type JournalCode,
  type PayrollEmployee,
  type PosSale,
  type UserProfile,
} from '../types';
import { Modal } from '../components/ui/Modal';
import { StatTile } from '../components/ui/StatTile';
import { ModuleHub } from '../components/ModuleHub';
import type { PrintPayload } from '../components/PrintPreviewModal';

interface ComptabiliteModuleProps {
  userProfile: UserProfile;
  entries: AccountingEntry[];
  bankAccounts: BankAccount[];
  bankTransactions: BankTransaction[];
  cheques: Cheque[];
  employees: PayrollEmployee[];
  commercialDocs: CommercialDoc[];
  posSales: PosSale[];
  activeSubTab: ComptaSubTab | null;
  onChangeSubTab: (sub: ComptaSubTab | null) => void;
  onRefresh: () => Promise<void>;
  onPrint: (payload: PrintPayload) => void;
}

const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

function chequeStatusClass(status: ChequeStatus): string {
  switch (status) {
    case 'encaisse':
      return 'text-[#1B6B4F]';
    case 'remis':
      return 'text-[#36457A]';
    case 'en_portefeuille':
      return 'text-[#B4620A]';
    case 'impaye':
    case 'annule':
      return 'text-[#9E2F2B]';
    default:
      return 'text-[#5E4D42]';
  }
}

export const ComptabiliteModule: React.FC<ComptabiliteModuleProps> = ({
  userProfile,
  entries,
  bankAccounts,
  bankTransactions,
  cheques,
  employees,
  commercialDocs,
  posSales,
  activeSubTab,
  onChangeSubTab,
  onRefresh,
  onPrint,
}) => {
  const tab = activeSubTab;
  const [journalFilter, setJournalFilter] = useState<'TOUS' | JournalCode>('TOUS');
  const [payrollMonth, setPayrollMonth] = useState(currentMonthISO());
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setNotice(null);
  }, [tab]);

  // Cheques Filters
  const [chequeDirFilter, setChequeDirFilter] = useState<'tous' | ChequeDirection>('tous');
  const [chequeStatusFilter, setChequeStatusFilter] = useState<'tous' | ChequeStatus>('tous');
  const [chequeSearch, setChequeSearch] = useState('');

  // TVA Period Filters
  const currentYear = new Date().getFullYear();
  const [tvaYear, setTvaYear] = useState<number>(currentYear);
  const [tvaMode, setTvaMode] = useState<'mensuel' | 'trimestriel' | 'annuel'>('mensuel');
  const [tvaSelectedMonth, setTvaSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [tvaSelectedQuarter, setTvaSelectedQuarter] = useState<number>(
    Math.floor(new Date().getMonth() / 3) + 1
  );

  // Modals
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryForm, setEntryForm] = useState({
    journal: 'VE' as JournalCode,
    pieceNumber: '',
    date: todayISO(),
    accountCode: '7111',
    label: '',
    debit: '0',
    credit: '0',
    reference: '',
    tvaAmount: '0',
  });

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountForm, setAccountForm] = useState({
    name: '',
    bankName: 'Attijariwafa Bank',
    rib: '',
    accountType: 'banque' as 'banque' | 'caisse',
    balance: '0',
  });

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txForm, setTxForm] = useState({
    accountId: '',
    date: todayISO(),
    label: '',
    type: 'entree' as 'entree' | 'sortie',
    amount: '0',
    method: 'virement' as BankTransaction['method'],
    reference: '',
  });

  const [chequeModalOpen, setChequeModalOpen] = useState(false);
  const [editingCheque, setEditingCheque] = useState<Cheque | null>(null);
  const [chequeForm, setChequeForm] = useState({
    direction: 'recu' as ChequeDirection,
    chequeNumber: '',
    bankName: MOROCCAN_BANKS[0],
    partyName: '',
    issueDate: todayISO(),
    dueDate: todayISO(),
    amount: '',
    status: 'en_portefeuille' as ChequeStatus,
    reference: '',
    notes: '',
  });

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<PayrollEmployee | null>(null);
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

  // --- Computed Metrics ---
  const filteredEntries = useMemo(
    () => entries.filter((e) => journalFilter === 'TOUS' || e.journal === journalFilter),
    [entries, journalFilter]
  );

  const journalTotals = useMemo(() => {
    const debit = round2(filteredEntries.reduce((s, e) => s + e.debit, 0));
    const credit = round2(filteredEntries.reduce((s, e) => s + e.credit, 0));
    return { debit, credit, diff: round2(debit - credit) };
  }, [filteredEntries]);

  const totalTreasury = useMemo(
    () => round2(bankAccounts.reduce((s, a) => s + a.balance, 0)),
    [bankAccounts]
  );

  // Cheques metrics & filtering
  const filteredCheques = useMemo(() => {
    const q = chequeSearch.trim().toLowerCase();
    return cheques.filter((c) => {
      const matchDir = chequeDirFilter === 'tous' || c.direction === chequeDirFilter;
      const matchStatus = chequeStatusFilter === 'tous' || c.status === chequeStatusFilter;
      const matchQ =
        !q ||
        c.chequeNumber.toLowerCase().includes(q) ||
        c.partyName.toLowerCase().includes(q) ||
        c.bankName.toLowerCase().includes(q) ||
        (c.reference || '').toLowerCase().includes(q);
      return matchDir && matchStatus && matchQ;
    });
  }, [cheques, chequeDirFilter, chequeStatusFilter, chequeSearch]);

  const chequeKpis = useMemo(() => {
    const enPortefeuilleRecu = round2(
      cheques
        .filter((c) => c.direction === 'recu' && (c.status === 'en_portefeuille' || c.status === 'remis'))
        .reduce((s, c) => s + c.amount, 0)
    );
    const encaisseRecu = round2(
      cheques
        .filter((c) => c.direction === 'recu' && c.status === 'encaisse')
        .reduce((s, c) => s + c.amount, 0)
    );
    const emisEnCours = round2(
      cheques
        .filter((c) => c.direction === 'emis' && (c.status === 'en_portefeuille' || c.status === 'remis'))
        .reduce((s, c) => s + c.amount, 0)
    );
    const impayesTotal = round2(
      cheques
        .filter((c) => c.status === 'impaye')
        .reduce((s, c) => s + c.amount, 0)
    );
    const impayesCount = cheques.filter((c) => c.status === 'impaye').length;
    return { enPortefeuilleRecu, encaisseRecu, emisEnCours, impayesTotal, impayesCount };
  }, [cheques]);

  // TVA 12-Month Breakdown by selected year
  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear, currentYear - 1]);
    commercialDocs.forEach((d) => {
      const y = parseInt((d.date || '').slice(0, 4), 10);
      if (y > 2000) set.add(y);
    });
    posSales.forEach((s) => {
      const y = parseInt((s.date || '').slice(0, 4), 10);
      if (y > 2000) set.add(y);
    });
    entries.forEach((e) => {
      const y = parseInt((e.date || '').slice(0, 4), 10);
      if (y > 2000) set.add(y);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [commercialDocs, posSales, entries, currentYear]);

  const monthlyTvaRows = useMemo(() => {
    return MONTHS_FR.map((label, idx) => {
      const monthPrefix = `${tvaYear}-${String(idx + 1).padStart(2, '0')}`;
      const tvaFactures = round2(
        commercialDocs
          .filter(
            (d) =>
              d.docType === 'facture' &&
              d.status !== 'annule' &&
              (d.date || '').startsWith(monthPrefix)
          )
          .reduce((s, d) => s + d.totalTVA, 0)
      );
      const tvaAvoirs = round2(
        commercialDocs
          .filter(
            (d) =>
              d.docType === 'avoir' &&
              d.status !== 'annule' &&
              (d.date || '').startsWith(monthPrefix)
          )
          .reduce((s, d) => s + d.totalTVA, 0)
      );
      const tvaCaisse = round2(
        posSales
          .filter((s) => s.status === 'validee' && (s.date || '').startsWith(monthPrefix))
          .reduce((s, x) => s + x.tvaAmount, 0)
      );
      const collectee = round2(Math.max(0, tvaFactures + tvaCaisse - tvaAvoirs));
      const deductible = round2(
        entries
          .filter((e) => e.accountCode.startsWith('3455') && (e.date || '').startsWith(monthPrefix))
          .reduce((s, e) => s + (e.tvaAmount || e.debit || 0), 0)
      );
      const nette = round2(collectee - deductible);
      return {
        monthIndex: idx + 1,
        monthKey: monthPrefix,
        label,
        shortLabel: label.slice(0, 3),
        tvaFactures,
        tvaCaisse,
        tvaAvoirs,
        collectee,
        deductible,
        nette,
      };
    });
  }, [commercialDocs, posSales, entries, tvaYear]);

  const activePeriodTva = useMemo(() => {
    let rows = monthlyTvaRows;
    let periodLabel = `Année ${tvaYear}`;
    if (tvaMode === 'mensuel') {
      rows = monthlyTvaRows.filter((r) => r.monthIndex === tvaSelectedMonth);
      periodLabel = `${MONTHS_FR[tvaSelectedMonth - 1]} ${tvaYear}`;
    } else if (tvaMode === 'trimestriel') {
      const start = (tvaSelectedQuarter - 1) * 3 + 1;
      const end = start + 2;
      rows = monthlyTvaRows.filter((r) => r.monthIndex >= start && r.monthIndex <= end);
      periodLabel = `Trimestre T${tvaSelectedQuarter} · ${tvaYear}`;
    }
    const tvaFactures = round2(rows.reduce((s, r) => s + r.tvaFactures, 0));
    const tvaCaisse = round2(rows.reduce((s, r) => s + r.tvaCaisse, 0));
    const tvaAvoirs = round2(rows.reduce((s, r) => s + r.tvaAvoirs, 0));
    const collectee = round2(rows.reduce((s, r) => s + r.collectee, 0));
    const deductible = round2(rows.reduce((s, r) => s + r.deductible, 0));
    const nette = round2(collectee - deductible);
    return { periodLabel, tvaFactures, tvaCaisse, tvaAvoirs, collectee, deductible, nette };
  }, [monthlyTvaRows, tvaMode, tvaSelectedMonth, tvaSelectedQuarter, tvaYear]);

  const annualTvaSummary = useMemo(() => {
    const collectee = round2(monthlyTvaRows.reduce((s, r) => s + r.collectee, 0));
    const deductible = round2(monthlyTvaRows.reduce((s, r) => s + r.deductible, 0));
    return { collectee, deductible, nette: round2(collectee - deductible) };
  }, [monthlyTvaRows]);

  const payrollTotals = useMemo(() => {
    const totalBrut = round2(employees.reduce((s, e) => s + e.baseSalary + e.bonuses, 0));
    const totalNet = round2(employees.reduce((s, e) => s + e.netSalary, 0));
    const totalCharges = round2(
      employees.reduce((s, e) => s + e.cnssDeduction + e.amoDeduction + e.igrDeduction, 0)
    );
    return { totalBrut, totalNet, totalCharges };
  }, [employees]);

  const previewPayroll = useMemo(
    () =>
      calculateMoroccanPayroll(
        parseFloat(empForm.baseSalary) || 0,
        parseFloat(empForm.bonuses) || 0
      ),
    [empForm.baseSalary, empForm.bonuses]
  );

  // --- Handlers ---
  const saveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const acc = PCGM_ACCOUNTS.find((a) => a.code === entryForm.accountCode);
    try {
      await addDoc(collection(db, 'accounting_entries'), {
        journal: entryForm.journal,
        pieceNumber: clampStr(entryForm.pieceNumber || `${entryForm.journal}-${Date.now().toString().slice(-4)}`, 40),
        date: entryForm.date,
        accountCode: clampStr(entryForm.accountCode, 20),
        accountLabel: clampStr(acc?.label || 'Compte PCGM', 120),
        label: clampStr(entryForm.label, 200),
        debit: Math.max(0, parseFloat(entryForm.debit) || 0),
        credit: Math.max(0, parseFloat(entryForm.credit) || 0),
        reference: clampStr(entryForm.reference, 60),
        tvaAmount: Math.max(0, parseFloat(entryForm.tvaAmount) || 0),
        status: 'brouillon',
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit('Nouvelle écriture comptable', 'comptabilite', `${entryForm.journal} · ${entryForm.label}`);
      setEntryModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'accounting_entries');
    }
  };

  const validateEntry = async (entry: AccountingEntry) => {
    try {
      await updateDoc(doc(db, 'accounting_entries', entry.id), {
        status: 'valide',
        updatedAt: serverTimestamp(),
      });
      await logAudit('Validation écriture', 'comptabilite', `${entry.journal} · ${entry.pieceNumber} · ${entry.label}`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `accounting_entries/${entry.id}`);
    }
  };

  const saveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'bank_accounts'), {
        name: clampStr(accountForm.name, 100),
        bankName: clampStr(accountForm.bankName, 100),
        rib: clampStr(accountForm.rib, 60),
        accountType: accountForm.accountType,
        balance: parseFloat(accountForm.balance) || 0,
        currency: 'DH',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit('Ajout compte trésorerie', 'comptabilite', accountForm.name);
      setAccountModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'bank_accounts');
    }
  };

  const saveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const accId = txForm.accountId || bankAccounts[0]?.id;
    const amount = Math.max(0, parseFloat(txForm.amount) || 0);
    if (!accId || amount <= 0) return;
    try {
      const batch = writeBatch(db);
      const txRef = doc(collection(db, 'bank_transactions'));
      batch.set(txRef, {
        accountId: accId,
        date: txForm.date,
        label: clampStr(txForm.label, 180),
        type: txForm.type,
        amount,
        method: txForm.method,
        reference: clampStr(txForm.reference, 60),
        reconciled: false,
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'bank_accounts', accId), {
        balance: increment(txForm.type === 'entree' ? amount : -amount),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit('Mouvement bancaire', 'comptabilite', `${txForm.type} ${formatMAD(amount)} · ${txForm.label}`);
      setTxModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'bank_transactions');
    }
  };

  const toggleReconcile = async (tx: BankTransaction) => {
    try {
      await updateDoc(doc(db, 'bank_transactions', tx.id), {
        reconciled: !tx.reconciled,
      });
      await logAudit(
        !tx.reconciled ? 'Rapprochement bancaire' : 'Annulation rapprochement',
        'comptabilite',
        `${tx.label} · ${formatMAD(tx.amount)}`
      );
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bank_transactions/${tx.id}`);
    }
  };

  // --- Cheques CRUD ---
  const openNewCheque = (direction: ChequeDirection = 'recu') => {
    setEditingCheque(null);
    setChequeForm({
      direction,
      chequeNumber: '',
      bankName: MOROCCAN_BANKS[0],
      partyName: '',
      issueDate: todayISO(),
      dueDate: todayISO(),
      amount: '',
      status: 'en_portefeuille',
      reference: '',
      notes: '',
    });
    setChequeModalOpen(true);
  };

  const openEditCheque = (c: Cheque) => {
    setEditingCheque(c);
    setChequeForm({
      direction: c.direction,
      chequeNumber: c.chequeNumber,
      bankName: c.bankName,
      partyName: c.partyName,
      issueDate: c.issueDate,
      dueDate: c.dueDate,
      amount: String(c.amount),
      status: c.status,
      reference: c.reference || '',
      notes: c.notes || '',
    });
    setChequeModalOpen(true);
  };

  const saveCheque = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.max(0, parseFloat(chequeForm.amount) || 0);
    if (!chequeForm.chequeNumber.trim() || !chequeForm.partyName.trim() || amount <= 0) return;
    const data = {
      direction: chequeForm.direction,
      chequeNumber: clampStr(chequeForm.chequeNumber, 40),
      bankName: clampStr(chequeForm.bankName, 100),
      partyName: clampStr(chequeForm.partyName, 140),
      issueDate: chequeForm.issueDate,
      dueDate: chequeForm.dueDate,
      amount: round2(amount),
      status: chequeForm.status,
      reference: clampStr(chequeForm.reference, 60),
      notes: clampStr(chequeForm.notes, 300),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingCheque) {
        await updateDoc(doc(db, 'cheques', editingCheque.id), data);
        await logAudit('Modification chèque', 'comptabilite', `N° ${data.chequeNumber} · ${CHEQUE_STATUS_LABELS[data.status]}`);
        setNotice(`Chèque N° ${data.chequeNumber} mis à jour.`);
      } else {
        await addDoc(collection(db, 'cheques'), {
          ...data,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
        await logAudit('Ajout chèque', 'comptabilite', `N° ${data.chequeNumber} · ${formatMAD(data.amount)}`);
        setNotice(`Chèque N° ${data.chequeNumber} ajouté au suivi.`);
      }
      setChequeModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'cheques');
    }
  };

  const quickUpdateChequeStatus = async (c: Cheque, nextStatus: ChequeStatus) => {
    try {
      await updateDoc(doc(db, 'cheques', c.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAudit('Statut chèque', 'comptabilite', `N° ${c.chequeNumber} → ${CHEQUE_STATUS_LABELS[nextStatus]}`);
      setNotice(`Chèque N° ${c.chequeNumber} : ${CHEQUE_STATUS_LABELS[nextStatus]}.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `cheques/${c.id}`);
    }
  };

  const deleteCheque = async (c: Cheque) => {
    try {
      await deleteDoc(doc(db, 'cheques', c.id));
      await logAudit('Suppression chèque', 'comptabilite', `N° ${c.chequeNumber}`);
      setNotice(`Chèque N° ${c.chequeNumber} supprimé.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `cheques/${c.id}`);
    }
  };

  const openNewEmployee = () => {
    setEditingEmployee(null);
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

  const openEditEmployee = (emp: PayrollEmployee) => {
    setEditingEmployee(emp);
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
      if (editingEmployee) {
        await updateDoc(doc(db, 'payroll_employees', editingEmployee.id), data);
        await logAudit('Modification salarié', 'comptabilite', empForm.fullName);
        setNotice(`Fiche de ${empForm.fullName} mise à jour.`);
      } else {
        await addDoc(collection(db, 'payroll_employees'), {
          ...data,
          paymentStatus: 'en_attente',
          lastPaidMonth: '',
          active: true,
          createdAt: serverTimestamp(),
        });
        await logAudit('Ajout salarié', 'comptabilite', empForm.fullName);
        setNotice(`Salarié ${empForm.fullName} ajouté.`);
      }
      setEmpModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(
        error,
        editingEmployee ? OperationType.UPDATE : OperationType.CREATE,
        editingEmployee ? `payroll_employees/${editingEmployee.id}` : 'payroll_employees'
      );
    }
  };

  const markEmployeePaid = async (emp: PayrollEmployee) => {
    try {
      await updateDoc(doc(db, 'payroll_employees', emp.id), {
        paymentStatus: 'payee',
        lastPaidMonth: payrollMonth,
        updatedAt: serverTimestamp(),
      });
      await logAudit('Paiement salaire', 'comptabilite', `${emp.fullName} · ${payrollMonth} · ${formatMAD(emp.netSalary)}`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payroll_employees/${emp.id}`);
    }
  };

  const today = todayISO();

  if (!tab) {
    return (
      <ModuleHub
        title="Comptabilité"
        subtitle="Sélectionnez directement une rubrique dans le menu de gauche ou ci-dessous."
        items={POSTE_SUBNAV.comptabilite}
        counts={{
          cheques: cheques.length,
          journal: entries.length,
          banque: bankAccounts.length,
          paie: employees.length,
        }}
        accentBg="bg-[#36457A]/10"
        accentText="text-[#36457A]"
        icons={{
          cheques: <Wallet className="h-5 w-5" />,
          tva: <Percent className="h-5 w-5" />,
          journal: <BookOpen className="h-5 w-5" />,
          banque: <Landmark className="h-5 w-5" />,
          paie: <Users className="h-5 w-5" />,
        }}
        onSelect={(id) => onChangeSubTab(id as ComptaSubTab)}
      />
    );
  }

  const activeSubMeta = POSTE_SUBNAV.comptabilite.find((s) => s.id === tab);

  return (
    <div className="space-y-5">
      {/* Contextual section header + actions */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
            {activeSubMeta?.label || 'Comptabilité'}
          </h1>
          <p className="text-xs text-[#5E4D42]">{activeSubMeta?.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'cheques' && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'situation_cheques.csv',
                    ['Sens', 'N° Chèque', 'Banque', 'Client / Fournisseur', 'Émission', 'Échéance', 'Montant', 'Statut', 'Référence'],
                    filteredCheques.map((c) => [
                      c.direction === 'recu' ? 'Reçu (Client)' : 'Émis (Fournisseur)',
                      c.chequeNumber,
                      c.bankName,
                      c.partyName,
                      c.issueDate,
                      c.dueDate,
                      c.amount,
                      CHEQUE_STATUS_LABELS[c.status],
                      c.reference || '',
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
                onClick={() => openNewCheque('recu')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#36457A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2B3863]"
              >
                <Plus className="h-3.5 w-3.5" />
                Nouveau chèque
              </button>
            </>
          )}
          {tab === 'tva' && (
            <button
              type="button"
              onClick={() =>
                exportToCsv(
                  `declaration_tva_${tvaYear}.csv`,
                  ['Mois', 'TVA Factures', 'TVA Caisse', 'TVA Avoirs', 'TVA Collectée', 'TVA Déductible', 'TVA Nette à payer'],
                  monthlyTvaRows.map((r) => [
                    `${r.label} ${tvaYear}`,
                    r.tvaFactures,
                    r.tvaCaisse,
                    r.tvaAvoirs,
                    r.collectee,
                    r.deductible,
                    r.nette,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
            >
              <Download className="h-3.5 w-3.5" />
              Export TVA {tvaYear}
            </button>
          )}
          {tab === 'journal' && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'journal_comptable.csv',
                    ['Journal', 'Pièce', 'Date', 'Compte', 'Libellé', 'Débit', 'Crédit', 'Statut'],
                    filteredEntries.map((e) => [e.journal, e.pieceNumber, e.date, e.accountCode, e.label, e.debit, e.credit, e.status])
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => setEntryModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#36457A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2B3863]"
              >
                <Plus className="h-3.5 w-3.5" />
                Nouvelle écriture
              </button>
            </>
          )}
          {tab === 'banque' && (
            <>
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs font-medium text-[#24160F] hover:bg-[#F2ECE5]"
              >
                + Compte
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxForm((f) => ({ ...f, accountId: bankAccounts[0]?.id || '' }));
                  setTxModalOpen(true);
                }}
                disabled={bankAccounts.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#36457A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2B3863] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Mouvement
              </button>
            </>
          )}
          {tab === 'paie' && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `paie_${payrollMonth}.csv`,
                    ['Nom complet', 'CIN', 'CNSS', 'Poste', 'Département', 'Téléphone', 'Salaire base', 'Primes', 'CNSS+AMO', 'IGR', 'Net à payer', 'Statut'],
                    employees.map((e) => [
                      e.fullName,
                      e.cin || '',
                      e.cnssNumber || '',
                      e.jobTitle,
                      e.department || '',
                      e.phone || '',
                      e.baseSalary,
                      e.bonuses,
                      round2(e.cnssDeduction + e.amoDeduction),
                      e.igrDeduction,
                      e.netSalary,
                      e.paymentStatus === 'payee' ? 'Payé' : 'En attente',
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
                onClick={openNewEmployee}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#36457A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2B3863]"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter salarié
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {notice}
        </div>
      )}

      {/* SITUATION DES CHÈQUES */}
      {tab === 'cheques' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Reçus en attente / remis" value={formatMAD(chequeKpis.enPortefeuilleRecu)} tone="accent" />
            <StatTile label="Reçus encaissés" value={formatMAD(chequeKpis.encaisseRecu)} tone="positive" />
            <StatTile label="Émis en cours (fournisseurs)" value={formatMAD(chequeKpis.emisEnCours)} tone="warning" />
            <StatTile label="Chèques impayés / rejetés" value={formatMAD(chequeKpis.impayesTotal)} tone={chequeKpis.impayesCount > 0 ? 'danger' : 'positive'} hint={`${chequeKpis.impayesCount} chèque(s)`} />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7B70]" />
              <input
                type="text"
                value={chequeSearch}
                onChange={(e) => setChequeSearch(e.target.value)}
                placeholder="Rechercher par N° chèque, banque, client ou fournisseur..."
                className="w-full rounded-lg border border-[#E5DBD1] bg-white py-2.5 pl-9 pr-3 text-sm text-[#24160F] placeholder:text-[#8C7B70] focus:border-[#36457A] focus:outline-none"
              />
            </div>
            <select
              value={chequeDirFilter}
              onChange={(e) => setChequeDirFilter(e.target.value as 'tous' | ChequeDirection)}
              className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2.5 text-sm text-[#24160F]"
            >
              <option value="tous">Tous (Reçus &amp; Émis)</option>
              <option value="recu">Chèques reçus (clients)</option>
              <option value="emis">Chèques émis (fournisseurs)</option>
            </select>
            <select
              value={chequeStatusFilter}
              onChange={(e) => setChequeStatusFilter(e.target.value as 'tous' | ChequeStatus)}
              className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2.5 text-sm text-[#24160F]"
            >
              <option value="tous">Tous les statuts</option>
              <option value="en_portefeuille">En portefeuille</option>
              <option value="remis">Remis en banque</option>
              <option value="encaisse">Encaissé / Payé</option>
              <option value="impaye">Impayé / Rejeté</option>
              <option value="annule">Annulé</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[860px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">Sens</th>
                  <th className="px-4 py-3 font-medium">N° Chèque</th>
                  <th className="px-4 py-3 font-medium">Banque</th>
                  <th className="px-4 py-3 font-medium">Client / Fournisseur</th>
                  <th className="px-4 py-3 font-medium">Échéance</th>
                  <th className="px-4 py-3 text-right font-medium">Montant</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCheques.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-[#8C7B70]">
                      Aucun chèque enregistré. Ajoutez un chèque client ou fournisseur pour suivre vos échéances.
                    </td>
                  </tr>
                ) : (
                  filteredCheques.map((c) => {
                    const isDueSoon =
                      (c.status === 'en_portefeuille' || c.status === 'remis') && c.dueDate <= today;
                    return (
                      <tr key={c.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                        <td className="px-4 py-3 font-medium text-[#5E4D42]">
                          {c.direction === 'recu' ? 'Reçu' : 'Émis'}
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-[#24160F]">
                          {c.chequeNumber}
                          {c.reference && <span className="block text-[10px] font-normal text-[#8C7B70]">{c.reference}</span>}
                        </td>
                        <td className="px-4 py-3 text-[#5E4D42]">{c.bankName}</td>
                        <td className="px-4 py-3 font-medium text-[#24160F]">{c.partyName}</td>
                        <td className={`px-4 py-3 font-mono tabular-nums ${isDueSoon ? 'font-semibold text-[#9E2F2B]' : 'text-[#5E4D42]'}`}>
                          {formatDateFR(c.dueDate)}
                          {isDueSoon && ' (échue)'}
                        </td>
                        <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${c.direction === 'recu' ? 'text-[#1B6B4F]' : 'text-[#24160F]'}`}>
                          {c.direction === 'recu' ? '+' : '-'}{formatMAD(c.amount)}
                        </td>
                        <td className={`px-4 py-3 font-medium ${chequeStatusClass(c.status)}`}>
                          {CHEQUE_STATUS_LABELS[c.status]}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {c.status === 'en_portefeuille' && (
                              <button
                                type="button"
                                onClick={() => quickUpdateChequeStatus(c, 'remis')}
                                className="rounded border border-[#36457A]/30 px-2 py-1 text-[11px] font-medium text-[#36457A] hover:bg-[#36457A]/10"
                              >
                                Remettre
                              </button>
                            )}
                            {(c.status === 'en_portefeuille' || c.status === 'remis' || c.status === 'impaye') && (
                              <button
                                type="button"
                                onClick={() => quickUpdateChequeStatus(c, 'encaisse')}
                                className="rounded border border-[#1B6B4F]/30 px-2 py-1 text-[11px] font-medium text-[#1B6B4F] hover:bg-[#1B6B4F]/10"
                              >
                                Encaisser
                              </button>
                            )}
                            {(c.status === 'remis' || c.status === 'en_portefeuille') && (
                              <button
                                type="button"
                                onClick={() => quickUpdateChequeStatus(c, 'impaye')}
                                className="rounded border border-[#9E2F2B]/30 px-2 py-1 text-[11px] font-medium text-[#9E2F2B] hover:bg-[#9E2F2B]/10"
                              >
                                Impayé
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditCheque(c)}
                              className="rounded border border-[#E5DBD1] p-1.5 text-[#5E4D42] hover:bg-[#F2ECE5]"
                              aria-label="Modifier"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {userProfile.role === 'directeur' && (
                              <button
                                type="button"
                                onClick={() => deleteCheque(c)}
                                className="rounded border border-[#E5DBD1] p-1.5 text-[#9E2F2B] hover:bg-[#9E2F2B]/10"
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
        </div>
      )}

      {/* DÉCLARATION TVA MENSUELLE / TRIMESTRIELLE / ANNUELLE */}
      {tab === 'tva' && (
        <div className="space-y-5">
          {/* Period Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5DBD1] bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-[#EFE7DE] p-1">
                {(['mensuel', 'trimestriel', 'annuel'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTvaMode(m)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                      tvaMode === m ? 'bg-white text-[#24160F] shadow-sm' : 'text-[#5E4D42]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <select
                value={tvaYear}
                onChange={(e) => setTvaYear(Number(e.target.value))}
                className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-1.5 font-mono text-xs text-[#24160F]"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>

              {tvaMode === 'mensuel' && (
                <select
                  value={tvaSelectedMonth}
                  onChange={(e) => setTvaSelectedMonth(Number(e.target.value))}
                  className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-1.5 text-xs text-[#24160F]"
                >
                  {MONTHS_FR.map((label, idx) => (
                    <option key={label} value={idx + 1}>{label}</option>
                  ))}
                </select>
              )}

              {tvaMode === 'trimestriel' && (
                <select
                  value={tvaSelectedQuarter}
                  onChange={(e) => setTvaSelectedQuarter(Number(e.target.value))}
                  className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-1.5 text-xs text-[#24160F]"
                >
                  <option value={1}>T1 (Jan – Mar)</option>
                  <option value={2}>T2 (Avr – Juin)</option>
                  <option value={3}>T3 (Juil – Sep)</option>
                  <option value={4}>T4 (Oct – Déc)</option>
                </select>
              )}
            </div>

            <p className="text-xs font-semibold text-[#78492A]">
              Période sélectionnée : {activePeriodTva.periodLabel}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="TVA Collectée" value={formatMAD(activePeriodTva.collectee)} hint={`Fact. ${formatMAD(activePeriodTva.tvaFactures)} · Caisse ${formatMAD(activePeriodTva.tvaCaisse)}`} />
            <StatTile label="TVA Déductible (3455)" value={formatMAD(activePeriodTva.deductible)} tone="positive" hint="Sur achats & charges" />
            <StatTile
              label={activePeriodTva.nette >= 0 ? 'TVA Nette à payer' : 'Crédit de TVA'}
              value={formatMAD(Math.abs(activePeriodTva.nette))}
              tone={activePeriodTva.nette > 0 ? 'warning' : 'positive'}
              hint={activePeriodTva.periodLabel}
            />
            <StatTile
              label={`Cumul annuel ${tvaYear}`}
              value={formatMAD(annualTvaSummary.nette)}
              tone="accent"
              hint={`Collectée : ${formatCompactMAD(annualTvaSummary.collectee)}`}
            />
          </div>

          {/* Chart */}
          <div className="rounded-xl border border-[#E5DBD1] bg-white p-5">
            <h3 className="font-display text-sm font-bold text-[#24160F]">
              Évolution mensuelle TVA {tvaYear} — Collectée vs Déductible (DH)
            </h3>
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyTvaRows} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DE" vertical={false} />
                  <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: '#5E4D42' }} />
                  <YAxis tickFormatter={(v) => formatCompactMAD(v).replace(' DH', '')} tick={{ fontSize: 11, fill: '#8C7B70' }} />
                  <Tooltip formatter={(val) => formatMAD(Number(val) || 0)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar name="TVA Collectée" dataKey="collectee" fill="#78492A" radius={[4, 4, 0, 0]} />
                  <Bar name="TVA Déductible" dataKey="deductible" fill="#1D6B52" radius={[4, 4, 0, 0]} />
                  <Bar name="TVA Nette" dataKey="nette" fill="#36457A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 12-Month Breakdown Table */}
          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">Mois</th>
                  <th className="px-4 py-3 text-right font-medium">TVA Factures</th>
                  <th className="px-4 py-3 text-right font-medium">TVA Caisse POS</th>
                  <th className="px-4 py-3 text-right font-medium">TVA Avoirs</th>
                  <th className="px-4 py-3 text-right font-medium">Total Collectée</th>
                  <th className="px-4 py-3 text-right font-medium">Déductible (3455)</th>
                  <th className="px-4 py-3 text-right font-medium">TVA Nette / Crédit</th>
                </tr>
              </thead>
              <tbody>
                {monthlyTvaRows.map((r) => {
                  const selected = tvaMode === 'mensuel' && r.monthIndex === tvaSelectedMonth;
                  return (
                    <tr
                      key={r.monthKey}
                      onClick={() => {
                        setTvaMode('mensuel');
                        setTvaSelectedMonth(r.monthIndex);
                      }}
                      className={`cursor-pointer border-b border-[#F2ECE5] transition ${
                        selected ? 'bg-[#FBF6F0]' : 'hover:bg-[#FAF7F4]'
                      }`}
                    >
                      <td className="px-4 py-2.5 font-medium text-[#24160F]">
                        {r.label} {tvaYear}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#5E4D42]">
                        {formatMAD(r.tvaFactures)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#5E4D42]">
                        {formatMAD(r.tvaCaisse)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#8C7B70]">
                        {r.tvaAvoirs > 0 ? `-${formatMAD(r.tvaAvoirs)}` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#24160F]">
                        {formatMAD(r.collectee)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#1B6B4F]">
                        {formatMAD(r.deductible)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-bold tabular-nums ${
                          r.nette > 0 ? 'text-[#B4620A]' : r.nette < 0 ? 'text-[#1B6B4F]' : 'text-[#8C7B70]'
                        }`}
                      >
                        {r.nette >= 0 ? formatMAD(r.nette) : `Crédit ${formatMAD(Math.abs(r.nette))}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#FAF7F4] font-bold">
                  <td className="px-4 py-3 text-[#24160F]">Total annuel {tvaYear}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatMAD(monthlyTvaRows.reduce((s, r) => s + r.tvaFactures, 0))}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatMAD(monthlyTvaRows.reduce((s, r) => s + r.tvaCaisse, 0))}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatMAD(monthlyTvaRows.reduce((s, r) => s + r.tvaAvoirs, 0))}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(annualTvaSummary.collectee)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1B6B4F]">{formatMAD(annualTvaSummary.deductible)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#2D1A11]">{formatMAD(annualTvaSummary.nette)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* JOURNAL COMPTABLE */}
      {tab === 'journal' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['TOUS', 'VE', 'AC', 'BQ', 'CA', 'OD'] as const).map((j) => (
              <button
                key={j}
                type="button"
                onClick={() => setJournalFilter(j)}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                  journalFilter === j
                    ? 'border-[#36457A] bg-[#36457A] text-white'
                    : 'border-[#E5DBD1] bg-white text-[#5E4D42] hover:bg-[#F2ECE5]'
                }`}
              >
                {j === 'TOUS' ? 'Tous journaux' : JOURNAL_LABELS[j]}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">Jnl</th>
                  <th className="px-4 py-3 font-medium">Pièce</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Compte PCGM</th>
                  <th className="px-4 py-3 font-medium">Libellé</th>
                  <th className="px-4 py-3 text-right font-medium">Débit</th>
                  <th className="px-4 py-3 text-right font-medium">Crédit</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[#8C7B70]">
                      Aucune écriture comptable.
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((e) => (
                    <tr key={e.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3 font-mono font-semibold text-[#36457A]">{e.journal}</td>
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">{e.pieceNumber}</td>
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">{formatDateFR(e.date)}</td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-[#24160F]">{e.accountCode}</span>{' '}
                        <span className="text-[#8C7B70]">{e.accountLabel}</span>
                      </td>
                      <td className="px-4 py-3 text-[#24160F]">{e.label}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {e.debit > 0 ? formatMAD(e.debit) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {e.credit > 0 ? formatMAD(e.credit) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {e.status === 'brouillon' ? (
                          <button
                            type="button"
                            onClick={() => validateEntry(e)}
                            className="inline-flex items-center gap-1 rounded border border-[#1B6B4F]/30 px-2 py-0.5 text-[11px] font-medium text-[#1B6B4F] hover:bg-[#1B6B4F]/10"
                          >
                            <Check className="h-3 w-3" /> Valider
                          </button>
                        ) : (
                          <span className={`font-medium ${statusColorClass(e.status)}`}>Validé</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredEntries.length > 0 && (
                <tfoot>
                  <tr className="bg-[#FAF7F4] font-semibold">
                    <td colSpan={5} className="px-4 py-3 text-right text-xs text-[#5E4D42]">Totaux</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(journalTotals.debit)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(journalTotals.credit)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* BANQUE & TRÉSORERIE */}
      {tab === 'banque' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bankAccounts.map((acc) => (
              <div key={acc.id} className="rounded-xl border border-[#E5DBD1] bg-white p-4">
                <p className="text-xs text-[#8C7B70]">{acc.accountType === 'banque' ? acc.bankName : 'Caisse espèces'}</p>
                <p className="mt-0.5 font-display text-sm font-bold text-[#24160F]">{acc.name}</p>
                {acc.rib && <p className="mt-1 font-mono text-[11px] text-[#5E4D42]">{acc.rib}</p>}
                <p className="mt-3 font-mono text-xl font-bold tabular-nums text-[#36457A]">
                  {formatMAD(acc.balance)}
                </p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Libellé</th>
                  <th className="px-4 py-3 font-medium">Mode</th>
                  <th className="px-4 py-3 font-medium">Référence</th>
                  <th className="px-4 py-3 text-right font-medium">Montant</th>
                  <th className="px-4 py-3 text-right font-medium">Rapprochement</th>
                </tr>
              </thead>
              <tbody>
                {bankTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#8C7B70]">
                      Aucun mouvement bancaire enregistré.
                    </td>
                  </tr>
                ) : (
                  bankTransactions.map((tx) => (
                    <tr key={tx.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">{formatDateFR(tx.date)}</td>
                      <td className="px-4 py-3 font-medium text-[#24160F]">{tx.label}</td>
                      <td className="px-4 py-3 capitalize text-[#5E4D42]">{tx.method}</td>
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">{tx.reference || '—'}</td>
                      <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${tx.type === 'entree' ? 'text-[#1B6B4F]' : 'text-[#9E2F2B]'}`}>
                        {tx.type === 'entree' ? '+' : '-'}{formatMAD(tx.amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleReconcile(tx)}
                          className={`rounded border px-2.5 py-1 text-[11px] font-medium transition ${
                            tx.reconciled
                              ? 'border-[#1B6B4F]/30 text-[#1B6B4F] hover:bg-[#1B6B4F]/10'
                              : 'border-[#E5DBD1] text-[#5E4D42] hover:bg-[#F2ECE5]'
                          }`}
                        >
                          {tx.reconciled ? 'Rapproché' : 'Pointer'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PAIE & PERSONNEL */}
      {tab === 'paie' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile label="Effectif actif" value={String(employees.filter((e) => e.active).length)} tone="accent" />
            <StatTile label="Masse salariale nette" value={formatMAD(payrollTotals.totalNet)} hint={`Brut : ${formatMAD(payrollTotals.totalBrut)}`} />
            <StatTile
              label="En attente de paiement"
              value={String(employees.filter((e) => e.paymentStatus !== 'payee').length)}
              tone={employees.some((e) => e.paymentStatus !== 'payee') ? 'warning' : 'positive'}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#5E4D42]">
              <span>Période de paie :</span>
              <input
                type="month"
                value={payrollMonth}
                onChange={(e) => setPayrollMonth(e.target.value)}
                className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-1.5 font-mono text-xs text-[#24160F]"
              />
            </label>
            <p className="font-mono text-xs text-[#5E4D42]">
              Brut : {formatMAD(payrollTotals.totalBrut)} · Retenues : {formatMAD(payrollTotals.totalCharges)} · Net : {formatMAD(payrollTotals.totalNet)}
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[900px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">Salarié</th>
                  <th className="px-4 py-3 font-medium">Poste / Service</th>
                  <th className="px-4 py-3 text-right font-medium">Brut (Base+Primes)</th>
                  <th className="px-4 py-3 text-right font-medium">CNSS / AMO</th>
                  <th className="px-4 py-3 text-right font-medium">IGR</th>
                  <th className="px-4 py-3 text-right font-medium">Net à payer</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {employees.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[#8C7B70]">
                      Aucun salarié enregistré.
                    </td>
                  </tr>
                ) : (
                  employees.map((emp) => (
                    <tr key={emp.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#24160F]">{emp.fullName}</p>
                        <p className="font-mono text-[11px] text-[#8C7B70]">
                          {[emp.cin ? `CIN ${emp.cin}` : null, emp.cnssNumber ? `CNSS ${emp.cnssNumber}` : null, emp.phone || null].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#24160F]">{emp.jobTitle}</p>
                        <p className="text-[11px] text-[#8C7B70]">
                          {[emp.department, emp.hireDate ? `Embauché le ${formatDateFR(emp.hireDate)}` : null].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(emp.baseSalary + emp.bonuses)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#5E4D42]">{formatMAD(emp.cnssDeduction + emp.amoDeduction)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#5E4D42]">{formatMAD(emp.igrDeduction)}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-[#2D1A11]">{formatMAD(emp.netSalary)}</td>
                      <td className={`px-4 py-3 font-medium ${statusColorClass(emp.paymentStatus)}`}>
                        {emp.paymentStatus === 'payee' ? `Payé (${emp.lastPaidMonth || payrollMonth})` : 'En attente'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditEmployee(emp)}
                            className="rounded border border-[#E5DBD1] p-1.5 text-[#5E4D42] hover:bg-[#F2ECE5]"
                            aria-label="Modifier salarié"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {emp.paymentStatus !== 'payee' && (
                            <button
                              type="button"
                              onClick={() => markEmployeePaid(emp)}
                              className="rounded border border-[#1B6B4F]/30 px-2 py-1 text-[11px] font-medium text-[#1B6B4F] hover:bg-[#1B6B4F]/10"
                            >
                              Payer
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onPrint({ kind: 'payroll', data: emp, month: payrollMonth })}
                            className="inline-flex items-center gap-1 rounded border border-[#E5DBD1] px-2 py-1 text-[11px] text-[#5E4D42] hover:bg-[#F2ECE5]"
                          >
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

      {/* CHEQUE MODAL */}
      <Modal
        open={chequeModalOpen}
        onClose={() => setChequeModalOpen(false)}
        title={editingCheque ? `Modifier chèque N° ${editingCheque.chequeNumber}` : 'Nouveau chèque'}
      >
        <form onSubmit={saveCheque} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="font-medium text-[#5E4D42]">
              Sens du chèque
              <select
                value={chequeForm.direction}
                onChange={(e) => setChequeForm((f) => ({ ...f, direction: e.target.value as ChequeDirection }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              >
                <option value="recu">Chèque reçu (Client)</option>
                <option value="emis">Chèque émis (Fournisseur)</option>
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">
              Numéro du chèque *
              <input
                required
                value={chequeForm.chequeNumber}
                onChange={(e) => setChequeForm((f) => ({ ...f, chequeNumber: e.target.value }))}
                placeholder="ex: 884512"
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Banque
              <select
                value={chequeForm.bankName}
                onChange={(e) => setChequeForm((f) => ({ ...f, bankName: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              >
                {MOROCCAN_BANKS.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">
              {chequeForm.direction === 'recu' ? 'Client / Émetteur *' : 'Fournisseur / Bénéficiaire *'}
              <input
                required
                value={chequeForm.partyName}
                onChange={(e) => setChequeForm((f) => ({ ...f, partyName: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Date d'émission
              <input
                type="date"
                value={chequeForm.issueDate}
                onChange={(e) => setChequeForm((f) => ({ ...f, issueDate: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Date d'échéance / encaissement *
              <input
                type="date"
                required
                value={chequeForm.dueDate}
                onChange={(e) => setChequeForm((f) => ({ ...f, dueDate: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Montant (DH) *
              <input
                type="number"
                required
                min={0.01}
                step="0.01"
                value={chequeForm.amount}
                onChange={(e) => setChequeForm((f) => ({ ...f, amount: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Statut
              <select
                value={chequeForm.status}
                onChange={(e) => setChequeForm((f) => ({ ...f, status: e.target.value as ChequeStatus }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              >
                <option value="en_portefeuille">En portefeuille</option>
                <option value="remis">Remis en banque</option>
                <option value="encaisse">Encaissé / Payé</option>
                <option value="impaye">Impayé / Rejeté</option>
                <option value="annule">Annulé</option>
              </select>
            </label>
          </div>
          <label className="block font-medium text-[#5E4D42]">
            Référence facture / BC / BL
            <input
              value={chequeForm.reference}
              onChange={(e) => setChequeForm((f) => ({ ...f, reference: e.target.value }))}
              placeholder="ex: FAC-2026-0002"
              className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm"
            />
          </label>
          <label className="block font-medium text-[#5E4D42]">
            Notes / suivi
            <textarea
              rows={2}
              value={chequeForm.notes}
              onChange={(e) => setChequeForm((f) => ({ ...f, notes: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-xs"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setChequeModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs">
              Annuler
            </button>
            <button type="submit" className="rounded-lg bg-[#36457A] px-5 py-2 text-xs font-medium text-white hover:bg-[#2B3863]">
              {editingCheque ? 'Mettre à jour' : 'Enregistrer le chèque'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ENTRY MODAL */}
      <Modal open={entryModalOpen} onClose={() => setEntryModalOpen(false)} title="Nouvelle écriture comptable">
        <form onSubmit={saveEntry} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="font-medium text-[#5E4D42]">
              Journal
              <select value={entryForm.journal} onChange={(e) => setEntryForm((f) => ({ ...f, journal: e.target.value as JournalCode }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm">
                {(['VE', 'AC', 'BQ', 'CA', 'OD'] as JournalCode[]).map((j) => (
                  <option key={j} value={j}>{JOURNAL_LABELS[j]}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">
              N° Pièce
              <input value={entryForm.pieceNumber} onChange={(e) => setEntryForm((f) => ({ ...f, pieceNumber: e.target.value }))} placeholder="VE-2026-002" className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Date
              <input type="date" value={entryForm.date} onChange={(e) => setEntryForm((f) => ({ ...f, date: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
          </div>
          <label className="block font-medium text-[#5E4D42]">
            Compte PCGM
            <select value={entryForm.accountCode} onChange={(e) => setEntryForm((f) => ({ ...f, accountCode: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm">
              {PCGM_ACCOUNTS.map((a) => (
                <option key={a.code} value={a.code}>{a.code} — {a.label}</option>
              ))}
            </select>
          </label>
          <label className="block font-medium text-[#5E4D42]">
            Libellé *
            <input required value={entryForm.label} onChange={(e) => setEntryForm((f) => ({ ...f, label: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
          </label>
          <div className="grid grid-cols-3 gap-3">
            <label className="font-medium text-[#5E4D42]">
              Débit (DH)
              <input type="number" min={0} step="0.01" value={entryForm.debit} onChange={(e) => setEntryForm((f) => ({ ...f, debit: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Crédit (DH)
              <input type="number" min={0} step="0.01" value={entryForm.credit} onChange={(e) => setEntryForm((f) => ({ ...f, credit: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Part TVA (DH)
              <input type="number" min={0} step="0.01" value={entryForm.tvaAmount} onChange={(e) => setEntryForm((f) => ({ ...f, tvaAmount: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEntryModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs">Annuler</button>
            <button type="submit" className="rounded-lg bg-[#36457A] px-4 py-2 text-xs font-medium text-white">Enregistrer</button>
          </div>
        </form>
      </Modal>

      {/* ACCOUNT MODAL */}
      <Modal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} title="Nouveau compte trésorerie" size="sm">
        <form onSubmit={saveAccount} className="space-y-3 text-xs">
          <label className="block font-medium text-[#5E4D42]">Intitulé *
            <input required value={accountForm.name} onChange={(e) => setAccountForm((f) => ({ ...f, name: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
          </label>
          <label className="block font-medium text-[#5E4D42]">Type
            <select value={accountForm.accountType} onChange={(e) => setAccountForm((f) => ({ ...f, accountType: e.target.value as 'banque' | 'caisse' }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm">
              <option value="banque">Compte bancaire</option>
              <option value="caisse">Caisse espèces</option>
            </select>
          </label>
          <label className="block font-medium text-[#5E4D42]">Banque / Organisme
            <input value={accountForm.bankName} onChange={(e) => setAccountForm((f) => ({ ...f, bankName: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
          </label>
          <label className="block font-medium text-[#5E4D42]">RIB
            <input value={accountForm.rib} onChange={(e) => setAccountForm((f) => ({ ...f, rib: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
          </label>
          <label className="block font-medium text-[#5E4D42]">Solde initial (DH)
            <input type="number" step="0.01" value={accountForm.balance} onChange={(e) => setAccountForm((f) => ({ ...f, balance: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAccountModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs">Annuler</button>
            <button type="submit" className="rounded-lg bg-[#36457A] px-4 py-2 text-xs font-medium text-white">Créer</button>
          </div>
        </form>
      </Modal>

      {/* TRANSACTION MODAL */}
      <Modal open={txModalOpen} onClose={() => setTxModalOpen(false)} title="Nouveau mouvement de trésorerie" size="sm">
        <form onSubmit={saveTransaction} className="space-y-3 text-xs">
          <label className="block font-medium text-[#5E4D42]">Compte
            <select value={txForm.accountId} onChange={(e) => setTxForm((f) => ({ ...f, accountId: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm">
              {bankAccounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="font-medium text-[#5E4D42]">Sens
              <select value={txForm.type} onChange={(e) => setTxForm((f) => ({ ...f, type: e.target.value as 'entree' | 'sortie' }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm">
                <option value="entree">Encaissement (+)</option>
                <option value="sortie">Décaissement (-)</option>
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">Montant (DH)
              <input type="number" required min={0.01} step="0.01" value={txForm.amount} onChange={(e) => setTxForm((f) => ({ ...f, amount: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
          </div>
          <label className="block font-medium text-[#5E4D42]">Libellé *
            <input required value={txForm.label} onChange={(e) => setTxForm((f) => ({ ...f, label: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="font-medium text-[#5E4D42]">Mode
              <select value={txForm.method} onChange={(e) => setTxForm((f) => ({ ...f, method: e.target.value as BankTransaction['method'] }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm">
                <option value="virement">Virement</option>
                <option value="cheque">Chèque</option>
                <option value="especes">Espèces</option>
                <option value="carte">Carte</option>
                <option value="prelevement">Prélèvement</option>
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">Date
              <input type="date" value={txForm.date} onChange={(e) => setTxForm((f) => ({ ...f, date: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTxModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs">Annuler</button>
            <button type="submit" className="rounded-lg bg-[#36457A] px-4 py-2 text-xs font-medium text-white">Valider</button>
          </div>
        </form>
      </Modal>

      {/* EMPLOYEE MODAL */}
      <Modal
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        title={editingEmployee ? `Modifier ${editingEmployee.fullName}` : 'Ajouter un salarié (RH & Paie Maroc)'}
      >
        <form onSubmit={saveEmployee} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="font-medium text-[#5E4D42]">Nom complet *
              <input required value={empForm.fullName} onChange={(e) => setEmpForm((f) => ({ ...f, fullName: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">Poste / Fonction *
              <input required value={empForm.jobTitle} onChange={(e) => setEmpForm((f) => ({ ...f, jobTitle: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">Département / Service
              <select value={empForm.department} onChange={(e) => setEmpForm((f) => ({ ...f, department: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm">
                <option value="Direction">Direction</option>
                <option value="Commercial">Commercial</option>
                <option value="Showroom & Caisse">Showroom & Caisse</option>
                <option value="Comptabilité & Finance">Comptabilité & Finance</option>
                <option value="Atelier & Production">Atelier & Production</option>
                <option value="Logistique & Livraison">Logistique & Livraison</option>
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
            <label className="font-medium text-[#5E4D42]">Salaire de base (DH)
              <input type="number" min={0} value={empForm.baseSalary} onChange={(e) => setEmpForm((f) => ({ ...f, baseSalary: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42] sm:col-span-2">Primes (DH)
              <input type="number" min={0} value={empForm.bonuses} onChange={(e) => setEmpForm((f) => ({ ...f, bonuses: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
          </div>
          <div className="rounded-lg bg-[#F8F5F1] p-3 font-mono text-[11px] text-[#5E4D42]">
            Simulation automatique : Brut {formatMAD(previewPayroll.gross)} · CNSS {formatMAD(previewPayroll.cnssDeduction)} · AMO {formatMAD(previewPayroll.amoDeduction)} · IGR {formatMAD(previewPayroll.igrDeduction)} → <strong className="text-[#2D1A11]">Net {formatMAD(previewPayroll.netSalary)}</strong>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEmpModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs">Annuler</button>
            <button type="submit" className="rounded-lg bg-[#36457A] px-4 py-2 text-xs font-medium text-white">
              {editingEmployee ? 'Mettre à jour' : 'Enregistrer salarié'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
