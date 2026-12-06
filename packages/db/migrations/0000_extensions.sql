-- PostGIS lives in the `extensions` schema, as on Supabase, so its reference
-- table (spatial_ref_sys) stays out of the public API schema. Connections set
-- search_path = public, extensions.
CREATE SCHEMA IF NOT EXISTS extensions;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
