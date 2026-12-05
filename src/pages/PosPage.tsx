import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  CakeSlice,
  CheckCircle2,
  Coffee,
  Cookie,
  Minus,
  Plus,
  Search,
  Sandwich,
  ShoppingBag,
  Trash2,
  Utensils,
  X
} from 'lucide-react';
import type { CartItem, MenuItem, PaymentMethod } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Button, EmptyState, LoadingState, PageHeader, StatusPill } from '../components/ui';
import { db } from '../lib/database';
import { calculateTotals, createBill } from '../lib/billing';
import { formatDate, formatMoney } from '../lib/format';
import { printReceipt, type ReceiptPaper } from '../lib/receipt';

const paymentMethods: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Other'];

function CategoryIcon({ category, size = 18 }: { category: string; size?: number }) {
  const normalized = category.toLowerCase();
  if (normalized.includes('coffee')) return <Coffee size={size} />;
  if (normalized.includes('tea')) return <Coffee size={size} />;
  if (normalized.includes('snack')) return <Cookie size={size} />;
  if (normalized.includes('dessert')) return <CakeSlice size={size} />;
  if (normalized.includes('meal')) return <Sandwich size={size} />;
  return <Utensils size={size} />;
}

export function PosPage() {
  const menuItems = useLiveQuery(() => db.menuItems.orderBy('name').toArray(), []);
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []);
  const settings = useLiveQuery(() => db.settings.get('primary'), []);
  const { user } = useAuth();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All items');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountValue, setDiscountValue] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [savedBill, setSavedBill] = useState<Awaited<ReturnType<typeof createBill>> | null>(null);
  const [saving, setSaving] = useState(false);
  const [paper, setPaper] = useState<ReceiptPaper>('thermal');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const availableCategories = categories ?? [];
  const filteredItems = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return (menuItems ?? []).filter((item) => {
      const matchesCategory = selectedCategory === 'All items' || item.category === selectedCategory;
      const matchesSearch = !normalizedSearch || `${item.name} ${item.category}`.toLowerCase().includes(normalizedSearch);
      return matchesCategory && matchesSearch;
    });
  }, [menuItems, search, selectedCategory]);
  const totals = useMemo(() => calculateTotals(cart, Number(discountValue) || 0), [cart, discountValue]);
  const currency = settings?.currency ?? 'INR';
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  function addToCart(item: MenuItem) {
    const menuItemId = item.id;
    if (!item.available || menuItemId === undefined) return;
    if (savedBill) setPaymentMethod('Cash');
    setSavedBill(null);
    setCart((current) => {
      const existing = current.find((line) => line.menuItemId === menuItemId);
      if (existing) return current.map((line) => line.menuItemId === menuItemId ? { ...line, quantity: line.quantity + 1 } : line);
      return [...current, {
        menuItemId,
        name: item.name,
        category: item.category,
        unitPrice: item.price,
        taxRate: item.taxRate,
        quantity: 1
      }];
    });
  }

  function changeQuantity(menuItemId: number, delta: number) {
    setCart((current) => current.map((line) => line.menuItemId === menuItemId
      ? { ...line, quantity: Math.max(1, line.quantity + delta) }
      : line));
  }

  function removeFromCart(menuItemId: number) {
    setCart((current) => current.filter((line) => line.menuItemId !== menuItemId));
  }

  function startNewBill() {
    if (cart.length && !savedBill && !window.confirm('Discard this unsaved order and start a new bill?')) return;
    setCart([]);
    setDiscountValue('0');
    setPaymentMethod('Cash');
    setSavedBill(null);
  }

  async function saveBill() {
    if (!user || cart.length === 0) return;
    setSaving(true);
    try {
      const bill = await createBill(cart, Number(discountValue) || 0, paymentMethod, user);
      setSavedBill(bill);
      setCart([]);
      setDiscountValue('0');
      showToast(`${bill.billNumber} saved successfully.`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The bill could not be saved.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function printSavedBill() {
    if (!savedBill || !settings) {
      showToast('Cafe receipt settings are still loading.', 'error');
      return;
    }
    printReceipt(savedBill, settings, paper);
  }

  if (!menuItems || !categories) return <LoadingState label="Loading the menu…" />;

  return (
    <>
      <PageHeader
        title="Billing & checkout"
        description="Tap an item to build an order. Completed bills stay on this device."
        action={<span className="shortcut-hint"><kbd>Ctrl / ⌘</kbd> + K <span>to search</span></span>}
      />

      <div className="pos-layout">
        <section className="catalog-panel" aria-label="Menu catalog">
          <div className="catalog-tools">
            <label className="search-wrap pos-search">
              <Search size={18} aria-hidden="true" />
              <input
                ref={searchRef}
                aria-label="Search menu items"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search menu items…"
              />
              {search && <button type="button" className="clear-search" onClick={() => setSearch('')} aria-label="Clear search"><X size={15} /></button>}
            </label>
            <span className="catalog-count">{filteredItems.length} items</span>
          </div>

          <div className="category-tabs" role="group" aria-label="Filter menu by category">
            {['All items', ...availableCategories.map((category) => category.name)].map((category) => {
              const active = category === selectedCategory;
              const count = category === 'All items' ? menuItems.length : menuItems.filter((item) => item.category === category).length;
              const categoryData = availableCategories.find((item) => item.name === category);
              return (
                <button
                  type="button"
                  aria-pressed={active}
                  className={`category-tab ${active ? 'category-tab-active' : ''}`}
                  key={category}
                  onClick={() => setSelectedCategory(category)}
                  style={active && categoryData ? { '--tab-accent': categoryData.color } as CSSProperties : undefined}
                >
                  {category !== 'All items' && <CategoryIcon category={category} size={15} />}
                  <span>{category}</span><span className="category-tab-count">{count}</span>
                </button>
              );
            })}
          </div>

          {filteredItems.length === 0 ? (
            <EmptyState
              title={search ? 'No menu matches that search' : 'Nothing in this category yet'}
              description={search ? 'Try a shorter name or switch to another category.' : 'Add an item in Menu management to make it available here.'}
              icon={<Search size={21} />}
            />
          ) : (
            <div className="menu-grid">
              {filteredItems.map((item) => {
                const color = availableCategories.find((category) => category.name === item.category)?.color ?? '#a96b4f';
                return (
                  <button
                    type="button"
                    key={item.id}
                    className={`menu-card ${!item.available ? 'menu-card-unavailable' : ''}`}
                    onClick={() => addToCart(item)}
                    disabled={!item.available}
                    aria-label={`${item.available ? 'Add' : 'Unavailable'} ${item.name}, ${formatMoney(item.price, currency)}`}
                  >
                    <div className="menu-card-top">
                      <span className="menu-card-icon" style={{ backgroundColor: `${color}18`, color }}><CategoryIcon category={item.category} size={20} /></span>
                      {item.available ? <span className="add-item-icon"><Plus size={17} /></span> : <StatusPill tone="warning">Unavailable</StatusPill>}
                    </div>
                    <span className="menu-card-name">{item.name}</span>
                    <span className="menu-card-category">{item.category} <span>·</span> {item.taxRate}% tax</span>
                    <span className="menu-card-price">{formatMoney(item.price, currency)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <aside className="order-panel" aria-label="Current order">
          {savedBill ? (
            <div className="saved-bill-state">
              <div className="saved-bill-icon"><CheckCircle2 size={26} /></div>
              <StatusPill tone="success">Bill saved</StatusPill>
              <h3>All wrapped up.</h3>
              <p className="saved-bill-number">{savedBill.billNumber}</p>
              <div className="saved-bill-total">{formatMoney(savedBill.grandTotal, currency)}</div>
              <div className="saved-bill-meta"><span>{formatDate(savedBill.createdAt)}</span><span>{savedBill.paymentMethod}</span></div>
              <div className="receipt-paper-picker" role="group" aria-label="Receipt layout">
                <button type="button" className={paper === 'thermal' ? 'selected' : ''} onClick={() => setPaper('thermal')}>Thermal</button>
                <button type="button" className={paper === 'a4' ? 'selected' : ''} onClick={() => setPaper('a4')}>A4</button>
              </div>
              <Button className="full-width" size="lg" onClick={printSavedBill}><ShoppingBag size={17} /> Print receipt</Button>
              <Button className="full-width" variant="secondary" onClick={startNewBill}>Start new bill <ArrowRight size={16} /></Button>
            </div>
          ) : (
            <>
              <div className="order-heading">
                <div><p className="eyebrow">COUNTER ORDER</p><h3>Current bill</h3></div>
                <span className="order-count">{itemCount} {itemCount === 1 ? 'item' : 'items'}</span>
              </div>

              {cart.length === 0 ? (
                <div className="cart-empty">
                  <div className="cart-empty-icon"><ShoppingBag size={22} /></div>
                  <strong>Your order is empty</strong>
                  <p>Select a menu item to get started.</p>
                </div>
              ) : (
                <div className="cart-lines" aria-label="Order items">
                  {cart.map((line) => (
                    <div className="cart-line" key={line.menuItemId}>
                      <div className="cart-line-main">
                        <div className="cart-line-copy"><strong>{line.name}</strong><span>{formatMoney(line.unitPrice, currency)} each</span></div>
                        <strong className="cart-line-total">{formatMoney(line.unitPrice * line.quantity, currency)}</strong>
                      </div>
                      <div className="cart-line-controls">
                        <div className="quantity-stepper" aria-label={`Quantity for ${line.name}`}>
                          <button type="button" onClick={() => changeQuantity(line.menuItemId, -1)} aria-label={`Decrease ${line.name}`}><Minus size={14} /></button>
                          <span aria-live="polite">{line.quantity}</span>
                          <button type="button" onClick={() => changeQuantity(line.menuItemId, 1)} aria-label={`Increase ${line.name}`}><Plus size={14} /></button>
                        </div>
                        <button type="button" className="remove-line" onClick={() => removeFromCart(line.menuItemId)} aria-label={`Remove ${line.name}`}><Trash2 size={15} /> Remove</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="order-checkout">
                <label className="discount-field">
                  <span>Discount</span>
                  <div><span>{currency === 'INR' ? '₹' : currency}</span><input aria-label="Discount amount" type="number" min="0" max={totals.subtotal} step="1" value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} /></div>
                </label>
                <div className="bill-totals">
                  <div><span>Subtotal</span><span>{formatMoney(totals.subtotal, currency)}</span></div>
                  {totals.discount > 0 && <div className="discount-total"><span>Discount</span><span>−{formatMoney(totals.discount, currency)}</span></div>}
                  <div><span>Tax <small>by item rate</small></span><span>{formatMoney(totals.tax, currency)}</span></div>
                  <div className="grand-total-row"><strong>Total due</strong><strong>{formatMoney(totals.grandTotal, currency)}</strong></div>
                </div>

                <div className="payment-choice">
                  <span className="payment-label">Payment method</span>
                  <div className="payment-options" role="group" aria-label="Payment method">
                    {paymentMethods.map((method) => (
                      <button type="button" key={method} onClick={() => setPaymentMethod(method)} className={paymentMethod === method ? 'payment-option payment-option-selected' : 'payment-option'} aria-pressed={paymentMethod === method}>
                        {method}
                      </button>
                    ))}
                  </div>
                </div>

                <Button className="full-width save-bill-button" size="lg" onClick={saveBill} disabled={cart.length === 0 || saving}>
                  {saving ? <><span className="button-spinner" /> Saving bill…</> : <>Save bill <ArrowRight size={17} /></>}
                </Button>
                <button type="button" className="new-bill-link" onClick={startNewBill}><X size={14} /> Start new bill</button>
              </div>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
