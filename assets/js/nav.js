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

  var dropdown = document.querySelector('.nav-dropdown');
  if (!dropdown) return;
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
    if (dropdown.open) clampMenu();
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
})();
