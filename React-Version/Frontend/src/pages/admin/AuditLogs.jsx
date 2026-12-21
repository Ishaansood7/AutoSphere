import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { getAdminAuditLogs } from '../../services/adminServices';
import { formatLocalDateTime } from '../../utils/formatters';

const ENTITY_TYPES = ['All', 'Vehicle', 'Booking', 'User', 'Contact', 'Payment', 'MediaAsset'];

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [entityType, setEntityType] = useState('All');
  const [expandedId, setExpandedId] = useState('');

  const fetchLogsPayload = useCallback(async () => {
    const params = { limit: 40 };
    if (entityType !== 'All') params.entityType = entityType;
    const data = await getAdminAuditLogs(params);
    return data.logs || [];
  }, [entityType]);

  const loadLogs = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchLogsPayload();
      setLogs(list);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load audit trail');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchLogsPayload();
        if (active) {
          setLogs(list);
          setError('');
        }
      } catch (err) {
        if (active) {
          setError(err?.response?.data?.message || 'Failed to load audit trail');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchLogsPayload]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-[#111315]">Immutable Admin Audit Trail</h2>
          <p className="text-sm text-gray-600">
            Tracks actor, timestamp, entity snapshots (with sensitive fields redacted), IP, and user agent.
          </p>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold text-[#111315] hover:bg-gray-50 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex items-center gap-2 text-sm text-red-700 font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {ENTITY_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setEntityType(type)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              entityType === type
                ? 'bg-[#111315] text-white border-[#111315]'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {type}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-3xl border border-[#e5e7eb] overflow-hidden shadow-2xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-gray-500">Loading audit events...</div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            No audit events recorded for this filter.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {logs.map((log) => {
              const isOpen = expandedId === log._id;
              return (
                <div key={log._id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? '' : log._id)}
                        className="p-1 rounded-lg hover:bg-gray-100 text-gray-600 cursor-pointer"
                        aria-label="Toggle payload diff"
                      >
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-amber-50 text-[#b58918] border border-amber-200">
                            {log.action}
                          </span>
                          <span className="text-xs font-bold text-[#111315]">
                            {log.entityType} ({log.entityId})
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          Actor: {log.actor?.name || 'Admin'} ({log.actor?.email || log.actorEmail}) ·
                          IP: {log.ip || 'unknown'}
                        </p>
                      </div>
                    </div>

                    <span className="text-xs text-gray-500 tabular-nums">
                      {formatLocalDateTime(log.createdAt)}
                    </span>
                  </div>

                  {isOpen && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pl-8">
                      <div className="rounded-2xl bg-gray-50 border border-gray-200 p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                          Before
                        </p>
                        <pre className="text-[11px] font-mono text-gray-800 overflow-x-auto max-h-48">
                          {JSON.stringify(log.before, null, 2)}
                        </pre>
                      </div>
                      <div className="rounded-2xl bg-gray-50 border border-gray-200 p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                          After
                        </p>
                        <pre className="text-[11px] font-mono text-gray-800 overflow-x-auto max-h-48">
                          {JSON.stringify(log.after, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
