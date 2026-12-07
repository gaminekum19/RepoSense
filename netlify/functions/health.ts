// Netlify adapter: reuses the same handler as the Vercel function in /api.
import { GET } from '../../api/health.js';

export default (): Response => GET();

export const config = { path: '/api/health' };
