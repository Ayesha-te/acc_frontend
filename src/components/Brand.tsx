/** The Hisaab mark and name. */
export const Brand = ({ className = '' }: { className?: string }) => (
  <div className={`flex items-center gap-2.5 ${className}`}>
    <img src="/favicon.svg" alt="" width={38} height={38} className="rounded-[10px]" />
    <span className="font-display text-2xl font-bold leading-none tracking-tight">Hisaab</span>
  </div>
)
