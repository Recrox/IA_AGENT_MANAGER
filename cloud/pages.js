const page = (title, body) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="icon" href="data:,"><style>
:root { font: 16px/1.45 Bahnschrift, "DIN Alternate", "Segoe UI", sans-serif; color: #edf3f3; background: #0d1a20; color-scheme: dark; }
* { box-sizing: border-box; margin: 0; }
body { min-height: 100vh; display: grid; place-items: center; padding: 20px; }
main { width: min(420px, 100%); display: grid; gap: 16px; border-top: 2px solid #5fd9cb; padding-top: 24px; }
h1 { font-size: 34px; line-height: 1.15; }
p { color: #9fb6bd; }
form { display: grid; gap: 16px; }
label { display: grid; gap: 5px; }
input { font: inherit; width: 100%; color: inherit; background: #162a32; border: 1px solid #2c4650; padding: 10px 12px; }
button { font: inherit; font-weight: 600; justify-self: start; color: #0d1a20; background: #5fd9cb; border: 0; padding: 10px 18px; cursor: pointer; }
button:hover { background: #8be8dd; }
button:disabled { opacity: .5; cursor: default; }
input:focus-visible, button:focus-visible { outline: 2px solid #5fd9cb; outline-offset: 2px; }
#error { color: #ff9d8f; min-height: 24px; }
</style></head><body><main>${body}</main></body></html>`;

export const LOGIN = page('Bureau des agents', `<h1>Bureau des agents</h1>
<form><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required autofocus maxlength="200"></label>
<p id="error" role="alert"></p><button>Entrer</button></form>
<script>
const form = document.querySelector('form'), error = document.querySelector('#error'), button = document.querySelector('button');
form.onsubmit = async (event) => {
  event.preventDefault();
  button.disabled = true;
  error.textContent = '';
  try {
    const response = await fetch('/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: form.password.value }) });
    if (response.ok) return location.replace('/');
    error.textContent = (await response.json()).error;
  } catch { error.textContent = 'Connexion impossible, réessayez.'; }
  button.disabled = false;
};
</script>`);

export const OFFLINE = page('Bureau fermé', `<h1>Bureau fermé</h1><p>Mot de passe accepté, mais le PC où vivent vos agents n'est pas relié. Lancez « npm start » dans le dossier du projet ; s'il tourne déjà depuis avant une mise à jour, arrêtez-le avec Ctrl+C et relancez-le. Cette page s'ouvrira toute seule.</p>
<script>setInterval(() => fetch('/', { headers: { accept: '*/*' } }).then((r) => r.ok && location.reload(), () => {}), 5000);</script>`);
