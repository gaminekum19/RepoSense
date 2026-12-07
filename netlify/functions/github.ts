// Netlify adapter: reuses the same handler as the Vercel function in /api.
import { GET } from '../../api/github.js';

export default (req: Request): Promise<Response> => GET(req);

export const config = { path: '/api/github' };
