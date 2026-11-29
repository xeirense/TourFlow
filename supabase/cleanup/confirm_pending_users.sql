-- Marks every account that is still waiting for e-mail confirmation as confirmed.
-- Use when the confirmation e-mail did not arrive or its link did not work.

-- 1) See who is waiting:
SELECT email, created_at, email_confirmed_at FROM auth.users ORDER BY created_at DESC;

-- 2) Confirm them:
UPDATE auth.users
SET email_confirmed_at = now()
WHERE email_confirmed_at IS NULL;
