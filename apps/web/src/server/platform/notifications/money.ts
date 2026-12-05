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
} as const;
