// En-têtes de sécurité, communs au serveur local, à la fonction du formulaire et à vercel.json
// (un test vérifie qu'ils restent identiques) : rien d'extérieur n'est chargé, aucun cookie,
// pas d'intégration du site dans une iframe.
export const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
