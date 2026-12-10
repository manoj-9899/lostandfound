import { NavLink } from 'react-router-dom';
import {
  MOBILE_TABS_ADMIN,
  MOBILE_TABS_CAMPUS,
} from '../../config/navigation';
import { useLayoutRole } from '../../context/LayoutRoleContext';

export default function MobileBottomNav() {
  const { isAdmin } = useLayoutRole();
  const tabs = isAdmin ? MOBILE_TABS_ADMIN : MOBILE_TABS_CAMPUS;

  return (
    <nav
      aria-label="Quick mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 h-14 border-t border-slate-200 bg-white md:hidden"
    >
      <div className="grid h-full grid-cols-4">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 ${
                  isActive
                    ? 'text-blue-700'
                    : 'text-slate-500 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.shortLabel}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
