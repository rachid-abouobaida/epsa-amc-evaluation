import type { MetadataRoute } from 'next';
import { baseUrl } from '@/features/site/config';

/** The sitemap lists public routes only (the console is behind auth). */
export default function sitemap(): MetadataRoute.Sitemap {
  const routes: {
    path: string;
    priority: number;
    changeFrequency: 'weekly' | 'monthly';
  }[] = [
    { path: '', priority: 1, changeFrequency: 'weekly' },
    { path: '/login', priority: 0.6, changeFrequency: 'monthly' },
  ];

  return routes.map((route) => ({
    url: `${baseUrl}${route.path}`,
    lastModified: new Date(),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
