CREATE TABLE "attendance_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"date" date NOT NULL,
	"scheduled_start" timestamp with time zone NOT NULL,
	"scheduled_end" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"start_code" text NOT NULL,
	"check_in_at" timestamp with time zone,
	"check_in_method" text,
	"check_in_distance_m" integer,
	"selfie_path" text,
	"check_out_at" timestamp with time zone,
	"late_minutes" integer DEFAULT 0 NOT NULL,
	"notice" jsonb,
	"tasks_done" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extra_work" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"leave_request_id" uuid,
	"substitute_booking_id" uuid,
	"late_alerted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_days_status_check" CHECK ("attendance_days"."status" in ('scheduled', 'present', 'late', 'absent', 'leave', 'holiday', 'substituted')),
	CONSTRAINT "attendance_days_check_in_method_check" CHECK ("attendance_days"."check_in_method" in ('tap', 'code', 'selfie'))
);
--> statement-breakpoint
ALTER TABLE "attendance_days" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bench_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"area_ids" uuid[] NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bench_schedules_weekday_range" CHECK ("bench_schedules"."weekday" between 1 and 7)
);
--> statement-breakpoint
ALTER TABLE "bench_schedules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bench_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"date" date NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"area_ids" uuid[] NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"declines" smallint DEFAULT 0 NOT NULL,
	"standby_paid" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bench_shifts_status_check" CHECK ("bench_shifts"."status" in ('scheduled', 'on_duty', 'used', 'missed', 'off'))
);
--> statement-breakpoint
ALTER TABLE "bench_shifts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "household_advances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"amount_paisa" bigint NOT NULL,
	"given_on" date NOT NULL,
	"method" text NOT NULL,
	"recovered_paisa" bigint DEFAULT 0 NOT NULL,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_advances_method_check" CHECK ("household_advances"."method" in ('cash', 'app')),
	CONSTRAINT "household_advances_amount_positive" CHECK ("household_advances"."amount_paisa" > 0),
	CONSTRAINT "household_advances_recovered_range" CHECK ("household_advances"."recovered_paisa" between 0 and "household_advances"."amount_paisa")
);
--> statement-breakpoint
ALTER TABLE "household_advances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "leave_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"dates" date[] NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"voice_path" text,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"paid_days" smallint DEFAULT 0 NOT NULL,
	"unpaid_days" smallint DEFAULT 0 NOT NULL,
	"deduction_paisa" bigint DEFAULT 0 NOT NULL,
	"substitute_requested" boolean DEFAULT false NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_requests_reason_check" CHECK ("leave_requests"."reason" in ('sick', 'wedding_funeral', 'home', 'other')),
	CONSTRAINT "leave_requests_kind_check" CHECK ("leave_requests"."kind" in ('planned', 'same_day')),
	CONSTRAINT "leave_requests_status_check" CHECK ("leave_requests"."status" in ('pending', 'approved', 'rejected', 'notified', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "leave_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "replacement_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"placement_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"details" text,
	"status" text DEFAULT 'open' NOT NULL,
	"under_guarantee" boolean NOT NULL,
	"sla_due_at" timestamp with time zone NOT NULL,
	"new_placement_id" uuid,
	"owner_id" uuid,
	"notes" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "replacement_requests_reason_check" CHECK ("replacement_requests"."reason" in ('worker_left', 'not_satisfied', 'absent_3_days')),
	CONSTRAINT "replacement_requests_status_check" CHECK ("replacement_requests"."status" in ('open', 'worker_contacted', 'shortlist_ready', 'trial_scheduled', 'fulfilled', 'resolved', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "replacement_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "salary_statements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"month" text NOT NULL,
	"salary_paisa" bigint NOT NULL,
	"base_paisa" bigint NOT NULL,
	"scheduled_days" smallint NOT NULL,
	"present_days" smallint NOT NULL,
	"paid_leave_days" smallint NOT NULL,
	"unpaid_leave_days" smallint NOT NULL,
	"absent_days" smallint NOT NULL,
	"deductions_paisa" bigint NOT NULL,
	"advance_recovery_paisa" bigint NOT NULL,
	"bonus_paisa" bigint DEFAULT 0 NOT NULL,
	"extras_paisa" bigint DEFAULT 0 NOT NULL,
	"net_paisa" bigint NOT NULL,
	"status" text DEFAULT 'due' NOT NULL,
	"due_on" date NOT NULL,
	"paid_at" timestamp with time zone,
	"payment_id" uuid,
	"reminded_at" timestamp with time zone,
	"overdue_alerted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "salary_statements_status_check" CHECK ("salary_statements"."status" in ('open', 'due', 'paid', 'paid_cash'))
);
--> statement-breakpoint
ALTER TABLE "salary_statements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_substitute_booking_id_bookings_id_fk" FOREIGN KEY ("substitute_booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bench_schedules" ADD CONSTRAINT "bench_schedules_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bench_shifts" ADD CONSTRAINT "bench_shifts_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_advances" ADD CONSTRAINT "household_advances_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_advances" ADD CONSTRAINT "household_advances_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replacement_requests" ADD CONSTRAINT "replacement_requests_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replacement_requests" ADD CONSTRAINT "replacement_requests_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replacement_requests" ADD CONSTRAINT "replacement_requests_new_placement_id_placements_id_fk" FOREIGN KEY ("new_placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replacement_requests" ADD CONSTRAINT "replacement_requests_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_statements" ADD CONSTRAINT "salary_statements_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_statements" ADD CONSTRAINT "salary_statements_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_statements" ADD CONSTRAINT "salary_statements_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_days_key" ON "attendance_days" USING btree ("placement_id","date");--> statement-breakpoint
CREATE INDEX "attendance_days_worker_idx" ON "attendance_days" USING btree ("worker_id","date");--> statement-breakpoint
CREATE INDEX "attendance_days_open_idx" ON "attendance_days" USING btree ("date","scheduled_start") WHERE "attendance_days"."status" = 'scheduled';--> statement-breakpoint
CREATE UNIQUE INDEX "bench_schedules_key" ON "bench_schedules" USING btree ("worker_id","weekday");--> statement-breakpoint
CREATE UNIQUE INDEX "bench_shifts_key" ON "bench_shifts" USING btree ("worker_id","date");--> statement-breakpoint
CREATE INDEX "bench_shifts_date_idx" ON "bench_shifts" USING btree ("date","status");--> statement-breakpoint
CREATE INDEX "household_advances_placement_idx" ON "household_advances" USING btree ("placement_id");--> statement-breakpoint
CREATE INDEX "leave_requests_placement_idx" ON "leave_requests" USING btree ("placement_id","created_at");--> statement-breakpoint
CREATE INDEX "leave_requests_pending_idx" ON "leave_requests" USING btree ("created_at") WHERE "leave_requests"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "replacement_requests_reference_key" ON "replacement_requests" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "replacement_requests_placement_idx" ON "replacement_requests" USING btree ("placement_id");--> statement-breakpoint
CREATE INDEX "replacement_requests_open_idx" ON "replacement_requests" USING btree ("sla_due_at") WHERE "replacement_requests"."status" not in ('fulfilled', 'resolved', 'cancelled');--> statement-breakpoint
CREATE UNIQUE INDEX "salary_statements_key" ON "salary_statements" USING btree ("placement_id","month");--> statement-breakpoint
CREATE INDEX "salary_statements_due_idx" ON "salary_statements" USING btree ("due_on") WHERE "salary_statements"."status" = 'due';