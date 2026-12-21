/**
 * SQL migration for the SmartAdvisor NSU production schema.
 *
 * Every statement is idempotent so the migration can be run at boot and from
 * CI without duplicating constraints or indexes.
 */

CREATE TABLE IF NOT EXISTS courses (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  credits NUMERIC(4, 2) NOT NULL CHECK (credits > 0),
  department TEXT NOT NULL,
  min_credits_required NUMERIC(6, 2),
  prerequisite_codes TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS sections (
  id TEXT PRIMARY KEY,
  course_code TEXT NOT NULL REFERENCES courses(code) ON UPDATE CASCADE ON DELETE CASCADE,
  section_no TEXT NOT NULL,
  term_code TEXT NOT NULL,
  instructor TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity >= 0),
  enrolled INTEGER NOT NULL DEFAULT 0 CHECK (enrolled >= 0),
  waitlisted INTEGER NOT NULL DEFAULT 0 CHECK (waitlisted >= 0),
  meetings JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_note TEXT,
  CHECK (enrolled <= capacity)
);

CREATE INDEX IF NOT EXISTS idx_sections_term_code ON sections (term_code);
CREATE INDEX IF NOT EXISTS idx_sections_course_code ON sections (course_code);
CREATE INDEX IF NOT EXISTS idx_sections_term_course ON sections (term_code, course_code);

CREATE TABLE IF NOT EXISTS academic_records (
  student_id TEXT PRIMARY KEY,
  completed_courses JSONB NOT NULL DEFAULT '[]'::jsonb,
  credits_completed NUMERIC(6, 2) NOT NULL DEFAULT 0,
  cgpa NUMERIC(3, 2) NOT NULL DEFAULT 0,
  display_name TEXT,
  program_code TEXT,
  program_name TEXT,
  department TEXT,
  required_credits NUMERIC(6, 2),
  target_semesters_remaining INTEGER,
  target_graduation_semesters INTEGER
);

-- Idempotent upgrade for databases created before profile support.
ALTER TABLE academic_records ADD COLUMN IF NOT EXISTS display_name TEXT;

-- Idempotent upgrade for databases created before NSU program resolution.
ALTER TABLE academic_records ADD COLUMN IF NOT EXISTS program_code TEXT;
ALTER TABLE academic_records ADD COLUMN IF NOT EXISTS program_name TEXT;
ALTER TABLE academic_records ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE academic_records ADD COLUMN IF NOT EXISTS required_credits NUMERIC(6, 2);
ALTER TABLE academic_records ADD COLUMN IF NOT EXISTS target_semesters_remaining INTEGER;
ALTER TABLE academic_records ADD COLUMN IF NOT EXISTS target_graduation_semesters INTEGER;

CREATE TABLE IF NOT EXISTS registrations (
  transaction_id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES academic_records(student_id) ON UPDATE CASCADE,
  term_code TEXT NOT NULL,
  total_credits NUMERIC(6, 2) NOT NULL,
  section_ids TEXT[] NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_registrations_student ON registrations (student_id);
CREATE INDEX IF NOT EXISTS idx_registrations_term ON registrations (term_code);

CREATE TABLE IF NOT EXISTS seat_events (
  id BIGSERIAL PRIMARY KEY,
  section_id TEXT NOT NULL REFERENCES sections(id) ON UPDATE CASCADE ON DELETE CASCADE,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  reason TEXT NOT NULL,
  actor TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seat_events_section ON seat_events (section_id);
CREATE INDEX IF NOT EXISTS idx_seat_events_created_at ON seat_events (created_at DESC);

CREATE TABLE IF NOT EXISTS seat_requests (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_email TEXT NOT NULL,
  student_name TEXT NOT NULL,
  section_id TEXT NOT NULL REFERENCES sections(id) ON UPDATE CASCADE ON DELETE CASCADE,
  course_code TEXT NOT NULL,
  section_number TEXT NOT NULL,
  faculty_email TEXT NOT NULL,
  faculty_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approval_token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_seat_requests_status ON seat_requests (status);
CREATE INDEX IF NOT EXISTS idx_seat_requests_student ON seat_requests (student_id);
CREATE INDEX IF NOT EXISTS idx_seat_requests_section ON seat_requests (section_id);
CREATE INDEX IF NOT EXISTS idx_seat_requests_token ON seat_requests (approval_token);

CREATE TABLE IF NOT EXISTS auth_challenges (
  request_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  consumed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_auth_challenges_email ON auth_challenges (email);
CREATE INDEX IF NOT EXISTS idx_auth_challenges_expires_at ON auth_challenges (expires_at);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'student', 'faculty', 'admin',
    'chair_ece', 'chair_cee', 'chair_arch', 'chair_mps', 'chair_af',
    'chair_econ', 'chair_mgt', 'chair_mkt', 'chair_eng', 'chair_pss',
    'chair_law', 'chair_bbt', 'chair_esm', 'chair_pharm', 'chair_dph'
  )),
  issued_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_role_check;
ALTER TABLE auth_sessions
  ADD CONSTRAINT auth_sessions_role_check
  CHECK (role IN (
    'student', 'faculty', 'admin',
    'chair_ece', 'chair_cee', 'chair_arch', 'chair_mps', 'chair_af',
    'chair_econ', 'chair_mgt', 'chair_mkt', 'chair_eng', 'chair_pss',
    'chair_law', 'chair_bbt', 'chair_esm', 'chair_pharm', 'chair_dph'
  ));

CREATE INDEX IF NOT EXISTS idx_auth_sessions_email ON auth_sessions (email);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires_at ON auth_sessions (expires_at);

CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  custom_max_credits INTEGER
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS custom_max_credits INTEGER;

-- Idempotent upgrade for databases created before remembered-device sessions.
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS remember_device BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS student_draft_plans (
  student_id TEXT PRIMARY KEY,
  section_ids TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS advising_window_settings (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 1 AND 1440),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO advising_window_settings (id, duration_minutes)
VALUES (1, 30)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS student_advising_windows (
  student_email TEXT PRIMARY KEY,
  student_id TEXT NOT NULL DEFAULT '',
  advising_starts_at TIMESTAMPTZ,
  advising_duration_minutes INTEGER NOT NULL DEFAULT 30,
  advising_window_reset_at TIMESTAMPTZ,
  target_graduation_semesters INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS student_id TEXT NOT NULL DEFAULT '';
ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS advising_starts_at TIMESTAMPTZ;
ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS advising_duration_minutes INTEGER NOT NULL DEFAULT 30;
ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS advising_window_reset_at TIMESTAMPTZ;
ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS target_graduation_semesters INTEGER;
ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
