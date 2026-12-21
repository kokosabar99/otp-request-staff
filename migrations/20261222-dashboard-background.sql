-- Single shared dashboard background; only the backend may access media.
CREATE TABLE IF NOT EXISTS otp_dashboard.dashboard_background (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 media_id uuid,
 mime_type text CHECK (mime_type IN ('image/jpeg','image/png','image/gif','image/webp','video/mp4','video/webm')),
 file_name text,
 byte_size integer NOT NULL DEFAULT 0 CHECK (byte_size BETWEEN 0 AND 5242880),
 media_data bytea,
 opacity integer NOT NULL DEFAULT 65 CHECK (opacity BETWEEN 0 AND 100),
 brightness integer NOT NULL DEFAULT 85 CHECK (brightness BETWEEN 25 AND 120),
 CHECK ((media_id IS NULL AND mime_type IS NULL AND file_name IS NULL AND byte_size=0 AND media_data IS NULL)
   OR (media_id IS NOT NULL AND mime_type IS NOT NULL AND file_name IS NOT NULL AND byte_size>0 AND media_data IS NOT NULL AND octet_length(media_data)=byte_size))
);
ALTER TABLE otp_dashboard.dashboard_background ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE otp_dashboard.dashboard_background FROM PUBLIC;
REVOKE ALL ON TABLE otp_dashboard.dashboard_background FROM anon, authenticated;
