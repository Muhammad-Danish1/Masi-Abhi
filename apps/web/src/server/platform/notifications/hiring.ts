import { template } from './template';

/** ③ Monthly hiring. Names arrive as first names; amounts as "Rs 4,500"; dates as "Pir, 24 Nov". */
export const HIRING_NOTIFICATIONS = {
  'hiring.requested': template<{ manager: string }>({
    render: {
      'ur-Latn': ({ manager }) => ({
        title: 'Request mil gayi!',
        body: `${manager} 24 ghante mein 3 verified masiyon ki shortlist bhejegi.`,
      }),
      en: ({ manager }) => ({
        title: 'Request received',
        body: `${manager} will send you a shortlist of 3 verified masis within 24 hours.`,
      }),
      ur: ({ manager }) => ({
        title: 'درخواست مل گئی!',
        body: `${manager} 24 گھنٹے میں 3 تصدیق شدہ ماسیوں کی شارٹ لسٹ بھیجیں گی۔`,
      }),
    },
  }),
  'hiring.shortlist_ready': template<{ count: string }>({
    whatsapp: 'hiring_update',
    render: {
      'ur-Latn': ({ count }) => ({
        title: 'Shortlist tayyar hai',
        body: `${count} verified masiyan aap ki timing aur salary pe haan kar chuki hain. Dekhein aur trial book karein.`,
      }),
      en: ({ count }) => ({
        title: 'Your shortlist is ready',
        body: `${count} verified masis have agreed to your timing and salary. Take a look and book a trial.`,
      }),
      ur: ({ count }) => ({
        title: 'شارٹ لسٹ تیار ہے',
        body: `${count} تصدیق شدہ ماسیاں آپ کے وقت اور تنخواہ پر ہاں کر چکی ہیں۔ دیکھیں اور ٹرائل بک کریں۔`,
      }),
    },
  }),
  'hiring.shortlist_delayed': template<{ message: string }>({
    whatsapp: 'hiring_update',
    render: {
      'ur-Latn': ({ message }) => ({ title: 'Shortlist mein thori der', body: message }),
      en: ({ message }) => ({ title: 'Your shortlist is taking longer', body: message }),
      ur: ({ message }) => ({ title: 'شارٹ لسٹ میں تھوڑی دیر', body: message }),
    },
  }),
  'hiring.trial_offer': template<{ when: string; pay: string }>({
    pushChannel: 'jobs',
    critical: true,
    sms: true,
    render: {
      'ur-Latn': ({ when, pay }) => ({
        title: 'Monthly kaam ki offer!',
        body: `Ek ghar ne aap ko shortlist se chuna. Trial day ${when} — ${pay} aap ko milenge.`,
      }),
      en: ({ when, pay }) => ({
        title: 'Monthly job offer!',
        body: `A household chose you from their shortlist. Trial day ${when} — you earn ${pay}.`,
      }),
      ur: ({ when, pay }) => ({
        title: 'ماہانہ کام کی آفر!',
        body: `ایک گھر نے آپ کو شارٹ لسٹ سے چنا۔ ٹرائل ڈے ${when} — ${pay} آپ کو ملیں گے۔`,
      }),
    },
  }),
  'hiring.trial_unavailable': template<{ name: string }>({
    render: {
      'ur-Latn': ({ name }) => ({
        title: `${name} trial pe nahi aa sakengi`,
        body: 'Aap ke paise wallet mein wapas. Shortlist se doosri masi ka trial book karein.',
      }),
      en: ({ name }) => ({
        title: `${name} can't do the trial`,
        body: 'Your money is back in your wallet. Book a trial with another masi from your shortlist.',
      }),
      ur: ({ name }) => ({
        title: `${name} ٹرائل پر نہیں آ سکیں گی`,
        body: 'آپ کے پیسے والٹ میں واپس۔ شارٹ لسٹ سے دوسری ماسی کا ٹرائل بک کریں۔',
      }),
    },
  }),
  'hiring.trial_feedback': template<{ name: string }>({
    render: {
      'ur-Latn': ({ name }) => ({
        title: `${name} ka trial kaisa raha?`,
        body: 'Bataein — pasand aaye to aaj hi hire kar sakte hain.',
      }),
      en: ({ name }) => ({
        title: `How was ${name}'s trial?`,
        body: 'Tell us — if you liked her, you can hire her today.',
      }),
      ur: ({ name }) => ({
        title: `${name} کا ٹرائل کیسا رہا؟`,
        body: 'بتائیں — پسند آئے تو آج ہی رکھ سکتے ہیں۔',
      }),
    },
  }),
  'hiring.hired': template<{ household: string }>({
    critical: true,
    sms: true,
    render: {
      'ur-Latn': ({ household }) => ({
        title: 'Mubarak! Aap hire ho gayin',
        body: `${household} ne trial ke baad aap ko chuna. Agreement parh kar OTP se sign karein.`,
      }),
      en: ({ household }) => ({
        title: "Congratulations! You're hired",
        body: `${household} chose you after the trial. Read the agreement and sign it with the SMS code.`,
      }),
      ur: ({ household }) => ({
        title: 'مبارک ہو! آپ کو رکھ لیا گیا',
        body: `${household} نے ٹرائل کے بعد آپ کو چنا۔ معاہدہ پڑھ کر OTP سے سائن کریں۔`,
      }),
    },
  }),
  'hiring.sign_waiting': template<{ name: string }>({
    render: {
      'ur-Latn': ({ name }) => ({
        title: 'Agreement aap ke sign ka intezar',
        body: `${name} ne sign kar diya hai. Aap bhi OTP se sign karein.`,
      }),
      en: ({ name }) => ({
        title: 'The agreement is waiting for you',
        body: `${name} has signed. Sign it too with the SMS code.`,
      }),
      ur: ({ name }) => ({
        title: 'معاہدہ آپ کے دستخط کا منتظر',
        body: `${name} نے سائن کر دیا ہے۔ آپ بھی OTP سے سائن کریں۔`,
      }),
    },
  }),
  'hiring.active_customer': template<{ name: string; date: string }>({
    render: {
      'ur-Latn': ({ name, date }) => ({
        title: 'Mubarak ho!',
        body: `${name} ab aap ki masi hain. Pehla din ${date}.`,
      }),
      en: ({ name, date }) => ({
        title: 'Congratulations!',
        body: `${name} is now your masi. Her first day is ${date}.`,
      }),
      ur: ({ name, date }) => ({
        title: 'مبارک ہو!',
        body: `${name} اب آپ کی ماسی ہیں۔ پہلا دن ${date}۔`,
      }),
    },
  }),
  'hiring.active_worker': template<{ household: string; date: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ household, date }) => ({
        title: 'Agreement mukammal!',
        body: `${household} mein aap ka pehla din ${date}. Waqt pe pohanchein.`,
      }),
      en: ({ household, date }) => ({
        title: 'Agreement complete!',
        body: `Your first day at ${household} is ${date}. Be on time.`,
      }),
      ur: ({ household, date }) => ({
        title: 'معاہدہ مکمل!',
        body: `${household} میں آپ کا پہلا دن ${date}۔ وقت پر پہنچیں۔`,
      }),
    },
  }),
  'hiring.masi_joined': template<{ name: string }>({
    render: {
      'ur-Latn': ({ name }) => ({
        title: `${name} ne haan kar di`,
        body: 'Verification ke baad agreement sign karein — hum aap ko batayenge.',
      }),
      en: ({ name }) => ({
        title: `${name} accepted your invite`,
        body: "Once she is verified you can sign the agreement — we'll let you know.",
      }),
      ur: ({ name }) => ({
        title: `${name} نے ہاں کر دی`,
        body: 'تصدیق کے بعد معاہدہ سائن کریں — ہم آپ کو بتائیں گے۔',
      }),
    },
  }),
  'hiring.ready_to_sign': template<{ name: string }>({
    render: {
      'ur-Latn': ({ name }) => ({
        title: 'Agreement tayyar hai',
        body: `${name} verified ho gayi hain. Agreement sign karein aur fee ada karein.`,
      }),
      en: ({ name }) => ({
        title: 'The agreement is ready',
        body: `${name} is verified. Sign the agreement and pay the fee.`,
      }),
      ur: ({ name }) => ({
        title: 'معاہدہ تیار ہے',
        body: `${name} کی تصدیق ہو گئی۔ معاہدہ سائن کریں اور فیس ادا کریں۔`,
      }),
    },
  }),
  'hiring.baji_joined': template<{ household: string }>({
    render: {
      'ur-Latn': ({ household }) => ({
        title: `${household} ne join kar liya`,
        body: 'Agreement aap ki app mein hai — OTP se sign karein.',
      }),
      en: ({ household }) => ({
        title: `${household} joined Masi Abhi`,
        body: 'The agreement is in your app — sign it with the SMS code.',
      }),
      ur: ({ household }) => ({
        title: `${household} نے جوائن کر لیا`,
        body: 'معاہدہ آپ کی ایپ میں ہے — OTP سے سائن کریں۔',
      }),
    },
  }),
  'hiring.invite_bonus': template<{ amount: string; household: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ amount, household }) => ({
        title: `${amount} bonus!`,
        body: `${household} ab Masi Abhi pe hain. Bonus aap ke wallet mein.`,
      }),
      en: ({ amount, household }) => ({
        title: `${amount} bonus!`,
        body: `${household} is now on Masi Abhi. The bonus is in your wallet.`,
      }),
      ur: ({ amount, household }) => ({
        title: `${amount} بونس!`,
        body: `${household} اب ماسی ابھی پر ہیں۔ بونس آپ کے والٹ میں۔`,
      }),
    },
  }),
  'hiring.sla_warning': template<{ reference: string; due: string }>({
    render: {
      'ur-Latn': ({ reference, due }) => ({
        title: `${reference}: shortlist ka waqt kam`,
        body: `Shortlist ${due} tak bhejni hai.`,
      }),
      en: ({ reference, due }) => ({
        title: `${reference}: shortlist due soon`,
        body: `The shortlist is due by ${due}.`,
      }),
      ur: ({ reference, due }) => ({
        title: `${reference}: شارٹ لسٹ کا وقت کم`,
        body: `شارٹ لسٹ ${due} تک بھیجنی ہے۔`,
      }),
    },
  }),
  'hiring.fee_due': template<{ amount: string; name: string }>({
    critical: true,
    render: {
      'ur-Latn': ({ amount, name }) => ({
        title: 'Placement fee ki doosri qist',
        body: `${name} ko 30 din ho gaye. ${amount} ki qist ada karein.`,
      }),
      en: ({ amount, name }) => ({
        title: 'Second placement fee instalment',
        body: `${name} has completed 30 days. Please pay the ${amount} instalment.`,
      }),
      ur: ({ amount, name }) => ({
        title: 'پلیسمنٹ فیس کی دوسری قسط',
        body: `${name} کو 30 دن ہو گئے۔ ${amount} کی قسط ادا کریں۔`,
      }),
    },
  }),
  'hiring.police_registered': template<{ name: string; station: string }>({
    render: {
      'ur-Latn': ({ name, station }) => ({
        title: 'Police indraj ho gaya',
        body: `${name} ka indraj ${station} mein mukammal.`,
      }),
      en: ({ name, station }) => ({
        title: 'Police registration done',
        body: `${name} is registered at ${station}.`,
      }),
      ur: ({ name, station }) => ({
        title: 'پولیس اندراج ہو گیا',
        body: `${name} کا اندراج ${station} میں مکمل۔`,
      }),
    },
  }),
};
