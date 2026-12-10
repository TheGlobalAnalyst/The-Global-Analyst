import { ogCard } from '../lib/og-card';

export const alt = 'The Sahel Brief by The Global Analyst';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image() {
  return ogCard({ title: 'The Sahel Brief', subtitle: 'A daily AI-powered briefing on Mali, Burkina Faso, Niger, Mauritania, Chad and Sudan.' });
}
