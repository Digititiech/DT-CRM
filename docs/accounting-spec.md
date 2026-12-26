# Bookkeeping (Finance) — spec, phase 1

Owner decision 2026-12-26: add a simple bookkeeping cycle so the platform can be sold as
CRM + bookkeeping: quote → invoice → delivery → payment, plus expenses and reports.
E-invoicing (UAE ASP from 2027, Oman Fawtara) comes later through an adapter; the data is
kept in the shape it needs from day one.

## Principles
- Double entry underneath, simple on the surface. Users never see debits and credits unless
  they open the journal; every document posts balanced journal lines.
- Money in minor units per currency: AED/SAR/QAR/USD 2 decimals, OMR/KWD/BHD 3. Stored as
  numeric(16,3); all arithmetic in integers.
- Issued documents are immutable. Drafts are editable. An issued invoice is cancelled only by
  a credit note (full), never edited or deleted. Payments and expenses are voided with a
  reason (reversing entry), not deleted.
- Numbers are gapless per company and kind, given at issue (drafts have none):
  QT-2027-0001, INV-2027-0001, CN-2027-0001; prefixes editable.
- VAT: company setting "VAT registered" + TRN + default rate (5%). Registered → the invoice
  is titled «فاتورة ضريبية» with seller TRN, buyer TRN when given, per-line rate, VAT total.
  Not registered → «فاتورة», no VAT.
- Everything is company-scoped with RLS; the permission matrix gets a "finance" feature
  (read/write) with extras: expenses, reports, void.

## Documents
- Catalog item: name, description, unit, price, VAT rate, active.
- Quote: customer (contact), optional card, lines, discount per line, valid-until, notes and
  terms. Statuses: draft → sent → accepted | rejected | expired. Public link lets the
  customer view and accept or reject (with an optional reason). Accepted → "convert to
  invoice" copies it.
- Invoice: same lines, issue date, due date (terms days). Statuses: draft → issued →
  partially paid → paid; overdue is derived; voided by a credit note. Delivery recorded
  with date + note ("delivered").
- Payment: against an invoice: amount (≤ balance), date, method (cash, bank transfer, card,
  cheque, online, other), reference, received into (cash / bank account).
- Expense: date, category (expense account), supplier (name, TRN optional), net amount,
  VAT (recoverable when registered), paid from (cash / bank), reference, receipt photo/PDF.

## Posting rules
- Invoice issued: Dr Receivables total / Cr Sales net / Cr VAT output.
- Payment: Dr Cash|Bank / Cr Receivables. Void: reverse.
- Credit note: reverse the invoice's entry for its full amount (unpaid part only in phase 1:
  an invoice with payments must have them voided first).
- Expense: Dr Expense category net / Dr VAT input / Cr Cash|Bank total. Void: reverse.

## Chart of accounts (seeded, system accounts locked)
1000 Cash · 1010 Bank · 1100 Receivables · 1200 VAT input · 2100 VAT output · 3000 Owner's
equity · 4000 Sales · 6000–6090 expense categories (rent, salaries, marketing, utilities,
transport, government fees, software & subscriptions, bank charges, maintenance, other).

## Reports
Profit & loss (period, by account), VAT summary (output vs input, net due), receivables
aging (current, 1–30, 31–60, 61–90, 90+), cash & bank balances, sales by customer, all with
CSV export.

## Customer touch points
Send a quote or invoice by WhatsApp (link + short text, from the customer's conversation)
or email; public page /d/<token> to view, print or save as PDF, and accept/reject quotes.
New automation/webhook events: quote.accepted, invoice.paid.

## Later
PDF attachment generation, recurring invoices, bills payable, bank reconciliation, partial
credit notes, multi-currency, e-invoicing adapters (UAE ASP, Oman Fawtara), Thawani/Stripe
payment links, platform subscription invoices issued from the platform CRM.
