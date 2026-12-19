import { schema } from '@masi/db';
import type { AppContext } from '../../src/server/context';

type L = { 'ur-Latn': string; en: string; ur: string };
const l = (urLatn: string, en: string, ur: string): L => ({ 'ur-Latn': urLatn, en, ur });

/** Live policies (c-legal, w-agreement) and help FAQs (c-help, w-help). */
export async function seedContent(
  ctx: AppContext,
  publishedBy: string,
  accepted: { customers: string[]; workers: string[] },
): Promise<void> {
  const { db } = ctx;
  const now = ctx.clock.now();
  const policies = await db
    .insert(schema.policyDocuments)
    .values([
      {
        kind: 'customer_terms',
        version: 1,
        status: 'live',
        publishedAt: now,
        publishedBy,
        content: l(
          "# Masi Abhi — Shara'it\n\n1. Masi Abhi verified masiyan se jorta hai.\n2. Monthly placement fee do qist mein — aadhi agreement pe, aadhi 30 din baad.\n3. 90 din replacement guarantee.\n4. Masi ki tankhwah seedha masi ko — Masi Abhi kabhi kami nahi leta.\n5. Bad-salooki ya harassment par account band ho sakta hai.",
          '# Masi Abhi — Terms\n\n1. Masi Abhi connects you with verified domestic workers.\n2. The monthly placement fee is paid in two instalments — half at agreement, half after 30 days.\n3. 90-day replacement guarantee.\n4. Salary goes directly to the worker — Masi Abhi never takes a cut.\n5. Abuse or harassment can lead to account suspension.',
          '# ماسی ابھی — شرائط\n\n۱۔ ماسی ابھی تصدیق شدہ ماسیوں سے جوڑتا ہے۔\n۲۔ پلیسمنٹ فیس دو قسطوں میں۔\n۳۔ ۹۰ دن ریپلیسمنٹ گارنٹی۔\n۴۔ تنخواہ سیدھی ماسی کو۔\n۵۔ بدسلوکی پر اکاؤنٹ بند ہو سکتا ہے۔',
        ),
      },
      {
        kind: 'privacy',
        version: 1,
        status: 'live',
        publishedAt: now,
        publishedBy,
        content: l(
          '# Privacy\n\nAap ka CNIC encrypted rehta hai. Phone number masi ko nahi dikhaya jata — calls masked hoti hain. Location sirf job ke dauran share hoti hai.',
          '# Privacy\n\nYour CNIC is stored encrypted. Your phone number is never shown to the worker — calls are masked. Location is shared only during a job.',
          '# پرائیویسی\n\nآپ کا شناختی کارڈ محفوظ رہتا ہے۔ کالز ماسکڈ ہوتی ہیں۔ لوکیشن صرف کام کے دوران۔',
        ),
      },
      {
        kind: 'worker_rules',
        version: 1,
        status: 'live',
        publishedAt: now,
        publishedBy,
        content: l(
          '# Masi ke usool\n\n1. Waqt pe pohnchein, selfie check-in karein.\n2. Ghar ki cheezon ki hifazat — chori par police case.\n3. Customer ka number ya ghar ki tasveer share na karein.\n4. Masla ho to SOS dabayein — hum foran madad karenge.',
          "# Worker rules\n\n1. Arrive on time and check in with a selfie.\n2. Respect the household — theft leads to a police case.\n3. Never share the customer's number or photos of the home.\n4. In trouble? Press SOS — we help immediately.",
          '# ماسی کے اصول\n\n۱۔ وقت پر پہنچیں۔\n۲۔ گھر کی چیزوں کی حفاظت۔\n۳۔ کسٹمر کا نمبر شیئر نہ کریں۔\n۴۔ مسئلہ ہو تو SOS دبائیں۔',
        ),
      },
    ])
    .returning({ id: schema.policyDocuments.id, kind: schema.policyDocuments.kind });

  // Seeded accounts already accepted the live policies at signup.
  const idOf = (kind: string) => policies.find((p) => p.kind === kind)!.id;
  await db
    .insert(schema.policyAcceptances)
    .values([
      ...accepted.customers.flatMap((userId) =>
        ['customer_terms', 'privacy'].map((kind) => ({ userId, documentId: idOf(kind) })),
      ),
      ...accepted.workers.flatMap((userId) =>
        ['worker_rules', 'privacy'].map((kind) => ({ userId, documentId: idOf(kind) })),
      ),
    ]);

  await db.insert(schema.faqs).values([
    {
      audience: 'customer',
      sort: 1,
      published: true,
      question: l(
        'Masi kaise verify hoti hai?',
        'How are workers verified?',
        'ماسی کی تصدیق کیسے ہوتی ہے؟',
      ),
      answer: l(
        'CNIC NADRA se, selfie face-match, guarantor aur references ki call, interview, aur Level 3 ke liye police certificate.',
        'CNIC via NADRA, selfie face match, guarantor and reference calls, an interview, and a police certificate for Level 3.',
        'شناختی کارڈ نادرا سے، سیلفی، گارنٹر اور ریفرنس، انٹرویو، اور لیول ۳ کے لیے پولیس سرٹیفکیٹ۔',
      ),
    },
    {
      audience: 'customer',
      sort: 2,
      published: true,
      question: l('Masi na aaye to?', 'What if my masi doesn’t come?', 'ماسی نہ آئے تو؟'),
      answer: l(
        'Attendance mein "nahi aayi" mark karein — hum substitute masi bhej dete hain. Plus/Premium mein substitute din muft hain.',
        'Mark her absent in attendance — we send a substitute. Plus/Premium include free substitute days.',
        'حاضری میں غیر حاضر لگائیں — ہم متبادل ماسی بھیج دیتے ہیں۔',
      ),
    },
    {
      audience: 'customer',
      sort: 3,
      published: true,
      question: l(
        'Paise kaise wapas milte hain?',
        'How do refunds work?',
        'رقم واپس کیسے ملتی ہے؟',
      ),
      answer: l(
        'Refund Masi Abhi wallet mein foran, ya JazzCash/Easypaisa mein 3–5 din mein.',
        'Refunds go to your Masi Abhi wallet instantly, or to JazzCash/Easypaisa in 3–5 days.',
        'رقم والٹ میں فوراً یا جاز کیش/ایزی پیسہ میں ۳ تا ۵ دن میں۔',
      ),
    },
    {
      audience: 'worker',
      sort: 1,
      published: true,
      question: l('Paise kab milte hain?', 'When do I get paid?', 'پیسے کب ملتے ہیں؟'),
      answer: l(
        'Har job ke baad kamai wallet mein. JazzCash/Easypaisa mein kabhi bhi nikal sakti hain.',
        'Earnings land in your wallet after each job. Withdraw to JazzCash/Easypaisa any time.',
        'ہر کام کے بعد کمائی والٹ میں۔ جب چاہیں نکالیں۔',
      ),
    },
    {
      audience: 'worker',
      sort: 2,
      published: true,
      question: l('Level kaise barhta hai?', 'How do I level up?', 'لیول کیسے بڑھتا ہے؟'),
      answer: l(
        'Level 2: guarantor aur references. Level 3: police certificate. Training complete karne se bonus milta hai.',
        'Level 2: guarantor and references. Level 3: police certificate. Finishing training earns a bonus.',
        'لیول ۲: گارنٹر اور ریفرنس۔ لیول ۳: پولیس سرٹیفکیٹ۔',
      ),
    },
  ]);
}
