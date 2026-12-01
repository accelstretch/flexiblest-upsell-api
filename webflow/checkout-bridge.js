/* OpenAI attribution only. No events, SDK, polling, or payment navigation. */
(function () {
  "use strict";
  var KEY = "fs_openai_attribution_v1", MAX_AGE = 30 * 86400000;
  var memory = null, landing = true;
  function opaque(value) {
    return typeof value === "string" && value.length > 0 && value.length <= 4096 && !/[\s\u0000-\u001f\u007f]/.test(value) ? value : "";
  }
  function cookie(name) {
    try {
      var part = document.cookie.split(";").map(function (v) { return v.trim(); }).filter(function (v) { return v.indexOf(name + "=") === 0; })[0];
      return part ? decodeURIComponent(part.slice(name.length + 1)) : "";
    } catch (_) { return ""; }
  }
  function denied() {
    try { if (window.localStorage.getItem("oaiq_consent") === "false") return true; } catch (_) {}
    if (cookie("__oaiq_consent") === "false") return true;
    // Also respect consent commands queued before the installed SDK is ready.
    var q = window.oaiq && window.oaiq.q, latest;
    if (Array.isArray(q)) q.forEach(function (a) { if(a[0] === "consent") latest = a[1]; });
    return latest === false || window.fsOpenAIMeasurementAllowed === false;
  }
  window.fsGetOpenAIAttribution = function () {
    if (denied()) {
      memory = null;
      try { window.localStorage.removeItem(KEY); } catch (_) {}
      return { allowed: false };
    }
    var now = Date.now(), stored = memory;
    if (!stored) { try { stored = JSON.parse(window.localStorage.getItem(KEY)); } catch (_) {} }
    if (!stored || !opaque(stored.oppref) || !(stored.captured_at >= now - MAX_AGE && stored.captured_at <= now)) stored = {};
    var current = landing ? opaque(new URLSearchParams(window.location.search).get("oppref")) : "";
    landing = false;
    var fromCookie = opaque(cookie("__oppref"));
    // A URL click wins over an older cookie while SDK initialization catches up.
    if (current) stored = {oppref: current, captured_at: now};
    else if (!stored.oppref && fromCookie) stored = {oppref: fromCookie, captured_at: now};
    var next = {allowed:true};
    if (stored.oppref) { next.oppref = stored.oppref; next.captured_at = stored.captured_at; }
    var obref = opaque(cookie("__obref"));
    if (obref) next.obref = obref;
    memory = stored;
    var serialized = JSON.stringify(stored);
    try { if (window.localStorage.getItem(KEY) !== serialized) window.localStorage.setItem(KEY, serialized); } catch (_) {}
    return next;
  };
  window.fsGetOpenAIAttribution();
  // First-party navigation fallback when local storage is unavailable.
  if (typeof document.addEventListener === "function") document.addEventListener("click", function (event) {
    var anchor = event.target && event.target.closest && event.target.closest("a[href]");
    if (!anchor) return;
    try {
      var url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || !/^\/secure-checkout\/?$/.test(url.pathname)) return;
      var attribution = window.fsGetOpenAIAttribution();
      if (attribution.allowed && attribution.oppref) {
        url.searchParams.set("oppref", attribution.oppref);
        anchor.href = url.toString();
      }
    } catch (_) {}
  }, true);
})();

/* FLEXIBLEST ATTRIBUTION BRIDGE v2: separate ad and visitor identifiers */
(function () {
  "use strict";

  if (window.__flexiblestAttributionBridgeInstalled) {
    return;
  }

  window.__flexiblestAttributionBridgeInstalled = true;

  var STORAGE_KEY = "fs_attribution_data";
  var FUNNEL_SESSION_URL =
    "https://api.flexiblest.io/api/paypro-funnel-session";
  var PAYPRO_HOST = "store.payproglobal.com";
  var DATA_KEYS = [
    "fs_marketing_state", "fs_attribution_origin",
    "fs_touch_id", "fs_touch_at", "fs_previous_paid_touch", "comet_campaign", "comet_ad_group", "comet_keyword",
    "comet_token",
    "comet_fingerprint",
    "comet_source",
    "comet_ad_id",
    "comet_placement",
    "site_source_name",
    "ad_id",
    "placement",
    "cometly_click_id",
    "fbclid",
    "fbc",
    "fbp",
    "gclid",
    "gbraid",
    "wbraid",
    "ttclid",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "campaign_id",
    "adset_id"
  ];

  function clean(value) {
    return String(value || "").trim().slice(0, 2000);
  }

  function readStored() {
    try {
      var value = JSON.parse(
        window.localStorage.getItem(STORAGE_KEY) || "{}"
      );

      return value && typeof value === "object" && !Array.isArray(value)
        ? value
        : {};
    } catch (error) {
      return {};
    }
  }

  function writeStored(value) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch (error) {}
  }

  function pageUrl() {
    return window.location.origin + window.location.pathname;
  }

  function param(params, names) {
    for (var i = 0; i < names.length; i += 1) {
      var value = clean(params.get(names[i]));

      if (value) {
        return value;
      }
    }

    return "";
  }

  function resolveFacebookClick(urlClick, storedClick, cookieFbc, storedFbc) {
    function click(value) {
      return typeof value === "string" && /^[A-Za-z0-9_.~-]{1,2000}$/.test(value)
        ? value : "";
    }
    function parse(value) {
      var match = typeof value === "string" && value.match(/^fb\.[0-9]+\.([0-9]+)\.(.+)$/);
      return match && Number(match[1]) > 0 && click(match[2])
        ? { value: value, click: match[2], time: Number(match[1]) } : null;
    }
    var cookie = parse(cookieFbc), stored = parse(storedFbc);
    var candidates = [cookie, stored].filter(Boolean);
    var currentClick = click(urlClick), previousClick = click(storedClick);
    var id = currentClick || previousClick;
    // With no current URL click, do not overwrite a newer coherent cookie
    // with an older coherent stored pair. An inconsistent stored pair may
    // be a landing click awaiting reconciliation from the previous code.
    if (!currentClick && cookie && (!previousClick || (stored && stored.click === previousClick)) &&
        (!stored || cookie.time > stored.time)) id = cookie.click;
    if (!id && candidates.length) id = candidates[0].click;
    if (!id) return { fbclid: "", fbc: "" };
    var existing = candidates.filter(function (candidate) { return candidate.click === id; })[0];
    // Keep a stable timestamp even when browser storage/cookies are blocked.
    var cached = resolveFacebookClick.last;
    var result = { fbclid: id, fbc: existing ? existing.value :
      cached && cached.fbclid === id ? cached.fbc : "fb.1." + Date.now() + "." + id };
    resolveFacebookClick.last = result;
    return result;
  }

  // v3: recover only a consented, same-site paid sales-to-checkout handoff.
  // Never infer a pixel token/fingerprint or bypass a current checkout touch.
  function consentDiagnostics(state) {
    var result = {fs_marketing_state: state, fs_consent_status: "cmp_not_ready", fs_consent_snapshot_at: new Date().toISOString(), fs_consent_receipt_id: "", fs_consent_receipt_at: ""};
    try {
      var raw = String(document.cookie || "").split(";").map(function(v) { return v.trim(); })
        .filter(function(v) { return v.indexOf("fs-consent=") === 0; })[0];
      var receipt = raw ? JSON.parse(decodeURIComponent(raw.slice("fs-consent=".length))) : null;
      if (receipt) {
        if (!receipt.choices || typeof receipt.choices.marketing !== "boolean") result.fs_consent_status = "receipt_invalid";
        else {
          result.fs_consent_status = receipt.choices.marketing ? "stored_marketing_granted" : "stored_marketing_denied";
          if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(receipt.id || "")) result.fs_consent_receipt_id = receipt.id;
          if (typeof receipt.timestamp === "number" && receipt.timestamp > 0 && receipt.timestamp <= Date.now() + 300000) result.fs_consent_receipt_at = new Date(receipt.timestamp).toISOString();
        }
      } else {
        var cmp = window.FinsweetConsentPro;
        if (cmp && cmp.consents && typeof cmp.consents.get === "function") {
          cmp.consents.get();
          result.fs_consent_status = "no_stored_choice";
        }
      }
      if (state === "internal" || state === "outside_banner_region") result.fs_consent_status = state;
      if (window.navigator && window.navigator.globalPrivacyControl === true) result.fs_consent_status = "gpc_denied";
    } catch (_) { result.fs_consent_status = "diagnostic_error"; }
    return result;
  }

  function marketingState() {
    if (window.fsInternalTraffic) return "internal";
    if (window.navigator && window.navigator.globalPrivacyControl === true) return "denied";
    try {
      var cmp = window.FinsweetConsentPro;
      if (cmp && cmp.consents && typeof cmp.consents.get === "function") {
        return cmp.consents.get().marketing === true ? "allowed" : "not_allowed";
      }
      var raw = String(document.cookie || "").split(";").map(function(v) { return v.trim(); })
        .filter(function(v) { return v.indexOf("fs-consent=") === 0; })[0];
      if (raw) {
        var receipt = JSON.parse(decodeURIComponent(raw.slice("fs-consent=".length)));
        if (receipt && receipt.choices && receipt.choices.marketing === false) return "denied";
        if (receipt && receipt.choices && receipt.choices.marketing === true) return "allowed";
      }
      if (window.fsRegionalPriorRejection) return "denied";
      // This marker is set only by the existing verified out-of-region loader.
      var loader = document.getElementById && document.getElementById("fs-regional-cometly");
      if (loader && loader.getAttribute("data-fs-activated") === "true") return "outside_banner_region";
    } catch (_) {}
    return "unknown";
  }

  function recoverSalesReferrer(params, stored, state) {
    if (state !== "allowed" && state !== "outside_banner_region") return null;
    var keys = ["fbclid", "fbc", "gclid", "gbraid", "wbraid", "ttclid", "cometly_click_id",
      "comet_source", "comet_ad_id", "comet_placement", "site_source_name", "ad_id", "placement",
      "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "campaign_id", "adset_id",
      "comet_campaign", "comet_ad_group", "comet_keyword"];
    // Never combine a referrer with a current URL campaign or stored paid touch.
    if (keys.some(function(key) { return clean(params.get(key)) || clean(stored[key]); })) return null;
    try {
      var ref = new URL(document.referrer);
      if (ref.protocol !== "https:" || !/^(www\.)?flexiblest\.com$/.test(ref.hostname) || ref.port ||
          !/^\/(accelstretch|accelstretch1|accelstretch-vsl|accelstretch-method)\/?$/.test(ref.pathname)) return null;
      var source = param(ref.searchParams, ["comet_source", "site_source_name", "utm_source"]);
      var ad = param(ref.searchParams, ["comet_ad_id", "ad_id"]);
      if (!/^(fb|ig|facebook|instagram|meta|an|audience_network|messenger)$/i.test(source) ||
          !/^[0-9]{10,30}$/.test(ad)) return null;
      var recovered = new URLSearchParams();
      keys.forEach(function(key) {
        var value = clean(ref.searchParams.get(key));
        if (value && key !== "fbc") recovered.set(key, value);
      });
      // Recover click evidence, never a caller-provided cookie or visitor identity.
      var click = recovered.get("fbclid");
      if (click && !/^[A-Za-z0-9_.~-]{1,2000}$/.test(click)) recovered.delete("fbclid");
      recovered.set("comet_source", source);
      recovered.set("comet_ad_id", ad);
      return {params: recovered, landing: ref.origin + ref.pathname};
    } catch (_) { return null; }
  }

  function captureAttribution() {
    var stored = readStored();
    var params = new URLSearchParams(window.location.search);
    var consentState = marketingState();
    var recovery = recoverSalesReferrer(params, stored, consentState);
    if (recovery) params = recovery.params;
    var next = Object.assign({}, stored);
    var touchKeys = ["fbclid","fbc","gclid","gbraid","wbraid","ttclid","cometly_click_id",
      "comet_source","comet_ad_id","comet_placement","site_source_name","ad_id","placement",
      "utm_source","utm_medium","utm_campaign","utm_content","utm_term","campaign_id","adset_id",
      "comet_campaign","comet_ad_group","comet_keyword"];
    var incoming = {};
    touchKeys.forEach(function(key) { var v=clean(params.get(key)); if(v) incoming[key]=v; });
    var changed = ["fbclid","gclid","gbraid","wbraid","ttclid","comet_ad_id","ad_id","utm_source","comet_source"]
      .some(function(key) { return incoming[key] && incoming[key] !== stored[key]; });
    var touchTime=Date.parse(stored.fs_touch_at || stored.updated_at || "");
    var expired=Number.isFinite(touchTime) && Date.now()-touchTime>30*86400000;
    var cookieFbc = "";
    try {
      var match = String(document.cookie || "").match(/(?:^|;\s*)_fbc=([^;]*)/);
      if (match) cookieFbc = decodeURIComponent(match[1]);
    } catch (error) {}
    var cookieTime=Number((cookieFbc.match(/^fb\.\d+\.(\d+)\./)||[])[1]);
    // An older Facebook cookie cannot attach itself to a newer non-Facebook
    // visit. A genuinely newer cookie starts its own coherent touch.
    var allowCookie=!changed && !expired && (!stored.fs_touch_id || stored.fbclid || cookieTime>touchTime);
    var facebookClick=resolveFacebookClick(params.get("fbclid"), (changed||expired)?"":stored.fbclid,
      allowCookie?cookieFbc:"", (changed||expired)?"":stored.fbc);
    if(facebookClick.fbclid && facebookClick.fbclid!==stored.fbclid) changed=true;
    if(changed || expired) {
      if(!expired && (stored.comet_ad_id || stored.ad_id)) {
        var prior={}; touchKeys.forEach(function(key) {if(stored[key]) prior[key]=stored[key];});
        prior.captured_at=stored.fs_touch_at || stored.updated_at || "";
        next.fs_previous_paid_touch=JSON.stringify(prior);
      }
      if(expired) delete next.fs_previous_paid_touch;
      touchKeys.forEach(function(key) { delete next[key]; });
      next.fs_touch_at=new Date().toISOString();
      next.fs_touch_id="touch-"+Date.now()+"-"+Math.random().toString(36).slice(2);
      next.landing_page_url=pageUrl();
    }
    if(!next.fs_touch_id) {next.fs_touch_id="touch-"+Date.now()+"-"+Math.random().toString(36).slice(2);next.fs_touch_at=new Date().toISOString();}
    var aliases = {
      comet_token: ["comet_token", "cometly_token"],
      comet_fingerprint: ["comet_fingerprint", "cometly_fingerprint", "fingerprint"],
      comet_source: ["comet_source", "site_source_name", "utm_source"],
      comet_ad_id: ["comet_ad_id", "ad_id"],
      comet_placement: ["comet_placement", "placement"],
      site_source_name: ["site_source_name"],
      ad_id: ["ad_id", "comet_ad_id"],
      placement: ["placement", "comet_placement"],
      cometly_click_id: ["cometly_click_id", "cometly_id"]
    };

    DATA_KEYS.forEach(function (key) {
      var value = aliases[key]
        ? param(params, aliases[key])
        : clean(params.get(key));

      if (value) {
        next[key] = value;
      }
    });

    next.fbclid = facebookClick.fbclid;
    next.fbc = facebookClick.fbc;

    // Read identifiers only from the installed pixel; never synthesize them.
    try {
      if (typeof window.cometToken === "function") {
        var token = window.cometToken();
        if (typeof token === "string" && clean(token)) next.comet_token = clean(token);
      }
    } catch (error) {}
    if (pixelFingerprint) next.comet_fingerprint = pixelFingerprint;
    if (/^(fb|ig|facebook|instagram|meta|an|audience_network|messenger)$/i.test(next.comet_source || next.utm_source || "")) {
      next.comet_ad_id = [next.comet_ad_id, next.ad_id].filter(function(value) {
        return /^[0-9]+$/.test(value || "");
      })[0] || "";
    }

    if (!next.landing_page_url) {
      next.landing_page_url = pageUrl();
    }

    if (recovery) {
      next.landing_page_url = recovery.landing;
      next.fs_attribution_origin = "consented_sales_referrer_v3";
    }
    next.fs_marketing_state = consentState;
    next.latest_page_url = pageUrl();
    next.latest_referrer = clean(document.referrer);
    next.first_referrer =
      clean(stored.first_referrer) || clean(document.referrer);
    next.updated_at = new Date().toISOString();

    touchKeys.forEach(function(key) {if(!next[key]) next[key]="";});
    if (window.fsStripInternalCometIdentity) window.fsStripInternalCometIdentity(next);
    writeStored(next);
    return Object.assign(next, consentDiagnostics(consentState));
  }

  var pixelFingerprint = "";
  var fingerprintPending = false;
  var attribution = captureAttribution();
  window.fsCaptureCoherentAttribution = captureAttribution;
  var lastSavedAttribution = "";
  var savePending = false;
  var retryAfter = 0;
  var completedSession = "";

  function refreshPixelIdentity() {
    if (window.fsInternalTraffic) return;
    attribution = captureAttribution();
    if (!pixelFingerprint && !fingerprintPending && typeof window.cometFingerprint === "function") {
      fingerprintPending = true;
      Promise.resolve().then(function () { return window.cometFingerprint(); }).then(function(value) {
        if (typeof value === "string" && clean(value)) pixelFingerprint = clean(value);
      }).catch(function () {}).finally(function () { fingerprintPending = false; });
    }
    // Late pixel readiness must not reload a payment form already in use.
    // Save to the same authenticated session that all purchase/upsell IPNs use.
    if (window.location.pathname !== "/secure-checkout" || savePending || Date.now() < retryAfter) return;
    var openai = window.fsGetOpenAIAttribution();
    if (!attribution.comet_token && !attribution.comet_fingerprint && !openai) return;
    try {
      var sessionId = window.sessionStorage.getItem("fs_session_id");
      var intentId = window.sessionStorage.getItem("fs_checkout_intent_id");
      var accessToken = window.sessionStorage.getItem("fs_funnel_access_token");
      if (!sessionId || !intentId || !accessToken || (sessionId === completedSession && openai.allowed !== false)) return;
      var identity = {};
      DATA_KEYS.forEach(function(key) { if (attribution[key]) identity[key] = attribution[key]; });
      ["fs_consent_status", "fs_consent_receipt_id", "fs_consent_receipt_at", "fs_consent_snapshot_at"].forEach(function(key) { identity[key] = attribution[key] || ""; });
      var stableIdentity = Object.assign({}, identity);
      delete stableIdentity.fs_consent_snapshot_at;
      var signature = sessionId + JSON.stringify(stableIdentity) + JSON.stringify(openai);
      if (signature === lastSavedAttribution || typeof nativeFetch !== "function") return;
      savePending = true;
      nativeFetch.call(window, FUNNEL_SESSION_URL, {
        method: "POST", mode: "cors", credentials: "omit", cache: "no-store", keepalive: true,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ action: openai.allowed === false && sessionId === completedSession ? "revoke_openai" : "save_attribution", fs_session_id: sessionId,
          fs_checkout_intent_id: intentId, attribution: identity, openai: openai })
      }).then(function(response) {
        if (response.ok) lastSavedAttribution = signature;
        if (response.status === 409) completedSession = sessionId;
      }).catch(function () {}).finally(function () {
        savePending = false;
        retryAfter = Date.now() + 5000;
      });
    } catch (error) { savePending = false; }
  }

  function injectAttribution(body) {
    if (!body || typeof body !== "object") {
      return body;
    }

    attribution = captureAttribution();
    var next = Object.assign({}, body);
    next.openai = window.fsGetOpenAIAttribution();
    next.attribution = Object.assign(
      {},
      body.attribution || body.attribution_data || {},
      attribution
    );
    if (window.fsInternalTraffic) next.attribution = {};
    next.page_url = next.page_url || window.location.href;
    next.referrer_url = next.referrer_url || document.referrer;
    return next;
  }

  var nativeFetch = window.fetch;

  if (typeof nativeFetch === "function") {
    window.fetch = function (input, init) {
      var requestUrl =
        typeof input === "string"
          ? input
          : input && input.url
            ? input.url
            : "";

      if (
        requestUrl === FUNNEL_SESSION_URL &&
        init &&
        typeof init.body === "string"
      ) {
        try {
          var body = JSON.parse(init.body);

          if (
            body.action === "create" ||
            body.action === "save_checkout_email"
          ) {
            init = Object.assign({}, init, {
              body: JSON.stringify(injectAttribution(body))
            });
          }
        } catch (error) {}
      }

      return nativeFetch.call(this, input, init);
    };
  }

  function addPayProAttribution(node) {
    if (window.fsInternalTraffic) return;
    if (!node || node.nodeType !== 1 || node.tagName !== "IFRAME") {
      return;
    }

    if (node.isConnected) return;
    attribution = captureAttribution();
    var source = node.getAttribute("src") || "";

    if (!source) {
      return;
    }

    try {
      var url = new URL(source, window.location.href);

      if (url.hostname !== PAYPRO_HOST || url.pathname !== "/checkout") {
        return;
      }

      DATA_KEYS.forEach(function(key) {
        if(key === "fs_previous_paid_touch") return;
        var value=attribution[key];
        if(value) url.searchParams.set("x-"+key,clean(value));
        else if(attribution.fs_touch_id) url.searchParams.delete("x-"+key);
      });

      var nextSource = url.toString();

      if (nextSource !== source) {
        node.setAttribute("src", nextSource);
      }
    } catch (error) {}
  }

  var nativeAppendChild = Node.prototype.appendChild;

  Node.prototype.appendChild = function (child) {
    addPayProAttribution(child);
    return nativeAppendChild.call(this, child);
  };

  if (typeof MutationObserver === "function") {
    new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) {
        if (mutation.type === "attributes") {
          addPayProAttribution(mutation.target);
        }

        (mutation.addedNodes || []).forEach(function (node) {
          addPayProAttribution(node);
        });
      });
    }).observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["src"]
    });
  }

  function wrapCometly() {
    if (
      typeof window.comet !== "function" ||
      window.comet.__flexiblestAttributionBridge
    ) {
      return;
    }

    var nativeComet = window.comet;
    var wrappedComet = function (eventName, payload) {
      if (window.fsInternalTraffic) return;
      attribution = captureAttribution();
      var nextPayload =
        payload && typeof payload === "object"
          ? Object.assign({}, payload, attribution)
          : payload;

      // Consent evidence belongs only to the authenticated first-party session.
      if (nextPayload && typeof nextPayload === "object") {
        ["fs_consent_status", "fs_consent_receipt_id", "fs_consent_receipt_at", "fs_consent_snapshot_at"].forEach(function(key) { delete nextPayload[key]; });
      }
      return nativeComet.call(this, eventName, nextPayload);
    };

    wrappedComet.__flexiblestAttributionBridge = true;
    window.comet = wrappedComet;
  }

  wrapCometly();
  refreshPixelIdentity();
  window.setInterval(function () { wrapCometly(); refreshPixelIdentity(); }, 1000);
})();
