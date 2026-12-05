import type { Bill, Settings } from '../types';
import { escapeHtml, formatDate, formatMoney } from './format';

export type ReceiptPaper = 'thermal' | 'a4';

export function printReceipt(bill: Bill, settings: Settings, paper: ReceiptPaper = 'thermal'): void {
  const printWindow = window.open('', '_blank', 'width=440,height=720');
  if (!printWindow) {
    window.alert('Allow pop-ups for this site to print a receipt.');
    return;
  }

  const cafeName = escapeHtml(settings.cafeName);
  const rows = bill.items.map((item) => `
    <tr>
      <td class="item-name">${escapeHtml(item.name)}<small>${item.quantity} × ${formatMoney(item.unitPrice, settings.currency)}</small></td>
      <td class="amount">${formatMoney(item.subtotal, settings.currency)}</td>
    </tr>`).join('');
  const address = settings.address.split('\n').map(escapeHtml).join('<br>');
  const taxLabel = settings.taxNumber ? `<p class="muted">Tax ID: ${escapeHtml(settings.taxNumber)}</p>` : '';
  const receipt = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Receipt ${escapeHtml(bill.billNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; color: #282720; font: 13px/1.45 Arial, sans-serif; }
    .receipt { margin: 0 auto; padding: 24px; }
    .thermal { width: 76mm; padding: 8mm 4mm; }
    .a4 { width: 100%; max-width: 180mm; padding: 20mm 18mm; }
    header { text-align: center; margin-bottom: 22px; }
    h1 { margin: 0 0 5px; font-size: 20px; letter-spacing: .01em; }
    p { margin: 2px 0; }
    .muted { color: #77766f; font-size: 11px; }
    .meta { border-top: 1px dashed #aaa; border-bottom: 1px dashed #aaa; padding: 10px 0; margin: 12px 0; display: grid; grid-template-columns: 1fr 1fr; gap: 5px 10px; }
    .meta span:nth-child(even) { text-align: right; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; padding: 6px 0; border-bottom: 1px solid #ddd; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; }
    th:last-child, td.amount { text-align: right; }
    td { padding: 8px 0; vertical-align: top; }
    td small { display: block; color: #77766f; font-size: 10px; }
    .totals { border-top: 1px dashed #aaa; margin-top: 8px; padding-top: 8px; }
    .total-row { display: flex; justify-content: space-between; padding: 3px 0; }
    .grand { border-top: 1px solid #282720; margin-top: 6px; padding-top: 9px; font-size: 17px; font-weight: 700; }
    footer { text-align: center; margin-top: 24px; color: #77766f; font-size: 11px; white-space: pre-line; }
    @media print { @page { size: ${paper === 'thermal' ? '80mm auto' : 'A4 portrait'}; margin: ${paper === 'thermal' ? '0' : '12mm'}; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .receipt { padding: ${paper === 'thermal' ? '4mm' : '10mm'}; } }
  </style>
</head>
<body>
  <main class="receipt ${paper}">
    <header>
      <h1>${cafeName}</h1>
      ${address ? `<p>${address}</p>` : ''}
      ${settings.phone ? `<p>${escapeHtml(settings.phone)}</p>` : ''}
      ${taxLabel}
    </header>
    <section class="meta">
      <span>Bill</span><span>${escapeHtml(bill.billNumber)}</span>
      <span>Date</span><span>${escapeHtml(formatDate(bill.createdAt))}</span>
      <span>Cashier</span><span>${escapeHtml(bill.cashier)}</span>
    </section>
    <table>
      <thead><tr><th>Item</th><th>Amount</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <section class="totals">
      <div class="total-row"><span>Subtotal</span><span>${formatMoney(bill.subtotal, settings.currency)}</span></div>
      ${bill.discount > 0 ? `<div class="total-row"><span>Discount</span><span>−${formatMoney(bill.discount, settings.currency)}</span></div>` : ''}
      <div class="total-row"><span>Tax</span><span>${formatMoney(bill.tax, settings.currency)}</span></div>
      <div class="total-row grand"><span>Total</span><span>${formatMoney(bill.grandTotal, settings.currency)}</span></div>
      <div class="total-row"><span>Paid by</span><span>${escapeHtml(bill.paymentMethod)}</span></div>
    </section>
    <footer>${escapeHtml(settings.receiptFooter)}</footer>
  </main>
  <script>window.addEventListener('load', () => { window.focus(); window.print(); }); window.addEventListener('afterprint', () => window.close());</script>
</body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(receipt);
  printWindow.document.close();
}
