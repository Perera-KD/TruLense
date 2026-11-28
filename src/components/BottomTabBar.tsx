import type { ActiveScreen } from './Navbar';
import {
  ShapeBuildingIcon,
  ShapeCompareIcon,
  ShapeSearchIcon,
  ShapeSubmitIcon,
} from './icons/ShapeIcons';

interface BottomTabBarProps {
  activeScreen: ActiveScreen;
  onNavigate: (screen: ActiveScreen) => void;
  onOpenSubmissionModal: () => void;
}

export function BottomTabBar({
  activeScreen,
  onNavigate,
  onOpenSubmissionModal,
}: BottomTabBarProps) {
  const itemClass = (active: boolean) =>
    `tl-spring-btn flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
      active ? 'text-[#1D4ED8]' : 'text-[#475569] hover:text-[#0F172A]'
    }`;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed right-0 bottom-0 left-0 z-40 flex border-t border-[#E2E8F0] bg-white md:hidden"
    >
      <button
        type="button"
        onClick={() => onNavigate('search')}
        aria-current={activeScreen === 'search' ? 'page' : undefined}
        className={itemClass(activeScreen === 'search')}
      >
        <ShapeSearchIcon className="h-5 w-5" />
        <span>Search</span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('profile')}
        aria-current={activeScreen === 'profile' ? 'page' : undefined}
        className={itemClass(activeScreen === 'profile')}
      >
        <ShapeBuildingIcon className="h-5 w-5" />
        <span>Profile</span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('compare')}
        aria-current={activeScreen === 'compare' ? 'page' : undefined}
        className={itemClass(activeScreen === 'compare')}
      >
        <ShapeCompareIcon className="h-5 w-5" />
        <span>Compare</span>
      </button>

      <button type="button" onClick={onOpenSubmissionModal} className={itemClass(false)}>
        <ShapeSubmitIcon className="h-5 w-5" />
        <span>Submit</span>
      </button>
    </nav>
  );
}
