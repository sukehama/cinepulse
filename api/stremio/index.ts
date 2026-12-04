import { handleStremioRequest, StremioApiRequest, StremioApiResponse } from '../../lib/stremioScrobbler';

export default async function handler(req: StremioApiRequest, res: StremioApiResponse) {
  return handleStremioRequest(req, res);
}
