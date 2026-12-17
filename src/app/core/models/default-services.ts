import { CatalogService } from './document.models';

/**
 * Starter list of digital-marketing services for the item dropdown.
 * Titles and descriptions are printed on the PDF (English); prices are left for the owner to set in Settings.
 */
export const DEFAULT_SERVICES: CatalogService[] = [
  ['meta-ads', 'Meta Ads Management', 'Campaign setup, optimization, reporting (Monthly)', 'megaphone'],
  ['google-ads', 'Google Ads Management', 'Search & display campaigns, optimization, reporting (Monthly)', 'megaphone'],
  ['tiktok-ads', 'TikTok Ads Management', 'Campaign setup, optimization, reporting (Monthly)', 'megaphone'],
  ['smm', 'Social Media Management', 'Content plan, posts (12), reels (8), stories (20)', 'layers'],
  ['content', 'Content Creation & Copywriting', 'Monthly content plan, captions & copywriting', 'sparkles'],
  ['social-design', 'Social Media Designs', 'Custom post & story designs', 'pen'],
  ['photo', 'Photography & Videography', 'One shooting day (products & lifestyle)', 'camera'],
  ['reels', 'Video Editing & Reels Production', 'Editing + motion & color grading', 'play'],
  ['motion', 'Motion Graphics', 'Animated explainer / promo video', 'clapper'],
  ['branding', 'Brand Identity Design', 'Logo, color palette, typography & brand guidelines', 'palette'],
  ['website', 'Website Design & Development', 'Responsive website, Arabic & English', 'globe'],
  ['landing', 'Landing Page Design', 'Conversion-focused landing page', 'layout'],
  ['seo', 'SEO Optimization', 'On-page & technical SEO (Monthly)', 'search'],
  ['email', 'Email Marketing', 'Campaign design, automation & reporting', 'mail'],
  ['strategy', 'Marketing Strategy & Consultation', 'Market research, audience & digital strategy', 'target'],
  ['reports', 'Performance Reports & Analytics', 'Monthly performance report & insights', 'chart'],
  ['influencers', 'Influencer Marketing', 'Influencer sourcing, coordination & follow-up', 'trending'],
  ['hosting', 'Hosting & Domain (Annual)', 'Web hosting, domain name & business emails', 'monitor'],
].map(([id, title, description, icon]) => ({ id, title, description, icon, unitPrice: 0 }));
