import { useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Edit3, FolderPlus, Tags, Trash2 } from 'lucide-react';
import type { Category } from '../types';
import { Button, EmptyState, FormField, LoadingState, Modal, PageHeader } from '../components/ui';
import { useToast } from '../components/ToastProvider';
import { db } from '../lib/database';

const colors = ['#a96b4f', '#71866d', '#d1a253', '#82749b', '#ca7980', '#5b8d9b', '#927b55', '#6b7f87'];

export function CategoriesPage() {
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []);
  const menuItems = useLiveQuery(() => db.menuItems.toArray(), []);
  const { showToast } = useToast();
  const [editing, setEditing] = useState<Category | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState(colors[0]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const counts = useMemo(() => {
    const countMap = new Map<string, { total: number; available: number }>();
    (menuItems ?? []).forEach((item) => {
      const existing = countMap.get(item.category) ?? { total: 0, available: 0 };
      existing.total += 1;
      if (item.available) existing.available += 1;
      countMap.set(item.category, existing);
    });
    return countMap;
  }, [menuItems]);

  function openAdd() {
    setEditing(null);
    setName('');
    setColor(colors[categories?.length ? categories.length % colors.length : 0]);
    setError('');
    setModalOpen(true);
  }

  function openEdit(category: Category) {
    setEditing(category);
    setName(category.name);
    setColor(category.color);
    setError('');
    setModalOpen(true);
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError('Use at least 2 characters.');
      return;
    }
    if ((categories ?? []).some((category) => category.name.toLowerCase() === trimmedName.toLowerCase() && category.id !== editing?.id)) {
      setError('A category with this name already exists.');
      return;
    }

    setSaving(true);
    try {
      if (editing?.id) {
        const oldName = editing.name;
        const updatedAt = new Date().toISOString();
        await db.transaction('rw', db.categories, db.menuItems, async () => {
          await db.categories.update(editing.id!, { name: trimmedName, color });
          if (oldName !== trimmedName) {
            await db.menuItems.where('category').equals(oldName).modify({ category: trimmedName, updatedAt });
          }
        });
        showToast(oldName === trimmedName ? 'Category updated.' : `Renamed category and moved its menu items.`);
      } else {
        await db.categories.add({ name: trimmedName, color, sortOrder: categories?.length ?? 0, createdAt: new Date().toISOString() });
        showToast('Category created.');
      }
      setModalOpen(false);
    } catch {
      showToast('Could not save this category.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function deleteCategory(category: Category) {
    if (!category.id) return;
    const linkedItems = (menuItems ?? []).filter((item) => item.category === category.name);
    if (linkedItems.length) {
      showToast(`Move ${linkedItems.length} menu item${linkedItems.length === 1 ? '' : 's'} to another category before removing this one.`, 'error');
      return;
    }
    if (!window.confirm(`Remove the “${category.name}” category? This cannot be undone.`)) return;
    await db.categories.delete(category.id);
    showToast('Category removed.');
  }

  if (!categories || !menuItems) return <LoadingState label="Loading categories…" />;

  return (
    <>
      <PageHeader title="Categories" description="Organize the counter menu into clear, easy-to-scan sections." action={<Button onClick={openAdd}><FolderPlus size={17} /> Add category</Button>} />
      {categories.length === 0 ? (
        <section className="surface-panel"><EmptyState title="No categories yet" description="Create a category before adding menu items." icon={<Tags size={22} />} action={<Button onClick={openAdd}><FolderPlus size={16} /> Create category</Button>} /></section>
      ) : (
        <div className="category-management-grid">
          {categories.map((category) => {
            const count = counts.get(category.name) ?? { total: 0, available: 0 };
            return (
              <article className="category-management-card" key={category.id}>
                <div className="category-card-top">
                  <div className="category-swatch" style={{ backgroundColor: `${category.color}20`, color: category.color }}><Tags size={21} /></div>
                  <div className="category-actions">
                    <button type="button" className="icon-button table-action" onClick={() => openEdit(category)} aria-label={`Edit ${category.name} category`}><Edit3 size={16} /></button>
                    <button type="button" className="icon-button table-action danger-action" onClick={() => deleteCategory(category)} aria-label={`Remove ${category.name} category`}><Trash2 size={16} /></button>
                  </div>
                </div>
                <h3>{category.name}</h3>
                <div className="category-card-meta"><span><strong>{count.total}</strong> menu items</span><span className="category-available-dot" />{count.available} available</div>
                <div className="category-color-line" style={{ backgroundColor: category.color }} />
              </article>
            );
          })}
          <button type="button" className="category-add-card" onClick={openAdd}><span><FolderPlus size={19} /></span><strong>Add a category</strong><small>Make room for another favorite</small></button>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit category' : 'New category'} description="Categories appear as tabs on the billing screen.">
        <form className="modal-form" onSubmit={saveCategory}>
          <FormField label="Category name" error={error}><input className="text-input" value={name} onChange={(event) => { setName(event.target.value); setError(''); }} placeholder="e.g. Bakery" autoComplete="off" required /></FormField>
          <div className="form-field">
            <span className="field-label">Accent color</span>
            <div className="color-picker" role="radiogroup" aria-label="Category accent color">
              {colors.map((option) => <button key={option} type="button" className={`color-choice ${color === option ? 'color-choice-selected' : ''}`} style={{ '--choice-color': option } as CSSProperties} onClick={() => setColor(option)} aria-label={`Choose ${option} accent`} aria-pressed={color === option} />)}
            </div>
            <span className="field-hint">Used for category markers on the menu.</span>
          </div>
          <div className="modal-actions"><Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create category'}</Button></div>
        </form>
      </Modal>
    </>
  );
}
