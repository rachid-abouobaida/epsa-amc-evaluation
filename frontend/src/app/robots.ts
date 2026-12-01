import type { MetadataRoute } from 'next';
import { baseUrl } from '@/features/site/config';

/**
 * Only the public surface is indexable; the authenticated console is kept out
 * of search results (and out of sitemap.xml).
 */
export default function robots(): MetadataRoute.Robots {
  const disallow = [
    '/api/',
    '/dashboard',
    '/users',
    '/roles',
    '/audit-logs',
    '/settings',
    '/forbidden',
  ];

  return {
    rules: [{ userAgent: '*', allow: '/', disallow }],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
