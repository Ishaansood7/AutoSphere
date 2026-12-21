import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  ExternalLink,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  createAdminHub,
  geocodeHubAddress,
  getHubs,
  updateAdminHub,
} from '../../services/adminServices';

const EMPTY_HUB = {
  name: '',
  city: '',
  state: 'Punjab',
  address: '',
  lat: '',
  lng: '',
  isActive: true,
};

export default function AdminHubs() {
  const [hubs, setHubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  const [form, setForm] = useState(EMPTY_HUB);
  const [saving, setSaving] = useState(false);

  const [mapQuery, setMapQuery] = useState('');
  const [searchingMap, setSearchingMap] = useState(false);
  const [mapResults, setMapResults] = useState([]);

  const loadHubs = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await getHubs(true);
      setHubs(Array.isArray(res?.hubs) ? res.hubs : []);
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err.message || 'Failed to load hubs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await getHubs(true);
        if (active) {
          setHubs(Array.isArray(res?.hubs) ? res.hubs : []);
          setErrorMsg('');
        }
      } catch (err) {
        if (active) {
          setErrorMsg(err?.response?.data?.message || err.message || 'Failed to load hubs.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleGeocodeSearch = async () => {
    const q = mapQuery.trim();
    if (q.length < 2) {
      setErrorMsg('Enter an Indian city, landmark, or address to search coordinates.');
      return;
    }
    setSearchingMap(true);
    setErrorMsg('');
    try {
      const res = await geocodeHubAddress(q);
      setMapResults(Array.isArray(res?.results) ? res.results : []);
      if (!res?.results?.length) {
        setErrorMsg('No matching map coordinates found. Try a broader city or area name.');
      }
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err.message || 'Map lookup failed.');
    } finally {
      setSearchingMap(false);
    }
  };

  const handleUseDeviceGps = () => {
    if (!navigator?.geolocation) {
      setErrorMsg('Browser geolocation is unavailable in this environment.');
      return;
    }
    setErrorMsg('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          lat: String(Number(pos.coords.latitude.toFixed(6))),
          lng: String(Number(pos.coords.longitude.toFixed(6))),
        }));
        setNotice('Captured GPS coordinates from browser.');
      },
      (geoErr) => {
        setErrorMsg(geoErr.message || 'Unable to read browser GPS location.');
      }
    );
  };

  const handleCreateHub = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setNotice('');
    setSaving(true);
    try {
      const res = await createAdminHub({
        name: form.name.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        address: form.address.trim(),
        lat: Number(form.lat),
        lng: Number(form.lng),
        isActive: form.isActive,
      });
      if (res?.hub) {
        setHubs((prev) => [...prev, res.hub].sort((a, b) => a.name.localeCompare(b.name)));
      }
      setForm(EMPTY_HUB);
      setMapResults([]);
      setMapQuery('');
      setNotice('Hub created and synced across Fleet, Cars, and Booking dropdowns.');
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err.message || 'Could not create hub.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (hub) => {
    setErrorMsg('');
    setNotice('');
    try {
      const res = await updateAdminHub(hub._id, { isActive: !hub.isActive });
      if (res?.hub) {
        setHubs((prev) => prev.map((h) => (h._id === hub._id ? res.hub : h)));
        setNotice(`${res.hub.name} marked ${res.hub.isActive ? 'Active' : 'Inactive'}.`);
      }
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err.message || 'Could not update hub status.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#111315] tracking-tight flex items-center gap-2">
            <MapPin className="w-6 h-6 text-[#b58918]" />
            <span>Active Hubs &amp; GPS Locations</span>
          </h1>
          <p className="text-xs text-[#4b5563] mt-0.5">
            Create rental branches with OpenStreetMap / GPS coordinates. Active hubs sync automatically to Fleet, Cars, and Booking dropdowns.
          </p>
        </div>
        <button
          type="button"
          onClick={loadHubs}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e5e7eb] hover:bg-gray-50 text-xs font-bold text-[#111315] self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 font-semibold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800 font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Create Hub + Map Coordinate Fetcher */}
      <div className="bg-white rounded-3xl border border-[#e5e7eb] p-5 sm:p-6 shadow-xs space-y-5">
        <h2 className="text-base font-extrabold text-[#111315]">Add Rental Hub</h2>

        <div className="rounded-2xl bg-[#f9fafb] border border-[#e5e7eb] p-4 space-y-3">
          <p className="text-xs font-bold text-[#111315]">Fetch GPS Coordinates from Map / Address</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={mapQuery}
                onChange={(e) => setMapQuery(e.target.value)}
                placeholder="e.g. Connaught Place New Delhi or Amritsar Airport..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#d1d5db] bg-white text-xs text-[#111315]"
              />
            </div>
            <button
              type="button"
              onClick={handleGeocodeSearch}
              disabled={searchingMap}
              className="px-4 py-2 rounded-xl bg-[#111315] hover:bg-[#b58918] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
            >
              {searchingMap ? 'Searching Map...' : 'Fetch from Map'}
            </button>
            <button
              type="button"
              onClick={handleUseDeviceGps}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#d1d5db] bg-white hover:bg-gray-50 text-xs font-bold text-[#111315] cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-[#b58918]" />
              <span>Use GPS</span>
            </button>
          </div>

          {mapResults.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {mapResults.map((item, idx) => (
                <button
                  key={`${item.lat}-${item.lng}-${idx}`}
                  type="button"
                  onClick={() => {
                    const parts = item.displayName.split(',').map((s) => s.trim());
                    setForm((prev) => ({
                      ...prev,
                      address: item.displayName.slice(0, 290),
                      city: prev.city || parts[0] || '',
                      lat: String(Number(item.lat.toFixed(6))),
                      lng: String(Number(item.lng.toFixed(6))),
                    }));
                    setMapResults([]);
                  }}
                  className="w-full text-left rounded-xl border border-[#e5e7eb] bg-white hover:border-[#b58918] px-3 py-2 text-xs transition cursor-pointer"
                >
                  <p className="font-semibold text-[#111315] truncate">{item.displayName}</p>
                  <p className="text-[11px] font-mono text-[#6b7280]">
                    Lat: {item.lat.toFixed(5)}, Lng: {item.lng.toFixed(5)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleCreateHub} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-bold text-[#374151] mb-1">Hub Name *</label>
            <input
              required
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Amritsar City Hub"
              className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-[#111315]"
            />
          </div>
          <div>
            <label className="block font-bold text-[#374151] mb-1">City *</label>
            <input
              required
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="e.g. Amritsar"
              className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-[#111315]"
            />
          </div>
          <div>
            <label className="block font-bold text-[#374151] mb-1">State</label>
            <input
              type="text"
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-[#111315]"
            />
          </div>
          <div>
            <label className="block font-bold text-[#374151] mb-1">Latitude *</label>
            <input
              required
              type="number"
              step="any"
              value={form.lat}
              onChange={(e) => setForm({ ...form, lat: e.target.value })}
              placeholder="31.6340"
              className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-[#111315] font-mono"
            />
          </div>
          <div>
            <label className="block font-bold text-[#374151] mb-1">Longitude *</label>
            <input
              required
              type="number"
              step="any"
              value={form.lng}
              onChange={(e) => setForm({ ...form, lng: e.target.value })}
              placeholder="74.8723"
              className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-[#111315] font-mono"
            />
          </div>
          <div>
            <label className="block font-bold text-[#374151] mb-1">Full Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Street, Landmark, PIN"
              className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-[#111315]"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 font-semibold text-[#374151] cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="accent-[#b58918]"
              />
              <span>Active (visible in Fleet, Cars, and Booking dropdowns)</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Saving Hub...' : 'Create Hub'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Hubs Table */}
      <div className="bg-white rounded-3xl border border-[#e5e7eb] overflow-x-auto shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#f9fafb] border-b border-[#e5e7eb] text-[11px] uppercase tracking-wider text-[#6b7280]">
            <tr>
              <th className="py-3 px-4">Hub Name</th>
              <th className="py-3 px-4">City &amp; Address</th>
              <th className="py-3 px-4">GPS Coordinates</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f3f4f6]">
            {hubs.map((hub) => (
              <tr key={hub._id} className="hover:bg-[#fafafa]">
                <td className="py-3.5 px-4 font-bold text-[#111315]">{hub.name}</td>
                <td className="py-3.5 px-4">
                  <p className="font-semibold text-[#111315]">{hub.city}, {hub.state}</p>
                  <p className="text-[11px] text-[#6b7280]">{hub.address || '—'}</p>
                </td>
                <td className="py-3.5 px-4 font-mono">
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${hub.lat}&mlon=${hub.lng}#map=15/${hub.lat}/${hub.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#b58918] hover:underline font-semibold"
                  >
                    <span>{Number(hub.lat).toFixed(4)}, {Number(hub.lng).toFixed(4)}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </td>
                <td className="py-3.5 px-4">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      hub.isActive
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-gray-100 text-gray-600 border-gray-200'
                    }`}
                  >
                    {hub.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(hub)}
                    className="px-3 py-1.5 rounded-lg border border-[#e5e7eb] hover:bg-gray-100 font-bold text-[#111315] cursor-pointer"
                  >
                    {hub.isActive ? 'Deactivate' : 'Activate'}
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
