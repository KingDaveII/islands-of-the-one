/**
 * The login page: one password field, posted as JSON to `api/login` (relative to the base path,
 * like everything in the page). On success the server sets the session cookie and the page goes
 * to the app.
 */
import type { ApiError } from '../shared/types';
import { startGround } from './ground';
import './style.css';

startGround();

const form = document.getElementById('login') as HTMLFormElement | null;
const field = document.getElementById('password') as HTMLInputElement | null;
const problem = document.getElementById('problem');

function show(text: string): void {
  if (problem === null) return;
  problem.textContent = text;
  problem.hidden = false;
}

form?.addEventListener('submit', (event) => {
  event.preventDefault();
  if (field === null) return;
  const button = form.querySelector('button');
  if (button !== null) button.disabled = true;
  void fetch('api/login', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ password: field.value }),
  })
    .then(async (res) => {
      if (res.ok) {
        location.replace('./');
        return;
      }
      const err = (await res.json().catch(() => null)) as Partial<ApiError> | null;
      show(err?.message ?? `HTTP ${res.status}`);
      field.value = '';
      field.focus();
    })
    .catch(() => {
      show('The steering server did not answer.');
    })
    .finally(() => {
      if (button !== null) button.disabled = false;
    });
});
