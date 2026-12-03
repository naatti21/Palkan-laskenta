/** Reflect the shared application's view changes in navigation and keyboard focus. */
export function installNavigation() {
  const tabs = [...document.querySelectorAll(".tabs [data-view-target]")];
  const sections = new Map([...document.querySelectorAll("[data-view]")].map(section => [section.dataset.view, section]));
  const tabByView = new Map(tabs.map(tab => [tab.dataset.viewTarget, tab]));
  const viewKey = "palkkaPreRetailView";
  let routing = false;
  let deferredPop = false;

  function viewFromHistory() {
    const view = history.state?.[viewKey];
    return tabByView.has(view) ? view : "tracking";
  }

  function restoreFromHistory() {
    // Don't hide the PDF workspace or abandon an open review when going Back.
    const wasDeferred = deferredPop;
    deferredPop = document.body.classList.contains("beta-import-active");
    if (deferredPop) return;
    const view = viewFromHistory();
    if (!sections.get(view)?.classList.contains("hidden")) return;
    const tab = tabByView.get(view);
    tab?.click();
    // The modal returned focus to its opener, which is now in a hidden view.
    if (wasDeferred) tab?.focus({preventScroll: true});
  }

  function refresh() {
    let currentView;
    for (const tab of tabs) {
      const active = !sections.get(tab.dataset.viewTarget).classList.contains("hidden");
      if (active) {
        tab.setAttribute("aria-current", "page");
        sections.get(tab.dataset.viewTarget).id = "activeView";
        currentView = tab.dataset.viewTarget;
      } else {
        tab.removeAttribute("aria-current");
        sections.get(tab.dataset.viewTarget).removeAttribute("id");
      }
    }
    if (!routing || deferredPop || !currentView || currentView === viewFromHistory()) return;
    // Leave the URL unchanged so the exact pre-cached offline entry still matches.
    history.pushState({...history.state, [viewKey]:currentView}, "");
  }
  for (const section of sections.values()) section.tabIndex = -1;
  const observer = new MutationObserver(() => {
    if (deferredPop && !document.body.classList.contains("beta-import-active")) restoreFromHistory();
    refresh();
  });
  for (const section of sections.values()) observer.observe(section, {attributeFilter: ["class"]});
  observer.observe(document.body, {attributeFilter: ["class"]});
  refresh();
  document.querySelector(".retail-skip").addEventListener("click", event => {
    event.preventDefault();
    document.getElementById("activeView")?.focus();
  });
  // Entry enables this after the shared handlers have bound.
  return () => {
    routing = true;
    window.addEventListener("popstate", restoreFromHistory);
    restoreFromHistory();
  };
}
