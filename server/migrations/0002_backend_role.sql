-- ECHO authenticates through its own HttpOnly session cookie. Supabase's
-- anon/authenticated Data API roles must not read application records.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'echo_backend') THEN
    CREATE ROLE echo_backend NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  workspaces, users, sessions, reports, dna, evidence, matches, claims,
  verification, notices, events, recoveries, submissions
TO echo_backend;
GRANT USAGE ON SCHEMA public TO echo_backend;
GRANT USAGE, SELECT ON SEQUENCE events_id_seq TO echo_backend;

CREATE POLICY echo_backend_access ON workspaces TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON users TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON sessions TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON reports TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON dna TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON evidence TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON matches TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON claims TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON verification TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON notices TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON events TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON recoveries TO echo_backend USING (true) WITH CHECK (true);
CREATE POLICY echo_backend_access ON submissions TO echo_backend USING (true) WITH CHECK (true);

REVOKE ALL ON
  workspaces, users, sessions, reports, dna, evidence, matches, claims,
  verification, notices, events, recoveries, submissions
FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON workspaces, users, sessions, reports, dna, evidence, matches, claims, verification, notices, events, recoveries, submissions FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON workspaces, users, sessions, reports, dna, evidence, matches, claims, verification, notices, events, recoveries, submissions FROM authenticated';
  END IF;
END
$$;
