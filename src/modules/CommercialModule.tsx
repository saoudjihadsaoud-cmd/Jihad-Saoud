import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowRight,
  Building2,
  ClipboardList,
  Download,
  FileText,
  Minus,
  Package,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, logAudit, OperationType } from '../lib/firebase';
import {
  addDaysISO,
  clampStr,
  DOC_STATUS_LABELS,
  DOC_TYPE_LABELS,
  exportToCsv,
  formatDateFR,
  formatMAD,
  generateDocNumber,
  round2,
  statusColorClass,
  todayISO,
} from '../lib/format';
import {
  FURNITURE_CATEGORIES,
  POSTE_SUBNAV,
  type Client,
  type CommercialDoc,
  type CommercialSubTab,
  type CompanySettings,
  type DocStatus,
  type DocType,
  type LineItem,
  type Product,
  type Supplier,
  type UserProfile,
} from '../types';
import { Modal } from '../components/ui/Modal';
import { StatTile } from '../components/ui/StatTile';
import { ModuleHub } from '../components/ModuleHub';
import { FournisseursSection } from '../components/FournisseursSection';
import type { PrintPayload } from '../components/PrintPreviewModal';

interface CommercialModuleProps {
  userProfile: UserProfile;
  settings: CompanySettings;
  clients: Client[];
  suppliers: Supplier[];
  products: Product[];
  commercialDocs: CommercialDoc[];
  activeSubTab: CommercialSubTab | null;
  onChangeSubTab: (sub: CommercialSubTab | null) => void;
  onRefresh: () => Promise<void>;
  onPrint: (payload: PrintPayload) => void;
}

const DOC_TABS: { id: DocType; label: string; createLabel: string }[] = [
  { id: 'devis', label: 'Devis', createLabel: 'Nouveau devis' },
  { id: 'bc', label: 'BC', createLabel: 'Nouveau BC' },
  { id: 'bl', label: 'BL', createLabel: 'Nouveau BL' },
  { id: 'facture', label: 'Factures', createLabel: 'Nouvelle facture' },
  { id: 'avoir', label: 'Avoirs', createLabel: 'Nouvel avoir' },
];

export const CommercialModule: React.FC<CommercialModuleProps> = ({
  userProfile,
  settings,
  clients,
  suppliers,
  products,
  commercialDocs,
  activeSubTab,
  onChangeSubTab,
  onRefresh,
  onPrint,
}) => {
  const tab = activeSubTab;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'tous' | DocStatus>('tous');
  const [clientFilter, setClientFilter] = useState<'tous' | 'societe' | 'particulier' | 'creance'>('tous');
  const [stockFilter, setStockFilter] = useState<'tous' | 'alerte'>('tous');
  const [stockCategory, setStockCategory] = useState('Tous');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setSearch('');
    setStatusFilter('tous');
    setClientFilter('tous');
    setStockFilter('tous');
    setStockCategory('Tous');
    setNotice(null);
  }, [tab]);

  // Client Modal
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [clientForm, setClientForm] = useState({
    type: 'particulier' as 'particulier' | 'societe',
    name: '',
    company: '',
    ice: '',
    phone: '',
    email: '',
    city: 'Casablanca',
    address: '',
    creditLimit: '20000',
    notes: '',
  });

  // Product Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productForm, setProductForm] = useState({
    sku: '',
    name: '',
    category: FURNITURE_CATEGORIES[0],
    dimensions: '',
    material: '',
    color: '',
    purchasePriceHT: '0',
    salePriceHT: '0',
    tvaRate: String(settings.defaultTva || 20),
    stock: '0',
    minStock: '2',
    supplier: '',
  });

  // Document Modal (Create & Edit)
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<CommercialDoc | null>(null);
  const [docForm, setDocForm] = useState<{
    docType: DocType;
    number: string;
    status: DocStatus;
    clientId: string;
    date: string;
    dueDate: string;
    paymentMethod: string;
    notes: string;
    items: LineItem[];
  }>({
    docType: 'devis',
    number: '',
    status: 'envoye',
    clientId: '',
    date: todayISO(),
    dueDate: addDaysISO(todayISO(), 15),
    paymentMethod: 'virement',
    notes: '',
    items: [],
  });
  const [selectedProdToAdd, setSelectedProdToAdd] = useState('');
  const [docError, setDocError] = useState<string | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [quickClientName, setQuickClientName] = useState('');
  const [quickClientPhone, setQuickClientPhone] = useState('');
  const [creatingQuickClient, setCreatingQuickClient] = useState(false);
  const [quickClients, setQuickClients] = useState<Client[]>([]);

  const allClients = useMemo(() => {
    const seen = new Set(clients.map((c) => c.id));
    return [...clients, ...quickClients.filter((qc) => !seen.has(qc.id))];
  }, [clients, quickClients]);

  // Payment Modal
  const [payDoc, setPayDoc] = useState<CommercialDoc | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('virement');

  const isDocTab = tab === 'devis' || tab === 'bc' || tab === 'bl' || tab === 'facture' || tab === 'avoir';
  const activeDocMeta = DOC_TABS.find((t) => t.id === tab);

  const docCounts = useMemo(() => {
    const counts: Record<DocType, number> = {
      devis: 0,
      bc: 0,
      bl: 0,
      facture: 0,
      avoir: 0,
    };
    for (const d of commercialDocs) {
      if (d.docType in counts) counts[d.docType] += 1;
    }
    return counts;
  }, [commercialDocs]);

  const kpis = useMemo(() => {
    const factures = commercialDocs.filter((d) => d.docType === 'facture' && d.status !== 'annule');
    const caFacture = round2(factures.reduce((s, d) => s + d.totalTTC, 0));
    const creances = round2(
      factures.reduce((s, d) => s + Math.max(0, d.totalTTC - d.paidAmount), 0)
    );
    const bcTotal = round2(
      commercialDocs
        .filter((d) => d.docType === 'bc' && d.status !== 'annule')
        .reduce((s, d) => s + d.totalTTC, 0)
    );
    const devisOuverts = commercialDocs.filter(
      (d) => d.docType === 'devis' && (d.status === 'brouillon' || d.status === 'envoye')
    ).length;
    return { caFacture, creances, bcTotal, devisOuverts };
  }, [commercialDocs]);

  const filteredDocs = useMemo(() => {
    if (!isDocTab) return [];
    const q = search.trim().toLowerCase();
    return commercialDocs.filter((d) => {
      const matchType = d.docType === tab;
      const matchStatus = statusFilter === 'tous' || d.status === statusFilter;
      const matchQ =
        !q ||
        d.number.toLowerCase().includes(q) ||
        d.clientName.toLowerCase().includes(q) ||
        (d.notes || '').toLowerCase().includes(q);
      return matchType && matchStatus && matchQ;
    });
  }, [commercialDocs, isDocTab, tab, statusFilter, search]);

  const clientStats = useMemo(() => {
    const map = new Map<string, { caTTC: number; due: number; docsCount: number }>();
    for (const d of commercialDocs) {
      if (d.docType !== 'facture' || d.status === 'annule') continue;
      const prev = map.get(d.clientId) || { caTTC: 0, due: 0, docsCount: 0 };
      prev.caTTC = round2(prev.caTTC + d.totalTTC);
      prev.due = round2(prev.due + Math.max(0, d.totalTTC - d.paidAmount));
      prev.docsCount += 1;
      map.set(d.clientId, prev);
    }
    return map;
  }, [commercialDocs]);

  const clientKpis = useMemo(() => {
    const b2bCount = clients.filter((c) => c.type === 'societe').length;
    let totalDue = 0;
    clientStats.forEach((s) => {
      totalDue = round2(totalDue + s.due);
    });
    return { total: clients.length, b2bCount, totalDue };
  }, [clients, clientStats]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (clientFilter === 'societe' && c.type !== 'societe') return false;
      if (clientFilter === 'particulier' && c.type !== 'particulier') return false;
      if (clientFilter === 'creance' && (clientStats.get(c.id)?.due || 0) <= 0) return false;
      return (
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        (c.ice || '').toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [clients, search, clientFilter, clientStats]);

  const stockKpis = useMemo(() => {
    const active = products.filter((p) => p.active);
    const valueHT = round2(active.reduce((s, p) => s + p.stock * p.purchasePriceHT, 0));
    const saleValueHT = round2(active.reduce((s, p) => s + p.stock * p.salePriceHT, 0));
    const lowCount = active.filter((p) => p.stock <= p.minStock).length;
    return { activeCount: active.length, valueHT, saleValueHT, lowCount };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'alerte' && p.stock > p.minStock) return false;
      if (stockCategory !== 'Tous' && p.category !== stockCategory) return false;
      return (
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.supplier || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, stockFilter, stockCategory]);

  const adjustStock = async (p: Product, delta: number) => {
    const nextStock = Math.max(0, p.stock + delta);
    if (nextStock === p.stock) return;
    try {
      await updateDoc(doc(db, 'products', p.id), {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
      await logAudit('Ajustement stock', 'stock', `${p.sku}: ${p.stock} → ${nextStock}`);
      setNotice(`Stock mis à jour pour ${p.name} (${nextStock} unité(s)).`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${p.id}`);
    }
  };

  const deleteClient = async (c: Client) => {
    if (userProfile.role !== 'directeur') return;
    try {
      await deleteDoc(doc(db, 'clients', c.id));
      await logAudit('Suppression client', 'commercial', c.company || c.name);
      setNotice(`Client "${c.company || c.name}" supprimé.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `clients/${c.id}`);
    }
  };

  // --- Client Handlers ---
  const openNewClient = () => {
    setEditingClient(null);
    setClientForm({
      type: 'particulier',
      name: '',
      company: '',
      ice: '',
      phone: '',
      email: '',
      city: 'Casablanca',
      address: '',
      creditLimit: '20000',
      notes: '',
    });
    setClientModalOpen(true);
  };

  const openEditClient = (c: Client) => {
    setEditingClient(c);
    setClientForm({
      type: c.type,
      name: c.name,
      company: c.company || '',
      ice: c.ice || '',
      phone: c.phone,
      email: c.email || '',
      city: c.city,
      address: c.address || '',
      creditLimit: String(c.creditLimit),
      notes: c.notes || '',
    });
    setClientModalOpen(true);
  };

  const saveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientForm.name.trim()) return;
    const data = {
      type: clientForm.type,
      name: clampStr(clientForm.name, 120),
      company: clampStr(clientForm.company, 120),
      ice: clampStr(clientForm.ice, 40),
      phone: clampStr(clientForm.phone, 40),
      email: clampStr(clientForm.email, 120),
      city: clampStr(clientForm.city, 80),
      address: clampStr(clientForm.address, 240),
      creditLimit: Math.max(0, parseFloat(clientForm.creditLimit) || 0),
      notes: clampStr(clientForm.notes, 400),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingClient) {
        await updateDoc(doc(db, 'clients', editingClient.id), data);
        await logAudit('Modification client', 'commercial', data.name);
      } else {
        await addDoc(collection(db, 'clients'), {
          ...data,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
        await logAudit('Création client', 'commercial', data.name);
      }
      setClientModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'clients');
    }
  };

  // --- Product Handlers ---
  const openNewProduct = () => {
    setEditingProduct(null);
    setProductForm({
      sku: `MEU-${String(products.length + 1).padStart(3, '0')}`,
      name: '',
      category: FURNITURE_CATEGORIES[0],
      dimensions: '',
      material: '',
      color: '',
      purchasePriceHT: '0',
      salePriceHT: '0',
      tvaRate: String(settings.defaultTva || 20),
      stock: '1',
      minStock: '2',
      supplier: '',
    });
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setProductForm({
      sku: p.sku,
      name: p.name,
      category: p.category,
      dimensions: p.dimensions || '',
      material: p.material || '',
      color: p.color || '',
      purchasePriceHT: String(p.purchasePriceHT),
      salePriceHT: String(p.salePriceHT),
      tvaRate: String(p.tvaRate),
      stock: String(p.stock),
      minStock: String(p.minStock),
      supplier: p.supplier || '',
    });
    setProductModalOpen(true);
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name.trim() || !productForm.sku.trim()) return;
    const data = {
      sku: clampStr(productForm.sku, 40),
      name: clampStr(productForm.name, 140),
      category: clampStr(productForm.category, 60),
      dimensions: clampStr(productForm.dimensions, 80),
      material: clampStr(productForm.material, 80),
      color: clampStr(productForm.color, 60),
      purchasePriceHT: Math.max(0, parseFloat(productForm.purchasePriceHT) || 0),
      salePriceHT: Math.max(0, parseFloat(productForm.salePriceHT) || 0),
      tvaRate: Math.min(30, Math.max(0, parseFloat(productForm.tvaRate) || 0)),
      stock: Math.max(0, parseInt(productForm.stock, 10) || 0),
      minStock: Math.max(0, parseInt(productForm.minStock, 10) || 0),
      supplier: clampStr(productForm.supplier, 100),
      active: true,
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingProduct) {
        await updateDoc(doc(db, 'products', editingProduct.id), data);
        await logAudit('Modification article', 'commercial', `${data.sku} · ${data.name}`);
      } else {
        await addDoc(collection(db, 'products'), {
          ...data,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
        await logAudit('Création article', 'commercial', `${data.sku} · ${data.name}`);
      }
      setProductModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'products');
    }
  };

  const deleteProduct = async (p: Product) => {
    try {
      await deleteDoc(doc(db, 'products', p.id));
      await logAudit('Suppression article', 'commercial', `${p.sku} · ${p.name}`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `products/${p.id}`);
    }
  };

  // --- Commercial Doc Handlers ---
  const defaultStatusForType = (type: DocType): DocStatus => {
    if (type === 'facture') return 'impayee';
    if (type === 'bl') return 'livre';
    if (type === 'bc') return 'accepte';
    if (type === 'avoir') return 'payee';
    return 'envoye';
  };

  const openNewDoc = (docType: DocType) => {
    setEditingDoc(null);
    setDocError(null);
    setSavingDoc(false);
    setQuickClientOpen(allClients.length === 0);
    setQuickClientName('');
    setQuickClientPhone('');
    setDocForm({
      docType,
      number: generateDocNumber(docType, docCounts[docType]),
      status: defaultStatusForType(docType),
      clientId: allClients[0]?.id || '',
      date: todayISO(),
      dueDate: addDaysISO(todayISO(), docType === 'facture' ? 30 : 15),
      paymentMethod: 'virement',
      notes: '',
      items: [],
    });
    setSelectedProdToAdd(products[0]?.id || '');
    setDocModalOpen(true);
  };

  const handleQuickCreateClient = async () => {
    const cleanName = clampStr(quickClientName, 120);
    if (!cleanName) {
      setDocError('Veuillez saisir le nom du client.');
      return;
    }
    setCreatingQuickClient(true);
    setDocError(null);
    try {
      const payload = {
        type: 'particulier' as const,
        name: cleanName,
        company: '',
        ice: '',
        phone: clampStr(quickClientPhone, 40),
        email: '',
        city: 'Casablanca',
        address: '',
        creditLimit: 0,
        notes: '',
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'clients'), payload);
      const created: Client = {
        id: ref.id,
        type: 'particulier',
        name: payload.name,
        company: '',
        ice: '',
        phone: payload.phone,
        email: '',
        city: payload.city,
        address: '',
        creditLimit: 0,
        notes: '',
        createdBy: userProfile.uid,
      };
      setQuickClients((prev) => [...prev, created]);
      setDocForm((f) => ({ ...f, clientId: ref.id }));
      setQuickClientOpen(false);
      setQuickClientName('');
      setQuickClientPhone('');
      await logAudit('Création client', 'commercial', cleanName);
      await onRefresh();
    } catch (error) {
      console.error('Quick client error:', error);
      setDocError('Impossible de créer le client. Vérifiez vos droits d’accès et votre connexion.');
    } finally {
      setCreatingQuickClient(false);
    }
  };

  const openEditDoc = (d: CommercialDoc) => {
    setEditingDoc(d);
    setDocError(null);
    setSavingDoc(false);
    setQuickClientOpen(false);
    setDocForm({
      docType: d.docType,
      number: d.number,
      status: d.status,
      clientId: d.clientId,
      date: d.date,
      dueDate: d.dueDate || addDaysISO(d.date, 15),
      paymentMethod: d.paymentMethod || 'virement',
      notes: d.notes || '',
      items: d.items.map((it) => ({ ...it })),
    });
    setSelectedProdToAdd(products[0]?.id || '');
    setDocModalOpen(true);
  };

  const addLineItem = () => {
    const prod = products.find((p) => p.id === selectedProdToAdd);
    if (!prod) return;
    setDocForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          quantity: 1,
          unitPriceHT: prod.salePriceHT,
          discountPct: 0,
          tvaRate: prod.tvaRate,
          totalHT: round2(prod.salePriceHT),
        },
      ],
    }));
  };

  const addCustomLine = () => {
    setDocForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: '',
          sku: 'SUR-MES',
          name: 'Prestation / Article sur mesure',
          quantity: 1,
          unitPriceHT: 0,
          discountPct: 0,
          tvaRate: settings.defaultTva || 20,
          totalHT: 0,
        },
      ],
    }));
  };

  const updateLine = (idx: number, patch: Partial<LineItem>) => {
    setDocForm((prev) => {
      const next = [...prev.items];
      const merged = { ...next[idx], ...patch };
      merged.totalHT = round2(
        Math.max(0, merged.quantity) *
          Math.max(0, merged.unitPriceHT) *
          (1 - Math.min(50, Math.max(0, merged.discountPct || 0)) / 100)
      );
      next[idx] = merged;
      return { ...prev, items: next };
    });
  };

  const docTotals = useMemo(() => {
    const totalHT = round2(docForm.items.reduce((s, it) => s + it.totalHT, 0));
    const totalTVA = round2(
      docForm.items.reduce((s, it) => s + it.totalHT * (it.tvaRate / 100), 0)
    );
    return { totalHT, totalTVA, totalTTC: round2(totalHT + totalTVA) };
  }, [docForm.items]);

  const saveCommercialDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setDocError(null);
    const client = allClients.find((c) => c.id === docForm.clientId);
    if (!client) {
      setDocError('Veuillez sélectionner un client (ou cliquez sur « + Nouveau client »).');
      return;
    }
    if (docForm.items.length === 0) {
      setDocError('Veuillez ajouter au moins un article (« + Catalogue » ou « + Article libre »).');
      return;
    }

    const cleanItems = docForm.items.map((it) => {
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitPriceHT = Math.max(0, Number(it.unitPriceHT) || 0);
      const discountPct = Math.min(50, Math.max(0, Number(it.discountPct) || 0));
      const tvaRate = Math.min(30, Math.max(0, Number(it.tvaRate) || 0));
      const totalHT = round2(qty * unitPriceHT * (1 - discountPct / 100));
      return {
        productId: it.productId || '',
        sku: clampStr(it.sku || 'ART', 40) || 'ART',
        name: clampStr(it.name || 'Article', 140) || 'Article',
        quantity: qty,
        unitPriceHT,
        discountPct,
        tvaRate,
        totalHT,
      };
    });

    const totalHT = round2(cleanItems.reduce((s, it) => s + it.totalHT, 0));
    const totalTVA = round2(cleanItems.reduce((s, it) => s + it.totalHT * (it.tvaRate / 100), 0));
    const totalTTC = round2(totalHT + totalTVA);
    const safeDate = docForm.date && docForm.date.length >= 4 ? docForm.date : todayISO();
    const safeClientName = clampStr(client.company || client.name || 'Client', 120) || 'Client';
    const cleanNumber = clampStr(
      docForm.number || generateDocNumber(docForm.docType, docCounts[docForm.docType]),
      40
    );
    if (!cleanNumber) {
      setDocError(`Veuillez saisir le numéro du ${DOC_TYPE_LABELS[docForm.docType].toLowerCase()}.`);
      return;
    }

    setSavingDoc(true);
    try {
      if (editingDoc) {
        await updateDoc(doc(db, 'commercial_docs', editingDoc.id), {
          number: cleanNumber,
          status: docForm.status,
          clientId: client.id,
          clientName: safeClientName,
          clientIce: clampStr(client.ice || '', 40),
          clientPhone: clampStr(client.phone || '', 40),
          clientAddress: clampStr([client.address, client.city].filter(Boolean).join(', '), 240),
          date: safeDate,
          dueDate: docForm.dueDate || '',
          items: cleanItems,
          totalHT,
          totalTVA,
          totalTTC,
          paymentMethod: docForm.paymentMethod,
          notes: clampStr(docForm.notes || '', 500),
          updatedAt: serverTimestamp(),
        });
        await logAudit(
          'Modification document commercial',
          'commercial',
          `${cleanNumber} · ${formatMAD(totalTTC)}`
        );
        setNotice(`${cleanNumber} mis à jour.`);
      } else {
        await addDoc(collection(db, 'commercial_docs'), {
          docType: docForm.docType,
          number: cleanNumber,
          status: docForm.status,
          clientId: client.id,
          clientName: safeClientName,
          clientIce: clampStr(client.ice || '', 40),
          clientPhone: clampStr(client.phone || '', 40),
          clientAddress: clampStr([client.address, client.city].filter(Boolean).join(', '), 240),
          date: safeDate,
          dueDate: docForm.dueDate || '',
          items: cleanItems,
          totalHT,
          totalTVA,
          totalTTC,
          paidAmount: docForm.docType === 'facture' && docForm.status === 'payee' ? totalTTC : 0,
          paymentMethod: docForm.paymentMethod,
          notes: clampStr(docForm.notes || '', 500),
          linkedDocId: '',
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAudit(
          'Création document commercial',
          'commercial',
          `${cleanNumber} · ${formatMAD(totalTTC)}`
        );
        setNotice(`${DOC_TYPE_LABELS[docForm.docType]} ${cleanNumber} créé avec succès.`);
      }
      setDocModalOpen(false);
      await onRefresh();
    } catch (error) {
      console.error('Commercial doc save error:', error);
      const msg = error instanceof Error ? error.message : String(error);
      setDocError(
        msg.toLowerCase().includes('permission')
          ? 'Accès refusé : votre rôle ne permet pas de créer ce document.'
          : `Impossible d’enregistrer le document (${msg}).`
      );
    } finally {
      setSavingDoc(false);
    }
  };

  const convertDoc = async (source: CommercialDoc, targetType: DocType) => {
    const number = generateDocNumber(targetType, docCounts[targetType]);
    const status = defaultStatusForType(targetType);
    try {
      await addDoc(collection(db, 'commercial_docs'), {
        docType: targetType,
        number,
        status,
        clientId: source.clientId,
        clientName: source.clientName,
        clientIce: source.clientIce || '',
        clientPhone: source.clientPhone || '',
        clientAddress: source.clientAddress || '',
        date: todayISO(),
        dueDate: addDaysISO(todayISO(), targetType === 'facture' ? 30 : 10),
        items: source.items,
        totalHT: source.totalHT,
        totalTVA: source.totalTVA,
        totalTTC: source.totalTTC,
        paidAmount: 0,
        paymentMethod: source.paymentMethod || 'virement',
        notes: clampStr(`Converti depuis ${DOC_TYPE_LABELS[source.docType]} ${source.number}`, 500),
        linkedDocId: source.id,
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (source.docType === 'devis' && (targetType === 'bc' || targetType === 'bl' || targetType === 'facture')) {
        await updateDoc(doc(db, 'commercial_docs', source.id), {
          status: 'accepte',
          updatedAt: serverTimestamp(),
        });
      }
      await logAudit('Conversion document', 'commercial', `${source.number} → ${number}`);
      setNotice(`${source.number} converti en ${DOC_TYPE_LABELS[targetType]} ${number}.`);
      onChangeSubTab(targetType);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'commercial_docs');
    }
  };

  const deleteCommercialDoc = async (d: CommercialDoc) => {
    try {
      await deleteDoc(doc(db, 'commercial_docs', d.id));
      await logAudit('Suppression document', 'commercial', d.number);
      setNotice(`${d.number} supprimé.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `commercial_docs/${d.id}`);
    }
  };

  const recordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payDoc) return;
    const added = Math.max(0, parseFloat(payAmount) || 0);
    if (added <= 0) return;
    const nextPaid = round2(Math.min(payDoc.totalTTC, payDoc.paidAmount + added));
    const nextStatus: DocStatus = nextPaid >= payDoc.totalTTC - 0.01 ? 'payee' : 'partielle';
    try {
      await updateDoc(doc(db, 'commercial_docs', payDoc.id), {
        paidAmount: nextPaid,
        status: nextStatus,
        paymentMethod: payMethod,
        updatedAt: serverTimestamp(),
      });
      await logAudit('Règlement facture', 'commercial', `${payDoc.number} · +${formatMAD(added)}`);
      setPayDoc(null);
      setPayAmount('');
      setNotice(`Règlement enregistré sur ${payDoc.number}.`);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `commercial_docs/${payDoc.id}`);
    }
  };

  if (!tab) {
    return (
      <ModuleHub
        title="Commercial"
        subtitle="Choisissez directement la rubrique à ouvrir (Clients, Devis, BC, BL, Factures, Avoirs ou Stock)."
        items={POSTE_SUBNAV.commercial}
        counts={{
          clients: clients.length,
          fournisseurs: suppliers.length,
          devis: docCounts.devis,
          bc: docCounts.bc,
          bl: docCounts.bl,
          facture: docCounts.facture,
          avoir: docCounts.avoir,
          catalogue: products.length,
        }}
        accentBg="bg-[#9A5328]/10"
        accentText="text-[#9A5328]"
        icons={{
          clients: <Users className="h-5 w-5" />,
          fournisseurs: <Building2 className="h-5 w-5" />,
          devis: <FileText className="h-5 w-5" />,
          bc: <ClipboardList className="h-5 w-5" />,
          bl: <Truck className="h-5 w-5" />,
          facture: <Receipt className="h-5 w-5" />,
          avoir: <RotateCcw className="h-5 w-5" />,
          catalogue: <Package className="h-5 w-5" />,
        }}
        onSelect={(id) => onChangeSubTab(id as CommercialSubTab)}
      />
    );
  }

  const activeSubMeta = POSTE_SUBNAV.commercial.find((s) => s.id === tab);

  if (tab === 'fournisseurs') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
            {activeSubMeta?.label || 'Fournisseurs'}
          </h1>
          <p className="text-xs text-[#5E4D42]">{activeSubMeta?.description}</p>
        </div>
        <FournisseursSection
          userProfile={userProfile}
          suppliers={suppliers}
          onRefresh={onRefresh}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Contextual section header + actions */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[#24160F]">
            {activeSubMeta?.label || 'Commercial'}
          </h1>
          <p className="text-xs text-[#5E4D42]">{activeSubMeta?.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDocTab && activeDocMeta && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `${tab}_solutions_ameublement.csv`,
                    ['Numéro', 'Type', 'Client', 'Date', 'Échéance', 'Total HT', 'TVA', 'Total TTC', 'Payé', 'Statut'],
                    filteredDocs.map((d) => [
                      d.number,
                      DOC_TYPE_LABELS[d.docType],
                      d.clientName,
                      d.date,
                      d.dueDate || '',
                      d.totalHT,
                      d.totalTVA,
                      d.totalTTC,
                      d.paidAmount,
                      DOC_STATUS_LABELS[d.status],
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
                onClick={() => openNewDoc(activeDocMeta.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#78492A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#633A20]"
              >
                <Plus className="h-3.5 w-3.5" />
                {activeDocMeta.createLabel}
              </button>
            </>
          )}
          {tab === 'clients' && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'clients_solutions_ameublement.csv',
                    ['Type', 'Société', 'Contact', 'ICE', 'Téléphone', 'Email', 'Ville', 'Plafond crédit', 'CA TTC', 'Reste dû'],
                    filteredClients.map((c) => {
                      const st = clientStats.get(c.id);
                      return [
                        c.type === 'societe' ? 'Société B2B' : 'Particulier',
                        c.company || '',
                        c.name,
                        c.ice || '',
                        c.phone,
                        c.email || '',
                        c.city,
                        c.creditLimit,
                        st?.caTTC || 0,
                        st?.due || 0,
                      ];
                    })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={openNewClient}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#78492A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#633A20]"
              >
                <Plus className="h-3.5 w-3.5" />
                Nouveau client
              </button>
            </>
          )}
          {tab === 'catalogue' && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'stock_solutions_ameublement.csv',
                    ['SKU', 'Article', 'Catégorie', 'Fournisseur', 'Achat HT', 'Vente HT', 'Stock', 'Seuil alerte', 'Valeur HT'],
                    filteredProducts.map((p) => [
                      p.sku,
                      p.name,
                      p.category,
                      p.supplier || '',
                      p.purchasePriceHT,
                      p.salePriceHT,
                      p.stock,
                      p.minStock,
                      round2(p.stock * p.purchasePriceHT),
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
                onClick={openNewProduct}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#78492A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#633A20]"
              >
                <Plus className="h-3.5 w-3.5" />
                Nouvel article
              </button>
            </>
          )}
        </div>
      </div>

      {isDocTab && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Factures TTC" value={formatMAD(kpis.caFacture)} tone="accent" hint={`${docCounts.facture} facture(s)`} />
          <StatTile label="Créances clients" value={formatMAD(kpis.creances)} tone={kpis.creances > 0 ? 'warning' : 'positive'} />
          <StatTile label="Commandes (BC)" value={formatMAD(kpis.bcTotal)} hint={`${docCounts.bc} BC · ${docCounts.bl} BL`} />
          <StatTile label="Devis en cours" value={String(kpis.devisOuverts)} hint={`${docCounts.devis} devis au total`} />
        </div>
      )}

      {tab === 'clients' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile label="Total clients" value={String(clientKpis.total)} tone="accent" />
          <StatTile label="Comptes Sociétés (B2B)" value={String(clientKpis.b2bCount)} />
          <StatTile
            label="Créances clients cumulées"
            value={formatMAD(clientKpis.totalDue)}
            tone={clientKpis.totalDue > 0 ? 'warning' : 'positive'}
          />
        </div>
      )}

      {tab === 'catalogue' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile label="Articles actifs" value={String(stockKpis.activeCount)} tone="accent" />
          <StatTile
            label="Valeur du stock (Achat HT)"
            value={formatMAD(stockKpis.valueHT)}
            hint={`Vente potentielle : ${formatMAD(stockKpis.saleValueHT)}`}
          />
          <StatTile
            label="Alertes stock bas / rupture"
            value={String(stockKpis.lowCount)}
            tone={stockKpis.lowCount > 0 ? 'danger' : 'positive'}
          />
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-[#1B6B4F]/25 bg-[#1B6B4F]/5 px-4 py-2.5 text-xs font-medium text-[#1B6B4F]">
          {notice}
        </div>
      )}

      {/* Search & Status filter */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7B70]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isDocTab
                ? `Rechercher dans ${activeDocMeta?.label.toLowerCase()} par numéro ou client...`
                : tab === 'clients'
                ? 'Rechercher par nom, société, ville ou ICE...'
                : 'Rechercher par SKU, désignation ou catégorie...'
            }
            className="w-full rounded-lg border border-[#E5DBD1] bg-white py-2.5 pl-9 pr-3 text-sm text-[#24160F] placeholder:text-[#8C7B70] focus:border-[#78492A] focus:outline-none"
          />
        </div>
        {isDocTab && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'tous' | DocStatus)}
            className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2.5 text-sm text-[#24160F]"
          >
            <option value="tous">Tous les statuts</option>
            <option value="brouillon">Brouillon</option>
            <option value="envoye">Envoyé</option>
            <option value="accepte">Accepté</option>
            <option value="livre">Livré</option>
            <option value="impayee">Impayée</option>
            <option value="partielle">Partielle</option>
            <option value="payee">Payée</option>
            <option value="annule">Annulé</option>
          </select>
        )}
        {tab === 'clients' && (
          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value as 'tous' | 'societe' | 'particulier' | 'creance')}
            className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2.5 text-sm text-[#24160F]"
          >
            <option value="tous">Tous les clients</option>
            <option value="societe">Sociétés B2B</option>
            <option value="particulier">Particuliers</option>
            <option value="creance">Avec créance en cours</option>
          </select>
        )}
        {tab === 'catalogue' && (
          <>
            <select
              value={stockCategory}
              onChange={(e) => setStockCategory(e.target.value)}
              className="rounded-lg border border-[#E5DBD1] bg-white px-3 py-2.5 text-sm text-[#24160F]"
            >
              <option value="Tous">Toutes catégories</option>
              {FURNITURE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setStockFilter((f) => (f === 'alerte' ? 'tous' : 'alerte'))}
              className={`whitespace-nowrap rounded-lg border px-3 py-2.5 text-xs font-medium transition ${
                stockFilter === 'alerte'
                  ? 'border-[#9E2F2B]/40 bg-[#9E2F2B]/10 text-[#9E2F2B]'
                  : 'border-[#E5DBD1] bg-white text-[#5E4D42] hover:bg-[#F2ECE5]'
              }`}
            >
              Alertes stock ({stockKpis.lowCount})
            </button>
          </>
        )}
      </div>

      {/* DOCUMENTS TABLE */}
      {isDocTab && (
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[860px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">Numéro</th>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 text-right font-medium">Total HT</th>
                <th className="px-4 py-3 text-right font-medium">Total TTC</th>
                {tab === 'facture' && <th className="px-4 py-3 text-right font-medium">Reste dû</th>}
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 text-right font-medium">Actions &amp; Conversions</th>
              </tr>
            </thead>
            <tbody>
              {filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={tab === 'facture' ? 8 : 7} className="px-4 py-12 text-center text-[#8C7B70]">
                    <p className="font-medium text-[#24160F]">
                      Aucun {DOC_TYPE_LABELS[tab].toLowerCase()} pour le moment.
                    </p>
                    <button
                      type="button"
                      onClick={() => openNewDoc(tab)}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#78492A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#633A20]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {activeDocMeta?.createLabel}
                    </button>
                  </td>
                </tr>
              ) : (
                filteredDocs.map((d) => {
                  const rest = Math.max(0, d.totalTTC - d.paidAmount);
                  return (
                    <tr key={d.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3 font-mono font-semibold text-[#24160F]">{d.number}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#24160F]">{d.clientName}</p>
                        {d.clientIce && <p className="font-mono text-[10px] text-[#8C7B70]">ICE {d.clientIce}</p>}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">{formatDateFR(d.date)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#5E4D42]">
                        {formatMAD(d.totalHT)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#24160F]">
                        {formatMAD(d.totalTTC)}
                      </td>
                      {tab === 'facture' && (
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#5E4D42]">
                          {formatMAD(rest)}
                        </td>
                      )}
                      <td className={`px-4 py-3 font-medium ${statusColorClass(d.status)}`}>
                        {DOC_STATUS_LABELS[d.status]}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {d.docType === 'devis' && (
                            <>
                              <button
                                type="button"
                                onClick={() => convertDoc(d, 'bc')}
                                className="inline-flex items-center gap-1 rounded border border-[#E5DBD1] px-2 py-1 text-[11px] font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
                              >
                                BC <ArrowRight className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => convertDoc(d, 'bl')}
                                className="inline-flex items-center gap-1 rounded border border-[#E5DBD1] px-2 py-1 text-[11px] font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
                              >
                                BL <ArrowRight className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => convertDoc(d, 'facture')}
                                className="rounded border border-[#78492A]/30 px-2 py-1 text-[11px] font-medium text-[#78492A] hover:bg-[#F5EFE9]"
                              >
                                Facturer
                              </button>
                            </>
                          )}
                          {d.docType === 'bc' && (
                            <>
                              <button
                                type="button"
                                onClick={() => convertDoc(d, 'bl')}
                                className="inline-flex items-center gap-1 rounded border border-[#E5DBD1] px-2 py-1 text-[11px] font-medium text-[#5E4D42] hover:bg-[#F2ECE5]"
                              >
                                BL <ArrowRight className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => convertDoc(d, 'facture')}
                                className="rounded border border-[#78492A]/30 px-2 py-1 text-[11px] font-medium text-[#78492A] hover:bg-[#F5EFE9]"
                              >
                                Facturer
                              </button>
                            </>
                          )}
                          {d.docType === 'bl' && (
                            <button
                              type="button"
                              onClick={() => convertDoc(d, 'facture')}
                              className="rounded border border-[#78492A]/30 px-2 py-1 text-[11px] font-medium text-[#78492A] hover:bg-[#F5EFE9]"
                            >
                              Facturer
                            </button>
                          )}
                          {d.docType === 'facture' && rest > 0.01 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayDoc(d);
                                setPayAmount(String(round2(rest)));
                              }}
                              className="rounded border border-[#1B6B4F]/30 px-2 py-1 text-[11px] font-medium text-[#1B6B4F] hover:bg-[#1B6B4F]/10"
                            >
                              Régler
                            </button>
                          )}
                          {d.docType === 'facture' && (
                            <button
                              type="button"
                              onClick={() => convertDoc(d, 'avoir')}
                              className="rounded border border-[#E5DBD1] px-2 py-1 text-[11px] text-[#5E4D42] hover:bg-[#F2ECE5]"
                            >
                              Avoir
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditDoc(d)}
                            className="rounded border border-[#E5DBD1] p-1.5 text-[#5E4D42] hover:bg-[#F2ECE5]"
                            aria-label="Modifier"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onPrint({ kind: 'commercial', data: d })}
                            className="rounded border border-[#E5DBD1] p-1.5 text-[#78492A] hover:bg-[#F2ECE5]"
                            aria-label="Imprimer"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          {userProfile.role === 'directeur' && (
                            <button
                              type="button"
                              onClick={() => deleteCommercialDoc(d)}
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
      )}

      {/* CLIENTS TABLE */}
      {tab === 'clients' && (
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[900px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">Client / Société</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">ICE</th>
                <th className="px-4 py-3 font-medium">Téléphone</th>
                <th className="px-4 py-3 font-medium">Ville</th>
                <th className="px-4 py-3 text-right font-medium">CA facturé TTC</th>
                <th className="px-4 py-3 text-right font-medium">Reste dû</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-[#8C7B70]">
                    Aucun client enregistré.
                  </td>
                </tr>
              ) : (
                filteredClients.map((c) => {
                  const st = clientStats.get(c.id);
                  const due = st?.due || 0;
                  const overLimit = c.creditLimit > 0 && due > c.creditLimit;
                  return (
                    <tr key={c.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#24160F]">{c.company || c.name}</p>
                        {c.company && <p className="text-[11px] text-[#8C7B70]">{c.name}</p>}
                      </td>
                      <td className="px-4 py-3 text-[#5E4D42]">{c.type === 'societe' ? 'Société B2B' : 'Particulier'}</td>
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">{c.ice || '—'}</td>
                      <td className="px-4 py-3 font-mono text-[#5E4D42]">{c.phone}</td>
                      <td className="px-4 py-3 text-[#5E4D42]">{c.city}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#24160F]">
                        {formatMAD(st?.caTTC || 0)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          overLimit ? 'text-[#9E2F2B]' : due > 0 ? 'text-[#B4620A]' : 'text-[#1B6B4F]'
                        }`}
                      >
                        {formatMAD(due)}
                        {overLimit && <div className="text-[10px] font-normal">Plafond dépassé</div>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditClient(c)}
                            className="inline-flex items-center gap-1 rounded border border-[#E5DBD1] px-2.5 py-1 text-xs text-[#5E4D42] hover:bg-[#F2ECE5]"
                          >
                            <Pencil className="h-3 w-3" />
                            Modifier
                          </button>
                          {userProfile.role === 'directeur' && (
                            <button
                              type="button"
                              onClick={() => deleteClient(c)}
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
      )}

      {/* CATALOGUE & STOCK TABLE */}
      {tab === 'catalogue' && (
        <div className="overflow-x-auto rounded-xl border border-[#E5DBD1] bg-white">
          <table className="w-full min-w-[920px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-[#5E4D42]">
                <th className="px-4 py-3 font-medium">SKU</th>
                <th className="px-4 py-3 font-medium">Article / Fournisseur</th>
                <th className="px-4 py-3 font-medium">Catégorie</th>
                <th className="px-4 py-3 text-right font-medium">Achat HT</th>
                <th className="px-4 py-3 text-right font-medium">Vente HT</th>
                <th className="px-4 py-3 text-right font-medium">Marge</th>
                <th className="px-4 py-3 text-center font-medium">Stock (ajustement)</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-[#8C7B70]">
                    Aucun article dans le catalogue.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const margin =
                    p.salePriceHT > 0
                      ? Math.round(((p.salePriceHT - p.purchasePriceHT) / p.salePriceHT) * 100)
                      : 0;
                  const low = p.stock <= p.minStock;
                  return (
                    <tr key={p.id} className="border-b border-[#F2ECE5] hover:bg-[#FAF7F4]">
                      <td className="px-4 py-3 font-mono font-semibold text-[#5E4D42]">{p.sku}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#24160F]">{p.name}</p>
                        <p className="text-[11px] text-[#8C7B70]">
                          {[p.dimensions, p.material, p.supplier ? `F/r: ${p.supplier}` : null]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#5E4D42]">{p.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#5E4D42]">
                        {formatMAD(p.purchasePriceHT)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#24160F]">
                        {formatMAD(p.salePriceHT)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1B6B4F]">
                        {margin}%
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => adjustStock(p, -1)}
                            disabled={p.stock <= 0}
                            className="flex h-6 w-6 items-center justify-center rounded border border-[#E5DBD1] bg-white text-[#5E4D42] hover:bg-[#F2ECE5] disabled:opacity-40"
                            aria-label="Retirer 1"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span
                            className={`min-w-[3.5rem] text-center font-mono font-semibold tabular-nums ${
                              low ? 'text-[#9E2F2B]' : 'text-[#24160F]'
                            }`}
                          >
                            {p.stock} {low ? '!' : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustStock(p, 1)}
                            className="flex h-6 w-6 items-center justify-center rounded border border-[#E5DBD1] bg-white text-[#5E4D42] hover:bg-[#F2ECE5]"
                            aria-label="Ajouter 1"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="rounded border border-[#E5DBD1] p-1.5 text-[#5E4D42] hover:bg-[#F2ECE5]"
                            aria-label="Modifier"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteProduct(p)}
                            className="rounded border border-[#E5DBD1] p-1.5 text-[#9E2F2B] hover:bg-[#9E2F2B]/10"
                            aria-label="Supprimer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* CLIENT MODAL */}
      <Modal
        open={clientModalOpen}
        onClose={() => setClientModalOpen(false)}
        title={editingClient ? 'Modifier la fiche client' : 'Nouveau client'}
      >
        <form onSubmit={saveClient} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="font-medium text-[#5E4D42]">
              Type de client
              <select
                value={clientForm.type}
                onChange={(e) => setClientForm((f) => ({ ...f, type: e.target.value as 'particulier' | 'societe' }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              >
                <option value="particulier">Particulier</option>
                <option value="societe">Société / B2B</option>
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">
              Nom complet *
              <input
                required
                value={clientForm.name}
                onChange={(e) => setClientForm((f) => ({ ...f, name: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Raison sociale
              <input
                value={clientForm.company}
                onChange={(e) => setClientForm((f) => ({ ...f, company: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              ICE (sociétés)
              <input
                value={clientForm.ice}
                onChange={(e) => setClientForm((f) => ({ ...f, ice: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm text-[#24160F]"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Téléphone *
              <input
                required
                value={clientForm.phone}
                onChange={(e) => setClientForm((f) => ({ ...f, phone: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Email
              <input
                type="email"
                value={clientForm.email}
                onChange={(e) => setClientForm((f) => ({ ...f, email: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Ville
              <input
                value={clientForm.city}
                onChange={(e) => setClientForm((f) => ({ ...f, city: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Plafond crédit (DH)
              <input
                type="number"
                min={0}
                value={clientForm.creditLimit}
                onChange={(e) => setClientForm((f) => ({ ...f, creditLimit: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm text-[#24160F]"
              />
            </label>
          </div>
          <label className="block font-medium text-[#5E4D42]">
            Adresse
            <input
              value={clientForm.address}
              onChange={(e) => setClientForm((f) => ({ ...f, address: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm text-[#24160F]"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setClientModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs font-medium text-[#5E4D42]">
              Annuler
            </button>
            <button type="submit" className="rounded-lg bg-[#78492A] px-4 py-2 text-xs font-medium text-white hover:bg-[#633A20]">
              Enregistrer
            </button>
          </div>
        </form>
      </Modal>

      {/* PRODUCT MODAL */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? 'Modifier un article' : 'Nouvel article ameublement'}
        size="lg"
      >
        <form onSubmit={saveProduct} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="font-medium text-[#5E4D42]">
              Référence SKU *
              <input required value={productForm.sku} onChange={(e) => setProductForm((f) => ({ ...f, sku: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42] sm:col-span-2">
              Désignation *
              <input required value={productForm.name} onChange={(e) => setProductForm((f) => ({ ...f, name: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Catégorie
              <select value={productForm.category} onChange={(e) => setProductForm((f) => ({ ...f, category: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm">
                {FURNITURE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">
              Dimensions
              <input value={productForm.dimensions} onChange={(e) => setProductForm((f) => ({ ...f, dimensions: e.target.value }))} placeholder="ex: 240 x 110 x 76 cm" className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Matière
              <input value={productForm.material} onChange={(e) => setProductForm((f) => ({ ...f, material: e.target.value }))} placeholder="Noyer, velours..." className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Prix d'achat HT (DH)
              <input type="number" min={0} step="0.01" value={productForm.purchasePriceHT} onChange={(e) => setProductForm((f) => ({ ...f, purchasePriceHT: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Prix de vente HT (DH)
              <input type="number" min={0} step="0.01" value={productForm.salePriceHT} onChange={(e) => setProductForm((f) => ({ ...f, salePriceHT: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              TVA (%)
              <input type="number" min={0} max={30} value={productForm.tvaRate} onChange={(e) => setProductForm((f) => ({ ...f, tvaRate: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Stock actuel
              <input type="number" min={0} value={productForm.stock} onChange={(e) => setProductForm((f) => ({ ...f, stock: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Seuil d'alerte
              <input type="number" min={0} value={productForm.minStock} onChange={(e) => setProductForm((f) => ({ ...f, minStock: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm" />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Fournisseur
              <input
                list="suppliers-datalist"
                value={productForm.supplier}
                onChange={(e) => setProductForm((f) => ({ ...f, supplier: e.target.value }))}
                placeholder="Choisir ou saisir un fournisseur..."
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              />
              <datalist id="suppliers-datalist">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setProductModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs font-medium text-[#5E4D42]">Annuler</button>
            <button type="submit" className="rounded-lg bg-[#78492A] px-4 py-2 text-xs font-medium text-white hover:bg-[#633A20]">Enregistrer l'article</button>
          </div>
        </form>
      </Modal>

      {/* CREATE / EDIT COMMERCIAL DOC MODAL */}
      <Modal
        open={docModalOpen}
        onClose={() => setDocModalOpen(false)}
        title={
          editingDoc
            ? `Modifier ${editingDoc.number}`
            : `Nouveau ${DOC_TYPE_LABELS[docForm.docType].toLowerCase()}`
        }
        size="xl"
      >
        <form onSubmit={saveCommercialDoc} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
            <label className="font-medium text-[#5E4D42]">
              Type
              <select
                disabled={!!editingDoc}
                value={docForm.docType}
                onChange={(e) => {
                  const nextType = e.target.value as DocType;
                  setDocForm((f) => ({
                    ...f,
                    docType: nextType,
                    number: generateDocNumber(nextType, docCounts[nextType]),
                    status: defaultStatusForType(nextType),
                  }));
                }}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm disabled:opacity-70"
              >
                <option value="devis">Devis</option>
                <option value="bc">Bon de commande (BC)</option>
                <option value="bl">Bon de livraison (BL)</option>
                <option value="facture">Facture</option>
                <option value="avoir">Avoir</option>
              </select>
            </label>
            <label className="font-medium text-[#5E4D42]">
              N° {DOC_TYPE_LABELS[docForm.docType]} *
              <input
                required
                value={docForm.number}
                onChange={(e) => setDocForm((f) => ({ ...f, number: e.target.value.slice(0, 40) }))}
                placeholder="Ex : FAC-2026-0001"
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 font-mono text-sm font-semibold text-[#24160F]"
              />
            </label>
            <div className="font-medium text-[#5E4D42] sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span>Client *</span>
                <button
                  type="button"
                  onClick={() => setQuickClientOpen((v) => !v)}
                  className="text-[11px] font-semibold text-[#78492A] hover:underline"
                >
                  {quickClientOpen ? 'Fermer' : '+ Nouveau client'}
                </button>
              </div>
              <select
                value={docForm.clientId}
                onChange={(e) => {
                  setDocError(null);
                  setDocForm((f) => ({ ...f, clientId: e.target.value }));
                }}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-sm"
              >
                <option value="">Sélectionner un client...</option>
                {allClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company ? `${c.company} (${c.name})` : c.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="font-medium text-[#5E4D42]">
              Date
              <input
                type="date"
                value={docForm.date}
                onChange={(e) => setDocForm((f) => ({ ...f, date: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Statut
              <select
                value={docForm.status}
                onChange={(e) => setDocForm((f) => ({ ...f, status: e.target.value as DocStatus }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              >
                <option value="brouillon">Brouillon</option>
                <option value="envoye">Envoyé</option>
                <option value="accepte">Accepté</option>
                <option value="livre">Livré</option>
                <option value="impayee">Impayée</option>
                <option value="partielle">Partielle</option>
                <option value="payee">Payée</option>
                <option value="annule">Annulé</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="font-medium text-[#5E4D42]">
              Échéance / Validité / Livraison
              <input
                type="date"
                value={docForm.dueDate}
                onChange={(e) => setDocForm((f) => ({ ...f, dueDate: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              />
            </label>
            <label className="font-medium text-[#5E4D42]">
              Mode de règlement prévu
              <select
                value={docForm.paymentMethod}
                onChange={(e) => setDocForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-sm"
              >
                <option value="virement">Virement bancaire</option>
                <option value="cheque">Chèque</option>
                <option value="especes">Espèces</option>
                <option value="carte">Carte bancaire</option>
              </select>
            </label>
          </div>

          {quickClientOpen && (
            <div className="flex flex-col gap-2 rounded-xl border border-[#D8B296]/70 bg-[#FAF4EE] p-3 sm:flex-row sm:items-end">
              <label className="flex-1 font-medium text-[#5E4D42]">
                Nom du nouveau client / société
                <input
                  value={quickClientName}
                  onChange={(e) => setQuickClientName(e.target.value)}
                  placeholder="Ex : M. Karim Benali ou Sté Atlas"
                  className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs text-[#24160F]"
                />
              </label>
              <label className="font-medium text-[#5E4D42] sm:w-40">
                Téléphone
                <input
                  value={quickClientPhone}
                  onChange={(e) => setQuickClientPhone(e.target.value)}
                  placeholder="06..."
                  className="mt-1 w-full rounded-lg border border-[#E5DBD1] bg-white px-3 py-2 text-xs font-mono text-[#24160F]"
                />
              </label>
              <button
                type="button"
                disabled={creatingQuickClient || !quickClientName.trim()}
                onClick={handleQuickCreateClient}
                className="whitespace-nowrap rounded-lg bg-[#78492A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#633A20] disabled:opacity-50"
              >
                {creatingQuickClient ? 'Création...' : 'Créer & choisir'}
              </button>
            </div>
          )}

          {docError && (
            <div className="rounded-lg border border-[#9E2F2B]/30 bg-[#9E2F2B]/5 px-3.5 py-2.5 text-xs font-medium text-[#9E2F2B]">
              {docError}
            </div>
          )}

          {/* Line picker */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={selectedProdToAdd}
              onChange={(e) => setSelectedProdToAdd(e.target.value)}
              className="flex-1 rounded-lg border border-[#E5DBD1] bg-[#F8F5F1] px-3 py-2 text-xs"
            >
              <option value="">
                {products.length === 0
                  ? 'Catalogue vide — utilisez « + Article libre »'
                  : 'Choisir un article du catalogue...'}
              </option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name} ({formatMAD(p.salePriceHT)} HT)
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!selectedProdToAdd}
                onClick={() => {
                  setDocError(null);
                  addLineItem();
                }}
                className="whitespace-nowrap rounded-lg bg-[#2D1A11] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#3D2518] disabled:opacity-40"
              >
                + Catalogue
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocError(null);
                  addCustomLine();
                }}
                className="whitespace-nowrap rounded-lg border border-[#78492A] bg-[#FAF4EE] px-3.5 py-2 text-xs font-semibold text-[#78492A] hover:bg-[#F2E7DC]"
              >
                + Article libre
              </button>
            </div>
          </div>

          {/* Editable Lines */}
          <div className="overflow-x-auto rounded-lg border border-[#E5DBD1]">
            <table className="w-full min-w-[680px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5DBD1] bg-[#FAF7F4] text-left text-[11px] text-[#5E4D42]">
                  <th className="px-2 py-2">Réf.</th>
                  <th className="px-2 py-2">Désignation</th>
                  <th className="px-2 py-2 text-right">Qté</th>
                  <th className="px-2 py-2 text-right">PU HT</th>
                  <th className="px-2 py-2 text-right">Rem.%</th>
                  <th className="px-2 py-2 text-right">TVA%</th>
                  <th className="px-2 py-2 text-right">Total HT</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {docForm.items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-[#8C7B70]">
                      Ajoutez un article du catalogue ou un article libre (sur mesure, pose, livraison...).
                    </td>
                  </tr>
                ) : (
                  docForm.items.map((it, idx) => (
                    <tr key={idx} className="border-b border-[#F2ECE5]">
                      <td className="px-2 py-2">
                        <input
                          value={it.sku}
                          onChange={(e) => updateLine(idx, { sku: e.target.value })}
                          className="w-20 rounded border border-[#E5DBD1] px-1.5 py-1 font-mono text-[11px]"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          value={it.name}
                          onChange={(e) => updateLine(idx, { name: e.target.value })}
                          className="w-full min-w-[160px] rounded border border-[#E5DBD1] px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={1}
                          value={it.quantity}
                          onChange={(e) => updateLine(idx, { quantity: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                          className="w-14 rounded border border-[#E5DBD1] px-1.5 py-1 text-right font-mono"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={it.unitPriceHT}
                          onChange={(e) => updateLine(idx, { unitPriceHT: Math.max(0, parseFloat(e.target.value) || 0) })}
                          className="w-24 rounded border border-[#E5DBD1] px-1.5 py-1 text-right font-mono"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={it.discountPct}
                          onChange={(e) => updateLine(idx, { discountPct: Math.min(50, Math.max(0, parseFloat(e.target.value) || 0)) })}
                          className="w-14 rounded border border-[#E5DBD1] px-1.5 py-1 text-right font-mono"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={it.tvaRate}
                          onChange={(e) => updateLine(idx, { tvaRate: Math.min(30, Math.max(0, parseFloat(e.target.value) || 0)) })}
                          className="w-14 rounded border border-[#E5DBD1] px-1.5 py-1 text-right font-mono"
                        />
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums">
                        {formatMAD(it.totalHT)}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setDocForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}
                          className="text-[#9E2F2B]"
                          aria-label="Retirer ligne"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <label className="flex-1 font-medium text-[#5E4D42]">
              Observations / conditions de livraison
              <textarea
                rows={2}
                value={docForm.notes}
                onChange={(e) => setDocForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Ex: Délai de fabrication 10 jours, livraison & montage inclus..."
                className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2 text-xs"
              />
            </label>
            <div className="rounded-lg bg-[#FAF7F4] px-4 py-3 text-right font-mono text-xs sm:min-w-[230px]">
              <p className="text-[#5E4D42]">Total HT : {formatMAD(docTotals.totalHT)}</p>
              <p className="text-[#5E4D42]">Total TVA : {formatMAD(docTotals.totalTVA)}</p>
              <p className="mt-1 text-base font-bold text-[#2D1A11]">
                TTC : {formatMAD(docTotals.totalTTC)}
              </p>
            </div>
          </div>

          {(!docForm.clientId || docForm.items.length === 0) && (
            <p className="text-[11px] text-[#B4620A]">
              Avant d’enregistrer :{' '}
              {!docForm.clientId && 'sélectionnez ou créez un client'}
              {!docForm.clientId && docForm.items.length === 0 && ' et '}
              {docForm.items.length === 0 && 'ajoutez au moins une ligne (+ Catalogue ou + Article libre)'}.
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDocModalOpen(false)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs font-medium text-[#5E4D42]">
              Annuler
            </button>
            <button
              type="submit"
              disabled={savingDoc}
              className="rounded-lg bg-[#78492A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#633A20] disabled:opacity-50"
            >
              {savingDoc
                ? 'Enregistrement...'
                : editingDoc
                  ? 'Mettre à jour'
                  : `Créer ${DOC_TYPE_LABELS[docForm.docType]}`}
            </button>
          </div>
        </form>
      </Modal>

      {/* PAYMENT MODAL */}
      <Modal
        open={!!payDoc}
        onClose={() => setPayDoc(null)}
        title={`Enregistrer un règlement — ${payDoc?.number || ''}`}
        size="sm"
      >
        <form onSubmit={recordPayment} className="space-y-4 text-xs">
          <label className="block font-medium text-[#5E4D42]">
            Montant encaissé (DH)
            <input type="number" required min={1} step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2.5 font-mono text-sm" />
          </label>
          <label className="block font-medium text-[#5E4D42]">
            Mode de règlement
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E5DBD1] px-3 py-2.5 text-sm">
              <option value="virement">Virement</option>
              <option value="cheque">Chèque</option>
              <option value="especes">Espèces</option>
              <option value="carte">Carte bancaire</option>
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayDoc(null)} className="rounded-lg border border-[#E5DBD1] px-4 py-2 text-xs">Annuler</button>
            <button type="submit" className="rounded-lg bg-[#1B6B4F] px-4 py-2 text-xs font-medium text-white hover:bg-[#15563F]">Valider le règlement</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
