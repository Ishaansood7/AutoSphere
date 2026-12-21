import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Mail, MapPin, Phone, Send } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { submitContactMessage } from '../services/contactServices';
import { useAuth } from '../context/AuthContext';

const BRANCH_LOCATIONS = [
  {
    city: 'Ludhiana Hub',
    address: 'Ferozepur Road, Sarabha Nagar, Ludhiana, Punjab 141001',
    hours: 'Mon – Sun: 7:00 AM – 10:00 PM',
    phone: '+91 161 400 2890',
  },
  {
    city: 'Chandigarh Lounge',
    address: 'SCO 48-49, Sector 17-A, Chandigarh 160017',
    hours: 'Mon – Sun: 8:00 AM – 9:30 PM',
    phone: '+91 172 400 6120',
  },
];

export default function Contact() {
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();

  const [draftData, setDraftData] = useState({
    fullName: null,
    email: null,
    phone: null,
    topic: 'Booking & Fleet Inquiry',
    branch: 'Ludhiana Hub',
    message: '',
    website: '',
  });

  const formData = {
    ...draftData,
    fullName: draftData.fullName ?? (currentUser?.name || ''),
    email: draftData.email ?? (currentUser?.email || ''),
    phone: draftData.phone ?? (currentUser?.phone || ''),
  };

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setDraftData((prev) => ({ ...prev, [name]: value }));
    if (error) setError('');
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextFieldErrors = {};
    if (!formData.fullName.trim() || formData.fullName.trim().length < 2) {
      nextFieldErrors.fullName = 'Please enter at least 2 characters for your full name.';
    }
    if (!/^\S+@\S+\.\S+$/.test(formData.email.trim())) {
      nextFieldErrors.email = 'Please enter a valid email address.';
    }
    if (!formData.message.trim() || formData.message.trim().length < 2) {
      nextFieldErrors.message = 'Please include a short message before submitting.';
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError('Please correct the highlighted fields below.');
      return;
    }

    setError('');
    setFieldErrors({});
    setSubmitting(true);

    try {
      await submitContactMessage({
        name: formData.fullName.trim(),
        fullName: formData.fullName.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        topic: formData.topic,
        subject: `${formData.topic} (${formData.branch})`,
        branch: formData.branch,
        message: formData.message.trim(),
        website: formData.website,
      });

      setSubmitted(true);
    } catch (err) {
      if (err?.response?.status === 429) {
        const retrySecs = err?.response?.data?.retryAfterSeconds;
        setError(
          retrySecs
            ? `Rate limit reached. Please wait approximately ${retrySecs} seconds before sending another inquiry.`
            : 'Too many inquiries submitted recently. Please wait before trying again.'
        );
      } else {
        setError(
          err?.response?.data?.message ||
            err.message ||
            'Failed to submit inquiry. Please try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetForm = () => {
    setDraftData({
      fullName: null,
      email: null,
      phone: null,
      topic: 'Booking & Fleet Inquiry',
      branch: 'Ludhiana Hub',
      message: '',
      website: '',
    });
    setError('');
    setSubmitted(false);
  };

  return (
    <main className="min-h-screen bg-[#f6f6f4] text-[#111315] pt-28 sm:pt-32 pb-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Top Breadcrumb / Back Row matching /booking */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-2 text-lg sm:text-xl font-extrabold text-[#111315] hover:opacity-75 transition cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Contact Us</span>
          </button>

          <span className="text-xs font-semibold text-[#6b7280]">
            AutoSphere Concierge
          </span>
        </div>

        {/* Hero Section */}
        <section className="bg-black rounded-3xl border border-black shadow-xs px-6 py-10 sm:py-12 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#b58918]">
              Get In Touch
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#e5e7eb] tracking-tight">
              Questions About Your Ride or Reservation?
            </h1>
            <p className="text-sm sm:text-base text-[#6b6e76] leading-relaxed">
              Reach out for custom fleet bookings, pickup support, or corporate rentals. Our team is ready to help you hit the road smoothly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href="#contact-form"
              className="inline-flex items-center gap-2 bg-[#b58918] hover:bg-[#9c7412] text-white text-sm font-semibold px-5 py-3 rounded-lg transition shadow-xs"
            >
              <Mail className="w-4 h-4" />
              <span>Send a Message</span>
            </a>

            <a
              href="tel:+911614002890"
              className="inline-flex items-center gap-2 bg-[#f6f6f4] hover:bg-[#ecece8] text-[#111315] border border-[#e5e7eb] text-sm font-semibold px-5 py-3 rounded-lg transition"
            >
              <Phone className="w-4 h-4 text-[#b58918]" />
              <span>Call Support</span>
            </a>
          </div>
        </section>

        {/* Contact Form & Branch Details */}
        <div id="contact-form" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Message Form */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-[#e5e7eb] p-6 sm:p-8 shadow-xs">
            <div className="mb-6">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#b58918]">
                Direct Inquiry
              </p>
              <h2 className="text-xl font-extrabold text-[#111315] mt-1">
                Send Us a Note
              </h2>
              <p className="text-sm text-[#6b7280] mt-1">
                We typically reply within 30 minutes during operating hours.
              </p>
            </div>

            {submitted ? (
              <div className="rounded-2xl border border-[#e5e7eb] bg-[#f6f6f4] p-8 text-center space-y-4">
                <CheckCircle2 className="w-12 h-12 text-[#b58918] mx-auto" />
                <h3 className="text-xl font-extrabold text-[#111315]">
                  Message Received
                </h3>
                <p className="text-sm text-[#6b7280] max-w-md mx-auto">
                  Thanks, <span className="font-semibold text-[#111315]">{formData.fullName || 'there'}</span>. Our{' '}
                  <span className="font-semibold text-[#111315]">{formData.branch}</span> team has logged your inquiry regarding{' '}
                  <span className="font-semibold text-[#111315]">{formData.topic}</span> and will reach out shortly.
                </p>
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="inline-flex items-center justify-center bg-[#141414] hover:bg-[#b58918] text-white text-sm font-semibold px-5 py-2.5 rounded-lg transition cursor-pointer"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="contact-website">Leave this field empty</label>
                  <input
                    id="contact-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={formData.website}
                    onChange={handleChange}
                  />
                </div>
                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="fullName"
                      className="block text-xs font-bold text-[#111315] mb-1.5"
                    >
                      Full Name *
                    </label>
                    <input
                      id="fullName"
                      name="fullName"
                      type="text"
                      required
                      value={formData.fullName}
                      onChange={handleChange}
                      placeholder="Aarav Sharma"
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      className="w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:border-[#b58918] focus:outline-none"
                    />
                    {fieldErrors.fullName && (
                      <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="email"
                      className="block text-xs font-bold text-[#111315] mb-1.5"
                    >
                      Email Address *
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      required
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="aarav@example.com"
                      aria-invalid={Boolean(fieldErrors.email)}
                      className="w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:border-[#b58918] focus:outline-none"
                    />
                    {fieldErrors.email && (
                      <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.email}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="phone"
                      className="block text-xs font-bold text-[#111315] mb-1.5"
                    >
                      Phone Number
                    </label>
                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      value={formData.phone}
                      onChange={handleChange}
                      placeholder="+91 98765 43210"
                      className="w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:border-[#b58918] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="branch"
                      className="block text-xs font-bold text-[#111315] mb-1.5"
                    >
                      Preferred Branch
                    </label>
                    <select
                      id="branch"
                      name="branch"
                      value={formData.branch}
                      onChange={handleChange}
                      className="w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2.5 text-sm font-medium text-[#111315] focus:border-[#b58918] focus:outline-none"
                    >
                      <option value="Ludhiana Hub">Ludhiana Hub</option>
                      <option value="Chandigarh Lounge">Chandigarh Lounge</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="topic"
                    className="block text-xs font-bold text-[#111315] mb-1.5"
                  >
                    Topic
                  </label>
                  <select
                    id="topic"
                    name="topic"
                    value={formData.topic}
                    onChange={handleChange}
                    className="w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2.5 text-sm font-medium text-[#111315] focus:border-[#b58918] focus:outline-none"
                  >
                    <option value="Booking & Fleet Inquiry">Booking & Fleet Inquiry</option>
                    <option value="Modification or Cancellation">Modification or Cancellation</option>
                    <option value="Corporate & Long-Term Rental">Corporate & Long-Term Rental</option>
                    <option value="Roadside & Trip Assistance">Roadside & Trip Assistance</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="message"
                    className="block text-xs font-bold text-[#111315] mb-1.5"
                  >
                    Message *
                  </label>
                  <textarea
                    id="message"
                    name="message"
                    rows={4}
                    required
                    value={formData.message}
                    onChange={handleChange}
                    placeholder="Share your travel dates, preferred vehicle, or any questions..."
                    aria-invalid={Boolean(fieldErrors.message)}
                    className="w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:border-[#b58918] focus:outline-none resize-y"
                  />
                  {fieldErrors.message && (
                    <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.message}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-sm font-semibold px-6 py-3 rounded-lg transition shadow-xs cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Submitting...' : 'Submit Inquiry'}</span>
                </button>
              </form>
            )}
          </div>

          {/* Right: Direct Channels & Branch Locations */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white rounded-3xl border border-[#e5e7eb] p-6 shadow-xs space-y-4">
              <h2 className="text-lg font-extrabold text-[#111315]">
                Direct Support
              </h2>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-3">
                  <Phone className="w-4 h-4 text-[#b58918] mt-1 shrink-0" />
                  <div>
                    <p className="font-bold text-[#111315]">24/7 Helpline</p>
                    <a
                      href="tel:+911614002890"
                      className="text-[#6b7280] hover:text-[#111315] transition"
                    >
                      +91 161 400 2890
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Mail className="w-4 h-4 text-[#b58918] mt-1 shrink-0" />
                  <div>
                    <p className="font-bold text-[#111315]">Email Desk</p>
                    <a
                      href="mailto:support@autosphere.example.com"
                      className="text-[#6b7280] hover:text-[#111315] transition"
                    >
                      support@autosphere.example.com
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-[#b58918] mt-1 shrink-0" />
                  <div>
                    <p className="font-bold text-[#111315]">Concierge Hours</p>
                    <p className="text-[#6b7280]">Every day, 7:00 AM – 10:00 PM IST</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {BRANCH_LOCATIONS.map((branch) => (
                <div
                  key={branch.city}
                  className="bg-white rounded-3xl border border-[#e5e7eb] p-6 shadow-xs space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#b58918] shrink-0" />
                    <h3 className="text-base font-extrabold text-[#111315]">
                      {branch.city}
                    </h3>
                  </div>
                  <p className="text-sm text-[#6b7280]">{branch.address}</p>
                  <p className="text-xs font-semibold text-[#6b7280]">{branch.hours}</p>
                  <p className="text-xs font-bold text-[#111315]">{branch.phone}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}