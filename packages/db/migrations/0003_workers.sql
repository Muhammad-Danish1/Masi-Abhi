CREATE TABLE "fix_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"items" jsonb NOT NULL,
	"message" text,
	"voice" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fix_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "interviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"center_id" uuid,
	"scheduled_at" timestamp with time zone NOT NULL,
	"interviewer_id" uuid,
	"with_course_id" uuid,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"notes" text,
	"fare_paid_paisa" bigint DEFAULT 0 NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interviews_mode_check" CHECK ("interviews"."mode" in ('center', 'video')),
	CONSTRAINT "interviews_status_check" CHECK ("interviews"."status" in ('scheduled', 'completed', 'no_show', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "interviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "police_certificates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"source" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"police_station" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"eta" date,
	"issued_on" date,
	"valid_until" date,
	"document_id" uuid,
	"fee_paid_paisa" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "police_certificates_source_check" CHECK ("police_certificates"."source" in ('uploaded', 'arranged')),
	CONSTRAINT "police_certificates_status_check" CHECK ("police_certificates"."status" in ('requested', 'in_process', 'issued', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "police_certificates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "verification_checks" (
	"worker_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"result" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"performed_by" uuid,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verification_checks_worker_id_kind_pk" PRIMARY KEY("worker_id","kind"),
	CONSTRAINT "verification_checks_kind_check" CHECK ("verification_checks"."kind" in ('documents', 'nadra', 'face_match', 'age', 'guarantor', 'references', 'police', 'interview', 'training')),
	CONSTRAINT "verification_checks_status_check" CHECK ("verification_checks"."status" in ('pending', 'in_progress', 'passed', 'failed', 'waived'))
);
--> statement-breakpoint
ALTER TABLE "verification_checks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "worker_areas" (
	"worker_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	CONSTRAINT "worker_areas_worker_id_area_id_pk" PRIMARY KEY("worker_id","area_id")
);
--> statement-breakpoint
ALTER TABLE "worker_areas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "worker_availability" (
	"worker_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"block" text NOT NULL,
	"available" boolean NOT NULL,
	CONSTRAINT "worker_availability_worker_id_weekday_block_pk" PRIMARY KEY("worker_id","weekday","block"),
	CONSTRAINT "worker_availability_weekday_range" CHECK ("worker_availability"."weekday" between 1 and 7),
	CONSTRAINT "worker_availability_block_check" CHECK ("worker_availability"."block" in ('morning', 'afternoon', 'evening'))
);
--> statement-breakpoint
ALTER TABLE "worker_availability" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "worker_busy_dates" (
	"worker_id" uuid NOT NULL,
	"date" date NOT NULL,
	CONSTRAINT "worker_busy_dates_worker_id_date_pk" PRIMARY KEY("worker_id","date")
);
--> statement-breakpoint
ALTER TABLE "worker_busy_dates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "worker_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"relation" text NOT NULL,
	"phone" text NOT NULL,
	"cnic_ciphertext" text,
	"cnic_hash" text,
	"employer_area" text,
	"years" smallint,
	"call_status" text DEFAULT 'pending' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"notes" text,
	"recording_path" text,
	"verified_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_contacts_kind_check" CHECK ("worker_contacts"."kind" in ('guarantor', 'reference')),
	CONSTRAINT "worker_contacts_call_status_check" CHECK ("worker_contacts"."call_status" in ('pending', 'verified', 'positive', 'negative', 'unreachable'))
);
--> statement-breakpoint
ALTER TABLE "worker_contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "worker_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"path" text NOT NULL,
	"status" text DEFAULT 'uploaded' NOT NULL,
	"rejection_reason" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"superseded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_documents_kind_check" CHECK ("worker_documents"."kind" in ('cnic_front', 'cnic_back', 'selfie', 'photo', 'police_certificate', 'guarantor_cnic_front', 'guarantor_cnic_back')),
	CONSTRAINT "worker_documents_status_check" CHECK ("worker_documents"."status" in ('uploaded', 'accepted', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "worker_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "worker_households" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"label" text NOT NULL,
	"area_text" text,
	"weekdays" smallint[] NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "worker_households" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "worker_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"worker_number" text NOT NULL,
	"full_name" text NOT NULL,
	"date_of_birth" date NOT NULL,
	"home_address" text,
	"home_lat" double precision,
	"home_lng" double precision,
	"photo_path" text,
	"cnic_ciphertext" text,
	"cnic_hash" text,
	"cnic_last4" text,
	"skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"experience" text,
	"languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"work_types" text[] DEFAULT '{}'::text[] NOT NULL,
	"commute" text,
	"intro_audio_path" text,
	"intro_text" text,
	"service_radius_km" smallint DEFAULT 5 NOT NULL,
	"level" smallint DEFAULT 0 NOT NULL,
	"verification_status" text DEFAULT 'draft' NOT NULL,
	"source" text DEFAULT 'app' NOT NULL,
	"center_id" uuid,
	"referred_by" uuid,
	"referral_code" text NOT NULL,
	"submitted_at" timestamp with time zone,
	"review_started_at" timestamp with time zone,
	"approved_at" timestamp with time zone,
	"rejected_at" timestamp with time zone,
	"rejection_reason" text,
	"online" boolean DEFAULT false NOT NULL,
	"online_at" timestamp with time zone,
	"last_lat" double precision,
	"last_lng" double precision,
	"last_location" geography(point, 4326) GENERATED ALWAYS AS (extensions.st_setsrid(extensions.st_makepoint("worker_profiles"."last_lng", "worker_profiles"."last_lat"), 4326)::extensions.geography) STORED,
	"last_location_at" timestamp with time zone,
	"bench_enabled" boolean DEFAULT false NOT NULL,
	"rating_total" integer DEFAULT 0 NOT NULL,
	"rating_count" integer DEFAULT 0 NOT NULL,
	"jobs_completed" integer DEFAULT 0 NOT NULL,
	"attendance_rate_bps" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_profiles_verification_status_check" CHECK ("worker_profiles"."verification_status" in ('draft', 'submitted', 'in_review', 'needs_fix', 'approved', 'rejected', 'suspended')),
	CONSTRAINT "worker_profiles_source_check" CHECK ("worker_profiles"."source" in ('app', 'center', 'bring_own', 'referral')),
	CONSTRAINT "worker_profiles_level_range" CHECK ("worker_profiles"."level" between 0 and 3)
);
--> statement-breakpoint
ALTER TABLE "worker_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fix_requests" ADD CONSTRAINT "fix_requests_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fix_requests" ADD CONSTRAINT "fix_requests_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_center_id_centers_id_fk" FOREIGN KEY ("center_id") REFERENCES "public"."centers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_interviewer_id_users_id_fk" FOREIGN KEY ("interviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "police_certificates" ADD CONSTRAINT "police_certificates_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "police_certificates" ADD CONSTRAINT "police_certificates_document_id_worker_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."worker_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_checks" ADD CONSTRAINT "verification_checks_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_checks" ADD CONSTRAINT "verification_checks_performed_by_users_id_fk" FOREIGN KEY ("performed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_areas" ADD CONSTRAINT "worker_areas_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_areas" ADD CONSTRAINT "worker_areas_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_availability" ADD CONSTRAINT "worker_availability_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_busy_dates" ADD CONSTRAINT "worker_busy_dates_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_contacts" ADD CONSTRAINT "worker_contacts_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_contacts" ADD CONSTRAINT "worker_contacts_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_documents" ADD CONSTRAINT "worker_documents_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_documents" ADD CONSTRAINT "worker_documents_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_households" ADD CONSTRAINT "worker_households_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD CONSTRAINT "worker_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD CONSTRAINT "worker_profiles_center_id_centers_id_fk" FOREIGN KEY ("center_id") REFERENCES "public"."centers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD CONSTRAINT "worker_profiles_referred_by_users_id_fk" FOREIGN KEY ("referred_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fix_requests_worker_idx" ON "fix_requests" USING btree ("worker_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "interviews_worker_idx" ON "interviews" USING btree ("worker_id");--> statement-breakpoint
CREATE INDEX "interviews_slot_idx" ON "interviews" USING btree ("center_id","scheduled_at");--> statement-breakpoint
CREATE UNIQUE INDEX "interviews_one_scheduled_key" ON "interviews" USING btree ("worker_id") WHERE "interviews"."status" = 'scheduled';--> statement-breakpoint
CREATE UNIQUE INDEX "police_certificates_worker_key" ON "police_certificates" USING btree ("worker_id");--> statement-breakpoint
CREATE INDEX "worker_areas_area_idx" ON "worker_areas" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "worker_contacts_worker_idx" ON "worker_contacts" USING btree ("worker_id");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_contacts_one_guarantor_key" ON "worker_contacts" USING btree ("worker_id") WHERE "worker_contacts"."kind" = 'guarantor';--> statement-breakpoint
CREATE UNIQUE INDEX "worker_documents_current_key" ON "worker_documents" USING btree ("worker_id","kind") WHERE "worker_documents"."superseded_at" is null;--> statement-breakpoint
CREATE INDEX "worker_households_worker_idx" ON "worker_households" USING btree ("worker_id");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_profiles_number_key" ON "worker_profiles" USING btree ("worker_number");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_profiles_referral_code_key" ON "worker_profiles" USING btree ("referral_code");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_profiles_cnic_hash_key" ON "worker_profiles" USING btree ("cnic_hash");--> statement-breakpoint
CREATE INDEX "worker_profiles_status_idx" ON "worker_profiles" USING btree ("verification_status","submitted_at");--> statement-breakpoint
CREATE INDEX "worker_profiles_online_idx" ON "worker_profiles" USING gist ("last_location") WHERE "worker_profiles"."online";