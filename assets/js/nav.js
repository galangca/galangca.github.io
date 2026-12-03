/* Open links to other sites in a new tab, so visitors don't leave this one.
   Set on click, so it also covers links added later by scripts (e.g. the scale cards). */
document.addEventListener('click', function (event) {
  var link = event.target.closest && event.target.closest('a[href]');
  if (link && /^https?:$/.test(link.protocol) && link.hostname !== location.hostname) {
    link.target = '_blank';
    link.rel = 'noopener';
  }
});

/* Keep scroll-padding-top matched to sticky nav height, and keep the nav
   dropdown inside the viewport and closing cleanly on outside tap or Escape. */
(function () {
  var nav = document.querySelector('.site-nav');
  function syncScrollPadding() {
    if (nav) document.documentElement.style.scrollPaddingTop = (nav.offsetHeight + 16) + 'px';
  }
  syncScrollPadding();
  window.addEventListener('resize', syncScrollPadding);

  var dropdowns = document.querySelectorAll('.nav-dropdown');
  for (var i = 0; i < dropdowns.length; i++) setupDropdown(dropdowns[i]);

  function setupDropdown(dropdown) {
  var menu = dropdown.querySelector('.nav-menu');

  function clampMenu() {
    if (!menu || !dropdown.open) return;
    menu.style.left = '';
    menu.style.right = '';
    var r = menu.getBoundingClientRect();
    var vw = window.innerWidth;
    if (r.right > vw - 8) {
      menu.style.left = 'auto';
      menu.style.right = '0';
      r = menu.getBoundingClientRect();
    }
    if (r.left < 8) {
      var shift = 8 - r.left;
      menu.style.left = (menu.offsetLeft + shift) + 'px';
      menu.style.right = 'auto';
    }
  }

  dropdown.addEventListener('toggle', function () {
    if (dropdown.open) {
      for (var j = 0; j < dropdowns.length; j++) if (dropdowns[j] !== dropdown) dropdowns[j].open = false;
      clampMenu();
    }
    else if (menu) { menu.style.left = ''; menu.style.right = ''; }
  });
  window.addEventListener('resize', clampMenu);

  function closeIfOutside(event) {
    if (dropdown.open && !dropdown.contains(event.target)) dropdown.open = false;
  }
  document.addEventListener('pointerdown', closeIfOutside);
  document.addEventListener('click', closeIfOutside);

  if (menu) {
    menu.addEventListener('click', function (event) {
      if (event.target.closest && event.target.closest('a[href]')) dropdown.open = false;
    });
  }

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && dropdown.open) {
      dropdown.open = false;
      dropdown.querySelector('summary').focus();
    }
  });
  }
})();

/* Site-wide crisp obsidian dark (default) / cool-white light theme toggle.
   Persists to localStorage('cmg-theme') and dispatches 'themechange' on window. */
(function () {
  var STORAGE_KEY = 'cmg-theme';
  var LEGACY_KEY = 'cmg-garden-theme';
  var root = document.documentElement;

  function readStored() {
    try {
      return localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
    } catch (e) {
      return null;
    }
  }

  function currentTheme() {
    if (root.dataset.theme === 'light' || root.classList.contains('light')) return 'light';
    return 'dark';
  }

  function updateMeta(isDark) {
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    var color = isDark ? '#0a0b0e' : '#f8fafc';
    for (var i = 0; i < metas.length; i++) metas[i].setAttribute('content', color);
  }

  function updateButton(btn, isDark) {
    if (!btn) return;
    btn.textContent = isDark ? '☀' : '☾';
    var label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  }

  function applyTheme(mode, persist) {
    var isDark = mode !== 'light';
    var normalized = isDark ? 'dark' : 'light';
    root.dataset.theme = normalized;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('light', !isDark);
    updateMeta(isDark);
    updateButton(btn, isDark);
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, normalized); } catch (e) {}
    }
    window.dispatchEvent(new Event('themechange'));
  }

  var btn = document.getElementById('theme-toggle');
  if (!btn) {
    var navInner = document.querySelector('.site-nav .in');
    if (navInner) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'theme-toggle';
      btn.className = 'theme-toggle';
      navInner.appendChild(btn);
      var navBar = document.querySelector('.site-nav');
      if (navBar) document.documentElement.style.scrollPaddingTop = (navBar.offsetHeight + 16) + 'px';
    }
  }

  var initial = readStored();
  var startDark = initial ? initial !== 'light' : currentTheme() !== 'light';
  root.dataset.theme = startDark ? 'dark' : 'light';
  root.classList.toggle('dark', startDark);
  root.classList.toggle('light', !startDark);
  updateMeta(startDark);
  updateButton(btn, startDark);

  if (btn) {
    btn.addEventListener('click', function () {
      var next = currentTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next, true);
    });
  }

  window.addEventListener('storage', function (event) {
    if (event.key === STORAGE_KEY && (event.newValue === 'dark' || event.newValue === 'light')) {
      applyTheme(event.newValue, false);
    }
  });
})();
