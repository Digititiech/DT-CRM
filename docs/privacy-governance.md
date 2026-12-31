# Privacy and access governance

Owner's order (2026-12-31): gaps in who can read what are never acceptable. This is how the program keeps to it.

## The rule
A customer's data is read by the customer's responsible employee. Everything wider is a permission someone gave:

| Who | Chats | Customers, cards | Finance documents |
|---|---|---|---|
| Employee | customers they own; groups on their live numbers | own and followed | of customers they see, and what they made |
| "All chats" (customer service) | plus every customer who is on a live number they work on | the same | the same |
| "Sees all customers" | own only | all | all |
| Finance reports permission | own only | own and followed | all |
| Company admin | all | all | all |
| Another company | nothing | nothing | nothing |

Old chats (imported, deleted numbers) belong to no number: the responsible employee and admins only.

## Five layers
1. **Database rules (RLS).** The database refuses the rows whatever a screen asks for. The program's account cannot bypass them.
2. **Every screen, action and address checks who is asking.** A layout is not a guard.
3. **Tests that block a release** (`app/tests/privacy.test.ts`): each kind of employee reads exactly what the table above says;
   a new table, database function, page or action fails the tests until it is classified in `app/src/lib/privacy/registry.ts`.
4. **Release gate.** The server follows `main`, and `main` is moved only by GitHub: an approved release is pushed to the branch
   `publish`, and after every test passed there the job `publish` (`.github/workflows/ci.yml`) moves `main`. Never push to `main` by hand.
5. **Daily check on the real data** (`app/src/lib/privacy/check.ts`), and three minutes after each release: takes each employee's identity,
   compares what they can read with what they are entitled to (worked out separately), and mails the platform admins at once on any difference.
   Result: Platform → Privacy, and `GET /api/platform/v1/privacy`.

Plus the viewing log: whoever opens the chat of someone else's customer is recorded (Settings → Privacy). Nobody can delete it from the program.

## When adding or changing something
- New table: choose its class in the registry, write the RLS rule, add it to the check if it holds customers' data.
- New `SECURITY DEFINER` function: review it, list it in the registry with the reason it is safe.
- New public address: list it in the registry with the reason.
- New permission that widens reading: update the table above, `access.ts`, `check.ts`, the help article "privacy", and ask the owner first.
- Never loosen a test to make it pass.

## When there is a complaint
1. Platform → Privacy: is the check green, and who in that company reads all chats?
2. Settings → Privacy inside the company: who opened the chat.
3. A real gap: fix first, publish with the owner's word, add a test that fails without the fix, then tell the company what happened.
