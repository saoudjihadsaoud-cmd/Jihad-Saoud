import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  increment,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Banknote,
  CreditCard,
  Lock,
  Minus,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
  Unlock,
} from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import {
  clampStr,
  formatDateFR,
  formatMAD,
  generateReceiptNumber,
  PAYMENT_METHOD_LABELS,
  round2,
  todayISO,
} from '../lib/format';
import {
  FURNITURE_CATEGORIES,
  POSTE_SUBNAV,
  type CaisseSubTab,
  type Client,
  type CompanySettings,
  type LineItem,
  type PaymentMethod,
  type PosSale,
  type PosSession,
  type Product,
  type UserProfile,
} from '../types';
import { Modal } from '../components/ui/Modal';
import { StatTile } from '../components/ui/StatTile';
import { ModuleHub } from '../components/ModuleHub';
import type { PrintPayload } from '../components/PrintPreviewModal';

interface CaisseModuleProps {
  userProfile: UserProfile;
  settings: CompanySettings;
  products: Product[];
  clients: Client[];
  posSales: PosSale[];
  posSessions: PosSession[];
  activeSubTab: CaisseSubTab | null;
  onChangeSubTab: (sub: CaisseSubTab | null) => void;
  onRefresh: () => Promise<void>;
  onPrint: (payload: PrintPayload) => void;
}

export const CaisseModule: React.FC<CaisseModuleProps> = ({
  userProfile,
  settings,
  products,
  clients,
  posSales,
  posSessions,
  activeSubTab,
  onChangeSubTab,
  onRefresh,
  onPrint,
}) => {
  const [pinUnlocked, setPinUnlocked] = useState(
    !settings.caissePinEnabled || userProfile.role === 'directeur'
  );
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const tab = activeSubTab;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Tous');

  const [cart, setCart] = useState<LineItem[]>([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [globalDiscountPct, setGlobalDiscountPct] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('especes');
  const [amountReceived, setAmountReceived] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Session Z modals
  const [openSessionModal, setOpenSessionModal] = useState(false);
  const [openingFloatInput, setOpeningFloatInput] = useState('1000');
  const [closeSessionModal, setCloseSessionModal] = useState(false);
  const [countedCashInput, setCountedCashInput] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');

  const activeSession = useMemo(
    () => posSessions.find((s) => s.status === 'ouverte') || null,
    [posSessions]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.active) return false;
      const matchCat = category === 'Tous' || p.category === category;
      const matchQ =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [products, category, search]);

  const totals = useMemo(() => {
    const rawHT = cart.reduce((s, it) => s + it.unitPriceHT * it.quantity, 0);
    const discountAmount = round2(rawHT * (Math.min(Math.max(globalDiscountPct, 0), 50) / 100));
    const netHT = round2(rawHT - discountAmount);
    const tvaAmount = round2(
      cart.reduce((s, it) => {
        const lineHT = it.unitPriceHT * it.quantity * (1 - Math.min(Math.max(globalDiscountPct, 0), 50) / 100);
        return s + lineHT * (it.tvaRate / 100);
      }, 0)
    );
    const totalTTC = round2(netHT + tvaAmount);
    const received = paymentMethod === 'especes' && amountReceived ? parseFloat(amountReceived) || 0 : totalTTC;
    const changeDue = round2(Math.max(0, received - totalTTC));
    return { rawHT: round2(rawHT), discountAmount, netHT, tvaAmount, totalTTC, received, changeDue };
  }, [cart, globalDiscountPct, paymentMethod, amountReceived]);

  const todaySales = useMemo(
    () => posSales.filter((s) => s.date === todayISO() && s.status === 'validee'),
    [posSales]
  );
  const todayTotal = useMemo(
    () => round2(todaySales.reduce((s, x) => s + x.totalTTC, 0)),
    [todaySales]
  );

  const handlePinSubmit = (digit?: string) => {
    setPinError('');
    if (digit === 'clear') {
      setPinInput('');
      return;
    }
    if (digit === 'del') {
      setPinInput((p) => p.slice(0, -1));
      return;
    }
    const next = digit ? `${pinInput}${digit}`.slice(0, 8) : pinInput;
    setPinInput(next);
    const expected = settings.caissePinCode || '1234';
    if (next === expected) {
      setPinUnlocked(true);
      setPinInput('');
    } else if (next.length >= expected.length && digit) {
      setPinError('Code caisse incorrect');
      setTimeout(() => setPinInput(''), 350);
    }
  };

  const addToCart = (product: Product) => {
    setFeedback(null);
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.productId === product.id);
      if (idx >= 0) {
        const next = [...prev];
        const qty = Math.min(next[idx].quantity + 1, Math.max(1, product.stock));
        next[idx] = {
          ...next[idx],
          quantity: qty,
          totalHT: round2(qty * product.salePriceHT),
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          quantity: 1,
          unitPriceHT: product.salePriceHT,
          discountPct: 0,
          tvaRate: product.tvaRate,
          totalHT: round2(product.salePriceHT),
        },
      ];
    });
  };

  const updateCartQty = (productId: string | undefined, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.productId !== productId) return it;
          const nextQty = it.quantity + delta;
          if (nextQty <= 0) return null;
          return { ...it, quantity: nextQty, totalHT: round2(nextQty * it.unitPriceHT) };
        })
        .filter(Boolean) as LineItem[]
    );
  };

  const handleCompleteSale = async () => {
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const selectedClient = clients.find((c) => c.id === selectedClientId);
      const receiptNumber = generateReceiptNumber(posSales.length);
      const saleItems = cart.map((it) => ({
        productId: it.productId || '',
        sku: it.sku,
        name: it.name,
        quantity: it.quantity,
        unitPriceHT: it.unitPriceHT,
        discountPct: globalDiscountPct,
        tvaRate: it.tvaRate,
        totalHT: round2(it.unitPriceHT * it.quantity * (1 - globalDiscountPct / 100)),
      }));

      const payload = {
        receiptNumber,
        sessionId: activeSession?.id || '',
        date: todayISO(),
        clientId: selectedClient?.id || '',
        clientName: clampStr(
          selectedClient ? selectedClient.company || selectedClient.name : 'Client Comptoir',
          120
        ),
        items: saleItems,
        subtotalHT: totals.netHT,
        discountAmount: totals.discountAmount,
        tvaAmount: totals.tvaAmount,
        totalTTC: totals.totalTTC,
        paymentMethod,
        amountReceived: totals.received,
        changeDue: totals.changeDue,
        status: 'validee' as const,
        cashierUid: userProfile.uid,
        cashierName: clampStr(userProfile.displayName, 120),
        createdAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      const newSaleRef = doc(collection(db, 'pos_sales'));
      batch.set(newSaleRef, payload);

      // Decrement stock on sold products
      for (const it of cart) {
        if (!it.productId) continue;
        const prod = products.find((p) => p.id === it.productId);
        if (!prod) continue;
        const nextStock = Math.max(0, prod.stock - it.quantity);
        batch.update(doc(db, 'products', it.productId), {
          stock: nextStock,
          updatedAt: serverTimestamp(),
        });
      }

      // Update active session totals if open
      if (activeSession) {
        batch.update(doc(db, 'pos_sessions', activeSession.id), {
          totalSales: increment(totals.totalTTC),
          salesCount: increment(1),
          ...(paymentMethod === 'especes'
            ? { expectedCash: increment(totals.totalTTC) }
            : {}),
        });
      }

      await batch.commit();
      await logAudit('Vente Caisse POS', 'caisse', `Ticket ${receiptNumber} · ${formatMAD(totals.totalTTC)}`);

      const printableSale: PosSale = {
        id: newSaleRef.id,
        ...payload,
        createdAt: undefined,
      };

      setCart([]);
      setGlobalDiscountPct(0);
      setAmountReceived('');
      setSelectedClientId('');
      setFeedback(`Vente ${receiptNumber} enregistrée avec succès.`);
      await onRefresh();
      onPrint({ kind: 'pos', data: printableSale });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'pos_sales');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSession = async () => {
    const floatVal = Math.max(0, parseFloat(openingFloatInput) || 0);
    try {
      await addDoc(collection(db, 'pos_sessions'), {
        openedBy: userProfile.uid,
        openedByName: clampStr(userProfile.displayName, 120),
        openedAt: serverTimestamp(),
        openingFloat: floatVal,
        expectedCash: floatVal,
        totalSales: 0,
        salesCount: 0,
        status: 'ouverte',
        notes: '',
      });
      await logAudit('Ouverture session caisse', 'caisse', `Fond de caisse initial : ${formatMAD(floatVal)}`);
      setOpenSessionModal(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'pos_sessions');
    }
  };

  const handleCloseSession = async () => {
    if (!activeSession) return;
    const counted = Math.max(0, parseFloat(countedCashInput) || 0);
    const diff = round2(counted - activeSession.expectedCash);
    try {
      await updateDoc(doc(db, 'pos_sessions', activeSession.id), {
        closedAt: serverTimestamp(),
        countedCash: counted,
        difference: diff,
        status: 'cloturee',
        notes: clampStr(sessionNotes, 300),
      });
      await logAudit(
        'Clôture Z de caisse',
        'caisse',
        `Attendu ${formatMAD(activeSession.expectedCash)} · Compté ${formatMAD(counted)} · Écart ${formatMAD(diff)}`
      );
      setCloseSessionModal(false);
      setCountedCashInput('');
      setSessionNotes('');
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `pos_sessions/${activeSession.id}`);
    }
  };

  if (!pinUnlocked) {
    return (
      <div className="mx-auto flex max-w-sm flex-col items-center justify-center py-10">
        <div className="w-full rounded-2xl border border-[#E5DBD1] bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#78492A]/10 text-[#78492A]">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#24160F]">Verrouillage Caisse</h2>
          <p className="mt-1 text-xs text-[#5E4D42]">Saisissez le code PIN du point de vente</p>

          <div className="mt-5 flex justify-center gap-2">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={`h-3.5 w-3.5 rounded-full border transition ${
                  pinInput.length > i
                    ? 'border-[#78492A] bg-[#78492A]'
                    : 'border-[#C9B9AA] bg-transparent'
                }`}
              />
            ))}
          </div>
          {pinError && <p className="mt-2 text-xs text-[#9E2F2B]">{pinError}</p>}

          <div className="mt-5 grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'del'].map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => handlePinSubmit(key)}
                className="flex h-12 items-center justify-center rounded-xl border border-[#E5DBD1] bg-[#F8F5F1] font-mono text-base font-semibold text-[#24160F] transition hover:bg-[#EFE7DE] active:scale-95"
              >
                {key === 'clear' ? 'C' : key === 'del' ? '⌫' : key}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!tab) {
    return (
      <ModuleHub
        title="Caisse POS"
        subtitle="Sélectionnez une rubrique dans le menu de gauche ou ci-dessous."
        items={POSTE_SUBNAV.caisse}
        counts={{ historique: posSales.length, session: posSessions.length }}
        accentBg="bg-[#1D6B52]/10"
        accentText="text-[#1D6B52]"
        icons={{
          pos: <CreditCard className="h-5 w-5" />,
          historique: <Receipt className="h-5 w-5" />,
          session: <Lock className="h-5 w-5" />,
        }}
        onSelect={(id) => onChangeSubTab(id as CaisseSubTab)}
      />
    );
  }

  const activeSubMeta = POSTE_SUBNAV.caisse.find((s) => s.id === tab);

  return (
    <div className="space-y-5">
      {/* Section Header & Actions */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
            {activeSubMeta?.label || 'Caisse'}
          </h1>
          <p className="text-xs text-[#5E4D42]">{activeSubMeta?.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {settings.caissePinEnabled && (
            <button
              type="button"
              onClick={() => setPinUnlocked(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
            >
              <Lock className="h-3.5 w-3.5" />
              Verrouiller
            </button>
          )}
          {activeSession ? (
            <button
              type="button"
              onClick={() => {
                setCountedCashInput(String(round2(activeSession.expectedCash)));
                setCloseSessionModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#9E2F2B]/30 bg-white px-3 py-2 text-xs font-medium text-[#9E2F2B] hover:bg-[#9E2F2B]/5"
            >
              <Lock className="h-3.5 w-3.5" />
              Clôturer la caisse (Z)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setOpenSessionModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6B52] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#175742]"
            >
              <Unlock className="h-3.5 w-3.5" />
              Ouvrir une session
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {feedback}
        </div>
      )}

      {tab === 'pos' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Tactile Catalog */}
          <div className="space-y-4 lg:col-span-7 xl:col-span-8">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7B70]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher un meuble ou une référence SKU..."
                  className="w-full rounded-lg border border-[#E5DBD1] bg-white py-2.5 pl-9 pr-3 text-sm text-[#24160F] placeholder:text-[#8C7B70] focus:border-[#78492A] focus:outline-none"
                />
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2.5 text-sm text-[#24160F] focus:border-[#78492A] focus:outline-none"
              >
                <option value="Tous">Toutes les catégories</option>
                {FURNITURE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-[#E5DBD1] bg-white px-6 py-12 text-center">
                <p className="text-sm font-medium text-[#24160F]">Aucun article trouvé</p>
                <p className="mt-1 text-xs text-[#8C7B70]">
                  Ajoutez des meubles depuis le poste Commercial ou chargez les données de démo depuis Administration.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {filteredProducts.map((product) => {
                  const ttc = round2(product.salePriceHT * (1 + product.tvaRate / 100));
                  const out = product.stock <= 0;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      disabled={out}
                      onClick={() => addToCart(product)}
                      className={`flex min-h-[112px] flex-col justify-between rounded-xl border bg-white p-4 text-left transition active:scale-[0.98] ${
                        out
                          ? 'cursor-not-allowed border-[#E5DBD1] opacity-55'
                          : 'border-[#E5DBD1] hover:border-[#78492A] hover:bg-[#FBF8F4]'
                      }`}
                    >
                      <div>
                        <p className="font-mono text-[11px] text-[#8C7B70]">
                          {product.sku} · Stock {product.stock}
                        </p>
                        <p className="mt-1 line-clamp-2 font-display text-sm font-semibold text-[#24160F]">
                          {product.name}
                        </p>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between gap-2">
                        <span className="font-mono text-base font-bold text-[#78492A] tabular-nums">
                          {formatMAD(ttc)}
                        </span>
                        <span className="text-[11px] text-[#8C7B70]">TTC</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Cart & Checkout */}
          <div className="flex flex-col rounded-xl border border-[#E5DBD1] bg-white lg:col-span-5 xl:col-span-4">
            <div className="border-b border-[#E5DBD1] px-4 py-3.5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#24160F]">
                  Panier en cours ({cart.reduce((s, it) => s + it.quantity, 0)})
                </h3>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs font-medium text-[#9E2F2B] hover:underline"
                  >
                    Vider
                  </button>
                )}
              </div>
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="mt-2.5 w-full rounded-lg border border-[#E5DBD1] bg-[#F8F5F1] px-3 py-2 text-xs text-[#24160F] focus:border-[#78492A] focus:outline-none"
              >
                <option value="">Client Comptoir (passage)</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company ? `${c.company} — ${c.name}` : c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="max-h-[290px] flex-1 space-y-2 overflow-y-auto px-4 py-3">
              {cart.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#8C7B70]">
                  Touchez un article du catalogue pour l'ajouter au ticket.
                </div>
              ) : (
                cart.map((it) => (
                  <div
                    key={it.productId}
                    className="flex items-center justify-between gap-2 border-b border-[#F2ECE5] pb-2.5 last:border-b-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#24160F]">{it.name}</p>
                      <p className="font-mono text-[11px] text-[#8C7B70] tabular-nums">
                        {formatMAD(it.unitPriceHT * (1 + it.tvaRate / 100))} / u
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateCartQty(it.productId, -1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5DBD1] text-[#24160F] hover:bg-[#F2ECE5]"
                        aria-label="Diminuer"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums">
                        {it.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(it.productId, 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5DBD1] text-[#24160F] hover:bg-[#F2ECE5]"
                        aria-label="Augmenter"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCart((p) => p.filter((x) => x.productId !== it.productId))}
                        className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg text-[#9E2F2B] hover:bg-[#9E2F2B]/10"
                        aria-label="Supprimer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3 border-t border-[#E5DBD1] bg-[#FAF7F4] p-4">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-[#5E4D42]">Remise globale (%)</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={globalDiscountPct}
                  onChange={(e) => setGlobalDiscountPct(Number(e.target.value) || 0)}
                  className="w-20 rounded-md border border-[#E5DBD1] bg-white px-2 py-1 text-right font-mono text-xs tabular-nums focus:border-[#78492A] focus:outline-none"
                />
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-[#5E4D42]">
                  <span>Sous-total HT</span>
                  <span className="font-mono tabular-nums">{formatMAD(totals.netHT)}</span>
                </div>
                <div className="flex justify-between text-[#5E4D42]">
                  <span>TVA</span>
                  <span className="font-mono tabular-nums">{formatMAD(totals.tvaAmount)}</span>
                </div>
                <div className="flex justify-between pt-1 text-base font-bold text-[#2D1A11]">
                  <span>Total TTC</span>
                  <span className="font-mono tabular-nums">{formatMAD(totals.totalTTC)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(['especes', 'carte', 'cheque', 'virement'] as PaymentMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium transition ${
                      paymentMethod === m
                        ? 'border-[#78492A] bg-[#78492A] text-white'
                        : 'border-[#E5DBD1] bg-white text-[#5E4D42] hover:bg-[#F2ECE5]'
                    }`}
                  >
                    {m === 'especes' && <Banknote className="h-3.5 w-3.5" />}
                    {m === 'carte' && <CreditCard className="h-3.5 w-3.5" />}
                    <span>{PAYMENT_METHOD_LABELS[m]}</span>
                  </button>
                ))}
              </div>

              {paymentMethod === 'especes' && cart.length > 0 && (
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-[#5E4D42]">Montant reçu (DH)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={amountReceived}
                    onChange={(e) => setAmountReceived(e.target.value)}
                    placeholder={String(totals.totalTTC)}
                    className="w-28 rounded-md border border-[#E5DBD1] bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums focus:border-[#78492A] focus:outline-none"
                  />
                </div>
              )}

              {paymentMethod === 'especes' && totals.changeDue > 0 && (
                <div className="flex justify-between text-xs font-semibold text-[#1B6B4F]">
                  <span>Monnaie à rendre</span>
                  <span className="font-mono tabular-nums">{formatMAD(totals.changeDue)}</span>
                </div>
              )}

              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={handleCompleteSale}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D6B52] py-3 text-sm font-semibold text-white transition hover:bg-[#175742] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Receipt className="h-4 w-4" />
                {submitting ? 'Enregistrement...' : 'Encaisser & imprimer ticket'}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'historique' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile label="Ventes du jour" value={formatMAD(todayTotal)} hint={`${todaySales.length} ticket(s)`} tone="positive" />
            <StatTile
              label="Total encaissé (historique)"
              value={formatMAD(posSales.reduce((s, x) => s + x.totalTTC, 0))}
              hint={`${posSales.length} ticket(s) au total`}
              tone="accent"
            />
            <StatTile
              label="Panier moyen"
              value={formatMAD(posSales.length ? posSales.reduce((s, x) => s + x.totalTTC, 0) / posSales.length : 0)}
              hint="Toutes ventes POS"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">N° Ticket</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Client</th>
                  <th className="px-4 py-3 font-medium">Mode</th>
                  <th className="px-4 py-3 font-medium">Caissier</th>
                  <th className="px-4 py-3 text-right font-medium">Total TTC</th>
                  <th className="px-4 py-3 text-right font-medium">Ticket</th>
                </tr>
              </thead>
              <tbody>
                {posSales.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#8C7B70]">
                      Aucune vente comptoir enregistrée pour le moment.
                    </td>
                  </tr>
                ) : (
                  posSales.map((s) => (
                    <tr key={s.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3 font-mono font-semibold text-[#24160F]">{s.receiptNumber}</td>
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">{formatDateFR(s.date)}</td>
                      <td className="px-4 py-3 text-[#24160F]">{s.clientName}</td>
                      <td className="px-4 py-3 text-[#5E4D42]">{PAYMENT_METHOD_LABELS[s.paymentMethod]}</td>
                      <td className="px-4 py-3 text-[#5E4D42]">{s.cashierName}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#24160F]">
                        {formatMAD(s.totalTTC)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onPrint({ kind: 'pos', data: s })}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E5DBD1] px-2.5 py-1 text-xs font-medium text-[#78492A] hover:bg-[#F2ECE5]"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Voir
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

      {tab === 'session' && (
        <div className="space-y-4">
          {activeSession ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <StatTile label="Fond de caisse initial" value={formatMAD(activeSession.openingFloat)} hint={`Ouverte par ${activeSession.openedByName}`} />
              <StatTile label="Espèces attendues" value={formatMAD(activeSession.expectedCash)} tone="accent" />
              <StatTile label="CA Session" value={formatMAD(activeSession.totalSales)} tone="positive" />
              <StatTile label="Nombre de ventes" value={String(activeSession.salesCount)} hint="Session ouverte" />
            </div>
          ) : (
            <div className="rounded-xl border border-[#E5DBD1] bg-white px-6 py-8 text-center">
              <p className="font-display text-sm font-bold text-[#24160F]">Aucune session Z ouverte</p>
              <p className="mt-1 text-xs text-[#5E4D42]">
                Ouvrez une session en début de journée pour suivre votre fond de caisse et l'écart en clôture.
              </p>
              <button
                type="button"
                onClick={() => setOpenSessionModal(true)}
                className="mt-4 rounded-lg bg-[#1D6B52] px-4 py-2 text-xs font-medium text-white hover:bg-[#175742]"
              >
                Ouvrir la session caisse
              </button>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                  <th className="px-4 py-3 font-medium">Responsable</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 text-right font-medium">Fond initial</th>
                  <th className="px-4 py-3 text-right font-medium">CA Session</th>
                  <th className="px-4 py-3 text-right font-medium">Attendu</th>
                  <th className="px-4 py-3 text-right font-medium">Compté</th>
                  <th className="px-4 py-3 text-right font-medium">Écart</th>
                </tr>
              </thead>
              <tbody>
                {posSessions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#8C7B70]">
                      Historique des sessions vide.
                    </td>
                  </tr>
                ) : (
                  posSessions.map((ses) => (
                    <tr key={ses.id} className="border-b border-[#F2ECE5]">
                      <td className="px-4 py-3 font-medium text-[#24160F]">{ses.openedByName}</td>
                      <td className="px-4 py-3 text-[#5E4D42]">{ses.status === 'ouverte' ? 'Ouverte' : 'Clôturée'}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(ses.openingFloat)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(ses.totalSales)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMAD(ses.expectedCash)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {ses.countedCash != null ? formatMAD(ses.countedCash) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {ses.difference != null ? formatMAD(ses.difference) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Open Session Modal */}
      <Modal
        open={openSessionModal}
        onClose={() => setOpenSessionModal(false)}
        title="Ouvrir une session de caisse"
        size="sm"
      >
        <div className="space-y-4">
          <label className="block text-xs font-medium text-[#5E4D42]">
            Fond de caisse initial (DH)
            <input
              type="number"
              min={0}
              value={openingFloatInput}
              onChange={(e) => setOpeningFloatInput(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#E5DBD1] px-3 py-2.5 font-mono text-sm focus:border-[#78492A] focus:outline-none"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpenSessionModal(false)}
              className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs font-medium text-[#5E4D42]"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleOpenSession}
              className="rounded-lg bg-[#1D6B52] px-4 py-2 text-xs font-medium text-white hover:bg-[#175742]"
            >
              Valider l'ouverture
            </button>
          </div>
        </div>
      </Modal>

      {/* Close Session Modal */}
      <Modal
        open={closeSessionModal}
        onClose={() => setCloseSessionModal(false)}
        title="Clôture Z de caisse"
        subtitle={activeSession ? `Espèces théoriques attendues : ${formatMAD(activeSession.expectedCash)}` : undefined}
        size="sm"
      >
        <div className="space-y-4">
          <label className="block text-xs font-medium text-[#5E4D42]">
            Montant réel compté en caisse (DH)
            <input
              type="number"
              min={0}
              step="0.01"
              value={countedCashInput}
              onChange={(e) => setCountedCashInput(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#E5DBD1] px-3 py-2.5 font-mono text-sm focus:border-[#78492A] focus:outline-none"
            />
          </label>
          <label className="block text-xs font-medium text-[#5E4D42]">
            Observations de clôture
            <textarea
              rows={2}
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-xs focus:border-[#78492A] focus:outline-none"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCloseSessionModal(false)}
              className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs font-medium text-[#5E4D42]"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleCloseSession}
              className="rounded-lg bg-[#9E2F2B] px-4 py-2 text-xs font-medium text-white hover:bg-[#822623]"
            >
              Confirmer la clôture Z
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
