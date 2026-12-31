import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminLoginScreen } from './components/AdminLoginScreen';
import { AttendantDashboard } from './components/AttendantDashboard';
import { AttendantLoginScreen } from './components/AttendantLoginScreen';
import { ClientChatScreen } from './components/ClientChatScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth } from './firebase';
import {
  ensureClientProfileForAuthUser,
  fetchUserProfile,
  FirebaseUserProfile,
  firebaseSignOut,
  profileToUserSession,
} from './services/firebaseAuthService';
import type { EntryOrigin, UserSession } from './types/chat';

type AppRoute = 'client' | 'attendant' | 'admin';

function parseUrlEntry(): {
  route: AppRoute;
  origin: EntryOrigin;
} {
  const params = new URLSearchParams(window.location.search);
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash;
  const rawMode = (params.get('modo') || params.get('view') || '').toLowerCase();

  const isAdminRoute =
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    hash === '#/admin' ||
    rawMode === 'admin';

  const isAttendantRoute =
    !isAdminRoute &&
    (pathname === '/atendimento' ||
      pathname.startsWith('/atendimento/') ||
      pathname === '/atendente' ||
      pathname.startsWith('/atendente/') ||
      hash === '#/atendimento' ||
      hash === '#/atendente' ||
      rawMode === 'atendimento' ||
      rawMode === 'atendente');

  const rawOrigin = (
    params.get('origem') ||
    params.get('utm_source') ||
    'direto'
  ).toLowerCase();

  const origin: EntryOrigin =
    rawOrigin === 'whatsapp'
      ? 'whatsapp'
      : rawOrigin === 'instagram'
      ? 'instagram'
      : rawOrigin === 'facebook'
      ? 'facebook'
      : 'direto';

  return {
    route: isAdminRoute ? 'admin' : isAttendantRoute ? 'attendant' : 'client',
    origin,
  };
}

function AppShell() {
  const initialUrl = parseUrlEntry();

  const [route, setRoute] = useState<AppRoute>(initialUrl.route);
  const [entryOrigin] = useState<EntryOrigin>(initialUrl.origin);

  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<FirebaseUserProfile | null>(
    null
  );

  // Firebase Auth listener & readiness gate
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;

      if (!fbUser) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        let profile = await fetchUserProfile(fbUser.uid);
        if (!profile) {
          profile = await ensureClientProfileForAuthUser(fbUser, entryOrigin);
        }
        if (!active) return;

        if (!profile.active) {
          await firebaseSignOut();
          setUserProfile(null);
        } else {
          setUserProfile(profile);
        }
      } catch (err) {
        console.warn('Auth profile sync failed:', err);
        if (active) setUserProfile(null);
      } finally {
        if (active) setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [entryOrigin]);

  // Normalize canonical URLs: /admin, /atendimento, /
  useEffect(() => {
    if (route === 'admin') {
      if (window.location.pathname !== '/admin' || window.location.hash) {
        window.history.replaceState(null, '', '/admin');
      }
    } else if (route === 'attendant') {
      if (window.location.pathname !== '/atendimento' || window.location.hash) {
        window.history.replaceState(null, '', '/atendimento');
      }
    } else if (
      window.location.pathname !== '/' ||
      window.location.hash === '#/cliente' ||
      window.location.hash === '#/atendente' ||
      window.location.hash === '#/atendimento' ||
      window.location.hash === '#/admin'
    ) {
      const search = window.location.search || '';
      window.history.replaceState(null, '', `/${search}`);
    }
  }, [route]);

  // Sync browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseUrlEntry();
      setRoute(parsed.route);
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  const navigateToAdmin = () => {
    if (window.location.pathname !== '/admin') {
      window.history.pushState(null, '', '/admin');
    }
    setRoute('admin');
  };

  const navigateToAttendimento = () => {
    if (window.location.pathname !== '/atendimento') {
      window.history.pushState(null, '', '/atendimento');
    }
    setRoute('attendant');
  };

  const navigateToClient = () => {
    if (window.location.pathname !== '/') {
      window.history.pushState(null, '', '/');
    }
    setRoute('client');
  };

  const handleProfileAuthenticated = (profile: FirebaseUserProfile) => {
    setUserProfile(profile);
  };

  const handleClientSessionUpdated = (updated: UserSession) => {
    setUserProfile((prev) =>
      prev
        ? {
            ...prev,
            name: updated.name,
            phone: updated.contact,
            document: updated.document,
            documentType: updated.documentType,
            accountType: updated.profileType === 'b2b' ? 'b2b' : 'b2c',
            city: updated.city,
            address: updated.address,
            companyName: updated.companyName,
            branch: updated.branch,
          }
        : prev
    );
  };

  const handleLogout = () => {
    void firebaseSignOut().finally(() => {
      setUserProfile(null);
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#0B1120] text-slate-200 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
          <p className="text-xs font-medium text-slate-400">
            Conectando ao RotaPeças...
          </p>
        </div>
      </div>
    );
  }

  if (route === 'admin') {
    if (!userProfile || userProfile.role !== 'admin' || !userProfile.active) {
      return (
        <AdminLoginScreen
          onAuthenticated={(profile) => {
            handleProfileAuthenticated(profile);
            navigateToAdmin();
          }}
          onGoToClient={navigateToClient}
          onGoToAttendant={navigateToAttendimento}
        />
      );
    }

    return (
      <AdminDashboard
        adminProfile={userProfile}
        onGoToAttendant={navigateToAttendimento}
        onLogout={handleLogout}
      />
    );
  }

  if (route === 'attendant') {
    const canAccessAttendant =
      userProfile &&
      userProfile.active &&
      (userProfile.role === 'attendant' || userProfile.role === 'admin');

    if (!canAccessAttendant) {
      return (
        <AttendantLoginScreen
          onAuthenticated={(profile) => {
            handleProfileAuthenticated(profile);
            navigateToAttendimento();
          }}
          onGoToClient={navigateToClient}
          onGoToAdmin={navigateToAdmin}
        />
      );
    }

    return (
      <AttendantDashboard
        attendantSession={profileToUserSession(userProfile)}
        onBackToClient={navigateToClient}
        onGoToAdmin={
          userProfile.role === 'admin' ? navigateToAdmin : undefined
        }
        onLogout={handleLogout}
      />
    );
  }

  const clientSession = userProfile ? profileToUserSession(userProfile) : null;

  return (
    <ClientChatScreen
      session={clientSession}
      entryOrigin={entryOrigin}
      onStartSession={handleClientSessionUpdated}
      onAuthenticatedProfile={handleProfileAuthenticated}
      onLogout={handleLogout}
      onOpenAttendant={navigateToAttendimento}
      onOpenAdmin={navigateToAdmin}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
