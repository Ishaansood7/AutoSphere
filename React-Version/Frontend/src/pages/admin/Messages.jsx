import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Mail,
  Save,
  X,
} from 'lucide-react';
import { getAdminMessages, updateAdminMessage } from '../../services/adminServices';
import { formatLocalDateTime } from '../../utils/formatters';

const STATUS_TABS = ['All', 'New', 'Read', 'InProgress', 'Resolved', 'Closed'];

const STATUS_BADGE = {
  New: 'bg-red-50 text-red-700 border-red-200',
  Read: 'bg-blue-50 text-blue-700 border-blue-200',
  InProgress: 'bg-amber-50 text-amber-800 border-amber-200',
  Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Closed: 'bg-gray-100 text-gray-700 border-gray-200',
};

export default function Messages() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');

  const applyMessagesState = (list) => {
    setMessages(list);
    const initialDrafts = {};
    for (const m of list) {
      initialDrafts[m._id] = {
        status: m.status || 'New',
        adminNotes: m.adminNotes || '',
      };
    }
    setDrafts(initialDrafts);
  };

  const fetchMessagesPayload = useCallback(async () => {
    const params = statusFilter !== 'All' ? { status: statusFilter } : {};
    const data = await getAdminMessages(params);
    return data.messages || [];
  }, [statusFilter]);

  const loadMessages = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchMessagesPayload();
      applyMessagesState(list);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load contact inbox');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchMessagesPayload();
        if (active) {
          applyMessagesState(list);
          setError('');
        }
      } catch (err) {
        if (active) {
          setError(err?.response?.data?.message || 'Failed to load contact inbox');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchMessagesPayload]);

  const handleSave = async (messageId) => {
    const draft = drafts[messageId];
    if (!draft) return;
    setSavingId(messageId);
    setError('');
    try {
      await updateAdminMessage(messageId, {
        status: draft.status,
        adminNotes: draft.adminNotes,
      });
      setNotice('Contact inquiry status and notes updated.');
      await loadMessages();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to update contact inquiry');
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-[#111315]">Customer Support Inbox</h2>
        <p className="text-sm text-gray-600">
          Review visitor inquiries stored by the contact API, record internal triage notes, and reply directly.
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

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              statusFilter === status
                ? 'bg-[#111315] text-white border-[#111315]'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {/* Messages List */}
      {loading ? (
        <div className="bg-white rounded-3xl border border-[#e5e7eb] p-10 text-center text-sm text-gray-500">
          Loading inbox messages...
        </div>
      ) : messages.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#e5e7eb] p-10 text-center text-sm text-gray-500">
          No messages in this queue.
        </div>
      ) : (
        <div className="space-y-4">
          {messages.map((m) => {
            const draft = drafts[m._id] || {
              status: m.status || 'New',
              adminNotes: m.adminNotes || '',
            };
            const replyHref = `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(
              `Re: ${m.subject || 'AutoSphere Inquiry'}`
            )}`;

            return (
              <article
                key={m._id}
                className="bg-white rounded-3xl border border-[#e5e7eb] p-5 sm:p-6 shadow-2xs space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                          STATUS_BADGE[m.status] || STATUS_BADGE.New
                        }`}
                      >
                        {m.status}
                      </span>
                      <h3 className="text-base font-extrabold text-[#111315]">
                        {m.subject || 'General Inquiry'}
                      </h3>
                    </div>
                    <p className="text-xs text-gray-600">
                      From <span className="font-bold text-[#111315]">{m.name}</span> ({m.email})
                      {m.phone ? ` · ${m.phone}` : ''} · {formatLocalDateTime(m.createdAt)}
                    </p>
                  </div>

                  <a
                    href={replyHref}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111315] hover:bg-gray-800 text-white text-xs font-bold transition"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Reply via Email</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <p className="text-sm text-gray-800 bg-gray-50 rounded-2xl p-4 whitespace-pre-wrap">
                  {m.message}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end pt-1">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Triage Status
                    </label>
                    <select
                      aria-label={`Status for ${m.name}`}
                      value={draft.status}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [m._id]: { ...draft, status: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold"
                    >
                      {['New', 'Read', 'InProgress', 'Resolved', 'Closed'].map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Internal Admin Notes
                    </label>
                    <input
                      type="text"
                      value={draft.adminNotes}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [m._id]: { ...draft, adminNotes: e.target.value },
                        }))
                      }
                      placeholder="Add resolution notes or callback details..."
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs"
                    />
                  </div>

                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      disabled={savingId === m._id}
                      onClick={() => handleSave(m._id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingId === m._id ? 'Saving...' : 'Save Triage'}</span>
                    </button>
                  </div>
                </div>

                {m.handledBy && (
                  <p className="text-[11px] text-gray-500">
                    Last updated by {m.handledBy.name || m.handledBy.email} on{' '}
                    {formatLocalDateTime(m.handledAt)}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
