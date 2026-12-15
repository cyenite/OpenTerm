// Hands Google's answer from Appwrite on to OpenTerm Charts on this phone. Only the state and the
// one-time token travel, and the address bar forgets them first.
const scheme = 'io.tradescribe.charts';
const appId = 'io.tradescribe.charts';

const params = new URLSearchParams(window.location.search);
const answer = new URLSearchParams();
for (const name of ['google', 'userId', 'secret']) {
  const value = params.get(name);
  if (value) answer.set(name, value);
}
window.history.replaceState(null, '', window.location.pathname);

// On Android the intent names the app's package, so no other app can take the token. The link is
// there for a browser that opens an app only from a tap.
const target = /Android/i.test(navigator.userAgent)
  ? `intent://google?${answer}#Intent;scheme=${scheme};package=${appId};end`
  : `${scheme}://google?${answer}`;
const link = document.getElementById('open');
if (answer.has('google')) {
  link.href = target;
  link.hidden = false;
  window.location.replace(target);
} else {
  document.getElementById('lead').textContent = 'There is no sign-in to finish here. Start again from OpenTerm Charts.';
}
