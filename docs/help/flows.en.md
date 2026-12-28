# Advanced automation

A flow is a chain of steps the program runs by itself. It starts from an event or a time, remembers its place while waiting, and never does a step twice.

Where: Settings → Advanced automation. Company admins see it when the company's package includes it. A package may include only some parts: timed starts, branches, automatic billing and the API.

## Your first flow

1. Open Advanced automation and choose an example, or New flow.
2. Under When does it start?, choose an event, a time or a date, or leave it to be started by hand.
3. Add the steps in order and write the message texts yourself.
4. Finish what is marked in amber, then choose Publish and switch on.

Changes after publishing stay a draft until you publish them. Whoever entered before the change finishes on the old version.

## Example: a monthly subscription invoice

1. Give subscribed customers a tag, such as "subscriber".
2. Choose the example Monthly subscription invoice, and set the tag, day and time.
3. Pick the service from the catalog; its price and VAT are used.
4. Publish. At that time an invoice is created, issued and sent for each subscriber.
5. For reminders use the example Overdue invoice reminder. It stops by itself once the invoice is paid.

Issuing documents and recording payments or expenses only work when Let this flow post to the books by itself is on.

## How a flow starts

### Customers

- **New customer:** When a customer is added from any source: a message, a form, an employee or the API.
- **Customer gets an owner:** When an employee becomes responsible for a customer, or that changes.

### Messages

- **Message received:** When a WhatsApp message arrives from a customer.

### Cards

- **New card:** When a card is created in a workflow.
- **Card changes stage:** When a card moves to another stage.
- **Card closed or reopened:** When a card's status changes: won, lost, abandoned or open.
- **Card assigned:** When a card is assigned or its assignee changes.

### Forms

- **Form submitted:** When any form, or one chosen form, is submitted.

### Finance

- **Quote issued:** When a quote is issued with its final number.
- **Quote accepted:** When the customer accepts from the link, or staff record it.
- **Quote declined:** When the customer declines, or staff record it.
- **Quote expired:** When a quote passes its validity date unanswered.
- **Invoice issued:** When an invoice is issued with its final number.
- **Invoice overdue:** Once, on the first day after the due date without full payment.
- **Partial payment:** When a payment does not cover the whole invoice.
- **Invoice paid:** When an invoice is paid in full.
- **Payment recorded:** When any payment is recorded, full or partial.
- **Credit note issued:** When an invoice is cancelled with a credit note.
- **Delivery confirmed:** When the customer confirms a delivery.
- **Expense recorded:** When a new expense is recorded.

### Times and dates

- **At a time:** once, every day, on days of the week, every month or every year, by the company's clock. Day 31 means the last day of shorter months.
- **Around a date:** before, after or on a date: a customer or card field, an invoice's due date, or a quote's last valid day.
- **By hand:** from the Run log tab for one customer, or from another system through the API.

## Steps

### Customers

- **Add a tag:** Tags the customer, creating the tag if needed.
- **Remove a tag:** Removes a tag from the customer.
- **Set the owner:** Makes an employee responsible for the customer; open cards move with them.

### Messages

- **Send a message:** A WhatsApp message to the customer, in the slow queue and working hours; skipped for do-not-disturb.
- **Send a template:** One of the company's templates, with its attachment and in the customer's language.

### Cards

- **Create a card:** A new card for the customer in the first stage; the next steps work on it.
- **Move the card:** Moves the current card to another stage.
- **Card note:** An internal note the customer never sees.

### Tasks

- **Create a task:** A task for an employee with a due time; they are alerted.

### Finance

- **Create a quote:** A draft quote for the customer; the next steps work on it.
- **Create an invoice:** A draft invoice for the customer; the next steps work on it.
- **Turn the quote into an invoice:** A draft invoice with the quote's lines; the quote is marked accepted.
- **Issue the document:** Gives the draft its final number and books it. It can't be edited afterwards.
- **Send the document:** The document's link on WhatsApp with the company's own text.
- **Record a payment:** Records a payment on the invoice and gives it a receipt number.
- **Send the receipt:** The latest payment's receipt link on WhatsApp.
- **Delivery note:** A delivery note for everything not yet delivered; the next steps work on it.
- **Record an expense:** Books an expense, such as monthly rent.

### Alerts

- **Alert the team:** An alert in the app, and on phones with notifications on.

### Flow control

- **If:** Goes down the Yes or the No branch by the data at that moment.
- **Wait:** Pauses, then continues from the same place, even after a restart.
- **Wait until a date:** Waits until a date, or days before or after it; continues at once if it has passed.
- **Stop the flow:** Ends this run here.

## Variables

Choose Insert a variable under a text. Only what is available at that step is listed: the customer, card, document, payment and results of earlier steps.

## What automation does not do

Deleting, changing permissions, launching campaigns and cancelling finance documents stay with a person.

## Protection

- Messages use the slow queue and working hours, and never go to customers with do not disturb on.
- Each customer has a daily limit of automated messages. Change it on the flows page.
- One scheduled start covers up to 1,000 customers. For bulk sending use campaigns.
- A flow that repeats 20 times in an hour for the same customer is switched off and the admin is told.
- Stop all flows stops everything at once; waiting runs keep their place.

## If a flow did not work

Open the Run log, then the run. Every step shows its result and why it was skipped or failed. After fixing the cause choose Try again from here; what was done before is not repeated.

If there is no run at all, check that the flow is published and on, and that its event filter and entry conditions match.

## Permissions

In the permission matrix, seeing and building flows, publishing, the run log and starting by hand are granted separately.

## For developers

The API endpoints are on `/developers`, under Advanced automation. `GET /automation-registry` returns every event, action and variable.
