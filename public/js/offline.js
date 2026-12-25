// Saves the whole site on the device with a service worker (sw.js).
// onChange gets "saving", "ready", "later" (the connection broke, so the next page tries again)
// or "no" (the browser doesn't allow it), and "update" when a newer version is waiting.

export async function saveForOffline(onChange) {
  if (!navigator.serviceWorker) return onChange('no');
  let updating = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });

  try {
    const registration = await navigator.serviceWorker.register('sw.js');
    const update = () => {
      updating = true;
      registration.waiting.postMessage('update');
    };
    const watch = (worker) => worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && registration.active) onChange('update', update);
      if (worker.state === 'activated') onChange('ready');
      if (worker.state === 'redundant' && !registration.active) onChange('later');
    });

    onChange(registration.active ? 'ready' : 'saving');
    if (registration.waiting && registration.active) onChange('update', update);
    watch(registration.installing);
    registration.addEventListener('updatefound', () => watch(registration.installing));
    return registration;
  } catch (error) {
    // sw.js itself didn't arrive, or the browser refused.
    return onChange(error instanceof TypeError ? 'later' : 'no');
  }
}
