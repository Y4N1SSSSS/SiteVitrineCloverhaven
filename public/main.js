// Formulaire de contact : envoi sans recharger la page, erreurs affichées sous chaque champ.
// Sans JavaScript, le formulaire fonctionne quand même (envoi classique, page de remerciement).
const form = document.getElementById('contact-form');

if (form) {
  const status = document.getElementById('form-status');
  const button = form.querySelector('button[type="submit"]');
  const fields = ['name', 'email', 'subject', 'message', 'consent'];

  const setError = (name, text) => {
    const input = form.elements.namedItem(name);
    const slot = document.getElementById(`${name}-error`);
    if (slot) slot.textContent = text ?? '';
    if (input instanceof HTMLElement) input.setAttribute('aria-invalid', text ? 'true' : 'false');
  };

  const setStatus = (text, tone) => {
    status.textContent = text;
    status.className = `form-status ${tone ?? ''}`;
  };

  // Mêmes règles que le serveur (qui reste seul juge) : un retour immédiat, sans aller-retour.
  const check = (data) => {
    const errors = {};
    if (!data.name.trim()) errors.name = 'Indiquez votre nom ou un pseudo.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()))
      errors.email = 'Cette adresse e-mail ne semble pas valide.';
    if (data.message.trim().length < 10)
      errors.message = 'Votre message est un peu court (10 caractères au moins).';
    if (!data.consent) errors.consent = 'Cochez la case pour que nous puissions vous répondre.';
    return errors;
  };

  // Retour d'un envoi classique (sans JavaScript) qui a échoué.
  if (new URLSearchParams(location.search).get('envoi') === 'erreur')
    setStatus('Le message n’a pas pu être envoyé : vérifiez les champs puis réessayez.', 'ko');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = {
      name: form.elements.name.value,
      email: form.elements.email.value,
      subject: form.elements.subject.value,
      message: form.elements.message.value,
      consent: form.elements.consent.checked,
      website: form.elements.website.value,
    };
    const errors = check(data);
    for (const f of fields) setError(f, errors[f]);
    const first = fields.find((f) => errors[f]);
    if (first) {
      form.elements[first].focus();
      setStatus('', '');
      return;
    }

    button.disabled = true;
    setStatus('Envoi en cours…', '');
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) {
        form.reset();
        setStatus('Merci ! Votre message est bien arrivé, nous vous répondrons vite. 🍀', 'ok');
        return;
      }
      for (const f of fields) setError(f, body.errors?.[f]);
      setStatus(body.error ?? 'Le message n’a pas pu être envoyé : vérifiez les champs.', 'ko');
    } catch {
      setStatus('Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.', 'ko');
    } finally {
      button.disabled = false;
    }
  });
}
