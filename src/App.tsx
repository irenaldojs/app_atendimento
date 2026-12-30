import { useEffect, useState } from 'react';
import { AttendantDashboard } from './components/AttendantDashboard';
import { AttendantLoginScreen } from './components/AttendantLoginScreen';
import { ClientChatScreen } from './components/ClientChatScreen';
import { logoutAuthSession } from './services/authApi';
import {
  BRANCHES,
  clearSession,
  formatPhoneDisplay,
  generateUidFromPhone,
  loadSession,
  normalizePhone,
  saveSession,
} from './services/storage';
import type { EntryOrigin, UserSession } from './types/chat';

type AppRoute = 'client' | 'attendant';

function parseUrlEntry(): {
  route: AppRoute;
  origin: EntryOrigin;
  whatsappPhone?: string;
  whatsappName?: string;
  whatsappCity?: string;
} {
  const params = new URLSearchParams(window.location.search);
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash;
  const rawMode = (params.get('modo') || params.get('view') || '').toLowerCase();

  const isAttendantRoute =
    pathname === '/atendimento' ||
    pathname.startsWith('/atendimento/') ||
    pathname === '/atendente' ||
    pathname.startsWith('/atendente/') ||
    hash === '#/atendimento' ||
    hash === '#/atendente' ||
    rawMode === 'atendimento' ||
    rawMode === 'atendente';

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

  const rawPhone =
    params.get('tel') || params.get('phone') || params.get('whatsapp') || '';
  const digits = normalizePhone(rawPhone);

  return {
    route: isAttendantRoute ? 'attendant' : 'client',
    origin,
    whatsappPhone:
      !isAttendantRoute && origin === 'whatsapp' && digits.length >= 10
        ? formatPhoneDisplay(digits)
        : undefined,
    whatsappName: params.get('nome') || params.get('name') || undefined,
    whatsappCity: params.get('cidade') || params.get('city') || undefined,
  };
}

export default function App() {
  const initialUrl = parseUrlEntry();

  const [route, setRoute] = useState<AppRoute>(initialUrl.route);
  const [entryOrigin, setEntryOrigin] = useState<EntryOrigin>(initialUrl.origin);

  // Corporate attendant session is kept strictly in React memory (never localStorage/sessionStorage)
  const [attendantSession, setAttendantSession] = useState<UserSession | null>(
    null
  );
  const [attendantToken, setAttendantToken] = useState<string | null>(null);

  // Client session (B2B / CPF)
  const [clientToken, setClientToken] = useState<string | null>(null);
  const [clientSession, setClientSession] = useState<UserSession | null>(() => {
    if (initialUrl.whatsappPhone) {
      const uid = generateUidFromPhone(initialUrl.whatsappPhone);
      const waSession: UserSession = {
        id: uid,
        uid,
        name: initialUrl.whatsappName || initialUrl.whatsappPhone,
        contact: initialUrl.whatsappPhone,
        city: initialUrl.whatsappCity,
        profileType: initialUrl.whatsappName ? 'b2c' : 'anon',
        isAnonymous: !initialUrl.whatsappName,
        origin: 'whatsapp',
        branch: BRANCHES[0],
        loggedInAt: new Date().toISOString(),
      };
      saveSession(waSession);
      return waSession;
    }
    return loadSession();
  });

  // Normalize canonical URLs: /atendimento for attendants, / for clients
  useEffect(() => {
    if (route === 'attendant') {
      if (window.location.pathname !== '/atendimento' || window.location.hash) {
        window.history.replaceState(null, '', '/atendimento');
      }
    } else if (
      window.location.pathname !== '/' ||
      window.location.hash === '#/cliente' ||
      window.location.hash === '#/atendente' ||
      window.location.hash === '#/atendimento'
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

  const handleClientStartSession = (newSession: UserSession, token?: string) => {
    if (newSession.profileType === 'attendant') {
      navigateToAttendimento();
      return;
    }
    saveSession(newSession);
    setClientSession(newSession);
    if (token) setClientToken(token);
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
    setRoute('client');
  };

  const handleClientLogout = () => {
    void logoutAuthSession(clientToken);
    setClientToken(null);
    clearSession();
    setClientSession(null);
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
    setRoute('client');
  };

  const handleAttendantAuthenticated = (user: UserSession, token: string) => {
    setAttendantSession(user);
    setAttendantToken(token);
    if (window.location.pathname !== '/atendimento') {
      window.history.replaceState(null, '', '/atendimento');
    }
    setRoute('attendant');
  };

  const handleAttendantLogout = () => {
    void logoutAuthSession(attendantToken);
    setAttendantToken(null);
    setAttendantSession(null);
    if (window.location.pathname !== '/atendimento') {
      window.history.replaceState(null, '', '/atendimento');
    }
    setRoute('attendant');
  };

  const handleSimulateOriginLink = (origin: EntryOrigin) => {
    setEntryOrigin(origin);
    if (origin === 'whatsapp') {
      const phone = '(11) 98765-4321';
      const uid = generateUidFromPhone(phone);
      const waSession: UserSession = {
        id: uid,
        uid,
        name: phone,
        contact: phone,
        profileType: 'anon',
        isAnonymous: true,
        origin: 'whatsapp',
        branch: BRANCHES[0],
        loggedInAt: new Date().toISOString(),
      };
      saveSession(waSession);
      setClientSession(waSession);
    } else {
      clearSession();
      setClientSession(null);
    }
  };

  if (route === 'attendant') {
    if (!attendantSession || !attendantToken) {
      return (
        <AttendantLoginScreen
          onAuthenticated={handleAttendantAuthenticated}
          onGoToClient={navigateToClient}
        />
      );
    }

    return (
      <AttendantDashboard
        attendantSession={attendantSession}
        onBackToClient={navigateToClient}
        onLogout={handleAttendantLogout}
      />
    );
  }

  return (
    <ClientChatScreen
      session={clientSession}
      entryOrigin={entryOrigin}
      onStartSession={handleClientStartSession}
      onLogout={handleClientLogout}
      onOpenAttendant={navigateToAttendimento}
      onSimulateOriginLink={handleSimulateOriginLink}
    />
  );
}
