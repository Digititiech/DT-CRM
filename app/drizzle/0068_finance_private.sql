-- Finance follows the same privacy as customers (privacy review, 2026-12-31): an employee sees the documents and
-- payments of the customers they may see, and what they made themselves. The whole company's books open only to
-- managers, to "sees all customers", and to whoever has the finance reports permission (accounts staff).
-- app.fin: 'all' = finance reports, 'expenses' = expenses only, '' = neither (set by withActor).
CREATE FUNCTION app.fin_level() RETURNS text LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.fin', true), '') $$;
--> statement-breakpoint
CREATE FUNCTION app.can_see_fin(contact uuid, made_by text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.privileged() OR app.see_all() OR app.fin_level() = 'all'
    OR CASE WHEN contact IS NULL THEN app.uid() <> '' AND made_by = app.uid() ELSE app.can_see_contact(contact) END
$$;
--> statement-breakpoint
DROP POLICY fin_doc_company ON fin_doc;
--> statement-breakpoint
CREATE POLICY fin_doc_private ON fin_doc FOR ALL
  USING (company_id = app.cid() AND app.can_see_fin(contact_id, created_by))
  WITH CHECK (company_id = app.cid() AND app.can_see_fin(contact_id, created_by));
--> statement-breakpoint
DROP POLICY fin_doc_line_company ON fin_doc_line;
--> statement-breakpoint
CREATE POLICY fin_doc_line_private ON fin_doc_line FOR ALL
  USING (company_id = app.cid() AND EXISTS (SELECT 1 FROM fin_doc d WHERE d.id = fin_doc_line.doc_id))
  WITH CHECK (company_id = app.cid() AND EXISTS (SELECT 1 FROM fin_doc d WHERE d.id = fin_doc_line.doc_id));
--> statement-breakpoint
DROP POLICY fin_payment_company ON fin_payment;
--> statement-breakpoint
CREATE POLICY fin_payment_private ON fin_payment FOR ALL
  USING (company_id = app.cid() AND EXISTS (SELECT 1 FROM fin_doc d WHERE d.id = fin_payment.doc_id))
  WITH CHECK (company_id = app.cid() AND EXISTS (SELECT 1 FROM fin_doc d WHERE d.id = fin_payment.doc_id));
--> statement-breakpoint
DROP POLICY fin_expense_company ON fin_expense;
--> statement-breakpoint
CREATE POLICY fin_expense_private ON fin_expense FOR ALL
  USING (company_id = app.cid() AND (app.privileged() OR app.fin_level() <> ''))
  WITH CHECK (company_id = app.cid() AND (app.privileged() OR app.fin_level() <> ''));
--> statement-breakpoint
DROP POLICY fin_supplier_company ON fin_supplier;
--> statement-breakpoint
CREATE POLICY fin_supplier_private ON fin_supplier FOR ALL
  USING (company_id = app.cid() AND (app.privileged() OR app.fin_level() <> ''))
  WITH CHECK (company_id = app.cid() AND (app.privileged() OR app.fin_level() <> ''));
--> statement-breakpoint
-- A form's answers with no customer attached are for managers, not for everyone.
DROP POLICY submission_read ON form_submission;
--> statement-breakpoint
CREATE POLICY submission_read ON form_submission FOR SELECT
  USING (company_id = app.cid() AND (app.privileged() OR (contact_id IS NOT NULL AND app.can_see_contact(contact_id))));
--> statement-breakpoint
-- Has this person's look at this customer's chat already been written today? The audit log itself is readable by
-- managers only, so the question is answered here with a yes or no.
CREATE FUNCTION app.first_view_today(cid text, who text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'app' AS $$
  SELECT NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.entity = 'chat' AND a.entity_id = cid AND a.actor_user_id = who
    AND a.company_id = app.cid() AND a.at > now() - interval '24 hours')
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.first_view_today(text, text) TO dtcrm_app;
