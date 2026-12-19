const publicPaths = new Set(['/', '/index.html','/rules','/strategy','/engine','/notation','/sequence','/sitemap.xml']);

export function originOf(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash || url.origin === 'null') throw Error('Expected an HTTPS origin with no path');
  return url.origin;
}

export function route(req, res, path, frontend, redirect) {
  if (!frontend) return false;
  if (path === '/health' || path === '/api/rooms' || path.startsWith('/api/rooms/')) {
    res.setHeader('Vary','Origin');
    if (req.headers.origin === frontend) {
      res.setHeader('Access-Control-Allow-Origin',frontend);
      if (req.method === 'OPTIONS') {
        res.writeHead(204,{
          'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers':'Authorization, Content-Type',
          'Access-Control-Max-Age':'600'
        });
        res.end();
        return true;
      }
    } else if (req.method === 'OPTIONS') {
      res.writeHead(403);
      res.end();
      return true;
    }
    return false;
  }
  if (!redirect || !['GET','HEAD'].includes(req.method)) return false;
  if (path === '/robots.txt') {
    res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});
    res.end('User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: '+frontend+'/sitemap.xml\n');
    return true;
  }
  const page = path.replace(/\/$/,'') || '/';
  if (!publicPaths.has(page)) return false;
  const dest = page === '/index.html' || page === '/' ? '/' : page === '/sitemap.xml' ? page : page+'/';
  res.writeHead(301,{Location:frontend+dest+new URL(req.url,'http://localhost').search});
  res.end();
  return true;
}
