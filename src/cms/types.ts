import { BilingualText, Language, WorkingDay } from '../data/company';
import { ProjectCategoryId, ProjectItem } from '../data/projects';
import { ServiceCategory, ServiceItem } from '../data/services';

export interface MediaAssetRecord {
  id: string;
  assetKey: string;
  labelAr: string;
  sectionName: string;
  url: string;
  storagePath?: string;
  mimeType: string;
  altAr?: string;
  altEn?: string;
  updatedAt: string;
}

export interface PageRecord {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  seoTitleAr: string;
  seoTitleEn: string;
  seoDescriptionAr: string;
  seoDescriptionEn: string;
  isPublished: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface SectionRecord {
  id: string;
  pageId: string;
  sectionKey: string;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  isVisible: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  adminEmail: string;
  actionType: 'update' | 'create' | 'delete' | 'restore' | 'security' | 'upload';
  targetSection: string;
  summaryAr: string;
  createdAt: string;
}

export interface ContentBackupRecord {
  id: string;
  versionNumber: number;
  labelAr: string;
  createdBy: string;
  createdAt: string;
  snapshot: CmsContentSnapshot;
}

export interface AdminRoleRecord {
  id: string;
  email: string;
  role: 'super_admin';
  permissions: string[];
  lastLoginAt: string;
  updatedAt: string;
}

export interface CmsContentSnapshot {
  version: number;
  updatedAt: string;
  updatedBy: string;
  companyInfo: {
    nameAr: string;
    nameEn: string;
    shortNameAr: string;
    shortNameEn: string;
    brandWordmarkAr: string;
    brandWordmarkEn: string;
    logoUrl: string;
    faviconUrl: string;
    defaultLanguage: Language;
    cityAr: string;
    cityEn: string;
    districtAr: string;
    districtEn: string;
    countryAr: string;
    countryEn: string;
    fullAddress: BilingualText;
    experienceYears: number;
    warrantyYears: number;
    phoneDisplay: string;
    phoneRaw: string;
    whatsappNumber: string;
    email: string;
    social: {
      instagram: string;
      snapchat: string;
      tiktok: string;
      googleMaps: string;
    };
    googleMapsEmbedUrl: string;
    seo: {
      titleAr: string;
      titleEn: string;
      descriptionAr: string;
      descriptionEn: string;
      keywords: string;
      ogImage: string;
    };
    heroStats: Array<{
      id: string;
      value: BilingualText;
      label: BilingualText;
      isGoldValue: boolean;
    }>;
    homeServiceTitleOverrides: Record<string, BilingualText>;
    linksAndButtons: {
      heroPrimaryDestination: string;
      heroSecondaryPath: string;
      homeBriefLinkPath: string;
      homeServicesAllPath: string;
      homePortfolioAllPath: string;
      aboutContactBtnPath: string;
      whatsappMessages: {
        header: BilingualText;
        footer: BilingualText;
        hero: BilingualText;
        homeCta: BilingualText;
        testimonials: BilingualText;
        about: BilingualText;
      };
    };
    workingHours: WorkingDay[];
    targetAudiences: BilingualText[];
    whyChooseUs: Array<{
      index: string;
      title: BilingualText;
      description: BilingualText;
    }>;
    verifiedTestimonials: Array<{
      id: string;
      clientName: BilingualText;
      projectType: BilingualText;
      comment: BilingualText;
      date: string;
    }>;
  };
  images: Record<string, string>;
  services: ServiceItem[];
  serviceCategories: Array<{ id: ServiceCategory; label: BilingualText }>;
  projects: ProjectItem[];
  projectCategories: Array<{ id: ProjectCategoryId; label: BilingualText }>;
  translations: {
    ar: Record<string, any>;
    en: Record<string, any>;
  };
  pages: PageRecord[];
  sections: SectionRecord[];
  mediaAssets: MediaAssetRecord[];
}

export interface CmsDatabasePayload {
  snapshot: CmsContentSnapshot;
  auditLogs: AuditLogRecord[];
  backups: ContentBackupRecord[];
  admins: AdminRoleRecord[];
}
