/* The Loyalty Loop: "Join our loyalty card" button, v1.
 * Paste: <script async src="https://www.the-loyalty-loop.com/embed/v1/join.js" data-shop="your-shop-slug"></script>
 * Optional: data-colour="#2B3A67" (button colour), data-label="Join our loyalty card" (up to 40 characters).
 * It adds one link to your page. It makes no network request, reads no cookies, stores nothing and
 * never sees your customers: clicking it just opens your join page on The Loyalty Loop in a new tab. */
(function () {
  var s = document.currentScript || document.querySelector('script[data-shop][src*="/embed/v1/join.js"]:not([data-ll-done])');
  if (!s || s.getAttribute('data-ll-done')) return;
  s.setAttribute('data-ll-done', '1');
  var slug = (s.getAttribute('data-shop') || '').toLowerCase();
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) return;
  var colour = s.getAttribute('data-colour') || '';
  if (!/^#[0-9a-fA-F]{6}$/.test(colour)) colour = '#2B3A67';
  var label = (s.getAttribute('data-label') || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Join our loyalty card';
  var n = parseInt(colour.slice(1), 16);
  var lin = function (c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  var L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  var ink = 1.05 / (L + 0.05) >= (L + 0.05) / 0.0637 ? '#FFFFFF' : '#0F1C33';
  var host = document.createElement('span');
  host.style.display = 'inline-block';
  var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  var style = document.createElement('style');
  style.textContent =
    ':host{display:inline-block;line-height:1}' +
    '.b{display:inline-flex;align-items:center;gap:12px;min-height:48px;padding:6px 22px 6px 6px;border-radius:999px;background:' + colour + ';color:' + ink + ';text-decoration:none;font:600 16px/1.2 Inter,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;box-shadow:0 1px 2px rgba(0,0,0,.18);transition:filter .15s,transform .15s}' +
    '.b:hover{filter:brightness(1.1)}.b:active{transform:scale(.98)}' +
    '.b:focus-visible{outline:3px solid ' + ink + ';outline-offset:2px;box-shadow:0 0 0 5px ' + colour + '}' +
    '.t{width:36px;height:36px;border-radius:50%;background:#fff;display:grid;place-items:center;flex:none}' +
    '.t svg{width:26px;height:26px}' +
    '.p{display:block;margin-top:6px;text-align:center;font:500 11px/1.2 Inter,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#6B7280}';
  var a = document.createElement('a');
  a.className = 'b';
  a.href = 'https://www.the-loyalty-loop.com/card/' + slug + '?src=web';
  a.target = '_blank';
  a.rel = 'noopener';
  var tile = document.createElement('span');
  tile.className = 't';
  tile.setAttribute('aria-hidden', 'true');
  tile.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" focusable="false"><path fill="#5E6839" d="M107.5 11.8 L111.7 11.1 L115.9 10.6 L120.1 10.3 L124.3 10.1 L128.5 10.0 L132.7 10.1 L137.0 10.3 L141.2 10.7 L145.3 11.3 L149.5 12.0 L153.6 12.8 L157.7 13.8 L161.8 14.9 L165.8 16.2 L169.8 17.7 L173.7 19.2 L177.6 20.9 L181.4 22.8 L185.1 24.7 L188.8 26.9 L192.4 29.1 L195.9 31.5 L199.3 33.9 L202.6 36.6 L205.8 39.3 L208.9 42.1 L211.9 45.1 L214.9 48.1 L217.7 51.3 L220.3 54.5 L222.9 57.9 L225.4 61.3 L227.7 64.9 L229.9 68.5 L231.9 72.1 L233.9 75.9 L235.7 79.7 L237.3 83.6 L238.8 87.5 L240.2 91.5 L240.2 91.5 L235.7 88.7 L231.0 86.2 L226.3 83.9 L221.6 81.9 L216.9 80.2 L212.3 78.8 L207.7 77.5 L203.1 76.6 L198.7 75.8 L194.3 75.3 L190.1 74.9 L186.0 74.6 L182.1 74.6 L178.3 74.6 L174.8 74.7 L171.4 74.8 L168.2 75.0 L165.1 75.2 L162.3 75.3 L159.6 75.4 L157.1 75.4 L154.8 75.2 L152.6 74.9 L150.5 74.5 L148.6 73.8 L146.7 72.8 L144.9 71.6 L143.1 70.1 L141.3 68.2 L139.5 66.0 L137.6 63.4 L135.6 60.5 L133.4 57.0 L131.0 53.2 L128.3 48.8 L125.4 43.9 L122.0 38.3 L118.1 31.8 L113.5 24.1 L107.5 11.8Z"/><path fill="#CF7A37" d="M244.2 107.5 L244.9 111.7 L245.4 115.9 L245.7 120.1 L245.9 124.3 L246.0 128.5 L245.9 132.7 L245.7 137.0 L245.3 141.2 L244.7 145.3 L244.0 149.5 L243.2 153.6 L242.2 157.7 L241.1 161.8 L239.8 165.8 L238.3 169.8 L236.8 173.7 L235.1 177.6 L233.2 181.4 L231.3 185.1 L229.1 188.8 L226.9 192.4 L224.5 195.9 L222.1 199.3 L219.4 202.6 L216.7 205.8 L213.9 208.9 L210.9 211.9 L207.9 214.9 L204.7 217.7 L201.5 220.3 L198.1 222.9 L194.7 225.4 L191.1 227.7 L187.5 229.9 L183.9 231.9 L180.1 233.9 L176.3 235.7 L172.4 237.3 L168.5 238.8 L164.5 240.2 L164.5 240.2 L167.3 235.7 L169.8 231.0 L172.1 226.3 L174.1 221.6 L175.8 216.9 L177.2 212.3 L178.5 207.7 L179.4 203.1 L180.2 198.7 L180.7 194.3 L181.1 190.1 L181.4 186.0 L181.4 182.1 L181.4 178.3 L181.3 174.8 L181.2 171.4 L181.0 168.2 L180.8 165.1 L180.7 162.3 L180.6 159.6 L180.6 157.1 L180.8 154.8 L181.1 152.6 L181.5 150.5 L182.2 148.6 L183.2 146.7 L184.4 144.9 L185.9 143.1 L187.8 141.3 L190.0 139.5 L192.6 137.6 L195.5 135.6 L199.0 133.4 L202.8 131.0 L207.2 128.3 L212.1 125.4 L217.7 122.0 L224.2 118.1 L231.9 113.5 L244.2 107.5Z"/><path fill="#AA521E" d="M148.5 244.2 L144.3 244.9 L140.1 245.4 L135.9 245.7 L131.7 245.9 L127.5 246.0 L123.3 245.9 L119.0 245.7 L114.8 245.3 L110.7 244.7 L106.5 244.0 L102.4 243.2 L98.3 242.2 L94.2 241.1 L90.2 239.8 L86.2 238.3 L82.3 236.8 L78.4 235.1 L74.6 233.2 L70.9 231.3 L67.2 229.1 L63.6 226.9 L60.1 224.5 L56.7 222.1 L53.4 219.4 L50.2 216.7 L47.1 213.9 L44.1 210.9 L41.1 207.9 L38.3 204.7 L35.7 201.5 L33.1 198.1 L30.6 194.7 L28.3 191.1 L26.1 187.5 L24.1 183.9 L22.1 180.1 L20.3 176.3 L18.7 172.4 L17.2 168.5 L15.8 164.5 L15.8 164.5 L20.3 167.3 L25.0 169.8 L29.7 172.1 L34.4 174.1 L39.1 175.8 L43.7 177.2 L48.3 178.5 L52.9 179.4 L57.3 180.2 L61.7 180.7 L65.9 181.1 L70.0 181.4 L73.9 181.4 L77.7 181.4 L81.2 181.3 L84.6 181.2 L87.8 181.0 L90.9 180.8 L93.7 180.7 L96.4 180.6 L98.9 180.6 L101.2 180.8 L103.4 181.1 L105.5 181.5 L107.4 182.2 L109.3 183.2 L111.1 184.4 L112.9 185.9 L114.7 187.8 L116.5 190.0 L118.4 192.6 L120.4 195.5 L122.6 199.0 L125.0 202.8 L127.7 207.2 L130.6 212.1 L134.0 217.7 L137.9 224.2 L142.5 231.9 L148.5 244.2Z"/><path fill="#5E6839" d="M11.8 148.5 L11.1 144.3 L10.6 140.1 L10.3 135.9 L10.1 131.7 L10.0 127.5 L10.1 123.3 L10.3 119.0 L10.7 114.8 L11.3 110.7 L12.0 106.5 L12.8 102.4 L13.8 98.3 L14.9 94.2 L16.2 90.2 L17.7 86.2 L19.2 82.3 L20.9 78.4 L22.8 74.6 L24.7 70.9 L26.9 67.2 L29.1 63.6 L31.5 60.1 L33.9 56.7 L36.6 53.4 L39.3 50.2 L42.1 47.1 L45.1 44.1 L48.1 41.1 L51.3 38.3 L54.5 35.7 L57.9 33.1 L61.3 30.6 L64.9 28.3 L68.5 26.1 L72.1 24.1 L75.9 22.1 L79.7 20.3 L83.6 18.7 L87.5 17.2 L91.5 15.8 L91.5 15.8 L88.7 20.3 L86.2 25.0 L83.9 29.7 L81.9 34.4 L80.2 39.1 L78.8 43.7 L77.5 48.3 L76.6 52.9 L75.8 57.3 L75.3 61.7 L74.9 65.9 L74.6 70.0 L74.6 73.9 L74.6 77.7 L74.7 81.2 L74.8 84.6 L75.0 87.8 L75.2 90.9 L75.3 93.7 L75.4 96.4 L75.4 98.9 L75.2 101.2 L74.9 103.4 L74.5 105.5 L73.8 107.4 L72.8 109.3 L71.6 111.1 L70.1 112.9 L68.2 114.7 L66.0 116.5 L63.4 118.4 L60.5 120.4 L57.0 122.6 L53.2 125.0 L48.8 127.7 L43.9 130.6 L38.3 134.0 L31.8 137.9 L24.1 142.5 L11.8 148.5Z"/></svg>';
  var text = document.createElement('span');
  text.textContent = label;
  a.appendChild(tile);
  a.appendChild(text);
  var p = document.createElement('span');
  p.className = 'p';
  p.textContent = 'Powered by The Loyalty Loop';
  root.appendChild(style);
  root.appendChild(a);
  root.appendChild(p);
  s.parentNode.insertBefore(host, s.nextSibling);
})();
