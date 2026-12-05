import { template } from './template';

/** ④ After placement. Names arrive as first names; amounts as "Rs 4,500"; dates as "Pir, 24 Nov". */
export const PLACEMENT_NOTIFICATIONS = {
  'placement.late': template<{ name: string; minutes: string }>({
    render: {
      'ur-Latn': ({ name, minutes }) => ({
        title: `${name} abhi nahi pohanchi`,
        body: `${minutes} minute ho gaye. Hum us se rabta kar rahe hain.`,
      }),
      en: ({ name, minutes }) => ({
        title: `${name} hasn't arrived yet`,
        body: `She is ${minutes} minutes late. We're getting in touch with her.`,
      }),
      ur: ({ name, minutes }) => ({
        title: `${name} ابھی نہیں پہنچیں`,
        body: `${minutes} منٹ ہو گئے۔ ہم ان سے رابطہ کر رہے ہیں۔`,
      }),
    },
  }),
  'placement.no_show': template<{ name: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ name }) => ({
        title: `${name} aaj nahi aayi`,
        body: 'Substitute masi chahiye? Ek tap mein bhejein.',
      }),
      en: ({ name }) => ({
        title: `${name} didn't come today`,
        body: 'Need a substitute masi? Send one in a tap.',
      }),
      ur: ({ name }) => ({
        title: `${name} آج نہیں آئیں`,
        body: 'متبادل ماسی چاہیے؟ ایک ٹیپ میں بھیجیں۔',
      }),
    },
  }),
  'placement.notice': template<{ name: string; reason: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ name, reason }) => ({
        title: `${name} aaj nahi aa sakti`,
        body: `Wajah: ${reason}. Substitute masi chahiye?`,
      }),
      en: ({ name, reason }) => ({
        title: `${name} can't come today`,
        body: `Reason: ${reason}. Need a substitute masi?`,
      }),
      ur: ({ name, reason }) => ({
        title: `${name} آج نہیں آ سکتیں`,
        body: `وجہ: ${reason}۔ متبادل ماسی چاہیے؟`,
      }),
    },
  }),
  'placement.eta': template<{ name: string; eta: string }>({
    render: {
      'ur-Latn': ({ name, eta }) => ({
        title: `${name} late hain`,
        body: `Woh ${eta} tak pohanch jayengi.`,
      }),
      en: ({ name, eta }) => ({
        title: `${name} is running late`,
        body: `She'll arrive by ${eta}.`,
      }),
      ur: ({ name, eta }) => ({
        title: `${name} دیر سے آئیں گی`,
        body: `وہ ${eta} تک پہنچ جائیں گی۔`,
      }),
    },
  }),
  'placement.leave_requested': template<{ name: string; dates: string }>({
    render: {
      'ur-Latn': ({ name, dates }) => ({
        title: `${name} ne chutti maangi hai`,
        body: `${dates}. Manzoor ya na-manzoor karein.`,
      }),
      en: ({ name, dates }) => ({
        title: `${name} has asked for leave`,
        body: `${dates}. Please approve or decline.`,
      }),
      ur: ({ name, dates }) => ({
        title: `${name} نے چھٹی مانگی ہے`,
        body: `${dates}۔ منظور یا نامنظور کریں۔`,
      }),
    },
  }),
  'placement.leave_decided': template<{ household: string; approved: string }>({
    render: {
      'ur-Latn': ({ household, approved }) => ({
        title: approved === 'yes' ? 'Chutti manzoor' : 'Chutti na-manzoor',
        body:
          approved === 'yes'
            ? `${household} ne aap ki chutti manzoor kar di.`
            : `${household} ne chutti manzoor nahi ki. Zaroorat ho to helpline pe baat karein.`,
      }),
      en: ({ household, approved }) => ({
        title: approved === 'yes' ? 'Leave approved' : 'Leave declined',
        body:
          approved === 'yes'
            ? `${household} approved your leave.`
            : `${household} declined your leave. Call the helpline if you need help.`,
      }),
      ur: ({ household, approved }) => ({
        title: approved === 'yes' ? 'چھٹی منظور' : 'چھٹی نامنظور',
        body:
          approved === 'yes'
            ? `${household} نے آپ کی چھٹی منظور کر دی۔`
            : `${household} نے چھٹی منظور نہیں کی۔ ضرورت ہو تو ہیلپ لائن پر بات کریں۔`,
      }),
    },
  }),
  'placement.salary_due': template<{ name: string; amount: string; month: string }>({
    whatsapp: 'salary_due',
    critical: true,
    render: {
      'ur-Latn': ({ name, amount, month }) => ({
        title: `${name} ki ${month} ki tankhwah`,
        body: `${amount} ada karein — 5 tareekh tak.`,
      }),
      en: ({ name, amount, month }) => ({
        title: `${name}'s salary for ${month}`,
        body: `Please pay ${amount} by the 5th.`,
      }),
      ur: ({ name, amount, month }) => ({
        title: `${name} کی ${month} کی تنخواہ`,
        body: `${amount} ادا کریں — 5 تاریخ تک۔`,
      }),
    },
  }),
  'placement.salary_paid': template<{ household: string; amount: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ household, amount }) => ({
        title: 'Tankhwah aa gayi!',
        body: `${household} ne ${amount} aap ke wallet mein bhej diye.`,
      }),
      en: ({ household, amount }) => ({
        title: 'Salary received!',
        body: `${household} sent ${amount} to your wallet.`,
      }),
      ur: ({ household, amount }) => ({
        title: 'تنخواہ آ گئی!',
        body: `${household} نے ${amount} آپ کے والٹ میں بھیج دیے۔`,
      }),
    },
  }),
  'placement.salary_overdue': template<{ reference: string; month: string }>({
    render: {
      'ur-Latn': ({ reference, month }) => ({
        title: `${reference}: tankhwah baqi`,
        body: `${month} ki tankhwah 5 tareekh tak ada nahi hui. Ghar se rabta karein.`,
      }),
      en: ({ reference, month }) => ({
        title: `${reference}: salary overdue`,
        body: `The ${month} salary wasn't paid by the 5th. Please call the household.`,
      }),
      ur: ({ reference, month }) => ({
        title: `${reference}: تنخواہ باقی`,
        body: `${month} کی تنخواہ 5 تاریخ تک ادا نہیں ہوئی۔ گھر سے رابطہ کریں۔`,
      }),
    },
  }),
  'placement.substitute_offer': template<{ when: string; pay: string }>({
    pushChannel: 'jobs',
    render: {
      'ur-Latn': ({ when, pay }) => ({
        title: 'Bench: substitute ka kaam',
        body: `${when} · ${pay}. 15 minute mein haan karein.`,
      }),
      en: ({ when, pay }) => ({
        title: 'Bench: a substitute job',
        body: `${when} · ${pay}. Accept within 15 minutes.`,
      }),
      ur: ({ when, pay }) => ({
        title: 'بینچ: متبادل کا کام',
        body: `${when} · ${pay}۔ 15 منٹ میں ہاں کریں۔`,
      }),
    },
  }),
  'placement.substitute_unavailable': template<{ date: string }>({
    render: {
      'ur-Latn': ({ date }) => ({
        title: 'Substitute nahi mili',
        body: `${date} ke liye koi masi nahi mili. Paise wapas wallet mein.`,
      }),
      en: ({ date }) => ({
        title: 'No substitute found',
        body: `We couldn't find a masi for ${date}. You've been refunded to your wallet.`,
      }),
      ur: ({ date }) => ({
        title: 'متبادل نہیں ملی',
        body: `${date} کے لیے کوئی ماسی نہیں ملی۔ پیسے واپس والٹ میں۔`,
      }),
    },
  }),
  'placement.replacement_opened': template<{ reference: string; hours: string }>({
    render: {
      'ur-Latn': ({ reference, hours }) => ({
        title: 'Replacement request mil gayi',
        body: `${reference}: ${hours} ghante mein nayi masi ka intezam.`,
      }),
      en: ({ reference, hours }) => ({
        title: 'Replacement request received',
        body: `${reference}: we'll arrange a new masi within ${hours} hours.`,
      }),
      ur: ({ reference, hours }) => ({
        title: 'تبدیلی کی درخواست مل گئی',
        body: `${reference}: ${hours} گھنٹے میں نئی ماسی کا انتظام۔`,
      }),
    },
  }),
  'placement.ending': template<{ household: string; date: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ household, date }) => ({
        title: 'Kaam khatam ho raha hai',
        body: `${household} mein aap ka aakhri din ${date} hai. Tankhwah usi din tak ki milegi.`,
      }),
      en: ({ household, date }) => ({
        title: 'Your work is ending',
        body: `Your last day at ${household} is ${date}. You'll be paid up to that day.`,
      }),
      ur: ({ household, date }) => ({
        title: 'کام ختم ہو رہا ہے',
        body: `${household} میں آپ کا آخری دن ${date} ہے۔ تنخواہ اسی دن تک کی ملے گی۔`,
      }),
    },
  }),
  'placement.attendance_bonus': template<{ amount: string; month: string }>({
    render: {
      'ur-Latn': ({ amount, month }) => ({
        title: 'Shabash! Haazri bonus',
        body: `${month} mein ek bhi ghair-haazri nahi. ${amount} wallet mein.`,
      }),
      en: ({ amount, month }) => ({
        title: 'Well done! Attendance bonus',
        body: `Not a single absence in ${month}. ${amount} added to your wallet.`,
      }),
      ur: ({ amount, month }) => ({
        title: 'شاباش! حاضری بونس',
        body: `${month} میں ایک بھی غیر حاضری نہیں۔ ${amount} والٹ میں۔`,
      }),
    },
  }),
} as const;
