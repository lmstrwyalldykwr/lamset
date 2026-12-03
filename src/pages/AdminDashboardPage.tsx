import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Eye,
  FileText,
  FolderKanban,
  History,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  changeAdminPassword,
  confirmAdminEmailChange,
  loginAdmin,
  requestAdminEmailChange,
  revokeOtherAdminSessions,
  verifyAdminSession,
} from '../cms/adminAuth';
import {
  buildSnapshotFromLiveModules,
  getAdminSessionToken,
  isStaticHost,
  propagateImageReplacementInSnapshot,
  publishCmsSnapshot,
  runSupabaseDiagnostics,
  setAdminSessionToken,
  useCmsState,
} from '../cms/cmsState';
import {
  fetchAuditAndBackupsFromSupabase,
  getSupabaseStatus,
  uploadImageToSupabaseStorage,
} from '../cms/supabaseClient';
import {
  AuditLogRecord,
  CmsContentSnapshot,
  ContentBackupRecord,
} from '../cms/types';
import {
  PROJECT_CATEGORIES,
  ProjectCategoryId,
  ProjectItem,
} from '../data/projects';
import {
  SERVICE_CATEGORIES,
  ServiceCategory,
  ServiceItem,
} from '../data/services';

interface AdminDashboardPageProps {
  onNavigate: (path: string) => void;
}

type AdminTabId =
  | 'overview'
  | 'sections'
  | 'texts'
  | 'services'
  | 'projects'
  | 'media'
  | 'links_contact'
  | 'settings_seo'
  | 'backups_logs'
  | 'security';

type SectionSubTabId =
  | 'header_footer'
  | 'hero'
  | 'home_brief'
  | 'home_services_portfolio'
  | 'why_us'
  | 'testimonials'
  | 'home_cta'
  | 'about_page'
  | 'services_projects_pages'
  | 'contact_page';

const IMAGE_KEY_LABELS: Record<string, string> = {
  heroMajlis: 'صورة الواجهة الرئيسية (Hero Majlis)',
  logoWatermark: 'شعار العلامة المائية (Logo Watermark)',
  homeDecor1: 'ديكورات المنازل 1',
  homeDecor2: 'ديكورات المنازل 2',
  homeDecor3: 'ديكورات المنازل 3',
  majlis1: 'المجالس 1',
  majlis2: 'المجالس 2',
  commercial1: 'المحلات التجارية 1',
  commercial2: 'المحلات التجارية 2',
  kitchens1: 'المطابخ 1',
  kitchens2: 'المطابخ 2',
  kitchens3: 'المطابخ 3',
  facades1: 'أعمال الواجهات 1',
  facades2: 'أعمال الواجهات 2',
  facades3: 'أعمال الواجهات 3',
  gypsum1: 'أعمال الجبس 1',
  gypsum2: 'أعمال الجبس 2',
  gypsum3: 'أعمال الجبس 3',
  gypsum4: 'أعمال الجبس 4',
  storage1: 'الخزائن والتخزين 1',
  storage2: 'الخزائن والتخزين 2',
  customWardrobe: 'تفصيل خزائن الملابس الرئيسية',
  modernBedroom: 'غرف نوم ماستر',
  masterRoom1: 'غرفة الماستر 1 (IMG_4410)',
  masterRoom2: 'غرفة الماستر 2 (IMG_4411)',
  masterRoom3: 'غرفة الماستر 3 (IMG_4408)',
  masterRoom4: 'غرفة الماستر 4 (IMG_4405)',
  masterRoom5: 'غرفة الماستر 5 (IMG_4409)',
  commercialBoutique: 'معرض تجاري فاخر',
  architecturalRenovation: 'تجديد وترميم معماري',
};

const TRANSLATION_CATEGORY_LABELS: Record<string, string> = {
  nav: 'الهيدر والقائمة العلوية (nav)',
  hero: 'القسم الرئيسي في الواجهة (hero)',
  homeBrief: 'نبذة الصفحة الرئيسية والركائز (homeBrief)',
  homeServices: 'قسم الخدمات في الرئيسية (homeServices)',
  homePortfolio: 'قسم معرض الأعمال في الرئيسية (homePortfolio)',
  homeWhyUs: 'قسم لماذا تختارنا (homeWhyUs)',
  homeTestimonials: 'قسم تقييمات العملاء (homeTestimonials)',
  homeCta: 'بانر الدعوة للتواصل في الرئيسية (homeCta)',
  aboutPage: 'صفحة من نحن (aboutPage)',
  servicesPage: 'صفحة الخدمات (servicesPage)',
  projectsPage: 'صفحة المشاريع (projectsPage)',
  projectDetails: 'صفحة تفاصيل المشروع (projectDetails)',
  contactPage: 'صفحة تواصل معنا ونموذج الاستشارة (contactPage)',
  footer: 'الفوتر السفلي (footer)',
  modal: 'النوافذ المنبثقة (modal)',
  lightbox: 'عارض الصور المكبر (lightbox)',
  common: 'نصوص عامة ومشتركة (common)',
};

function flattenTranslationPaths(
  obj: Record<string, unknown>,
  prefix = ''
): { path: string; value: string }[] {
  const result: { path: string; value: string }[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const cur = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') {
      result.push({ path: cur, value: v });
    } else if (Array.isArray(v)) {
      v.forEach((item, idx) => {
        if (typeof item === 'string') {
          result.push({ path: `${cur}.${idx}`, value: item });
        } else if (item && typeof item === 'object') {
          result.push(
            ...flattenTranslationPaths(item as Record<string, unknown>, `${cur}.${idx}`)
          );
        }
      });
    } else if (v && typeof v === 'object') {
      result.push(...flattenTranslationPaths(v as Record<string, unknown>, cur));
    }
  }
  return result;
}

function setByDotPath(root: Record<string, unknown>, dotPath: string, newVal: string) {
  const parts = dotPath.split('.');
  let current: unknown = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (Array.isArray(current)) {
      current = current[Number(key)];
    } else if (current && typeof current === 'object') {
      current = (current as Record<string, unknown>)[key];
    }
  }
  const last = parts[parts.length - 1];
  if (Array.isArray(current)) {
    current[Number(last)] = newVal;
  } else if (current && typeof current === 'object') {
    (current as Record<string, unknown>)[last] = newVal;
  }
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({ onNavigate }) => {
  const liveCms = useCmsState();

  // Set page title to Admin Dashboard
  useEffect(() => {
    document.title = 'Admin Dashboard';
    document.documentElement.dir = 'rtl';
    document.documentElement.lang = 'ar';
  }, []);

  // Auth states
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [loginEmail, setLoginEmail] = useState<string>('');
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [loginError, setLoginError] = useState<string>('');
  const [loginLoading, setLoginLoading] = useState<boolean>(false);

  // Dashboard working draft snapshot
  const [draft, setDraft] = useState<CmsContentSnapshot>(() =>
    buildSnapshotFromLiveModules()
  );
  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');
  const [activeSectionSubTab, setActiveSectionSubTab] =
    useState<SectionSubTabId>('hero');

  // Status & Toast notifications
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Media preview modal before publishing
  const [pendingMediaUpload, setPendingMediaUpload] = useState<{
    targetType:
      | 'image_key'
      | 'logo'
      | 'favicon'
      | 'service_main'
      | 'service_gallery'
      | 'project_main'
      | 'project_gallery';
    targetKey: string;
    fileName: string;
    mimeType: string;
    dataUrl: string;
    sizeBytes: number;
    file?: File;
  } | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetConfig, setUploadTargetConfig] = useState<{
    targetType:
      | 'image_key'
      | 'logo'
      | 'favicon'
      | 'service_main'
      | 'service_gallery'
      | 'project_main'
      | 'project_gallery';
    targetKey: string;
  } | null>(null);

  // Texts filter
  const [textSearchQuery, setTextSearchQuery] = useState<string>('');
  const [selectedTextCategory, setSelectedTextCategory] = useState<string>('all');

  // Services & Projects selection
  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    draft.services[0]?.id || ''
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    draft.projects[0]?.id || ''
  );

  // Audit logs & backups
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [backups, setBackups] = useState<ContentBackupRecord[]>([]);
  const [backupLabelInput, setBackupLabelInput] = useState<string>('');
  const [showSqlModal, setShowSqlModal] = useState<boolean>(false);

  // Account & Security states
  const [secCurrentPasswordForEmail, setSecCurrentPasswordForEmail] = useState<string>('');
  const [secNewEmail, setSecNewEmail] = useState<string>('');
  const [secEmailOtpCode, setSecEmailOtpCode] = useState<string>('');
  const [secGeneratedCodeHint, setSecGeneratedCodeHint] = useState<string>('');
  const [secEmailStep, setSecEmailStep] = useState<'request' | 'confirm'>('request');

  const [secCurrentPassword, setSecCurrentPassword] = useState<string>('');
  const [secNewPassword, setSecNewPassword] = useState<string>('');
  const [secConfirmPassword, setSecConfirmPassword] = useState<string>('');

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  // Sync draft when liveCms version or updatedAt updates from authoritative DB
  useEffect(() => {
    setDraft(JSON.parse(JSON.stringify(liveCms.snapshot)));
  }, [liveCms.snapshot.version, liveCms.snapshot.updatedAt]);

  // Verify existing session token on mount and refresh 12-table admin diagnostics
  useEffect(() => {
    runSupabaseDiagnostics().catch(() => {
      // Non-fatal
    });
    const checkSession = async () => {
      const result = await verifyAdminSession();
      if (result.authenticated) {
        setIsAuthenticated(true);
        setAdminEmail(result.email || 'lmstrwyalldykwr@gmail.com');
        setAuthChecking(false);
        return;
      }
      setAdminSessionToken(null);
      setIsAuthenticated(false);
      setAuthChecking(false);
    };
    checkSession();
  }, []);

  // Load full admin dashboard data (audit logs & backups) once authenticated
  const fetchAdminMetadata = async () => {
    if (!isStaticHost()) {
      try {
        const res = await fetch('/api/cms/state', { cache: 'no-store' });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs);
          if (Array.isArray(data.backups)) setBackups(data.backups);
          if (Array.isArray(data.admins) && data.admins[0]?.email) {
            setAdminEmail(data.admins[0].email);
          }
          return;
        }
      } catch {
        // Fallback to Supabase metadata
      }
    }

    const sbMeta = await fetchAuditAndBackupsFromSupabase();
    if (sbMeta.auditLogs.length > 0 || sbMeta.backups.length > 0) {
      setAuditLogs(sbMeta.auditLogs);
      setBackups(sbMeta.backups);
      return;
    }

    if (Array.isArray(liveCms.auditLogs)) setAuditLogs(liveCms.auditLogs);
    if (Array.isArray(liveCms.backups)) setBackups(liveCms.backups);
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchAdminMetadata();
    }
  }, [isAuthenticated, liveCms.snapshot.version, liveCms.snapshot.updatedAt]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    if (!loginEmail.trim() || !loginPassword.trim()) {
      setLoginError('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setLoginLoading(true);
    try {
      const result = await loginAdmin(loginEmail.trim(), loginPassword);
      if (!result.ok) {
        setLoginError(result.error || 'بيانات تسجيل الدخول غير صحيحة.');
        setLoginLoading(false);
        return;
      }
      setAdminEmail(result.email || loginEmail.trim());
      setIsAuthenticated(true);
      setLoginPassword('');
      setLoginError('');
    } catch {
      setLoginError('تعذر التحقق من بيانات الدخول، يرجى المحاولة مرة أخرى.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    const token = getAdminSessionToken();
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore
      }
    }
    setAdminSessionToken(null);
    setIsAuthenticated(false);
    setLoginPassword('');
  };

  // Master Save & Publish handler (Updates Live Site + Backend DB + Supabase 12 Tables + Realtime Broadcast)
  const handleSaveAndPublish = async (
    customSummary = 'تحديث محتوى الموقع من لوحة التحكم',
    overrideDraft?: CmsContentSnapshot
  ) => {
    setIsSaving(true);
    try {
      const targetSnapshot = overrideDraft || draft;
      const result = await publishCmsSnapshot(targetSnapshot, customSummary);
      if (result.ok) {
        setDraft(JSON.parse(JSON.stringify(result.snapshot)));
        showToast(
          'success',
          result.message ||
            'تم الحفظ والنشر بنجاح! جميع التعديلات ظهرت فوراً على الموقع المباشر.'
        );
        fetchAdminMetadata();
      } else {
        showToast(
          'error',
          result.error ||
            'فشل حفظ التعديلات في قاعدة بيانات Supabase! تأكد من الاتصال بقاعدة البيانات قبل المعاينة.'
        );
      }
    } catch {
      showToast('error', 'حدث خطأ غير متوقع أثناء الحفظ في قاعدة البيانات.');
    } finally {
      setIsSaving(false);
    }
  };

  // Trigger file picker for image upload with preview before publish
  const triggerImageUpload = (
    targetType:
      | 'image_key'
      | 'logo'
      | 'favicon'
      | 'service_main'
      | 'service_gallery'
      | 'project_main'
      | 'project_gallery',
    targetKey: string
  ) => {
    setUploadTargetConfig({ targetType, targetKey });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTargetConfig) return;

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      showToast('error', 'صيغة الصورة غير مدعومة. يرجى اختيار ملف JPG أو PNG أو WEBP.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPendingMediaUpload({
        targetType: uploadTargetConfig.targetType,
        targetKey: uploadTargetConfig.targetKey,
        fileName: file.name,
        mimeType: file.type,
        dataUrl,
        sizeBytes: file.size,
        file,
      });
    };
    reader.readAsDataURL(file);
  };

  const confirmAndPublishMediaUpload = async () => {
    if (!pendingMediaUpload) return;
    setUploadingMedia(true);
    try {
      const token = getAdminSessionToken();
      const staticHost = isStaticHost();
      let finalUrl = '';
      let sbUploadError = '';

      // 1. Upload to Express persistent storage ONLY when running on full-stack Node host
      if (token && !staticHost) {
        try {
          const res = await fetch('/api/admin/media/upload', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              assetKey: `${pendingMediaUpload.targetType}_${pendingMediaUpload.targetKey}`,
              fileName: pendingMediaUpload.fileName,
              mimeType: pendingMediaUpload.mimeType,
              base64Data: pendingMediaUpload.dataUrl,
              labelAr: pendingMediaUpload.fileName,
            }),
          });
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/json')) {
            const data = await res.json();
            if (data.url) finalUrl = data.url;
          }
        } catch {
          // Proceed directly to Supabase Storage upload
        }
      }

      // 2. Upload directly to Supabase Storage bucket `site-media`
      if (pendingMediaUpload.file) {
        const sbUpload = await uploadImageToSupabaseStorage(pendingMediaUpload.file);
        if (sbUpload.publicUrl) {
          // On static production hosts, always prefer the global Supabase Storage CDN URL
          if (staticHost || !finalUrl) {
            finalUrl = sbUpload.publicUrl;
          }
        } else if (sbUpload.error) {
          sbUploadError = sbUpload.error;
        }
      }

      if (!finalUrl) {
        showToast(
          'error',
          sbUploadError ||
            'فشل رفع الصورة إلى حاوية site-media في Supabase. تأكد من الاتصال وصلاحيات Storage.'
        );
        return;
      }

      // 3. Apply new image URL into draft (propagating shared image replacements) and publish
      let nextDraft: CmsContentSnapshot = JSON.parse(JSON.stringify(draft));
      const { targetType, targetKey } = pendingMediaUpload;

      if (targetType === 'image_key') {
        const oldUrl = (nextDraft.images as Record<string, string>)[targetKey] || '';
        (nextDraft.images as Record<string, string>)[targetKey] = finalUrl;
        nextDraft = propagateImageReplacementInSnapshot(
          nextDraft,
          oldUrl,
          finalUrl,
          targetKey
        );
      } else if (targetType === 'logo') {
        const oldUrl = nextDraft.companyInfo.logoUrl || '';
        nextDraft.companyInfo.logoUrl = finalUrl;
        nextDraft = propagateImageReplacementInSnapshot(
          nextDraft,
          oldUrl,
          finalUrl,
          'logoUrl'
        );
      } else if (targetType === 'favicon') {
        const oldUrl = nextDraft.companyInfo.faviconUrl || '';
        nextDraft.companyInfo.faviconUrl = finalUrl;
        nextDraft = propagateImageReplacementInSnapshot(
          nextDraft,
          oldUrl,
          finalUrl,
          'faviconUrl'
        );
      } else if (targetType === 'service_main') {
        const srv = nextDraft.services.find((s) => s.id === targetKey);
        if (srv) {
          srv.image = finalUrl;
          if (!srv.relatedImages.includes(finalUrl)) {
            srv.relatedImages.unshift(finalUrl);
          }
        }
      } else if (targetType === 'service_gallery') {
        const srv = nextDraft.services.find((s) => s.id === targetKey);
        if (srv) srv.relatedImages.push(finalUrl);
      } else if (targetType === 'project_main') {
        const prj = nextDraft.projects.find((p) => p.id === targetKey);
        if (prj) {
          prj.coverImage = finalUrl;
          if (!prj.gallery.includes(finalUrl)) {
            prj.gallery.unshift(finalUrl);
          }
        }
      } else if (targetType === 'project_gallery') {
        const prj = nextDraft.projects.find((p) => p.id === targetKey);
        if (prj) prj.gallery.push(finalUrl);
      }

      setDraft(nextDraft);
      setPendingMediaUpload(null);
      await handleSaveAndPublish(
        `رفع وتحديث صورة (${pendingMediaUpload.fileName})`,
        nextDraft
      );
    } catch {
      showToast('error', 'فشل رفع الصورة إلى السحابة، يرجى التحقق من اتصال Supabase.');
    } finally {
      setUploadingMedia(false);
    }
  };

  // Flattened texts for the Complete Texts Manager
  const allTranslationEntries = useMemo(() => {
    const arFlat = flattenTranslationPaths(
      draft.translations.ar as unknown as Record<string, unknown>
    );
    const enMap = new Map<string, string>();
    flattenTranslationPaths(
      draft.translations.en as unknown as Record<string, unknown>
    ).forEach((item) => enMap.set(item.path, item.value));

    return arFlat.map((item) => {
      const category = item.path.split('.')[0] || 'common';
      return {
        path: item.path,
        category,
        ar: item.value,
        en: enMap.get(item.path) ?? '',
      };
    });
  }, [draft.translations]);

  const filteredTranslationEntries = useMemo(() => {
    const q = textSearchQuery.trim().toLowerCase();
    return allTranslationEntries.filter((entry) => {
      if (selectedTextCategory !== 'all' && entry.category !== selectedTextCategory) {
        return false;
      }
      if (!q) return true;
      return (
        entry.path.toLowerCase().includes(q) ||
        entry.ar.toLowerCase().includes(q) ||
        entry.en.toLowerCase().includes(q)
      );
    });
  }, [allTranslationEntries, selectedTextCategory, textSearchQuery]);

  const updateTranslationText = (dotPath: string, lang: 'ar' | 'en', newVal: string) => {
    setDraft((prev) => {
      const next: CmsContentSnapshot = JSON.parse(JSON.stringify(prev));
      setByDotPath(
        next.translations[lang] as unknown as Record<string, unknown>,
        dotPath,
        newVal
      );
      return next;
    });
  };

  // Backup creation & restoration
  const handleCreateBackup = async () => {
    const label =
      backupLabelInput.trim() ||
      `نسخة احتياطية يدوية (الإصدار v${draft.version})`;
    await handleSaveAndPublish(label);
    setBackupLabelInput('');
  };

  const handleRestoreBackup = async (backupId: string) => {
    const token = getAdminSessionToken();
    setIsSaving(true);
    try {
      const foundLocal = backups.find((b) => b.id === backupId);
      try {
        const res = await fetch('/api/admin/cms/restore', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ backupId }),
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          if (data.snapshot) {
            setDraft(JSON.parse(JSON.stringify(data.snapshot)));
            await publishCmsSnapshot(
              data.snapshot,
              `استعادة نسخة احتياطية (${backupId})`
            );
            showToast('success', 'تمت استعادة النسخة الاحتياطية وتحديث الموقع فوراً!');
            fetchAdminMetadata();
            return;
          }
        }
      } catch {
        // Fallback to local/Supabase backup snapshot restoration
      }

      if (foundLocal?.snapshot) {
        setDraft(JSON.parse(JSON.stringify(foundLocal.snapshot)));
        await publishCmsSnapshot(
          foundLocal.snapshot,
          `استعادة نسخة احتياطية (${foundLocal.labelAr})`
        );
        showToast('success', 'تمت استعادة النسخة الاحتياطية وتحديث الموقع فوراً!');
        fetchAdminMetadata();
      } else {
        showToast('error', 'فشل استعادة النسخة الاحتياطية.');
      }
    } catch {
      showToast('error', 'حدث خطأ أثناء استعادة النسخة الاحتياطية.');
    } finally {
      setIsSaving(false);
    }
  };

  // Account & Security Actions
  const handleRequestEmailChangeCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await requestAdminEmailChange(
      secCurrentPasswordForEmail,
      secNewEmail.trim()
    );
    if (!res.ok) {
      showToast('error', res.error || 'تعذر إرسال رمز التحقق.');
      return;
    }
    setSecGeneratedCodeHint(res.verificationCode || '');
    setSecEmailStep('confirm');
    showToast('success', res.message || 'تم إنشاء رمز التحقق لتأكيد البريد الجديد.');
  };

  const handleConfirmEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await confirmAdminEmailChange(secEmailOtpCode.trim());
    if (!res.ok) {
      showToast('error', res.error || 'رمز التحقق غير صحيح.');
      return;
    }
    if (res.email) setAdminEmail(res.email);
    setSecCurrentPasswordForEmail('');
    setSecNewEmail('');
    setSecEmailOtpCode('');
    setSecGeneratedCodeHint('');
    setSecEmailStep('request');
    showToast('success', 'تم تحديث البريد الإلكتروني للمدير بنجاح!');
    fetchAdminMetadata();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await changeAdminPassword(
      secCurrentPassword,
      secNewPassword,
      secConfirmPassword
    );
    if (!res.ok) {
      showToast('error', res.error || 'تعذر تغيير كلمة المرور.');
      return;
    }
    setSecCurrentPassword('');
    setSecNewPassword('');
    setSecConfirmPassword('');
    showToast('success', res.message || 'تم تحديث كلمة المرور وتشفيرها بنجاح!');
    fetchAdminMetadata();
  };

  const handleLogoutOtherSessions = async () => {
    const res = await revokeOtherAdminSessions();
    if (res.ok) {
      showToast('success', res.message);
      fetchAdminMetadata();
    }
  };

  // Loading session state
  if (authChecking) {
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-[#071A35] text-[#F5F1E8] flex items-center justify-center p-6"
      >
        <div className="flex items-center gap-3 text-sm text-[#DCC18A]">
          <RefreshCw className="w-5 h-5 animate-spin text-[#C9A45C]" />
          <span>جاري التحقق من جلسة الأمان...</span>
        </div>
      </div>
    );
  }

  // STRICT REQUIREMENT: Unauthenticated /admin shows ONLY the Login Page with strictly:
  // 1. Email field
  // 2. Password field
  // 3. Login button
  if (!isAuthenticated) {
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-[#071A35] text-[#F5F1E8] flex items-center justify-center px-4 py-12"
      >
        <div className="w-full max-w-md bg-[#0B1D38] border border-[#C9A45C]/35 rounded-2xl p-8 sm:p-10 shadow-2xl">
          <div className="text-center space-y-2 mb-8">
            <div className="w-12 h-12 rounded-xl bg-[#071A35] border border-[#C9A45C]/45 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-6 h-6 text-[#C9A45C]" />
            </div>
            <h1 className="text-2xl font-bold text-[#FFFFFF]">Admin Dashboard</h1>
            <p className="text-xs text-[#B8A98C]">
              لوحة التحكم الإدارية — مؤسسة لمسة رؤيا للديكور
            </p>
          </div>

          {loginError && (
            <div
              role="alert"
              className="mb-6 p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-center gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-5" noValidate>
            <div>
              <label
                htmlFor="admin-login-email"
                className="block text-xs font-semibold text-[#DCC18A] mb-2"
              >
                البريد الإلكتروني
              </label>
              <input
                id="admin-login-email"
                type="email"
                required
                autoComplete="username"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="example@gmail.com"
                dir="ltr"
                className="w-full px-4 py-3 rounded-xl bg-[#071A35] border border-[#C9A45C]/35 text-[#F5F1E8] text-sm focus:outline-none focus:border-[#C9A45C]"
              />
            </div>

            <div>
              <label
                htmlFor="admin-login-password"
                className="block text-xs font-semibold text-[#DCC18A] mb-2"
              >
                كلمة المرور
              </label>
              <input
                id="admin-login-password"
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••••"
                dir="ltr"
                className="w-full px-4 py-3 rounded-xl bg-[#071A35] border border-[#C9A45C]/35 text-[#F5F1E8] text-sm focus:outline-none focus:border-[#C9A45C]"
              />
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-3.5 px-6 rounded-xl bg-[#C9A45C] text-[#071A35] font-bold text-sm hover:bg-[#DCC18A] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loginLoading ? 'جاري التحقق...' : 'تسجيل الدخول'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Selected Service & Project objects
  const currentService: ServiceItem | undefined =
    draft.services.find((s) => s.id === selectedServiceId) || draft.services[0];
  const currentProject: ProjectItem | undefined =
    draft.projects.find((p) => p.id === selectedProjectId) || draft.projects[0];

  const sbStatus = getSupabaseStatus();

  const SIDEBAR_TABS: {
    id: AdminTabId;
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }[] = [
    {
      id: 'overview',
      label: 'نظرة عامة والربط اللحظي',
      icon: <Database className="w-4 h-4" />,
      badge: '12 جدول',
    },
    {
      id: 'sections',
      label: 'إدارة أقسام الموقع',
      icon: <LayoutGrid className="w-4 h-4" />,
    },
    {
      id: 'texts',
      label: 'إدارة النصوص بالكامل',
      icon: <FileText className="w-4 h-4" />,
      badge: `${allTranslationEntries.length}`,
    },
    {
      id: 'services',
      label: 'إدارة الخدمات',
      icon: <Wrench className="w-4 h-4" />,
      badge: `${draft.services.length}`,
    },
    {
      id: 'projects',
      label: 'إدارة المشاريع والأعمال',
      icon: <FolderKanban className="w-4 h-4" />,
      badge: `${draft.projects.length}`,
    },
    {
      id: 'media',
      label: 'إدارة الصور والوسائط',
      icon: <ImageIcon className="w-4 h-4" />,
      badge: `${Object.keys(draft.images).length}`,
    },
    {
      id: 'links_contact',
      label: 'الأزرار والروابط والتواصل',
      icon: <Link2 className="w-4 h-4" />,
    },
    {
      id: 'settings_seo',
      label: 'الإعدادات العامة و SEO',
      icon: <Settings className="w-4 h-4" />,
    },
    {
      id: 'backups_logs',
      label: 'السجل والنسخ الاحتياطية',
      icon: <History className="w-4 h-4" />,
    },
    {
      id: 'security',
      label: 'إعدادات الحساب والأمان',
      icon: <ShieldCheck className="w-4 h-4" />,
    },
  ];

  return (
    <div dir="rtl" className="min-h-screen bg-[#F5F1E8] text-[#292B30] flex flex-col">
      {/* Hidden File Input for Image Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 left-6 z-50 max-w-md px-5 py-4 rounded-xl shadow-2xl border flex items-center gap-3 text-sm font-semibold transition-all ${
            toast.type === 'success'
              ? 'bg-[#071A35] text-[#F5F1E8] border-[#C9A45C]'
              : 'bg-red-950 text-red-100 border-red-500'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-[#C9A45C] shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Image Preview Modal Before Publishing */}
      {pendingMediaUpload && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] rounded-2xl max-w-lg w-full p-6 border border-[#C9A45C]/40 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-[#B8A98C]/30 pb-3">
              <h3 className="text-lg font-bold text-[#071A35]">
                معاينة الصورة قبل النشر المباشر
              </h3>
              <button
                type="button"
                onClick={() => setPendingMediaUpload(null)}
                className="p-1.5 rounded-lg text-[#292B30]/60 hover:text-[#071A35]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-[#071A35] border border-[#B8A98C]/40 flex items-center justify-center">
                <img
                  src={pendingMediaUpload.dataUrl}
                  alt="معاينة الصورة"
                  className="max-h-72 w-auto object-contain"
                />
              </div>
              <div className="flex items-center justify-between text-xs text-[#292B30]/75 bg-[#F5F1E8] p-3 rounded-lg">
                <span>الملف: {pendingMediaUpload.fileName}</span>
                <span>
                  الحجم: {(pendingMediaUpload.sizeBytes / 1024).toFixed(1)} KB
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingMediaUpload(null)}
                className="px-4 py-2.5 rounded-xl border border-[#B8A98C]/50 text-xs font-semibold text-[#292B30]"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={uploadingMedia}
                onClick={confirmAndPublishMediaUpload}
                className="px-5 py-2.5 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {uploadingMedia ? 'جاري الرفع والنشر...' : 'اعتماد ونشر الصورة فوراً'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Admin Header */}
      <header className="bg-[#071A35] text-[#F5F1E8] border-b border-[#C9A45C]/30 sticky top-0 z-40">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0B1D38] border border-[#C9A45C]/45 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-[#C9A45C]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold text-[#FFFFFF]">
                  Admin Dashboard — لمسة رؤيا للديكور
                </h1>
                <span className="px-2 py-0.5 rounded bg-[#C9A45C]/20 border border-[#C9A45C]/40 text-[#DCC18A] text-[11px] font-semibold">
                  v{draft.version}
                </span>
              </div>
              <p className="text-[11px] text-[#B8A98C] hidden sm:block">
                نظام إدارة المحتوى المتكامل بالتحديث اللحظي Real-Time CMS ·{' '}
                {adminEmail}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Real-time & Database Live Status Badge */}
            <div
              className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1D38] border text-xs ${
                liveCms.supabaseConnected
                  ? 'border-emerald-500/35 text-emerald-300'
                  : liveCms.supabaseDiagnostics?.dnsOrNetworkError
                  ? 'border-red-500/45 text-red-300'
                  : 'border-amber-500/40 text-amber-300'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  liveCms.supabaseConnected
                    ? 'bg-emerald-400 animate-pulse'
                    : liveCms.supabaseDiagnostics?.dnsOrNetworkError
                    ? 'bg-red-400'
                    : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span>
                {liveCms.supabaseConnected
                  ? 'متصل بـ Supabase Real-Time'
                  : liveCms.supabaseDiagnostics?.dnsOrNetworkError
                  ? 'تعذر الاتصال بـ Supabase'
                  : 'جاري فحص الاتصال...'}
              </span>
            </div>

            {/* Preview Live Website */}
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C9A45C]/40 text-[#DCC18A] hover:bg-[#0B1D38] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>معاينة الموقع</span>
            </button>

            {/* Primary Save & Publish Button */}
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSaveAndPublish('حفظ ونشر التعديلات من لوحة التحكم')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C9A45C] text-[#071A35] hover:bg-[#DCC18A] text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'جاري النشر...' : 'حفظ ونشر التغييرات'}</span>
            </button>

            {/* Logout Button */}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-950/70 border border-red-500/35 text-red-200 hover:bg-red-900/70 text-xs font-semibold transition-colors cursor-pointer"
              title="تسجيل الخروج"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">تسجيل الخروج</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace Container */}
      <div className="max-w-[1600px] w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-4 sm:p-6">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3 space-y-2">
          <div className="bg-[#071A35] text-[#F5F1E8] rounded-2xl p-3 border border-[#C9A45C]/30 space-y-1">
            {SIDEBAR_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#C9A45C] text-[#071A35]'
                      : 'text-[#F5F1E8]/85 hover:bg-[#0B1D38] hover:text-[#DCC18A]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {tab.icon}
                    <span>{tab.label}</span>
                  </div>
                  {tab.badge && (
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] ${
                        active
                          ? 'bg-[#071A35] text-[#DCC18A]'
                          : 'bg-[#0B1D38] text-[#B8A98C]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Quick Live Save Card */}
          <div className="bg-[#FFFFFF] rounded-2xl p-4 border border-[#B8A98C]/35 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#071A35]">حالة المزامنة</span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                  liveCms.supabaseConnected
                    ? 'text-emerald-700 bg-emerald-100'
                    : liveCms.supabaseDiagnostics?.dnsOrNetworkError
                    ? 'text-red-700 bg-red-100'
                    : 'text-amber-700 bg-amber-100'
                }`}
              >
                {liveCms.supabaseConnected
                  ? 'Supabase متصل'
                  : liveCms.supabaseDiagnostics?.dnsOrNetworkError
                  ? 'انقطاع الاتصال'
                  : 'قيد الفحص'}
              </span>
            </div>
            <p className="text-xs text-[#292B30]/75 leading-relaxed">
              أي تعديل تقوم بحفظه يُكتب أولاً في قاعدة بيانات Supabase ثم يُنشر لحظياً على الموقع الحقيقي لجميع الزوار.
            </p>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSaveAndPublish('تحديث شامل للموقع')}
              className="w-full py-2.5 px-4 rounded-xl bg-[#071A35] text-[#DCC18A] hover:bg-[#0B1D38] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#C9A45C]" />
              <span>حفظ ونشر جميع التعديلات</span>
            </button>
          </div>
        </aside>

        {/* Main Content Panel */}
        <section className="lg:col-span-9 space-y-6">
          {/* TAB 1: OVERVIEW & REAL-TIME / SUPABASE STATUS */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Live Supabase Diagnostics Alert / Card */}
              <div
                className={`rounded-2xl p-5 border space-y-4 ${
                  liveCms.supabaseDiagnostics?.reachable &&
                  liveCms.supabaseDiagnostics?.tablesReady &&
                  liveCms.supabaseDiagnostics?.storageReady
                    ? 'bg-emerald-50/70 border-emerald-300'
                    : liveCms.supabaseDiagnostics
                    ? 'bg-red-50/90 border-red-300'
                    : 'bg-[#FFFFFF] border-[#B8A98C]/35'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[#071A35]">
                      فحص الربط المباشر مع Supabase (نفس المصدر للموقع المنشور ولوحة التحكم)
                    </h3>
                    <p className="text-xs text-[#292B30]/80 mt-0.5" dir="ltr">
                      {sbStatus.url} · bucket: {sbStatus.bucket}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await runSupabaseDiagnostics();
                      if (res.reachable && res.tablesReady && res.storageReady) {
                        showToast('success', 'جميع خدمات Supabase متصلة وتعمل بشكل سليم!');
                      } else {
                        showToast('error', res.errorDetail || 'تم رصد مشكلة في الاتصال بـ Supabase.');
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-2 hover:bg-[#0B1D38] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#C9A45C]" />
                    <span>فحص الاتصال الحي الآن</span>
                  </button>
                </div>

                {liveCms.supabaseDiagnostics?.errorDetail && (
                  <div className="p-3.5 rounded-xl bg-red-950/90 text-red-100 border border-red-500/50 text-xs leading-relaxed flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold">تنبيه حرج: التعديلات لن تظهر للزوار حالياً</p>
                      <p>{liveCms.supabaseDiagnostics.errorDetail}</p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/35">
                    <span className="text-[#292B30]/70 block">خادم Supabase و DNS</span>
                    <strong
                      className={
                        liveCms.supabaseDiagnostics?.reachable
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }
                    >
                      {liveCms.supabaseDiagnostics
                        ? liveCms.supabaseDiagnostics.reachable
                          ? 'متصل'
                          : 'غير قابل للوصول'
                        : 'قيد الفحص'}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/35">
                    <span className="text-[#292B30]/70 block">الجداول الـ 12</span>
                    <strong
                      className={
                        liveCms.supabaseDiagnostics?.tablesReady
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }
                    >
                      {liveCms.supabaseDiagnostics
                        ? liveCms.supabaseDiagnostics.tablesReady
                          ? 'جاهزة ومفتوحة للقراءة/الكتابة'
                          : `مفقودة/محجوبة (${liveCms.supabaseDiagnostics.missingTables.length})`
                        : 'قيد الفحص'}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/35">
                    <span className="text-[#292B30]/70 block">حاوية الصور (site-media)</span>
                    <strong
                      className={
                        liveCms.supabaseDiagnostics?.storageReady
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }
                    >
                      {liveCms.supabaseDiagnostics
                        ? liveCms.supabaseDiagnostics.storageReady
                          ? 'مفعّلة وجاهزة'
                          : 'غير مهيأة أو محجوبة'
                        : 'قيد الفحص'}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/35">
                    <span className="text-[#292B30]/70 block">البيانات المنشورة (site_settings)</span>
                    <strong
                      className={
                        liveCms.supabaseDiagnostics?.hasPublishedRow
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }
                    >
                      {liveCms.supabaseDiagnostics
                        ? liveCms.supabaseDiagnostics.hasPublishedRow
                          ? 'منشورة في القاعدة'
                          : 'غير منشورة بعد'
                        : 'قيد الفحص'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-[#071A35]">
                      لوحة القيادة — البنية البرمجية وقاعدة البيانات اللحظية
                    </h2>
                    <p className="text-xs text-[#292B30]/75 mt-1">
                      مرتبطة بقاعدة البيانات العلائقية (12 جدولاً) ونظام التحديث اللحظي Real-Time Sync.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={async () => {
                        setIsSaving(true);
                        const res = await publishCmsSnapshot(
                          draft,
                          'مزامنة شاملة لقاعدة بيانات Supabase'
                        );
                        setIsSaving(false);
                        if (res.ok && res.supabaseSynced) {
                          showToast(
                            'success',
                            'تمت المزامنة المباشرة مع سحابة Supabase بنجاح وتأكيد الحفظ!'
                          );
                        } else {
                          showToast(
                            'error',
                            res.error || 'فشلت المزامنة مع قاعدة بيانات Supabase!'
                          );
                        }
                      }}
                      className="px-4 py-2.5 rounded-xl bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-2 hover:bg-[#0B1D38] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#C9A45C]" />
                      <span>مزامنة فورية مع Supabase</span>
                    </button>
                  </div>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                  <div className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/30">
                    <span className="text-xs text-[#292B30]/75">إجمالي النصوص القابلة للتعديل</span>
                    <p className="text-2xl font-bold text-[#071A35] mt-1">
                      {allTranslationEntries.length}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/30">
                    <span className="text-xs text-[#292B30]/75">الخدمات المسجلة</span>
                    <p className="text-2xl font-bold text-[#071A35] mt-1">
                      {draft.services.length}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/30">
                    <span className="text-xs text-[#292B30]/75">المشاريع في المعرض</span>
                    <p className="text-2xl font-bold text-[#071A35] mt-1">
                      {draft.projects.length}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/30">
                    <span className="text-xs text-[#292B30]/75">الصور والوسائط</span>
                    <p className="text-2xl font-bold text-[#071A35] mt-1">
                      {Object.keys(draft.images).length}
                    </p>
                  </div>
                </div>
              </div>

              {/* 12 Database Tables Architecture */}
              <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[#071A35]">
                      جداول قاعدة البيانات المعتمدة (12 جدولاً علائقياً)
                    </h3>
                    <p className="text-xs text-[#292B30]/75">
                      Supabase Project:{' '}
                      <code className="text-[#071A35] font-mono bg-[#F5F1E8] px-1.5 py-0.5 rounded">
                        {sbStatus.url}
                      </code>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSqlModal((prev) => !prev)}
                    className="px-3.5 py-2 rounded-xl border border-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#F5F1E8] cursor-pointer"
                  >
                    {showSqlModal ? 'إخفاء ملف SQL للجداول' : 'عرض كود SQL للجداول (Supabase)'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {[
                    { key: 'site_settings', name: '1. site_settings', desc: 'إعدادات الموقع، الشعار، الأيقونة، و SEO' },
                    { key: 'pages', name: '2. pages', desc: 'صفحات الموقع (الرئيسية، من نحن، الخدمات، المشاريع، تواصل)' },
                    { key: 'sections', name: '3. sections', desc: 'الأقسام الداخلية، الترتيب، والركائز' },
                    { key: 'texts', name: '4. texts', desc: `جميع نصوص الموقع بالعربية والإنجليزية (${allTranslationEntries.length} مفتاح)` },
                    { key: 'media_assets', name: '5. media_assets', desc: 'جميع صور الموقع، الخلفيات، ومعرض الأعمال' },
                    { key: 'services', name: '6. services', desc: `بيانات وصور ومميزات الخدمات (${draft.services.length} خدمات)` },
                    { key: 'projects', name: '7. projects', desc: `بيانات وصور ومواصفات المشاريع (${draft.projects.length} مشاريع)` },
                    { key: 'links_buttons', name: '8. links_buttons', desc: 'نصوص وروابط الأزرار ورسائل واتساب' },
                    { key: 'contact_info', name: '9. contact_info', desc: 'أرقام الهواتف، الإيميل، العنوان، الخريطة، وساعات العمل' },
                    { key: 'admins_roles', name: '10. admins_roles', desc: 'حسابات الإدارة والصلاحيات وكلمات المرور المشفرة' },
                    { key: 'audit_logs', name: '11. audit_logs', desc: `سجل التعديلات والعمليات (${auditLogs.length} عملية)` },
                    { key: 'content_backups', name: '12. content_backups', desc: `النسخ الاحتياطية واستعادة الإصدارات (${backups.length} نسخة)` },
                  ].map((tb) => {
                    const diag = liveCms.supabaseDiagnostics;
                    const tableOk =
                      Boolean(diag?.reachable) &&
                      !diag?.missingTables.includes(tb.key);
                    return (
                      <div
                        key={tb.name}
                        className="p-3.5 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/35 flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold text-[#071A35]">
                            {tb.name}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                              tableOk
                                ? 'bg-emerald-100 text-emerald-800'
                                : diag
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {tableOk ? 'نشط ومربوط' : diag ? 'غير متصل' : 'قيد الفحص'}
                          </span>
                        </div>
                        <p className="text-xs text-[#292B30]/75 mt-1.5">{tb.desc}</p>
                      </div>
                    );
                  })}
                </div>

                {showSqlModal && (
                  <div className="mt-4 p-4 rounded-xl bg-[#071A35] text-[#F5F1E8] border border-[#C9A45C]/40 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#DCC18A]">
                        ملف التهيئة الكامل: /supabase/migrations/001_initial_cms_schema.sql
                      </span>
                      <span className="text-[11px] text-[#B8A98C]">
                        جاهز للتنفيذ في Supabase SQL Editor
                      </span>
                    </div>
                    <p className="text-xs text-[#F5F1E8]/80 leading-relaxed">
                      تم حفظ ملف الـ SQL الكامل لإنشاء الجداول الـ 12 وسياسات الحماية RLS وحاوية التخزين{' '}
                      <code className="text-[#DCC18A]">site-media</code> وتفعيل{' '}
                      <code className="text-[#DCC18A]">supabase_realtime</code> داخل المشروع في المسار{' '}
                      <code className="text-[#DCC18A]">supabase/migrations/001_initial_cms_schema.sql</code>.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: SITE SECTIONS MANAGER */}
          {activeTab === 'sections' && (
            <div className="space-y-6">
              <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-[#071A35]">
                      إدارة أقسام الموقع (تحكم كامل بجميع الصفحات والأقسام)
                    </h2>
                    <p className="text-xs text-[#292B30]/75 mt-1">
                      اختر القسم المطلوب لتعديل عناوينه ونصوصه وعناصره، ثم اضغط حفظ ونشر التغييرات.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleSaveAndPublish('تحديث أقسام الموقع')}
                    className="px-5 py-2.5 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>حفظ ونشر تعديلات الأقسام</span>
                  </button>
                </div>

                {/* Section Selector Pills */}
                <div className="flex flex-wrap gap-2 border-b border-[#B8A98C]/30 pb-4">
                  {[
                    { id: 'hero', label: '1. القسم الرئيسي Hero والإحصائيات' },
                    { id: 'home_brief', label: '2. نبذة الرئيسية والركائز الثلاث' },
                    { id: 'home_services_portfolio', label: '3. عناوين الخدمات والمعرض بالرئيسية' },
                    { id: 'why_us', label: '4. قسم لماذا تختارنا (7 مزايا)' },
                    { id: 'testimonials', label: '5. تقييمات وآراء العملاء' },
                    { id: 'home_cta', label: '6. بانر الدعوة للتواصل بالرئيسية' },
                    { id: 'about_page', label: '7. صفحة من نحن والفئات المستهدفة' },
                    { id: 'services_projects_pages', label: '8. صفحة الخدمات وصفحة المشاريع' },
                    { id: 'contact_page', label: '9. صفحة تواصل معنا ونموذج الاستشارة' },
                    { id: 'header_footer', label: '10. الهيدر والفوتر' },
                  ].map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setActiveSectionSubTab(sub.id as SectionSubTabId)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        activeSectionSubTab === sub.id
                          ? 'bg-[#071A35] text-[#DCC18A]'
                          : 'bg-[#F5F1E8] text-[#292B30] hover:bg-[#C9A45C]/20'
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>

                {/* SUB-SECTION: HERO & STATS */}
                {activeSectionSubTab === 'hero' && (
                  <div className="space-y-6">
                    <h3 className="text-base font-bold text-[#071A35]">
                      القسم الرئيسي (Hero Section) والإحصائيات الأربع
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          الشارة العلوية (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.hero.badge}
                          onChange={(e) =>
                            updateTranslationText('hero.badge', 'ar', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          الشارة العلوية (English)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={draft.translations.en.hero.badge}
                          onChange={(e) =>
                            updateTranslationText('hero.badge', 'en', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          العنوان الرئيسي (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.hero.title}
                          onChange={(e) =>
                            updateTranslationText('hero.title', 'ar', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          العنوان الرئيسي (English)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={draft.translations.en.hero.title}
                          onChange={(e) =>
                            updateTranslationText('hero.title', 'en', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          العنوان الفرعي الذهبي (عربي)
                        </label>
                        <textarea
                          rows={2}
                          value={draft.translations.ar.hero.subtitle}
                          onChange={(e) =>
                            updateTranslationText('hero.subtitle', 'ar', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          العنوان الفرعي الذهبي (English)
                        </label>
                        <textarea
                          rows={2}
                          dir="ltr"
                          value={draft.translations.en.hero.subtitle}
                          onChange={(e) =>
                            updateTranslationText('hero.subtitle', 'en', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          الوصف التفصيلي (عربي)
                        </label>
                        <textarea
                          rows={3}
                          value={draft.translations.ar.hero.description}
                          onChange={(e) =>
                            updateTranslationText('hero.description', 'ar', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          الوصف التفصيلي (English)
                        </label>
                        <textarea
                          rows={3}
                          dir="ltr"
                          value={draft.translations.en.hero.description}
                          onChange={(e) =>
                            updateTranslationText('hero.description', 'en', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                    </div>

                    {/* Hero 4 Stats Editor */}
                    <div className="pt-4 border-t border-[#B8A98C]/30 space-y-3">
                      <h4 className="text-sm font-bold text-[#071A35]">
                        أرقام وإحصائيات الواجهة الرئيسية (4 بطاقات)
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {draft.companyInfo.heroStats.map((stat, idx) => (
                          <div
                            key={stat.id}
                            className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-2.5"
                          >
                            <div>
                              <label className="block text-[11px] font-bold text-[#071A35]">
                                القيمة / الرقم #{idx + 1} (عربي)
                              </label>
                              <input
                                type="text"
                                value={stat.value.ar}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDraft((prev) => {
                                    const next: CmsContentSnapshot = JSON.parse(
                                      JSON.stringify(prev)
                                    );
                                    next.companyInfo.heroStats[idx].value.ar = val;
                                    return next;
                                  });
                                }}
                                className="w-full px-3 py-1.5 rounded-lg border border-[#B8A98C]/50 text-sm font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-[#071A35]">
                                التسمية (عربي)
                              </label>
                              <input
                                type="text"
                                value={stat.label.ar}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDraft((prev) => {
                                    const next: CmsContentSnapshot = JSON.parse(
                                      JSON.stringify(prev)
                                    );
                                    next.companyInfo.heroStats[idx].label.ar = val;
                                    return next;
                                  });
                                }}
                                className="w-full px-3 py-1.5 rounded-lg border border-[#B8A98C]/50 text-xs"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-SECTION: HOME BRIEF & 3 PILLARS */}
                {activeSectionSubTab === 'home_brief' && (
                  <div className="space-y-5">
                    <h3 className="text-base font-bold text-[#071A35]">
                      قسم نبذة عن المؤسسة والركائز الثلاث في الصفحة الرئيسية
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          العنوان التمهيدي Kicker (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.homeBrief.kicker}
                          onChange={(e) =>
                            updateTranslationText('homeBrief.kicker', 'ar', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          العنوان الرئيسي للقسم (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.homeBrief.title}
                          onChange={(e) =>
                            updateTranslationText('homeBrief.title', 'ar', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          الفقرة التعريفية (عربي)
                        </label>
                        <textarea
                          rows={3}
                          value={draft.translations.ar.homeBrief.description}
                          onChange={(e) =>
                            updateTranslationText(
                              'homeBrief.description',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3">
                      {([1, 2, 3] as const).map((num) => {
                        const titleKey = `pillar${num}Title` as
                          | 'pillar1Title'
                          | 'pillar2Title'
                          | 'pillar3Title';
                        const descKey = `pillar${num}Desc` as
                          | 'pillar1Desc'
                          | 'pillar2Desc'
                          | 'pillar3Desc';
                        return (
                          <div
                            key={num}
                            className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-3"
                          >
                            <span className="text-xs font-bold text-[#C9A45C]">
                              الركيزة 0{num}
                            </span>
                            <div>
                              <label className="block text-xs font-bold text-[#071A35] mb-1">
                                العنوان (عربي)
                              </label>
                              <input
                                type="text"
                                value={draft.translations.ar.homeBrief[titleKey]}
                                onChange={(e) =>
                                  updateTranslationText(
                                    `homeBrief.${titleKey}`,
                                    'ar',
                                    e.target.value
                                  )
                                }
                                className="w-full px-3 py-2 rounded-lg border border-[#B8A98C]/50 text-xs font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-[#071A35] mb-1">
                                الوصف (عربي)
                              </label>
                              <textarea
                                rows={3}
                                value={draft.translations.ar.homeBrief[descKey]}
                                onChange={(e) =>
                                  updateTranslationText(
                                    `homeBrief.${descKey}`,
                                    'ar',
                                    e.target.value
                                  )
                                }
                                className="w-full px-3 py-2 rounded-lg border border-[#B8A98C]/50 text-xs"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* SUB-SECTION: HOME SERVICES & PORTFOLIO HEADINGS */}
                {activeSectionSubTab === 'home_services_portfolio' && (
                  <div className="space-y-6">
                    <div className="space-y-4">
                      <h3 className="text-base font-bold text-[#071A35]">
                        عناوين قسم الخدمات في الصفحة الرئيسية
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            العنوان التمهيدي (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.homeServices.kicker}
                            onChange={(e) =>
                              updateTranslationText(
                                'homeServices.kicker',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            العنوان الرئيسي (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.homeServices.title}
                            onChange={(e) =>
                              updateTranslationText(
                                'homeServices.title',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            الوصف الفرعي (عربي)
                          </label>
                          <textarea
                            rows={2}
                            value={draft.translations.ar.homeServices.subtitle}
                            onChange={(e) =>
                              updateTranslationText(
                                'homeServices.subtitle',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#B8A98C]/30 space-y-4">
                      <h3 className="text-base font-bold text-[#071A35]">
                        عناوين قسم معرض الأعمال في الصفحة الرئيسية
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            العنوان التمهيدي (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.homePortfolio.kicker}
                            onChange={(e) =>
                              updateTranslationText(
                                'homePortfolio.kicker',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            العنوان الرئيسي (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.homePortfolio.title}
                            onChange={(e) =>
                              updateTranslationText(
                                'homePortfolio.title',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            الوصف الفرعي (عربي)
                          </label>
                          <textarea
                            rows={2}
                            value={draft.translations.ar.homePortfolio.subtitle}
                            onChange={(e) =>
                              updateTranslationText(
                                'homePortfolio.subtitle',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-SECTION: WHY CHOOSE US (7 ITEMS) */}
                {activeSectionSubTab === 'why_us' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          عنوان القسم (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.homeWhyUs.title}
                          onChange={(e) =>
                            updateTranslationText('homeWhyUs.title', 'ar', e.target.value)
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          وصف القسم (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.homeWhyUs.subtitle}
                          onChange={(e) =>
                            updateTranslationText(
                              'homeWhyUs.subtitle',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {draft.companyInfo.whyChooseUs.map((item, idx) => (
                        <div
                          key={item.index}
                          className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-2.5"
                        >
                          <span className="text-xs font-bold text-[#C9A45C]">
                            الميزة #{item.index}
                          </span>
                          <div>
                            <label className="block text-xs font-bold text-[#071A35] mb-1">
                              العنوان (عربي)
                            </label>
                            <input
                              type="text"
                              value={item.title.ar}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraft((prev) => {
                                  const next: CmsContentSnapshot = JSON.parse(
                                    JSON.stringify(prev)
                                  );
                                  next.companyInfo.whyChooseUs[idx].title.ar = val;
                                  return next;
                                });
                              }}
                              className="w-full px-3 py-1.5 rounded-lg border border-[#B8A98C]/50 text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-[#071A35] mb-1">
                              الوصف (عربي)
                            </label>
                            <textarea
                              rows={2}
                              value={item.description.ar}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraft((prev) => {
                                  const next: CmsContentSnapshot = JSON.parse(
                                    JSON.stringify(prev)
                                  );
                                  next.companyInfo.whyChooseUs[idx].description.ar = val;
                                  return next;
                                });
                              }}
                              className="w-full px-3 py-1.5 rounded-lg border border-[#B8A98C]/50 text-xs"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* SUB-SECTION: TESTIMONIALS */}
                {activeSectionSubTab === 'testimonials' && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold text-[#071A35]">
                        إدارة آراء وتقييمات العملاء المعتمدة ({draft.companyInfo.verifiedTestimonials.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            next.companyInfo.verifiedTestimonials.push({
                              id: `rev-${Date.now()}`,
                              clientName: { ar: 'عميل لمسة رؤيا', en: 'Lamsat Roya Client' },
                              projectType: {
                                ar: 'تصميم وتنفيذ ديكور داخلي – المدينة المنورة',
                                en: 'Interior Design & Execution – Madinah',
                              },
                              comment: {
                                ar: 'عمل متقن والتزام تام بالمواعيد وجودة التشطيب.',
                                en: 'Meticulous work and full commitment to quality and deadlines.',
                              },
                              date: '2025',
                            });
                            return next;
                          });
                        }}
                        className="px-3.5 py-2 rounded-xl bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إضافة تقييم عميل معتمد</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          عنوان قسم التقييمات (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.homeTestimonials.title}
                          onChange={(e) =>
                            updateTranslationText(
                              'homeTestimonials.title',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          الوصف الفرعي لقسم التقييمات (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.homeTestimonials.subtitle}
                          onChange={(e) =>
                            updateTranslationText(
                              'homeTestimonials.subtitle',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {draft.companyInfo.verifiedTestimonials.map((item, idx) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-[#071A35]">
                              تقييم #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setDraft((prev) => {
                                  const next: CmsContentSnapshot = JSON.parse(
                                    JSON.stringify(prev)
                                  );
                                  next.companyInfo.verifiedTestimonials.splice(idx, 1);
                                  return next;
                                });
                              }}
                              className="text-red-600 hover:text-red-800 p-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={item.clientName.ar}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraft((prev) => {
                                const next: CmsContentSnapshot = JSON.parse(
                                  JSON.stringify(prev)
                                );
                                next.companyInfo.verifiedTestimonials[
                                  idx
                                ].clientName.ar = val;
                                return next;
                              });
                            }}
                            placeholder="اسم العميل"
                            className="w-full px-3 py-1.5 rounded-lg border border-[#B8A98C]/50 text-xs font-bold"
                          />
                          <input
                            type="text"
                            value={item.projectType.ar}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraft((prev) => {
                                const next: CmsContentSnapshot = JSON.parse(
                                  JSON.stringify(prev)
                                );
                                next.companyInfo.verifiedTestimonials[
                                  idx
                                ].projectType.ar = val;
                                return next;
                              });
                            }}
                            placeholder="نوع المشروع"
                            className="w-full px-3 py-1.5 rounded-lg border border-[#B8A98C]/50 text-xs"
                          />
                          <textarea
                            rows={3}
                            value={item.comment.ar}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraft((prev) => {
                                const next: CmsContentSnapshot = JSON.parse(
                                  JSON.stringify(prev)
                                );
                                next.companyInfo.verifiedTestimonials[idx].comment.ar =
                                  val;
                                return next;
                              });
                            }}
                            placeholder="نص التقييم"
                            className="w-full px-3 py-1.5 rounded-lg border border-[#B8A98C]/50 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* SUB-SECTION: HOME CTA BANNER */}
                {activeSectionSubTab === 'home_cta' && (
                  <div className="space-y-4">
                    <h3 className="text-base font-bold text-[#071A35]">
                      بانر الدعوة للتواصل في الصفحة الرئيسية (CTA Section)
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          العنوان الرئيسي (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.homeCta.title}
                          onChange={(e) =>
                            updateTranslationText('homeCta.title', 'ar', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          العنوان الرئيسي (English)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={draft.translations.en.homeCta.title}
                          onChange={(e) =>
                            updateTranslationText('homeCta.title', 'en', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          النص الفرعي (عربي)
                        </label>
                        <textarea
                          rows={2}
                          value={draft.translations.ar.homeCta.subtitle}
                          onChange={(e) =>
                            updateTranslationText('homeCta.subtitle', 'ar', e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-SECTION: ABOUT PAGE & TARGET AUDIENCES */}
                {activeSectionSubTab === 'about_page' && (
                  <div className="space-y-5">
                    <h3 className="text-base font-bold text-[#071A35]">
                      نصوص صفحة من نحن والـ 5 فئات المستهدفة
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          عنوان صفحة من نحن (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.aboutPage.heroTitle}
                          onChange={(e) =>
                            updateTranslationText(
                              'aboutPage.heroTitle',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          عنوان النبذة التعريفية (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.aboutPage.introTitle}
                          onChange={(e) =>
                            updateTranslationText(
                              'aboutPage.introTitle',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          الفقرة التعريفية الأولى (عربي)
                        </label>
                        <textarea
                          rows={3}
                          value={draft.translations.ar.aboutPage.introText1}
                          onChange={(e) =>
                            updateTranslationText(
                              'aboutPage.introText1',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          الفقرة التعريفية الثانية (عربي)
                        </label>
                        <textarea
                          rows={3}
                          value={draft.translations.ar.aboutPage.introText2}
                          onChange={(e) =>
                            updateTranslationText(
                              'aboutPage.introText2',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          نص الرؤية (عربي)
                        </label>
                        <textarea
                          rows={3}
                          value={draft.translations.ar.aboutPage.visionText}
                          onChange={(e) =>
                            updateTranslationText(
                              'aboutPage.visionText',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          نص الرسالة (عربي)
                        </label>
                        <textarea
                          rows={3}
                          value={draft.translations.ar.aboutPage.missionText}
                          onChange={(e) =>
                            updateTranslationText(
                              'aboutPage.missionText',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#B8A98C]/30 space-y-3">
                      <h4 className="text-sm font-bold text-[#071A35]">
                        الفئات التي نخدمها (5 فئات)
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        {draft.companyInfo.targetAudiences.map((aud, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-2"
                          >
                            <span className="text-xs font-bold text-[#C9A45C]">
                              0{idx + 1}
                            </span>
                            <input
                              type="text"
                              value={aud.ar}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraft((prev) => {
                                  const next: CmsContentSnapshot = JSON.parse(
                                    JSON.stringify(prev)
                                  );
                                  next.companyInfo.targetAudiences[idx].ar = val;
                                  return next;
                                });
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[#B8A98C]/50 text-xs font-bold"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-SECTION: SERVICES & PROJECTS PAGES */}
                {activeSectionSubTab === 'services_projects_pages' && (
                  <div className="space-y-6">
                    <div className="space-y-4">
                      <h3 className="text-base font-bold text-[#071A35]">
                        نصوص صفحة الخدمات (/services)
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            العنوان الرئيسي (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.servicesPage.heroTitle}
                            onChange={(e) =>
                              updateTranslationText(
                                'servicesPage.heroTitle',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            الوصف الفرعي (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.servicesPage.heroSubtitle}
                            onChange={(e) =>
                              updateTranslationText(
                                'servicesPage.heroSubtitle',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#B8A98C]/30 space-y-4">
                      <h3 className="text-base font-bold text-[#071A35]">
                        نصوص صفحة المشاريع (/projects)
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            العنوان الرئيسي (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.projectsPage.heroTitle}
                            onChange={(e) =>
                              updateTranslationText(
                                'projectsPage.heroTitle',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            الوصف الفرعي (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.projectsPage.heroSubtitle}
                            onChange={(e) =>
                              updateTranslationText(
                                'projectsPage.heroSubtitle',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-SECTION: CONTACT PAGE */}
                {activeSectionSubTab === 'contact_page' && (
                  <div className="space-y-4">
                    <h3 className="text-base font-bold text-[#071A35]">
                      نصوص صفحة تواصل معنا ونموذج طلب الاستشارة (/contact)
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          العنوان الرئيسي لصفحة التواصل (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.contactPage.heroTitle}
                          onChange={(e) =>
                            updateTranslationText(
                              'contactPage.heroTitle',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          عنوان نموذج الاستشارة (عربي)
                        </label>
                        <input
                          type="text"
                          value={draft.translations.ar.contactPage.formTitle}
                          onChange={(e) =>
                            updateTranslationText(
                              'contactPage.formTitle',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          الوصف التمهيدي لصفحة التواصل (عربي)
                        </label>
                        <textarea
                          rows={2}
                          value={draft.translations.ar.contactPage.heroSubtitle}
                          onChange={(e) =>
                            updateTranslationText(
                              'contactPage.heroSubtitle',
                              'ar',
                              e.target.value
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-SECTION: HEADER & FOOTER */}
                {activeSectionSubTab === 'header_footer' && (
                  <div className="space-y-6">
                    <div className="space-y-4">
                      <h3 className="text-base font-bold text-[#071A35]">
                        عناصر القائمة الرئيسية والهيدر
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                        {[
                          { key: 'nav.home', label: 'الرئيسية' },
                          { key: 'nav.about', label: 'من نحن' },
                          { key: 'nav.services', label: 'الخدمات' },
                          { key: 'nav.projects', label: 'المشاريع' },
                          { key: 'nav.contact', label: 'تواصل معنا' },
                          { key: 'nav.whatsappCta', label: 'زر تواصل عبر واتساب' },
                        ].map((navItem) => {
                          const k = navItem.key.split('.')[1] as keyof typeof draft.translations.ar.nav;
                          return (
                            <div key={navItem.key}>
                              <label className="block text-xs font-bold text-[#071A35] mb-1">
                                {navItem.label} (عربي)
                              </label>
                              <input
                                type="text"
                                value={draft.translations.ar.nav[k]}
                                onChange={(e) =>
                                  updateTranslationText(navItem.key, 'ar', e.target.value)
                                }
                                className="w-full px-3 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#B8A98C]/30 space-y-4">
                      <h3 className="text-base font-bold text-[#071A35]">
                        نصوص الفوتر السفلي (Footer)
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            نبذة المؤسسة في الفوتر (عربي)
                          </label>
                          <textarea
                            rows={2}
                            value={draft.translations.ar.footer.aboutText}
                            onChange={(e) =>
                              updateTranslationText(
                                'footer.aboutText',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            نص حقوق الملكية (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.footer.rights}
                            onChange={(e) =>
                              updateTranslationText('footer.rights', 'ar', e.target.value)
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            شارة الضمان والخبرة في الفوتر (عربي)
                          </label>
                          <input
                            type="text"
                            value={draft.translations.ar.footer.warrantyBadge}
                            onChange={(e) =>
                              updateTranslationText(
                                'footer.warrantyBadge',
                                'ar',
                                e.target.value
                              )
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: COMPLETE TEXTS MANAGER */}
          {activeTab === 'texts' && (
            <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-[#071A35]">
                    إدارة جميع نصوص الموقع بالكامل ({allTranslationEntries.length} نص)
                  </h2>
                  <p className="text-xs text-[#292B30]/75 mt-1">
                    لا يوجد أي نص ثابت في الموقع خارج هذا الجدول. يمكنك البحث عن أي كلمة وتعديلها بالعربية والإنجليزية فوراً.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSaveAndPublish('تحديث نصوص الموقع')}
                  className="px-5 py-2.5 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ ونشر النصوص</span>
                </button>
              </div>

              {/* Search & Category Filter */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-7 relative">
                  <Search className="w-4 h-4 text-[#292B30]/50 absolute right-3.5 top-3" />
                  <input
                    type="text"
                    value={textSearchQuery}
                    onChange={(e) => setTextSearchQuery(e.target.value)}
                    placeholder="ابحث عن أي نص، عنوان، زر، أو رسالة داخل الموقع..."
                    className="w-full pr-10 pl-4 py-2.5 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/50 text-sm"
                  />
                </div>
                <div className="md:col-span-5">
                  <select
                    value={selectedTextCategory}
                    onChange={(e) => setSelectedTextCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/50 text-sm font-semibold text-[#071A35]"
                  >
                    <option value="all">
                      جميع أقسام النصوص ({allTranslationEntries.length})
                    </option>
                    {Object.entries(TRANSLATION_CATEGORY_LABELS).map(([catKey, label]) => (
                      <option key={catKey} value={catKey}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Texts List */}
              <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
                {filteredTranslationEntries.map((entry) => (
                  <div
                    key={entry.path}
                    className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/35 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#071A35] bg-[#C9A45C]/25 px-2.5 py-0.5 rounded">
                        {TRANSLATION_CATEGORY_LABELS[entry.category] || entry.category}
                      </span>
                      <code className="text-[11px] font-mono text-[#292B30]/70" dir="ltr">
                        {entry.path}
                      </code>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-[#071A35] mb-1">
                          النص بالعربية
                        </label>
                        <textarea
                          rows={entry.ar.length > 90 ? 3 : 1}
                          value={entry.ar}
                          onChange={(e) =>
                            updateTranslationText(entry.path, 'ar', e.target.value)
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#B8A98C]/50 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#071A35] mb-1">
                          النص بالإنجليزية (English)
                        </label>
                        <textarea
                          rows={entry.en.length > 90 ? 3 : 1}
                          dir="ltr"
                          value={entry.en}
                          onChange={(e) =>
                            updateTranslationText(entry.path, 'en', e.target.value)
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#B8A98C]/50 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: SERVICES MANAGER */}
          {activeTab === 'services' && (
            <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-[#071A35]">
                    إدارة الخدمات ({draft.services.length} خدمات)
                  </h2>
                  <p className="text-xs text-[#292B30]/75 mt-1">
                    تعديل أسماء الخدمات (بما فيها اسم البطاقة في الشاشة الرئيسية مثل غرفة الماستر)، الوصف، المميزات، والصور.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `service-${Date.now()}`;
                      const nextNum = String(draft.services.length + 1).padStart(2, '0');
                      const newService: ServiceItem = {
                        id: newId,
                        number: nextNum,
                        category: 'interior',
                        title: {
                          ar: 'خدمة ديكور جديدة',
                          en: 'New Decoration Service',
                        },
                        shortDescription: {
                          ar: 'وصف مختصر للخدمة يظهر في البطاقة.',
                          en: 'Short description for the service card.',
                        },
                        fullDescription: {
                          ar: 'وصف تفصيلي كامل للخدمة يوضح الخامات وطريقة التنفيذ.',
                          en: 'Full detailed description of the service.',
                        },
                        features: {
                          ar: ['خامات عالية الجودة', 'تنفيذ هندسي دقيق', 'ضمان 15 سنة'],
                          en: ['High quality materials', 'Precise execution', '15-year warranty'],
                        },
                        image: draft.images.heroMajlis,
                        relatedImages: [draft.images.heroMajlis],
                      };
                      setDraft((prev) => ({
                        ...prev,
                        services: [...prev.services, newService],
                      }));
                      setSelectedServiceId(newId);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة خدمة جديدة</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleSaveAndPublish('تحديث بيانات وصور الخدمات')}
                    className="px-5 py-2.5 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>حفظ ونشر الخدمات</span>
                  </button>
                </div>
              </div>

              {/* Service Selector Pills */}
              <div className="flex flex-wrap gap-2 border-b border-[#B8A98C]/30 pb-4">
                {draft.services.map((srv) => {
                  const homeOverride =
                    draft.companyInfo.homeServiceTitleOverrides?.[srv.id]?.ar;
                  return (
                    <button
                      key={srv.id}
                      type="button"
                      onClick={() => setSelectedServiceId(srv.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        currentService?.id === srv.id
                          ? 'bg-[#071A35] text-[#DCC18A]'
                          : 'bg-[#F5F1E8] text-[#292B30] hover:bg-[#C9A45C]/20'
                      }`}
                    >
                      {srv.number} · {srv.title.ar}
                      {homeOverride ? ` (${homeOverride})` : ''}
                    </button>
                  );
                })}
              </div>

              {currentService && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-[#071A35]">
                      تحرير الخدمة ({currentService.number}): {currentService.title.ar}
                    </h3>
                    {draft.services.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((prev) => {
                            const filtered = prev.services.filter(
                              (s) => s.id !== currentService.id
                            );
                            setSelectedServiceId(filtered[0]?.id || '');
                            return { ...prev, services: filtered };
                          });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف هذه الخدمة</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        اسم الخدمة في صفحة الخدمات (عربي)
                      </label>
                      <input
                        type="text"
                        value={currentService.title.ar}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.services.find(
                              (s) => s.id === currentService.id
                            );
                            if (target) target.title.ar = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        اسم الخدمة بالإنجليزية (English)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={currentService.title.en}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.services.find(
                              (s) => s.id === currentService.id
                            );
                            if (target) target.title.en = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        اسم البطاقة المخصص في الصفحة الرئيسية فقط (اختياري - مثال: غرفة الماستر)
                      </label>
                      <input
                        type="text"
                        value={
                          draft.companyInfo.homeServiceTitleOverrides?.[
                            currentService.id
                          ]?.ar || ''
                        }
                        placeholder={currentService.title.ar}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            if (!next.companyInfo.homeServiceTitleOverrides) {
                              next.companyInfo.homeServiceTitleOverrides = {};
                            }
                            if (!val.trim()) {
                              delete next.companyInfo.homeServiceTitleOverrides[
                                currentService.id
                              ];
                            } else {
                              next.companyInfo.homeServiceTitleOverrides[
                                currentService.id
                              ] = {
                                ar: val,
                                en:
                                  next.companyInfo.homeServiceTitleOverrides[
                                    currentService.id
                                  ]?.en || currentService.title.en,
                              };
                            }
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9A45C] bg-[#F5F1E8]/60 text-sm font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        تصنيف الخدمة
                      </label>
                      <select
                        value={currentService.category}
                        onChange={(e) => {
                          const val = e.target.value as Exclude<ServiceCategory, 'all'>;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.services.find(
                              (s) => s.id === currentService.id
                            );
                            if (target) target.category = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-semibold"
                      >
                        {SERVICE_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label.ar} ({c.id})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        الوصف المختصر للبطاقة (عربي)
                      </label>
                      <textarea
                        rows={2}
                        value={currentService.shortDescription.ar}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.services.find(
                              (s) => s.id === currentService.id
                            );
                            if (target) target.shortDescription.ar = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        الوصف التفصيلي الكامل (عربي)
                      </label>
                      <textarea
                        rows={2}
                        value={currentService.fullDescription.ar}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.services.find(
                              (s) => s.id === currentService.id
                            );
                            if (target) target.fullDescription.ar = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        مميزات الخدمة (كل ميزة في سطر مستقل - عربي)
                      </label>
                      <textarea
                        rows={4}
                        value={currentService.features.ar.join('\n')}
                        onChange={(e) => {
                          const lines = e.target.value
                            .split('\n')
                            .map((l) => l.trim())
                            .filter(Boolean);
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.services.find(
                              (s) => s.id === currentService.id
                            );
                            if (target) target.features.ar = lines;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                      />
                    </div>
                  </div>

                  {/* Service Main Image & Gallery */}
                  <div className="pt-4 border-t border-[#B8A98C]/30 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h4 className="text-sm font-bold text-[#071A35]">
                        الصورة الرئيسية ومعرض صور البطاقة ({currentService.relatedImages.length} صور)
                      </h4>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            triggerImageUpload('service_main', currentService.id)
                          }
                          className="px-3.5 py-2 rounded-xl bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>تغيير الصورة الرئيسية</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerImageUpload('service_gallery', currentService.id)
                          }
                          className="px-3.5 py-2 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>إضافة صورة لمعرض الخدمة</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
                      {currentService.relatedImages.map((imgUrl, idx) => (
                        <div
                          key={`${imgUrl}-${idx}`}
                          className="rounded-xl overflow-hidden border border-[#B8A98C]/40 bg-[#F5F1E8] flex flex-col"
                        >
                          <div className="h-32 bg-[#071A35] relative">
                            <img
                              src={imgUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                            {idx === 0 && (
                              <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-[#071A35]/85 text-[#DCC18A] text-[10px] font-bold">
                                الصورة الأولى
                              </span>
                            )}
                          </div>
                          <div className="p-2 flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setDraft((prev) => {
                                  const next: CmsContentSnapshot = JSON.parse(
                                    JSON.stringify(prev)
                                  );
                                  const target = next.services.find(
                                    (s) => s.id === currentService.id
                                  );
                                  if (target) {
                                    target.image = imgUrl;
                                  }
                                  return next;
                                });
                              }}
                              className="text-[11px] font-bold text-[#071A35] hover:text-[#C9A45C]"
                            >
                              تعيين كرئيسية
                            </button>
                            {currentService.relatedImages.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDraft((prev) => {
                                    const next: CmsContentSnapshot = JSON.parse(
                                      JSON.stringify(prev)
                                    );
                                    const target = next.services.find(
                                      (s) => s.id === currentService.id
                                    );
                                    if (target) {
                                      target.relatedImages.splice(idx, 1);
                                      if (
                                        target.image === imgUrl &&
                                        target.relatedImages[0]
                                      ) {
                                        target.image = target.relatedImages[0];
                                      }
                                    }
                                    return next;
                                  });
                                }}
                                className="text-red-600 hover:text-red-800 p-1"
                                title="حذف الصورة"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: PROJECTS PORTFOLIO MANAGER */}
          {activeTab === 'projects' && (
            <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-[#071A35]">
                    إدارة المشاريع ومعرض الأعمال ({draft.projects.length} مشاريع)
                  </h2>
                  <p className="text-xs text-[#292B30]/75 mt-1">
                    تعديل عناوين المشاريع، المواقع، التفاصيل التصميمية، المواصفات الفنية، وصور كل مشروع.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `project-${Date.now()}`;
                      const newProject: ProjectItem = {
                        id: newId,
                        category: 'home-decor',
                        categoryLabel: { ar: 'ديكورات المنازل', en: 'Home Decoration' },
                        featured: true,
                        isIllustrativeShowcase: false,
                        title: {
                          ar: 'مشروع ديكور جديد بالمدينة المنورة',
                          en: 'New Interior Project in Madinah',
                        },
                        subtitle: {
                          ar: 'تصميم وتنفيذ متكامل بأعلى معايير الجودة',
                          en: 'Complete design and execution',
                        },
                        location: {
                          ar: 'المدينة المنورة',
                          en: 'Madinah',
                        },
                        description: {
                          ar: 'تفاصيل المشروع ومراحل التنفيذ.',
                          en: 'Project details and execution stages.',
                        },
                        designDetails: {
                          ar: ['خامات مقاومة للرطوبة', 'إضاءة مخفية', 'ضمان 15 سنة'],
                          en: ['Moisture resistant materials', 'Hidden LED', '15-year warranty'],
                        },
                        executionSpecs: [
                          {
                            label: { ar: 'الموقع', en: 'Location' },
                            value: { ar: 'المدينة المنورة', en: 'Madinah' },
                          },
                          {
                            label: { ar: 'الضمان', en: 'Warranty' },
                            value: { ar: '15 سنة', en: '15 Years' },
                          },
                        ],
                        coverImage: draft.images.heroMajlis,
                        gallery: [draft.images.heroMajlis],
                      };
                      setDraft((prev) => ({
                        ...prev,
                        projects: [...prev.projects, newProject],
                      }));
                      setSelectedProjectId(newId);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة مشروع جديد</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleSaveAndPublish('تحديث المشاريع ومعرض الأعمال')}
                    className="px-5 py-2.5 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>حفظ ونشر المشاريع</span>
                  </button>
                </div>
              </div>

              {/* Project Selector Pills */}
              <div className="flex flex-wrap gap-2 border-b border-[#B8A98C]/30 pb-4">
                {draft.projects.map((prj, idx) => (
                  <button
                    key={prj.id}
                    type="button"
                    onClick={() => setSelectedProjectId(prj.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      currentProject?.id === prj.id
                        ? 'bg-[#071A35] text-[#DCC18A]'
                        : 'bg-[#F5F1E8] text-[#292B30] hover:bg-[#C9A45C]/20'
                    }`}
                  >
                    0{idx + 1} · {prj.title.ar}
                  </button>
                ))}
              </div>

              {currentProject && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-[#071A35]">
                      تحرير المشروع: {currentProject.title.ar}
                    </h3>
                    {draft.projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((prev) => {
                            const filtered = prev.projects.filter(
                              (p) => p.id !== currentProject.id
                            );
                            setSelectedProjectId(filtered[0]?.id || '');
                            return { ...prev, projects: filtered };
                          });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف هذا المشروع</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        عنوان المشروع (عربي)
                      </label>
                      <input
                        type="text"
                        value={currentProject.title.ar}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.projects.find(
                              (p) => p.id === currentProject.id
                            );
                            if (target) target.title.ar = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        العنوان الفرعي للمشروع (عربي)
                      </label>
                      <input
                        type="text"
                        value={currentProject.subtitle.ar}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.projects.find(
                              (p) => p.id === currentProject.id
                            );
                            if (target) target.subtitle.ar = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        الموقع / الحي (عربي)
                      </label>
                      <input
                        type="text"
                        value={currentProject.location.ar}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.projects.find(
                              (p) => p.id === currentProject.id
                            );
                            if (target) target.location.ar = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        تصنيف المشروع
                      </label>
                      <select
                        value={currentProject.category}
                        onChange={(e) => {
                          const val = e.target.value as Exclude<ProjectCategoryId, 'all'>;
                          const matchedCat = PROJECT_CATEGORIES.find((c) => c.id === val);
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.projects.find(
                              (p) => p.id === currentProject.id
                            );
                            if (target) {
                              target.category = val;
                              if (matchedCat) {
                                target.categoryLabel = { ...matchedCat.label };
                              }
                            }
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-semibold"
                      >
                        {PROJECT_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label.ar} ({c.id})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        نبذة المشروع التفصيلية (عربي)
                      </label>
                      <textarea
                        rows={3}
                        value={currentProject.description.ar}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.projects.find(
                              (p) => p.id === currentProject.id
                            );
                            if (target) target.description.ar = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        التفاصيل التصميمية والمعمارية (كل نقطة في سطر مستقل - عربي)
                      </label>
                      <textarea
                        rows={3}
                        value={currentProject.designDetails.ar.join('\n')}
                        onChange={(e) => {
                          const lines = e.target.value
                            .split('\n')
                            .map((l) => l.trim())
                            .filter(Boolean);
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            const target = next.projects.find(
                              (p) => p.id === currentProject.id
                            );
                            if (target) target.designDetails.ar = lines;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-sm"
                      />
                    </div>
                  </div>

                  {/* Project Images Manager */}
                  <div className="pt-4 border-t border-[#B8A98C]/30 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h4 className="text-sm font-bold text-[#071A35]">
                        صور المشروع ({currentProject.gallery.length} صور)
                      </h4>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            triggerImageUpload('project_main', currentProject.id)
                          }
                          className="px-3.5 py-2 rounded-xl bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>تغيير صورة الغلاف</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerImageUpload('project_gallery', currentProject.id)
                          }
                          className="px-3.5 py-2 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>إضافة صورة للمشروع</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      {currentProject.gallery.map((imgUrl, idx) => (
                        <div
                          key={`${imgUrl}-${idx}`}
                          className="rounded-xl overflow-hidden border border-[#B8A98C]/40 bg-[#F5F1E8] flex flex-col"
                        >
                          <div className="h-32 bg-[#071A35]">
                            <img
                              src={imgUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-2 flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => {
                                setDraft((prev) => {
                                  const next: CmsContentSnapshot = JSON.parse(
                                    JSON.stringify(prev)
                                  );
                                  const target = next.projects.find(
                                    (p) => p.id === currentProject.id
                                  );
                                  if (target) target.coverImage = imgUrl;
                                  return next;
                                });
                              }}
                              className="text-[11px] font-bold text-[#071A35] hover:text-[#C9A45C]"
                            >
                              تعيين كغلاف
                            </button>
                            {currentProject.gallery.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDraft((prev) => {
                                    const next: CmsContentSnapshot = JSON.parse(
                                      JSON.stringify(prev)
                                    );
                                    const target = next.projects.find(
                                      (p) => p.id === currentProject.id
                                    );
                                    if (target) {
                                      target.gallery.splice(idx, 1);
                                      if (
                                        target.coverImage === imgUrl &&
                                        target.gallery[0]
                                      ) {
                                        target.coverImage = target.gallery[0];
                                      }
                                    }
                                    return next;
                                  });
                                }}
                                className="text-red-600 hover:text-red-800 p-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: MEDIA & IMAGES MANAGER */}
          {activeTab === 'media' && (
            <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-[#071A35]">
                    إدارة الصور والوسائط بالكامل (JPG · PNG · WEBP)
                  </h2>
                  <p className="text-xs text-[#292B30]/75 mt-1">
                    استبدال أي صورة في الموقع مع معاينة الصورة قبل نشرها والحفاظ التام على أبعاد وتصميم الموقع.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSaveAndPublish('تحديث مكتبة الصور والوسائط')}
                  className="px-5 py-2.5 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ ونشر الصور</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {Object.entries(draft.images).map(([imgKey, imgUrl]) => (
                  <div
                    key={imgKey}
                    className="rounded-2xl overflow-hidden border border-[#B8A98C]/40 bg-[#F5F1E8] flex flex-col justify-between"
                  >
                    <div className="h-48 bg-[#071A35] relative">
                      <img
                        src={imgUrl}
                        alt={IMAGE_KEY_LABELS[imgKey] || imgKey}
                        className="w-full h-full object-cover"
                      />
                      <span
                        dir="ltr"
                        className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-[#071A35]/85 text-[#DCC18A] text-[10px] font-mono"
                      >
                        {imgKey}
                      </span>
                    </div>
                    <div className="p-4 space-y-3">
                      <h3 className="text-xs font-bold text-[#071A35]">
                        {IMAGE_KEY_LABELS[imgKey] || imgKey}
                      </h3>
                      <input
                        type="text"
                        dir="ltr"
                        value={imgUrl}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const oldUrl = prev.images[imgKey] || '';
                            const updated = {
                              ...prev,
                              images: {
                                ...prev.images,
                                [imgKey]: val,
                              },
                            };
                            return propagateImageReplacementInSnapshot(
                              updated,
                              oldUrl,
                              val,
                              imgKey
                            );
                          });
                        }}
                        className="w-full px-3 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#B8A98C]/50 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => triggerImageUpload('image_key', imgKey)}
                        className="w-full py-2 px-3 rounded-xl bg-[#071A35] text-[#DCC18A] hover:bg-[#0B1D38] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#C9A45C]" />
                        <span>رفع صورة بديلة (مع معاينة)</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 7: LINKS, BUTTONS & CONTACT MANAGER */}
          {activeTab === 'links_contact' && (
            <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-[#071A35]">
                    إدارة الأزرار والروابط وبيانات التواصل وساعات العمل
                  </h2>
                  <p className="text-xs text-[#292B30]/75 mt-1">
                    تعديل أرقام الهاتف وواتساب، البريد الإلكتروني، العنوان، الخريطة، حسابات التواصل، ورسائل الأزرار.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() =>
                    handleSaveAndPublish('تحديث بيانات التواصل والروابط والأزرار')
                  }
                  className="px-5 py-2.5 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ ونشر بيانات التواصل</span>
                </button>
              </div>

              {/* Contact Phones, WhatsApp, Email & Address */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    رقم الهاتف المعروض (Phone Display)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.companyInfo.phoneDisplay}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          phoneDisplay: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    رقم الاتصال المباشر (Phone Raw)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.companyInfo.phoneRaw}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          phoneRaw: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    رقم واتساب الرسمي (بصيغة دولية بدون + مثل 966531826166)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.companyInfo.whatsappNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          whatsappNumber: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    البريد الإلكتروني الرسمي للموقع
                  </label>
                  <input
                    type="email"
                    dir="ltr"
                    value={draft.companyInfo.email}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          email: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    العنوان الكامل (عربي)
                  </label>
                  <input
                    type="text"
                    value={draft.companyInfo.fullAddress.ar}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          fullAddress: {
                            ...prev.companyInfo.fullAddress,
                            ar: val,
                          },
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    العنوان الكامل (English)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.companyInfo.fullAddress.en}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          fullAddress: {
                            ...prev.companyInfo.fullAddress,
                            en: val,
                          },
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    رابط موقع خرائط جوجل (Google Maps URL)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={draft.companyInfo.social.googleMaps}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          social: {
                            ...prev.companyInfo.social,
                            googleMaps: val,
                          },
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    رابط تضمين الخريطة التفاعلية (Google Maps Embed URL)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={draft.companyInfo.googleMapsEmbedUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          googleMapsEmbedUrl: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-mono"
                  />
                </div>
              </div>

              {/* Social Media Links */}
              <div className="pt-4 border-t border-[#B8A98C]/30 space-y-3">
                <h3 className="text-base font-bold text-[#071A35]">
                  روابط منصات التواصل الاجتماعي
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {(
                    [
                      { key: 'instagram', label: 'إنستغرام (Instagram)' },
                      { key: 'snapchat', label: 'سناب شات (Snapchat)' },
                      { key: 'tiktok', label: 'تيك توك (TikTok)' },
                    ] as const
                  ).map((soc) => (
                    <div
                      key={soc.key}
                      className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-2"
                    >
                      <span className="text-xs font-bold text-[#071A35]">
                        {soc.label}
                      </span>
                      <input
                        type="url"
                        dir="ltr"
                        value={draft.companyInfo.social[soc.key]}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            next.companyInfo.social[soc.key] = val;
                            return next;
                          });
                        }}
                        placeholder="الرابط الكامل"
                        className="w-full px-3 py-1.5 rounded-lg border border-[#B8A98C]/50 text-xs font-mono"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Pre-filled WhatsApp Button Messages */}
              <div className="pt-4 border-t border-[#B8A98C]/30 space-y-3">
                <h3 className="text-base font-bold text-[#071A35]">
                  رسائل أزرار واتساب التلقائية في صفحات الموقع
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(
                    [
                      { key: 'header', label: 'رسالة زر واتساب في الهيدر' },
                      { key: 'hero', label: 'رسالة زر واتساب في الواجهة الرئيسية Hero' },
                      { key: 'homeCta', label: 'رسالة زر واتساب في بانر الصفحة الرئيسية' },
                      { key: 'testimonials', label: 'رسالة زر مشاركة تقييم العميل' },
                      { key: 'about', label: 'رسالة زر واتساب في صفحة من نحن' },
                      { key: 'footer', label: 'رسالة زر واتساب في الفوتر' },
                    ] as const
                  ).map((wm) => (
                    <div key={wm.key}>
                      <label className="block text-xs font-bold text-[#071A35] mb-1">
                        {wm.label} (عربي)
                      </label>
                      <input
                        type="text"
                        value={
                          draft.companyInfo.linksAndButtons.whatsappMessages[wm.key].ar
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            next.companyInfo.linksAndButtons.whatsappMessages[
                              wm.key
                            ].ar = val;
                            return next;
                          });
                        }}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Working Hours */}
              <div className="pt-4 border-t border-[#B8A98C]/30 space-y-3">
                <h3 className="text-base font-bold text-[#071A35]">
                  جدول أوقات العمل الرسمية
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {draft.companyInfo.workingHours.map((wh, idx) => (
                    <div
                      key={wh.id}
                      className="p-3.5 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#071A35]">
                          {wh.day.ar}
                        </span>
                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1 text-[11px] font-semibold">
                            <input
                              type="checkbox"
                              checked={wh.isVisible}
                              onChange={(e) => {
                                const vis = e.target.checked;
                                setDraft((prev) => {
                                  const next: CmsContentSnapshot = JSON.parse(
                                    JSON.stringify(prev)
                                  );
                                  next.companyInfo.workingHours[idx].isVisible = vis;
                                  return next;
                                });
                              }}
                            />
                            <span>ظاهر</span>
                          </label>
                          <label className="flex items-center gap-1 text-[11px] font-semibold">
                            <input
                              type="checkbox"
                              checked={!wh.isClosed}
                              onChange={(e) => {
                                const open = e.target.checked;
                                setDraft((prev) => {
                                  const next: CmsContentSnapshot = JSON.parse(
                                    JSON.stringify(prev)
                                  );
                                  next.companyInfo.workingHours[idx].isClosed = !open;
                                  return next;
                                });
                              }}
                            />
                            <span>{wh.isClosed ? 'مغلق' : 'مفتوح'}</span>
                          </label>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={wh.hours.ar}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => {
                            const next: CmsContentSnapshot = JSON.parse(
                              JSON.stringify(prev)
                            );
                            next.companyInfo.workingHours[idx].hours.ar = val;
                            return next;
                          });
                        }}
                        className="w-full px-3 py-1.5 rounded-lg border border-[#B8A98C]/50 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: GENERAL SETTINGS & SEO */}
          {activeTab === 'settings_seo' && (
            <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-[#071A35]">
                    الإعدادات العامة للموقع ومحركات البحث (SEO)
                  </h2>
                  <p className="text-xs text-[#292B30]/75 mt-1">
                    التحكم باسم المؤسسة، الشعار، الأيقونة، العلامة المائية، سنوات الخبرة والضمان، وإعدادات SEO.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSaveAndPublish('تحديث الإعدادات العامة و SEO')}
                  className="px-5 py-2.5 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ ونشر الإعدادات</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    اسم المؤسسة الكامل (عربي)
                  </label>
                  <input
                    type="text"
                    value={draft.companyInfo.nameAr}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          nameAr: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    اسم المؤسسة الكامل (English)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.companyInfo.nameEn}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          nameEn: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    الاسم المختصر في الهيدر (عربي)
                  </label>
                  <input
                    type="text"
                    value={draft.companyInfo.shortNameAr}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          shortNameAr: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    نص العلامة بجانب الشعار (Wordmark)
                  </label>
                  <input
                    type="text"
                    value={draft.companyInfo.brandWordmarkAr}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          brandWordmarkAr: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    سنوات الخبرة العملية
                  </label>
                  <input
                    type="number"
                    value={draft.companyInfo.experienceYears}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 15;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          experienceYears: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#071A35] mb-1">
                    سنوات الضمان على الجودة
                  </label>
                  <input
                    type="number"
                    value={draft.companyInfo.warrantyYears}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 15;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: {
                          ...prev.companyInfo,
                          warrantyYears: val,
                        },
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                  />
                </div>
              </div>

              {/* Logo & Favicon Upload */}
              <div className="pt-4 border-t border-[#B8A98C]/30 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#071A35]">
                      شعار الموقع (Logo)
                    </span>
                    <button
                      type="button"
                      onClick={() => triggerImageUpload('logo', 'site_logo')}
                      className="px-3 py-1.5 rounded-lg bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>رفع شعار جديد</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.companyInfo.logoUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: { ...prev.companyInfo, logoUrl: val },
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#B8A98C]/50 text-xs font-mono"
                  />
                </div>

                <div className="p-4 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#071A35]">
                      أيقونة المتصفح (Favicon)
                    </span>
                    <button
                      type="button"
                      onClick={() => triggerImageUpload('favicon', 'site_favicon')}
                      className="px-3 py-1.5 rounded-lg bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>رفع أيقونة جديدة</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.companyInfo.faviconUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        companyInfo: { ...prev.companyInfo, faviconUrl: val },
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#B8A98C]/50 text-xs font-mono"
                  />
                </div>
              </div>

              {/* SEO Settings */}
              <div className="pt-4 border-t border-[#B8A98C]/30 space-y-4">
                <h3 className="text-base font-bold text-[#071A35]">
                  إعدادات محركات البحث والوصف التعريفي (SEO & Meta Tags)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#071A35] mb-1">
                      عنوان الموقع في محركات البحث (عربي)
                    </label>
                    <input
                      type="text"
                      value={draft.companyInfo.seo.titleAr}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          companyInfo: {
                            ...prev.companyInfo,
                            seo: {
                              ...prev.companyInfo.seo,
                              titleAr: val,
                            },
                          },
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#071A35] mb-1">
                      عنوان الموقع في محركات البحث (English)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.companyInfo.seo.titleEn}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          companyInfo: {
                            ...prev.companyInfo,
                            seo: {
                              ...prev.companyInfo.seo,
                              titleEn: val,
                            },
                          },
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-[#071A35] mb-1">
                      وصف الموقع لمحركات البحث (Meta Description - عربي)
                    </label>
                    <textarea
                      rows={2}
                      value={draft.companyInfo.seo.descriptionAr}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          companyInfo: {
                            ...prev.companyInfo,
                            seo: {
                              ...prev.companyInfo.seo,
                              descriptionAr: val,
                            },
                          },
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-[#071A35] mb-1">
                      الكلمات المفتاحية (Keywords)
                    </label>
                    <input
                      type="text"
                      value={draft.companyInfo.seo.keywords}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          companyInfo: {
                            ...prev.companyInfo,
                            seo: { ...prev.companyInfo.seo, keywords: val },
                          },
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#B8A98C]/50 text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 9: AUDIT LOGS & CONTENT BACKUPS */}
          {activeTab === 'backups_logs' && (
            <div className="space-y-6">
              {/* Content Backups */}
              <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-[#071A35]">
                      النسخ الاحتياطية واستعادة الإصدارات السابقة ({backups.length})
                    </h2>
                    <p className="text-xs text-[#292B30]/75 mt-1">
                      يتم حفظ نسخة احتياطية تلقائياً عند كل تعديل، ويمكنك استعادة أي إصدار سابق بضغطة زر.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={backupLabelInput}
                      onChange={(e) => setBackupLabelInput(e.target.value)}
                      placeholder="وصف النسخة الاحتياطية..."
                      className="px-3.5 py-2 rounded-xl border border-[#B8A98C]/50 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleCreateBackup}
                      className="px-4 py-2 rounded-xl bg-[#071A35] text-[#DCC18A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إنشاء نسخة احتياطية الآن</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 max-h-80 overflow-y-auto">
                  {backups.map((b) => (
                    <div
                      key={b.id}
                      className="p-3.5 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/40 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[#071A35]">
                            {b.labelAr}
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#071A35] text-[#DCC18A]">
                            v{b.versionNumber}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#292B30]/70 mt-0.5">
                          التاريخ: {new Date(b.createdAt).toLocaleString('ar-SA')} · بواسطة:{' '}
                          {b.createdBy}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRestoreBackup(b.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#C9A45C] text-[#071A35] hover:bg-[#DCC18A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>استعادة هذا الإصدار</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Audit Logs */}
              <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-4">
                <h3 className="text-base font-bold text-[#071A35]">
                  سجل العمليات والتعديلات (Audit Logs)
                </h3>
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-[#F5F1E8] border border-[#B8A98C]/30 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#071A35] text-[#DCC18A] font-mono text-[10px]">
                          {log.actionType}
                        </span>
                        <span className="font-semibold text-[#071A35]">
                          {log.summaryAr}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#292B30]/70">
                        {log.adminEmail} ·{' '}
                        {new Date(log.createdAt).toLocaleString('ar-SA')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 10: ACCOUNT & SECURITY SETTINGS */}
          {activeTab === 'security' && (
            <div className="space-y-6">
              <div className="bg-[#FFFFFF] rounded-2xl p-6 border border-[#B8A98C]/35 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#B8A98C]/30 pb-4">
                  <div>
                    <h2 className="text-xl font-bold text-[#071A35]">
                      إعدادات الحساب والأمان
                    </h2>
                    <p className="text-xs text-[#292B30]/75 mt-1">
                      البريد الإلكتروني الحالي للمدير:{' '}
                      <strong className="text-[#071A35]" dir="ltr">
                        {adminEmail}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogoutOtherSessions}
                    className="px-4 py-2.5 rounded-xl bg-[#071A35] text-[#DCC18A] hover:bg-[#0B1D38] text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#C9A45C]" />
                    <span>تسجيل الخروج من الجلسات الأخرى</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* 1. Change Admin Email */}
                  <div className="p-5 rounded-2xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-4">
                    <h3 className="text-base font-bold text-[#071A35]">
                      أولاً: تغيير البريد الإلكتروني للمدير
                    </h3>

                    {secEmailStep === 'request' ? (
                      <form onSubmit={handleRequestEmailChangeCode} className="space-y-3">
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            كلمة المرور الحالية (للتحقق الأمني)
                          </label>
                          <input
                            type="password"
                            required
                            dir="ltr"
                            value={secCurrentPasswordForEmail}
                            onChange={(e) =>
                              setSecCurrentPasswordForEmail(e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            البريد الإلكتروني الجديد
                          </label>
                          <input
                            type="email"
                            required
                            dir="ltr"
                            value={secNewEmail}
                            onChange={(e) => setSecNewEmail(e.target.value)}
                            placeholder="new-admin@gmail.com"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/50 text-sm"
                          />
                        </div>
                        <button
                          type="submit"
                          className="w-full py-2.5 px-4 rounded-xl bg-[#071A35] text-[#DCC18A] text-xs font-bold hover:bg-[#0B1D38] cursor-pointer"
                        >
                          إرسال رمز التحقق لتأكيد البريد الجديد
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleConfirmEmailChange} className="space-y-3">
                        {secGeneratedCodeHint && (
                          <div className="p-3 rounded-xl bg-[#071A35] text-[#F5F1E8] text-xs space-y-1">
                            <p className="text-[#DCC18A] font-bold">
                              رمز التحقق الأمني للبريد ({secNewEmail}):
                            </p>
                            <p className="font-mono text-base tracking-widest text-[#FFFFFF]">
                              {secGeneratedCodeHint}
                            </p>
                          </div>
                        )}
                        <div>
                          <label className="block text-xs font-bold text-[#071A35] mb-1">
                            أدخل رمز التحقق المكون من 6 أرقام
                          </label>
                          <input
                            type="text"
                            required
                            dir="ltr"
                            value={secEmailOtpCode}
                            onChange={(e) => setSecEmailOtpCode(e.target.value)}
                            placeholder="123456"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/50 text-sm font-mono"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            className="flex-1 py-2.5 px-4 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] cursor-pointer"
                          >
                            تأكيد واعتماد البريد الجديد
                          </button>
                          <button
                            type="button"
                            onClick={() => setSecEmailStep('request')}
                            className="px-3.5 py-2.5 rounded-xl border border-[#B8A98C] text-xs font-semibold"
                          >
                            رجوع
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* 2. Change Admin Password */}
                  <div className="p-5 rounded-2xl bg-[#F5F1E8] border border-[#B8A98C]/40 space-y-4">
                    <h3 className="text-base font-bold text-[#071A35]">
                      ثانياً: تغيير كلمة المرور (تشفير Scrypt آمن)
                    </h3>
                    <form onSubmit={handleChangePassword} className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          كلمة المرور الحالية
                        </label>
                        <input
                          type="password"
                          required
                          dir="ltr"
                          value={secCurrentPassword}
                          onChange={(e) => setSecCurrentPassword(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          كلمة المرور الجديدة (8 خانات على الأقل)
                        </label>
                        <input
                          type="password"
                          required
                          dir="ltr"
                          value={secNewPassword}
                          onChange={(e) => setSecNewPassword(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#071A35] mb-1">
                          تأكيد كلمة المرور الجديدة
                        </label>
                        <input
                          type="password"
                          required
                          dir="ltr"
                          value={secConfirmPassword}
                          onChange={(e) => setSecConfirmPassword(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#B8A98C]/50 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2.5 px-4 rounded-xl bg-[#C9A45C] text-[#071A35] text-xs font-bold hover:bg-[#DCC18A] cursor-pointer"
                      >
                        تحديث وتشفير كلمة المرور
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
