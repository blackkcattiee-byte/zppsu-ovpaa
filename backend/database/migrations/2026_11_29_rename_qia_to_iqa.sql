-- Rename the QIA role value to IQA for existing accounts.
BEGIN;
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_role_check;
UPDATE accounts SET role = 'iqa' WHERE role = 'qia';
ALTER TABLE accounts ADD CONSTRAINT accounts_role_check
    CHECK (role IN ('vpaa','iqa','cet_dean','cet_chair','cte_dean','cte_chair'));
COMMIT;
