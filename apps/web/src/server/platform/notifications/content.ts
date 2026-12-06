import { template } from './template';

/** ⑨ Training. Course names are passed in her language. */
export const CONTENT_NOTIFICATIONS = {
  'training.assigned': template<{ course: string; due: string }>({
    render: {
      'ur-Latn': ({ course, due }) => ({
        title: 'Naya course',
        body: due
          ? `"${course}" ${due} tak mukammal karein.`
          : `"${course}" aap ke liye shamil kiya gaya hai.`,
      }),
      en: ({ course, due }) => ({
        title: 'New course',
        body: due ? `Please finish "${course}" by ${due}.` : `"${course}" has been added for you.`,
      }),
      ur: ({ course, due }) => ({
        title: 'نیا کورس',
        body: due ? `"${course}" ${due} تک مکمل کریں۔` : `"${course}" آپ کے لیے شامل کیا گیا ہے۔`,
      }),
    },
  }),
  'training.reminder': template<{ course: string }>({
    voice: true,
    render: {
      'ur-Latn': ({ course }) => ({
        title: 'Training yaad dahani',
        body: `Aaj "${course}" ka agla sabaq dekh lein.`,
      }),
      en: ({ course }) => ({
        title: 'Training reminder',
        body: `Watch the next lesson of "${course}" today.`,
      }),
      ur: ({ course }) => ({
        title: 'ٹریننگ یاد دہانی',
        body: `آج "${course}" کا اگلا سبق دیکھ لیں۔`,
      }),
    },
  }),
  'training.certified': template<{ course: string }>({
    render: {
      'ur-Latn': ({ course }) => ({
        title: 'Mubarak ho! 🎉',
        body: `Aap ne "${course}" pass kar liya. Badge aap ki profile par hai.`,
      }),
      en: ({ course }) => ({
        title: 'Congratulations! 🎉',
        body: `You passed "${course}". The badge is on your profile.`,
      }),
      ur: ({ course }) => ({
        title: 'مبارک ہو! 🎉',
        body: `آپ نے "${course}" پاس کر لیا۔ بیج آپ کی پروفائل پر ہے۔`,
      }),
    },
  }),
};
