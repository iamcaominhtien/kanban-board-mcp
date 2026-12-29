// Changes a text each second, so that typing is tried beside a window that keeps painting.

const started = Date.now();
setInterval(() => {
  const seconds = Math.round((Date.now() - started) / 1000);
  document.getElementById('seconds').textContent = `Here for ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
}, 1000);
