import { useNavigate, useRouter } from '@tanstack/react-router';
import { useDepartment } from '@ui/hooks';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The invite code a guest typed before signing in. Kept out of the URL. */
    joinCode?: string;
  }
}

/**
 * The ways out of the pre-shell screens (sign in, create, join). Operations is a wall for
 * anyone without a department, so they go to Quick Find, which is always open (#527).
 */
export function useExits() {
  const navigate = useNavigate();
  const router = useRouter();
  const { department } = useDepartment();
  const home = () => void navigate({ to: department ? '/operations' : '/quickfind' });
  const back = () => (router.history.canGoBack() ? router.history.back() : home());
  return { home, back };
}
