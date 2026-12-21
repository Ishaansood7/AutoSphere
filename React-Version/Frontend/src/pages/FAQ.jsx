import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, HelpCircle, MessageSquare, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

const FAQ_ITEMS = [
  {
    id: 'faq-1',
    category: 'Bookings',
    question: 'How do I reserve a car on AutoSphere?',
    answer:
      'Browse our available vehicles on the Cars page, pick your preferred model, and proceed to the booking page to choose your pickup city, date, and rental duration.',
  },
  {
    id: 'faq-2',
    category: 'Bookings',
    question: 'How does booking payment and cancellation work?',
    answer:
      'Reservations start as a 15-minute unpaid Pending hold while you complete Razorpay test-mode checkout. Confirmed bookings can be cancelled directly from My Bookings up to 24 hours before pickup per our published Refund Policy.',
  },
  {
    id: 'faq-3',
    category: 'Pricing & Deposits',
    question: 'What is included in the daily rental rate?',
    answer:
      'Your daily rate covers vehicle access for the selected rental period, while roadside assistance and protection options are clearly itemized in your reservation summary before confirmation.',
  },
  {
    id: 'faq-4',
    category: 'Pricing & Deposits',
    question: 'Can I extend or modify my reservation dates?',
    answer:
      'Yes, subject to vehicle availability. Reach out to our concierge desk or contact support before your scheduled return time so we can update your trip details.',
  },
  {
    id: 'faq-5',
    category: 'Eligibility & Pickup',
    question: 'What documents do I need at vehicle pickup?',
    answer:
      'Please carry a valid original driving license and a government-issued photo ID matching the primary reservation holder at the time of pickup.',
  },
  {
    id: 'faq-6',
    category: 'Support',
    question: 'Is roadside assistance available during my trip?',
    answer:
      'Yes, 24/7 support is available throughout your rental period. If you need help on the road or with a booking, you can call our support line or message us from Contact Us.',
  },
];

const CATEGORIES = ['All', 'Bookings', 'Pricing & Deposits', 'Eligibility & Pickup', 'Support'];

export default function FAQ() {
  const navigate = useNavigate();

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [openIds, setOpenIds] = useState(['faq-1', 'faq-2']);

  const toggleItem = (id) => {
    setOpenIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredFaqs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return FAQ_ITEMS.filter((item) => {
      const matchesCategory =
        selectedCategory === 'All' || item.category === selectedCategory;
      const matchesQuery =
        !query ||
        item.question.toLowerCase().includes(query) ||
        item.answer.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query);

      return matchesCategory && matchesQuery;
    });
  }, [selectedCategory, searchQuery]);

  return (
    <main className="min-h-screen bg-[#f6f6f4] text-[#111315] pt-28 sm:pt-32 pb-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">

        {/* Top Header Row matching /booking and Contact Us */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-2 text-lg sm:text-xl font-extrabold text-[#111315] hover:opacity-75 transition cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Frequently Asked Questions</span>
          </button>

          <span className="text-xs font-semibold text-[#6b7280]">
            Help & Support
          </span>
        </div>

        {/* Hero Card */}
        <section className="bg-black rounded-3xl border border-[#e5e7eb] shadow-xs px-6 py-10 sm:py-12 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#b58918]">
              AutoSphere Help Center
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#e5e7eb] tracking-tight">
              Answers to Common Rental Questions
            </h1>
            <p className="text-sm sm:text-base text-[#6b6e76] leading-relaxed">
              Find quick details on live availability, INR quotes, 15-minute holds, pickup requirements, and trip support.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/cars"
              className="inline-flex items-center gap-2 bg-[#b58918] hover:bg-[#9c7412] text-white text-sm font-semibold px-5 py-3 rounded-lg transition shadow-xs"
            >
              <span>Explore Available Cars</span>
              <span aria-hidden="true">→</span>
            </Link>

            <Link
              to="/contact"
              className="inline-flex items-center gap-2 bg-[#f6f6f4] hover:bg-[#ecece8] text-[#111315] border border-[#e5e7eb] text-sm font-semibold px-5 py-3 rounded-lg transition"
            >
              <MessageSquare className="w-4 h-4 text-[#b58918]" />
              <span>Contact Us</span>
            </Link>
          </div>
        </section>

        {/* Filter & Search Bar Card */}
        <section className="bg-white rounded-3xl border border-[#e5e7eb] p-5 sm:p-6 shadow-xs space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6b7280] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search questions about bookings, pickup, or support..."
              className="w-full rounded-xl border border-[#e5e7eb] bg-[#f6f6f4] pl-10 pr-4 py-2.5 text-sm text-[#111315] placeholder:text-[#6b7280] focus:bg-white focus:border-[#b58918] focus:outline-none transition"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {CATEGORIES.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-[#141414] text-white'
                      : 'bg-[#f6f6f4] text-[#6b7280] hover:text-[#111315] border border-[#e5e7eb]'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </section>

        {/* Accordion List */}
        <section className="space-y-3">
          {filteredFaqs.length > 0 ? (
            filteredFaqs.map((item) => {
              const isOpen = openIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-[#e5e7eb] shadow-xs overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    aria-expanded={isOpen}
                    className="w-full px-6 py-5 text-left flex items-center justify-between gap-4 hover:bg-[#fafafa] transition cursor-pointer"
                  >
                    <div className="space-y-1">
                      <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-[#b58918]">
                        {item.category}
                      </span>
                      <h2 className="text-base sm:text-lg font-extrabold text-[#111315]">
                        {item.question}
                      </h2>
                    </div>

                    <ChevronDown
                      className={`w-5 h-5 text-[#6b7280] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#111315]' : ''
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="px-6 pb-5 pt-1 text-sm sm:text-base text-[#6b7280] leading-relaxed border-t border-[#f3f4f6]">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="bg-white rounded-3xl border border-[#e5e7eb] p-12 text-center space-y-3 shadow-xs">
              <HelpCircle className="w-10 h-10 text-[#b58918] mx-auto" />
              <h2 className="text-lg font-extrabold text-[#111315]">
                No matching questions found
              </h2>
              <p className="text-sm text-[#6b7280] max-w-md mx-auto">
                Try clearing your search filter or switch to another topic above.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
                className="inline-flex items-center justify-center bg-[#b58918] hover:bg-[#9c7412] text-white text-sm font-semibold px-5 py-2.5 rounded-lg transition cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}