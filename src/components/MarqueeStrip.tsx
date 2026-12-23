export function MarqueeStrip({ items }: { items: string[] }) {
  const repeated = [...items, ...items, ...items, ...items];
  return (
    <div
      className="w-full overflow-hidden bg-[#141715] text-[#F8F7F4] py-3.5 border-y border-white/10"
      aria-label="FoodLoop highlights"
    >
      <div className="animate-marquee flex items-center gap-10">
        {repeated.map((text, idx) => (
          <span
            key={`${text}-${idx}`}
            className="text-xs md:text-sm font-medium tracking-wide whitespace-nowrap shrink-0 flex items-center gap-10"
          >
            <span>{text}</span>
            <span aria-hidden="true" className="text-[#E9B949]">
              /
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
