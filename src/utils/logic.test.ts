import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppUrl,
  validateQuoteForm,
  formatQuoteWhatsAppMessage,
  filterProjectsByCategory,
  filterServicesByCategory,
  getVisibleWorkingDays,
  getRouteSeoMeta,
} from './logic';
import { PROJECTS_DATA } from '../data/projects';
import { SERVICES_DATA } from '../data/services';

test('buildWhatsAppUrl strips plus sign and encodes message properly for +966531826166', () => {
  const url = buildWhatsAppUrl('مرحبا لمسة رؤيا', '+966 53 182 6166');
  assert.equal(url.startsWith('https://wa.me/966531826166?text='), true);
  assert.equal(url.includes('+'), false);
});

test('validateQuoteForm catches empty required fields and accepts valid input', () => {
  const invalidResult = validateQuoteForm(
    {
      fullName: '',
      phone: '123',
      clientType: 'individual',
      projectType: '',
      city: '',
      details: '',
    },
    'ar'
  );
  assert.equal(invalidResult.isValid, false);
  assert.ok(invalidResult.errors.fullName);
  assert.ok(invalidResult.errors.phone);
  assert.ok(invalidResult.errors.projectType);
  assert.ok(invalidResult.errors.city);
  assert.ok(invalidResult.errors.details);

  const validResult = validateQuoteForm(
    {
      fullName: 'محمد الحربي',
      phone: '0531826166',
      clientType: 'individual',
      projectType: 'ديكورات المنازل',
      city: 'المدينة المنورة - حي الدفاع',
      budget: '40,000 ريال',
      referenceImageName: 'majlis-ref.jpg',
      details: 'تصميم وتنفيذ مجلس رجال وصالة طعام',
    },
    'ar'
  );
  assert.equal(validResult.isValid, true);
  assert.deepEqual(validResult.errors, {});
});

test('formatQuoteWhatsAppMessage includes all submitted fields in Arabic and English', () => {
  const sample = {
    fullName: 'أحمد العتيبي',
    phone: '0551234567',
    clientType: 'company' as const,
    projectType: 'ديكورات المحلات التجارية',
    city: 'المدينة المنورة',
    budget: '85,000 SAR',
    referenceImageName: 'store-concept.png',
    details: 'تجهيز معرض عطور بمساحة 90 متر مربع',
  };

  const arMsg = formatQuoteWhatsAppMessage(sample, 'ar');
  assert.equal(arMsg.includes('أحمد العتيبي'), true);
  assert.equal(arMsg.includes('شركة / مؤسسة'), true);
  assert.equal(arMsg.includes('store-concept.png'), true);

  const enMsg = formatQuoteWhatsAppMessage(sample, 'en');
  assert.equal(enMsg.includes('Company / Establishment'), true);
  assert.equal(enMsg.includes('85,000 SAR'), true);
});

test('filterProjectsByCategory and filterServicesByCategory return expected subsets', () => {
  const allProjects = filterProjectsByCategory(PROJECTS_DATA, 'all');
  assert.equal(allProjects.length, PROJECTS_DATA.length);

  const wardrobes = filterProjectsByCategory(PROJECTS_DATA, 'wardrobes');
  assert.equal(wardrobes.length > 0, true);
  assert.equal(wardrobes.every((p) => p.category === 'wardrobes'), true);

  const homeDecor = filterProjectsByCategory(PROJECTS_DATA, 'home-decor');
  assert.equal(homeDecor.length, 1);
  assert.deepEqual(homeDecor[0].gallery, [
    '/images/home_decor_1.webp',
    '/images/home_decor_2.webp',
    '/images/home_decor_3.webp',
  ]);

  const majlis = filterProjectsByCategory(PROJECTS_DATA, 'majlis');
  assert.equal(majlis.length, 1);
  assert.deepEqual(majlis[0].gallery, [
    '/images/majlis_1.webp',
    '/images/majlis_2.webp',
  ]);

  const commercial = filterProjectsByCategory(PROJECTS_DATA, 'commercial-stores');
  assert.equal(commercial.length, 1);
  assert.deepEqual(commercial[0].gallery, [
    '/images/commercial_1.webp',
    '/images/commercial_2.webp',
  ]);

  const kitchens = filterProjectsByCategory(PROJECTS_DATA, 'kitchens');
  assert.equal(kitchens.length, 1);
  assert.deepEqual(kitchens[0].gallery, [
    '/images/kitchens_1.webp',
    '/images/kitchens_2.webp',
    '/images/kitchens_3.webp',
  ]);

  const facades = filterProjectsByCategory(PROJECTS_DATA, 'public-projects');
  assert.equal(facades.length, 1);
  assert.equal(facades[0].categoryLabel.ar, 'أعمال الواجهات');
  assert.deepEqual(facades[0].gallery, [
    '/images/facades_1.webp',
    '/images/facades_2.webp',
    '/images/facades_3.webp',
  ]);

  const gypsum = filterProjectsByCategory(PROJECTS_DATA, 'gypsum-works');
  assert.equal(gypsum.length, 1);
  assert.equal(gypsum[0].categoryLabel.ar, 'أعمال الجبس');
  assert.equal(gypsum[0].title.ar, 'أعمال الجبس');
  assert.deepEqual(gypsum[0].gallery, [
    '/images/gypsum_1.webp',
    '/images/gypsum_2.webp',
    '/images/gypsum_3.webp',
    '/images/gypsum_4.webp',
  ]);

  const storage = filterProjectsByCategory(PROJECTS_DATA, 'storage-cabinets');
  assert.equal(storage.length, 1);
  assert.equal(storage[0].categoryLabel.ar, 'الخزائن والتخزين');
  assert.deepEqual(storage[0].gallery, [
    '/images/custom_wardrobe_main.webp',
    '/images/storage_1.webp',
    '/images/storage_2.webp',
  ]);

  const allServices = filterServicesByCategory(SERVICES_DATA, 'all');
  assert.equal(allServices.length, 9);
  assert.equal(allServices.some((s) => s.id === 'restoration-works'), false);
  assert.equal(allServices.some((s) => s.id === 'building-decoration'), false);
  assert.equal(allServices.some((s) => s.id === 'gypsum-works' && s.title.ar === 'أعمال الجبس'), true);

  const cabinetryServices = filterServicesByCategory(SERVICES_DATA, 'cabinetry');
  assert.equal(cabinetryServices.length, 3);
});

test('getVisibleWorkingDays omits Monday until confirmed and keeps 6 visible days', () => {
  const visibleDays = getVisibleWorkingDays();
  assert.equal(visibleDays.some((d) => d.id === 'monday'), false);
  assert.equal(visibleDays.length, 6);
  const friday = visibleDays.find((d) => d.id === 'friday');
  assert.equal(friday?.isClosed, true);
});

test('CMS snapshot engine builds and applies live content mutations without losing defaults', async () => {
  const { buildSnapshotFromLiveModules, applySnapshotToLiveModules } = await import(
    '../cms/cmsState'
  );
  const { COMPANY_INFO } = await import('../data/company');

  const initialSnap = buildSnapshotFromLiveModules();
  assert.equal(initialSnap.companyInfo.email, 'Ziadalsarori@gmail.com');
  assert.equal(
    initialSnap.companyInfo.homeServiceTitleOverrides['interior-design'].ar,
    'غرفة الماستر'
  );

  // Mutate a clone and apply it to live modules
  const modifiedSnap = JSON.parse(JSON.stringify(initialSnap));
  modifiedSnap.companyInfo.experienceYears = 20;
  applySnapshotToLiveModules(modifiedSnap);
  assert.equal(COMPANY_INFO.experienceYears, 20);

  // Restore original snapshot
  applySnapshotToLiveModules(initialSnap);
  assert.equal(COMPANY_INFO.experienceYears, 15);
});

test('CMS reconciliation prefers authoritative DB state over unverified cache and propagates replaced image URLs', async () => {
  const {
    buildSnapshotFromLiveModules,
    reconcileAuthoritativeSnapshot,
    propagateImageReplacementInSnapshot,
    isStaticHost,
  } = await import('../cms/cmsState');

  assert.equal(isStaticHost('lamset.vercel.app'), true);
  assert.equal(isStaticHost('localhost'), false);

  const localStale = buildSnapshotFromLiveModules();
  localStale.version = 10;
  localStale.updatedAt = '2026-01-01T00:00:00.000Z';
  localStale.translations.ar.hero.title = 'عنوان مؤقت غير محفوظ';

  const dbSnapshot = buildSnapshotFromLiveModules();
  dbSnapshot.version = 2;
  dbSnapshot.updatedAt = '2026-05-01T12:00:00.000Z';
  dbSnapshot.translations.ar.hero.title = 'العنوان المنشور من قاعدة البيانات';

  // Even if local cache had a higher version number, unverified cache never blocks DB state
  const reconciled = reconcileAuthoritativeSnapshot(localStale, dbSnapshot, false);
  assert.equal(
    reconciled.translations.ar.hero.title,
    'العنوان المنشور من قاعدة البيانات'
  );

  // Even if both are DB-verified, newer updatedAt timestamp wins
  const reconciledVerified = reconcileAuthoritativeSnapshot(
    localStale,
    dbSnapshot,
    true
  );
  assert.equal(
    reconciledVerified.translations.ar.hero.title,
    'العنوان المنشور من قاعدة البيانات'
  );

  // Image propagation updates matching service.image, relatedImages, project.coverImage, and mediaAssets
  const oldImg = dbSnapshot.images.homeDecor1;
  const newImg = 'https://example.supabase.co/storage/v1/object/public/site-media/uploads/new.webp?v=123';
  dbSnapshot.images.homeDecor1 = newImg;
  const propagated = propagateImageReplacementInSnapshot(
    dbSnapshot,
    oldImg,
    newImg,
    'homeDecor1'
  );

  const matchingService = propagated.services.find((s) => s.id === 'home-decoration');
  assert.equal(matchingService?.image, newImg);
  assert.equal(matchingService?.relatedImages[0], newImg);

  const matchingAsset = propagated.mediaAssets.find((a) => a.assetKey === 'homeDecor1');
  assert.equal(matchingAsset?.url, newImg);
});

test('getRouteSeoMeta returns exact Arabic home page title without altering description', () => {
  const homeAr = getRouteSeoMeta('/', 'ar');
  assert.equal(homeAr.title, 'مؤسسة لمسة رؤيا للديكور');
  assert.equal(
    homeAr.description,
    'مؤسسة لمسة رؤيا للديكور في المدينة المنورة (حي الدفاع). خبرة 15 عامًا وضمان 15 سنة في التصميم الداخلي، ديكورات المنازل، تجديد وترميم المباني، وتفصيل خزائن الملابس.'
  );
});


