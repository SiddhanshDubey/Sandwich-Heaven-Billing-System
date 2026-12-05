import type { Bill, BillAdjustment, BillTotals, CartItem, PaymentMethod, User } from '../types';
import { db } from './database';
import { localDateKey, roundMoney } from './format';

export function calculateTotals(items: CartItem[], discountValue: number): BillTotals {
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
  const discount = roundMoney(Math.min(Math.max(discountValue || 0, 0), subtotal));
  let allocatedDiscount = 0;

  const lines = items.map((item, index) => {
    const lineSubtotal = roundMoney(item.unitPrice * item.quantity);
    const isLast = index === items.length - 1;
    const discountShare = isLast
      ? roundMoney(discount - allocatedDiscount)
      : roundMoney(subtotal > 0 ? discount * (lineSubtotal / subtotal) : 0);
    allocatedDiscount = roundMoney(allocatedDiscount + discountShare);
    const taxableAmount = Math.max(0, lineSubtotal - discountShare);
    const tax = roundMoney(taxableAmount * item.taxRate / 100);
    const total = roundMoney(taxableAmount + tax);

    return {
      menuItemId: item.menuItemId,
      name: item.name,
      category: item.category,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      taxRate: item.taxRate,
      subtotal: lineSubtotal,
      discountShare,
      tax,
      total
    };
  });

  const tax = roundMoney(lines.reduce((sum, line) => sum + line.tax, 0));
  return {
    lines,
    subtotal,
    tax,
    discount,
    grandTotal: roundMoney(subtotal - discount + tax)
  };
}

export async function createBill(
  items: CartItem[],
  discount: number,
  paymentMethod: PaymentMethod,
  cashier: User
): Promise<Bill> {
  if (items.length === 0) throw new Error('Add at least one item before saving a bill.');
  const totals = calculateTotals(items, discount);
  const createdAt = new Date().toISOString();
  const dateKey = localDateKey(createdAt).replaceAll('-', '');

  return db.transaction('rw', db.bills, db.meta, async () => {
    const sequenceId = `bill-sequence-${dateKey}`;
    const previous = await db.meta.get(sequenceId);
    let sequence = typeof previous?.value === 'number' ? previous.value + 1 : 1;
    let billNumber = `CG-${dateKey}-${String(sequence).padStart(4, '0')}`;

    while (await db.bills.where('billNumber').equals(billNumber).count()) {
      sequence += 1;
      billNumber = `CG-${dateKey}-${String(sequence).padStart(4, '0')}`;
    }

    await db.meta.put({ id: sequenceId, value: sequence });
    const bill: Bill = {
      billNumber,
      items: totals.lines,
      subtotal: totals.subtotal,
      tax: totals.tax,
      discount: totals.discount,
      grandTotal: totals.grandTotal,
      paymentMethod,
      cashier: cashier.name,
      cashierId: cashier.id,
      createdAt
    };
    const id = await db.bills.add(bill);
    return { ...bill, id };
  });
}

export async function recordAdjustment(
  billId: number,
  type: BillAdjustment['type'],
  amountValue: number,
  reason: string,
  createdBy: string
): Promise<BillAdjustment> {
  return db.transaction('rw', db.bills, db.adjustments, async () => {
    const bill = await db.bills.get(billId);
    if (!bill) throw new Error('This bill could not be found.');
    const previous = await db.adjustments.where('billId').equals(billId).toArray();
    const remaining = roundMoney(bill.grandTotal - previous.reduce((sum, item) => sum + item.amount, 0));
    const amount = roundMoney(amountValue);

    if (amount <= 0 || amount > remaining) throw new Error('Enter an amount up to the remaining bill balance.');
    if (type === 'cancellation' && Math.abs(amount - remaining) > 0.01) {
      throw new Error('A cancellation must reverse the full remaining balance.');
    }
    if (!reason.trim()) throw new Error('Add a reason for the adjustment.');

    const adjustment: BillAdjustment = {
      billId,
      billNumber: bill.billNumber,
      type,
      amount,
      reason: reason.trim(),
      createdAt: new Date().toISOString(),
      createdBy
    };
    const id = await db.adjustments.add(adjustment);
    return { ...adjustment, id };
  });
}
