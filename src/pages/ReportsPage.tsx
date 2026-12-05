import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Calculator, CircleDollarSign, Download, ReceiptText, TrendingUp } from 'lucide-react';
import type { Bill, BillAdjustment, PaymentMethod } from '../types';
import { Button, EmptyState, LoadingState, PageHeader, StatusPill } from '../components/ui';
import { useToast } from '../components/ToastProvider';
import { db } from '../lib/database';
import { downloadFile } from '../lib/backup';
import { toCsv } from '../lib/csv';
import { formatMoney, localDateKey, roundMoney, sumAdjustments } from '../lib/format';

const methods: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Other'];
const chartColors = ['#bd6b4b', '#71866d', '#82749b', '#d1a253'];

function getWeekKey(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00`);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return localDateKey(date);
}

function buildSeries(
  start: string,
  end: string,
  bills: Bill[],
  adjustments: BillAdjustment[]
): { label: string; dateKey: string; sales: number }[] {
  const startDate = new Date(`${start}T12:00:00`);
  const endDate = new Date(`${end}T12:00:00`);
  const daySpan = Math.max(0, Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000));
  const weekly = daySpan > 45;
  const values = new Map<string, number>();
  const keyFor = (dateKey: string) => weekly ? getWeekKey(dateKey) : dateKey;

  for (const bill of bills) {
    const dateKey = localDateKey(bill.createdAt);
    const key = keyFor(dateKey);
    values.set(key, (values.get(key) ?? 0) + bill.grandTotal);
  }
  for (const adjustment of adjustments) {
    const key = keyFor(localDateKey(adjustment.createdAt));
    values.set(key, (values.get(key) ?? 0) - adjustment.amount);
  }

  const result: { label: string; dateKey: string; sales: number }[] = [];
  const cursor = new Date(startDate);
  if (weekly) cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
  const step = weekly ? 7 : 1;
  while (cursor <= endDate && result.length < 400) {
    const dateKey = localDateKey(cursor);
    result.push({
      label: new Intl.DateTimeFormat('en-IN', weekly ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' }).format(cursor),
      dateKey,
      sales: roundMoney(values.get(dateKey) ?? 0)
    });
    cursor.setDate(cursor.getDate() + step);
  }
  return result;
}

export function ReportsPage() {
  const bills = useLiveQuery(() => db.bills.toArray(), []);
  const adjustments = useLiveQuery(() => db.adjustments.toArray(), []);
  const settings = useLiveQuery(() => db.settings.get('primary'), []);
  const { showToast } = useToast();
  const today = localDateKey();
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [rangeError, setRangeError] = useState('');
  const currency = settings?.currency ?? 'INR';

  const report = useMemo(() => {
    const allBills = bills ?? [];
    const allAdjustments = adjustments ?? [];
    const billMap = new Map<number, Bill>(allBills.filter((bill) => bill.id).map((bill) => [bill.id!, bill]));
    const selectedBills = allBills.filter((bill) => {
      const date = localDateKey(bill.createdAt);
      return date >= fromDate && date <= toDate;
    });
    const selectedAdjustments = allAdjustments.filter((adjustment) => {
      const date = localDateKey(adjustment.createdAt);
      return date >= fromDate && date <= toDate;
    });

    const grossSales = selectedBills.reduce((sum, bill) => sum + bill.grandTotal, 0);
    const refunds = selectedAdjustments.reduce((sum, adjustment) => sum + adjustment.amount, 0);
    const netSales = roundMoney(grossSales - refunds);
    const grossTax = selectedBills.reduce((sum, bill) => sum + bill.tax, 0);
    const reversedTax = selectedAdjustments.reduce((sum, adjustment) => {
      const bill = billMap.get(adjustment.billId);
      return sum + (bill?.grandTotal ? adjustment.amount * (bill.tax / bill.grandTotal) : 0);
    }, 0);
    const tax = roundMoney(grossTax - reversedTax);

    const paymentTotals = methods.map((method) => {
      const methodBills = selectedBills.filter((bill) => bill.paymentMethod === method);
      const gross = methodBills.reduce((sum, bill) => sum + bill.grandTotal, 0);
      const methodRefunds = selectedAdjustments.filter((adjustment) => billMap.get(adjustment.billId)?.paymentMethod === method).reduce((sum, adjustment) => sum + adjustment.amount, 0);
      return { method, amount: roundMoney(gross - methodRefunds) };
    });

    const adjustmentMap = new Map<number, BillAdjustment[]>();
    allAdjustments.forEach((adjustment) => {
      const list = adjustmentMap.get(adjustment.billId) ?? [];
      list.push(adjustment);
      adjustmentMap.set(adjustment.billId, list);
    });
    const itemCounts = new Map<string, number>();
    selectedBills.forEach((bill) => {
      const billAdjustments = adjustmentMap.get(bill.id ?? -1) ?? [];
      const isFullyReversed = sumAdjustments(billAdjustments) >= bill.grandTotal - 0.01;
      if (!isFullyReversed) bill.items.forEach((item) => itemCounts.set(item.name, (itemCounts.get(item.name) ?? 0) + item.quantity));
    });
    const bestSellers = [...itemCounts.entries()].map(([name, quantity]) => ({ name, quantity })).sort((a, b) => b.quantity - a.quantity).slice(0, 6);
    const dailySeries = buildSeries(fromDate, toDate, selectedBills, selectedAdjustments);
    const maxPayment = Math.max(...paymentTotals.map((entry) => Math.max(0, entry.amount)), 1);
    return { selectedBills, selectedAdjustments, grossSales: roundMoney(grossSales), refunds: roundMoney(refunds), netSales, tax, paymentTotals, bestSellers, dailySeries, maxPayment };
  }, [bills, adjustments, fromDate, toDate]);

  function handleFromChange(value: string) {
    if (!value) return;
    setFromDate(value);
    setRangeError(toDate && value > toDate ? 'Start date must be on or before the end date.' : '');
  }

  function handleToChange(value: string) {
    if (!value) return;
    setToDate(value);
    setRangeError(fromDate && value < fromDate ? 'End date must be on or after the start date.' : '');
  }

  function exportReport() {
    if (rangeError) return;
    const rows: unknown[][] = report.selectedBills.map((bill) => [
      localDateKey(bill.createdAt),
      bill.billNumber,
      bill.cashier,
      bill.paymentMethod,
      bill.subtotal,
      bill.discount,
      bill.tax,
      bill.grandTotal
    ]);
    rows.push(['', 'REPORT TOTAL', '', '', '', '', report.tax, report.netSales]);
    for (const adjustment of report.selectedAdjustments) rows.push([localDateKey(adjustment.createdAt), adjustment.billNumber, adjustment.createdBy, 'Adjustment', '', '', '', -adjustment.amount]);
    const csv = toCsv(['Date', 'Bill / reference', 'Cashier / user', 'Payment', 'Subtotal', 'Discount', 'Tax', 'Amount'], rows);
    downloadFile(`cafe-sales-${fromDate}-to-${toDate}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('Sales report CSV exported.');
  }

  if (!bills || !adjustments) return <LoadingState label="Preparing sales report…" />;

  const highestItemCount = Math.max(...report.bestSellers.map((item) => item.quantity), 1);
  const comparison = report.grossSales > 0 ? Math.round((report.refunds / report.grossSales) * 100) : 0;

  return (
    <>
      <PageHeader title="Sales reports" description="A clear view of what is moving at the counter." action={<Button variant="secondary" onClick={exportReport} disabled={Boolean(rangeError)}><Download size={16} /> Export CSV</Button>} />

      <section className="report-filter surface-panel">
        <div className="report-filter-copy"><span className="filter-icon"><TrendingUp size={17} /></span><div><strong>Reporting period</strong><small>Bill date for sales · adjustment date for refunds</small></div></div>
        <div className="date-range-controls">
          <label><span>From</span><input type="date" className="text-input date-input" value={fromDate} max={toDate || undefined} onChange={(event) => handleFromChange(event.target.value)} /></label>
          <span className="date-range-dash">to</span>
          <label><span>To</span><input type="date" className="text-input date-input" value={toDate} min={fromDate || undefined} onChange={(event) => handleToChange(event.target.value)} /></label>
        </div>
        {rangeError && <p className="range-error" role="alert">{rangeError}</p>}
      </section>

      <div className="report-stat-grid">
        <article className="report-stat-card report-stat-primary"><div className="report-stat-icon"><CircleDollarSign size={18} /></div><span>Net sales</span><strong>{formatMoney(report.netSales, currency)}</strong><small>{report.refunds > 0 ? `${formatMoney(report.refunds, currency)} in refunds / cancellations` : 'After discounts and adjustments'}</small></article>
        <article className="report-stat-card"><div className="report-stat-icon"><ReceiptText size={18} /></div><span>Bills issued</span><strong>{report.selectedBills.length}</strong><small>{report.selectedBills.reduce((sum, bill) => sum + bill.items.reduce((itemSum, item) => itemSum + item.quantity, 0), 0)} items sold</small></article>
        <article className="report-stat-card"><div className="report-stat-icon"><Calculator size={18} /></div><span>Tax collected</span><strong>{formatMoney(report.tax, currency)}</strong><small>Estimated after proportional reversals</small></article>
        <article className="report-stat-card"><div className="report-stat-icon"><TrendingUp size={18} /></div><span>Refund rate</span><strong>{comparison}%</strong><small>Adjustments as a share of gross sales</small></article>
      </div>

      <div className="report-chart-grid">
        <section className="surface-panel chart-panel sales-chart-panel">
          <div className="panel-heading"><div><h3>Sales over time</h3><p>Net activity by {report.dailySeries.length > 45 ? 'week' : 'day'}</p></div><StatusPill tone="accent">{fromDate === toDate ? 'One day' : `${report.dailySeries.length} periods`}</StatusPill></div>
          {report.selectedBills.length === 0 && report.selectedAdjustments.length === 0 ? <EmptyState title="No sales in this period" description="Completed bills will build your sales trend here." /> : (
            <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={report.dailySeries} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#bd6b4b" stopOpacity={0.2} /><stop offset="95%" stopColor="#bd6b4b" stopOpacity={0.01} /></linearGradient></defs>
              <CartesianGrid stroke="#ece9e2" strokeDasharray="3 5" vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: '#89867e', fontSize: 11 }} minTickGap={28} />
              <YAxis tickLine={false} axisLine={false} tick={{ fill: '#89867e', fontSize: 11 }} width={52} tickFormatter={(value: number) => value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)} />
              <Tooltip formatter={(value) => [formatMoney(Number(value), currency), 'Net sales']} contentStyle={{ borderRadius: 12, border: '1px solid #ece9e2', boxShadow: '0 8px 24px rgba(44,38,26,.08)', fontSize: 12 }} />
              <Area type="monotone" dataKey="sales" stroke="#bd6b4b" strokeWidth={2.5} fill="url(#salesFill)" activeDot={{ r: 5, strokeWidth: 0 }} />
            </AreaChart></ResponsiveContainer></div>
          )}
        </section>

        <section className="surface-panel payment-chart-panel">
          <div className="panel-heading"><div><h3>Payment methods</h3><p>Net value by tender type</p></div></div>
          <div className="payment-breakdown-list">
            {report.paymentTotals.map((entry, index) => (
              <div className="payment-breakdown" key={entry.method}>
                <div className="payment-breakdown-head"><span><i style={{ backgroundColor: chartColors[index] }} />{entry.method}</span><strong>{formatMoney(entry.amount, currency)}</strong></div>
                <div className="payment-progress"><span style={{ width: `${Math.max(0, (entry.amount / report.maxPayment) * 100)}%`, backgroundColor: chartColors[index] }} /></div>
              </div>
            ))}
          </div>
          {report.selectedBills.length === 0 && <p className="small-empty-note">Payment totals will appear after your first bill.</p>}
          <div className="payment-summary"><span>Gross sales</span><strong>{formatMoney(report.grossSales, currency)}</strong><span>Adjustments</span><strong>−{formatMoney(report.refunds, currency)}</strong></div>
        </section>
      </div>

      <section className="surface-panel best-sellers-panel">
        <div className="panel-heading"><div><h3>Best-selling items</h3><p>Based on item quantities in bills issued during this period.</p></div><span className="best-seller-mark"><TrendingUp size={17} /></span></div>
        {report.bestSellers.length === 0 ? <EmptyState title="No items to rank yet" description="Your favorites will show up here once bills are saved." /> : (
          <div className="best-seller-list">{report.bestSellers.map((item, index) => <div className="best-seller-row" key={item.name}><span className="best-seller-rank">{String(index + 1).padStart(2, '0')}</span><strong>{item.name}</strong><div className="best-seller-bar"><span style={{ width: `${(item.quantity / highestItemCount) * 100}%` }} /></div><StatusPill tone="neutral">{item.quantity} sold</StatusPill></div>)}</div>
        )}
        <p className="report-footnote">Partially refunded quantities are not assigned to individual items; fully reversed bills are excluded from item counts.</p>
      </section>
    </>
  );
}
