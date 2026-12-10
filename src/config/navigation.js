import {
  LayoutDashboard,
  Search,
  PlusCircle,
  ClipboardCheck,
  QrCode,
  ShieldCheck,
  FileCheck2,
  Scale,
  Users,
} from 'lucide-react';

export const PUBLIC_NAV_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Browse Items', to: '/items' },
  { label: 'Verify QR', to: '/verify' },
  { label: 'Report Item', to: '/report' },
];

export const CAMPUS_NAV_ITEMS = [
  {
    label: 'Dashboard',
    shortLabel: 'Home',
    to: '/dashboard',
    icon: LayoutDashboard,
  },
  {
    label: 'Browse Items',
    shortLabel: 'Browse',
    to: '/items',
    icon: Search,
  },
  {
    label: 'Report Item',
    shortLabel: 'Report',
    to: '/report',
    icon: PlusCircle,
  },
  {
    label: 'My Claims',
    shortLabel: 'Claims',
    to: '/claims',
    icon: ClipboardCheck,
  },
  {
    label: 'Verify QR',
    shortLabel: 'Verify',
    to: '/verify',
    icon: QrCode,
  },
];

export const ADMIN_NAV_ITEMS = [
  {
    label: 'Admin Overview',
    shortLabel: 'Overview',
    to: '/admin',
    icon: ShieldCheck,
    end: true,
  },
  {
    label: 'Review Reports',
    shortLabel: 'Reports',
    to: '/admin/items',
    icon: FileCheck2,
  },
  {
    label: 'Ownership Claims',
    shortLabel: 'Claims',
    to: '/admin/claims',
    icon: Scale,
  },
  {
    label: 'Manage Users',
    shortLabel: 'Users',
    to: '/admin/users',
    icon: Users,
  },
];

export const MOBILE_TABS_CAMPUS = [
  CAMPUS_NAV_ITEMS[0],
  CAMPUS_NAV_ITEMS[1],
  CAMPUS_NAV_ITEMS[2],
  CAMPUS_NAV_ITEMS[3],
];

export const MOBILE_TABS_ADMIN = [
  ADMIN_NAV_ITEMS[0],
  ADMIN_NAV_ITEMS[1],
  ADMIN_NAV_ITEMS[2],
  ADMIN_NAV_ITEMS[3],
];

export const ROLE_OPTIONS = [
  {
    id: 'student',
    label: 'Student',
    subtitle: 'Campus Member',
    defaultRoute: '/dashboard',
  },
  {
    id: 'faculty',
    label: 'Faculty',
    subtitle: 'Department Staff',
    defaultRoute: '/dashboard',
  },
  {
    id: 'admin',
    label: 'Admin',
    subtitle: 'Campus Registrar',
    defaultRoute: '/admin',
  },
];

export const ROUTE_META = {
  '/dashboard': {
    breadcrumbs: ['Campus', 'Dashboard'],
    title: 'Dashboard',
    action: { label: 'Report Item', shortLabel: 'Report', to: '/report' },
  },
  '/items': {
    breadcrumbs: ['Campus', 'Browse Items'],
    title: 'Browse Campus Items',
    action: { label: 'Report Item', shortLabel: 'Report', to: '/report' },
  },
  '/report': {
    breadcrumbs: ['Campus', 'Report Item'],
    title: 'Report Lost or Found Item',
    action: { label: 'Browse Items', shortLabel: 'Browse', to: '/items' },
  },
  '/claims': {
    breadcrumbs: ['Campus', 'My Claims'],
    title: 'My Ownership Claims',
    action: { label: 'Browse Items', shortLabel: 'Browse', to: '/items' },
  },
  '/admin': {
    breadcrumbs: ['Administration', 'Overview'],
    title: 'Admin Overview',
    action: { label: 'Review Reports', shortLabel: 'Reports', to: '/admin/items' },
  },
  '/admin/items': {
    breadcrumbs: ['Administration', 'Review Reports'],
    title: 'Review & Register Reports',
    action: { label: 'Ownership Claims', shortLabel: 'Claims', to: '/admin/claims' },
  },
  '/admin/claims': {
    breadcrumbs: ['Administration', 'Ownership Claims'],
    title: 'Ownership Claims Review',
    action: { label: 'Review Reports', shortLabel: 'Reports', to: '/admin/items' },
  },
  '/admin/users': {
    breadcrumbs: ['Administration', 'Manage Users'],
    title: 'Campus User Directory',
    action: { label: 'Admin Overview', shortLabel: 'Overview', to: '/admin' },
  },
};

export const LIFECYCLE_STAGES = [
  {
    backendStatus: 'PENDING_REVIEW',
    chainStatus: 'Off-chain only',
    actor: 'Student or Faculty',
    summary: 'Submitted via standard web form; awaits campus office review.',
  },
  {
    backendStatus: 'ACTIVE',
    chainStatus: 'Registered',
    actor: 'Authorized Admin',
    summary: 'Sanitized, hashed (SHA-256), and registered on-chain via MetaMask.',
  },
  {
    backendStatus: 'CLAIM_UNDER_REVIEW',
    chainStatus: 'Registered (unchanged)',
    actor: 'Student or Faculty',
    summary: 'Private ownership claim stored off-chain in SQLite for admin review.',
  },
  {
    backendStatus: 'CLAIM_APPROVED',
    chainStatus: 'ClaimApproved',
    actor: 'Authorized Admin',
    summary: 'Winning claim verified and salted decision hash anchored on-chain.',
  },
  {
    backendStatus: 'HANDED_OVER',
    chainStatus: 'HandedOver',
    actor: 'Authorized Admin',
    summary: 'Physical return confirmed at desk and permanently locked on-chain.',
  },
  {
    backendStatus: 'CLOSED',
    chainStatus: 'Closed',
    actor: 'Authorized Admin',
    summary: 'Expired or withdrawn registered item finalized by campus admin.',
  },
];
