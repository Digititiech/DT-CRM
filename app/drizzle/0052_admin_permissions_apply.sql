-- (owner, 2026-12-27) A company admin's permission matrix now really limits them. Matrices saved for
-- admins before today had no effect and were saved from an editor that showed every feature as
-- "hidden" for admins, so applying them would lock admins out of everything. They are cleared:
-- admins keep full access until a matrix is saved with the new editor (which starts from full).
UPDATE "user" SET permissions = '{}'::jsonb WHERE role = 'admin' AND permissions IS NOT NULL AND permissions::text <> '{}';
