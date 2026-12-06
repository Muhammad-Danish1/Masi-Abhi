import { template } from './template';

/** ⑥ Money: wallet, payouts, adjustments. Amounts arrive formatted ("Rs 1,500"). */
export const MONEY_NOTIFICATIONS = {
  'money.topup_done': template<{ amount: string }>({
    render: {
      'ur-Latn': ({ amount }) => ({
        title: 'Wallet mein paise aa gaye',
        body: `${amount} aap ke Masi Abhi wallet mein jama ho gaye.`,
      }),
      en: ({ amount }) => ({
        title: 'Wallet topped up',
        body: `${amount} was added to your Masi Abhi wallet.`,
      }),
      ur: ({ amount }) => ({
        title: 'والٹ میں پیسے آ گئے',
        body: `${amount} آپ کے ماسی ابھی والٹ میں جمع ہو گئے۔`,
      }),
    },
  }),
  'money.payout_paid': template<{ amount: string; account: string }>({
    critical: true,
    sms: true,
    render: {
      'ur-Latn': ({ amount, account }) => ({
        title: 'Paise bhej diye gaye',
        body: `${amount} aap ke ${account} mein bhej diye gaye hain.`,
      }),
      en: ({ amount, account }) => ({
        title: 'Withdrawal sent',
        body: `${amount} has been sent to your ${account}.`,
      }),
      ur: ({ amount, account }) => ({
        title: 'پیسے بھیج دیے گئے',
        body: `${amount} آپ کے ${account} میں بھیج دیے گئے ہیں۔`,
      }),
    },
  }),
  'money.payout_failed': template<{ amount: string }>({
    critical: true,
    sms: true,
    render: {
      'ur-Latn': ({ amount }) => ({
        title: 'Paise nahi bhej sake',
        body: `${amount} wapas aap ke wallet mein aa gaye. Account check kar ke dobara koshish karein.`,
      }),
      en: ({ amount }) => ({
        title: 'Withdrawal failed',
        body: `${amount} is back in your wallet. Check your account and try again.`,
      }),
      ur: ({ amount }) => ({
        title: 'پیسے نہیں بھیج سکے',
        body: `${amount} واپس آپ کے والٹ میں آ گئے۔ اکاؤنٹ چیک کر کے دوبارہ کوشش کریں۔`,
      }),
    },
  }),
  'money.payout_held': template<{ amount: string }>({
    render: {
      'ur-Latn': ({ amount }) => ({
        title: 'Withdrawal check ho rahi hai',
        body: `${amount} ki request team check kar rahi hai — 24 ghante mein jawab milega.`,
      }),
      en: ({ amount }) => ({
        title: 'Withdrawal under review',
        body: `Your ${amount} request is being reviewed — expect an answer within 24 hours.`,
      }),
      ur: ({ amount }) => ({
        title: 'رقم نکلوانے کی درخواست زیرِ غور ہے',
        body: `${amount} کی درخواست ٹیم چیک کر رہی ہے — 24 گھنٹے میں جواب ملے گا۔`,
      }),
    },
  }),
  'money.payout_rejected': template<{ amount: string; reason: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ amount, reason }) => ({
        title: 'Withdrawal manzoor nahi hui',
        body: `${amount} wallet mein wapas. Wajah: ${reason}`,
      }),
      en: ({ amount, reason }) => ({
        title: 'Withdrawal declined',
        body: `${amount} is back in your wallet. Reason: ${reason}`,
      }),
      ur: ({ amount, reason }) => ({
        title: 'رقم نکلوانے کی درخواست منظور نہیں ہوئی',
        body: `${amount} والٹ میں واپس۔ وجہ: ${reason}`,
      }),
    },
  }),
  'money.wallet_credited': template<{ amount: string; note: string }>({
    render: {
      'ur-Latn': ({ amount, note }) => ({ title: `${amount} wallet mein jama`, body: note }),
      en: ({ amount, note }) => ({ title: `${amount} added to your wallet`, body: note }),
      ur: ({ amount, note }) => ({ title: `${amount} والٹ میں جمع`, body: note }),
    },
  }),
  'money.wallet_debited': template<{ amount: string; note: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ amount, note }) => ({ title: `${amount} wallet se kaate gaye`, body: note }),
      en: ({ amount, note }) => ({ title: `${amount} deducted from your wallet`, body: note }),
      ur: ({ amount, note }) => ({ title: `${amount} والٹ سے کاٹے گئے`, body: note }),
    },
  }),
  'subscription.activated': template<{ plan: string; until: string }>({
    render: {
      'ur-Latn': ({ plan, until }) => ({
        title: `${plan} plan shuru ho gaya`,
        body: `Aap ke fayde ${until} tak hain. Auto-renew on hai.`,
      }),
      en: ({ plan, until }) => ({
        title: `${plan} is active`,
        body: `Your benefits run until ${until}. Auto-renew is on.`,
      }),
      ur: ({ plan, until }) => ({
        title: `${plan} پلان شروع ہو گیا`,
        body: `آپ کے فائدے ${until} تک ہیں۔ آٹو رینیو آن ہے۔`,
      }),
    },
  }),
  'subscription.renewal_failed': template<{ plan: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ plan }) => ({
        title: `${plan} renew nahi ho saka`,
        body: '3 din mein payment kar dein warna plan band ho jayega.',
      }),
      en: ({ plan }) => ({
        title: `${plan} renewal failed`,
        body: 'Pay within 3 days to keep your plan.',
      }),
      ur: ({ plan }) => ({
        title: `${plan} رینیو نہیں ہو سکا`,
        body: '3 دن میں ادائیگی کر دیں ورنہ پلان بند ہو جائے گا۔',
      }),
    },
  }),
  'subscription.ended': template<{ plan: string }>({
    render: {
      'ur-Latn': ({ plan }) => ({
        title: `${plan} khatam ho gaya`,
        body: 'Aap ab Basic plan par hain. Dobara lene ke liye Plans kholein.',
      }),
      en: ({ plan }) => ({
        title: `${plan} has ended`,
        body: "You're on Basic now. Open Plans to subscribe again.",
      }),
      ur: ({ plan }) => ({
        title: `${plan} ختم ہو گیا`,
        body: 'آپ اب بیسک پلان پر ہیں۔ دوبارہ لینے کے لیے پلانز کھولیں۔',
      }),
    },
  }),
  'referral.rewarded': template<{ amount: string; name: string }>({
    render: {
      'ur-Latn': ({ amount, name }) => ({
        title: `${amount} inaam mila!`,
        body: `${name} ki wajah se aap ke wallet mein ${amount} aa gaye.`,
      }),
      en: ({ amount, name }) => ({
        title: `You earned ${amount}!`,
        body: `${amount} was added to your wallet thanks to ${name}.`,
      }),
      ur: ({ amount, name }) => ({
        title: `${amount} انعام ملا!`,
        body: `${name} کی وجہ سے آپ کے والٹ میں ${amount} آ گئے۔`,
      }),
    },
  }),
  'advance.requested': template<{ amount: string }>({
    render: {
      'ur-Latn': ({ amount }) => ({
        title: 'Advance ki request mil gayi',
        body: `${amount} — 24 ghante mein jawab milega.`,
      }),
      en: ({ amount }) => ({
        title: 'Advance request received',
        body: `${amount} — you'll hear back within 24 hours.`,
      }),
      ur: ({ amount }) => ({
        title: 'ایڈوانس کی درخواست مل گئی',
        body: `${amount} — 24 گھنٹے میں جواب ملے گا۔`,
      }),
    },
  }),
  'advance.approved': template<{ amount: string; installments: string }>({
    critical: true,
    sms: true,
    render: {
      'ur-Latn': ({ amount, installments }) => ({
        title: 'Advance manzoor!',
        body: `${amount} aap ke account mein bhej diye. Wapsi ${installments} qiston mein, koi sood nahi.`,
      }),
      en: ({ amount, installments }) => ({
        title: 'Advance approved!',
        body: `${amount} is on its way. Repay in ${installments} instalments, no interest.`,
      }),
      ur: ({ amount, installments }) => ({
        title: 'ایڈوانس منظور!',
        body: `${amount} آپ کے اکاؤنٹ میں بھیج دیے۔ واپسی ${installments} قسطوں میں، کوئی سود نہیں۔`,
      }),
    },
  }),
  'advance.rejected': template<{ reason: string }>({
    render: {
      'ur-Latn': ({ reason }) => ({ title: 'Advance manzoor nahi hua', body: reason }),
      en: ({ reason }) => ({ title: 'Advance not approved', body: reason }),
      ur: ({ reason }) => ({ title: 'ایڈوانس منظور نہیں ہوا', body: reason }),
    },
  }),
} as const;
