'use strict';
const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
let messageTimer;
function msg(text) {
  const element = $('#message');
  element.textContent = text;
  element.style.display = 'block';
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { element.style.display = 'none'; }, 3500);
}
async function api(url, body) {
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Erreur');
  return data;
}
async function load() {
  try {
    const data = await api('/api/admin/operations');
    $('#adminLogin').classList.add('hidden');
    $('#adminPanel').classList.remove('hidden');
    render('#deposits', data.deposits || [], 'deposit');
    render('#withdrawals', data.withdrawals || [], 'withdrawal');
  } catch (error) {
    $('#adminLogin').classList.remove('hidden');
    $('#adminPanel').classList.add('hidden');
    if (error.message !== 'Accès administrateur requis.') msg(error.message);
  }
}
function render(selector, items, type) {
  $(selector).innerHTML = items.length ? items.map(item => `
    <div class="entry" style="margin:8px 0;display:block">
      <b>${escapeHtml(item.member)}</b> · ${escapeHtml(Number(item.amount || 0).toLocaleString('fr-FR'))} Ar<br>
      <small>${type === 'deposit'
        ? `Expéditeur : ${escapeHtml(item.sender)} · ${escapeHtml(item.senderPhone)} · Réf. : ${escapeHtml(item.reference)}`
        : `Téléphone de réception : ${escapeHtml(item.phone)}`}</small><br>
      <span class="status">${escapeHtml(item.status)}</span>
      ${item.status === 'En attente' ? `<div style="display:flex;gap:8px;margin-top:10px"><button class="primary" data-id="${escapeHtml(item.id)}" data-type="${type}" data-decision="approve">Valider</button><button class="ghost" data-id="${escapeHtml(item.id)}" data-type="${type}" data-decision="reject">Refuser</button></div>` : ''}
    </div>`).join('') : 'Aucune opération.';
}
$('#loginAdmin').addEventListener('submit', async event => {
  event.preventDefault();
  try { await api('/api/admin/login', Object.fromEntries(new FormData(event.currentTarget).entries())); event.currentTarget.reset(); await load(); }
  catch (error) { msg(error.message); }
});
document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-id]');
  if (!button) return;
  button.disabled = true;
  try {
    await api('/api/admin/review', { type: button.dataset.type, operationId: button.dataset.id, decision: button.dataset.decision });
    msg('Opération mise à jour.');
    await load();
  } catch (error) { msg(error.message); button.disabled = false; }
});
load();
