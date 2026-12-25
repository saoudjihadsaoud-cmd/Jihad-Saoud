import type { Timestamp } from 'firebase/firestore';

export const DIRECTOR_EMAIL = 'jihadediting@gmail.com';
export const DIRECTOR_EMAILS = ['jihadediting@gmail.com', 'saoudjihadsaoud@gmail.com'];

export function isDirectorEmail(email?: string | null): boolean {
  if (!email) return false;
  return DIRECTOR_EMAILS.includes(email.toLowerCase());
}

export type UserRole =
  | 'directeur'
  | 'commercial'
  | 'comptable'
  | 'caisse'
  | 'achats'
  | 'stock'
  | 'rh'
  | 'secretariat'
  | 'en_attente';
export type PosteId =
  | 'caisse'
  | 'commercial'
  | 'achats'
  | 'stock'
  | 'comptabilite'
  | 'rh'
  | 'secretariat'
  | 'administration';

export type DocType = 'devis' | 'bc' | 'bl' | 'facture' | 'avoir';
export type DocStatus =
  | 'brouillon'
  | 'envoye'
  | 'accepte'
  | 'livre'
  | 'payee'
  | 'partielle'
  | 'impayee'
  | 'annule';

export type PaymentMethod = 'especes' | 'carte' | 'cheque' | 'virement';
export type JournalCode = 'VE' | 'AC' | 'BQ' | 'CA' | 'OD';

export interface CompanySettings {
  companyName: string;
  tagline?: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
  website?: string;
  ice?: string;
  ifNumber?: string;
  rc?: string;
  tp?: string;
  cnss?: string;
  rib?: string;
  defaultTva: number;
  invoiceFooter?: string;
  caissePinEnabled: boolean;
  caissePinCode?: string;
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  posteDefaut?: PosteId;
  telephone?: string;
  pinCode?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  dimensions?: string;
  material?: string;
  color?: string;
  purchasePriceHT: number;
  salePriceHT: number;
  tvaRate: number;
  stock: number;
  minStock: number;
  supplier?: string;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Client {
  id: string;
  type: 'particulier' | 'societe';
  name: string;
  company?: string;
  ice?: string;
  phone: string;
  email?: string;
  city: string;
  address?: string;
  creditLimit: number;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LineItem {
  productId?: string;
  sku: string;
  name: string;
  quantity: number;
  unitPriceHT: number;
  discountPct: number;
  tvaRate: number;
  totalHT: number;
}

export interface CommercialDoc {
  id: string;
  docType: DocType;
  number: string;
  status: DocStatus;
  clientId: string;
  clientName: string;
  clientIce?: string;
  clientPhone?: string;
  clientAddress?: string;
  date: string;
  dueDate?: string;
  items: LineItem[];
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  paidAmount: number;
  paymentMethod?: string;
  notes?: string;
  linkedDocId?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PosSale {
  id: string;
  receiptNumber: string;
  sessionId?: string;
  date: string;
  clientId?: string;
  clientName: string;
  items: LineItem[];
  subtotalHT: number;
  discountAmount: number;
  tvaAmount: number;
  totalTTC: number;
  paymentMethod: PaymentMethod;
  amountReceived: number;
  changeDue: number;
  status: 'validee' | 'annulee';
  cashierUid: string;
  cashierName: string;
  createdAt?: Timestamp;
}

export interface PosSession {
  id: string;
  openedBy: string;
  openedByName: string;
  openedAt?: Timestamp;
  closedAt?: Timestamp;
  openingFloat: number;
  expectedCash: number;
  countedCash?: number;
  difference?: number;
  totalSales: number;
  salesCount: number;
  status: 'ouverte' | 'cloturee';
  notes?: string;
}

export interface AccountingEntry {
  id: string;
  journal: JournalCode;
  pieceNumber: string;
  date: string;
  accountCode: string;
  accountLabel: string;
  label: string;
  debit: number;
  credit: number;
  reference?: string;
  tvaAmount?: number;
  status: 'brouillon' | 'valide';
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BankAccount {
  id: string;
  name: string;
  bankName: string;
  rib?: string;
  accountType: 'banque' | 'caisse';
  balance: number;
  currency: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BankTransaction {
  id: string;
  accountId: string;
  date: string;
  label: string;
  type: 'entree' | 'sortie';
  amount: number;
  method: 'virement' | 'cheque' | 'especes' | 'carte' | 'prelevement';
  reference?: string;
  reconciled: boolean;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface PayrollEmployee {
  id: string;
  fullName: string;
  cin?: string;
  cnssNumber?: string;
  jobTitle: string;
  department?: string;
  hireDate?: string;
  baseSalary: number;
  bonuses: number;
  cnssDeduction: number;
  amoDeduction: number;
  igrDeduction: number;
  netSalary: number;
  paymentStatus: 'payee' | 'en_attente';
  lastPaidMonth?: string;
  phone?: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  action: string;
  module: string;
  details: string;
  createdAt?: Timestamp;
}

export type ChequeDirection = 'recu' | 'emis';
export type ChequeStatus = 'en_portefeuille' | 'remis' | 'encaisse' | 'impaye' | 'annule';

export interface Cheque {
  id: string;
  direction: ChequeDirection;
  chequeNumber: string;
  bankName: string;
  partyName: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  status: ChequeStatus;
  reference?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const CHEQUE_STATUS_LABELS: Record<ChequeStatus, string> = {
  en_portefeuille: 'En portefeuille',
  remis: 'Remis en banque',
  encaisse: 'Encaissé / Payé',
  impaye: 'Impayé / Rejeté',
  annule: 'Annulé',
};

export const MOROCCAN_BANKS = [
  'Attijariwafa Bank',
  'Banque Populaire (BCP)',
  'Bank of Africa (BMCE)',
  'CIH Bank',
  'Société Générale Maroc',
  'Crédit du Maroc',
  'BMCI',
  'Crédit Agricole du Maroc',
  'Al Barid Bank',
  'CFG Bank',
];

export const FURNITURE_CATEGORIES = [
  'Salons & Canapés',
  'Chambres à coucher',
  'Salles à manger',
  'Bureaux & Rangement',
  'Tables basses & Consoles',
  'Décoration & Luminaires',
  'Literie & Matelas',
];

export const JOURNAL_LABELS: Record<JournalCode, string> = {
  VE: 'Ventes (VE)',
  AC: 'Achats (AC)',
  BQ: 'Banque (BQ)',
  CA: 'Caisse (CA)',
  OD: 'Opérations diverses (OD)',
};

export const PCGM_ACCOUNTS: { code: string; label: string }[] = [
  { code: '3421', label: 'Clients' },
  { code: '4411', label: 'Fournisseurs' },
  { code: '4455', label: 'État - TVA facturée' },
  { code: '3455', label: 'État - TVA récupérable' },
  { code: '5141', label: 'Banques (solde débiteur)' },
  { code: '5161', label: 'Caisses' },
  { code: '6111', label: 'Achats de marchandises' },
  { code: '6131', label: 'Locations et charges locatives' },
  { code: '6171', label: 'Rémunérations du personnel' },
  { code: '7111', label: 'Ventes de marchandises' },
  { code: '7118', label: 'Ventes comptoir Showroom' },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  directeur: 'Gérant — Saoud Abdelmajid',
  commercial: 'Commercial',
  achats: 'Achats & Approvisionnements',
  stock: 'Stock & Logistique',
  comptable: 'Comptabilité',
  rh: 'Ressources Humaines (RH)',
  secretariat: 'Secrétariat & Accueil',
  caisse: 'Caisse POS',
  en_attente: 'En attente de validation',
};

export const POSTE_DEFINITIONS: {
  id: PosteId;
  title: string;
  subtitle: string;
  allowedRoles: UserRole[];
  accentBg: string;
  accentText: string;
}[] = [
  {
    id: 'caisse',
    title: 'Caisse',
    subtitle: 'Point de vente tactile, tickets & clôture Z',
    allowedRoles: ['directeur', 'caisse'],
    accentBg: 'bg-[#1D6B52]',
    accentText: 'text-[#1D6B52]',
  },
  {
    id: 'commercial',
    title: 'Commercial',
    subtitle: 'Clients, devis, BC, factures & avoirs',
    allowedRoles: ['directeur', 'commercial'],
    accentBg: 'bg-[#9A5328]',
    accentText: 'text-[#9A5328]',
  },
  {
    id: 'achats',
    title: 'Achats',
    subtitle: 'Fournisseurs, soldes dus & réapprovisionnement',
    allowedRoles: ['directeur', 'achats'],
    accentBg: 'bg-[#8F5B2D]',
    accentText: 'text-[#8F5B2D]',
  },
  {
    id: 'stock',
    title: 'Stock & Logistique',
    subtitle: 'Inventaire, alertes stock & bons de livraison (BL)',
    allowedRoles: ['directeur', 'stock'],
    accentBg: 'bg-[#2C6B73]',
    accentText: 'text-[#2C6B73]',
  },
  {
    id: 'comptabilite',
    title: 'Comptabilité',
    subtitle: 'Chèques, TVA, écritures PCGM & banque',
    allowedRoles: ['directeur', 'comptable'],
    accentBg: 'bg-[#36457A]',
    accentText: 'text-[#36457A]',
  },
  {
    id: 'rh',
    title: 'Ressources Humaines',
    subtitle: 'Employés, congés, absences, paie & bulletins',
    allowedRoles: ['directeur', 'rh'],
    accentBg: 'bg-[#7A3F54]',
    accentText: 'text-[#7A3F54]',
  },
  {
    id: 'secretariat',
    title: 'Secrétariat',
    subtitle: 'Courrier, rendez-vous, tâches & annuaire',
    allowedRoles: ['directeur', 'secretariat'],
    accentBg: 'bg-[#5E4D42]',
    accentText: 'text-[#5E4D42]',
  },
  {
    id: 'administration',
    title: 'Administration',
    subtitle: 'ERP complet : Gérant Saoud Abdelmajid',
    allowedRoles: ['directeur'],
    accentBg: 'bg-[#78492A]',
    accentText: 'text-[#78492A]',
  },
];

export interface Supplier {
  id: string;
  name: string;
  contactName?: string;
  category: string;
  ice?: string;
  rc?: string;
  ifNumber?: string;
  phone: string;
  email?: string;
  city: string;
  address?: string;
  paymentTerms?: string;
  balanceDue: number;
  notes?: string;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const SUPPLIER_CATEGORIES = [
  'Bois & Panneaux',
  'Tissus & Cuirs',
  'Mousse & Literie',
  'Quincaillerie & Accessoires',
  'Marbre & Verre',
  'Peinture & Finition',
  'Mobilier fini (Import/Local)',
  'Transport & Logistique',
];

export const SUPPLIER_PAYMENT_TERMS = [
  'Comptant',
  '30 jours fin de mois',
  '60 jours fin de mois',
  '90 jours',
  'Chèque à échéance',
  '50% commande / 50% livraison',
];

export interface HRLeave {
  id: string;
  employeeId: string;
  employeeName: string;
  type: 'conge' | 'maladie' | 'absence' | 'autorisation';
  startDate: string;
  endDate: string;
  days: number;
  status: 'en_attente' | 'approuve' | 'refuse';
  reason?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OfficeTask {
  id: string;
  kind: 'tache' | 'rdv' | 'courrier';
  title: string;
  contactName?: string;
  dueDate: string;
  priority: 'basse' | 'normale' | 'haute';
  status: 'a_faire' | 'en_cours' | 'termine';
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RawMaterial {
  id: string;
  name: string;
  reference?: string;
  category: string;
  unit: string;
  quantity: number;
  minStock: number;
  unitPriceHT: number;
  supplier?: string;
  notes?: string;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RawMaterialMovement {
  id: string;
  materialId: string;
  materialName: string;
  unit: string;
  type: 'entree' | 'sortie';
  quantity: number;
  beforeQty: number;
  afterQty: number;
  reason?: string;
  actorUid: string;
  actorName: string;
  createdAt?: Timestamp;
}

export const RAW_MATERIAL_CATEGORIES = [
  'Colles & Chimie',
  'Bois & Panneaux',
  'Tissus & Cuirs',
  'Mousse & Literie',
  'Quincaillerie & Visserie',
  'Vernis & Peintures',
  'Emballage & Protection',
  'Autre',
];

export const RAW_MATERIAL_UNITS = [
  'Bidon',
  'Kg',
  'Litre',
  'Unité',
  'Boîte',
  'Rouleau',
  'Mètre',
  'Planche',
  'Carton',
  'Pot',
];

export type CaisseSubTab = 'pos' | 'historique' | 'session';
export type CommercialSubTab =
  | 'clients'
  | 'fournisseurs'
  | 'devis'
  | 'bc'
  | 'bl'
  | 'facture'
  | 'avoir'
  | 'catalogue';
export type AchatsSubTab = 'fournisseurs' | 'reappro' | 'cheques_emis';
export type StockSubTab = 'matieres' | 'inventaire' | 'alertes' | 'livraisons';
export type ComptaSubTab = 'cheques' | 'tva' | 'journal' | 'banque' | 'paie';
export type RHSubTab = 'employes' | 'conges';
export type SecretariatSubTab = 'taches' | 'rdv' | 'courrier' | 'annuaire';
export type AdminSubTab = 'dashboard' | 'rapports' | 'rbac' | 'parametres' | 'audit';
export type ModuleSubTab =
  | CaisseSubTab
  | CommercialSubTab
  | AchatsSubTab
  | StockSubTab
  | ComptaSubTab
  | RHSubTab
  | SecretariatSubTab
  | AdminSubTab;

export interface SubNavItem {
  id: string;
  label: string;
  description: string;
}

export const POSTE_SUBNAV: Record<PosteId, SubNavItem[]> = {
  caisse: [
    { id: 'pos', label: 'Point de vente', description: 'Encaissement tactile, remises et tickets' },
    { id: 'historique', label: 'Tickets de caisse', description: 'Historique et réimpression des ventes' },
    { id: 'session', label: 'Session & Clôture Z', description: 'Ouverture, suivi espèces et clôture' },
  ],
  commercial: [
    { id: 'clients', label: 'Gestion des clients', description: 'Fiches clients B2B/B2C, CA et créances' },
    { id: 'fournisseurs', label: 'Fournisseurs', description: 'Base fournisseurs, ICE et soldes dus' },
    { id: 'devis', label: 'Devis', description: 'Propositions commerciales et conversion' },
    { id: 'bc', label: 'Bons de commande (BC)', description: 'Commandes validées avant livraison' },
    { id: 'bl', label: 'Bons de livraison (BL)', description: 'Livraisons showroom et chantier' },
    { id: 'facture', label: 'Factures', description: 'Facturation, paiements et créances' },
    { id: 'avoir', label: 'Avoirs', description: 'Notes de crédit et retours clients' },
    { id: 'catalogue', label: 'Gestion de stock', description: 'Catalogue, marges, entrées/sorties et alertes' },
  ],
  achats: [
    { id: 'fournisseurs', label: 'Fournisseurs', description: 'Base fournisseurs, ICE et règlements' },
    { id: 'reappro', label: 'Réapprovisionnement', description: 'Articles en rupture ou seuil bas à commander' },
    { id: 'cheques_emis', label: 'Chèques fournisseurs', description: 'Suivi des chèques émis et échéances' },
  ],
  stock: [
    { id: 'matieres', label: 'Matières premières', description: 'Colle, bois, mousse, tissus, quincaillerie et sorties atelier' },
    { id: 'inventaire', label: 'Inventaire & Entrées/Sorties', description: 'Suivi des quantités de meubles finis et ajustements' },
    { id: 'alertes', label: 'Alertes stock bas', description: 'Références sous le seuil minimal' },
    { id: 'livraisons', label: 'Bons de livraison (BL)', description: 'Préparation et validation des livraisons' },
  ],
  comptabilite: [
    { id: 'cheques', label: 'Situation des chèques', description: 'Chèques reçus, émis et échéances' },
    { id: 'tva', label: 'TVA mensuelle', description: 'Calcul mensuel, trimestriel et annuel' },
    { id: 'journal', label: 'Écritures PCGM', description: 'Journaux VE, AC, BQ, CA et OD' },
    { id: 'banque', label: 'Banque & Trésorerie', description: 'Comptes bancaires et mouvements' },
    { id: 'paie', label: 'Employés & Paie', description: 'Fiches RH, CNSS, AMO, IR et bulletins' },
  ],
  rh: [
    { id: 'employes', label: 'Employés & Paie', description: 'Dossiers salariés, CNSS/AMO/IR et bulletins' },
    { id: 'conges', label: 'Congés & Absences', description: 'Suivi des demandes, arrêts et autorisations' },
  ],
  secretariat: [
    { id: 'taches', label: 'Tâches & Suivis', description: 'Actions administratives et rappels' },
    { id: 'rdv', label: 'Rendez-vous', description: 'Accueil, visites showroom et planning' },
    { id: 'courrier', label: 'Courrier (Entrant/Sortant)', description: 'Registre du courrier administratif' },
    { id: 'annuaire', label: 'Annuaire contacts', description: 'Coordonnées clients et fournisseurs' },
  ],
  administration: [
    { id: 'dashboard', label: 'Vue Direction', description: 'Indicateurs clés et pilotage global' },
    { id: 'rapports', label: 'Rapports & Statistiques', description: 'Analyses CA, stock, clients et exports' },
    { id: 'rbac', label: 'Accès & Rôles', description: 'Validation et permissions utilisateurs' },
    { id: 'parametres', label: 'Paramètres société', description: 'Identité, ICE, TVA et code caisse' },
    { id: 'audit', label: 'Journal d’audit', description: 'Historique des actions sensibles' },
  ],
};

export function canAccessPoste(role: UserRole | undefined, poste: PosteId): boolean {
  if (!role) return false;
  if (role === 'directeur') return true;
  const def = POSTE_DEFINITIONS.find((p) => p.id === poste);
  return def ? def.allowedRoles.includes(role) : false;
}
