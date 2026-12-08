/* Sign-in box that opens over whatever page is showing (landing, privacy, terms). Members go on to My maps; anyone who has not paid is taken to the payment step. */
(function () {
  var css = '#siModal{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(43,61,78,.45)}#siModal[hidden]{display:none}' +
    '#siModal .si-card{position:relative;width:100%;max-width:420px;max-height:92vh;overflow:auto;background:#fff;border-radius:20px;padding:30px 28px 24px;box-shadow:0 20px 60px rgba(0,0,0,.25);font-family:"DM Sans",system-ui,sans-serif;color:#2b3d4e}' +
    '#siModal h2{margin:0 0 6px;font-size:26px;line-height:1.2}#siModal p{margin:0 0 16px;color:#506477;font-size:16px;line-height:1.5}' +
    '#siModal label.f{display:block;margin:0 0 14px;font-size:14px;font-weight:600}#siModal label.f input{display:block;width:100%;margin-top:6px;padding:12px 14px;font:400 17px/1.3 inherit;font-family:inherit;border:1px solid #abc8c1;border-radius:12px;color:#2b3d4e;background:#fff;box-sizing:border-box}' +
    '#siModal label.f input:focus{outline:2px solid #547e79;outline-offset:1px}#siModal .show{display:flex;gap:8px;align-items:center;font-size:14px;margin:0 0 14px}' +
    '#siModal .err{color:#a12a2a;font-size:14px;margin:0 0 12px}#siModal .go{width:100%;padding:14px;border:0;border-radius:99px;background:#416763;color:#fff;font:600 17px/1 inherit;font-family:inherit;cursor:pointer}#siModal .go[disabled]{opacity:.6}' +
    '#siModal .new{display:block;margin:16px auto 0;text-align:center;color:#416763;font-size:15px;text-decoration:underline}' +
    '#siModal .x{position:absolute;top:10px;right:12px;width:40px;height:40px;border:0;background:none;font-size:28px;line-height:1;color:#506477;cursor:pointer;border-radius:50%}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var m = document.createElement('div'); m.id = 'siModal'; m.hidden = true; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'siT');
  m.innerHTML = '<div class="si-card"><button type="button" class="x" id="siX" aria-label="Close">&times;</button><h2 id="siT">Sign in</h2><p>Welcome back. Sign in to open your saved maps.</p>' +
    '<form id="siForm" novalidate><label class="f">Email<input type="email" id="siEmail" autocomplete="email" inputmode="email" placeholder="you@example.com"></label>' +
    '<label class="f">Password<input type="password" id="siPass" autocomplete="current-password" placeholder="Your password"></label>' +
    '<label class="show"><input type="checkbox" id="siShow"> Show password</label><p class="err" id="siErr" role="alert" hidden></p>' +
    '<button type="submit" class="go" id="siGo">Sign in</button></form><a class="new" href="/app/">New here? Start your body map</a></div>';
  document.body.appendChild(m);
  var $ = function (id) { return document.getElementById(id); }, opener = null;
  function open(e) { opener = document.activeElement; m.hidden = false; setTimeout(function () { $('siEmail').focus(); }, 30); }
  function close() { m.hidden = true; if (opener && opener.focus) try { opener.focus(); } catch (e) { } }
  function err(t) { var e = $('siErr'); e.textContent = t; e.hidden = !t; }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('a'); if (!t) return;
    if (t.classList.contains('nav-signin')) { e.preventDefault(); if (t.getAttribute('data-out')) signOut(); else open(); return; }
    if ((t.getAttribute('href') || '') === '/app/') { try { sessionStorage.setItem('elva.start', '1'); } catch (x) { } }   /* Start your body map always begins at the three questions */
  });
  /* when signed in, the top-right button says Sign out */
  function nav() { return document.querySelector('a.nav-signin'); }
  function showOut(on) { var a = nav(); if (!a) return; var ex = document.querySelector('a.nav-myapp'); if (on) { a.textContent = 'Sign out'; a.setAttribute('data-out', '1'); if (!ex) { var l = document.createElement('a'); l.className = 'nav-anchor nav-myapp'; l.href = '/app/?my=1'; l.textContent = 'My body map'; a.parentNode.insertBefore(l, a); } } else { a.textContent = 'Sign in'; a.removeAttribute('data-out'); if (ex) ex.parentNode.removeChild(ex); } }
  function signOut() { fetch('/api/logout', { method: 'POST', credentials: 'same-origin', headers: { 'X-Elva': '1' } }).catch(function () { }).then(function () { try { localStorage.removeItem('elva.in'); localStorage.removeItem('elva.paying'); localStorage.removeItem('elva.paySid'); } catch (x) { } showOut(false); }); }
  var flagged = false; try { flagged = !!localStorage.getItem('elva.in'); } catch (x) { }
  if (flagged) showOut(true);
  fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) { var on = !!(j && j.user); try { if (on) localStorage.setItem('elva.in', '1'); else localStorage.removeItem('elva.in'); } catch (x) { } showOut(on); }).catch(function () { });
  $('siX').addEventListener('click', close);
  m.addEventListener('click', function (e) { if (e.target === m) close(); });
  document.addEventListener('keydown', function (e) {
    if (m.hidden) return; if (e.key === 'Escape') { close(); return; }
    if (e.key === 'Tab') { var f = m.querySelectorAll('button,input,a[href]'), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
  });
  $('siShow').addEventListener('change', function () { $('siPass').type = this.checked ? 'text' : 'password'; });
  $('siForm').addEventListener('submit', function (e) {
    e.preventDefault(); var em = $('siEmail').value.trim(), pw = $('siPass').value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) { err('Please enter a valid email address.'); $('siEmail').focus(); return; }
    if (!pw) { err('Please enter your password.'); $('siPass').focus(); return; }
    err(''); var b = $('siGo'); b.disabled = true; b.textContent = 'Signing in...';
    fetch('/api/auth/password', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Elva': '1' }, body: JSON.stringify({ mode: 'signin', email: em, password: pw }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not sign in. Please try again.'); return j; }); })
      .then(function () { try { localStorage.setItem('elva.in', '1'); sessionStorage.setItem('elva.signinIntent', '1'); } catch (x) { } location.href = '/app/'; })
      .catch(function (x) { b.disabled = false; b.textContent = 'Sign in'; err((x && x.message) || 'We could not reach the server. Please try again.'); });
  });
})();
