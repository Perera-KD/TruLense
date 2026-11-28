export function Footer() {
  return (
    <footer className="hidden border-t border-[#E2E8F0] bg-[#0F172A] text-white/80 md:block">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between px-4 py-5 text-xs sm:px-6">
        <div>
          <span className="font-bold text-white">trulense</span>
          <span className="ml-3 text-[#E2E8F0]">
            Promised vs. Experienced · Illustrative demo data
          </span>
        </div>

        <a
          href="mailto:corrections@trulense.example"
          className="text-white underline underline-offset-2 hover:text-[#E2E8F0]"
        >
          corrections@trulense.example
        </a>
      </div>
    </footer>
  );
}
