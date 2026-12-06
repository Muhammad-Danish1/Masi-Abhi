CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" jsonb NOT NULL,
	"monthly_paisa" bigint NOT NULL,
	"yearly_paisa" bigint NOT NULL,
	"benefits" jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plans_code_check" CHECK ("plans"."code" in ('basic', 'plus', 'premium'))
);
--> statement-breakpoint
ALTER TABLE "plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "promo_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"description" text NOT NULL,
	"kind" text NOT NULL,
	"value" integer NOT NULL,
	"max_discount_paisa" bigint,
	"min_order_paisa" bigint DEFAULT 0 NOT NULL,
	"applies_to" text[] NOT NULL,
	"audience" text DEFAULT 'all' NOT NULL,
	"first_order_only" boolean DEFAULT false NOT NULL,
	"per_customer_limit" smallint DEFAULT 1 NOT NULL,
	"total_limit" integer,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"auto_apply_referred" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promo_codes_kind_check" CHECK ("promo_codes"."kind" in ('percent', 'fixed')),
	CONSTRAINT "promo_codes_audience_check" CHECK ("promo_codes"."audience" in ('all', 'new', 'referred')),
	CONSTRAINT "promo_codes_value_check" CHECK ("promo_codes"."value" > 0 and ("promo_codes"."kind" <> 'percent' or "promo_codes"."value" <= 10000))
);
--> statement-breakpoint
ALTER TABLE "promo_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "promo_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"promo_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"discount_paisa" bigint NOT NULL,
	"status" text DEFAULT 'reserved' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promo_redemptions_status_check" CHECK ("promo_redemptions"."status" in ('reserved', 'used', 'released'))
);
--> statement-breakpoint
ALTER TABLE "promo_redemptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "referrals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program" text NOT NULL,
	"referrer_id" uuid NOT NULL,
	"referee_id" uuid NOT NULL,
	"status" text DEFAULT 'joined' NOT NULL,
	"referrer_reward_paisa" bigint NOT NULL,
	"referee_reward_paisa" bigint NOT NULL,
	"qualified_at" timestamp with time zone,
	"rewarded_at" timestamp with time zone,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referrals_program_check" CHECK ("referrals"."program" in ('customer', 'saheli', 'baji')),
	CONSTRAINT "referrals_status_check" CHECK ("referrals"."status" in ('joined', 'qualified', 'rewarded', 'void'))
);
--> statement-breakpoint
ALTER TABLE "referrals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"period" text NOT NULL,
	"status" text DEFAULT 'incomplete' NOT NULL,
	"price_paisa" bigint NOT NULL,
	"current_period_start" date,
	"current_period_end" date,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"payment_method_id" uuid,
	"past_due_since" date,
	"substitute_month" text,
	"substitute_days_used" smallint DEFAULT 0 NOT NULL,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscriptions_period_check" CHECK ("subscriptions"."period" in ('monthly', 'yearly')),
	CONSTRAINT "subscriptions_status_check" CHECK ("subscriptions"."status" in ('incomplete', 'active', 'past_due', 'cancelled', 'expired'))
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "worker_advances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"kind" text DEFAULT 'advance' NOT NULL,
	"amount_paisa" bigint NOT NULL,
	"purpose" text NOT NULL,
	"installments" smallint NOT NULL,
	"recovered_paisa" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"first_due_on" date,
	"next_due_on" date,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"rejection_reason" text,
	"payout_id" uuid,
	"repaid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_advances_kind_check" CHECK ("worker_advances"."kind" in ('advance', 'claim_recovery')),
	CONSTRAINT "worker_advances_status_check" CHECK ("worker_advances"."status" in ('requested', 'approved', 'rejected', 'disbursed', 'repaying', 'repaid')),
	CONSTRAINT "worker_advances_installments_range" CHECK ("worker_advances"."installments" between 1 and 5),
	CONSTRAINT "worker_advances_amount_positive" CHECK ("worker_advances"."amount_paisa" > 0)
);
--> statement-breakpoint
ALTER TABLE "worker_advances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_promo_id_promo_codes_id_fk" FOREIGN KEY ("promo_id") REFERENCES "public"."promo_codes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referrer_id_users_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referee_id_users_id_fk" FOREIGN KEY ("referee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_payment_method_id_payment_methods_id_fk" FOREIGN KEY ("payment_method_id") REFERENCES "public"."payment_methods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_advances" ADD CONSTRAINT "worker_advances_worker_id_users_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_advances" ADD CONSTRAINT "worker_advances_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_advances" ADD CONSTRAINT "worker_advances_payout_id_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."payouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "plans_code_key" ON "plans" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "promo_codes_code_key" ON "promo_codes" USING btree ("code");--> statement-breakpoint
CREATE INDEX "promo_redemptions_promo_idx" ON "promo_redemptions" USING btree ("promo_id","status");--> statement-breakpoint
CREATE INDEX "promo_redemptions_customer_idx" ON "promo_redemptions" USING btree ("customer_id","promo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "promo_redemptions_subject_idx" ON "promo_redemptions" USING btree ("subject_id") WHERE "promo_redemptions"."status" <> 'released';--> statement-breakpoint
CREATE UNIQUE INDEX "referrals_referee_key" ON "referrals" USING btree ("program","referee_id");--> statement-breakpoint
CREATE INDEX "referrals_referrer_idx" ON "referrals" USING btree ("referrer_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "subscriptions_customer_idx" ON "subscriptions" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_one_live_idx" ON "subscriptions" USING btree ("customer_id") WHERE "subscriptions"."status" in ('active', 'past_due');--> statement-breakpoint
CREATE INDEX "subscriptions_renewal_idx" ON "subscriptions" USING btree ("current_period_end") WHERE "subscriptions"."status" in ('active', 'past_due');--> statement-breakpoint
CREATE INDEX "worker_advances_worker_idx" ON "worker_advances" USING btree ("worker_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "worker_advances_status_idx" ON "worker_advances" USING btree ("status","next_due_on");--> statement-breakpoint
CREATE UNIQUE INDEX "worker_advances_one_open_idx" ON "worker_advances" USING btree ("worker_id") WHERE "worker_advances"."kind" = 'advance' and "worker_advances"."status" in ('requested', 'approved', 'disbursed', 'repaying');--> statement-breakpoint
INSERT INTO "plans" ("code", "name", "monthly_paisa", "yearly_paisa", "benefits", "sort_order") VALUES
('basic', '{"ur-Latn": "Basic", "en": "Basic", "ur": "بیسک"}', 0, 0,
 '{"substituteDaysPerMonth": 0, "unlimitedReplacement": false, "deepCleanDiscountBps": 0, "freeDeepCleansPerMonth": 0, "prioritySupport": false, "accountManager": false, "insuranceCoverPaisa": 0}', 1),
('plus', '{"ur-Latn": "Plus", "en": "Plus", "ur": "پلس"}', 99900, 1019000,
 '{"substituteDaysPerMonth": 2, "unlimitedReplacement": true, "deepCleanDiscountBps": 1000, "freeDeepCleansPerMonth": 0, "prioritySupport": true, "accountManager": false, "insuranceCoverPaisa": 0}', 2),
('premium', '{"ur-Latn": "Premium", "en": "Premium", "ur": "پریمیم"}', 199900, 2039000,
 '{"substituteDaysPerMonth": 4, "unlimitedReplacement": true, "deepCleanDiscountBps": 1000, "freeDeepCleansPerMonth": 1, "prioritySupport": true, "accountManager": true, "insuranceCoverPaisa": 5000000}', 3);
