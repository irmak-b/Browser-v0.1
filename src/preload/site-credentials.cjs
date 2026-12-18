const { ipcRenderer } = require('electron');

// Isolated world only. Site scripts receive no bridge or browser commands.
if (process.isMainFrame && location.protocol === 'https:') {
  document.addEventListener('submit', event => {
    if (!event.isTrusted || !navigator.userActivation.isActive) return;
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.method !== 'post' || (form.target && form.target !== '_self')
      || new URL(form.action, location.href).origin !== location.origin || event.submitter?.hasAttribute('formaction')
      || event.submitter?.hasAttribute('formmethod') || event.submitter?.hasAttribute('formtarget')) return;
    const fields = Array.from(form.elements).filter(input => input instanceof HTMLInputElement);
    const passwords = fields.filter(input => input.type === 'password');
    const usablePasswords = passwords.filter(usable);
    const currentPassword = passwords.length === 1 && usablePasswords.length === 1
      && usablePasswords[0].autocomplete.split(/\s+/).includes('current-password');
    const newPasswords = usablePasswords.filter(input => input.autocomplete.split(/\s+/).includes('new-password'));
    const signup = newPasswords.length > 0 && newPasswords.length === usablePasswords.length
      && newPasswords.every(input => input.value === newPasswords[0].value);
    const password = currentPassword ? usablePasswords[0] : signup ? newPasswords[0] : undefined;
    if (!password || !password.value || password.value.length > 1024) return;
    const username = fields.find(input => usable(input) && input.autocomplete.split(/\s+/).includes('username'))
      ?? fields.find(input => usable(input) && (input.type === 'email' || /^(?:user(?:name)?|email|login)$/i.test(input.name)));
    if (!username || !username.value.trim() || username.value.trim().length > 254) return;
    ipcRenderer.send('site:credential-submitted', {
      action: new URL(form.action).href,
      username: username.value.trim(),
      password: password.value,
      flow: signup ? 'signup' : 'login',
    });
  }, true);
}

function usable(input) {
  return !!input && !input.disabled && !input.readOnly && input.getClientRects().length > 0 && getComputedStyle(input).visibility === 'visible';
}
