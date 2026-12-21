const CAR_BRANDS = [
  { name: 'Mercedes-Benz', badge: 'MB' },
  { name: 'Hyundai', badge: 'HY' },
  { name: 'Mahindra', badge: 'MH' },
  { name: 'Tata Motors', badge: 'TM' },
  { name: 'Maruti Suzuki', badge: 'MS' },
  { name: 'BMW', badge: 'BM' },
  { name: 'Audi', badge: 'AU' },
  { name: 'Toyota', badge: 'TY' },
];
export default function BrandMarquee() {
  const repeatedBrands = [...CAR_BRANDS, ...CAR_BRANDS];

  return (
    <section
      aria-label="Featured car manufacturers"
      className="w-full bg-[#f6f6f4] border-y border-[#e5e7eb] py-5 overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-5 sm:gap-7">
        {/* Left Static Label + Vertical Divider */}
        <div className="shrink-0 pr-5 sm:pr-7 border-r border-[#d1d5db]">
          <p className="text-xs sm:text-sm font-bold text-[#4b5563] whitespace-nowrap">
            Fleet We Drive
          </p>
        </div>

        {/* Scrolling Track with Edge Fade Masks */}
        <div className="relative flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
          <div className="flex w-max items-center gap-10 sm:gap-14 animate-[marquee-scroll_28s_linear_infinite] hover:[animation-play-state:paused]">
            {repeatedBrands.map((brand, index) => (
              <div
                key={`${brand.name}-${index}`}
                className="inline-flex items-center gap-2.5 shrink-0 select-none"
              >
                <span className="w-7 h-7 rounded-full bg-[#141414] text-[#d4a024] text-[11px] font-extrabold flex items-center justify-center tracking-tight">
                  {brand.badge}
                </span>
                <span className="text-sm sm:text-base font-bold text-[#374151] tracking-tight whitespace-nowrap">
                  {brand.name}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes marquee-scroll {
          0% {
            transform: translateX(0);
          }
          100% {
            transform: translateX(-50%);
          }
        }
      `}</style>
    </section>
  );
}