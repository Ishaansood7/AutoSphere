import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Ticket,
  Users,
  XCircle,
} from 'lucide-react';
import {
  getAdminLoyaltyOverview,
  issueAdminLoyaltyCard,
  updateAdminLoyaltyCard,
} from '../../services/adminServices';
import { formatINR, formatUTCDate } from '../../utils/formatters';

const DEFAULT_EXPIRY = () => {
  const d = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
};

const EMPTY_FORM = {
  title: '',
  code: '',
  description: '',
  rewardType: 'percent',
  value: '10',
  freeAddonId: 'gps',
  assignedUserEmail: '',
  minTier: 'Bronze',
  minSpendInr: '0',
  minDays: '1',
  allowedCategoriesText: '',
  maxDiscountInr: '2500',
  maxUsesTotal: '1',
  maxUsesPerUser: '1',
  expiresAt: DEFAULT_EXPIRY(),
  notes: '',
};

const ADDON_LABELS = {
  gps: 'Advanced GPS Navigation',
  delivery: 'Concierge Doorstep Delivery',
  child_seat: 'Child Safety Seat',
};

function formatRuleSummary(card) {
  const parts = [`Min ${card.minTier}`];
  if (card.minDays > 1) parts.push(`≥${card.minDays} days`);
  if (card.minSpendInr > 0) parts.push(`≥${formatINR(card.minSpendInr)}`);
  if (card.allowedCategories?.length > 0) parts.push(card.allowedCategories.join('/'));
  return parts.join(' · ');
}

function formatRewardBadge(card) {
  if (card.rewardType === 'percent') {
    return `${card.value}% OFF (max ${formatINR(card.maxDiscountInr || 0)})`;
  }
  if (card.rewardType === 'flat') {
    return `${formatINR(card.value)} OFF`;
  }
  return `Free ${ADDON_LABELS[card.freeAddonId] || card.freeAddonId}`;
}

export default function Loyalty() {
  const [overview, setOverview] = useState({
    stats: { totalCards: 0, activeCards: 0, totalRedemptions: 0, totalDiscountInr: 0 },
    cards: [],
    redemptions: [],
    members: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState('cards');

  const [form, setForm] = useState(EMPTY_FORM);
  const [issuing, setIssuing] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminLoyaltyOverview();
      setOverview({
        stats: data.stats || { totalCards: 0, activeCards: 0, totalRedemptions: 0, totalDiscountInr: 0 },
        cards: data.cards || [],
        redemptions: data.redemptions || [],
        members: data.members || [],
      });
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load loyalty overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await getAdminLoyaltyOverview();
        if (!active) return;
        setOverview({
          stats: data.stats || { totalCards: 0, activeCards: 0, totalRedemptions: 0, totalDiscountInr: 0 },
          cards: data.cards || [],
          redemptions: data.redemptions || [],
          members: data.members || [],
        });
      } catch (err) {
        if (active) setError(err?.response?.data?.message || 'Failed to load loyalty overview');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleIssueCard = async (e) => {
    e.preventDefault();
    setIssuing(true);
    setError('');
    setNotice('');
    try {
      const allowedCategories = form.allowedCategoriesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        title: form.title.trim(),
        ...(form.code.trim() ? { code: form.code.trim().toUpperCase() } : {}),
        description: form.description.trim(),
        rewardType: form.rewardType,
        value: form.rewardType === 'free_addon' ? 0 : Number(form.value) || 0,
        freeAddonId: form.rewardType === 'free_addon' ? form.freeAddonId : null,
        ...(form.assignedUserEmail.trim()
          ? { assignedUserEmail: form.assignedUserEmail.trim().toLowerCase() }
          : {}),
        minTier: form.minTier,
        minSpendInr: Number(form.minSpendInr) || 0,
        minDays: Number(form.minDays) || 1,
        allowedCategories,
        maxDiscountInr: Number(form.maxDiscountInr) || 0,
        maxUsesTotal: Number(form.maxUsesTotal) || 1,
        maxUsesPerUser: Number(form.maxUsesPerUser) || 1,
        expiresAt: new Date(`${form.expiresAt}T23:59:59Z`).toISOString(),
        notes: form.notes.trim(),
      };

      const res = await issueAdminLoyaltyCard(payload);
      setNotice(`Loyalty card ${res.card?.code} issued successfully.`);
      setForm({ ...EMPTY_FORM, expiresAt: DEFAULT_EXPIRY() });
      await loadOverview();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to issue loyalty card');
    } finally {
      setIssuing(false);
    }
  };

  const handleStatusChange = async (card, nextStatus) => {
    setUpdatingId(card._id);
    setError('');
    setNotice('');
    try {
      await updateAdminLoyaltyCard(card._id, { status: nextStatus });
      setNotice(`Card ${card.code} updated to ${nextStatus}.`);
      await loadOverview();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to update loyalty card status');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-[#c59b27]">
            Retention & Rewards
          </p>
          <h2 className="text-2xl font-extrabold text-[#111315] mt-1">
            Loyalty Cards & Reward Rules
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Issue personal or tier-locked loyalty cards with server-enforced rules and audit trails.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-gray-200 text-xs font-bold text-[#111315] hover:border-[#c59b27] transition cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Issued Cards</p>
          <p className="text-2xl font-extrabold text-[#111315] mt-1">{overview.stats.totalCards}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Active Cards</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{overview.stats.activeCards}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Redemptions</p>
          <p className="text-2xl font-extrabold text-[#111315] mt-1">{overview.stats.totalRedemptions}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Total Reward Value</p>
          <p className="text-2xl font-extrabold text-[#c59b27] mt-1">
            {formatINR(overview.stats.totalDiscountInr)}
          </p>
        </div>
      </div>

      {/* Issue Loyalty Card Form */}
      <form
        onSubmit={handleIssueCard}
        className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#111315] flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#c59b27]" /> Issue New Loyalty Card / Reward
          </h3>
          <span className="text-[11px] text-gray-400 font-semibold">
            Leave customer email blank for an open tier-eligible card
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Card Title *</label>
            <input
              required
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Gold Member Weekend 15% Off"
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Card Code (Optional)
            </label>
            <input
              type="text"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="Auto-generated if blank"
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm uppercase font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Assign to Customer Email (Optional)
            </label>
            <input
              type="email"
              value={form.assignedUserEmail}
              onChange={(e) => setForm({ ...form, assignedUserEmail: e.target.value })}
              placeholder="customer@example.com (locks card to user)"
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Reward Type *</label>
            <select
              value={form.rewardType}
              onChange={(e) => setForm({ ...form, rewardType: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
            >
              <option value="percent">Percentage Discount (%)</option>
              <option value="flat">Flat Discount (INR)</option>
              <option value="free_addon">Complimentary Add-on</option>
            </select>
          </div>

          {form.rewardType === 'free_addon' ? (
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Complimentary Add-on *
              </label>
              <select
                value={form.freeAddonId}
                onChange={(e) => setForm({ ...form, freeAddonId: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
              >
                <option value="gps">Advanced GPS Navigation</option>
                <option value="delivery">Concierge Doorstep Delivery</option>
                <option value="child_seat">Child Safety Seat</option>
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                {form.rewardType === 'percent' ? 'Discount % (1–50) *' : 'Flat Amount (INR) *'}
              </label>
              <input
                required
                type="number"
                min={1}
                max={form.rewardType === 'percent' ? 50 : 50000}
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Max Discount Cap (INR)
            </label>
            <input
              type="number"
              min={0}
              value={form.maxDiscountInr}
              onChange={(e) => setForm({ ...form, maxDiscountInr: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Minimum Tier</label>
            <select
              value={form.minTier}
              onChange={(e) => setForm({ ...form, minTier: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
            >
              <option value="Bronze">Bronze (All Members)</option>
              <option value="Silver">Silver</option>
              <option value="Gold">Gold</option>
              <option value="Platinum">Platinum</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Min Spend (INR)</label>
            <input
              type="number"
              min={0}
              value={form.minSpendInr}
              onChange={(e) => setForm({ ...form, minSpendInr: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Min Rental Days</label>
            <input
              type="number"
              min={1}
              max={90}
              value={form.minDays}
              onChange={(e) => setForm({ ...form, minDays: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Allowed Categories (comma-separated)
            </label>
            <input
              type="text"
              value={form.allowedCategoriesText}
              onChange={(e) => setForm({ ...form, allowedCategoriesText: e.target.value })}
              placeholder="e.g. SUV, Electric SUV (blank = all)"
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Total Uses</label>
              <input
                type="number"
                min={1}
                value={form.maxUsesTotal}
                onChange={(e) => setForm({ ...form, maxUsesTotal: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Per User</label>
              <input
                type="number"
                min={1}
                value={form.maxUsesPerUser}
                onChange={(e) => setForm({ ...form, maxUsesPerUser: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Expires On *</label>
            <input
              required
              type="date"
              value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>
        </div>

        <div className="flex items-center justify-end pt-2">
          <button
            type="submit"
            disabled={issuing}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#111315] hover:bg-[#c59b27] text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
          >
            {issuing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Award className="w-4 h-4" />}
            Issue Loyalty Card
          </button>
        </div>
      </form>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 pb-2">
        {[
          { id: 'cards', label: `Issued Cards (${overview.cards.length})`, icon: Ticket },
          { id: 'members', label: `Member Tiers (${overview.members.length})`, icon: Users },
          { id: 'redemptions', label: `Redemptions (${overview.redemptions.length})`, icon: Award },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                active
                  ? 'bg-[#111315] text-white'
                  : 'bg-white text-gray-600 border border-gray-200 hover:border-[#c59b27]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'cards' && (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 text-gray-500 uppercase tracking-wider border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 font-bold">Card</th>
                <th className="px-4 py-3 font-bold">Scope</th>
                <th className="px-4 py-3 font-bold">Reward & Rules</th>
                <th className="px-4 py-3 font-bold">Usage</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {overview.cards.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                    No loyalty cards issued yet. Use the form above to issue your first reward card.
                  </td>
                </tr>
              ) : (
                overview.cards.map((card) => (
                  <tr key={card._id} className="hover:bg-gray-50/60">
                    <td className="px-4 py-3">
                      <p className="font-mono font-extrabold text-[#111315]">{card.code}</p>
                      <p className="text-gray-600 font-semibold">{card.title}</p>
                    </td>
                    <td className="px-4 py-3">
                      {card.assignedUser ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold">
                          Personal: {card.assignedUser.email}
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                          Open ({card.minTier}+)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#c59b27]">{formatRewardBadge(card)}</p>
                      <p className="text-gray-500 mt-0.5">{formatRuleSummary(card)}</p>
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#111315]">
                      {card.usedCount} / {card.maxUsesTotal}
                      <p className="text-[11px] text-gray-400 font-normal">
                        Exp {formatUTCDate(card.expiresAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2.5 py-1 rounded-full font-bold ${
                          card.status === 'Active'
                            ? 'bg-emerald-50 text-emerald-700'
                            : card.status === 'Paused'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {card.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {card.status === 'Active' && (
                        <button
                          type="button"
                          disabled={updatingId === card._id}
                          onClick={() => handleStatusChange(card, 'Paused')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-200 text-amber-700 font-bold hover:bg-amber-50 cursor-pointer"
                        >
                          <PauseCircle className="w-3.5 h-3.5" /> Pause
                        </button>
                      )}
                      {card.status === 'Paused' && (
                        <button
                          type="button"
                          disabled={updatingId === card._id}
                          onClick={() => handleStatusChange(card, 'Active')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 text-emerald-700 font-bold hover:bg-emerald-50 cursor-pointer"
                        >
                          <PlayCircle className="w-3.5 h-3.5" /> Activate
                        </button>
                      )}
                      {card.status !== 'Revoked' && (
                        <button
                          type="button"
                          disabled={updatingId === card._id}
                          onClick={() => handleStatusChange(card, 'Revoked')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-700 font-bold hover:bg-red-50 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'members' && (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 text-gray-500 uppercase tracking-wider border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 font-bold">Customer</th>
                <th className="px-4 py-3 font-bold">Tier</th>
                <th className="px-4 py-3 font-bold">Tier Discount</th>
                <th className="px-4 py-3 font-bold">Net Spend</th>
                <th className="px-4 py-3 font-bold">Completed Trips</th>
                <th className="px-4 py-3 font-bold text-right">Quick Issue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {overview.members.map((m) => (
                <tr key={m._id} className="hover:bg-gray-50/60">
                  <td className="px-4 py-3">
                    <p className="font-bold text-[#111315]">{m.name}</p>
                    <p className="text-gray-500">{m.email}</p>
                  </td>
                  <td className="px-4 py-3 font-bold text-[#c59b27]">{m.tier}</td>
                  <td className="px-4 py-3 font-semibold">{m.discountPercent}%</td>
                  <td className="px-4 py-3 font-semibold">{formatINR(m.lifetimeSpendInr)}</td>
                  <td className="px-4 py-3 font-semibold">{m.completedTrips}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({ ...prev, assignedUserEmail: m.email }));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="px-3 py-1 rounded-lg bg-[#111315] text-white font-bold hover:bg-[#c59b27] cursor-pointer"
                    >
                      Issue Card
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'redemptions' && (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 text-gray-500 uppercase tracking-wider border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 font-bold">Code</th>
                <th className="px-4 py-3 font-bold">Customer</th>
                <th className="px-4 py-3 font-bold">Discount</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {overview.redemptions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-gray-400">
                    No loyalty card redemptions recorded yet.
                  </td>
                </tr>
              ) : (
                overview.redemptions.map((r) => (
                  <tr key={r._id} className="hover:bg-gray-50/60">
                    <td className="px-4 py-3 font-mono font-bold text-[#111315]">{r.code}</td>
                    <td className="px-4 py-3">{r.user?.email || '—'}</td>
                    <td className="px-4 py-3 font-bold text-emerald-700">{formatINR(r.discountInr)}</td>
                    <td className="px-4 py-3 font-semibold">{r.status}</td>
                    <td className="px-4 py-3 text-gray-500">{formatUTCDate(r.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
