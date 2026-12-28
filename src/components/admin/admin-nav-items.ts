import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Boxes,
  Users,
  Truck,
  Factory,
  Receipt,
  Wallet,
  ClipboardList,
  TrendingUp,
  CreditCard,
  PieChart,
  HandCoins,
  LineChart,
  Undo2,
  UserCog,
  Banknote,
  Landmark,
  Tag,
  Image,
  FileBarChart,
  Coins,
  Scale,
  FileSpreadsheet,
  RotateCcw,
  ScanLine,
  Barcode,
  CalendarClock,
  type LucideIcon,
  PackageX,
} from 'lucide-react';

export interface AdminNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string | number;
  badgeVariant?: 'default' | 'accent' | 'purple' | 'cyan' | 'warning';
}

export interface AdminNavGroup {
  label?: string;
  items: AdminNavItem[];
}

export const adminNavGroups: AdminNavGroup[] = [
  {
    items: [
      { label: 'Cheque Flow', href: '/admin/cheque-flow', icon: CalendarClock },
      { label: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
      { label: 'Balance Sheet', href: '/admin/balance-sheet', icon: FileSpreadsheet },
      { label: 'Sales Analysis', href: '/admin/sales-analysis', icon: LineChart },
    ],
  },
  {
    label: 'Products',
    items: [
      { label: 'Inventory', href: '/admin/inventory', icon: Boxes },
      { label: 'Products', href: '/admin/products', icon: Package },
      { label: 'Scan Serial', href: '/admin/scan', icon: ScanLine },
      { label: 'Serial Units', href: '/admin/units', icon: Barcode },
    ],
  },
  {
    label: 'Sales',
    items: [
      { label: 'Orders', href: '/admin/orders', icon: ShoppingCart },
      { label: 'Customer returns', href: '/admin/sales-returns', icon: Undo2 },
    ],
  },
  {
    label: 'Customers',
    items: [
      { label: 'Customer', href: '/admin/dealers', icon: Users },
      { label: 'Invoices', href: '/admin/invoices', icon: Receipt },
      { label: 'Payments', href: '/admin/payments', icon: Wallet },
      { label: 'Refunds', href: '/admin/refunds', icon: RotateCcw },
    ],
  },

  {
    label: 'Representative Portal',
    items: [
      { label: 'Representatives', href: '/admin/representatives', icon: UserCog },
      { label: 'Commission', href: '/admin/commission', icon: Banknote },
      { label: 'Collections', href: '/admin/collections', icon: Landmark },
      { label: 'Brands', href: '/admin/brands', icon: Tag },
      { label: 'Banners', href: '/admin/banners', icon: Image },
      { label: 'Reports', href: '/admin/reports', icon: FileBarChart },
    ],
  },

  {
    label: 'Purchasing',
    items: [
      { label: 'Suppliers', href: '/admin/suppliers', icon: Factory },
      { label: 'Purchases', href: '/admin/purchases', icon: Truck },
      { label: 'Return to supplier', href: '/admin/supplier-returns', icon: PackageX },
      { label: 'Supplier credit', href: '/admin/credits', icon: HandCoins },
      { label: 'Credit Balance', href: '/admin/credit-balance', icon: Scale },
    ],
  },

  {
    label: 'Investments',
    items: [
      { label: 'Investments', href: '/admin/investments', icon: TrendingUp },
      { label: 'Expenses', href: '/admin/expenses', icon: CreditCard },
      { label: 'Equity', href: '/admin/equity', icon: PieChart },
      { label: 'Liquid Cash', href: '/admin/liquid-cash', icon: Coins },
    ],
  },
  {
    label: 'System',
    items: [{ label: 'Activity Log', href: '/admin/activity-log', icon: ClipboardList }],
  },
];
