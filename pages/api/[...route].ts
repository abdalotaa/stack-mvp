import type { NextApiRequest, NextApiResponse } from 'next';
import handler from '../../src/server/api';

// The existing API validates and bounds the raw request stream itself.
export const config = { api: { bodyParser: false, responseLimit: '8mb' } };
export default async function apiRoute(req: NextApiRequest, res: NextApiResponse) {
  await handler(req, res);
}
