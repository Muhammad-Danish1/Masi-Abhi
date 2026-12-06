import { m1Ur } from './m1/ur';
import type { Catalog } from './ur-Latn';

export const ur: Catalog = {
  common: {
    close: 'بند کریں',
    loading: 'لوڈ ہو رہا ہے…',
    done: 'ہو گیا',
    ok: 'ٹھیک ہے',
    seeAll: 'سب دیکھیں',
    optional: '(اختیاری)',
    continue: 'جاری رکھیں',
    next: 'آگے',
    back: 'واپس',
    cancel: 'منسوخ',
    save: 'محفوظ کریں',
    retry: 'دوبارہ کوشش کریں',
    listen: 'سنیں',
  },
  nav: {
    home: 'ہوم',
    bookings: 'بکنگز',
    myMasi: 'میری ماسی',
    wallet: 'والیٹ',
    profile: 'پروفائل',
    myWork: 'میرا کام',
    earnings: 'کمائی',
  },
  roles: {
    title: 'آپ کون ہیں؟',
    customer: 'مجھے ماسی چاہیے',
    worker: 'میں کام ڈھونڈ رہی ہوں',
  },
  placeholder: {
    comingSoon: 'یہ اسکرین فیز 4 میں بنے گی',
  },
  calendar: {
    mon: 'پیر',
    tue: 'منگل',
    wed: 'بدھ',
    thu: 'جمعرات',
    fri: 'جمعہ',
    sat: 'ہفتہ',
    sun: 'اتوار',
  },
  offline: {
    title: 'انٹرنیٹ نہیں ہے',
    banner: 'آپ آف لائن ہیں — پرانا ڈیٹا دکھ رہا ہے',
    body: 'اپنا وائی فائی یا موبائل ڈیٹا چیک کریں، پھر دوبارہ کوشش کریں۔',
  },
  ...m1Ur,
  errors: {
    title: 'کچھ غلط ہو گیا',
    timeout: 'نیٹ ورک بہت سست ہے۔ دوبارہ کوشش کریں۔',
    codes: {
      bad_request: 'یہ درخواست درست نہیں تھی۔',
      validation_failed: 'کچھ معلومات درست نہیں — چیک کر کے دوبارہ بھیجیں۔',
      unauthorized: 'آپ کا سیشن ختم ہو گیا۔ دوبارہ لاگ ان کریں۔',
      forbidden: 'آپ کو یہ کرنے کی اجازت نہیں۔',
      not_found: 'یہ چیز نہیں ملی — شاید ہٹا دی گئی ہے۔',
      conflict: 'یہ پہلے ہی ہو چکا ہے یا بدل گیا ہے۔ اسکرین ریفریش کریں۔',
      precondition_failed: 'ابھی یہ نہیں ہو سکتا۔',
      rate_limited: 'بہت زیادہ کوششیں — تھوڑی دیر بعد کوشش کریں۔',
      internal: 'ہماری طرف مسئلہ ہے۔ تھوڑی دیر بعد کوشش کریں۔',
    },
    network: 'انٹرنیٹ نہیں چل رہا',
    generic: 'کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔',
  },
};
