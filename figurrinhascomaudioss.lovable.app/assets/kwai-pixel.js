(() => {
  const pixelId = "330611363707322";
  const consentKey = "cookie_consent_advertising";
  const consentLifetime = 365 * 24 * 60 * 60 * 1000;
  const eventName = document.currentScript?.dataset.event;

  if (!eventName) {
    console.error("Defina data-event no script do pixel do Kwai.");
    return;
  }

  function savedAdvertisingChoice() {
    if (navigator.globalPrivacyControl === true) return "denied";

    try {
      const saved = JSON.parse(localStorage.getItem(consentKey) || "null");
      if (!saved || !["granted", "denied"].includes(saved.choice) || typeof saved.at !== "number") {
        return null;
      }
      if (saved.choice === "denied") return "denied";
      return Date.now() - saved.at < consentLifetime ? "granted" : null;
    } catch (error) {
      console.error("Não foi possível ler a preferência de publicidade.", error);
      return "denied";
    }
  }

  function advertisingIsAllowed() {
    const choice = savedAdvertisingChoice();
    if (choice !== null) return choice === "granted";
    return window.consentAskEverywhere !== true;
  }

  function insertPixelScript(source, fallback) {
    const script = document.createElement("script");
    script.type = "text/javascript";
    script.async = true;
    script.src = source;

    if (fallback) {
      script.onerror = () => insertPixelScript(fallback);
    } else {
      script.onerror = () => console.error("Não foi possível carregar o pixel do Kwai.");
    }

    const firstScript = document.getElementsByTagName("script")[0];
    if (firstScript?.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
  }

  function initializePixel() {
    const name = "kwaiq";
    window.KwaiAnalyticsObject = name;
    const queue = (window[name] = window[name] || []);
    queue.methods = [
      "page",
      "track",
      "identify",
      "instances",
      "debug",
      "on",
      "off",
      "once",
      "ready",
      "alias",
      "group",
      "enableCookie",
      "disableCookie",
    ];

    for (const method of queue.methods) {
      queue[method] = (...args) => queue.push([method, ...args]);
    }

    queue.instance = (instanceId) => {
      const instance = queue._i?.[instanceId] || [];
      for (const method of queue.methods) {
        instance[method] = (...args) => instance.push([method, ...args]);
      }
      return instance;
    };

    queue.load = (id, options) => {
      const source = "https://s21-def.ap4r.com/kos/s101/nlav112572/pixel/events.js";
      queue._i = queue._i || {};
      queue._i[id] = [];
      queue._i[id]._u = source;
      queue._t = queue._t || {};
      queue._t[id] = Date.now();
      queue._o = queue._o || {};
      queue._o[id] = options || {};

      const query = `?sdkid=${id}&lib=${name}`;
      insertPixelScript(
        `${source}${query}`,
        `https://s21-def.ks-la.net/kos/s101/nlav112572/pixel/events.js${query}`,
      );
    };

    queue.load(pixelId);
    queue.page();
    queue.track(eventName);
  }

  let initialized = false;
  function updatePixelForConsent() {
    const choice = savedAdvertisingChoice();
    if (choice === "denied" && initialized) {
      window.kwaiq?.disableCookie?.();
      window.location.reload();
      return;
    }

    if (!initialized && advertisingIsAllowed()) {
      initializePixel();
      initialized = true;
    }
  }

  window.addEventListener("consent-change", updatePixelForConsent);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === consentKey) updatePixelForConsent();
  });
  updatePixelForConsent();
})();
