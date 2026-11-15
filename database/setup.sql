-- =====================================================================
-- setup.sql  —  run ONCE, as MySQL root, before anything else.
--
-- It creates:
--   * the `pharmacy` database        (the real app data)
--   * the `pharmacy_test` database   (wiped and refilled by the automated tests)
--   * the user `pharmacy_app`@`localhost`, which is the ONLY account the
--     application ever connects with. It can touch these two databases
--     and nothing else on the MySQL server.
--
-- BEFORE RUNNING: replace CHANGE_ME below with a password of your own,
-- then put the same password in server/.env as DB_PASSWORD.
-- Do not commit the edited file (run `git checkout database/setup.sql`
-- afterwards to put the placeholder back).
--
-- How to run (from the project folder):
--   mysql -u root -p -e "source database/setup.sql"
-- =====================================================================

CREATE DATABASE IF NOT EXISTS pharmacy
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE DATABASE IF NOT EXISTS pharmacy_test
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- >>>>>>>>>>  EDIT THE PASSWORD ON THE NEXT LINE  <<<<<<<<<<
CREATE USER IF NOT EXISTS 'pharmacy_app'@'localhost' IDENTIFIED BY 'CHANGE_ME';
-- >>>>>>>>>>  EDIT THE PASSWORD ON THE LINE ABOVE  <<<<<<<<<<
-- (If the user already exists this line does nothing. To change the
--  password later:  ALTER USER 'pharmacy_app'@'localhost' IDENTIFIED BY '...';)

-- Only what the app needs: read and write rows, and create/drop its own
-- tables (schema.sql is loaded as this user). No access to other databases,
-- no user management, no server administration.
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, DROP, ALTER, INDEX, REFERENCES
  ON pharmacy.* TO 'pharmacy_app'@'localhost';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, DROP, ALTER, INDEX, REFERENCES
  ON pharmacy_test.* TO 'pharmacy_app'@'localhost';

FLUSH PRIVILEGES;
