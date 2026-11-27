// Used by the Android app's login (WebView): renders Turnstile and posts the token back.
(function () {
  var send = function (v) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(v);
  };
  var start = function () {
    if (!window.turnstile) return setTimeout(start, 100);
    var key = document.querySelector('meta[name="ts-key"]');
    window.turnstile.render('#ts', {
      sitekey: (key && key.content) || '1x00000000000000000000AA',
      appearance: 'interaction-only',
      callback: send,
      'expired-callback': function () {
        send('expired');
      },
      'error-callback': function () {
        send('error');
      },
    });
  };
  start();
})();
