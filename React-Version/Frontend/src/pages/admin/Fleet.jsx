import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  ImagePlus,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { getAllVehicles } from '../../services/vehicleServices';
import {
  createAdminVehicle,
  deleteAdminVehicle,
  getCatalogBrands,
  getCatalogModels,
  getHubs,
  updateAdminVehicle,
  uploadFleetImage,
} from '../../services/adminServices';
import { formatINR, resolveMediaUrl } from '../../utils/formatters';

const STATUS_STYLES = {
  Available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Maintenance: 'bg-amber-50 text-amber-800 border-amber-200',
  Retired: 'bg-red-50 text-red-700 border-red-200',
};

const EMPTY_FORM = {
  name: '',
  brand: '',
  model: '',
  category: 'Sedan',
  year: new Date().getFullYear(),
  location: 'Ludhiana Hub',
  registrationNumber: '',
  status: 'Available',
  transmission: 'Automatic',
  fuelType: 'Petrol',
  seats: 5,
  pricePerDay: 2500,
  deposit: 5000,
  mileageLimitPerDay: 250,
  extraKmChargeInr: 12,
  mileageRulesText: '',
  image: '',
  qcBaselinePhotos: [],
  description: '',
  featuresText: 'Air Conditioning, ABS, Bluetooth Audio',
};

const VEHICLE_CATEGORIES = [
  'Sedan',
  'SUV',
  'Compact SUV',
  'Hatchback',
  'MPV',
  'Luxury',
  'Electric',
  'Electric SUV',
];

const FALLBACK_HUB_NAMES = ['Ludhiana Hub', 'Chandigarh Lounge', 'Airport Terminal Branch'];

export default function Fleet() {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [catalogBrands, setCatalogBrands] = useState([]);
  const [catalogModels, setCatalogModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [hubs, setHubs] = useState([]);
  const [customBrandMode, setCustomBrandMode] = useState(false);
  const [customModelMode, setCustomModelMode] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadMeta, setUploadMeta] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadVehicles = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAllVehicles();
      setVehicles(data.vehicles || []);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load fleet vehicles');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [vehicleRes, brandsRes, hubsRes] = await Promise.allSettled([
          getAllVehicles(),
          getCatalogBrands(),
          getHubs(false),
        ]);
        if (!active) return;
        if (vehicleRes.status === 'fulfilled') {
          setVehicles(vehicleRes.value?.vehicles || []);
          setError('');
        } else {
          setError(vehicleRes.reason?.response?.data?.message || 'Failed to load fleet vehicles');
        }
        if (brandsRes.status === 'fulfilled') {
          setCatalogBrands(brandsRes.value?.brands || []);
        }
        if (hubsRes.status === 'fulfilled') {
          setHubs(hubsRes.value?.hubs || []);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!modalOpen || customBrandMode || !form.brand) {
      return;
    }
    let active = true;
    (async () => {
      setLoadingModels(true);
      try {
        const data = await getCatalogModels(form.brand);
        if (active) {
          setCatalogModels(data?.models || []);
        }
      } catch {
        if (active) {
          setCatalogModels([]);
        }
      } finally {
        if (active) setLoadingModels(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [modalOpen, customBrandMode, form.brand]);

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (statusFilter !== 'All' && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(v.name || '').toLowerCase().includes(q) ||
        String(v.brand || '').toLowerCase().includes(q) ||
        String(v.model || '').toLowerCase().includes(q) ||
        String(v.category || '').toLowerCase().includes(q) ||
        String(v.registrationNumber || '').toLowerCase().includes(q) ||
        String(v.location || '').toLowerCase().includes(q)
      );
    });
  }, [vehicles, searchQuery, statusFilter]);

  const openCreateModal = () => {
    setEditingVehicle(null);
    setCustomBrandMode(false);
    setCustomModelMode(false);
    setCatalogModels([]);
    setForm({
      ...EMPTY_FORM,
      location: hubs[0]?.name || EMPTY_FORM.location,
    });
    setFormError('');
    setUploadMeta(null);
    setModalOpen(true);
  };

  const openEditModal = (vehicle) => {
    const isKnownBrand =
      catalogBrands.length === 0 || !vehicle.brand || catalogBrands.includes(vehicle.brand);
    setCustomBrandMode(!isKnownBrand);
    setCustomModelMode(false);
    setCatalogModels([]);
    setEditingVehicle(vehicle);
    setForm({
      name: vehicle.name || '',
      brand: vehicle.brand || '',
      model: vehicle.model || '',
      category: vehicle.category || 'Sedan',
      year: vehicle.year || new Date().getFullYear(),
      location: vehicle.location || 'Ludhiana Hub',
      registrationNumber: vehicle.registrationNumber || '',
      status: vehicle.status || (vehicle.available === false ? 'Maintenance' : 'Available'),
      transmission: vehicle.transmission || 'Automatic',
      fuelType: vehicle.fuelType || 'Petrol',
      seats: vehicle.seats || 5,
      pricePerDay: vehicle.pricePerDay || 0,
      deposit: vehicle.deposit ?? 5000,
      mileageLimitPerDay: vehicle.mileageLimitPerDay ?? 250,
      extraKmChargeInr: vehicle.extraKmChargeInr ?? 12,
      mileageRulesText: Array.isArray(vehicle.mileageRules)
        ? vehicle.mileageRules
            .map((r) => `${r.minDays}${r.maxDays ? `-${r.maxDays}` : '+'}:${r.kmPerDay}`)
            .join(', ')
        : '',
      image: vehicle.image || '',
      qcBaselinePhotos: Array.isArray(vehicle.qcBaselinePhotos)
        ? vehicle.qcBaselinePhotos.map((p) => ({
            label: p.label || '',
            url: p.url || '',
            note: p.note || '',
          }))
        : [],
      description: vehicle.description || '',
      featuresText: Array.isArray(vehicle.features) ? vehicle.features.join(', ') : '',
    });
    setFormError('');
    setUploadMeta(null);
    setModalOpen(true);
  };

  const handleBaselineUpload = async (label, event) => {
    const file = event.target.files?.[0];
    if (!file || !label) return;
    setFormError('');
    setUploadingImage(true);
    try {
      const data = await uploadFleetImage(file);
      const url = data.asset?.fleetUrl || data.asset?.signedUrl;
      if (url) {
        setForm((prev) => {
          const existing = Array.isArray(prev.qcBaselinePhotos) ? [...prev.qcBaselinePhotos] : [];
          const idx = existing.findIndex((p) => p.label.toLowerCase() === label.toLowerCase());
          if (idx >= 0) {
            existing[idx] = { ...existing[idx], url };
          } else {
            existing.push({ label, url, note: '' });
          }
          return { ...prev, qcBaselinePhotos: existing };
        });
      }
    } catch (err) {
      setFormError(
        err?.response?.data?.message || 'QC baseline upload failed (JPEG/PNG/WebP ≤ 5 MB only)'
      );
    } finally {
      setUploadingImage(false);
      event.target.value = '';
    }
  };

  const handleImageFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFormError('');
    setUploadingImage(true);
    try {
      const data = await uploadFleetImage(file);
      const url = data.asset?.fleetUrl || data.asset?.signedUrl;
      if (url) {
        setForm((prev) => ({ ...prev, image: url }));
        setUploadMeta(data.asset);
      }
    } catch (err) {
      setFormError(
        err?.response?.data?.message || 'Image upload failed (only JPEG/PNG/WebP up to 5 MB accepted)'
      );
    } finally {
      setUploadingImage(false);
      event.target.value = '';
    }
  };

  const handleSaveVehicle = async (event) => {
    event.preventDefault();
    setFormError('');

    if (!form.name.trim() || !form.brand.trim() || !form.model.trim() || !form.image.trim()) {
      setFormError('Name, brand, model, and vehicle image URL or uploaded file are required.');
      return;
    }

    if (Number(form.pricePerDay) <= 0) {
      setFormError('Daily rate (INR) must be greater than zero.');
      return;
    }

    const mileageRules = form.mileageRulesText
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const [rangePart, kmPart] = entry.split(':').map((s) => s.trim());
        const kmPerDay = Number(kmPart);
        if (!rangePart || !Number.isFinite(kmPerDay)) return null;
        if (rangePart.endsWith('+')) {
          const minDays = Number(rangePart.slice(0, -1));
          return Number.isFinite(minDays) && minDays >= 1 ? { minDays, maxDays: null, kmPerDay } : null;
        }
        const [minStr, maxStr] = rangePart.split('-');
        const minDays = Number(minStr);
        const maxDays = maxStr ? Number(maxStr) : minDays;
        return Number.isFinite(minDays) && Number.isFinite(maxDays)
          ? { minDays, maxDays, kmPerDay }
          : null;
      })
      .filter(Boolean);

    const payload = {
      name: form.name.trim(),
      brand: form.brand.trim(),
      model: form.model.trim(),
      category: form.category.trim(),
      year: Number(form.year),
      location: form.location.trim() || 'Ludhiana Hub',
      registrationNumber: form.registrationNumber.trim().toUpperCase(),
      status: form.status,
      available: form.status === 'Available',
      transmission: form.transmission,
      fuelType: form.fuelType,
      seats: Number(form.seats),
      pricePerDay: Number(form.pricePerDay),
      deposit: Number(form.deposit),
      mileageLimitPerDay: Number(form.mileageLimitPerDay),
      extraKmChargeInr: Number(form.extraKmChargeInr ?? 12),
      mileageRules,
      image: form.image.trim(),
      images: [form.image.trim()],
      qcBaselinePhotos: (form.qcBaselinePhotos || []).filter((p) => p.label && p.url),
      description: form.description.trim(),
      features: form.featuresText
        .split(',')
        .map((f) => f.trim())
        .filter(Boolean),
    };

    setSubmitting(true);
    try {
      if (editingVehicle) {
        await updateAdminVehicle(editingVehicle._id, payload);
        setNotice(`Updated vehicle "${payload.name}" cleanly.`);
      } else {
        await createAdminVehicle(payload);
        setNotice(`Created vehicle "${payload.name}" cleanly.`);
      }
      setModalOpen(false);
      await loadVehicles();
    } catch (err) {
      setFormError(err?.response?.data?.message || 'Failed to save vehicle');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickStatusChange = async (vehicle, nextStatus) => {
    setError('');
    try {
      const data = await updateAdminVehicle(vehicle._id, {
        status: nextStatus,
        available: nextStatus === 'Available',
      });
      setVehicles((prev) =>
        prev.map((item) => (item._id === vehicle._id ? data.vehicle : item))
      );
      setNotice(`Updated status for ${vehicle.name} to ${nextStatus}.`);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to update vehicle status');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await deleteAdminVehicle(deleteTarget._id);
      setNotice(`Deleted "${deleteTarget.name}" from fleet.`);
      setDeleteTarget(null);
      await loadVehicles();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to delete vehicle');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-[#111315]">Fleet Inventory & Pricing</h2>
          <p className="text-sm text-gray-600">
            Create, edit, upload sanitized fleet imagery, and toggle vehicle service readiness.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#b58918] hover:bg-[#9c7412] text-white text-xs font-extrabold cursor-pointer transition"
        >
          <Plus className="w-4 h-4" />
          <span>Add Vehicle</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-3 text-sm text-emerald-800 font-semibold">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex items-center gap-2 text-sm text-red-700 font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Filter bar */}
      <div className="bg-white rounded-2xl border border-[#e5e7eb] p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by vehicle, brand, category, registration..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#e5e7eb] text-sm focus:outline-none focus:border-[#b58918]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {['All', 'Available', 'Maintenance', 'Retired'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                statusFilter === status
                  ? 'bg-[#111315] text-white border-[#111315]'
                  : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Fleet Table / Cards */}
      <div className="bg-white rounded-3xl border border-[#e5e7eb] overflow-hidden shadow-2xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-gray-500">Loading fleet inventory...</div>
        ) : filteredVehicles.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            No vehicles match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 border-b border-[#e5e7eb] text-xs uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="py-3.5 px-4">Vehicle</th>
                  <th className="py-3.5 px-4">Category & Hub</th>
                  <th className="py-3.5 px-4">Daily Rate / Deposit</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredVehicles.map((v) => (
                  <tr key={v._id} className="hover:bg-gray-50/70">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={resolveMediaUrl(v.image)}
                          alt={v.name}
                          className="w-16 h-12 rounded-xl object-cover bg-gray-900 shrink-0"
                        />
                        <div>
                          <p className="font-bold text-[#111315]">{v.name}</p>
                          <p className="text-xs text-gray-500">
                            {v.brand} {v.model} ({v.year}) ·{' '}
                            <span className="font-mono font-semibold text-gray-700">
                              {v.registrationNumber || 'No Reg#'}
                            </span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-gray-800">{v.category}</p>
                      <p className="text-xs text-gray-500">
                        {v.location || 'Ludhiana Hub'} · {v.transmission} · {v.fuelType}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 tabular-nums">
                      <p className="font-extrabold text-[#111315]">
                        {formatINR(v.pricePerDay)}/day
                      </p>
                      <p className="text-xs text-gray-500">
                        Deposit: {formatINR(v.deposit ?? 5000)}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <select
                        aria-label={`Status for ${v.name}`}
                        value={v.status || (v.available === false ? 'Maintenance' : 'Available')}
                        onChange={(e) => handleQuickStatusChange(v, e.target.value)}
                        className={`text-xs font-bold rounded-xl px-2.5 py-1.5 border cursor-pointer focus:outline-none ${
                          STATUS_STYLES[v.status] || STATUS_STYLES.Available
                        }`}
                      >
                        <option value="Available">Available</option>
                        <option value="Maintenance">Maintenance</option>
                        <option value="Retired">Retired</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-[#111315] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Vehicle Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-5 shadow-2xl my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-lg font-extrabold text-[#111315]">
                {editingVehicle ? `Edit ${editingVehicle.name}` : 'Add New Fleet Vehicle'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-bold text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveVehicle} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Display Name *</label>
                  <input
                    required
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. AutoSphere Sedan X2"
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Registration #</label>
                  <input
                    type="text"
                    value={form.registrationNumber}
                    onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                    placeholder="e.g. PB-10-XY-9988"
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-mono uppercase"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-gray-700">Brand *</label>
                    {customBrandMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomBrandMode(false);
                          setCustomModelMode(false);
                          setForm((prev) => ({ ...prev, brand: '', model: '' }));
                        }}
                        className="text-[11px] font-bold text-[#c59b27] hover:underline cursor-pointer"
                      >
                        Use catalog list
                      </button>
                    )}
                  </div>
                  {customBrandMode ? (
                    <input
                      required
                      type="text"
                      value={form.brand}
                      onChange={(e) => setForm({ ...form, brand: e.target.value })}
                      placeholder="Enter custom brand"
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  ) : (
                    <select
                      required
                      value={form.brand}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === '__custom__') {
                          setCustomBrandMode(true);
                          setCustomModelMode(true);
                          setCatalogModels([]);
                          setForm({ ...form, brand: '', model: '' });
                        } else {
                          setCustomModelMode(false);
                          setForm({ ...form, brand: value, model: '' });
                        }
                      }}
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
                    >
                      <option value="">Select Brand...</option>
                      {catalogBrands.map((brand) => (
                        <option key={brand} value={brand}>
                          {brand}
                        </option>
                      ))}
                      <option value="__custom__">Other (Custom Brand)</option>
                    </select>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-gray-700">Model *</label>
                    {customModelMode && !customBrandMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomModelMode(false);
                          setForm((prev) => ({ ...prev, model: '' }));
                        }}
                        className="text-[11px] font-bold text-[#c59b27] hover:underline cursor-pointer"
                      >
                        Use model list
                      </button>
                    )}
                  </div>
                  {customModelMode || customBrandMode ? (
                    <input
                      required
                      type="text"
                      value={form.model}
                      onChange={(e) => setForm({ ...form, model: e.target.value })}
                      placeholder="Enter model name"
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  ) : (
                    <select
                      required
                      disabled={!form.brand || loadingModels}
                      value={form.model}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === '__custom__') {
                          setCustomModelMode(true);
                          setForm({ ...form, model: '' });
                          return;
                        }
                        const matched = catalogModels.find((m) => m.model === value);
                        setForm((prev) => ({
                          ...prev,
                          model: value,
                          category: matched?.category || prev.category,
                          seats: matched?.seats || prev.seats,
                          fuelType: matched?.fuelType || prev.fuelType,
                          transmission: matched?.transmission || prev.transmission,
                          name:
                            !editingVehicle && !prev.name.trim() && prev.brand && value
                              ? `${prev.brand} ${value}`
                              : prev.name,
                        }));
                      }}
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white disabled:bg-gray-50 disabled:text-gray-400"
                    >
                      <option value="">
                        {loadingModels
                          ? 'Loading models...'
                          : form.brand
                            ? 'Select Model...'
                            : 'Select Brand first'}
                      </option>
                      {form.model &&
                        !catalogModels.some((m) => m.model === form.model) && (
                          <option value={form.model}>{form.model}</option>
                        )}
                      {catalogModels.map((m) => (
                        <option key={m.model} value={m.model}>
                          {m.model} ({m.category})
                        </option>
                      ))}
                      <option value="__custom__">Other (Custom Model)</option>
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Category *</label>
                  <select
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
                  >
                    {form.category && !VEHICLE_CATEGORIES.includes(form.category) && (
                      <option value={form.category}>{form.category}</option>
                    )}
                    {VEHICLE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Hub Location</label>
                  <select
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
                  >
                    {form.location &&
                      !(hubs.length > 0 ? hubs.map((h) => h.name) : FALLBACK_HUB_NAMES).includes(
                        form.location
                      ) && <option value={form.location}>{form.location}</option>}
                    {(hubs.length > 0 ? hubs.map((h) => h.name) : FALLBACK_HUB_NAMES).map((hubName) => (
                      <option key={hubName} value={hubName}>
                        {hubName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Year *</label>
                  <input
                    required
                    type="number"
                    min="2005"
                    max="2030"
                    value={form.year}
                    onChange={(e) => setForm({ ...form, year: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Seats *</label>
                  <input
                    required
                    type="number"
                    min="1"
                    max="16"
                    value={form.seats}
                    onChange={(e) => setForm({ ...form, seats: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Transmission *</label>
                  <select
                    value={form.transmission}
                    onChange={(e) => setForm({ ...form, transmission: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                  >
                    <option value="Automatic">Automatic</option>
                    <option value="Manual">Manual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Fuel Type *</label>
                  <select
                    value={form.fuelType}
                    onChange={(e) => setForm({ ...form, fuelType: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                  >
                    <option value="Petrol">Petrol</option>
                    <option value="Diesel">Diesel</option>
                    <option value="Electric">Electric</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="CNG">CNG</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Price / Day (INR) *</label>
                  <input
                    required
                    type="number"
                    min="100"
                    value={form.pricePerDay}
                    onChange={(e) => setForm({ ...form, pricePerDay: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Security Deposit (INR)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.deposit}
                    onChange={(e) => setForm({ ...form, deposit: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Mileage Limit / Day (km)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.mileageLimitPerDay}
                    onChange={(e) => setForm({ ...form, mileageLimitPerDay: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Extra KM Charge (INR/km)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.extraKmChargeInr}
                    onChange={(e) => setForm({ ...form, extraKmChargeInr: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Duration Mileage Tiers (Optional, e.g. 4-7:300, 8+:350)
                  </label>
                  <input
                    type="text"
                    value={form.mileageRulesText}
                    onChange={(e) => setForm({ ...form, mileageRulesText: e.target.value })}
                    placeholder="4-7:300, 8+:350 (leave blank for flat daily limit)"
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Fleet Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                  >
                    <option value="Available">Available</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Retired">Retired</option>
                  </select>
                </div>
              </div>

              {/* Image Upload + URL */}
              <div className="rounded-2xl bg-gray-50 border border-gray-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-gray-800">
                    Vehicle Image (Upload sanitized JPEG/PNG/WebP ≤ 5 MB or enter URL) *
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111315] hover:bg-gray-800 text-white text-xs font-bold cursor-pointer">
                    {uploadingImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingImage ? 'Uploading & Stripping EXIF...' : 'Upload Image'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageFileChange}
                      disabled={uploadingImage}
                      className="sr-only"
                    />
                  </label>
                </div>

                <input
                  required
                  type="text"
                  value={form.image}
                  onChange={(e) => setForm({ ...form, image: e.target.value })}
                  placeholder="/api/uploads/fleet/... or /Assets/Img/front-page.webp"
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-xs font-mono"
                />

                {uploadMeta && (
                  <p className="text-[11px] text-emerald-700 font-semibold">
                    Verified {uploadMeta.mimeType} · {(uploadMeta.sizeBytes / 1024).toFixed(1)} KB · EXIF/XMP stripped
                  </p>
                )}

                {form.image && (
                  <div className="flex items-center gap-3 pt-1">
                    <img
                      src={resolveMediaUrl(form.image)}
                      alt="Vehicle preview"
                      className="w-28 h-20 rounded-xl object-cover bg-gray-900 border border-gray-200"
                    />
                    <span className="text-xs text-gray-500">Live preview rendered from resolved media URL</span>
                  </div>
                )}
              </div>

              {/* QC Baseline Walk-Around Photos */}
              <div className="rounded-2xl bg-gray-50 border border-gray-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-gray-800">
                      QC Baseline Walk-Around Photos (Used for Return Damage Comparison)
                    </p>
                    <p className="text-[11px] text-gray-500">
                      Upload initial condition photos by angle; updated automatically when return damage is logged.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {['Front', 'Rear', 'Left Side', 'Right Side', 'Interior', 'Dashboard'].map(
                    (angle) => {
                      const existing = (form.qcBaselinePhotos || []).find((p) => p.label === angle);
                      return (
                        <label
                          key={angle}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition ${
                            existing
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-white border-gray-200 text-gray-700 hover:border-[#c59b27]'
                          }`}
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{existing ? `${angle} ✓` : angle}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={uploadingImage}
                            onChange={(e) => handleBaselineUpload(angle, e)}
                            className="sr-only"
                          />
                        </label>
                      );
                    }
                  )}
                </div>
                {(form.qcBaselinePhotos || []).length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                    {form.qcBaselinePhotos.map((p) => (
                      <div key={p.label} className="relative rounded-lg overflow-hidden border border-gray-200 bg-white">
                        <img
                          src={resolveMediaUrl(p.url)}
                          alt={p.label}
                          className="w-full h-14 object-cover"
                        />
                        <p className="text-[10px] font-bold text-center text-gray-700 py-0.5 truncate px-1">
                          {p.label}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Features (comma-separated)
                </label>
                <input
                  type="text"
                  value={form.featuresText}
                  onChange={(e) => setForm({ ...form, featuresText: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Description</label>
                <textarea
                  rows="2"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingImage}
                  className="px-5 py-2 rounded-xl bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : editingVehicle
                    ? 'Save Changes'
                    : 'Create Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-extrabold text-[#111315]">Confirm Vehicle Deletion</h3>
            <p className="text-sm text-gray-600">
              Delete <span className="font-bold text-[#111315]">{deleteTarget.name}</span>{' '}
              ({deleteTarget.registrationNumber || 'No registration'})? This action is recorded in
              the admin audit log.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
