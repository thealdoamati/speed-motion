import { describe, expect, it } from 'vitest';
import { siteWeights, hasBrandGradient, mostUsedFonts, imageCandidates, siteTestimonials, imageDimensions, imageSvg, brandColors, colorsInText, isInternalAddress, extractMaterial, readSite, cleanSvg, logoFromFile, logoInPage, normalizeAddress } from './site';

const html = `<html><head><title>Lumo - Simple finance</title>
<meta property="og:site_name" content="Lumo"><meta name="description" content="Close the month without spreadsheets.">
<meta name="theme-color" content="#2a6">
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;700&family=Inter" rel="stylesheet">
<style>body{font-family: 'Sora', sans-serif;color:#222} .a{background:#D9531E} .b{color:#d9531e;background:#FFFFFF} .c{color:#1E3A8A}</style></head>
<body><script>var x = "$999";</script><h1>Less spreadsheet, more cash</h1><h2>Plans</h2><p>Pro plan for $49.90/month and Basic $19</p>
<style>.x{color:#808080}</style></body></html>`;

describe('ler site', () => {
  it('takes name, colors, fonts, headings and prices, without white, black or gray', () => {
    const m = extractMaterial(html, 'lumo.app');
    expect(m.name).toBe('Lumo');
    expect(m.description).toBe('Close the month without spreadsheets.');
    expect(m.themeColor).toBe('#22AA66');
    expect(m.colors).toEqual(['#D9531E', '#1E3A8A']);
    expect(m.fonts).toEqual(expect.arrayContaining(['Plus Jakarta Sans', 'Inter', 'Sora']));
    expect(m.titles).toEqual(['Less spreadsheet, more cash', 'Plans']);
    expect(m.prices).toEqual(['$49.90/month', '$19']);
  });

  it('an internal address is refused', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.16.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::7f00:1', '2002:7f00:1::', '64:ff9b::7f00:1', '2001:0:1::1', '2001::1', 'fec0::1']) expect(isInternalAddress(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '151.101.1.1', '2606:4700::1111']) expect(isInternalAddress(ip), ip).toBe(false);
  });

  it('only http and https on default ports, no password', () => {
    expect(normalizeAddress('lumo.app/price').href).toBe('https://lumo.app/price');
    for (const bad of ['file:///etc/passwd', 'ftp://lumo.app', 'https://u:p@lumo.app', 'https://lumo.app:8080', 'localhost', 'not a site']) expect(() => normalizeAddress(bad), bad).toThrow();
  });

  const page = (body: string, type = 'text/html') => new Response(body, { headers: { 'content-type': type } });
  const audience = async () => ['8.8.8.8'];

  it('reads a public page', async () => {
    const m = await readSite('lumo.app', async () => page(html), audience);
    expect(m.address).toBe('lumo.app');
    expect(m.name).toBe('Lumo');
  });

  it('a name pointing at the internal network is refused before fetching', async () => {
    let fetched = false;
    await expect(readSite('internal.example.com', async () => ((fetched = true), page(html)), async () => ['10.0.0.8'])).rejects.toThrow(/public/);
    expect(fetched).toBe(false);
  });

  it('a redirect to the internal network is also refused', async () => {
    const resolver = async (name: string) => (name === 'lumo.app' ? ['8.8.8.8'] : ['127.0.0.1']);
    const search = async () => new Response(null, { status: 302, headers: { location: 'http://metadata.example.com/' } });
    await expect(readSite('lumo.app', search, resolver)).rejects.toThrow(/public/);
  });

  it('does not follow endless redirects, nor accept what is not a page', async () => {
    await expect(readSite('lumo.app', async () => new Response(null, { status: 302, headers: { location: 'https://lumo.app/' } }), audience)).rejects.toThrow(/redirects/);
    await expect(readSite('lumo.app', async () => page('{}', 'application/json'), audience)).rejects.toThrow(/not a web page/);
  });

  it('a huge page is cut at the limit', async () => {
    const m = await readSite('lumo.app', async () => page(`<title>Large</title>${'x'.repeat(5_000_000)}`), audience);
    expect(m.title).toBe('Large');
  });

  it('reads colors from a separate CSS file, and a near white theme-color is ignored', async () => {
    const pag = '<html><head><meta name="theme-color" content="#FBF9F8"><link rel="stylesheet" href="/a.css"><link href="https://cdn.example.com/b.css" rel="stylesheet"></head><body></body></html>';
    const search = async (url: string) => (url.endsWith('.css') ? page('.a{color:#112B05}.b{background:#112B05}.c{color:#D2DB77}', 'text/css') : page(pag));
    const m = await readSite('nimbus.example', search, audience);
    expect(m.colors).toEqual(['#112B05', '#D2DB77']);
    expect(m.themeColor).toBeUndefined();
  });

  it('understands rgb, hsl, oklch and oklab', () => {
    expect(colorsInText('a{color:rgb(255 0 0)} b{color:rgba(0,128,0,.5)} c{color:hsl(240 100% 50%)}')).toEqual(['#FF0000', '#008000', '#0000FF']);
    expect(colorsInText('a{color:oklch(0.628 0.2577 29.23)}')[0]).toMatch(/^#F[0-9A-F]0[0-9A-F]0[0-9A-F]$|^#(F|E)[0-9A-F]{5}$/); // bright red
    expect(colorsInText('a{color:oklab(1 0 0)}')[0]).toBe('#FFFFFF');
    expect(brandColors('a{color:#fff;background:#000} b{color:#888888} c{color:#1E3A8A}')).toEqual(['#1E3A8A']);
  });
});

describe('site logo', () => {
  const css = ':root{--brand:#D9032C;--primary:var(--brand);--light:oklch(1 0 0)}';
  const page = (svg: string) => `<html><body><header><a href="/">${svg}</a></header></body></html>`;

  it('finds the SVG that says it is the logo and resolves colors from chained variables', () => {
    const svg = '<svg role="img" aria-label="Acme logo" fill="none" viewBox="0 0 82 60" width="68" height="50" style="filter:var(--x)" class="w-10"><path fill="var(--primary)" d="M0 0h10v10z"/><path fill="var(--gone)" d="M1 1h2v2z"/></svg>';
    const logo = logoInPage(page(svg), css)!;
    expect(logo).toContain('fill="#D9032C"');
    expect(logo).toContain('fill="#111111"'); // unknown variable: neutral dark, the video adjusts it
    expect(logo).toContain('viewBox="0 0 82 60"');
    expect(logo).not.toMatch(/var\(|style=|class=|width=|aria-label/);
  });

  it('ignores an SVG that is not a logo (search icon) and what exceeds the limit', () => {
    expect(logoInPage(page('<svg aria-label="Search icon" viewBox="0 0 24 24"><path d="M0 0h1v1z"/></svg>'), css)).toBeUndefined();
    expect(logoInPage(page(`<svg aria-label="logo" viewBox="0 0 1 1"><path d="${'M0 0'.repeat(20000)}"/></svg>`), css)).toBeUndefined();
  });

  it('removes script, event, image and external link, and refuses what still depends on outside', () => {
    const dirty = '<svg aria-label="logo" viewBox="0 0 10 10" onload="alert(1)"><script>alert(1)</script><image href="https://x.example/a.png"/><a href="javascript:alert(1)"><path d="M0 0h5v5z" fill="#123456" onclick="x()"/></a></svg>';
    const cleaned = cleanSvg(dirty, new Map())!;
    expect(cleaned).not.toMatch(/script|onload|onclick|image|javascript|href/i);
    expect(cleaned).toContain('#123456');
    expect(cleanSvg('<svg viewBox="0 0 1 1"><path fill="url(#g)" d="M0 0"/></svg>', new Map())).toBeUndefined();
  });

  it('without viewBox, builds one from width and height; without measurements, discards', () => {
    expect(cleanSvg('<svg width="30" height="10"><rect width="30" height="10"/></svg>', new Map())).toContain('viewBox="0 0 30 10"');
    expect(cleanSvg('<svg><rect width="3" height="1"/></svg>', new Map())).toBeUndefined();
  });

  it('logo file: takes the header <img> with "logo" in the name; ignores product logos in the body', () => {
    const html = '<header><img alt="Logo" src="/img/logo.svg"></header><main><img alt="Gold brand logo" src="/x.png"></main>';
    expect(logoFromFile(html)).toEqual({ svg: '/img/logo.svg', image: '/img/logo.svg' });
    expect(logoFromFile('<header><img alt="logo" src="/l.png"></header>')).toEqual({ svg: undefined, image: '/l.png' });
    expect(logoFromFile('<header>no image</header>')).toEqual({});
    // lazy loading: src is only a placeholder, the real logo comes in data-src or srcset (and quotes may be single)
    expect(logoFromFile('<header><img class="logo" src="data:image/gif;base64,R0lGOD" data-src="/lazy.png"></header>').image).toBe('/lazy.png');
    expect(logoFromFile('<header><img class="logo" srcset="/a.webp 1x, /b.webp 2x"></header>').image).toBe('/a.webp');
    expect(logoFromFile("<header><a class='logo'><img src='/quotes.png'></a></header>").image).toBe('/quotes.png');
    // no logo <img>: the logo the page declares to search engines
    expect(logoFromFile('<script type="application/ld+json">{"@type":"Organization","logo":"https://x.com/l.png"}</script>').image).toBe('https://x.com/l.png');
    expect(logoFromFile('<script type="application/ld+json">{"logo":{"@type":"ImageObject","url":"https:\\/\\/x.com\\/m.png"}}</script>').image).toBe('https://x.com/m.png');
  });
});

describe('site photos', () => {
  const base = 'https://shop.example/';
  it('puts the cover image first and then the large <img>, without logo, icon, SVG, GIF or small images', () => {
    const html = `<head><meta property="og:image" content="/cover.jpg"></head><body>
      <img src="/logo.png" width="300"><img src="/i/icon.png"><img src="/a.svg"><img src="/b.gif">
      <img src="/small.jpg" width="40"><img alt="T-shirt" src="/product.jpg" width="600">
      <img src="/_next/image?url=https%3A%2F%2Fmedia.shop.example%2Fphoto.webp&amp;w=640" alt="Storefront"></body>`;
    expect(imageCandidates(html, base)).toEqual([
      { url: 'https://shop.example/cover.jpg', name: 'Cover image' },
      { url: 'https://shop.example/product.jpg', name: 'T-shirt' },
      { url: 'https://media.shop.example/photo.webp', name: 'Storefront' },
    ]);
  });

  it('does not repeat an address and refuses what is not http(s)', () => {
    expect(imageCandidates('<meta property="og:image" content="/a.jpg"><img src="/a.jpg"><img src="javascript:alert(1)"><img src="ftp://x/y.jpg">', base)).toHaveLength(1);
  });

  it('only downloads a photo from a public address and within the limit', async () => {
    const html = '<html><head><meta property="og:image" content="https://cdn.example/a.jpg"></head><body></body></html>';
    const png = Uint8Array.from([137, 80, 78, 71]);
    const search = async (url: string) => {
      if (url.endsWith('/a.jpg')) return new Response(png, { headers: { 'content-type': 'image/png' } });
      return new Response(html, { headers: { 'content-type': 'text/html' } });
    };
    const resolver = async () => ['93.184.216.34'];
    const m = await readSite('shop.example', search as never, resolver);
    expect(m.images?.[0].url.startsWith('data:image/png;base64,')).toBe(true);
    const internal = await readSite('shop.example', search as never, async (name) => (name === 'cdn.example' ? ['10.0.0.5'] : ['93.184.216.34']));
    expect(internal.images).toBeUndefined();
    const huge = await readSite('shop.example', (async (url: string) => (url.endsWith('/a.jpg') ? new Response(new Uint8Array(800 * 1024), { headers: { 'content-type': 'image/png' } }) : new Response(html, { headers: { 'content-type': 'text/html' } }))) as never, resolver);
    expect(huge.images).toBeUndefined();
  });
});

describe('Webflow and similar sites', () => {
  const nav = (className: string, inner = '') =>
    `<body><div class="${className}"><svg width="56" height="40" viewBox="0 0 56 40" fill="none"><path d="M1 1H20V20H1Z" fill="currentColor"/></svg></div>${inner}</body>`;

  it('finds the logo when "logo" is in the class of what wraps the SVG, not on the SVG', () => {
    const page = `<html>${nav('icon-embed_logo__navbar w-embed')}</html>`;
    expect(logoInPage(`<a href="/" class="n-navbar_link_logo w-inline-block">${page}</a>`, '')).toContain('<path');
    expect(logoInPage(page, '')).toContain('<path');
  });

  it('does not confuse customer and partner logos with the brand one', () => {
    expect(logoInPage(nav('section_logos-clientes'), '')).toBeUndefined();
    expect(logoInPage(nav('client_logo'), '')).toBeUndefined();
    expect(logoInPage(nav('partners_logo__item'), '')).toBeUndefined();
    // any icon without "logo" around it does not count either
    expect(logoInPage(nav('icon-embed'), '')).toBeUndefined();
  });

  it('fonts: the brand ones by usage, without Arial, icons or CSS keywords', () => {
    const css = `@font-face{font-family:"Haffer";src:url(a.woff2)} @font-face{font-family:webflow-icons;src:url(b)}
      :root{--fonte-titulo: Haffer, Verdana, sans-serif}
      body{font-family:Arial,sans-serif} .a{font-family:var(--fonte-titulo)} .b{font-family:var(--fonte-titulo)} .c{font-family:Haffer,sans-serif}
      .d{font-family:"DM Sans",sans-serif} .e{font-family:'DM Sans',sans-serif} .f{font-family:unset} .g{font-family:webflow-icons!important}`;
    expect(mostUsedFonts(css)).toEqual(['Haffer', 'DM Sans']);
  });

  it('colors: the Webflow default button blue is not the brand, but counts on other sites', () => {
    const base = '.a{color:#BE0380} .b{background:#BE0380} .c{color:#40002D}';
    const webflow = `${base} .w-button{background-color:#3898ec} .w-input:focus{border-color:#3898ec}`;
    expect(brandColors(webflow)).not.toContain('#3898EC');
    expect(brandColors(`${base} .link{color:#3898ec} .x{color:#3898ec}`)).toContain('#3898EC');
  });
});

describe('the site manner: font weight and gradient', () => {
  const css = `:root{--light:300px;--mid:500px}
    .big-title{font-size:60px;font-weight:var(--light)} .big-title{font-weight:700}
    .text{font-weight:400} .b-button{font-weight:var(--mid);padding:8px}`;
  const html = `<h1 class="big-title w-inline">Hi</h1><p class="text">a</p><a class="b-button w-inline-block" href="/">Go</a>`;

  it('weights per role: heading, body and button, from the first block of the class', () => {
    expect(siteWeights(html, css)).toEqual({ title: 300, text: 400, button: 500 });
  });

  it('without a class, falls back to the tag rule; what is not found is left out', () => {
    expect(siteWeights('<h2>x</h2><p>y</p>', 'h2{font-weight:bold} body{font-weight:normal}')).toEqual({ title: 700, text: 400 });
    expect(siteWeights('<div>x</div>', '.a{color:red}')).toEqual({});
  });

  it('brand gradient: two visible different colors; a shadow and a single color fade do not count', () => {
    expect(hasBrandGradient('.a{background:linear-gradient(90deg,#be0380,#ff9b73)}')).toBe(true);
    expect(hasBrandGradient('.a{background-image:radial-gradient(circle at 50% 0,rgb(190,3,128) 0%,rgba(255,155,115,1) 100%)}')).toBe(true);
    expect(hasBrandGradient('.a{background:linear-gradient(#0000,#000c)} .b{background:linear-gradient(90deg,#3e052b,#3e052b00)} .c{background:linear-gradient(#dfd5d526,#dfd5d54d)}')).toBe(false);
    expect(hasBrandGradient('.a{color:red}')).toBe(false);
  });
});

describe('bitmap logo', () => {
  const png = (w: number, h: number) => {
    const b = new Uint8Array(33);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    b.set([w >>> 24, (w >>> 16) & 255, (w >>> 8) & 255, w & 255, h >>> 24, (h >>> 16) & 255, (h >>> 8) & 255, h & 255], 16);
    return b;
  };

  it('finds the logo when "logo" is on what wraps the image, even outside the header', () => {
    const html = '<body>' + '<p>x</p>'.repeat(4000) + '<a class="logo" href="/"><img src="/hubfs/Nexora.svg" alt="Nexora"></a>';
    expect(logoFromFile(html).svg).toBe('/hubfs/Nexora.svg');
    expect(logoFromFile('<div class="logo"><img src="/skin/logo/2025.png" alt="Kanso" width="180"></div>')).toEqual({ svg: undefined, image: '/skin/logo/2025.png' });
  });

  it('does not confuse a customer or partner mark with the logo', () => {
    expect(logoFromFile('<div class="logos-clientes"><img src="/c.png" alt="Cliente logo"></div>')).toEqual({ svg: undefined, image: undefined });
    expect(logoFromFile('<div class="logo-partners"><img src="/p.png"></div>')).toEqual({ svg: undefined, image: undefined });
  });

  it('reads the PNG header measurements and builds an SVG that carries the image', () => {
    expect(imageDimensions(png(360, 86))).toEqual([360, 86]);
    const url = `data:image/png;base64,${Buffer.from(png(360, 86)).toString('base64')}`;
    const svg = imageSvg(url)!;
    expect(svg).toContain('viewBox="0 0 360 86"');
    expect(svg).toContain(`<image href="${url}"`);
    expect(imageSvg('data:image/png;base64,AAAA')).toBeUndefined();
    // PNG with an alpha channel (color type 6) means a transparent background; without alpha (type 2), it does not
    const withIt = png(10, 10);
    withIt[25] = 6;
    const without = png(10, 10);
    without[25] = 2;
    expect(imageSvg(`data:image/png;base64,${Buffer.from(withIt).toString('base64')}`)).toContain('data-alpha="1"');
    expect(imageSvg(`data:image/png;base64,${Buffer.from(without).toString('base64')}`)).not.toContain('data-alpha');
  });
});

describe('customer testimonials from the site', () => {
  const block = (phrase: string, name: string, jobTitle: string) =>
    `<div class="testimonial"><h3 class="heading">&quot;${phrase}&quot;</h3><div class="client"><div class="client-info"><div class="nome">${name}</div><div class="role">${jobTitle}</div></div></div></div>`;

  it('reads the quoted sentence, name and role, as the page writes them', () => {
    const html = block('We encourage the customer to use our tool through guided tours and pop-ups.', 'Alex Carter', 'COO and Co-Founder of Zolo') + block('Showing the product is not bad, quite the opposite, for us it is great.', 'Diego Morales', 'CMO of Meetly');
    expect(siteTestimonials(html)).toEqual([
      { phrase: 'We encourage the customer to use our tool through guided tours and pop-ups.', name: 'Alex Carter', jobTitle: 'COO and Co-Founder of Zolo' },
      { phrase: 'Showing the product is not bad, quite the opposite, for us it is great.', name: 'Diego Morales', jobTitle: 'CMO of Meetly' },
    ]);
  });

  it('curly quotes, without repeating and without taking what is not a testimonial', () => {
    const curves = '<p>“Interactive demos are among the main sources of leads in our funnel.”</p><div>Sam Porter</div><div>CEO of Northwind</div>';
    expect(siteTestimonials(curves + curves)).toHaveLength(1);
    expect(siteTestimonials('<h2>"Short phrase"</h2><div>Ana</div>')).toEqual([]);
    // too long for a card: left out instead of being cut
    expect(siteTestimonials(block('Palavra '.repeat(40), 'Ana Souza', 'CEO'))).toEqual([]);
    // no name right after (a button, for example) means it is not a testimonial
    expect(siteTestimonials('<p>“A long marketing sentence that shows up in the middle of the page with no author at all.”</p><a>Read more</a>')).toEqual([]);
  });

  it('goes into the site material', () => {
    const m = extractMaterial(`<html><body>${block('We started using Demoly and put the demos in the funnel of two products.', 'Dana Doyle', 'Head of Marketing')}</body></html>`, 'x.com');
    expect(m.testimonials?.[0].name).toBe('Dana Doyle');
  });
});

describe('hostile page', () => {
  it('gives up in seconds instead of freezing the server', async () => {
    const page = async () => new Response('<meta '.repeat(100_000), { headers: { 'content-type': 'text/html' } });
    const started = Date.now();
    await expect(readSite('lumo.app', page, async () => ['93.184.216.34'])).rejects.toThrow(/too complex/);
    expect(Date.now() - started).toBeLessThan(8000);
  }, 20_000);
});
