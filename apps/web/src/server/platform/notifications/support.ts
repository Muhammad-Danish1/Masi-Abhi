import { template } from './template';

/** ⑧ Support and safety. References as "TK-3381"; amounts as "Rs 3,500". */
export const SUPPORT_NOTIFICATIONS = {
  'support.ticket_reply': template<{ reference: string }>({
    render: {
      'ur-Latn': ({ reference }) => ({
        title: `${reference}: naya jawab`,
        body: 'Masi Abhi team ne aap ki shikayat ka jawab diya hai.',
      }),
      en: ({ reference }) => ({
        title: `${reference}: new reply`,
        body: 'The Masi Abhi team has replied to your report.',
      }),
      ur: ({ reference }) => ({
        title: `${reference}: نیا جواب`,
        body: 'ماسی ابھی ٹیم نے آپ کی شکایت کا جواب دیا ہے۔',
      }),
    },
  }),
  'support.proposal': template<{ reference: string; text: string }>({
    render: {
      'ur-Latn': ({ reference, text }) => ({
        title: `${reference}: aap ki raye chahiye`,
        body: text,
      }),
      en: ({ reference, text }) => ({ title: `${reference}: please confirm`, body: text }),
      ur: ({ reference, text }) => ({ title: `${reference}: آپ کی رائے درکار ہے`, body: text }),
    },
  }),
  'support.ticket_resolved': template<{ reference: string }>({
    render: {
      'ur-Latn': ({ reference }) => ({
        title: `${reference} hal ho gayi`,
        body: 'Shukriya. Koi aur masla ho to dobara batayein.',
      }),
      en: ({ reference }) => ({
        title: `${reference} resolved`,
        body: 'Thank you. Tell us if anything else comes up.',
      }),
      ur: ({ reference }) => ({
        title: `${reference} حل ہو گئی`,
        body: 'شکریہ۔ کوئی اور مسئلہ ہو تو دوبارہ بتائیں۔',
      }),
    },
  }),
  'support.claim_decided': template<{ reference: string; amount: string; approved: 'yes' | 'no' }>({
    critical: true,
    render: {
      'ur-Latn': ({ reference, amount, approved }) => ({
        title: `${reference}: claim ka faisla`,
        body:
          approved === 'yes'
            ? `${amount} aap ke wallet mein daal diye gaye hain.`
            : 'Afsos, is claim ki adaigi nahi ho saki. Tafseel ticket mein dekhein.',
      }),
      en: ({ reference, amount, approved }) => ({
        title: `${reference}: claim decided`,
        body:
          approved === 'yes'
            ? `${amount} has been added to your wallet.`
            : "Sorry, this claim couldn't be paid. See the ticket for details.",
      }),
      ur: ({ reference, amount, approved }) => ({
        title: `${reference}: کلیم کا فیصلہ`,
        body:
          approved === 'yes'
            ? `${amount} آپ کے والٹ میں ڈال دیے گئے ہیں۔`
            : 'افسوس، اس کلیم کی ادائیگی نہیں ہو سکی۔ تفصیل ٹکٹ میں دیکھیں۔',
      }),
    },
  }),
  'support.claim_recovery': template<{ reference: string; amount: string; installments: number }>({
    critical: true,
    render: {
      'ur-Latn': ({ reference, amount, installments }) => ({
        title: `${reference}: claim ki wapsi`,
        body: `${amount} aap ki kamai se ${installments} qist mein kaatay jayen ge, agle mahine ki 1 tareekh se.`,
      }),
      en: ({ reference, amount, installments }) => ({
        title: `${reference}: claim recovery`,
        body: `${amount} will be taken from your earnings in ${installments} instalments, from the 1st of next month.`,
      }),
      ur: ({ reference, amount, installments }) => ({
        title: `${reference}: کلیم کی واپسی`,
        body: `${amount} آپ کی کمائی سے ${installments} قسطوں میں کاٹے جائیں گے، اگلے مہینے کی یکم سے۔`,
      }),
    },
  }),
  'safety.sos_staff': template<{ reference: string; name: string; role: string }>({
    critical: true,
    sms: true,
    voice: true,
    render: {
      'ur-Latn': ({ reference, name, role }) => ({
        title: `🚨 ${reference}: SOS`,
        body: `${name} (${role}) ne SOS dabaya hai. Foran a-safety kholein.`,
      }),
      en: ({ reference, name, role }) => ({
        title: `🚨 ${reference}: SOS`,
        body: `${name} (${role}) pressed SOS. Open a-safety now.`,
      }),
      ur: ({ reference, name, role }) => ({
        title: `🚨 ${reference}: SOS`,
        body: `${name} (${role}) نے SOS دبایا ہے۔ فوراً سیفٹی کھولیں۔`,
      }),
    },
  }),
  'safety.suspended': template<{ until: string }>({
    critical: true,
    sms: true,
    render: {
      'ur-Latn': ({ until }) => ({
        title: 'Account rok diya gaya',
        body: `Aap ka account ${until} tak band hai. Sawal ho to helpline par rabta karein.`,
      }),
      en: ({ until }) => ({
        title: 'Account suspended',
        body: `Your account is suspended until ${until}. Call the helpline with any questions.`,
      }),
      ur: ({ until }) => ({
        title: 'اکاؤنٹ روک دیا گیا',
        body: `آپ کا اکاؤنٹ ${until} تک بند ہے۔ سوال ہو تو ہیلپ لائن پر رابطہ کریں۔`,
      }),
    },
  }),
};
