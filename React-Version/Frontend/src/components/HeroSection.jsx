import { Link } from 'react-router-dom';
import { ArrowUpRight, Sparkles } from 'lucide-react';

export default function HeroSection({
  badge = 'AutoSphere',
  badgeIcon: BadgeIcon = Sparkles,
  title,
  highlight,
  description,
  videoSrc,
  imageSrc = '/Assets/Img/front-page.webp',
  imageAlt = 'AutoSphere Hero',
  ctaLabel,
  ctaTo,
  minHeightClass = 'min-h-[82vh]',
}) {
  return (
    <section className="bg-white pt-4 sm:pt-6 px-4 sm:px-8 lg:px-12">
      <div
        className={`relative ${minHeightClass} flex items-center bg-[var(--dark-panel)] rounded-3xl overflow-hidden shadow-sm`}
      >
        {videoSrc ? (
          <video
            autoPlay
            loop
            muted
            playsInline
            poster={imageSrc}
            className="absolute inset-0 w-full h-full object-cover object-center"
          >
            <source src={videoSrc} type="video/mp4" />
            Your browser does not support the video tag.
          </video>
        ) : (
          <img
            src={imageSrc}
            alt={imageAlt}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-40"
          />
        )}

        <div className="absolute inset-0 bg-gradient-to-r from-[#060709]/85 via-[#060709]/55 to-transparent" />

        <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 lg:px-14 py-14 sm:py-20 w-full">
          <div className="max-w-2xl space-y-5">
            {badge && (
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--brand-gold)]/20 border border-[var(--brand-gold-bright)]/40 text-[var(--brand-gold-bright)] text-xs font-bold uppercase tracking-widest">
                <BadgeIcon className="w-3.5 h-3.5 text-[var(--brand-gold-bright)]" /> {badge}
              </span>
            )}

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold text-white leading-tight tracking-tight">
              {title}{' '}
              {highlight && (
                <span className="text-[var(--brand-gold-bright)]">{highlight}</span>
              )}
            </h1>

            {description && (
              <p className="text-gray-200 text-sm sm:text-lg leading-relaxed">
                {description}
              </p>
            )}

            {ctaLabel && ctaTo && (
              <div className="pt-1">
                <Link
                  to={ctaTo}
                  className="group inline-flex items-center gap-3 bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white text-sm font-semibold pl-7 pr-3 py-2.5 rounded-xl border border-white/15 transition shadow-lg"
                >
                  <span>{ctaLabel}</span>
                  <span className="w-7 h-7 rounded-full border border-white/25 bg-white/10 group-hover:bg-white group-hover:text-[var(--dark-panel)] flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}