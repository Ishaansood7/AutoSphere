import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  Shield,
  ShieldAlert,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getAdminUsers, updateAdminUser } from '../../services/adminServices';
import { formatLocalDateTime } from '../../utils/formatters';

export default function Users() {
  const { user: currentUser } = useAuth();
  const currentUserId = currentUser?._id || currentUser?.id;

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [activeFilter, setActiveFilter] = useState('All');

  const [pendingAction, setPendingAction] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchUsersPayload = useCallback(async () => {
    const params = { limit: 50 };
    if (searchQuery.trim()) params.q = searchQuery.trim();
    if (roleFilter !== 'All') params.role = roleFilter;
    if (activeFilter !== 'All') params.isActive = activeFilter;
    const data = await getAdminUsers(params);
    return data.users || [];
  }, [searchQuery, roleFilter, activeFilter]);

  const loadUsers = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchUsersPayload();
      setUsers(list);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load user directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchUsersPayload();
        if (active) {
          setUsers(list);
          setError('');
        }
      } catch (err) {
        if (active) {
          setError(err?.response?.data?.message || 'Failed to load user directory');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchUsersPayload]);

  const executeConfirmedAction = async () => {
    if (!pendingAction) return;
    setSubmitting(true);
    setError('');
    try {
      const { target, payload, label } = pendingAction;
      await updateAdminUser(target._id, payload);
      setNotice(`Completed "${label}" for ${target.email}.`);
      setPendingAction(null);
      await loadUsers();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to update user account');
      setPendingAction(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-[#111315]">User Directory & Access Control</h2>
        <p className="text-sm text-gray-600">
          Search accounts, activate or suspend access, and manage administrator roles with audit logging.
        </p>
      </div>

      {notice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between text-sm text-emerald-800 font-semibold">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </span>
          <button type="button" onClick={() => setNotice('')}>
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

      {/* Search & Filter */}
      <div className="bg-white rounded-2xl border border-[#e5e7eb] p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="relative md:col-span-2">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, email, or phone..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 text-sm"
          />
        </div>
        <select
          aria-label="Filter role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold"
        >
          <option value="All">All Roles</option>
          <option value="customer">Customer</option>
          <option value="admin">Admin</option>
        </select>
        <select
          aria-label="Filter account status"
          value={activeFilter}
          onChange={(e) => setActiveFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold"
        >
          <option value="All">All Account States</option>
          <option value="true">Active Only</option>
          <option value="false">Deactivated Only</option>
        </select>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-3xl border border-[#e5e7eb] overflow-hidden shadow-2xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-gray-500">Loading users...</div>
        ) : users.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            No user accounts match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 border-b border-[#e5e7eb] text-xs uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="py-3.5 px-4">Account</th>
                  <th className="py-3.5 px-4">Role & Status</th>
                  <th className="py-3.5 px-4">Bookings / Joined</th>
                  <th className="py-3.5 px-4 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {users.map((u) => {
                  const isSelf = String(u._id) === String(currentUserId);
                  return (
                    <tr key={u._id} className="hover:bg-gray-50/70">
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-[#111315]">
                          {u.name}{' '}
                          {isSelf && (
                            <span className="ml-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-[#b58918]">
                              You
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-gray-600">{u.email}</p>
                        <p className="text-xs text-gray-400">{u.phone}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                              u.role === 'admin'
                                ? 'bg-[#111315] text-[#e5b33b] border-[#111315]'
                                : 'bg-gray-100 text-gray-700 border-gray-200'
                            }`}
                          >
                            {u.role}
                          </span>
                          <span
                            className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                              u.isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            {u.isActive ? 'Active' : 'Deactivated'}
                          </span>
                          {u.emailVerified && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                              Verified
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums">
                        <p className="font-bold text-[#111315]">{u.bookingCount || 0} bookings</p>
                        <p className="text-xs text-gray-500">
                          Joined {formatLocalDateTime(u.createdAt)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() =>
                            setPendingAction({
                              target: u,
                              payload: { isActive: !u.isActive },
                              label: u.isActive ? 'Deactivate Account' : 'Activate Account',
                              description: u.isActive
                                ? `Suspending ${u.email} will immediately invalidate all active JWT/refresh sessions.`
                                : `Reactivating ${u.email} restores sign-in access.`,
                            })
                          }
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            u.isActive
                              ? 'bg-red-50 hover:bg-red-100 text-red-700'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {u.isActive ? (
                            <>
                              <UserX className="w-3.5 h-3.5" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => {
                            const nextRole = u.role === 'admin' ? 'customer' : 'admin';
                            setPendingAction({
                              target: u,
                              payload: { role: nextRole },
                              label: nextRole === 'admin' ? 'Promote to Admin' : 'Demote to Customer',
                              description:
                                nextRole === 'admin'
                                  ? `Grant full fleet, user, inbox, refund, and audit permissions to ${u.email}?`
                                  : `Revoke administrator privileges from ${u.email} and invalidate existing sessions?`,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold text-[#111315] cursor-pointer"
                        >
                          {u.role === 'admin' ? (
                            <>
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Demote</span>
                            </>
                          ) : (
                            <>
                              <Shield className="w-3.5 h-3.5" />
                              <span>Promote Admin</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {pendingAction && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-extrabold text-[#111315]">
              Confirm: {pendingAction.label}
            </h3>
            <p className="text-sm text-gray-600">{pendingAction.description}</p>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 font-semibold">
              Target: {pendingAction.target.name} ({pendingAction.target.email}) · Recorded in Audit Log
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={executeConfirmedAction}
                className="px-4 py-2 rounded-xl bg-[#111315] hover:bg-gray-800 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
              >
                {submitting ? 'Applying...' : 'Confirm Change'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
