-- Owner decision (2026-12-25): a company's manager has every company setting.
-- The in-between "manager" role is folded into the company admin role.
UPDATE "user" SET role = 'admin', updated_at = now() WHERE role = 'manager';
