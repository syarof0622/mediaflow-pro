(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var scriptEl =
    document.currentScript ||
    document.querySelector('script[src*="web-tracker.js"][data-site]');
  if (!scriptEl) return;

  var siteToken = (scriptEl.getAttribute('data-site') || '').trim();
  if (!/^mfp_[a-f0-9]{24}$/i.test(siteToken)) return;

  var endpoint;
  try {
    var scriptUrl = new URL(scriptEl.src, window.location.href);
    endpoint = scriptUrl.origin + '/api/web-collect.php';
  } catch (e) {
    endpoint = '/api/web-collect.php';
  }

  var SID_KEY = 'mfp_wt_sid';
  function getSessionId() {
    try {
      var existing = window.sessionStorage.getItem(SID_KEY);
      if (existing && existing.length >= 8) return existing;
      var generated =
        Date.now().toString(36) +
        Math.random().toString(36).slice(2, 10);
      window.sessionStorage.setItem(SID_KEY, generated);
      return generated;
    } catch (e) {
      return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    }
  }

  var sid = getSessionId();
  var lastTrackedUrl = '';

  function readUtms() {
    var params;
    try {
      params = new URLSearchParams(window.location.search || '');
    } catch (e) {
      return {};
    }
    return {
      utm_source: (params.get('utm_source') || '').slice(0, 80),
      utm_medium: (params.get('utm_medium') || '').slice(0, 80),
      utm_campaign: (params.get('utm_campaign') || '').slice(0, 100),
    };
  }

  function send(eventType) {
    var path = (window.location.pathname || '/') + (window.location.search || '');
    if (eventType === 'pageview' && path === lastTrackedUrl) return;
    if (eventType === 'pageview') lastTrackedUrl = path;

    var utms = readUtms();
    var payload = JSON.stringify({
      site: siteToken,
      event: eventType,
      path: path.slice(0, 300),
      title: (document.title || '').slice(0, 140),
      ref: (document.referrer || '').slice(0, 300),
      utm_source: utms.utm_source,
      utm_medium: utms.utm_medium,
      utm_campaign: utms.utm_campaign,
      sid: sid,
    });

    try {
      if (navigator.sendBeacon) {
        var blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
        if (navigator.sendBeacon(endpoint, blob)) return;
      }
      if (window.fetch) {
        window
          .fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            body: payload,
            keepalive: true,
            mode: 'cors',
          })
          .catch(function () {});
      }
    } catch (e) {
      // swallow tracker errors so host site is never affected
    }
  }

  // Initial pageview
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      send('pageview');
    });
  } else {
    send('pageview');
  }

  // SPA navigation tracking
  var origPush = window.history.pushState;
  if (typeof origPush === 'function') {
    window.history.pushState = function () {
      var res = origPush.apply(this, arguments);
      setTimeout(function () {
        send('pageview');
      }, 60);
      return res;
    };
  }
  window.addEventListener('popstate', function () {
    setTimeout(function () {
      send('pageview');
    }, 60);
  });

  // Real-time active visitor heartbeat every 45s while visible
  setInterval(function () {
    if (document.visibilityState === 'visible') {
      send('ping');
    }
  }, 45000);
})();
