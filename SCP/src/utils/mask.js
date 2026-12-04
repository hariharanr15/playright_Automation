// Masks an e-mail address (or any account name) for logs and reports: "ab***@domain.com".
function maskEmail(value) {
  const [user, domain] = String(value || '').split('@');
  return domain ? `${user.slice(0, 2)}***@${domain}` : (value ? `${String(value).slice(0, 2)}***` : 'not configured');
}

module.exports = { maskEmail };
