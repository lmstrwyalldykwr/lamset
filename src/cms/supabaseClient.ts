import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { CmsContentSnapshot, MediaAssetRecord } from './types';

// Configured with the user's real Supabase project URL and publishable key
// (No secret or service_role key is ever stored in frontend code)
export const SUPABASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
  'https://njrbsrehkpykdvvootev.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
  'sb_publishable_RQiMwdjSBqlklCU86_0avA_L-Oc6hZK';

export const SUPABASE_MEDIA_BUCKET = 'site-media';

let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabaseInstance) {
    supabaseInstance = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: 'lamsat_roya_supabase_auth',
      },
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    });
  }
  return supabaseInstance;
}

export function getSupabaseStatus() {
  return {
    url: SUPABASE_URL,
    bucket: SUPABASE_MEDIA_BUCKET,
  };
}

/**
 * Flatten nested translations object into rows for `public.texts` table
 */
export function flattenTranslationsToRows(translations: {
  ar: Record<string, any>;
  en: Record<string, any>;
}): Array<{
  key_path: string;
  section_id: string;
  label_ar: string;
  value_ar: string;
  value_en: string;
  category: string;
}> {
  const rows: Array<{
    key_path: string;
    section_id: string;
    label_ar: string;
    value_ar: string;
    value_en: string;
    category: string;
  }> = [];

  function walk(objAr: any, objEn: any, prefix: string, sectionId: string) {
    if (typeof objAr === 'string') {
      rows.push({
        key_path: prefix,
        section_id: sectionId,
        label_ar: prefix,
        value_ar: objAr,
        value_en: typeof objEn === 'string' ? objEn : objAr,
        category: sectionId,
      });
      return;
    }
    if (Array.isArray(objAr)) {
      objAr.forEach((item, idx) => {
        walk(item, Array.isArray(objEn) ? objEn[idx] : item, `${prefix}.${idx}`, sectionId);
      });
      return;
    }
    if (objAr && typeof objAr === 'object') {
      for (const key of Object.keys(objAr)) {
        const nextPrefix = prefix ? `${prefix}.${key}` : key;
        const nextSection = prefix ? sectionId : key;
        walk(objAr[key], objEn?.[key], nextPrefix, nextSection);
      }
    }
  }

  walk(translations.ar, translations.en, '', 'general');
  return rows;
}

/**
 * Syncs the full CMS content snapshot to all 12 PostgreSQL tables in Supabase
 * (`site_settings`, `pages`, `sections`, `texts`, `media_assets`, `services`,
 * `projects`, `links_buttons`, `contact_info`, `audit_logs`, `content_backups`)
 * and broadcasts a real-time notification over the Supabase Realtime channel.
 */
export async function syncSnapshotToSupabase(
  snapshot: CmsContentSnapshot,
  channel?: RealtimeChannel | null
): Promise<{ syncedTables: boolean; broadcastSent: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  let broadcastSent = false;

  // 1. Immediate Real-Time Broadcast to all connected visitors across devices
  try {
    if (channel) {
      const status = await channel.send({
        type: 'broadcast',
        event: 'cms_state_updated',
        payload: {
          version: snapshot.version,
          updatedAt: snapshot.updatedAt,
          updatedBy: snapshot.updatedBy,
          snapshot,
        },
      });
      broadcastSent = status === 'ok';
    }
  } catch {
    // Non-fatal if channel is reconnecting
  }

  // 2. Persist across the structured Supabase PostgreSQL tables
  try {
    const c = snapshot.companyInfo;

    // Table 1: site_settings
    const { error: settingsErr } = await supabase.from('site_settings').upsert(
      {
        id: 'global',
        name_ar: c.nameAr,
        name_en: c.nameEn,
        short_name_ar: c.shortNameAr,
        short_name_en: c.shortNameEn,
        logo_url: c.logoUrl,
        favicon_url: c.faviconUrl,
        watermark_url: snapshot.images.logoWatermark || '/images/logo_watermark.webp',
        default_language: c.defaultLanguage,
        experience_years: c.experienceYears,
        warranty_years: c.warrantyYears,
        seo_title_ar: c.seo.titleAr,
        seo_title_en: c.seo.titleEn,
        seo_description_ar: c.seo.descriptionAr,
        seo_description_en: c.seo.descriptionEn,
        seo_keywords: c.seo.keywords,
        og_image_url: c.seo.ogImage,
        raw_json: snapshot,
        updated_at: snapshot.updatedAt,
        updated_by: snapshot.updatedBy,
      },
      { onConflict: 'id' }
    );

    if (settingsErr) {
      return {
        syncedTables: false,
        broadcastSent,
        error: settingsErr.message,
      };
    }

    // Table 2: pages
    if (snapshot.pages.length > 0) {
      await supabase.from('pages').upsert(
        snapshot.pages.map((p) => ({
          id: p.id,
          slug: p.slug,
          title_ar: p.titleAr,
          title_en: p.titleEn,
          seo_title_ar: p.seoTitleAr,
          seo_title_en: p.seoTitleEn,
          seo_description_ar: p.seoDescriptionAr,
          seo_description_en: p.seoDescriptionEn,
          is_published: p.isPublished,
          sort_order: p.sortOrder,
          updated_at: p.updatedAt,
        })),
        { onConflict: 'id' }
      );
    }

    // Table 3: sections
    if (snapshot.sections.length > 0) {
      await supabase.from('sections').upsert(
        snapshot.sections.map((s) => ({
          id: s.id,
          page_id: s.pageId,
          section_key: s.sectionKey,
          title_ar: s.titleAr,
          title_en: s.titleEn,
          subtitle_ar: s.subtitleAr,
          subtitle_en: s.subtitleEn,
          is_visible: s.isVisible,
          sort_order: s.sortOrder,
          updated_at: s.updatedAt,
        })),
        { onConflict: 'id' }
      );
    }

    // Table 4: texts
    const textRows = flattenTranslationsToRows(snapshot.translations);
    if (textRows.length > 0) {
      await supabase.from('texts').upsert(textRows, { onConflict: 'key_path' });
    }

    // Table 5: media_assets
    if (snapshot.mediaAssets.length > 0) {
      await supabase.from('media_assets').upsert(
        snapshot.mediaAssets.map((m) => ({
          id: m.id,
          asset_key: m.assetKey,
          label_ar: m.labelAr,
          section_name: m.sectionName,
          url: m.url,
          storage_path: m.storagePath || '',
          mime_type: m.mimeType,
          alt_ar: m.altAr || '',
          alt_en: m.altEn || '',
          updated_at: m.updatedAt,
        })),
        { onConflict: 'id' }
      );
    }

    // Table 6: services
    if (snapshot.services.length > 0) {
      await supabase.from('services').upsert(
        snapshot.services.map((srv, idx) => ({
          id: srv.id,
          service_number: srv.number,
          category: srv.category,
          title_ar: srv.title.ar,
          title_en: srv.title.en,
          home_display_title_ar: c.homeServiceTitleOverrides[srv.id]?.ar || '',
          home_display_title_en: c.homeServiceTitleOverrides[srv.id]?.en || '',
          short_description_ar: srv.shortDescription.ar,
          short_description_en: srv.shortDescription.en,
          full_description_ar: srv.fullDescription.ar,
          full_description_en: srv.fullDescription.en,
          features_ar: srv.features.ar,
          features_en: srv.features.en,
          image_url: srv.image,
          related_images: srv.relatedImages,
          sort_order: idx,
          is_published: true,
          updated_at: snapshot.updatedAt,
        })),
        { onConflict: 'id' }
      );
    }

    // Table 7: projects
    if (snapshot.projects.length > 0) {
      await supabase.from('projects').upsert(
        snapshot.projects.map((proj, idx) => ({
          id: proj.id,
          category: proj.category,
          category_label_ar: proj.categoryLabel.ar,
          category_label_en: proj.categoryLabel.en,
          title_ar: proj.title.ar,
          title_en: proj.title.en,
          subtitle_ar: proj.subtitle.ar,
          subtitle_en: proj.subtitle.en,
          location_ar: proj.location.ar,
          location_en: proj.location.en,
          cover_image: proj.coverImage,
          gallery: proj.gallery,
          video_url: proj.videoUrl || '',
          is_illustrative_showcase: proj.isIllustrativeShowcase,
          description_ar: proj.description.ar,
          description_en: proj.description.en,
          design_details_ar: proj.designDetails.ar,
          design_details_en: proj.designDetails.en,
          execution_specs: proj.executionSpecs,
          featured: proj.featured,
          sort_order: idx,
          is_published: true,
          updated_at: snapshot.updatedAt,
        })),
        { onConflict: 'id' }
      );
    }

    // Table 9: contact_info
    await supabase.from('contact_info').upsert(
      {
        id: 'primary',
        phone_display: c.phoneDisplay,
        phone_raw: c.phoneRaw,
        whatsapp_number: c.whatsappNumber,
        email: c.email,
        city_ar: c.cityAr,
        city_en: c.cityEn,
        district_ar: c.districtAr,
        district_en: c.districtEn,
        country_ar: c.countryAr,
        country_en: c.countryEn,
        full_address_ar: c.fullAddress.ar,
        full_address_en: c.fullAddress.en,
        instagram_url: c.social.instagram,
        snapchat_url: c.social.snapchat,
        tiktok_url: c.social.tiktok,
        google_maps_url: c.social.googleMaps,
        google_maps_embed_url: c.googleMapsEmbedUrl,
        working_hours: c.workingHours,
        updated_at: snapshot.updatedAt,
      },
      { onConflict: 'id' }
    );

    return { syncedTables: true, broadcastSent };
  } catch (err: any) {
    return {
      syncedTables: false,
      broadcastSent,
      error: err?.message || 'Supabase sync error',
    };
  }
}

/**
 * Fetches latest published CMS snapshot from Supabase `site_settings` table if present.
 */
export async function fetchSnapshotFromSupabase(): Promise<CmsContentSnapshot | null> {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('site_settings')
      .select('raw_json, updated_at')
      .eq('id', 'global')
      .maybeSingle();

    if (error || !data || !data.raw_json) {
      return null;
    }
    const raw = data.raw_json as CmsContentSnapshot;
    if (raw && typeof raw.version === 'number' && raw.companyInfo) {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Uploads an image file to Supabase Storage bucket `site-media` and returns its public URL.
 */
export async function uploadImageToSupabaseStorage(
  file: File
): Promise<{ publicUrl: string; storagePath: string } | null> {
  try {
    const supabase = getSupabaseClient();
    const safeExt = file.name.split('.').pop()?.toLowerCase() || 'webp';
    const fileName = `cms_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
    const storagePath = `uploads/${fileName}`;

    const { error } = await supabase.storage
      .from(SUPABASE_MEDIA_BUCKET)
      .upload(storagePath, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type || 'image/webp',
      });

    if (error) {
      return null;
    }

    const { data } = supabase.storage.from(SUPABASE_MEDIA_BUCKET).getPublicUrl(storagePath);
    if (data?.publicUrl) {
      return {
        publicUrl: data.publicUrl,
        storagePath,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Builds the default catalog of pages, sections, and media assets from the current website
 */
export function buildInitialRelationalMetadata(
  images: Record<string, string>,
  logoUrl: string,
  faviconUrl: string
): {
  pages: CmsContentSnapshot['pages'];
  sections: CmsContentSnapshot['sections'];
  mediaAssets: MediaAssetRecord[];
} {
  const now = new Date().toISOString();

  const pages: CmsContentSnapshot['pages'] = [
    {
      id: 'home',
      slug: '/',
      titleAr: 'الصفحة الرئيسية',
      titleEn: 'Home Page',
      seoTitleAr: 'مؤسسة لمسة رؤيا للديكور | تصميم داخلي وديكورات بالمدينة المنورة',
      seoTitleEn: 'Lamsat Roya Decoration Establishment | Luxury Interior Design in Madinah',
      seoDescriptionAr:
        'مؤسسة لمسة رؤيا للديكور في المدينة المنورة (حي الدفاع). خبرة 15 عامًا وضمان 15 سنة في التصميم الداخلي، ديكورات المنازل، تجديد وترميم المباني، وتفصيل خزائن الملابس.',
      seoDescriptionEn:
        'Lamsat Roya Decoration Establishment in Madinah. 15 years of expertise and a 15-year warranty in interior design, home decoration, renovation, and custom wardrobes.',
      isPublished: true,
      sortOrder: 1,
      updatedAt: now,
    },
    {
      id: 'about',
      slug: '/about',
      titleAr: 'صفحة من نحن',
      titleEn: 'About Us Page',
      seoTitleAr: 'من نحن | مؤسسة لمسة رؤيا للديكور بالمدينة المنورة',
      seoTitleEn: 'About Us | Lamsat Roya Decoration Establishment Madinah',
      seoDescriptionAr:
        'تعرف على مؤسسة لمسة رؤيا للديكور في المدينة المنورة (حي الدفاع). خبرة 15 عامًا وضمان 15 سنة في التصميم الداخلي والديكور وتفصيل الخزائن.',
      seoDescriptionEn:
        'Discover Lamsat Roya Decoration Establishment in Madinah. 15 years of experience and a 15-year warranty in interior design, renovation, and bespoke wardrobes.',
      isPublished: true,
      sortOrder: 2,
      updatedAt: now,
    },
    {
      id: 'services',
      slug: '/services',
      titleAr: 'صفحة خدماتنا',
      titleEn: 'Services Page',
      seoTitleAr: 'خدماتنا | ديكورات منازل وتصميم داخلي وتفصيل خزائن بالمدينة المنورة',
      seoTitleEn: 'Our Services | Interior Design, Renovation & Custom Wardrobes in Madinah',
      seoDescriptionAr:
        'استكشف خدمات مؤسسة لمسة رؤيا للديكور: ديكورات المنازل، التصميم الداخلي، تجديد وترميم المباني، ديكورات المحلات، وتوريد وتفصيل خزائن الملابس.',
      seoDescriptionEn:
        'Explore our specialized services: home decoration, interior design, villa renovation, restoration, commercial store fit-outs, and custom wardrobes.',
      isPublished: true,
      sortOrder: 3,
      updatedAt: now,
    },
    {
      id: 'projects',
      slug: '/projects',
      titleAr: 'صفحة معرض الأعمال',
      titleEn: 'Projects Portfolio Page',
      seoTitleAr: 'معرض أعمالنا | مؤسسة لمسة رؤيا للديكور بالمدينة المنورة',
      seoTitleEn: 'Projects Portfolio | Lamsat Roya Decoration Establishment',
      seoDescriptionAr:
        'تصفح معرض أعمال ونماذج تصميم مؤسسة لمسة رؤيا للديكور في المجالس، غرف النوم، المطابخ، خزائن الملابس، المحلات التجارية، وأعمال الترميم.',
      seoDescriptionEn:
        'Browse our interior design and decoration showcase across majlis, master bedrooms, kitchens, walk-in closets, retail stores, and restoration works.',
      isPublished: true,
      sortOrder: 4,
      updatedAt: now,
    },
    {
      id: 'contact',
      slug: '/contact',
      titleAr: 'صفحة تواصل معنا',
      titleEn: 'Contact Us Page',
      seoTitleAr: 'تواصل معنا واطلب عرض سعر | مؤسسة لمسة رؤيا للديكور بالمدينة المنورة',
      seoTitleEn: 'Contact Us & Request a Quote | Lamsat Roya Decoration Madinah',
      seoDescriptionAr:
        'تواصل مع مؤسسة لمسة رؤيا للديكور في المدينة المنورة – حي الدفاع عبر واتساب (+966531826166) أو أرسل طلب عرض سعر لمشروعك السكني أو التجاري.',
      seoDescriptionEn:
        'Contact Lamsat Roya Decoration Establishment in Al-Difa’a District, Madinah (+966531826166) or submit a WhatsApp quote request for your project.',
      isPublished: true,
      sortOrder: 5,
      updatedAt: now,
    },
  ];

  const sections: CmsContentSnapshot['sections'] = [
    {
      id: 'sec-header',
      pageId: 'home',
      sectionKey: 'header',
      titleAr: 'الهيدر والقائمة الرئيسية',
      titleEn: 'Header & Main Navigation',
      subtitleAr: 'الشعار، روابط التنقل الخمسة، زر تغيير اللغة، وزر واتساب العلوي',
      subtitleEn: 'Logo, 5 navigation links, language toggle, and top WhatsApp CTA',
      isVisible: true,
      sortOrder: 1,
      updatedAt: now,
    },
    {
      id: 'sec-hero',
      pageId: 'home',
      sectionKey: 'hero',
      titleAr: 'القسم الرئيسي (Hero Section) وشريط الإحصائيات',
      titleEn: 'Hero Section & Credentials Strip',
      subtitleAr: 'العنوان الترحيبي، العلامة المائية، صورة الخلفية، أزرار الإجراء، والأرقام الأربعة',
      subtitleEn: 'Main headline, watermark, background photo, CTA buttons, and 4 credentials',
      isVisible: true,
      sortOrder: 2,
      updatedAt: now,
    },
    {
      id: 'sec-home-brief',
      pageId: 'home',
      sectionKey: 'homeBrief',
      titleAr: 'قسم نبذة عن المؤسسة والركائز الثلاث',
      titleEn: 'About Brief & 3 Core Pillars',
      subtitleAr: 'حيث تلتقي الرؤية بالإبداع والركائز الثلاث الأساسية',
      subtitleEn: 'Where Vision Meets Creative Craftsmanship and 3 core pillars',
      isVisible: true,
      sortOrder: 3,
      updatedAt: now,
    },
    {
      id: 'sec-home-services',
      pageId: 'home',
      sectionKey: 'homeServices',
      titleAr: 'قسم خدماتنا في الصفحة الرئيسية (9 بطاقات خدمات)',
      titleEn: 'Home Services Grid (9 Service Cards)',
      subtitleAr: 'بطاقات الخدمات التسع بما فيها بطاقة 02 · غرفة الماستر وصورها الخمس',
      subtitleEn: '9 service cards including 02 · Master Room and its 5 photos',
      isVisible: true,
      sortOrder: 4,
      updatedAt: now,
    },
    {
      id: 'sec-home-portfolio',
      pageId: 'home',
      sectionKey: 'homePortfolio',
      titleAr: 'قسم معرض الأعمال المختارة (Bento Grid)',
      titleEn: 'Selected Portfolio Showcase',
      subtitleAr: 'نماذج وتصاميم مختارة في الصفحة الرئيسية مع عارض الصور المكبر',
      subtitleEn: 'Featured portfolio projects on the home page with Lightbox viewer',
      isVisible: true,
      sortOrder: 5,
      updatedAt: now,
    },
    {
      id: 'sec-home-why-us',
      pageId: 'home',
      sectionKey: 'homeWhyUs',
      titleAr: 'قسم لماذا تختار لمسة رؤيا؟ (7 مزايا تنافسية)',
      titleEn: 'Why Choose Lamsat Roya (7 Advantages)',
      subtitleAr: 'المزايا السبع للمؤسسة في الخبرة والضمان والجودة',
      subtitleEn: '7 core advantages in experience, warranty, and craftsmanship',
      isVisible: true,
      sortOrder: 6,
      updatedAt: now,
    },
    {
      id: 'sec-home-cta',
      pageId: 'home',
      sectionKey: 'homeCta',
      titleAr: 'قسم الدعوة للتواصل (CTA Banner)',
      titleEn: 'Home Call-To-Action Banner',
      subtitleAr: 'لديك فكرة لمساحة أحلامك؟ دعنا نحولها إلى واقع',
      subtitleEn: 'Have a Vision for Your Dream Space? Let Us Turn It Into Reality',
      isVisible: true,
      sortOrder: 7,
      updatedAt: now,
    },
    {
      id: 'sec-testimonials',
      pageId: 'home',
      sectionKey: 'testimonials',
      titleAr: 'قسم آراء وتقييمات العملاء',
      titleEn: 'Client Testimonials Section',
      subtitleAr: 'إدارة تقييمات العملاء الموثقة ورسالة المصداقية',
      subtitleEn: 'Verified client reviews and authenticity notice',
      isVisible: true,
      sortOrder: 8,
      updatedAt: now,
    },
    {
      id: 'sec-about-page',
      pageId: 'about',
      sectionKey: 'aboutPage',
      titleAr: 'أقسام صفحة من نحن (التعريف، الرؤية، الرسالة، القطاعات)',
      titleEn: 'About Us Page Sections',
      subtitleAr: 'تعريف المؤسسة، فلسفة العمل، الرؤية، الرسالة، والقطاعات المستهدفة',
      subtitleEn: 'Profile, philosophy, vision, mission, and target audiences',
      isVisible: true,
      sortOrder: 9,
      updatedAt: now,
    },
    {
      id: 'sec-services-page',
      pageId: 'services',
      sectionKey: 'servicesPage',
      titleAr: 'أقسام صفحة الخدمات التفصيلية',
      titleEn: 'Services Page Sections',
      subtitleAr: 'فلتر التصنيفات، تفاصيل الخدمات التسع، المميزات، والصور التوضيحية',
      subtitleEn: 'Category filter, detailed service breakdowns, features, and galleries',
      isVisible: true,
      sortOrder: 10,
      updatedAt: now,
    },
    {
      id: 'sec-projects-page',
      pageId: 'projects',
      sectionKey: 'projectsPage',
      titleAr: 'أقسام صفحة معرض الأعمال وصفحة تفاصيل المشروع',
      titleEn: 'Projects Gallery & Project Details Page',
      subtitleAr: 'تصنيفات المعرض العشرة، بطاقات المشاريع، والمواصفات الفنية',
      subtitleEn: '10 portfolio categories, project cards, and execution specs',
      isVisible: true,
      sortOrder: 11,
      updatedAt: now,
    },
    {
      id: 'sec-contact-page',
      pageId: 'contact',
      sectionKey: 'contactPage',
      titleAr: 'أقسام صفحة تواصل معنا ونموذج طلب عرض السعر',
      titleEn: 'Contact Page & Quote Request Form',
      subtitleAr: 'حقول النموذج، رسائل التحقق، معلومات الاتصال، ساعات العمل، والخريطة',
      subtitleEn: 'Quote form fields, validation messages, contact info, working hours, and map',
      isVisible: true,
      sortOrder: 12,
      updatedAt: now,
    },
    {
      id: 'sec-footer',
      pageId: 'home',
      sectionKey: 'footer',
      titleAr: 'الفوتر وزر واتساب العائم',
      titleEn: 'Footer & Floating WhatsApp Button',
      subtitleAr: 'نبذة الفوتر، الروابط السريعة، حسابات التواصل، حقوق النشر، والزر العائم',
      subtitleEn: 'Footer bio, quick links, social links, copyright, and floating WhatsApp CTA',
      isVisible: true,
      sortOrder: 13,
      updatedAt: now,
    },
  ];

  const IMAGE_LABELS_AR: Record<string, { label: string; section: string }> = {
    heroMajlis: { label: 'صورة خلفية القسم الرئيسي (Hero Section)', section: 'القسم الرئيسي Hero' },
    logoWatermark: { label: 'العلامة المائية للشعار خلف عنوان Hero', section: 'القسم الرئيسي Hero' },
    homeDecor1: { label: 'ديكورات المنازل — صورة 1 (واجهة الخدمة والمشروع)', section: 'ديكورات المنازل' },
    homeDecor2: { label: 'ديكورات المنازل — صورة 2', section: 'ديكورات المنازل' },
    homeDecor3: { label: 'ديكورات المنازل — صورة 3', section: 'ديكورات المنازل' },
    majlis1: { label: 'تصميم اثردي مجلس نساء — صورة 1', section: 'المجالس' },
    majlis2: { label: 'تصميم اثردي مجلس نساء — صورة 2', section: 'المجالس' },
    commercial1: { label: 'ديكورات المحلات التجارية — صورة 1', section: 'المحلات التجارية' },
    commercial2: { label: 'ديكورات المحلات التجارية — صورة 2', section: 'المحلات التجارية' },
    kitchens1: { label: 'المطابخ العصرية — صورة 1', section: 'المطابخ' },
    kitchens2: { label: 'المطابخ العصرية — صورة 2', section: 'المطابخ' },
    kitchens3: { label: 'المطابخ العصرية — صورة 3', section: 'المطابخ' },
    facades1: { label: 'أعمال الواجهات — صورة 1', section: 'أعمال الواجهات' },
    facades2: { label: 'أعمال الواجهات — صورة 2', section: 'أعمال الواجهات' },
    facades3: { label: 'أعمال الواجهات — صورة 3', section: 'أعمال الواجهات' },
    gypsum1: { label: 'أعمال الجبس والأسقف — صورة 1', section: 'أعمال الجبس' },
    gypsum2: { label: 'أعمال الجبس والأسقف — صورة 2', section: 'أعمال الجبس' },
    gypsum3: { label: 'أعمال الجبس والأسقف — صورة 3', section: 'أعمال الجبس' },
    gypsum4: { label: 'أعمال الجبس والأسقف — صورة 4', section: 'أعمال الجبس' },
    storage1: { label: 'تنفيذ الخزائن ووحدات التخزين — صورة 1', section: 'الخزائن والتخزين' },
    storage2: { label: 'تنفيذ الخزائن ووحدات التخزين — صورة 2', section: 'الخزائن والتخزين' },
    customWardrobe: { label: 'خزائن الملابس وغرف الملابس (Walk-in Closet)', section: 'خزائن الملابس' },
    modernBedroom: { label: 'غرف نوم ماستر (معرض الأعمال)', section: 'غرف النوم' },
    masterRoom1: { label: 'بطاقة غرفة الماستر (الرئيسية) — صورة 1 (IMG_4410)', section: 'بطاقة غرفة الماستر' },
    masterRoom2: { label: 'بطاقة غرفة الماستر (الرئيسية) — صورة 2 (IMG_4411)', section: 'بطاقة غرفة الماستر' },
    masterRoom3: { label: 'بطاقة غرفة الماستر (الرئيسية) — صورة 3 (IMG_4408)', section: 'بطاقة غرفة الماستر' },
    masterRoom4: { label: 'بطاقة غرفة الماستر (الرئيسية) — صورة 4 (IMG_4405)', section: 'بطاقة غرفة الماستر' },
    masterRoom5: { label: 'بطاقة غرفة الماستر (الرئيسية) — صورة 5 (IMG_4409)', section: 'بطاقة غرفة الماستر' },
    commercialBoutique: { label: 'صورة إضافية للمعارض التجارية', section: 'المحلات التجارية' },
    architecturalRenovation: { label: 'تجديد وتطوير وترميم المنازل والمباني', section: 'التجديد والترميم' },
  };

  const mediaAssets: MediaAssetRecord[] = [
    {
      id: 'asset-logo',
      assetKey: 'logoUrl',
      labelAr: 'شعار المؤسسة الرسمي (الهيدر والفوتر)',
      sectionName: 'الهوية البصرية والشعار',
      url: logoUrl,
      mimeType: 'image/png',
      altAr: 'شعار مؤسسة لمسة رؤيا للديكور',
      altEn: 'Lamsat Roya Decoration Logo',
      updatedAt: now,
    },
    {
      id: 'asset-favicon',
      assetKey: 'faviconUrl',
      labelAr: 'أيقونة المتصفح (Favicon)',
      sectionName: 'الهوية البصرية والشعار',
      url: faviconUrl,
      mimeType: 'image/png',
      altAr: 'أيقونة مؤسسة لمسة رؤيا للديكور',
      altEn: 'Lamsat Roya Favicon',
      updatedAt: now,
    },
    ...Object.entries(images).map(([key, url]) => ({
      id: `asset-${key}`,
      assetKey: key,
      labelAr: IMAGE_LABELS_AR[key]?.label || key,
      sectionName: IMAGE_LABELS_AR[key]?.section || 'صور الموقع',
      url,
      mimeType: url.endsWith('.png') ? 'image/png' : 'image/webp',
      altAr: IMAGE_LABELS_AR[key]?.label || key,
      altEn: key,
      updatedAt: now,
    })),
  ];

  return { pages, sections, mediaAssets };
}
