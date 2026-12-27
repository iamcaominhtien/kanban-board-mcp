// Changes a text each second, so that typing is tried beside a window that keeps painting.

const started = Date.now();
setInterval(() => {
  document.getElementById('seconds').textContent = `Here for ${Math.round((Date.now() - started) / 1000)} seconds`;
}, 1000);
