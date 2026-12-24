// A new version waits as long as any tab or window of the app is open, and a
// reload does not change that. Tell the user, and switch on their tap.
export function installUpdateNotice() {
  const workers = navigator.serviceWorker;
  if (!workers) return;
  const notice = document.getElementById("retailUpdate");
  const button = document.getElementById("retailUpdateNow");
  const hadController = !!workers.controller;
  let waiting = null, reloading = false;

  const show = worker => {
    waiting = worker;
    notice.hidden = false;
  };
  button.addEventListener("click", () => {
    reloading = true;
    button.disabled = true;
    // A worker that another tab already switched on needs only the reload.
    if (waiting?.state === "installed") waiting.postMessage("retail-update");
    else location.reload();
  });
  workers.addEventListener("controllerchange", () => {
    if (reloading) location.reload();
    // Another tab switched the version. An open review here must not vanish.
    else if (hadController) show(null);
  });

  workers.ready.then(registration => {
    const follow = worker => worker?.addEventListener("statechange", () => {
      if (worker.state === "installed" && registration.active) show(worker);
    });
    if (registration.waiting) show(registration.waiting);
    follow(registration.installing);
    registration.addEventListener("updatefound", () => follow(registration.installing));
    // An installed app can stay open for days without a page load.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") registration.update().catch(() => {});
    });
  });
}
