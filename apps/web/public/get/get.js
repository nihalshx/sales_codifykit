// Get the app: put the visitor's phone first and point the Android button at the newest release.
(function () {
  var ua = navigator.userAgent;
  var isIOS =
    /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);
  var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  // Already installed on the Home Screen: go straight into the app.
  if (isIOS && standalone) {
    location.replace('/m/');
    return;
  }

  document.documentElement.classList.add(isAndroid ? 'is-android' : isIOS ? 'is-ios' : 'is-desktop');

  function ready() {
    var mine = isAndroid ? 'android' : isIOS ? 'iphone' : null;
    if (mine) {
      var card = document.getElementById(mine);
      card.classList.add('mine');
      card.querySelector('.badge').hidden = false;
      card.parentNode.insertBefore(card, card.parentNode.firstChild);
    }
    // Chrome, Firefox and other in-app browsers on iPhone can't add web apps to the Home Screen.
    if (isIOS && /CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram/.test(ua)) {
      document.getElementById('ios-other').hidden = false;
    }

    var apk = document.getElementById('apk');
    var meta = document.getElementById('apk-meta');
    fetch('/api/app/version', { headers: { accept: 'application/json' } })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (v) {
        if (v && v.version && v.url) {
          apk.href = v.url;
          meta.textContent = 'Version ' + v.version + ', free';
        } else {
          meta.textContent = 'The Android app is being prepared. Check back soon.';
        }
      })
      .catch(function () {
        /* keep the link to the releases page */
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
