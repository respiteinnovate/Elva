/* Connects the Body Map to the real server. Loaded BEFORE the app, so the app uses this instead of its built-in demo. */
(function () {
  function api(path, opts) {
    opts = opts || {};
    var ctl = window.AbortController ? new AbortController() : null, timer = ctl ? setTimeout(function () { ctl.abort(); }, 25000) : 0;
    return fetch('/api' + path, { method: opts.method || 'GET', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Elva': '1' }, body: opts.body, signal: ctl ? ctl.signal : undefined })
      .catch(function (e) { throw new Error('We could not reach the server. Please check your connection and try again.'); })
      .then(function (r) { clearTimeout(timer); return r; })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ('Something went wrong on our side (error ' + r.status + '). Please try again in a minute.')); e.status = r.status; throw e; } return j; }); });
  }
  var never = function () { return new Promise(function () { }); };
  var qs = new URLSearchParams(location.search), sid = qs.get('session_id');
  /* back from Stripe: confirm the payment before the app asks "is this person a member?" */
  var claim = null;
  var returnTo = qs.get('return_to') || ls('elva.returnTo') || '';
  window.ELVA_RETURN_TO = returnTo;
  /* back from Stripe: confirm the payment before the app asks "is this person a member?" */
  function verify(n) { return api('/checkout/verify?session_id=' + encodeURIComponent(sid)).catch(function () { return {}; }).then(function (j) { if ((j && (j.claim || j.member)) || n <= 0) return j; return new Promise(function (r) { setTimeout(r, 2000); }).then(function () { return verify(n - 1); }); }); }
  var ready = sid ? verify(6).then(function (j) { window.ELVA_PAYMENT_VERIFIED = !!(j && j.member); if (j && j.claim && j.email) { claim = { email: j.email, sid: sid }; ls('elva.claim', claim); } try { history.replaceState(null, '', location.pathname); } catch (e) { } })
    : Promise.resolve().then(function () { if (qs.get('canceled')) { try { history.replaceState(null, '', location.pathname); } catch (e) { } } });
  function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } return null; }
  ready = ready.then(function () { if (!claim) claim = ls('elva.claim'); window.ELVA_CLAIM = claim || null; });
  window.ElvaBackend = {
    auth: {
      current: function () { return ready.then(function () { return api('/me'); }).then(function (j) { return j.user; }); },
      signInEmail: function (email) { return api('/auth/email/start', { method: 'POST', body: JSON.stringify({ email: email }) }).then(function () { return { pending: true }; }); },
      signInPassword: function (mode, email, password) {
        var b = { mode: mode, email: email, password: password }; if (mode === 'signup' && claim && String(email).trim().toLowerCase() === claim.email) b.claim = claim.sid;
        return api('/auth/password', { method: 'POST', body: JSON.stringify(b) }).then(function (j) { if (b.claim) { claim = null; window.ELVA_CLAIM = null; ls('elva.claim', null); } return j.user; });
      },
      signInGoogle: function () { location.href = '/api/auth/google/start'; return never(); },
      signOut: function () { return api('/logout', { method: 'POST' }); }
    },
    billing: {
      isMember: function () { return api('/me').then(function (j) { return !!j.member; }); },
      checkout: function () {
        var target = new URLSearchParams(location.search).get('return_to') || window.ELVA_RETURN_TO || 'map';
        if (target !== 'landing') target = 'map';
        ls('elva.returnTo', target);
        return api('/checkout', { method: 'POST', body: JSON.stringify({ return_to: target }) }).then(function (j) { location.href = j.url; return never(); });
      }
    },
    maps: {
      list: function () { return api('/maps').then(function (j) { return j.maps; }); },
      save: function (u, m) { return api('/maps', { method: 'POST', body: JSON.stringify({ map: m }) }).then(function (j) { return j.map; }); },
      rename: function (u, id, name) { return api('/maps', { method: 'PATCH', body: JSON.stringify({ id: id, name: name }) }).then(function (j) { return j.map; }); },
      remove: function (u, id) { return api('/maps?id=' + encodeURIComponent(id), { method: 'DELETE' }); }
    },
    draft: { save: function (s) { ls('elva.draft', s); }, take: function () { return ls('elva.draft'); }, clear: function () { ls('elva.draft', null); } }
  };
  window.ELVA_CONFIG = Object.assign({ demo: false, google: false }, window.ELVA_CONFIG || {});   /* set google: true here once Google sign-in is set up in Netlify */
})();
