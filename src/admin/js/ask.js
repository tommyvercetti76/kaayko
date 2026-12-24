/**
 * The one way Kortex asks a question. Browser pop-ups (confirm, prompt, alert) are not
 * used: they block the page, cannot say which field is wrong, and look like an error.
 *
 *   await askYes('Hide this lake?', { body, ok: 'Hide', danger: true })     → true | false
 *   await askText('Why?', { label, required, min })                         → string | null
 *   await askForm({ title, body, ok, fields: [{ name, label, type, … }] })  → { name: value } | null
 *
 * Cancel, Escape and a press outside all mean no. A press outside never throws typed words away.
 */
import { escapeHtml as esc } from './utils.js';

const control = (f) => {
  const at = `name="${esc(f.name)}" id="ask-${esc(f.name)}"${f.hint ? ` aria-describedby="ask-${esc(f.name)}-hint"` : ''}`;
  const v = f.value ?? '';
  if (f.type === 'area') return `<textarea ${at} rows="3"${f.max ? ` maxlength="${f.max}"` : ''}>${esc(String(v))}</textarea>`;
  if (f.type === 'select') return `<select ${at}>${f.options.map(([val, label]) => `<option value="${esc(val)}"${val === v ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
  return `<input ${at} type="${f.type || 'text'}" value="${esc(String(v))}" autocomplete="off"${f.type === 'number' ? ` min="${f.min}" max="${f.max}" step="1"` : f.max ? ` maxlength="${f.max}"` : ''}>`;
};
const row = (f) => (f.type === 'check'
  ? `<label class="ask-check"><input type="checkbox" name="${esc(f.name)}"${f.value ? ' checked' : ''}><span>${esc(f.label)}</span></label>`
  : `<div class="ask-field"><label for="ask-${esc(f.name)}">${esc(f.label)}</label>${control(f)}${f.hint ? `<small id="ask-${esc(f.name)}-hint">${esc(f.hint)}</small>` : ''}<small class="ask-bad" role="alert" data-bad="${esc(f.name)}"></small></div>`);

/** What is wrong with a field, or ''. A `check` may be async (is this address free?). */
async function wrong(f, v) {
  if (f.type === 'number') return Number.isInteger(v) && v >= f.min && v <= f.max ? '' : `Enter a whole number from ${f.min} to ${f.max}.`;
  if (typeof v === 'string' && f.required && v.length < (f.least || 1)) return v ? `Write at least ${f.least} characters.` : 'This is needed.';
  return f.check ? (await f.check(v)) || '' : '';
}

export function askForm({ title, body = '', ok = 'Continue', danger = false, fields = [] }) {
  const back = document.activeElement;
  const d = document.createElement('dialog');
  d.className = 'ask';
  d.setAttribute('aria-labelledby', 'ask-title');
  d.innerHTML = `<form method="dialog" novalidate><h2 id="ask-title">${esc(title)}</h2>${String(body).split('\n').filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('')}${fields.map(row).join('')}
    <div class="ask-acts"><button type="button" class="btn btn-secondary" data-no>Cancel</button><button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}">${esc(ok)}</button></div></form>`;
  document.body.append(d);
  return new Promise((done) => {
    let out = null;
    const form = d.querySelector('form'), yes = d.querySelector('[type=submit]');
    d.addEventListener('close', () => { d.remove(); if (back?.isConnected) back.focus({ preventScroll: true }); done(out); });
    d.querySelector('[data-no]').addEventListener('click', () => d.close());
    let downOutside = false;
    d.addEventListener('pointerdown', (e) => { downOutside = e.target === d; });
    d.addEventListener('click', (e) => { if (e.target === d && downOutside && !fields.length) d.close(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (yes.disabled) return;
      const values = {}; let first = null;
      yes.disabled = true;
      try {
        for (const f of fields) {
          const el = form.elements[f.name];
          values[f.name] = f.type === 'check' ? el.checked : f.type === 'number' ? Number(el.value) : el.value.trim();
          const why = await wrong(f, values[f.name]);
          const bad = d.querySelector(`[data-bad="${f.name}"]`);
          if (bad) bad.textContent = why;
          if (why && !first) first = el;
        }
      } catch (err) { first = form.elements[fields[0].name]; d.querySelector('.ask-bad').textContent = `Could not check: ${err.message}`; }
      yes.disabled = false;
      if (first) { first.focus(); return; }
      out = values; d.close();
    });
    d.showModal();
    // A question that destroys something starts on Cancel, so Return cannot do it by accident.
    (fields.length ? form.elements[fields[0].name] : danger ? d.querySelector('[data-no]') : yes).focus();
  });
}

export const askYes = async (title, opts = {}) => (await askForm({ title, ...opts })) !== null;

export async function askText(title, { label = 'Reason', value = '', required = false, least, max = 500, hint, type = 'area', check, ...opts } = {}) {
  const out = await askForm({ title, ...opts, fields: [{ name: 'text', label, value, required, least, max, hint, type, check }] });
  return out ? out.text : null;
}
