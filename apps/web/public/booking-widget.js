/* The Loyalty Loop table booking widget.
 * Put this on a restaurant's website:
 *   <div id="loyalty-loop-booking" data-key="llb_..."></div>
 *   <script src="https://www.the-loyalty-loop.com/booking-widget.js" async></script>
 * The key is made in the Business dashboard (Grow your shop > Website booking).
 * No other files, no framework. It draws inside a shadow root, so the website's
 * own styles cannot break it and it cannot break theirs. */
(function () {
  'use strict'
  var API = 'https://tgukdabfvvoywawmzbdo.supabase.co/functions/v1/booking-api'

  var CSS = [
    ':host{display:block;font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;color:#2f2a25;max-width:440px}',
    '*{box-sizing:border-box}',
    '.card{background:#fff;border:2px solid #4f6438;border-radius:18px;padding:20px}',
    'h2{font-family:Georgia,serif;font-weight:normal;font-size:22px;color:#4f6438;margin:0 0 4px}',
    'p{margin:0 0 12px;line-height:1.5;color:#665c54;font-size:14px}',
    'label{display:block;font-size:13px;font-weight:600;margin:12px 0 4px}',
    'input,select,textarea{width:100%;font:inherit;font-size:16px;padding:10px 12px;border:1px solid #cdbfa8;border-radius:10px;background:#fffdf8;color:inherit}',
    'input:focus,select:focus,textarea:focus,button:focus-visible{outline:3px solid rgba(79,100,56,.35);outline-offset:1px}',
    '.row{display:flex;gap:10px}.row>div{flex:1}',
    '.slots{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}',
    '.slot{min-height:44px;padding:0 14px;border-radius:999px;border:1px solid #cdbfa8;background:#fffdf8;font:inherit;font-size:15px;cursor:pointer;color:inherit}',
    '.slot[aria-pressed=true]{background:#4f6438;border-color:#4f6438;color:#fff}',
    '.slot:disabled{opacity:.4;cursor:not-allowed;text-decoration:line-through}',
    '.go{width:100%;min-height:48px;margin-top:16px;border:0;border-radius:999px;background:#4f6438;color:#fff;font:inherit;font-size:16px;font-weight:600;cursor:pointer}',
    '.go:disabled{opacity:.6;cursor:wait}',
    '.link{background:none;border:0;color:#4f6438;text-decoration:underline;font:inherit;font-size:14px;cursor:pointer;padding:8px 0}',
    '.err{background:#fdecea;color:#8a1f11;border-radius:10px;padding:10px 12px;font-size:14px;margin-top:12px}',
    '.ok{background:#eef3e6;border-radius:12px;padding:14px;margin:10px 0}',
    '.muted{font-size:12px;color:#8a7e72;margin-top:14px;text-align:center}',
    '.muted a{color:inherit}'
  ].join('')

  function el(tag, attrs, kids) {
    var n = document.createElement(tag)
    for (var k in attrs || {}) {
      if (k === 'text') n.textContent = attrs[k]
      else if (k === 'class') n.className = attrs[k]
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k])
      else n.setAttribute(k, attrs[k])
    }
    ;(kids || []).forEach(function (c) { if (c) n.appendChild(c) })
    return n
  }

  function call(key, method, path, body, extra) {
    var headers = { 'x-api-key': key }
    if (body) headers['content-type'] = 'application/json'
    for (var h in extra || {}) headers[h] = extra[h]
    return fetch(API + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {} }).then(function (j) {
          if (!r.ok) {
            var e = new Error((j.error && j.error.message) || 'Something went wrong. Please try again.')
            e.code = j.error && j.error.code
            throw e
          }
          return j
        })
      })
  }

  function iso(d) {
    var m = d.getMonth() + 1, day = d.getDate()
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day
  }

  function mount(host) {
    var key = host.getAttribute('data-key') || ''
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host
    root.appendChild(el('style', { text: CSS }))
    var card = el('div', { class: 'card' })
    root.appendChild(card)
    var state = { shop: null, date: '', slots: [], time: '', booking: null }

    function show(kids) { card.textContent = ''; kids.forEach(function (k) { if (k) card.appendChild(k) }) }
    function footer() {
      return el('p', { class: 'muted' }, [document.createTextNode('Table booking by '), el('a', { href: 'https://www.the-loyalty-loop.com', target: '_blank', rel: 'noopener', text: 'The Loyalty Loop' })])
    }
    function errorBox(msg) { return el('div', { class: 'err', role: 'alert', text: msg }) }

    function start() {
      show([el('p', { text: 'Loading…' })])
      call(key, 'GET', '/v1/shop').then(function (shop) {
        state.shop = shop
        if (!shop.bookings_open) {
          show([el('h2', { text: shop.name }), el('p', { text: 'Online table requests are not open right now. Please contact us directly.' }), footer()])
          return
        }
        form()
      }).catch(function (e) {
        show([el('p', { text: e.code === 'invalid_key' || e.code === 'origin_not_allowed' ? 'Table booking is not set up on this website yet.' : 'Table booking is unavailable right now. Please try again shortly.' }), footer()])
      })
    }

    function form(message) {
      var shop = state.shop
      var today = new Date()
      var max = new Date(); max.setDate(max.getDate() + shop.booking_window_days)
      var date = el('input', { type: 'date', id: 'd', min: iso(today), max: iso(max), value: state.date || '' })
      var party = el('select', { id: 'p' })
      for (var i = 1; i <= shop.max_party_size; i++) party.appendChild(el('option', { value: String(i), text: i === 1 ? '1 person' : i + ' people' }))
      party.value = state.party || '2'
      var slotsBox = el('div', { class: 'slots', role: 'group', 'aria-label': 'Available times' })
      var name = el('input', { id: 'n', autocomplete: 'name', maxlength: '80', required: '' })
      var email = el('input', { id: 'e', type: 'email', autocomplete: 'email', maxlength: '254', required: '' })
      var phone = el('input', { id: 'ph', type: 'tel', autocomplete: 'tel', maxlength: '30' })
      var note = el('textarea', { id: 'no', maxlength: '300', rows: '2', placeholder: 'Allergies, high chair, celebration…' })
      var errSlot = el('div')
      var go = el('button', { class: 'go', type: 'submit', text: 'Request this table' })

      function drawSlots() {
        slotsBox.textContent = ''
        if (!state.date) { slotsBox.appendChild(el('p', { text: 'Pick a day to see times.' })); return }
        if (state.loading) { slotsBox.appendChild(el('p', { text: 'Finding times…' })); return }
        if (!state.slots.length) { slotsBox.appendChild(el('p', { text: 'No tables on that day. Try another day.' })); return }
        var n = Number(party.value)
        state.slots.forEach(function (s) {
          var b = el('button', { type: 'button', class: 'slot', 'aria-pressed': String(state.time === s.time), text: s.time })
          if (s.seats_left < n) { b.disabled = true; b.setAttribute('aria-label', s.time + ', full') }
          b.addEventListener('click', function () { state.time = s.time; drawSlots() })
          slotsBox.appendChild(b)
        })
      }
      function loadSlots() {
        state.time = ''; state.slots = []
        if (!state.date) { drawSlots(); return }
        state.loading = true; drawSlots()
        var asked = state.date
        call(key, 'GET', '/v1/slots?date=' + encodeURIComponent(asked)).then(function (r) {
          if (asked !== state.date) return
          state.slots = r.slots; state.loading = false; drawSlots()
        }).catch(function (e) {
          if (asked !== state.date) return
          state.loading = false; drawSlots(); errSlot.textContent = ''; errSlot.appendChild(errorBox(e.message))
        })
      }
      date.addEventListener('change', function () { state.date = date.value; errSlot.textContent = ''; loadSlots() })
      party.addEventListener('change', function () { state.party = party.value; drawSlots() })

      var f = el('form', { novalidate: '', onsubmit: function (ev) {
        ev.preventDefault(); errSlot.textContent = ''
        if (!state.date || !state.time) { errSlot.appendChild(errorBox('Please pick a day and a time.')); return }
        if (!name.value.trim()) { errSlot.appendChild(errorBox('Please enter your name.')); name.focus(); return }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value.trim())) { errSlot.appendChild(errorBox('Please enter a valid email address.')); email.focus(); return }
        go.disabled = true; go.textContent = 'Sending…'
        call(key, 'POST', '/v1/bookings', {
          date: state.date, time: state.time, party_size: Number(party.value),
          name: name.value.trim(), email: email.value.trim(),
          phone: phone.value.trim() || null, note: note.value.trim() || null
        }).then(function (b) {
          state.booking = b; state.guest = email.value.trim(); state.partyN = Number(party.value); done()
        }).catch(function (e) {
          go.disabled = false; go.textContent = 'Request this table'
          errSlot.textContent = ''; errSlot.appendChild(errorBox(e.message))
          if (e.code === 'slot_full') loadSlots()
        })
      } }, [
        el('label', { for: 'd', text: 'Day' }), date,
        el('label', { for: 'p', text: 'Party size' }), party,
        el('label', { text: 'Time' }), slotsBox,
        el('label', { for: 'n', text: 'Your name' }), name,
        el('label', { for: 'e', text: 'Email (we send the answer here)' }), email,
        el('label', { for: 'ph', text: 'Phone (optional)' }), phone,
        el('label', { for: 'no', text: 'Anything we should know? (optional)' }), note,
        errSlot, go
      ])
      show([el('h2', { text: 'Book a table at ' + shop.name }), el('p', { text: 'Send a request and we will email you to confirm.' }), message ? errorBox(message) : null, f, footer()])
      drawSlots()
    }

    function done() {
      var b = state.booking
      var when = new Date(b.starts_at).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Europe/London' })
      var cancelMsg = el('div')
      var cancel = el('button', { class: 'link', type: 'button', text: 'Cancel this request', onclick: function () {
        cancel.disabled = true
        call(key, 'DELETE', '/v1/bookings/' + b.id, null, { 'x-booking-token': b.token }).then(function () {
          show([el('h2', { text: 'Request cancelled' }), el('p', { text: 'No problem. You can book another time whenever you like.' }), el('button', { class: 'link', type: 'button', text: 'Book another table', onclick: function () { state.date = ''; state.time = ''; state.slots = []; form() } }), footer()])
        }).catch(function (e) { cancel.disabled = false; cancelMsg.textContent = ''; cancelMsg.appendChild(errorBox(e.message)) })
      } })
      show([
        el('h2', { text: 'Request sent' }),
        el('div', { class: 'ok' }, [el('p', { text: 'Table for ' + (state.partyN === 1 ? '1 person' : state.partyN + ' people') + ' on ' + when + '.' })]),
        el('p', { text: 'It is not confirmed yet. We will email ' + state.guest + ' as soon as the restaurant answers.' }),
        cancelMsg, cancel, footer()
      ])
    }

    start()
  }

  function init() {
    var hosts = document.querySelectorAll('#loyalty-loop-booking, [data-loyalty-loop-booking]')
    for (var i = 0; i < hosts.length; i++) { if (!hosts[i].__llMounted) { hosts[i].__llMounted = true; mount(hosts[i]) } }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init()
})()
