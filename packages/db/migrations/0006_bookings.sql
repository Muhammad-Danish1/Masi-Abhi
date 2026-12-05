CREATE TABLE "booking_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'assigned' NOT NULL,
	"pay_paisa" bigint NOT NULL,
	"eta_minutes" smallint,
	"assigned_at" timestamp with time zone NOT NULL,
	"en_route_at" timestamp with time zone,
	"check_in_at" timestamp with time zone,
	"check_in_method" text,
	"check_in_distance_m" integer,
	"selfie_path" text,
	"check_out_at" timestamp with time zone,
	"cash_received" boolean,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"assigned_by" uuid,
	CONSTRAINT "booking_assignments_role_check" CHECK ("booking_assignments"."role" in ('lead', 'helper')),
	CONSTRAINT "booking_assignments_status_check" CHECK ("booking_assignments"."status" in ('assigned', 'en_route', 'arrived', 'working', 'completed', 'cancelled', 'no_show')),
	CONSTRAINT "booking_assignments_check_in_method_check" CHECK ("booking_assignments"."check_in_method" in ('tap', 'code', 'selfie'))
);
--> statement-breakpoint
ALTER TABLE "booking_assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "booking_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"type" text NOT NULL,
	"actor_id" uuid,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "booking_events_type_check" CHECK ("booking_events"."type" in ('created', 'paid', 'searching', 'offered', 'accepted', 'declined', 'assigned', 'en_route', 'arrived', 'task_done', 'extension_requested', 'extension_accepted', 'extension_declined', 'checked_out', 'completed', 'cash_received', 'cash_confirmed', 'worker_cancelled', 'no_show', 'cancelled', 'unfulfilled', 'rated'))
);
--> statement-breakpoint
ALTER TABLE "booking_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "booking_extensions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"minutes" integer NOT NULL,
	"price_paisa" bigint NOT NULL,
	"pay_paisa" bigint NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"responded_at" timestamp with time zone,
	"responded_by" uuid,
	CONSTRAINT "booking_extensions_status_check" CHECK ("booking_extensions"."status" in ('requested', 'accepted', 'declined'))
);
--> statement-breakpoint
ALTER TABLE "booking_extensions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "booking_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"package_id" uuid,
	"name" jsonb NOT NULL,
	"quantity" smallint DEFAULT 1 NOT NULL,
	"unit_price_paisa" bigint NOT NULL,
	"price_paisa" bigint NOT NULL,
	"pay_each_paisa" bigint DEFAULT 0 NOT NULL,
	"pay_shared_paisa" bigint DEFAULT 0 NOT NULL,
	"is_addon" boolean DEFAULT false NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "booking_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"task" text,
	"label" jsonb NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" uuid
);
--> statement-breakpoint
ALTER TABLE "booking_tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"kind" text NOT NULL,
	"mode" text DEFAULT 'scheduled' NOT NULL,
	"status" text DEFAULT 'pending_payment' NOT NULL,
	"source" text DEFAULT 'app' NOT NULL,
	"customer_id" uuid NOT NULL,
	"address_id" uuid,
	"address_text" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"location" geography(point, 4326) GENERATED ALWAYS AS (extensions.st_setsrid(extensions.st_makepoint("bookings"."lng", "bookings"."lat"), 4326)::extensions.geography) STORED NOT NULL,
	"area_id" uuid,
	"placement_id" uuid,
	"service_id" uuid NOT NULL,
	"package_id" uuid,
	"workers_required" smallint DEFAULT 1 NOT NULL,
	"scheduled_start" timestamp with time zone NOT NULL,
	"duration_minutes" integer NOT NULL,
	"instructions" text,
	"items_paisa" bigint NOT NULL,
	"multiplier_bps" integer DEFAULT 10000 NOT NULL,
	"surcharge_paisa" bigint DEFAULT 0 NOT NULL,
	"subtotal_paisa" bigint NOT NULL,
	"platform_fee_paisa" bigint DEFAULT 0 NOT NULL,
	"plan_discount_paisa" bigint DEFAULT 0 NOT NULL,
	"discount_paisa" bigint DEFAULT 0 NOT NULL,
	"total_paisa" bigint NOT NULL,
	"worker_pay_total_paisa" bigint NOT NULL,
	"extras_paisa" bigint DEFAULT 0 NOT NULL,
	"extras_pay_paisa" bigint DEFAULT 0 NOT NULL,
	"receivable_paisa" bigint DEFAULT 0 NOT NULL,
	"benefit" text,
	"promo_id" uuid,
	"payment_method" text NOT NULL,
	"payment_status" text DEFAULT 'unpaid' NOT NULL,
	"payment_id" uuid,
	"start_code" text NOT NULL,
	"extension_minutes" integer DEFAULT 0 NOT NULL,
	"auto_dispatch" boolean DEFAULT true NOT NULL,
	"dispatch_batch" smallint DEFAULT 0 NOT NULL,
	"searching_since" timestamp with time zone,
	"assigned_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cash_received_at" timestamp with time zone,
	"cash_confirmed_by_customer_at" timestamp with time zone,
	"cancelled_by" text,
	"cancel_reason" text,
	"cancelled_at" timestamp with time zone,
	"cancellation_fee_paisa" bigint DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_kind_check" CHECK ("bookings"."kind" in ('one_time', 'trial', 'substitute')),
	CONSTRAINT "bookings_mode_check" CHECK ("bookings"."mode" in ('instant', 'scheduled')),
	CONSTRAINT "bookings_status_check" CHECK ("bookings"."status" in ('pending_payment', 'searching', 'assigned', 'en_route', 'in_progress', 'completed', 'cancelled', 'unfulfilled')),
	CONSTRAINT "bookings_source_check" CHECK ("bookings"."source" in ('app', 'whatsapp', 'call', 'crm')),
	CONSTRAINT "bookings_benefit_check" CHECK ("bookings"."benefit" in ('deep_clean_discount', 'free_deep_clean', 'substitute_quota', 'replacement_guarantee')),
	CONSTRAINT "bookings_payment_method_check" CHECK ("bookings"."payment_method" in ('jazzcash', 'easypaisa', 'card', 'wallet', 'cash')),
	CONSTRAINT "bookings_payment_status_check" CHECK ("bookings"."payment_status" in ('unpaid', 'paid', 'refunded', 'partially_refunded', 'cash_due', 'cash_paid', 'free')),
	CONSTRAINT "bookings_cancelled_by_check" CHECK ("bookings"."cancelled_by" in ('customer', 'worker', 'staff', 'system')),
	CONSTRAINT "bookings_workers_required_range" CHECK ("bookings"."workers_required" between 1 and 6)
);
--> statement-breakpoint
ALTER TABLE "bookings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "favourites" (
	"customer_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favourites_customer_id_worker_id_pk" PRIMARY KEY("customer_id","worker_id")
);
--> statement-breakpoint
ALTER TABLE "favourites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "job_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"batch" smallint NOT NULL,
	"pay_paisa" bigint NOT NULL,
	"distance_m" integer,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decline_reason" text,
	"responded_at" timestamp with time zone,
	"sent_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_offers_status_check" CHECK ("job_offers"."status" in ('pending', 'accepted', 'declined', 'expired', 'withdrawn')),
	CONSTRAINT "job_offers_decline_reason_check" CHECK ("job_offers"."decline_reason" in ('too_far', 'busy', 'timing', 'low_pay', 'other'))
);
--> statement-breakpoint
ALTER TABLE "job_offers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "location_pings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"booking_id" uuid,
	"sos_id" uuid,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy_m" double precision,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "location_pings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ratings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid,
	"placement_id" uuid,
	"direction" text NOT NULL,
	"rater_id" uuid NOT NULL,
	"ratee_id" uuid NOT NULL,
	"stars" smallint NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"comment" text,
	"tip_paisa" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ratings_direction_check" CHECK ("ratings"."direction" in ('customer_to_worker', 'worker_to_customer')),
	CONSTRAINT "ratings_stars_range" CHECK ("ratings"."stars" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "ratings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_blocks" (
	"blocker_id" uuid NOT NULL,
	"blocked_id" uuid NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_blocks_blocker_id_blocked_id_pk" PRIMARY KEY("blocker_id","blocked_id")
);
--> statement-breakpoint
ALTER TABLE "user_blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "rating_total" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "rating_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD COLUMN "offers_received" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD COLUMN "offers_accepted" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD COLUMN "reliability_strikes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_assignments" ADD CONSTRAINT "booking_assignments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_assignments" ADD CONSTRAINT "booking_assignments_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_assignments" ADD CONSTRAINT "booking_assignments_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_events" ADD CONSTRAINT "booking_events_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_events" ADD CONSTRAINT "booking_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_extensions" ADD CONSTRAINT "booking_extensions_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_extensions" ADD CONSTRAINT "booking_extensions_responded_by_users_id_fk" FOREIGN KEY ("responded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_items" ADD CONSTRAINT "booking_items_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_items" ADD CONSTRAINT "booking_items_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_tasks" ADD CONSTRAINT "booking_tasks_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_tasks" ADD CONSTRAINT "booking_tasks_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_address_id_addresses_id_fk" FOREIGN KEY ("address_id") REFERENCES "public"."addresses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_promo_id_promo_codes_id_fk" FOREIGN KEY ("promo_id") REFERENCES "public"."promo_codes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favourites" ADD CONSTRAINT "favourites_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favourites" ADD CONSTRAINT "favourites_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_offers" ADD CONSTRAINT "job_offers_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_offers" ADD CONSTRAINT "job_offers_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_offers" ADD CONSTRAINT "job_offers_sent_by_users_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_pings" ADD CONSTRAINT "location_pings_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_pings" ADD CONSTRAINT "location_pings_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_rater_id_users_id_fk" FOREIGN KEY ("rater_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_ratee_id_users_id_fk" FOREIGN KEY ("ratee_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocker_id_users_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocked_id_users_id_fk" FOREIGN KEY ("blocked_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_assignments_booking_idx" ON "booking_assignments" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "booking_assignments_worker_idx" ON "booking_assignments" USING btree ("worker_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_assignments_active_key" ON "booking_assignments" USING btree ("booking_id","worker_id") WHERE "booking_assignments"."status" not in ('cancelled', 'no_show');--> statement-breakpoint
CREATE INDEX "booking_events_booking_idx" ON "booking_events" USING btree ("booking_id","at");--> statement-breakpoint
CREATE INDEX "booking_extensions_booking_idx" ON "booking_extensions" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_extensions_one_open_key" ON "booking_extensions" USING btree ("booking_id") WHERE "booking_extensions"."status" = 'requested';--> statement-breakpoint
CREATE INDEX "booking_items_booking_idx" ON "booking_items" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "booking_tasks_booking_idx" ON "booking_tasks" USING btree ("booking_id","sort");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_reference_key" ON "bookings" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "bookings_customer_idx" ON "bookings" USING btree ("customer_id","scheduled_start");--> statement-breakpoint
CREATE INDEX "bookings_status_idx" ON "bookings" USING btree ("status","scheduled_start");--> statement-breakpoint
CREATE INDEX "bookings_placement_idx" ON "bookings" USING btree ("placement_id") WHERE "bookings"."placement_id" is not null;--> statement-breakpoint
CREATE INDEX "favourites_worker_idx" ON "favourites" USING btree ("worker_id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_offers_booking_worker_key" ON "job_offers" USING btree ("booking_id","worker_id");--> statement-breakpoint
CREATE INDEX "job_offers_worker_idx" ON "job_offers" USING btree ("worker_id","status");--> statement-breakpoint
CREATE INDEX "job_offers_pending_idx" ON "job_offers" USING btree ("expires_at") WHERE "job_offers"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "location_pings_booking_idx" ON "location_pings" USING btree ("booking_id","at");--> statement-breakpoint
CREATE INDEX "location_pings_worker_idx" ON "location_pings" USING btree ("worker_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "ratings_booking_key" ON "ratings" USING btree ("booking_id","rater_id","ratee_id") WHERE "ratings"."booking_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ratings_placement_key" ON "ratings" USING btree ("placement_id","rater_id") WHERE "ratings"."placement_id" is not null;--> statement-breakpoint
CREATE INDEX "ratings_ratee_idx" ON "ratings" USING btree ("ratee_id","created_at");--> statement-breakpoint
CREATE INDEX "user_blocks_blocked_idx" ON "user_blocks" USING btree ("blocked_id");