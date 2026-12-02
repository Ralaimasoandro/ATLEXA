'use strict';

require('dotenv').config();
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const VIP_CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'vip-plans.json'), 'utf8'));
const VIP_TASKS = [
  { id: 1, title: 'Lire les consignes du jour', description: 'Prendre connaissance des règles et informations de démonstration.' },
  { id: 2, title: 'Consulter votre espace VIP', description: 'Vérifier le niveau et les paramètres de votre plan de test.' },
  { id: 3, title: 'Vérifier votre historique', description: 'Consulter les opérations et activités affichées dans votre compte.' },
  { id: 4, title: 'Consulter votre profil', description: 'Vérifier que les informations de votre profil sont à jour.' }
];
const VIP_TIME_ZONE = 'Indian/Antananarivo';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('PORT invalide.');
if (IS_PRODUCTION && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('En production, SESSION_SECRET doit contenir au moins 32 caractères.');
}
if (IS_PRODUCTION && (!process.env.ADMIN_PHONE || !process.env.ADMIN_PASSWORD)) {
  throw new Error('En production, ADMIN_PHONE et ADMIN_PASSWORD doivent être configurés.');
}
if (!IS_PRODUCTION && !process.env.SESSION_SECRET) {
  console.warn('AVERTISSEMENT : SESSION_SECRET de développement temporaire. Configurez .env avant toute mise en ligne.');
}

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) {
  const legacyBackup = path.join(DATA_DIR, 'db.backup-20261202.json');
  const initial = fs.existsSync(legacyBackup) ? JSON.parse(fs.readFileSync(legacyBackup, 'utf8')) : {};
  writeDb({ users: initial.users || [], deposits: initial.deposits || [], withdrawals: initial.withdrawals || [] });
}

function normalizeDb(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Format de base de données invalide.');
  for (const key of ['users', 'deposits', 'withdrawals', 'vipSubscriptions', 'vipTaskCompletions', 'vipSimulationRewards']) {
    if (!Array.isArray(data[key])) data[key] = [];
  }
  return data;
}
function readDb() {
  return normalizeDb(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
}
function writeDb(data) {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(normalizeDb(data), null, 2), { mode: 0o600 });
  fs.renameSync(tmp, DB_FILE);
}
function makeId() { return crypto.randomBytes(12).toString('hex'); }
function cleanUser(user) {
  return {
    id: user.id, name: user.name, phone: user.phone,
    balance: Number(user.balance) || 0,
    bonusBalance: Number(user.bonusBalance) || 0,
    referralCode: user.referralCode || '', createdAt: user.createdAt
  };
}
function validAmount(value, minimum) {
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= minimum && amount <= 100000000 ? amount : null;
}
function localDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VIP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function getActiveVip(data, userId) {
  const now = Date.now();
  return data.vipSubscriptions
    .filter(item => item.userId === userId && item.status === 'active' && new Date(item.endsAt).getTime() > now)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] || null;
}
function buildVipStatus(data, userId) {
  const subscription = getActiveVip(data, userId);
  const simulationTotal = data.vipSimulationRewards
    .filter(item => item.userId === userId)
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  if (!subscription) return { active: false, tasks: [], simulationBalance: simulationTotal, plans: VIP_CONFIG.plans };
  const plan = VIP_CONFIG.plans.find(item => item.level === subscription.level);
  const today = localDayKey();
  const completed = data.vipTaskCompletions.filter(item => item.subscriptionId === subscription.id && item.dayKey === today);
  const completedIds = new Set(completed.map(item => item.taskId));
  const tasks = VIP_TASKS.map(task => ({
    ...task, reward: plan.per_task_gain_ariary, completed: completedIds.has(task.id),
    completedAt: completed.find(item => item.taskId === task.id)?.completedAt || null
  }));
  const started = new Date(subscription.startedAt).getTime();
  const ends = new Date(subscription.endsAt).getTime();
  const daysRemaining = Math.max(0, Math.ceil((ends - Date.now()) / 86400000));
  return {
    active: true, mode: 'simulation', subscription: { ...subscription, activationAmount: plan.activation_amount_ariary,
      dailyReferenceGain: plan.reference_daily_gain_ariary, perTaskGain: plan.per_task_gain_ariary,
      displayedTotal: plan.displayed_total_ariary, daysRemaining, elapsedDays: Math.min(60, Math.max(0, Math.floor((Date.now() - started) / 86400000))) },
    tasks, completedToday: completed.length, tasksPerDay: VIP_CONFIG.tasks_per_day,
    todayReward: completed.reduce((sum, item) => sum + item.amount, 0),
    simulationBalance: simulationTotal, plans: VIP_CONFIG.plans
  };
}
function requireUser(req, res, next) {
  if (!req.session.userId || req.session.isAdmin) return res.status(401).json({ error: 'Connectez-vous d’abord.' });
  next();
}
function requireAdmin(req, res, next) {
  if (req.session.isAdmin !== true) return res.status(403).json({ error: 'Accès administrateur requis.' });
  next();
}
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Trop de tentatives. Réessayez dans 15 minutes.' } });
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Trop de créations de comptes. Réessayez plus tard.' } });

app.disable('x-powered-by');
if (IS_PRODUCTION) app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
  imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], objectSrc: ["'none'"],
  baseUri: ["'self'"], formAction: ["'self'"]
} } }));
app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(session({
  name: 'altexa.sid',
  secret: process.env.SESSION_SECRET || 'DEV-ONLY-' + crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: IS_PRODUCTION, maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], index: 'index.html' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'ALTEXA' }));

app.post('/api/register', registerLimiter, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const phone = String(req.body.phone || '').trim();
    const password = String(req.body.password || '');
    const referralCode = String(req.body.referralCode || '').trim().toUpperCase();
    if (name.length < 2 || name.length > 80 || !/^\d{10}$/.test(phone) || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Nom (2 à 80 caractères), téléphone à 10 chiffres et mot de passe (8 caractères minimum) requis.' });
    }
    let data = readDb();
    if (data.users.some(u => u.phone === phone)) return res.status(409).json({ error: 'Ce numéro est déjà inscrit.' });
    const inviter = referralCode ? data.users.find(u => u.referralCode === referralCode) : null;
    if (referralCode && !inviter) return res.status(400).json({ error: 'Code de parrainage introuvable.' });
    const user = {
      id: makeId(), name, phone, password: await bcrypt.hash(password, 12),
      balance: 0, bonusBalance: 0,
      referralCode: crypto.randomBytes(4).toString('hex').toUpperCase(),
      referredBy: inviter ? inviter.id : null, firstDepositBonusPaid: false,
      createdAt: new Date().toISOString()
    };
    // Re-read after password hashing to avoid duplicate phone registrations on concurrent requests.
    data = readDb();
    if (data.users.some(u => u.phone === phone)) return res.status(409).json({ error: 'Ce numéro est déjà inscrit.' });
    data.users.push(user);
    writeDb(data);
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.userId = user.id;
      req.session.isAdmin = false;
      req.session.save(saveErr => saveErr ? next(saveErr) : res.status(201).json({ user: cleanUser(user) }));
    });
  } catch (err) { next(err); }
});

app.post('/api/login', loginLimiter, async (req, res, next) => {
  try {
    const phone = String(req.body.phone || '').trim();
    const password = String(req.body.password || '');
    const data = readDb();
    const user = data.users.find(u => u.phone === phone);
    if (!user || !user.password || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Numéro ou mot de passe incorrect.' });
    }
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.userId = user.id;
      req.session.isAdmin = false;
      req.session.save(saveErr => saveErr ? next(saveErr) : res.json({ user: cleanUser(user) }));
    });
  } catch (err) { next(err); }
});

app.post('/api/admin/login', loginLimiter, (req, res, next) => {
  // Aucun identifiant administrateur de secours : sans configuration .env,
  // l'accès admin reste fermé au lieu d'exposer un compte par défaut connu.
  const adminPhone = String(process.env.ADMIN_PHONE || '').trim();
  const adminPassword = String(process.env.ADMIN_PASSWORD || '');
  if (!adminPhone || !adminPassword) {
    return res.status(503).json({ error: 'Administration désactivée : configurez ADMIN_PHONE et ADMIN_PASSWORD dans .env.' });
  }
  if (String(req.body.phone || '') !== adminPhone || String(req.body.password || '') !== adminPassword) {
    return res.status(401).json({ error: 'Identifiants administrateur incorrects.' });
  }
  req.session.regenerate(err => {
    if (err) return next(err);
    req.session.isAdmin = true;
    req.session.userId = null;
    req.session.save(saveErr => saveErr ? next(saveErr) : res.json({ ok: true }));
  });
});

app.post('/api/logout', (req, res, next) => {
  req.session.destroy(err => {
    if (err) return next(err);
    res.clearCookie('altexa.sid', { httpOnly: true, sameSite: 'lax', secure: IS_PRODUCTION });
    res.json({ ok: true });
  });
});

app.get('/api/me', requireUser, (req, res) => {
  const data = readDb();
  const user = data.users.find(u => u.id === req.session.userId);
  if (!user) return req.session.destroy(() => res.status(401).json({ error: 'Session expirée. Reconnectez-vous.' }));
  res.json({
    user: cleanUser(user),
    team: data.users.filter(u => u.referredBy === user.id).map(u => ({ name: u.name, createdAt: u.createdAt, level: 'Membre' })),
    referrals: data.users.filter(u => u.id === user.referredBy).map(u => ({ name: u.name, createdAt: u.createdAt })),
    deposits: data.deposits.filter(x => x.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    withdrawals: data.withdrawals.filter(x => x.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    vip: buildVipStatus(data, user.id),
    vipHistory: data.vipSimulationRewards.filter(x => x.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50)
  });
});

app.get('/api/vip/plans', requireUser, (_req, res) => {
  res.json({ plans: VIP_CONFIG.plans, tasksPerDay: VIP_CONFIG.tasks_per_day, durationDays: VIP_CONFIG.duration_days });
});

app.post('/api/vip/activate', requireUser, (req, res) => {
  const level = String(req.body.level || '').toUpperCase();
  const plan = VIP_CONFIG.plans.find(item => item.level === level);
  if (!plan) return res.status(400).json({ error: 'Niveau VIP invalide.' });
  const data = readDb();
  if (getActiveVip(data, req.session.userId)) return res.status(409).json({ error: 'Vous avez déjà un plan VIP de simulation actif.' });
  const now = new Date();
  const subscription = {
    id: makeId(), userId: req.session.userId, level: plan.level, mode: 'simulation',
    status: 'active', startedAt: now.toISOString(), endsAt: new Date(now.getTime() + VIP_CONFIG.duration_days * 86400000).toISOString(),
    activationAmountReference: plan.activation_amount_ariary, createdAt: now.toISOString()
  };
  data.vipSubscriptions.push(subscription);
  writeDb(data);
  res.status(201).json({ ok: true, message: `Plan ${level} activé en simulation. Aucun paiement réel n'a été effectué.`, vip: buildVipStatus(data, req.session.userId) });
});

app.post('/api/vip/tasks/:taskId/complete', requireUser, (req, res) => {
  const taskId = Number(req.params.taskId);
  if (!Number.isInteger(taskId) || !VIP_TASKS.some(task => task.id === taskId)) return res.status(400).json({ error: 'Mission inconnue.' });
  const data = readDb();
  const subscription = getActiveVip(data, req.session.userId);
  if (!subscription) return res.status(409).json({ error: 'Activez d’abord un plan VIP de simulation.' });
  const today = localDayKey();
  const alreadyDone = data.vipTaskCompletions.some(item => item.subscriptionId === subscription.id && item.dayKey === today && item.taskId === taskId);
  if (alreadyDone) return res.status(409).json({ error: 'Cette mission est déjà validée aujourd’hui.' });
  const plan = VIP_CONFIG.plans.find(item => item.level === subscription.level);
  const task = VIP_TASKS.find(item => item.id === taskId);
  const now = new Date().toISOString();
  const completion = { id: makeId(), subscriptionId: subscription.id, userId: req.session.userId,
    taskId, taskTitle: task.title, dayKey: today, amount: plan.per_task_gain_ariary, mode: 'simulation', completedAt: now };
  const reward = { id: makeId(), userId: req.session.userId, subscriptionId: subscription.id,
    level: subscription.level, taskId, amount: plan.per_task_gain_ariary, currency: 'MGA',
    mode: 'simulation', withdrawable: false, createdAt: now };
  data.vipTaskCompletions.push(completion);
  data.vipSimulationRewards.push(reward);
  writeDb(data);
  res.status(201).json({ ok: true, message: `Mission validée en simulation : +${plan.per_task_gain_ariary.toLocaleString('fr-FR')} Ar fictifs.`, vip: buildVipStatus(data, req.session.userId) });
});

app.post('/api/deposits', requireUser, (req, res) => {
  const amount = validAmount(req.body.amount, 3000);
  const sender = String(req.body.sender || '').trim();
  const senderPhone = String(req.body.senderPhone || '').trim();
  const reference = String(req.body.reference || '').trim();
  if (!amount || sender.length < 2 || sender.length > 80 || !/^\d{10}$/.test(senderPhone) || reference.length < 4 || reference.length > 100) {
    return res.status(400).json({ error: 'Vérifiez le montant, le nom, le numéro et la référence SMS.' });
  }
  const data = readDb();
  const duplicate = data.deposits.some(x => x.userId === req.session.userId && x.reference.toLowerCase() === reference.toLowerCase());
  if (duplicate) return res.status(409).json({ error: 'Cette référence de dépôt a déjà été utilisée.' });
  const item = { id: makeId(), userId: req.session.userId, amount, sender, senderPhone, reference, status: 'En attente', createdAt: new Date().toISOString() };
  data.deposits.push(item);
  writeDb(data);
  res.status(201).json({ ok: true, item });
});

app.post('/api/withdrawals', requireUser, (req, res) => {
  const amount = validAmount(req.body.amount, 8000);
  const phone = String(req.body.phone || '').trim();
  if (!amount || !/^\d{10}$/.test(phone)) return res.status(400).json({ error: 'Minimum 8 000 Ar et numéro à 10 chiffres requis.' });
  const data = readDb();
  const user = data.users.find(u => u.id === req.session.userId);
  if (!user) return res.status(401).json({ error: 'Compte introuvable. Reconnectez-vous.' });
  const pending = data.withdrawals.filter(x => x.userId === user.id && x.status === 'En attente').reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
  const available = Math.max(0, (Number(user.balance) || 0) - pending);
  if (amount > available) return res.status(400).json({ error: `Solde disponible insuffisant. Disponible : ${available.toLocaleString('fr-FR')} Ar.` });
  const item = { id: makeId(), userId: user.id, amount, phone, status: 'En attente', createdAt: new Date().toISOString() };
  data.withdrawals.push(item);
  writeDb(data);
  res.status(201).json({ ok: true, item, availableBalance: available - amount });
});

app.get('/api/admin/operations', requireAdmin, (_req, res) => {
  const data = readDb();
  const withMember = list => list.map(x => ({ ...x, member: data.users.find(u => u.id === x.userId)?.name || 'Compte supprimé' })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ deposits: withMember(data.deposits), withdrawals: withMember(data.withdrawals) });
});

app.post('/api/admin/review', requireAdmin, (req, res) => {
  const type = String(req.body.type || '');
  const operationId = String(req.body.operationId || '');
  const decision = String(req.body.decision || '');
  if (!['deposit', 'withdrawal'].includes(type) || !['approve', 'reject'].includes(decision) || !operationId) {
    return res.status(400).json({ error: 'Action invalide.' });
  }
  const data = readDb();
  const list = type === 'deposit' ? data.deposits : data.withdrawals;
  const op = list.find(x => x.id === operationId);
  if (!op || op.status !== 'En attente') return res.status(404).json({ error: 'Opération introuvable ou déjà traitée.' });
  const user = data.users.find(u => u.id === op.userId);
  if (decision === 'approve' && !user) return res.status(409).json({ error: 'Utilisateur associé introuvable. Opération non modifiée.' });
  const amount = Number(op.amount);
  if (decision === 'approve' && (!Number.isSafeInteger(amount) || amount <= 0)) return res.status(409).json({ error: 'Montant de l’opération invalide.' });
  if (decision === 'approve' && type === 'deposit') {
    user.balance = (Number(user.balance) || 0) + amount;
    op.status = 'Validé';
    if (!user.firstDepositBonusPaid) {
      const bonus = Math.floor(amount * 0.10);
      user.bonusBalance = (Number(user.bonusBalance) || 0) + bonus;
      user.firstDepositBonusPaid = true;
      op.firstDepositBonus = bonus;
    }
  } else if (decision === 'approve' && type === 'withdrawal') {
    const pendingOther = data.withdrawals.filter(x => x.userId === user.id && x.id !== op.id && x.status === 'En attente').reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
    const available = (Number(user.balance) || 0) - pendingOther;
    if (available < amount) return res.status(409).json({ error: 'Solde disponible insuffisant pour valider ce retrait.' });
    user.balance = (Number(user.balance) || 0) - amount;
    op.status = 'Validé';
  } else {
    op.status = 'Refusé';
  }
  op.reviewedAt = new Date().toISOString();
  op.reviewedDecision = decision;
  writeDb(data);
  res.json({ ok: true, status: op.status });
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Route introuvable.' });
  res.status(404).send('Page introuvable.');
});
app.use((err, _req, res, _next) => {
  console.error('Erreur serveur :', err.message);
  res.status(500).json({ error: 'Erreur interne du serveur. Réessayez.' });
});

app.listen(PORT, '0.0.0.0', () => console.log(`ALTEXA prêt : http://127.0.0.1:${PORT}`));
