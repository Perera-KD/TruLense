import { UI_BUTTON_SECONDARY } from '../styles/tokens';

export type ActiveScreen = 'search' | 'profile' | 'compare';

interface NavbarProps {
  activeScreen: ActiveScreen;
  onNavigate: (screen: ActiveScreen) => void;
  onOpenSubmissionModal: () => void;
}

const FLOW_STEPS: Array<{ id: ActiveScreen; step: number; label: string }> = [
  { id: 'search', step: 1, label: 'Search' },
  { id: 'profile', step: 2, label: 'Company profile' },
  { id: 'compare', step: 3, label: 'Compare' },
];

export function Navbar({ activeScreen, onNavigate, onOpenSubmissionModal }: NavbarProps) {
  const activeStepIndex = FLOW_STEPS.findIndex((s) => s.id === activeScreen);

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('search')}
            className="tl-spring-btn text-lg font-bold tracking-tight text-[#0F172A]"
          >
            tru<span className="text-[#1D4ED8]">lense</span>
          </button>
          <span className="border-l border-[#E2E8F0] pl-3 text-xs font-medium text-[#475569]">
            Demo data
          </span>
        </div>

        {/* Connectedness: 3-step decision flow connected by hairline */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          {FLOW_STEPS.map((tab, idx) => {
            const active = activeScreen === tab.id;
            const completed = idx < activeStepIndex;
            return (
              <div key={tab.id} className="flex items-center">
                {idx > 0 && (
                  <span
                    className={`mx-1 h-px w-5 transition-colors duration-200 ${
                      idx <= activeStepIndex ? 'bg-[#1D4ED8]' : 'bg-[#E2E8F0]'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <button
                  type="button"
                  onClick={() => onNavigate(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`tl-spring-btn inline-flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold ${
                    active
                      ? 'bg-[#F4F6F9] text-[#1D4ED8]'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  <span
                    className={`tabular-nums inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                      active
                        ? 'bg-[#1D4ED8] text-white'
                        : completed
                          ? 'bg-[#0D9488]/15 text-[#0F766E]'
                          : 'bg-[#F4F6F9] text-[#475569]'
                    }`}
                  >
                    {tab.step}
                  </span>
                  <span>{tab.label}</span>
                </button>
              </div>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onOpenSubmissionModal}
          className={`${UI_BUTTON_SECONDARY} hidden md:inline-flex`}
        >
          Submit evidence
        </button>
      </div>
    </header>
  );
}
