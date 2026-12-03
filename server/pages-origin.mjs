const allowedOrigin = 'https://fanjingjingsg-byte.github.io';

export function isPages(request) {
  return request.headers.get('origin') === allowedOrigin;
}

export function preflight(request) {
  if (!isPages(request)) return new Response(null, {status:403});
  return new Response(null, {status:204, headers:{
    'Access-Control-Allow-Origin':allowedOrigin, 'Vary':'Origin',
    'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':'Content-Type, X-Studio, X-Studio-Access, X-Studio-Session',
    'Access-Control-Max-Age':'600'
  }});
}

export function withPages(handler) {
  return async request => {
    const response = await handler(request);
    if (isPages(request)) {
      response.headers.set('Access-Control-Allow-Origin', allowedOrigin);
      response.headers.append('Vary','Origin');
      response.headers.set('Access-Control-Expose-Headers','X-Studio-Session');
    }
    return response;
  };
}
