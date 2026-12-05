import { useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Edit3, Plus, Search, ToggleLeft, ToggleRight, UtensilsCrossed } from 'lucide-react';
import { Button, EmptyState, FormField, LoadingState, Modal, PageHeader, StatusPill } from '../components/ui';
import { useToast } from '../components/ToastProvider';
import { db } from '../lib/database';
import { formatMoney } from '../lib/format';
import type { MenuItem } from '../types';

interface ItemFormState {
  name: string;
  category: string;
  price: string;
  taxRate: string;
  available: boolean;
}

const blankForm: ItemFormState = { name: '', category: '', price: '', taxRate: '5', available: true };

export function MenuPage() {
  const menuItems = useLiveQuery(() => db.menuItems.orderBy('name').toArray(), []);
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []);
  const settings = useLiveQuery(() => db.settings.get('primary'), []);
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All categories');
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ItemFormState>(blankForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => (menuItems ?? []).filter((item) => {
    const matchesFilter = filter === 'All categories' || item.category === filter;
    const matchesSearch = !query.trim() || `${item.name} ${item.category}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesFilter && matchesSearch;
  }), [menuItems, filter, query]);
  const currency = settings?.currency ?? 'INR';

  function openAdd() {
    setEditing(null);
    setErrors({});
    setForm({ ...blankForm, category: categories?.[0]?.name ?? '', taxRate: String(settings?.defaultTaxRate ?? 5) });
    setModalOpen(true);
  }

  function openEdit(item: MenuItem) {
    setEditing(item);
    setErrors({});
    setForm({ name: item.name, category: item.category, price: String(item.price), taxRate: String(item.taxRate), available: item.available });
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  function validate(): boolean {
    const next: Record<string, string> = {};
    const normalizedName = form.name.trim().toLowerCase();
    const price = Number(form.price);
    const taxRate = Number(form.taxRate);
    if (form.name.trim().length < 2) next.name = 'Use at least 2 characters.';
    if ((menuItems ?? []).some((item) => item.name.trim().toLowerCase() === normalizedName && item.id !== editing?.id)) next.name = 'An item with this name already exists.';
    if (!form.category || !(categories ?? []).some((category) => category.name === form.category)) next.category = 'Choose a valid category.';
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) next.price = 'Enter a price greater than zero.';
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) next.taxRate = 'Tax must be between 0% and 100%.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const record = {
        name: form.name.trim(),
        category: form.category,
        price: Number(form.price),
        taxRate: Number(form.taxRate),
        available: form.available,
        createdAt: editing?.createdAt ?? now,
        updatedAt: now
      };
      if (editing?.id) await db.menuItems.update(editing.id, record);
      else await db.menuItems.add(record);
      showToast(editing ? 'Menu item updated.' : 'Menu item added to the menu.');
      closeModal();
    } catch {
      showToast('Could not save the menu item. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function toggleAvailability(item: MenuItem) {
    if (!item.id) return;
    if (item.available && !window.confirm(`Mark “${item.name}” as unavailable? It will stay in past bills and can be reactivated later.`)) return;
    await db.menuItems.update(item.id, { available: !item.available, updatedAt: new Date().toISOString() });
    showToast(item.available ? `${item.name} is now unavailable.` : `${item.name} is available again.`);
  }

  if (!menuItems || !categories) return <LoadingState label="Loading menu management…" />;

  return (
    <>
      <PageHeader title="Menu items" description="Keep your menu fresh. Unavailable items stay in the catalog and in past bills." action={<Button onClick={openAdd}><Plus size={17} /> Add menu item</Button>} />

      <section className="surface-panel menu-management-panel">
        <div className="table-toolbar">
          <label className="search-wrap management-search">
            <Search size={17} aria-hidden="true" />
            <input aria-label="Search menu items" placeholder="Search menu…" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label className="select-wrap"><span className="sr-only">Filter by category</span>
            <select className="select-input" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option>All categories</option>
              {categories.map((category) => <option key={category.id}>{category.name}</option>)}
            </select>
          </label>
          <span className="table-results">{filtered.length} of {menuItems.length} items</span>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title={menuItems.length ? 'No items found' : 'Your menu is ready for its first item'}
            description={menuItems.length ? 'Try a different search or category filter.' : 'Add your first menu item and it will appear on the billing screen.'}
            icon={<UtensilsCrossed size={22} />}
            action={!menuItems.length ? <Button onClick={openAdd}><Plus size={16} /> Add your first item</Button> : undefined}
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table menu-table">
              <thead><tr><th>Item</th><th>Category</th><th>Price</th><th>Tax</th><th>Availability</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {filtered.map((item) => {
                  const category = categories.find((entry) => entry.name === item.category);
                  return (
                    <tr key={item.id}>
                      <td><div className="table-item-name"><span className="table-item-dot" style={{ background: category?.color ?? '#a96b4f' }} /><strong>{item.name}</strong></div></td>
                      <td><span className="category-cell">{item.category}</span></td>
                      <td><strong>{formatMoney(item.price, currency)}</strong></td>
                      <td>{item.taxRate}%</td>
                      <td><StatusPill tone={item.available ? 'success' : 'warning'}>{item.available ? 'Available' : 'Unavailable'}</StatusPill></td>
                      <td><div className="table-actions">
                        <button type="button" className="icon-button table-action" onClick={() => openEdit(item)} aria-label={`Edit ${item.name}`} title="Edit item"><Edit3 size={16} /></button>
                        <button type="button" className="icon-button table-action" onClick={() => toggleAvailability(item)} aria-label={item.available ? `Mark ${item.name} unavailable` : `Make ${item.name} available`} title={item.available ? 'Mark unavailable' : 'Make available'}>{item.available ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}</button>
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={modalOpen} onClose={closeModal} title={editing ? 'Edit menu item' : 'Add menu item'} description="Prices are copied into each bill when it is saved.">
        <form className="modal-form" onSubmit={saveItem} noValidate>
          <FormField label="Item name" error={errors.name}><input className="text-input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Honey oat latte" autoComplete="off" required /></FormField>
          <div className="form-grid-two">
            <FormField label="Category" error={errors.category}>
              <select className="text-input" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} required>
                <option value="">Choose category</option>
                {categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
              </select>
            </FormField>
            <FormField label={`Price (${currency})`} error={errors.price}><input className="text-input" type="number" min="0.01" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} placeholder="0.00" required /></FormField>
          </div>
          <FormField label="Tax rate (%)" error={errors.taxRate} hint={`Default tax rate: ${settings?.defaultTaxRate ?? 5}%`}><input className="text-input" type="number" min="0" max="100" step="0.1" value={form.taxRate} onChange={(event) => setForm({ ...form, taxRate: event.target.value })} required /></FormField>
          <label className="availability-toggle"><input type="checkbox" checked={form.available} onChange={(event) => setForm({ ...form, available: event.target.checked })} /><span><strong>Available for sale</strong><small>Turn off to hide this item from new orders.</small></span></label>
          <div className="modal-actions"><Button variant="secondary" onClick={closeModal}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add item'}</Button></div>
        </form>
      </Modal>
    </>
  );
}
