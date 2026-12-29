import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const days = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/days' }),
  schema: z.object({
    day: z.number().int().min(1).max(12),
    approach1: z.string().optional(),
    complexity1: z.string().optional(),
    approach2: z.string().optional(),
    complexity2: z.string().optional(),
  }),
});

export const collections = { days };
