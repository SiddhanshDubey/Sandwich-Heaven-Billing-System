import Dexie, { type Table } from 'dexie';
import type { AppMeta, Bill, BillAdjustment, Category, MenuItem, Settings, User } from '../types';
import { createCredential } from './credentials';

class CafeDatabase extends Dexie {
  users!: Table<User, string>;
  categories!: Table<Category, number>;
  menuItems!: Table<MenuItem, number>;
  bills!: Table<Bill, number>;
  adjustments!: Table<BillAdjustment, number>;
  settings!: Table<Settings, string>;
  meta!: Table<AppMeta, string>;

  constructor() {
    super('common-ground-cafe-pos');
    this.version(1).stores({
      users: 'id, &username, role, active',
      categories: '++id, &name, sortOrder',
      menuItems: '++id, name, category, available, [category+available]',
      bills: '++id, &billNumber, createdAt, cashierId, paymentMethod',
      adjustments: '++id, billId, billNumber, createdAt, type',
      settings: 'id',
      meta: 'id'
    });
  }
}

export const db = new CafeDatabase();

let initialization: Promise<void> | undefined;

async function seedDatabase(): Promise<void> {
  if (await db.meta.get('seeded')) return;

  const [adminCredential, cashierCredential] = await Promise.all([
    createCredential('admin123'),
    createCredential('cashier123')
  ]);
  const now = new Date().toISOString();

  const categories: Omit<Category, 'id'>[] = [
    { name: 'Coffee', color: '#a96b4f', sortOrder: 0, createdAt: now },
    { name: 'Tea', color: '#71866d', sortOrder: 1, createdAt: now },
    { name: 'Snacks', color: '#d1a253', sortOrder: 2, createdAt: now },
    { name: 'Meals', color: '#82749b', sortOrder: 3, createdAt: now },
    { name: 'Desserts', color: '#ca7980', sortOrder: 4, createdAt: now }
  ];

  const menuItems: Omit<MenuItem, 'id'>[] = [
    { name: 'Espresso', category: 'Coffee', price: 120, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Flat White', category: 'Coffee', price: 190, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Cappuccino', category: 'Coffee', price: 180, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Caramel Latte', category: 'Coffee', price: 220, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Masala Chai', category: 'Tea', price: 90, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Iced Matcha', category: 'Tea', price: 210, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Butter Croissant', category: 'Snacks', price: 160, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Paneer Puff', category: 'Snacks', price: 110, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Avocado Toast', category: 'Meals', price: 260, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Pesto Chicken Sandwich', category: 'Meals', price: 320, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Blueberry Cheesecake', category: 'Desserts', price: 240, taxRate: 5, available: true, createdAt: now, updatedAt: now },
    { name: 'Warm Brownie', category: 'Desserts', price: 170, taxRate: 5, available: true, createdAt: now, updatedAt: now }
  ];

  await db.transaction('rw', db.users, db.categories, db.menuItems, db.settings, db.meta, async () => {
    if (await db.meta.get('seeded')) return;
    await db.users.bulkAdd([
      {
        id: 'user-admin', username: 'admin', name: 'Cafe Admin', role: 'admin',
        ...adminCredential, active: true, createdAt: now
      },
      {
        id: 'user-cashier', username: 'cashier', name: 'Jamie Rivera', role: 'cashier',
        ...cashierCredential, active: true, createdAt: now
      }
    ]);
    await db.categories.bulkAdd(categories);
    await db.menuItems.bulkAdd(menuItems);
    await db.settings.put({
      id: 'primary',
      cafeName: 'Common Ground Cafe',
      address: '18 Orchard Road, Bengaluru',
      phone: '+91 80 4567 8900',
      taxNumber: '',
      receiptFooter: 'Thanks for making our day. See you again soon!',
      currency: 'INR',
      defaultTaxRate: 5
    });
    await db.meta.put({ id: 'seeded', value: true });
  });
}

export function initializeDatabase(): Promise<void> {
  initialization ??= seedDatabase();
  return initialization;
}
