import type { DataSourceMode } from '../services/companyService';
import { UI_BUTTON_SECONDARY } from '../styles/tokens';

export type ActiveScreen = 'search' | 'profile' | 'compare' | 'moderation';

interface NavbarProps {
  activeScreen: ActiveScreen;
  onNavigate: (screen: ActiveScreen) => void;
  onOpenSubmissionModal: () => void;
  dataSource?: DataSourceMode;
  cognitoEnabled?: boolean;
  isAuthInitializing?: boolean;
  isAuthenticated?: boolean;
  isModerator?: boolean;
  userLabel?: string | null;
  onSignIn?: () => void;
  onSignOut?: () => void;
}

const SOURCE_BADGE_LABELS: Record<DataSourceMode, string> = {
  api: 'Live API',
  demo: 'Demo data',
  'demo-fallback': 'Demo fallback',
};

const FLOW_STEPS: Array<{ id: ActiveScreen; step: number; label: string }> = [
  { id: 'search', step: 1, label: 'Search' },
  { id: 'profile', step: 2, label: 'Company profile' },
  { id: 'compare', step: 3, label: 'Compare' },
];

export function Navbar({
  activeScreen,
  onNavigate,
  onOpenSubmissionModal,
  dataSource = 'demo',
  cognitoEnabled = false,
  isAuthInitializing = false,
  isAuthenticated = false,
  isModerator = false,
  userLabel = null,
  onSignIn,
  onSignOut,
}: NavbarProps) {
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
          <span
            data-testid="navbar-data-source"
            className="border-l border-[#E2E8F0] pl-3 text-xs font-medium text-[#475569]"
          >
            {SOURCE_BADGE_LABELS[dataSource]}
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

        <div className="flex items-center gap-2">
          {isModerator && (
            <button
              type="button"
              onClick={() => onNavigate('moderation')}
              aria-current={activeScreen === 'moderation' ? 'page' : undefined}
              className={`tl-spring-btn min-h-10 rounded-md border px-3 py-1.5 text-xs font-semibold ${
                activeScreen === 'moderation'
                  ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                  : 'border-[#E2E8F0] bg-[#F4F6F9] text-[#0F172A] hover:border-[#1D4ED8]'
              }`}
            >
              Review queue
            </button>
          )}
          {cognitoEnabled &&
            (isAuthInitializing ? (
              <span
                role="status"
                data-testid="navbar-auth-loading"
                className="inline-flex min-h-10 items-center rounded-md border border-[#E2E8F0] bg-[#F4F6F9] px-3 text-xs font-medium text-[#475569]"
              >
                Checking session...
              </span>
            ) : isAuthenticated ? (
              <div className="flex items-center gap-2">
                <span
                  title={userLabel ?? undefined}
                  className="hidden items-center gap-1.5 rounded-full border border-[#0D9488]/25 bg-[#0D9488]/10 px-2.5 py-1 text-xs font-semibold text-[#0F766E] sm:inline-flex"
                >
                  <span>{isModerator ? 'Moderator' : 'Signed in'}</span>
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="tl-spring-btn min-h-10 rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] hover:border-[#1D4ED8] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="tl-spring-btn min-h-10 rounded-md border border-[#1D4ED8] bg-white px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-[#F4F6F9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
              >
                Get started
              </button>
            ))}

          <button
            type="button"
            onClick={onOpenSubmissionModal}
            className={`${UI_BUTTON_SECONDARY} hidden md:inline-flex`}
          >
            Submit evidence
          </button>
        </div>
      </div>
    </header>
  );
}
