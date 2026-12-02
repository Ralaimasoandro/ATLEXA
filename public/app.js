'use strict';
const $ = selector => document.querySelector(selector);
const money = value => (Number(value) || 0).toLocaleString('fr-FR') + ' Ar';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
let messageTimer;
function message(text) {
  const element = $('#message');
  element.textContent = text;
  element.style.display = 'block';
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { element.style.display = 'none'; }, 4000);
}
async function api(url, body) {
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Une erreur est survenue.');
  return data;
}
const formData = form => Object.fromEntries(new FormData(form).entries());

document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(item => item.classList.toggle('active', item === button));
  $('#login').classList.toggle('hidden', button.dataset.tab !== 'login');
  $('#register').classList.toggle('hidden', button.dataset.tab !== 'register');
}));
function showPage(name) {
  document.querySelectorAll('.page').forEach(page => page.classList.toggle('hidden', page.id !== 'page-' + name));
  document.querySelectorAll('.navbtn').forEach(button => button.classList.toggle('active', button.dataset.page === name));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelectorAll('.navbtn').forEach(button => button.addEventListener('click', () => showPage(button.dataset.page)));
document.querySelectorAll('[data-page]').forEach(button => {
  if (!button.classList.contains('navbtn')) button.addEventListener('click', () => showPage(button.dataset.page));
});
document.querySelectorAll('[data-jump]').forEach(button => button.addEventListener('click', () => {
  showPage('home');
  setTimeout(() => document.getElementById(button.dataset.jump)?.scrollIntoView({ behavior: 'smooth' }), 80);
}));

function renderVip(vip, vipHistory = []) {
  const activation = $('#vipActivation');
  const summary = $('#vipActiveSummary');
  const missionStatus = $('#missionStatus');
  const missionList = $('#missionList');
  const history = $('#vipRewardHistory');
  const plans = vip?.plans || [];
  if (activation) {
    activation.innerHTML = plans.map(plan => `<div class="vip-plan-option"><div><b>${escapeHtml(plan.level)}</b><small>${escapeHtml(money(plan.activation_amount_ariary))} · ${escapeHtml(money(plan.per_task_gain_ariary))}/mission</small></div><button type="button" data-activate-vip="${escapeHtml(plan.level)}" ${vip?.active ? 'disabled' : ''}>Tester</button></div>`).join('');
    activation.querySelectorAll('[data-activate-vip]').forEach(button => button.addEventListener('click', async () => {
      button.disabled = true;
      try { const result = await api('/api/vip/activate', { level: button.dataset.activateVip }); message(result.message); await refresh(); }
      catch (error) { message(error.message); button.disabled = false; }
    }));
  }
  if (!vip?.active) {
    if (summary) summary.textContent = 'Aucun plan de simulation actif. Choisissez un niveau ci-dessus pour tester les missions.';
    if (missionStatus) missionStatus.textContent = 'Aucun plan de simulation actif. Ouvrez l’espace VIP et choisissez « Tester » sur un niveau.';
    if (missionList) missionList.innerHTML = '';
  } else {
    const sub = vip.subscription;
    if (summary) summary.innerHTML = `<b>Plan ${escapeHtml(sub.level)} actif · simulation</b><br>Durée restante : ${escapeHtml(sub.daysRemaining)} jour(s) · Progression : ${escapeHtml(sub.elapsedDays)}/60 jours<br>Récompenses simulées : <span class="sim-balance">${escapeHtml(money(vip.simulationBalance))}</span><div class="vip-progress"><span style="width:${Math.min(100, sub.elapsedDays / 60 * 100)}%"></span></div><small>Les crédits sont fictifs et non retirables.</small>`;
    if (missionStatus) missionStatus.innerHTML = `<span class="simulation-tag">MODE SIMULATION</span><br>Plan ${escapeHtml(sub.level)} · ${escapeHtml(vip.completedToday)}/${escapeHtml(vip.tasksPerDay)} missions terminées aujourd’hui · Récompense simulée du jour : <b>${escapeHtml(money(vip.todayReward))}</b>`;
    if (missionList) missionList.innerHTML = vip.tasks.map(task => `<div class="mission-card ${task.completed ? 'done' : ''}"><span class="mission-icon">${task.completed ? '✓' : '▣'}</span><div><b>${escapeHtml(task.title)}</b><small>${escapeHtml(task.description)}<br>Récompense de test : ${escapeHtml(money(task.reward))}</small></div><button type="button" class="mission-action" data-complete-task="${task.id}" ${task.completed ? 'disabled' : ''}>${task.completed ? 'Terminée' : 'Valider en test'}</button></div>`).join('');
    missionList?.querySelectorAll('[data-complete-task]').forEach(button => button.addEventListener('click', async () => {
      button.disabled = true;
      try { const result = await api(`/api/vip/tasks/${button.dataset.completeTask}/complete`, {}); message(result.message); await refresh(); }
      catch (error) { message(error.message); button.disabled = false; }
    }));
  }
  if (history) history.innerHTML = vipHistory.length ? vipHistory.map(item => `<div class="entry"><span><b>Mission ${escapeHtml(item.taskId)} · ${escapeHtml(item.level)}</b><br><small>${escapeHtml(new Date(item.createdAt).toLocaleString('fr-FR'))} · Simulation</small></span><span class="sim-balance">+${escapeHtml(money(item.amount))}</span></div>`).join('') : 'Aucune récompense de simulation.';
}

function renderHistory(deposits, withdrawals) {
  const entries = [
    ...deposits.map(item => ({ ...item, type: 'Dépôt' })),
    ...withdrawals.map(item => ({ ...item, type: 'Retrait' }))
  ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  $('#history').innerHTML = entries.length ? entries.map(item => `
    <div class="entry"><span><b>${escapeHtml(item.type)}</b><br>${escapeHtml(new Date(item.createdAt).toLocaleString('fr-FR'))}${item.firstDepositBonus ? `<br><small>Bonus attribué : ${escapeHtml(money(item.firstDepositBonus))}</small>` : ''}</span>
    <span>${escapeHtml(money(item.amount))}<br><span class="status">${escapeHtml(item.status)}</span></span></div>`).join('') : 'Aucune opération pour le moment.';
}
async function refresh() {
  try {
    const data = await api('/api/me');
    $('#auth').classList.add('hidden');
    $('#dashboard').classList.remove('hidden');
    const user = data.user;
    $('#memberName').textContent = user.name;
    $('#balance').textContent = money(user.balance);
    $('#bonusBalance').textContent = money(user.bonusBalance);
    $('#referralCode').textContent = user.referralCode || '—';
    $('#profileCode').textContent = user.referralCode || '—';
    $('#profileName').textContent = user.name;
    $('#profilePhone').textContent = user.phone;
    $('#profileDate').textContent = user.createdAt ? new Date(user.createdAt).toLocaleDateString('fr-FR') : '—';
    renderHistory(data.deposits || [], data.withdrawals || []);
    renderVip(data.vip || {}, data.vipHistory || []);
    $('#teamList').innerHTML = data.team?.length ? data.team.map(member => `<div class="entry"><span><b>${escapeHtml(member.name)}</b><br><small>Inscrit le ${escapeHtml(new Date(member.createdAt).toLocaleDateString('fr-FR'))}</small></span><span class="tag">MEMBRE</span></div>`).join('') : 'Aucun membre parrainé pour le moment.';
    $('#refHistory').innerHTML = data.referrals?.length ? data.referrals.map(member => `<div class="entry"><b>Parrain : ${escapeHtml(member.name)}</b><span>${escapeHtml(new Date(member.createdAt).toLocaleDateString('fr-FR'))}</span></div>`).join('') : 'Aucun parrain enregistré.';
  } catch (_error) {
    $('#auth').classList.remove('hidden');
    $('#dashboard').classList.add('hidden');
  }
}
$('#login').addEventListener('submit', async event => {
  event.preventDefault();
  try { await api('/api/login', formData(event.currentTarget)); event.currentTarget.reset(); await refresh(); }
  catch (error) { message(error.message); }
});
$('#register').addEventListener('submit', async event => {
  event.preventDefault();
  try { await api('/api/register', formData(event.currentTarget)); event.currentTarget.reset(); await refresh(); message('Compte créé. Bienvenue sur ALTEXA.'); }
  catch (error) { message(error.message); }
});
$('#depositForm').addEventListener('submit', async event => {
  event.preventDefault();
  try { await api('/api/deposits', formData(event.currentTarget)); event.currentTarget.reset(); message('Demande envoyée. Le dépôt sera crédité après vérification manuelle.'); await refresh(); }
  catch (error) { message(error.message); }
});
$('#withdrawForm').addEventListener('submit', async event => {
  event.preventDefault();
  try { await api('/api/withdrawals', formData(event.currentTarget)); event.currentTarget.reset(); message('Demande de retrait envoyée pour vérification.'); await refresh(); }
  catch (error) { message(error.message); }
});
$('#logout').addEventListener('click', async () => {
  try { await api('/api/logout', {}); await refresh(); message('Vous êtes déconnecté.'); }
  catch (error) { message(error.message); }
});
$('#copyCode').addEventListener('click', async () => {
  const code = $('#referralCode').textContent;
  try { await navigator.clipboard.writeText(code); message('Code de parrainage copié.'); }
  catch (_error) { message('Votre code : ' + code); }
});
refresh();
