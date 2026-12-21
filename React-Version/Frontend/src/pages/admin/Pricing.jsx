import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  createPricingRule,
  deletePricingRule,
  getHubs,
  getPricingRules,
  updatePricingRule,
} from '../../services/adminServices';
import { getAllVehicles } from '../../services/vehicleServices';
import { getBookingQuote } from '../../services/bookingServices';
import { addDaysToUtcDateInput, formatINR, formatUTCDate, toUtcDateInputValue } from '../../utils/formatters';

const CATEGORIES = ['', 'SUV', 'Sedan', 'Hatchback', 'Luxury', 'Electric', 'Electric SUV', 'MPV'];

const EMPTY_FORM = {
  name: '',
  ruleType: 'hub',
  adjustmentPercent: '15',
  hub: '',
  category: '',
  minDays: '7',
  minUtilizationPercent: '75',
  startDate: toUtcDateInputValue(),
  endDate: addDaysToUtcDateInput(toUtcDateInputValue(), 7),
};

export default function Pricing() {
  const [rules, setRules] = useState([]);
  const [hubs, setHubs] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [simVehicleId, setSimVehicleId] = useState('');
  const [simHub, setSimHub] = useState('');
  const [simPickup, setSimPickup] = useState(() => addDaysToUtcDateInput(toUtcDateInputValue(), 1));
  const [simReturn, setSimReturn] = useState(() => addDaysToUtcDateInput(toUtcDateInputValue(), 4));
  const [simQuote, setSimQuote] = useState(null);
  const [simLoading, setSimLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rulesRes, hubsRes, vehiclesRes] = await Promise.all([
        getPricingRules(),
        getHubs(false),
        getAllVehicles(),
      ]);
      const loadedHubs = hubsRes?.hubs || [];
      const loadedVehicles = vehiclesRes?.vehicles || [];
      setRules(rulesRes?.rules || []);
      setHubs(loadedHubs);
      setVehicles(loadedVehicles);
      setForm((prev) => ({
        ...prev,
        hub: prev.hub || loadedHubs[0]?.name || '',
      }));
      setSimVehicleId((prev) => prev || loadedVehicles[0]?._id || '');
      setSimHub((prev) => prev || loadedHubs[0]?.name || '');
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load dynamic pricing rules');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [rulesRes, hubsRes, vehiclesRes] = await Promise.all([
          getPricingRules(),
          getHubs(false),
          getAllVehicles(),
        ]);
        if (!active) return;
        const loadedHubs = hubsRes?.hubs || [];
        const loadedVehicles = vehiclesRes?.vehicles || [];
        setRules(rulesRes?.rules || []);
        setHubs(loadedHubs);
        setVehicles(loadedVehicles);
        setForm((prev) => ({
          ...prev,
          hub: prev.hub || loadedHubs[0]?.name || '',
        }));
        setSimVehicleId((prev) => prev || loadedVehicles[0]?._id || '');
        setSimHub((prev) => prev || loadedHubs[0]?.name || '');
      } catch (err) {
        if (active) setError(err?.response?.data?.message || 'Failed to load dynamic pricing rules');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleCreateRule = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        name: form.name.trim(),
        ruleType: form.ruleType,
        adjustmentPercent: Number(form.adjustmentPercent),
        category: form.category,
        hub: form.ruleType === 'hub' ? form.hub : form.hub || '',
        ...(form.ruleType === 'duration' ? { minDays: Number(form.minDays) || 1 } : {}),
        ...(form.ruleType === 'demand'
          ? { minUtilizationPercent: Number(form.minUtilizationPercent) || 75 }
          : {}),
        ...(form.ruleType === 'seasonal'
          ? { startDate: form.startDate, endDate: form.endDate }
          : {}),
        isActive: true,
      };
      const res = await createPricingRule(payload);
      setNotice(`Pricing rule "${res.rule?.name}" created.`);
      setForm({ ...EMPTY_FORM, hub: hubs[0]?.name || '' });
      await loadData();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to create pricing rule');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRule = async (rule) => {
    setError('');
    setNotice('');
    try {
      await updatePricingRule(rule._id, { isActive: !rule.isActive });
      setNotice(`Rule "${rule.name}" ${rule.isActive ? 'paused' : 'activated'}.`);
      await loadData();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to update rule');
    }
  };

  const handleDeleteRule = async (rule) => {
    setError('');
    setNotice('');
    try {
      await deletePricingRule(rule._id);
      setNotice(`Rule "${rule.name}" deleted.`);
      await loadData();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to delete rule');
    }
  };

  const runSimulation = async () => {
    if (!simVehicleId) return;
    setSimLoading(true);
    setError('');
    try {
      const res = await getBookingQuote({
        vehicleId: simVehicleId,
        pickupDate: simPickup,
        returnDate: simReturn,
        pickupLocation: simHub,
      });
      setSimQuote(res.quote || null);
    } catch (err) {
      setError(err?.response?.data?.message || 'Quote simulation failed');
    } finally {
      setSimLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-[#c59b27]">
            Revenue Management
          </p>
          <h2 className="text-2xl font-extrabold text-[#111315] mt-1">
            Dynamic Pricing & Hub Surge Rules
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Configure hub-wise surge, weekend peaks, seasonal windows, duration discounts, and demand multipliers (clamped 0.75x–1.50x).
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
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

      {/* Create Rule Form */}
      <form
        onSubmit={handleCreateRule}
        className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4 shadow-sm"
      >
        <h3 className="text-sm font-extrabold text-[#111315] flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#c59b27]" /> Create Pricing Rule
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Rule Name *</label>
            <input
              required
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Airport Hub Peak Surge"
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Rule Type *</label>
            <select
              value={form.ruleType}
              onChange={(e) => setForm({ ...form, ruleType: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
            >
              <option value="hub">Hub-Wise Surge / Discount</option>
              <option value="weekend">Weekend Surge (Fri–Sun)</option>
              <option value="seasonal">Seasonal / Holiday Window</option>
              <option value="demand">Fleet Demand Utilization</option>
              <option value="duration">Long-Trip Duration Discount</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Adjustment % (-35 to +60) *
            </label>
            <input
              required
              type="number"
              min={-35}
              max={60}
              value={form.adjustmentPercent}
              onChange={(e) => setForm({ ...form, adjustmentPercent: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              {form.ruleType === 'hub' ? 'Target Hub *' : 'Hub Scope (Optional)'}
            </label>
            <select
              required={form.ruleType === 'hub'}
              value={form.hub}
              onChange={(e) => setForm({ ...form, hub: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
            >
              {form.ruleType !== 'hub' && <option value="">All Hubs</option>}
              {hubs.map((h) => (
                <option key={h._id} value={h.name}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Category Scope (Optional)
            </label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
            >
              <option value="">All Categories</option>
              {CATEGORIES.filter(Boolean).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {form.ruleType === 'duration' && (
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Min Rental Days *</label>
              <input
                type="number"
                min={1}
                value={form.minDays}
                onChange={(e) => setForm({ ...form, minDays: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
          )}

          {form.ruleType === 'demand' && (
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Min Utilization % *
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.minUtilizationPercent}
                onChange={(e) => setForm({ ...form, minUtilizationPercent: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
          )}

          {form.ruleType === 'seasonal' && (
            <>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Start Date *</label>
                <input
                  required
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">End Date *</label>
                <input
                  required
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#111315] hover:bg-[#c59b27] text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4" />}
            Save Pricing Rule
          </button>
        </div>
      </form>

      {/* Live Rate Simulator */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
        <h3 className="text-sm font-extrabold text-[#111315]">Live Quote Simulator</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Vehicle</label>
            <select
              value={simVehicleId}
              onChange={(e) => setSimVehicleId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
            >
              {vehicles.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.name} ({formatINR(v.pricePerDay)}/d)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Pickup Hub</label>
            <select
              value={simHub}
              onChange={(e) => setSimHub(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
            >
              {hubs.map((h) => (
                <option key={h._id} value={h.name}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Pickup</label>
            <input
              type="date"
              value={simPickup}
              onChange={(e) => setSimPickup(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Return</label>
            <input
              type="date"
              value={simReturn}
              onChange={(e) => setSimReturn(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={runSimulation}
            disabled={simLoading || !simVehicleId}
            className="px-4 py-2 rounded-xl bg-[#c59b27] hover:bg-[#b58918] text-white text-xs font-extrabold cursor-pointer"
          >
            {simLoading ? 'Calculating...' : 'Simulate Rate'}
          </button>
        </div>

        {simQuote && (
          <div className="rounded-xl bg-gray-50 border border-gray-200 p-4 text-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-extrabold text-[#111315]">
                Base: {formatINR(simQuote.baseDailyRate)}/day → Dynamic:{' '}
                <span className="text-[#b58918]">{formatINR(simQuote.dailyRate)}/day</span> (
                {simQuote.dynamicMultiplier}x)
              </p>
              <p className="text-gray-600 mt-0.5">
                {simQuote.dynamicAdjustments?.length > 0
                  ? simQuote.dynamicAdjustments
                      .map((a) => `${a.name}: ${a.percent > 0 ? `+${a.percent}` : a.percent}%`)
                      .join(' · ')
                  : 'No active rules matched'}
              </p>
            </div>
            <p className="font-extrabold text-[#111315]">
              {simQuote.days}d Rental Total: {formatINR(simQuote.rentalTotal)}
            </p>
          </div>
        )}
      </div>

      {/* Rules Table */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-gray-50 text-gray-500 uppercase tracking-wider border-b border-gray-200">
            <tr>
              <th className="px-4 py-3 font-bold">Rule</th>
              <th className="px-4 py-3 font-bold">Type & Condition</th>
              <th className="px-4 py-3 font-bold">Scope</th>
              <th className="px-4 py-3 font-bold">Adjustment</th>
              <th className="px-4 py-3 font-bold">Status</th>
              <th className="px-4 py-3 font-bold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rules.map((r) => (
              <tr key={r._id} className="hover:bg-gray-50/60">
                <td className="px-4 py-3 font-bold text-[#111315]">{r.name}</td>
                <td className="px-4 py-3 text-gray-600">
                  <span className="uppercase font-bold text-[10px] text-[#b58918]">{r.ruleType}</span>
                  {r.ruleType === 'duration' && ` (≥${r.minDays} days)`}
                  {r.ruleType === 'demand' && ` (≥${r.minUtilizationPercent}% booked)`}
                  {r.ruleType === 'seasonal' &&
                    ` (${formatUTCDate(r.startDate)} → ${formatUTCDate(r.endDate)})`}
                </td>
                <td className="px-4 py-3 text-gray-600">
                  {r.hub || 'All Hubs'} · {r.category || 'All Categories'}
                </td>
                <td className="px-4 py-3 font-extrabold">
                  <span className={r.adjustmentPercent >= 0 ? 'text-amber-700' : 'text-emerald-700'}>
                    {r.adjustmentPercent >= 0 ? `+${r.adjustmentPercent}%` : `${r.adjustmentPercent}%`}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-full font-bold ${
                      r.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {r.isActive ? 'Active' : 'Paused'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleToggleRule(r)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 font-bold hover:border-[#c59b27] cursor-pointer"
                  >
                    {r.isActive ? (
                      <>
                        <PauseCircle className="w-3.5 h-3.5" /> Pause
                      </>
                    ) : (
                      <>
                        <PlayCircle className="w-3.5 h-3.5" /> Activate
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(r)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-700 font-bold hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
