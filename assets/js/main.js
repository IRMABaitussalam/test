/* =========================================================
   KONFIGURASI GLOBAL
   ========================================================= */
var BYPASS_CAPTCHA = false;
var API_VERIFY_URL = 'https://irmabaitussalam.vercel.app/api/verify';
var API_BASE = 'https://api.myquran.com/v3';
var TZ = 'Asia/Jakarta';

/* =========================================================
   API TRACKER (untuk loading screen)
   ========================================================= */
window.__apiPending = window.__apiPending || 0;
function apiStart() { window.__apiPending++; }
function apiEnd() { window.__apiPending = Math.max(0, window.__apiPending - 1); }

/* =========================================================
   UTILITIES
   ========================================================= */
function pad2(n) { return String(n).padStart(2, '0'); }

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function jakartaParts(date) {
  var d = date || new Date();
  var parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false
  }).formatToParts(d);
  var read = function (t) { return parts.find(function (p) { return p.type === t; }).value; };
  return {
    year: read('year'), month: read('month'), day: read('day'),
    hour: read('hour'), minute: read('minute'), second: read('second')
  };
}

function jakartaNow() {
  var p = jakartaParts();
  return new Date(
    parseInt(p.year, 10), parseInt(p.month, 10) - 1, parseInt(p.day, 10),
    parseInt(p.hour, 10), parseInt(p.minute, 10), parseInt(p.second, 10)
  );
}

function jakartaISODate() {
  var p = jakartaParts();
  return p.year + '-' + p.month + '-' + p.day;
}

function wibMinuteKey() {
  var p = jakartaParts();
  return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
}

function wibDayKey() {
  var p = jakartaParts();
  return p.year + '-' + p.month + '-' + p.day;
}

/* =========================================================
   API CACHE (localStorage, berbasis WIB)
   ========================================================= */
var CACHE_PREFIX = 'myquran-cache-v2:';

function cacheGet(key) {
  try { return JSON.parse(localStorage.getItem(CACHE_PREFIX + key) || 'null'); }
  catch (_) { return null; }
}

function cacheSet(key, data) {
  try { localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data)); }
  catch (_) {}
}

async function fetchWithMinuteCache(url) {
  var key = 'min:' + encodeURIComponent(url) + ':' + wibMinuteKey();
  var saved = cacheGet(key);
  if (saved) return saved;
  var res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  var json = await res.json();
  if (json.status === false) throw new Error(json.message || 'API error');
  var data = json.data !== undefined ? json.data : json;
  cacheSet(key, data);
  return data;
}

async function fetchWithDayCache(url) {
  var key = 'day:' + encodeURIComponent(url) + ':' + wibDayKey();
  var saved = cacheGet(key);
  if (saved) return saved;
  var res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  var json = await res.json();
  if (json.status === false) throw new Error(json.message || 'API error');
  var data = json.data !== undefined ? json.data : json;
  cacheSet(key, data);
  return data;
}

/* =========================================================
   1. LOADER — Tunggu API, Gambar, Captcha
   ========================================================= */
(function initLoader() {
  var loader = document.getElementById('page-loader');
  if (!loader) return;
  if (document.documentElement.classList.contains('loader-skip')) return;

  var hidden = false;
  var startTime = Date.now();
  var MIN_SHOW_TIME = 600;
  var MAX_WAIT_TIME = 15000;

  function hide() {
    if (hidden) return;
    hidden = true;
    var remaining = Math.max(0, MIN_SHOW_TIME - (Date.now() - startTime));
    setTimeout(function () {
      loader.classList.add('is-hidden');
      try { sessionStorage.setItem('irma-loader-shown', '1'); } catch (e) {}
      setTimeout(function () { loader.style.display = 'none'; }, 800);
    }, remaining);
  }

  function waitForImages() {
    return new Promise(function (resolve) {
      document.querySelectorAll('img[loading="lazy"]').forEach(function (img) {
        img.loading = 'eager';
      });
      var pending = Array.from(document.querySelectorAll('img')).filter(function (img) {
        return !img.complete;
      });
      if (pending.length === 0) return resolve();
      var remaining = pending.length;
      pending.forEach(function (img) {
        var done = function () { if (--remaining === 0) resolve(); };
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
      setTimeout(resolve, 6000);
    });
  }

  function waitForCaptcha() {
    return new Promise(function (resolve) {
      var widgets = Array.from(document.querySelectorAll('.h-captcha')).filter(function (w) {
        return w.getClientRects().length > 0;
      });
      if (widgets.length === 0) return resolve();
      var checkAll = function () {
        return widgets.every(function (w) { return w.querySelector('iframe') !== null; });
      };
      if (checkAll()) return resolve();
      var observer = new MutationObserver(function () {
        if (checkAll()) { observer.disconnect(); resolve(); }
      });
      widgets.forEach(function (w) { observer.observe(w, { childList: true, subtree: true }); });
      setTimeout(resolve, 3500);
    });
  }

  function waitForAPI() {
    return new Promise(function (resolve) {
      function check() {
        if ((window.__apiPending || 0) === 0) resolve();
        else setTimeout(check, 150);
      }
      check();
    });
  }

  function start() {
    Promise.all([waitForImages(), waitForCaptcha(), waitForAPI()])
      .then(hide).catch(hide);
  }

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);

  setTimeout(hide, MAX_WAIT_TIME);
})();

/* =========================================================
   2. TEMA GELAP / TERANG
   ========================================================= */
(function initTheme() {
  var btn = document.getElementById('theme-toggle');
  if (!btn) return;
  btn.addEventListener('click', function () {
    var current = document.documentElement.getAttribute('data-theme');
    var next = current === 'dark' ? 'light' : 'dark';
    
    // Ganti tema website
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}

    // Sinkronisasi tema komentar
    if (typeof window.updateGiscusTheme === 'function') {
      window.updateGiscusTheme(next);
    }
  });
})();

/* =========================================================
   3. HAMBURGER MENU
   ========================================================= */
(function initHamburger() {
  var btn = document.getElementById('hamburger');
  var nav = document.getElementById('main-nav');
  var overlay = document.getElementById('nav-overlay');
  if (!btn || !nav) return;

  function setOpen(open) {
    btn.classList.toggle('is-active', open);
    nav.classList.toggle('is-active', open);
    if (overlay) overlay.classList.toggle('is-active', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Tutup menu' : 'Buka menu');
    document.body.classList.toggle('no-scroll', open);
  }

  btn.addEventListener('click', function () {
    setOpen(!nav.classList.contains('is-active'));
  });
  if (overlay) overlay.addEventListener('click', function () { setOpen(false); });
  nav.querySelectorAll('a').forEach(function (a) {
    a.addEventListener('click', function () { setOpen(false); });
  });
  window.addEventListener('resize', function () {
    if (window.innerWidth > 768) setOpen(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') setOpen(false);
  });
})();

/* =========================================================
   4. SCROLL REVEAL
   ========================================================= */
(function initScrollReveal() {
  var els = document.querySelectorAll('.reveal');
  if (!els.length) return;
  if (!('IntersectionObserver' in window)) {
    els.forEach(function (el) { el.classList.add('is-visible'); });
    return;
  }
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        void entry.target.offsetHeight;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.01, rootMargin: '0px 0px 50px 0px' });
  els.forEach(function (el) { observer.observe(el); });
})();

/* =========================================================
   5. LIGHTBOX GALERI
   ========================================================= */
(function initLightbox() {
  var grid = document.querySelector('.gallery-grid');
  var box = document.getElementById('lightbox');
  if (!grid || !box) return;
  var items = Array.prototype.slice.call(grid.querySelectorAll('.gallery-item'));
  if (!items.length) return;

  var imgEl = box.querySelector('.lightbox-img');
  var capEl = box.querySelector('.lightbox-caption');
  var dateEl = box.querySelector('.lightbox-date');
  var counterEl = box.querySelector('.lightbox-counter');
  var btnClose = box.querySelector('.lightbox-close');
  var btnPrev = box.querySelector('.lightbox-prev');
  var btnNext = box.querySelector('.lightbox-next');
  var current = 0;

  function formatDate(dateStr) {
    if (!dateStr) return '';
    var d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    var bulan = ['Januari','Februari','Maret','April','Mei','Juni',
                 'Juli','Agustus','September','Oktober','November','Desember'];
    return d.getDate() + ' ' + bulan[d.getMonth()] + ' ' + d.getFullYear();
  }

  function show(index) {
    current = (index + items.length) % items.length;
    var item = items[current];
    var img = item.querySelector('img');
    imgEl.src = item.dataset.src || img.src;
    imgEl.alt = img.alt || '';
    capEl.textContent = item.dataset.caption || img.alt || '';
    var formatted = formatDate(item.dataset.date || '');
    dateEl.textContent = formatted;
    dateEl.style.display = formatted ? '' : 'none';
    counterEl.textContent = (current + 1) + ' / ' + items.length;
    box.classList.add('is-open');
    document.body.classList.add('no-scroll');
  }
  function hide() {
    box.classList.remove('is-open');
    document.body.classList.remove('no-scroll');
  }

  items.forEach(function (item, i) {
    item.addEventListener('click', function () { show(i); });
  });
  btnClose.addEventListener('click', hide);
  btnPrev.addEventListener('click', function () { show(current - 1); });
  btnNext.addEventListener('click', function () { show(current + 1); });
  box.addEventListener('click', function (e) { if (e.target === box) hide(); });
  document.addEventListener('keydown', function (e) {
    if (!box.classList.contains('is-open')) return;
    if (e.key === 'Escape') hide();
    if (e.key === 'ArrowLeft') show(current - 1);
    if (e.key === 'ArrowRight') show(current + 1);
  });
})();

/* =========================================================
   6. TAB SWITCHER (EMAIL / WHATSAPP)
   ========================================================= */
(function initTabs() {
  var tabs = document.querySelectorAll('.tab-btn');
  var panes = document.querySelectorAll('.tab-pane');
  if (!tabs.length || !panes.length) return;
  tabs.forEach(function (btn) {
    btn.addEventListener('click', function () {
      tabs.forEach(function (t) { t.classList.remove('active'); });
      panes.forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      var target = document.getElementById(btn.getAttribute('data-target'));
      if (target) target.classList.add('active');
    });
  });
})();

/* =========================================================
   7. TAB PENGURUS (halaman Tentang)
   ========================================================= */
(function initPengurusTabs() {
  var tabs = document.querySelectorAll('#pengurus-tabs .tab-btn');
  var panes = document.querySelectorAll('.page-about .tab-pane');
  if (!tabs.length || !panes.length) return;
  tabs.forEach(function (btn) {
    btn.addEventListener('click', function () {
      tabs.forEach(function (t) { t.classList.remove('active'); });
      panes.forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      var target = document.getElementById(btn.getAttribute('data-target'));
      if (target) target.classList.add('active');
    });
  });
})();

/* =========================================================
   8. SUCCESS OVERLAY
   ========================================================= */
var overlayTimeout;

function showSuccessOverlay(title, message) {
  var overlay = document.getElementById('success-overlay');
  if (!overlay) return;
  var titleEl = overlay.querySelector('h2');
  var msgEl = document.getElementById('success-message');
  if (titleEl) titleEl.textContent = title || 'Pesan Terkirim!';
  if (msgEl) msgEl.textContent = message || 'Terima kasih telah menghubungi kami.';
  overlay.classList.add('is-active');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
  clearTimeout(overlayTimeout);
  overlayTimeout = setTimeout(hideSuccessOverlay, 5000);
}

function hideSuccessOverlay() {
  var overlay = document.getElementById('success-overlay');
  if (!overlay) return;
  overlay.classList.remove('is-active');
  overlay.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
  clearTimeout(overlayTimeout);
}

document.addEventListener('click', function (e) {
  if (e.target.closest('#close-success')) hideSuccessOverlay();
  if (e.target.id === 'success-overlay') hideSuccessOverlay();
});

/* =========================================================
   9. VERIFIKASI HCAPTCHA (SERVER-SIDE)
   ========================================================= */
async function verifyTokenOnServer(token) {
  try {
    var response = await fetch(API_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token })
    });
    if (!response.ok) {
      return { success: false, message: 'Server verifikasi sedang bermasalah. Coba lagi nanti.' };
    }
    var result = await response.json();
    if (result.success === true) return { success: true };
    var errors = result.errors || [];
    if (errors.indexOf('invalid-input-response') !== -1 ||
        errors.indexOf('expired-input-response') !== -1 ||
        errors.indexOf('timeout-or-duplicate') !== -1) {
      return { success: false, message: 'Captcha sudah kadaluarsa. Silakan selesaikan ulang.' };
    }
    if (errors.indexOf('invalid-input-secret') !== -1 ||
        errors.indexOf('missing-input-secret') !== -1) {
      return { success: false, message: 'Konfigurasi server salah. Hubungi admin.' };
    }
    return { success: false, message: 'Verifikasi captcha gagal. Silakan coba lagi.' };
  } catch (error) {
    return { success: false, message: 'Koneksi terganggu. Periksa jaringan internet Anda.' };
  }
}

/* =========================================================
   10. VALIDATORS
   ========================================================= */
function validateName(value, label) {
  var v = (value || '').trim();
  if (!v) return { valid: false, message: label + ' wajib diisi.' };
  if (v.length < 3) return { valid: false, message: label + ' minimal 3 karakter.' };
  return { valid: true, message: '' };
}

function validateText(value, label, minLength) {
  var v = (value || '').trim();
  if (!v) return { valid: false, message: label + ' wajib diisi.' };
  if (minLength && v.length < minLength) {
    return { valid: false, message: label + ' minimal ' + minLength + ' karakter.' };
  }
  return { valid: true, message: '' };
}

function validateWhatsAppNumber(value) {
  var v = (value || '').trim();
  if (!v) return { valid: false, message: 'Nomor WhatsApp wajib diisi.' };
  var digits = v.replace(/[^0-9]/g, '');
  if (digits.length < 10) return { valid: false, message: 'Nomor WhatsApp terlalu pendek (minimal 10 digit).' };
  if (digits.length > 15) return { valid: false, message: 'Nomor WhatsApp terlalu panjang (maksimal 15 digit).' };
  if (digits.charAt(0) !== '6' && digits.charAt(0) !== '0') {
    return { valid: false, message: 'Nomor WhatsApp harus diawali +62 atau 0.' };
  }
  return { valid: true, message: '' };
}

function validateEmailDetailed(email) {
  if (!email || email.trim() === '') return { valid: false, message: 'Email wajib diisi.' };
  email = email.trim();
  if (/\s/.test(email)) return { valid: false, message: 'Email tidak boleh mengandung spasi.' };
  if (email.length > 254) return { valid: false, message: 'Email terlalu panjang (maksimal 254 karakter).' };
  var atCount = (email.match(/@/g) || []).length;
  if (atCount === 0) return { valid: false, message: 'Email harus mengandung simbol @. Contoh: nama@contoh.com' };
  if (atCount > 1) return { valid: false, message: 'Email hanya boleh mengandung satu simbol @.' };
  var parts = email.split('@');
  var local = parts[0], domain = parts[1];
  if (!local) return { valid: false, message: 'Bagian nama pengguna (sebelum @) tidak boleh kosong.' };
  if (!domain) return { valid: false, message: 'Bagian domain (setelah @) tidak boleh kosong. Contoh: nama@gmail.com' };
  if (local.length > 64) return { valid: false, message: 'Bagian nama pengguna (sebelum @) terlalu panjang (maksimal 64 karakter).' };
  if (!/^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)) {
    return { valid: false, message: 'Nama pengguna hanya boleh berisi huruf, angka, titik, dan simbol umum.' };
  }
  if (local.charAt(0) === '.' || local.charAt(local.length - 1) === '.') {
    return { valid: false, message: 'Nama pengguna tidak boleh diawali atau diakhiri dengan titik.' };
  }
  if (local.indexOf('..') !== -1) {
    return { valid: false, message: 'Nama pengguna tidak boleh mengandung dua titik berurutan (..).' };
  }
  if (domain.indexOf('.') === -1) return { valid: false, message: 'Domain harus mengandung titik. Contoh: nama@gmail.com' };
  if (domain.charAt(0) === '.' || domain.charAt(domain.length - 1) === '.') {
    return { valid: false, message: 'Domain tidak boleh diawali atau diakhiri dengan titik.' };
  }
  if (domain.indexOf('..') !== -1) {
    return { valid: false, message: 'Domain tidak boleh mengandung dua titik berurutan (..).' };
  }
  if (domain.charAt(0) === '-' || domain.charAt(domain.length - 1) === '-') {
    return { valid: false, message: 'Domain tidak boleh diawali atau diakhiri dengan tanda minus.' };
  }
  var tld = domain.split('.').pop();
  if (tld.length < 2) return { valid: false, message: 'Ekstensi domain terlalu pendek (minimal 2 huruf). Contoh: .com, .id' };
  if (!/^[a-zA-Z]+$/.test(tld)) {
    return { valid: false, message: 'Ekstensi domain hanya boleh berisi huruf (contoh: .com, .id, .net).' };
  }
  var typoMap = {
    'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.con': 'gmail.com',
    'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmil.com': 'gmail.com',
    'gmail.comm': 'gmail.com', 'yahoo.co': 'yahoo.com', 'yahoo.con': 'yahoo.com',
    'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com',
    'hotmai.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.co': 'hotmail.com',
    'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.co': 'outlook.com'
  };
  if (typoMap[domain.toLowerCase()]) {
    return { valid: false, message: 'Sepertinya ada salah ketik. Maksud Anda @' + typoMap[domain.toLowerCase()] + '?' };
  }
  return { valid: true, message: '' };
}

/* =========================================================
   11. STATE CAPTCHA PER FORM
   ========================================================= */
var captchaState = {
  email:       { verified: false, verifying: false, errorMessage: '' },
  wa:          { verified: false, verifying: false, errorMessage: '' },
  kuesioner:   { verified: false, verifying: false, errorMessage: '' },
  pendaftaran: { verified: false, verifying: false, errorMessage: '' }
};

window.onCaptchaEmailSuccess       = function (t) { handleCaptchaSuccess('email', t); };
window.onCaptchaWaSuccess          = function (t) { handleCaptchaSuccess('wa', t); };
window.onCaptchaKuesionerSuccess   = function (t) { handleCaptchaSuccess('kuesioner', t); };
window.onCaptchaPendaftaranSuccess = function (t) { handleCaptchaSuccess('pendaftaran', t); };

window.onCaptchaEmailExpired       = function () { handleCaptchaExpired('email'); };
window.onCaptchaWaExpired          = function () { handleCaptchaExpired('wa'); };
window.onCaptchaKuesionerExpired   = function () { handleCaptchaExpired('kuesioner'); };
window.onCaptchaPendaftaranExpired = function () { handleCaptchaExpired('pendaftaran'); };

async function handleCaptchaSuccess(prefix, token) {
  var state = captchaState[prefix];
  if (!state || state.verifying) return;
  state.verifying = true;
  state.verified = false;
  state.errorMessage = '';

  var captchaError;
  if (prefix === 'kuesioner') {
    captchaError = document.getElementById('captcha-error');
  } else {
    captchaError = document.getElementById('captcha-error-' + prefix);
  }

  if (captchaError) captchaError.textContent = 'Memverifikasi captcha...';
  var result = await verifyTokenOnServer(token);
  state.verifying = false;

  if (result.success) {
    state.verified = true;
    if (captchaError) captchaError.textContent = '';
  } else {
    state.verified = false;
    state.errorMessage = result.message;
    if (captchaError) captchaError.textContent = result.message;
    if (window.hcaptcha) { try { window.hcaptcha.reset(); } catch (e) {} }
  }
}

function handleCaptchaExpired(prefix) {
  var state = captchaState[prefix];
  if (!state) return;
  state.verified = false;
  state.verifying = false;
  state.errorMessage = '';
}

/* =========================================================
   12. INPUT MASK WHATSAPP
   ========================================================= */
(function initWhatsAppMask() {
  if (typeof jQuery === 'undefined' || typeof jQuery.fn.mask === 'undefined') return;
  var $waInput = jQuery('#no-whatsapp');
  if ($waInput.length) {
    $waInput.mask('+62 899-9999-99999', { placeholder: '+62 8xx-xxxx-xxxx' });
  }
})();

/* =========================================================
   13. FORM KONTAK (EMAIL & WHATSAPP)
   ========================================================= */
(function initContactForms() {
  var GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwHaBvO4_cHTtK3nKAI-gJVtyZarurYtkdOjl3haabn08WpkX8QJNdd7YJ1YCmp6JTZ0w/exec";
  var WA_TARGET_PHONE = "6285860536014";

  function setupForm(formId, prefix) {
    var form = document.getElementById(formId);
    if (!form) return;

    var nameInput = form.querySelector('input[name="name"]');
    var emailOrWaInput = form.querySelector('input[name="email"], input[name="no-whatsapp"]');
    var subjectInput = form.querySelector('input[name="subject"]');
    var messageInput = form.querySelector('textarea[name="message"]');
    var agreeCheckbox = form.querySelector('input[name="agree"]');
    var statusEl = document.getElementById('form-status-' + prefix);
    var submitBtn = document.getElementById('submit-btn-' + prefix);
    var hasSubmitted = false;

    function showError(input, message) {
      var err = document.getElementById(input.id + '-error');
      if (err) err.textContent = message;
      input.classList.add('invalid');
    }
    function clearError(input) {
      var err = document.getElementById(input.id + '-error');
      if (err) err.textContent = '';
      input.classList.remove('invalid');
    }
    function validateField(input) {
      if (!input) return true;
      var result;
      if (input === nameInput) result = validateName(input.value, 'Nama lengkap');
      else if (input === emailOrWaInput) {
        result = prefix === 'email' ? validateEmailDetailed(input.value) : validateWhatsAppNumber(input.value);
      } else if (input === messageInput) {
        result = validateText(input.value, 'Pesan', 10);
      } else return true;
      if (result.valid) clearError(input);
      else showError(input, result.message);
      return result.valid;
    }

    [nameInput, emailOrWaInput, messageInput].forEach(function (input) {
      if (!input) return;
      input.addEventListener('input', function () { if (hasSubmitted) validateField(input); });
    });

    if (agreeCheckbox) {
      agreeCheckbox.addEventListener('change', function () {
        if (!hasSubmitted) return;
        var err = document.getElementById(agreeCheckbox.id + '-error');
        if (err) err.textContent = agreeCheckbox.checked ? '' : 'Anda harus menyetujui syarat dan ketentuan.';
      });
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      hasSubmitted = true;
      var valid = true;

      if (!validateField(nameInput)) valid = false;
      if (!validateField(emailOrWaInput)) valid = false;
      if (!validateField(messageInput)) valid = false;

      if (agreeCheckbox && !agreeCheckbox.checked) {
        var agreeErr = document.getElementById(agreeCheckbox.id + '-error');
        if (agreeErr) agreeErr.textContent = 'Anda harus menyetujui syarat dan ketentuan.';
        valid = false;
      }

      if (!BYPASS_CAPTCHA) {
        var state = captchaState[prefix];
        var captchaResponse = form.querySelector('[name="h-captcha-response"]');
        var captchaError = document.getElementById('captcha-error-' + prefix);
        if (typeof window.hcaptcha === 'undefined') {
          if (captchaError) captchaError.textContent = 'Captcha gagal dimuat. Refresh halaman lalu coba lagi.';
          valid = false;
        } else if (!captchaResponse || !captchaResponse.value) {
          if (captchaError) captchaError.textContent = 'Silakan selesaikan verifikasi captcha terlebih dahulu.';
          valid = false;
        } else if (state.verifying) {
          if (captchaError) captchaError.textContent = 'Captcha masih dalam proses verifikasi. Mohon tunggu...';
          valid = false;
        } else if (!state.verified) {
          if (captchaError) captchaError.textContent = state.errorMessage || 'Captcha belum terverifikasi. Silakan selesaikan ulang.';
          if (window.hcaptcha) { try { window.hcaptcha.reset(); } catch (err) {} }
          valid = false;
        }
      }

      if (!valid) {
        var firstInvalid = form.querySelector('.invalid');
        if (firstInvalid) {
          firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
          try { firstInvalid.focus({ preventScroll: true }); } catch (e) {}
        }
        return;
      }

      if (prefix === 'email') {
        try {
          if (submitBtn) submitBtn.disabled = true;
          statusEl.textContent = 'Mengirim...';
          var formData = new URLSearchParams();
          formData.append('name', nameInput.value);
          formData.append('email', emailOrWaInput.value);
          formData.append('subject', subjectInput ? subjectInput.value : '');
          formData.append('message', messageInput.value);
          var res = await fetch(GOOGLE_SCRIPT_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: formData.toString()
          });
          if (res.ok) {
            form.reset();
            hasSubmitted = false;
            captchaState[prefix] = { verified: false, verifying: false, errorMessage: '' };
            if (window.hcaptcha) window.hcaptcha.reset();
            statusEl.textContent = '';
            if (submitBtn) submitBtn.disabled = false;
            showSuccessOverlay('Pesan Terkirim!', 'Terima kasih telah menghubungi kami via Email. Kami akan segera membalas pesan Anda.');
          } else {
            statusEl.textContent = 'Gagal mengirim. Silakan coba lagi.';
            if (submitBtn) submitBtn.disabled = false;
          }
        } catch (err) {
          statusEl.textContent = 'Terjadi kesalahan jaringan.';
          if (submitBtn) submitBtn.disabled = false;
        }
      }

      if (prefix === 'wa') {
        var waLink = "https://web.whatsapp.com/send";
        if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) {
          waLink = "whatsapp://send";
        }
        var message = "Assalamu'alaikum wr. wb.\n" +
          '*Nama*: ' + nameInput.value + '\n' +
          '*Nomor WhatsApp*: ' + emailOrWaInput.value + '\n';
        if (subjectInput && subjectInput.value !== '') {
          message += '*Subjek*: ' + subjectInput.value + '\n';
        }
        message += '*Pesan*: ' + messageInput.value + '\n';
        var finalWaLink = waLink + '?phone=' + WA_TARGET_PHONE + '&text=' + encodeURIComponent(message);
        window.open(finalWaLink, '_blank');
        form.reset();
        hasSubmitted = false;
        captchaState[prefix] = { verified: false, verifying: false, errorMessage: '' };
        if (window.hcaptcha) window.hcaptcha.reset();
        showSuccessOverlay('Membuka WhatsApp!', 'Pesan Anda sedang disiapkan. Silakan lanjutkan percakapan di aplikasi WhatsApp Anda.');
      }
    });
  }

  setupForm('contact-form-email', 'email');
  setupForm('contact-form-wa', 'wa');
})();

/* =========================================================
   14. FORM KUESIONER
   ========================================================= */
(function initKuesionerForm() {
  var form = document.getElementById('kuesioner-form');
  if (!form) return;
  var GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzQEdAkCkhAkG49kzJo36mdy3Hr4pQNTufEJoqibgqWpqYkGM_byo8zz1lKKXpP61I/exec";

  var fields = {
    nama: document.getElementById('nama'),
    kelas: document.getElementById('kelas'),
    instansi: document.getElementById('instansi'),
    noWhatsapp: document.getElementById('no-whatsapp'),
    kesan: document.getElementById('kesan'),
    kritik: document.getElementById('kritik'),
    saran: document.getElementById('saran'),
    agree: document.getElementById('agree')
  };

  var statusEl = document.getElementById('form-status');
  var submitBtn = document.getElementById('submit-btn');
  var hasSubmitted = false;

  function showError(input, message) {
    var err = document.getElementById(input.id + '-error');
    if (err) err.textContent = message;
    input.classList.add('invalid');
  }
  function clearError(input) {
    var err = document.getElementById(input.id + '-error');
    if (err) err.textContent = '';
    input.classList.remove('invalid');
  }
  function validateField(key) {
    var input = fields[key];
    if (!input) return true;
    var result;
    if (key === 'nama') result = validateName(input.value, 'Nama lengkap');
    else if (key === 'kelas') result = validateText(input.value, 'Kelas');
    else if (key === 'instansi') result = validateText(input.value, 'Instansi');
    else if (key === 'noWhatsapp') result = validateWhatsAppNumber(input.value);
    else if (key === 'kesan') result = validateText(input.value, 'Kesan', 5);
    else if (key === 'kritik') result = validateText(input.value, 'Kritik', 5);
    else if (key === 'saran') result = validateText(input.value, 'Saran', 5);
    else return true;
    if (result.valid) clearError(input);
    else showError(input, result.message);
    return result.valid;
  }

  Object.keys(fields).forEach(function (key) {
    if (key === 'agree') return;
    var input = fields[key];
    if (!input) return;
    input.addEventListener('input', function () { if (hasSubmitted) validateField(key); });
  });

  if (fields.agree) {
    fields.agree.addEventListener('change', function () {
      if (!hasSubmitted) return;
      var err = document.getElementById(fields.agree.id + '-error');
      if (err) err.textContent = fields.agree.checked ? '' : 'Anda harus menyetujui syarat dan ketentuan.';
    });
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    hasSubmitted = true;
    var valid = true;
    Object.keys(fields).forEach(function (key) {
      if (key === 'agree') return;
      if (!validateField(key)) valid = false;
    });
    var agreeError = document.getElementById('agree-error');
    if (!fields.agree.checked) {
      if (agreeError) agreeError.textContent = 'Anda harus menyetujui syarat dan ketentuan.';
      valid = false;
    } else if (agreeError) {
      agreeError.textContent = '';
    }
    if (!BYPASS_CAPTCHA) {
      var state = captchaState.kuesioner;
      var captchaResponse = form.querySelector('[name="h-captcha-response"]');
      var captchaError = document.getElementById('captcha-error');
      if (typeof window.hcaptcha === 'undefined') {
        if (captchaError) captchaError.textContent = 'Captcha gagal dimuat. Refresh halaman lalu coba lagi.';
        valid = false;
      } else if (!captchaResponse || !captchaResponse.value) {
        if (captchaError) captchaError.textContent = 'Silakan selesaikan verifikasi captcha terlebih dahulu.';
        valid = false;
      } else if (state.verifying) {
        if (captchaError) captchaError.textContent = 'Captcha masih dalam proses verifikasi. Mohon tunggu...';
        valid = false;
      } else if (!state.verified) {
        if (captchaError) captchaError.textContent = state.errorMessage || 'Captcha belum terverifikasi. Silakan selesaikan ulang.';
        if (window.hcaptcha) { try { window.hcaptcha.reset(); } catch (err) {} }
        valid = false;
      }
    }
    if (!valid) {
      var firstInvalid = form.querySelector('.invalid');
      if (firstInvalid) {
        firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
        try { firstInvalid.focus({ preventScroll: true }); } catch (e) {}
      }
      return;
    }

    var formData = new URLSearchParams();
    formData.append('nama', fields.nama.value);
    formData.append('kelas', fields.kelas.value);
    formData.append('instansi', fields.instansi.value);
    formData.append('no-whatsapp', fields.noWhatsapp.value);
    formData.append('kesan', fields.kesan.value);
    formData.append('kritik', fields.kritik.value);
    formData.append('saran', fields.saran.value);

    try {
      if (submitBtn) submitBtn.disabled = true;
      statusEl.textContent = 'Mengirim...';
      var res = await fetch(GOOGLE_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString()
      });
      if (res.ok) {
        form.reset();
        hasSubmitted = false;
        captchaState.kuesioner = { verified: false, verifying: false, errorMessage: '' };
        if (window.hcaptcha) window.hcaptcha.reset();
        statusEl.textContent = '';
        if (submitBtn) submitBtn.disabled = false;
        showSuccessOverlay('Kuesioner Terkirim!', 'Terima kasih telah mengisi kuesioner ini. Masukan Anda sangat berarti bagi kami.');
      } else {
        statusEl.textContent = 'Gagal mengirim. Silakan coba lagi.';
        if (submitBtn) submitBtn.disabled = false;
      }
    } catch (err) {
      statusEl.textContent = 'Terjadi kesalahan jaringan.';
      if (submitBtn) submitBtn.disabled = false;
    }
  });
})();

/* =========================================================
   15. RESPONSIVE HCAPTCHA
   ========================================================= */
(function initResponsiveCaptcha() {
  function updateCaptchaSize() {
    var isMobile = window.innerWidth < 768;
    document.querySelectorAll('.h-captcha').forEach(function (container) {
      var iframe = container.querySelector('iframe');
      if (!iframe) return;
      iframe.style.transform = '';
      iframe.style.transformOrigin = '';
      container.style.height = '';
      if (!isMobile) return;
      var containerWidth = container.clientWidth;
      var nativeWidth = iframe.offsetWidth || 303;
      if (nativeWidth > containerWidth && containerWidth > 0) {
        var scale = containerWidth / nativeWidth;
        iframe.style.transformOrigin = '0 0';
        iframe.style.transform = 'scale(' + scale + ')';
        container.style.height = (iframe.offsetHeight * scale) + 'px';
      }
    });
  }
  window.addEventListener('load', function () {
    setTimeout(updateCaptchaSize, 300);
    setTimeout(updateCaptchaSize, 1000);
    setTimeout(updateCaptchaSize, 2500);
  });
  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(updateCaptchaSize, 200);
  });
  if (window.MutationObserver) {
    var observer = new MutationObserver(function () { updateCaptchaSize(); });
    document.querySelectorAll('.h-captcha').forEach(function (container) {
      observer.observe(container, { childList: true, subtree: true });
    });
  }
})();

/* =========================================================
   16. PRAYER WIDGET (jadwal sholat hari ini)
   ========================================================= */
(function initPrayerWidget() {
  var widget = document.getElementById('prayer-widget');
  if (!widget) return;

  var API_SHOLAT = API_BASE + '/sholat/jadwal/149e9677a5989fd342ae44213df68868/today?tz=' + encodeURIComponent(TZ);
  var API_KALENDER = API_BASE + '/cal/today?tz=' + encodeURIComponent(TZ) + '&method=islamic-umalqura';

  var loadingEl = document.getElementById('prayer-loading');
  var listEl = document.getElementById('prayer-list');
  var dateEl = document.getElementById('prayer-date');
  var countdownEl = document.getElementById('prayer-countdown');
  var labelEl = document.getElementById('prayer-countdown-label');
  var timeEl = document.getElementById('prayer-countdown-time');

  var PRAYER_ORDER = [
    { key: 'imsak', label: 'Imsak', icon: 'imsak' },
    { key: 'subuh', label: 'Shubuh', icon: 'subuh' },
    { key: 'terbit', label: 'Terbit', icon: 'terbit' },
    { key: 'dhuha', label: 'Dhuha', icon: 'dhuha' },
    { key: 'dzuhur', label: 'Dzuhur', icon: 'dzuhur' },
    { key: 'ashar', label: 'Ashar', icon: 'ashar' },
    { key: 'maghrib', label: 'Maghrib', icon: 'maghrib' },
    { key: 'isya', label: 'Isya', icon: 'isya' }
  ];
  var WAJIB = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'];
  var ADZAN_DURATION = 5 * 60 * 1000;

  var countdownInterval = null;
  var jadwalTimes = {};
  var isJumatToday = false;
  var highlightedKey = null;

  function timeToday(hhmm) {
    var parts = hhmm.split(':');
    var base = jakartaNow();
    base.setHours(parseInt(parts[0], 10), parseInt(parts[1], 10), 0, 0);
    return base;
  }
  function getLabel(key) {
    if (key === 'dzuhur' && isJumatToday) return "Jum'at";
    return key.charAt(0).toUpperCase() + key.slice(1);
  }
  function formatCountdown(ms) {
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000);
    return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor((s % 3600) / 60)) + ':' + pad2(s % 60);
  }
  function findNext() {
    var now = jakartaNow();
    for (var i = 0; i < WAJIB.length; i++) {
      var k = WAJIB[i];
      if (!jadwalTimes[k]) continue;
      var t = timeToday(jadwalTimes[k]);
      if (t > now) return { key: k, date: t };
    }
    var besok = timeToday(jadwalTimes.subuh);
    besok.setDate(besok.getDate() + 1);
    return { key: 'subuh', date: besok };
  }
  function findRecent() {
    var now = jakartaNow();
    for (var i = WAJIB.length - 1; i >= 0; i--) {
      var k = WAJIB[i];
      if (!jadwalTimes[k]) continue;
      var t = timeToday(jadwalTimes[k]);
      var elapsed = now - t;
      if (elapsed >= 0 && elapsed < ADZAN_DURATION) return { key: k, date: t };
    }
    return null;
  }
  function highlightPrayer(key, isAdzan) {
    if (key === highlightedKey && !isAdzan) {
      // masih boleh update class is-adzan
    }
    highlightedKey = key;
    document.querySelectorAll('.prayer-item').forEach(function (el) {
      var isTarget = el.getAttribute('data-key') === key;
      el.classList.toggle('prayer-item--highlight', isTarget);
      el.classList.toggle('is-adzan', isTarget && !!isAdzan);
    });
  }
  function tickCountdown() {
    var recent = findRecent();
    if (recent) {
      if (labelEl) labelEl.innerHTML = 'Waktu <strong id="prayer-next-name">' + getLabel(recent.key) + '</strong>';
      if (timeEl) timeEl.textContent = 'Waktunya Shalat';
      if (countdownEl) countdownEl.classList.add('is-adzan');
      highlightPrayer(recent.key, true);
      return;
    }
    if (countdownEl) countdownEl.classList.remove('is-adzan');
    var next = findNext();
    if (!next) return;
    if (labelEl) labelEl.innerHTML = 'Menuju <strong id="prayer-next-name">' + getLabel(next.key) + '</strong>';
    highlightPrayer(next.key, false);
    if (timeEl) timeEl.textContent = formatCountdown(next.date - jakartaNow());
  }
  function startCountdown() {
    if (countdownEl) countdownEl.hidden = false;
    tickCountdown();
    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = setInterval(tickCountdown, 1000);
  }
  function renderList(jadwal, isJumat) {
    var html = '';
    PRAYER_ORDER.forEach(function (p) {
      var t = jadwal[p.key];
      if (!t) return;
      var label = p.key === 'dzuhur' && isJumat ? "Jum'at" : p.label;
      html += '<div class="prayer-item" data-key="' + p.key + '">' +
        '<span class="prayer-icon prayer-icon--' + p.icon + '"></span>' +
        '<span class="prayer-item-name">' + label + '</span>' +
        '<span class="prayer-item-time">' + t + '</span>' +
        '</div>';
    });
    listEl.innerHTML = html;
    listEl.hidden = false;
    if (loadingEl) loadingEl.style.display = 'none';
  }
  function renderError() {
    if (loadingEl) loadingEl.style.display = 'none';
    listEl.hidden = true;
    var old = widget.querySelector('.prayer-error');
    if (old) old.remove();
    var div = document.createElement('div');
    div.className = 'prayer-error';
    div.innerHTML = '<p>Jadwal sholat sementara tidak dapat dimuat.</p>';
    widget.appendChild(div);
  }

  async function fetchAll() {
    apiStart();
    try {
      var results = await Promise.all([
        fetchWithDayCache(API_SHOLAT),
        fetchWithDayCache(API_KALENDER)
      ]);
      var sholat = results[0];
      var kalender = results[1];

      // API v3 mengembalikan jadwal sebagai object { "YYYY-MM-DD": {...} }
      var jadwal;
      if (sholat.jadwal) {
        var keys = Object.keys(sholat.jadwal);
        if (!keys.length) throw new Error('Jadwal kosong');
        jadwal = sholat.jadwal[keys[0]];
      } else {
        jadwal = sholat;
      }

      isJumatToday = (jadwal.tanggal || '').indexOf('Jumat') !== -1;
      jadwalTimes = {
        subuh: jadwal.subuh, dzuhur: jadwal.dzuhur,
        ashar: jadwal.ashar, maghrib: jadwal.maghrib, isya: jadwal.isya
      };

      var masehi = '', hijri = '';
      if (kalender) {
        var ce = kalender.ce || kalender;
        var hj = kalender.hijr || kalender.hijri;
        if (ce) masehi = (ce.today || ce.date || '') + ' M';
        if (hj) hijri = hj.day + ' ' + (hj.monthName || MONTH_NAMES[hj.month - 1]) + ' ' + hj.year + ' H';
      }
      if (dateEl) dateEl.textContent = [masehi, hijri].filter(Boolean).join(' \u00B7 ') || 'Tanggal tidak tersedia';

      renderList(jadwal, isJumatToday);
      startCountdown();
    } catch (err) {
      console.error('Prayer widget:', err);
      renderError();
    } finally {
      apiEnd();
    }
  }

  fetchAll();
})();

/* =========================================================
   BALANCE SIDE CARDS (Quran & Hadits)
   Aturan:
   1. Salah satu short, lainnya long → short hug, long fills
   2. Keduanya short → hug keduanya (empty at bottom, bukan di dalam card)
   3. Keduanya long → bagi rata, overflow scroll
   ========================================================= */
function balanceSideCards() {
  var wrapper = document.querySelector('.side-cards');
  var holiday = document.getElementById('holiday-card');
  var quran = document.getElementById('quran-card');
  var hadith = document.getElementById('hadith-card');
  if (!wrapper || !holiday || !quran || !hadith) return;

  // Mobile: semua natural
  if (window.innerWidth < 900) {
    quran.style.flex = '';
    hadith.style.flex = '';
    return;
  }

  // Reset ke natural & ukur
  quran.style.flex = '0 0 auto';
  hadith.style.flex = '0 0 auto';
  void wrapper.offsetHeight; // force reflow

  var wrapperH = wrapper.clientHeight;
  var holidayH = holiday.offsetHeight;
  var gap = 16;
  var available = Math.max(0, wrapperH - holidayH - gap * 2);
  if (available <= 0) return;

  var qH = quran.offsetHeight;
  var hH = hadith.offsetHeight;
  var half = available / 2;

  if (qH <= half && hH <= half) {
    // Keduanya short → hug keduanya
    quran.style.flex = '0 0 auto';
    hadith.style.flex = '0 0 auto';
  } else if (qH <= half) {
    // Quran short → hug, Hadits fill
    quran.style.flex = '0 0 auto';
    hadith.style.flex = '1 1 0';
  } else if (hH <= half) {
    // Hadits short → hug, Quran fill
    hadith.style.flex = '0 0 auto';
    quran.style.flex = '1 1 0';
  } else {
    // Keduanya long → bagi rata + overflow
    quran.style.flex = '1 1 0';
    hadith.style.flex = '1 1 0';
  }
}

function scheduleBalance() {
  // Double RAF agar layout sudah stabil
  requestAnimationFrame(function () {
    requestAnimationFrame(balanceSideCards);
  });
}

/* =========================================================
   17. SIDE CARDS: Hari Raya, Ayat, Hadits
   ========================================================= */
(function initSideCards() {
  var holidayBody = document.getElementById('holiday-body');
  var quranBody = document.getElementById('quran-body');
  var hadithBody = document.getElementById('hadith-body');
  if (!holidayBody && !quranBody && !hadithBody) return;

  var MONTH_NAMES = ['Muharram','Safar','Rabiulawal','Rabiulakhir','Jumadilawal','Jumadilakhir','Rajab','Sya\'ban','Ramadan','Syawal','Zulkaidah','Zulhijah'];

  var HARI_RAYA = [
    { name: 'Tahun Baru Islam', month: 1, day: 1, icon: 'fa-calendar-days' },
    { name: 'Asyura', month: 1, day: 10, icon: 'fa-moon' },
    { name: 'Maulid Nabi Muhammad ﷺ', month: 3, day: 12, icon: 'fa-star-and-crescent' },
    { name: "Isra Mi'raj", month: 7, day: 27, icon: 'fa-kaaba' },
    { name: "Nisfu Sya'ban", month: 8, day: 15, icon: 'fa-moon' },
    { name: 'Awal Ramadan', month: 9, day: 1, icon: 'fa-moon' },
    { name: "Nuzulul Qur'an", month: 9, day: 17, icon: 'fa-book-open' },
    { name: 'Idul Fitri', month: 10, day: 1, icon: 'fa-sun' },
    { name: 'Hari Arafah', month: 12, day: 9, icon: 'fa-kaaba' },
    { name: 'Idul Adha', month: 12, day: 10, icon: 'fa-hand-holding-heart' }
  ];

  function formatHijri(day, month, year) {
    return day + ' ' + (MONTH_NAMES[month - 1] || '') + ' ' + year + ' H';
  }
  function showSideError(el, msg) {
    if (el) el.innerHTML = '<p class="side-card-error">' + escapeHtml(msg) + '</p>';
  }

  /* ---------- Card 1: Hari Raya (urut Hijriyah) ---------- */
  async function loadHolidays() {
    if (!holidayBody) return;
    apiStart();
    try {
      var today = await fetchWithDayCache(
        API_BASE + '/cal/today?tz=' + encodeURIComponent(TZ) + '&method=islamic-umalqura'
      );
      var hj = today.hijr || today.hijri;
      if (!hj) throw new Error('Hijriyah tidak tersedia');

      var hy = Number(hj.year), hm = Number(hj.month), hd = Number(hj.day);
      var todayISO = jakartaISODate();

      // Kumpulkan kandidat dan SORT berdasarkan Hijriyah dulu
      var candidates = [];
      for (var y = hy; y <= hy + 1; y++) {
        HARI_RAYA.forEach(function (ev) {
          var monthsAhead = (y - hy) * 12 + ev.month - hm;
          if (monthsAhead < 0 || monthsAhead > 4) return;
          if (monthsAhead === 0 && ev.day <= hd) return;
          candidates.push({
            event: ev, year: y,
            hijriOrder: y * 10000 + ev.month * 100 + ev.day
          });
        });
      }
      candidates.sort(function (a, b) { return a.hijriOrder - b.hijriOrder; });

      // Konversi Hijriyah → Masehi per kandidat (max 3 hari raya terdekat)
      var results = [];
      for (var i = 0; i < candidates.length && results.length < 3; i++) {
        var c = candidates[i];
        var hijriStr = c.year + '-' + pad2(c.event.month) + '-' + pad2(c.event.day);
        try {
          var ceData = await fetchWithDayCache(
            API_BASE + '/cal/ce/' + hijriStr + '?method=islamic-umalqura&utc=' + encodeURIComponent(TZ)
          );
          var ce = ceData.ce || ceData;
          if (!ce || !ce.year) continue;
          var ceISO = ce.year + '-' + pad2(ce.month) + '-' + pad2(ce.day);
          var diff = Math.round((Date.parse(ceISO + 'T00:00:00Z') - Date.parse(todayISO + 'T00:00:00Z')) / 86400000);
          if (diff >= 0 && diff <= 120) {
            results.push({
              name: c.event.name, icon: c.event.icon,
              hijri: formatHijri(c.event.day, c.event.month, c.year),
              days: diff
            });
          }
        } catch (_) {}
      }

      if (!results.length) {
        showSideError(holidayBody, 'Tidak ada hari raya dalam 4 bulan ke depan.');
        return;
      }

      var html = '';
      results.forEach(function (r) {
        html += '<div class="holiday-item">' +
          '<div class="holiday-item-icon"><i class="fa-solid ' + r.icon + '"></i></div>' +
          '<div class="holiday-item-info">' +
            '<div class="holiday-item-name">' + escapeHtml(r.name) + '</div>' +
            '<div class="holiday-item-date">' + escapeHtml(r.hijri) + '</div>' +
          '</div>' +
          '<div class="holiday-item-days">' + r.days + '<small>hari</small></div>' +
        '</div>';
      });
      holidayBody.innerHTML = html;
    } catch (err) {
      console.error('Holiday card:', err);
      showSideError(holidayBody, 'Hari raya sementara tidak dapat dimuat.');
    } finally {
      apiEnd();
    }
  }

  /* ---------- Card 2: Ayat Al-Qur'an (random, cache/menit) ---------- */
  async function loadQuran() {
    if (!quranBody) return;
    apiStart();
    try {
      var data = await fetchWithMinuteCache(API_BASE + '/quran/random');

      // Normalisasi response struktur yang mungkin berbeda antar versi
      var arab = data.arab || data.arabic || data.text || (data.ayah && (data.ayah.arab || data.ayah.arabic));
      var translation = data.translation || data.terjemah || data.id ||
        (data.ayah && (data.ayah.translation || data.ayah.terjemah)) || '';
      var surahName = (data.surah && (data.surah.name_latin || data.surah.name)) || data.surah_name || '';
      var ayahNum = data.ayah_number || data.ayahNumber ||
        (data.ayah && data.ayah.nomor) || (data.ayah && data.ayah.number) || '';
      var ref = surahName ? surahName + ' : ' + ayahNum : '';

      if (!arab) throw new Error('Teks Arab kosong');
      quranBody.innerHTML =
        '<div class="quran-arabic">' + escapeHtml(arab) + '</div>' +
        '<div class="quran-translation">' + escapeHtml(translation || '(Terjemahan tidak tersedia)') + '</div>' +
        '<div class="quran-ref">' + escapeHtml(ref) + '</div>';
    } catch (err) {
      console.error('Quran card:', err);
      showSideError(quranBody, 'Ayat sementara tidak dapat dimuat.');
    } finally {
      apiEnd();
      scheduleBalance();
    }
  }

  /* ---------- Card 3: Hadits (random, cache/menit) ---------- */
async function loadHadith() {
  if (!hadithBody) return;
  apiStart();
  try {
    var data = await fetchWithMinuteCache(API_BASE + '/hadis/enc/random');

    var arab = data.arab || data.arabic || data.text.ar || '';
    var text = '';
    if (typeof data.text === 'string') text = data.text;
    else if (data.text && typeof data.text === 'object') {
      text = data.text.id || data.text.en || '';
    }
    if (!text) text = data.terjemah || data.translation || data.id || '';

    var grade = data.grade || data.derajat || '';
    var takhrij = data.takhrij || data.source || '';

    var html = '';
    if (arab) html += '<div class="hadith-arabic">' + escapeHtml(arab) + '</div>';
    if (text && typeof text === 'string') html += '<div class="hadith-text">' + escapeHtml(text) + '</div>';
    if (grade) html += '<span class="hadith-grade">' + escapeHtml(grade) + '</span>';
    if (takhrij) html += '<div class="hadith-source">' + escapeHtml(takhrij) + '</div>';

    if (!html) throw new Error('Konten hadits kosong');
    hadithBody.innerHTML = html;
  } catch (err) {
    console.error('Hadith card:', err);
    showSideError(hadithBody, 'Hadits sementara tidak dapat dimuat.');
  } finally {
    apiEnd();
    scheduleBalance();
  }
}

  loadHolidays();
  loadQuran();
  loadHadith();

  // Rebalance saat window resize
  var resizeT;
  window.addEventListener('resize', function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(scheduleBalance, 150);
  });

  // Rebalance saat prayer widget (kolom kiri) berubah ukuran
  if (window.ResizeObserver) {
    var prayer = document.getElementById('prayer-widget');
    if (prayer) {
      var ro = new ResizeObserver(scheduleBalance);
      ro.observe(prayer);
    }
  }
})();

/* =========================================================
   PENDAFTARAN (Open Recruitment — batas waktu Juli–November)
   ========================================================= */
(function initPendaftaran() {
  var form = document.getElementById('pendaftaran-form');
  var openEl = document.getElementById('pendaftaran-open');
  var closedEl = document.getElementById('pendaftaran-closed');
  if (!form || !openEl || !closedEl) return;

  // ====== Konfigurasi periode ======
  // Pendaftaran dibuka: 1 Juli – 30 November (setiap tahun)
  // Tutup: 1 Desember – 30 Juni
  var OPEN_MONTH_START = 6;  // Juli (0-indexed)
  var OPEN_MONTH_END = 10;   // November

  var GOOGLE_SCRIPT_URL_PENDAFTARAN = "https://script.google.com/macros/s/AKfycbyfiEABcJuZyws2HKD6dDXssAHkj6jTCX9n2hI8hN3zu1i51h_bhh86VGtOMFRmpphi/exec";

  var now = jakartaNow();
  var month = now.getMonth();
  var isOpen = month >= OPEN_MONTH_START && month <= OPEN_MONTH_END;

  if (!isOpen) {
    // Tampilkan state closed
    openEl.hidden = true;
    closedEl.hidden = false;

    // Hitung tahun pembukaan berikutnya
    var reopenYear = month > OPEN_MONTH_END ? now.getFullYear() + 1 : now.getFullYear();
    var reopenDateEl = document.getElementById('pendaftaran-reopen-date');
    if (reopenDateEl) reopenDateEl.textContent = 'Juli ' + reopenYear;
    return;
  }

  // Tampilkan state open
  openEl.hidden = false;
  closedEl.hidden = true;

  // ====== Countdown batas akhir (30 November 23:59 WIB) ======
  var deadline = new Date(now.getFullYear(), OPEN_MONTH_END, 30, 23, 59, 59);
  var countdownEl = document.getElementById('pendaftaran-countdown');

  function updateCountdown() {
    var diff = deadline - jakartaNow();
    if (diff <= 0) {
      if (countdownEl) countdownEl.textContent = 'Pendaftaran telah ditutup';
      return;
    }
    var days = Math.floor(diff / 86400000);
    var hours = Math.floor((diff % 86400000) / 3600000);
    var minutes = Math.floor((diff % 3600000) / 60000);
    var seconds = Math.floor((diff % 60000) / 1000);
    if (countdownEl) {
      countdownEl.textContent = days + ' hari ' +
        pad2(hours) + ':' + pad2(minutes) + ':' + pad2(seconds);
    }
  }
  updateCountdown();
  setInterval(updateCountdown, 1000);

  // ====== Form submission ======
  var nameInput = document.getElementById('nama');
  var kelasInput = document.getElementById('kelas');
  var asalSekolahInput = document.getElementById('asal-sekolah');
  var nisnInput = document.getElementById('nisn');
  var alamatInput = document.getElementById('alamat');
  var waInput = document.getElementById('no-whatsapp');
  var alasanInput = document.getElementById('alasan');
  var agreeCheckbox = document.getElementById('agree');
  var statusEl = document.getElementById('form-status-pendaftaran');
  var submitBtn = document.getElementById('submit-btn-pendaftaran');
  var hasSubmitted = false;

  function showError(input, message) {
    var err = document.getElementById(input.id + '-error');
    if (err) err.textContent = message;
    input.classList.add('invalid');
  }
  function clearError(input) {
    var err = document.getElementById(input.id + '-error');
    if (err) err.textContent = '';
    input.classList.remove('invalid');
  }

  function validateField(input) {
    if (!input) return true;
    var result;

    if (input === nameInput) {
      result = validateName(input.value, 'Nama lengkap');
    } else if (input === kelasInput) {
      result = validateText(input.value, 'Kelas');
    } else if (input === asalSekolahInput) {
      result = validateText(input.value, 'Asal sekolah');
    } else if (input === nisnInput) {
      var v = (input.value || '').trim();
      if (!v) result = { valid: false, message: 'NISN wajib diisi.' };
      else if (!/^\d{10}$/.test(v)) result = { valid: false, message: 'NISN harus 10 digit angka.' };
      else result = { valid: true, message: '' };
    } else if (input === alamatInput) {
      result = validateText(input.value, 'Alamat');
    } else if (input === waInput) {
      result = validateWhatsAppNumber(input.value);
    } else if (input === alasanInput) {
      result = validateText(input.value, 'Alasan', 10);
    } else return true;

    if (result.valid) clearError(input);
    else showError(input, result.message);
    return result.valid;
  }

  // Batasi NISN hanya angka & max 10
  if (nisnInput) {
    nisnInput.addEventListener('input', function () {
      this.value = this.value.replace(/\D/g, '').slice(0, 10);
    });
  }

  [nameInput, kelasInput, asalSekolahInput, nisnInput, alamatInput, waInput, alasanInput].forEach(function (input) {
    if (!input) return;
    input.addEventListener('input', function () {
      if (hasSubmitted) validateField(input);
    });
  });

  if (agreeCheckbox) {
    agreeCheckbox.addEventListener('change', function () {
      if (!hasSubmitted) return;
      var err = document.getElementById('agree-error');
      if (err) err.textContent = agreeCheckbox.checked ? '' : 'Anda harus menyetujui syarat dan ketentuan.';
    });
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    hasSubmitted = true;
    var valid = true;

    [nameInput, kelasInput, asalSekolahInput, nisnInput, alamatInput, waInput, alasanInput].forEach(function (input) {
      if (!input) return;
      if (!validateField(input)) valid = false;
    });

    if (agreeCheckbox && !agreeCheckbox.checked) {
      var agreeErr = document.getElementById('agree-error');
      if (agreeErr) agreeErr.textContent = 'Anda harus menyetujui syarat dan ketentuan.';
      valid = false;
    }

    // Validasi hCaptcha
    var state = captchaState.pendaftaran;
    var captchaResponse = form.querySelector('[name="h-captcha-response"]');
    var captchaError = document.getElementById('captcha-error-pendaftaran');

    if (!BYPASS_CAPTCHA) {
      if (typeof window.hcaptcha === 'undefined') {
        if (captchaError) captchaError.textContent = 'Captcha gagal dimuat. Refresh halaman lalu coba lagi.';
        valid = false;
      } else if (!captchaResponse || !captchaResponse.value) {
        if (captchaError) captchaError.textContent = 'Silakan selesaikan verifikasi captcha terlebih dahulu.';
        valid = false;
      } else if (state.verifying) {
        if (captchaError) captchaError.textContent = 'Captcha masih dalam proses verifikasi. Mohon tunggu...';
        valid = false;
      } else if (!state.verified) {
        if (captchaError) captchaError.textContent = state.errorMessage || 'Captcha belum terverifikasi. Silakan selesaikan ulang.';
        if (window.hcaptcha) { try { window.hcaptcha.reset(); } catch (err) {} }
        valid = false;
      }
    }

    if (!valid) {
      var firstInvalid = form.querySelector('.invalid');
      if (firstInvalid) {
        firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
        try { firstInvalid.focus({ preventScroll: true }); } catch (e) {}
      }
      return;
    }

    // Kumpulkan data
    var formData = new URLSearchParams();
    formData.append('nama', nameInput.value);
    formData.append('kelas', kelasInput.value);
    formData.append('asal-sekolah', asalSekolahInput.value);
    formData.append('nisn', nisnInput.value);
    formData.append('alamat', alamatInput.value);
    formData.append('no-whatsapp', waInput.value);
    formData.append('alasan', alasanInput.value);

    try {
      if (submitBtn) submitBtn.disabled = true;
      statusEl.textContent = 'Mengirim...';

      var res = await fetch(GOOGLE_SCRIPT_URL_PENDAFTARAN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString()
      });

      if (res.ok) {
        form.reset();
        hasSubmitted = false;
        captchaState.pendaftaran = { verified: false, verifying: false, errorMessage: '' };
        if (window.hcaptcha) window.hcaptcha.reset();
        statusEl.textContent = '';
        if (submitBtn) submitBtn.disabled = false;
        showSuccessOverlay(
          'Pendaftaran Berhasil!',
          'Terima kasih telah mendaftar. Kami akan segera menghubungi Anda melalui WhatsApp.'
        );
      } else {
        statusEl.textContent = 'Gagal mengirim. Silakan coba lagi.';
        if (submitBtn) submitBtn.disabled = false;
      }
    } catch (err) {
      statusEl.textContent = 'Terjadi kesalahan jaringan.';
      if (submitBtn) submitBtn.disabled = false;
    }
  });
})();
