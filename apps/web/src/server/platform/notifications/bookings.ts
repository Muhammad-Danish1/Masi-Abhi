import { template } from './template';

/**
 * ⑤ Bookings. Params arrive formatted: `service` in the recipient's
 * language is not known here, so callers pass the service's English/Roman
 * name and times as "Itw 23 Nov, 10:00".
 */
export const BOOKING_NOTIFICATIONS = {
  'booking.job_offer': template<{ service: string; area: string; when: string; pay: string }>({
    pushChannel: 'jobs',
    critical: true,
    render: {
      'ur-Latn': ({ service, area, when, pay }) => ({
        title: `Naya kaam: ${service} — ${pay}`,
        body: `${area} · ${when}. Jaldi qabool karein!`,
      }),
      en: ({ service, area, when, pay }) => ({
        title: `New job: ${service} — ${pay}`,
        body: `${area} · ${when}. Accept it before someone else does!`,
      }),
      ur: ({ service, area, when, pay }) => ({
        title: `نیا کام: ${service} — ${pay}`,
        body: `${area} · ${when}۔ جلدی قبول کریں!`,
      }),
    },
  }),
  'booking.assigned': template<{ names: string; when: string }>({
    render: {
      'ur-Latn': ({ names, when }) => ({
        title: 'Masi mil gayi!',
        body: `${names} ${when} ko aap ke ghar aayengi.`,
      }),
      en: ({ names, when }) => ({
        title: 'Your masi is confirmed',
        body: `${names} will come to your home on ${when}.`,
      }),
      ur: ({ names, when }) => ({
        title: 'ماسی مل گئی!',
        body: `${names} ${when} کو آپ کے گھر آئیں گی۔`,
      }),
    },
  }),
  'booking.on_the_way': template<{ name: string; eta: string }>({
    render: {
      'ur-Latn': ({ name, eta }) => ({
        title: `${name} raaste mein hain`,
        body: `Taqreeban ${eta} minute mein pohanch jayengi. Start code tayyar rakhein.`,
      }),
      en: ({ name, eta }) => ({
        title: `${name} is on the way`,
        body: `About ${eta} minutes away. Keep your start code ready.`,
      }),
      ur: ({ name, eta }) => ({
        title: `${name} راستے میں ہیں`,
        body: `تقریباً ${eta} منٹ میں پہنچ جائیں گی۔ اسٹارٹ کوڈ تیار رکھیں۔`,
      }),
    },
  }),
  'booking.started': template<{ name: string }>({
    render: {
      'ur-Latn': ({ name }) => ({
        title: 'Kaam shuru',
        body: `${name} ne kaam shuru kar diya hai.`,
      }),
      en: ({ name }) => ({ title: 'Work started', body: `${name} has started working.` }),
      ur: ({ name }) => ({ title: 'کام شروع', body: `${name} نے کام شروع کر دیا ہے۔` }),
    },
  }),
  'booking.completed': template<{ reference: string }>({
    render: {
      'ur-Latn': ({ reference }) => ({
        title: 'Kaam mukammal',
        body: `Booking ${reference} mukammal ho gayi. Masi ko rating dein!`,
      }),
      en: ({ reference }) => ({
        title: 'Job complete',
        body: `Booking ${reference} is done. Rate your masi!`,
      }),
      ur: ({ reference }) => ({
        title: 'کام مکمل',
        body: `بکنگ ${reference} مکمل ہو گئی۔ ماسی کو ریٹنگ دیں!`,
      }),
    },
  }),
  'booking.cancelled_for_worker': template<{ when: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ when }) => ({
        title: 'Booking cancel ho gayi',
        body: `${when} wala kaam cancel ho gaya hai. Aap ko doosra kaam mil jayega.`,
      }),
      en: ({ when }) => ({
        title: 'Booking cancelled',
        body: `The job on ${when} was cancelled. You'll get other offers soon.`,
      }),
      ur: ({ when }) => ({
        title: 'بکنگ منسوخ ہو گئی',
        body: `${when} والا کام منسوخ ہو گیا ہے۔ آپ کو دوسرا کام مل جائے گا۔`,
      }),
    },
  }),
  'booking.cancelled_by_staff': template<{ reference: string; reason: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ reference, reason }) => ({
        title: `Booking ${reference} cancel`,
        body: `${reason}. Paise (agar diye the) wallet mein wapas aa gaye hain.`,
      }),
      en: ({ reference, reason }) => ({
        title: `Booking ${reference} cancelled`,
        body: `${reason}. Any amount you paid is back in your wallet.`,
      }),
      ur: ({ reference, reason }) => ({
        title: `بکنگ ${reference} منسوخ`,
        body: `${reason}۔ ادا کی گئی رقم والٹ میں واپس آ گئی ہے۔`,
      }),
    },
  }),
  'booking.worker_cancelled': template<{ name: string }>({
    render: {
      'ur-Latn': ({ name }) => ({
        title: `${name} nahi aa sakengi`,
        body: 'Fikar na karein — hum doosri masi dhoond rahe hain.',
      }),
      en: ({ name }) => ({
        title: `${name} can't make it`,
        body: "Don't worry — we're finding another masi for you.",
      }),
      ur: ({ name }) => ({
        title: `${name} نہیں آ سکیں گی`,
        body: 'فکر نہ کریں — ہم دوسری ماسی ڈھونڈ رہے ہیں۔',
      }),
    },
  }),
  'booking.no_show': template<{ name: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ name }) => ({
        title: 'Masi abhi tak nahi pohanchi',
        body: `${name} waqt par nahi aayin. Hum foran doosri masi bhej rahe hain.`,
      }),
      en: ({ name }) => ({
        title: "Your masi hasn't arrived",
        body: `${name} didn't arrive on time. We're sending another masi right away.`,
      }),
      ur: ({ name }) => ({
        title: 'ماسی ابھی تک نہیں پہنچی',
        body: `${name} وقت پر نہیں آئیں۔ ہم فوراً دوسری ماسی بھیج رہے ہیں۔`,
      }),
    },
  }),
  'booking.unfulfilled': template<{ reference: string }>({
    critical: true,
    sms: true,
    render: {
      'ur-Latn': ({ reference }) => ({
        title: 'Maazrat — masi nahi mili',
        body: `Booking ${reference} ke liye koi masi nahi mili. Poori raqam wapas kar di gayi hai.`,
      }),
      en: ({ reference }) => ({
        title: 'Sorry — no masi was available',
        body: `We couldn't find a masi for ${reference}. You have been refunded in full.`,
      }),
      ur: ({ reference }) => ({
        title: 'معذرت — ماسی نہیں ملی',
        body: `بکنگ ${reference} کے لیے کوئی ماسی نہیں ملی۔ پوری رقم واپس کر دی گئی ہے۔`,
      }),
    },
  }),
  'booking.extension_requested': template<{ minutes: string; pay: string }>({
    render: {
      'ur-Latn': ({ minutes, pay }) => ({
        title: 'Ghar wale mazeed waqt chahte hain',
        body: `${minutes} minute aur — aap ko ${pay} mazeed milenge.`,
      }),
      en: ({ minutes, pay }) => ({
        title: 'Extra time requested',
        body: `${minutes} more minutes — you'll earn ${pay} more.`,
      }),
      ur: ({ minutes, pay }) => ({
        title: 'گھر والے مزید وقت چاہتے ہیں',
        body: `${minutes} منٹ اور — آپ کو ${pay} مزید ملیں گے۔`,
      }),
    },
  }),
  'booking.extension_answered': template<{ name: string; accepted: string }>({
    render: {
      'ur-Latn': ({ name, accepted }) =>
        accepted === 'yes'
          ? { title: 'Mazeed waqt manzoor', body: `${name} mazeed waqt ruk jayengi.` }
          : { title: 'Mazeed waqt nahi', body: `${name} aaj mazeed nahi ruk saktin.` },
      en: ({ name, accepted }) =>
        accepted === 'yes'
          ? { title: 'Extra time accepted', body: `${name} will stay longer.` }
          : { title: 'Extra time declined', body: `${name} can't stay longer today.` },
      ur: ({ name, accepted }) =>
        accepted === 'yes'
          ? { title: 'مزید وقت منظور', body: `${name} مزید وقت رک جائیں گی۔` }
          : { title: 'مزید وقت نہیں', body: `${name} آج مزید نہیں رک سکتیں۔` },
    },
  }),
} as const;
