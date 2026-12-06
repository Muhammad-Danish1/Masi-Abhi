CREATE TABLE "agreements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"version" smallint NOT NULL,
	"terms" jsonb NOT NULL,
	"pdf_paths" jsonb,
	"status" text DEFAULT 'draft' NOT NULL,
	"customer_signed_at" timestamp with time zone,
	"worker_signed_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agreements_status_check" CHECK ("agreements"."status" in ('draft', 'partially_signed', 'signed', 'void'))
);
--> statement-breakpoint
ALTER TABLE "agreements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "follow_up_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"milestone" text NOT NULL,
	"party" text NOT NULL,
	"due_on" date NOT NULL,
	"status" text DEFAULT 'due' NOT NULL,
	"outcome" text,
	"notes" text,
	"done_by" uuid,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follow_up_calls_milestone_check" CHECK ("follow_up_calls"."milestone" in ('day30', 'day60', 'day90', 'welfare')),
	CONSTRAINT "follow_up_calls_party_check" CHECK ("follow_up_calls"."party" in ('customer', 'worker')),
	CONSTRAINT "follow_up_calls_status_check" CHECK ("follow_up_calls"."status" in ('due', 'done', 'missed')),
	CONSTRAINT "follow_up_calls_outcome_check" CHECK ("follow_up_calls"."outcome" in ('ok', 'issue'))
);
--> statement-breakpoint
ALTER TABLE "follow_up_calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"inviter_id" uuid NOT NULL,
	"invitee_phone" text NOT NULL,
	"invitee_name" text NOT NULL,
	"placement_id" uuid,
	"details" jsonb,
	"status" text DEFAULT 'sent' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_by" uuid,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invites_kind_check" CHECK ("invites"."kind" in ('bring_own', 'baji')),
	CONSTRAINT "invites_status_check" CHECK ("invites"."status" in ('sent', 'accepted', 'expired', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "otp_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"party" text,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "otp_challenges_purpose_check" CHECK ("otp_challenges"."purpose" in ('agreement_sign')),
	CONSTRAINT "otp_challenges_party_check" CHECK ("otp_challenges"."party" in ('customer', 'worker'))
);
--> statement-breakpoint
ALTER TABLE "otp_challenges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "placement_fees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"installment" smallint NOT NULL,
	"amount_paisa" bigint NOT NULL,
	"due_on" date,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"payment_id" uuid,
	"paid_at" timestamp with time zone,
	"waive_reason" text,
	"moved_to_placement_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "placement_fees_status_check" CHECK ("placement_fees"."status" in ('scheduled', 'due', 'paid', 'waived', 'moved')),
	CONSTRAINT "placement_fees_installment_range" CHECK ("placement_fees"."installment" between 1 and 2)
);
--> statement-breakpoint
ALTER TABLE "placement_fees" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "placements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"kind" text DEFAULT 'new' NOT NULL,
	"status" text NOT NULL,
	"source" text DEFAULT 'app' NOT NULL,
	"customer_id" uuid NOT NULL,
	"address_id" uuid NOT NULL,
	"area_id" uuid,
	"service_id" uuid,
	"worker_id" uuid,
	"work_type" text NOT NULL,
	"tasks" text[] NOT NULL,
	"weekdays" smallint[] NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"start_date" date NOT NULL,
	"preferences" jsonb NOT NULL,
	"required_level" smallint NOT NULL,
	"salary_paisa" bigint NOT NULL,
	"salary_breakdown" jsonb,
	"notes" text,
	"hiring_manager_id" uuid,
	"shortlist_due_at" timestamp with time zone,
	"shortlist_sent_at" timestamp with time zone,
	"shortlist_message" text,
	"sla_alerted_at" timestamp with time zone,
	"sla_breached_at" timestamp with time zone,
	"delayed_until" timestamp with time zone,
	"delay_message" text,
	"delay_suggestions" jsonb,
	"replaces_placement_id" uuid,
	"activated_at" timestamp with time zone,
	"started_on" date,
	"guarantee_until" date,
	"ended_on" date,
	"end_reason" text,
	"ended_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "placements_kind_check" CHECK ("placements"."kind" in ('new', 'replacement', 'bring_own')),
	CONSTRAINT "placements_status_check" CHECK ("placements"."status" in ('requested', 'shortlist_sent', 'trial_scheduled', 'trial_completed', 'invited', 'verifying', 'agreement_pending', 'active', 'ended', 'cancelled')),
	CONSTRAINT "placements_source_check" CHECK ("placements"."source" in ('app', 'whatsapp', 'call', 'crm')),
	CONSTRAINT "placements_work_type_check" CHECK ("placements"."work_type" in ('part_time', 'full_day', 'live_in')),
	CONSTRAINT "placements_end_reason_check" CHECK ("placements"."end_reason" in ('customer_ended', 'worker_left', 'not_satisfied', 'replaced', 'other')),
	CONSTRAINT "placements_required_level_range" CHECK ("placements"."required_level" between 1 and 3)
);
--> statement-breakpoint
ALTER TABLE "placements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "police_registrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"police_station" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"due_by" date NOT NULL,
	"reference_no" text,
	"notes" text,
	"filed_by" uuid,
	"filed_at" timestamp with time zone,
	"registered_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "police_registrations_status_check" CHECK ("police_registrations"."status" in ('pending', 'filed', 'registered', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "police_registrations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "shortlist_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"match_score" smallint NOT NULL,
	"distance_m" integer,
	"consent" text DEFAULT 'asked' NOT NULL,
	"note" text,
	"rank" smallint,
	"sent_at" timestamp with time zone,
	"customer_action" text,
	"action_at" timestamp with time zone,
	"added_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shortlist_candidates_consent_check" CHECK ("shortlist_candidates"."consent" in ('asked', 'agreed', 'declined', 'unavailable')),
	CONSTRAINT "shortlist_candidates_customer_action_check" CHECK ("shortlist_candidates"."customer_action" in ('trial_booked', 'passed', 'hired')),
	CONSTRAINT "shortlist_candidates_match_score_range" CHECK ("shortlist_candidates"."match_score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "shortlist_candidates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "requested_worker_id" uuid;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_calls" ADD CONSTRAINT "follow_up_calls_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_calls" ADD CONSTRAINT "follow_up_calls_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_inviter_id_users_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "otp_challenges" ADD CONSTRAINT "otp_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placement_fees" ADD CONSTRAINT "placement_fees_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placement_fees" ADD CONSTRAINT "placement_fees_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placement_fees" ADD CONSTRAINT "placement_fees_moved_to_placement_id_placements_id_fk" FOREIGN KEY ("moved_to_placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_address_id_addresses_id_fk" FOREIGN KEY ("address_id") REFERENCES "public"."addresses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_hiring_manager_id_users_id_fk" FOREIGN KEY ("hiring_manager_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_replaces_placement_id_placements_id_fk" FOREIGN KEY ("replaces_placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_ended_by_users_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "police_registrations" ADD CONSTRAINT "police_registrations_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "police_registrations" ADD CONSTRAINT "police_registrations_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "police_registrations" ADD CONSTRAINT "police_registrations_filed_by_users_id_fk" FOREIGN KEY ("filed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shortlist_candidates" ADD CONSTRAINT "shortlist_candidates_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shortlist_candidates" ADD CONSTRAINT "shortlist_candidates_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shortlist_candidates" ADD CONSTRAINT "shortlist_candidates_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agreements_version_key" ON "agreements" USING btree ("placement_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "follow_up_calls_key" ON "follow_up_calls" USING btree ("placement_id","milestone","party","due_on");--> statement-breakpoint
CREATE INDEX "follow_up_calls_due_idx" ON "follow_up_calls" USING btree ("status","due_on");--> statement-breakpoint
CREATE UNIQUE INDEX "invites_code_key" ON "invites" USING btree ("code");--> statement-breakpoint
CREATE INDEX "invites_phone_idx" ON "invites" USING btree ("invitee_phone","status");--> statement-breakpoint
CREATE INDEX "invites_inviter_idx" ON "invites" USING btree ("inviter_id","created_at");--> statement-breakpoint
CREATE INDEX "otp_challenges_subject_idx" ON "otp_challenges" USING btree ("user_id","purpose","subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX "placement_fees_installment_key" ON "placement_fees" USING btree ("placement_id","installment");--> statement-breakpoint
CREATE INDEX "placement_fees_due_idx" ON "placement_fees" USING btree ("due_on") WHERE "placement_fees"."status" in ('scheduled', 'due');--> statement-breakpoint
CREATE UNIQUE INDEX "placements_reference_key" ON "placements" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "placements_customer_idx" ON "placements" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX "placements_status_idx" ON "placements" USING btree ("status","shortlist_due_at");--> statement-breakpoint
CREATE INDEX "placements_worker_idx" ON "placements" USING btree ("worker_id","status") WHERE "placements"."worker_id" is not null;--> statement-breakpoint
CREATE INDEX "placements_hiring_manager_idx" ON "placements" USING btree ("hiring_manager_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "police_registrations_placement_key" ON "police_registrations" USING btree ("placement_id");--> statement-breakpoint
CREATE INDEX "police_registrations_open_idx" ON "police_registrations" USING btree ("due_by") WHERE "police_registrations"."status" in ('pending', 'filed');--> statement-breakpoint
CREATE UNIQUE INDEX "shortlist_candidates_key" ON "shortlist_candidates" USING btree ("placement_id","worker_id");--> statement-breakpoint
CREATE INDEX "shortlist_candidates_worker_idx" ON "shortlist_candidates" USING btree ("worker_id","consent");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_requested_worker_id_users_id_fk" FOREIGN KEY ("requested_worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;