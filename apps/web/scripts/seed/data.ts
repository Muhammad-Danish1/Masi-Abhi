/**
 * Sample data from the design boards (design-source/*.dc.html): the same
 * people, areas, services and prices the screens show, so local screens look
 * like the design and every flow has realistic rows to work on.
 *
 * Phones are fixed so you can sign in as anyone with OTP 123456 — see
 * docs/DEV_ACCOUNTS.md.
 */
import type { Task } from '@masi/core';

export interface SeedArea {
  slug: string;
  name: string;
  center: { lat: number; lng: number };
  halfSideDeg: number;
  status: 'live' | 'coming_soon' | 'paused';
  /** a-services area multiplier: DHA/Gulberg 1.10×, Cantt/Askari/Model Town 1.00×, Johar/Township 0.95×. */
  multiplierBps: number;
  instant?: boolean;
}

export const AREAS: SeedArea[] = [
  {
    slug: 'dha-phase-5',
    name: 'DHA Phase 5',
    center: { lat: 31.4627, lng: 74.4085 },
    halfSideDeg: 0.012,
    status: 'live',
    multiplierBps: 11_000,
  },
  {
    slug: 'dha-phase-6',
    name: 'DHA Phase 6',
    center: { lat: 31.476, lng: 74.457 },
    halfSideDeg: 0.012,
    status: 'live',
    multiplierBps: 11_000,
  },
  {
    slug: 'gulberg-3',
    name: 'Gulberg 3',
    center: { lat: 31.512, lng: 74.343 },
    halfSideDeg: 0.005,
    status: 'live',
    multiplierBps: 11_000,
  },
  {
    slug: 'gulberg-2',
    name: 'Gulberg 2',
    center: { lat: 31.523, lng: 74.348 },
    halfSideDeg: 0.005,
    status: 'live',
    multiplierBps: 11_000,
  },
  {
    slug: 'cantt',
    name: 'Cantt',
    center: { lat: 31.51, lng: 74.39 },
    halfSideDeg: 0.008,
    status: 'live',
    multiplierBps: 10_000,
  },
  {
    slug: 'askari-10',
    name: 'Askari 10',
    center: { lat: 31.516, lng: 74.413 },
    halfSideDeg: 0.006,
    status: 'live',
    multiplierBps: 10_000,
  },
  {
    slug: 'askari-11',
    name: 'Askari 11',
    center: { lat: 31.452, lng: 74.43 },
    halfSideDeg: 0.006,
    status: 'live',
    multiplierBps: 10_000,
  },
  {
    slug: 'model-town',
    name: 'Model Town',
    center: { lat: 31.484, lng: 74.324 },
    halfSideDeg: 0.01,
    status: 'live',
    multiplierBps: 10_000,
  },
  {
    slug: 'johar-town',
    name: 'Johar Town',
    center: { lat: 31.4697, lng: 74.2728 },
    halfSideDeg: 0.012,
    status: 'live',
    multiplierBps: 9_500,
  },
  {
    slug: 'township',
    name: 'Township',
    center: { lat: 31.452, lng: 74.31 },
    halfSideDeg: 0.008,
    status: 'live',
    multiplierBps: 9_500,
    instant: false,
  },
  {
    slug: 'bahria-town',
    name: 'Bahria Town',
    center: { lat: 31.368, lng: 74.185 },
    halfSideDeg: 0.02,
    status: 'coming_soon',
    multiplierBps: 10_000,
  },
  {
    slug: 'wapda-town',
    name: 'Wapda Town',
    center: { lat: 31.437, lng: 74.265 },
    halfSideDeg: 0.008,
    status: 'coming_soon',
    multiplierBps: 10_000,
  },
];

type L = { 'ur-Latn': string; en: string; ur: string };
const l = (urLatn: string, en: string, ur: string): L => ({ 'ur-Latn': urLatn, en, ur });

export interface SeedService {
  code: string;
  name: L;
  summary: L;
  includes: L[];
  icon: string;
  tasks: Task[];
  monthly: boolean;
  oneTime: boolean;
  addons?: { partTime: number; fullDay: number; liveIn: number };
  minLevel: 1 | 2 | 3;
  trialFee?: number;
  hourly?: number;
}

/** a-services: monthly services (fair salary Rs 192/ghanta) + one-time services. */
export const SERVICES: SeedService[] = [
  {
    code: 'safai',
    name: l('Ghar ki safai', 'House cleaning', 'گھر کی صفائی'),
    summary: l(
      'Jharu, pocha, dusting aur washroom',
      'Sweeping, mopping, dusting and washrooms',
      'جھاڑو، پوچا، ڈسٹنگ اور واش روم',
    ),
    includes: [
      l('Jharu pocha', 'Sweep & mop', 'جھاڑو پوچا'),
      l('Dusting', 'Dusting', 'ڈسٹنگ'),
      l('Washroom', 'Washrooms', 'واش روم'),
    ],
    icon: 'sparkles',
    tasks: ['jharu_pocha', 'dusting', 'washroom'],
    monthly: true,
    oneTime: true,
    addons: { partTime: 0, fullDay: 0, liveIn: 0 },
    minLevel: 1,
    trialFee: 150_000,
    hourly: 30_000,
  },
  {
    code: 'bartan',
    name: l('Bartan', 'Dishes', 'برتن'),
    summary: l(
      'Bartan dhona aur kitchen saaf',
      'Washing dishes, tidy kitchen',
      'برتن دھونا اور کچن صاف',
    ),
    includes: [
      l('Bartan', 'Dishes', 'برتن'),
      l('Kitchen counter', 'Kitchen counter', 'کچن کاؤنٹر'),
    ],
    icon: 'utensils',
    tasks: ['bartan'],
    monthly: true,
    oneTime: false,
    addons: { partTime: 0, fullDay: 0, liveIn: 0 },
    minLevel: 1,
    trialFee: 80_000,
  },
  {
    code: 'kapre',
    name: l('Kapre aur istri', 'Laundry & ironing', 'کپڑے اور استری'),
    summary: l('Kapre dhona, sukhana, istri', 'Wash, dry and iron', 'کپڑے دھونا، سکھانا، استری'),
    includes: [l('Kapre', 'Laundry', 'کپڑے'), l('Istri', 'Ironing', 'استری')],
    icon: 'shirt',
    tasks: ['kapre', 'istri'],
    monthly: true,
    oneTime: true,
    addons: { partTime: 0, fullDay: 0, liveIn: 0 },
    minLevel: 1,
    trialFee: 100_000,
    hourly: 28_000,
  },
  {
    code: 'khana',
    name: l('Khana (cook)', 'Cooking', 'کھانا'),
    summary: l('Ghar ka khana — 2 waqt', 'Home cooking — 2 meals', 'گھر کا کھانا — دو وقت'),
    includes: [
      l('Sabzi, salan, roti', 'Curries & roti', 'سبزی، سالن، روٹی'),
      l('Kitchen saaf', 'Clean kitchen', 'کچن صاف'),
    ],
    icon: 'chef-hat',
    tasks: ['khana'],
    monthly: true,
    oneTime: false,
    addons: { partTime: 300_000, fullDay: 300_000, liveIn: 300_000 },
    minLevel: 2,
    trialFee: 200_000,
  },
  {
    code: 'nanny',
    name: l('Nanny', 'Nanny', 'نینی'),
    summary: l('Bachon ki dekhbhaal', 'Childcare', 'بچوں کی دیکھ بھال'),
    includes: [
      l('Bachon ka khayal', 'Child care', 'بچوں کا خیال'),
      l('Khilana, sulana', 'Feeding & naps', 'کھلانا، سلانا'),
    ],
    icon: 'baby',
    tasks: ['bachay'],
    monthly: true,
    oneTime: false,
    addons: { partTime: 200_000, fullDay: 200_000, liveIn: 200_000 },
    minLevel: 3,
    trialFee: 200_000,
  },
  {
    code: 'buzurg',
    name: l('Buzurg care', 'Elderly care', 'بزرگوں کی دیکھ بھال'),
    summary: l(
      'Buzurgon ka khayal aur madad',
      'Care and help for elders',
      'بزرگوں کا خیال اور مدد',
    ),
    includes: [
      l('Dawai ka waqt', 'Medicine reminders', 'دوائی کا وقت'),
      l('Chalne mein madad', 'Mobility help', 'چلنے میں مدد'),
    ],
    icon: 'heart-handshake',
    tasks: ['buzurg'],
    monthly: true,
    oneTime: false,
    addons: { partTime: 300_000, fullDay: 300_000, liveIn: 300_000 },
    minLevel: 3,
    trialFee: 200_000,
  },
  {
    code: 'deep_clean',
    name: l('Deep cleaning', 'Deep cleaning', 'ڈیپ کلیننگ'),
    summary: l(
      'Poora ghar, kitchen ya bathroom — fixed price',
      'Whole home, kitchen or bathroom — fixed price',
      'پورا گھر، کچن یا باتھ روم — مقررہ قیمت',
    ),
    includes: [
      l('Saman aur chemicals saath', 'Supplies included', 'سامان ساتھ'),
      l('Trained team', 'Trained team', 'تربیت یافتہ ٹیم'),
    ],
    icon: 'spray-can',
    tasks: ['deep_clean'],
    monthly: false,
    oneTime: true,
    minLevel: 1,
  },
  {
    code: 'dawat',
    name: l('Dawat help', 'Event help', 'دعوت میں مدد'),
    summary: l(
      'Dawat se pehle aur baad madad',
      'Help before and after a gathering',
      'دعوت سے پہلے اور بعد مدد',
    ),
    includes: [
      l('Serving', 'Serving', 'سرونگ'),
      l('Bartan aur safai', 'Dishes & cleanup', 'برتن اور صفائی'),
    ],
    icon: 'party-popper',
    tasks: ['event_help', 'bartan'],
    monthly: false,
    oneTime: true,
    minLevel: 1,
  },
];

export interface SeedPackage {
  service: string;
  code: string;
  name: L;
  description: L;
  minutes: number;
  workers: number;
  perWorker?: boolean;
  price: number;
  payout: number;
  addon?: boolean;
  tasks: Task[];
}

/** a-services one-time packages (customer price / masi gets). */
export const PACKAGES: SeedPackage[] = [
  {
    service: 'deep_clean',
    code: 'deep_clean_home',
    name: l('Deep clean · poora ghar', 'Deep clean · whole home', 'ڈیپ کلین · پورا گھر'),
    description: l(
      '5 ghante, 2 masiyan — har kamra, kitchen aur washroom',
      '5 hours, 2 workers — every room, kitchen and washrooms',
      '۵ گھنٹے، ۲ ماسیاں',
    ),
    minutes: 300,
    workers: 2,
    price: 650_000,
    payout: 280_000,
    tasks: ['deep_clean', 'jharu_pocha', 'dusting', 'washroom'],
  },
  {
    service: 'deep_clean',
    code: 'kitchen_deep_clean',
    name: l('Kitchen deep clean', 'Kitchen deep clean', 'کچن ڈیپ کلین'),
    description: l(
      '3 ghante — chulha, cabinets, tiles',
      '3 hours — stove, cabinets, tiles',
      '۳ گھنٹے — چولہا، کیبنٹ، ٹائلز',
    ),
    minutes: 180,
    workers: 1,
    price: 300_000,
    payout: 255_000,
    tasks: ['deep_clean'],
  },
  {
    service: 'deep_clean',
    code: 'bathroom_clean',
    name: l('Bathroom', 'Bathroom', 'باتھ روم'),
    description: l(
      '2 ghante — tiles, fittings, floor',
      '2 hours — tiles, fittings, floor',
      '۲ گھنٹے',
    ),
    minutes: 120,
    workers: 1,
    price: 250_000,
    payout: 212_500,
    tasks: ['washroom', 'deep_clean'],
  },
  {
    service: 'deep_clean',
    code: 'fridge_addon',
    name: l('Fridge add-on', 'Fridge add-on', 'فریج ایڈ آن'),
    description: l('45 minute — andar bahar safai', '45 minutes — inside and out', '۴۵ منٹ'),
    minutes: 45,
    workers: 1,
    price: 80_000,
    payout: 68_000,
    addon: true,
    tasks: ['deep_clean'],
  },
  {
    service: 'dawat',
    code: 'dawat_help',
    name: l('Dawat help (per masi)', 'Event help (per worker)', 'دعوت مدد (فی ماسی)'),
    description: l(
      '4 ghante — serving, bartan, safai',
      '4 hours — serving, dishes, cleanup',
      '۴ گھنٹے',
    ),
    minutes: 240,
    workers: 1,
    perWorker: true,
    price: 320_000,
    payout: 272_000,
    tasks: ['event_help', 'bartan'],
  },
];

export const CENTERS = [
  {
    name: 'Masi Abhi Center Johar Town',
    address: '45-G Johar Town, Lahore',
    areaSlug: 'johar-town',
    lat: 31.4697,
    lng: 74.2728,
    phone: '+924235550000',
  },
  {
    name: 'Masi Abhi Center Cantt',
    address: '12 Sarwar Road, Cantt, Lahore',
    areaSlug: 'cantt',
    lat: 31.5105,
    lng: 74.3905,
    phone: '+924235550011',
  },
];

export interface SeedStaff {
  email: string;
  fullName: string;
  role:
    | 'super_admin'
    | 'operations_manager'
    | 'hiring_manager'
    | 'verification'
    | 'support_agent'
    | 'safety'
    | 'finance';
}

/** a-sidebar user card "Hina Malik · Super admin"; reviewers from a-workers. */
export const STAFF: SeedStaff[] = [
  { email: 'hina@masiabhi.pk', fullName: 'Hina Malik', role: 'super_admin' },
  { email: 'ahmed@masiabhi.pk', fullName: 'Ahmed Raza', role: 'verification' },
  { email: 'hira@masiabhi.pk', fullName: 'Hira Mushtaq', role: 'hiring_manager' },
  { email: 'omar@masiabhi.pk', fullName: 'Omar Farooq', role: 'operations_manager' },
  { email: 'sadia@masiabhi.pk', fullName: 'Sadia Iqbal', role: 'support_agent' },
  { email: 'kamran@masiabhi.pk', fullName: 'Kamran Butt', role: 'safety' },
  { email: 'nadia@masiabhi.pk', fullName: 'Nadia Sheikh', role: 'finance' },
];

export interface SeedCustomer {
  key: string;
  phone: string;
  fullName: string;
  email?: string;
  areaSlug: string;
  line1: string;
  cnic: 'verified' | 'pending' | 'none';
  cnicNumber?: string;
  status?: 'active' | 'blocked';
  language?: 'ur-Latn' | 'en' | 'ur';
  home?: {
    type: 'house' | 'portion' | 'flat';
    rooms: number;
    washrooms: number;
    family: number;
    children: number;
    elderly: number;
    pets: boolean;
  };
}

/** a-customers rows. */
export const CUSTOMERS: SeedCustomer[] = [
  {
    key: 'ayesha',
    phone: '+923001234567',
    fullName: 'Ayesha Khan',
    email: 'ayesha.khan@gmail.com',
    areaSlug: 'dha-phase-5',
    line1: 'House 24, Street 7, Block K',
    cnic: 'verified',
    cnicNumber: '3520212345671',
    home: {
      type: 'house',
      rooms: 4,
      washrooms: 3,
      family: 5,
      children: 2,
      elderly: 1,
      pets: false,
    },
  },
  {
    key: 'bilal',
    phone: '+923211234889',
    fullName: 'Bilal Ahmed',
    areaSlug: 'askari-10',
    line1: 'House 118, Sector C',
    cnic: 'verified',
    cnicNumber: '3520198765432',
    language: 'en',
    home: {
      type: 'house',
      rooms: 3,
      washrooms: 2,
      family: 4,
      children: 2,
      elderly: 0,
      pets: false,
    },
  },
  {
    key: 'sana',
    phone: '+923331234214',
    fullName: 'Sana Rafiq',
    areaSlug: 'gulberg-3',
    line1: '21-B, Main Boulevard',
    cnic: 'verified',
    cnicNumber: '3520245678903',
    home: { type: 'house', rooms: 5, washrooms: 4, family: 6, children: 1, elderly: 2, pets: true },
  },
  {
    key: 'hina',
    phone: '+923451234671',
    fullName: 'Hina Nadeem',
    areaSlug: 'cantt',
    line1: 'House 9, Street 3, Saddar',
    cnic: 'pending',
    cnicNumber: '3520256789014',
    language: 'ur',
  },
  {
    key: 'usman',
    phone: '+923011234330',
    fullName: 'Usman Tariq',
    areaSlug: 'johar-town',
    line1: '88-E2, Johar Town',
    cnic: 'verified',
    cnicNumber: '3520267890125',
    language: 'en',
  },
  {
    key: 'maryam',
    phone: '+923221234905',
    fullName: 'Maryam Kamal',
    areaSlug: 'askari-11',
    line1: 'House 402, Sector B',
    cnic: 'verified',
    cnicNumber: '3520278901236',
  },
  {
    key: 'faisal',
    phone: '+923001234118',
    fullName: 'Faisal Mehmood',
    areaSlug: 'model-town',
    line1: '14-C, Model Town',
    cnic: 'none',
  },
  {
    key: 'zara',
    phone: '+923131234442',
    fullName: 'Zara Hussain',
    areaSlug: 'dha-phase-6',
    line1: 'House 7, Street 12, Phase 6',
    cnic: 'verified',
    cnicNumber: '3520289012347',
    status: 'blocked',
  },
];

export interface SeedWorker {
  key: string;
  phone: string;
  fullName: string;
  dob: string;
  areaSlugs: string[];
  home: string;
  level: 0 | 1 | 2 | 3;
  status: 'draft' | 'submitted' | 'in_review' | 'needs_fix' | 'approved' | 'rejected' | 'suspended';
  skills: Task[];
  experience: 'lt1' | '1_3' | '3_5' | '5_plus';
  workTypes: ('part_time' | 'full_day' | 'live_in' | 'one_time')[];
  commute: 'walk' | 'rickshaw' | 'bus' | 'own';
  languages: ('urdu' | 'punjabi' | 'pashto' | 'sindhi' | 'saraiki')[];
  cnic: string;
  online?: boolean;
  rating?: { total: number; count: number };
  jobs?: number;
  intro?: string;
  source?: 'app' | 'center' | 'bring_own' | 'referral';
  /** For workers in the verification queue: check statuses (a-workers "Stage"). */
  pending?: { stage: string; note: string; daysWaiting: number };
  rejectionReason?: string;
  language?: 'ur-Latn' | 'en' | 'ur';
}

/** Approved masiyan from the customer boards + the a-workers verification queue. */
export const WORKERS: SeedWorker[] = [
  {
    key: 'shazia',
    phone: '+923012345678',
    fullName: 'Shazia Bibi',
    dob: '1988-03-14',
    areaSlugs: ['dha-phase-5', 'dha-phase-6', 'askari-11'],
    home: 'Street 9, Bhatta Chowk',
    level: 3,
    status: 'approved',
    skills: ['jharu_pocha', 'dusting', 'washroom', 'bartan', 'kapre', 'khana'],
    experience: '5_plus',
    workTypes: ['part_time', 'full_day', 'one_time'],
    commute: 'rickshaw',
    languages: ['urdu', 'punjabi'],
    cnic: '3520211111111',
    online: true,
    rating: { total: 588, count: 122 },
    jobs: 186,
    intro: 'Assalam o alaikum, main Shazia hoon. 8 saal se gharon mein kaam kar rahi hoon.',
  },
  {
    key: 'rukhsana',
    phone: '+923012345679',
    fullName: 'Rukhsana Parveen',
    dob: '1984-07-02',
    areaSlugs: ['gulberg-3', 'gulberg-2', 'model-town'],
    home: 'Mohalla Islampura, Gulberg',
    level: 3,
    status: 'approved',
    skills: ['jharu_pocha', 'dusting', 'bartan', 'bachay', 'khana'],
    experience: '5_plus',
    workTypes: ['full_day', 'live_in'],
    commute: 'bus',
    languages: ['urdu', 'punjabi'],
    cnic: '3520222222222',
    online: true,
    rating: { total: 470, count: 98 },
    jobs: 141,
  },
  {
    key: 'nida',
    phone: '+923012345680',
    fullName: 'Nida Aslam',
    dob: '1995-11-20',
    areaSlugs: ['gulberg-2', 'gulberg-3', 'cantt'],
    home: 'Street 4, Gulberg 2',
    level: 2,
    status: 'approved',
    skills: ['jharu_pocha', 'dusting', 'washroom', 'kapre', 'istri'],
    experience: '3_5',
    workTypes: ['part_time', 'one_time'],
    commute: 'walk',
    languages: ['urdu'],
    cnic: '3520233333333',
    online: true,
    rating: { total: 214, count: 46 },
    jobs: 63,
  },
  {
    key: 'nasreen',
    phone: '+923012345681',
    fullName: 'Nasreen Akhtar',
    dob: '1980-01-09',
    areaSlugs: ['cantt', 'askari-10'],
    home: 'R.A. Bazar, Cantt',
    level: 3,
    status: 'approved',
    skills: ['jharu_pocha', 'dusting', 'bartan', 'buzurg', 'khana'],
    experience: '5_plus',
    workTypes: ['full_day', 'live_in'],
    commute: 'rickshaw',
    languages: ['urdu', 'punjabi'],
    cnic: '3520244444444',
    rating: { total: 335, count: 70 },
    jobs: 92,
  },
  {
    key: 'fatima',
    phone: '+923012345682',
    fullName: 'Fatima Bibi',
    dob: '1992-05-30',
    areaSlugs: ['johar-town', 'township', 'model-town'],
    home: 'Block R, Johar Town',
    level: 2,
    status: 'approved',
    skills: ['jharu_pocha', 'dusting', 'washroom', 'bartan', 'deep_clean'],
    experience: '3_5',
    workTypes: ['part_time', 'one_time'],
    commute: 'rickshaw',
    languages: ['urdu', 'punjabi'],
    cnic: '3520255555555',
    online: true,
    rating: { total: 190, count: 41 },
    jobs: 57,
    source: 'center',
  },
  {
    key: 'zainab',
    phone: '+923012345683',
    fullName: 'Zainab Naqvi',
    dob: '1990-09-12',
    areaSlugs: ['dha-phase-5', 'askari-11'],
    home: 'Walton Road',
    level: 1,
    status: 'approved',
    skills: ['jharu_pocha', 'dusting', 'washroom', 'deep_clean', 'event_help'],
    experience: '1_3',
    workTypes: ['one_time'],
    commute: 'bus',
    languages: ['urdu'],
    cnic: '3520266666666',
    online: true,
    rating: { total: 88, count: 19 },
    jobs: 22,
  },
  {
    key: 'rubina_ok',
    phone: '+923012345684',
    fullName: 'Robina Iqbal',
    dob: '1986-12-01',
    areaSlugs: ['askari-10', 'cantt', 'dha-phase-5'],
    home: 'Bhatta Chowk',
    level: 2,
    status: 'approved',
    skills: ['jharu_pocha', 'dusting', 'bartan', 'kapre', 'event_help'],
    experience: '5_plus',
    workTypes: ['part_time', 'full_day', 'one_time'],
    commute: 'walk',
    languages: ['urdu', 'punjabi'],
    cnic: '3520277777777',
    rating: { total: 160, count: 35 },
    jobs: 48,
    source: 'bring_own',
  },
  // a-workers verification queue
  {
    key: 'kausar',
    phone: '+923012345690',
    fullName: 'Kausar Bibi',
    dob: '1988-04-04',
    areaSlugs: ['cantt'],
    home: 'Cantt',
    level: 0,
    status: 'in_review',
    skills: ['jharu_pocha', 'dusting', 'khana'],
    experience: '5_plus',
    workTypes: ['part_time'],
    commute: 'walk',
    languages: ['urdu', 'punjabi'],
    cnic: '3520288888881',
    pending: { stage: 'references', note: '1 reference phone band', daysWaiting: 3 },
  },
  {
    key: 'parveen',
    phone: '+923012345691',
    fullName: 'Parveen Akhtar',
    dob: '1981-02-18',
    areaSlugs: ['johar-town'],
    home: 'Johar Town',
    level: 2,
    status: 'in_review',
    skills: ['bachay', 'dusting'],
    experience: '5_plus',
    workTypes: ['full_day'],
    commute: 'rickshaw',
    languages: ['urdu'],
    cnic: '3520288888882',
    pending: { stage: 'police', note: 'Certificate in process', daysWaiting: 3 },
  },
  {
    key: 'saima',
    phone: '+923012345692',
    fullName: 'Saima Noor',
    dob: '1999-08-08',
    areaSlugs: ['gulberg-3'],
    home: 'Gulberg',
    level: 0,
    status: 'in_review',
    skills: ['jharu_pocha', 'bartan'],
    experience: '1_3',
    workTypes: ['part_time', 'one_time'],
    commute: 'walk',
    languages: ['urdu'],
    cnic: '3520288888883',
    pending: { stage: 'nadra', note: 'Verisys result', daysWaiting: 2 },
  },
  {
    key: 'rubina',
    phone: '+923012345693',
    fullName: 'Rubina Bibi',
    dob: '1993-06-15',
    areaSlugs: ['dha-phase-5'],
    home: 'DHA',
    level: 0,
    status: 'needs_fix',
    skills: ['khana'],
    experience: '3_5',
    workTypes: ['full_day'],
    commute: 'rickshaw',
    languages: ['urdu', 'punjabi'],
    cnic: '3520288888884',
    pending: { stage: 'documents', note: 'CNIC back blurry', daysWaiting: 1 },
  },
  {
    key: 'tahira',
    phone: '+923012345694',
    fullName: 'Tahira Shah',
    dob: '1985-10-10',
    areaSlugs: ['askari-10'],
    home: 'Askari',
    level: 1,
    status: 'in_review',
    skills: ['buzurg'],
    experience: '5_plus',
    workTypes: ['full_day', 'live_in'],
    commute: 'bus',
    languages: ['urdu', 'pashto'],
    cnic: '3520288888885',
    pending: { stage: 'guarantor', note: 'Call scheduled 3 PM', daysWaiting: 1 },
  },
  {
    key: 'asma',
    phone: '+923012345695',
    fullName: 'Asma Javed',
    dob: '1996-03-03',
    areaSlugs: ['cantt'],
    home: 'Cantt',
    level: 0,
    status: 'submitted',
    skills: ['jharu_pocha', 'kapre'],
    experience: '1_3',
    workTypes: ['part_time'],
    commute: 'walk',
    languages: ['urdu'],
    cnic: '3520288888886',
    pending: { stage: 'interview', note: 'Pir 11 AM', daysWaiting: 0 },
  },
  {
    key: 'nazia',
    phone: '+923012345696',
    fullName: 'Nazia Fatima',
    dob: '2009-01-20',
    areaSlugs: ['model-town'],
    home: 'Model Town',
    level: 0,
    status: 'rejected',
    skills: ['jharu_pocha'],
    experience: 'lt1',
    workTypes: ['part_time'],
    commute: 'walk',
    languages: ['urdu'],
    cnic: '3520288888887',
    rejectionReason: 'Age < 18 — auto-blocked by policy',
  },
];
