CREATE TABLE "blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"reason" text NOT NULL,
	"until" timestamp with time zone,
	"cancelled_bookings" integer DEFAULT 0 NOT NULL,
	"identifiers_blocked" boolean DEFAULT false NOT NULL,
	"notified" boolean DEFAULT false NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"lifted_by" uuid,
	"lifted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blocks_scope_check" CHECK ("blocks"."scope" in ('suspend', 'blacklist')),
	CONSTRAINT "blocks_reason_check" CHECK ("blocks"."reason" in ('harassment', 'fraud', 'theft', 'non_payment', 'fake_account', 'policy'))
);
--> statement-breakpoint
ALTER TABLE "blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fraud_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule_code" text NOT NULL,
	"subject_key" text NOT NULL,
	"subject_ids" uuid[] NOT NULL,
	"evidence" jsonb NOT NULL,
	"risk" integer NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"note" text,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fraud_flags_rule_code_check" CHECK ("fraud_flags"."rule_code" in ('phone_in_chat', 'shared_device', 'bypass_after_end', 'repeat_claims')),
	CONSTRAINT "fraud_flags_status_check" CHECK ("fraud_flags"."status" in ('open', 'investigating', 'dismissed', 'actioned'))
);
--> statement-breakpoint
ALTER TABLE "fraud_flags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fraud_rules" (
	"code" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fraud_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sos_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"booking_id" uuid,
	"placement_id" uuid,
	"other_party_id" uuid,
	"status" text DEFAULT 'active' NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy_m" double precision,
	"last_ping_at" timestamp with time zone NOT NULL,
	"contacts_notified" integer DEFAULT 0 NOT NULL,
	"user_safe_at" timestamp with time zone,
	"acknowledged_by" uuid,
	"acknowledged_at" timestamp with time zone,
	"outcome" text,
	"actions" jsonb,
	"report" text,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sos_alerts_role_check" CHECK ("sos_alerts"."role" in ('customer', 'worker', 'staff')),
	CONSTRAINT "sos_alerts_status_check" CHECK ("sos_alerts"."status" in ('active', 'acknowledged', 'resolved')),
	CONSTRAINT "sos_alerts_outcome_check" CHECK ("sos_alerts"."outcome" in ('false_alarm', 'real_safe', 'police_involved'))
);
--> statement-breakpoint
ALTER TABLE "sos_alerts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sos_pings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sos_id" uuid NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy_m" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sos_pings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ticket_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"author_id" uuid,
	"author_role" text,
	"body" text NOT NULL,
	"attachments" text[] DEFAULT '{}'::text[] NOT NULL,
	"internal" boolean DEFAULT false NOT NULL,
	"proposal" jsonb,
	"proposal_response" text,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_messages_proposal_response_check" CHECK ("ticket_messages"."proposal_response" in ('accepted', 'declined'))
);
--> statement-breakpoint
ALTER TABLE "ticket_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"raised_by" uuid NOT NULL,
	"raiser_role" text NOT NULL,
	"against_id" uuid,
	"booking_id" uuid,
	"placement_id" uuid,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"voice_path" text,
	"photo_paths" text[] DEFAULT '{}'::text[] NOT NULL,
	"claim_paisa" bigint,
	"confidential" boolean DEFAULT false NOT NULL,
	"block_requested" boolean DEFAULT false NOT NULL,
	"priority" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"stage" text DEFAULT 'report' NOT NULL,
	"team" text NOT NULL,
	"owner_id" uuid,
	"claim_approved_paisa" bigint,
	"claim_worker_share_paisa" bigint,
	"sos_id" uuid,
	"first_reply_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_raiser_role_check" CHECK ("tickets"."raiser_role" in ('customer', 'worker', 'staff')),
	CONSTRAINT "tickets_category_check" CHECK ("tickets"."category" in ('theft', 'damage', 'misbehaviour', 'poor_work', 'late_no_show', 'harassment', 'overwork', 'not_paid', 'false_accusation', 'unsafe_home', 'payment', 'refund', 'payout', 'other')),
	CONSTRAINT "tickets_priority_check" CHECK ("tickets"."priority" in ('low', 'medium', 'high', 'critical')),
	CONSTRAINT "tickets_status_check" CHECK ("tickets"."status" in ('open', 'in_review', 'waiting_on_user', 'resolved', 'closed')),
	CONSTRAINT "tickets_stage_check" CHECK ("tickets"."stage" in ('report', 'review', 'decision', 'payment')),
	CONSTRAINT "tickets_team_check" CHECK ("tickets"."team" in ('support', 'safety', 'finance'))
);
--> statement-breakpoint
ALTER TABLE "tickets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_lifted_by_users_id_fk" FOREIGN KEY ("lifted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_flags" ADD CONSTRAINT "fraud_flags_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sos_alerts" ADD CONSTRAINT "sos_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sos_alerts" ADD CONSTRAINT "sos_alerts_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sos_alerts" ADD CONSTRAINT "sos_alerts_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sos_alerts" ADD CONSTRAINT "sos_alerts_other_party_id_users_id_fk" FOREIGN KEY ("other_party_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sos_alerts" ADD CONSTRAINT "sos_alerts_acknowledged_by_users_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sos_alerts" ADD CONSTRAINT "sos_alerts_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sos_pings" ADD CONSTRAINT "sos_pings_sos_id_sos_alerts_id_fk" FOREIGN KEY ("sos_id") REFERENCES "public"."sos_alerts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_raised_by_users_id_fk" FOREIGN KEY ("raised_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_against_id_users_id_fk" FOREIGN KEY ("against_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blocks_user_idx" ON "blocks" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "blocks_one_live_key" ON "blocks" USING btree ("user_id") WHERE "blocks"."lifted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "fraud_flags_live_key" ON "fraud_flags" USING btree ("rule_code","subject_key") WHERE "fraud_flags"."status" in ('open', 'investigating');--> statement-breakpoint
CREATE INDEX "fraud_flags_status_idx" ON "fraud_flags" USING btree ("status","risk");--> statement-breakpoint
CREATE UNIQUE INDEX "sos_alerts_reference_key" ON "sos_alerts" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "sos_alerts_live_idx" ON "sos_alerts" USING btree ("created_at") WHERE "sos_alerts"."status" <> 'resolved';--> statement-breakpoint
CREATE UNIQUE INDEX "sos_alerts_one_live_key" ON "sos_alerts" USING btree ("user_id") WHERE "sos_alerts"."status" <> 'resolved';--> statement-breakpoint
CREATE INDEX "sos_pings_sos_idx" ON "sos_pings" USING btree ("sos_id","created_at");--> statement-breakpoint
CREATE INDEX "ticket_messages_ticket_idx" ON "ticket_messages" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_reference_key" ON "tickets" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "tickets_raised_by_idx" ON "tickets" USING btree ("raised_by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "tickets_queue_idx" ON "tickets" USING btree ("status","priority","created_at");--> statement-breakpoint
CREATE INDEX "tickets_against_idx" ON "tickets" USING btree ("against_id") WHERE "tickets"."against_id" is not null;