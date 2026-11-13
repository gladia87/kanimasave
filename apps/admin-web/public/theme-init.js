// Tema antes de pintar: oscuro por defecto (KanimaSave); preferencia del usuario en localStorage.
(function () {
  try {
    var m = localStorage.getItem('kt-theme') || 'dark';
    if (m === 'system') m = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(m);
  } catch (e) {}
})();
