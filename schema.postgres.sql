-- Young ADMK Membership Registration & Digital ID Card Portal
-- PostgreSQL / Supabase Relational Schema

CREATE TABLE IF NOT EXISTS districts (
  id SERIAL PRIMARY KEY,
  name_en VARCHAR(120) NOT NULL UNIQUE,
  name_ta VARCHAR(120) NOT NULL,
  code VARCHAR(16),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS taluks (
  id SERIAL PRIMARY KEY,
  district_id INTEGER NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  name_en VARCHAR(120) NOT NULL,
  name_ta VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(district_id, name_en)
);

CREATE TABLE IF NOT EXISTS constituencies (
  id SERIAL PRIMARY KEY,
  district_id INTEGER NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  name_en VARCHAR(140) NOT NULL,
  name_ta VARCHAR(140) NOT NULL,
  ac_number INTEGER,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(district_id, name_en)
);

CREATE TABLE IF NOT EXISTS wards (
  id SERIAL PRIMARY KEY,
  district_id INTEGER NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  taluk_id INTEGER REFERENCES taluks(id) ON DELETE SET NULL,
  constituency_id INTEGER REFERENCES constituencies(id) ON DELETE SET NULL,
  ward_number VARCHAR(40) NOT NULL,
  town_village VARCHAR(140),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS id_sequences (
  seq_year INTEGER PRIMARY KEY,
  last_val INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS members (
  id SERIAL PRIMARY KEY,
  membership_id VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  date_of_birth DATE NOT NULL,
  age INTEGER NOT NULL,
  gender VARCHAR(32) NOT NULL,
  guardian_name VARCHAR(160) NOT NULL,
  mobile_number VARCHAR(20) UNIQUE,
  whatsapp_number VARCHAR(20) NOT NULL,
  email VARCHAR(160),
  photo_path VARCHAR(255),
  state VARCHAR(80) NOT NULL DEFAULT 'Tamil Nadu',
  district_id INTEGER REFERENCES districts(id) ON DELETE SET NULL,
  district_name VARCHAR(120) NOT NULL,
  taluk_id INTEGER REFERENCES taluks(id) ON DELETE SET NULL,
  taluk_name VARCHAR(120) NOT NULL,
  constituency_id INTEGER REFERENCES constituencies(id) ON DELETE SET NULL,
  constituency_name VARCHAR(140) NOT NULL,
  town_village VARCHAR(140) NOT NULL,
  ward_number VARCHAR(40) NOT NULL,
  full_address TEXT NOT NULL,
  pin_code VARCHAR(10) NOT NULL,
  occupation VARCHAR(120) NOT NULL,
  education VARCHAR(120),
  status VARCHAR(32) NOT NULL DEFAULT 'Registered',
  card_type VARCHAR(32) NOT NULL DEFAULT 'Registration-Issued',
  otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  consent_accepted BOOLEAN NOT NULL DEFAULT TRUE,
  registration_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admins (
  id SERIAL PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  role VARCHAR(40) NOT NULL DEFAULT 'super_admin',
  password_hash VARCHAR(255) NOT NULL,
  reset_token VARCHAR(128),
  reset_expires TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS otp_verifications (
  id SERIAL PRIMARY KEY,
  mobile_number VARCHAR(20) NOT NULL,
  otp_code VARCHAR(10) NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS eligibility_rules (
  id INTEGER PRIMARY KEY DEFAULT 1,
  min_age INTEGER NOT NULL DEFAULT 18,
  max_age INTEGER NOT NULL DEFAULT 40,
  require_otp BOOLEAN NOT NULL DEFAULT TRUE,
  allow_states TEXT NOT NULL DEFAULT 'Tamil Nadu,Puducherry',
  default_status VARCHAR(32) NOT NULL DEFAULT 'Registered',
  card_issuance_label VARCHAR(120) NOT NULL DEFAULT 'Registration-Issued Digital Card',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_activity_logs (
  id SERIAL PRIMARY KEY,
  admin_id INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  admin_username VARCHAR(80),
  action VARCHAR(80) NOT NULL,
  target_type VARCHAR(60),
  target_id VARCHAR(60),
  details TEXT,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
