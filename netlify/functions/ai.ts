// Netlify adapter: reuses the same handler as the Vercel function in /api.
import { GET, POST } from '../../api/ai.js';

export default (req: Request): Response | Promise<Response> =>
  req.method === 'POST' ? POST(req) : GET();

export const config = { path: '/api/ai' };
