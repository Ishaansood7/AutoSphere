import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, CheckCircle2, Eye, RefreshCw, ShieldAlert, X, XCircle } from 'lucide-react';
import api from '../../services/api';
import { formatUTCDate } from '../../utils/formatters';

const STATUS_FILTERS = ['All', 'Pending', 'Verified', 'Rejected'];

export default function AdminKyc() {
  const [documents, setDocuments] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [busyId, setBusyId] = useState('');
  const [previewDoc, setPreviewDoc] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const loadKyc = useCallback(async (filterStatus = statusFilter) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const query = filterStatus && filterStatus !== 'All' ? `?status=${encodeURIComponent(filterStatus)}` : '';
      const res = await api.get(`/admin/kyc${query}`);
      setDocuments(Array.isArray(res.data?.documents) ? res.data.documents : []);
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err.message || 'Failed to load KYC submissions.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const query = statusFilter && statusFilter !== 'All' ? `?status=${encodeURIComponent(statusFilter)}` : '';
        const res = await api.get(`/admin/kyc${query}`);
        if (active) {
          setDocuments(Array.isArray(res.data?.documents) ? res.data.documents : []);
          setErrorMsg('');
        }
      } catch (err) {
        if (active) {
          setErrorMsg(err?.response?.data?.message || err.message || 'Failed to load KYC submissions.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [statusFilter]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleOpenPreview = async (doc) => {
    setErrorMsg('');
    try {
      const res = await api.get(`/admin/kyc/${doc._id}/document`, { responseType: 'blob' });
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const url = URL.createObjectURL(res.data);
      setPreviewUrl(url);
      setPreviewDoc(doc);
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err.message || 'Could not decrypt KYC document.');
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setPreviewDoc(null);
  };

  const handleVerify = async (doc) => {
    setBusyId(doc._id);
    setErrorMsg('');
    try {
      const res = await api.patch(`/admin/kyc/${doc._id}`, { status: 'Verified' });
      if (res.data?.document) {
        setDocuments((prev) =>
          prev.map((item) => (item._id === doc._id ? res.data.document : item))
        );
      }
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err.message || 'Could not verify KYC document.');
    } finally {
      setBusyId('');
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectionReason.trim()) {
      setErrorMsg('Please provide a clear rejection reason.');
      return;
    }
    setBusyId(rejectTarget._id);
    setErrorMsg('');
    try {
      const res = await api.patch(`/admin/kyc/${rejectTarget._id}`, {
        status: 'Rejected',
        rejectionReason: rejectionReason.trim(),
      });
      if (res.data?.document) {
        setDocuments((prev) =>
          prev.map((item) => (item._id === rejectTarget._id ? res.data.document : item))
        );
      }
      setRejectTarget(null);
      setRejectionReason('');
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err.message || 'Could not reject KYC document.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#111315] tracking-tight flex items-center gap-2">
            <BadgeCheck className="w-6 h-6 text-[#b58918]" />
            <span>KYC Document Review</span>
          </h1>
          <p className="text-xs text-[#4b5563] mt-0.5">
            Encrypted AES-256-GCM submissions. Every decryption view and review decision is recorded in Audit Logs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadKyc(statusFilter)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e5e7eb] hover:bg-gray-50 text-xs font-bold text-[#111315] self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              statusFilter === status
                ? 'bg-[#111315] text-white border-[#111315]'
                : 'bg-white text-[#4b5563] border-[#e5e7eb] hover:text-[#111315]'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 font-semibold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#e5e7eb] p-8 text-center text-sm text-[#4b5563]">
          Loading KYC submissions...
        </div>
      ) : documents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e5e7eb] p-8 text-center text-sm text-[#4b5563]">
          No KYC submissions match the selected filter.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#e5e7eb] overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#e5e7eb] text-[11px] uppercase tracking-wider text-[#6b7280] bg-[#f9fafb]">
                <th className="py-3 px-4">Driver</th>
                <th className="py-3 px-4">Document</th>
                <th className="py-3 px-4">Masked No.</th>
                <th className="py-3 px-4">Expiry</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f3f4f6]">
              {documents.map((doc) => (
                <tr key={doc._id} className="hover:bg-[#fafafa]">
                  <td className="py-3.5 px-4">
                    <p className="font-bold text-[#111315]">{doc.user?.name || 'Driver'}</p>
                    <p className="text-[11px] text-[#6b7280]">{doc.user?.email || 'N/A'}</p>
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="font-semibold text-[#111315]">
                      {doc.documentType === 'driving_license' ? 'Driving License' : 'Govt Photo ID'}
                    </p>
                    <p className="text-[11px] text-[#6b7280]">{doc.issuingAuthority || 'Not specified'}</p>
                  </td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-[#111315]">
                    <p>{doc.documentNumberMasked}</p>
                    {doc.verificationChecks?.flags?.length > 0 && (
                      <p className="font-sans text-[10px] font-semibold text-emerald-700 mt-0.5">
                        {doc.verificationChecks.flags.join(' · ')}
                      </p>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-[#4b5563] tabular-nums">
                    {formatUTCDate(doc.expiryDate)}
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        doc.status === 'Verified'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : doc.status === 'Rejected'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {doc.status}
                    </span>
                    {doc.rejectionReason && (
                      <p className="text-[11px] text-red-600 mt-1">{doc.rejectionReason}</p>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {!doc.purgedAt && (
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(doc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e5e7eb] hover:bg-gray-100 text-[#111315] font-bold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      )}
                      {doc.status !== 'Verified' && (
                        <button
                          type="button"
                          disabled={busyId === doc._id}
                          onClick={() => handleVerify(doc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Verify</span>
                        </button>
                      )}
                      {doc.status !== 'Rejected' && (
                        <button
                          type="button"
                          disabled={busyId === doc._id}
                          onClick={() => {
                            setRejectTarget(doc);
                            setRejectionReason('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#e5e7eb] max-w-xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[#111315]">
                  Encrypted KYC Preview ({previewDoc.documentNumberMasked})
                </h2>
                <p className="text-xs text-[#4b5563]">
                  {previewDoc.user?.name} ({previewDoc.user?.email})
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                aria-label="Close KYC preview"
                className="p-1.5 rounded-lg hover:bg-gray-100 text-[#4b5563]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-[#111315] p-2 flex items-center justify-center max-h-[60vh] overflow-hidden">
              <img
                src={previewUrl}
                alt={`KYC document ${previewDoc.documentNumberMasked}`}
                className="max-h-[56vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#e5e7eb] max-w-md w-full p-5 space-y-4 shadow-xl">
            <h2 className="text-base font-extrabold text-[#111315]">Reject KYC Submission</h2>
            <p className="text-xs text-[#4b5563]">
              Provide a specific reason so {rejectTarget.user?.name || 'the driver'} can upload a clear replacement.
            </p>
            <form onSubmit={handleRejectSubmit} className="space-y-3">
              <textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g., Driving license expiry date is blurred or unreadable."
                className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-xs text-[#111315]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-3.5 py-2 rounded-xl border border-[#e5e7eb] text-xs font-bold text-[#374151]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === rejectTarget._id}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

