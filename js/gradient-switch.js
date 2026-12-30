/* gradient-switch.js: FOR REVIEW ONLY. Compares the gradients of a page's
 * arrival (PAGE ARRIVAL in styles.css): press 0, 1, 2 or 3, or add
 * ?gradient=0 to 3 to the address (for phones). The choice lasts for the tab.
 * To remove the switch, delete this file and its line in templates/layout.html.
 *
 * It runs in the <head>, above the script that starts the arrival, so the
 * choice is in place before anything shows. */
(function () {
  var NAMES = ['Grey (current)', 'Near-black', 'Dark grey', 'Red'];
  var KEY = 'ak-gradient';
  var html = document.documentElement;
  var chosen = '0';
  var label, timer;

  function apply() {
    try { chosen = sessionStorage.getItem(KEY) || chosen; } catch (e) {}
    if (NAMES[chosen] && chosen !== '0') html.setAttribute('data-gradient', chosen);
    else html.removeAttribute('data-gradient');
  }
  function choose(n) {
    chosen = n;
    try { sessionStorage.setItem(KEY, n); } catch (e) {}
    apply();
  }
  function showLabel() {
    if (!label) {
      label = document.createElement('div');
      label.setAttribute('role', 'status');
      label.style.cssText = 'position:fixed;z-index:9;left:50%;bottom:24px;transform:translateX(-50%);padding:8px 14px;' +
        'border-radius:8px;background:#fff;color:#1a1a1a;font-size:14px;line-height:1.4;white-space:nowrap;pointer-events:none;' +
        'box-shadow:0 1px 6px rgba(0,0,0,.25)';
    }
    document.body.appendChild(label);
    label.textContent = chosen + ' · ' + NAMES[chosen];
    clearTimeout(timer);
    timer = setTimeout(function () { label.remove(); }, 1500);
  }

  var asked = new URLSearchParams(location.search).get('gradient');
  if (/^[0-3]$/.test(asked)) {
    choose(asked);
    /* Out of the address again, so a reload or Back keeps a later choice. */
    var url = new URL(location.href);
    url.searchParams.delete('gradient');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    document.addEventListener('DOMContentLoaded', showLabel);
  } else apply();

  /* A page the browser kept for Back or Forward may hold an older choice. */
  addEventListener('pageshow', function (e) { if (e.persisted) apply(); });

  document.addEventListener('keydown', function (e) {
    if (!/^[0-3]$/.test(e.key) || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    choose(e.key);
    showLabel();
    html.classList.remove('ak-enter');
    void html.offsetWidth;
    html.classList.add('ak-enter');
  });
})();
