import { preflight, withPages } from '../server/pages-origin.mjs';
import { readImage } from '../server/dify.mjs';
import { session, unseal } from '../server/cloud-session.mjs';

export const OPTIONS = preflight;
export const GET = withPages(async function image(request) {
  const ticket = unseal(new URL(request.url).searchParams.get('ticket'), 'image');
  if (!ticket || ticket.user !== session(request)) return new Response('成片链接无效或已过期', {status:403});
  try {
    const {bytes,ext} = await readImage(ticket.link,AbortSignal.any([request.signal,AbortSignal.timeout(55000)]));
    return new Response(new Blob([bytes]).stream(),{headers:{
      'Content-Type':'image/'+ext, 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'
    }});
  } catch { return new Response('读取成片失败', {status:502}); }
});
