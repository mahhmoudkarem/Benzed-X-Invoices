import { CatalogService } from './document.models';

/**
 * Starter list of digital-marketing services for the item dropdown (English + Arabic).
 * Prices are left for the owner to set in Settings.
 */
const RAW: [string, string, string, string, string, string][] = [
  ['meta-ads', 'Meta Ads Management', 'Campaign setup, optimization, reporting (Monthly)', 'إدارة إعلانات ميتا', 'إعداد الحملات وتحسينها والتقارير (شهري)', 'megaphone'],
  ['google-ads', 'Google Ads Management', 'Search & display campaigns, optimization, reporting (Monthly)', 'إدارة إعلانات جوجل', 'حملات البحث والشبكة الإعلانية وتحسينها والتقارير (شهري)', 'megaphone'],
  ['tiktok-ads', 'TikTok Ads Management', 'Campaign setup, optimization, reporting (Monthly)', 'إدارة إعلانات تيك توك', 'إعداد الحملات وتحسينها والتقارير (شهري)', 'megaphone'],
  ['smm', 'Social Media Management', 'Content plan, posts (12), reels (8), stories (20)', 'إدارة السوشيال ميديا', 'خطة محتوى، بوستات (12)، ريلز (8)، ستوري (20)', 'layers'],
  ['content', 'Content Creation & Copywriting', 'Monthly content plan, captions & copywriting', 'صناعة المحتوى وكتابة الإعلانات', 'خطة محتوى شهرية وكتابة الكابشن والإعلانات', 'sparkles'],
  ['social-design', 'Social Media Designs', 'Custom post & story designs', 'تصميمات السوشيال ميديا', 'تصميم بوستات وستوريز مخصصة', 'pen'],
  ['photo', 'Photography & Videography', 'One shooting day (products & lifestyle)', 'التصوير الفوتوغرافي والفيديو', 'يوم تصوير كامل (منتجات ولايف ستايل)', 'camera'],
  ['reels', 'Video Editing & Reels Production', 'Editing + motion & color grading', 'مونتاج الفيديو وإنتاج الريلز', 'مونتاج + موشن وتصحيح ألوان', 'play'],
  ['motion', 'Motion Graphics', 'Animated explainer / promo video', 'موشن جرافيك', 'فيديو موشن تعريفي أو إعلاني', 'clapper'],
  ['branding', 'Brand Identity Design', 'Logo, color palette, typography & brand guidelines', 'تصميم الهوية البصرية', 'اللوجو والألوان والخطوط ودليل الهوية', 'palette'],
  ['website', 'Website Design & Development', 'Responsive website, Arabic & English', 'تصميم وتطوير موقع إلكتروني', 'موقع متجاوب بالعربي والإنجليزي', 'globe'],
  ['landing', 'Landing Page Design', 'Conversion-focused landing page', 'تصميم صفحة هبوط', 'صفحة هبوط مصممة لزيادة التحويلات', 'layout'],
  ['seo', 'SEO Optimization', 'On-page & technical SEO (Monthly)', 'تحسين محركات البحث (SEO)', 'SEO داخلي وتقني (شهري)', 'search'],
  ['email', 'Email Marketing', 'Campaign design, automation & reporting', 'التسويق عبر البريد الإلكتروني', 'تصميم الحملات والأتمتة والتقارير', 'mail'],
  ['strategy', 'Marketing Strategy & Consultation', 'Market research, audience & digital strategy', 'الاستراتيجية والاستشارات التسويقية', 'دراسة السوق والجمهور والاستراتيجية الرقمية', 'target'],
  ['reports', 'Performance Reports & Analytics', 'Monthly performance report & insights', 'تقارير الأداء والتحليلات', 'تقرير أداء شهري وتوصيات', 'chart'],
  ['influencers', 'Influencer Marketing', 'Influencer sourcing, coordination & follow-up', 'التسويق عبر المؤثرين', 'اختيار المؤثرين والتنسيق والمتابعة', 'trending'],
  ['hosting', 'Hosting & Domain (Annual)', 'Web hosting, domain name & business emails', 'الاستضافة والدومين (سنوي)', 'استضافة الموقع واسم النطاق والبريد الرسمي', 'monitor'],
];

export const DEFAULT_SERVICES: CatalogService[] = RAW.map(([id, title, description, titleAr, descriptionAr, icon]) => ({
  id,
  title,
  description,
  titleAr,
  descriptionAr,
  icon,
  unitPrice: 0,
}));
