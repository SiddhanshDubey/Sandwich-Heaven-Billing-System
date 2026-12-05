import { useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Eye, Printer, ReceiptText, RotateCcw, Search } from 'lucide-react';
import type { Bill, BillAdjustment, AdjustmentType } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Button, EmptyState, FormField, LoadingState, Modal, PageHeader, StatusPill } from '../components/ui';
import { db } from '../lib/database';
import { recordAdjustment } from '../lib/billing';
import { formatDate, formatMoney, localDateKey, roundMoney, sumAdjustments } from '../lib/format';
import { downloadFile } from '../lib/backup';
import { toCsv } from '../lib/csv';
import { printReceipt } from '../lib/receipt';

function billStatus(bill: Bill, adjustments: BillAdjustment[]): { label: string; tone: 'success' | 'warning' | 'danger' } {
  const adjusted = sumAdjustments(adjustments);
  if (adjustments.some((item) => item.type === 'cancellation')) return { label: 'Cancelled', tone: 'danger' };
  if (adjusted >= bill.grandTotal - 0.01 && adjusted > 0) return { label: 'Refunded', tone: 'danger' };
  if (adjusted > 0) return { label: 'Partially refunded', tone: 'warning' };
  return { label: 'Paid', tone: 'success' };
}

export function BillsPage() {
  const bills = useLiveQuery(() => db.bills.orderBy('createdAt').reverse().toArray(), []);
  const adjustments = useLiveQuery(() => db.adjustments.toArray(), []);
  const settings = useLiveQuery(() => db.settings.get('primary'), []);
  const { user } = useAuth();
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [range, setRange] = useState<'all' | 'today' | '7days'>('all');
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [adjustmentBill, setAdjustmentBill] = useState<Bill | null>(null);

  const adjustmentMap = useMemo(() => {
    const map = new Map<number, BillAdjustment[]>();
    (adjustments ?? []).forEach((adjustment) => {
      const list = map.get(adjustment.billId) ?? [];
      list.push(adjustment);
      map.set(adjustment.billId, list);
    });
    return map;
  }, [adjustments]);

  const filtered = useMemo(() => {
    const today = localDateKey();
    const sevenDaysAgo = localDateKey(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
    const normalizedQuery = query.trim().toLowerCase();
    return (bills ?? []).filter((bill) => {
      const billDate = localDateKey(bill.createdAt);
      const matchesRange = range === 'all' || (range === 'today' && billDate === today) || (range === '7days' && billDate >= sevenDaysAgo && billDate <= today);
      const matchesQuery = !normalizedQuery || [bill.billNumber, bill.cashier, bill.paymentMethod, ...bill.items.map((item) => item.name)].join(' ').toLowerCase().includes(normalizedQuery);
      return matchesRange && matchesQuery;
    });
  }, [bills, query, range]);
  const currency = settings?.currency ?? 'INR';

  function exportBills() {
    const csv = toCsv(
      ['Date', 'Bill number', 'Cashier', 'Items', 'Subtotal', 'Tax', 'Discount', 'Grand total', 'Payment method', 'Status'],
      filtered.map((bill) => {
        const billAdjustments = adjustmentMap.get(bill.id ?? -1) ?? [];
        const status = billStatus(bill, billAdjustments).label;
        return [
          bill.createdAt,
          bill.billNumber,
          bill.cashier,
          bill.items.map((item) => `${item.name} × ${item.quantity}`).join('; '),
          bill.subtotal,
          bill.tax,
          bill.discount,
          bill.grandTotal,
          bill.paymentMethod,
          status
        ];
      })
    );
    downloadFile('cafe-bill-history.csv', csv, 'text/csv;charset=utf-8');
    showToast('Bill history CSV exported.');
  }

  function printBill(bill: Bill) {
    if (!settings) {
      showToast('Cafe receipt settings are still loading.', 'error');
      return;
    }
    printReceipt(bill, settings, 'thermal');
  }

  if (!bills || !adjustments) return <LoadingState label="Loading bill history…" />;

  return (
    <>
      <PageHeader title="Bill history" description="Every saved bill stays exactly as it was issued. Record any refund or cancellation as a separate adjustment." action={<Button variant="secondary" onClick={exportBills}><Download size={16} /> Export CSV</Button>} />

      <section className="surface-panel history-panel">
        <div className="table-toolbar">
          <label className="search-wrap management-search">
            <Search size={17} aria-hidden="true" />
            <input aria-label="Search bills" placeholder="Search bill, item or cashier…" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label className="select-wrap"><span className="sr-only">Filter bill date</span>
            <select className="select-input" value={range} onChange={(event) => setRange(event.target.value as 'all' | 'today' | '7days')}>
              <option value="all">All dates</option><option value="today">Today</option><option value="7days">Last 7 days</option>
            </select>
          </label>
          <span className="table-results">{filtered.length} {filtered.length === 1 ? 'bill' : 'bills'}</span>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title={bills.length ? 'No bills in this view' : 'Your first bill is just around the corner'}
            description={bills.length ? 'Try another date range or clear your search.' : 'Completed bills appear here automatically and stay available offline.'}
            icon={<ReceiptText size={22} />}
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table bills-table">
              <thead><tr><th>Bill</th><th>Date & time</th><th>Items</th><th>Payment</th><th>Total</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {filtered.map((bill) => {
                  const billAdjustments = adjustmentMap.get(bill.id ?? -1) ?? [];
                  const status = billStatus(bill, billAdjustments);
                  return (
                    <tr key={bill.id}>
                      <td><button type="button" className="bill-number-link" onClick={() => setSelectedBill(bill)}>{bill.billNumber}</button><small className="table-subline">{bill.cashier}</small></td>
                      <td>{formatDate(bill.createdAt)}<small className="table-subline">{localDateKey(bill.createdAt)}</small></td>
                      <td><strong>{bill.items.reduce((sum, item) => sum + item.quantity, 0)}</strong> items<small className="table-subline bill-item-preview">{bill.items.slice(0, 2).map((item) => item.name).join(', ')}{bill.items.length > 2 ? ` +${bill.items.length - 2}` : ''}</small></td>
                      <td><span className="payment-pill">{bill.paymentMethod}</span></td>
                      <td><strong>{formatMoney(bill.grandTotal, currency)}</strong>{billAdjustments.length > 0 && <small className="table-subline">−{formatMoney(sumAdjustments(billAdjustments), currency)} adjusted</small>}</td>
                      <td><StatusPill tone={status.tone}>{status.label}</StatusPill></td>
                      <td><div className="table-actions">
                        <button type="button" className="icon-button table-action" onClick={() => setSelectedBill(bill)} title="View bill" aria-label={`View ${bill.billNumber}`}><Eye size={16} /></button>
                        <button type="button" className="icon-button table-action" onClick={() => printBill(bill)} title="Print receipt" aria-label={`Print ${bill.billNumber}`}><Printer size={16} /></button>
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={Boolean(selectedBill)} onClose={() => setSelectedBill(null)} title={selectedBill?.billNumber ?? 'Bill details'} description={selectedBill ? `${formatDate(selectedBill.createdAt)} · Cashier ${selectedBill.cashier}` : undefined} wide>
        {selectedBill && (() => {
          const billAdjustments = adjustmentMap.get(selectedBill.id ?? -1) ?? [];
          const remaining = roundMoney(selectedBill.grandTotal - sumAdjustments(billAdjustments));
          const status = billStatus(selectedBill, billAdjustments);
          return (
            <div className="bill-detail">
              <div className="bill-detail-topline"><StatusPill tone={status.tone}>{status.label}</StatusPill><span className="payment-pill">{selectedBill.paymentMethod}</span></div>
              <div className="bill-detail-items">
                <div className="bill-detail-labels"><span>Item</span><span>Qty</span><span>Price</span><span>Amount</span></div>
                {selectedBill.items.map((item, index) => <div className="bill-detail-line" key={`${item.menuItemId}-${index}`}><span><strong>{item.name}</strong><small>{item.taxRate}% tax</small></span><span>{item.quantity}</span><span>{formatMoney(item.unitPrice, currency)}</span><strong>{formatMoney(item.subtotal, currency)}</strong></div>)}
              </div>
              <div className="bill-detail-totals"><span>Subtotal</span><span>{formatMoney(selectedBill.subtotal, currency)}</span>{selectedBill.discount > 0 && <><span>Discount</span><span>−{formatMoney(selectedBill.discount, currency)}</span></>}<span>Tax</span><span>{formatMoney(selectedBill.tax, currency)}</span><strong>Grand total</strong><strong>{formatMoney(selectedBill.grandTotal, currency)}</strong></div>
              {billAdjustments.length > 0 && <div className="adjustment-history"><h4>Recorded adjustments</h4>{billAdjustments.map((adjustment) => <div className="adjustment-history-row" key={adjustment.id}><span><strong>{adjustment.type === 'cancellation' ? 'Cancellation' : 'Refund'}</strong><small>{adjustment.reason} · {formatDate(adjustment.createdAt)} · {adjustment.createdBy}</small></span><strong>−{formatMoney(adjustment.amount, currency)}</strong></div>)}<div className="remaining-balance"><span>Remaining balance</span><strong>{formatMoney(remaining, currency)}</strong></div></div>}
              <div className="bill-detail-actions"><Button variant="secondary" onClick={() => printBill(selectedBill)}><Printer size={16} /> Print receipt</Button>{user?.role === 'admin' && remaining > 0 && <Button variant="soft" onClick={() => { setAdjustmentBill(selectedBill); setSelectedBill(null); }}><RotateCcw size={16} /> Refund / cancel</Button>}</div>
              {user?.role !== 'admin' && <p className="bill-detail-note">Refunds and cancellations are managed by an administrator.</p>}
            </div>
          );
        })()}
      </Modal>

      <AdjustmentModal
        bill={adjustmentBill}
        existing={adjustmentBill ? adjustmentMap.get(adjustmentBill.id ?? -1) ?? [] : []}
        currency={currency}
        createdBy={user?.name ?? 'Staff'}
        onClose={() => setAdjustmentBill(null)}
        onSaved={() => setAdjustmentBill(null)}
      />
    </>
  );
}

function AdjustmentModal({
  bill,
  existing,
  currency,
  createdBy,
  onClose,
  onSaved
}: {
  bill: Bill | null;
  existing: BillAdjustment[];
  currency: string;
  createdBy: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { showToast } = useToast();
  const [type, setType] = useState<AdjustmentType>('refund');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const remaining = bill ? roundMoney(bill.grandTotal - sumAdjustments(existing)) : 0;

  function close() {
    setType('refund');
    setAmount('');
    setReason('');
    setError('');
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bill?.id) return;
    const value = type === 'cancellation' ? remaining : Number(amount);
    if (!Number.isFinite(value) || value <= 0 || value > remaining) {
      setError(`Enter a refund between 0.01 and ${formatMoney(remaining, currency)}.`);
      return;
    }
    if (reason.trim().length < 3) {
      setError('Add a short reason for the record.');
      return;
    }
    if (type === 'cancellation' && !window.confirm(`Cancel ${bill.billNumber} and reverse the remaining ${formatMoney(remaining, currency)}? This creates a permanent adjustment record.`)) return;

    setSaving(true);
    try {
      await recordAdjustment(bill.id, type, value, reason, createdBy);
      showToast(type === 'cancellation' ? 'Cancellation recorded. The original bill was not changed.' : 'Refund recorded as a separate adjustment.');
      setType('refund');
      setAmount('');
      setReason('');
      setError('');
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record the adjustment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={Boolean(bill)} onClose={close} title="Record adjustment" description={bill ? `${bill.billNumber} · remaining ${formatMoney(remaining, currency)}` : undefined}>
      {bill && <form className="modal-form" onSubmit={submit}>
        <div className="segmented-control adjustment-type" role="group" aria-label="Adjustment type">
          <button type="button" className={type === 'refund' ? 'selected' : ''} onClick={() => { setType('refund'); setError(''); }}>Partial refund</button>
          <button type="button" className={type === 'cancellation' ? 'selected' : ''} onClick={() => { setType('cancellation'); setError(''); }}>Cancel balance</button>
        </div>
        {type === 'refund' ? <FormField label={`Refund amount (${currency})`} error={error}><input className="text-input" type="number" min="0.01" max={remaining} step="0.01" value={amount} onChange={(event) => { setAmount(event.target.value); setError(''); }} placeholder="0.00" required /></FormField> : <div className="cancel-amount-note"><span>Amount to reverse</span><strong>{formatMoney(remaining, currency)}</strong><small>A cancellation reverses the full remaining balance.</small></div>}
        <FormField label="Reason" hint="Required for the audit trail." error={type === 'cancellation' && error ? error : undefined}><textarea className="text-input textarea-input" rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setError(''); }} placeholder="e.g. Order entered in error" required /></FormField>
        {type === 'refund' && error && <div className="form-alert" role="alert">{error}</div>}
        <div className="modal-actions"><Button variant="secondary" onClick={close}>Keep bill</Button><Button type="submit" variant={type === 'cancellation' ? 'danger' : 'primary'} disabled={saving || remaining <= 0}>{saving ? 'Saving…' : type === 'cancellation' ? 'Record cancellation' : 'Record refund'}</Button></div>
      </form>}
    </Modal>
  );
}
