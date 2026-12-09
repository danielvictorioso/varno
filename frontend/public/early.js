/* Starts the LCP image early: the hero, first listing card or product still is only known after an API call,
   so ask for it while the app bundle is still downloading and preload the image the moment its URL is known. */
(function () {
  var path = location.pathname;
  var url = null;
  var pick = null;
  if (path === "/") {
    url = "/api/v1/products?category=watches&limit=1";
    pick = function (d) { return d.items && d.items[0] && d.items[0].image; };
  } else if (path === "/search" && !location.search) {
    url = "/api/v1/products?limit=24";
    pick = function (d) { return d.items && d.items[0] && d.items[0].image; };
  } else if (/^\/p\/[a-z0-9-]+$/.test(path)) {
    url = "/api/v1/products/" + path.slice(3);
    pick = function (d) { return d.image; };
  }
  if (!url) return;
  fetch(url, { headers: { Accept: "application/json" }, credentials: "include" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      var img = d && pick(d);
      if (!img || !img.url) return;
      var l = document.createElement("link");
      l.rel = "preload";
      l.as = "image";
      l.href = img.url;
      l.setAttribute("fetchpriority", "high");
      document.head.appendChild(l);
    })
    .catch(function () {});
})();
