export type Language = 'ar' | 'en';

export interface BilingualText {
  ar: string;
  en: string;
}

export interface WorkingDay {
  id: string;
  day: BilingualText;
  hours: BilingualText;
  isClosed?: boolean;
  isVisible: boolean;
}

export const IMAGES = {
  heroMajlis: '/images/hero_luxury_majlis_1794440345651.webp',
  logoWatermark: '/images/logo_watermark.webp',
  homeDecor1: '/images/home_decor_1.webp',
  homeDecor2: '/images/home_decor_2.webp',
  homeDecor3: '/images/home_decor_3.webp',
  majlis1: '/images/majlis_1.webp',
  majlis2: '/images/majlis_2.webp',
  commercial1: '/images/commercial_1.webp',
  commercial2: '/images/commercial_2.webp',
  kitchens1: '/images/kitchens_1.webp',
  kitchens2: '/images/kitchens_2.webp',
  kitchens3: '/images/kitchens_3.webp',
  facades1: '/images/facades_1.webp',
  facades2: '/images/facades_2.webp',
  facades3: '/images/facades_3.webp',
  gypsum1: '/images/gypsum_1.webp',
  gypsum2: '/images/gypsum_2.webp',
  gypsum3: '/images/gypsum_3.webp',
  gypsum4: '/images/gypsum_4.webp',
  storage1: '/images/storage_1.webp',
  storage2: '/images/storage_2.webp',
  customWardrobe: '/images/custom_wardrobe_main.webp',
  modernBedroom: '/images/modern_bedroom_main.webp',
  masterRoom1: '/images/master_room_1.webp?v=2',
  masterRoom2: '/images/master_room_2.webp?v=2',
  masterRoom3: '/images/master_room_3.webp?v=2',
  masterRoom4: '/images/master_room_4.webp?v=2',
  masterRoom5: '/images/master_room_5.webp?v=2',
  commercialBoutique: '/images/interior_commercial_boutique_1794440350349.webp',
  architecturalRenovation: '/images/interior_architectural_renovation_1794440349766.webp',
};

export const COMPANY_INFO = {
  nameAr: 'مؤسسة لمسة رؤيا للديكور',
  nameEn: 'Lamsat Roya Decoration Establishment',
  shortNameAr: 'لمسة رؤيا للديكور',
  shortNameEn: 'Lamsat Roya',
  brandWordmarkAr: 'مؤسسة لمسة رؤيا للديكور',
  brandWordmarkEn: 'Lamsat Roya Decoration',
  logoUrl: '/logo.png',
  faviconUrl: '/favicon.png',
  defaultLanguage: 'ar' as Language,
  cityAr: 'المدينة المنورة',
  cityEn: 'Madinah',
  districtAr: 'حي الدفاع',
  districtEn: 'Al-Difa’a District',
  countryAr: 'المملكة العربية السعودية',
  countryEn: 'Kingdom of Saudi Arabia',
  fullAddress: {
    ar: 'المدينة المنورة، المملكة العربية السعودية، حي الدفاع',
    en: 'Al-Difa’a District, Madinah, Kingdom of Saudi Arabia',
  },
  experienceYears: 15,
  warrantyYears: 15,
  phoneDisplay: '+966 53 182 6166',
  phoneRaw: '+966531826166',
  whatsappNumber: '966531826166',
  email: 'Ziadalsarori@gmail.com',
  social: {
    instagram: 'https://www.instagram.com/s33j.s/',
    snapchat: 'https://snapchat.com/t/zK2EY805',
    tiktok: 'https://www.tiktok.com/@s33j.s',
    googleMaps: 'https://maps.app.goo.gl/cZ1C9Liaefr6EAd36?g_st=ic',
  },
  googleMapsEmbedUrl: 'https://www.google.com/maps?q=Al+Difaa+Madinah+Saudi+Arabia&output=embed',
  seo: {
    titleAr: 'مؤسسة لمسة رؤيا للديكور | تصميم داخلي وديكورات بالمدينة المنورة',
    titleEn: 'Lamsat Roya Decoration Establishment | Luxury Interior Design in Madinah',
    descriptionAr:
      'مؤسسة لمسة رؤيا للديكور في المدينة المنورة (حي الدفاع). خبرة 15 عامًا وضمان 15 سنة في التصميم الداخلي، ديكورات المنازل، تجديد وترميم المباني، وتفصيل خزائن الملابس.',
    descriptionEn:
      'Lamsat Roya Decoration Establishment in Madinah. 15 years of expertise and a 15-year warranty in interior design, home decoration, renovation, and custom wardrobes.',
    keywords:
      'مؤسسة ديكور في المدينة المنورة, ديكورات منازل المدينة المنورة, تصميم داخلي المدينة المنورة, تجديد المنازل, تنفيذ ديكورات المحلات, تفصيل خزائن ملابس, تنفيذ الخزائن, شركات الديكور في المدينة المنورة, لمسة رؤيا للديكور',
    ogImage: '/images/hero_luxury_majlis_1794440345651.webp',
  },
  heroStats: [
    {
      id: 'stat-1',
      value: { ar: '15+', en: '15+' },
      label: { ar: 'عامًا من الخبرة العملية', en: 'Years of Experience' },
      isGoldValue: true,
    },
    {
      id: 'stat-2',
      value: { ar: '15', en: '15' },
      label: { ar: 'سنة ضمان على التنفيذ', en: 'Years Quality Warranty' },
      isGoldValue: true,
    },
    {
      id: 'stat-3',
      value: { ar: '9', en: '9' },
      label: { ar: 'خدمات ديكور وخزائن متكاملة', en: 'Specialized Services' },
      isGoldValue: true,
    },
    {
      id: 'stat-4',
      value: { ar: 'المدينة المنورة', en: 'Madinah' },
      label: { ar: 'حي الدفاع · أفراد وشركات', en: 'Al-Difa’a · Residential & Commercial' },
      isGoldValue: false,
    },
  ],
  homeServiceTitleOverrides: {
    'interior-design': {
      ar: 'غرفة الماستر',
      en: 'Master Room',
    },
  } as Record<string, BilingualText>,
  linksAndButtons: {
    heroPrimaryDestination: 'whatsapp',
    heroSecondaryPath: '/projects',
    homeBriefLinkPath: '/about',
    homeServicesAllPath: '/services',
    homePortfolioAllPath: '/projects',
    aboutContactBtnPath: '/contact',
    whatsappMessages: {
      header: {
        ar: 'السلام عليكم، أتواصل معكم من موقع مؤسسة لمسة رؤيا للديكور للاستفسار عن خدماتكم.',
        en: 'Hello Lamsat Roya Decoration, I am reaching out from your website to inquire about your services.',
      },
      footer: {
        ar: 'السلام عليكم، أرغب في التواصل مع مؤسسة لمسة رؤيا للديكور.',
        en: 'Hello, I would like to connect with Lamsat Roya Decoration Establishment.',
      },
      hero: {
        ar: 'السلام عليكم، أرغب في طلب عرض سعر لمشروع ديكور من مؤسسة لمسة رؤيا للديكور.',
        en: 'Hello Lamsat Roya Decoration, I would like to request a quote for my project.',
      },
      homeCta: {
        ar: 'السلام عليكم، لدي فكرة لمشروع ديكور وأرغب في مناقشتها مع فريق لمسة رؤيا.',
        en: 'Hello, I have a project idea and would like to discuss it with the Lamsat Roya team.',
      },
      testimonials: {
        ar: 'السلام عليكم، أنا أحد عملاء مؤسسة لمسة رؤيا للديكور وأود مشاركة تقييمي وتجربتي معكم.',
        en: 'Hello Lamsat Roya Decoration, I am a client and would like to share my verified project review.',
      },
      about: {
        ar: 'السلام عليكم، أرغب في الاستفسار عن خدمات مؤسسة لمسة رؤيا للديكور بالمدينة المنورة.',
        en: 'Hello Lamsat Roya Decoration Establishment, I would like to inquire about your interior design and decoration services.',
      },
    },
  },
  // Structured working hours — Monday is kept configurable with isVisible: false until confirmed
  workingHours: [
    {
      id: 'saturday',
      day: { ar: 'السبت', en: 'Saturday' },
      hours: { ar: '9:00 صباحًا – 10:30 مساءً', en: '9:00 AM – 10:30 PM' },
      isVisible: true,
    },
    {
      id: 'sunday',
      day: { ar: 'الأحد', en: 'Sunday' },
      hours: { ar: '9:00 صباحًا – 10:30 مساءً', en: '9:00 AM – 10:30 PM' },
      isVisible: true,
    },
    {
      id: 'monday',
      day: { ar: 'الاثنين', en: 'Monday' },
      hours: { ar: '9:00 صباحًا – 10:30 مساءً', en: '9:00 AM – 10:30 PM' },
      isVisible: false, // Omitted until confirmed per business instructions
    },
    {
      id: 'tuesday',
      day: { ar: 'الثلاثاء', en: 'Tuesday' },
      hours: { ar: '9:00 صباحًا – 10:30 مساءً', en: '9:00 AM – 10:30 PM' },
      isVisible: true,
    },
    {
      id: 'wednesday',
      day: { ar: 'الأربعاء', en: 'Wednesday' },
      hours: { ar: '9:00 صباحًا – 10:30 مساءً', en: '9:00 AM – 10:30 PM' },
      isVisible: true,
    },
    {
      id: 'thursday',
      day: { ar: 'الخميس', en: 'Thursday' },
      hours: { ar: '9:00 صباحًا – 10:30 مساءً', en: '9:00 AM – 10:30 PM' },
      isVisible: true,
    },
    {
      id: 'friday',
      day: { ar: 'الجمعة', en: 'Friday' },
      hours: { ar: 'مغلق', en: 'Closed' },
      isClosed: true,
      isVisible: true,
    },
  ] satisfies WorkingDay[],
  targetAudiences: [
    {
      ar: 'الأفراد وأصحاب المنازل',
      en: 'Individuals & Homeowners',
    },
    {
      ar: 'أصحاب الفلل والشقق',
      en: 'Villa & Apartment Owners',
    },
    {
      ar: 'الشركات والمؤسسات',
      en: 'Companies & Establishments',
    },
    {
      ar: 'أصحاب المحلات التجارية',
      en: 'Commercial Store Owners',
    },
    {
      ar: 'أصحاب المشاريع والمباني',
      en: 'Project & Building Owners',
    },
  ],
  whyChooseUs: [
    {
      index: '01',
      title: {
        ar: 'خبرة 15 عامًا في المجال',
        en: '15 Years of Field Experience',
      },
      description: {
        ar: 'مسيرة عملية ممتدة في تصميم وتنفيذ أعمال الديكور الداخلي والخزائن والترميم في المدينة المنورة.',
        en: 'An extensive track record in designing and executing interior decoration, custom cabinetry, and renovation across Madinah.',
      },
    },
    {
      index: '02',
      title: {
        ar: 'ضمان 15 سنة',
        en: '15-Year Comprehensive Warranty',
      },
      description: {
        ar: 'ثقة راسخة في متانة الخامات ودقة التنفيذ نترجمها بضمان يصل إلى 15 سنة يمنح العميل راحة البال.',
        en: 'Unwavering confidence in material durability and execution precision backed by a 15-year warranty.',
      },
    },
    {
      index: '03',
      title: {
        ar: 'الاهتمام بالتفاصيل',
        en: 'Meticulous Attention to Detail',
      },
      description: {
        ar: 'نعالج الزوايا، الإضاءة المخفية، وتناسق الملمس والألوان بعناية فائقة تصنع الفارق البصري والعملي.',
        en: 'Every joint, recessed lighting line, texture pairing, and finish is crafted with architectural precision.',
      },
    },
    {
      index: '04',
      title: {
        ar: 'جودة المواد والتنفيذ',
        en: 'Superior Materials & Craftsmanship',
      },
      description: {
        ar: 'ننتقي أجود الأخشاب، الإكسسوارات، الرخام، والدهانات لضمان استدامة المظهر الفاخر لسنوات طويلة.',
        en: 'We select premium woods, hardware fittings, natural stones, and architectural finishes built to endure.',
      },
    },
    {
      index: '05',
      title: {
        ar: 'حلول تناسب احتياجات العملاء',
        en: 'Tailored Client-Centric Solutions',
      },
      description: {
        ar: 'ندرس نمط حياة الأسرة أو طبيعة النشاط التجاري لنبتكر مساحات عملية تعبر عن ذوق العميل وتلبي متطلباته.',
        en: 'We analyze residential lifestyles and commercial workflows to create spaces tailored to each client’s needs.',
      },
    },
    {
      index: '06',
      title: {
        ar: 'تنفيذ المشاريع للأفراد والشركات',
        en: 'Residential & Commercial Execution',
      },
      description: {
        ar: 'جاهزية فنية وتنفيذية شاملة لخدمة المنازل والفلل الخاصة وكذلك المحلات التجارية والمشاريع العامة.',
        en: 'Full technical readiness to serve private villas and apartments alongside retail stores and public projects.',
      },
    },
    {
      index: '07',
      title: {
        ar: 'الالتزام بمعايير الجودة',
        en: 'Strict Quality Standards',
      },
      description: {
        ar: 'إشراف مباشر ومراحل فحص دقيقة منذ رفع المقاسات والتصميم وحتى التسليم النهائي للموقع.',
        en: 'Direct supervision and rigorous quality checks from initial site measurements through final handover.',
      },
    },
  ],
  // Verified Testimonials array: intentionally empty until documented client reviews are added
  verifiedTestimonials: [] as Array<{
    id: string;
    clientName: BilingualText;
    projectType: BilingualText;
    comment: BilingualText;
    date: string;
  }>,
};
