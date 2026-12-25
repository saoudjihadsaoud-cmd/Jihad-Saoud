import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import { DEFAULT_COMPANY_SETTINGS } from './lib/seed';
import {
  canAccessPoste,
  isDirectorEmail,
  type AccountingEntry,
  type AchatsSubTab,
  type AdminSubTab,
  type AuditLog,
  type BankAccount,
  type BankTransaction,
  type CaisseSubTab,
  type Cheque,
  type Client,
  type CommercialDoc,
  type CommercialSubTab,
  type CompanySettings,
  type ComptaSubTab,
  type HRLeave,
  type OfficeTask,
  type PayrollEmployee,
  type PosSale,
  type PosSession,
  type PosteId,
  type Product,
  type RawMaterial,
  type RawMaterialMovement,
  type RHSubTab,
  type SecretariatSubTab,
  type StockSubTab,
  type Supplier,
  type UserProfile,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { AppShell } from './components/AppShell';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PrintPreviewModal, type PrintPayload } from './components/PrintPreviewModal';
import { ActivityFeedDrawer } from './components/ActivityFeed';
import { DashboardView } from './components/DashboardView';
import { CaisseModule } from './modules/CaisseModule';
import { CommercialModule } from './modules/CommercialModule';
import { AchatsModule } from './modules/AchatsModule';
import { StockLogistiqueModule } from './modules/StockLogistiqueModule';
import { ComptabiliteModule } from './modules/ComptabiliteModule';
import { RHModule } from './modules/RHModule';
import { SecretariatModule } from './modules/SecretariatModule';
import { AdministrationModule } from './modules/AdministrationModule';

const STORAGE_POSTE_KEY = 'sa_erp_remembered_poste';

function ERPContent() {
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const savedPoste =
    typeof window !== 'undefined'
      ? (window.localStorage.getItem(STORAGE_POSTE_KEY) as PosteId | null)
      : null;

  const [rememberPoste, setRememberPoste] = useState<boolean>(!!savedPoste);
  const [selectedPoste, setSelectedPoste] = useState<PosteId>(savedPoste || 'administration');
  const [activePoste, setActivePoste] = useState<PosteId | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<string | null>(null);
  const [showDashboard, setShowDashboard] = useState(false);

  // Domain Data
  const [dataLoading, setDataLoading] = useState(false);
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [rawMaterials, setRawMaterials] = useState<RawMaterial[]>([]);
  const [rawMaterialMovements, setRawMaterialMovements] = useState<RawMaterialMovement[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [commercialDocs, setCommercialDocs] = useState<CommercialDoc[]>([]);
  const [posSales, setPosSales] = useState<PosSale[]>([]);
  const [posSessions, setPosSessions] = useState<PosSession[]>([]);
  const [entries, setEntries] = useState<AccountingEntry[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [bankTransactions, setBankTransactions] = useState<BankTransaction[]>([]);
  const [cheques, setCheques] = useState<Cheque[]>([]);
  const [employees, setEmployees] = useState<PayrollEmployee[]>([]);
  const [hrLeaves, setHrLeaves] = useState<HRLeave[]>([]);
  const [officeTasks, setOfficeTasks] = useState<OfficeTask[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [activityOpen, setActivityOpen] = useState(false);
  const [demoSeeded, setDemoSeeded] = useState(false);

  const [printPayload, setPrintPayload] = useState<PrintPayload | null>(null);
  const inFlightProfileRef = useRef<Map<string, Promise<UserProfile>>>(new Map());
  const pendingPosteRef = useRef<PosteId | null>(null);
  const rememberPosteRef = useRef<boolean>(!!savedPoste);

  const ensureUserProfile = useCallback(async (firebaseUser: NonNullable<typeof auth.currentUser>) => {
    const existingPromise = inFlightProfileRef.current.get(firebaseUser.uid);
    if (existingPromise) return existingPromise;

    const promise = (async () => {
      const ref = doc(db, 'users', firebaseUser.uid);
      const snap = await getDoc(ref);
      const isBootstrapped =
        isDirectorEmail(firebaseUser.email) && firebaseUser.emailVerified === true;

      if (snap.exists()) {
        const data = snap.data() as Omit<UserProfile, 'id'>;
        if (isBootstrapped && (data.role !== 'directeur' || !data.active)) {
          try {
            await updateDoc(ref, {
              role: 'directeur',
              active: true,
              posteDefaut: 'administration',
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, `users/${firebaseUser.uid}`);
          }
          return {
            id: snap.id,
            ...data,
            role: 'directeur' as const,
            active: true,
            posteDefaut: 'administration' as const,
          } as UserProfile;
        }
        return { id: snap.id, ...data } as UserProfile;
      }

      const newProfileData = {
        uid: firebaseUser.uid,
        email: (firebaseUser.email || 'user@local').slice(0, 120),
        displayName: (firebaseUser.displayName || firebaseUser.email || 'Utilisateur').slice(0, 120),
        role: isBootstrapped ? ('directeur' as const) : ('en_attente' as const),
        active: isBootstrapped,
        posteDefaut: isBootstrapped ? ('administration' as const) : ('caisse' as const),
        telephone: '',
        pinCode: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(ref, newProfileData);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
      }

      return {
        id: firebaseUser.uid,
        ...newProfileData,
        createdAt: undefined,
        updatedAt: undefined,
      } as UserProfile;
    })();

    inFlightProfileRef.current.set(firebaseUser.uid, promise);
    try {
      return await promise;
    } finally {
      inFlightProfileRef.current.delete(firebaseUser.uid);
    }
  }, []);

  const loadAuthorizedData = useCallback(async (profile: UserProfile) => {
    if (!profile.active || profile.role === 'en_attente') return;
    setDataLoading(true);
    const role = profile.role;
    const isDir = role === 'directeur';
    const isComm = isDir || role === 'commercial';
    const isAchats = isDir || role === 'achats';
    const isStock = isDir || role === 'stock';
    const isCompt = isDir || role === 'comptable';
    const isRH = isDir || role === 'rh';
    const isSec = isDir || role === 'secretariat';
    const isCaisse = isDir || role === 'caisse';

    try {
      // Company settings
      const settingsSnap = await getDoc(doc(db, 'company_settings', 'main'));
      if (settingsSnap.exists()) {
        setSettings({ ...DEFAULT_COMPANY_SETTINGS, ...(settingsSnap.data() as CompanySettings) });
      }

      // Shared active-staff reads: products, clients, pos_sales, raw_materials, raw_material_movements
      const [prodSnap, cliSnap, salesSnap, matSnap, matMvSnap] = await Promise.all([
        getDocs(query(collection(db, 'products'), limit(150))),
        getDocs(query(collection(db, 'clients'), limit(150))),
        getDocs(query(collection(db, 'pos_sales'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'raw_materials'), limit(150))),
        getDocs(query(collection(db, 'raw_material_movements'), orderBy('createdAt', 'desc'), limit(120))),
      ]);

      setProducts(prodSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
      setClients(cliSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Client, 'id'>) })));
      setPosSales(salesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PosSale, 'id'>) })));
      setRawMaterials(matSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RawMaterial, 'id'>) })));
      setRawMaterialMovements(matMvSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RawMaterialMovement, 'id'>) })));

      // POS sessions (caisse, comptable, directeur)
      if (isCaisse || isCompt) {
        const sesSnap = await getDocs(query(collection(db, 'pos_sessions'), orderBy('openedAt', 'desc'), limit(40)));
        setPosSessions(sesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PosSession, 'id'>) })));
      }

      // Commercial docs (commercial, comptable, stock, directeur)
      if (isComm || isCompt || isStock) {
        const docSnap = await getDocs(query(collection(db, 'commercial_docs'), orderBy('createdAt', 'desc'), limit(120)));
        setCommercialDocs(docSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommercialDoc, 'id'>) })));
      }

      // Suppliers (commercial, comptable, achats, stock, secretariat, directeur)
      if (isComm || isCompt || isAchats || isStock || isSec) {
        const supSnap = await getDocs(query(collection(db, 'suppliers'), limit(150)));
        setSuppliers(supSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Supplier, 'id'>) })));
      }

      // Cheques (comptable, achats, directeur)
      if (isCompt || isAchats) {
        const chqSnap = await getDocs(query(collection(db, 'cheques'), orderBy('dueDate', 'asc'), limit(150)));
        setCheques(chqSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Cheque, 'id'>) })));
      }

      // Accounting & Bank (comptable, directeur)
      if (isCompt) {
        const [entSnap, accSnap, txSnap] = await Promise.all([
          getDocs(query(collection(db, 'accounting_entries'), orderBy('createdAt', 'desc'), limit(150))),
          getDocs(query(collection(db, 'bank_accounts'), limit(30))),
          getDocs(query(collection(db, 'bank_transactions'), orderBy('createdAt', 'desc'), limit(120))),
        ]);
        setEntries(entSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AccountingEntry, 'id'>) })));
        setBankAccounts(accSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BankAccount, 'id'>) })));
        setBankTransactions(txSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BankTransaction, 'id'>) })));
      }

      // Payroll & HR Leaves (comptable, rh, directeur)
      if (isCompt || isRH) {
        const [empSnap, leaveSnap] = await Promise.all([
          getDocs(query(collection(db, 'payroll_employees'), limit(80))),
          getDocs(query(collection(db, 'hr_leaves'), limit(120))),
        ]);
        setEmployees(empSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PayrollEmployee, 'id'>) })));
        setHrLeaves(leaveSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HRLeave, 'id'>) })));
      }

      // Office tasks, RDV & mail (secretariat, commercial, directeur)
      if (isSec || isComm) {
        const taskSnap = await getDocs(query(collection(db, 'office_tasks'), limit(120)));
        setOfficeTasks(taskSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OfficeTask, 'id'>) })));
      }

      // Admin-only collections (directeur)
      if (isDir) {
        const [usersSnap, seedSnap] = await Promise.all([
          getDocs(query(collection(db, 'users'), limit(100))),
          getDoc(doc(db, 'seed_status', 'main')),
        ]);
        setUsers(usersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) })));
        setDemoSeeded(seedSnap.exists() && seedSnap.data()?.seeded === true);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'erp_data');
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUserProfile(null);
        setActivePoste(null);
        setAuthReady(true);
        return;
      }
      try {
        const profile = await ensureUserProfile(firebaseUser);
        setUserProfile(profile);
        await loadAuthorizedData(profile);

        const target = pendingPosteRef.current || savedPoste;
        pendingPosteRef.current = null;
        if (target && profile.active && canAccessPoste(profile.role, target)) {
          setActivePoste(target);
          if (rememberPosteRef.current) {
            window.localStorage.setItem(STORAGE_POSTE_KEY, target);
          }
        }
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : "Impossible de charger votre profil utilisateur."
        );
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [ensureUserProfile, loadAuthorizedData, savedPoste]);

  // Real-time shared activity feed visible to all active staff
  useEffect(() => {
    if (!userProfile || !userProfile.active || userProfile.role === 'en_attente') {
      return;
    }
    const q = query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(120));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })));
      },
      (err) => {
        console.warn('Activity feed listener paused:', err);
      }
    );
    return unsub;
  }, [userProfile]);

  const handleToggleRemember = (val: boolean) => {
    setRememberPoste(val);
    rememberPosteRef.current = val;
    if (!val) {
      window.localStorage.removeItem(STORAGE_POSTE_KEY);
    } else if (activePoste) {
      window.localStorage.setItem(STORAGE_POSTE_KEY, activePoste);
    }
  };

  const handleGoogleSignIn = async (targetPoste: PosteId) => {
    setAuthError(null);
    setAuthLoading(true);
    setSelectedPoste(targetPoste);
    pendingPosteRef.current = targetPoste;
    try {
      await signInWithPopup(auth, googleProvider);
      // onAuthStateChanged handles profile creation/upgrade & data loading once without races
    } catch (err: unknown) {
      pendingPosteRef.current = null;
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(null);
      } else {
        setAuthError("La connexion Google a échoué. Veuillez réessayer.");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleNavigate = (poste: PosteId, subTab: string | null) => {
    if (!userProfile || !canAccessPoste(userProfile.role, poste)) return;
    setShowDashboard(false);
    setSelectedPoste(poste);
    setActivePoste(poste);
    setActiveSubTab(subTab);
    if (rememberPoste) {
      window.localStorage.setItem(STORAGE_POSTE_KEY, poste);
    }
  };

  const handleOpenDashboard = () => {
    if (!userProfile || !userProfile.active || userProfile.role === 'en_attente') return;
    setShowDashboard(true);
    setActiveSubTab(null);
    if (!activePoste) {
      setActivePoste(selectedPoste);
    }
  };

  const handleEnterPoste = (poste: PosteId) => {
    handleNavigate(poste, null);
  };

  const subCounts = useMemo<Partial<Record<PosteId, Record<string, number>>>>(() => {
    const docCounts = { devis: 0, bc: 0, bl: 0, facture: 0, avoir: 0 };
    for (const d of commercialDocs) {
      if (d.docType in docCounts) docCounts[d.docType] += 1;
    }
    const lowStock = products.filter((p) => p.active && p.stock <= p.minStock).length;
    const issuedCheques = cheques.filter((c) => c.direction === 'emis').length;
    const taskCounts = { taches: 0, rdv: 0, courrier: 0 };
    for (const t of officeTasks) {
      if (t.status !== 'termine') {
        if (t.kind === 'tache') taskCounts.taches += 1;
        else if (t.kind === 'rdv') taskCounts.rdv += 1;
        else if (t.kind === 'courrier') taskCounts.courrier += 1;
      }
    }
    return {
      caisse: { historique: posSales.length, session: posSessions.length },
      commercial: {
        clients: clients.length,
        fournisseurs: suppliers.length,
        ...docCounts,
        catalogue: products.length,
      },
      achats: {
        fournisseurs: suppliers.length,
        reappro: lowStock,
        cheques_emis: issuedCheques,
      },
      stock: {
        matieres: rawMaterials.length,
        inventaire: products.length,
        alertes: lowStock,
        livraisons: docCounts.bl,
      },
      comptabilite: {
        cheques: cheques.length,
        journal: entries.length,
        banque: bankAccounts.length,
        paie: employees.length,
      },
      rh: {
        employes: employees.length,
        conges: hrLeaves.filter((l) => l.status === 'en_attente').length,
      },
      secretariat: {
        ...taskCounts,
        annuaire: clients.length + suppliers.length,
      },
      administration: {
        rbac: users.length,
        audit: auditLogs.length,
      },
    };
  }, [
    commercialDocs,
    posSales.length,
    posSessions.length,
    clients.length,
    suppliers.length,
    products,
    rawMaterials.length,
    cheques,
    entries.length,
    bankAccounts.length,
    employees.length,
    hrLeaves,
    officeTasks,
    users.length,
    auditLogs.length,
  ]);

  const handleSignOut = async () => {
    await signOut(auth);
    setUserProfile(null);
    setActivePoste(null);
    setActiveSubTab(null);
    setShowDashboard(false);
    setProducts([]);
    setRawMaterials([]);
    setRawMaterialMovements([]);
    setClients([]);
    setSuppliers([]);
    setCommercialDocs([]);
    setPosSales([]);
    setPosSessions([]);
    setEntries([]);
    setBankAccounts([]);
    setBankTransactions([]);
    setCheques([]);
    setEmployees([]);
    setHrLeaves([]);
    setOfficeTasks([]);
    setUsers([]);
    setAuditLogs([]);
  };

  const handleRefresh = useCallback(async () => {
    if (!userProfile) return;
    await loadAuthorizedData(userProfile);
  }, [userProfile, loadAuthorizedData]);

  if (!authReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#2D1A11] text-white">
        <img
          src="/logo-square.png"
          alt="Solutions d'Ameublement"
          className="h-16 w-16 rounded-xl border border-[#D8B296]/30 object-cover"
        />
        <p className="mt-4 font-display text-sm font-semibold tracking-wider text-[#D8B296]">
          SOLUTIONS D'AMEUBLEMENT
        </p>
      </div>
    );
  }

  if (!userProfile || (!activePoste && !showDashboard) || !userProfile.active || userProfile.role === 'en_attente') {
    return (
      <>
        <AuthGate
          isAuthenticated={!!userProfile}
          userProfile={userProfile}
          authLoading={authLoading}
          authError={authError}
          rememberPoste={rememberPoste}
          selectedPoste={selectedPoste}
          onSelectPoste={setSelectedPoste}
          onToggleRemember={handleToggleRemember}
          onGoogleSignIn={handleGoogleSignIn}
          onEnterPoste={handleEnterPoste}
          onOpenDashboard={handleOpenDashboard}
          onSignOut={handleSignOut}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      <AppShell
        activePoste={activePoste || selectedPoste}
        activeSubTab={activeSubTab}
        showDashboard={showDashboard}
        subCounts={subCounts}
        auditCount={auditLogs.length}
        userProfile={userProfile}
        companyName={settings.companyName}
        onNavigate={handleNavigate}
        onOpenDashboard={handleOpenDashboard}
        onOpenActivity={() => setActivityOpen(true)}
        onShowPostePicker={() => {
          setShowDashboard(false);
          setActivePoste(null);
          setActiveSubTab(null);
        }}
        onSignOut={handleSignOut}
      >
        {dataLoading ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-xl border border-[#E5DBD1] bg-white" />
              ))}
            </div>
            <div className="h-72 animate-pulse rounded-xl border border-[#E5DBD1] bg-white" />
          </div>
        ) : showDashboard ? (
          <DashboardView
            userProfile={userProfile}
            companyName={settings.companyName}
            products={products}
            clients={clients}
            suppliers={suppliers}
            commercialDocs={commercialDocs}
            posSales={posSales}
            bankAccounts={bankAccounts}
            cheques={cheques}
            employees={employees}
            hrLeaves={hrLeaves}
            officeTasks={officeTasks}
            auditLogs={auditLogs}
            onNavigate={handleNavigate}
            onOpenActivity={() => setActivityOpen(true)}
          />
        ) : activePoste === 'caisse' ? (
          <CaisseModule
            userProfile={userProfile}
            settings={settings}
            products={products}
            clients={clients}
            posSales={posSales}
            posSessions={posSessions}
            activeSubTab={activeSubTab as CaisseSubTab | null}
            onChangeSubTab={setActiveSubTab}
            onRefresh={handleRefresh}
            onPrint={setPrintPayload}
          />
        ) : activePoste === 'commercial' ? (
          <CommercialModule
            userProfile={userProfile}
            settings={settings}
            clients={clients}
            suppliers={suppliers}
            products={products}
            commercialDocs={commercialDocs}
            activeSubTab={activeSubTab as CommercialSubTab | null}
            onChangeSubTab={setActiveSubTab}
            onRefresh={handleRefresh}
            onPrint={setPrintPayload}
          />
        ) : activePoste === 'achats' ? (
          <AchatsModule
            userProfile={userProfile}
            suppliers={suppliers}
            products={products}
            cheques={cheques}
            activeSubTab={activeSubTab as AchatsSubTab | null}
            onChangeSubTab={setActiveSubTab}
            onRefresh={handleRefresh}
          />
        ) : activePoste === 'stock' ? (
          <StockLogistiqueModule
            userProfile={userProfile}
            products={products}
            commercialDocs={commercialDocs}
            rawMaterials={rawMaterials}
            rawMaterialMovements={rawMaterialMovements}
            suppliers={suppliers}
            activeSubTab={activeSubTab as StockSubTab | null}
            onChangeSubTab={setActiveSubTab}
            onRefresh={handleRefresh}
            onPrint={setPrintPayload}
          />
        ) : activePoste === 'comptabilite' ? (
          <ComptabiliteModule
            userProfile={userProfile}
            entries={entries}
            bankAccounts={bankAccounts}
            bankTransactions={bankTransactions}
            cheques={cheques}
            employees={employees}
            commercialDocs={commercialDocs}
            posSales={posSales}
            activeSubTab={activeSubTab as ComptaSubTab | null}
            onChangeSubTab={setActiveSubTab}
            onRefresh={handleRefresh}
            onPrint={setPrintPayload}
          />
        ) : activePoste === 'rh' ? (
          <RHModule
            userProfile={userProfile}
            employees={employees}
            leaves={hrLeaves}
            activeSubTab={activeSubTab as RHSubTab | null}
            onChangeSubTab={setActiveSubTab}
            onRefresh={handleRefresh}
            onPrint={setPrintPayload}
          />
        ) : activePoste === 'secretariat' ? (
          <SecretariatModule
            userProfile={userProfile}
            tasks={officeTasks}
            clients={clients}
            suppliers={suppliers}
            activeSubTab={activeSubTab as SecretariatSubTab | null}
            onChangeSubTab={setActiveSubTab}
            onRefresh={handleRefresh}
          />
        ) : (
          <AdministrationModule
            userProfile={userProfile}
            settings={settings}
            users={users}
            clients={clients}
            suppliers={suppliers}
            cheques={cheques}
            products={products}
            commercialDocs={commercialDocs}
            posSales={posSales}
            bankAccounts={bankAccounts}
            auditLogs={auditLogs}
            demoSeeded={demoSeeded}
            activeSubTab={activeSubTab as AdminSubTab | null}
            onChangeSubTab={setActiveSubTab}
            onRefresh={handleRefresh}
          />
        )}
      </AppShell>

      <ActivityFeedDrawer
        open={activityOpen}
        onClose={() => setActivityOpen(false)}
        logs={auditLogs}
        currentUserUid={userProfile.uid}
      />
      <PrintPreviewModal
        payload={printPayload}
        settings={settings}
        onClose={() => setPrintPayload(null)}
      />
      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ERPContent />
    </ErrorBoundary>
  );
}
