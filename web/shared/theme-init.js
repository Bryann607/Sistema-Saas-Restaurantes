// Aplica el tema guardado antes de pintar la página (evita el parpadeo claro→oscuro).
// Va como script externo porque la política de seguridad solo permite scripts del mismo origen.
try { document.documentElement.dataset.theme = localStorage.getItem('adobo_theme') === 'dark' ? 'dark' : 'light'; } catch (e) { document.documentElement.dataset.theme = 'light'; }
